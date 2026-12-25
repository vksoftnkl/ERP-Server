import { Prisma } from '@prisma/client';
import {
  appendTxnStatusLog,
  TxnStatusDocType,
  TxnStatusEvent,
  TxnStatusSrcModule,
} from 'src/common/txn-status-log/txn-status-log.helper';
import type { StockPostingService } from 'src/modules/stocks/posting/stock-posting.service';
import { STOCK_ADJUSTMENT_RULES } from 'src/modules/stocks/stock-adjustment/stock-adjustment.rules';
import { StockVoucherSource } from 'src/modules/stocks/posting/stock-voucher.source';
import { nextStockVoucherSlno, resolveDeviceCode } from 'src/modules/stocks/stock-voucher/stock-voucher-numbering.helper';
import { assignAutoBatchNumbers } from 'src/modules/stocks/stock-voucher/stock-voucher-batch-numbering.helper';
import { syncBatchDetails } from 'src/modules/stocks/batch-detail/batch-detail.helper';
import type { StockVoucherTypeRules } from 'src/modules/stocks/stock-voucher/types/stock-voucher.types';
import { isUniqueConstraintError, violatedConstraintOf } from 'src/common/utils/module-shared.utils';
import { PUR, purConflict, purConflictMany, purRefuse } from './purchase.errors';
import type { PurIssue } from '../invoice/purchase-invoice-checks';

/**
 * What every purchase document repeats (plan-purchase-backend.md §0): the
 * device-series number, the shadow stock voucher, the bill-wise row, the status
 * log. The Purchase Invoice, GRN, PO, return and shortage receipt all number
 * through allocateDocNumber.
 */

export type Tx = Prisma.TransactionClient;
export const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
export const ZERO = D(0);
export const r2 = (v: Prisma.Decimal) => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
export const num2 = (v: Prisma.Decimal) => Number(v.toFixed(2));
export const isoDate = (d: Date) => d.toISOString().slice(0, 10);
export const dateOf = (iso: string | null | undefined) => (iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`) : null);
export const SRC_MODULE = 'PURCHASE';

/** The tables a purchase number is counted in — identifiers are fixed here, never from input. */
const NUMBER_TABLES = {
  PUR: { table: 'purchase.pur_invoice', p: 'pi' },
  PO: { table: 'purchase.pur_order', p: 'po' },
  GRN: { table: 'purchase.pur_grn', p: 'grn' },
  PRN: { table: 'purchase.pur_return', p: 'pr' },
  SHR: { table: 'purchase.pur_shortage_receipt', p: 'psr' },
} as const;
export type NumberKind = keyof typeof NUMBER_TABLES;

/**
 * `PO/2026-2027/D14/00001` — per device, under an advisory lock (offline-safe; R1 / D8).
 *
 * The next number is above BOTH what the device's own rows hold (ux_*_device_slno) and the highest number any row of
 * the table carries in this device's refno series (ux_*_refno). Until 2026-12-16 a draft re-saved from another device
 * took the row's device id along and left its number behind in the first device's series (PUR/2026-2027/D14/02490 on
 * D8): MAX by device id came back one short and every next save on D14 hit ux_pi_refno (a 500). The saves now keep the
 * device that numbered the row (as the GRN did); the refno side covers rows moved before that.
 */
export async function allocateDocNumber(tx: Tx, kind: NumberKind, companyId: string, branchId: string, accYear: string, deviceId: string) {
  const { table, p } = NUMBER_TABLES[kind];
  const devCode = await resolveDeviceCode(tx, deviceId);
  const prefix = `${kind}/${accYear.trim()}/${devCode}/`;
  const lockKey = [kind, companyId, branchId, accYear, deviceId].join('|');
  await tx.$queryRaw`SELECT count(pg_advisory_xact_lock(hashtext('purchase_doc_no'), hashtext(${lockKey})))::int AS locked`;
  const col = (name: string) => Prisma.raw(`${p}_${name}`);
  const scope = Prisma.sql`${col('company_id')} = ${companyId}::uuid AND ${col('branch_id')} = ${branchId}::uuid AND ${col('acc_year')} = ${accYear}::bpchar`;
  const [r] = await tx.$queryRaw<{ n: bigint }[]>(Prisma.sql`
    SELECT GREATEST(
             (SELECT COALESCE(MAX(${col('slno')}), 0) FROM ${Prisma.raw(table)} WHERE ${scope} AND ${col('device_id')} = ${deviceId}::uuid),
             (SELECT COALESCE(MAX(substring(${col('refno')} FROM '[0-9]+$')::bigint), 0) FROM ${Prisma.raw(table)}
               WHERE ${scope} AND left(${col('refno')}, ${prefix.length}::int) = ${prefix})
           ) + 1 AS n`);
  const slno = BigInt(r.n);
  return { slno, refno: `${prefix}${slno.toString().padStart(5, '0')}` };
}

/** The number columns of the purchase documents: a unique clash naming one of them is a number clash. */
const NUMBER_COLUMNS = new Set<string>(Object.values(NUMBER_TABLES).flatMap(({ p }) => [`${p}_refno`, `${p}_slno`]));

/** A unique violation (P2002, or a raw write's P2010 / 23505) on a purchase document number: ux_*_refno or ux_*_device_slno. */
export function isDocNumberClash(error: unknown): boolean {
  if (!isUniqueConstraintError(error)) return false;
  return (violatedConstraintOf(error) ?? '').split(',').some((c) => NUMBER_COLUMNS.has(c.trim()));
}

/**
 * `.catch()` of a purchase save's transaction: a number clash answers 409 SEQUENCE_NUMBER_TAKEN instead of a 500; any
 * other error goes on unchanged. The transaction rolled back whole, so nothing was written and saving again draws a
 * fresh number. The allocator should never clash; this is the backstop for a number made somewhere it cannot see.
 */
export function refuseDocNumberClash(error: unknown): never {
  if (isDocNumberClash(error)) {
    purConflict('This document number is already on another document. Nothing was saved: save again.', PUR.NUMBER_TAKEN);
  }
  throw error;
}

/** Where a stored purchase document lives, and its number: what a re-save is compared with. */
export interface StoredDocPlace { companyId: string; branchId: string; refno: string | null | undefined }

const sameId = (a: string | null | undefined, b: string | null | undefined) => (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

/** True when a re-save names another company or branch than the stored row's (ids compared case-blind). */
export function isOtherBranchResave(stored: StoredDocPlace, request: { companyId: string; branchId: string }): boolean {
  return !sameId(stored.companyId, request.companyId) || !sameId(stored.branchId, request.branchId);
}

/** The PUR_DOC_OTHER_BRANCH problem (a PurErrorDetail): field "request", params {doc, branch} (the number, the stored branch's name). */
export type OtherBranchProblem = { field: string; code: string; message: string; params: { doc: string; branch: string } };

/**
 * The problem of a re-save from another company or branch than the stored row's (ids compared case-blind), or null on its
 * own company / branch (nothing read then). Never throws: the save throws it (refuseOtherBranchResave), /validate lists it
 * (otherBranchRefusals) — one wording for both.
 */
export async function otherBranchResaveProblem(db: Pick<Tx, '$queryRaw'>, stored: StoredDocPlace, request: { companyId: string; branchId: string }): Promise<OtherBranchProblem | null> {
  if (!isOtherBranchResave(stored, request)) return null;
  const [b] = await db.$queryRaw<{ name: string | null }[]>`SELECT br_name AS name FROM public.branch_master WHERE br_id = ${stored.branchId}::uuid`;
  const branch = b?.name?.trim() || 'another branch';
  const doc = (stored.refno ?? '').trim() || 'This document';
  const message = `${doc} belongs to ${branch}. Nothing was saved: open it in that branch to change it.`;
  return { field: 'request', code: PUR.DOC_OTHER_BRANCH, message, params: { doc, branch } };
}

/**
 * Owner 16-12 (option A): a purchase document saved again stays in its OWN company and branch. Until then a re-save wrote
 * the request's company / branch, so saving another branch's draft (or amending its confirmed PO / posted GRN) from another
 * branch moved the row there. Now such a re-save (draft edit, amend, save + post) is refused before anything is written:
 * 409 PUR_DOC_OTHER_BRANCH, params {doc, branch} (the number, the stored branch's name). Call it right after the locked read
 * of the stored row. New documents are not judged; /post carries no branch (it posts the stored row where it is).
 */
export async function refuseOtherBranchResave(db: Pick<Tx, '$queryRaw'>, stored: StoredDocPlace, request: { companyId: string; branchId: string }): Promise<void> {
  const problem = await otherBranchResaveProblem(db, stored, request);
  if (problem) purConflictMany(problem.message, [problem]);
}

/**
 * /validate's side of the guard (owner 16-12, A): a request naming a STORED document (null = a new one: not judged) of another
 * company / branch gets the save's PUR_DOC_OTHER_BRANCH as ONE REFUSE entry of refusals[] (field "request", lineNo null,
 * params {doc, branch}) — listed, never thrown; nothing is written. Put it first: the save refuses it before anything else.
 */
export async function otherBranchRefusals(db: Pick<Tx, '$queryRaw'>, stored: StoredDocPlace | null, request: { companyId: string; branchId: string }): Promise<PurIssue[]> {
  const problem = stored ? await otherBranchResaveProblem(db, stored, request) : null;
  return problem ? [{ code: problem.code, level: 'REFUSE', lineNo: null, field: problem.field, message: problem.message, needsRight: null, params: problem.params }] : [];
}

export interface UnitRow { iuc_id: string; iuc_item_id: string; iuc_to_base_factor: Prisma.Decimal; base_iuc_id: string; item_default_tax_id: string | null; item_hsn_code: string | null; item_name: string | null;
  /** Meat shop: Count with weight (live birds), its kg a bird limits and the road loss % allowed. */
  item_count_with_weight: boolean; item_count_min_kg: Prisma.Decimal | null; item_count_max_kg: Prisma.Decimal | null; item_shortage_pct: Prisma.Decimal | null }

export async function loadUnits(tx: Tx, uomIds: string[]): Promise<Map<string, UnitRow>> {
  const ids = [...new Set(uomIds)];
  const rows = ids.length
    ? await tx.$queryRaw<UnitRow[]>`
        SELECT iuc.iuc_id, iuc.iuc_item_id, iuc.iuc_to_base_factor, COALESCE(base.iuc_id, iuc.iuc_id) AS base_iuc_id,
               im.item_default_tax_id, im.item_hsn_code, im.item_name_en AS item_name,
               im.item_count_with_weight, im.item_count_min_kg, im.item_count_max_kg, im.item_shortage_pct
          FROM inventory.item_unit_conversion iuc
          JOIN inventory.item_master im ON im.item_id = iuc.iuc_item_id
          LEFT JOIN LATERAL (SELECT b.iuc_id FROM inventory.item_unit_conversion b
                              WHERE b.iuc_item_id = iuc.iuc_item_id AND b.iuc_is_base_unit AND NOT b.iuc_is_deleted
                              ORDER BY b.iuc_unit_slno LIMIT 1) base ON true
         WHERE iuc.iuc_id = ANY(${ids}::uuid[]) AND NOT iuc.iuc_is_deleted`
    : [];
  return new Map(rows.map((r) => [r.iuc_id, r]));
}

export async function loadTaxRates(tx: Tx, taxIds: (string | null | undefined)[]) {
  const ids = [...new Set(taxIds.filter((t): t is string => !!t))];
  const rows = ids.length
    ? await tx.$queryRaw<{ tax_id: string; tax_rate_perc: Prisma.Decimal; tax_cess_perc: Prisma.Decimal | null; tax_cess_per_unit: Prisma.Decimal | null }[]>`
        SELECT tax_id, tax_rate_perc, tax_cess_perc, tax_cess_per_unit FROM inventory.tax_rate_master WHERE tax_id = ANY(${ids}::uuid[])`
    : [];
  return new Map(rows.map((t) => [t.tax_id, t]));
}

export async function supplierRow(tx: Tx, supplierId: string) {
  const [s] = await tx.$queryRaw<{ sup_id: string; sup_name: string; sup_state_code: string | null; sup_gst_type: string | null; sup_gst_no: string | null; sup_credit_days: number | null;
                                   sup_company_id: string | null }[]>`
    SELECT sup_id, sup_name, sup_state_code, sup_gst_type, sup_gst_no, sup_credit_days, sup_company_id FROM purchase.suppliers WHERE sup_id = ${supplierId}::uuid AND NOT sup_is_deleted`;
  if (!s) purRefuse(`Supplier ${supplierId} not found`, PUR.SUPPLIER_NOT_FOUND, 'header.supplierId', 404);
  return s;
}

/**
 * D5 (user 2026-12-02, GRN test PN-J02): a supplier of ANOTHER company — sup_company_id set and not the document's — is
 * refused on a GRN (draft save, post, amend) and a PO (save, confirm, amend); a shared supplier (sup_company_id NULL)
 * passes. Null = fine.
 */
export function supplierCompanyProblem(sup: { sup_name: string; sup_company_id?: string | null } | null | undefined, companyId: string,
                                       field = 'header.supplierId'): { field: string; code: string; message: string } | null {
  if (!sup?.sup_company_id || sup.sup_company_id.toLowerCase() === companyId.toLowerCase()) return null;
  return { field, code: PUR.SUPPLIER_OTHER_COMPANY,
    message: `${sup.sup_name} is a supplier of another company — pick one of this company's suppliers, or a shared one.` };
}

/** D5 on a stored document (GRN /post, PO approve): 422 PUR_SUPPLIER_OTHER_COMPANY when its supplier is another company's. Reads the row as it is (deleted too). */
export async function assertSupplierOfCompany(tx: Pick<Tx, '$queryRaw'>, supplierId: string, companyId: string): Promise<void> {
  const [s] = await tx.$queryRaw<{ sup_name: string; sup_company_id: string | null }[]>`
    SELECT sup_name, sup_company_id FROM purchase.suppliers WHERE sup_id = ${supplierId}::uuid`;
  const p = supplierCompanyProblem(s, companyId);
  if (p) purRefuse(p.message, p.code, p.field);
}

/** A payee may be named by EMPLOYEE (loadmen): the charge is owed to that employee's staff ledger. Ids that are not employees pass through as ledgers. */
export async function payeeLedgers<P extends { partyId: string }>(tx: Tx, payees: P[], field = 'charges'): Promise<P[]> {
  const ids = payees.map((p) => p.partyId);
  if (!ids.length) return payees;
  const rows = await tx.$queryRaw<{ emp_id: string; emp_name: string; led: string | null }[]>`
    SELECT emp_id, emp_name, emp_loan_ledger_id AS led FROM public.employee_master WHERE emp_id = ANY(${ids}::uuid[])`;
  const by = new Map(rows.map((r) => [r.emp_id, r]));
  return payees.map((p, i) => {
    const e = by.get(p.partyId);
    if (!e) return p;
    if (!e.led) purRefuse(`${e.emp_name} has no staff ledger — set it on the employee before paying coolie.`, PUR.NOT_FOUND, `${field}.${i}`);
    return { ...p, partyId: e.led };
  });
}

export async function isInterState(tx: Tx, branchId: string, supplier: { sup_state_code: string | null; sup_gst_no: string | null }) {
  const [b] = await tx.$queryRaw<{ state: string | null }[]>`
    SELECT COALESCE(NULLIF(trim(b.br_state_code), ''), NULLIF(trim(c.comp_state_code), '')) AS state
      FROM public.branch_master b JOIN public.companys c ON c.comp_id = b.br_comp_id WHERE b.br_id = ${branchId}::uuid`;
  const ours = (b?.state ?? '').trim();
  const theirs = (supplier.sup_state_code ?? '').trim() || (supplier.sup_gst_no ?? '').slice(0, 2);
  return !!ours && !!theirs && ours !== theirs;
}

export async function voucherTypeId(tx: Tx, code: 'GRN' | 'PUR' | 'PRN' | 'SHR' | 'PCL'): Promise<number> {
  const [vt] = await tx.$queryRaw<{ id: number }[]>`SELECT vchr_type_id AS id FROM accounts.acc_voucher_types WHERE vchr_type_code = ${code} AND vchr_is_active LIMIT 1`;
  if (!vt) purRefuse(`Voucher type ${code} is missing (migration 20261028100000).`, PUR.VOUCHER_TYPE_MISSING);
  return vt.id;
}

// ── the shadow stock voucher ───────────────────────────────────────────────
export interface StockRow {
  itemId: string; uomId: string; baseUomId: string; factor: Prisma.Decimal;
  godownId: string; bucket: string; lotId?: string | null;
  batchNo?: string | null; mfgDate?: Date | null; expiryDate?: Date | null; mrp?: Prisma.Decimal | null; salePrice?: Prisma.Decimal | null;
  serialNo?: string | null; supplierId?: string | null;
  sizeId?: string | null; colourId?: string | null; model?: string | null;
  qty: Prisma.Decimal; freeQty: Prisma.Decimal;
  /** per BASE unit, without recoverable GST. 0 on an ISSUE = the engine prices from the lot. */
  costRate: Prisma.Decimal;
}

export function stockRules(direction: 'IN' | 'OUT', typeCode: string, display: string, txnType: string, statusDocType: TxnStatusDocType): StockVoucherTypeRules {
  const inward = direction === 'IN';
  return {
    voucherType: inward ? 'RECEIPT' : 'ISSUE', typeCode, displayName: display,
    requiresToGodown: inward, requiresFromGodown: !inward, isInward: inward, ledgerTxnTypes: [txnType],
    quantityMode: 'QTY', defaultRateSource: inward ? 'MANUAL' : 'AVG_COST', allowsCount: false, allowsToBranch: false,
    postShape: 'SIMPLE', auditScreenName: display, statusDocType,
  } as StockVoucherTypeRules;
}

/** Writes + posts the shadow voucher; returns its id and, per row (same order), the lot, svi and the cost the engine settled. */
export async function postShadowStock(
  tx: Tx, stockPosting: StockPostingService,
  doc: { companyId: string; branchId: string; accYear: string; deviceId: string; sessionId: string | null; docType: string; docId: string;
         refno: string; revision: number; usrRefno: string | null; docDate: string; supplierId: string | null; remarks: string },
  rules: StockVoucherTypeRules, rows: StockRow[], actor: string, postedOn: Date,
  /** An amend's re-post (GRN rework #15): the batch numbers the document's earlier post was given (folded) — kept with their size / colour / model. */
  opts: { keepBatches?: ReadonlySet<string> } = {},
) {
  const live = rows.filter((r) => r.qty.plus(r.freeQty).greaterThan(0));
  if (!live.length) return { svhId: null as string | null, perRow: [] as { lotId: string | null; sviId: string; cost: Prisma.Decimal; batchNo: string | null }[] };
  const inward = rules.isInward;
  // an inward of a batch-tracked item with no batch: the server's number (textile, auto_batch_no)
  const textile = inward ? await numberTextileBatches(tx, { companyId: doc.companyId, branchId: doc.branchId, accYear: doc.accYear, docDate: doc.docDate }, live, opts.keepBatches) : null;
  if (textile) live.forEach((r, k) => { r.batchNo = textile.batchNos[k]; });
  const slno = await nextStockVoucherSlno(tx, { companyId: doc.companyId, branchId: doc.branchId, accYear: doc.accYear, voucherType: rules.voucherType, deviceId: doc.deviceId });
  const total = live.reduce((s, r) => s.plus(r.qty).plus(r.freeQty), ZERO);
  const godown = live[0].godownId;
  const [hdr] = await tx.$queryRaw<{ svh_id: string }[]>`
    INSERT INTO stock.stock_voucher (
      svh_company_id, svh_branch_id, svh_acc_year, svh_device_id, svh_session_id,
      svh_voucher_type, svh_slno, svh_refno, svh_usr_refno, svh_doc_date, svh_doc_datetime,
      svh_from_godown_id, svh_to_godown_id, svh_supplier_id, svh_party_ref,
      svh_link_src_module, svh_link_src_doc_type, svh_link_src_doc_id, svh_link_src_acc_year,
      svh_line_count, svh_total_qty, svh_status, svh_rate_source, svh_remarks, svh_created_on, svh_created_by)
    VALUES (${doc.companyId}::uuid, ${doc.branchId}::uuid, ${doc.accYear}::bpchar, ${doc.deviceId}::uuid, ${doc.sessionId}::uuid,
      ${rules.voucherType}, ${slno}::bigint, ${`${doc.docType}/${doc.refno}/r${doc.revision}`}, ${doc.usrRefno}, ${doc.docDate}::date, ${postedOn},
      ${inward ? null : godown}::uuid, ${inward ? godown : null}::uuid, ${doc.supplierId}::uuid, ${doc.supplierId},
      ${SRC_MODULE}, ${doc.docType}, ${doc.docId}::uuid, ${doc.accYear}::bpchar,
      ${live.length}::int, ${total}::numeric, 'DRAFT', ${inward ? 'MANUAL' : 'AVG_COST'}, ${doc.remarks}, ${postedOn}, ${actor})
    RETURNING svh_id`;
  const values = live.map((r, k) => Prisma.sql`(
    ${hdr.svh_id}::uuid, ${doc.companyId}::uuid, ${doc.branchId}::uuid, ${doc.accYear}::bpchar, ${k + 1}::int, 1,
    ${r.itemId}::uuid, ${r.uomId}::uuid, ${r.baseUomId}::uuid, ${r.factor}::numeric,
    ${r.godownId}::uuid, ${r.lotId ?? null}::uuid, ${r.bucket}, ${r.batchNo ?? null}, ${r.mfgDate ?? null}::date, ${r.expiryDate ?? null}::date,
    ${r.mrp ?? null}::numeric, ${r.salePrice ?? null}::numeric, ${r.serialNo ?? null}, ${r.supplierId ?? null}::uuid,
    ${r.qty}::numeric, ${r.qty.times(r.factor)}::numeric, ${r.freeQty}::numeric, ${r.freeQty.times(r.factor)}::numeric,
    ${r.costRate}::numeric, ${r.costRate}::numeric, ${r.costRate}::numeric, 0::numeric, ${postedOn}, ${actor})`);
  await tx.$executeRaw`
    INSERT INTO stock.stock_voucher_item (
      svi_voucher_id, svi_company_id, svi_branch_id, svi_acc_year, svi_line_no, svi_split_no,
      svi_item_id, svi_uom_id, svi_base_uom_id, svi_to_base_factor,
      svi_godown_id, svi_lot_id, svi_bucket, svi_batch_no, svi_mfg_date, svi_expiry_date,
      svi_mrp, svi_sale_price, svi_serial_no, svi_supplier_id,
      svi_qty, svi_base_qty, svi_free_qty, svi_free_base_qty,
      svi_cost_rate, svi_cost_rate_wot, svi_landed_rate, svi_tax_perc, svi_created_on, svi_created_by) VALUES ${Prisma.join(values)}`;
  if (textile) await writeTextileDetails(tx, { companyId: doc.companyId, accYear: doc.accYear, svhId: hdr.svh_id, actor }, live, textile.numbered);
  await stockPosting.post(
    tx,
    new StockVoucherSource({ svhId: hdr.svh_id, accYear: doc.accYear, companyId: doc.companyId, branchId: doc.branchId, rules }),
    { actor, postedOn, ledgerSource: { srcModule: SRC_MODULE, srcDocType: doc.docType, srcRefno: doc.refno, partyId: doc.supplierId } },
  );
  const back = await tx.$queryRaw<{ svi_line_no: number; svi_lot_id: string | null; svi_id: string; cost: Prisma.Decimal | null; qty: Prisma.Decimal | null }[]>`
    SELECT svi.svi_line_no, svi.svi_lot_id, svi.svi_id, SUM(sml.sml_cost_value) AS cost, SUM(sml.sml_qty + sml.sml_free_qty) AS qty
      FROM stock.stock_voucher_item svi
      LEFT JOIN stock.stock_ledger sml ON sml.sml_src_doc_id = svi.svi_voucher_id AND sml.sml_acc_year = svi.svi_acc_year
           AND sml.sml_line_no = svi.svi_line_no AND sml.sml_split_no = svi.svi_split_no AND NOT sml.sml_is_reversal AND NOT sml.sml_is_deleted
     WHERE svi.svi_voucher_id = ${hdr.svh_id}::uuid AND svi.svi_acc_year = ${doc.accYear}::bpchar
     GROUP BY svi.svi_line_no, svi.svi_lot_id, svi.svi_id ORDER BY svi.svi_line_no`;
  const moved = back.reduce((s, b) => s.plus(D(b.qty)), ZERO);
  if (!moved.toDecimalPlaces(4).equals(total.toDecimalPlaces(4))) {
    throw new Error(`${PUR.STOCK_QTY_MISMATCH}: ${doc.refno} moved ${moved.toString()} against ${total.toString()}`);
  }
  // map back to the caller's rows (zero rows were skipped)
  const perRow: { lotId: string | null; sviId: string; cost: Prisma.Decimal; batchNo: string | null }[] = [];
  let k = 0;
  for (const r of rows) {
    if (!r.qty.plus(r.freeQty).greaterThan(0)) { perRow.push({ lotId: null, sviId: '', cost: ZERO, batchNo: r.batchNo ?? null }); continue; }
    const b = back[k++];
    perRow.push({ lotId: b?.svi_lot_id ?? null, sviId: b?.svi_id ?? '', cost: r2(D(b?.cost)), batchNo: r.batchNo ?? null });
  }
  return { svhId: hdr.svh_id as string | null, perRow };
}

// ── textile: the batch the server gives, and its size / colour / model (addendum 1 A2, R17) ──
export interface TextileRow { itemId: string; batchNo?: string | null; sizeId?: string | null; colourId?: string | null; model?: string | null }

/**
 * Before the shadow voucher's lines are written: a blank batch on a batch-tracked item gets
 * the next number when stock.auto_batch_no is on (CBE26-00041 …, the Opening Stock helper).
 * Size / colour / model ride only on such a number — on a typed batch they are refused.
 * Returns each row's batch (given or typed) and which rows were numbered.
 */
export async function numberTextileBatches(tx: Tx, scope: { companyId: string; branchId: string; accYear: string; docDate: string }, rows: TextileRow[],
                                           keep: ReadonlySet<string> = new Set()) {
  // a number this document was given before (an amend sends it back) is the server's own: its size / colour / model stay on it
  const given = (r: TextileRow) => !!r.batchNo?.trim() && keep.has(r.batchNo.trim().toUpperCase());
  rows.forEach((r, i) => {
    if (r.batchNo?.trim() && !given(r) && (r.sizeId || r.colourId || r.model?.trim())) {
      purRefuse(`Row ${i + 1}: size, colour and model are kept on a batch number the server gives — leave Batch blank.`, PUR.QTY_INVALID, `allocs.${i}.batchNo`);
    }
  });
  const { lines, numbered } = await assignAutoBatchNumbers(tx, scope, rows.map((r) => ({ itemId: r.itemId, batchNo: r.batchNo ?? null })));
  rows.forEach((r, i) => { if (given(r)) numbered.add(i); });
  return { batchNos: lines.map((l) => l.batchNo ?? null), numbered };
}

/** After the shadow voucher's lines are written (line k = rows[k-1]): the size / colour / model of every numbered batch. */
export async function writeTextileDetails(tx: Tx, a: { companyId: string; accYear: string; svhId: string; actor: string }, rows: TextileRow[], numbered: Set<number>) {
  if (!numbered.size) return;
  await syncBatchDetails(tx, { companyId: a.companyId, accYear: a.accYear, srcDocType: 'PURCHASE', srcDocId: a.svhId, actor: a.actor },
    rows.map((r, k) => ({ lineNo: k + 1, splitNo: 1, sizeId: r.sizeId ?? null, colourId: r.colourId ?? null, model: r.model ?? null })), numbered);
}

export async function cancelShadowStock(tx: Tx, stockPosting: StockPostingService, docType: string, docId: string, accYear: string,
                                        companyId: string, branchId: string, rules: StockVoucherTypeRules, actor: string, reason: string) {
  // the dead birds' write-off (purchase-live-birds.ts) comes back before the receipt goes
  const shadows = await tx.$queryRaw<{ svh_id: string; svh_voucher_type: string }[]>`
    SELECT svh_id, svh_voucher_type FROM stock.stock_voucher WHERE svh_link_src_module = ${SRC_MODULE} AND svh_link_src_doc_type = ${docType}
       AND svh_link_src_doc_id = ${docId}::uuid AND svh_acc_year = ${accYear}::bpchar AND svh_status = 'POSTED' AND NOT svh_is_deleted
     ORDER BY (svh_voucher_type = 'DAMAGE') DESC, svh_id`;
  for (const s of shadows) {
    await stockPosting.cancel(tx, new StockVoucherSource({ svhId: s.svh_id, accYear, companyId, branchId,
                                                              rules: s.svh_voucher_type === 'DAMAGE' ? STOCK_ADJUSTMENT_RULES.DAMAGE : rules }), { actor, reason, cancelledOn: new Date() });
  }
}

// ── bill-wise ──────────────────────────────────────────────────────────────
export async function raiseBillRow(tx: Tx, a: {
  companyId: string; branchId: string; accYear: string; partyId: string; billType: string; drCr: 'DR' | 'CR'; amount: Prisma.Decimal;
  docType: string; docId: string; voucherId: string; voucherTypeId: number; voucherNo: bigint; voucherDate: string; refno: string; refSuffix?: string | null;
  docDate: Date; dueDate?: Date | null; creditDays?: number | null; narration: string; actor: string;
}) {
  if (!a.amount.greaterThan(0)) return;
  await tx.accBillBalance.create({
    data: {
      ablCompanyId: a.companyId, ablBranchId: a.branchId, ablAccYear: a.accYear, ablPartyId: a.partyId, ablBillType: a.billType,
      ablSrcModule: SRC_MODULE, ablSrcDocType: a.docType, ablSrcDocId: a.docId, ablSrcAccYear: a.accYear,
      ablVoucherId: a.voucherId, ablVoucherTypeId: a.voucherTypeId, ablVoucherNo: a.voucherNo, ablVoucherDate: dateOf(a.voucherDate)!,
      ablVoucherRefno: a.refno, ablDocRefno: a.refSuffix ? `${a.refno}/${a.refSuffix}` : a.refno, ablDocDate: a.docDate,
      ablDueDate: a.dueDate ?? null, ablCreditDays: a.creditDays ?? 0, ablDrCr: a.drCr, ablBillAmount: r2(a.amount),
      ablNarration: a.narration, ablCreatedBy: a.actor,
    },
  });
}

export async function assertBillsUnsettled(tx: Tx, docType: string, docId: string, refno: string) {
  const [paid] = await tx.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM accounts.acc_bill_balance WHERE abl_src_module = ${SRC_MODULE} AND abl_src_doc_type = ${docType}
       AND abl_src_doc_id = ${docId}::uuid AND NOT abl_is_deleted AND (abl_alloc_amount + abl_disc_amount + abl_writeoff_amount) <> 0`;
  if (Number(paid.n) > 0) purRefuse(`${refno} is already paid or adjusted — undo that first.`, PUR.EDIT_LOCKED_PAID, 'id', 409);
}

/** A bill / GRN with a live (draft or posted) return against it cannot be cancelled — cancel the return first. */
export async function assertNoLiveReturns(tx: Tx, srcDocId: string, refno: string) {
  const rows = await tx.$queryRaw<{ pr_refno: string }[]>`
    SELECT DISTINCT pr.pr_refno FROM purchase.pur_return pr
     WHERE pr.pr_src_doc_id = ${srcDocId}::uuid AND pr.pr_status <> 'CANCELLED' AND NOT pr.pr_is_deleted
     ORDER BY 1 LIMIT 5`;
  if (rows.length) purRefuse(`${refno} has return ${rows.map((r) => r.pr_refno).join(', ')} against it — cancel the return first.`, PUR.EDIT_LOCKED_PAID, 'id', 409);
}

/** A shortage that is already part-received or closed may not vanish under its bill / GRN / return — nor under the bill that adopted it (R3). */
export async function assertShortagesUntouched(tx: Tx, srcDocId: string, refno: string) {
  const [t] = await tx.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM purchase.pur_shortage s
     WHERE (s.psh_src_doc_id = ${srcDocId}::uuid OR s.psh_bill_doc_id = ${srcDocId}::uuid) AND NOT s.psh_is_deleted
       AND (EXISTS (SELECT 1 FROM purchase.pur_shortage_receipt_item i JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
                     WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status <> 'CANCELLED')
         OR COALESCE((SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted), 0) <> 0)`;
  if (Number(t.n) > 0) purRefuse(`${refno}: a shortage of it is already received or closed — cancel that first.`, PUR.EDIT_LOCKED_PAID, 'id', 409);
}

export async function withdrawBillRows(tx: Tx, docType: string, docId: string, actor: string) {
  await tx.accBillBalance.updateMany({
    where: { ablSrcModule: SRC_MODULE, ablSrcDocType: docType, ablSrcDocId: docId, ablIsDeleted: false },
    data: { ablIsDeleted: true, ablModifiedBy: actor },
  });
}

export async function statusLog(tx: Tx, a: { companyId: string; branchId: string; accYear: string; docType: TxnStatusDocType; docId: string; refno: string;
                                              event: TxnStatusEvent; from: string | null; to: string; actor: string; deviceId?: string | null; remarks?: string | null }) {
  await appendTxnStatusLog(tx, {
    companyId: a.companyId, branchId: a.branchId, accYear: a.accYear, srcModule: TxnStatusSrcModule.PURCHASE, srcDocType: a.docType,
    srcDocId: a.docId, srcDocRefno: a.refno, event: a.event, fromStatus: a.from, toStatus: a.to, changedBy: a.actor,
    deviceId: a.deviceId ?? null, remarks: a.remarks ?? null,
  });
}

/** Item name + unit name per unit row (iuc_id) — what a loaded line shows. */
export async function unitNames(db: { $queryRaw: Tx['$queryRaw'] }, uomIds: string[]) {
  if (!uomIds.length) return new Map<string, { itemName: string; unitName: string }>();
  const rows = await db.$queryRaw<{ iuc_id: string; item_name: string; unit_name: string }[]>`
    SELECT iuc.iuc_id, im.item_name_en AS item_name, u.unit_name
      FROM inventory.item_unit_conversion iuc
      JOIN inventory.item_master im ON im.item_id = iuc.iuc_item_id
      JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
     WHERE iuc.iuc_id = ANY(${[...new Set(uomIds)]}::uuid[])`;
  return new Map(rows.map((r) => [r.iuc_id, { itemName: r.item_name, unitName: r.unit_name }]));
}

// ── ENT-15: shelf life left at receipt ─────────────────────────────────────
export interface ShelfLifeRow { lineNo: number; index: number; itemId: string; bucket?: string | null; mfgDate?: Date | null; expiryDate?: Date | null }
export interface ShelfLifeIssue { field: string; code: string; message: string }

/**
 * The SALEABLE rows that arrive with less than the minimum shelf life left
 * (purchase.shelf_life_mode / min_shelf_life_pct; the item's own
 * item_min_shelf_life_pct wins). Life left % = (expiry − receipt) ÷ (expiry − mfg),
 * or ÷ item_expiry_days when no mfg date is keyed. A row with no expiry is not
 * judged; an expired row is always an issue. Mode OFF → none.
 */
export async function shelfLifeIssues(tx: Tx, mode: 'OFF' | 'WARN' | 'REFUSE', minPct: number, receipt: string, rows: ShelfLifeRow[]): Promise<ShelfLifeIssue[]> {
  if (mode === 'OFF') return [];
  const judged = rows.filter((r) => r.expiryDate && (r.bucket ?? 'SALEABLE') === 'SALEABLE');
  if (!judged.length) return [];
  const items = await tx.$queryRaw<{ item_id: string; name: string | null; min_pct: Prisma.Decimal | null; days: number | null }[]>`
    SELECT item_id, item_name_en AS name, item_min_shelf_life_pct AS min_pct, item_expiry_days AS days
      FROM inventory.item_master WHERE item_id = ANY(${[...new Set(judged.map((r) => r.itemId))]}::uuid[])`;
  const by = new Map(items.map((i) => [i.item_id, i]));
  const day = 86400000;
  const rec = dateOf(receipt)!.getTime();
  const shown = (d: Date) => d.toISOString().slice(0, 10).split('-').reverse().join('-');
  const out: ShelfLifeIssue[] = [];
  for (const r of judged) {
    const it = by.get(r.itemId);
    const want = it?.min_pct != null ? Number(it.min_pct) : minPct;
    const exp = r.expiryDate!.getTime();
    const span = r.mfgDate && r.mfgDate.getTime() < exp ? (exp - r.mfgDate.getTime()) / day : (it?.days ?? 0);
    const leftDays = (exp - rec) / day;
    const name = it?.name ?? 'the item';
    if (leftDays < 0) {
      out.push({ field: `lines.${r.index}.allocs`, code: 'PUR_SHELF_LIFE', message: `Line ${r.lineNo}: ${name} expired on ${shown(r.expiryDate!)}.` });
      continue;
    }
    if (!(span > 0) || !(want > 0)) continue;
    const pct = Math.floor((leftDays / span) * 100);
    if (pct < want) out.push({ field: `lines.${r.index}.allocs`, code: 'PUR_SHELF_LIFE',
      message: `Line ${r.lineNo}: ${name} has ${pct} % of its shelf life left (expires ${shown(r.expiryDate!)}) — the minimum is ${want} %.` });
  }
  return out;
}

/** BigInt → string, recursively (JSON cannot carry a BigInt). */
export function jsonSafe<T>(v: T): T {
  if (typeof v === 'bigint') return v.toString() as unknown as T;
  if (Array.isArray(v)) return v.map((x) => jsonSafe(x)) as unknown as T;
  if (v && typeof v === 'object' && !(v instanceof Date) && !(v instanceof Prisma.Decimal)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = jsonSafe(x);
    return out as T;
  }
  return v;
}

export { TxnStatusDocType, TxnStatusEvent };
