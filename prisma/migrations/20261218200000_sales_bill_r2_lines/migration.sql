-- ═══════════════════════════════════════════════════════════════════════════
--  Sales Bill rework R2 (menu 12, Qt): line filling, the DB part.
--  Addendum Shared/Prathap/sales/sales-bill-rework-2026-12-18/
--  addendum-1-r2-line-filling-2026-12-18.md §4 (D1-D7, decisions A1-2, A1-11);
--  pictures sales_bill_rework_r2_popups.png (1 lot picker, 3 Last rates) and
--  sales_bill_rework_v7_header_points.png. Sorts after
--  20261218170000_item_sticker_print_purpose and after R1's
--  20261218100000_sales_bill_r1_widgets / 20261218100100_sales_bill_r1_layout_22,
--  which made the menu-12 Desktop "quick" section and laid out layout 22.
--
--  No table, column, CHECK, function or trigger: no Db_Table_Master row and no
--  public.ensure_acc_year_partitions change (it makes a new year with CREATE
--  TABLE ... PARTITION OF, which copies the parent's indexes, so a new year gets
--  both indexes below). No Prisma change: sbi_qty_price_id is already in
--  prisma/sales/saleBillItem.prisma, and both indexes are partial, which Prisma
--  cannot express (the same note as ix_sbi_bill); never declare them there.
--
--  1 · layout 22 "SALE BILL - LINES": column 1 Barcode (id 486) becomes an
--      Enter stop. The stops then read Barcode, Item, Qty, Rate (SBR-31).
--
--  2 · grid 247 "POPUP - ITEM SALE HISTORY" (Last rates, Ctrl+Alt+I, SBR-37)
--      and grid 248 "POPUP - ITEM LOTS IN STOCK" (the lot picker and the lot
--      sticker scan, SBR-33), 13 + 16 columns, pinned column ids. Tokens are
--      bound as text ($n) by bindGridParams and never pasted in. Each token is
--      used in ONE type only: either a text compare, or NULLIF('<token>', '')
--      cast to uuid, so '' reads as "all" / "none" and never fails the cast,
--      and the uuid compare can use the indexes. No output column is named like
--      a token. The grid SQL holds no comment marker (the runner refuses one).
--
--  3 · menu 12 platform Desktop, section "quick": 7 new fields (q.lastRates,
--      q.checkPrice, q.custHistory, q.ledger, q.receipt, q.returns,
--      q.splitStock), matched by name, ids from the sequence; the R1 fields
--      after them move down (q.cost 7 -> 9 ... q.history 13 -> 20), each only
--      while it still sits where R1 put it, so a site's own order stays.
--
--  4 · fixed.error_message: SALE_BILL_BILL_NO_TAKEN, SALE_BILL_GODOWN_NOT_IN_BRANCH,
--      VT_DV_SALES_BILL; fixed.error_message_catalogue 2026-12-17.3 -> 2026-12-18.1.
--
--  5 · last, so their locks are held only to the commit, under lock_timeout 10s:
--      ux_sb_bill_refno (C1, SBR-38) unique on sales.sale_bill
--        (sb_company_id, sb_branch_id, sb_acc_year, sb_bill_refno) WHERE not deleted.
--        sales.sale_bill is PARTITION BY LIST (sb_acc_year); a unique index on
--        the parent is allowed because it holds the partition key. NOT
--        CONCURRENTLY: Postgres refuses that on a partitioned parent, and
--        Prisma runs a migration in one transaction anyway. The build takes a
--        SHARE lock on every year partition, so bill saves wait for it until
--        the commit (dev, 19-12: about 2,400 bills and 3,200 lines, both
--        indexes built in well under a second; on a big live database apply
--        it outside billing hours). Every existing year (2024_2025 .. 2027_2028)
--        gets a child index whose name Postgres makes up and shortens, so the
--        server never matches a clash by that name: it maps the child to the
--        parent through pg_inherits, or reads the columns. A cancelled or a
--        draft bill keeps its number in the index (only sb_is_deleted frees it).
--      ix_sbi_item_bill on sales.sale_bill_item (sbi_item_id, sbi_bill_id,
--        sbi_acc_year) WHERE not deleted: grid 247 and the price lookup's
--        last_sale. The same partitioned-parent note applies.
--
--  Guard (step 0) refuses, naming what it found: ui_table 22 or grids 247 / 248
--  under another name; a pinned grid column id used by another grid or
--  column; an index of the same name on another table; a live bill number
--  used twice in one (company, branch, year).
--
--  On a new database (UI config seeded after migrations): steps 1 and 3 do
--  nothing, steps 2, 4 and 5 run, and the seeds bring the rest.
--  Seed files carrying the same rows (changed with this migration, never
--  before it): Ui_Table_Columns.sql (486 focus), Sale_Bill_Widget_Config_Menu12_Desktop.sql
--  (the 7 fields, the new positions), the new Sale_Bill_Grids_247_248.sql
--  (listed in seed.manifest.json) and Error_Messages.json (version 2026-12-18.1).
--  Re-running the file changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 0 · guard ──────────────────────────────────────────────────────────────
DO $chk$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('ui_table 22 is named "%s", expected "SALE BILL - LINES"', t.ui_tbl_name) AS x
          FROM fixed.ui_tables t
         WHERE t.ui_tbl_id = 22
           AND t.ui_tbl_name IS DISTINCT FROM 'SALE BILL - LINES'
        UNION ALL
        SELECT format('grid %s is "%s"', g.grid_id, g.grid_name)
          FROM fixed.grid_details g
          JOIN (VALUES (247::bigint, 'POPUP - ITEM SALE HISTORY'::text),
                       (248, 'POPUP - ITEM LOTS IN STOCK')) AS v(id, name) ON v.id = g.grid_id
         WHERE g.grid_name IS DISTINCT FROM v.name
        UNION ALL
        SELECT format('grid column id %s is grid %s column %s, expected grid %s column %s',
                      c.grid_column_id, c.grid_id, c.grid_column_number,
                      substr(c.grid_column_id::text, 32, 3), right(c.grid_column_id::text, 2)::integer)
          FROM fixed.grid_columns c
         WHERE c.grid_column_id::text ~ '^01a1b2c0-24[78]0-7000-8000-00000002(47|48)[0-9]{2}$'
           AND (c.grid_id::text <> substr(c.grid_column_id::text, 32, 3)
                OR c.grid_column_number <> right(c.grid_column_id::text, 2)::integer)
        UNION ALL
        SELECT format('index %s already exists on %s', i.indexrelid::regclass, i.indrelid::regclass)
          FROM pg_index i
         WHERE (i.indexrelid = to_regclass('sales.ux_sb_bill_refno') AND i.indrelid <> 'sales.sale_bill'::regclass)
            OR (i.indexrelid = to_regclass('sales.ix_sbi_item_bill') AND i.indrelid <> 'sales.sale_bill_item'::regclass)
        UNION ALL
        SELECT format('bill number %s is used %s times in company %s, branch %s, year %s (fix it before the unique index)',
                      d.sb_bill_refno, d.n, d.sb_company_id, d.sb_branch_id, d.sb_acc_year)
          FROM (SELECT b.sb_company_id, b.sb_branch_id, b.sb_acc_year, b.sb_bill_refno, count(*) AS n
                  FROM sales.sale_bill b
                 WHERE b.sb_is_deleted = false
                   AND b.sb_bill_refno IS NOT NULL
                 GROUP BY b.sb_company_id, b.sb_branch_id, b.sb_acc_year, b.sb_bill_refno
                HAVING count(*) > 1
                 ORDER BY b.sb_acc_year, b.sb_bill_refno
                 LIMIT 5) d
    ) clash;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Sales Bill R2: % . Nothing was changed.', v_clash;
    END IF;
END
$chk$;


-- ── 1 · layout 22: Barcode is an Enter stop ───────────────────────────────
--    Matched by table and column number (the seeded id is 486). Nothing on a
--    database whose layout 22 has no rows yet: Ui_Table_Columns.sql brings it.
UPDATE fixed.ui_table_columns
   SET ui_tbl_clm_column_focus = true,
       ui_tbl_clm_modified_on  = now(),
       ui_tbl_clm_modified_by  = 'migration 20261218200000',
       ui_tbl_clm_sync_date    = NULL
 WHERE ui_tbl_clm_table_id = 22
   AND ui_tbl_clm_no = 1
   AND ui_tbl_clm_is_deleted = false
   AND ui_tbl_clm_column_focus = false
   AND EXISTS (SELECT 1 FROM fixed.ui_tables t WHERE t.ui_tbl_id = 22 AND t.ui_tbl_name = 'SALE BILL - LINES');


-- ── 2 · grids 247 and 248 ─────────────────────────────────────────────────
INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(247, 'POPUP - ITEM SALE HISTORY',
 'Sales Bill (menu 12) Last rates popup (Ctrl+Alt+I, SBR-37): the POSTED bill lines of one item, not free, newest first (bill date, then bill number), at most 50: date, bill no, customer, qty, rate and disc % in the line''s unit, and the branch. Enter on a row puts its rate on the bill line (needs the rate right). Tokens (send every one; '''' = all): icompany_id and iitem_id (both required), iunit_id (the line''s iuc_id), icust_id (This customer only), ibranch_id (this branch unless All branches).',
 'bill_date', 'Descending', 'Desktop', true, false, 'migration 20261218200000',
$mig$SELECT b.sb_id::text AS sb_id, b.sb_acc_year, b.sb_branch_id::text AS branch_id,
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
 LIMIT 50$mig$),
(248, 'POPUP - ITEM LOTS IN STOCK',
 'Sales Bill (menu 12) lot picker and lot sticker scan (SBR-33): the batch lots of one item, or of one lot sticker (batch) code, with SALEABLE stock available in this branch, in a godown of this branch (C8): one row per lot and godown, oldest first. Size, colour and model from the batch detail; MRP and rate are the lot''s; Stock is the available qty with the lot''s base unit (stock_qty, unit_name hidden). Tokens (send every one): icompany_id and ibranch_id (both required), iitem_id and ibatch_no ('''' = any; at least one of the two, else no rows; a batch code matches trimmed and upper-cased).',
 'received_on', 'Ascending', 'Desktop', true, false, 'migration 20261218200000',
$mig$WITH lots AS (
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
 ORDER BY l.slt_first_inward_date, l.slt_batch_no, g.gdl_name$mig$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_is_deleted, grid_column_created_by)
SELECT v.id, v.grid, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.visible, v.filter,
       false, false, false, 'migration 20261218200000'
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


-- ── 3 · menu 12 Desktop, section quick: the 7 R2 buttons ──────────────────
--    The R1 fields after them move down, each only while it still sits where
--    R1 put it (a re-run, or a site's own order, changes nothing).
UPDATE fixed.form_field f
   SET field_position   = v.new_pos,
       field_updated_on = now(),
       field_updated_by = 'migration 20261218200000',
       field_sync_date  = NULL
  FROM fixed.form_section s,
       (VALUES ('q.cost', 7, 9),
               ('q.addCustomer', 8, 10),
               ('q.eInvoice', 9, 16),
               ('q.eWay', 10, 17),
               ('q.whatsapp', 11, 18),
               ('q.prevNext', 12, 19),
               ('q.history', 13, 20)) AS v(fname, old_pos, new_pos)
 WHERE s.section_id = f.field_section_id
   AND s.section_menu_id = 12
   AND s.section_platform = 'Desktop'
   AND lower(btrim(s.section_name)) = 'quick'
   AND lower(btrim(f.field_name)) = lower(v.fname)
   AND f.field_position = v.old_pos;

--    Only ever moves the sequence forward (never behind the table).
SELECT setval(pg_get_serial_sequence('fixed.form_field', 'field_id'), MAX(field_id))
  FROM fixed.form_field
HAVING MAX(field_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.form_field', 'field_id')::regclass), 0);

WITH sec AS (
    SELECT s.section_id
      FROM fixed.form_section s
     WHERE s.section_menu_id = 12
       AND s.section_platform = 'Desktop'
       AND lower(btrim(s.section_name)) = 'quick'
     ORDER BY s.section_id
     LIMIT 1
)
INSERT INTO fixed.form_field
       (field_section_id, field_name, field_gui_name, field_position,
        field_visibility, field_created_by)
SELECT sec.section_id, v.fname, v.gui, v.pos, true, 'migration 20261218200000'
  FROM (VALUES
    ('q.lastRates', 'Last rates', 7),
    ('q.checkPrice', 'Check price', 8),
    ('q.custHistory', 'Customer history', 11),
    ('q.ledger', 'Ledger', 12),
    ('q.receipt', 'Receipt', 13),
    ('q.returns', 'Returns', 14),
    ('q.splitStock', 'Split stock', 15)
       ) AS v(fname, gui, pos)
 CROSS JOIN sec
 WHERE NOT EXISTS (SELECT 1
                     FROM fixed.form_field f
                     JOIN fixed.form_section s ON s.section_id = f.field_section_id
                    WHERE s.section_menu_id = 12
                      AND s.section_platform = 'Desktop'
                      AND lower(btrim(f.field_name)) = lower(v.fname))
 ORDER BY v.pos;


-- ── 4 · error wording (Error_Messages.json 2026-12-18.1 carries the same rows) ──
INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('SALE_BILL_BILL_NO_TAKEN', '', 'en', 'Bill number in use',
      'Bill number {refno} is already used in this branch this year.',
      'Ask the admin to check the next number of this bill series (Voucher Types).'),
     ('SALE_BILL_GODOWN_NOT_IN_BRANCH', '', 'en', 'Other branch''s godown',
      'Line {line}: {godown} is not a godown of {branch}.',
      'Remove the line and add the item again.'),
     ('VT_DV_SALES_BILL', '', 'en', 'Device code not allowed',
      'A Sales Bill number comes from one series per branch, so it has no device to show.',
      'Take the device code out of the prefix or suffix.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-12-18.1',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-12-18.1';


-- ── 5 · the two indexes (sale tables; last, so their locks are held only to the commit) ──
--    lock_timeout 10s, as 20261111130000 (the user's choice, 2026-11-11): if a long
--    transaction holds a bill, the migration fails fast instead of queueing every
--    bill save behind it. Deploy again once it is free.
SET LOCAL lock_timeout = '10s';

CREATE UNIQUE INDEX IF NOT EXISTS ux_sb_bill_refno
    ON sales.sale_bill USING btree (sb_company_id, sb_branch_id, sb_acc_year, sb_bill_refno)
    WHERE sb_is_deleted = false;

CREATE INDEX IF NOT EXISTS ix_sbi_item_bill
    ON sales.sale_bill_item USING btree (sbi_item_id, sbi_bill_id, sbi_acc_year)
    WITH (fillfactor = 100, deduplicate_items = true)
    WHERE sbi_is_deleted = false;
