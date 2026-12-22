"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SALES_BILL_VIEW = void 0;
const SQL = `
SELECT 'BILL'::text AS doc_kind,
       b.sb_bill_refno::text AS doc_no,
       b.sb_bill_date AS doc_date,
       extract(hour FROM b.sb_bill_datetime AT TIME ZONE 'Asia/Kolkata')::int AS doc_hour,
       btrim(b.sb_acc_year)::text AS acc_year,
       br.br_name::text AS branch_name,
       vt.vchr_type_name::text AS series_name,
       b.sb_bill_mode::text AS bill_mode,
       b.sb_bill_type::text AS pay_type,
       b.sb_cust_name::text AS customer_name,
       b.sb_cust_id AS party_id,
       am.arm_name::text AS area_name,
       (SELECT string_agg(e.emp_name, ', ' ORDER BY e.emp_name)
          FROM public.employee_master e WHERE e.emp_id = ANY (b.sb_salesman_id))::text AS salesman_names,
       u.usr_display_name::text AS billed_by,
       COALESCE(b.sb_gross_amt, 0) AS gross_value,
       COALESCE(b.sb_item_disc, 0) + COALESCE(b.sb_spl_disc, 0) + COALESCE(b.sb_sch_disc, 0)
         + COALESCE(b.sb_bill_sch_disc, 0) + COALESCE(b.sb_addl_disc1, 0) + COALESCE(b.sb_addl_disc2, 0)
         + COALESCE(b.sb_cash_disc, 0) AS discount_value,
       COALESCE(b.sb_taxable_amt, 0) AS taxable_value,
       COALESCE(b.sb_tax_amt, 0) AS tax_value,
       COALESCE(b.sb_freight_amt, 0) + COALESCE(b.sb_load_amt, 0) + COALESCE(b.sb_unload_amt, 0)
         + COALESCE(b.sb_other_amt1, 0) + COALESCE(b.sb_other_amt2, 0) AS other_charges,
       COALESCE(b.sb_round_off, 0) AS round_off,
       COALESCE(b.sb_bill_amt, 0) AS net_value,
       b.sb_paid_amt AS paid_value,
       b.sb_balance_amt AS balance_value
  FROM sales.sale_bill b
  JOIN public.branch_master br ON br.br_id = b.sb_branch_id
  LEFT JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = b.sb_vchr_type_id
  LEFT JOIN public.user_master u ON u.usr_id = b.sb_user_id
  LEFT JOIN sales.customers c ON c.cus_id = b.sb_cust_id
  LEFT JOIN sales.area_master am ON am.arm_id = c.cus_area_id
 WHERE b.sb_company_id = $1::uuid
   AND b.sb_branch_id = ANY ($2::uuid[])
   AND b.sb_status = 'POSTED'
   AND b.sb_is_deleted = false
UNION ALL
SELECT 'RETURN'::text,
       r.sr_return_refno::text,
       r.sr_return_date,
       extract(hour FROM r.sr_return_datetime AT TIME ZONE 'Asia/Kolkata')::int,
       btrim(r.sr_acc_year)::text,
       br.br_name::text,
       NULL::text,
       r.sr_bill_mode::text,
       NULL::text,
       r.sr_cust_name::text,
       r.sr_cust_id,
       am.arm_name::text,
       (SELECT string_agg(e.emp_name, ', ' ORDER BY e.emp_name)
          FROM public.employee_master e WHERE e.emp_id = ANY (r.sr_salesman_id))::text,
       u.usr_display_name::text,
       -COALESCE(r.sr_gross_amt, 0),
       -COALESCE(r.sr_disc_amt, 0),
       -COALESCE(r.sr_taxable_amt, 0),
       -COALESCE(r.sr_tax_amt, 0),
       -(COALESCE(r.sr_freight_amt, 0) + COALESCE(r.sr_load_amt, 0) + COALESCE(r.sr_unload_amt, 0)
         + COALESCE(r.sr_other_amt, 0)),
       0::numeric,
       -COALESCE(r.sr_return_amt, 0),
       NULL::numeric,
       NULL::numeric
  FROM sales.sale_return r
  JOIN public.branch_master br ON br.br_id = r.sr_branch_id
  LEFT JOIN public.user_master u ON u.usr_id = r.sr_user_id
  LEFT JOIN sales.customers c ON c.cus_id = r.sr_cust_id
  LEFT JOIN sales.area_master am ON am.arm_id = c.cus_area_id
 WHERE r.sr_company_id = $1::uuid
   AND r.sr_branch_id = ANY ($2::uuid[])
   AND r.sr_status = 'POSTED'
   AND r.sr_is_deleted = false`;
exports.SALES_BILL_VIEW = {
    name: 'sales_bill',
    title: 'Sale bills',
    grain: 'one row per posted sale bill; a posted sale return is a row with doc_kind RETURN',
    description: 'Posted documents only. Returns are negative, so SUM gives the figure after returns. ' +
        "Use doc_kind = 'BILL' only when the user asks for bills before returns.",
    columns: [
        { name: 'doc_kind', type: 'text', meaning: "'BILL' or 'RETURN'" },
        { name: 'doc_no', type: 'text', meaning: 'bill or return number as printed' },
        { name: 'doc_date', type: 'date', meaning: 'bill or return date' },
        { name: 'doc_hour', type: 'integer', meaning: 'hour of the day 0-23, India time' },
        { name: 'acc_year', type: 'text', meaning: "financial year, e.g. '2026-2027'" },
        { name: 'branch_name', type: 'text', meaning: 'branch' },
        {
            name: 'series_name',
            type: 'text',
            meaning: 'bill series, e.g. Retail, Wholesale (NULL on returns)',
        },
        { name: 'bill_mode', type: 'text', meaning: "'POS' or 'WHOLESALE'" },
        { name: 'pay_type', type: 'text', meaning: "'CASH' or 'CREDIT' (NULL on returns)" },
        { name: 'customer_name', type: 'text', meaning: 'customer name printed on the bill' },
        { name: 'party_id', type: 'uuid', meaning: 'join key to party' },
        { name: 'area_name', type: 'text', meaning: "customer's area" },
        { name: 'salesman_names', type: 'text', meaning: 'salesmen on the bill, comma separated' },
        { name: 'billed_by', type: 'text', meaning: 'user who saved it' },
        { name: 'gross_value', type: 'numeric', meaning: 'value before discounts' },
        { name: 'discount_value', type: 'numeric', meaning: 'all discounts' },
        { name: 'taxable_value', type: 'numeric', meaning: 'after discounts, before GST (net sales)' },
        { name: 'tax_value', type: 'numeric', meaning: 'GST and cess' },
        {
            name: 'other_charges',
            type: 'numeric',
            meaning: 'freight, loading, unloading, other charges',
        },
        { name: 'round_off', type: 'numeric', meaning: 'round off (0 on returns)' },
        { name: 'net_value', type: 'numeric', meaning: 'bill total with GST' },
        { name: 'paid_value', type: 'numeric', meaning: 'paid at the counter (NULL on returns)' },
        { name: 'balance_value', type: 'numeric', meaning: 'left on credit (NULL on returns)' },
    ],
    sql: () => SQL,
};
//# sourceMappingURL=sales-bill.view.js.map