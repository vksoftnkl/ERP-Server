-- ═══════════════════════════════════════════════════════════════════════════
--  Sales Bill rework R1 (menu 12, Qt), DB part A: the rows today's screen does
--  not see. Plan: Shared/Prathap/sales/sales-bill-rework-2026-12-18/
--  plan-sales-bill-rework-2026-12-18.md §4.2 steps 0, 4, 5 (decisions 11, 12, 18);
--  picture sales_bill_rework_v4_wholesale.png. Config rows only: no table,
--  column, CHECK, index, function or trigger, so db_table_master and
--  ensure_acc_year_partitions are not touched. Sorts after
--  20261215233500_sticker_jobs_source_manual_filter.
--
--  Part B (layout 22's shown / hidden columns, titles, order) is a separate
--  migration, applied with the R1 Qt build: today's bill reads layout 22 live.
--
--  1 · layout 22 "SALE BILL - LINES": the 5 column numbers the Qt entity
--      declares (SalesItemCols, ColumnCount 106) but the layout lacks, added
--      HIDDEN, width 0, no Enter stop, at the end of the order: 99 BilledQty
--      (3045), 102 QtySlabs (3046), 103 QtyPriceId (3047), 104 RateTyped (3048),
--      105 RateLocked (3049). Today's screen hides every column before it reads
--      the layout, so nothing on it changes; NexTable's "headers and values will
--      not line up" warning for table 22 stops (101 rows vs 106). Pinned ids,
--      as the seed carries them. Only on a database whose layout 22 already has
--      columns: on a new database (UI config deleted by 20261203130000 and
--      seeded after migrations) this part does nothing, else Ui_Table_Columns.sql
--      would see table 22 as laid out and skip its other 101 rows.
--
--  2 · menu 12 platform Desktop: the hide tree of the R1 screen. 9 sections
--      (header, staff, transport, remarks, account, charges, line_strip,
--      line_columns, quick) and 42 fields. section_name = the .ui sectionKey,
--      field_name = the .ui fieldKey (the save payload's key; godown,
--      otherCharges, col.* and q.* are screen-only keys), field_gui_name the
--      label. Everything visible except Packed by and Agent (hidden on the bill
--      since 24-09) and the three optional grid-column fields col.batch,
--      col.chargeLine, col.taxDetail. field_secondary_text stays NULL (a value
--      there would replace the label). Today's bill .ui carries no fieldKey /
--      sectionKey, so NexDialog never asks for this config until R1 ships.
--      Matched by NAME (menu 12 + Desktop + section_name; a field by name
--      anywhere under menu 12 Desktop), ids from the sequences; a site's own
--      hides and labels are never changed. The Web sections 78 / 79 are not
--      touched. Needs menu 12: on a new database (menus are seeded after
--      migrations) this part does nothing and the seed adds the rows.
--
--  Same rows in prisma/seed/Ui_Table_Columns.sql (table 22 block, ids
--  3045-3049) and the new prisma/seed/Sale_Bill_Widget_Config_Menu12_Desktop.sql
--  (seed.manifest.json lists it). A pinned id or name already taken by
--  something else stops the migration. Re-running the file changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 0 · guard: pinned ids free (or already ours), names as expected ───────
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
        SELECT format('ui_table_columns id %s is table %s column %s "%s"',
                      c.ui_tbl_clm_id, c.ui_tbl_clm_table_id, c.ui_tbl_clm_no, c.ui_tbl_clm_name)
          FROM fixed.ui_table_columns c
          LEFT JOIN (VALUES (3045::bigint, 99::bigint), (3046, 102), (3047, 103), (3048, 104), (3049, 105)) v(id, no)
            ON v.id = c.ui_tbl_clm_id
         WHERE c.ui_tbl_clm_id BETWEEN 3045 AND 3049
           AND (c.ui_tbl_clm_table_id, c.ui_tbl_clm_no) IS DISTINCT FROM (22::bigint, v.no)
        UNION ALL
        SELECT format('layout 22 already has a live column %s (id %s "%s")',
                      c.ui_tbl_clm_no, c.ui_tbl_clm_id, c.ui_tbl_clm_name)
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_table_id = 22
           AND c.ui_tbl_clm_is_deleted = false
           AND c.ui_tbl_clm_no IN (99, 102, 103, 104, 105)
           AND c.ui_tbl_clm_id NOT BETWEEN 3045 AND 3049
        UNION ALL
        SELECT format('menu 12 has a Desktop section "%s" (id %s) that is not one of the R1 nine',
                      s.section_name, s.section_id)
          FROM fixed.form_section s
         WHERE s.section_menu_id = 12
           AND s.section_platform = 'Desktop'
           AND lower(btrim(s.section_name)) NOT IN ('header', 'staff', 'transport', 'remarks', 'account',
                                                    'charges', 'line_strip', 'line_columns', 'quick')
    ) clash;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Sales Bill R1 part A: ids or names already taken: %. Pick free ones here, in the seed files and in the plan.', v_clash;
    END IF;
END
$chk$;


-- ── 1 · layout 22: the 5 missing column numbers, hidden, at the end ───────
INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width,
        ui_tbl_clm_column_visibility, ui_tbl_clm_column_focus, ui_tbl_clm_column_position,
        ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT v.id, 22, v.no, v.name, 0.00, false, false,
       (SELECT max(e.ui_tbl_clm_column_position)
          FROM fixed.ui_table_columns e
         WHERE e.ui_tbl_clm_table_id = 22 AND e.ui_tbl_clm_is_deleted = false)
         + row_number() OVER (ORDER BY v.no)::integer,
       false, true, false, 'migration 20261218100000'
  FROM (VALUES (3045::bigint, 99::bigint, 'BilledQty'::text),
               (3046, 102, 'QtySlabs'),
               (3047, 103, 'QtyPriceId'),
               (3048, 104, 'RateTyped'),
               (3049, 105, 'RateLocked')) AS v(id, no, name)
 WHERE EXISTS (SELECT 1 FROM fixed.ui_tables t WHERE t.ui_tbl_id = 22 AND t.ui_tbl_name = 'SALE BILL - LINES')
   AND EXISTS (SELECT 1 FROM fixed.ui_table_columns e
                WHERE e.ui_tbl_clm_table_id = 22 AND e.ui_tbl_clm_is_deleted = false)
   AND NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns e
                    WHERE e.ui_tbl_clm_table_id = 22 AND e.ui_tbl_clm_is_deleted = false
                      AND e.ui_tbl_clm_no = v.no)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

--    Only ever moves the sequence forward (never behind the table).
SELECT setval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'), MAX(ui_tbl_clm_id))
  FROM fixed.ui_table_columns
HAVING MAX(ui_tbl_clm_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id')::regclass), 0);


-- ── 2 · menu 12 Desktop widget rows (sections, then fields) ───────────────
--    The two setvals only ever move a sequence forward (never behind the table).
SELECT setval(pg_get_serial_sequence('fixed.form_section', 'section_id'), MAX(section_id))
  FROM fixed.form_section
HAVING MAX(section_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.form_section', 'section_id')::regclass), 0);

SELECT setval(pg_get_serial_sequence('fixed.form_field', 'field_id'), MAX(field_id))
  FROM fixed.form_field
HAVING MAX(field_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.form_field', 'field_id')::regclass), 0);

INSERT INTO fixed.form_section
       (section_menu_id, section_name, section_gui_name, section_position,
        section_visibility, section_platform, section_created_by)
SELECT 12, v.name, v.gui, v.pos, true, 'Desktop', 'migration 20261218100000'
  FROM (VALUES
               ('header', 'Header', 1),
               ('staff', 'Staff', 2),
               ('transport', 'Transport', 3),
               ('remarks', 'Remarks', 4),
               ('account', 'Account', 5),
               ('charges', 'Charges', 6),
               ('line_strip', 'Line strip', 7),
               ('line_columns', 'Line columns', 8),
               ('quick', 'Quick buttons', 9)
       ) AS v(name, gui, pos)
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master WHERE menu_id = 12)
   AND NOT EXISTS (SELECT 1 FROM fixed.form_section s
                    WHERE s.section_menu_id = 12
                      AND s.section_platform = 'Desktop'
                      AND lower(btrim(s.section_name)) = v.name)
 ORDER BY v.pos;

WITH sec AS (
    SELECT DISTINCT ON (lower(btrim(section_name))) lower(btrim(section_name)) AS sname, section_id
      FROM fixed.form_section
     WHERE section_menu_id = 12
       AND section_platform = 'Desktop'
     ORDER BY lower(btrim(section_name)), section_id
)
INSERT INTO fixed.form_field
       (field_section_id, field_name, field_gui_name, field_position,
        field_visibility, field_created_by)
SELECT sec.section_id, v.fname, v.gui, v.pos, v.vis, 'migration 20261218100000'
  FROM (VALUES
    ('header', 'sbCustAddr', 'Address · Place · PIN', 1, true),
    ('header', 'sbCustGstin', 'GSTIN', 2, true),
    ('header', 'sbBillType', 'Term', 3, true),
    ('header', 'sbPriceLevel', 'Price level', 4, true),
    ('header', 'godown', 'Godown', 5, true),
    ('header', 'sbDeliveryMode', 'Delivery', 6, true),
    ('header', 'sbVchrTypeId', 'Type', 7, true),
    ('header', 'sbHasPromo', 'Promo', 8, true),
    ('header', 'sbHasLoyalty', 'Loyalty', 9, true),
    ('staff', 'sbSalesmanId', 'Salesman', 1, true),
    ('staff', 'sbLoadmanId', 'Loadman', 2, true),
    ('staff', 'sbDriverId', 'Driver', 3, true),
    ('staff', 'sbPackedId', 'Packed by', 4, false),
    ('staff', 'sbSupervisorId', 'Supervisor', 5, true),
    ('staff', 'sbAgentId', 'Agent', 6, false),
    ('charges', 'sbHasFreight', 'Freight', 1, true),
    ('charges', 'sbHasLoad', 'Loading', 2, true),
    ('charges', 'sbHasUnload', 'Unloading', 3, true),
    ('charges', 'otherCharges', 'Other charges', 4, true),
    ('line_columns', 'col.godown', 'Godown', 1, true),
    ('line_columns', 'col.sch', 'Sch (free qty)', 2, true),
    ('line_columns', 'col.mrp', 'MRP', 3, true),
    ('line_columns', 'col.disc', 'Disc%', 4, true),
    ('line_columns', 'col.gst', 'GST%', 5, true),
    ('line_columns', 'col.stock', 'Stock', 6, true),
    ('line_columns', 'col.delivered', 'Delivered · Returned', 7, true),
    ('line_columns', 'col.batch', 'Batch', 8, false),
    ('line_columns', 'col.chargeLine', 'Freight · Loading per line', 9, false),
    ('line_columns', 'col.taxDetail', 'Taxable · GST amount', 10, false),
    ('quick', 'q.fromQuote', 'From quotation', 1, true),
    ('quick', 'q.fromOrder', 'From order', 2, true),
    ('quick', 'q.fromChallan', 'From challan', 3, true),
    ('quick', 'q.hold', 'Hold · Pick held', 4, true),
    ('quick', 'q.discountAll', 'Discount all', 5, true),
    ('quick', 'q.raiseRates', 'Raise / lower rates', 6, true),
    ('quick', 'q.cost', 'Cost', 7, true),
    ('quick', 'q.addCustomer', 'Quick add customer', 8, true),
    ('quick', 'q.eInvoice', 'E-invoice', 9, true),
    ('quick', 'q.eWay', 'E-way', 10, true),
    ('quick', 'q.whatsapp', 'WhatsApp', 11, true),
    ('quick', 'q.prevNext', 'Previous · Next', 12, true),
    ('quick', 'q.history', 'History', 13, true)
       ) AS v(sname, fname, gui, pos, vis)
  JOIN sec ON sec.sname = v.sname
 WHERE NOT EXISTS (SELECT 1
                     FROM fixed.form_field f
                     JOIN fixed.form_section s ON s.section_id = f.field_section_id
                    WHERE s.section_menu_id = 12
                      AND s.section_platform = 'Desktop'
                      AND lower(btrim(f.field_name)) = lower(v.fname))
 ORDER BY sec.section_id, v.pos;
