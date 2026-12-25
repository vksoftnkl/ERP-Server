-- POPUP - STOCK REASONS (grid 102, the reason list in Physical Stock): typing found nothing, no column was searchable.
-- Reason and Code become searchable. Nothing else changes.
SET LOCAL lock_timeout = '10s';
UPDATE fixed.grid_columns SET grid_column_filter = true, grid_column_modified_on = now()
 WHERE grid_id = 102 AND grid_column_sql_field_name IN ('srm_name', 'srm_code')
   AND grid_column_filter = false AND grid_column_is_deleted = false;
