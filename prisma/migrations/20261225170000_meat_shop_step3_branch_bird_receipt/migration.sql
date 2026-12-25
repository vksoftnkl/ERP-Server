-- Meat shop pilot, step 3 "Branch bird receipt" (plan-meat-shop-step3-branch-bird-receipt-2026-12-25.md).
--  1 · purchase.pur_grn_item: 3 bird counts, NULL on every line of an item without "Count with weight".
--      The parent is LIST-partitioned by gri_acc_year: every year partition gets them. Catalog only, no row rewritten.
--      Birds short is not stored: challan - received - damaged.
--  2 · ui_table 58 "GRN - LINES": 39 Birds, 40 Birds recd, 41 Birds dead, 42 Birds short (ids 3108-3111 = 3069 + number),
--      each just before Challan / Received / Dmg / Short in the site's own order.
--      New database: no rows yet, skipped; Ui_Table_Columns.sql brings them.
--  No table, index, function or trigger. Re-running changes nothing.
SET LOCAL lock_timeout = '5s';

DO $chk$
DECLARE v text;
BEGIN
    SELECT string_agg(format('id %s is table %s column %s', ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no), '; ') INTO v
      FROM fixed.ui_table_columns
     WHERE (ui_tbl_clm_id BETWEEN 3108 AND 3111 AND (ui_tbl_clm_table_id <> 58 OR ui_tbl_clm_no <> ui_tbl_clm_id - 3069))
        OR (ui_tbl_clm_table_id = 58 AND ui_tbl_clm_no BETWEEN 39 AND 42 AND ui_tbl_clm_id <> 3069 + ui_tbl_clm_no);
    IF v IS NOT NULL THEN RAISE EXCEPTION 'Meat shop step 3: % . Nothing was changed.', v; END IF;
END $chk$;

DO $cols$
DECLARE n int; r record; p bigint;
BEGIN
    IF NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns WHERE ui_tbl_clm_table_id = 58 AND NOT ui_tbl_clm_is_deleted) THEN RETURN; END IF;
    FOR r IN SELECT * FROM (VALUES (39, 5, 'Birds', 3.06), (40, 6, 'Birds recd', 3.06), (41, 7, 'Birds dead', 3.06), (42, 9, 'Birds short', 3.06)) t(no, before_no, name, width) LOOP
        CONTINUE WHEN EXISTS (SELECT 1 FROM fixed.ui_table_columns WHERE ui_tbl_clm_id = 3069 + r.no);
        SELECT ui_tbl_clm_column_position INTO p FROM fixed.ui_table_columns
         WHERE ui_tbl_clm_table_id = 58 AND ui_tbl_clm_no = r.before_no AND NOT ui_tbl_clm_is_deleted;
        IF p IS NULL THEN RAISE EXCEPTION 'Meat shop step 3: ui_table 58 has no column %. Nothing was changed.', r.before_no; END IF;
        UPDATE fixed.ui_table_columns SET ui_tbl_clm_column_position = ui_tbl_clm_column_position + 1, ui_tbl_clm_modified_on = now()
         WHERE ui_tbl_clm_table_id = 58 AND NOT ui_tbl_clm_is_deleted AND ui_tbl_clm_column_position >= p;
        INSERT INTO fixed.ui_table_columns
               (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width, ui_tbl_clm_column_visibility,
                ui_tbl_clm_column_focus, ui_tbl_clm_column_position, ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
        VALUES (3069 + r.no, 58, r.no, r.name, r.width, true, false, p, false, true, false, 'migration 20261225170000');
    END LOOP;
    PERFORM setval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'), GREATEST((SELECT max(ui_tbl_clm_id) FROM fixed.ui_table_columns), 1), true)
      WHERE pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id') IS NOT NULL;
END $cols$;

ALTER TABLE purchase.pur_grn_item
    ADD COLUMN IF NOT EXISTS gri_challan_count   integer NULL,
    ADD COLUMN IF NOT EXISTS gri_received_count integer NULL,
    ADD COLUMN IF NOT EXISTS gri_damaged_count  integer NULL;

DO $ck$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'purchase.pur_grn_item'::regclass AND conname = 'ck_gri_count') THEN
        ALTER TABLE purchase.pur_grn_item ADD CONSTRAINT ck_gri_count CHECK (
            num_nonnulls(gri_challan_count, gri_received_count, gri_damaged_count) = 0
            OR (num_nonnulls(gri_challan_count, gri_received_count, gri_damaged_count) = 3
                AND gri_challan_count >= 0 AND gri_received_count >= 0 AND gri_damaged_count >= 0
                AND gri_received_count + gri_damaged_count <= gri_challan_count));
    END IF;
END $ck$;
