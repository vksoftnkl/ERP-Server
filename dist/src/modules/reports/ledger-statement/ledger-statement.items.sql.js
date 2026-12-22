"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PURCHASE_ENTRY_MENU_ID = exports.PURCHASE_SIDE_DOC_TYPES = exports.ITEM_SOURCES = void 0;
exports.itemLinesSql = itemLinesSql;
exports.raisedBillsSql = raisedBillsSql;
exports.billSettledBySql = billSettledBySql;
exports.voucherSettlesSql = voucherSettlesSql;
const client_1 = require("@prisma/client");
exports.ITEM_SOURCES = {
    SALE_BILL: {
        table: 'sales.sale_bill_item',
        doc: 'sbi_bill_id',
        year: 'sbi_acc_year',
        deleted: 'sbi_is_deleted',
        line: 'sbi_line_no',
        item: 'sbi_item_id',
        qty: 'sbi_bill_qty',
        rate: 'sbi_rate',
        amount: 'sbi_net_amt',
        unit: 'sbi_item_unit_id',
    },
    SALE_RETURN: {
        table: 'sales.sale_return_item',
        doc: 'sri_return_id',
        year: 'sri_acc_year',
        deleted: 'sri_is_deleted',
        line: 'sri_line_no',
        item: 'sri_item_id',
        qty: 'sri_return_qty',
        rate: 'sri_rate',
        amount: 'sri_net_amt',
        unit: 'sri_item_unit_id',
    },
    DELIVERY_CHALLAN: {
        table: 'sales.sale_dc_item',
        doc: 'sdi_dc_id',
        year: 'sdi_acc_year',
        deleted: 'sdi_is_deleted',
        line: 'sdi_line_no',
        item: 'sdi_item_id',
        qty: 'sdi_dc_qty',
        rate: 'sdi_rate',
        amount: 'sdi_net_amt',
        unit: 'sdi_item_unit_id',
    },
    DC_RETURN: {
        table: 'sales.sale_dc_return_item',
        doc: 'sdri_return_id',
        year: 'sdri_acc_year',
        deleted: 'sdri_is_deleted',
        line: 'sdri_line_no',
        item: 'sdri_item_id',
        qty: 'sdri_return_qty',
        rate: 'sdri_rate',
        amount: 'sdri_net_amt',
        unit: 'sdri_item_unit_id',
    },
    PURCHASE_BILL: {
        table: 'purchase.pur_invoice_item',
        doc: 'pii_pi_id',
        year: 'pii_acc_year',
        deleted: 'pii_is_deleted',
        line: 'pii_line_no',
        item: 'pii_item_id',
        qty: 'pii_billed_qty',
        rate: 'pii_rate',
        amount: 'pii_total_amt',
        unit: 'pii_uom_id',
    },
    PURCHASE_RETURN: {
        table: 'purchase.pur_return_item',
        doc: 'pri_pr_id',
        year: 'pri_acc_year',
        deleted: 'pri_is_deleted',
        line: 'pri_line_no',
        item: 'pri_item_id',
        qty: 'pri_qty',
        rate: 'pri_rate',
        amount: 'pri_total_amt',
        unit: 'pri_uom_id',
    },
};
exports.PURCHASE_SIDE_DOC_TYPES = new Set([
    'PURCHASE_BILL',
    'PURCHASE_RETURN',
    'GRN',
]);
exports.PURCHASE_ENTRY_MENU_ID = 24;
function itemLinesSql(docType, docId, accYear) {
    const src = docType ? exports.ITEM_SOURCES[docType] : undefined;
    if (!src || !docId) {
        return null;
    }
    const c = (column) => client_1.Prisma.raw(`x.${column}`);
    return client_1.Prisma.sql `
    SELECT ${c(src.line)} AS line_no, i.item_name_en AS item_name, ${c(src.qty)} AS qty,
           um.unit_name AS unit, ${c(src.rate)} AS rate, ${c(src.amount)} AS amount
      FROM ${client_1.Prisma.raw(src.table)} x
      LEFT JOIN inventory.item_master i ON i.item_id = ${c(src.item)}
      LEFT JOIN inventory.item_unit_conversion uc ON uc.iuc_id = ${c(src.unit)}
      LEFT JOIN inventory.item_unit_master um ON um.unit_id = uc.iuc_unit_id
     WHERE ${c(src.doc)} = ${docId}::uuid
       AND ${c(src.year)} = ${accYear}::char(9)
       AND ${c(src.deleted)} = false
     ORDER BY ${c(src.line)}`;
}
function raisedBillsSql(voucherId, accYear, ledgerId) {
    return client_1.Prisma.sql `
    SELECT b.abl_id, b.abl_acc_year, (b.abl_party_id = ${ledgerId}::uuid) AS is_this_ledger,
           COALESCE(b.abl_voucher_refno, b.abl_doc_refno) AS bill_no,
           b.abl_bill_amount AS bill_amount, b.abl_pending_amount AS pending,
           b.abl_due_date AS due_date, b.abl_settled_on AS settled_on
      FROM accounts.acc_bill_balance b
     WHERE b.abl_voucher_id = ${voucherId}::uuid AND b.abl_acc_year = ${accYear}::char(9)
       AND b.abl_is_deleted = false
     ORDER BY (b.abl_party_id = ${ledgerId}::uuid) DESC, b.abl_created_on, b.abl_id`;
}
function billSettledBySql(billId, billYear) {
    return client_1.Prisma.sql `
    WITH r AS (
      SELECT a.abj_id, COALESCE(a.abj_reversal_of_id, a.abj_id) AS root_id, a.abj_amount,
             a.abj_adj_date, a.abj_voucher_id, a.abj_voucher_acc_year,
             a.abj_against_bill_id, a.abj_against_bill_acc_year
        FROM accounts.acc_bill_adjustment a
       WHERE a.abj_bill_id = ${billId}::uuid AND a.abj_bill_acc_year = ${billYear}::char(9)
         AND a.abj_is_deleted = false),
    g AS (
      SELECT root_id, SUM(abj_amount) AS amt FROM r GROUP BY root_id HAVING SUM(abj_amount) <> 0),
    s AS (
      SELECT ro.abj_adj_date AS adj_date,
             COALESCE(ro.abj_voucher_id, ab.abl_voucher_id) AS vid,
             COALESCE(ro.abj_voucher_acc_year, ab.abl_acc_year) AS vyr,
             COALESCE(ab.abl_voucher_refno, ab.abl_doc_refno) AS against_no,
             ro.abj_against_bill_id AS against_id,
             g.amt
        FROM g
        JOIN r ro ON ro.abj_id = g.root_id
        LEFT JOIN accounts.acc_bill_balance ab
          ON ro.abj_voucher_id IS NULL
         AND ab.abl_id = ro.abj_against_bill_id AND ab.abl_acc_year = ro.abj_against_bill_acc_year)
    SELECT MIN(s.adj_date) AS adj_date,
           COALESCE(h.avh_voucher_refno, MIN(s.against_no)) AS voucher_no,
           t.vchr_type_short AS type_short,
           SUM(s.amt) AS amt
      FROM s
      LEFT JOIN accounts.acc_voucher_header h
        ON h.avh_voucher_id = s.vid AND h.avh_acc_year = s.vyr
      LEFT JOIN accounts.acc_voucher_types t ON t.vchr_type_id = h.avh_voucher_type_id
     GROUP BY s.vid, s.vyr, CASE WHEN s.vid IS NULL THEN s.against_id END,
              h.avh_voucher_refno, t.vchr_type_short
    HAVING SUM(s.amt) <> 0
     ORDER BY MIN(s.adj_date), 2`;
}
function voucherSettlesSql(voucherId, accYear, ledgerId) {
    return client_1.Prisma.sql `
    WITH mine AS (
      SELECT DISTINCT COALESCE(a.abj_reversal_of_id, a.abj_id) AS root_id
        FROM accounts.acc_bill_adjustment a
       WHERE a.abj_voucher_id = ${voucherId}::uuid AND a.abj_voucher_acc_year = ${accYear}::char(9)
         AND a.abj_party_id = ${ledgerId}::uuid AND a.abj_is_deleted = false),
    fam AS (
      SELECT a.abj_bill_id, a.abj_bill_acc_year, a.abj_amount
        FROM accounts.acc_bill_adjustment a JOIN mine m ON a.abj_id = m.root_id
       WHERE a.abj_is_deleted = false
      UNION ALL
      SELECT a.abj_bill_id, a.abj_bill_acc_year, a.abj_amount
        FROM accounts.acc_bill_adjustment a JOIN mine m ON a.abj_reversal_of_id = m.root_id
       WHERE a.abj_is_deleted = false)
    SELECT COALESCE(b.abl_voucher_refno, b.abl_doc_refno) AS bill_no, b.abl_doc_date AS bill_date,
           SUM(f.abj_amount) AS amt
      FROM fam f
      JOIN accounts.acc_bill_balance b
        ON b.abl_id = f.abj_bill_id AND b.abl_acc_year = f.abj_bill_acc_year
     WHERE b.abl_voucher_id IS DISTINCT FROM ${voucherId}::uuid
     GROUP BY f.abj_bill_id, f.abj_bill_acc_year, b.abl_voucher_refno, b.abl_doc_refno, b.abl_doc_date
    HAVING SUM(f.abj_amount) <> 0
     ORDER BY b.abl_doc_date, 1`;
}
//# sourceMappingURL=ledger-statement.items.sql.js.map