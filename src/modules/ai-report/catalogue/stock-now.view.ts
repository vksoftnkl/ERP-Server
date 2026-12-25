import { balanceNowSql } from '../../stocks/reports/stock-summary/stock-summary.sql';
import { ITEM_SELECT, itemJoins, type AiView } from './catalogue.types';
import { renderSql, slot } from './sql-render';

/**
 * stock_now — stock as it stands now: one row per branch × godown × item × bucket, lots added
 * up. The balance rows are Stock Summary's own "today" read (`balanceNowSql`: stock_balance IS
 * today's position, `_wot` cost basis, rows with nothing in them left out), run once per branch
 * of $2. reorder_level follows Reorder → PO's rule (plan §10 risk 5): inventory.item_reorders of
 * the branch, active, not 'production', newest per item × godown, level else min level, times
 * the rule unit's base factor (1 when the factor is 0). An item with a reorder level and no
 * SALEABLE stock at all still gets a SALEABLE row with zero quantities, so "below reorder level"
 * finds it.
 */
const BALANCE = renderSql(
  balanceNowSql({
    companyId: slot('company'),
    branchId: slot('branch'),
    from: slot('today'),
    to: slot('today'),
    openingAsOf: slot('today'),
    godownId: null,
    bucket: null,
    groupId: null,
    brandId: null,
    wot: true,
  }),
  {
    [slot('company')]: '$1::uuid',
    [slot('branch')]: 'sb.bid',
    [slot('today')]: '$3::date',
  },
);

const SQL = `
WITH bal AS (
  SELECT sb.bid AS branch_id, x.*
    FROM unnest($2::uuid[]) AS sb(bid)
   CROSS JOIN LATERAL (${BALANCE}
   ) x),
ro AS (
  SELECT DISTINCT ON (ir.ir_branch_id, ir.ir_item_id, COALESCE(ir.ir_godown_id::text, ''))
         ir.ir_branch_id AS branch_id, ir.ir_item_id AS item_id, ir.ir_godown_id AS godown_id,
         (CASE WHEN COALESCE(ir.ir_reorder_level, 0) > 0 THEN ir.ir_reorder_level
               WHEN COALESCE(ir.ir_min_level, 0) > 0 THEN ir.ir_min_level END)
           * COALESCE(NULLIF(uc.iuc_to_base_factor, 0), 1) AS level_base
    FROM inventory.item_reorders ir
    JOIN inventory.item_unit_conversion uc ON uc.iuc_id = ir.ir_uc_unit_id
   WHERE ir.ir_branch_id = ANY ($2::uuid[])
     AND ir.ir_is_active
     AND NOT ir.ir_is_deleted
     AND lower(COALESCE(ir.ir_reorder_type, '')) <> 'production'
   ORDER BY ir.ir_branch_id, ir.ir_item_id, COALESCE(ir.ir_godown_id::text, ''),
            ir.ir_modified_on DESC NULLS LAST),
agg AS (
  SELECT b.branch_id, b.godown AS godown_id, b.bucket, b.item AS item_id,
         SUM(b.on_hand) AS qty_on_hand, SUM(b.reserved) AS qty_reserved,
         SUM(b.available) AS qty_available, SUM(b.value) AS stock_value,
         MIN(b.expiry::date) FILTER (WHERE b.on_hand > 0) AS nearest_expiry,
         COUNT(DISTINCT b.lot) FILTER (WHERE b.on_hand > 0)::int AS lots
    FROM bal b
   GROUP BY 1, 2, 3, 4),
srow AS (
  SELECT * FROM agg
  UNION ALL
  SELECT ro.branch_id, ro.godown_id, 'SALEABLE'::text, ro.item_id, 0::numeric, 0::numeric, 0::numeric,
         0::numeric, NULL::date, 0
    FROM ro
   WHERE ro.level_base IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM agg a
                      WHERE a.branch_id = ro.branch_id AND a.item_id = ro.item_id
                        AND a.bucket = 'SALEABLE'
                        AND (ro.godown_id IS NULL OR a.godown_id = ro.godown_id)))
SELECT br.br_name::text AS branch_name,
       gd.gdl_name::text AS godown_name,
       s.bucket::text AS bucket,
       s.item_id,${ITEM_SELECT},
       ibu.unit_name::text AS base_unit_name,
       s.qty_on_hand,
       s.qty_reserved,
       s.qty_available,
       s.stock_value,
       CASE WHEN s.qty_on_hand > 0 THEN round(s.stock_value / s.qty_on_hand, 4) END AS avg_cost_rate,
       d.last_in_date,
       d.last_out_date,
       s.nearest_expiry,
       CASE WHEN s.bucket = 'SALEABLE' THEN COALESCE(rg.level_base, ra.level_base) END AS reorder_level,
       CASE WHEN s.bucket = 'SALEABLE' AND rg.level_base IS NOT NULL THEN gd.gdl_name END::text AS reorder_godown,
       s.lots
  FROM srow s
  JOIN public.branch_master br ON br.br_id = s.branch_id
  LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = s.godown_id
  LEFT JOIN ro rg ON rg.branch_id = s.branch_id AND rg.item_id = s.item_id AND rg.godown_id = s.godown_id
  LEFT JOIN ro ra ON ra.branch_id = s.branch_id AND ra.item_id = s.item_id AND ra.godown_id IS NULL
  LEFT JOIN LATERAL (
    SELECT MAX(t.sbl_last_in_date)::date AS last_in_date, MAX(t.sbl_last_out_date)::date AS last_out_date
      FROM stock.stock_balance t
     WHERE t.sbl_company_id = $1::uuid
       AND t.sbl_branch_id = s.branch_id
       AND t.sbl_item_id = s.item_id
       AND t.sbl_godown_id IS NOT DISTINCT FROM s.godown_id
       AND t.sbl_bucket::text = s.bucket
       AND t.sbl_is_deleted = false) d ON true${itemJoins('s.item_id')}`;

export const STOCK_NOW_VIEW: AiView = {
  name: 'stock_now',
  title: 'Stock now',
  grain: 'one row per branch, godown, item and bucket as it stands now (lots added up)',
  description:
    'Now only: stock on another date is on the Stock Summary screen. Quantities are in the base unit. ' +
    "Sellable stock is bucket = 'SALEABLE'. For reorder questions compare SUM(qty_on_hand) of the " +
    "item's SALEABLE rows at the branch, grouped by reorder_godown too, with reorder_level.",
  columns: [
    { name: 'branch_name', type: 'text', meaning: 'branch' },
    {
      name: 'godown_name',
      type: 'text',
      meaning: 'godown (NULL on a zero row added for a reorder level of all godowns)',
    },
    { name: 'bucket', type: 'text', meaning: "'SALEABLE', 'DAMAGED', 'EXPIRED' or 'QUARANTINE'" },
    { name: 'item_id', type: 'uuid', meaning: 'join key to other item rows' },
    { name: 'item_name', type: 'text', meaning: 'item name (English)' },
    { name: 'item_name_tamil', type: 'text', meaning: 'item name in Tamil (mostly empty)' },
    { name: 'item_code', type: 'text', meaning: 'item code' },
    { name: 'group_name', type: 'text', meaning: 'item group' },
    { name: 'parent_group_name', type: 'text', meaning: "the item group's parent group" },
    { name: 'brand_name', type: 'text', meaning: 'brand' },
    { name: 'base_unit_name', type: 'text', meaning: 'the base unit every quantity here is in' },
    { name: 'qty_on_hand', type: 'numeric', meaning: 'quantity on hand' },
    { name: 'qty_reserved', type: 'numeric', meaning: 'quantity reserved for orders' },
    { name: 'qty_available', type: 'numeric', meaning: 'on hand minus reserved' },
    { name: 'stock_value', type: 'numeric', meaning: 'cost value without tax' },
    { name: 'avg_cost_rate', type: 'numeric', meaning: 'stock_value / qty_on_hand' },
    { name: 'last_in_date', type: 'date', meaning: 'last date stock came in' },
    { name: 'last_out_date', type: 'date', meaning: 'last date stock went out' },
    { name: 'nearest_expiry', type: 'date', meaning: 'earliest expiry date of the lots in stock' },
    {
      name: 'reorder_level',
      type: 'numeric',
      meaning:
        'reorder level in the base unit (SALEABLE rows only; NULL = none); for the branch total unless set for one godown',
    },
    {
      name: 'reorder_godown',
      type: 'text',
      meaning:
        "godown the reorder level is set for: compare it with that godown's own stock; NULL = the level is for the branch total",
    },
    { name: 'lots', type: 'integer', meaning: 'lots (batches) in stock' },
  ],
  sql: () => SQL,
};
