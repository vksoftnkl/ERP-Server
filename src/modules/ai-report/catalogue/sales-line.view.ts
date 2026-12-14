import { ITEM_SELECT, itemJoins, type AiView } from './catalogue.types';

/**
 * sales_line — one row per item line of a POSTED sale bill or POSTED sale return (returns
 * negative). Plan appendix B; §10 risks 2 (base factor) and 3 (profit is per unit on the line).
 *
 * qty_base: the line's own factor when it was recorded (sale lines mostly carry 0 there), else
 * the line unit's factor today, else 1. A free line keeps its quantity in sbi_bill_qty /
 * sri_return_qty with the is_free flag; a return also has sri_free_qty (Sale Return's own sum is
 * return + free).
 */
const SQL = `
SELECT x.doc_kind,
       x.doc_no,
       x.doc_date,
       x.acc_year,
       br.br_name::text AS branch_name,
       x.customer_name,
       x.party_id,
       x.item_id,${ITEM_SELECT},
       x.hsn_code,
       gd.gdl_name::text AS godown_name,
       un.unit_name::text AS unit_name,
       x.qty_sold,
       x.free_qty,
       (x.qty_sold + x.free_qty)
         * COALESCE(NULLIF(x.line_factor, 0), NULLIF(uc.iuc_to_base_factor, 0), 1) AS qty_base,
       ibu.unit_name::text AS base_unit_name,
       x.rate,
       x.gross_value,
       x.discount_value,
       x.taxable_value,
       x.tax_value,
       x.net_value,
       x.cost_value,
       x.taxable_value - x.cost_value AS profit_value
  FROM (
    SELECT 'BILL'::text AS doc_kind,
           b.sb_bill_refno::text AS doc_no,
           b.sb_bill_date AS doc_date,
           btrim(b.sb_acc_year)::text AS acc_year,
           b.sb_branch_id AS branch_id,
           b.sb_cust_name::text AS customer_name,
           b.sb_cust_id AS party_id,
           i.sbi_item_id AS item_id,
           i.sbi_hsn_code::text AS hsn_code,
           i.sbi_godown_id AS godown_id,
           i.sbi_item_unit_id AS unit_conv_id,
           i.sbi_to_base_factor AS line_factor,
           CASE WHEN i.sbi_is_free THEN 0 ELSE COALESCE(i.sbi_bill_qty, 0) END AS qty_sold,
           CASE WHEN i.sbi_is_free THEN COALESCE(i.sbi_bill_qty, 0) ELSE 0 END AS free_qty,
           i.sbi_rate AS rate,
           COALESCE(i.sbi_gross_amt, 0) AS gross_value,
           COALESCE(i.sbi_item_disc_amt, 0) + COALESCE(i.sbi_spl_disc_amt, 0) + COALESCE(i.sbi_sch_disc_amt, 0)
             + COALESCE(i.sbi_bill_sch_amt, 0) + COALESCE(i.sbi_addl_disc1_amt, 0)
             + COALESCE(i.sbi_addl_disc2_amt, 0) + COALESCE(i.sbi_cash_disc_amt, 0) AS discount_value,
           COALESCE(i.sbi_taxable_amt, 0) AS taxable_value,
           COALESCE(i.sbi_tax_amt, 0) AS tax_value,
           COALESCE(i.sbi_net_amt, 0) AS net_value,
           COALESCE(i.sbi_cogs_amt, 0) AS cost_value
      FROM sales.sale_bill b
      JOIN sales.sale_bill_item i ON i.sbi_bill_id = b.sb_id AND i.sbi_acc_year = b.sb_acc_year
     WHERE b.sb_company_id = $1::uuid
       AND b.sb_branch_id = ANY ($2::uuid[])
       AND b.sb_status = 'POSTED'
       AND b.sb_is_deleted = false
       AND i.sbi_is_deleted = false
    UNION ALL
    SELECT 'RETURN'::text,
           r.sr_return_refno::text,
           r.sr_return_date,
           btrim(r.sr_acc_year)::text,
           r.sr_branch_id,
           r.sr_cust_name::text,
           r.sr_cust_id,
           i.sri_item_id,
           i.sri_hsn_code::text,
           i.sri_godown_id,
           i.sri_item_unit_id,
           i.sri_to_base_factor,
           -(CASE WHEN i.sri_is_free THEN 0 ELSE COALESCE(i.sri_return_qty, 0) END),
           -(COALESCE(i.sri_free_qty, 0) + CASE WHEN i.sri_is_free THEN COALESCE(i.sri_return_qty, 0) ELSE 0 END),
           i.sri_rate,
           -COALESCE(i.sri_gross_amt, 0),
           -COALESCE(i.sri_disc_amt, 0),
           -COALESCE(i.sri_taxable_amt, 0),
           -COALESCE(i.sri_tax_amt, 0),
           -COALESCE(i.sri_net_amt, 0),
           -COALESCE(i.sri_cogs_amt, 0)
      FROM sales.sale_return r
      JOIN sales.sale_return_item i ON i.sri_return_id = r.sr_id AND i.sri_acc_year = r.sr_acc_year
     WHERE r.sr_company_id = $1::uuid
       AND r.sr_branch_id = ANY ($2::uuid[])
       AND r.sr_status = 'POSTED'
       AND r.sr_is_deleted = false
       AND i.sri_is_deleted = false
  ) x
  JOIN public.branch_master br ON br.br_id = x.branch_id
  LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = x.godown_id
  LEFT JOIN inventory.item_unit_conversion uc ON uc.iuc_id = x.unit_conv_id
  LEFT JOIN inventory.item_unit_master un ON un.unit_id = uc.iuc_unit_id${itemJoins('x.item_id')}`;

export const SALES_LINE_VIEW: AiView = {
  name: 'sales_line',
  title: 'Items sold',
  grain: 'one row per item line of a posted sale bill or posted sale return',
  description:
    'Posted documents only. Return lines are negative (quantities and money), so SUM gives the ' +
    'figure after returns. Quantities are in unit_name; add up across units with qty_base.',
  columns: [
    { name: 'doc_kind', type: 'text', meaning: "'BILL' or 'RETURN'" },
    { name: 'doc_no', type: 'text', meaning: 'bill or return number' },
    { name: 'doc_date', type: 'date', meaning: 'bill or return date' },
    { name: 'acc_year', type: 'text', meaning: 'financial year' },
    { name: 'branch_name', type: 'text', meaning: 'branch' },
    { name: 'customer_name', type: 'text', meaning: 'customer name on the bill' },
    { name: 'party_id', type: 'uuid', meaning: 'join key to party' },
    { name: 'item_id', type: 'uuid', meaning: 'join key to other item rows' },
    { name: 'item_name', type: 'text', meaning: 'item name (English)' },
    { name: 'item_name_tamil', type: 'text', meaning: 'item name in Tamil (mostly empty)' },
    { name: 'item_code', type: 'text', meaning: 'item code' },
    { name: 'group_name', type: 'text', meaning: 'item group' },
    { name: 'parent_group_name', type: 'text', meaning: "the item group's parent group" },
    { name: 'brand_name', type: 'text', meaning: 'brand' },
    { name: 'hsn_code', type: 'text', meaning: 'HSN code on the line' },
    { name: 'godown_name', type: 'text', meaning: 'godown the goods left from' },
    { name: 'unit_name', type: 'text', meaning: 'unit the line was billed in' },
    { name: 'qty_sold', type: 'numeric', meaning: 'paid quantity in unit_name' },
    { name: 'free_qty', type: 'numeric', meaning: 'free quantity in unit_name' },
    { name: 'qty_base', type: 'numeric', meaning: 'paid + free quantity in the base unit' },
    { name: 'base_unit_name', type: 'text', meaning: "the item's base unit" },
    { name: 'rate', type: 'numeric', meaning: 'rate per unit_name' },
    { name: 'gross_value', type: 'numeric', meaning: 'before discounts' },
    { name: 'discount_value', type: 'numeric', meaning: 'all discounts on the line' },
    {
      name: 'taxable_value',
      type: 'numeric',
      meaning: 'net sales value: after discounts, before GST',
    },
    { name: 'tax_value', type: 'numeric', meaning: 'GST and cess' },
    { name: 'net_value', type: 'numeric', meaning: 'line total with GST' },
    {
      name: 'cost_value',
      type: 'numeric',
      meaning: 'cost of the goods sold; 0 means the cost was not recorded',
    },
    { name: 'profit_value', type: 'numeric', meaning: 'taxable_value - cost_value' },
  ],
  sql: () => SQL,
};
