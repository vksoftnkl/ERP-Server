-- ════════════════════════════════════════════════════════════════════════════
--  Kit phase 1, Phase B2 (To Pack + Make stickers S-P3), build step 13: DB   2026-12-09
--  Folder: prisma/migrations/20261209100000_kit_p1_b2_to_pack_make_stickers/
--  (share copies: Shared/Prathap/inventory/sql/20261209100000_kit_p1_b2_to_pack_make_stickers.sql
--  and Shared/Prathap/admin/sql/kit-p1-b2-migration.sql, run by
--  run-kit-p1-b2-apply.sh, checked by kit-p1-b2-assert.sql).
--
--  Plan: Shared/Prathap/inventory/kit-repack/plan-kit-phase-1-2026-11-27.md
--  section 14.1 (DB), with 14.2 (API), 15 (rights) and 16 (offline). Binding
--  UI: kit_repack_mockup_7_to_pack.png (To Pack) and mockup 4 point 19 (menu
--  43 F7 Fill short packs). The plan's name 20261201100000 is taken
--  (po_rework_p3_grid_fixes); this one sorts after
--  20261207100000_physical_stock_line_card_widgets. Every id, code and value
--  list below was read back from the live dev DB on 2026-12-09: all of the
--  plan's B2 ids were still free.
--
--   0 · guard: an id or name taken by something else stops the migration.
--   1 · menu 42 "To Pack" under 4 (Stock) at 34.00, verbs {VIEW,PRINT,EXPORT};
--       no user_menus rows (the admin ticks each right, rule 11-20).
--   2 · grid 226 TO PACK - PACKS TO MAKE + 33 columns (12 shown, 21 hidden).
--       Serves To Pack (menu 42) and Stock Conversion's F7 Fill short packs
--       (menu 43: iinput_item_id = the one input, ishelf_godown_id = its To
--       godown, ishow_all 0).
--   3 · grid 224 POPUP - STICKER SOURCE DOCUMENTS: a third branch, the POSTED
--       Makes of the branch (type "Stock Conversion", idoc_type
--       STOCK_CONVERSION); Labels = the made line's Stickers (scvi_stickers)
--       per item + lot made. Swapped only when the live text is the one
--       20261127100100 left (whitespace aside); else left as is (NOTICE).
--   4 · inventory.label_job ck_lbj_src: DOCUMENT types + 'STOCK_CONVERSION'
--       (on the LIST-partitioned parent; the partitions inherit it), and the
--       lbj_src_* / lbjl_src_line_id comments.
--   5 · public.statutory_limits: ck_stl_law + LM, FSSAI; ck_stl_value_type +
--       MM, QTY (live lists read back, values appended); 6 shipped-pack rows
--       (company NULL): FSSAI_DATE_DDMMYY_MAX_DAYS, LM_UNIT_PRICE_SMALL_MAX,
--       LM_NETQTY_MIN_HEIGHT x 4 (UPTO_100 / UPTO_500 / UPTO_2500 /
--       ABOVE_2500). Law readings: WARN / INFO, "auditor to confirm".
--   6 · wording (notes 120): STICKER_DOC_TYPE_INVALID and
--       STICKER_DOC_NOT_POSTED lines reworded; new STICKER_DOC_TYPE_INVALID
--       rule=BREAK, STICKER_DOC_ASK rule=MAKE, STICKER_DOC_PRINTED rule=MAKE,
--       PUR_PRICE_KEPT_NEWER rule=MAKE, STICKER_PACK_FIELD_MISSING,
--       STICKER_NETQTY_TOO_SMALL; catalogue 2026-12-05.3 -> 2026-12-09.1
--       (1257 -> 1263 rows).
--
--  No table, no column, no index, no function, no trigger: no
--  Db_Table_Master row, no ensure_acc_year_partitions change, no ui_tables
--  (14.1 item 7). Seed files carrying the same rows (they change with this
--  migration, by run-kit-p1-b2-apply.sh, never before it): Menu_Master.sql,
--  Grid_Details.sql, Grid_Columns.sql, Error_Messages.json (version
--  2026-12-09.1). The statutory rows have no seed file: this migration is
--  their copy, as 20261008110000 did for CASH_PAYMENT_LIMIT_40A3. Prisma:
--  comments only in inventory/labelJob.prisma and public/statutoryLimits.prisma
--  (Prisma holds no CHECK).
--  Grid SQL holds no comment marker; its tokens are always sent and compared
--  as text, never cast; no timestamp leaves the grids. Re-runnable: applied
--  twice in one transaction the second run changes nothing.
-- ════════════════════════════════════════════════════════════════════════════


-- ── 0 · guard: ids and names must be free or already ours ─────────────────
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('menu %s is "%s" (parent %s)', m.menu_id, m.menu_name, m.menu_parent) AS x
          FROM fixed.menu_master m
         WHERE (m.menu_id = 42 AND (m.menu_name, m.menu_parent) IS DISTINCT FROM ('To Pack'::text, 4::bigint))
            OR (m.menu_id <> 42 AND m.menu_parent = 4 AND m.menu_name = 'To Pack')
        UNION ALL
        SELECT format('grid %s is "%s"', g.grid_id, g.grid_name)
          FROM fixed.grid_details g
         WHERE (g.grid_id = 226 OR upper(g.grid_name) = 'TO PACK - PACKS TO MAKE')
           AND (g.grid_id, upper(g.grid_name)) IS DISTINCT FROM (226::bigint, 'TO PACK - PACKS TO MAKE'::text)
        UNION ALL
        SELECT format('grid column %s (grid %s no %s)', c.grid_column_id, c.grid_id, c.grid_column_number)
          FROM fixed.grid_columns c
         WHERE c.grid_column_id::text LIKE '01a2129c-2260-7000-8000-%'
           AND (c.grid_id, c.grid_column_number) IS DISTINCT FROM (226::bigint, right(c.grid_column_id::text, 3)::int)
        UNION ALL
        SELECT format('grid 226 column %s is %s (%s)', c.grid_column_number, c.grid_column_id, c.grid_column_sql_field_name)
          FROM fixed.grid_columns c
         WHERE c.grid_id = 226
           AND c.grid_column_is_deleted = false
           AND c.grid_column_id::text NOT LIKE '01a2129c-2260-7000-8000-%'
        UNION ALL
        SELECT format('statutory row %s (%s / %s, %s)', s.stl_code, s.stl_law, s.stl_value_type, s.stl_applies_to)
          FROM public.statutory_limits s
          JOIN (VALUES ('FSSAI_DATE_DDMMYY_MAX_DAYS'::text, 'FSSAI'::text, 'DAYS'::text),
                       ('LM_UNIT_PRICE_SMALL_MAX', 'LM', 'QTY'),
                       ('LM_NETQTY_MIN_HEIGHT', 'LM', 'MM')) v(code, law, vtype)
            ON v.code = s.stl_code
         WHERE s.stl_company_id IS NULL
           AND s.stl_is_deleted = false
           AND (s.stl_law::text, s.stl_value_type::text) IS DISTINCT FROM (v.law, v.vtype)
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Kit phase 1 B2: ids or names already taken: %. Pick free ones here, in the seed files and in the server / Qt code.', v_clash;
    END IF;
END $$;


-- ── 1 · menu 42 To Pack (plan 14.1 item 1, rights section 15) ─────────────
-- Under 4 (Stock), after Stock Conversion (32.00), before Godown Transfer
-- (40.00). VIEW opens it and runs grid 226, PRINT prints the list, EXPORT the
-- Excel CSV; "Repack selected" opens menu 43 and is judged there (Create on
-- 43). No user_menus rows: the admin ticks each right (rule 11-20). On a
-- fresh database the menu tree is a seed: Menu_Master.sql carries the row.
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_alias, menu_visiblity, menu_position, menu_is_active,
        menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 42, 4, 'To Pack', NULL, true, 34.00, true, false,
       '{VIEW,PRINT,EXPORT}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 4)
   AND NOT EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 42);

-- A menu 42 the boot seed put in first carries the default verbs: set ours.
UPDATE fixed.menu_master
   SET menu_verbs = '{VIEW,PRINT,EXPORT}'
 WHERE menu_id = 42
   AND menu_verbs = '{VIEW,CREATE,EDIT,DELETE,PRINT,EXPORT}';

-- The sequence never hands out a pinned id: GREATEST, so a box whose sequence
-- already ran past it is not wound back.
SELECT setval('fixed.menu_master_menu_id_seq',
              GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master),
                       (SELECT last_value FROM fixed.menu_master_menu_id_seq)));


-- ── 2 · grid 226 TO PACK - PACKS TO MAKE (plan 14.1 item 2) ───────────────
-- One row per live, active item ticked "A pack of its input" (not "No stock
-- of its own") with a live recipe row: its first choice, or, when
-- iinput_item_id is sent, the row that names that input. Shelf levels follow
-- the item card's Made from tab (item-recipe.gateway shelfLevels); the input
-- godown follows the Stock Conversion worker (Q15 / Q18: own row, else the
-- branch's Bulk godown setting through fn_app_settings_effective, else the
-- shelf godown); input stock leaves out lots expired before today (B1 U1).
-- Sorted by the hidden sort_key (input, bigger packs first); the input's
-- name, godown, available and note show on its first row only (picture 7).
INSERT INTO fixed.grid_details
       (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type,
        grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
(226, 'TO PACK - PACKS TO MAKE',
 'To Pack (menu 42), and Stock Conversion (menu 43) F7 Fill short packs: one row per live item ticked A pack of its input (not No stock of its own) with a live Made from row: its first choice, or the row naming iinput_item_id when sent. Tokens (send every one; compared as text): icompany_id, ibranch_id, ishelf_godown_id ('''' = the branch''s default godown; menu 43 sends its To godown), igroup_id ('''' = all; else the group and its sub-groups), iinput_item_id ('''' = all; menu 43 F7 sends the one input), ishow_all (1 = every pack; else only short packs, On shelf below Shelf min). Shelf min / Fill up to = the pack''s reorder row at this branch in its base unit, the shelf godown''s row else the branch''s (as the item card); Fill up to = Max, else Min. On shelf = SALEABLE stock in the shelf godown. Short = Shelf min - On shelf; Suggested = Fill up to - On shelf, never below 0 (0 with no reorder row); Input needed = Suggested x qty per 1. Input godown (Q18) = the input''s own bulk godown row at this branch, else the branch''s Bulk godown setting, else the shelf godown; Input available = its SALEABLE stock there, lots expired before today left out. Input, godown, available and Note show on the input''s first row only (sorted: input, then bigger packs first); Note = no input: order X (NONE) or the input is enough for N packs / short by Q (PART). Hidden: input_name, item_id (the pack), base_uom_id, pack_code, input_item_id, iri_line_no, iri_choice_no, qty_per_1, input_needed, input_available, input_needed_total, input_unit_name, input_godown_name, input_godown_id, input_godown_rule (OWN_ROW / BULK_GODOWN / TO_GODOWN), can_make, note_code (NONE / PART / ''''), is_short (1 / 0), input_row_no, input_pack_count, sort_key.',
 'sort_key', 'Ascending', 'Desktop', true, false, 'system',
$g226$WITH scope AS (
    SELECT c.comp_id AS company_id,
           b.br_id AS branch_id,
           COALESCE(g.gdl_id, CASE WHEN 'ishelf_godown_id' = '' THEN b.br_default_godown_id END) AS shelf_id,
           (now() AT TIME ZONE 'Asia/Kolkata')::date AS today
      FROM public.companys c
      JOIN public.branch_master b
        ON b.br_comp_id = c.comp_id
       AND b.br_id::text = 'ibranch_id'
      LEFT JOIN inventory.godown_locations g
        ON g.gdl_id::text = 'ishelf_godown_id'
       AND g.gdl_branch_id = b.br_id
     WHERE c.comp_id::text = 'icompany_id'
),
packs AS (
    SELECT p.item_id AS pack_id,
           p.item_name_en AS pack_name,
           COALESCE(p.item_code, '') AS pack_code,
           p.item_base_unit_id AS pack_unit_id,
           r.iri_input_item_id AS input_id,
           r.iri_line_no,
           r.iri_choice_no,
           r.iri_qty AS qty_per_1
      FROM inventory.item_master p
      CROSS JOIN LATERAL (
            SELECT x.iri_input_item_id,
                   x.iri_line_no,
                   x.iri_choice_no,
                   x.iri_qty
              FROM inventory.item_recipe_input x
             WHERE x.iri_item_id = p.item_id
               AND x.iri_is_deleted = false
               AND x.iri_is_active = true
             ORDER BY (x.iri_input_item_id::text = 'iinput_item_id') DESC, x.iri_line_no, x.iri_choice_no
             LIMIT 1) r
     WHERE p.item_is_pack_of_input = true
       AND p.item_is_deleted = false
       AND p.item_is_active = true
       AND p.item_stock_policy <> 'NO_STOCK'
       AND (p.item_company_id IS NULL OR p.item_company_id::text = 'icompany_id')
       AND ('iinput_item_id' = '' OR r.iri_input_item_id::text = 'iinput_item_id')
       AND (   'igroup_id' = ''
            OR p.item_group_id IN (WITH RECURSIVE gt AS (
                                        SELECT g.itg_id
                                          FROM inventory.item_group_master g
                                         WHERE g.itg_id::text = 'igroup_id'
                                        UNION
                                        SELECT c.itg_id
                                          FROM inventory.item_group_master c
                                          JOIN gt ON c.itg_parent_id = gt.itg_id)
                                   SELECT gt.itg_id FROM gt))
),
levels AS (
    SELECT DISTINCT ON (ir.ir_item_id)
           ir.ir_item_id AS pack_id,
           ir.ir_min_level AS min_level,
           ir.ir_max_level AS max_level
      FROM scope s
      JOIN inventory.item_reorders ir
        ON ir.ir_branch_id = s.branch_id
       AND (ir.ir_godown_id IS NULL OR ir.ir_godown_id = s.shelf_id)
      JOIN inventory.item_unit_conversion c
        ON c.iuc_id = ir.ir_uc_unit_id
       AND c.iuc_is_base_unit = true
       AND c.iuc_is_deleted = false
     WHERE ir.ir_is_deleted = false
       AND ir.ir_item_id IN (SELECT k.pack_id FROM packs k)
     ORDER BY ir.ir_item_id, (ir.ir_godown_id IS NULL), ir.ir_modified_on DESC
),
shelf AS (
    SELECT b.sbl_item_id AS pack_id,
           SUM(b.sbl_on_hand_qty) AS qty
      FROM scope s
      JOIN stock.stock_balance b
        ON b.sbl_company_id = s.company_id
       AND b.sbl_branch_id = s.branch_id
       AND b.sbl_godown_id = s.shelf_id
     WHERE b.sbl_is_deleted = false
       AND b.sbl_bucket = 'SALEABLE'
       AND b.sbl_item_id IN (SELECT k.pack_id FROM packs k)
     GROUP BY b.sbl_item_id
),
bulk AS (
    SELECT g.gdl_id AS godown_id
      FROM scope s
      CROSS JOIN LATERAL public.fn_app_settings_effective(s.company_id, s.branch_id, NULL::uuid, NULL::uuid) e
      JOIN inventory.godown_locations g
        ON g.gdl_id::text = lower(btrim(e.out_effective_value))
       AND g.gdl_branch_id = s.branch_id
       AND g.gdl_is_deleted = false
       AND g.gdl_is_active = true
     WHERE e.out_asd_key = 'inventory.bulk_godown'
),
inputs AS (
    SELECT i.input_id,
           COALESCE(o.godown_id, (SELECT bk.godown_id FROM bulk bk LIMIT 1), (SELECT s.shelf_id FROM scope s)) AS godown_id,
           CASE WHEN o.godown_id IS NOT NULL THEN 'OWN_ROW'
                WHEN EXISTS (SELECT 1 FROM bulk) THEN 'BULK_GODOWN'
                ELSE 'TO_GODOWN' END AS godown_rule
      FROM (SELECT DISTINCT k.input_id FROM packs k) i
      LEFT JOIN LATERAL (
            SELECT ib.ibg_godown_id AS godown_id
              FROM scope s
              JOIN inventory.item_bulk_godown ib
                ON ib.ibg_branch_id = s.branch_id
              JOIN inventory.godown_locations g
                ON g.gdl_id = ib.ibg_godown_id
               AND g.gdl_branch_id = ib.ibg_branch_id
               AND g.gdl_is_deleted = false
               AND g.gdl_is_active = true
             WHERE ib.ibg_item_id = i.input_id
               AND ib.ibg_is_deleted = false
             ORDER BY ib.ibg_modified_on DESC
             LIMIT 1) o ON true
),
avail AS (
    SELECT n.input_id,
           SUM(b.sbl_on_hand_qty) AS qty
      FROM inputs n
      CROSS JOIN scope s
      JOIN stock.stock_balance b
        ON b.sbl_company_id = s.company_id
       AND b.sbl_branch_id = s.branch_id
       AND b.sbl_godown_id = n.godown_id
       AND b.sbl_item_id = n.input_id
     WHERE b.sbl_is_deleted = false
       AND b.sbl_bucket = 'SALEABLE'
       AND NOT EXISTS (SELECT 1
                         FROM stock.stock_lot l
                        WHERE l.slt_id = b.sbl_lot_id
                          AND l.slt_expiry_date < s.today)
     GROUP BY n.input_id
),
calc AS (
    SELECT k.pack_id,
           k.pack_name,
           k.pack_code,
           k.input_id,
           k.iri_line_no,
           k.iri_choice_no,
           k.qty_per_1,
           COALESCE(im.item_name_en, '') AS input_name,
           COALESCE(pu.unit_name, '') AS unit_name,
           COALESCE(iu.unit_name, '') AS input_unit_name,
           COALESCE(iu.unit_decimal_count, 3) AS input_decimals,
           bu.iuc_id AS base_uom_id,
           COALESCE(sh.qty, 0) AS on_shelf,
           lv.min_level AS shelf_min,
           CASE WHEN lv.pack_id IS NULL THEN NULL
                WHEN lv.max_level > 0 THEN lv.max_level
                ELSE lv.min_level END AS fill_up_to,
           CASE WHEN lv.pack_id IS NOT NULL AND COALESCE(sh.qty, 0) < lv.min_level
                THEN lv.min_level - COALESCE(sh.qty, 0) END AS short_qty,
           CASE WHEN lv.pack_id IS NULL THEN 0
                ELSE GREATEST((CASE WHEN lv.max_level > 0 THEN lv.max_level ELSE lv.min_level END) - COALESCE(sh.qty, 0), 0)
           END AS suggested_qty,
           n.godown_id AS input_godown_id,
           n.godown_rule AS input_godown_rule,
           COALESCE(gd.gdl_name, '') AS input_godown_name,
           COALESCE(av.qty, 0) AS input_available
      FROM packs k
      LEFT JOIN levels lv ON lv.pack_id = k.pack_id
      LEFT JOIN shelf sh ON sh.pack_id = k.pack_id
      LEFT JOIN inputs n ON n.input_id = k.input_id
      LEFT JOIN avail av ON av.input_id = k.input_id
      LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = n.godown_id
      LEFT JOIN inventory.item_master im ON im.item_id = k.input_id
      LEFT JOIN inventory.item_unit_master pu ON pu.unit_id = k.pack_unit_id
      LEFT JOIN inventory.item_unit_master iu ON iu.unit_id = im.item_base_unit_id
      LEFT JOIN inventory.item_unit_conversion bu
             ON bu.iuc_item_id = k.pack_id
            AND bu.iuc_is_base_unit = true
            AND bu.iuc_is_active = true
            AND bu.iuc_is_deleted = false
),
shown AS (
    SELECT c.*,
           round(c.suggested_qty * c.qty_per_1, 6) AS input_needed
      FROM calc c
     WHERE 'ishow_all' = '1'
        OR c.short_qty IS NOT NULL
),
fin AS (
    SELECT w.*,
           SUM(w.input_needed) OVER (PARTITION BY w.input_id) AS input_needed_total,
           count(*) OVER (PARTITION BY w.input_id) AS input_pack_count,
           count(*) FILTER (WHERE w.input_needed > 0) OVER (PARTITION BY w.input_id) AS input_needing_count,
           max(CASE WHEN w.input_needed > 0 AND w.input_available > 0 THEN floor(w.input_available / w.qty_per_1) END)
               OVER (PARTITION BY w.input_id) AS needing_can_make,
           row_number() OVER (PARTITION BY w.input_id ORDER BY w.qty_per_1 DESC, w.pack_name, w.pack_id) AS input_row_no,
           row_number() OVER (ORDER BY w.input_name, w.input_id, w.qty_per_1 DESC, w.pack_name, w.pack_id) AS sort_key,
           CASE WHEN w.input_available > 0 THEN floor(w.input_available / w.qty_per_1) ELSE 0 END AS can_make
      FROM shown w
)
SELECT CASE WHEN f.input_row_no = 1 THEN f.input_name ELSE '' END AS input_text,
       f.pack_name,
       f.unit_name,
       f.on_shelf,
       f.shelf_min,
       f.fill_up_to,
       f.short_qty,
       f.suggested_qty,
       round(f.input_needed, f.input_decimals)::text
           || CASE WHEN f.input_unit_name = '' THEN '' ELSE ' ' || f.input_unit_name END AS input_needed_text,
       CASE WHEN f.input_row_no = 1 THEN f.input_godown_name ELSE '' END AS input_godown_text,
       CASE WHEN f.input_row_no > 1 THEN ''
            ELSE round(f.input_available, f.input_decimals)::text
                 || CASE WHEN f.input_unit_name = '' THEN '' ELSE ' ' || f.input_unit_name END
       END AS input_available_text,
       CASE WHEN f.input_row_no > 1 THEN ''
            WHEN f.input_needed_total <= 0 THEN ''
            WHEN f.input_available <= 0 THEN 'no input: order ' || f.input_name
            WHEN f.input_available >= f.input_needed_total THEN ''
            WHEN f.input_needing_count = 1 THEN 'the input is enough for ' || COALESCE(f.needing_can_make, 0)::text || ' packs'
            ELSE 'the input is short by ' || round(f.input_needed_total - f.input_available, f.input_decimals)::text
                 || CASE WHEN f.input_unit_name = '' THEN '' ELSE ' ' || f.input_unit_name END
       END AS note_text,
       f.input_name,
       f.pack_id AS item_id,
       f.base_uom_id,
       f.pack_code,
       f.input_id AS input_item_id,
       f.iri_line_no,
       f.iri_choice_no,
       f.qty_per_1,
       f.input_needed,
       f.input_available,
       f.input_needed_total,
       f.input_unit_name,
       f.input_godown_name,
       f.input_godown_id,
       f.input_godown_rule,
       f.can_make,
       CASE WHEN f.input_needed_total <= 0 THEN ''
            WHEN f.input_available <= 0 THEN 'NONE'
            WHEN f.input_available < f.input_needed_total THEN 'PART'
            ELSE '' END AS note_code,
       CASE WHEN f.short_qty IS NULL THEN 0 ELSE 1 END AS is_short,
       f.input_row_no,
       f.input_pack_count,
       f.sort_key
  FROM fin f
 ORDER BY f.sort_key
$g226$)
ON CONFLICT (grid_id) DO NOTHING;

INSERT INTO fixed.grid_columns
       (grid_column_id, grid_id, grid_column_number, grid_column_name, grid_column_sql_field_name,
        grid_column_data_type, grid_column_width, grid_column_position, grid_column_alignment,
        grid_column_visibility, grid_column_filter, grid_column_group, grid_column_total,
        grid_column_notes, grid_column_is_deleted, grid_column_created_by)
SELECT v.id, v.grid, v.no, v.name, v.fld, v.typ, v.width, v.no, v.align, v.visible, v.filter,
       false, false, v.fld, false, 'system'
  FROM (VALUES
    ('01a2129c-2260-7000-8000-000000226001'::uuid, 226::bigint, 1::integer, 'Input'::text, 'input_text'::text, 'Text'::text, 14.00::numeric, 'Left'::text, true::boolean, true::boolean, 'TO PACK - PACKS TO MAKE'::text)
   ,('01a2129c-2260-7000-8000-000000226002', 226,  2, 'Pack item'           , 'pack_name'             , 'Text'  , 16.00, 'Left'  , true , true , 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226003', 226,  3, 'Unit'                , 'unit_name'             , 'Text'  ,  5.00, 'Left'  , true , false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226004', 226,  4, 'On shelf'            , 'on_shelf'              , 'Number',  6.00, 'Right' , true , false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226005', 226,  5, 'Shelf min'           , 'shelf_min'             , 'Number',  6.00, 'Right' , true , false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226006', 226,  6, 'Fill up to'          , 'fill_up_to'            , 'Number',  6.00, 'Right' , true , false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226007', 226,  7, 'Short'               , 'short_qty'             , 'Number',  5.00, 'Right' , true , false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226008', 226,  8, 'Suggested'           , 'suggested_qty'         , 'Number',  7.00, 'Right' , true , false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226009', 226,  9, 'Input needed'        , 'input_needed_text'     , 'Text'  ,  8.00, 'Right' , true , false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226010', 226, 10, 'Input godown'        , 'input_godown_text'     , 'Text'  ,  9.00, 'Left'  , true , false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226011', 226, 11, 'Input available'     , 'input_available_text'  , 'Text'  ,  8.00, 'Right' , true , false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226012', 226, 12, 'Note'                , 'note_text'             , 'Text'  , 10.00, 'Left'  , true , false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226013', 226, 13, 'Input name'          , 'input_name'            , 'Text'  ,  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226014', 226, 14, 'Item id'             , 'item_id'               , 'Text'  ,  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226015', 226, 15, 'Base unit id'        , 'base_uom_id'           , 'Text'  ,  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226016', 226, 16, 'Pack code'           , 'pack_code'             , 'Text'  ,  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226017', 226, 17, 'Input item id'       , 'input_item_id'         , 'Text'  ,  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226018', 226, 18, 'Line no'             , 'iri_line_no'           , 'Number',  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226019', 226, 19, 'Choice no'           , 'iri_choice_no'         , 'Number',  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226020', 226, 20, 'Qty per 1'           , 'qty_per_1'             , 'Number',  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226021', 226, 21, 'Input needed qty'    , 'input_needed'          , 'Number',  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226022', 226, 22, 'Input available qty' , 'input_available'       , 'Number',  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226023', 226, 23, 'Input needed total'  , 'input_needed_total'    , 'Number',  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226024', 226, 24, 'Input unit'          , 'input_unit_name'       , 'Text'  ,  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226025', 226, 25, 'Input godown name'   , 'input_godown_name'     , 'Text'  ,  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226026', 226, 26, 'Input godown id'     , 'input_godown_id'       , 'Text'  ,  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226027', 226, 27, 'Input godown rule'   , 'input_godown_rule'     , 'Text'  ,  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226028', 226, 28, 'Can make'            , 'can_make'              , 'Number',  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226029', 226, 29, 'Note code'           , 'note_code'             , 'Text'  ,  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226030', 226, 30, 'Is short'            , 'is_short'              , 'Number',  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226031', 226, 31, 'Input row no'        , 'input_row_no'          , 'Number',  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226032', 226, 32, 'Input pack count'    , 'input_pack_count'      , 'Number',  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
   ,('01a2129c-2260-7000-8000-000000226033', 226, 33, 'Sort key'            , 'sort_key'              , 'Number',  0.00, 'Left'  , false, false, 'TO PACK - PACKS TO MAKE')
       ) v(id, grid, no, name, fld, typ, width, align, visible, filter, grid_name)
 WHERE EXISTS (SELECT 1 FROM fixed.grid_details d
                WHERE d.grid_id = v.grid AND d.grid_name = v.grid_name)
   AND NOT EXISTS (SELECT 1 FROM fixed.grid_columns e
                    WHERE e.grid_id = v.grid AND e.grid_column_number = v.no AND e.grid_column_is_deleted = false)
ON CONFLICT (grid_column_id) DO NOTHING;

SELECT setval(pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
              GREATEST((SELECT COALESCE(max(grid_id), 1) FROM fixed.grid_details),
                       (SELECT last_value FROM fixed.grid_details_grid_id_seq)));


-- ── 3 · grid 224: the posted Makes as a third source (plan 14.1 item 4) ───
-- docs gains the POSTED Makes of the branch (no supplier: a supplier filter
-- leaves them out; source_kind NULL); lines gains their made lines (factor 1,
-- no purchase allocation); need gains, per item + lot made, the line's
-- Stickers (scvi_stickers > 0, lot set; with isticker_only, items ticked
-- Sticker). printed already joins label_job on lbj_src_doc_type = the doc's
-- type, so a Make's PRINT jobs (STOCK_CONVERSION) count with no change.
-- Columns unchanged. A text edited since 20261127100100 is left as is.
DO $mig$
DECLARE
    v_old_sql  constant text := $old$WITH docs AS (
    SELECT 'PURCHASE_BILL'::text AS doc_type,
           p.pi_id AS doc_id,
           p.pi_acc_year AS acc_year,
           p.pi_refno AS refno,
           p.pi_doc_date AS doc_date,
           p.pi_supplier_id AS supplier_id,
           p.pi_source_kind::text AS source_kind
      FROM purchase.pur_invoice p
     WHERE p.pi_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND p.pi_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND p.pi_is_deleted = false
       AND p.pi_status = 'POSTED'
       AND 'idoc_type' IN ('', 'PURCHASE_BILL')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(p.pi_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(p.pi_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND ('isupplier_id' = '' OR p.pi_supplier_id::text = 'isupplier_id')
       AND ('idoc_text' = '' OR p.pi_refno ILIKE '%' || 'idoc_text' || '%')
    UNION ALL
    SELECT 'SHORTAGE_RECEIPT'::text,
           r.psr_id,
           r.psr_acc_year,
           r.psr_refno,
           r.psr_doc_date,
           r.psr_supplier_id,
           NULL::text
      FROM purchase.pur_shortage_receipt r
     WHERE r.psr_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND r.psr_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND r.psr_is_deleted = false
       AND r.psr_status = 'POSTED'
       AND 'idoc_type' IN ('', 'SHORTAGE_RECEIPT')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(r.psr_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(r.psr_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND ('isupplier_id' = '' OR r.psr_supplier_id::text = 'isupplier_id')
       AND ('idoc_text' = '' OR r.psr_refno ILIKE '%' || 'idoc_text' || '%')
),
lines AS (
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           l.pii_item_id AS item_id,
           COALESCE(NULLIF(l.pii_to_base_factor, 0), 1) AS factor,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN 'GRN' ELSE 'PURCHASE_BILL' END AS alloc_type,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id ELSE l.pii_id END AS alloc_line_id,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year ELSE l.pii_acc_year END AS alloc_year,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id END AS grn_line_id,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year END AS grn_year
      FROM docs d
      JOIN purchase.pur_invoice_item l
        ON l.pii_pi_id = d.doc_id
       AND l.pii_acc_year = d.acc_year
       AND l.pii_is_deleted = false
     WHERE d.doc_type = 'PURCHASE_BILL'
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           l.psri_item_id,
           COALESCE(NULLIF(l.psri_to_base_factor, 0), 1),
           'SHORTAGE_RECEIPT'::text,
           l.psri_id,
           l.psri_acc_year,
           NULL::uuid,
           NULL::character(9)
      FROM docs d
      JOIN purchase.pur_shortage_receipt_item l
        ON l.psri_psr_id = d.doc_id
       AND l.psri_acc_year = d.acc_year
       AND l.psri_is_deleted = false
     WHERE d.doc_type = 'SHORTAGE_RECEIPT'
),
items AS (
    SELECT i.item_id,
           i.item_barcode_sticker AS ticked,
           COALESCE(u.factor, 1) AS def_factor,
           COALESCE(u.decimals, 0) AS def_decimals
      FROM (SELECT DISTINCT item_id FROM lines) x
      JOIN inventory.item_master i ON i.item_id = x.item_id
      LEFT JOIN LATERAL (
            SELECT COALESCE(NULLIF(c.iuc_to_base_factor, 0), 1) AS factor,
                   COALESCE(m.unit_decimal_count, 0) AS decimals
              FROM inventory.item_unit_conversion c
              LEFT JOIN inventory.item_unit_master m ON m.unit_id = c.iuc_unit_id
             WHERE c.iuc_item_id = i.item_id
               AND c.iuc_is_deleted = false
             ORDER BY c.iuc_is_default_unit DESC, c.iuc_is_base_unit DESC, c.iuc_unit_slno
             LIMIT 1) u ON true
),
alloc AS (
    SELECT ln.doc_type,
           ln.doc_id,
           ln.acc_year,
           ln.item_id,
           a.pia_lot_id AS lot_id,
           SUM((a.pia_qty + a.pia_free_qty) * ln.factor) AS base_qty
      FROM lines ln
      JOIN purchase.pur_item_alloc a
        ON a.pia_doc_type = ln.alloc_type
       AND a.pia_line_id = ln.alloc_line_id
       AND a.pia_acc_year = ln.alloc_year
       AND a.pia_is_deleted = false
     WHERE a.pia_bucket = 'SALEABLE'
       AND a.pia_lot_id IS NOT NULL
     GROUP BY ln.doc_type, ln.doc_id, ln.acc_year, ln.item_id, a.pia_lot_id
),
need AS (
    SELECT a.doc_type,
           a.doc_id,
           a.acc_year,
           a.item_id,
           a.lot_id,
           CASE WHEN a.base_qty <= 0 THEN 0
                WHEN it.def_decimals > 0 THEN 1
                ELSE GREATEST(1, floor(round(a.base_qty / it.def_factor, 6)))
           END AS needed
      FROM alloc a
      JOIN items it ON it.item_id = a.item_id
     WHERE 'isticker_only' = '0' OR it.ticked
),
printed AS (
    SELECT k.doc_id,
           k.acc_year,
           l.lbjl_item_id AS item_id,
           l.lbjl_lot_id AS lot_id,
           SUM(l.lbjl_labels) AS labels
      FROM (SELECT DISTINCT doc_type, doc_id, acc_year FROM need) k
      JOIN inventory.label_job j
        ON j.lbj_src_doc_id = k.doc_id
       AND j.lbj_src_acc_year = k.acc_year
       AND j.lbj_src_doc_type = k.doc_type
       AND j.lbj_src_doc_id IS NOT NULL
      JOIN inventory.label_job_line l
        ON l.lbjl_job_id = j.lbj_id
       AND l.lbjl_acc_year = j.lbj_acc_year
     WHERE j.lbj_kind = 'PRINT'
       AND j.lbj_status <> 'FAILED'
       AND l.lbjl_reprint_of_line_id IS NULL
     GROUP BY k.doc_id, k.acc_year, l.lbjl_item_id, l.lbjl_lot_id
),
carried_from AS (
    SELECT DISTINCT ln.doc_id,
           ln.acc_year,
           ln.item_id,
           x.pi_id AS from_id,
           x.pi_acc_year AS from_year
      FROM lines ln
      JOIN purchase.pur_invoice_item xl
        ON xl.pii_src_doc_type = 'GRN'
       AND xl.pii_src_item_id = ln.grn_line_id
       AND xl.pii_src_doc_year = ln.grn_year
       AND xl.pii_src_item_id IS NOT NULL
       AND xl.pii_is_deleted = false
       AND xl.pii_item_id = ln.item_id
      JOIN purchase.pur_invoice x
        ON x.pi_id = xl.pii_pi_id
       AND x.pi_acc_year = xl.pii_acc_year
       AND x.pi_status = 'CANCELLED'
     WHERE ln.grn_line_id IS NOT NULL
       AND x.pi_id <> ln.doc_id
),
carried AS (
    SELECT cf.doc_id,
           cf.acc_year,
           l.lbjl_item_id AS item_id,
           l.lbjl_lot_id AS lot_id,
           SUM(l.lbjl_labels) AS labels
      FROM carried_from cf
      JOIN inventory.label_job j
        ON j.lbj_src_doc_id = cf.from_id
       AND j.lbj_src_acc_year = cf.from_year
       AND j.lbj_src_doc_type = 'PURCHASE_BILL'
       AND j.lbj_src_doc_id IS NOT NULL
      JOIN inventory.label_job_line l
        ON l.lbjl_job_id = j.lbj_id
       AND l.lbjl_acc_year = j.lbj_acc_year
       AND l.lbjl_item_id = cf.item_id
     WHERE j.lbj_kind = 'PRINT'
       AND j.lbj_status <> 'FAILED'
       AND l.lbjl_reprint_of_line_id IS NULL
     GROUP BY cf.doc_id, cf.acc_year, l.lbjl_item_id, l.lbjl_lot_id
),
per_doc AS (
    SELECT n.doc_id,
           n.acc_year,
           SUM(n.needed) AS needed,
           SUM(LEAST(n.needed, COALESCE(p.labels, 0) + COALESCE(c.labels, 0))) AS printed,
           SUM(COALESCE(p.labels, 0) + COALESCE(c.labels, 0)) AS done_all,
           bool_and(COALESCE(p.labels, 0) + COALESCE(c.labels, 0) >= n.needed) AS all_done
      FROM need n
      LEFT JOIN printed p
        ON p.doc_id = n.doc_id
       AND p.acc_year = n.acc_year
       AND p.item_id = n.item_id
       AND p.lot_id = n.lot_id
      LEFT JOIN carried c
        ON c.doc_id = n.doc_id
       AND c.acc_year = n.acc_year
       AND c.item_id = n.item_id
       AND c.lot_id = n.lot_id
     GROUP BY n.doc_id, n.acc_year
),
line_counts AS (
    SELECT ln.doc_id,
           ln.acc_year,
           count(*) AS lines_all,
           count(*) FILTER (WHERE it.ticked) AS lines_ticked
      FROM lines ln
      JOIN items it ON it.item_id = ln.item_id
     GROUP BY ln.doc_id, ln.acc_year
),
shown AS (
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           d.refno,
           d.doc_date,
           d.supplier_id,
           d.source_kind,
           COALESCE(pd.needed, 0)::int AS needed,
           COALESCE(pd.printed, 0)::int AS printed,
           COALESCE(lc.lines_all, 0)::int AS lines_all,
           COALESCE(lc.lines_ticked, 0)::int AS lines_ticked,
           CASE WHEN COALESCE(pd.needed, 0) = 0 THEN 'NONE'
                WHEN COALESCE(pd.done_all, 0) = 0 THEN 'NOT'
                WHEN pd.all_done THEN 'DONE'
                ELSE 'PART'
           END AS state_code
      FROM docs d
      LEFT JOIN per_doc pd
        ON pd.doc_id = d.doc_id
       AND pd.acc_year = d.acc_year
      LEFT JOIN line_counts lc
        ON lc.doc_id = d.doc_id
       AND lc.acc_year = d.acc_year
)
SELECT COALESCE(s.refno, '') AS refno,
       to_char(s.doc_date, 'DD-MM-YYYY') AS doc_date_text,
       CASE WHEN s.doc_type = 'SHORTAGE_RECEIPT' THEN 'Shortage Receipt'
            WHEN s.source_kind = 'GRN' THEN 'Purchase Entry · from GRN'
            WHEN s.source_kind = 'SISTER_SALE' THEN 'Purchase Entry · sister'
            ELSE 'Purchase Entry'
       END AS type_text,
       COALESCE(sp.sup_name, '') AS supplier_name,
       s.lines_ticked || ' of ' || s.lines_all AS lines_text,
       s.needed,
       s.printed,
       CASE s.state_code WHEN 'NOT' THEN 'Not printed'
                         WHEN 'PART' THEN 'Part · ' || s.printed || ' of ' || s.needed
                         WHEN 'DONE' THEN 'Printed'
                         ELSE 'No labels'
       END AS state_text,
       s.doc_type,
       s.doc_id,
       s.acc_year,
       s.state_code,
       s.source_kind
  FROM shown s
  LEFT JOIN purchase.suppliers sp ON sp.sup_id = s.supplier_id
 WHERE ('isticker_only' = '0' OR s.needed > 0)
   AND (   'ishow' = 'ALL'
        OR ('ishow' = 'NOT' AND s.state_code = 'NOT')
        OR ('ishow' = 'PART' AND s.state_code = 'PART')
        OR ('ishow' = 'DONE' AND s.state_code = 'DONE')
        OR ('ishow' NOT IN ('ALL', 'NOT', 'PART', 'DONE') AND s.state_code IN ('NOT', 'PART')))
 ORDER BY s.doc_date DESC, s.refno DESC$old$;
    v_new_sql  constant text := $new$WITH docs AS (
    SELECT 'PURCHASE_BILL'::text AS doc_type,
           p.pi_id AS doc_id,
           p.pi_acc_year AS acc_year,
           p.pi_refno AS refno,
           p.pi_doc_date AS doc_date,
           p.pi_supplier_id AS supplier_id,
           p.pi_source_kind::text AS source_kind
      FROM purchase.pur_invoice p
     WHERE p.pi_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND p.pi_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND p.pi_is_deleted = false
       AND p.pi_status = 'POSTED'
       AND 'idoc_type' IN ('', 'PURCHASE_BILL')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(p.pi_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(p.pi_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND ('isupplier_id' = '' OR p.pi_supplier_id::text = 'isupplier_id')
       AND ('idoc_text' = '' OR p.pi_refno ILIKE '%' || 'idoc_text' || '%')
    UNION ALL
    SELECT 'SHORTAGE_RECEIPT'::text,
           r.psr_id,
           r.psr_acc_year,
           r.psr_refno,
           r.psr_doc_date,
           r.psr_supplier_id,
           NULL::text
      FROM purchase.pur_shortage_receipt r
     WHERE r.psr_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND r.psr_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND r.psr_is_deleted = false
       AND r.psr_status = 'POSTED'
       AND 'idoc_type' IN ('', 'SHORTAGE_RECEIPT')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(r.psr_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(r.psr_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND ('isupplier_id' = '' OR r.psr_supplier_id::text = 'isupplier_id')
       AND ('idoc_text' = '' OR r.psr_refno ILIKE '%' || 'idoc_text' || '%')
    UNION ALL
    SELECT 'STOCK_CONVERSION'::text,
           h.scv_id,
           h.scv_acc_year,
           h.scv_refno,
           h.scv_doc_date,
           NULL::uuid,
           NULL::text
      FROM stock.stock_conversion h
     WHERE h.scv_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND h.scv_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND h.scv_is_deleted = false
       AND h.scv_mode = 'MAKE'
       AND h.scv_status = 'POSTED'
       AND 'idoc_type' IN ('', 'STOCK_CONVERSION')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(h.scv_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(h.scv_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND 'isupplier_id' = ''
       AND ('idoc_text' = '' OR h.scv_refno ILIKE '%' || 'idoc_text' || '%')
),
lines AS (
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           l.pii_item_id AS item_id,
           COALESCE(NULLIF(l.pii_to_base_factor, 0), 1) AS factor,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN 'GRN' ELSE 'PURCHASE_BILL' END AS alloc_type,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id ELSE l.pii_id END AS alloc_line_id,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year ELSE l.pii_acc_year END AS alloc_year,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id END AS grn_line_id,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year END AS grn_year
      FROM docs d
      JOIN purchase.pur_invoice_item l
        ON l.pii_pi_id = d.doc_id
       AND l.pii_acc_year = d.acc_year
       AND l.pii_is_deleted = false
     WHERE d.doc_type = 'PURCHASE_BILL'
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           l.psri_item_id,
           COALESCE(NULLIF(l.psri_to_base_factor, 0), 1),
           'SHORTAGE_RECEIPT'::text,
           l.psri_id,
           l.psri_acc_year,
           NULL::uuid,
           NULL::character(9)
      FROM docs d
      JOIN purchase.pur_shortage_receipt_item l
        ON l.psri_psr_id = d.doc_id
       AND l.psri_acc_year = d.acc_year
       AND l.psri_is_deleted = false
     WHERE d.doc_type = 'SHORTAGE_RECEIPT'
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           x.scvi_item_id,
           1::numeric,
           NULL::text,
           NULL::uuid,
           NULL::character(9),
           NULL::uuid,
           NULL::character(9)
      FROM docs d
      JOIN stock.stock_conversion_item x
        ON x.scvi_conversion_id = d.doc_id
       AND x.scvi_acc_year = d.acc_year
       AND x.scvi_is_deleted = false
     WHERE d.doc_type = 'STOCK_CONVERSION'
),
items AS (
    SELECT i.item_id,
           i.item_barcode_sticker AS ticked,
           COALESCE(u.factor, 1) AS def_factor,
           COALESCE(u.decimals, 0) AS def_decimals
      FROM (SELECT DISTINCT item_id FROM lines) x
      JOIN inventory.item_master i ON i.item_id = x.item_id
      LEFT JOIN LATERAL (
            SELECT COALESCE(NULLIF(c.iuc_to_base_factor, 0), 1) AS factor,
                   COALESCE(m.unit_decimal_count, 0) AS decimals
              FROM inventory.item_unit_conversion c
              LEFT JOIN inventory.item_unit_master m ON m.unit_id = c.iuc_unit_id
             WHERE c.iuc_item_id = i.item_id
               AND c.iuc_is_deleted = false
             ORDER BY c.iuc_is_default_unit DESC, c.iuc_is_base_unit DESC, c.iuc_unit_slno
             LIMIT 1) u ON true
),
alloc AS (
    SELECT ln.doc_type,
           ln.doc_id,
           ln.acc_year,
           ln.item_id,
           a.pia_lot_id AS lot_id,
           SUM((a.pia_qty + a.pia_free_qty) * ln.factor) AS base_qty
      FROM lines ln
      JOIN purchase.pur_item_alloc a
        ON a.pia_doc_type = ln.alloc_type
       AND a.pia_line_id = ln.alloc_line_id
       AND a.pia_acc_year = ln.alloc_year
       AND a.pia_is_deleted = false
     WHERE a.pia_bucket = 'SALEABLE'
       AND a.pia_lot_id IS NOT NULL
     GROUP BY ln.doc_type, ln.doc_id, ln.acc_year, ln.item_id, a.pia_lot_id
),
need AS (
    SELECT a.doc_type,
           a.doc_id,
           a.acc_year,
           a.item_id,
           a.lot_id,
           CASE WHEN a.base_qty <= 0 THEN 0
                WHEN it.def_decimals > 0 THEN 1
                ELSE GREATEST(1, floor(round(a.base_qty / it.def_factor, 6)))
           END AS needed
      FROM alloc a
      JOIN items it ON it.item_id = a.item_id
     WHERE 'isticker_only' = '0' OR it.ticked
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           x.scvi_item_id,
           x.scvi_lot_id,
           SUM(x.scvi_stickers)
      FROM docs d
      JOIN stock.stock_conversion_item x
        ON x.scvi_conversion_id = d.doc_id
       AND x.scvi_acc_year = d.acc_year
       AND x.scvi_is_deleted = false
      JOIN items it ON it.item_id = x.scvi_item_id
     WHERE d.doc_type = 'STOCK_CONVERSION'
       AND x.scvi_stickers > 0
       AND x.scvi_lot_id IS NOT NULL
       AND ('isticker_only' = '0' OR it.ticked)
     GROUP BY d.doc_type, d.doc_id, d.acc_year, x.scvi_item_id, x.scvi_lot_id
),
printed AS (
    SELECT k.doc_id,
           k.acc_year,
           l.lbjl_item_id AS item_id,
           l.lbjl_lot_id AS lot_id,
           SUM(l.lbjl_labels) AS labels
      FROM (SELECT DISTINCT doc_type, doc_id, acc_year FROM need) k
      JOIN inventory.label_job j
        ON j.lbj_src_doc_id = k.doc_id
       AND j.lbj_src_acc_year = k.acc_year
       AND j.lbj_src_doc_type = k.doc_type
       AND j.lbj_src_doc_id IS NOT NULL
      JOIN inventory.label_job_line l
        ON l.lbjl_job_id = j.lbj_id
       AND l.lbjl_acc_year = j.lbj_acc_year
     WHERE j.lbj_kind = 'PRINT'
       AND j.lbj_status <> 'FAILED'
       AND l.lbjl_reprint_of_line_id IS NULL
     GROUP BY k.doc_id, k.acc_year, l.lbjl_item_id, l.lbjl_lot_id
),
carried_from AS (
    SELECT DISTINCT ln.doc_id,
           ln.acc_year,
           ln.item_id,
           x.pi_id AS from_id,
           x.pi_acc_year AS from_year
      FROM lines ln
      JOIN purchase.pur_invoice_item xl
        ON xl.pii_src_doc_type = 'GRN'
       AND xl.pii_src_item_id = ln.grn_line_id
       AND xl.pii_src_doc_year = ln.grn_year
       AND xl.pii_src_item_id IS NOT NULL
       AND xl.pii_is_deleted = false
       AND xl.pii_item_id = ln.item_id
      JOIN purchase.pur_invoice x
        ON x.pi_id = xl.pii_pi_id
       AND x.pi_acc_year = xl.pii_acc_year
       AND x.pi_status = 'CANCELLED'
     WHERE ln.grn_line_id IS NOT NULL
       AND x.pi_id <> ln.doc_id
),
carried AS (
    SELECT cf.doc_id,
           cf.acc_year,
           l.lbjl_item_id AS item_id,
           l.lbjl_lot_id AS lot_id,
           SUM(l.lbjl_labels) AS labels
      FROM carried_from cf
      JOIN inventory.label_job j
        ON j.lbj_src_doc_id = cf.from_id
       AND j.lbj_src_acc_year = cf.from_year
       AND j.lbj_src_doc_type = 'PURCHASE_BILL'
       AND j.lbj_src_doc_id IS NOT NULL
      JOIN inventory.label_job_line l
        ON l.lbjl_job_id = j.lbj_id
       AND l.lbjl_acc_year = j.lbj_acc_year
       AND l.lbjl_item_id = cf.item_id
     WHERE j.lbj_kind = 'PRINT'
       AND j.lbj_status <> 'FAILED'
       AND l.lbjl_reprint_of_line_id IS NULL
     GROUP BY cf.doc_id, cf.acc_year, l.lbjl_item_id, l.lbjl_lot_id
),
per_doc AS (
    SELECT n.doc_id,
           n.acc_year,
           SUM(n.needed) AS needed,
           SUM(LEAST(n.needed, COALESCE(p.labels, 0) + COALESCE(c.labels, 0))) AS printed,
           SUM(COALESCE(p.labels, 0) + COALESCE(c.labels, 0)) AS done_all,
           bool_and(COALESCE(p.labels, 0) + COALESCE(c.labels, 0) >= n.needed) AS all_done
      FROM need n
      LEFT JOIN printed p
        ON p.doc_id = n.doc_id
       AND p.acc_year = n.acc_year
       AND p.item_id = n.item_id
       AND p.lot_id = n.lot_id
      LEFT JOIN carried c
        ON c.doc_id = n.doc_id
       AND c.acc_year = n.acc_year
       AND c.item_id = n.item_id
       AND c.lot_id = n.lot_id
     GROUP BY n.doc_id, n.acc_year
),
line_counts AS (
    SELECT ln.doc_id,
           ln.acc_year,
           count(*) AS lines_all,
           count(*) FILTER (WHERE it.ticked) AS lines_ticked
      FROM lines ln
      JOIN items it ON it.item_id = ln.item_id
     GROUP BY ln.doc_id, ln.acc_year
),
shown AS (
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           d.refno,
           d.doc_date,
           d.supplier_id,
           d.source_kind,
           COALESCE(pd.needed, 0)::int AS needed,
           COALESCE(pd.printed, 0)::int AS printed,
           COALESCE(lc.lines_all, 0)::int AS lines_all,
           COALESCE(lc.lines_ticked, 0)::int AS lines_ticked,
           CASE WHEN COALESCE(pd.needed, 0) = 0 THEN 'NONE'
                WHEN COALESCE(pd.done_all, 0) = 0 THEN 'NOT'
                WHEN pd.all_done THEN 'DONE'
                ELSE 'PART'
           END AS state_code
      FROM docs d
      LEFT JOIN per_doc pd
        ON pd.doc_id = d.doc_id
       AND pd.acc_year = d.acc_year
      LEFT JOIN line_counts lc
        ON lc.doc_id = d.doc_id
       AND lc.acc_year = d.acc_year
)
SELECT COALESCE(s.refno, '') AS refno,
       to_char(s.doc_date, 'DD-MM-YYYY') AS doc_date_text,
       CASE WHEN s.doc_type = 'STOCK_CONVERSION' THEN 'Stock Conversion'
            WHEN s.doc_type = 'SHORTAGE_RECEIPT' THEN 'Shortage Receipt'
            WHEN s.source_kind = 'GRN' THEN 'Purchase Entry · from GRN'
            WHEN s.source_kind = 'SISTER_SALE' THEN 'Purchase Entry · sister'
            ELSE 'Purchase Entry'
       END AS type_text,
       COALESCE(sp.sup_name, '') AS supplier_name,
       s.lines_ticked || ' of ' || s.lines_all AS lines_text,
       s.needed,
       s.printed,
       CASE s.state_code WHEN 'NOT' THEN 'Not printed'
                         WHEN 'PART' THEN 'Part · ' || s.printed || ' of ' || s.needed
                         WHEN 'DONE' THEN 'Printed'
                         ELSE 'No labels'
       END AS state_text,
       s.doc_type,
       s.doc_id,
       s.acc_year,
       s.state_code,
       s.source_kind
  FROM shown s
  LEFT JOIN purchase.suppliers sp ON sp.sup_id = s.supplier_id
 WHERE ('isticker_only' = '0' OR s.needed > 0)
   AND (   'ishow' = 'ALL'
        OR ('ishow' = 'NOT' AND s.state_code = 'NOT')
        OR ('ishow' = 'PART' AND s.state_code = 'PART')
        OR ('ishow' = 'DONE' AND s.state_code = 'DONE')
        OR ('ishow' NOT IN ('ALL', 'NOT', 'PART', 'DONE') AND s.state_code IN ('NOT', 'PART')))
 ORDER BY s.doc_date DESC, s.refno DESC$new$;
    v_old_desc constant text := 'Sticker Printing (menu 32) Load from a document picker (Ctrl+O): one row per posted Purchase Entry or Shortage Receipt of this branch, newest document date first, with the stickers it needs and those printed. Tokens (send every one; compared as text): icompany_id, ibranch_id, ifrom_date, ito_date (yyyy-MM-dd on the document date; '''' = no bound), idoc_type ('''' / PURCHASE_BILL / SHORTAGE_RECEIPT), isupplier_id ('''' = all), idoc_text ('''' = all; else part of the number), ishow (NOTPART = not printed + part printed, the default; NOT / PART / DONE / ALL), isticker_only (1 = items ticked Sticker only, and documents with nothing to print left out; 0 = every item). Per document + item + batch: Labels = saleable received + free in the item''s default unit, rounded down, at least 1 (1 when that unit has decimals); Printed = the labels of the document''s PRINT jobs that did not fail plus, for a bill made from a GRN, the labels of cancelled bills of the same GRN lines, at most Labels; a line that reprints another (a resend of a failed reprint) never counts. Lines = lines ticked Sticker of all lines. Hidden: doc_type, doc_id, acc_year, state_code (NONE / NOT / PART / DONE), source_kind.';
    v_new_desc constant text := 'Sticker Printing (menu 32) Load from a document picker (Ctrl+O): one row per posted Purchase Entry, Shortage Receipt or Stock Conversion Make of this branch, newest document date first, with the stickers it needs and those printed. Tokens (send every one; compared as text): icompany_id, ibranch_id, ifrom_date, ito_date (yyyy-MM-dd on the document date; '''' = no bound), idoc_type ('''' / PURCHASE_BILL / SHORTAGE_RECEIPT / STOCK_CONVERSION), isupplier_id ('''' = all; a Make has no supplier, so a supplier leaves Makes out), idoc_text ('''' = all; else part of the number), ishow (NOTPART = not printed + part printed, the default; NOT / PART / DONE / ALL), isticker_only (1 = items ticked Sticker only, and documents with nothing to print left out; 0 = every item). Per document + item + batch: Labels = saleable received + free in the item''s default unit, rounded down, at least 1 (1 when that unit has decimals); Printed = the labels of the document''s PRINT jobs that did not fail plus, for a bill made from a GRN, the labels of cancelled bills of the same GRN lines, at most Labels; a line that reprints another (a resend of a failed reprint) never counts. A Make (type Stock Conversion): Labels = the made line''s Stickers per item + lot made, Printed = its PRINT jobs that did not fail (docType STOCK_CONVERSION). Lines = lines ticked Sticker of all lines. Hidden: doc_type, doc_id, acc_year, state_code (NONE / NOT / PART / DONE), source_kind (NULL for a shortage receipt and a Make).';
    r          fixed.grid_details%ROWTYPE;
    v_sql      text;
    v_desc     text;
BEGIN
    SELECT * INTO r
      FROM fixed.grid_details g
     WHERE g.grid_id = 224
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20261209100000: grid 224 is not here (fresh database: Grid_Details.sql carries the new row). Skipped.';
        RETURN;
    END IF;
    IF r.grid_name IS DISTINCT FROM 'POPUP - STICKER SOURCE DOCUMENTS' THEN
        RAISE NOTICE '20261209100000: grid 224 is "%", not POPUP - STICKER SOURCE DOCUMENTS. Left as is.', r.grid_name;
        RETURN;
    END IF;

    v_sql  := r.grid_sql;
    v_desc := r.grid_description;
    IF regexp_replace(coalesce(v_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_new_sql, '\s+', ' ', 'g') THEN
        NULL;
    ELSIF regexp_replace(coalesce(v_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_old_sql, '\s+', ' ', 'g') THEN
        v_sql := v_new_sql;
    ELSE
        RAISE NOTICE '20261209100000: grid 224 SQL is not the text 20261127100100 left (edited since?). Left as is: the Makes do not show in the picker.';
    END IF;
    IF v_desc = v_old_desc THEN
        v_desc := v_new_desc;
    END IF;

    IF v_sql IS DISTINCT FROM r.grid_sql
    OR v_desc IS DISTINCT FROM r.grid_description THEN
        UPDATE fixed.grid_details
           SET grid_sql         = v_sql,
               grid_description = v_desc,
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 224;
    END IF;
END
$mig$;


-- ── 4 · label_job: a Make is a sticker source (plan 14.1 item 3) ──────────
-- The S-P2 rule with STOCK_CONVERSION added to the DOCUMENT types. On the
-- partitioned parent: dropping and adding it there carries it to every year
-- partition (and to one ensure_acc_year_partitions makes later). Skipped when
-- the live rule already names STOCK_CONVERSION. Every live job meets it (it
-- only widens), so it is added valid; a row that does not (a hand edit) makes
-- it NOT VALID with a WARNING rather than stopping the deploy.
DO $$
DECLARE
    v_def  text;
    v_bad  bigint;
    v_rule constant text :=
        '(    lbj_src_kind = ''MANUAL'' AND lbj_src_doc_type IS NULL AND lbj_src_doc_id IS NULL'
        || ' AND lbj_src_acc_year IS NULL AND lbj_src_refno IS NULL)'
        || ' OR (lbj_src_kind = ''DOCUMENT'' AND lbj_src_doc_type IN (''PURCHASE_BILL'', ''SHORTAGE_RECEIPT'', ''STOCK_CONVERSION'')'
        || ' AND lbj_src_doc_id IS NOT NULL AND lbj_src_acc_year IS NOT NULL AND lbj_src_refno IS NOT NULL)';
BEGIN
    IF to_regclass('inventory.label_job') IS NULL THEN
        RETURN;
    END IF;
    SELECT pg_get_constraintdef(c.oid) INTO v_def
      FROM pg_constraint c
     WHERE c.conrelid = 'inventory.label_job'::regclass AND c.conname = 'ck_lbj_src';
    IF v_def LIKE '%''STOCK_CONVERSION''%' THEN
        RETURN;
    END IF;
    EXECUTE 'SELECT count(*) FROM inventory.label_job WHERE NOT (' || v_rule || ')' INTO v_bad;
    IF v_def IS NOT NULL THEN
        ALTER TABLE inventory.label_job DROP CONSTRAINT ck_lbj_src;
    END IF;
    IF v_bad = 0 THEN
        EXECUTE 'ALTER TABLE inventory.label_job ADD CONSTRAINT ck_lbj_src CHECK (' || v_rule || ')';
    ELSE
        EXECUTE 'ALTER TABLE inventory.label_job ADD CONSTRAINT ck_lbj_src CHECK (' || v_rule || ') NOT VALID';
        RAISE WARNING 'Kit phase 1 B2: % sticker job(s) break ck_lbj_src; it is added NOT VALID. Fix those rows, then VALIDATE CONSTRAINT.', v_bad;
    END IF;
END $$;

COMMENT ON COLUMN inventory.label_job.lbj_src_kind IS
    'MANUAL = typed / scanned lines, no source; DOCUMENT = the lines of one posted purchase bill (PURCHASE_BILL), shortage receipt (SHORTAGE_RECEIPT), S-P2, or Make (STOCK_CONVERSION), S-P3. ck_lbj_src: MANUAL has no source column set, DOCUMENT has all four. A reprint / resend copies the source of its original.';
COMMENT ON COLUMN inventory.label_job.lbj_src_doc_type IS
    'DOCUMENT jobs: PURCHASE_BILL (pur_invoice), SHORTAGE_RECEIPT (pur_shortage_receipt) or STOCK_CONVERSION (stock_conversion, a POSTED Make). No FK (three types, partitioned, either may sync first, §5).';
COMMENT ON COLUMN inventory.label_job.lbj_src_doc_id IS
    'DOCUMENT jobs: pi_id / psr_id / scv_id of the source. "Printed" of a document = SUM(labels) of its PRINT jobs that did not fail (ix_lbj_src_doc).';
COMMENT ON COLUMN inventory.label_job.lbj_src_acc_year IS
    'DOCUMENT jobs: the source document''s year (pi_acc_year / psr_acc_year / scv_acc_year).';
COMMENT ON COLUMN inventory.label_job_line.lbjl_src_line_id IS
    'DOCUMENT jobs: the document line the label came from (pii_id / psri_id / scvi_id; the lowest line number when the Print list merged two lines of one item + batch, C13). Trace only: counts go by item + batch.';


-- ── 5 · statutory_limits: Legal Metrology + FSSAI (plan 14.1 item 5) ──────
-- The live value lists are read back and the new values appended, so a value
-- another migration added is never lost. Then the shipped-pack rows (company
-- NULL = every company; a company that reads the law otherwise adds its own
-- row). Law readings, not advice: WARN / INFO only, "auditor to confirm".
DO $$
DECLARE
    r      record;
    v_def  text;
    v_vals text;
    v_add  text;
BEGIN
    FOR r IN SELECT * FROM (VALUES ('ck_stl_law'::text,        'stl_law'::text,        ARRAY['LM', 'FSSAI']),
                                   ('ck_stl_value_type',       'stl_value_type',       ARRAY['MM', 'QTY'])) v(con, col, vals)
    LOOP
        SELECT pg_get_constraintdef(c.oid) INTO v_def
          FROM pg_constraint c
         WHERE c.conrelid = 'public.statutory_limits'::regclass AND c.conname = r.con;
        IF v_def IS NULL THEN
            RAISE NOTICE 'kit phase 1 B2: public.statutory_limits has no %, nothing to widen', r.con;
            CONTINUE;
        END IF;
        SELECT string_agg(quote_literal(a), ', ' ORDER BY n) INTO v_add
          FROM unnest(r.vals) WITH ORDINALITY AS t(a, n)
         WHERE v_def NOT LIKE '%''' || a || '''%';
        CONTINUE WHEN v_add IS NULL;
        SELECT string_agg(quote_literal(m[1]), ', ' ORDER BY n) INTO v_vals
          FROM regexp_matches(v_def, '''([A-Z_]+)''', 'g') WITH ORDINALITY AS t(m, n);
        EXECUTE format('ALTER TABLE public.statutory_limits DROP CONSTRAINT %I', r.con);
        EXECUTE format('ALTER TABLE public.statutory_limits ADD CONSTRAINT %I CHECK (%I IN (%s, %s))', r.con, r.col, v_vals, v_add);
    END LOOP;
END $$;

INSERT INTO public.statutory_limits
    (stl_company_id, stl_code, stl_law, stl_section, stl_label, stl_value_type, stl_value, stl_applies_to,
     stl_effective_from, stl_enforce, stl_source_ref, stl_remarks, stl_created_by)
SELECT NULL, v.code, v.law, v.section, v.label, v.vtype, v.val, v.applies_to,
       v.eff, v.enforce, v.source_ref, v.remarks, 'system'
  FROM (VALUES
    ('FSSAI_DATE_DDMMYY_MAX_DAYS'::text, 'FSSAI'::text, '5(10)'::text,
     'Date marking: DD/MM/YY when the shelf life is up to this many days, else month and year (MMM YYYY)'::text,
     'DAYS'::text, 90::numeric, 'ALL'::text, DATE '2022-07-01', 'INFO'::text,
     'FSS (Labelling and Display) Regulations 2020, reg. 5(10)'::text,
     'Read by the pack label (packed_on_text / use_by_text, S13): the item''s shelf life (item_expiry_days) against it. Auditor to confirm the reading and the date.'::text)
   ,('LM_UNIT_PRICE_SMALL_MAX', 'LM', 'PC r.6',
     'Unit sale price: per g / ml when the net qty is up to this many g / ml, else per kg / L',
     'QTY', 1000, 'ALL', DATE '2022-04-01', 'INFO',
     'Legal Metrology (Packaged Commodities) Rules 2011, r.6 (unit sale price, as amended from 01-04-2022)',
     'Read by the pack label (unit_price = MRP / net qty). Auditor to confirm the rule, the limit and the date.')
   ,('LM_NETQTY_MIN_HEIGHT', 'LM', 'PC r.7 Table I',
     'Net qty figures: minimum height in mm, label (principal display panel) up to 100 cm²',
     'MM', 1, 'UPTO_100', DATE '2011-04-01', 'WARN',
     'Legal Metrology (Packaged Commodities) Rules 2011, r.7, Table I',
     'Pack label design check (STICKER_NETQTY_TOO_SMALL). stl_applies_to = the label area band in cm². Auditor to confirm.')
   ,('LM_NETQTY_MIN_HEIGHT', 'LM', 'PC r.7 Table I',
     'Net qty figures: minimum height in mm, label (principal display panel) above 100 up to 500 cm²',
     'MM', 2, 'UPTO_500', DATE '2011-04-01', 'WARN',
     'Legal Metrology (Packaged Commodities) Rules 2011, r.7, Table I',
     'Pack label design check (STICKER_NETQTY_TOO_SMALL). stl_applies_to = the label area band in cm². Auditor to confirm.')
   ,('LM_NETQTY_MIN_HEIGHT', 'LM', 'PC r.7 Table I',
     'Net qty figures: minimum height in mm, label (principal display panel) above 500 up to 2500 cm²',
     'MM', 4, 'UPTO_2500', DATE '2011-04-01', 'WARN',
     'Legal Metrology (Packaged Commodities) Rules 2011, r.7, Table I',
     'Pack label design check (STICKER_NETQTY_TOO_SMALL). stl_applies_to = the label area band in cm². Auditor to confirm.')
   ,('LM_NETQTY_MIN_HEIGHT', 'LM', 'PC r.7 Table I',
     'Net qty figures: minimum height in mm, label (principal display panel) above 2500 cm²',
     'MM', 6, 'ABOVE_2500', DATE '2011-04-01', 'WARN',
     'Legal Metrology (Packaged Commodities) Rules 2011, r.7, Table I',
     'Pack label design check (STICKER_NETQTY_TOO_SMALL). stl_applies_to = the label area band in cm². Auditor to confirm.')
       ) v(code, law, section, label, vtype, val, applies_to, eff, enforce, source_ref, remarks)
 WHERE NOT EXISTS (SELECT 1 FROM public.statutory_limits s
                    WHERE s.stl_code = v.code
                      AND s.stl_company_id IS NULL
                      AND s.stl_applies_to = v.applies_to
                      AND s.stl_is_deleted = false);


-- ── 6 · wording rows (notes 120), catalogue 2026-12-09.1 (plan 14.1 item 6) ─
-- {name} values are filled by the server; the filler drops a name it cannot
-- fill. prisma/seed/Error_Messages.json carries the same rows (from this
-- migration on). rule=MAKE / rule=BREAK are picked by the detail key rule
-- (as rule=CHAIN, rule=CARRIED): the server sends rule: 'MAKE' / 'BREAK'.
--   STICKER_DOC_TYPE_INVALID     line names the Make; rule=BREAK {doc}
--   STICKER_DOC_NOT_POSTED       line names the Make ({doc} {status} as today)
--   STICKER_DOC_ASK rule=MAKE    {doc} {items} {labels}
--   STICKER_DOC_PRINTED rule=MAKE {labels} {jobs} (a Make's cancel)
--   PUR_PRICE_KEPT_NEWER rule=MAKE {n} {item} {unit} {source} {who} {when}
--                                (stock-conversion.prices keptNewerNote)
--   STICKER_PACK_FIELD_MISSING   {fields} (a PACK_LABEL design's warning)
--   STICKER_NETQTY_TOO_SMALL     {height} {area} {min} (mm, cm², mm)
INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('STICKER_DOC_TYPE_INVALID', '', 'en', 'Not a sticker document', 'Stickers come from a purchase bill, a shortage receipt or a Make.', 'Pick one of those.')
    ,('STICKER_DOC_TYPE_INVALID', 'rule=BREAK', 'en', 'Not a sticker document', '{doc} is a Break: it makes no packs, so it has no stickers.', 'Pick a Make, a purchase bill or a shortage receipt.')
    ,('STICKER_DOC_NOT_POSTED', '', 'en', 'Not posted', '{doc} is {status}: only a posted bill, receipt or Make gives stickers.', 'Post it first.')
    ,('STICKER_DOC_ASK', 'rule=MAKE', 'en', 'Print stickers?', '{doc} is posted. {items} items made: {labels} pack labels.', 'Sticker Printing opens with them on Pack label. Check the lines, then Print · Ctrl+P.')
    ,('STICKER_DOC_PRINTED', 'rule=MAKE', 'en', 'Stickers printed', '{labels} stickers were printed for it ({jobs}).', 'Take the stickers off: the packs go back into their inputs.')
    ,('PUR_PRICE_KEPT_NEWER', 'rule=MAKE', 'en', 'Price not changed', 'Line {n}: {item} {unit} price not updated — {source} ({who}) changed it at the same moment ({when}); this Make keeps its typed price as history.', 'Nothing to do: that change stands.')
    ,('STICKER_PACK_FIELD_MISSING', '', 'en', 'Pack label incomplete', 'This pack label does not print {fields}: every pack must show them.', 'Add them to the design in the Print Designer.')
    ,('STICKER_NETQTY_TOO_SMALL', '', 'en', 'Net qty too small', 'Net qty prints {height} mm high; a {area} cm² label needs at least {min} mm.', 'Make the Net qty text taller in the Print Designer.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-12-09.1',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-12-09.1';
