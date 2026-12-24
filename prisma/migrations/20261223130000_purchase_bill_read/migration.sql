-- ═══════════════════════════════════════════════════════════════════════════
--  Purchase Entry "Read bill" (OCR): step 2 masters, database side   2026-12-23
--  Folder: prisma/migrations/20261223130000_purchase_bill_read/ (share copy:
--  Shared/Prathap/purchase/sql/20261223130000_purchase_bill_read.sql).
--
--  Plan of record: Shared/Prathap/purchase/ocr/plan-purchase-bill-ocr-2026-12-23.md
--  (approved 23/12/2026, section 5.1) and build/contract-2026-12-23.md section A.
--  Sorts after 20261223090000_app_theme_template_v83. Every id and name below was
--  read from the live dev DB on 2026-12-23: menu 318 is free (max 317), grid 249 is
--  free (max 248), db_table_master 824 / 825 / 826 are free (purchase block ends at
--  823), the prefixes pbl_ / psn_ / pbr_ are unused, the three tables do not exist,
--  the setting key purchase.read_bill is not defined, user_menus has no
--  um_can_read_bill.
--
--   0 · guard: menu 318, grid 249, its pinned column ids, db_table_master
--       824-826, the three tables, the setting key or the rights column already
--       there with another meaning stops the migration.
--   1 · purchase.pur_bill_layout (pbl_): the layout taught once for a supplier's
--       bill: kind PDF | SCAN (CHECK), version (+1 on every save), layout jsonb
--       (table area, columns and their meaning, where bill no / date / total sit),
--       active switch. ONE row per company + supplier + kind: pbl_id is a uuid v5
--       over 'company|supplier|kind', the primary key IS the rule (the
--       pur_supplier_item way). No other UNIQUE: two branches that teach the same
--       supplier offline make the same id and meet in one row on sync.
--   2 · purchase.pur_supplier_item_name (psn_): the name a supplier prints for
--       our item, learned when a read bill is posted: name_norm (the compare
--       key), name_printed (as last printed), item, unit (NULL = not known),
--       times used, last used on. ONE row per company + supplier + name_norm:
--       psn_id is a uuid v5 over 'company|supplier|name_norm'. times_used is a
--       plain counter (the last write wins on sync; it only sorts suggestions).
--   3 · purchase.pur_bill_read_log (pbr_): one row per posted bill that was read
--       from a file: company, branch, supplier, file fingerprint (sha256, lower
--       hex), source PDF_TEXT | OCR | MIXED (CHECK), pages, layout used, the bill
--       (pi id + year, no foreign key: a log row outlives what it names and the
--       cloud push writes rows in any order), fields filled, cells corrected,
--       the corrections (jsonb array), user. uuid v7 key, no UNIQUE. Not
--       partitioned: nothing for ensure_acc_year_partitions.
--   4 · sync triggers + pending indexes on the three tables (house pattern
--       20261213200000 1b): zz_sync_mark_dirty BEFORE UPDATE, zz_sync_log_delete
--       AFTER DELETE, ix_sync_pending_<table>. The EXISTING sync functions, no
--       business trigger; skipped with a NOTICE where they are absent.
--   5 · the "Read bill" right: public.user_menus.um_can_read_bill boolean NOT
--       NULL DEFAULT false (the um_can_retender way: its own column, nobody has
--       it until the admin ticks it), and the verb READ_BILL on menu 24 Purchase
--       Entry (menu_verbs), so the Users rights grid offers the cell on that row
--       only. No user_menus row is written.
--   6 · menu 318 "Supplier Bill Layouts" under 26 Purchase Masters at 7.00
--       (between 295 Supplier–Item Map 5.00 and 27 Supplier Groups 10.00),
--       visible, active, verbs {VIEW,CREATE,EDIT} (VIEW list / open, CREATE a new
--       layout, EDIT save again / active on-off; a layout is switched off, not
--       deleted). No user_menus rows: the admin ticks each right (rule 11-20).
--       Parent 26 absent (a new database) = skipped; Menu_Master.sql carries it.
--   7 · setting purchase.read_bill (PURCHASE / Entry, BOOL, default false,
--       COMPANY scope, sort 60): Read bill on / off per company, OFF at first.
--       No app_setting_value row.
--   8 · grid 249 MAIN LIST - SUPPLIER BILL LAYOUTS (13 columns, 9 shown:
--       Supplier, GSTIN, Kind, Version, Columns, Bills read, Last read, Active,
--       Saved by; hidden: the ids, the kind code, Saved on), pinned column uuids
--       01a2129c-2490-7000-8000-000000249001 ... 013. Tokens (send every one,
--       compared as text, never cast): icompany_id, isupplier_id ('' = all),
--       iinactive ('true' = also the switched-off ones). Times are IST 12-hour
--       text. Grid SQL holds no comment marker, no ';', no write word.
--   9 · db_table_master 824 pur_bill_layout (MASTER, EDITABLE, menu 318), 825
--       pur_supplier_item_name (MASTER, DERIVED, menu 24), 826 pur_bill_read_log
--       (LOG, APPEND_ONLY, menu 24); sync columns pbl_ / psn_ / pbr_sync_date.
--       Db_Table_Master.sql carries the same rows and owns them.
--
--  Not here: no function, no business trigger, no partition, no ui_table (the
--  layouts screen lays grid 249 out; Purchase Entry keeps its ui_tables), no
--  dropdown, no ledger role, no user_menus / app_setting_value row, no change to
--  any existing purchase table. Bug_Checks.sql gains rule M16 (two live layouts
--  or learned names for one key), Error_Messages.json the wording.
--  Partial indexes and the CHECKs are DB-only, invisible to Prisma
--  (prisma/purchase/purchase.prisma, prisma/public/userMenus.prisma).
--  Offline: nothing two branches could both legitimately break (the only keys
--  are the v5 / v7 ids).
--  Seed files carrying the same rows: Menu_Master.sql (318 + its verbs, READ_BILL
--  on 24), Purchase_Bill_Read_Grid_249.sql (grid 249 + columns),
--  Db_Table_Master.sql (824-826), Bug_Checks.sql (M16).
--  LOCKING: three new tables, INSERTs, one ADD COLUMN with a constant default on
--  public.user_menus (catalogue-only, no rewrite, but a short ACCESS EXCLUSIVE
--  lock) and one row UPDATE of menu 24; lock_timeout 10s, so a lock held by
--  another session makes the migration give up and roll back (run it again).
--  Re-runnable: applied twice in one transaction the second run changes nothing;
--  run after the boot seeds it changes nothing they did not.
-- ═══════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '10s';

-- ── 0 · guard: ids and names must be free or already ours ─────────────────
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('menu %s is "%s" under %s', m.menu_id, m.menu_name, m.menu_parent) AS x
          FROM fixed.menu_master m
         WHERE m.menu_id = 318
           AND (m.menu_name, m.menu_parent) IS DISTINCT FROM ('Supplier Bill Layouts'::varchar, 26)
        UNION ALL
        SELECT format('grid %s is "%s"', g.grid_id, g.grid_name)
          FROM fixed.grid_details g
         WHERE g.grid_id = 249
           AND g.grid_name IS DISTINCT FROM 'MAIN LIST - SUPPLIER BILL LAYOUTS'
        UNION ALL
        SELECT format('grid column %s belongs to grid %s', c.grid_column_id, c.grid_id)
          FROM fixed.grid_columns c
         WHERE c.grid_column_id::text LIKE '01a2129c-2490-7000-8000-000000249%'
           AND c.grid_id <> 249
        UNION ALL
        SELECT format('db_table_master %s is %s.%s', d.dtm_id, d.dtm_schema, d.dtm_table)
          FROM public.db_table_master d
          JOIN (VALUES (824, 'purchase'::text, 'pur_bill_layout'::text),
                       (825, 'purchase', 'pur_supplier_item_name'),
                       (826, 'purchase', 'pur_bill_read_log')) v(id, sch, tbl)
            ON v.id = d.dtm_id OR (d.dtm_schema::text = v.sch AND d.dtm_table::text = v.tbl)
         WHERE (d.dtm_id, d.dtm_schema::text, d.dtm_table::text) IS DISTINCT FROM (v.id, v.sch, v.tbl)
        UNION ALL
        SELECT format('table purchase.%s exists without column %s %s', v.tbl, v.col, v.typ)
          FROM (VALUES ('pur_bill_layout'::text, 'pbl_id'::text, 'uuid'::text),
                       ('pur_bill_layout', 'pbl_kind', 'character varying(4)'),
                       ('pur_bill_layout', 'pbl_layout', 'jsonb'),
                       ('pur_bill_layout', 'pbl_sync_date', 'timestamp(6) with time zone'),
                       ('pur_supplier_item_name', 'psn_id', 'uuid'),
                       ('pur_supplier_item_name', 'psn_name_norm', 'character varying(300)'),
                       ('pur_supplier_item_name', 'psn_sync_date', 'timestamp(6) with time zone'),
                       ('pur_bill_read_log', 'pbr_id', 'uuid'),
                       ('pur_bill_read_log', 'pbr_file_sha256', 'character varying(64)'),
                       ('pur_bill_read_log', 'pbr_corrections', 'jsonb'),
                       ('pur_bill_read_log', 'pbr_sync_date', 'timestamp(6) with time zone')) v(tbl, col, typ)
         WHERE to_regclass(format('purchase.%I', v.tbl)) IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM pg_attribute a
                            WHERE a.attrelid = to_regclass(format('purchase.%I', v.tbl))
                              AND a.attname = v.col AND a.attnum > 0 AND NOT a.attisdropped
                              AND format_type(a.atttypid, a.atttypmod) = v.typ)
        UNION ALL
        SELECT format('index purchase.%s is on %s', c.relname, i.indrelid::regclass)
          FROM pg_index i
          JOIN pg_class c ON c.oid = i.indexrelid
          JOIN pg_namespace n ON n.oid = c.relnamespace AND n.nspname = 'purchase'
          JOIN (VALUES ('pk_pur_bill_layout'::text, 'pur_bill_layout'::text),
                       ('ix_pbl_supplier', 'pur_bill_layout'),
                       ('ix_sync_pending_pur_bill_layout', 'pur_bill_layout'),
                       ('pk_pur_supplier_item_name', 'pur_supplier_item_name'),
                       ('ix_psn_supplier', 'pur_supplier_item_name'),
                       ('ix_psn_item', 'pur_supplier_item_name'),
                       ('ix_sync_pending_pur_supplier_item_name', 'pur_supplier_item_name'),
                       ('pk_pur_bill_read_log', 'pur_bill_read_log'),
                       ('ix_pbr_supplier', 'pur_bill_read_log'),
                       ('ix_pbr_layout', 'pur_bill_read_log'),
                       ('ix_pbr_pi', 'pur_bill_read_log'),
                       ('ix_pbr_file', 'pur_bill_read_log'),
                       ('ix_sync_pending_pur_bill_read_log', 'pur_bill_read_log')) v(idx, tbl)
            ON c.relname = v.idx
         WHERE i.indrelid IS DISTINCT FROM to_regclass(format('purchase.%I', v.tbl))
        UNION ALL
        SELECT format('setting %s is %s / %s / %s', s.asd_key, s.asd_module, s.asd_data_type, s.asd_max_scope)
          FROM public.app_setting_def s
         WHERE s.asd_key = 'purchase.read_bill'
           AND (s.asd_module::text, s.asd_data_type::text, s.asd_max_scope::text)
               IS DISTINCT FROM ('PURCHASE', 'BOOL', 'COMPANY')
        UNION ALL
        SELECT format('public.user_menus.um_can_read_bill is %s', format_type(a.atttypid, a.atttypmod))
          FROM pg_attribute a
         WHERE a.attrelid = 'public.user_menus'::regclass
           AND a.attname = 'um_can_read_bill' AND a.attnum > 0 AND NOT a.attisdropped
           AND (format_type(a.atttypid, a.atttypmod) <> 'boolean' OR NOT a.attnotnull)
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Read bill step 2: ids or names already taken: %. Pick free ones here, in the seed files and in the server / Qt code.', v_clash;
    END IF;
END $$;

-- ── 1 · purchase.pur_bill_layout ───────────────────────────────────────────
CREATE TABLE IF NOT EXISTS purchase.pur_bill_layout (
    pbl_id          uuid                        NOT NULL,
    pbl_company_id  uuid                        NOT NULL,
    pbl_supplier_id uuid                        NOT NULL,
    pbl_kind        character varying(4)        NOT NULL,
    pbl_version     smallint                    NOT NULL DEFAULT 1,
    pbl_layout      jsonb                       NOT NULL,
    pbl_is_active   boolean                     NOT NULL DEFAULT true,
    pbl_is_deleted  boolean                     NOT NULL DEFAULT false,
    pbl_sync_date   timestamp(6) with time zone,
    pbl_created_on  timestamp(6) with time zone NOT NULL DEFAULT now(),
    pbl_created_by  character varying(50)       NOT NULL,
    pbl_modified_on timestamp(6) with time zone,
    pbl_modified_by character varying(50),
    CONSTRAINT pk_pur_bill_layout PRIMARY KEY (pbl_id),
    CONSTRAINT ck_pbl_kind CHECK (pbl_kind IN ('PDF', 'SCAN')),
    CONSTRAINT ck_pbl_version CHECK (pbl_version >= 1),
    CONSTRAINT ck_pbl_layout CHECK (jsonb_typeof(pbl_layout) = 'object'),
    CONSTRAINT fk_pbl_supplier FOREIGN KEY (pbl_supplier_id)
        REFERENCES purchase.suppliers (sup_id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS ix_pbl_supplier
    ON purchase.pur_bill_layout (pbl_company_id, pbl_supplier_id) WHERE (pbl_is_deleted = false);

COMMENT ON TABLE purchase.pur_bill_layout IS
  'Read bill (Purchase Entry, plan-purchase-bill-ocr-2026-12-23): the layout taught once for a supplier''s bill, menu 318. ONE row per company + supplier + kind: pbl_id = uuid v5 over company|supplier|kind, so two branches that teach it offline converge on one row; a save is an upsert on that id with pbl_version + 1. Switched off by pbl_is_active, not deleted.';
COMMENT ON COLUMN purchase.pur_bill_layout.pbl_kind IS
  'PDF = a bill with its own text (made by billing software), SCAN = a scan or a photo read by OCR.';
COMMENT ON COLUMN purchase.pur_bill_layout.pbl_layout IS
  'The Layout object of the parse route: kind, table {x0,y0,x1,y1} as fractions of the page, headWords, columns [{meaning,x0,x1}], spots {billNo,billDate,total}.';

-- ── 2 · purchase.pur_supplier_item_name ────────────────────────────────────
CREATE TABLE IF NOT EXISTS purchase.pur_supplier_item_name (
    psn_id           uuid                        NOT NULL,
    psn_company_id   uuid                        NOT NULL,
    psn_supplier_id  uuid                        NOT NULL,
    psn_name_norm    character varying(300)      NOT NULL,
    psn_name_printed character varying(300)      NOT NULL,
    psn_item_id      uuid                        NOT NULL,
    psn_uom_id       uuid,
    psn_times_used   integer                     NOT NULL DEFAULT 1,
    psn_last_used_on date,
    psn_is_deleted   boolean                     NOT NULL DEFAULT false,
    psn_sync_date    timestamp(6) with time zone,
    psn_created_on   timestamp(6) with time zone NOT NULL DEFAULT now(),
    psn_created_by   character varying(50)       NOT NULL,
    psn_modified_on  timestamp(6) with time zone,
    psn_modified_by  character varying(50),
    CONSTRAINT pk_pur_supplier_item_name PRIMARY KEY (psn_id),
    CONSTRAINT ck_psn_name_norm CHECK (btrim(psn_name_norm) <> ''),
    CONSTRAINT ck_psn_times_used CHECK (psn_times_used >= 0),
    CONSTRAINT fk_psn_supplier FOREIGN KEY (psn_supplier_id)
        REFERENCES purchase.suppliers (sup_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_psn_item FOREIGN KEY (psn_item_id)
        REFERENCES inventory.item_master (item_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_psn_uom FOREIGN KEY (psn_uom_id)
        REFERENCES inventory.item_unit_conversion (iuc_id) ON UPDATE CASCADE ON DELETE RESTRICT
);
CREATE INDEX IF NOT EXISTS ix_psn_supplier
    ON purchase.pur_supplier_item_name (psn_company_id, psn_supplier_id) WHERE (psn_is_deleted = false);
CREATE INDEX IF NOT EXISTS ix_psn_item
    ON purchase.pur_supplier_item_name (psn_item_id) WHERE (psn_is_deleted = false);

COMMENT ON TABLE purchase.pur_supplier_item_name IS
  'Read bill: the name a supplier prints for our item, learned when a read bill is posted (beside recordSupplierItems), never typed. ONE row per company + supplier + psn_name_norm: psn_id = uuid v5 over company|supplier|name_norm, so two branches that learn it offline converge on one row. A later bill that puts the same printed name on another item rewrites psn_item_id.';
COMMENT ON COLUMN purchase.pur_supplier_item_name.psn_name_norm IS
  'The printed name as the server compares it (its own normalising: case, spaces, punctuation). Part of the id.';
COMMENT ON COLUMN purchase.pur_supplier_item_name.psn_uom_id IS
  'The unit the line was posted in (inventory.item_unit_conversion). NULL = not known.';
COMMENT ON COLUMN purchase.pur_supplier_item_name.psn_times_used IS
  'How many posted bills used this name. A plain counter: on sync the last write wins, it only ranks suggestions.';

-- ── 3 · purchase.pur_bill_read_log ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS purchase.pur_bill_read_log (
    pbr_id              uuid                        NOT NULL DEFAULT uuidv7(),
    pbr_company_id      uuid                        NOT NULL,
    pbr_branch_id       uuid                        NOT NULL,
    pbr_supplier_id     uuid,
    pbr_file_sha256     character varying(64),
    pbr_source          character varying(10)       NOT NULL,
    pbr_pages           smallint                    NOT NULL DEFAULT 1,
    pbr_layout_id       uuid,
    pbr_pi_id           uuid,
    pbr_pi_acc_year     character(9),
    pbr_fields_filled   integer                     NOT NULL DEFAULT 0,
    pbr_cells_corrected integer                     NOT NULL DEFAULT 0,
    pbr_corrections     jsonb,
    pbr_user_id         uuid,
    pbr_is_deleted      boolean                     NOT NULL DEFAULT false,
    pbr_sync_date       timestamp(6) with time zone,
    pbr_created_on      timestamp(6) with time zone NOT NULL DEFAULT now(),
    pbr_created_by      character varying(50)       NOT NULL,
    pbr_modified_on     timestamp(6) with time zone,
    pbr_modified_by     character varying(50),
    CONSTRAINT pk_pur_bill_read_log PRIMARY KEY (pbr_id),
    CONSTRAINT ck_pbr_source CHECK (pbr_source IN ('PDF_TEXT', 'OCR', 'MIXED')),
    CONSTRAINT ck_pbr_file_sha256 CHECK (pbr_file_sha256 IS NULL OR pbr_file_sha256 ~ '^[0-9a-f]{64}$'),
    CONSTRAINT ck_pbr_counts CHECK (pbr_pages >= 0 AND pbr_fields_filled >= 0 AND pbr_cells_corrected >= 0),
    CONSTRAINT ck_pbr_pi CHECK ((pbr_pi_id IS NULL) = (pbr_pi_acc_year IS NULL)),
    CONSTRAINT ck_pbr_corrections CHECK (pbr_corrections IS NULL OR jsonb_typeof(pbr_corrections) = 'array')
);
CREATE INDEX IF NOT EXISTS ix_pbr_supplier
    ON purchase.pur_bill_read_log (pbr_company_id, pbr_supplier_id, pbr_created_on DESC);
CREATE INDEX IF NOT EXISTS ix_pbr_layout
    ON purchase.pur_bill_read_log (pbr_layout_id) WHERE (pbr_layout_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS ix_pbr_pi
    ON purchase.pur_bill_read_log (pbr_pi_id) WHERE (pbr_pi_id IS NOT NULL);
CREATE INDEX IF NOT EXISTS ix_pbr_file
    ON purchase.pur_bill_read_log (pbr_company_id, pbr_file_sha256) WHERE (pbr_file_sha256 IS NOT NULL);

COMMENT ON TABLE purchase.pur_bill_read_log IS
  'Read bill: one row per posted Purchase Entry that was read from a file (written on post only; a failure never stops the bill). Shows the real accuracy per supplier: fields filled against cells corrected. No foreign keys and no UNIQUE: a log row outlives what it names and the cloud push writes rows in any order.';
COMMENT ON COLUMN purchase.pur_bill_read_log.pbr_file_sha256 IS
  'sha256 of the file that was read, 64 lower-case hex characters. NULL = not sent.';
COMMENT ON COLUMN purchase.pur_bill_read_log.pbr_source IS
  'PDF_TEXT = every page from the PDF''s own text, OCR = every page by OCR, MIXED = both.';
COMMENT ON COLUMN purchase.pur_bill_read_log.pbr_layout_id IS
  'purchase.pur_bill_layout.pbl_id that was used; NULL = the general rules.';
COMMENT ON COLUMN purchase.pur_bill_read_log.pbr_pi_id IS
  'The posted bill (purchase.pur_invoice.pi_id, with pbr_pi_acc_year). Both set or both NULL.';
COMMENT ON COLUMN purchase.pur_bill_read_log.pbr_corrections IS
  'The cells the user changed after the read, as the save sent them (an array).';

-- ── 4 · sync triggers + pending indexes ────────────────────────────────────
-- What public.sync_install_triggers() does per table (house pattern
-- 20261213200000 1b). Skipped where the sync functions are absent.
DO $sync$
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL
       OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'Read bill step 2: sync functions absent, sync triggers skipped';
        RETURN;
    END IF;
    CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON purchase.pur_bill_layout
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('pbl_sync_date');
    CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON purchase.pur_bill_layout
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('purchase', 'pur_bill_layout', 'pbl_id');
    CREATE INDEX IF NOT EXISTS ix_sync_pending_pur_bill_layout ON purchase.pur_bill_layout (pbl_id)
        WHERE pbl_sync_date IS NULL;

    CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON purchase.pur_supplier_item_name
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('psn_sync_date');
    CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON purchase.pur_supplier_item_name
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('purchase', 'pur_supplier_item_name', 'psn_id');
    CREATE INDEX IF NOT EXISTS ix_sync_pending_pur_supplier_item_name ON purchase.pur_supplier_item_name (psn_id)
        WHERE psn_sync_date IS NULL;

    CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON purchase.pur_bill_read_log
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('pbr_sync_date');
    CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON purchase.pur_bill_read_log
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('purchase', 'pur_bill_read_log', 'pbr_id');
    CREATE INDEX IF NOT EXISTS ix_sync_pending_pur_bill_read_log ON purchase.pur_bill_read_log (pbr_id)
        WHERE pbr_sync_date IS NULL;
END $sync$;

-- ── 5 · the "Read bill" right on menu 24 ───────────────────────────────────
ALTER TABLE public.user_menus
    ADD COLUMN IF NOT EXISTS um_can_read_bill boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN public.user_menus.um_can_read_bill IS
  'May use Read bill (fill a Purchase Entry from a PDF or a picture). Meaningful on menu 24 alone (its menu_verbs hold READ_BILL). Default false: ticked by the admin, never implied by another right.';

UPDATE fixed.menu_master
   SET menu_verbs = menu_verbs || '{READ_BILL}',
       menu_modified_on = now()
 WHERE menu_id = 24
   AND NOT menu_verbs @> '{READ_BILL}';

COMMENT ON COLUMN fixed.menu_master.menu_verbs IS
  'What this screen can do. The permissions grid renders a cell only for a verb listed here. '
  'Vocabulary: VIEW CREATE EDIT DELETE PRINT EXPORT POST CANCEL AMEND OVERRIDE RETENDER READ_BILL.';

-- ── 6 · menu 318 Supplier Bill Layouts ─────────────────────────────────────
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_alias, menu_visiblity, menu_position, menu_is_active,
        menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 318, 26, 'Supplier Bill Layouts', NULL, true, 7.00, true, false, '{VIEW,CREATE,EDIT}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 26)
   AND NOT EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 318);
SELECT setval('fixed.menu_master_menu_id_seq',
              GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master),
                       (SELECT last_value FROM fixed.menu_master_menu_id_seq)));

-- ── 7 · setting purchase.read_bill (OFF at first) ──────────────────────────
INSERT INTO public.app_setting_def
    (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values,
     asd_min_value, asd_max_value, asd_max_scope, asd_label, asd_description, asd_sort_order,
     asd_needs_relogin, asd_created_by)
VALUES
    ('purchase.read_bill', 'PURCHASE', 'Entry', 'BOOL', 'false', NULL,
     NULL, NULL, 'COMPANY', 'Read bill (from PDF or picture)',
     'Yes = Purchase Entry shows Read bill: a supplier''s PDF or picture is read on this PC and the entry opens filled for checking. Nothing is saved or posted by itself. The user also needs the Read bill right on Purchase Entry. No = the button is not shown.',
     60, false, 'system')
ON CONFLICT (asd_key) DO NOTHING;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.app_setting_def
                    WHERE asd_key = 'purchase.read_bill'
                      AND asd_data_type = 'BOOL' AND asd_max_scope = 'COMPANY'
                      AND asd_default_value = 'false'
                      AND asd_is_active AND NOT asd_is_deleted) THEN
        RAISE EXCEPTION 'Read bill step 2: purchase.read_bill is not a live BOOL / COMPANY setting with default false after the insert';
    END IF;
END $$;

-- ── 8 · grid 249 MAIN LIST - SUPPLIER BILL LAYOUTS ─────────────────────────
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
       CASE l.pbl_kind WHEN 'PDF' THEN 'PDF' ELSE 'Scan / photo' END AS kind_text,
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

SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details),
                       (SELECT last_value FROM fixed.grid_details_grid_id_seq)));

-- ── 9 · registry (Db_Table_Master.sql owns these rows) ─────────────────────
INSERT INTO public.db_table_master (dtm_id, dtm_schema, dtm_table, dtm_name, dtm_kind, dtm_module, dtm_col_prefix,
  dtm_menu_id, dtm_write_mode, dtm_retention_days, dtm_description, dtm_is_active, dtm_sync_col)
SELECT v.id, v.sch, v.tbl, v.name, v.kind, v.module, v.prefix,
       (SELECT m.menu_id FROM fixed.menu_master m WHERE m.menu_id = v.menu),
       v.write_mode, NULL, v.descr, true, v.sync_col
  FROM (VALUES
 (824, 'purchase', 'pur_bill_layout', 'Supplier Bill Layout', 'MASTER', 'PURCHASE', 'pbl_', 318, 'EDITABLE',
  'Read bill: the layout taught once for a supplier''s bill (PDF or scan): table area, columns, where bill no / date / total sit; pbl_id = uuid v5(company, supplier, kind), version + 1 on every save. Menu 318.',
  'pbl_sync_date'),
 (825, 'purchase', 'pur_supplier_item_name', 'Supplier Item Name (learned)', 'MASTER', 'PURCHASE', 'psn_', 24, 'DERIVED',
  'Read bill: the name a supplier prints for our item, learned when a read bill is posted; psn_id = uuid v5(company, supplier, name_norm). Never typed.',
  'psn_sync_date'),
 (826, 'purchase', 'pur_bill_read_log', 'Bill Read Log', 'LOG', 'PURCHASE', 'pbr_', 24, 'APPEND_ONLY',
  'Read bill: one row per posted Purchase Entry that was read from a file: file fingerprint, source, layout, fields filled, cells corrected. The real accuracy per supplier.',
  'pbr_sync_date')
  ) v(id, sch, tbl, name, kind, module, prefix, menu, write_mode, descr, sync_col)
ON CONFLICT (dtm_id) DO NOTHING;
