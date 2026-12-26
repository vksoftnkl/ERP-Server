-- Meat shop pilot, step 6 "Meat count" (plan-meat-shop-step6-meat-count-2026-12-26.md, section 4): a Physical Stock count of live birds and their meat.
--  1 · ui_table 28 "PHYSICAL STOCK - LINES": 36 Birds (id 3115), just before Shelf counted (32) in the site's own order.
--      36, not 33: the desktop's grid already uses 33, 34 and 35 for hidden values of its own (physical_stock_entity.h),
--      so a desktop that is not updated yet would show them under "Birds". It skips 36.
--      New database: no rows yet, skipped; Ui_Table_Columns.sql brings it.
--  2 · stock.stock_voucher.svh_count_shift: which count of the day, 1 = shift change, 2 = night.
--  3 · stock.stock_voucher_item.svi_count: birds counted, or dead birds on a DAMAGE line (as scvn_count, pii_*_count, gri_*_count).
--  Both NULL on every other voucher. Both parents are LIST-partitioned by accounting year: every year has them, later years too.
--  Nullable, no default: no row rewritten, rows read once for the CHECK. No table, index, function or trigger.
--  Re-running changes nothing.
SET LOCAL lock_timeout = '2s';

DO $cols$
DECLARE p bigint;
BEGIN
    IF EXISTS (SELECT 1 FROM fixed.ui_table_columns
                WHERE (ui_tbl_clm_id = 3115) <> (ui_tbl_clm_table_id = 28 AND ui_tbl_clm_no = 36)
                  AND (ui_tbl_clm_id = 3115 OR NOT ui_tbl_clm_is_deleted)) THEN
        RAISE EXCEPTION 'Meat shop step 6: ui_table_columns id 3115 or column 36 of table 28 is taken. Nothing was changed.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns WHERE ui_tbl_clm_table_id = 28 AND NOT ui_tbl_clm_is_deleted) THEN RETURN; END IF;
    IF EXISTS (SELECT 1 FROM fixed.ui_table_columns WHERE ui_tbl_clm_id = 3115) THEN RETURN; END IF;
    SELECT ui_tbl_clm_column_position INTO p FROM fixed.ui_table_columns
     WHERE ui_tbl_clm_table_id = 28 AND ui_tbl_clm_no = 32 AND NOT ui_tbl_clm_is_deleted;
    IF p IS NULL THEN RAISE EXCEPTION 'Meat shop step 6: ui_table 28 has no column 32. Nothing was changed.'; END IF;
    UPDATE fixed.ui_table_columns SET ui_tbl_clm_column_position = ui_tbl_clm_column_position + 1, ui_tbl_clm_modified_on = now()
     WHERE ui_tbl_clm_table_id = 28 AND NOT ui_tbl_clm_is_deleted AND ui_tbl_clm_column_position >= p;
    INSERT INTO fixed.ui_table_columns
           (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width, ui_tbl_clm_column_visibility,
            ui_tbl_clm_column_focus, ui_tbl_clm_column_position, ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
    VALUES (3115, 28, 36, 'Birds', 4.50, true, true, p, false, true, false, 'migration 20261226130000');
    PERFORM setval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'), GREATEST((SELECT max(ui_tbl_clm_id) FROM fixed.ui_table_columns), 1), true)
      WHERE pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id') IS NOT NULL;
END $cols$;

ALTER TABLE stock.stock_voucher
    ADD COLUMN IF NOT EXISTS svh_count_shift smallint NULL CONSTRAINT ck_svh_count_shift CHECK (svh_count_shift IN (1, 2));

ALTER TABLE stock.stock_voucher_item
    ADD COLUMN IF NOT EXISTS svi_count integer NULL CONSTRAINT ck_svi_count CHECK (svi_count >= 0);

COMMENT ON COLUMN stock.stock_voucher.svh_count_shift IS
    'Meat count (PHYSICAL) only: 1 = shift change, 2 = night. NULL on every other voucher.';
COMMENT ON COLUMN stock.stock_voucher_item.svi_count IS
    'Birds of an item with "Count with weight": counted on a PHYSICAL line, dead on a DAMAGE line. NULL = not a counted item, or only weighed. The stock kg stays in svi_counted_qty / svi_qty.';
