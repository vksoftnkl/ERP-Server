-- ═══════════════════════════════════════════════════════════════════════════
--  PO round 2 + GRN batch (menus 23 / 196), item DB1: dropdown 88     2026-12-02
--  Folder: prisma/migrations/20261202100000_po_grn_supplier_dropdown/ (share
--  copy: Shared/Prathap/purchase/sql/20261202100000_po_grn_supplier_dropdown.sql,
--  run by Shared/Prathap/admin/sql/run-po-grn-supplier-dropdown-apply.sh).
--
--  Plan: Shared/Prathap/purchase/plan-po-grn-batch-2026-12-02.md, decision D4
--  (the user, 2026-12-02, "all recommend"): the Purchase Order and GRN
--  Supplier picker lists only this company's suppliers and the shared ones
--  (sup_company_id NULL). A NEW dropdown; 35 SUPPLIERS stays as it is for
--  Purchase Entry, Purchase Return, Shortage Receipt and Reorder.
--  Sorts after 20261201150000_item_card_sticker_expiry_scrap. Id 88, the name
--  and the column uuids were read free on the live dev DB on 2026-12-02.
--
--   0 · guard: id 88 or the name held by another dropdown, or a pinned column
--       uuid used by another dropdown / column no, stops the migration.
--   1 · fixed.dropdown_details 88 SUPPLIERS - THIS COMPANY: dropdown 35's
--       SELECT (sup_id, sup_short, sup_name, sup_region_name; active, not
--       deleted; ORDER BY sup_name) plus
--         AND (sup_company_id IS NULL OR sup_company_id::text = 'icompany_id')
--       and 35's settings (sort asc on sup_name, completion sup_name, 10
--       visible rows, no header, width 0, Desktop). The dropdown runner
--       (dropdown-details.service.ts run -> substituteGridPrm) puts the
--       dropdown_param value of icompany_id in place of the quoted token.
--       Param icompany_id, always sent (NexDropdown::setFilterParam); compared
--       as text, never cast: a call without it lists the shared suppliers
--       only, never an error (the convention of dropdowns 77 / 80 / 83-87,
--       not 56's bare iveh_company_id::uuid).
--   2 · fixed.dropdown_columns: 35's four columns, same names, fields, types,
--       widths, alignment, visibility (only Supplier Name shown) and search
--       flags (Short + Supplier Name), pinned uuids
--       01a2129c-8800-7000-8000-000000000880 .. 883.
--   3 · the dropdown id sequence kept ahead of the explicit id.
--  A dropdown that exists (by id or name) is left as it is; a column that
--  exists (dropdown 88, that no) is left as it is. prisma/seed/
--  Dropdown_Details.sql and Dropdown_Columns.sql carry the same rows, so a
--  fresh database and a PM2 boot before this migration end the same.
--  The dropdown SQL holds no comment marker, no ';', no write word.
--  No table, column, constraint, index, function, trigger, DELETE or DROP; no
--  Prisma model change; no db_table_master change.
-- ═══════════════════════════════════════════════════════════════════════════

-- ── 0 · guard ─────────────────────────────────────────────────────────────
DO $$
DECLARE
    v text;
BEGIN
    SELECT string_agg(x, '; ') INTO v FROM (
        SELECT format('dropdown %s is "%s"', d.dropdown_id, d.dropdown_name) AS x
          FROM fixed.dropdown_details d
         WHERE (d.dropdown_id = 88 OR upper(d.dropdown_name) = 'SUPPLIERS - THIS COMPANY')
           AND (d.dropdown_id, upper(d.dropdown_name)) IS DISTINCT FROM (88, 'SUPPLIERS - THIS COMPANY')
        UNION ALL
        SELECT format('dropdown column %s (dropdown %s no %s)', c.dropdown_columns_id,
                      c.dropdown_columns_dropdown_id, c.dropdown_columns_no)
          FROM fixed.dropdown_columns c
         WHERE c.dropdown_columns_id::text LIKE '01a2129c-8800-7000-8000-%'
           AND (c.dropdown_columns_dropdown_id, c.dropdown_columns_no)
               IS DISTINCT FROM (88, right(c.dropdown_columns_id::text, 1)::int)
    ) t;
    IF v IS NOT NULL THEN
        RAISE EXCEPTION 'po_grn_supplier_dropdown: an id or name this migration needs is taken: %', v;
    END IF;
END $$;

-- ── 1 · dropdown 88 ───────────────────────────────────────────────────────
INSERT INTO fixed.dropdown_details
       (dropdown_id, dropdown_name, dropdown_description, dropdown_sql,
        dropdown_sort_order, dropdown_sort_column, dropdown_completion,
        dropdown_max_visible_items, dropdown_show_header, dropdown_width,
        dropdown_device_type, dropdown_created_by)
SELECT v.id, v.name, v.descr, v.dsql, 'asc', 'sup_name', 'sup_name', 10, false, 0, 'Desktop', 'system'
  FROM (VALUES
    (88, 'SUPPLIERS - THIS COMPANY'::text,
     'Purchase Order (menu 23) and GRN (menu 196) Supplier picker (PO / GRN batch 2026-12-02, D4): dropdown 35 SUPPLIERS'' columns and order (active, not deleted, by name), but only this company''s suppliers and the shared ones (sup_company_id NULL). Dropdown 35 stays for the other purchase forms. Param icompany_id, always sent; compared as text, never cast.'::text,
$d88$SELECT sup_id,
       sup_short,
       sup_name,
       sup_region_name
  FROM purchase.suppliers
 WHERE sup_is_active = true
   AND sup_is_deleted = false
   AND (sup_company_id IS NULL OR sup_company_id::text = 'icompany_id')
 ORDER BY sup_name$d88$::text)
       ) v(id, name, descr, dsql)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.dropdown_details d
                    WHERE d.dropdown_id = v.id OR upper(d.dropdown_name) = v.name);

-- ── 2 · its columns (dropdown 35's) ───────────────────────────────────────
INSERT INTO fixed.dropdown_columns
       (dropdown_columns_id, dropdown_columns_dropdown_id, dropdown_columns_no, dropdown_columns_data_type,
        dropdown_columns_name, dropdown_columns_alias, dropdown_columns_width,
        dropdown_columns_visiblity, dropdown_columns_allignment, dropdown_columns_filter,
        dropdown_columns_sql_name, dropdown_columns_created_by)
SELECT v.id, v.dd, v.no, v.dtype, v.name, NULL, v.width, v.visible, v.align, v.filter, v.field, 'system'
  FROM (VALUES
    ('01a2129c-8800-7000-8000-000000000880'::uuid, 88, 0, 'Text'::text, '#'::text            , 10.00::numeric, false::boolean, 'Left'::text, false::boolean, 'sup_id'::text)
   ,('01a2129c-8800-7000-8000-000000000881'      , 88, 1, 'Text'      , 'Short'              , 10.00         , false         , 'Left'      , true          , 'sup_short')
   ,('01a2129c-8800-7000-8000-000000000882'      , 88, 2, 'Text'      , 'Supplier Name'      , 100.00        , true          , 'Left'      , true          , 'sup_name')
   ,('01a2129c-8800-7000-8000-000000000883'      , 88, 3, 'Text'      , 'Regional Name'      , 10.00         , false         , 'Left'      , false         , 'sup_region_name')
       ) v(id, dd, no, dtype, name, width, visible, align, filter, field)
 WHERE EXISTS (SELECT 1 FROM fixed.dropdown_details d
                WHERE d.dropdown_id = v.dd AND upper(d.dropdown_name) = 'SUPPLIERS - THIS COMPANY')
   AND NOT EXISTS (SELECT 1 FROM fixed.dropdown_columns c
                    WHERE c.dropdown_columns_dropdown_id = v.dd AND c.dropdown_columns_no = v.no)
ON CONFLICT (dropdown_columns_id) DO NOTHING;

-- ── 3 · the id sequence ahead of the explicit id ─────────────────────────
SELECT setval(pg_get_serial_sequence('fixed.dropdown_details', 'dropdown_id'),
              GREATEST((SELECT COALESCE(max(dropdown_id), 1) FROM fixed.dropdown_details),
                       (SELECT last_value FROM fixed.dropdown_details_dropdown_id_seq)));
