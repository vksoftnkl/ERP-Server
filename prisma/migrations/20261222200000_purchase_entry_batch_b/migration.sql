-- ═══════════════════════════════════════════════════════════════════════════
--  Purchase Entry (menu 24), batch B of the owner's list of 22-12-2026: DB part.
--  Folder: prisma/migrations/20261222200000_purchase_entry_batch_b/migration.sql
--  Plan: Shared/Prathap/purchase/issue-list-2026-12-22/plan-purchase-entry-batch-b.md section 3
--  (rows B3, B7, B11, B12, B13); answers at the end of questions-purchase-entry-batch-b.md.
--  Sorts after 20261222170000_app_theme_maroon_dark.
--
--  1 · ui_table 56 "PURCHASE INVOICE - LINES":
--      the owner's column order (issue-list.md point 20), the rest after Remarks;
--      new 72 Cess %, 73 Cess / unit, 74 Cess amt after Tax (pinned ids 3097-3099 = 3025 + number);
--      shown: HSN 47, Weight 55, Size 28, Colour 30, Model 32; hidden: Wastage 60, 61;
--      57 PO / GRN qty no longer compulsory or a focus stop (it is read-only).
--      Every other show / hide flag, every width and every name stays as the site has it.
--      The site's own column ORDER is replaced (plan decision 8). Users' saved widths and hidden
--      columns are kept by column number in ui.grid_columns and are not touched.
--      Runs once: skipped when 72-74 are there already, so a later re-order by the site stays.
--      New database: no rows yet, skipped; Ui_Table_Columns.sql brings the same layout.
--  2 · fixed.error_message: PUR_RECEIVED_BY_NOT_FOUND, PUR_BILL_NO_VALUE;
--      catalogue -> 2026-12-22.1 (Error_Messages.json carries the same rows and version).
--  3 · public.app_setting_def purchase.po_free_followed_from: the moment this ran, in UTC.
--      Inactive, so no settings screen lists it. The server reads it to keep closed the PO lines
--      whose paid pieces were all in on documents made before it. It replaces the plan's step
--      that wrote a short-close reason on posted POs: NO purchase order is changed here.
--      A re-run keeps the first moment.
--  4 · last, under a 10 s lock_timeout: purchase.pur_invoice.pi_received_by uuid NULL and
--      fk_pi_received_by -> public.employee_master(emp_id), as fk_grn_supervisor. The table is
--      LIST-partitioned by pi_acc_year: both go on the parent and reach every year partition.
--      Catalog-only (no row rewritten); every existing bill reads NULL.
--
--  No table, function, trigger, CHECK, UNIQUE or index. No db_table_master row (pur_invoice is 814;
--  its sync column pi_sync_date and the two sync triggers already cover the new column).
--  Re-running the file changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 0 · guard ──────────────────────────────────────────────────────────────
DO $chk$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('ui_table 56 is named "%s", expected "PURCHASE INVOICE - LINES"', t.ui_tbl_name) AS x
          FROM fixed.ui_tables t
         WHERE t.ui_tbl_id = 56
           AND t.ui_tbl_name IS DISTINCT FROM 'PURCHASE INVOICE - LINES'
        UNION ALL
        SELECT format('ui_table column id %s is table %s column %s, expected table 56 column %s',
                      c.ui_tbl_clm_id, c.ui_tbl_clm_table_id, c.ui_tbl_clm_no, c.ui_tbl_clm_id - 3025)
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_id BETWEEN 3097 AND 3099
           AND (c.ui_tbl_clm_table_id IS DISTINCT FROM 56
                OR c.ui_tbl_clm_no IS DISTINCT FROM c.ui_tbl_clm_id - 3025)
        UNION ALL
        SELECT format('ui_table 56 has a live row %s (column %s, "%s") that this migration did not make',
                      c.ui_tbl_clm_id, c.ui_tbl_clm_no, c.ui_tbl_clm_name)
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_table_id = 56
           AND c.ui_tbl_clm_is_deleted = false
           AND c.ui_tbl_clm_no BETWEEN 72 AND 74
           AND c.ui_tbl_clm_id <> 3025 + c.ui_tbl_clm_no
        UNION ALL
        SELECT format('column purchase.pur_invoice.pi_received_by already exists as %s%s, expected uuid NULL',
                      format_type(a.atttypid, a.atttypmod), CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE '' END)
          FROM pg_attribute a
         WHERE a.attrelid = 'purchase.pur_invoice'::regclass
           AND a.attname = 'pi_received_by' AND NOT a.attisdropped
           AND (a.atttypid <> 'uuid'::regtype OR a.attnotnull)
    ) clash;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Purchase Entry batch B: % . Nothing was changed.', v_clash;
    END IF;
END
$chk$;


-- ── 1 · ui_table 56 PURCHASE INVOICE - LINES ────────────────────────────────
DO $l56$
DECLARE
    c_order CONSTANT bigint[] := ARRAY[
        0, 1, 47, 2, 3, 4, 28, 30, 32, 55, 56, 57, 58,
        5, 6, 7, 8, 9, 10, 11, 45, 39, 46, 40, 52, 12, 13, 14,
        72, 73, 74,
        15, 53, 16, 41, 42, 62, 63,
        43, 64, 68, 33,
        49, 65, 69, 34,
        50, 66, 70, 35,
        51, 67, 71, 36,
        17, 48, 18, 54,
        19, 20, 21, 22, 23, 24, 25, 26, 27, 29, 31, 37, 38, 44, 59, 60, 61];
BEGIN
    IF NOT EXISTS (SELECT 1 FROM fixed.ui_tables t WHERE t.ui_tbl_id = 56) THEN
        RETURN;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns c
                    WHERE c.ui_tbl_clm_table_id = 56 AND c.ui_tbl_clm_is_deleted = false) THEN
        RETURN;
    END IF;
    IF EXISTS (SELECT 1 FROM fixed.ui_table_columns c
                WHERE c.ui_tbl_clm_table_id = 56 AND c.ui_tbl_clm_is_deleted = false
                  AND c.ui_tbl_clm_no BETWEEN 72 AND 74) THEN
        RETURN;
    END IF;

    INSERT INTO fixed.ui_table_columns
           (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width,
            ui_tbl_clm_column_visibility, ui_tbl_clm_column_focus, ui_tbl_clm_column_position,
            ui_tbl_clm_column_necessity, ui_tbl_clm_next_column, ui_tbl_clm_previous_column,
            ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
    SELECT 3025 + v.no, 56, v.no, v.name, v.width, true, false, array_position(c_order, v.no) - 1,
           false, NULL, NULL, true, false, 'migration 20261222200000'
      FROM (VALUES (72::bigint, 'Cess %'::text, 3.03::numeric),
                   (73,         'Cess / unit',  3.79),
                   (74,         'Cess amt',     3.79)) AS v(no, name, width);

    -- a live column this list does not know (none is shipped) goes after the last one, in number order
    WITH want AS (
        SELECT c.ui_tbl_clm_id AS id,
               COALESCE(array_position(c_order, c.ui_tbl_clm_no) - 1,
                        cardinality(c_order) - 1
                        + (row_number() OVER (PARTITION BY array_position(c_order, c.ui_tbl_clm_no) IS NULL
                                                  ORDER BY c.ui_tbl_clm_no, c.ui_tbl_clm_id))::integer) AS pos,
               CASE WHEN c.ui_tbl_clm_no IN (28, 30, 32, 47, 55) THEN true
                    WHEN c.ui_tbl_clm_no IN (60, 61)             THEN false
                    ELSE c.ui_tbl_clm_column_visibility END AS visible,
               CASE WHEN c.ui_tbl_clm_no = 57 THEN false ELSE c.ui_tbl_clm_column_focus END     AS focus,
               CASE WHEN c.ui_tbl_clm_no = 57 THEN false ELSE c.ui_tbl_clm_column_necessity END AS necessity
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_table_id = 56 AND c.ui_tbl_clm_is_deleted = false
    )
    UPDATE fixed.ui_table_columns c
       SET ui_tbl_clm_column_position   = w.pos,
           ui_tbl_clm_column_visibility = w.visible,
           ui_tbl_clm_column_focus      = w.focus,
           ui_tbl_clm_column_necessity  = w.necessity,
           ui_tbl_clm_modified_on       = now(),
           ui_tbl_clm_modified_by       = 'migration 20261222200000'
      FROM want w
     WHERE c.ui_tbl_clm_id = w.id
       AND (c.ui_tbl_clm_column_position, c.ui_tbl_clm_column_visibility,
            c.ui_tbl_clm_column_focus, c.ui_tbl_clm_column_necessity)
           IS DISTINCT FROM (w.pos, w.visible, w.focus, w.necessity);
END
$l56$;

--    Only ever moves the sequence forward (never behind the table).
SELECT setval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'), MAX(ui_tbl_clm_id))
  FROM fixed.ui_table_columns
HAVING MAX(ui_tbl_clm_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id')::regclass), 0);


-- ── 2 · the two messages ────────────────────────────────────────────────────
INSERT INTO fixed.error_message AS e (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('PUR_RECEIVED_BY_NOT_FOUND', '', 'en', 'Received by not found',
      'That person is not in the employee list.',
      'Pick Received by again.'),
     ('PUR_BILL_NO_VALUE', '', 'en', 'Nothing to post',
      'This bill comes to 0.00, so there is nothing to post.',
      'Enter a rate, or put the free goods on the bill they came with.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-12-22.1',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-12-22.1';


-- ── 3 · from when a PO's free pieces are followed ───────────────────────────
INSERT INTO public.app_setting_def
    (asd_id, asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_max_scope,
     asd_label, asd_description, asd_sort_order, asd_is_active, asd_needs_relogin, asd_created_by)
VALUES
    ('01a2179b-9600-7000-8000-000000200001', 'purchase.po_free_followed_from', 'PURCHASE', 'Orders & returns', 'TEXT',
     to_char(now() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'), 'GLOBAL',
     'PO free pieces followed from',
     'Written once by the update that began to follow the free pieces of a purchase order (UTC). A PO line whose paid pieces were all in on GRNs / bills made before this moment stays closed. Not a choice: inactive, so no screen lists it.',
     90, false, false, 'system')
ON CONFLICT (asd_key) DO NOTHING;


-- ── 4 · Received by (last, so its locks are held only to the commit) ────────
--    A long transaction on a bill makes this fail fast instead of queueing every save behind it;
--    deploy again once it is free.
SET LOCAL lock_timeout = '10s';

ALTER TABLE purchase.pur_invoice
    ADD COLUMN IF NOT EXISTS pi_received_by uuid NULL;

DO $fk$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint
                    WHERE conrelid = 'purchase.pur_invoice'::regclass AND conname = 'fk_pi_received_by') THEN
        ALTER TABLE purchase.pur_invoice
            ADD CONSTRAINT fk_pi_received_by FOREIGN KEY (pi_received_by)
            REFERENCES public.employee_master (emp_id) ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;
END
$fk$;

COMMENT ON COLUMN purchase.pur_invoice.pi_received_by IS
  'Received by: the employee who checked the goods in (employee_master.emp_id). NULL = not given.';
