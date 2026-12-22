"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PURCHASE_LINE_VIEW = void 0;
const catalogue_types_1 = require("./catalogue.types");
const SQL = `
SELECT x.doc_kind,
       x.doc_no,
       x.doc_date,
       x.acc_year,
       br.br_name::text AS branch_name,
       sp.sup_name::text AS supplier_name,
       x.party_id,
       x.supplier_bill_no,
       x.supplier_bill_date,
       x.item_id,${catalogue_types_1.ITEM_SELECT},
       un.unit_name::text AS unit_name,
       x.qty,
       x.free_qty,
       x.received_qty,
       (x.qty + x.free_qty)
         * COALESCE(NULLIF(x.line_factor, 0), NULLIF(uc.iuc_to_base_factor, 0), 1) AS qty_base,
       ibu.unit_name::text AS base_unit_name,
       x.rate,
       x.gross_value,
       x.discount_value,
       x.taxable_value,
       x.tax_value,
       x.net_value
  FROM (
    SELECT 'PURCHASE'::text AS doc_kind,
           p.pi_refno::text AS doc_no,
           p.pi_doc_date AS doc_date,
           btrim(p.pi_acc_year)::text AS acc_year,
           p.pi_branch_id AS branch_id,
           p.pi_supplier_id AS party_id,
           p.pi_supplier_inv_no::text AS supplier_bill_no,
           p.pi_supplier_inv_date AS supplier_bill_date,
           i.pii_item_id AS item_id,
           i.pii_uom_id AS unit_conv_id,
           i.pii_to_base_factor AS line_factor,
           COALESCE(i.pii_billed_qty, 0) AS qty,
           COALESCE(i.pii_free_qty, 0) AS free_qty,
           i.pii_received_qty AS received_qty,
           i.pii_rate AS rate,
           COALESCE(i.pii_gross_amt, 0) AS gross_value,
           COALESCE(i.pii_disc_amt, 0) + COALESCE(i.pii_sch_amt, 0) + COALESCE(i.pii_extra_disc_amt, 0)
             AS discount_value,
           COALESCE(i.pii_taxable_amt, 0) AS taxable_value,
           COALESCE(i.pii_cgst_amt, 0) + COALESCE(i.pii_sgst_amt, 0) + COALESCE(i.pii_igst_amt, 0)
             + COALESCE(i.pii_cess_amt, 0) AS tax_value,
           COALESCE(i.pii_total_amt, 0) AS net_value
      FROM purchase.pur_invoice p
      JOIN purchase.pur_invoice_item i ON i.pii_pi_id = p.pi_id AND i.pii_acc_year = p.pi_acc_year
     WHERE p.pi_company_id = $1::uuid
       AND p.pi_branch_id = ANY ($2::uuid[])
       AND p.pi_status = 'POSTED'
       AND p.pi_is_deleted = false
       AND i.pii_is_deleted = false
    UNION ALL
    SELECT 'RETURN'::text,
           r.pr_refno::text,
           r.pr_doc_date,
           btrim(r.pr_acc_year)::text,
           r.pr_branch_id,
           r.pr_supplier_id,
           r.pr_supplier_cn_no::text,
           r.pr_supplier_cn_date,
           i.pri_item_id,
           i.pri_uom_id,
           i.pri_to_base_factor,
           -COALESCE(i.pri_qty, 0),
           -COALESCE(i.pri_free_qty, 0),
           NULL::numeric,
           i.pri_rate,
           -COALESCE(i.pri_gross_amt, 0),
           -(COALESCE(i.pri_disc_amt, 0) + COALESCE(i.pri_sch_amt, 0) + COALESCE(i.pri_extra_disc_amt, 0)),
           -COALESCE(i.pri_taxable_amt, 0),
           -(COALESCE(i.pri_cgst_amt, 0) + COALESCE(i.pri_sgst_amt, 0) + COALESCE(i.pri_igst_amt, 0)
             + COALESCE(i.pri_cess_amt, 0)),
           -COALESCE(i.pri_total_amt, 0)
      FROM purchase.pur_return r
      JOIN purchase.pur_return_item i ON i.pri_pr_id = r.pr_id AND i.pri_acc_year = r.pr_acc_year
     WHERE r.pr_company_id = $1::uuid
       AND r.pr_branch_id = ANY ($2::uuid[])
       AND r.pr_status = 'POSTED'
       AND r.pr_is_deleted = false
       AND i.pri_is_deleted = false
  ) x
  JOIN public.branch_master br ON br.br_id = x.branch_id
  LEFT JOIN purchase.suppliers sp ON sp.sup_id = x.party_id
  LEFT JOIN inventory.item_unit_conversion uc ON uc.iuc_id = x.unit_conv_id
  LEFT JOIN inventory.item_unit_master un ON un.unit_id = uc.iuc_unit_id${(0, catalogue_types_1.itemJoins)('x.item_id')}`;
exports.PURCHASE_LINE_VIEW = {
    name: 'purchase_line',
    title: 'Items bought',
    grain: 'one row per item line of a posted purchase bill or posted purchase return',
    description: 'Posted documents only. Return lines are negative, so SUM gives the figure after returns. ' +
        'Goods received on a GRN but not yet billed are not here.',
    columns: [
        { name: 'doc_kind', type: 'text', meaning: "'PURCHASE' or 'RETURN'" },
        { name: 'doc_no', type: 'text', meaning: 'our purchase bill or return number' },
        { name: 'doc_date', type: 'date', meaning: 'purchase bill or return date' },
        { name: 'acc_year', type: 'text', meaning: 'financial year' },
        { name: 'branch_name', type: 'text', meaning: 'branch' },
        { name: 'supplier_name', type: 'text', meaning: 'supplier' },
        { name: 'party_id', type: 'uuid', meaning: 'join key to party' },
        {
            name: 'supplier_bill_no',
            type: 'text',
            meaning: "supplier's bill number (credit note number on returns)",
        },
        {
            name: 'supplier_bill_date',
            type: 'date',
            meaning: "supplier's bill date (credit note date on returns)",
        },
        { name: 'item_id', type: 'uuid', meaning: 'join key to other item rows' },
        { name: 'item_name', type: 'text', meaning: 'item name (English)' },
        { name: 'item_name_tamil', type: 'text', meaning: 'item name in Tamil (mostly empty)' },
        { name: 'item_code', type: 'text', meaning: 'item code' },
        { name: 'group_name', type: 'text', meaning: 'item group' },
        { name: 'parent_group_name', type: 'text', meaning: "the item group's parent group" },
        { name: 'brand_name', type: 'text', meaning: 'brand' },
        { name: 'unit_name', type: 'text', meaning: 'unit the line was billed in' },
        { name: 'qty', type: 'numeric', meaning: 'billed quantity in unit_name' },
        { name: 'free_qty', type: 'numeric', meaning: 'free quantity in unit_name' },
        {
            name: 'received_qty',
            type: 'numeric',
            meaning: 'quantity received on the bill (NULL on returns)',
        },
        { name: 'qty_base', type: 'numeric', meaning: 'billed + free quantity in the base unit' },
        { name: 'base_unit_name', type: 'text', meaning: "the item's base unit" },
        { name: 'rate', type: 'numeric', meaning: 'purchase rate per unit_name' },
        { name: 'gross_value', type: 'numeric', meaning: 'before discounts' },
        { name: 'discount_value', type: 'numeric', meaning: 'discount + scheme + extra discount' },
        { name: 'taxable_value', type: 'numeric', meaning: 'after discounts, before GST' },
        { name: 'tax_value', type: 'numeric', meaning: 'GST and cess' },
        { name: 'net_value', type: 'numeric', meaning: 'line total with GST' },
    ],
    sql: () => SQL,
};
//# sourceMappingURL=purchase-line.view.js.map