import type { Prisma } from '@prisma/client';
import type { GstinHolderKind } from '../party/party-gstin-duplicate';
import { nameKey } from '../party/party-name-offer';
import { MAX_SHOWN } from './import-problems';

/**
 * Supplier Import plan rev 1 §5.0 (P1-E) — the lookup parts every master import shares, moved
 * out of customer-import.rows.ts / .lookups.ts unchanged: matching a cell against a master list
 * (case and spaces ignored), a State cell, and who holds the file's GSTINs (in bulk).
 */

type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;

export type Match<T> = { kind: 'OK'; entry: T } | { kind: 'NONE' } | { kind: 'MANY' };

/** The one entry whose keys (name, short name, alias …) equal `value`; NONE / MANY otherwise. */
export function matchOne<T>(
  value: string,
  entries: readonly T[],
  keysOf: (entry: T) => (string | null)[],
  idOf: (entry: T) => string,
): Match<T> {
  const key = nameKey(value);
  const hits = new Map<string, T>();
  for (const entry of entries) {
    if (keysOf(entry).some((k) => k !== null && nameKey(k) === key)) {
      hits.set(idOf(entry), entry);
    }
  }
  if (hits.size === 0) {
    return { kind: 'NONE' };
  }
  if (hits.size > 1) {
    return { kind: 'MANY' };
  }
  return { kind: 'OK', entry: [...hits.values()][0] };
}

/**
 * Name first (review 12-12, user's answer): an exact name match wins; the other keys (short name,
 * alias) are tried only when no entry has that name. So a value picked from the template's Lists
 * sheet (the names) is never ambiguous with another entry's short name. Two entries with the same
 * name stay MANY.
 */
export function matchNameFirst<T>(
  value: string,
  entries: readonly T[],
  nameOf: (entry: T) => string | null,
  otherKeysOf: (entry: T) => (string | null)[],
  idOf: (entry: T) => string,
): Match<T> {
  const byName = matchOne(value, entries, (entry) => [nameOf(entry)], idOf);
  if (byName.kind !== 'NONE') {
    return byName;
  }
  return matchOne(value, entries, otherKeysOf, idOf);
}

/** A GST state (fixed.state_codes). */
export interface ImportStateEntry {
  code: string;
  name: string;
  active: boolean;
}

/** A State cell: its 2-digit code ("33", 33, "9" → "09", "33 · Tamil Nadu") or its name. */
export function matchState<T extends ImportStateEntry>(value: string, states: readonly T[]): Match<T> {
  const coded = /^(\d{1,2})(?:\s*[·.\-–]\s*.*)?$/.exec(value.trim());
  if (coded) {
    const code = coded[1].padStart(2, '0');
    const state = states.find((entry) => entry.code === code);
    return state ? { kind: 'OK', entry: state } : { kind: 'NONE' };
  }
  return matchOne(value, states, (state) => [state.name], (state) => state.code);
}

/** Every live state; `active` ones go in the template's list. */
export async function loadStates(client: RawClient): Promise<ImportStateEntry[]> {
  return client.$queryRaw<ImportStateEntry[]>`
      SELECT btrim(state_code) AS code, btrim(state_name) AS name, coalesce(is_active, true) AS active
        FROM fixed.state_codes
       WHERE is_deleted = false
       ORDER BY state_code`;
}

export interface GstinHolderEntry {
  gstin: string;
  id: string;
  name: string;
  kind: GstinHolderKind;
}

const GSTIN_HOLDER_WORD: Record<GstinHolderEntry['kind'], string> = {
  SUPPLIER: 'supplier',
  CUSTOMER: 'customer',
  LEDGER: 'ledger',
};

/** `supplier "X", customer "Y"` (at most 3, then "and N more"), as gstinInUseRefusal says it. */
export function gstinHoldersText(holders: readonly GstinHolderEntry[]): string {
  const named = holders
    .slice(0, MAX_SHOWN)
    .map((h) => `${GSTIN_HOLDER_WORD[h.kind]} "${h.name}"`)
    .join(', ');
  return holders.length > MAX_SHOWN ? `${named} and ${holders.length - MAX_SHOWN} more` : named;
}

/** The live parties of the company (or shared) holding any of `gstins` (findGstinHolders, in bulk). */
export async function loadGstinHolders(
  client: RawClient,
  companyId: string,
  gstins: readonly string[],
): Promise<Map<string, GstinHolderEntry[]>> {
  const keys = [...new Set(gstins.map((g) => g.trim().toUpperCase()).filter(Boolean))];
  const out = new Map<string, GstinHolderEntry[]>();
  if (keys.length === 0) {
    return out;
  }
  const rows = await client.$queryRaw<{ gstin: string; id: string; name: string | null; kind: GstinHolderKind }[]>`
    SELECT x.gstin, x.id, x.name, x.kind
      FROM (
        SELECT upper(btrim(s.sup_gst_no)) AS gstin, s.sup_id AS id, s.sup_name AS name,
               'SUPPLIER' AS kind, s.sup_company_id AS company_id, 1 AS pref
          FROM purchase.suppliers s
         WHERE s.sup_is_deleted = false AND upper(btrim(s.sup_gst_no)) = ANY(${keys}::text[])
        UNION ALL
        SELECT upper(btrim(c.cus_gst_no)), c.cus_id, c.cus_name, 'CUSTOMER', c.cus_company_id, 2
          FROM sales.customers c
         WHERE c.cus_is_deleted = false AND upper(btrim(c.cus_gst_no)) = ANY(${keys}::text[])
        UNION ALL
        SELECT upper(btrim(l.led_gstin_no)), l.led_id, l.led_name, 'LEDGER', l.led_company_id, 3
          FROM accounts.acc_ledger_master l
         WHERE l.led_is_deleted = false AND upper(btrim(l.led_gstin_no)) = ANY(${keys}::text[])
      ) x
     WHERE x.company_id IS NULL OR x.company_id = ${companyId}::uuid
     ORDER BY x.gstin, x.pref, x.name`;
  const seen = new Set<string>();
  for (const row of rows) {
    // One entry per id: a supplier or customer is named as such, not again as its ledger.
    const key = `${row.gstin}|${row.id}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    const list = out.get(row.gstin) ?? [];
    list.push({ gstin: row.gstin, id: row.id, name: row.name ?? '', kind: row.kind });
    out.set(row.gstin, list);
  }
  return out;
}
