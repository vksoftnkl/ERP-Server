"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.kgPerBirdCheck = kgPerBirdCheck;
exports.countNotes = countNotes;
exports.writeOffDeadBirds = writeOffDeadBirds;
const client_1 = require("@prisma/client");
const stock_voucher_source_1 = require("../../stocks/posting/stock-voucher.source");
const stock_adjustment_rules_1 = require("../../stocks/stock-adjustment/stock-adjustment.rules");
const stock_voucher_numbering_helper_1 = require("../../stocks/stock-voucher/stock-voucher-numbering.helper");
const purchase_invoice_count_1 = require("../invoice/purchase-invoice-count");
const purchase_doc_helpers_1 = require("./purchase-doc.helpers");
const purchase_errors_1 = require("./purchase.errors");
async function kgPerBirdCheck(tx, companyId, branchId, needed) {
    if (!needed)
        return 'WARN';
    const [row] = await tx.$queryRaw `
    SELECT out_effective_value AS value FROM public.fn_app_settings_effective(${companyId}::uuid, ${branchId}::uuid, NULL::uuid, NULL::uuid)
     WHERE out_asd_key = 'meatshop.kg_per_bird_check'`;
    return (row?.value ?? '').trim().toUpperCase() === 'REFUSE' ? 'REFUSE' : 'WARN';
}
function countNotes(r, index, lineNo, itemName, sentField = 'billedCount') {
    return r.issues.map((x) => ({ code: x.code, level: x.level, lineNo, field: `lines.${index}.${x.field === 'billedCount' ? sentField : x.field}`, needsRight: null,
        message: (0, purchase_invoice_count_1.countIssueMessage)(lineNo, itemName, x), params: { ...x.params, item: itemName } }));
}
async function writeOffDeadBirds(tx, stockPosting, doc, rows, actor, postedOn) {
    if (!rows.length)
        return;
    const { accYear, companyId, branchId } = doc;
    const [reason] = await tx.$queryRaw `
    SELECT srm_id FROM stock.stock_reason_master
     WHERE srm_code = 'DEAD' AND srm_is_active AND NOT srm_is_deleted AND (srm_company_id IS NULL OR srm_company_id = ${companyId}::uuid)
     ORDER BY srm_company_id NULLS LAST LIMIT 1`;
    if (!reason)
        (0, purchase_errors_1.purRefuse)('The stock reason DEAD (Dead birds) is missing or switched off. Switch it on in Stock Reasons, then post again.', purchase_invoice_count_1.LIVE_COUNT.REASON_MISSING, 'lines');
    const slno = await (0, stock_voucher_numbering_helper_1.nextStockVoucherSlno)(tx, { companyId, branchId, accYear, voucherType: 'DAMAGE', deviceId: doc.deviceId });
    const totalQty = rows.reduce((s, r) => s.plus(r.qty), purchase_doc_helpers_1.ZERO);
    const [hdr] = await tx.$queryRaw `
    INSERT INTO stock.stock_voucher (
      svh_company_id, svh_branch_id, svh_acc_year, svh_device_id, svh_session_id,
      svh_voucher_type, svh_slno, svh_refno, svh_usr_refno, svh_doc_date, svh_doc_datetime,
      svh_from_godown_id, svh_reason_id,
      svh_link_src_module, svh_link_src_doc_type, svh_link_src_doc_id, svh_link_src_acc_year,
      svh_line_count, svh_total_qty, svh_status, svh_rate_source, svh_remarks, svh_created_on, svh_created_by)
    VALUES (${companyId}::uuid, ${branchId}::uuid, ${accYear}::bpchar, ${doc.deviceId}::uuid, ${doc.sessionId}::uuid,
      'DAMAGE', ${slno}::bigint, ${`${doc.docType}/${doc.refno}/r${doc.revision}/DEAD`}, ${doc.usrRefno}, ${(0, purchase_doc_helpers_1.isoDate)(doc.docDate)}::date, ${postedOn},
      ${doc.godownId}::uuid, ${reason.srm_id}::uuid,
      ${purchase_doc_helpers_1.SRC_MODULE}, ${doc.docType}, ${doc.docId}::uuid, ${accYear}::bpchar,
      ${rows.length}::int, ${totalQty}::numeric, 'DRAFT', 'AVG_COST', ${`Dead birds on ${doc.label}`}, ${postedOn}, ${actor})
    RETURNING svh_id`;
    const values = rows.map((r, k) => client_1.Prisma.sql `(
    ${hdr.svh_id}::uuid, ${companyId}::uuid, ${branchId}::uuid, ${accYear}::bpchar, ${k + 1}::int, 1,
    ${r.itemId}::uuid, ${r.uomId}::uuid, ${r.baseUomId}::uuid, ${r.factor}::numeric,
    ${r.godownId}::uuid, ${r.lotId}::uuid, 'DAMAGED', ${r.batchNo}, ${r.mfgDate}::date, ${r.expiryDate}::date,
    ${r.mrp}::numeric, ${r.salePrice}::numeric, ${r.serialNo}, ${doc.supplierId}::uuid,
    ${r.qty}::numeric, ${r.qty.times(r.factor)}::numeric, ${r.costRate}::numeric, ${r.costRate}::numeric,
    ${reason.srm_id}::uuid, -1, ${`${r.count} dead on ${doc.label}`}, ${postedOn}, ${actor})`);
    await tx.$executeRaw `
    INSERT INTO stock.stock_voucher_item (
      svi_voucher_id, svi_company_id, svi_branch_id, svi_acc_year, svi_line_no, svi_split_no,
      svi_item_id, svi_uom_id, svi_base_uom_id, svi_to_base_factor,
      svi_godown_id, svi_lot_id, svi_bucket, svi_batch_no, svi_mfg_date, svi_expiry_date,
      svi_mrp, svi_sale_price, svi_serial_no, svi_supplier_id,
      svi_qty, svi_base_qty, svi_cost_rate, svi_cost_rate_wot,
      svi_reason_id, svi_direction, svi_remarks, svi_created_on, svi_created_by) VALUES ${client_1.Prisma.join(values)}`;
    await stockPosting.post(tx, new stock_voucher_source_1.StockVoucherSource({ svhId: hdr.svh_id, accYear, companyId, branchId, rules: stock_adjustment_rules_1.STOCK_ADJUSTMENT_RULES.DAMAGE }), { actor, postedOn });
}
//# sourceMappingURL=purchase-live-birds.js.map