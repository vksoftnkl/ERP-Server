-- ═══════════════════════════════════════════════════════════════════════════
--  PO round 2 + GRN batch (menus 23 / 196), review finding: dropdown 56     2026-12-02
--  VEHICLES has no searchable column, so every typed search answers empty
--  (app.log 02-12 11:30 / 11:38: "dropdown_id=56&search=... no column is
--  searchable ... empty by construction"). The GRN's Vehicle no field, the
--  sales transport band and the shipping dialog (all on 56) cannot find a
--  saved vehicle by typing.
--  Share copy: Shared/Prathap/purchase/sql/
--  20261202120000_dropdown56_vehicle_search.sql, run by
--  Shared/Prathap/admin/sql/run-dropdown56-search-apply.sh.
--
--  1 · fixed.dropdown_columns, dropdown 56 column veh_vehicle_no ("Vehicle
--      No"): dropdown_columns_filter false -> true (and its modified_on).
--      The dropdown runner (dropdown-details.service.ts -> configured-grid-
--      sql buildSearchSql) searches the fields of the columns whose filter
--      flag is on; with none it adds "1 = 0". Nothing else of 56 changes: not
--      its SQL, its other columns (Type, Transporter, Cap. kg stay
--      unsearchable), widths, visibility or names.
--      Guarded: only while 56 is named VEHICLES and the flag is still off, so
--      a re-run, or a database where 56 is something else, changes nothing.
--  prisma/seed/Dropdown_Columns.sql carries the flag on too (its insert skips
--  a dropdown that already has columns, so it never changes a live row; a
--  fresh database gets 56 searchable from either side).
--  No table, column, constraint, index, function, trigger, DELETE or DROP; no
--  Prisma model change; no db_table_master change. The UPDATE takes ROW
--  EXCLUSIVE on fixed.dropdown_columns (vknex-dbsync's read lock does not
--  block it); lock_timeout 10s as 20261111130000 (the user's choice,
--  2026-11-11) so it never queues behind a writer. SET LOCAL ends with the
--  migration's transaction.
-- ═══════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '10s';

-- ── 1 · Vehicle No is searchable ───────────────────────────────────────────
UPDATE fixed.dropdown_columns c
   SET dropdown_columns_filter = true,
       dropdown_columns_modified_on = CURRENT_TIMESTAMP
 WHERE c.dropdown_columns_dropdown_id = 56
   AND c.dropdown_columns_sql_name = 'veh_vehicle_no'
   AND c.dropdown_columns_filter = false
   AND EXISTS (SELECT 1 FROM fixed.dropdown_details d
                WHERE d.dropdown_id = 56 AND d.dropdown_name = 'VEHICLES');
