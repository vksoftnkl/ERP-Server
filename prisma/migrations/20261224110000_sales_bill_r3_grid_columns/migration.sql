SET LOCAL lock_timeout = '10s';

-- Sales Bill R3, desktop part: two config corrections. No data table is touched; safe to run twice.
--  1 · ui_table 22 (the bill's lines): the hidden columns after 105 get the desktop's own order and names
--      (sale_bill_lines.h, SaleBillCols: 106 DiscTyped .. 111 ChargeNote). 106 / 107 carried the names of 108 / 109.
--  2 · grid 82 (the charge picker): the Charge name becomes searchable. No column was, so typing found nothing.
UPDATE fixed.ui_table_columns c
   SET ui_tbl_clm_name = v.name, ui_tbl_clm_column_width = 0,
       ui_tbl_clm_modified_on = now(), ui_tbl_clm_modified_by = 'migration 20261224110000'
  FROM (VALUES (106, 'DiscTyped'), (107, 'ScanUnitId')) AS v(no, name)
 WHERE c.ui_tbl_clm_table_id = 22 AND c.ui_tbl_clm_no = v.no
   AND c.ui_tbl_clm_name IS DISTINCT FROM v.name;

-- Pinned ids 3100-3103, as in the seed. Only where layout 22 already has rows (a new database: Ui_Table_Columns.sql).
INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width,
        ui_tbl_clm_column_visibility, ui_tbl_clm_column_focus, ui_tbl_clm_column_position,
        ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT v.id, 22, v.no, v.name, 0, false, false, v.no, false, true, false, 'migration 20261224110000'
  FROM (VALUES (3100::bigint, 108, 'UnloadPerQty'), (3101, 109, 'UnloadAmt'),
               (3102, 110, 'KgPerUnit'), (3103, 111, 'ChargeNote')) AS v(id, no, name)
 WHERE EXISTS (SELECT 1 FROM fixed.ui_table_columns c
                WHERE c.ui_tbl_clm_table_id = 22 AND c.ui_tbl_clm_no = 107 AND c.ui_tbl_clm_is_deleted = false)
   AND NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns c
                    WHERE c.ui_tbl_clm_table_id = 22 AND c.ui_tbl_clm_no = v.no AND c.ui_tbl_clm_is_deleted = false);

SELECT setval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'), MAX(ui_tbl_clm_id))
  FROM fixed.ui_table_columns
HAVING MAX(ui_tbl_clm_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id')::regclass), 0);

UPDATE fixed.grid_columns
   SET grid_column_filter = true, grid_column_modified_on = now(), grid_column_modified_by = 'migration 20261224110000'
 WHERE grid_id = 82 AND grid_column_sql_field_name = 'chg_name' AND NOT grid_column_filter;
