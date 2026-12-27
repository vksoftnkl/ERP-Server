-- Meat shop pilot, step 8b "Shop inward, Test average, Mortality" (plan-meat-shop-step8b-shop-inward-test-mortality-2026-12-26.md, section 6).
--  1 · ui_table 109 "MEAT DAY REPORT": number 21 "To cutting" (id 3161), just after Sold alive (5) in the site's own order; what stands after it
--      moves up one. 21, not 6: the desktop writes by number, and a desktop that is not updated yet knows 0-20 and skips 21.
--      Hidden: the new desktop shows it when the bird has a second live item, so a shop without Shop inward never sees it.
--      New database: step 8's migration has made table 109, so it is added here as well; Ui_Table_Columns.sql carries the same row.
--  2 · stock.stock_conversion.scv_is_test: this Make belongs to a test average (its shop inward or its cleaning).
--      On the parent, LIST-partitioned by accounting year: every year has it, later years too. A constant default: no row is rewritten,
--      no row is marked for sync. No CHECK, no UNIQUE.
--  A test's cleaning names its shop inward in scv_link_src_* (STOCK / STOCK_CONVERSION / id / year): columns, CHECK and index are there since 20261130100000.
--  No table, index, function or trigger. The five new messages come with Error_Messages.json. Re-running changes nothing.
SET LOCAL lock_timeout = '2s';

DO $cols$
DECLARE p integer;
BEGIN
    IF EXISTS (SELECT 1 FROM fixed.ui_table_columns
                WHERE (ui_tbl_clm_id = 3161 AND (ui_tbl_clm_table_id, ui_tbl_clm_no) IS DISTINCT FROM (109::bigint, 21::bigint))
                   OR (ui_tbl_clm_id <> 3161 AND ui_tbl_clm_table_id = 109 AND ui_tbl_clm_no = 21 AND NOT ui_tbl_clm_is_deleted)) THEN
        RAISE EXCEPTION 'Meat shop step 8b: ui_table_columns id 3161 or column 21 of table 109 is taken. Nothing was changed.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns WHERE ui_tbl_clm_table_id = 109 AND NOT ui_tbl_clm_is_deleted) THEN RETURN; END IF;
    IF EXISTS (SELECT 1 FROM fixed.ui_table_columns WHERE ui_tbl_clm_id = 3161) THEN RETURN; END IF;
    SELECT ui_tbl_clm_column_position + 1 INTO p FROM fixed.ui_table_columns
     WHERE ui_tbl_clm_table_id = 109 AND ui_tbl_clm_no = 5 AND NOT ui_tbl_clm_is_deleted;
    IF p IS NULL THEN RAISE EXCEPTION 'Meat shop step 8b: ui_table 109 has no column 5 (Sold alive). Nothing was changed.'; END IF;
    UPDATE fixed.ui_table_columns SET ui_tbl_clm_column_position = ui_tbl_clm_column_position + 1, ui_tbl_clm_modified_on = now()
     WHERE ui_tbl_clm_table_id = 109 AND NOT ui_tbl_clm_is_deleted AND ui_tbl_clm_column_position >= p;
    INSERT INTO fixed.ui_table_columns
           (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width, ui_tbl_clm_column_visibility,
            ui_tbl_clm_column_focus, ui_tbl_clm_column_position, ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
    VALUES (3161, 109, 21, 'To cutting', 5.00, false, false, p, false, true, false, 'system');
    -- the sequence goes past the pinned id, never back
    PERFORM setval('fixed.ui_table_columns_ui_tbl_clm_id_seq', GREATEST((SELECT max(ui_tbl_clm_id) FROM fixed.ui_table_columns),
                   (SELECT last_value FROM fixed.ui_table_columns_ui_tbl_clm_id_seq)), true);
END $cols$;

-- last, so that Stock Conversion is locked for the shortest time
ALTER TABLE stock.stock_conversion
    ADD COLUMN IF NOT EXISTS scv_is_test boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN stock.stock_conversion.scv_is_test IS
    'Meat shop: this Make belongs to a test average (its shop inward or its cleaning). Real stock like any other; only left out of the day % the test is compared with, and of the kg a bird of later cleanings.';
