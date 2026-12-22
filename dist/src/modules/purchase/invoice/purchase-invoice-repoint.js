"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.grnTakeable = grnTakeable;
exports.repointGrnsOf = repointGrnsOf;
exports.lockGrnsOfLines = lockGrnsOfLines;
exports.repointPlaceholderGrns = repointPlaceholderGrns;
const purchase_errors_1 = require("../common/purchase.errors");
const purchase_doc_helpers_1 = require("../common/purchase-doc.helpers");
const purchase_unknown_supplier_1 = require("../common/purchase-unknown-supplier");
const purchase_savepoint_1 = require("../common/purchase-savepoint");
function grnTakeable(grnSupplierId, billSupplierId, placeholderId) {
    return (0, purchase_unknown_supplier_1.sameId)(grnSupplierId, billSupplierId) || (!!placeholderId && (0, purchase_unknown_supplier_1.sameId)(grnSupplierId, placeholderId));
}
function repointGrnsOf(facts, placeholderId, billSupplierId) {
    if (!placeholderId || (0, purchase_unknown_supplier_1.sameId)(placeholderId, billSupplierId))
        return [];
    const out = new Map();
    for (const f of facts) {
        if (!(0, purchase_unknown_supplier_1.sameId)(f.grn_supplier_id, placeholderId) || out.has(f.grn_id))
            continue;
        out.set(f.grn_id, { grnId: f.grn_id, accYear: f.gri_acc_year.trim(), refno: f.grn_refno });
    }
    return [...out.values()].sort((a, b) => a.refno.localeCompare(b.refno));
}
async function lockGrnsOfLines(tx, griIds) {
    if (!griIds.length)
        return;
    await tx.$queryRaw `
    SELECT g.grn_id FROM purchase.pur_grn g
     WHERE (g.grn_id, g.grn_acc_year) IN (SELECT gri.gri_grn_id, gri.gri_acc_year FROM purchase.pur_grn_item gri WHERE gri.gri_id = ANY(${[...new Set(griIds)]}::uuid[]))
     ORDER BY g.grn_id FOR UPDATE OF g`;
}
async function repointPlaceholderGrns(tx, a) {
    if (!a.grns.length)
        return;
    await (0, purchase_doc_helpers_1.assertSupplierOfCompany)(tx, a.supplier.id, a.companyId);
    const P = a.placeholder.id, X = a.supplier.id, now = new Date();
    for (const g of a.grns) {
        const [hdr] = await tx.$queryRaw `
      UPDATE purchase.pur_grn SET grn_supplier_id = ${X}::uuid, grn_modified_by = ${a.actor}, grn_modified_on = ${now}
       WHERE grn_id = ${g.grnId}::uuid AND grn_acc_year = ${g.accYear}::bpchar AND grn_supplier_id = ${P}::uuid
         AND grn_status = 'POSTED' AND NOT grn_is_deleted
      RETURNING grn_company_id, grn_branch_id, grn_device_id`;
        if (!hdr)
            (0, purchase_errors_1.purConflict)(`${g.refno} is no longer under SUPPLIER NOT KNOWN — another bill took it. Open the bill again.`, purchase_errors_1.PUR.GRN_MISMATCH, 'lines');
        const labelled = await (0, purchase_savepoint_1.withUniqueFallback)(tx, 'grn_repoint_label', () => tx.$queryRaw `
      UPDATE accounts.acc_voucher_header h SET avh_party_id = ${X}::uuid, avh_modified_by = ${a.actor}, avh_modified_on = ${now}
       WHERE h.avh_src_module = 'PURCHASE' AND h.avh_src_doc_type = 'GRN' AND h.avh_src_doc_id = ${g.grnId}::uuid
         AND h.avh_acc_year = ${g.accYear}::char(9) AND (h.avh_party_id IS NULL OR h.avh_party_id = ${P}::uuid)
         AND NOT EXISTS (
           SELECT 1 FROM accounts.acc_voucher_header o
            WHERE o.avh_company_id = h.avh_company_id AND o.avh_party_id = ${X}::uuid AND o.avh_voucher_type_id = h.avh_voucher_type_id
              AND o.avh_acc_year = h.avh_acc_year AND o.avh_doc_refno = h.avh_doc_refno AND o.avh_voucher_id <> h.avh_voucher_id
              AND NOT o.avh_is_deleted AND o.avh_voucher_status <> 'CANCELLED')
      RETURNING h.avh_voucher_id AS id`, async () => []);
        let labelNote = '';
        if (!labelled.length) {
            const [held] = await tx.$queryRaw `
        SELECT h.avh_doc_refno AS refno FROM accounts.acc_voucher_header h
         WHERE h.avh_src_module = 'PURCHASE' AND h.avh_src_doc_type = 'GRN' AND h.avh_src_doc_id = ${g.grnId}::uuid
           AND h.avh_acc_year = ${g.accYear}::char(9) AND (h.avh_party_id IS NULL OR h.avh_party_id = ${P}::uuid) AND NOT h.avh_is_deleted
         LIMIT 1`;
            if (held)
                labelNote = ` (voucher party not set: ${a.supplier.name} already has voucher ${held.refno ?? g.refno})`;
        }
        await tx.$executeRaw `
      UPDATE purchase.pur_shortage SET psh_supplier_id = ${X}::uuid, psh_modified_by = ${a.actor}, psh_modified_on = ${now}
       WHERE psh_src_doc_type = 'GRN' AND psh_src_doc_id = ${g.grnId}::uuid AND psh_supplier_id = ${P}::uuid`;
        await tx.$executeRaw `
      UPDATE public.txn_transport_detail t
         SET ttd_from_name = left(s.sup_name, 200), ttd_from_gstin = NULLIF(upper(btrim(s.sup_gst_no)), ''),
             ttd_from_addr = left(NULLIF(concat_ws(', ', NULLIF(btrim(s.sup_addr1), ''), NULLIF(btrim(s.sup_addr2), ''), NULLIF(btrim(s.sup_addr3), '')), ''), 500),
             ttd_from_place = left(NULLIF(btrim(s.sup_city), ''), 100), ttd_from_pin = NULLIF(btrim(s.sup_pincode), ''),
             ttd_from_phone = NULLIF(btrim(s.sup_phone), ''), ttd_from_stcd = NULLIF(btrim(s.sup_state_code), ''), ttd_from_addr_id = NULL,
             ttd_modified_by = ${a.actor}, ttd_modified_on = ${now}
        FROM purchase.suppliers s
       WHERE s.sup_id = ${X}::uuid AND t.ttd_doc_type = 'GRN' AND t.ttd_doc_id = ${g.grnId}::uuid AND NOT t.ttd_is_deleted
         AND t.ttd_from_name = ${a.placeholder.name}`;
        const shadows = await tx.$queryRaw `
      SELECT svh_id FROM stock.stock_voucher
       WHERE svh_link_src_module = 'PURCHASE' AND svh_link_src_doc_type = 'GRN' AND svh_link_src_doc_id = ${g.grnId}::uuid AND svh_acc_year = ${g.accYear}::bpchar`;
        const ids = shadows.map((s) => s.svh_id);
        if (ids.length) {
            await tx.$executeRaw `
        UPDATE stock.stock_voucher SET svh_supplier_id = ${X}::uuid,
               svh_party_ref = CASE WHEN lower(btrim(svh_party_ref)) = ${P} THEN ${X} ELSE svh_party_ref END,
               svh_modified_by = ${a.actor}, svh_modified_on = ${now}
         WHERE svh_id = ANY(${ids}::uuid[]) AND svh_acc_year = ${g.accYear}::bpchar AND svh_supplier_id = ${P}::uuid`;
            await tx.$executeRaw `
        UPDATE stock.stock_voucher_item SET svi_supplier_id = ${X}::uuid, svi_modified_by = ${a.actor}, svi_modified_on = ${now}
         WHERE svi_voucher_id = ANY(${ids}::uuid[]) AND svi_acc_year = ${g.accYear}::bpchar AND svi_supplier_id = ${P}::uuid`;
            await tx.$executeRaw `
        UPDATE stock.stock_ledger SET sml_party_id = ${X}::uuid
         WHERE sml_src_doc_id = ANY(${ids}::uuid[]) AND sml_acc_year = ${g.accYear}::bpchar AND sml_party_id = ${P}::uuid`;
        }
        await (0, purchase_doc_helpers_1.statusLog)(tx, { companyId: hdr.grn_company_id, branchId: hdr.grn_branch_id, accYear: g.accYear, docType: purchase_doc_helpers_1.TxnStatusDocType.GRN, docId: g.grnId, refno: g.refno,
            event: purchase_doc_helpers_1.TxnStatusEvent.SUPPLIER_SET, from: 'POSTED', to: 'POSTED', actor: a.actor, deviceId: a.deviceId,
            remarks: `${a.placeholder.name} → ${a.supplier.name} by bill ${a.billRefno}${labelNote}`.slice(0, 250) });
    }
}
//# sourceMappingURL=purchase-invoice-repoint.js.map