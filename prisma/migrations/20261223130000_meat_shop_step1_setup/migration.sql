-- ═══════════════════════════════════════════════════════════════════════════
--  Meat shop pilot, step 1 "Setup": DB part.                         2026-12-23
--  Folder: prisma/migrations/20261223130000_meat_shop_step1_setup/migration.sql
--  Plan: Shared/Prathap/inventory/meat-shop/plan-meat-shop-step1-setup-2026-12-23.md section 4;
--  the owner's answers: meat-shop-setup-questions-2026-12-23.md.
--  Sorts after 20261223090000_app_theme_template_v83.
--
--  Step 1 only STORES values. Nothing reads them yet (steps 2, 3, 4, 6, 7, 8 do).
--
--  1 · fixed.form_field, menu 29 Desktop, section 'sticker_expiry_scrap': 4 rows, positions
--      9-12 (ids 1394-1397 where free, else the sequence), all VISIBLE:
--      item_count_with_weight "Count with weight", item_count_unit_id "Count unit",
--      item_count_min_kg "Kg per bird from", item_count_max_kg "Kg per bird to".
--      Matched by NAME (menu 29 + Desktop + section name), as 20261201150000 does. A name that
--      already has a Desktop row on menu 29 is left as it is. No existing row is touched, so a
--      site's saved Visible Settings stay. New database: no menu yet, skipped; Form_Field.sql
--      and Item_Master_Widget_Config_Menu29.sql bring the same rows.
--  2 · stock.stock_reason_master: 3 SHARED reasons (srm_company_id NULL), each only where no
--      live shared row has the code: DEAD "Dead birds" OUT {DAMAGE} 62, SPOILED "Meat spoiled"
--      OUT {DAMAGE} remarks required 64, WEIGHT_LOSS "Weight loss" OUT {ADJUST_MINUS} 112.
--      No ledger: they post to the STOCK_SHORTAGE role, as every reason without one.
--      srm_id is left to its default, as for every shared reason (Stock_Reason_Master.sql).
--  3 · public.app_setting_def: 3 settings, module INVENTORY, group "Meat shop", max scope BRANCH:
--      meatshop.shift1_start TEXT 06:00, meatshop.shift2_start TEXT 13:30 (HH:MM, 24-hour, the
--      format of till.day_cutoff), meatshop.kg_per_bird_check TEXT WARN, allowed WARN / REFUSE.
--      No app_setting_value row: every company / branch reads the default until it saves one.
--  4 · fixed.error_message: ITEM_COUNT_UNIT_REQUIRED, ITEM_COUNT_KG_INVALID,
--      APP_SETTING_TIME_INVALID, APP_SETTING_SHIFT_ORDER; catalogue -> 2026-12-23.1
--      (Error_Messages.json carries the same rows and version).
--  5 · last, under a 10 s lock_timeout: inventory.item_master
--        item_count_with_weight boolean NOT NULL DEFAULT false
--        item_count_unit_id     uuid NULL, FK fk_item_count_unit -> inventory.item_unit_master
--                               (unit_id) ON UPDATE CASCADE ON DELETE RESTRICT
--        item_count_min_kg      numeric(9,3) NULL
--        item_count_max_kg      numeric(9,3) NULL
--      + ck_item_count_fields (unit / limits only on a ticked item)
--      + ck_item_count_unit   (a ticked item has a unit)
--      + ck_item_count_kg     (each limit > 0; to > from when both are given).
--      Catalog-only: a constant default, no row rewritten, item_sync_date not touched. Every
--      existing item reads false / NULL / NULL / NULL.
--
--  NOT here: audit screen 25 "Item Master". Its SQL is owned by the server
--  (src/modules/audit-log/audit-screen-sql.constants.ts; syncAuditScreenSqlIfNeeded rewrites the
--  row from it), and no later item column (item_shortage_pct, item_is_scrap ...) was ever added
--  to it. The item History (screen 170, Item Revision) takes the new fields by itself.
--
--  No table, function, trigger, UNIQUE or index. No db_table_master row (item_master,
--  stock_reason_master, app_setting_def exist; their sync columns and triggers cover this).
--  Re-running the file changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 0 · guard ──────────────────────────────────────────────────────────────
DO $chk$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('column inventory.item_master.%s already exists as %s%s, expected %s',
                      w.col, format_type(a.atttypid, a.atttypmod),
                      CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE '' END, w.want) AS x
          FROM (VALUES ('item_count_with_weight'::text, 'boolean NOT NULL'::text),
                       ('item_count_unit_id',           'uuid'),
                       ('item_count_min_kg',            'numeric(9,3)'),
                       ('item_count_max_kg',            'numeric(9,3)')) w(col, want)
          JOIN pg_attribute a
            ON a.attrelid = 'inventory.item_master'::regclass
           AND a.attname = w.col AND NOT a.attisdropped
         WHERE format_type(a.atttypid, a.atttypmod)
               || CASE WHEN a.attnotnull THEN ' NOT NULL' ELSE '' END <> w.want
        UNION ALL
        SELECT format('app_setting_def id %s is the key "%s", expected "%s"', d.asd_id, d.asd_key, w.key)
          FROM (VALUES ('01a21c00-0000-7000-8000-000000230001'::uuid, 'meatshop.shift1_start'::text),
                       ('01a21c00-0000-7000-8000-000000230002',       'meatshop.shift2_start'),
                       ('01a21c00-0000-7000-8000-000000230003',       'meatshop.kg_per_bird_check')) w(id, key)
          JOIN public.app_setting_def d ON d.asd_id = w.id
         WHERE d.asd_key <> w.key
    ) clash;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Meat shop step 1: % . Nothing was changed.', v_clash;
    END IF;
END
$chk$;


-- ── 1 · item card (menu 29 Desktop): the 4 Visible Settings rows ────────────
--    field_name = the Qt widget's fieldKey. Visible: a new row must show without the site
--    saving its Visible Settings again (the three Scrap rows beside them may be hidden on a
--    site; that is the site's own choice and is not copied).
DO $ff$
DECLARE
    v_sec integer;
    r     record;
BEGIN
    SELECT s.section_id INTO v_sec
      FROM fixed.form_section s
     WHERE s.section_menu_id = 29 AND s.section_platform = 'Desktop'
       AND s.section_name = 'sticker_expiry_scrap'
     ORDER BY s.section_id
     LIMIT 1;
    IF v_sec IS NULL THEN
        RAISE NOTICE 'meat shop step 1: menu 29 has no Desktop section "sticker_expiry_scrap" here. Form fields skipped (the seeds carry them).';
        RETURN;
    END IF;

    FOR r IN SELECT * FROM (VALUES (1394, 'item_count_with_weight'::text, 'Count with weight'::text, 9),
                                   (1395, 'item_count_unit_id',           'Count unit',              10),
                                   (1396, 'item_count_min_kg',            'Kg per bird from',        11),
                                   (1397, 'item_count_max_kg',            'Kg per bird to',          12)) v(id, name, gui, pos)
    LOOP
        IF EXISTS (SELECT 1
                     FROM fixed.form_field f
                     JOIN fixed.form_section s ON s.section_id = f.field_section_id
                    WHERE s.section_menu_id = 29 AND s.section_platform = 'Desktop'
                      AND f.field_name = r.name) THEN
            CONTINUE;
        END IF;
        INSERT INTO fixed.form_field
               (field_id, field_section_id, field_name, field_gui_name, field_secondary_text,
                field_position, field_visibility, field_created_by)
        VALUES (CASE WHEN EXISTS (SELECT 1 FROM fixed.form_field x WHERE x.field_id = r.id)
                     THEN nextval(pg_get_serial_sequence('fixed.form_field', 'field_id'))::integer
                     ELSE r.id END,
                v_sec, r.name, r.gui, '', r.pos, true, 'system');
    END LOOP;
END
$ff$;

--    Only ever moves the sequence forward (never behind the table).
SELECT setval(pg_get_serial_sequence('fixed.form_field', 'field_id'), MAX(field_id))
  FROM fixed.form_field
HAVING MAX(field_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.form_field', 'field_id')::regclass), 0);


-- ── 2 · the three shared reasons ────────────────────────────────────────────
--    The NOT EXISTS guard of Stock_Reason_Master.sql (ux_srm_code is partial: no ON CONFLICT).
INSERT INTO stock.stock_reason_master
    (srm_company_id, srm_code, srm_name, srm_direction,
     srm_allowed_txn_types, srm_require_remarks, srm_sort_order, srm_remarks, srm_created_by)
SELECT NULL::uuid, v.code, v.name, 'OUT', v.allowed, v.require_remarks, v.sort_order, v.note, 'system'
  FROM (VALUES
    ('DEAD'::varchar,  'Dead birds'::varchar,  ARRAY['DAMAGE']::text[],       false, 62,
     'Live birds that died in our care: on the road, in the godown or at the shop.'::varchar),
    ('SPOILED',        'Meat spoiled',         ARRAY['DAMAGE']::text[],       true,  64,
     'Cleaned meat thrown away. Remarks say why.'),
    ('WEIGHT_LOSS',    'Weight loss',          ARRAY['ADJUST_MINUS']::text[], false, 112,
     'Kg lost with no bird lost: road, holding or drying.')
  ) AS v(code, name, allowed, require_remarks, sort_order, note)
 WHERE NOT EXISTS (
        SELECT 1
          FROM stock.stock_reason_master e
         WHERE e.srm_company_id IS NULL
           AND e.srm_code       = v.code
           AND e.srm_is_deleted = false);


-- ── 3 · the three settings (Inventory > Meat shop) ──────────────────────────
INSERT INTO public.app_setting_def
    (asd_id, asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values,
     asd_max_scope, asd_label, asd_description, asd_sort_order, asd_is_active, asd_needs_relogin,
     asd_created_by)
VALUES
    ('01a21c00-0000-7000-8000-000000230001', 'meatshop.shift1_start', 'INVENTORY', 'Meat shop', 'TEXT',
     '06:00', NULL, 'BRANCH', 'Shift 1 starts',
     'The morning shift. Entries from this time until shift 2 starts are shift 1. Entries before it, after the business day cut-off, are also shift 1.',
     10, true, false, 'system'),
    ('01a21c00-0000-7000-8000-000000230002', 'meatshop.shift2_start', 'INVENTORY', 'Meat shop', 'TEXT',
     '13:30', NULL, 'BRANCH', 'Shift 2 starts',
     'The shift change. Entries from this time until the business day cut-off are shift 2.',
     20, true, false, 'system'),
    ('01a21c00-0000-7000-8000-000000230003', 'meatshop.kg_per_bird_check', 'INVENTORY', 'Meat shop', 'TEXT',
     'WARN', '["WARN","REFUSE"]'::jsonb, 'BRANCH', 'Kg per bird outside the limits',
     'For items ticked Count with weight. WARN: the entry asks "Save anyway?". REFUSE: the entry is not saved until the birds or the kg are corrected.',
     30, true, false, 'system')
ON CONFLICT (asd_key) DO NOTHING;


-- ── 4 · the four messages ───────────────────────────────────────────────────
INSERT INTO fixed.error_message AS e (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('ITEM_COUNT_UNIT_REQUIRED', '', 'en', 'Count unit missing',
      'Count with weight is ticked but no count unit is picked.',
      'Pick the unit, for example Birds.'),
     ('ITEM_COUNT_KG_INVALID', '', 'en', 'Kg limits not right',
      'Kg per bird: "from" must be above 0 and "to" must be more than "from".',
      'Correct the two figures, or leave both empty.'),
     ('APP_SETTING_TIME_INVALID', '', 'en', 'Time not right',
      '{label} must be a time of day.',
      'Type it like 06:00 AM.'),
     ('APP_SETTING_SHIFT_ORDER', '', 'en', 'Shift times not right',
      'Shift 2 must start after shift 1.',
      'Correct one of the two times.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-12-23.1',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-12-23.1';


-- ── 5 · Count with weight on the item (last, so its lock is held only to the commit) ──
--    ALTER TABLE takes ACCESS EXCLUSIVE on inventory.item_master. A long transaction on an
--    item makes this fail fast instead of queueing every item read behind it; deploy again
--    once it is free.
SET LOCAL lock_timeout = '10s';

ALTER TABLE inventory.item_master
    ADD COLUMN IF NOT EXISTS item_count_with_weight boolean      NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS item_count_unit_id     uuid,
    ADD COLUMN IF NOT EXISTS item_count_min_kg      numeric(9,3),
    ADD COLUMN IF NOT EXISTS item_count_max_kg      numeric(9,3);

DO $con$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'inventory.item_master'::regclass AND conname = 'ck_item_count_fields') THEN
        ALTER TABLE inventory.item_master ADD CONSTRAINT ck_item_count_fields
            CHECK (item_count_with_weight
                   OR (item_count_unit_id IS NULL AND item_count_min_kg IS NULL AND item_count_max_kg IS NULL));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'inventory.item_master'::regclass AND conname = 'ck_item_count_unit') THEN
        ALTER TABLE inventory.item_master ADD CONSTRAINT ck_item_count_unit
            CHECK (NOT item_count_with_weight OR item_count_unit_id IS NOT NULL);
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'inventory.item_master'::regclass AND conname = 'ck_item_count_kg') THEN
        ALTER TABLE inventory.item_master ADD CONSTRAINT ck_item_count_kg
            CHECK ((item_count_min_kg IS NULL OR item_count_min_kg > 0)
               AND (item_count_max_kg IS NULL OR item_count_max_kg > 0)
               AND (item_count_min_kg IS NULL OR item_count_max_kg IS NULL
                    OR item_count_max_kg > item_count_min_kg));
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conrelid = 'inventory.item_master'::regclass AND conname = 'fk_item_count_unit') THEN
        ALTER TABLE inventory.item_master ADD CONSTRAINT fk_item_count_unit
            FOREIGN KEY (item_count_unit_id) REFERENCES inventory.item_unit_master (unit_id)
            ON UPDATE CASCADE ON DELETE RESTRICT;
    END IF;
END
$con$;

COMMENT ON COLUMN inventory.item_master.item_count_with_weight IS
  'Count with weight tick (meat shop step 1): the item is entered by count AND by kg (live birds).';
COMMENT ON COLUMN inventory.item_master.item_count_unit_id IS
  'The unit of the count, for example Birds (item_unit_master.unit_id). Only on a ticked item, and required there.';
COMMENT ON COLUMN inventory.item_master.item_count_min_kg IS
  'Kg per 1 count unit, lower limit. NULL = no check on that side. Only on a ticked item.';
COMMENT ON COLUMN inventory.item_master.item_count_max_kg IS
  'Kg per 1 count unit, upper limit. NULL = no check on that side. Only on a ticked item.';
