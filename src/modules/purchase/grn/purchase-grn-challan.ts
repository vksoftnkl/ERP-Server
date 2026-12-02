import { Prisma } from '@prisma/client';
import { wordingFor } from 'src/common/error-wording/error-wording';
import { PUR, purConflictMany } from '../common/purchase.errors';

/**
 * D6 (user 2026-12-02, GRN test PN-B09): the supplier's challan / invoice number already on ANOTHER GRN of the same
 * supplier in the same company (any branch, any year), not cancelled, not deleted — compared without case or spaces —
 * is a warning, not a block. The save / post is refused once with 409 PUR_GRN_CHALLAN_DUPLICATE, `confirmable: true`,
 * naming the other GRN(s) by number and date (`holders[]`); the screen asks "Save anyway?" and re-sends with
 * challanDupConfirmed: true. The shape is PARTY_GSTIN_IN_USE's (common/party/party-gstin-duplicate.ts).
 *
 * Each number is matched against the same field of the other GRNs: challan no with challan no, supplier invoice no with
 * supplier invoice no (the Purchase Note screen keys one "Challan / Inv" box into challanNo).
 */
export type GrnDocNoField = 'header.challanNo' | 'header.supplierInvNo';

export interface GrnChallanHolder {
  grnId: string;
  accYear: string;
  refno: string;
  /** YYYY-MM-DD */
  docDate: string;
  status: string;
  /** The number as that GRN carries it. */
  number: string;
}

type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** Upper case, every space out; '' = none. */
export function normalizeDocNo(v: string | null | undefined): string {
  return (v ?? '').replace(/\s+/g, '').toUpperCase();
}

/** 2026-11-25 → 25/11/2026. */
const dmy = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

/** Up to 5 other live GRNs of the supplier (company-wide) carrying `number` in `field`, newest first. */
export async function findChallanHolders(db: Db, a: { companyId: string; supplierId: string; field: GrnDocNoField; number: string; excludeGrnId?: string | null }): Promise<GrnChallanHolder[]> {
  const norm = normalizeDocNo(a.number);
  if (!norm) return [];
  // identifiers fixed here, never from input
  const col = Prisma.raw(a.field === 'header.challanNo' ? 'g.grn_challan_no' : 'g.grn_supplier_inv_no');
  const rows = await db.$queryRaw<{ grn_id: string; acc_year: string; refno: string; doc_date: string; status: string; num: string }[]>(Prisma.sql`
    SELECT g.grn_id, btrim(g.grn_acc_year) AS acc_year, g.grn_refno AS refno, to_char(g.grn_doc_date, 'YYYY-MM-DD') AS doc_date, g.grn_status AS status, ${col} AS num
      FROM purchase.pur_grn g
     WHERE g.grn_company_id = ${a.companyId}::uuid AND g.grn_supplier_id = ${a.supplierId}::uuid
       AND NOT g.grn_is_deleted AND g.grn_status <> 'CANCELLED'
       AND upper(regexp_replace(${col}, '[[:space:]]', '', 'g')) = ${norm}
       AND (${a.excludeGrnId ?? null}::uuid IS NULL OR g.grn_id <> ${a.excludeGrnId ?? null}::uuid)
     ORDER BY g.grn_doc_date DESC, g.grn_created_on DESC
     LIMIT 5`);
  return rows.map((r) => ({ grnId: r.grn_id, accYear: r.acc_year, refno: r.refno, docDate: r.doc_date, status: r.status, number: r.num }));
}

/** "GRN/…/00647 (25/11/2026)", "A (…), B (…) and 2 more" — at most 3 named. */
export function holdersText(holders: readonly GrnChallanHolder[]): string {
  const named = holders.slice(0, 3).map((h) => `${h.refno} (${dmy(h.docDate)})`);
  const more = holders.length > 3 ? ` and ${holders.length - 3} more` : '';
  return named.length > 1 ? `${named.slice(0, -1).join(', ')}${more ? ', ' : ' and '}${named[named.length - 1]}${more}` : `${named[0] ?? ''}${more}`;
}

/** The 409 detail: field, code, message, the catalogue words with the GRN(s) named, `confirmable: true`, `holders[]`. */
export function challanDuplicateRefusal(field: GrnDocNoField, number: string, holders: readonly GrnChallanHolder[]) {
  const what = field === 'header.challanNo' ? 'Challan' : 'Supplier invoice';
  const on = holdersText(holders);
  const detail = { field, code: PUR.GRN_CHALLAN_DUPLICATE,
    message: `${what} ${number} of this supplier is already on ${on}. Send challanDupConfirmed: true to save anyway.` };
  const words = wordingFor(detail);
  return { ...detail, ...(words ? { user: { ...words, line: `This ${field === 'header.challanNo' ? 'challan' : 'invoice'} no is already on ${on}.` } } : {}),
           confirmable: true as const, holders: [...holders] };
}

/**
 * Refuses (409, confirmable) when any number sent is already on another GRN of the supplier — unless confirmed. One
 * error per field that clashes. A draft with no supplier yet is not checked (its post is).
 */
export async function assertChallanFree(db: Db, a: { companyId: string; supplierId: string | null; challanNo?: string | null; supplierInvNo?: string | null;
                                                    excludeGrnId?: string | null; confirmed?: boolean; fields?: readonly GrnDocNoField[] }): Promise<void> {
  if (a.confirmed === true || !a.supplierId) return;
  const ask = a.fields ?? ['header.challanNo', 'header.supplierInvNo'];
  const errors: ReturnType<typeof challanDuplicateRefusal>[] = [];
  for (const [field, number] of [['header.challanNo', a.challanNo], ['header.supplierInvNo', a.supplierInvNo]] as const) {
    if (!ask.includes(field) || !normalizeDocNo(number)) continue;
    const holders = await findChallanHolders(db, { companyId: a.companyId, supplierId: a.supplierId, field, number: number!, excludeGrnId: a.excludeGrnId });
    if (holders.length) errors.push(challanDuplicateRefusal(field, number!.trim(), holders));
  }
  if (errors.length) purConflictMany(errors[0].message, errors);
}

/**
 * Which numbers a save asks about (D6: on a draft save and on a post): all of them on a new GRN and on a post of a draft;
 * on a re-save of a draft or an amend only a number (or the supplier) that changed — the operator already answered for
 * the one he saved (the GSTIN rule, gstinCheckNeeded).
 */
export function challanFieldsToAsk(stored: { supplierId: string | null; challanNo: string | null; supplierInvNo: string | null; status: string } | null,
                                   next: { supplierId: string | null; challanNo?: string | null; supplierInvNo?: string | null; post: boolean }): GrnDocNoField[] {
  const all: GrnDocNoField[] = ['header.challanNo', 'header.supplierInvNo'];
  if (!stored || (next.post && stored.status === 'DRAFT')) return all;
  if ((stored.supplierId ?? '').toLowerCase() !== (next.supplierId ?? '').toLowerCase()) return all;
  return all.filter((f) => f === 'header.challanNo'
    ? normalizeDocNo(next.challanNo) !== normalizeDocNo(stored.challanNo)
    : normalizeDocNo(next.supplierInvNo) !== normalizeDocNo(stored.supplierInvNo));
}
