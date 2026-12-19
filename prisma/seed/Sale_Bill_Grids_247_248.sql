-- Sales Bill (menu 12) rework R2 -- grids 247 and 248, the same rows migration
-- 20261218200000_sales_bill_r2_lines writes (addendum
-- Shared/Prathap/sales/sales-bill-rework-2026-12-18/addendum-1-r2-line-filling-2026-12-18.md
-- §4.2 D2, D3; picture sales_bill_rework_r2_popups.png).
--
--   247 "POPUP - ITEM SALE HISTORY": Last rates (Ctrl+Alt+I), one item's POSTED bill lines,
--       newest first, at most 50; tokens icompany_id, iitem_id (required), iunit_id, icust_id,
--       ibranch_id ('' = all).
--   248 "POPUP - ITEM LOTS IN STOCK": the lot picker and the lot sticker scan, the batch lots of an
--       item or of a sticker code with SALEABLE stock available in the branch, one row per lot and
--       godown, oldest first; tokens icompany_id, ibranch_id (required), iitem_id, ibatch_no.
--
-- WHY A TARGETED SEED RATHER THAN AN EDIT TO Grid_Details.sql / Grid_Columns.sql
--   Those two are exports (npm run seed:export:ui-config), and Grid_Columns.sql skips any grid
--   that already has a column (precedent: Sale_Return_Grids_207_211.sql). It runs after both
--   (manifest order).
--
-- The grid_sql text is byte-identical to the migration's and holds no comment marker (the runner
-- refuses one). grid_column ids are pinned (the migration's), so every database ends up with the
-- same rows.
--
-- Idempotent: ON CONFLICT (grid_id) DO NOTHING keeps a grid a site has edited; a column goes in
-- only under a grid of the expected name with no live column of that number. Safe to re-run.
-- Run: psql "$DATABASE_URL" -f prisma/seed/Sale_Bill_Grids_247_248.sql
--      or: npm run seed:run -- --only=Sale_Bill_Grids_247_248.sql

BEGIN;

INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(247, 'POPUP - ITEM SALE HISTORY',
 'Sales Bill (menu 12) Last rates popup (Ctrl+Alt+I, SBR-37): the POSTED bill lines of one item, not free, newest first (bill date, then bill number), at most 50: date, bill no, customer, qty, rate and disc % in the line''s unit, and the branch. Enter on a row puts its rate on the bill line (needs the rate right). Tokens (send every one; '''' = all): icompany_id and iitem_id (both required), iunit_id (the line''s iuc_id), icust_id (This customer only), ibranch_id (this branch unless All branches).',
 'bill_date', 'Descending', 'Desktop', true, false, 'system',
$seed$SELECT b.sb_id::text AS sb_id, b.sb_acc_year, b.sb_branch_id::text AS branch_id,
       b.sb_bill_date AS bill_date, b.sb_bill_refno AS bill_no,
       COALESCE(NULLIF(b.sb_cust_name, ''), c.cus_name, '') AS customer_name,
       i.sbi_bill_qty AS bill_qty, i.sbi_rate AS rate, i.sbi_item_disc_perc AS disc_perc,
       COALESCE(br.br_name, '') AS branch_name,
       COALESCE(um.unit_name, '') AS unit_name, i.sbi_item_unit_id::text AS unit_id,
       COALESCE(b.sb_cust_id::text, '') AS cust_id
  FROM sales.sale_bill b
  JOIN sales.sale_bill_item i ON i.sbi_bill_id = b.sb_id AND i.sbi_acc_year = b.sb_acc_year
  LEFT JOIN sales.customers c ON c.cus_id = b.sb_cust_id
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = i.sbi_item_unit_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
  LEFT JOIN public.branch_master br ON br.br_id = b.sb_branch_id
 WHERE b.sb_company_id = NULLIF('icompany_id', '')::uuid
   AND i.sbi_item_id = NULLIF('iitem_id', '')::uuid
   AND (NULLIF('iunit_id', '') IS NULL OR i.sbi_item_unit_id = NULLIF('iunit_id', '')::uuid)
   AND (NULLIF('icust_id', '') IS NULL OR b.sb_cust_id = NULLIF('icust_id', '')::uuid)
   AND (NULLIF('ibranch_id', '') IS NULL OR b.sb_branch_id = NULLIF('ibranch_id', '')::uuid)
   AND b.sb_status = 'POSTED'
   AND b.sb_is_deleted = false
   AND i.sbi_is_deleted = false
   AND i.sbi_is_free = false
 ORDER BY b.sb_bill_date DESC, b.sb_bill_slno DESC NULLS LAST, i.sbi_line_no
 LIMIT 50$seed$),
(248, 'POPUP - ITEM LOTS IN STOCK',
 'Sales Bill (menu 12) lot picker and lot sticker scan (SBR-33): the batch lots of one item, or of one lot sticker (batch) code, with SALEABLE stock available in this branch, in a godown of this branch (C8): one row per lot and godown, oldest first. Size, colour and model from the batch detail; MRP and rate are the lot''s; Stock is the available qty with the lot''s base unit (stock_qty, unit_name hidden). Tokens (send every one): icompany_id and ibranch_id (both required), iitem_id and ibatch_no ('''' = any; at least one of the two, else no rows; a batch code matches trimmed and upper-cased).',
 'received_on', 'Ascending', 'Desktop', true, false, 'system',
$seed$WITH lots AS (
    SELECT l.slt_id, l.slt_item_id, l.slt_key_batch, l.slt_batch_no, l.slt_mrp,
           l.slt_sale_price, l.slt_first_inward_date, l.slt_base_uom_id
      FROM stock.stock_lot l
     WHERE l.slt_company_id = NULLIF('icompany_id', '')::uuid
       AND l.slt_is_deleted = false
       AND l.slt_key_batch <> '~'
       AND (NULLIF('iitem_id', '') IS NOT NULL OR NULLIF(btrim('ibatch_no'), '') IS NOT NULL)
       AND (NULLIF('iitem_id', '') IS NULL OR l.slt_item_id = NULLIF('iitem_id', '')::uuid)
       AND (NULLIF(btrim('ibatch_no'), '') IS NULL OR l.slt_key_batch = upper(btrim('ibatch_no')))
), held AS (
    SELECT s.sbl_lot_id, s.sbl_godown_id, SUM(s.sbl_available_qty) AS avail
      FROM lots
      JOIN stock.stock_balance s ON s.sbl_lot_id = lots.slt_id AND s.sbl_item_id = lots.slt_item_id
     WHERE s.sbl_company_id = NULLIF('icompany_id', '')::uuid
       AND s.sbl_branch_id = NULLIF('ibranch_id', '')::uuid
       AND s.sbl_bucket = 'SALEABLE'
       AND s.sbl_is_deleted = false
       AND s.sbl_is_active = true
     GROUP BY s.sbl_lot_id, s.sbl_godown_id
    HAVING SUM(s.sbl_available_qty) > 0
)
SELECT l.slt_id::text AS lot_id, l.slt_item_id::text AS item_id, h.sbl_godown_id::text AS godown_id,
       l.slt_base_uom_id::text AS base_uom_id,
       l.slt_batch_no AS batch_no, COALESCE(isz.isz_name, '') AS size_name,
       COALESCE(icl.icl_name, '') AS colour_name, COALESCE(sbd.sbd_model, '') AS model,
       l.slt_mrp AS mrp, l.slt_sale_price AS sale_price, g.gdl_name AS godown_name,
       btrim(trim_scale(h.avail)::text || ' ' || COALESCE(um.unit_name, '')) AS stock_text,
       l.slt_first_inward_date AS received_on,
       itm.item_name_en AS item_name, h.avail AS stock_qty, COALESCE(um.unit_name, '') AS unit_name
  FROM held h
  JOIN lots l ON l.slt_id = h.sbl_lot_id
  JOIN inventory.item_master itm ON itm.item_id = l.slt_item_id AND itm.item_is_deleted = false
  JOIN inventory.godown_locations g ON g.gdl_id = h.sbl_godown_id
                                   AND g.gdl_branch_id = NULLIF('ibranch_id', '')::uuid
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = l.slt_base_uom_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
  LEFT JOIN stock.stock_batch_detail sbd ON sbd.sbd_company_id = NULLIF('icompany_id', '')::uuid
                                        AND sbd.sbd_batch_no = l.slt_key_batch
                                        AND sbd.sbd_item_id = l.slt_item_id
                                        AND sbd.sbd_is_deleted = false
  LEFT JOIN inventory.item_size_master isz ON isz.isz_id = sbd.sbd_size_id
  LEFT JOIN inventory.item_colour_master icl ON icl.icl_id = sbd.sbd_colour_id
 ORDER BY l.slt_first_inward_date, l.slt_batch_no, g.gdl_name$seed$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_is_deleted, grid_column_created_by)
SELECT v.id, v.grid, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.visible, v.filter,
       false, false, false, 'system'
  FROM (VALUES
    -- 247 POPUP - ITEM SALE HISTORY (picture 3; the visible widths add up to 100)
    ('01a1b2c0-2470-7000-8000-000000024701'::uuid, 247::bigint,  1::integer, '#'::text,           'sb_id'::text,         'Text'::text,      0.00::numeric, 'Left'::text,  false::boolean, false::boolean),
    ('01a1b2c0-2470-7000-8000-000000024702', 247,  2, 'Year',          'sb_acc_year',    'Text',       0.00, 'Left',   false, false),
    ('01a1b2c0-2470-7000-8000-000000024703', 247,  3, 'Branch id',     'branch_id',      'Text',       0.00, 'Left',   false, false),
    ('01a1b2c0-2470-7000-8000-000000024704', 247,  4, 'Date',          'bill_date',      'Date',      13.00, 'Left',   true,  false),
    ('01a1b2c0-2470-7000-8000-000000024705', 247,  5, 'Bill No',       'bill_no',        'Text',      13.00, 'Left',   true,  true),
    ('01a1b2c0-2470-7000-8000-000000024706', 247,  6, 'Customer',      'customer_name',  'Text',      27.00, 'Left',   true,  true),
    ('01a1b2c0-2470-7000-8000-000000024707', 247,  7, 'Qty',           'bill_qty',       'Number',     9.00, 'Right',  true,  false),
    ('01a1b2c0-2470-7000-8000-000000024708', 247,  8, 'Rate',          'rate',           'NumericTS', 12.00, 'Right',  true,  false),
    ('01a1b2c0-2470-7000-8000-000000024709', 247,  9, 'Disc%',         'disc_perc',      'Number',     9.00, 'Right',  true,  false),
    ('01a1b2c0-2470-7000-8000-000000024710', 247, 10, 'Branch',        'branch_name',    'Text',      17.00, 'Left',   true,  true),
    ('01a1b2c0-2470-7000-8000-000000024711', 247, 11, 'Unit',          'unit_name',      'Text',       0.00, 'Left',   false, false),
    ('01a1b2c0-2470-7000-8000-000000024712', 247, 12, 'Unit id',       'unit_id',        'Text',       0.00, 'Left',   false, false),
    ('01a1b2c0-2470-7000-8000-000000024713', 247, 13, 'Customer id',   'cust_id',        'Text',       0.00, 'Left',   false, false),
    -- 248 POPUP - ITEM LOTS IN STOCK (picture 1; the visible widths add up to 100)
    ('01a1b2c0-2480-7000-8000-000000024801', 248,  1, '#',             'lot_id',         'Text',       0.00, 'Left',   false, false),
    ('01a1b2c0-2480-7000-8000-000000024802', 248,  2, 'Item id',       'item_id',        'Text',       0.00, 'Left',   false, false),
    ('01a1b2c0-2480-7000-8000-000000024803', 248,  3, 'Godown id',     'godown_id',      'Text',       0.00, 'Left',   false, false),
    ('01a1b2c0-2480-7000-8000-000000024804', 248,  4, 'Base unit id',  'base_uom_id',    'Text',       0.00, 'Left',   false, false),
    ('01a1b2c0-2480-7000-8000-000000024805', 248,  5, 'Lot / sticker', 'batch_no',       'Text',      16.00, 'Left',   true,  true),
    ('01a1b2c0-2480-7000-8000-000000024806', 248,  6, 'Size',          'size_name',      'Text',       7.00, 'Left',   true,  true),
    ('01a1b2c0-2480-7000-8000-000000024807', 248,  7, 'Colour',        'colour_name',    'Text',      10.00, 'Left',   true,  true),
    ('01a1b2c0-2480-7000-8000-000000024808', 248,  8, 'Model',         'model',          'Text',      10.00, 'Left',   true,  true),
    ('01a1b2c0-2480-7000-8000-000000024809', 248,  9, 'MRP',           'mrp',            'NumericTS', 11.00, 'Right',  true,  false),
    ('01a1b2c0-2480-7000-8000-000000024810', 248, 10, 'Rate',          'sale_price',     'NumericTS', 10.00, 'Right',  true,  false),
    ('01a1b2c0-2480-7000-8000-000000024811', 248, 11, 'Godown',        'godown_name',    'Text',      10.00, 'Left',   true,  true),
    ('01a1b2c0-2480-7000-8000-000000024812', 248, 12, 'Stock',         'stock_text',     'Text',      11.00, 'Right',  true,  false),
    ('01a1b2c0-2480-7000-8000-000000024813', 248, 13, 'Received',      'received_on',    'Date',      15.00, 'Left',   true,  false),
    ('01a1b2c0-2480-7000-8000-000000024814', 248, 14, 'Item',          'item_name',      'Text',       0.00, 'Left',   false, false),
    ('01a1b2c0-2480-7000-8000-000000024815', 248, 15, 'Stock qty',     'stock_qty',      'Number',     0.00, 'Right',  false, false),
    ('01a1b2c0-2480-7000-8000-000000024816', 248, 16, 'Unit',          'unit_name',      'Text',       0.00, 'Left',   false, false)
  ) AS v(id, grid, no, name, fld, typ, width, align, visible, filter)
 WHERE EXISTS (SELECT 1 FROM fixed.grid_details g
                WHERE g.grid_id = v.grid
                  AND g.grid_name IN ('POPUP - ITEM SALE HISTORY', 'POPUP - ITEM LOTS IN STOCK'))
   AND NOT EXISTS (SELECT 1 FROM fixed.grid_columns c
                    WHERE c.grid_id = v.grid AND c.grid_column_number = v.no AND c.grid_column_is_deleted = false)
ON CONFLICT (grid_column_id) DO NOTHING;

--    Only ever moves the sequence forward (never behind the table).
SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'), MAX(grid_id))
  FROM fixed.grid_details
HAVING MAX(grid_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.grid_details', 'grid_id')::regclass), 0);

COMMIT;
