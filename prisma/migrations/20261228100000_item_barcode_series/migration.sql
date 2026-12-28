-- Make a barcode when a sticker is printed, phase P0
-- (Shared/Prathap/printing/sticker-printing/auto-barcode/plan.md, sections 3.2, 3.3; owner's go 26-12-2026).
--  1 · inventory.item_barcode_series (ibs_): the counter. One row per branch + database server + first digits + length.
--      Kind MASTER, so it syncs both ways. Only the server named in ibs_server_key writes a row.
--      Every CHECK looks at its own row only, and ux_ibs_range holds the server key, so two servers can never stop a sync.
--      Two branches with the same digits are refused by the server (plan 3.5), not by an index: at sync an index would drop a row.
--  2 · the two usual sync triggers and the pending index, on this table only. sync_install_triggers() is not called: it would
--      lock every table of the database while people bill.
--  3 · three settings under Inventory > Labels, per branch. The switch starts Off.
--  4 · table register row 925.
--  5 · the links to company, branch and user. LAST on purpose: each one stops writing (not reading) on that master until the commit.
-- Seed: Db_Table_Master.sql (925). The settings have no seed file: every setting comes from its migration.
-- An id or key held by something else stops the migration. Re-running changes nothing. No function, no trigger of our own.
SET LOCAL lock_timeout = '2s';

DO $$
DECLARE v text;
BEGIN
    SELECT string_agg(x, '; ') INTO v FROM (
        SELECT format('table register %s is %s.%s', dtm_id, dtm_schema, dtm_table) AS x FROM public.db_table_master
         WHERE (dtm_id = 925) <> (dtm_schema = 'inventory' AND dtm_table = 'item_barcode_series')
        UNION ALL
        SELECT format('setting %s is %s, %s', d.asd_key, d.asd_data_type, d.asd_max_scope)
          FROM public.app_setting_def d
          JOIN (VALUES ('inventory.label_auto_barcode', 'BOOL'), ('inventory.label_auto_barcode_length', 'INT'),
                       ('inventory.label_auto_barcode_digits', 'TEXT')) k(key, typ) ON k.key = d.asd_key
         WHERE d.asd_module <> 'INVENTORY' OR d.asd_data_type <> k.typ OR d.asd_max_scope <> 'BRANCH' OR d.asd_is_deleted
        UNION ALL
        SELECT format('inventory.item_barcode_series is there without column %s', c.col)
          FROM unnest(ARRAY['ibs_id', 'ibs_company_id', 'ibs_branch_id', 'ibs_server_key', 'ibs_first_digits', 'ibs_length', 'ibs_last_no',
                            'ibs_is_active', 'ibs_is_deleted', 'ibs_created_on', 'ibs_created_by', 'ibs_modified_on', 'ibs_modified_by',
                            'ibs_sync_date']) c(col)
         WHERE to_regclass('inventory.item_barcode_series') IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM pg_attribute a WHERE a.attrelid = to_regclass('inventory.item_barcode_series')
                              AND a.attname = c.col AND NOT a.attisdropped)
    ) c;
    IF v IS NOT NULL THEN
        RAISE EXCEPTION 'Barcode at print, P0: %. Nothing was changed.', v;
    END IF;
    IF to_regclass('inventory.item_barcode_series') IS NOT NULL THEN
        RAISE NOTICE 'Barcode at print, P0: the table is already there. Only missing parts are added.';
    END IF;
END $$;

-- 1
CREATE TABLE IF NOT EXISTS inventory.item_barcode_series (
    ibs_id           uuid           NOT NULL DEFAULT uuidv7(),
    ibs_company_id   uuid           NOT NULL,
    ibs_branch_id    uuid           NOT NULL,
    ibs_server_key   varchar(40)    NOT NULL,
    ibs_first_digits varchar(3)     NOT NULL,
    ibs_length       smallint       NOT NULL,
    ibs_last_no      bigint         NOT NULL DEFAULT 0,
    ibs_is_active    boolean        NOT NULL DEFAULT true,
    ibs_is_deleted   boolean        NOT NULL DEFAULT false,
    ibs_created_on   timestamptz(6) NOT NULL DEFAULT now(),
    ibs_created_by   uuid           NOT NULL,
    ibs_modified_on  timestamptz(6) NULL,
    ibs_modified_by  uuid           NULL,
    ibs_sync_date    timestamptz(6) NULL,
    CONSTRAINT pk_item_barcode_series PRIMARY KEY (ibs_id),
    CONSTRAINT ck_ibs_first_digits CHECK (ibs_first_digits ~ '^[1-9][0-9]{0,2}$'),
    CONSTRAINT ck_ibs_length CHECK (ibs_length BETWEEN 5 AND 13),
    CONSTRAINT ck_ibs_last_no CHECK (ibs_last_no >= 0)
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_ibs_range ON inventory.item_barcode_series (ibs_server_key, ibs_branch_id, ibs_first_digits, ibs_length)
    WHERE NOT ibs_is_deleted;
CREATE INDEX IF NOT EXISTS ix_ibs_branch  ON inventory.item_barcode_series (ibs_branch_id);
CREATE INDEX IF NOT EXISTS ix_ibs_company ON inventory.item_barcode_series (ibs_company_id);

-- 2
DO $sync$
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'Barcode at print, P0: sync functions absent, sync triggers skipped';
        RETURN;
    END IF;
    CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON inventory.item_barcode_series
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty('ibs_sync_date');
    CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON inventory.item_barcode_series
        FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete('inventory', 'item_barcode_series', 'ibs_id');
    CREATE INDEX IF NOT EXISTS ix_sync_pending_item_barcode_series ON inventory.item_barcode_series (ibs_id) WHERE ibs_sync_date IS NULL;
END $sync$;

-- 3
INSERT INTO public.app_setting_def
       (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_min_value, asd_max_value, asd_max_scope,
        asd_label, asd_description, asd_sort_order, asd_created_by)
VALUES ('inventory.label_auto_barcode', 'INVENTORY', 'Labels', 'BOOL', 'false', NULL, NULL, 'BRANCH',
        'Make a barcode when a sticker is printed',
        'An item or pack without a barcode gets its own number when its sticker is printed. The number is saved on the item card.', 52, 'system'),
       ('inventory.label_auto_barcode_length', 'INVENTORY', 'Labels', 'INT', '6', 5, 13, 'BRANCH',
        'Barcode length',
        'How many digits the barcodes made at print have, 5 to 13.', 54, 'system'),
       ('inventory.label_auto_barcode_digits', 'INVENTORY', 'Labels', 'TEXT', NULL, NULL, NULL, 'BRANCH',
        'First digits of this branch',
        'Barcodes made in this branch start with these 1 to 3 digits, not 0 first. Each branch needs its own.', 56, 'system')
ON CONFLICT (asd_key) DO NOTHING;

-- 4 (a new database has no menu 246 yet: Menu_Master.sql and Db_Table_Master.sql bring it)
INSERT INTO public.db_table_master
       (dtm_id, dtm_schema, dtm_table, dtm_parent_id, dtm_name, dtm_kind, dtm_module, dtm_col_prefix, dtm_sync_col, dtm_menu_id, dtm_write_mode, dtm_description)
SELECT 925, 'inventory', 'item_barcode_series', NULL, 'Item Barcode Series', 'MASTER', 'INVENTORY', 'ibs_', 'ibs_sync_date',
       (SELECT menu_id FROM fixed.menu_master WHERE menu_id = 246), 'EDITABLE',
       'The counter of the barcodes made when a sticker is printed: per branch and database server, its first digits, length and last number used. Only the server in ibs_server_key writes a row.'
ON CONFLICT (dtm_id) DO NOTHING;

-- 5
DO $fk$
DECLARE r record;
BEGIN
    FOR r IN SELECT * FROM (VALUES
        ('fk_ibs_company',     'ibs_company_id',  'public.companys (comp_id)'),
        ('fk_ibs_branch',      'ibs_branch_id',   'public.branch_master (br_id)'),
        ('fk_ibs_created_by',  'ibs_created_by',  'public.user_master (usr_id)'),
        ('fk_ibs_modified_by', 'ibs_modified_by', 'public.user_master (usr_id)')
      ) v(con, col, target) LOOP
        IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = r.con AND conrelid = 'inventory.item_barcode_series'::regclass) THEN
            EXECUTE format('ALTER TABLE inventory.item_barcode_series ADD CONSTRAINT %I FOREIGN KEY (%I) REFERENCES %s ON UPDATE CASCADE ON DELETE RESTRICT',
                           r.con, r.col, r.target);
        END IF;
    END LOOP;
END $fk$;
