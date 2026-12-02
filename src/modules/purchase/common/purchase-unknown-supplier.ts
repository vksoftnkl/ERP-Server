import { Prisma } from '@prisma/client';
import { PUR, purRefuseMany, type PurErrorDetail } from './purchase.errors';

/**
 * The placeholder supplier — "SUPPLIER NOT KNOWN" (Pending GRNs plan v3 §4.3 S-B, decisions N1 / N4, user 2026-12-02).
 *
 * A shared supplier (no company) the admin creates once and names in the company setting
 * `purchase.grn_unknown_supplier_id`. A GRN may be posted under it when the real supplier is not known at the gate; the
 * bill that takes such a GRN re-points it to the bill's supplier at its post. It is NEVER a party of a money document
 * (PO, bill, return, Shortage Receipt, payments, journals, debit / credit notes, opening balance): its ledger stays at zero.
 * None set = no placeholder, and every rule here is off.
 *
 * Two readings, one place:
 *  - `unknownSupplierId` — the EFFECTIVE setting of one company / branch (fn_app_settings_effective, as
 *    loadPurchaseSettings reads the purchase.* keys): what a GRN / bill of that company treats as the placeholder;
 *  - `unknownSupplierLedgers` — which of some ledger ids ANY live override of the key names (every company, any scope):
 *    the guards on money documents and the voucher backstop, where a party is refused whichever company names it.
 */
export const GRN_UNKNOWN_SUPPLIER_KEY = 'purchase.grn_unknown_supplier_id';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** A stored value as an id: trimmed, lower case; blank / not a uuid = none. */
export function placeholderIdOf(value: string | null | undefined): string | null {
  const v = (value ?? '').trim().toLowerCase();
  return UUID.test(v) ? v : null;
}

/** Same id, any case. */
export const sameId = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/** The company's (branch's) effective placeholder supplier id, or null when none is set (or the key is not defined yet). */
export async function unknownSupplierId(db: Db, companyId: string, branchId: string | null): Promise<string | null> {
  const [r] = await db.$queryRaw<{ value: string | null }[]>`
    SELECT out_effective_value AS value
      FROM public.fn_app_settings_effective(${companyId}::uuid, ${branchId}::uuid, NULL::uuid, NULL::uuid)
     WHERE out_asd_key = ${GRN_UNKNOWN_SUPPLIER_KEY}`;
  return placeholderIdOf(r?.value);
}

/** The effective placeholder with its name (the trail's "SUPPLIER NOT KNOWN → …" and the transport band's from-name). */
export async function unknownSupplier(db: Db, companyId: string, branchId: string | null): Promise<{ id: string; name: string } | null> {
  const id = await unknownSupplierId(db, companyId, branchId);
  if (!id) return null;
  const [s] = await db.$queryRaw<{ sup_name: string }[]>`SELECT sup_name FROM purchase.suppliers WHERE sup_id = ${id}::uuid`;
  return { id, name: s?.sup_name ?? 'SUPPLIER NOT KNOWN' };
}

/** Which of `ids` a live override of the key names (any company, any scope) — lower-case ids. */
export async function unknownSupplierLedgers(db: Db, ids: readonly (string | null | undefined)[]): Promise<Set<string>> {
  const want = [...new Set(ids.map((x) => placeholderIdOf(x)).filter((x): x is string => !!x))];
  if (!want.length) return new Set();
  const rows = await db.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT lower(btrim(v.asv_value)) AS id
      FROM public.app_setting_value v
     WHERE v.asv_setting_key = ${GRN_UNKNOWN_SUPPLIER_KEY} AND NOT v.asv_is_deleted
       AND lower(btrim(v.asv_value)) = ANY(${want}::text[])`;
  return new Set(rows.map((r) => r.id));
}

/** True when any live override of the key names this ledger (S-B, "where there is no company context"). */
export async function isUnknownSupplierLedger(db: Db, ledId: string | null | undefined): Promise<boolean> {
  return (await unknownSupplierLedgers(db, [ledId])).size > 0;
}

/** The refusal's detail (422 PUR_UNKNOWN_SUPPLIER_NOT_HERE). */
export function unknownSupplierNotHere(field: string): PurErrorDetail {
  return { field, code: PUR.UNKNOWN_SUPPLIER_NOT_HERE,
    message: 'SUPPLIER NOT KNOWN is only for goods received on a GRN — pick the real supplier.' };
}

/**
 * N4 — 422 PUR_UNKNOWN_SUPPLIER_NOT_HERE when any of the named parties / ledgers is the placeholder. `parties` pairs each
 * id with the field it came from; every hit is listed (one error per field).
 */
export async function assertNotUnknownSupplier(db: Db, parties: readonly { id: string | null | undefined; field: string }[]): Promise<void> {
  const hits = await unknownSupplierLedgers(db, parties.map((p) => p.id));
  if (!hits.size) return;
  const errors = parties.filter((p) => { const id = placeholderIdOf(p.id); return !!id && hits.has(id); }).map((p) => unknownSupplierNotHere(p.field));
  purRefuseMany(errors[0].message, errors);
}
