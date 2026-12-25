import { Prisma } from '@prisma/client';
import type { StockPostingService } from 'src/modules/stocks/posting/stock-posting.service';
import { StockVoucherSource } from 'src/modules/stocks/posting/stock-voucher.source';
import { STOCK_ADJUSTMENT_RULES } from 'src/modules/stocks/stock-adjustment/stock-adjustment.rules';
import { nextStockVoucherSlno } from 'src/modules/stocks/stock-voucher/stock-voucher-numbering.helper';
import type { PurIssue } from '../invoice/purchase-invoice-checks';
import { countIssueMessage, LIVE_COUNT, type CountResult } from '../invoice/purchase-invoice-count';
import { isoDate, SRC_MODULE, ZERO, type Tx } from './purchase-doc.helpers';
import { purRefuse } from './purchase.errors';

/** Live birds (items ticked Count with weight): what Purchase Entry and the GRN share. The rules are purchase-invoice-count.ts. */

/** meatshop.kg_per_bird_check: REFUSE, else WARN (also when empty). Not read when no line needs it. */
export async function kgPerBirdCheck(tx: Pick<Tx, '$queryRaw'>, companyId: string, branchId: string, needed: boolean): Promise<'WARN' | 'REFUSE'> {
  if (!needed) return 'WARN';
  const [row] = await tx.$queryRaw<{ value: string | null }[]>`
    SELECT out_effective_value AS value FROM public.fn_app_settings_effective(${companyId}::uuid, ${branchId}::uuid, NULL::uuid, NULL::uuid)
     WHERE out_asd_key = 'meatshop.kg_per_bird_check'`;
  return (row?.value ?? '').trim().toUpperCase() === 'REFUSE' ? 'REFUSE' : 'WARN';
}

/** The judged line's issues as strip entries. `sentField`: what the document calls the billed count (GRN: challanCount). */
export function countNotes(r: CountResult, index: number, lineNo: number, itemName: string, sentField = 'billedCount'): PurIssue[] {
  return r.issues.map((x) => ({ code: x.code, level: x.level, lineNo, field: `lines.${index}.${x.field === 'billedCount' ? sentField : x.field}`, needsRight: null,
                                message: countIssueMessage(lineNo, itemName, x), params: { ...x.params, item: itemName } }));
}

export interface DeadBirdDoc {
  docType: 'PURCHASE_BILL' | 'GRN'; docId: string; refno: string; revision: number; usrRefno: string | null; docDate: Date;
  companyId: string; branchId: string; accYear: string; deviceId: string; sessionId: string | null; godownId: string; supplierId: string | null;
  /** "purchase <no>" / "GRN <no>", for the remarks */
  label: string;
}
export interface DeadBirdRow {
  itemId: string; uomId: string; baseUomId: string; factor: Prisma.Decimal; godownId: string; lotId: string | null; batchNo: string | null;
  mfgDate: Date | null; expiryDate: Date | null; mrp: Prisma.Decimal | null; salePrice: Prisma.Decimal | null; serialNo: string | null;
  qty: Prisma.Decimal; costRate: Prisma.Decimal; count: number | null;
}

/**
 * A DAMAGE voucher (reason DEAD) behind the document for the birds that arrived dead: out of the DAMAGED bucket they were
 * received into, at what the stock cost. Posted without a ledgerSource, so the stock engine writes its accounts pair
 * (shortage ledger / stock) as for any damage write-off; Cancel and an amend take it back before the receipt.
 */
export async function writeOffDeadBirds(tx: Tx, stockPosting: StockPostingService, doc: DeadBirdDoc, rows: DeadBirdRow[], actor: string, postedOn: Date): Promise<void> {
  if (!rows.length) return;
  const { accYear, companyId, branchId } = doc;
  const [reason] = await tx.$queryRaw<{ srm_id: string }[]>`
    SELECT srm_id FROM stock.stock_reason_master
     WHERE srm_code = 'DEAD' AND srm_is_active AND NOT srm_is_deleted AND (srm_company_id IS NULL OR srm_company_id = ${companyId}::uuid)
     ORDER BY srm_company_id NULLS LAST LIMIT 1`;
  if (!reason) purRefuse('The stock reason DEAD (Dead birds) is missing or switched off. Switch it on in Stock Reasons, then post again.', LIVE_COUNT.REASON_MISSING, 'lines');
  const slno = await nextStockVoucherSlno(tx, { companyId, branchId, accYear, voucherType: 'DAMAGE', deviceId: doc.deviceId });
  const totalQty = rows.reduce((s, r) => s.plus(r.qty), ZERO);
  const [hdr] = await tx.$queryRaw<{ svh_id: string }[]>`
    INSERT INTO stock.stock_voucher (
      svh_company_id, svh_branch_id, svh_acc_year, svh_device_id, svh_session_id,
      svh_voucher_type, svh_slno, svh_refno, svh_usr_refno, svh_doc_date, svh_doc_datetime,
      svh_from_godown_id, svh_reason_id,
      svh_link_src_module, svh_link_src_doc_type, svh_link_src_doc_id, svh_link_src_acc_year,
      svh_line_count, svh_total_qty, svh_status, svh_rate_source, svh_remarks, svh_created_on, svh_created_by)
    VALUES (${companyId}::uuid, ${branchId}::uuid, ${accYear}::bpchar, ${doc.deviceId}::uuid, ${doc.sessionId}::uuid,
      'DAMAGE', ${slno}::bigint, ${`${doc.docType}/${doc.refno}/r${doc.revision}/DEAD`}, ${doc.usrRefno}, ${isoDate(doc.docDate)}::date, ${postedOn},
      ${doc.godownId}::uuid, ${reason.srm_id}::uuid,
      ${SRC_MODULE}, ${doc.docType}, ${doc.docId}::uuid, ${accYear}::bpchar,
      ${rows.length}::int, ${totalQty}::numeric, 'DRAFT', 'AVG_COST', ${`Dead birds on ${doc.label}`}, ${postedOn}, ${actor})
    RETURNING svh_id`;
  const values = rows.map((r, k) => Prisma.sql`(
    ${hdr.svh_id}::uuid, ${companyId}::uuid, ${branchId}::uuid, ${accYear}::bpchar, ${k + 1}::int, 1,
    ${r.itemId}::uuid, ${r.uomId}::uuid, ${r.baseUomId}::uuid, ${r.factor}::numeric,
    ${r.godownId}::uuid, ${r.lotId}::uuid, 'DAMAGED', ${r.batchNo}, ${r.mfgDate}::date, ${r.expiryDate}::date,
    ${r.mrp}::numeric, ${r.salePrice}::numeric, ${r.serialNo}, ${doc.supplierId}::uuid,
    ${r.qty}::numeric, ${r.qty.times(r.factor)}::numeric, ${r.costRate}::numeric, ${r.costRate}::numeric,
    ${reason.srm_id}::uuid, -1, ${`${r.count} dead on ${doc.label}`}, ${postedOn}, ${actor})`);
  await tx.$executeRaw`
    INSERT INTO stock.stock_voucher_item (
      svi_voucher_id, svi_company_id, svi_branch_id, svi_acc_year, svi_line_no, svi_split_no,
      svi_item_id, svi_uom_id, svi_base_uom_id, svi_to_base_factor,
      svi_godown_id, svi_lot_id, svi_bucket, svi_batch_no, svi_mfg_date, svi_expiry_date,
      svi_mrp, svi_sale_price, svi_serial_no, svi_supplier_id,
      svi_qty, svi_base_qty, svi_cost_rate, svi_cost_rate_wot,
      svi_reason_id, svi_direction, svi_remarks, svi_created_on, svi_created_by) VALUES ${Prisma.join(values)}`;
  await stockPosting.post(tx,
    new StockVoucherSource({ svhId: hdr.svh_id, accYear, companyId, branchId, rules: STOCK_ADJUSTMENT_RULES.DAMAGE }),
    { actor, postedOn });
}
