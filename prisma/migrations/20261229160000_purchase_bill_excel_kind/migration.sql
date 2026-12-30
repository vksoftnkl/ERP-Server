-- Purchase bill from Excel (Read bill, menu 24), phase 0. Plan: Shared/Prathap/purchase/excel-bill-2026-12-28/
-- plan-purchase-excel-2026-12-28.md, section 7. No new table, column, index, grid, menu or right.
--  1 · pur_bill_layout.pbl_kind takes XLSX (also for a .csv file): a layout taught on a sheet.
--  2 · pur_bill_read_log.pbr_source takes XLSX.
--  3 · txn_attachment.tat_mime_type takes application/xlsx and text/csv, so the file is kept with the bill. The official
--      Excel type name has 65 letters and the column holds 60, so the short name is stored. On the partitioned parent:
--      every year's partition gets it.
--  4 · grid 249 (menu 318 list) called every kind that is not PDF "Scan / photo"; XLSX now says "Excel".
-- Every old value stays allowed, so no row can fail and none is changed. The checks stay VALIDATED (never NOT VALID:
-- vknex-dbsync drops a NOT VALID check from the main server while it copies).
-- Safe to run twice, also after vknex-dbsync has already brought the new checks and the grid text.
-- Seeds: prisma/seed/Purchase_Bill_Read_Grid_249.sql, Db_Table_Master.sql.
SET LOCAL lock_timeout = '3s';

ALTER TABLE purchase.pur_bill_layout
    DROP CONSTRAINT IF EXISTS ck_pbl_kind,
    ADD  CONSTRAINT ck_pbl_kind CHECK (pbl_kind IN ('PDF', 'SCAN', 'XLSX'));

ALTER TABLE purchase.pur_bill_read_log
    DROP CONSTRAINT IF EXISTS ck_pbr_source,
    ADD  CONSTRAINT ck_pbr_source CHECK (pbr_source IN ('PDF_TEXT', 'OCR', 'MIXED', 'XLSX'));

ALTER TABLE public.txn_attachment
    DROP CONSTRAINT IF EXISTS ck_tat_mime,
    ADD  CONSTRAINT ck_tat_mime CHECK (tat_mime_type IN ('application/pdf', 'image/jpeg', 'image/png', 'image/webp',
                                                         'application/xlsx', 'text/csv'));

COMMENT ON COLUMN purchase.pur_bill_layout.pbl_kind IS
  'PDF = a bill with its own text (made by billing software), SCAN = a scan or a photo read by OCR, XLSX = an Excel or CSV file.';
COMMENT ON COLUMN purchase.pur_bill_layout.pbl_layout IS
  'PDF / SCAN: the Layout object of the parse route: kind, table {x0,y0,x1,y1} as fractions of the page, headWords, columns [{meaning,x0,x1}], spots {billNo,billDate,total}. XLSX: the layout of a sheet: kind, sheet, columns [{heading,col,meaning}], header {billNo,billDate,total: {label,cell}}.';
COMMENT ON COLUMN purchase.pur_bill_read_log.pbr_source IS
  'PDF_TEXT = every page from the PDF''s own text, OCR = every page by OCR, MIXED = both, XLSX = an Excel or CSV file.';
COMMENT ON COLUMN public.txn_attachment.tat_mime_type IS
  'application/pdf, image/jpeg, image/png, image/webp, text/csv, or application/xlsx = the short name kept here for an .xlsx file (the official name does not fit).';

DO $$
DECLARE
    c_old CONSTANT text := $a$CASE l.pbl_kind WHEN 'PDF' THEN 'PDF' ELSE 'Scan / photo' END$a$;
    c_new CONSTANT text := $a$CASE l.pbl_kind WHEN 'PDF' THEN 'PDF' WHEN 'XLSX' THEN 'Excel' ELSE 'Scan / photo' END$a$;
    v_sql text;
BEGIN
    -- A partition that kept a check of its own would still refuse Excel.
    IF EXISTS (SELECT 1 FROM pg_inherits i JOIN pg_constraint k ON k.conrelid = i.inhrelid
                WHERE i.inhparent = 'public.txn_attachment'::regclass AND k.conname = 'ck_tat_mime'
                  AND position('application/xlsx' IN pg_get_constraintdef(k.oid)) = 0) THEN
        RAISE EXCEPTION 'A partition of public.txn_attachment still has the old ck_tat_mime.';
    END IF;

    SELECT grid_sql INTO v_sql FROM fixed.grid_details WHERE grid_id = 249;
    IF v_sql IS NULL OR position(c_new IN v_sql) > 0 THEN
        RETURN;   -- a new shop (the seed brings the new text), or done already
    END IF;
    IF (length(v_sql) - length(replace(v_sql, c_old, ''))) <> length(c_old) THEN
        RAISE EXCEPTION 'Grid 249 is not the Supplier Bill Layouts list this change was written for.';
    END IF;
    UPDATE fixed.grid_details
       SET grid_sql = replace(grid_sql, c_old, c_new), grid_modified_on = now(), grid_modified_by = 'system'
     WHERE grid_id = 249;
END $$;
