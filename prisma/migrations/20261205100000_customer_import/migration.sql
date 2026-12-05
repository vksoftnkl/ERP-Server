-- ═══════════════════════════════════════════════════════════════════════════
--  Customer Import (menu 313): seeds only                        2026-12-05
--  Folder: prisma/migrations/20261205100000_customer_import/ (share copy:
--  Shared/Prathap/sales/sql/20261205100000_customer_import.sql).
--
--  Plan: Shared/Prathap/sales/plan-customer-import-2026-12-04.md rev 3,
--  section 3.2 (CI-01), decisions 10 / 11 / 20 / 21; the user's answers are
--  at the foot of customer-import-questions-v1-2026-12-04.md ("go" 04-12,
--  Q-K / Q-L answered 04-12). Sorts after 20261204100000_txn_date_rule_p0,
--  which is applied on dev and is not edited. Read from the live dev DB on
--  2026-12-05: menu_master max id 312 (sequence last_value 312), menu 313
--  free, nothing under 1 Sales at 61.00 (10 Customers 60.00 with a separator,
--  75 Loyalty 70.00), no menu named like "import", 0 user_menus rows for 313,
--  one live user_master row with login VKPOS.
--
--   0 · guard: menu 313 held by another name / parent, or "Customer Import"
--       under another id, stops the migration.
--   1 · menu 313 "Customer Import" under 1 Sales at 61.00 (right after 10
--       Customers), visible, active, no separator, no alias, no icons, verbs
--       {VIEW,CREATE} (Q10: VIEW opens the screen, downloads the template,
--       checks a file and saves the problem rows; CREATE imports; Create on
--       Customers 10 does not imply it). Parent 1 absent (a new database:
--       the seeds run after the migrations) = skipped; Menu_Master.sql
--       carries the row and its verbs. Then the sequence is moved past the
--       highest id (never back).
--   2 · VKPOS grant (Q10, for the tests): one public.user_menus row for each
--       live user_master row whose login is exactly VKPOS (one on dev):
--       view + create, visible, every other flag false, created by VKPOS's
--       own usr_id. Skipped when VKPOS is absent (a new database gets none),
--       when menu 313 is absent, and when VKPOS already has a 313 row, live
--       or deleted (a deleted row is an admin's untick: it is left as it is).
--       Every other user gets nothing: the admin ticks the right per user
--       (rule 11-20).
--
--  Not here (plan 3.2 / 3.3): no table, column, CHECK, UNIQUE, index,
--  function, trigger or partition: no db_table_master row, nothing for
--  ensure_acc_year_partitions, no Prisma change. No grid, ui_table or
--  dropdown (the screen's grid is fed by the check answer). No wording rows:
--  the 62 CUSTOMER_IMPORT_* / CUSTOMER_NAME_EXISTS offer=yes|no /
--  PARTY_NAME_OFFER_* rows are in prisma/seed/Error_Messages.json
--  (catalogue 2026-12-05.1), loaded by the error-messages seed.
--  Offline: seed rows only; no row two branches could both write, no
--  constraint sync could break, no number allocated.
--  Seed files carrying the same rows: Menu_Master.sql (313 + its verbs).
--  The VKPOS grant is test data and is in no seed file.
--  LOCKING: INSERTs only (ROW EXCLUSIVE); lock_timeout 10s anyway, so an
--  unexpected DDL lock makes the migration give up and roll back instead of
--  queueing the tables' readers.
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
         WHERE m.menu_id = 313
           AND (m.menu_name, m.menu_parent) IS DISTINCT FROM ('Customer Import'::varchar, 1)
        UNION ALL
        SELECT format('"%s" is already menu %s under %s', m.menu_name, m.menu_id, m.menu_parent)
          FROM fixed.menu_master m
         WHERE lower(btrim(m.menu_name)) = 'customer import'
           AND m.menu_id <> 313
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Customer Import: id or name already taken: %. Pick a free id here, in Menu_Master.sql and in the server / Qt code.', v_clash;
    END IF;
END $$;


-- ── 1 · menu 313 Customer Import (Q10, Q11) ───────────────────────────────
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_alias, menu_visiblity, menu_position, menu_is_active,
        menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 313, 1, 'Customer Import', NULL, true, 61.00, true, false, '{VIEW,CREATE}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 1)
   AND NOT EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 313);

SELECT setval('fixed.menu_master_menu_id_seq',
              GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master),
                       (SELECT last_value FROM fixed.menu_master_menu_id_seq)));


-- ── 2 · VKPOS: view + create on 313 (Q10, tests only) ─────────────────────
INSERT INTO public.user_menus
       (um_user_id, um_menu_id, um_can_view, um_can_create, um_can_edit, um_can_delete,
        um_can_print, um_can_export, um_visibility, um_is_favourite, um_is_pinned,
        um_sort_order, um_is_deleted, um_created_by, um_can_post, um_can_cancel,
        um_can_amend, um_can_override, um_can_retender)
SELECT u.usr_id, 313, true, true, false, false,
       false, false, true, false, false,
       0, false, u.usr_id, false, false,
       false, false, false
  FROM public.user_master u
 WHERE u.usr_login_name = 'VKPOS'
   AND u.usr_is_deleted = false
   AND EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 313 AND m.menu_name = 'Customer Import')
   AND NOT EXISTS (SELECT 1 FROM public.user_menus x WHERE x.um_user_id = u.usr_id AND x.um_menu_id = 313)
ON CONFLICT (um_user_id, um_menu_id) DO NOTHING;
