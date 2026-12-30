-- Read bill (Purchase Entry, menu 24) step 2 -- grid 249, the same rows migration
-- 20261223130000_purchase_bill_read writes (plan
-- Shared/Prathap/purchase/ocr/plan-purchase-bill-ocr-2026-12-23.md §5.1, build/contract-2026-12-23.md A).
--
--   249 "MAIN LIST - SUPPLIER BILL LAYOUTS": the list of Supplier Bill Layouts (menu 318), the live
--       purchase.pur_bill_layout rows of the company by supplier then kind, with the bills read
--       through each layout; tokens icompany_id, isupplier_id ('' = all), iinactive ('true' = also
--       the switched-off ones), every one always sent and compared as text; times as IST 12-hour
--       text. 13 columns, 9 shown.
--
-- WHY A TARGETED SEED RATHER THAN AN EDIT TO Grid_Details.sql / Grid_Columns.sql
--   Those two are exports (npm run seed:export:ui-config), and Grid_Columns.sql skips any grid
--   that already has a column (precedent: Sale_Bill_Grids_247_248.sql). It runs after both
--   (manifest order).
--
-- The grid_sql text is the migration's with the Excel kind of purchase_bill_excel_kind, and holds no comment marker (the runner
-- refuses one). grid_column ids are pinned (the migration's), so every database ends up with the
-- same rows.
--
-- Idempotent: ON CONFLICT (grid_id) DO NOTHING keeps a grid a site has edited; a column goes in
-- only under a grid of the expected name with no live column of that number. Safe to re-run.
-- Run: psql "$DATABASE_URL" -f prisma/seed/Purchase_Bill_Read_Grid_249.sql
--      or: npm run seed:run -- --only=Purchase_Bill_Read_Grid_249.sql

BEGIN;

INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(249, 'MAIN LIST - SUPPLIER BILL LAYOUTS',
 'Supplier Bill Layouts (menu 318, plan-purchase-bill-ocr-2026-12-23): the live purchase.pur_bill_layout rows of the company, by supplier then kind, with the bills read through each layout (purchase.pur_bill_read_log). Tokens (send every one, compared as text): icompany_id, isupplier_id ('''' = all), iinactive (''true'' = also the switched-off layouts). Times are IST 12-hour text. Hidden: the ids, the kind code, Saved on.',
 'supplier_name', 'Ascending', 'Desktop', true, false, 'system',
$g249$SELECT l.pbl_id::text AS pbl_id,
       l.pbl_supplier_id::text AS supplier_id,
       s.sup_name AS supplier_name,
       COALESCE(s.sup_gst_no, '') AS gstin,
       l.pbl_kind AS kind,
       CASE l.pbl_kind WHEN 'PDF' THEN 'PDF' WHEN 'XLSX' THEN 'Excel' ELSE 'Scan / photo' END AS kind_text,
       l.pbl_version AS version,
       CASE WHEN jsonb_typeof(l.pbl_layout -> 'columns') = 'array'
            THEN jsonb_array_length(l.pbl_layout -> 'columns') ELSE 0 END AS column_count,
       COALESCE(r.bills_read, 0) AS bills_read,
       COALESCE(to_char(r.last_read_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM'), '') AS last_read_on,
       l.pbl_is_active AS is_active,
       COALESCE(u.usr_login_name, '') AS saved_by,
       to_char(COALESCE(l.pbl_modified_on, l.pbl_created_on) AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS saved_on
  FROM purchase.pur_bill_layout l
  JOIN purchase.suppliers s ON s.sup_id = l.pbl_supplier_id
  LEFT JOIN public.user_master u ON u.usr_id::text = COALESCE(l.pbl_modified_by, l.pbl_created_by)
  LEFT JOIN LATERAL (
    SELECT count(*) AS bills_read, max(b.pbr_created_on) AS last_read_on
      FROM purchase.pur_bill_read_log b
     WHERE b.pbr_layout_id = l.pbl_id
       AND b.pbr_is_deleted = false) r ON true
 WHERE l.pbl_is_deleted = false
   AND l.pbl_company_id::text = 'icompany_id'
   AND ('isupplier_id' = '' OR l.pbl_supplier_id::text = 'isupplier_id')
   AND ('iinactive' = 'true' OR l.pbl_is_active)
 ORDER BY s.sup_name, l.pbl_kind$g249$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_notes, grid_column_is_deleted, grid_column_created_by)
SELECT v.id, v.grid, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.visible, v.filter,
       false, false, v.fld, false, 'system'
  FROM (VALUES
        ('01a2129c-2490-7000-8000-000000249001'::uuid, 249::bigint, 1::integer, '#'::text, 'pbl_id'::text, 'Text'::text, 0.00::numeric, 'Left'::text, false::boolean, false::boolean)
       ,('01a2129c-2490-7000-8000-000000249002', 249, 2, 'Supplier id', 'supplier_id', 'Text', 0.00, 'Left', false, false)
       ,('01a2129c-2490-7000-8000-000000249003', 249, 3, 'Supplier', 'supplier_name', 'Text', 28.00, 'Left', true, true)
       ,('01a2129c-2490-7000-8000-000000249004', 249, 4, 'GSTIN', 'gstin', 'Text', 13.00, 'Left', true, true)
       ,('01a2129c-2490-7000-8000-000000249005', 249, 5, 'Kind code', 'kind', 'Text', 0.00, 'Left', false, false)
       ,('01a2129c-2490-7000-8000-000000249006', 249, 6, 'Kind', 'kind_text', 'Text', 9.00, 'Left', true, true)
       ,('01a2129c-2490-7000-8000-000000249007', 249, 7, 'Version', 'version', 'Number', 6.00, 'Right', true, false)
       ,('01a2129c-2490-7000-8000-000000249008', 249, 8, 'Columns', 'column_count', 'Number', 6.00, 'Right', true, false)
       ,('01a2129c-2490-7000-8000-000000249009', 249, 9, 'Bills read', 'bills_read', 'Number', 7.00, 'Right', true, false)
       ,('01a2129c-2490-7000-8000-000000249010', 249, 10, 'Last read', 'last_read_on', 'Text', 13.00, 'Left', true, false)
       ,('01a2129c-2490-7000-8000-000000249011', 249, 11, 'Active', 'is_active', 'Boolean', 6.00, 'Left', true, false)
       ,('01a2129c-2490-7000-8000-000000249012', 249, 12, 'Saved by', 'saved_by', 'Text', 12.00, 'Left', true, true)
       ,('01a2129c-2490-7000-8000-000000249013', 249, 13, 'Saved on', 'saved_on', 'Text', 0.00, 'Left', false, false)
       ) v(id, grid, no, name, fld, typ, width, align, visible, filter)
 WHERE EXISTS (SELECT 1 FROM fixed.grid_details d
                WHERE d.grid_id = v.grid AND d.grid_name = 'MAIN LIST - SUPPLIER BILL LAYOUTS')
   AND NOT EXISTS (SELECT 1 FROM fixed.grid_columns e
                    WHERE e.grid_id = v.grid AND e.grid_column_number = v.no AND e.grid_column_is_deleted = false)
ON CONFLICT (grid_column_id) DO NOTHING;

--    Only ever moves the sequence forward (never behind the table).
SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'), MAX(grid_id))
  FROM fixed.grid_details
HAVING MAX(grid_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.grid_details', 'grid_id')::regclass), 0);

COMMIT;
