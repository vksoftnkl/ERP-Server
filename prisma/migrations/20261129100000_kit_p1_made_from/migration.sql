-- ═══════════════════════════════════════════════════════════════════════════
--  Kit phase 1, Phase A (masters): the item card's "Made from" tab   2026-11-28
--  Folder: prisma/migrations/20261129100000_kit_p1_made_from/
--  (share copies: Shared/Prathap/inventory/sql/20261129100000_kit_p1_made_from.sql
--  and Shared/Prathap/admin/sql/kit-p1-a-migration.sql, run by
--  run-kit-p1-a-apply.sh, checked by kit-p1-a-assert.sql).
--
--  Plan: Shared/Prathap/inventory/kit-repack/plan-kit-phase-1-2026-11-27.md
--  section 5 (the user: go, N1-N5 as recommended, 2026-11-28). Binding UI:
--  kit_repack_mockup_2_pack_item.png / _3_kit_item.png (v4) and
--  kit_phase_1_ui_mockup.png. Sorts after 20261128180000_app_theme_template_v70.
--  Every id and name below was read from the live dev DB on 2026-11-28.
--
--   0 · guard: an id or name taken by something else stops the migration.
--   1 · inventory.item_master + 8 columns (constant defaults: no rewrite):
--         item_stock_policy      varchar(20) NOT NULL 'NORMAL'  NORMAL |
--                                MAKE_WHEN_SHORT | NO_STOCK (ck_item_stock_policy)
--         item_is_pack_of_input  boolean NOT NULL false
--         item_packing_charge    numeric(18,4) NOT NULL 0, >= 0 (w/o GST, per 1
--                                base unit; ck_item_packing_charge)
--         item_food_type         varchar(10) NULL  VEG | NON_VEG | NOT_FOOD
--                                (ck_item_food_type)
--         item_label_note        varchar(500) NULL
--         item_is_scrap          boolean NOT NULL false
--         item_scrap_rate        numeric(18,4) NULL, NULL or >= 0 (w/o GST per
--                                base unit; ck_item_scrap_rate)
--         item_scrap_of_item_id  uuid NULL, FK fk_item_scrap_of -> item_master
--                                ON UPDATE CASCADE ON DELETE SET NULL, never the
--                                item itself (ck_item_scrap_of_not_self)
--       + ck_item_scrap_fields (Scrap rate / Scrap of only on a Scrap item)
--       + ix_item_scrap (item_company_id) WHERE item_is_scrap AND NOT deleted.
--       item_is_kit / item_auto_make / item_auto_break stay (columns and values,
--       for 3.0 imports); only a column comment says they left the card.
--   2 · inventory.item_recipe_input (dtm 923): a made item's recipe lines, "or"
--       rows as choice 2, 3 ... NO UNIQUE (offline: the card save refuses a
--       duplicate, ITEM_RECIPE_INPUT_TWICE). ix_iri_item, ix_iri_input (partial).
--   3 · inventory.item_bulk_godown (dtm 924): an item's own bulk godown per
--       branch. ibg_id has NO default: the server writes a deterministic id
--       (uuid v5 of item id + branch id), so two offline writes of one item and
--       branch are the same row. ix_ibg_item_branch (partial, not unique).
--   4 · sync triggers + pending index on both tables, as every item child
--       (zz_sync_mark_dirty, zz_sync_log_delete, ix_sync_pending_*); skipped
--       where the sync functions are absent (the VPS). No other trigger, no
--       function.
--   5 · setting inventory.bulk_godown (INVENTORY / Stock, UUID, max scope
--       BRANCH, default NULL), "Bulk godown".
--   6 · fixed.ui_tables 91 ITEM MADE FROM - INPUTS (editable), 92 ITEM MADE
--       FROM - USED IN (read-only), 93 ITEM MADE FROM - BULK GODOWNS (editable)
--       + columns: shown 2895-2914 as the plan; hidden id columns 2915-2921
--       (91: IriId, InputItemId, LineNo, ChoiceNo; 92: ItemId; 93: BranchId,
--       GodownId), as every item-card grid carries its ids.
--   7 · fixed.dropdown_details 84 ITEMS - RECIPE INPUTS + 6 columns (pinned
--       uuids 01a2129c-8400-7000-8000-00000000084n).
--   8 · fixed.form_field, menu 29 sections 'attributes' (Desktop) and 'Ean
--       table' (Web): + the 8 new field names (show / hide), - the 6 rows of
--       item_is_kit / item_auto_make / item_auto_break (binding keys only; the
--       label-named Web rows of section "Item Master-Ean Table" stay).
--   9 · public.db_table_master 923, 924.
--  10 · wording (notes 120): 17 codes of plan section 6.3, catalogue 2026-11-29.1.
--
--  Seed files carrying the same rows: Ui_Tables.sql, Ui_Table_Columns.sql,
--  Dropdown_Details.sql, Dropdown_Columns.sql, Db_Table_Master.sql,
--  Item_Master_Widget_Config_Menu29.sql, Form_Field.sql (the three retired
--  rows out), Error_Messages.json (version 2026-11-29.1). The setting has no
--  seed file. Prisma: inventory/itemMaster.prisma (+ 8 fields, relations),
--  NEW inventory/itemRecipeInput.prisma, inventory/itemBulkGodown.prisma,
--  back-relations in public/branchMaster.prisma and inventory/godownMaster.prisma.
--  Re-runnable: applied twice in one transaction the second run changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 0 · guard: ids and names must be free or already ours ─────────────────
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('ui_tables %s is "%s"', t.ui_tbl_id, t.ui_tbl_name) AS x
          FROM fixed.ui_tables t
          JOIN (VALUES (91::bigint, 'ITEM MADE FROM - INPUTS'::text),
                       (92, 'ITEM MADE FROM - USED IN'),
                       (93, 'ITEM MADE FROM - BULK GODOWNS')) v(id, name)
            ON v.id = t.ui_tbl_id
         WHERE t.ui_tbl_name IS DISTINCT FROM v.name
        UNION ALL
        SELECT format('ui_table_columns %s belongs to table %s no %s', c.ui_tbl_clm_id, c.ui_tbl_clm_table_id, c.ui_tbl_clm_no)
          FROM fixed.ui_table_columns c
         WHERE c.ui_tbl_clm_id BETWEEN 2895 AND 2921
           AND COALESCE(c.ui_tbl_clm_table_id, -1) NOT IN (91, 92, 93)
        UNION ALL
        SELECT format('dropdown %s is "%s"', d.dropdown_id, d.dropdown_name)
          FROM fixed.dropdown_details d
         WHERE (d.dropdown_id = 84 AND upper(d.dropdown_name) <> 'ITEMS - RECIPE INPUTS')
            OR (d.dropdown_id <> 84 AND upper(d.dropdown_name) = 'ITEMS - RECIPE INPUTS')
        UNION ALL
        SELECT format('dropdown column %s (dropdown %s no %s)', c.dropdown_columns_id,
                      c.dropdown_columns_dropdown_id, c.dropdown_columns_no)
          FROM fixed.dropdown_columns c
         WHERE c.dropdown_columns_id::text LIKE '01a2129c-8400-7000-8000-%'
           AND (c.dropdown_columns_dropdown_id, c.dropdown_columns_no)
               IS DISTINCT FROM (84, right(c.dropdown_columns_id::text, 1)::int)
        UNION ALL
        SELECT format('db_table_master %s is %s.%s', d.dtm_id, d.dtm_schema, d.dtm_table)
          FROM public.db_table_master d
          JOIN (VALUES (923, 'item_recipe_input'::text), (924, 'item_bulk_godown')) v(id, tbl)
            ON v.id = d.dtm_id OR (d.dtm_schema = 'inventory' AND d.dtm_table = v.tbl)
         WHERE (d.dtm_id, d.dtm_schema::text, d.dtm_table::text) IS DISTINCT FROM (v.id, 'inventory', v.tbl)
        UNION ALL
        SELECT format('setting %s (%s, %s)', s.asd_key, s.asd_data_type, s.asd_max_scope)
          FROM public.app_setting_def s
         WHERE s.asd_key = 'inventory.bulk_godown'
           AND (s.asd_data_type::text, s.asd_max_scope::text) IS DISTINCT FROM ('UUID', 'BRANCH')
        UNION ALL
        SELECT format('column item_master.%s already exists as %s', a.attname, format_type(a.atttypid, a.atttypmod))
          FROM pg_attribute a
          JOIN (VALUES ('item_stock_policy'::text, 'character varying(20)'::text),
                       ('item_is_pack_of_input', 'boolean'),
                       ('item_packing_charge', 'numeric(18,4)'),
                       ('item_food_type', 'character varying(10)'),
                       ('item_label_note', 'character varying(500)'),
                       ('item_is_scrap', 'boolean'),
                       ('item_scrap_rate', 'numeric(18,4)'),
                       ('item_scrap_of_item_id', 'uuid')) v(col, typ)
            ON v.col = a.attname
         WHERE a.attrelid = 'inventory.item_master'::regclass AND a.attnum > 0 AND NOT a.attisdropped
           AND format_type(a.atttypid, a.atttypmod) <> v.typ
        UNION ALL
        SELECT format('table inventory.%s exists without %s', v.tbl, v.col)
          FROM (VALUES ('item_recipe_input'::text, 'iri_input_item_id'::text),
                       ('item_bulk_godown', 'ibg_godown_id')) v(tbl, col)
         WHERE to_regclass('inventory.' || v.tbl) IS NOT NULL
           AND NOT EXISTS (SELECT 1 FROM pg_attribute a
                            WHERE a.attrelid = to_regclass('inventory.' || v.tbl)
                              AND a.attname = v.col AND NOT a.attisdropped)
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Kit phase 1 A: ids or names already taken: %. Pick free ones here, in the seed files and in the server / Qt code.', v_clash;
    END IF;
END $$;


-- ── 1 · inventory.item_master: the Made from header fields (plan 5.1) ─────
ALTER TABLE inventory.item_master
    ADD COLUMN IF NOT EXISTS item_stock_policy     varchar(20)   NOT NULL DEFAULT 'NORMAL',
    ADD COLUMN IF NOT EXISTS item_is_pack_of_input boolean       NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS item_packing_charge   numeric(18,4) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS item_food_type        varchar(10),
    ADD COLUMN IF NOT EXISTS item_label_note       varchar(500),
    ADD COLUMN IF NOT EXISTS item_is_scrap         boolean       NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS item_scrap_rate       numeric(18,4),
    ADD COLUMN IF NOT EXISTS item_scrap_of_item_id uuid;

-- Value-shape CHECKs only: each reads one row, so no two offline branches can
-- both break one.
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'inventory.item_master'::regclass AND conname = 'ck_item_stock_policy') THEN
        ALTER TABLE inventory.item_master ADD CONSTRAINT ck_item_stock_policy
            CHECK (item_stock_policy IN ('NORMAL', 'MAKE_WHEN_SHORT', 'NO_STOCK'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'inventory.item_master'::regclass AND conname = 'ck_item_packing_charge') THEN
        ALTER TABLE inventory.item_master ADD CONSTRAINT ck_item_packing_charge
            CHECK (item_packing_charge >= 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'inventory.item_master'::regclass AND conname = 'ck_item_food_type') THEN
        ALTER TABLE inventory.item_master ADD CONSTRAINT ck_item_food_type
            CHECK (item_food_type IS NULL OR item_food_type IN ('VEG', 'NON_VEG', 'NOT_FOOD'));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'inventory.item_master'::regclass AND conname = 'ck_item_scrap_rate') THEN
        ALTER TABLE inventory.item_master ADD CONSTRAINT ck_item_scrap_rate
            CHECK (item_scrap_rate IS NULL OR item_scrap_rate >= 0);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'inventory.item_master'::regclass AND conname = 'ck_item_scrap_of_not_self') THEN
        ALTER TABLE inventory.item_master ADD CONSTRAINT ck_item_scrap_of_not_self
            CHECK (item_scrap_of_item_id IS NULL OR item_scrap_of_item_id <> item_id);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'inventory.item_master'::regclass AND conname = 'ck_item_scrap_fields') THEN
        ALTER TABLE inventory.item_master ADD CONSTRAINT ck_item_scrap_fields
            CHECK (item_is_scrap OR (item_scrap_rate IS NULL AND item_scrap_of_item_id IS NULL));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'inventory.item_master'::regclass AND conname = 'fk_item_scrap_of') THEN
        ALTER TABLE inventory.item_master ADD CONSTRAINT fk_item_scrap_of
            FOREIGN KEY (item_scrap_of_item_id) REFERENCES inventory.item_master (item_id)
            ON UPDATE CASCADE ON DELETE SET NULL;
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS ix_item_scrap
    ON inventory.item_master (item_company_id)
 WHERE item_is_scrap = true AND item_is_deleted = false;

COMMENT ON COLUMN inventory.item_master.item_stock_policy IS 'Made from tab (Q20): NORMAL = made ahead only; MAKE_WHEN_SHORT = the bill makes the short qty from the first input with stock; NO_STOCK = no stock of its own, made at the bill. The bill honours the two bill policies from kit phase C; until then the item sells from stock like NORMAL (N3).';
COMMENT ON COLUMN inventory.item_master.item_is_pack_of_input IS 'Made from tab (Q17): a pack of its one input (exactly one recipe line, its "or" rows allowed); counts in the input''s family stock and lists on To Pack.';
COMMENT ON COLUMN inventory.item_master.item_packing_charge IS 'Made from tab: packing per 1 base unit, w/o GST (film + label, basket + wrap); added to the recipe cost and to a Make''s cost.';
COMMENT ON COLUMN inventory.item_master.item_food_type IS 'Made from tab, pack label (SM11): VEG | NON_VEG | NOT_FOOD; NULL = not set.';
COMMENT ON COLUMN inventory.item_master.item_label_note IS 'Made from tab, pack label (SM11 / S12): the note printed on the item''s pack labels.';
COMMENT ON COLUMN inventory.item_master.item_is_scrap IS 'Scrap tick (Q14): the item comes OUT of a Make or Break as scrap / by-product.';
COMMENT ON COLUMN inventory.item_master.item_scrap_rate IS 'Scrap rate (Q16, Q21): w/o GST per base unit; its value comes off the made items'' cost. Only on a Scrap item (ck_item_scrap_fields).';
COMMENT ON COLUMN inventory.item_master.item_scrap_of_item_id IS 'Scrap of (Q16): the input this scrap is the same material as (counts as recovered in that input''s loss); NULL = packing scrap. Only on a Scrap item.';
COMMENT ON COLUMN inventory.item_master.item_is_kit IS 'Retired from the item card by kit phase 1 (2026-11-29): a filled Made from says it. Column and values kept for 3.0 imports (plan section 19).';
COMMENT ON COLUMN inventory.item_master.item_auto_make IS 'Retired from the item card by kit phase 1 (2026-11-29): Stock policy NO_STOCK replaces it. Column and values kept for 3.0 imports (plan section 19).';
COMMENT ON COLUMN inventory.item_master.item_auto_break IS 'Retired from the item card by kit phase 1 (2026-11-29): Auto Break is dropped (one stock pool per item). Column and values kept for 3.0 imports.';


-- ── 2 · inventory.item_recipe_input (plan 5.2) ────────────────────────────
CREATE TABLE IF NOT EXISTS inventory.item_recipe_input (
    iri_id             uuid          NOT NULL DEFAULT uuidv7(),
    iri_item_id        uuid          NOT NULL,
    iri_line_no        integer       NOT NULL,
    iri_choice_no      smallint      NOT NULL DEFAULT 1,
    iri_input_item_id  uuid          NOT NULL,
    iri_qty            numeric(18,6) NOT NULL,
    iri_loss_pct       numeric(7,4)  NOT NULL DEFAULT 0,
    iri_is_active      boolean       NOT NULL DEFAULT true,
    iri_is_deleted     boolean       NOT NULL DEFAULT false,
    iri_created_on     timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    iri_created_by     varchar(100),
    iri_modified_on    timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    iri_modified_by    varchar(100),
    iri_sync_date      timestamptz(6),
    CONSTRAINT pk_item_recipe_input PRIMARY KEY (iri_id),
    CONSTRAINT fk_iri_item FOREIGN KEY (iri_item_id)
        REFERENCES inventory.item_master (item_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_iri_input_item FOREIGN KEY (iri_input_item_id)
        REFERENCES inventory.item_master (item_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT ck_iri_line_no   CHECK (iri_line_no >= 1),
    CONSTRAINT ck_iri_choice_no CHECK (iri_choice_no >= 1),
    CONSTRAINT ck_iri_not_self  CHECK (iri_input_item_id <> iri_item_id),
    CONSTRAINT ck_iri_qty       CHECK (iri_qty > 0),
    CONSTRAINT ck_iri_loss_pct  CHECK (iri_loss_pct >= 0 AND iri_loss_pct < 100)
);

-- No UNIQUE: a recipe edited offline at two places meets on the item row and
-- adds rows; a duplicate is refused at the next card save and named by a Make.
CREATE INDEX IF NOT EXISTS ix_iri_item
    ON inventory.item_recipe_input (iri_item_id, iri_line_no, iri_choice_no)
 WHERE iri_is_deleted = false;
CREATE INDEX IF NOT EXISTS ix_iri_input
    ON inventory.item_recipe_input (iri_input_item_id)
 WHERE iri_is_deleted = false;

COMMENT ON TABLE inventory.item_recipe_input IS 'Made from (item card, menu 29, Ctrl+5): what goes into 1 base unit of a made item (a pack: one input; a hamper: several). Line 1..n, choice 1 = the first choice, 2.. = "or" rows in priority order. No UNIQUE (offline); the card save refuses an input twice. One level only (Q10): an input may be a pack, never a hamper; a pack''s input has no recipe (server checks).';
COMMENT ON COLUMN inventory.item_recipe_input.iri_item_id IS 'The made item (pack or hamper).';
COMMENT ON COLUMN inventory.item_recipe_input.iri_choice_no IS '1 = first choice; 2, 3 .. = the "or" rows of the same line, in priority order (Q12 b / c).';
COMMENT ON COLUMN inventory.item_recipe_input.iri_qty IS 'Qty of the input, in the input''s base unit, per 1 base unit of the made item (0.500 kg of SUGAR in 1 Packet).';
COMMENT ON COLUMN inventory.item_recipe_input.iri_loss_pct IS 'Allowed loss %, from 0 to below 100 (2.0408 = the 3.0 "49 kg from 50"); within it the loss goes into the cost (Q1).';


-- ── 3 · inventory.item_bulk_godown (plan 5.3) ─────────────────────────────
CREATE TABLE IF NOT EXISTS inventory.item_bulk_godown (
    ibg_id             uuid          NOT NULL,
    ibg_item_id        uuid          NOT NULL,
    ibg_branch_id      uuid          NOT NULL,
    ibg_godown_id      uuid          NOT NULL,
    ibg_is_active      boolean       NOT NULL DEFAULT true,
    ibg_is_deleted     boolean       NOT NULL DEFAULT false,
    ibg_created_on     timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ibg_created_by     varchar(100),
    ibg_modified_on    timestamptz(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ibg_modified_by    varchar(100),
    ibg_sync_date      timestamptz(6),
    CONSTRAINT pk_item_bulk_godown PRIMARY KEY (ibg_id),
    CONSTRAINT fk_ibg_item FOREIGN KEY (ibg_item_id)
        REFERENCES inventory.item_master (item_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_ibg_branch FOREIGN KEY (ibg_branch_id)
        REFERENCES public.branch_master (br_id) ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_ibg_godown FOREIGN KEY (ibg_godown_id)
        REFERENCES inventory.godown_locations (gdl_id) ON UPDATE CASCADE ON DELETE RESTRICT
);

-- Not unique: the deterministic ibg_id makes two offline writes one row.
CREATE INDEX IF NOT EXISTS ix_ibg_item_branch
    ON inventory.item_bulk_godown (ibg_item_id, ibg_branch_id)
 WHERE ibg_is_deleted = false;

COMMENT ON TABLE inventory.item_bulk_godown IS 'An item''s own bulk godown per branch (item card Made from tab, Q8 / Q15): where packs and hampers take this item from at that branch. Fill only the exceptions; no row = the branch''s setting inventory.bulk_godown. The server checks the godown belongs to the branch.';
COMMENT ON COLUMN inventory.item_bulk_godown.ibg_id IS 'No default: the server writes a deterministic id (uuid v5 of item id + branch id), so two offline writes of one item and branch are the same row.';


-- ── 4 · sync triggers + pending index (sync infra only) ───────────────────
-- What public.sync_install_triggers() does per table. Skipped where the sync
-- functions are absent (the VPS: cloud sync is local-only), as 20261126100000.
DO $sync$
DECLARE
    r record;
BEGIN
    IF to_regprocedure('public.fn_sync_mark_dirty()') IS NULL
       OR to_regprocedure('public.fn_sync_log_delete()') IS NULL THEN
        RAISE NOTICE 'kit phase 1 A: sync functions absent, sync triggers skipped';
        RETURN;
    END IF;
    FOR r IN SELECT * FROM (VALUES ('item_recipe_input'::text, 'iri_id'::text, 'iri_sync_date'::text),
                                   ('item_bulk_godown',        'ibg_id',       'ibg_sync_date')) v(tbl, pk, col)
    LOOP
        EXECUTE format('CREATE OR REPLACE TRIGGER zz_sync_mark_dirty BEFORE UPDATE ON inventory.%I FOR EACH ROW EXECUTE FUNCTION public.fn_sync_mark_dirty(%L)',
                       r.tbl, r.col);
        EXECUTE format('CREATE OR REPLACE TRIGGER zz_sync_log_delete AFTER DELETE ON inventory.%I FOR EACH ROW EXECUTE FUNCTION public.fn_sync_log_delete(%L, %L, %L)',
                       r.tbl, 'inventory', r.tbl, r.pk);
        EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON inventory.%I (%I) WHERE %I IS NULL',
                       left('ix_sync_pending_' || r.tbl, 63), r.tbl, r.pk, r.col);
    END LOOP;
END $sync$;


-- ── 5 · setting inventory.bulk_godown (plan 5.4 item 1) ───────────────────
INSERT INTO public.app_setting_def
    (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values,
     asd_min_value, asd_max_value, asd_max_scope, asd_label, asd_description, asd_sort_order, asd_created_by)
VALUES
    ('inventory.bulk_godown', 'INVENTORY', 'Stock', 'UUID', NULL, NULL,
     NULL, NULL, 'BRANCH', 'Bulk godown',
     'Where packs and hampers take a bulk input from (an item''s own row on its card wins). A godown of the scoped branch, picked, never typed (APP_SETTING_BULK_GODOWN_INVALID). Empty = the shop: the branch''s default godown on the card, the To godown on a Make.',
     20, 'system')
ON CONFLICT (asd_key) DO NOTHING;


-- ── 6 · ui_tables 91-93 + columns (plan 5.4 item 2) ───────────────────────
-- Numbers are the Qt column enums. Shown widths are the mockup PNGs' pixel
-- widths in proportion (picture 2: inputs grid; points 18 / 19: Used in, Bulk
-- godown), 100.00 over the shown columns, the rounding rest to the widest;
-- hidden columns 0. Focus = the Enter stops. A column id that is taken by
-- another table's column gets a fresh id from the sequence (section 0 stops
-- first, so this only matters on another database).
INSERT INTO fixed.ui_tables
       (ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_device_type, ui_tbl_is_active, ui_tbl_is_deleted, ui_tbl_created_by)
VALUES (91, 'ITEM MADE FROM - INPUTS',       true,  'Desktop', true, false, 'system'),
       (92, 'ITEM MADE FROM - USED IN',      false, 'Desktop', true, false, 'system'),
       (93, 'ITEM MADE FROM - BULK GODOWNS', true,  'Desktop', true, false, 'system')
ON CONFLICT (ui_tbl_id) DO NOTHING;

INSERT INTO fixed.ui_table_columns
       (ui_tbl_clm_id, ui_tbl_clm_table_id, ui_tbl_clm_no, ui_tbl_clm_name, ui_tbl_clm_column_width,
        ui_tbl_clm_column_visibility, ui_tbl_clm_column_focus, ui_tbl_clm_column_position,
        ui_tbl_clm_column_necessity, ui_tbl_clm_is_active, ui_tbl_clm_is_deleted, ui_tbl_clm_created_by)
SELECT CASE WHEN EXISTS (SELECT 1 FROM fixed.ui_table_columns x WHERE x.ui_tbl_clm_id = v.id)
            THEN nextval(pg_get_serial_sequence('fixed.ui_table_columns', 'ui_tbl_clm_id'))
            ELSE v.id END,
       v.tbl, v.no, v.name, v.width, v.visible, v.focus, v.no, false, true, false, 'system'
  FROM (VALUES
    -- 91 ITEM MADE FROM - INPUTS (editable): 0..10 shown; Enter stops Input item, Qty per 1, Allowed loss %
    (2895::bigint, 91::bigint, 0::bigint, '#'::text, 3.11::numeric, true::boolean, false::boolean, 'ITEM MADE FROM - INPUTS'::text)
   ,(2896, 91,  1, 'Input item',          27.99, true,  true,  'ITEM MADE FROM - INPUTS')
   ,(2897, 91,  2, 'Unit',                 7.25, true,  false, 'ITEM MADE FROM - INPUTS')
   ,(2898, 91,  3, 'Qty per 1',            7.77, true,  true,  'ITEM MADE FROM - INPUTS')
   ,(2899, 91,  4, 'Allowed loss %',       7.25, true,  true,  'ITEM MADE FROM - INPUTS')
   ,(2900, 91,  5, 'Taken from',          11.09, true,  false, 'ITEM MADE FROM - INPUTS')
   ,(2901, 91,  6, 'Line cost (w/o GST)',  8.08, true,  false, 'ITEM MADE FROM - INPUTS')
   ,(2902, 91,  7, 'Cost per 1',           7.77, true,  false, 'ITEM MADE FROM - INPUTS')
   ,(2903, 91,  8, 'GST',                  4.87, true,  false, 'ITEM MADE FROM - INPUTS')
   ,(2904, 91,  9, 'Stock there',          7.88, true,  false, 'ITEM MADE FROM - INPUTS')
   ,(2905, 91, 10, 'Can make',             6.94, true,  false, 'ITEM MADE FROM - INPUTS')
   ,(2915, 91, 11, 'IriId',                0.00, false, false, 'ITEM MADE FROM - INPUTS')
   ,(2916, 91, 12, 'InputItemId',          0.00, false, false, 'ITEM MADE FROM - INPUTS')
   ,(2917, 91, 13, 'LineNo',               0.00, false, false, 'ITEM MADE FROM - INPUTS')
   ,(2918, 91, 14, 'ChoiceNo',             0.00, false, false, 'ITEM MADE FROM - INPUTS')
    -- 92 ITEM MADE FROM - USED IN (read-only): 0..5 shown
   ,(2906, 92,  0, 'Item made from it',   27.96, true,  false, 'ITEM MADE FROM - USED IN')
   ,(2907, 92,  1, 'Qty per 1',           14.41, true,  false, 'ITEM MADE FROM - USED IN')
   ,(2908, 92,  2, 'A pack',              10.17, true,  false, 'ITEM MADE FROM - USED IN')
   ,(2909, 92,  3, 'Stock policy',        20.34, true,  false, 'ITEM MADE FROM - USED IN')
   ,(2910, 92,  4, 'Shelf min',           13.56, true,  false, 'ITEM MADE FROM - USED IN')
   ,(2911, 92,  5, 'On shelf',            13.56, true,  false, 'ITEM MADE FROM - USED IN')
   ,(2919, 92,  6, 'ItemId',               0.00, false, false, 'ITEM MADE FROM - USED IN')
    -- 93 ITEM MADE FROM - BULK GODOWNS (editable): 0..2 shown; Enter stop Own bulk godown
   ,(2912, 93,  0, 'Branch',              26.87, true,  false, 'ITEM MADE FROM - BULK GODOWNS')
   ,(2913, 93,  1, 'Own bulk godown',     31.54, true,  true,  'ITEM MADE FROM - BULK GODOWNS')
   ,(2914, 93,  2, 'Taken from',          41.59, true,  false, 'ITEM MADE FROM - BULK GODOWNS')
   ,(2920, 93,  3, 'BranchId',             0.00, false, false, 'ITEM MADE FROM - BULK GODOWNS')
   ,(2921, 93,  4, 'GodownId',             0.00, false, false, 'ITEM MADE FROM - BULK GODOWNS')
       ) v(id, tbl, no, name, width, visible, focus, tbl_name)
 WHERE EXISTS (SELECT 1 FROM fixed.ui_tables t WHERE t.ui_tbl_id = v.tbl AND t.ui_tbl_name = v.tbl_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.ui_table_columns e
                    WHERE e.ui_tbl_clm_table_id = v.tbl AND e.ui_tbl_clm_no = v.no AND e.ui_tbl_clm_is_deleted = false)
ON CONFLICT (ui_tbl_clm_id) DO NOTHING;

SELECT setval('fixed.ui_tables_ui_tbl_id_seq',
              GREATEST((SELECT last_value FROM fixed.ui_tables_ui_tbl_id_seq),
                       (SELECT COALESCE(MAX(ui_tbl_id), 1) FROM fixed.ui_tables)), true);
SELECT setval('fixed.ui_table_columns_ui_tbl_clm_id_seq',
              GREATEST((SELECT last_value FROM fixed.ui_table_columns_ui_tbl_clm_id_seq),
                       (SELECT COALESCE(MAX(ui_tbl_clm_id), 1) FROM fixed.ui_table_columns)), true);


-- ── 7 · dropdown 84 ITEMS - RECIPE INPUTS (plan 5.4 item 3) ───────────────
-- Tokens icompany_id / ibranch_id, compared as text, never cast. A hamper (a
-- live recipe that is not "A pack of its input") and a "No stock of its own"
-- item are left out; a pack stays (it may go into a hamper, Q10). The item
-- itself and the pack's one-level rule are the card save's checks.
INSERT INTO fixed.dropdown_details
       (dropdown_id, dropdown_name, dropdown_description, dropdown_sql,
        dropdown_sort_order, dropdown_sort_column, dropdown_completion,
        dropdown_max_visible_items, dropdown_show_header, dropdown_width,
        dropdown_device_type, dropdown_created_by)
SELECT v.id, v.name, v.descr, v.dsql, 'asc', v.sort_col, v.sort_col, 12, true, 0, 'Desktop', 'system'
  FROM (VALUES
    (84, 'ITEMS - RECIPE INPUTS'::text,
     'Item card Made from tab (menu 29) Input item picker, and Change Selling Price (menu 30) Filter Made from: live, active, non-service items of this company or shared (company NULL), without the "No stock of its own" items and the hampers (a live recipe that is not a pack; a pack may go into a hamper, Q10); code, name, base unit, SALEABLE on-hand stock at this branch (all godowns, base unit), barcode searched but hidden. Params icompany_id, ibranch_id, always sent; compared as text, never cast.'::text,
$d84$SELECT i.item_id,
       COALESCE(i.item_code, '') AS item_code,
       i.item_name_en,
       COALESCE(u.unit_name, '') AS unit_name,
       COALESCE(s.stock_qty, 0) AS stock_qty,
       COALESCE(i.item_default_barcode, '') AS item_default_barcode
  FROM inventory.item_master i
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN (SELECT b.sbl_item_id, SUM(b.sbl_on_hand_qty) AS stock_qty
               FROM stock.stock_balance b
              WHERE b.sbl_is_deleted = false
                AND b.sbl_bucket = 'SALEABLE'
                AND b.sbl_company_id::text = 'icompany_id'
                AND b.sbl_branch_id::text = 'ibranch_id'
              GROUP BY b.sbl_item_id) s ON s.sbl_item_id = i.item_id
 WHERE i.item_is_deleted = false
   AND i.item_is_active = true
   AND i.item_is_service = false
   AND (i.item_company_id IS NULL OR i.item_company_id::text = 'icompany_id')
   AND i.item_stock_policy <> 'NO_STOCK'
   AND (i.item_is_pack_of_input = true
        OR NOT EXISTS (SELECT 1
                         FROM inventory.item_recipe_input r
                        WHERE r.iri_item_id = i.item_id
                          AND r.iri_is_deleted = false
                          AND r.iri_is_active = true))
 ORDER BY i.item_name_en$d84$::text, 'item_name_en'::text)
       ) v(id, name, descr, dsql, sort_col)
 WHERE NOT EXISTS (SELECT 1 FROM fixed.dropdown_details d
                    WHERE d.dropdown_id = v.id OR upper(d.dropdown_name) = v.name);

INSERT INTO fixed.dropdown_columns
       (dropdown_columns_id, dropdown_columns_dropdown_id, dropdown_columns_no, dropdown_columns_data_type,
        dropdown_columns_name, dropdown_columns_alias, dropdown_columns_width,
        dropdown_columns_visiblity, dropdown_columns_allignment, dropdown_columns_filter,
        dropdown_columns_sql_name, dropdown_columns_created_by)
SELECT v.id, v.dd, v.no, v.dtype, v.name, NULL, v.width, v.visible, v.align, v.filter, v.field, 'system'
  FROM (VALUES
    ('01a2129c-8400-7000-8000-000000000840'::uuid, 84, 0, 'Text'::text, '#'::text, 10.00::numeric, false::boolean, 'Left'::text, false::boolean, 'item_id'::text),
    ('01a2129c-8400-7000-8000-000000000841'::uuid, 84, 1, 'Text',    'Code',    15.00, true,  'Left',  true,  'item_code'),
    ('01a2129c-8400-7000-8000-000000000842'::uuid, 84, 2, 'Text',    'Item',    50.00, true,  'Left',  true,  'item_name_en'),
    ('01a2129c-8400-7000-8000-000000000843'::uuid, 84, 3, 'Text',    'Unit',    15.00, true,  'Left',  false, 'unit_name'),
    ('01a2129c-8400-7000-8000-000000000844'::uuid, 84, 4, 'Numeric', 'Stock',   20.00, true,  'Right', false, 'stock_qty'),
    ('01a2129c-8400-7000-8000-000000000845'::uuid, 84, 5, 'Text',    'Barcode', 10.00, false, 'Left',  true,  'item_default_barcode')
       ) v(id, dd, no, dtype, name, width, visible, align, filter, field)
 WHERE EXISTS (SELECT 1 FROM fixed.dropdown_details d WHERE d.dropdown_id = v.dd AND upper(d.dropdown_name) = 'ITEMS - RECIPE INPUTS')
   AND NOT EXISTS (SELECT 1 FROM fixed.dropdown_columns c
                    WHERE c.dropdown_columns_dropdown_id = v.dd AND c.dropdown_columns_no = v.no)
ON CONFLICT (dropdown_columns_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.dropdown_details', 'dropdown_id'),
              GREATEST((SELECT COALESCE(max(dropdown_id), 1) FROM fixed.dropdown_details),
                       (SELECT last_value FROM fixed.dropdown_details_dropdown_id_seq)));


-- ── 8 · form_field, menu 29 (plan 5.4 item 4) ─────────────────────────────
-- The Visible Settings rows of the item card: field_name = the binding key
-- (the Qt widget's fieldKey). + the 8 new fields in the two sections that hold
-- item_barcode_sticker ('attributes' Desktop, 'Ean table' Web), after the
-- section's last field; - the three retired ticks (Q10, picture 2 point 13).
-- Written exactly as Item_Master_Widget_Config_Menu29.sql writes them (Web:
-- no secondary text, no creator; Desktop: '' and 'system'), so the boot seed
-- and this migration give the same rows whichever runs first.
INSERT INTO fixed.form_field
       (field_section_id, field_name, field_gui_name, field_secondary_text, field_position,
        field_visibility, field_created_by)
SELECT s.section_id, v.field_name, v.gui_name,
       CASE WHEN v.platform = 'Desktop' THEN '' END, v.pos, true,
       CASE WHEN v.platform = 'Desktop' THEN 'system' END
  FROM fixed.form_section s
  JOIN (VALUES
    ('attributes'::text, 'Desktop'::text, 'item_stock_policy'::text, 'Stock policy'::text, 26::integer),
    ('attributes', 'Desktop', 'item_is_pack_of_input', 'A pack of its input', 27),
    ('attributes', 'Desktop', 'item_packing_charge',   'Packing charge',      28),
    ('attributes', 'Desktop', 'item_food_type',        'Food type',           29),
    ('attributes', 'Desktop', 'item_label_note',       'Label note',          30),
    ('attributes', 'Desktop', 'item_is_scrap',         'Scrap',               31),
    ('attributes', 'Desktop', 'item_scrap_rate',       'Scrap rate',          32),
    ('attributes', 'Desktop', 'item_scrap_of_item_id', 'Scrap of',            33),
    ('Ean table',  'Web',     'item_stock_policy',     'Stock policy',        28),
    ('Ean table',  'Web',     'item_is_pack_of_input', 'A pack of its input', 29),
    ('Ean table',  'Web',     'item_packing_charge',   'Packing charge',      30),
    ('Ean table',  'Web',     'item_food_type',        'Food type',           31),
    ('Ean table',  'Web',     'item_label_note',       'Label note',          32),
    ('Ean table',  'Web',     'item_is_scrap',         'Scrap',               33),
    ('Ean table',  'Web',     'item_scrap_rate',       'Scrap rate',          34),
    ('Ean table',  'Web',     'item_scrap_of_item_id', 'Scrap of',            35)
       ) v(section_name, platform, field_name, gui_name, pos)
    ON s.section_menu_id = 29 AND s.section_name = v.section_name AND s.section_platform = v.platform
 WHERE NOT EXISTS (SELECT 1 FROM fixed.form_field f
                    WHERE f.field_section_id = s.section_id AND f.field_name = v.field_name);

DELETE FROM fixed.form_field f
 USING fixed.form_section s
 WHERE f.field_section_id = s.section_id
   AND s.section_menu_id = 29
   AND f.field_name IN ('item_is_kit', 'item_auto_make', 'item_auto_break');


-- ── 9 · table registry rows 923 / 924 (Db_Table_Master.sql carries the same) ─
INSERT INTO public.db_table_master
       (dtm_id, dtm_schema, dtm_table, dtm_parent_id, dtm_name, dtm_kind, dtm_module,
        dtm_col_prefix, dtm_sync_col, dtm_menu_id, dtm_write_mode, dtm_retention_days, dtm_is_active,
        dtm_description)
SELECT v.id, 'inventory', v.tbl, 910, v.name, 'MASTER', 'INVENTORY', v.prefix, v.sync_col,
       (SELECT m.menu_id FROM fixed.menu_master m WHERE m.menu_id = 29), 'EDITABLE', NULL, true, v.descr
  FROM (VALUES
    (923, 'item_recipe_input'::text, 'Item Made From'::text, 'iri_'::text, 'iri_sync_date'::text,
     'A made item''s recipe (item card Made from tab, menu 29): what goes into 1 base unit, per line, first choice and "or" rows; qty per 1, allowed loss %. No UNIQUE (offline).'::text),
    (924, 'item_bulk_godown', 'Item Bulk Godown', 'ibg_', 'ibg_sync_date',
     'An item''s own bulk godown per branch (item card Made from tab, Q8 / Q15); no row = the branch setting inventory.bulk_godown. Deterministic id (item + branch).')
       ) v(id, tbl, name, prefix, sync_col, descr)
 WHERE to_regclass('public.db_table_master') IS NOT NULL
   AND EXISTS (SELECT 1 FROM public.db_table_master WHERE dtm_id = 910)
ON CONFLICT (dtm_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('public.db_table_master', 'dtm_id'),
              GREATEST((SELECT COALESCE(max(dtm_id), 1) FROM public.db_table_master),
                       (SELECT last_value FROM public.db_table_master_dtm_id_seq)));


-- ── 10 · wording rows (notes 120), catalogue 2026-11-29.1 (plan 6.3) ──────
-- {name} values are filled by the server; the filler drops a name it cannot
-- fill. prisma/seed/Error_Messages.json carries the same rows.
INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('ITEM_RECIPE_RIGHT_VIEW', '', 'en', 'Not allowed', 'You have no right to open the item card.', 'Ask the admin.')
    ,('ITEM_RECIPE_INPUT_SELF', '', 'en', 'Input not allowed', 'An item cannot be made from itself.', 'Pick another input.')
    ,('ITEM_RECIPE_INPUT_TWICE', '', 'en', 'Input twice', '{input} is on the list twice.', 'Add the qty on one row instead.')
    ,('ITEM_RECIPE_INPUT_IS_HAMPER', '', 'en', 'One level only', '{input} is itself made from several items.', 'An input may be a pack, never another hamper.')
    ,('ITEM_RECIPE_PACK_INPUT_HAS_RECIPE', '', 'en', 'One level only', '{input} is itself made from something.', 'A pack''s input must be bought, not made.')
    ,('ITEM_RECIPE_USED_AS_PACK_INPUT', '', 'en', 'Already a bulk', '{item} is the input of {pack}.', 'A bulk cannot be made from something.')
    ,('ITEM_RECIPE_PACK_NEEDS_ONE_INPUT', '', 'en', 'One input only', 'A pack has exactly one input (its "or" rows are fine).', 'Untick "A pack of its input", or keep one input row.')
    ,('ITEM_RECIPE_POLICY_NEEDS_RECIPE', '', 'en', 'Needs inputs', '{policy} needs at least one input row.', 'Add the inputs, or choose Normal.')
    ,('ITEM_RECIPE_NO_STOCK_HAS_STOCK', '', 'en', 'Item has stock', '{item} has {qty} in stock at {branch}.', 'Sell or adjust it to 0 first.')
    ,('ITEM_RECIPE_QTY_INVALID', '', 'en', 'Qty missing', 'Each input needs a qty above 0.', 'Type the qty per 1 {unit}.')
    ,('ITEM_RECIPE_LOSS_INVALID', '', 'en', 'Wrong loss', 'Allowed loss must be from 0 to below 100 %.', 'Type it again.')
    ,('ITEM_RECIPE_INPUT_NOT_STOCK', '', 'en', 'Input not allowed', '{input} cannot go into another item.', 'Pick a stock item of this company.')
    ,('ITEM_RECIPE_GST_BELOW_INPUT', '', 'en', 'GST below an input''s', '{item} is at {rate} %, {input} inside is at {inputRate} %. A mixed supply usually takes the highest rate.', 'Check with your auditor; Save again to keep it.')
    ,('ITEM_SCRAP_FIELDS_WITHOUT_TICK', '', 'en', 'Not a scrap item', 'Scrap rate and Scrap of are for items ticked Scrap.', 'Tick Scrap, or clear them.')
    ,('ITEM_BULK_GODOWN_NOT_IN_BRANCH', '', 'en', 'Wrong godown', '{godown} is not a godown of {branch}.', 'Pick one of that branch.')
    ,('ITEM_BULK_GODOWN_TWICE', '', 'en', 'Branch twice', '{branch} has two bulk godown rows.', 'Keep one.')
    ,('APP_SETTING_BULK_GODOWN_INVALID', '', 'en', 'Wrong godown', 'That godown is not in {branch}.', 'Pick one of its godowns.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-11-29.1',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-11-29.1';
