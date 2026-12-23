-- Sale Return rows grid (ui_table 74): GST % heading was cut. GST % 2.80 -> 3.60, Notes 8.53 -> 7.73 (total width unchanged).
-- Only a row that still has the shipped width is changed.
SET LOCAL lock_timeout = '10s';
UPDATE fixed.ui_table_columns SET ui_tbl_clm_column_width = 3.60, ui_tbl_clm_modified_on = now()
 WHERE ui_tbl_clm_table_id = 74 AND ui_tbl_clm_no = 13 AND ui_tbl_clm_name = 'GST %' AND ui_tbl_clm_column_width = 2.80;
UPDATE fixed.ui_table_columns SET ui_tbl_clm_column_width = 7.73, ui_tbl_clm_modified_on = now()
 WHERE ui_tbl_clm_table_id = 74 AND ui_tbl_clm_no = 18 AND ui_tbl_clm_name = 'Notes' AND ui_tbl_clm_column_width = 8.53;
