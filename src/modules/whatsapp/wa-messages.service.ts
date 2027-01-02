import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { MESSAGE_KEYS } from '../sales/quick-coupon/coupon-message';
import { WA_HOUSE_CODES, waRefuse } from './wa-errors';
import { WaOfferService, type OfferReady } from './wa-offer.service';
import { WaSendService, type PreparedSend, type WaSendOutcome } from './wa-send.service';
import { typedForm } from './wa-phone';
import { isUnsure } from './wa-status';
import { WaStore } from './wa-store.service';
import {
  WA_CODES,
  WA_MENU,
  WA_MENU_OF_DOC,
  WA_POPUP_PHONE_MARK,
  WA_REVISION_MARK,
  WA_TEMPLATE_OF_COUPON,
  type WaDocType,
  type WaServedDocType,
} from './wa.constants';

type Raw = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** The kinds this build sends again. */
const RESENT_KINDS = ['TEST', 'BILL', 'ORDER', 'COUPON'];
/** A send's one transaction: the lock is held while steps 1–6 read and write the new row. */
const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 };

/** What decides whether a message may go again. */
type Try = Pick<LogRow, 'wml_id' | 'wml_acc_year' | 'wml_status' | 'wml_error_code' | 'wml_try_no' | 'wml_created_on' | 'wml_params'>;

interface LogRow {
  wml_id: string;
  wml_acc_year: string;
  wml_company_id: string;
  wml_branch_id: string | null;
  wml_kind: string;
  wml_trigger: string;
  wml_batch_id: string | null;
  wml_src_doc_type: string | null;
  wml_src_doc_id: string | null;
  wml_src_acc_year: string | null;
  wml_src_doc_refno: string | null;
  wml_vchr_type_id: number | null;
  wml_party_id: string | null;
  wml_party_name: string | null;
  wml_as_on: Date | null;
  wml_phone: string | null;
  wml_phone_source: string | null;
  wml_template_name: string | null;
  wml_lang_wanted: string | null;
  wml_lang_sent: string | null;
  wml_lang_note: string | null;
  wml_params: unknown;
  wml_pdf_version_id: string | null;
  wml_pdf_bytes: number | null;
  wml_pdf_filename: string | null;
  wml_status: string;
  wml_sending_on: Date | null;
  wml_sent_on: Date | null;
  wml_delivered_on: Date | null;
  wml_read_on: Date | null;
  wml_failed_on: Date | null;
  wml_error_code: string | null;
  wml_meta_error_code: number | null;
  wml_error_text: string | null;
  wml_meta_message_id: string | null;
  wml_try_no: number;
  wml_retry_of: string | null;
  wml_reply: string | null;
  wml_reply_on: Date | null;
  wml_gap_override: boolean;
  wml_override_reason: string | null;
  wml_cost_rate: Prisma.Decimal | null;
  wml_cost_gst_pct: Prisma.Decimal | null;
  wml_user_name: string | null;
  wml_purged_on: Date | null;
  wml_created_on: Date;
  doc_status: string | null;
}

/**
 * Plan §5.3 "Documents": a hand send of a Sales Bill or a Sales Order (Print on
 * its menu) and a retry from the log (309 Post). The log itself is
 * read by WaLogService (GET /whatsapp/log).
 */
@Injectable()
export class WaMessagesService {
  constructor(
    private readonly store: WaStore,
    private readonly sends: WaSendService,
    private readonly offers: WaOfferService,
  ) {}

  /**
   * POST /messages/send — synchronous: the answer is the row as it ended. Judged, like a retry, on every message of the
   * same document to the same number: one still on its way is refused (two presses at one moment send one), one that
   * went or may have gone needs confirmResend. To another number it goes without a question.
   *
   * A yes counts for what had been sent when the request came in: of several at one moment one goes, and the others,
   * which waited for the lock, are asked again.
   */
  async send(dto: {
    companyId: string;
    branchId: string;
    docType: WaServedDocType;
    docId: string;
    docAccYear: string;
    phone?: string | null;
    lang?: string | null;
    confirmResend?: boolean;
    confirmWithoutIrn?: boolean;
  }): Promise<WaSendOutcome> {
    const yesAt = dto.confirmResend === true ? new Date() : null;
    await this.store.right(WA_MENU_OF_DOC[dto.docType], 'print', 'send this document (Print right)');
    this.store.assertCompany(dto.companyId);
    this.store.assertMainServer();
    const actor = await this.store.actor();
    const prepared = await this.store.prisma.$transaction(async (tx): Promise<PreparedSend> => {
      await this.lockDocument(tx, dto.companyId, dto.docType, dto.docId);
      const next = await this.sends.prepareDocument(
        {
          companyId: dto.companyId,
          docType: dto.docType,
          docId: dto.docId,
          docAccYear: dto.docAccYear,
          trigger: 'MANUAL',
          bodyPhone: dto.phone?.trim() || null,
          lang: dto.lang ?? null,
          confirmWithoutIrn: dto.confirmWithoutIrn === true,
          actor,
        },
        tx,
      );
      if (!('wmlId' in next)) {
        waRefuse(WA_CODES.NOT_CONNECTED, 'WhatsApp is not connected', 'companyId');
      }
      if (next.status === 'SENDING') {
        const others = await this.sameNumber(tx, dto.companyId, next.kind, dto.docType, dto.docId, next.phone, next.wmlId);
        this.assertMayGo(others, yesAt, 'docId', next.doc?.revision);
      }
      return next;
    }, TX_OPTIONS);
    return this.sends.deliverForAnswer(prepared);
  }

  /**
   * POST /messages/retry — a new try (wml_retry_of = the row retried, try no + 1)
   * that sends the document AS IT NOW STANDS (Q19).
   *
   * Review S4 — in ONE transaction, locked until the new try is written (the document; for a test, its chain's
   * first row): a double click, a retry of an old FAILED try after a later one went, or a send by hand waits for the
   * other and then sees its row. Judged on every try of the chain and every message of the same document to the same
   * number (31-12): one still SENDING → 409 WA_RETRY_NOT_ALLOWED; one that went → 409 WA_ALREADY_DELIVERED, one that
   * may have gone → 409 WA_MAYBE_SENT, both unless confirmResend. The PDF and the relay run after the commit.
   *
   * Review S5 — a number typed in the send popup goes again as the popup number
   * (before the master numbers); a number typed on the order is read from the
   * order as it now stands.
   */
  async retry(dto: {
    companyId: string;
    wmlId: string;
    accYear: string;
    confirmResend?: boolean;
    confirmWithoutIrn?: boolean;
  }): Promise<WaSendOutcome> {
    const yesAt = dto.confirmResend === true ? new Date() : null;
    await this.store.right(WA_MENU.LOG, 'post', 'resend WhatsApp messages');
    this.store.assertCompany(dto.companyId);
    this.store.assertMainServer();
    const actor = await this.store.actor();
    const coupon = await this.couponReady(dto);
    const prepared = await this.store.prisma.$transaction(async (tx): Promise<PreparedSend> => {
      const row = await this.loadRow(dto.companyId, dto.wmlId, dto.accYear, tx);
      if (!RESENT_KINDS.includes(row.wml_kind)) {
        // Review N9 — receipts and reminders are not built.
        waRefuse(
          WA_HOUSE_CODES.KIND_NOT_SENT,
          `A ${row.wml_kind} message cannot be resent by this server version (only ${RESENT_KINDS.join(', ')})`,
          'wmlId',
          { kind: row.wml_kind },
        );
      }
      const docId = row.wml_kind === 'ORDER' || row.wml_kind === 'BILL' ? row.wml_src_doc_id : null;
      if (docId) await this.lockDocument(tx, dto.companyId, row.wml_src_doc_type as WaDocType, docId);
      else await this.lockRoot(tx, row);
      const chain = await this.chain(tx, row);
      const latest = chain.reduce<LogRow>(
        (a, r) => (r.wml_try_no > a.wml_try_no || (r.wml_try_no === a.wml_try_no && r.wml_created_on > a.wml_created_on) ? r : a),
        row,
      );
      if (coupon) {
        this.assertNoneGoing([latest], 'wmlId');
        // By the rules of a first send; one that went is never sent again, confirmResend or not.
        const messageKey = MESSAGE_KEYS.find((k) => WA_TEMPLATE_OF_COUPON[k] === row.wml_template_name) ?? 'GENERAL';
        const couponId = row.wml_src_doc_id as string;
        return this.offers.prepareCoupon(tx, { ready: coupon, couponId, messageKey, trigger: 'RETRY' });
      }
      const toNumber = (phone: string | null, except?: string) =>
        docId ? this.sameNumber(tx, dto.companyId, row.wml_kind, row.wml_src_doc_type as WaDocType, docId, phone, except) : Promise.resolve([]);
      const revision = row.wml_kind === 'BILL' ? await this.billRevision(tx, row) : undefined;
      this.assertMayGo([...chain, ...(await toNumber(row.wml_phone))], yesAt, 'wmlId', revision);
      const tryNo = latest.wml_try_no + 1;
      if (row.wml_kind === 'TEST') {
        return this.sends.prepareTest(
          { companyId: dto.companyId, phone: typedForm(row.wml_phone ?? ''), tryNo, retryOf: row.wml_id, actor },
          tx,
        );
      }
      const next = await this.sends.prepareDocument(
        {
          companyId: dto.companyId,
          docType: row.wml_src_doc_type as WaDocType,
          docId: row.wml_src_doc_id as string,
          docAccYear: (row.wml_src_acc_year as string).trim(),
          trigger: 'RETRY',
          tryNo,
          retryOf: row.wml_id,
          bodyPhone: typedInPopup(row) ? typedForm(row.wml_phone as string) : null,
          lang: row.wml_lang_wanted,
          confirmWithoutIrn: dto.confirmWithoutIrn === true,
          actor,
        },
        tx,
      );
      if (!('wmlId' in next)) {
        waRefuse(WA_CODES.NOT_CONNECTED, 'WhatsApp is not connected', 'companyId');
      }
      // The customer's number was changed since: the document may have gone to the new one already.
      if (next.phone !== row.wml_phone) this.assertMayGo(await toNumber(next.phone, next.wmlId), yesAt, 'wmlId', revision);
      return next;
    }, TX_OPTIONS);
    return prepared.kind === 'COUPON' ? this.offers.deliverForAnswer(prepared) : this.sends.deliverForAnswer(prepared);
  }

  /**
   * Refuses (and so rolls back) unless none of these is on its way and none went or may have gone, but for those written
   * before `yesAt`, the moment the user's yes came in (null = no yes). `revision` = the bill's now: field `changed` says that what went is the bill before its edit.
   */
  private assertMayGo(tries: Try[], yesAt: Date | null, field: string, revision?: number): void {
    this.assertNoneGoing(tries, field, revision);
    const open = yesAt ? tries.filter((t) => t.wml_created_on >= yesAt) : tries;
    const say = (code: string, t: Try, on: string, text: string) => refuseFor(t, revision, code, on, text);
    const went = newest(open, (t) => ['SENT', 'DELIVERED', 'READ'].includes(t.wml_status));
    if (went) say(WA_CODES.ALREADY_DELIVERED, went, changedSince(went, revision) ? 'changed' : 'confirmResend', `is already ${went.wml_status}: send confirmResend: true to send it again`);
    const unsure = newest(open, (t) => isUnsure({ status: t.wml_status, errorCode: t.wml_error_code }));
    if (unsure) say(WA_CODES.MAYBE_SENT, unsure, 'confirmResend', 'may have gone: send confirmResend: true to send it again');
  }

  private assertNoneGoing(tries: Try[], field: string, revision?: number): void {
    const going = newest(tries, (t) => t.wml_status === 'SENDING');
    if (going) refuseFor(going, revision, WA_CODES.RETRY_NOT_ALLOWED, field, 'is still being sent');
  }

  /** Every message of one document to one number, by any chain (ix_wml_doc). */
  private async sameNumber(
    tx: Raw,
    companyId: string,
    kind: string,
    docType: WaDocType,
    docId: string,
    phone: string | null,
    except: string | null = null,
  ): Promise<Try[]> {
    if (!phone) return [];
    return tx.$queryRaw<Try[]>`
      SELECT wml_id, wml_acc_year, wml_status, wml_error_code, wml_try_no, wml_created_on, wml_params
        FROM public.wa_message_log
       WHERE wml_src_doc_type = ${docType} AND wml_src_doc_id = ${docId}::uuid
         AND wml_company_id = ${companyId}::uuid AND wml_kind = ${kind} AND wml_phone = ${phone}
         AND wml_is_deleted = false AND wml_id IS DISTINCT FROM ${except}::uuid`;
  }

  /** sb_revision_no of the bill a row is about. */
  private async billRevision(tx: Raw, row: LogRow): Promise<number | undefined> {
    const [bill] = await tx.$queryRaw<{ sb_revision_no: number }[]>`
      SELECT sb_revision_no FROM sales.sale_bill
       WHERE sb_id = ${row.wml_src_doc_id}::uuid AND sb_acc_year = ${row.wml_src_acc_year}::bpchar`;
    return bill?.sb_revision_no;
  }

  /** Sends of one document, by hand and again, one after the other until the row is written. */
  private async lockDocument(tx: Raw, companyId: string, docType: WaDocType, docId: string): Promise<void> {
    await tx.$queryRaw`
      SELECT count(pg_advisory_xact_lock(hashtextextended(${`wa_doc|${companyId}|${docType}|${docId}`.toLowerCase()}::text, 0)))::int AS locked`;
  }

  /** A coupon: its own right too, and what the offer service reads before the transaction. */
  private async couponReady(dto: { companyId: string; wmlId: string; accYear: string }): Promise<OfferReady | null> {
    const row = await this.loadRow(dto.companyId, dto.wmlId, dto.accYear);
    if (row.wml_kind !== 'COUPON') return null;
    const couponId = row.wml_src_doc_id as string;
    await this.offers.assertRight(dto.companyId, couponId);
    await this.offers.settle(dto.companyId, [couponId]);
    return this.offers.ready(dto.companyId);
  }

  async loadRow(companyId: string, wmlId: string, accYear: string, client: Raw = this.store.prisma): Promise<LogRow> {
    const [row] = await client.$queryRaw<LogRow[]>`
      SELECT l.*, COALESCE(sb.sb_status, so.so_status, vh.avh_voucher_status) AS doc_status
        FROM public.wa_message_log l
        LEFT JOIN sales.sale_bill sb ON l.wml_src_doc_type = 'SALE_BILL' AND sb.sb_id = l.wml_src_doc_id
                                    AND sb.sb_acc_year = l.wml_src_acc_year
        LEFT JOIN sales.sale_order so ON l.wml_src_doc_type = 'SALES_ORDER' AND so.so_id = l.wml_src_doc_id
                                     AND so.so_acc_year = l.wml_src_acc_year
        LEFT JOIN accounts.acc_voucher_header vh ON l.wml_src_doc_type = 'RECEIPT' AND vh.avh_voucher_id = l.wml_src_doc_id
                                                AND vh.avh_acc_year = l.wml_src_acc_year
       WHERE l.wml_id = ${wmlId}::uuid AND l.wml_acc_year = ${accYear}::bpchar
         AND l.wml_company_id = ${companyId}::uuid AND l.wml_is_deleted = false`;
    if (!row) {
      waRefuse(WA_CODES.DOC_NOT_FOUND, `No WhatsApp message ${wmlId} in ${accYear} for this company`, 'wmlId');
    }
    return row;
  }

  /**
   * Review S4 — lock the chain's first try (up the retry_of links) FOR UPDATE:
   * every retry of a test queues on that one row (a coupon: on its own locks as well).
   */
  private async lockRoot(tx: Raw, row: LogRow): Promise<void> {
    await tx.$queryRaw`
      WITH RECURSIVE up AS (
             SELECT wml_id, wml_retry_of, 0 AS depth FROM public.wa_message_log
              WHERE wml_id = ${row.wml_id}::uuid AND wml_company_id = ${row.wml_company_id}::uuid
             UNION
             SELECT l.wml_id, l.wml_retry_of, up.depth + 1 FROM public.wa_message_log l
               JOIN up ON l.wml_id = up.wml_retry_of
              WHERE l.wml_company_id = ${row.wml_company_id}::uuid AND up.depth < 50)
      SELECT l.wml_id FROM public.wa_message_log l
       WHERE l.wml_id = (SELECT wml_id FROM up ORDER BY depth DESC LIMIT 1)
         AND l.wml_company_id = ${row.wml_company_id}::uuid
         FOR UPDATE OF l`;
  }

  /** Every try of one message: up the retry_of links to the first, then down. */
  private async chain(client: Raw, row: LogRow): Promise<LogRow[]> {
    return client.$queryRaw<LogRow[]>`
      WITH RECURSIVE up AS (
             SELECT wml_id, wml_retry_of, 0 AS depth FROM public.wa_message_log
              WHERE wml_id = ${row.wml_id}::uuid AND wml_company_id = ${row.wml_company_id}::uuid
             UNION
             SELECT l.wml_id, l.wml_retry_of, up.depth + 1 FROM public.wa_message_log l
               JOIN up ON l.wml_id = up.wml_retry_of
              WHERE l.wml_company_id = ${row.wml_company_id}::uuid AND up.depth < 50),
           root AS (SELECT wml_id FROM up WHERE wml_retry_of IS NULL),
           down AS (
             SELECT wml_id, 0 AS depth FROM root
             UNION
             SELECT l.wml_id, down.depth + 1 FROM public.wa_message_log l
               JOIN down ON l.wml_retry_of = down.wml_id
              WHERE l.wml_company_id = ${row.wml_company_id}::uuid
                AND l.wml_kind = ${row.wml_kind} AND down.depth < 50)
      SELECT l.*, NULL::text AS doc_status FROM public.wa_message_log l
       WHERE l.wml_id IN (SELECT wml_id FROM down) AND l.wml_company_id = ${row.wml_company_id}::uuid
       ORDER BY l.wml_try_no, l.wml_created_on`;
  }
}

function newest(tries: Try[], which: (t: Try) => boolean): Try | null {
  return tries.filter(which).reduce<Try | null>(
    (a, t) => (!a || +t.wml_created_on > +a.wml_created_on || (+t.wml_created_on === +a.wml_created_on && t.wml_try_no > a.wml_try_no) ? t : a),
    null,
  );
}

function refuseFor(t: Try, revision: number | undefined, code: string, field: string, text: string): never {
  waRefuse(code, `Message ${t.wml_id} (try ${t.wml_try_no}) ${text}`, field, {
    status: t.wml_status,
    latestWmlId: t.wml_id,
    latestAccYear: t.wml_acc_year,
    ...(revision === undefined ? {} : { changedSince: changedSince(t, revision) }),
  });
}

/** What went is an older revision than the bill has now. Unknown (an order, an old or a cleared row) = no. */
export function changedSince(row: { wml_params: unknown }, revision: number | undefined): boolean {
  const sent = (row.wml_params as Record<string, unknown> | null)?.[WA_REVISION_MARK];
  return typeof sent === 'number' && revision !== undefined && revision > sent;
}

/** Review S5 — the row's number was typed in the send popup (WA_POPUP_PHONE_MARK in wml_params). */
export function typedInPopup(row: { wml_phone_source: string | null; wml_phone: string | null; wml_params: unknown }): boolean {
  const params = row.wml_params;
  return (
    row.wml_phone_source === 'TYPED' &&
    !!row.wml_phone &&
    typeof params === 'object' &&
    params !== null &&
    !Array.isArray(params) &&
    (params as Record<string, unknown>)[WA_POPUP_PHONE_MARK] === true
  );
}
