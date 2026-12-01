-- ═══════════════════════════════════════════════════════════════════════════
--  Purchase Order rework (menu 23), Phase 2a: seeds only            2026-11-30
--  Folder: prisma/migrations/20261130100400_po_rework_p2a_seeds/ (share copy:
--  Shared/Prathap/purchase/sql/20261130100400_po_rework_p2a_seeds.sql, run by
--  Shared/Prathap/admin/sql/run-po-rework-p2a-apply.sh, checked by
--  po-rework-p2a-assert.sql and po-rework-p2a-dryrun-checks.sql there).
--
--  Plan: Shared/Prathap/purchase/plan-po-rework-2026-11-28.md section 4 (4.1
--  ui_table 57, 4.2 the setting, 4.3 grids, 4.4 wording, 4.5 not here, 4.6
--  offline), with the user's answers of 2026-11-30 (section 12: Save Draft
--  Ctrl+S + ONE "Save & Print" on the PO; PO only; Q2-Q19 as recommended for
--  the PO) and their answers to db-schema's 4 questions (2026-11-30, all as
--  recommended: grid 199's landed cost per the line's unit in this
--  migration; group Items kept; grid 230 as built; "Rev n" on 229's revision
--  rows). Grid drafts: Shared/Prathap/purchase/sql/
--  po-rework-grids-2026-11-28.sql. Sorts after
--  20261130100300_kit_p1_b1_fixes_3, which is applied on dev and is not
--  edited. Every id and name below was read from the live dev DB on
--  2026-11-30, after kit B1: grids 229-231 and ui_table_columns id 3013 are
--  still free (B1 took grids 225 / 227 / 228 and columns 2940-3012; grid 226
--  stays kit B2's).
--
--   0 · guard: a grid id or a name taken by something else, or the setting
--       key with another type / scope, stops the migration.
--   1 · ui_table 57 PURCHASE ORDER - LINES (C13, C14):
--       - column 0 Barcode shown (stored hidden; the screen always shows it);
--       - Item, Unit, Ordered, Rate (1, 2, 3, 5) necessity on: no layout and
--         no user's own Columns... hides them;
--       - NEW column 28 "Notes" (id 3013, or the next free id if a site
--         already used 3013): the line's purchase.pur_order_item.poi_remarks,
--         which the save DTO already takes (lines[].remarks) and /get already
--         returns (poiRemarks). Width 10, shown, no focus tick, position 23,
--         right after Status (22), the last shown column. Every live column
--         of table 57 at or after position 23 moves up one first (on dev the
--         hidden helpers Taxable 23, ItemId 24, UomId 25, LineId 26,
--         LineTotal 27 -> 24..28), so a site that moved a column keeps its
--         order. Done only while column 28 is absent: a second run moves
--         nothing. Table 57 absent or without its columns (a fresh database:
--         the seeds run after the migrations) = skipped; Ui_Table_Columns.sql
--         carries the same layout.
--   2 · setting inventory.item_list_units (C11, Q5): INVENTORY / Items, TEXT,
--       default EVERY_UNIT, allowed ["EVERY_UNIT", "ONE_PER_ITEM"], max scope
--       COMPANY, sort 26, no relogin. The client reads it and sends it to
--       grid 71 as iunits_mode. "Items" is a new group under INVENTORY (the
--       plan's name; the neighbour it names, inventory.auto_price_row_per_unit
--       sort 25, is in Pricing). No seed file holds settings: this migration
--       is its copy (as 20261123100000 and kit B1's inventory.empty_bag_item).
--   3 · three grids + their columns (pinned uuids
--       01a2129c-2290- / -2300- / -2310-7000-8000-000000229001 ...):
--       229 POPUP - PO TIMELINE (History > Timeline, a TxnHistoryTrail with
--           sortField sort_key, eventField what): one row per event, oldest
--           first: the PO's status steps (txn_status_log, PURCHASE_ORDER, its
--           id and year; By = login name as grid 126), every saved revision
--           (audit_log screen 160 pur_order: "Saved (revision n)", its note;
--           link_type REVISION, link_id the log row, link_refno "Rev n"), each GRN
--           and each purchase bill with a line naming the PO (a bill also
--           through one of the PO's GRN lines), one row per document at its
--           creation with its status now (link_type GRN / PURCHASE_BILL,
--           link_id / link_year / link_refno of that document), every
--           print_log row (Print preview / Printed / Reprinted / Saved as a
--           file / Sent by email; live modes are PREVIEW, PRINT, FILE - the
--           draft's PDF is not a mode) and the hold or autosave the PO came
--           from (txn_hold). When = IST 12-hour text DD-MM-YYYY HH12:MI:SS AM
--           (grid 126's form); sort_key = the IST time to the microsecond +
--           a class digit (1 hold, 2 status step, 3 revision, 4 GRN, 5 bill,
--           6 print) + the step / revision number. A top-level UNION ALL
--           anchored on txn_status_log: the runner anchors on the first
--           top-level FROM and refuses FROM (SELECT ...), so the draft's outer
--           subquery is gone, and it wraps the SQL, so the trail sorts by
--           sort_key. Tokens ipo_id, iacc_year (the trail also sends
--           icompany_id; unused).
--       230 POPUP - PO RECEIVED AGAINST (History > Received against): per PO
--           line, every GRN line and every purchase bill line made from it
--           (any status, the status shown), qty in the PO line's unit (base
--           qty / poi_to_base_factor, 3 places), the bill rate on bill rows;
--           Date is a date (as grid 199). Tokens ipo_id, iacc_year. Inner
--           ORDER BY line, date, number (NexApiTableView sends no sort_by until
--           a heading is clicked).
--       231 POPUP - ITEM SUPPLIER RATES (Last purchases F11, top list "Rate by
--           supplier"): per supplier, the newest POSTED purchase bill line of
--           the item in the company (one branch, or ibranch_id '' = all), its
--           rate, disc %, sch % and landed cost w/o GST in the asked unit
--           (iuom_id's to-base factor; pii_rate is per bill unit,
--           pii_landed_cost_wot per BASE unit as purchase-calc stores it - the
--           draft divided it by the factor once more); bills, lowest rate and
--           qty of the last 365 days; is_cheapest = the lowest landed. Last
--           bill is a date. Tokens icompany_id, iitem_id, iuom_id, ibranch_id:
--           send every one.
--       Grid SQL holds no comment marker, no ';', no write word; every token
--       is compared as text, never cast.
--   4 · grid 71 POPUP - ITEMS (C11): two more optional tokens. iunits_mode:
--       not sent, '' or EVERY_UNIT = today's rows exactly (a row per unit);
--       ONE_PER_ITEM = one row per item, the unit chosen in this order: on a
--       purchase screen (iunit_side = P) the item card's purchase unit when it
--       names a live one, then the default unit, then the base unit, then the
--       first by serial (dev: 339 Amazon Retail items have no default unit).
--       The chosen unit is always one the list would show, so every listed
--       item stays listed. The SQL moves only while it holds today's text
--       (white space folded); already the new text = nothing to do; any other
--       text (edited on a site) = left as is, with a NOTICE; grid absent =
--       skipped (Grid_Details.sql carries the new row).
--   4b· grid 199 POPUP - ITEM PURCHASE HISTORY (COM-04, the Last purchases
--       F11 "Every bill" list under 231): its "Landed / unit" column showed
--       pii_landed_cost_wot, which purchase-calc stores per BASE unit (landed
--       value / base qty in), next to the line's own unit and rate: a Bottle of
--       10 read 19.99 beside a rate of 200. It now reads per the line's unit,
--       round(pii_landed_cost_wot x pii_to_base_factor, 6) (199.88), under the
--       same output name, so the columns and the client (purchase_quick.cpp
--       reads pii_landed_cost_wot) are unchanged; the description says so.
--       Lines billed in the base unit (factor 1) read as before. Guarded like
--       grid 71: the SQL moves only while it holds the text
--       20261104130000_purchase_entry_v2 shipped (white space folded); already
--       the new text = nothing to do; any other text = left as is, with a
--       NOTICE; grid absent = skipped. Grid 199 was born in that migration and
--       had no seed row: Grid_Details.sql now carries it with the new text (its
--       19 columns stay that migration's).
--   5 · wording (notes 120), 5 rows, worded in the plan section 4.4, no
--       params: PUR_PO_LINE_NO_QTY, PUR_PO_DISC_OVER_100,
--       PUR_PO_EXPECTED_BEFORE_DATE, PUR_PO_CREDIT_DAYS_MAX (422, the PO
--       save's refusals, Phase 2b) and TXN_FIND_NOT_FOUND (404, /txn/find);
--       TXN_RIGHT_VIEW exists and is reused. Catalogue 2026-11-30.2 ->
--       2026-11-30.3 (1100 -> 1105 rows).
--
--  Not here (plan 4.5): no dropdown row for the charges' Alt+C / Alt+A (a Qt
--  registry key). No table, column, CHECK, UNIQUE, index, function, trigger
--  or partition: no db_table_master row, nothing for
--  ensure_acc_year_partitions, no Prisma change.
--  Offline (plan 4.6): seed rows only; no row two branches could both write,
--  no constraint sync could break, no number allocated.
--  Seed files carrying the same rows: Ui_Table_Columns.sql (table 57),
--  Grid_Details.sql (71, 199, 229-231), Grid_Columns.sql (229-231),
--  Error_Messages.json (version 2026-11-30.3). Ui_Tables.sql is unchanged
--  (table 57 itself does not change).
--  Re-runnable: applied twice in one transaction the second run changes
--  nothing; run after the boot seeds it changes nothing they did not.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 0 · guard: ids and names must be free or already ours ─────────────────
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('grid %s is "%s"', g.grid_id, g.grid_name) AS x
          FROM fixed.grid_details g
          JOIN (VALUES (229::bigint, 'POPUP - PO TIMELINE'::text),
                       (230, 'POPUP - PO RECEIVED AGAINST'),
                       (231, 'POPUP - ITEM SUPPLIER RATES')) v(id, name)
            ON v.id = g.grid_id OR upper(g.grid_name) = v.name
         WHERE (g.grid_id, upper(g.grid_name)) IS DISTINCT FROM (v.id, v.name)
        UNION ALL
        SELECT format('grid 71 is "%s"', g.grid_name)
          FROM fixed.grid_details g
         WHERE g.grid_id = 71
           AND upper(g.grid_name) IS DISTINCT FROM 'POPUP - ITEMS'
        UNION ALL
        SELECT format('grid column %s (grid %s no %s)', c.grid_column_id, c.grid_id, c.grid_column_number)
          FROM fixed.grid_columns c
         WHERE (c.grid_column_id::text LIKE '01a2129c-2290-7000-8000-%'
             OR c.grid_column_id::text LIKE '01a2129c-2300-7000-8000-%'
             OR c.grid_column_id::text LIKE '01a2129c-2310-7000-8000-%')
           AND (c.grid_id, c.grid_column_number)
               IS DISTINCT FROM (substr(c.grid_column_id::text, 10, 3)::bigint, right(c.grid_column_id::text, 3)::int)
        UNION ALL
        SELECT format('ui_tables 57 is "%s"', t.ui_tbl_name)
          FROM fixed.ui_tables t
         WHERE t.ui_tbl_id = 57
           AND t.ui_tbl_name IS DISTINCT FROM 'PURCHASE ORDER - LINES'
        UNION ALL
        SELECT format('ui_table 57 column 28 is "%s" (id %s)', c.ui_tbl_clm_name, c.ui_tbl_clm_id)
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_table_id = 57
           AND c.ui_tbl_clm_no = 28
           AND c.ui_tbl_clm_is_deleted = false
           AND c.ui_tbl_clm_name IS DISTINCT FROM 'Notes'
        UNION ALL
        SELECT format('setting %s (%s, %s)', s.asd_key, s.asd_data_type, s.asd_max_scope)
          FROM public.app_setting_def s
         WHERE s.asd_key = 'inventory.item_list_units'
           AND (s.asd_data_type::text, s.asd_max_scope::text) IS DISTINCT FROM ('TEXT', 'COMPANY')
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'PO rework P2a: ids or names already taken: %. Pick free ones here, in the seed files and in the server / Qt code.', v_clash;
    END IF;
END $$;


-- ── 1 · ui_table 57 PURCHASE ORDER - LINES (plan 4.1, C13 / C14) ─────────
DO $ui57$
DECLARE
    v_shifted integer;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM fixed.ui_tables WHERE ui_tbl_id = 57)
       OR NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns
                       WHERE ui_tbl_clm_table_id = 57 AND ui_tbl_clm_no = 1 AND ui_tbl_clm_is_deleted = false) THEN
        RAISE NOTICE '20261130100400: ui_table 57 or its columns are not here (Ui_Table_Columns.sql carries the new layout). Skipped.';
        RETURN;
    END IF;

    IF NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns
                    WHERE ui_tbl_clm_table_id = 57 AND ui_tbl_clm_no = 28 AND ui_tbl_clm_is_deleted = false) THEN
        UPDATE fixed.ui_table_columns
           SET ui_tbl_clm_column_position = ui_tbl_clm_column_position + 1,
               ui_tbl_clm_modified_by     = 'system',
               ui_tbl_clm_modified_on     = now()
         WHERE ui_tbl_clm_table_id = 57
           AND ui_tbl_clm_is_deleted = false
           AND ui_tbl_clm_column_position >= 23;
        GET DIAGNOSTICS v_shifted = ROW_COUNT;

        INSERT INTO fixed.ui_table_columns
               (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width,
                ui_tbl_clm_column_visibility, ui_tbl_clm_column_focus, ui_tbl_clm_column_position,
                ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
        SELECT CASE WHEN EXISTS (SELECT 1 FROM fixed.ui_table_columns x WHERE x.ui_tbl_clm_id = 3013)
                    THEN nextval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'))
                    ELSE 3013 END,
               57, 28, 'Notes', 10, true, false, 23, false, true, false, 'system';
        RAISE NOTICE '20261130100400: ui_table 57 column 28 Notes added at position 23 (% columns moved up one).', v_shifted;
    END IF;

    UPDATE fixed.ui_table_columns
       SET ui_tbl_clm_column_visibility = true,
           ui_tbl_clm_modified_by       = 'system',
           ui_tbl_clm_modified_on       = now()
     WHERE ui_tbl_clm_table_id = 57
       AND ui_tbl_clm_no = 0
       AND ui_tbl_clm_is_deleted = false
       AND ui_tbl_clm_column_visibility IS DISTINCT FROM true;

    UPDATE fixed.ui_table_columns
       SET ui_tbl_clm_column_necessity = true,
           ui_tbl_clm_modified_by      = 'system',
           ui_tbl_clm_modified_on      = now()
     WHERE ui_tbl_clm_table_id = 57
       AND ui_tbl_clm_no IN (1, 2, 3, 5)
       AND ui_tbl_clm_is_deleted = false
       AND ui_tbl_clm_column_necessity IS DISTINCT FROM true;
END
$ui57$;

SELECT setval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'),
              GREATEST((SELECT COALESCE(max(ui_tbl_clm_id), 1) FROM fixed.ui_table_columns),
                       (SELECT last_value FROM fixed.ui_table_columns_ui_tbl_clm_id_seq)));


-- ── 2 · setting inventory.item_list_units (plan 4.2, C11 / Q5) ────────────
INSERT INTO public.app_setting_def
    (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values,
     asd_min_value, asd_max_value, asd_max_scope, asd_label, asd_description, asd_sort_order,
     asd_needs_relogin, asd_created_by)
VALUES
    ('inventory.item_list_units', 'INVENTORY', 'Items', 'TEXT', 'EVERY_UNIT', '["EVERY_UNIT", "ONE_PER_ITEM"]'::jsonb,
     NULL, NULL, 'COMPANY', 'Item list: a row per unit, or one row per item',
     'EVERY_UNIT: the item list on entry screens shows each item once per unit and the line takes the unit picked. ONE_PER_ITEM: each item once, in its purchase unit on purchase screens (when the item card names one) else its default unit; F4 changes the line''s unit after the pick.',
     26, false, 'system')
ON CONFLICT (asd_key) DO NOTHING;


-- ── 3 · grids 229 / 230 / 231 (plan 4.3) ──────────────────────────────────
INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(229, 'POPUP - PO TIMELINE',
 'Purchase Order (menu 23) History > Timeline, a TxnHistoryTrail (sortField sort_key ascending, eventField what): everything that happened to one PO, oldest first: its status steps (txn_status_log), every saved revision (audit_log screen 160), the GRNs and purchase bills made against it (one row per document, at its creation, with its status now), prints and previews (print_log) and the hold or autosave it came from (txn_hold). Tokens (compared as text): ipo_id, iacc_year. When = IST 12-hour text. Hidden: link_type (REVISION / GRN / PURCHASE_BILL), link_id, link_year, sort_key.',
 'sort_key', 'Ascending', 'Desktop', true, false, 'system',
$g229$SELECT to_char(t.tsl_changed_on AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '2' || lpad(t.tsl_seq_no::text, 6, '0') AS sort_key,
       to_char(t.tsl_changed_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM') AS "when",
       CASE t.tsl_event WHEN 'CREATED' THEN 'Created' WHEN 'POSTED' THEN 'Confirmed' WHEN 'AMENDED' THEN 'Amended'
            WHEN 'CANCELLED' THEN 'Cancelled' WHEN 'CLOSED' THEN 'Short-closed' WHEN 'SUBMITTED' THEN 'Sent for approval'
            WHEN 'APPROVED' THEN 'Approved' WHEN 'REJECTED' THEN 'Not approved'
            ELSE initcap(replace(lower(t.tsl_event), '_', ' ')) END AS what,
       COALESCE(u.usr_login_name, NULLIF(btrim(t.tsl_created_by), ''), '') AS by_user,
       COALESCE(t.tsl_remarks, '') AS detail,
       NULL::text AS link_type,
       NULL::text AS link_id,
       NULL::text AS link_year,
       NULL::text AS link_refno
  FROM public.txn_status_log t
  LEFT JOIN public.user_master u ON u.usr_id = t.tsl_changed_by
                               AND t.tsl_changed_by <> '00000000-0000-0000-0000-000000000000'
 WHERE t.tsl_src_doc_type = 'PURCHASE_ORDER'
   AND t.tsl_src_doc_id::text = 'ipo_id'
   AND t.tsl_acc_year = 'iacc_year'
   AND NOT t.tsl_is_deleted
UNION ALL
SELECT to_char(l.log_date AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '3' || lpad(l.log_rev_no::text, 6, '0'),
       to_char(l.log_date AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM'),
       'Saved (revision ' || l.log_rev_no || ')',
       COALESCE(u.usr_login_name, ''),
       COALESCE(l.log_notes, ''),
       'REVISION',
       l.log_id::text,
       NULL,
       'Rev ' || l.log_rev_no
  FROM audit.audit_log l
  LEFT JOIN public.user_master u ON u.usr_id = l.log_user_id
 WHERE l.log_screen_id = 160
   AND l.log_table_name = 'pur_order'
   AND l.log_pk = 'ipo_id'
   AND l.log_rev_no IS NOT NULL
UNION ALL
SELECT to_char(g.grn_created_on AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '4000000',
       to_char(g.grn_created_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM'),
       'GRN ' || lower(g.grn_status),
       COALESCE(u.usr_login_name, g.grn_created_by, ''),
       count(*) || ' line(s) received against this order',
       'GRN',
       g.grn_id::text,
       g.grn_acc_year::text,
       g.grn_refno
  FROM purchase.pur_grn_item gi
  JOIN purchase.pur_grn g ON g.grn_id = gi.gri_grn_id AND g.grn_acc_year = gi.gri_acc_year
  LEFT JOIN public.user_master u ON u.usr_id::text = g.grn_created_by
 WHERE gi.gri_src_doc_type = 'PURCHASE_ORDER'
   AND gi.gri_src_doc_id::text = 'ipo_id'
   AND NOT gi.gri_is_deleted
   AND NOT g.grn_is_deleted
 GROUP BY g.grn_id, g.grn_acc_year, g.grn_refno, g.grn_status, g.grn_created_on, g.grn_created_by, u.usr_login_name
UNION ALL
SELECT to_char(p.pi_created_on AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '5000000',
       to_char(p.pi_created_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM'),
       'Purchase bill ' || lower(p.pi_status),
       COALESCE(u.usr_login_name, p.pi_created_by, ''),
       count(*) || ' line(s) billed against this order',
       'PURCHASE_BILL',
       p.pi_id::text,
       p.pi_acc_year::text,
       p.pi_refno
  FROM purchase.pur_invoice_item pii
  JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
  LEFT JOIN purchase.pur_grn_item g2 ON pii.pii_src_doc_type = 'GRN' AND g2.gri_id = pii.pii_src_item_id
  LEFT JOIN public.user_master u ON u.usr_id::text = p.pi_created_by
 WHERE NOT pii.pii_is_deleted
   AND NOT p.pi_is_deleted
   AND ((pii.pii_src_doc_type = 'PURCHASE_ORDER' AND pii.pii_src_doc_id::text = 'ipo_id')
        OR (g2.gri_src_doc_type = 'PURCHASE_ORDER' AND g2.gri_src_doc_id::text = 'ipo_id'))
 GROUP BY p.pi_id, p.pi_acc_year, p.pi_refno, p.pi_status, p.pi_created_on, p.pi_created_by, u.usr_login_name
UNION ALL
SELECT to_char(pl.plg_printed_on AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '6000000',
       to_char(pl.plg_printed_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM'),
       CASE pl.plg_output_mode WHEN 'PREVIEW' THEN 'Print preview' WHEN 'FILE' THEN 'Saved as a file'
            WHEN 'EMAIL' THEN 'Sent by email' WHEN 'REPRINT' THEN 'Reprinted' ELSE 'Printed' END,
       COALESCE(u.usr_login_name, ''),
       concat_ws(' · ', 'copy ' || pl.plg_copy_no, lower(pl.plg_status)),
       NULL,
       NULL,
       NULL,
       NULL
  FROM public.print_log pl
  LEFT JOIN public.user_master u ON u.usr_id = pl.plg_printed_by
 WHERE pl.plg_src_doc_type = 'PURCHASE_ORDER'
   AND pl.plg_src_doc_id::text = 'ipo_id'
UNION ALL
SELECT to_char(h.txh_converted_on AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '1000000',
       to_char(h.txh_converted_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM'),
       CASE h.txh_kind WHEN 'AUTOSAVE' THEN 'Brought back after a close' ELSE 'Picked from hold' END,
       COALESCE(u.usr_login_name, ''),
       'held ' || to_char(h.txh_hold_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM'),
       NULL,
       NULL,
       NULL,
       NULL
  FROM public.txn_hold h
  LEFT JOIN public.user_master u ON u.usr_id = h.txh_converted_by
 WHERE h.txh_doc_type = 'PURCHASE_ORDER'
   AND h.txh_converted_doc_id::text = 'ipo_id'
 ORDER BY sort_key$g229$),
(230, 'POPUP - PO RECEIVED AGAINST',
 'Purchase Order (menu 23) History > Received against: per PO line, every GRN line and purchase bill line made from it (any status, shown), qty in the PO line''s unit, the bill rate on bill rows. Tokens (compared as text): ipo_id, iacc_year. Hidden: doc_type (GRN / PURCHASE_BILL), doc_id, acc_year.',
 'line_no', 'Ascending', 'Desktop', true, false, 'system',
$g230$SELECT poi.poi_line_no AS line_no,
       im.item_name_en AS item_name,
       um.unit_name AS unit_name,
       r.doc_kind AS doc_kind,
       r.refno AS refno,
       r.doc_date AS doc_date,
       r.status AS status,
       round(r.base_qty / NULLIF(poi.poi_to_base_factor, 0), 3) AS qty_in_po_unit,
       r.rate AS bill_rate,
       r.doc_type AS doc_type,
       r.doc_id::text AS doc_id,
       r.acc_year AS acc_year
  FROM purchase.pur_order_item poi
  JOIN inventory.item_master im ON im.item_id = poi.poi_item_id
  JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = poi.poi_uom_id
  JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
  JOIN (SELECT gi.gri_src_item_id AS po_line, 'GRN' AS doc_kind, 'GRN' AS doc_type, g.grn_id AS doc_id,
               g.grn_acc_year::text AS acc_year, g.grn_refno AS refno, g.grn_doc_date AS doc_date, g.grn_status AS status,
               (gi.gri_received_qty + gi.gri_damaged_qty) * gi.gri_to_base_factor AS base_qty, NULL::numeric AS rate
          FROM purchase.pur_grn_item gi
          JOIN purchase.pur_grn g ON g.grn_id = gi.gri_grn_id AND g.grn_acc_year = gi.gri_acc_year
         WHERE gi.gri_src_doc_type = 'PURCHASE_ORDER'
           AND gi.gri_src_doc_id::text = 'ipo_id'
           AND NOT gi.gri_is_deleted
           AND NOT g.grn_is_deleted
        UNION ALL
        SELECT pii.pii_src_item_id, 'Bill', 'PURCHASE_BILL', p.pi_id, p.pi_acc_year::text, p.pi_refno, p.pi_doc_date,
               p.pi_status, pii.pii_billed_qty * pii.pii_to_base_factor, pii.pii_rate
          FROM purchase.pur_invoice_item pii
          JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
         WHERE pii.pii_src_doc_type = 'PURCHASE_ORDER'
           AND pii.pii_src_doc_id::text = 'ipo_id'
           AND NOT pii.pii_is_deleted
           AND NOT p.pi_is_deleted) r ON r.po_line = poi.poi_id
 WHERE poi.poi_po_id::text = 'ipo_id'
   AND poi.poi_acc_year = 'iacc_year'
   AND NOT poi.poi_is_deleted
 ORDER BY poi.poi_line_no, r.doc_date, r.refno$g230$),
(231, 'POPUP - ITEM SUPPLIER RATES',
 'Last purchases (F11) top list, Rate by supplier: per supplier, the newest POSTED purchase bill line of the item in this company, its rate, disc %, sch % and landed cost per unit w/o GST, all in the asked unit; bills, lowest rate and qty of the last 365 days; is_cheapest marks the lowest landed. Tokens (send every one; compared as text): icompany_id, iitem_id, iuom_id (the unit the figures are shown in), ibranch_id ('''' = every branch). Hidden: is_cheapest, supplier_id, pi_id, acc_year.',
 'landed_cost', 'Ascending', 'Desktop', true, false, 'system',
$g231$WITH asked AS (
  SELECT iuc.iuc_to_base_factor AS f
    FROM inventory.item_unit_conversion iuc
   WHERE iuc.iuc_id::text = 'iuom_id'
), bill_lines AS (
  SELECT pi.pi_supplier_id, s.sup_name, pi.pi_id, pi.pi_acc_year, pi.pi_refno, pi.pi_doc_date, pi.pi_created_on, pii.pii_line_no,
         pii.pii_rate / NULLIF(pii.pii_to_base_factor, 0) AS rate_base,
         pii.pii_landed_cost_wot AS landed_base,
         pii.pii_disc_pct, pii.pii_sch_pct,
         pii.pii_billed_qty * pii.pii_to_base_factor AS qty_base
    FROM purchase.pur_invoice_item pii
    JOIN purchase.pur_invoice pi ON pi.pi_id = pii.pii_pi_id AND pi.pi_acc_year = pii.pii_acc_year
    JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
   WHERE pi.pi_company_id::text = 'icompany_id'
     AND pii.pii_item_id::text = 'iitem_id'
     AND (NULLIF('ibranch_id', '') IS NULL OR pi.pi_branch_id::text = 'ibranch_id')
     AND pi.pi_status = 'POSTED'
     AND NOT pi.pi_is_deleted
     AND NOT pii.pii_is_deleted
     AND pii.pii_billed_qty > 0
), latest AS (
  SELECT DISTINCT ON (b.pi_supplier_id) b.*
    FROM bill_lines b
   ORDER BY b.pi_supplier_id, b.pi_doc_date DESC, b.pi_created_on DESC, b.pii_line_no
), last_12m AS (
  SELECT b.pi_supplier_id, count(DISTINCT b.pi_id) AS bills, min(b.rate_base) AS min_rate_base, sum(b.qty_base) AS qty_base
    FROM bill_lines b
   WHERE b.pi_doc_date >= current_date - 365
   GROUP BY b.pi_supplier_id
)
SELECT l.sup_name AS supplier_name,
       l.pi_doc_date AS last_date,
       l.pi_refno AS last_refno,
       round(l.rate_base * a.f, 2) AS last_rate,
       l.pii_disc_pct AS disc_pct,
       l.pii_sch_pct AS sch_pct,
       round(l.landed_base * a.f, 2) AS landed_cost,
       COALESCE(y.bills, 0) AS bills_12m,
       round(y.min_rate_base * a.f, 2) AS min_rate_12m,
       round(y.qty_base / NULLIF(a.f, 0), 3) AS qty_12m,
       (rank() OVER (ORDER BY l.landed_base) = 1) AS is_cheapest,
       l.pi_supplier_id::text AS supplier_id,
       l.pi_id::text AS pi_id,
       l.pi_acc_year::text AS acc_year
  FROM latest l
 CROSS JOIN asked a
  LEFT JOIN last_12m y ON y.pi_supplier_id = l.pi_supplier_id
 ORDER BY l.landed_base, l.sup_name$g231$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_notes, grid_column_is_deleted, grid_column_created_by)
SELECT v.id, v.grid, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.visible, v.filter,
       false, false, v.fld, false, 'system'
  FROM (VALUES
    ('01a2129c-2290-7000-8000-000000229001'::uuid, 229::bigint, 1::integer, 'When'::text, 'when'::text, 'Text'::text, 14.00::numeric, 'Left'::text, true::boolean, false::boolean, 'POPUP - PO TIMELINE'::text)
   ,('01a2129c-2290-7000-8000-000000229002', 229,  2, 'What happened' , 'what'           , 'Text'    ,  18.00, 'Left'  , true , true , 'POPUP - PO TIMELINE')
   ,('01a2129c-2290-7000-8000-000000229003', 229,  3, 'By'            , 'by_user'        , 'Text'    ,  10.00, 'Left'  , true , true , 'POPUP - PO TIMELINE')
   ,('01a2129c-2290-7000-8000-000000229004', 229,  4, 'Detail'        , 'detail'         , 'Text'    ,  40.00, 'Left'  , true , true , 'POPUP - PO TIMELINE')
   ,('01a2129c-2290-7000-8000-000000229005', 229,  5, 'Document'      , 'link_refno'     , 'Text'    ,  18.00, 'Left'  , true , true , 'POPUP - PO TIMELINE')
   ,('01a2129c-2290-7000-8000-000000229006', 229,  6, 'Link type'     , 'link_type'      , 'Text'    ,   0.00, 'Left'  , false, false, 'POPUP - PO TIMELINE')
   ,('01a2129c-2290-7000-8000-000000229007', 229,  7, 'Link id'       , 'link_id'        , 'Text'    ,   0.00, 'Left'  , false, false, 'POPUP - PO TIMELINE')
   ,('01a2129c-2290-7000-8000-000000229008', 229,  8, 'Link year'     , 'link_year'      , 'Text'    ,   0.00, 'Left'  , false, false, 'POPUP - PO TIMELINE')
   ,('01a2129c-2290-7000-8000-000000229009', 229,  9, 'Sort'          , 'sort_key'       , 'Text'    ,   0.00, 'Left'  , false, false, 'POPUP - PO TIMELINE')
   ,('01a2129c-2300-7000-8000-000000230001', 230,  1, 'Line'          , 'line_no'        , 'Number'  ,   5.00, 'Right' , true , false, 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2300-7000-8000-000000230002', 230,  2, 'Item'          , 'item_name'      , 'Text'    ,  26.00, 'Left'  , true , true , 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2300-7000-8000-000000230003', 230,  3, 'Unit'          , 'unit_name'      , 'Text'    ,   6.00, 'Left'  , true , false, 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2300-7000-8000-000000230004', 230,  4, 'Came on'       , 'doc_kind'       , 'Text'    ,   8.00, 'Left'  , true , true , 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2300-7000-8000-000000230005', 230,  5, 'No'            , 'refno'          , 'Text'    ,  18.00, 'Left'  , true , true , 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2300-7000-8000-000000230006', 230,  6, 'Date'          , 'doc_date'       , 'Date'    ,   9.00, 'Center', true , false, 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2300-7000-8000-000000230007', 230,  7, 'Status'        , 'status'         , 'Text'    ,   8.00, 'Center', true , true , 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2300-7000-8000-000000230008', 230,  8, 'Qty (PO unit)' , 'qty_in_po_unit' , 'Number'  ,  11.00, 'Right' , true , false, 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2300-7000-8000-000000230009', 230,  9, 'Bill rate'     , 'bill_rate'      , 'Currency',   9.00, 'Right' , true , false, 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2300-7000-8000-000000230010', 230, 10, 'Doc type'      , 'doc_type'       , 'Text'    ,   0.00, 'Left'  , false, false, 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2300-7000-8000-000000230011', 230, 11, 'Doc id'        , 'doc_id'         , 'Text'    ,   0.00, 'Left'  , false, false, 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2300-7000-8000-000000230012', 230, 12, 'Year'          , 'acc_year'       , 'Text'    ,   0.00, 'Left'  , false, false, 'POPUP - PO RECEIVED AGAINST')
   ,('01a2129c-2310-7000-8000-000000231001', 231,  1, 'Supplier'      , 'supplier_name'  , 'Text'    ,  25.00, 'Left'  , true , true , 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231002', 231,  2, 'Last bill'     , 'last_date'      , 'Date'    ,   8.00, 'Center', true , false, 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231003', 231,  3, 'Bill no'       , 'last_refno'     , 'Text'    ,  14.00, 'Left'  , true , true , 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231004', 231,  4, 'Last rate'     , 'last_rate'      , 'Currency',   8.00, 'Right' , true , false, 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231005', 231,  5, 'Disc %'        , 'disc_pct'       , 'Number'  ,   6.00, 'Right' , true , false, 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231006', 231,  6, 'Sch %'         , 'sch_pct'        , 'Number'  ,   6.00, 'Right' , true , false, 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231007', 231,  7, 'Landed / unit' , 'landed_cost'    , 'Currency',   9.00, 'Right' , true , false, 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231008', 231,  8, 'Bills (12 m)'  , 'bills_12m'      , 'Number'  ,   7.00, 'Right' , true , false, 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231009', 231,  9, 'Lowest (12 m)' , 'min_rate_12m'   , 'Currency',   9.00, 'Right' , true , false, 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231010', 231, 10, 'Qty (12 m)'    , 'qty_12m'        , 'Number'  ,   8.00, 'Right' , true , false, 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231011', 231, 11, 'Cheapest'      , 'is_cheapest'    , 'Boolean' ,   0.00, 'Left'  , false, false, 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231012', 231, 12, 'Supplier id'   , 'supplier_id'    , 'Text'    ,   0.00, 'Left'  , false, false, 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231013', 231, 13, 'Bill id'       , 'pi_id'          , 'Text'    ,   0.00, 'Left'  , false, false, 'POPUP - ITEM SUPPLIER RATES')
   ,('01a2129c-2310-7000-8000-000000231014', 231, 14, 'Year'          , 'acc_year'       , 'Text'    ,   0.00, 'Left'  , false, false, 'POPUP - ITEM SUPPLIER RATES')
       ) v(id, grid, no, name, fld, typ, width, align, visible, filter, grid_name)
 WHERE EXISTS (SELECT 1 FROM fixed.grid_details d
                WHERE d.grid_id = v.grid AND d.grid_name = v.grid_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.grid_columns e
                    WHERE e.grid_id = v.grid AND e.grid_column_number = v.no AND e.grid_column_is_deleted = false)
ON CONFLICT (grid_column_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details),
                       (SELECT last_value FROM fixed.grid_details_grid_id_seq)));


-- ── 4 · grid 71 POPUP - ITEMS: + iunits_mode / iunit_side (plan 4.3, C11) ──
DO $mig$
DECLARE
    v_old_sql  text := $old$SELECT
	IM.item_id,
	CM.iuc_id AS item_uom_id,
	IM.item_name_en,
	UM.unit_name
FROM inventory.item_master IM
	 INNER JOIN inventory.item_unit_conversion CM ON CM.iuc_item_id = IM.item_id
	        AND COALESCE(CM.iuc_is_deleted, false) = false
	 INNER JOIN inventory.item_unit_master UM ON UM.unit_id = CM.iuc_unit_id
	        AND UM.unit_is_deleted = false
WHERE IM.item_is_active = true AND IM.item_is_deleted = false
	AND (NULLIF(NULLIF('iitem_company_id', ''), 'iitem_company' || '_id') IS NULL
	     OR IM.item_company_id IS NULL
	     OR IM.item_company_id::text = lower(NULLIF(NULLIF('iitem_company_id', ''), 'iitem_company' || '_id')))
	AND (NULLIF(NULLIF('iitem_branch_id', ''), 'iitem_branch' || '_id') IS NULL
	     OR IM.item_branch_id IS NULL
	     OR IM.item_branch_id::text = lower(NULLIF(NULLIF('iitem_branch_id', ''), 'iitem_branch' || '_id')))
ORDER BY IM.item_name_en$old$;
    v_new_sql  text := $new$SELECT
	IM.item_id,
	CM.iuc_id AS item_uom_id,
	IM.item_name_en,
	UM.unit_name
FROM inventory.item_master IM
	 INNER JOIN inventory.item_unit_conversion CM ON CM.iuc_item_id = IM.item_id
	        AND COALESCE(CM.iuc_is_deleted, false) = false
	 INNER JOIN inventory.item_unit_master UM ON UM.unit_id = CM.iuc_unit_id
	        AND UM.unit_is_deleted = false
WHERE IM.item_is_active = true AND IM.item_is_deleted = false
	AND (NULLIF(NULLIF('iitem_company_id', ''), 'iitem_company' || '_id') IS NULL
	     OR IM.item_company_id IS NULL
	     OR IM.item_company_id::text = lower(NULLIF(NULLIF('iitem_company_id', ''), 'iitem_company' || '_id')))
	AND (NULLIF(NULLIF('iitem_branch_id', ''), 'iitem_branch' || '_id') IS NULL
	     OR IM.item_branch_id IS NULL
	     OR IM.item_branch_id::text = lower(NULLIF(NULLIF('iitem_branch_id', ''), 'iitem_branch' || '_id')))
	AND (COALESCE(NULLIF(NULLIF('iunits_mode', ''), 'iunits' || '_mode'), 'EVERY_UNIT') <> 'ONE_PER_ITEM'
	     OR CM.iuc_id = (SELECT D.iuc_id
	                       FROM inventory.item_unit_conversion D
	                            INNER JOIN inventory.item_unit_master DU ON DU.unit_id = D.iuc_unit_id
	                                   AND DU.unit_is_deleted = false
	                      WHERE D.iuc_item_id = IM.item_id
	                        AND COALESCE(D.iuc_is_deleted, false) = false
	                      ORDER BY CASE WHEN NULLIF(NULLIF('iunit_side', ''), 'iunit' || '_side') = 'P'
	                                         AND D.iuc_id = IM.item_purchase_uom_id THEN 0 ELSE 1 END,
	                               D.iuc_is_default_unit DESC, D.iuc_is_base_unit DESC, D.iuc_unit_slno, D.iuc_id
	                      LIMIT 1))
ORDER BY IM.item_name_en$new$;
    v_new_desc text := 'Item picker for every voucher line grid. Scoped by the OPTIONAL iitem_company_id (that company''s items plus the shared ones - a blank item company means every company) and iitem_branch_id (this branch''s items plus the company-wide ones). Either key may be left out of grid_param: an unsent key filters nothing. iunits_mode (the company setting inventory.item_list_units) and iunit_side are optional too: iunits_mode unsent, '''' or EVERY_UNIT = a row per unit (as before); ONE_PER_ITEM = one row per item, in its purchase unit when iunit_side = P (purchase screens) and the item card names a live one, else its default unit, else its base unit, else its first.';
    r          fixed.grid_details%ROWTYPE;
BEGIN
    SELECT * INTO r
      FROM fixed.grid_details g
     WHERE g.grid_id = 71
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20261130100400: grid 71 is not here (Grid_Details.sql carries the new row). Skipped.';
        RETURN;
    END IF;
    IF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_new_sql, '\s+', ' ', 'g') THEN
        NULL;
    ELSIF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_old_sql, '\s+', ' ', 'g') THEN
        UPDATE fixed.grid_details
           SET grid_sql         = v_new_sql,
               grid_description = v_new_desc,
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 71;
    ELSE
        RAISE NOTICE '20261130100400: grid 71 SQL is not the text this migration replaces (edited on this site?). Left as is: ONE_PER_ITEM will list every unit here.';
    END IF;
END
$mig$;


-- ── 4b · grid 199 POPUP - ITEM PURCHASE HISTORY: landed per the line's unit ─
DO $mig199$
DECLARE
    v_old_sql  text := $old199$SELECT pi.pi_id, pi.pi_company_id, pi.pi_branch_id, pi.pi_acc_year, pi.pi_doc_date, pi.pi_refno, s.sup_name, pi.pi_supplier_inv_no,
       um.unit_name, pii.pii_billed_qty, pii.pii_free_qty, pii.pii_rate, pii.pii_disc_pct, pii.pii_sch_pct,
       pii.pii_landed_cost_wot, pii.pii_mrp, pii.pii_gst_pct, pii.pii_uom_id, pi.pi_supplier_id
  FROM purchase.pur_invoice_item pii
  JOIN purchase.pur_invoice pi ON pi.pi_id = pii.pii_pi_id AND pi.pi_acc_year = pii.pii_acc_year
  JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = pii.pii_uom_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
 WHERE pi.pi_company_id::text = 'icompany_id' AND pii.pii_item_id::text = 'iitem_id'
   AND (NULLIF('isupplier_id', '') IS NULL OR pi.pi_supplier_id::text = 'isupplier_id')
   AND (NULLIF('ibranch_id', '') IS NULL OR pi.pi_branch_id::text = 'ibranch_id')
   AND pi.pi_status = 'POSTED' AND NOT pi.pi_is_deleted AND NOT pii.pii_is_deleted
 ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC
 LIMIT 50$old199$;
    v_new_sql  text := $new199$SELECT pi.pi_id, pi.pi_company_id, pi.pi_branch_id, pi.pi_acc_year, pi.pi_doc_date, pi.pi_refno, s.sup_name, pi.pi_supplier_inv_no,
       um.unit_name, pii.pii_billed_qty, pii.pii_free_qty, pii.pii_rate, pii.pii_disc_pct, pii.pii_sch_pct,
       round(pii.pii_landed_cost_wot * pii.pii_to_base_factor, 6) AS pii_landed_cost_wot, pii.pii_mrp, pii.pii_gst_pct, pii.pii_uom_id, pi.pi_supplier_id
  FROM purchase.pur_invoice_item pii
  JOIN purchase.pur_invoice pi ON pi.pi_id = pii.pii_pi_id AND pi.pi_acc_year = pii.pii_acc_year
  JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = pii.pii_uom_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
 WHERE pi.pi_company_id::text = 'icompany_id' AND pii.pii_item_id::text = 'iitem_id'
   AND (NULLIF('isupplier_id', '') IS NULL OR pi.pi_supplier_id::text = 'isupplier_id')
   AND (NULLIF('ibranch_id', '') IS NULL OR pi.pi_branch_id::text = 'ibranch_id')
   AND pi.pi_status = 'POSTED' AND NOT pi.pi_is_deleted AND NOT pii.pii_is_deleted
 ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC
 LIMIT 50$new199$;
    v_new_desc text := 'Last purchases of one item (COM-04: Purchase Entry 24, PO 23, GRN): its last 50 POSTED bill lines, newest first, with unit, qty, free, rate, disc %, sch %, landed cost per unit of the line (w/o GST, in the line''s unit, as the rate), MRP and GST %. Tokens (send every one; '''' = all): icompany_id, iitem_id, isupplier_id, ibranch_id.';
    r          fixed.grid_details%ROWTYPE;
BEGIN
    SELECT * INTO r
      FROM fixed.grid_details g
     WHERE g.grid_id = 199
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20261130100400: grid 199 is not here (Grid_Details.sql carries the new row). Skipped.';
        RETURN;
    END IF;
    IF r.grid_name IS DISTINCT FROM 'POPUP - ITEM PURCHASE HISTORY' THEN
        RAISE NOTICE '20261130100400: grid 199 is "%", not POPUP - ITEM PURCHASE HISTORY. Left as is.', r.grid_name;
        RETURN;
    END IF;
    IF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_new_sql, '\s+', ' ', 'g') THEN
        NULL;
    ELSIF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_old_sql, '\s+', ' ', 'g') THEN
        UPDATE fixed.grid_details
           SET grid_sql         = v_new_sql,
               grid_description = v_new_desc,
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 199;
    ELSE
        RAISE NOTICE '20261130100400: grid 199 SQL is not the text 20261104130000 shipped (edited on this site?). Left as is: Landed / unit stays per base unit here.';
    END IF;
END
$mig199$;


-- ── 5 · wording rows (notes 120), catalogue 2026-11-30.3 (plan 4.4) ──────
-- No params. Phase 2b's PO save raises the four PUR_PO_ codes (fields
-- lines.{i}.qty, lines.{i}.discPct / .schPct, header.expectedDate,
-- header.creditDays); /txn/find raises TXN_FIND_NOT_FOUND (field number).
INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('PUR_PO_LINE_NO_QTY', '', 'en', 'No quantity', 'A line has no ordered and no free quantity.', 'Type the quantity, or remove the line with −.')
    ,('PUR_PO_DISC_OVER_100', '', 'en', 'Wrong discount', 'A discount or scheme is more than 100 %.', 'Type a discount from 0 to 100.')
    ,('PUR_PO_EXPECTED_BEFORE_DATE', '', 'en', 'Wrong expected date', 'The expected date is before the PO date.', 'Pick a date on or after the PO date.')
    ,('PUR_PO_CREDIT_DAYS_MAX', '', 'en', 'Too many days', 'Credit days can be 3650 at most.', 'Type 3650 or fewer.')
    ,('TXN_FIND_NOT_FOUND', '', 'en', 'Not found', 'No document has this number in this branch and year.', 'Check the number, or open the list (Ctrl+O).')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-11-30.3',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-11-30.3';
