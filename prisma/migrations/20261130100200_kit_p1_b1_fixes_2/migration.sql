-- ═══════════════════════════════════════════════════════════════════════════
--  Kit phase 1, Phase B1 review fix batch (DB part)                 2026-11-30
--  Folder: prisma/migrations/20261130100200_kit_p1_b1_fixes_2/ (share copies:
--  Shared/Prathap/inventory/sql/20261130100200_kit_p1_b1_fixes_2.sql and
--  Shared/Prathap/admin/sql/kit-p1-b1-fixes-2-migration.sql, run by
--  run-kit-p1-b1-fixes-2-apply.sh, checked by kit-p1-b1-fixes-2-assert.sql).
--
--  Section "DB (db-schema)" of inventory/kit-repack/
--  fix-batch-kit-p1-b1-2026-11-30.md (the user's answers U1-U4, 2026-11-30,
--  all as recommended). Sorts after 20261130100100_kit_p1_b1_fixes, which is
--  applied on dev and is not edited. Every id, name and value below was read
--  from the live dev DB on 2026-11-30.
--
--   1 · D2 (review S4): pin audit.audit_screen 171 "Stock Conversion",
--       transaction, module INVENTORY (as 168-170). NexERP pins 171
--       (stock_conversion_entity.h). Inserted when 171 is free, as Voucher
--       Types 163 (20261116120000) and Delivery Note 164 (20261117100000)
--       were. On dev the row is already there (made by the first audit write,
--       2026-11-28 19:49, module empty): only its empty module is filled. The
--       server fills screen_audit_sql on the first write. Then the id
--       sequence is kept ahead. Stops when 171 is another screen, or another
--       row is named Stock Conversion.
--   2 · D3 (U4): the grid titles the one-line headers cut, at the screen's
--       normal size (1680-1900 px wide; the cuts were seen at 1680), in
--       ui_tables 94-96. Each new title fits its column down to a 1600 px
--       wide screen (Noto Sans Bold 12 px, padding 6 + 6, border 1).
--         94 Items made:   5 Qty to make   -> To make       (4.43 kept)
--                         10 Packing ₹ / 1 -> Packing / 1   4.58 -> 5.20
--                         15 Shelf min       kept           3.64 -> 4.65
--                          1 Item made       kept          12.96 -> 12.16
--                         17 Value           kept           7.35 -> 6.52
--         95 What goes in: 7 Same-material scrap back -> Same-mat. scrap
--                                                           (7.51 kept)
--         96 Scrap:        3 Same material -> Same mat.     7.31 -> 10.50
--                          1 Scrap item      kept          21.16 -> 19.56
--                          2 From input      kept          22.06 -> 20.47
--       Each table's shown widths still add up to 100.00. 97 / 98: no title
--       is cut, no change. A title moves only while it holds the old title;
--       a table's widths move only while all its listed columns hold the
--       widths 20261130100000 gave them (a width dragged on this site since:
--       that table's widths are left as they are, with a NOTICE).
--   3 · D1 wording (notes 120), catalogue 2026-11-29.5 -> 2026-11-30.1
--       (1096 -> 1099 rows):
--         SCV_INPUT_ONLY_EXPIRED (409, U1): a Make input whose godown holds
--           only lots that expired before the entry date. {input}, {godown}.
--         SCV_SCRAP_ABOVE_INPUT (422, U3): scrap worth more than its input's
--           OUT value (Make: an input's scrap + written off; Break: the item
--           broken). {scrap}, {scrapValue}, {input}, {outValue}; the server
--           sends the two values as plain numbers (the words carry the ₹).
--         SCV_COMPANY_MISMATCH (422, review N5): a made item, a scrap item or
--           the packer (Packed by) of another company. {what}, {name}; words
--           as VEH_ / TRN_COMPANY_MISMATCH, told to pick, not to log in.
--       prisma/seed/Error_Messages.json carries the same three rows.
--
--  prisma/seed/Ui_Table_Columns.sql carries the new titles and widths.
--  Data only: no DDL, no Prisma change, no function or trigger.
--  Re-runnable: applied twice in one transaction the second run changes
--  nothing. On a fresh database (the seeds run after the migrations) the
--  ui_tables rows are absent here and come from the seed.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 0 · guard: audit screen 171 is free, or already Stock Conversion ──────
DO $guard$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(format('audit screen %s "%s"', s.screen_id, s.screen_name), ', ' ORDER BY s.screen_id)
      INTO v_clash
      FROM audit.audit_screen s
     WHERE (s.screen_id = 171 OR lower(s.screen_name) = lower('Stock Conversion'))
       AND (s.screen_id, s.screen_name) IS DISTINCT FROM (171, 'Stock Conversion');
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION USING
            MESSAGE = format('Kit phase 1 B1 fixes 2: audit screen 171 must be "Stock Conversion" (NexERP stock_conversion_entity.h pins it), but: %s.', v_clash),
            HINT = 'Move the other screen to a free id (audit.audit_log follows by ON UPDATE CASCADE; check NexERP does not pin that id too), or rename the stray row. Then deploy again.';
    END IF;
END
$guard$;


-- ── 1 · D2: pin audit screen 171 "Stock Conversion" ───────────────────────
INSERT INTO audit.audit_screen (screen_id, screen_name, screen_type, screen_status, screen_module)
SELECT 171, 'Stock Conversion', 'transaction'::audit.audit_screen_type, true, 'INVENTORY'
 WHERE NOT EXISTS (SELECT 1 FROM audit.audit_screen s WHERE s.screen_id = 171);

UPDATE audit.audit_screen
   SET screen_module = 'INVENTORY'
 WHERE screen_id = 171
   AND screen_name = 'Stock Conversion'
   AND screen_module IS NULL;

SELECT setval('audit.audit_screen_screen_id_seq',
              GREATEST((SELECT COALESCE(max(screen_id), 1) FROM audit.audit_screen),
                       (SELECT last_value FROM audit.audit_screen_screen_id_seq)));


-- ── 2 · D3 (U4): shorter titles, widths where a short title will not fit ──
DO $titles$
DECLARE
    t      record;
    v_old  integer;
    v_new  integer;
    v_all  integer;
BEGIN
    DROP TABLE IF EXISTS pg_temp.kp_b1f2_cols;
    CREATE TEMP TABLE kp_b1f2_cols (id bigint, tbl bigint, no bigint, old_name text, new_name text,
                                    old_w numeric, new_w numeric) ON COMMIT DROP;
    INSERT INTO kp_b1f2_cols VALUES
        (2941, 94,  1, 'Item made',                'Item made',       12.96, 12.16),
        (2945, 94,  5, 'Qty to make',              'To make',          4.43,  4.43),
        (2950, 94, 10, 'Packing ₹ / 1',            'Packing / 1',      4.58,  5.20),
        (2955, 94, 15, 'Shelf min',                'Shelf min',        3.64,  4.65),
        (2957, 94, 17, 'Value',                    'Value',            7.35,  6.52),
        (2968, 95,  7, 'Same-material scrap back', 'Same-mat. scrap',  7.51,  7.51),
        (2976, 96,  1, 'Scrap item',               'Scrap item',      21.16, 19.56),
        (2977, 96,  2, 'From input',               'From input',      22.06, 20.47),
        (2978, 96,  3, 'Same material',            'Same mat.',        7.31, 10.50);

    -- titles: only while the old title is there
    UPDATE fixed.ui_table_columns c
       SET ui_tbl_clm_name        = k.new_name,
           ui_tbl_clm_modified_by = 'system',
           ui_tbl_clm_modified_on = now()
      FROM kp_b1f2_cols k
     WHERE c.ui_tbl_clm_id = k.id
       AND c.ui_tbl_clm_table_id = k.tbl
       AND c.ui_tbl_clm_no = k.no
       AND NOT c.ui_tbl_clm_is_deleted
       AND k.new_name <> k.old_name
       AND c.ui_tbl_clm_name = k.old_name;

    -- widths: a table at a time, only while all its listed columns hold the old widths
    FOR t IN SELECT k.tbl, count(*) AS n
               FROM kp_b1f2_cols k
              WHERE k.new_w <> k.old_w
              GROUP BY k.tbl
              ORDER BY k.tbl
    LOOP
        SELECT count(*) FILTER (WHERE c.ui_tbl_clm_column_width = k.old_w),
               count(*) FILTER (WHERE c.ui_tbl_clm_column_width = k.new_w),
               count(c.ui_tbl_clm_id)
          INTO v_old, v_new, v_all
          FROM kp_b1f2_cols k
          LEFT JOIN fixed.ui_table_columns c
                 ON c.ui_tbl_clm_id = k.id
                AND c.ui_tbl_clm_table_id = k.tbl
                AND c.ui_tbl_clm_no = k.no
                AND NOT c.ui_tbl_clm_is_deleted
         WHERE k.tbl = t.tbl
           AND k.new_w <> k.old_w;

        IF v_all = 0 THEN
            RAISE NOTICE '20261130100200: ui_table % is not here (Ui_Table_Columns.sql carries it). Skipped.', t.tbl;
        ELSIF v_old = t.n THEN
            UPDATE fixed.ui_table_columns c
               SET ui_tbl_clm_column_width = k.new_w,
                   ui_tbl_clm_modified_by  = 'system',
                   ui_tbl_clm_modified_on  = now()
              FROM kp_b1f2_cols k
             WHERE k.tbl = t.tbl
               AND k.new_w <> k.old_w
               AND c.ui_tbl_clm_id = k.id
               AND c.ui_tbl_clm_table_id = k.tbl
               AND c.ui_tbl_clm_no = k.no
               AND NOT c.ui_tbl_clm_is_deleted
               AND c.ui_tbl_clm_column_width = k.old_w;
        ELSIF v_new = t.n THEN
            NULL;
        ELSE
            RAISE NOTICE '20261130100200: ui_table % widths were changed on this site since 20261130100000. Left as they are.', t.tbl;
        END IF;
    END LOOP;
END
$titles$;


-- ── 3 · D1: wording rows (notes 120), catalogue 2026-11-30.1 ──────────────
-- {name} values are filled by the server. ₹ is in the words: the server
-- sends scrapValue / outValue as plain numbers.
INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('SCV_INPUT_ONLY_EXPIRED', '', 'en', 'Only expired stock', 'Only expired {input} is left in {godown}.', 'Bring fresh {input} in first, or pick another godown. Write the expired lots off in Stock Adjustment.')
    ,('SCV_SCRAP_ABOVE_INPUT', '', 'en', 'Scrap worth more than its input', '{scrap} is ₹{scrapValue}, but the {input} used is only ₹{outValue}.', 'Check the scrap qty or rate.')
    ,('SCV_COMPANY_MISMATCH', '', 'en', 'Wrong company', '{name} belongs to another company.', 'Pick one of this company''s.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-11-30.1',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-11-30.1';
