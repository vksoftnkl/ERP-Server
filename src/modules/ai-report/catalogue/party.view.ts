import type { AiView } from './catalogue.types';

/**
 * party — one row per customer or supplier the company can use. Shared masters (company NULL)
 * follow the outstanding report's rule `(company IS NULL OR company = $1)` (plan §10 risk 8).
 * Party id = ledger id = customer id = supplier id (house rule 2026-09-15).
 */
const SQL = `
SELECT l.led_id AS party_id,
       l.led_name::text AS party_name,
       CASE WHEN c.cus_id IS NOT NULL AND sp.sup_id IS NOT NULL THEN 'BOTH'
            WHEN c.cus_id IS NOT NULL THEN 'CUSTOMER'
            ELSE 'SUPPLIER' END::text AS party_kind,
       COALESCE(NULLIF(btrim(c.cus_phone1), ''), NULLIF(btrim(sp.sup_phone), ''),
                NULLIF(btrim(l.led_phone1), ''))::text AS phone,
       COALESCE(NULLIF(btrim(c.cus_city), ''), NULLIF(btrim(sp.sup_city), ''))::text AS city,
       COALESCE(NULLIF(btrim(c.cus_state_name), ''), NULLIF(btrim(sp.sup_state_name), ''))::text AS state_name,
       am.arm_name::text AS area_name,
       COALESCE(cg.cgr_name, sg.spg_name)::text AS group_name,
       COALESCE(c.cus_gst_type, sp.sup_gst_type)::text AS gst_type,
       COALESCE(c.cus_credit_days, sp.sup_credit_days)::int AS credit_days,
       CASE WHEN c.cus_credit_amt_limit > 0 THEN c.cus_credit_amt_limit END AS credit_limit,
       l.led_is_active AS is_active
  FROM accounts.acc_ledger_master l
  LEFT JOIN sales.customers c
    ON c.cus_id = l.led_id AND c.cus_is_deleted = false
   AND (c.cus_company_id IS NULL OR c.cus_company_id = $1::uuid)
  LEFT JOIN purchase.suppliers sp
    ON sp.sup_id = l.led_id AND sp.sup_is_deleted = false
   AND (sp.sup_company_id IS NULL OR sp.sup_company_id = $1::uuid)
  LEFT JOIN sales.area_master am ON am.arm_id = c.cus_area_id
  LEFT JOIN sales.cust_groups cg ON cg.cgr_id = c.cus_group_id
  LEFT JOIN purchase.supplier_groups sg ON sg.spg_id = sp.sup_group_id
 WHERE l.led_is_deleted = false
   AND (l.led_company_id IS NULL OR l.led_company_id = $1::uuid)
   AND (c.cus_id IS NOT NULL OR sp.sup_id IS NOT NULL)`;

export const PARTY_VIEW: AiView = {
  name: 'party',
  title: 'Customers and suppliers',
  grain: 'one row per customer or supplier',
  description:
    'Join other views to it by party_id. A party with no bills still has a row here, so it finds ' +
    'customers who stopped buying (party LEFT JOIN sales_bill).',
  columns: [
    { name: 'party_id', type: 'uuid', meaning: 'join key' },
    { name: 'party_name', type: 'text', meaning: 'name' },
    { name: 'party_kind', type: 'text', meaning: "'CUSTOMER', 'SUPPLIER' or 'BOTH'" },
    { name: 'phone', type: 'text', meaning: 'phone number' },
    { name: 'city', type: 'text', meaning: 'city' },
    { name: 'state_name', type: 'text', meaning: 'state' },
    { name: 'area_name', type: 'text', meaning: "customer's area" },
    { name: 'group_name', type: 'text', meaning: 'customer group or supplier group' },
    { name: 'gst_type', type: 'text', meaning: 'GST registration type' },
    { name: 'credit_days', type: 'integer', meaning: 'credit days allowed' },
    { name: 'credit_limit', type: 'numeric', meaning: 'credit limit (NULL = none)' },
    { name: 'is_active', type: 'boolean', meaning: 'false when the party is set inactive' },
  ],
  sql: () => SQL,
};
