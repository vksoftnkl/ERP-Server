import { Prisma } from '@prisma/client';
import type { AuditLogService } from '../audit-log/audit-log.service';
import { normalisedOrNull, stopKey, stopNumber } from './wa-phone';
import { WA_META_OFFERS_OFF } from './wa.constants';

export const WA_AUDIT_SCREEN = 'WhatsApp';
const BY = 'WhatsApp';

type Reader = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** This company's customers and the shared ones; never another company's. */
export const customersOf = (companyId: string): Prisma.Sql =>
  Prisma.sql`(c.cus_company_id = ${companyId}::uuid OR c.cus_company_id IS NULL)`;

/**
 * Takes "Agreed to get offers on WhatsApp" off these customers, with the day and a line in their history. The new day
 * makes it win over an older copy of the customer, and only a later yes of the customer counts again.
 */
export async function clearOffers(
  tx: Prisma.TransactionClient,
  audit: AuditLogService,
  companyId: string,
  custIds: string[],
  notes: string,
  /** When he said so: a later yes stands. */
  at: Date = new Date(),
): Promise<number> {
  if (custIds.length === 0) return 0;
  const cleared = await tx.$queryRaw<{ cus_id: string; cus_name: string | null }[]>`
    UPDATE sales.customers c
       SET cus_wa_offers = false, cus_wa_offers_on = now(), cus_wa_offers_by = ${BY},
           cus_modified_on = now(), cus_modified_by = ${BY}
     WHERE c.cus_id = ANY(${custIds}::uuid[]) AND c.cus_wa_offers AND ${customersOf(companyId)}
       AND (c.cus_wa_offers_on IS NULL OR c.cus_wa_offers_on <= ${at})
    RETURNING c.cus_id, c.cus_name`;
  for (const c of cleared) {
    await audit.logEntityChange(
      {
        action: 'update',
        tableName: 'customers',
        screenName: 'Customer Master',
        screenType: 'master',
        pk: c.cus_id,
        displayName: c.cus_name || c.cus_id,
        originalRecord: { cusWaOffers: true },
        modifiedRecord: { cusWaOffers: false },
        userId: null,
        notes,
      },
      tx,
    );
  }
  return cleared.length;
}

/** The customers who agreed and have this number (normalised), on the customer or on his ledger. */
export async function agreedWithNumber(
  tx: Prisma.TransactionClient,
  companyId: string,
  phone: string,
): Promise<string[]> {
  const rows = await tx.$queryRaw<{ cus_id: string; numbers: (string | null)[] }[]>`
    SELECT x.cus_id, x.numbers
      FROM (SELECT c.cus_id, ARRAY[c.cus_whatsapp_no, c.cus_phone1, c.cus_phone2,
                                   l.led_whatsapp_no, l.led_phone1, l.led_phone2]::text[] AS numbers
              FROM sales.customers c
              JOIN accounts.acc_ledger_master l ON l.led_id = c.cus_id
             WHERE c.cus_wa_offers AND ${customersOf(companyId)}) x
     WHERE EXISTS (SELECT 1 FROM unnest(x.numbers) n
                    WHERE right(regexp_replace(n, '\\D', '', 'g'), 10) = ${phone.slice(-10)})
     ORDER BY x.cus_id`;
  return rows
    .filter((r) => r.numbers.some((n) => normalisedOrNull(n) === phone))
    .map((r) => r.cus_id);
}

/** Meta 131050: whoever has this number switched off offers, so every customer with it in this company. */
export async function offersSwitchedOff(
  tx: Prisma.TransactionClient,
  audit: AuditLogService,
  companyId: string,
  custId: string | null,
  phone: string | null,
  at?: Date,
): Promise<number> {
  const same = phone ? await agreedWithNumber(tx, companyId, phone) : [];
  const custIds = [...new Set([...(custId ? [custId] : []), ...same])];
  return clearOffers(
    tx,
    audit,
    companyId,
    custIds,
    'WhatsApp: the customer switched off offers',
    at,
  );
}

/** wa_stopped_number s: nothing is sent to this number, until "Allow again" closes the row. */
const openStop = (companyId: string): Prisma.Sql =>
  Prisma.sql`s.wsn_company_id = ${companyId}::uuid AND s.wsn_is_active AND NOT s.wsn_is_deleted`;

/** Those of these numbers (normalised) that typed STOP to this company, and when. Whichever customer has them. */
export async function stoppedNumbers(
  client: Reader,
  companyId: string,
  phones: (string | null)[],
): Promise<Map<string, Date>> {
  const asked = [...new Set(phones.filter((p): p is string => p !== null))];
  if (asked.length === 0) return new Map();
  const rows = await client.$queryRaw<{ phone: string; since: Date }[]>`
    SELECT s.wsn_phone AS phone, s.wsn_stopped_on AS since
      FROM public.wa_stopped_number s
     WHERE ${openStop(companyId)} AND s.wsn_phone = ANY(${asked.map(stopKey)}::text[])`;
  return new Map(rows.map((r) => [stopNumber(r.phone), r.since]));
}

/** May nothing go to this number (normalised), or to this party? In one read, for the moment before a send. */
export async function isStopped(
  client: Reader,
  companyId: string,
  phone: string | null,
  partyId: string | null,
): Promise<boolean> {
  const [row] = await client.$queryRaw<{ stopped: boolean }[]>`
    SELECT EXISTS (SELECT 1 FROM public.wa_stopped_number s WHERE ${openStop(companyId)} AND s.wsn_phone = ${phone && stopKey(phone)}::text)
        OR EXISTS (SELECT 1 FROM accounts.acc_ledger_master l
                    WHERE l.led_id = ${partyId}::uuid AND l.led_wa_all_off_on IS NOT NULL) AS stopped`;
  return row.stopped;
}

export interface NumberLedger {
  id: string;
  name: string;
  /** All his numbers, normalised. */
  numbers: string[];
  /** The STOP date on the ledger. */
  stoppedOn: Date | null;
  /** A customer or supplier that is not deleted. */
  isParty: boolean;
}

/** The ledgers this company may use that have one of these numbers (normalised), always in the same order. */
export async function ledgersWithNumbers(
  client: Reader,
  companyId: string,
  phones: string[],
): Promise<NumberLedger[]> {
  if (phones.length === 0) return [];
  const rows = await client.$queryRaw<(Omit<NumberLedger, 'numbers'> & { raw: (string | null)[] })[]>`
    SELECT l.led_id AS id, l.led_name AS name, l.led_wa_all_off_on AS "stoppedOn",
           ARRAY[l.led_whatsapp_no, l.led_phone1, l.led_phone2]::text[] AS raw,
           (EXISTS (SELECT 1 FROM sales.customers c WHERE c.cus_id = l.led_id AND NOT c.cus_is_deleted)
            OR EXISTS (SELECT 1 FROM purchase.suppliers s WHERE s.sup_id = l.led_id AND NOT s.sup_is_deleted)) AS "isParty"
      FROM accounts.acc_ledger_master l
     WHERE NOT l.led_is_deleted AND (l.led_company_id = ${companyId}::uuid OR l.led_company_id IS NULL)
       AND EXISTS (SELECT 1 FROM unnest(ARRAY[l.led_whatsapp_no, l.led_phone1, l.led_phone2]) n
                    WHERE right(regexp_replace(n, '\\D', '', 'g'), 10) = ANY(${phones.map((p) => p.slice(-10))}::text[]))
     ORDER BY l.led_id`;
  return rows
    .map(({ raw, ...l }) => ({ ...l, numbers: usableNumbers(raw) }))
    .filter((l) => l.numbers.some((n) => phones.includes(n)));
}

/** Each usable mobile number once, normalised. */
export const usableNumbers = (raw: (string | null)[]): string[] => [
  ...new Set(raw.map(normalisedOrNull).filter((n): n is string => n !== null)),
];

/** A line in the history of a customer or supplier; without a user it was WhatsApp. */
export function ledgerHistory(
  tx: Prisma.TransactionClient,
  audit: AuditLogService,
  ledger: { id: string; name: string },
  before: Record<string, unknown>,
  after: Record<string, unknown>,
  notes: string,
  userId: string | null = null,
): Promise<void> {
  return audit.logEntityChange(
    {
      action: 'update',
      tableName: 'acc_ledger_master',
      screenName: WA_AUDIT_SCREEN,
      screenType: 'master',
      pk: ledger.id,
      displayName: ledger.name,
      originalRecord: before,
      modifiedRecord: after,
      userId,
      notes,
    },
    tx,
  );
}

/**
 * Meta 131050, the numbers that switched off offers and the last time Meta said so. Kept on the message log: it is about
 * offers only, and ends with a later yes, not with "Allow again".
 */
export async function offersOffNumbers(client: Reader, companyId: string): Promise<Map<string, Date>> {
  const rows = await client.$queryRaw<{ phone: string; off: Date }[]>`
    SELECT wml_phone AS phone, max(wml_failed_on) AS off
      FROM public.wa_message_log
     WHERE wml_company_id = ${companyId}::uuid AND wml_phone IS NOT NULL AND wml_failed_on IS NOT NULL
       AND wml_kind = 'COUPON' AND wml_meta_error_code = ${WA_META_OFFERS_OFF}::int
     GROUP BY wml_phone`;
  return new Map(rows.map((r) => [r.phone, r.off]));
}
