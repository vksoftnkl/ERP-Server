import { HttpException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogService } from '../audit-log/audit-log.service';
import { copyCodeOf, readCoupon, sentValuesOf } from '../sales/quick-coupon/coupon-facts';
import type { MessageKey } from '../sales/quick-coupon/coupon-message';
import { businessTodayFor } from '../txn-date/business-day';
import { customersOf, offersOffNumbers, offersSwitchedOff, stoppedNumbers } from './wa-consent';
import { templateParams } from './wa-doc-facts';
import { WA_HOUSE_CODES, waRefuse } from './wa-errors';
import {
  consentBlock,
  couponBlock,
  customerBlock,
  heldBlock,
  languageOf,
  limitBlock,
  type OfferBlock,
  type OfferCustomer,
  type OfferLog,
  type OfferSite,
  type OfferView,
  phoneOf,
  reasonText,
  sentBlock,
} from './wa-offer.rule';
import { WaRelayClient, type RelayMessageState } from './wa-relay.client';
import { WaSendService, type PreparedSend, type WaSendOutcome } from './wa-send.service';
import { WaSettingsService, type WaSettings } from './wa-settings.service';
import { WaStore, type WaActor } from './wa-store.service';
import {
  WA_ASK,
  WA_CODES,
  WA_COUPON_CODE,
  WA_MENU,
  WA_META_HELD_BACK,
  WA_META_OFFERS_OFF,
  WA_OFFER_PACE,
  WA_SYNC_ANSWER_MS,
  WA_TEMPLATE_OF_COUPON,
  waOfferMetaCode,
  type WaTrigger,
} from './wa.constants';

type Tx = Prisma.TransactionClient;
type Raw = Pick<Tx, '$queryRaw'>;

const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

export interface OfferItem {
  couponId: string;
  messageKey: MessageKey;
}

/** Read before the transaction: under its lock nothing may wait for a second connection. */
export interface OfferReady {
  site: OfferSite & { settings: WaSettings };
  accYear: string;
  actor: WaActor;
}

interface PrepareOffer extends OfferItem {
  ready: OfferReady;
  trigger: Extract<WaTrigger, 'MANUAL' | 'BULK' | 'RETRY' | 'AUTO'>;
  /** The request this send belongs to: it sends a coupon at most once. */
  batchId?: string | null;
  /** Its row of this request that a stopped server left waiting: given up here, and a new one takes its place. */
  leftWaiting?: string;
}

/** A row nobody knows the end of. */
interface UnsureRow {
  wmlId: string;
  accYear: string;
  custId: string | null;
  phone: string | null;
  sendingOn: Date;
  notSure: boolean;
}

/** How one coupon of a list started. */
export interface OfferStart {
  couponId: string;
  /** Its message is on the way (or was, when the same request came again). */
  started: boolean;
  code: string | null;
  reason: string | null;
}

/**
 * Coupons on WhatsApp (plan 7.2). `prepareCoupon` decides under a lock on the coupon and writes the log row SENDING;
 * after the commit `deliver` looks once more, marks the row as given to the relay (wml_sending_on), and only then calls
 * it. So whatever breaks, the row says whether the message can have gone: one that may have gone is never sent again.
 */
@Injectable()
export class WaOfferService {
  private readonly logger = new Logger(WaOfferService.name);
  private readonly waiting = new Map<string, PreparedSend[]>();
  /** Asked after they were given up, and the relay does not know either: not asked every minute. */
  private readonly asked = new Set<string>();

  constructor(
    private readonly store: WaStore,
    private readonly settings: WaSettingsService,
    private readonly sends: WaSendService,
    private readonly audit: AuditLogService,
    private readonly relay: WaRelayClient,
  ) {}

  // ─── can it go? ─────────────────────────────────────────────────────────────

  async site(companyId: string): Promise<OfferSite & { settings: WaSettings }> {
    const client = this.store.prisma;
    const [conn, templates, settings, today, phonesToday, offersOff] = await Promise.all([
      this.store.row(companyId),
      this.store.templates(companyId),
      this.settings.read(companyId),
      businessTodayFor(client, { companyId }),
      this.store.phonesToday(client, companyId),
      offersOffNumbers(client, companyId),
    ]);
    let block: OfferBlock | null = null;
    if (this.store.offlineSite()) {
      block = { code: WA_CODES.SITE_OFFLINE, text: 'WhatsApp is sent from the main server only' };
    } else if (!conn) {
      block = { code: WA_CODES.NOT_ACTIVATED, text: 'WhatsApp is not activated for this company' };
    } else if (conn.wacState !== 'CONNECTED') {
      block = { code: WA_CODES.NOT_CONNECTED, text: `This company's WhatsApp is ${conn.wacState}` };
    }
    return {
      companyId,
      today,
      block,
      templates,
      defaultLanguage: settings.defaultLanguage,
      limit: conn?.wacMsgLimit ?? null,
      phonesToday,
      offersOff,
      settings,
    };
  }

  async ready(companyId: string): Promise<OfferReady> {
    const [site, accYear, actor] = await Promise.all([
      this.site(companyId),
      this.store.accYearOn(companyId, this.store.istToday()),
      this.store.actor(),
    ]);
    return { site, accYear, actor };
  }

  /** The coupon's own right: Create on Birthday and Wedding Coupons, or Print on Quick Coupon. */
  private async rightOf(companyId: string, couponId: string) {
    const [row] = await this.store.prisma.$queryRaw<{ giveBy: string }[]>`
      SELECT b.lcb_give_by AS "giveBy"
        FROM sales.loyalty_coupon c
        JOIN sales.loyalty_coupon_batch b ON b.lcb_id = c.lcp_lcb_id
       WHERE c.lcp_id = ${couponId}::uuid AND c.lcp_comp_id = ${companyId}::uuid`;
    return row?.giveBy === 'BIRTHDAY' || row?.giveBy === 'WEDDING'
      ? ({ menuId: WA_MENU.BIRTHDAY_COUPON, right: 'create', prefix: 'OCC' } as const)
      : ({ menuId: WA_MENU.QUICK_COUPON, right: 'print', prefix: 'WA' } as const);
  }

  /** Whatever screen or log it is sent from. */
  async assertRight(companyId: string, couponId: string): Promise<void> {
    const { menuId, right, prefix } = await this.rightOf(companyId, couponId);
    await this.store.right(menuId, right, 'send this coupon on WhatsApp', prefix);
  }

  /** The code of the right this user lacks for this coupon; null = he may send it. */
  async missingRight(companyId: string, couponId: string): Promise<string | null> {
    const { menuId, right, prefix } = await this.rightOf(companyId, couponId);
    const rights = await this.store.rights(menuId);
    return rights[right] ? null : `${prefix}_RIGHT_${right.toUpperCase()}`;
  }

  /** Before a coupon is made: could one be sent to this customer, in any wording? Without a customer: at all? */
  async blockFor(site: OfferSite, custId: string | null): Promise<OfferBlock | null> {
    if (site.block) return site.block;
    if (!custId) return limitBlock(site, null);
    const customer =
      (await this.customers(this.store.prisma, site.companyId, [custId])).get(custId) ?? null;
    return customerBlock(site, customer, Object.values(WA_TEMPLATE_OF_COUPON));
  }

  /** Each coupon's last message, and what stops it now. */
  async views(
    site: OfferSite,
    items: OfferItem[],
    client: Raw = this.store.prisma,
  ): Promise<Map<string, OfferView>> {
    const ids = items.map((i) => i.couponId);
    if (ids.length === 0) return new Map();
    const [coupons, logs] = await Promise.all([
      this.coupons(client, site.companyId, ids),
      this.logs(client, site.companyId, ids),
    ]);
    const customers = await this.customers(client, site.companyId, [
      ...new Set([...coupons.values()].map((c) => c.custId)),
    ]);
    return new Map(
      items.map(({ couponId, messageKey }) => {
        const coupon = coupons.get(couponId) ?? null;
        const tries = logs.filter((l) => l.couponId === couponId);
        const customer = coupon ? (customers.get(coupon.custId) ?? null) : null;
        const block =
          couponBlock(coupon, site.today) ??
          sentBlock(tries) ??
          site.block ??
          customerBlock(site, customer, [WA_TEMPLATE_OF_COUPON[messageKey]]);
        return [couponId, { last: tries.at(-1) ?? null, block }];
      }),
    );
  }

  private async coupons(client: Raw, companyId: string, ids: string[]) {
    const rows = await client.$queryRaw<
      { id: string; status: string; validUpto: string | null; custId: string }[]
    >`
      SELECT lcp_id AS id, lcp_status AS status, to_char(lcp_valid_upto, 'YYYY-MM-DD') AS "validUpto",
             lcp_cust_id AS "custId"
        FROM sales.loyalty_coupon
       WHERE lcp_id = ANY(${ids}::uuid[]) AND lcp_comp_id = ${companyId}::uuid
         AND lcp_cust_id IS NOT NULL AND NOT lcp_is_deleted`;
    return new Map(rows.map((r) => [r.id, r]));
  }

  /** Every try, the oldest first. */
  private logs(client: Raw, companyId: string, ids: string[]): Promise<OfferLog[]> {
    return client.$queryRaw<OfferLog[]>`
      SELECT wml_id AS "wmlId", wml_src_doc_id AS "couponId", wml_batch_id AS "batchId", wml_status AS status,
             wml_error_code AS "errorCode", COALESCE(wml_sent_on, wml_delivered_on, wml_read_on) AS "sentOn",
             wml_try_no::int AS "tryNo"
        FROM public.wa_message_log
       WHERE wml_src_doc_type = 'COUPON' AND wml_src_doc_id = ANY(${ids}::uuid[])
         AND wml_company_id = ${companyId}::uuid AND NOT wml_is_deleted
       ORDER BY wml_created_on, wml_try_no, wml_id`;
  }

  private async customers(
    client: Raw,
    companyId: string,
    ids: string[],
  ): Promise<Map<string, OfferCustomer>> {
    if (ids.length === 0) return new Map();
    const rows = await client.$queryRaw<Omit<OfferCustomer, 'numberStopped'>[]>`
      SELECT c.cus_id AS "custId", COALESCE(c.cus_name, l.led_name) AS name, c.cus_wa_offers AS agreed,
             c.cus_wa_offers_on AS "agreedOn", l.led_wa_all_off_on IS NOT NULL AS stopped,
             l.led_whatsapp_no AS whatsapp, l.led_phone1 AS phone1, l.led_phone2 AS phone2, l.led_wa_lang AS lang,
             m.off AS "offersOffOn", m.held AS "heldBackOn"
        FROM sales.customers c
        JOIN accounts.acc_ledger_master l ON l.led_id = c.cus_id AND NOT l.led_is_deleted
       CROSS JOIN LATERAL (
              SELECT max(w.wml_failed_on) FILTER (WHERE w.wml_meta_error_code = ${WA_META_OFFERS_OFF}::int) AS off,
                     max(w.wml_failed_on) FILTER (WHERE w.wml_meta_error_code = ANY(${[...WA_META_HELD_BACK]}::int[])) AS held
                FROM public.wa_message_log w
               WHERE w.wml_company_id = ${companyId}::uuid AND w.wml_party_id = c.cus_id AND w.wml_kind = 'COUPON') m
       WHERE c.cus_id = ANY(${ids}::uuid[]) AND c.cus_is_active AND NOT c.cus_is_deleted AND ${customersOf(companyId)}`;
    const phones = new Map(
      rows.flatMap((r) => {
        const choice = phoneOf(r);
        return choice.ok ? [[r.custId, choice.phone] as const] : [];
      }),
    );
    const stopped = await stoppedNumbers(client, companyId, [...phones.values()]);
    return new Map(
      rows.map((r) => [
        r.custId,
        { ...r, numberStopped: stopped.has(phones.get(r.custId) ?? '') },
      ]),
    );
  }

  // ─── send ───────────────────────────────────────────────────────────────────

  /**
   * In the caller's transaction: every check again, whatever the screen showed, then the log row SENDING. A refusal
   * writes nothing. The coupon stays given whatever becomes of the message.
   */
  async prepareCoupon(tx: Tx, p: PrepareOffer): Promise<PreparedSend> {
    const { couponId, ready } = p;
    const { companyId } = ready.site;
    // Two users, or two presses: the second waits here and then finds the first one's row.
    await tx.$queryRaw`
      SELECT 1 FROM sales.loyalty_coupon
       WHERE lcp_id = ${couponId}::uuid AND lcp_comp_id = ${companyId}::uuid FOR UPDATE`;
    // One at a time per company, so the daily limit is counted right.
    await tx.$queryRaw`
      SELECT count(pg_advisory_xact_lock(hashtextextended(${`wa_offer|${companyId}`}::text, 0)))::int AS locked`;
    // Only while it was never given to the relay (claim): whoever still has it in his line then finds it given up.
    const takenOver = p.leftWaiting
      ? await tx.$executeRaw`
          UPDATE public.wa_message_log
             SET wml_status = 'FAILED', wml_failed_on = now(), wml_error_code = ${WA_CODES.SEND_INTERRUPTED},
                 wml_error_text = 'The server stopped before this message was sent', wml_modified_on = now()
           WHERE wml_id = ${p.leftWaiting}::uuid AND wml_company_id = ${companyId}::uuid
             AND wml_status = 'SENDING' AND wml_sending_on IS NULL`
      : 0;
    const phonesToday = await this.store.phonesToday(tx, companyId);
    const site = { ...ready.site, phonesToday };
    if (site.block) this.refuse(site.block);
    const tries = await this.logs(tx, companyId, [couponId]);
    if (takenOver === 0 && p.batchId && tries.some((l) => l.batchId === p.batchId)) {
      this.refuse(
        { code: WA_CODES.OFFER_ALREADY_SENT, text: 'This request was already done' },
        { sameRequest: true },
      );
    }
    const block = (await this.views(site, [p], tx)).get(couponId)?.block;
    if (block) this.refuse(block);
    const coupon = await readCoupon(tx, companyId, couponId);
    const customer =
      coupon && (await this.customers(tx, companyId, [coupon.cust_id])).get(coupon.cust_id);
    if (!coupon || !customer) this.refuse(couponBlock(null, site.today) as OfferBlock);
    const templateName = WA_TEMPLATE_OF_COUPON[p.messageKey];
    const phone = phoneOf(customer);
    const pick = languageOf(site, customer, templateName);
    const couponCode = copyCodeOf(coupon);
    if (!phone.ok || !pick.ok || !WA_COUPON_CODE.test(couponCode)) {
      this.refuse({
        code: WA_CODES.RELAY_BAD_REQUEST,
        text: `The number of coupon ${couponId} does not fit a WhatsApp button`,
      });
    }
    const last = tries.at(-1);
    const prepared = await this.sends.writeRow(
      {
        accYear: ready.accYear,
        companyId,
        branchId: coupon.branch_id,
        kind: 'COUPON',
        trigger: p.trigger,
        batchId: p.batchId ?? null,
        src: { docType: 'COUPON', docId: couponId, accYear: coupon.acc_year, refno: coupon.code },
        partyId: coupon.cust_id,
        partyName: coupon.cust_name,
        phone: phone.phone,
        phoneSource: phone.source,
        templateName,
        langWanted: pick.wanted,
        langSent: pick.lang,
        langNote: pick.note,
        params: templateParams(pick.template.params, sentValuesOf(coupon, pick.lang)),
        status: 'SENDING',
        tryNo: (last?.tryNo ?? 0) + 1,
        retryOf: last?.wmlId ?? null,
        settings: site.settings,
        actor: ready.actor,
      },
      tx,
    );
    return { ...prepared, couponCode, stopPartyId: coupon.cust_id };
  }

  private refuse(block: OfferBlock, extra: Record<string, unknown> = {}): never {
    waRefuse(block.code, block.text, 'couponId', extra);
  }

  /** One coupon by hand: the row, then the message. */
  async sendOne(companyId: string, item: OfferItem): Promise<WaSendOutcome> {
    await this.assertRight(companyId, item.couponId);
    await this.settle(companyId, [item.couponId]);
    const ready = await this.ready(companyId);
    const prepared = await this.store.prisma.$transaction(
      (tx) => this.prepareCoupon(tx, { ...item, ready, trigger: 'MANUAL' }),
      TX_OPTIONS,
    );
    return this.deliverForAnswer(prepared);
  }

  deliverForAnswer(prepared: PreparedSend): Promise<WaSendOutcome> {
    return this.sends.deliverForAnswer(prepared, WA_SYNC_ANSWER_MS, () => this.deliver(prepared));
  }

  /** Never throws: the outcome is the log row. */
  async deliver(prepared: PreparedSend): Promise<WaSendOutcome> {
    const outcome = await this.sends.deliver(prepared, () => this.claim(prepared));
    if (outcome.errorCode === WA_CODES.META_OFFERS_OFF) {
      await this.offersOff(prepared).catch((e: unknown) =>
        // The log row still stops every later offer (consentBlock).
        this.logger.error(
          `The offers tick was not taken off, message ${prepared.wmlId}: ${String(e)}`,
        ),
      );
    }
    return outcome;
  }

  /**
   * The last look before the relay: a STOP, or a bill, may have come since the row was written. Then the row is marked
   * as given to the relay. Null = go; else why not.
   */
  private async claim(p: PreparedSend): Promise<OfferBlock | null> {
    return this.store.prisma.$transaction(async (tx) => {
      const couponId = p.src?.docId ?? '';
      await tx.$queryRaw`SELECT 1 FROM sales.loyalty_coupon WHERE lcp_id = ${couponId}::uuid FOR UPDATE`;
      const coupon = (await this.coupons(tx, p.companyId, [couponId])).get(couponId) ?? null;
      const today = await businessTodayFor(tx, { companyId: p.companyId });
      const customer =
        coupon && (await this.customers(tx, p.companyId, [coupon.custId])).get(coupon.custId);
      const block =
        couponBlock(coupon, today) ??
        consentBlock(customer ?? null) ??
        (customer && heldBlock(customer));
      if (block) return block;
      const claimed = await tx.$executeRaw`
        UPDATE public.wa_message_log SET wml_sending_on = now(), wml_modified_on = now()
         WHERE wml_id = ${p.wmlId}::uuid AND wml_acc_year = ${p.accYear}::bpchar
           AND wml_status = 'SENDING' AND wml_sending_on IS NULL`;
      return claimed === 1
        ? null
        : {
            code: WA_CODES.SEND_INTERRUPTED,
            text: 'This message waited too long and was given up',
          };
    }, TX_OPTIONS);
  }

  private async offersOff(p: PreparedSend): Promise<void> {
    const couponId = p.src?.docId ?? '';
    await this.store.prisma.$transaction(async (tx) => {
      const coupon = (await this.coupons(tx, p.companyId, [couponId])).get(couponId);
      await offersSwitchedOff(tx, this.audit, p.companyId, coupon?.custId ?? null, p.phone);
    });
  }

  // ─── nobody answered: ask the relay ─────────────────────────────────────────

  /** Every company's open ends, for the sweeper. Never throws. */
  async settleAll(): Promise<void> {
    const rows = await this.store.prisma.$queryRaw<{ id: string }[]>`
      SELECT wac_company_id AS id FROM public.wa_connection
       WHERE NOT wac_is_deleted AND wac_state = 'CONNECTED'`;
    for (const { id } of rows) {
      await this.settle(id).catch((e: unknown) =>
        this.logger.warn(`Open coupon messages of company ${id} were not settled: ${String(e)}`),
      );
    }
  }

  /**
   * Coupons that may have gone: the relay tells what became of them. One it never started has clearly not gone and may
   * go again. No answer, an older relay, or one that does not know: the row stays as it is. A row is asked only when
   * its call has surely ended, and only the relay it was given to (the key is older than the row).
   */
  async settle(companyId: string, couponIds: string[] | null = null): Promise<number> {
    const { AFTER_MINUTES, DAYS, MOST, AT_ONCE, BUDGET_MS } = WA_ASK;
    const only = couponIds
      ? Prisma.sql`AND w.wml_src_doc_id = ANY(${couponIds}::uuid[])`
      : Prisma.empty;
    const busy = [...this.sends.inFlight, ...(couponIds ? [] : this.asked)];
    const rows = await this.store.prisma.$queryRaw<UnsureRow[]>`
      SELECT w.wml_id AS "wmlId", w.wml_acc_year AS "accYear", w.wml_party_id AS "custId", w.wml_phone AS phone,
             w.wml_sending_on AS "sendingOn", w.wml_status = 'FAILED' AS "notSure"
        FROM public.wa_message_log w
        JOIN public.wa_connection a ON a.wac_company_id = w.wml_company_id AND NOT a.wac_is_deleted
       WHERE w.wml_company_id = ${companyId}::uuid AND w.wml_kind = 'COUPON' AND NOT w.wml_is_deleted ${only}
         AND (w.wml_status = 'SENDING' OR (w.wml_status = 'FAILED' AND w.wml_error_code = ${WA_CODES.OFFER_NOT_SURE}))
         AND w.wml_created_on > now() - (${DAYS}::int * interval '1 day')
         AND w.wml_sending_on < now() - (${AFTER_MINUTES}::int * interval '1 minute')
         AND w.wml_sending_on > a.wac_key_issued_on
         AND NOT (w.wml_id = ANY(${busy}::uuid[]))
       ORDER BY w.wml_created_on LIMIT ${couponIds?.length ?? MOST}::int`;
    const conn = rows.length > 0 ? await this.store.row(companyId) : null;
    if (!conn) return 0;
    let key: string;
    try {
      key = this.store.keyOf(conn);
    } catch {
      return 0; // WA_CRED_KEY: a send says so itself
    }
    const until = Date.now() + BUDGET_MS;
    let settled = 0;
    for (let i = 0; i < rows.length && Date.now() < until; i += AT_ONCE) {
      const some = rows.slice(i, i + AT_ONCE);
      const answers = await Promise.all(
        some.map((r) => this.relay.byRef(conn.wacRelayUrl, key, r.wmlId).catch(() => null)),
      );
      for (const [n, answer] of answers.entries()) {
        if (answer && (await this.settleRow(companyId, some[n], answer))) settled++;
      }
      if (answers.every((a) => a === null)) break; // the relay is away, or is an older one
    }
    return settled;
  }

  private async settleRow(
    companyId: string,
    r: UnsureRow,
    answer: RelayMessageState,
  ): Promise<boolean> {
    const open = Prisma.sql`wml_id = ${r.wmlId}::uuid AND wml_acc_year = ${r.accYear}::bpchar
       AND (wml_status = 'SENDING' OR (wml_status = 'FAILED' AND wml_error_code = ${WA_CODES.OFFER_NOT_SURE}))`;
    if (!answer.found) {
      const n = await this.store.prisma.$executeRaw`
        UPDATE public.wa_message_log
           SET wml_status = 'FAILED', wml_failed_on = COALESCE(wml_failed_on, now()),
               wml_error_code = ${WA_CODES.RELAY_ERROR}, wml_error_text = 'The WhatsApp service never got this message',
               wml_modified_on = now()
         WHERE ${open}`;
      return n > 0;
    }
    if (answer.state === 'ACCEPTED') {
      const n = await this.store.prisma.$executeRaw`
        UPDATE public.wa_message_log
           SET wml_status = 'SENT', wml_sent_on = COALESCE(wml_sent_on, wml_sending_on), wml_failed_on = NULL,
               wml_error_code = NULL, wml_error_text = NULL,
               wml_meta_message_id = COALESCE(wml_meta_message_id, ${answer.wamid?.slice(0, 128) ?? null}),
               wml_modified_on = now()
         WHERE ${open}`;
      return n > 0;
    }
    if (answer.state === 'REFUSED') {
      const metaCode = answer.metaErrorCode ?? null;
      return this.store.prisma.$transaction(async (tx) => {
        // Meta refused it when it was sent, not now: the 24 hours, and a later yes, count from then.
        const n = await tx.$executeRaw`
          UPDATE public.wa_message_log
             SET wml_status = 'FAILED', wml_failed_on = wml_sending_on, wml_error_code = ${waOfferMetaCode(metaCode)},
                 wml_meta_error_code = ${metaCode}::int, wml_error_text = ${answer.metaErrorTitle?.slice(0, 300) ?? null},
                 wml_modified_on = now()
           WHERE ${open}`;
        if (n > 0 && metaCode === WA_META_OFFERS_OFF) {
          await offersSwitchedOff(tx, this.audit, companyId, r.custId, r.phone, r.sendingOn);
        }
        return n > 0;
      });
    }
    if (r.notSure) this.asked.add(r.wmlId);
    return false;
  }

  // ─── a list ─────────────────────────────────────────────────────────────────

  /**
   * Many coupons of one request. Each gets its own transaction here; the messages then go out behind the answer. The
   * same request again (its answer got lost, or it broke halfway) goes on with the coupons that have no log row in it, and
   * with those a stopped server left waiting.
   */
  async sendMany(p: {
    companyId: string;
    batchId: string;
    /** Without a wording it is no coupon of the caller's list: answered as not found. */
    items: { couponId: string; messageKey: MessageKey | null }[];
    trigger: 'BULK' | 'AUTO';
  }): Promise<{ repeated: boolean; results: OfferStart[] }> {
    const { items, companyId, ...rest } = p;
    const { done, leftWaiting } = await this.batchCoupons(companyId, p.batchId);
    const repeated = done.size + leftWaiting.size > 0;
    const left = items.filter((i) => !done.has(i.couponId)).map((i) => i.couponId);
    if (left.length > 0) await this.settle(companyId, left);
    const ready = await this.ready(companyId);
    const { block } = ready.site;
    if (block && !repeated) waRefuse(block.code, block.text);
    const results: OfferStart[] = [];
    for (const { couponId, messageKey } of items) {
      if (done.has(couponId)) {
        results.push({ couponId, started: true, code: null, reason: null });
        continue;
      }
      if (!messageKey) {
        const code = WA_HOUSE_CODES.COUPON_NOT_FOUND;
        results.push({ couponId, started: false, code, reason: reasonText(code) });
        continue;
      }
      try {
        const prepared = await this.store.prisma.$transaction(
          (tx) =>
            this.prepareCoupon(tx, {
              ...rest,
              ready,
              couponId,
              messageKey,
              leftWaiting: leftWaiting.get(couponId),
            }),
          TX_OPTIONS,
        );
        this.queue(prepared);
        results.push({ couponId, started: true, code: null, reason: null });
      } catch (error) {
        const refusal = refusalOf(error);
        if (!refusal) throw error;
        results.push({
          couponId,
          started: refusal.sameRequest === true,
          code: refusal.code,
          reason: reasonText(refusal.code, refusal.message),
        });
      }
    }
    return { repeated, results };
  }

  /** The coupons with a message in this request; those whose message waits in nobody's line here are apart (row id). */
  private async batchCoupons(companyId: string, batchId: string) {
    const rows = await this.store.prisma.$queryRaw<
      { id: string; wmlId: string; unsent: boolean }[]
    >`
      SELECT wml_src_doc_id AS id, wml_id AS "wmlId",
             wml_status = 'SENDING' AND wml_sending_on IS NULL AS unsent
        FROM public.wa_message_log
       WHERE wml_batch_id = ${batchId}::uuid AND wml_company_id = ${companyId}::uuid AND wml_kind = 'COUPON'`;
    const here = new Set(this.sends.inFlight);
    for (const p of this.waiting.get(companyId) ?? []) here.add(p.wmlId);
    const leftWaiting = new Map(
      rows.filter((r) => r.unsent && !here.has(r.wmlId)).map((r) => [r.id, r.wmlId]),
    );
    const done = new Set(rows.map((r) => r.id).filter((id) => !leftWaiting.has(id)));
    return { done, leftWaiting };
  }

  /** Rows left waiting when the server stops were never given to the relay: the sweeper fails them, and they may go again. */
  private queue(prepared: PreparedSend): void {
    const line = this.waiting.get(prepared.companyId);
    if (line) {
      line.push(prepared);
      return;
    }
    this.waiting.set(prepared.companyId, [prepared]);
    void this.runQueue(prepared.companyId);
  }

  private async runQueue(companyId: string): Promise<void> {
    const line = this.waiting.get(companyId) ?? [];
    const going = new Set<Promise<unknown>>();
    for (let next = line.shift(); next; next = line.shift()) {
      const one: Promise<unknown> = this.deliver(next)
        .catch((e: unknown) => this.logger.error(`A coupon message broke: ${String(e)}`))
        .finally(() => going.delete(one));
      going.add(one);
      await new Promise((resolve) => setTimeout(resolve, WA_OFFER_PACE.GAP_MS));
      if (going.size >= WA_OFFER_PACE.AT_ONCE) await Promise.race(going);
    }
    this.waiting.delete(companyId);
  }
}

function refusalOf(
  error: unknown,
): { code: string; message: string; sameRequest?: boolean } | null {
  if (!(error instanceof HttpException)) return null;
  const body = error.getResponse() as {
    errors?: { code: string; message: string; sameRequest?: boolean }[];
  };
  return body.errors?.[0] ?? null;
}
