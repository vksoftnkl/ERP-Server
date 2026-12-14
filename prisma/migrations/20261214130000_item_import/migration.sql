-- ═══════════════════════════════════════════════════════════════════════════
--  Item Import (menu 316): Phase A, P0, seeds only                2026-12-14
--  Folder: prisma/migrations/20261214130000_item_import/ (share copy:
--  Shared/Prathap/inventory/sql/20261214130000_item_import.sql).
--
--  Plan: Shared/Prathap/inventory/plan-item-import-2026-12-14.md rev 2,
--  section 3.2 (= rev 1 section 3.2, II-01, II-02), decisions 1 / 2; the
--  owner approved Q1-Q21 as recommended on 14-12 ("item import all ok",
--  item-import-questions-v2-2026-12-14.md) and said go for Phase A. Phase B
--  (opening stock, Q22-Q38) waits for the owner and adds nothing here. Sorts
--  after 20261214120000_app_theme_template_v74, which is not edited.
--  Read from the live dev DB on 2026-12-14: menu_master max id 315 (sequence
--  last_value 315), menu 316 free, nothing under 3 Inventory at 11.00
--  (29 Items 10.00, 30 Change Selling Price 20.00, 298 Cost Price - Bulk
--  Change 25.00 hidden, 244 Qty-wise Prices 30.00, 32 Sticker Printing
--  35.00, 34 Item Masters 40.00), no menu named "Item Import" (the menus
--  named like "import" are 313 and 314), 0 user_menus rows for 316, one live
--  user_master row with login VKPOS; 0 fixed.error_message rows ITEM_IMPORT%.
--
--   0 · guard: menu 316 held by another name / parent, or "Item Import"
--       under another id, stops the migration.
--   1 · menu 316 "Item Import" under 3 Inventory at 11.00 (right after
--       29 Items), visible, active, no separator, no alias, no icons, verbs
--       {VIEW,CREATE} (Q1 / Q2: VIEW opens the screen, downloads the
--       template, checks a file and saves the problem rows; CREATE imports;
--       Create on Items 29 does not imply it). Parent 3 absent (a new
--       database: the seeds run after the migrations) = skipped;
--       Menu_Master.sql carries the row and its verbs. Then the sequence is
--       moved past the highest id (never back).
--   2 · VKPOS grant (Q2, for the tests): one public.user_menus row for each
--       live user_master row whose login is exactly VKPOS (one on dev):
--       view + create, visible, every other flag false, created by VKPOS's
--       own usr_id. Skipped when VKPOS is absent (a new database gets none),
--       when menu 316 is not "Item Import", and when VKPOS already has a 316
--       row, live or deleted (a deleted row is an admin's untick: it is left
--       as it is). Every other user gets nothing: the admin ticks the right
--       per user (rule 11-20).
--
--  Not here (plan 3.2 / 3.3): no table, column, CHECK, UNIQUE, index,
--  function, trigger or partition: no db_table_master row, nothing for
--  ensure_acc_year_partitions, no ledger role, no Prisma model change. No
--  grid, ui_table or dropdown (the screen's grid is fed by the check
--  answer). No setting (masters.item_form_defaults exists since
--  20260829061000). No visibility rows (menu 29 Desktop has them). No
--  wording rows: the ITEM_IMPORT_* rows are in prisma/seed/Error_Messages.json
--  (catalogue 2026-12-14.1), loaded by the error-messages seed
--  (`npm run seed:run -- --only=error-messages` at the apply).
--  Offline: seed rows only; no row two branches could both write, no
--  constraint sync could break, no number allocated.
--  Seed files carrying the same rows: Menu_Master.sql (316 + its verbs).
--  The VKPOS grant is test data and is in no seed file. Bug_Checks.sql: no
--  change (no transaction form, no posting; rule 12-03, plan II-29).
--  LOCKING: INSERTs and a setval only (ROW EXCLUSIVE); lock_timeout 10s
--  anyway, so an unexpected DDL lock makes the migration give up and roll
--  back instead of queueing the tables' readers.
--  Re-runnable: applied twice in one transaction the second run changes
--  nothing; run after the boot seeds it changes nothing they did not.
-- ═══════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '10s';


-- ── 0 · guard: the id and the name must be free or already ours ───────────
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('menu %s is "%s" under %s', m.menu_id, m.menu_name, m.menu_parent) AS x
          FROM fixed.menu_master m
         WHERE m.menu_id = 316
           AND (m.menu_name, m.menu_parent) IS DISTINCT FROM ('Item Import'::varchar, 3)
        UNION ALL
        SELECT format('"%s" is already menu %s under %s', m.menu_name, m.menu_id, m.menu_parent)
          FROM fixed.menu_master m
         WHERE lower(btrim(m.menu_name)) = 'item import'
           AND m.menu_id <> 316
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Item Import: id or name already taken: %. Pick a free id here, in Menu_Master.sql and in the server / Qt code.', v_clash;
    END IF;
END $$;


-- ── 1 · menu 316 Item Import (Q1, Q2) ─────────────────────────────────────
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_alias, menu_visiblity, menu_position, menu_is_active,
        menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 316, 3, 'Item Import', NULL, true, 11.00, true, false, '{VIEW,CREATE}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 3)
   AND NOT EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 316);

SELECT setval('fixed.menu_master_menu_id_seq',
              GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master),
                       (SELECT last_value FROM fixed.menu_master_menu_id_seq)));


-- ── 2 · VKPOS: view + create on 316 (Q2, tests only) ──────────────────────
INSERT INTO public.user_menus
       (um_user_id, um_menu_id, um_can_view, um_can_create, um_can_edit, um_can_delete,
        um_can_print, um_can_export, um_visibility, um_is_favourite, um_is_pinned,
        um_sort_order, um_is_deleted, um_created_by, um_can_post, um_can_cancel,
        um_can_amend, um_can_override, um_can_retender)
SELECT u.usr_id, 316, true, true, false, false,
       false, false, true, false, false,
       0, false, u.usr_id, false, false,
       false, false, false
  FROM public.user_master u
 WHERE u.usr_login_name = 'VKPOS'
   AND u.usr_is_deleted = false
   AND EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 316 AND m.menu_name = 'Item Import')
   AND NOT EXISTS (SELECT 1 FROM public.user_menus x WHERE x.um_user_id = u.usr_id AND x.um_menu_id = 316)
ON CONFLICT (um_user_id, um_menu_id) DO NOTHING;
