-- ═══════════════════════════════════════════════════════════════════════════
--  Sales Bill rework R1 (menu 12, Qt), DB part B: grid layout 22 "SALE BILL -
--  LINES" rebuilt (check C7). Plan: Shared/Prathap/sales/
--  sales-bill-rework-2026-12-18/plan-sales-bill-rework-2026-12-18.md §4.2 steps
--  1-3 (decision 11); picture sales_bill_rework_v4_wholesale.png. Config rows
--  only: no table, column, CHECK, index, function or trigger. Part A
--  (20261218100000_sales_bill_r1_widgets) adds the 5 missing column numbers
--  and the hide tree.
--
--  APPLY WITH THE R1 QT BUILD, NOT BEFORE. Today's bill reads layout 22 live:
--  this file hides Returned, Delivered, BatchNo, Src Type and the tax / charge
--  detail on every PC on this database (PM2 :3000 too), and only the R1 screen
--  brings them back through its hide tree (§4.4.6). The Qt suite
--  tests/salereturn checks today's bill shows Returned.
--
--  1 · the 13 shown columns, in the picture's order (positions 1-13), titles
--      and widths (97.01 % in all, room for the "#" gutter as tables 21 / 69):
--      Barcode (1) 9.68 · Item (3, was Description) 22.85 · Godown (8, was
--      GodownName) 6.00 · Unit (10, was Uom) 4.07 · Qty (14, was Bill Qty) 5.61
--      · Sch (17) 3.49 · MRP (21, was Mrp) 6.20 · Rate (22) 7.74 · Disc% (25,
--      was DiscPerc) 4.65 · Amount (37, was NetGross) 8.33 · GST% (42, was
--      Gst %) 4.26 · Net (59, was Total) 8.52 · Stock (9, was StockQty) 5.61.
--      Enter stops (ui_tbl_clm_column_focus) are NOT touched: Item, Qty and Rate
--      stay the only ones; R2 turns Barcode on.
--  2 · hidden (shown today): 6 BatchNo, 27 DiscAmt, 38 ChrgBeforeTax,
--      41 Taxable, 43 GstAmt, 58 ChrgAfterTax, 94 Src Type, 100 Returned,
--      101 Delivered. Their titles and widths stay, for the hide tree.
--  3 · every other live column ranked 14 onwards in its present order
--      (position, then number); column 0 (Id) keeps position 0. Afterwards no
--      two live columns share a position (positions 0 .. n-1).
--  Each change sets ui_tbl_clm_modified_on / _by and clears _sync_date (the
--  sync trigger would clear it too). Only rows whose values differ are
--  written, so re-running the file changes nothing.
--
--  Every layout-22 row is matched by (table 22, ui_tbl_clm_no, live). On a new
--  database (layout 22 empty while migrations run) the file does nothing; the
--  seed prisma/seed/Ui_Table_Columns.sql carries the same layout. Layout 22
--  under another name, or one of the 22 numbers missing or doubled, stops it.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 0 · guard ─────────────────────────────────────────────────────────────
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
        SELECT format('layout 22 has %s live rows for column %s, expected 1', count(c.ui_tbl_clm_id), v.no)
          FROM (VALUES (0::bigint), (1), (3), (8), (10), (14), (17), (21), (22), (25), (37), (42), (59), (9),
                       (6), (27), (38), (41), (43), (58), (94), (100), (101)) v(no)
          LEFT JOIN fixed.ui_table_columns c
            ON c.ui_tbl_clm_table_id = 22 AND c.ui_tbl_clm_no = v.no AND c.ui_tbl_clm_is_deleted = false
         WHERE EXISTS (SELECT 1 FROM fixed.ui_table_columns e
                        WHERE e.ui_tbl_clm_table_id = 22 AND e.ui_tbl_clm_is_deleted = false)
         GROUP BY v.no
        HAVING count(c.ui_tbl_clm_id) <> 1
    ) clash;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Sales Bill R1 part B: layout 22 is not as expected: %. Nothing was changed.', v_clash;
    END IF;
END
$chk$;


-- ── 1 + 2 · the 13 shown (title, width, position) and the 9 hidden ────────
UPDATE fixed.ui_table_columns c
   SET ui_tbl_clm_name             = COALESCE(v.name, c.ui_tbl_clm_name),
       ui_tbl_clm_column_width     = COALESCE(v.width, c.ui_tbl_clm_column_width),
       ui_tbl_clm_column_visibility = v.visible,
       ui_tbl_clm_column_position  = COALESCE(v.pos, c.ui_tbl_clm_column_position),
       ui_tbl_clm_modified_on      = now(),
       ui_tbl_clm_modified_by      = 'migration 20261218100100',
       ui_tbl_clm_sync_date        = NULL
  FROM (VALUES
        (1::bigint, 'Barcode'::text, 9.68::numeric, true::boolean, 1::integer),
        (3, 'Item', 22.85, true, 2),
        (8, 'Godown', 6.00, true, 3),
        (10, 'Unit', 4.07, true, 4),
        (14, 'Qty', 5.61, true, 5),
        (17, 'Sch', 3.49, true, 6),
        (21, 'MRP', 6.20, true, 7),
        (22, 'Rate', 7.74, true, 8),
        (25, 'Disc%', 4.65, true, 9),
        (37, 'Amount', 8.33, true, 10),
        (42, 'GST%', 4.26, true, 11),
        (59, 'Net', 8.52, true, 12),
        (9, 'Stock', 5.61, true, 13),
        (6, NULL, NULL, false, NULL),
        (27, NULL, NULL, false, NULL),
        (38, NULL, NULL, false, NULL),
        (41, NULL, NULL, false, NULL),
        (43, NULL, NULL, false, NULL),
        (58, NULL, NULL, false, NULL),
        (94, NULL, NULL, false, NULL),
        (100, NULL, NULL, false, NULL),
        (101, NULL, NULL, false, NULL)
       ) AS v(no, name, width, visible, pos)
 WHERE c.ui_tbl_clm_table_id = 22
   AND c.ui_tbl_clm_is_deleted = false
   AND c.ui_tbl_clm_no = v.no
   AND EXISTS (SELECT 1 FROM fixed.ui_tables t WHERE t.ui_tbl_id = 22 AND t.ui_tbl_name = 'SALE BILL - LINES')
   AND (c.ui_tbl_clm_name, c.ui_tbl_clm_column_width, c.ui_tbl_clm_column_visibility, c.ui_tbl_clm_column_position)
       IS DISTINCT FROM
       (COALESCE(v.name, c.ui_tbl_clm_name), COALESCE(v.width, c.ui_tbl_clm_column_width), v.visible,
        COALESCE(v.pos, c.ui_tbl_clm_column_position));


-- ── 3 · every other live column ranked 14 onwards; Id keeps 0 ─────────────
UPDATE fixed.ui_table_columns c
   SET ui_tbl_clm_column_position = r.new_pos,
       ui_tbl_clm_modified_on     = now(),
       ui_tbl_clm_modified_by     = 'migration 20261218100100',
       ui_tbl_clm_sync_date       = NULL
  FROM (SELECT o.ui_tbl_clm_id,
               CASE WHEN o.ui_tbl_clm_no = 0 THEN 0
                    ELSE 13 + row_number() OVER (PARTITION BY (o.ui_tbl_clm_no = 0)
                                                 ORDER BY o.ui_tbl_clm_column_position, o.ui_tbl_clm_no)::integer
               END AS new_pos
          FROM fixed.ui_table_columns o
         WHERE o.ui_tbl_clm_table_id = 22
           AND o.ui_tbl_clm_is_deleted = false
           AND o.ui_tbl_clm_no NOT IN (1, 3, 8, 10, 14, 17, 21, 22, 25, 37, 42, 59, 9)) r
 WHERE c.ui_tbl_clm_id = r.ui_tbl_clm_id
   AND EXISTS (SELECT 1 FROM fixed.ui_tables t WHERE t.ui_tbl_id = 22 AND t.ui_tbl_name = 'SALE BILL - LINES')
   AND c.ui_tbl_clm_column_position IS DISTINCT FROM r.new_pos;
