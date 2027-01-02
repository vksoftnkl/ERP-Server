import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AuditLogService } from '../audit-log/audit-log.service';
import { istIso } from '../txn-date/business-day';
import { ledgerHistory, ledgersWithNumbers, stoppedNumbers, usableNumbers } from './wa-consent';
import { dmy } from './wa-doc-facts';
import { WA_HOUSE_CODES, waRefuse } from './wa-errors';
import { phoneOf } from './wa-offer.rule';
import { normalisedOrNull, stopKey, stopNumber } from './wa-phone';
import { WaStore, type WaActor } from './wa-store.service';
import { WA_CODES, WA_MENU, WA_STOP_CLOCK_MS } from './wa.constants';

type Tx = Prisma.TransactionClient;

const TX_OPTIONS = { maxWait: 10_000, timeout: 20_000 };
const CARDS = {
  customer: { menuId: WA_MENU.CUSTOMER, prefix: 'CUSTOMER' },
  supplier: { menuId: WA_MENU.SUPPLIER, prefix: 'PURCHASE_SUPPLIER' },
} as const;

/** What the two /whatsapp/parties routes answer. */
export interface WaStopState {
  stopped: boolean;
  /** Since when, the earliest day of all that stops him. */
  stoppedOn: string | null;
  /** 14/12/2026 */
  stoppedOnText: string | null;
  /** The numbers that typed STOP; empty when only the date on the ledger is left. */
  numbers: string[];
  /** Other customers and suppliers with one of these numbers. */
  sameNumber: number;
  /**
   * He himself has no STOP date and the number a send would use is free: only another number of his is stopped. Never with
   * `phone`, which asks about that number.
   */
  otherNumberOnly: boolean;
  /** This user may press Allow again for this party: a card he may edit, in the company he works in. */
  canAllow: boolean;
}

interface StopParty {
  id: string;
  name: string;
  /** Usable ones, normalised. */
  numbers: string[];
  /** The one a send would use. */
  sendTo: string | null;
  stoppedOn: Date | null;
  /** None for a plain ledger, or one that was deleted (an old bill may still name it). */
  cards: (keyof typeof CARDS)[];
}

/**
 * Who gets no WhatsApp message (allow-again/plan.md): a number that typed STOP (public.wa_stopped_number, per company), or
 * a party whose ledger has the STOP date. The senders ask `isStopped`; here a STOP is written, shown and taken back.
 */
@Injectable()
export class WaStopService {
  constructor(
    private readonly store: WaStore,
    private readonly audit: AuditLogService,
  ) {}

  /** STOP and "Allow again" of one company, one after the other. */
  private async lock(tx: Tx, companyId: string): Promise<void> {
    await tx.$queryRaw`
      SELECT count(pg_advisory_xact_lock(hashtextextended(${`wa_stop|${companyId}`}::text, 0)))::int AS locked`;
  }

  /**
   * This number (normalised) typed STOP. SAME: it was stopped already. OVER: he typed it before the number was allowed again;
   * events can arrive late, or once more after a new install key. Certain only for a STOP not newer than one taken back, or
   * WA_STOP_CLOCK_MS older than "Allow again"; in doubt he stays stopped.
   */
  async add(tx: Tx, companyId: string, phone: string, at: Date): Promise<'NEW' | 'SAME' | 'OVER'> {
    await this.lock(tx, companyId);
    const [{ over }] = await tx.$queryRaw<{ over: boolean }[]>`
      SELECT EXISTS (SELECT 1 FROM public.wa_stopped_number
                      WHERE wsn_company_id = ${companyId}::uuid AND wsn_phone = ${stopKey(phone)} AND wsn_allowed_on IS NOT NULL
                        AND (wsn_stopped_on >= ${at} OR wsn_allowed_on >= ${new Date(at.getTime() + WA_STOP_CLOCK_MS)})
                        AND NOT wsn_is_deleted) AS over`;
    if (over) return 'OVER';
    const added = await tx.$executeRaw`
      INSERT INTO public.wa_stopped_number (wsn_company_id, wsn_phone, wsn_stopped_on, wsn_created_by)
      VALUES (${companyId}::uuid, ${stopKey(phone)}, ${at}, 'WhatsApp')
      ON CONFLICT (wsn_company_id, wsn_phone) WHERE wsn_is_active AND NOT wsn_is_deleted DO NOTHING`;
    return added > 0 ? 'NEW' : 'SAME';
  }

  /**
   * GET /whatsapp/parties/stopped. Any live company, as Price List and Ledger Statement show it (there is no list of a
   * user's companies), and any ledger of it, customer or not. A number that is no mobile number cannot have typed STOP: then only
   * the party counts. About a company the user does not work in only whether and since when, not the numbers.
   */
  async status(q: { companyId: string; partyId?: string | null; phone?: string | null }): Promise<WaStopState> {
    if (!(await this.store.companyExists(q.companyId))) {
      waRefuse(WA_HOUSE_CODES.COMPANY_NOT_FOUND, `No company ${q.companyId}`, 'companyId');
    }
    if (!q.partyId && !q.phone) {
      waRefuse(WA_CODES.BAD_NUMBER, 'partyId or phone is needed', 'phone');
    }
    const client = this.store.prisma;
    const party = q.partyId ? await this.party(client, q.companyId, q.partyId) : null;
    if (q.partyId && !party) this.noParty(q.partyId);
    const asked = q.phone ? [normalisedOrNull(q.phone)] : (party?.numbers ?? []);
    const open = await stoppedNumbers(client, q.companyId, asked);
    const days = [...open.values(), ...(party?.stoppedOn ? [party.stoppedOn] : [])];
    const first = days.length > 0 ? istIso(Math.min(...days.map((d) => d.getTime()))) : null;
    const state = {
      stopped: first !== null,
      stoppedOn: first,
      stoppedOnText: first && dmy(first).replaceAll('-', '/'),
    };
    if (!this.loginCompany(q.companyId)) {
      return { ...state, numbers: [], sameNumber: 0, otherNumberOnly: false, canAllow: false };
    }
    const numbers = [...open.keys()].sort();
    const others = await ledgersWithNumbers(client, q.companyId, numbers);
    return {
      ...state,
      numbers,
      sameNumber: others.filter((l) => l.isParty && l.id !== party?.id).length,
      otherNumberOnly:
        !q.phone && !!party?.sendTo && !party.stoppedOn && numbers.length > 0 && !open.has(party.sendTo),
      canAllow:
        party !== null &&
        !this.store.offlineSite() &&
        (await this.cardToEdit(party)) !== null,
    };
  }

  /** POST /whatsapp/parties/allow-again: the customer asked for messages again. A second press changes nothing. */
  async allowAgain(dto: { companyId: string; partyId: string; customerAsked?: unknown }): Promise<WaStopState> {
    const { companyId, partyId } = dto;
    this.store.assertMainServer();
    if (!this.loginCompany(companyId)) {
      waRefuse(WA_HOUSE_CODES.COMPANY_NOT_FOUND, 'This login works in another company', 'companyId');
    }
    if (dto.customerAsked !== true) {
      waRefuse(WA_CODES.ALLOW_AGAIN_CONFIRM, 'customerAsked must be true', 'customerAsked');
    }
    const party = await this.party(this.store.prisma, companyId, partyId);
    if (!party || party.cards.length === 0) this.noParty(partyId);
    if (!(await this.cardToEdit(party))) {
      const { menuId, prefix } = CARDS[party.cards[0]];
      await this.store.right(menuId, 'edit', 'allow WhatsApp messages again', prefix);
    }
    const actor = await this.store.actor();
    await this.store.prisma.$transaction((tx) => this.open(tx, companyId, partyId, actor), TX_OPTIONS);
    return this.status({ companyId, partyId });
  }

  private async open(tx: Tx, companyId: string, partyId: string, actor: WaActor): Promise<void> {
    await this.lock(tx, companyId);
    const party = await this.party(tx, companyId, partyId);
    if (!party) this.noParty(partyId);
    // Never before the STOP itself, whatever the clocks of the relay and this server say: it may arrive once more.
    const closed = await tx.$queryRaw<{ phone: string }[]>`
      UPDATE public.wa_stopped_number
         SET wsn_is_active = false, wsn_allowed_on = GREATEST(now(), wsn_stopped_on), wsn_allowed_by = ${actor.userId}::uuid,
             wsn_modified_on = now(), wsn_modified_by = ${actor.userName}
       WHERE wsn_company_id = ${companyId}::uuid AND wsn_phone = ANY(${party.numbers.map(stopKey)}::text[])
         AND wsn_is_active AND NOT wsn_is_deleted
      RETURNING wsn_phone AS phone`;
    const phones = closed.map((c) => stopNumber(c.phone)).sort();
    if (party.stoppedOn) {
      // His numbers without a row get a closed one, so an old STOP of his that arrives late is known to be over.
      await tx.$executeRaw`
        INSERT INTO public.wa_stopped_number (wsn_company_id, wsn_phone, wsn_stopped_on, wsn_allowed_on, wsn_allowed_by,
                                              wsn_is_active, wsn_created_by)
        SELECT ${companyId}::uuid, n.phone, ${party.stoppedOn}, GREATEST(now(), ${party.stoppedOn}), ${actor.userId}::uuid,
               false, ${actor.userName}
          FROM unnest(${party.numbers.filter((n) => !phones.includes(n)).map(stopKey)}::text[]) AS n(phone)`;
    }
    if (party.stoppedOn || phones.length > 0) await this.clearDate(tx, party, phones, actor);

    // The same phone on other cards: allowed too, unless another number of theirs is still stopped.
    const others = (await ledgersWithNumbers(tx, companyId, phones)).filter((l) => l.id !== party.id && l.stoppedOn);
    const still = await stoppedNumbers(tx, companyId, others.flatMap((l) => l.numbers));
    for (const l of others) {
      if (!l.numbers.some((n) => still.has(n))) await this.clearDate(tx, l, [], actor);
    }
  }

  /** The STOP date comes off the ledger, with one line in its history. */
  private async clearDate(
    tx: Tx,
    ledger: Pick<StopParty, 'id' | 'name' | 'stoppedOn'>,
    phones: string[],
    actor: WaActor,
  ): Promise<void> {
    if (ledger.stoppedOn) {
      await tx.$executeRaw`
        UPDATE accounts.acc_ledger_master SET led_wa_all_off_on = NULL, led_modified_on = now(),
                                                    led_modified_by = ${actor.userId}
         WHERE led_id = ${ledger.id}::uuid`;
    }
    const before = {
      ...(ledger.stoppedOn ? { ledWaAllOffOn: ledger.stoppedOn.toISOString() } : {}),
      ...(phones.length > 0 ? { waStoppedNumbers: phones.join(', ') } : {}),
    };
    const after = Object.fromEntries(Object.keys(before).map((k) => [k, null]));
    await ledgerHistory(tx, this.audit, ledger, before, after, 'WhatsApp: allowed again, the customer asked', actor.userId);
  }

  private async party(client: Pick<Tx, '$queryRaw'>, companyId: string, partyId: string): Promise<StopParty | null> {
    const [r] = await client.$queryRaw<
      { id: string; name: string; raw: (string | null)[]; stoppedOn: Date | null; customer: boolean; supplier: boolean }[]
    >`
      SELECT l.led_id AS id, l.led_name AS name, l.led_wa_all_off_on AS "stoppedOn",
             ARRAY[l.led_whatsapp_no, l.led_phone1, l.led_phone2]::text[] AS raw,
             NOT l.led_is_deleted AND EXISTS (SELECT 1 FROM sales.customers c
                                               WHERE c.cus_id = l.led_id AND NOT c.cus_is_deleted) AS customer,
             NOT l.led_is_deleted AND EXISTS (SELECT 1 FROM purchase.suppliers s
                                               WHERE s.sup_id = l.led_id AND NOT s.sup_is_deleted) AS supplier
        FROM accounts.acc_ledger_master l
       WHERE l.led_id = ${partyId}::uuid
         AND (l.led_company_id = ${companyId}::uuid OR l.led_company_id IS NULL)`;
    if (!r) return null;
    const { raw, customer, supplier, ...rest } = r;
    const [whatsapp, phone1, phone2] = raw;
    const send = phoneOf({ whatsapp, phone1, phone2 });
    return {
      ...rest,
      numbers: usableNumbers(raw),
      sendTo: send.ok ? send.phone : null,
      cards: [...(customer ? (['customer'] as const) : []), ...(supplier ? (['supplier'] as const) : [])],
    };
  }

  /** The card of this party the user may edit; one is enough for a party that is both. */
  private async cardToEdit(party: StopParty): Promise<keyof typeof CARDS | null> {
    for (const card of party.cards) {
      if ((await this.store.rights(CARDS[card].menuId)).edit) return card;
    }
    return null;
  }

  private loginCompany(companyId: string): boolean {
    return companyId.toLowerCase() === this.store.loginCompanyId()?.toLowerCase();
  }

  private noParty(partyId: string): never {
    waRefuse(WA_CODES.PARTY_NOT_FOUND, `No customer or supplier ${partyId} in this company`, 'partyId');
  }
}
