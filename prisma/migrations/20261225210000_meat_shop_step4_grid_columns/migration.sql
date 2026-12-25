-- Meat shop pilot, step 4 "Cleaning" (plan-meat-shop-step4-cleaning-2026-12-25.md): ui_table 95 "STOCK CONVERSION - WHAT GOES IN"
--  gets 14 Birds, 15 Kg a bird (before Needed) and 16 Meat % (before Check), ids 3112-3114 = 3098 + number, in the site's own order.
--  The screen shows them only while a live bird item goes in. New database: no rows yet, skipped; Ui_Table_Columns.sql brings them.
--  No table, index, function or trigger. Re-running changes nothing.
SET LOCAL lock_timeout = '5s';

DO $chk$
DECLARE v text;
BEGIN
    SELECT string_agg(format('id %s is table %s column %s', ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no), '; ') INTO v
      FROM fixed.ui_table_columns
     WHERE (ui_tbl_clm_id BETWEEN 3112 AND 3114 AND (ui_tbl_clm_table_id <> 95 OR ui_tbl_clm_no <> ui_tbl_clm_id - 3098))
        OR (ui_tbl_clm_table_id = 95 AND ui_tbl_clm_no BETWEEN 14 AND 16 AND ui_tbl_clm_id <> 3098 + ui_tbl_clm_no);
    IF v IS NOT NULL THEN RAISE EXCEPTION 'Meat shop step 4: % . Nothing was changed.', v; END IF;
END $chk$;

DO $cols$
DECLARE r record; p bigint;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns WHERE ui_tbl_clm_table_id = 95 AND NOT ui_tbl_clm_is_deleted) THEN RETURN; END IF;
    FOR r IN SELECT * FROM (VALUES (14, 5, 'Birds', 4.50), (15, 5, 'Kg a bird', 5.50), (16, 10, 'Meat %', 5.00)) t(no, before_no, name, width) LOOP
        CONTINUE WHEN EXISTS (SELECT 1 FROM fixed.ui_table_columns WHERE ui_tbl_clm_id = 3098 + r.no);
        SELECT ui_tbl_clm_column_position INTO p FROM fixed.ui_table_columns
         WHERE ui_tbl_clm_table_id = 95 AND ui_tbl_clm_no = r.before_no AND NOT ui_tbl_clm_is_deleted;
        IF p IS NULL THEN RAISE EXCEPTION 'Meat shop step 4: ui_table 95 has no column %. Nothing was changed.', r.before_no; END IF;
        UPDATE fixed.ui_table_columns SET ui_tbl_clm_column_position = ui_tbl_clm_column_position + 1, ui_tbl_clm_modified_on = now()
         WHERE ui_tbl_clm_table_id = 95 AND NOT ui_tbl_clm_is_deleted AND ui_tbl_clm_column_position >= p;
        INSERT INTO fixed.ui_table_columns
               (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width, ui_tbl_clm_column_visibility,
                ui_tbl_clm_column_focus, ui_tbl_clm_column_position, ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
        VALUES (3098 + r.no, 95, r.no, r.name, r.width, true, r.no = 14, p, false, true, false, 'migration 20261225210000');
    END LOOP;
    PERFORM setval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'), GREATEST((SELECT max(ui_tbl_clm_id) FROM fixed.ui_table_columns), 1), true)
      WHERE pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id') IS NOT NULL;
END $cols$;
