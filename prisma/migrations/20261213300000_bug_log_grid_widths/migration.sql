-- ═══════════════════════════════════════════════════════════════════════════
--  Bug Log (menu 311) grid 235: two column widths                2026-12-13
--  (Bug Log review fix batch, owner decision 13-12 "Widen it")
--
--  Found on 10 -> 12 (the date and time were cut), Message 40 -> 38 (gives
--  the 2 back so the grid keeps its total width). Grid_Columns.sql carries the
--  new widths for a new database, but that seed skips a grid that already has
--  columns, so a database that already ran 20261213200000_bug_capture needs
--  this. Each row changes only while it still has the width bug_capture gave
--  it: a width an admin changed by hand is left alone.
-- ═══════════════════════════════════════════════════════════════════════════

UPDATE fixed.grid_columns
   SET grid_column_width       = 12.00,
       grid_column_modified_by = 'system',
       grid_column_modified_on = now()
 WHERE grid_column_id    = '01a2129c-2350-7000-8000-000000235001'
   AND grid_id           = 235
   AND grid_column_width = 10.00;

UPDATE fixed.grid_columns
   SET grid_column_width       = 38.00,
       grid_column_modified_by = 'system',
       grid_column_modified_on = now()
 WHERE grid_column_id    = '01a2129c-2350-7000-8000-000000235005'
   AND grid_id           = 235
   AND grid_column_width = 40.00;
