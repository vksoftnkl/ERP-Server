-- Show the Ledger Statement menus on every database (owner 2026-12-15: "yes show menu 144",
-- "yes gohead"). Ships with the Ledger Statement redesign (plan-ledger-statement-2026-12-15).
--
-- 258 Ledger Statement (under 137 Accounts Reports, position 0.50): hidden by
-- 20261027100000_menu_restructure and by the seed; dev showed it by hand on 11-18. The new
-- screen opens from it.
-- 144 Ledger Monthly Summary (under 137, position 5.00): opens the same screen on its
-- Month-wise view, under 144's rights. Dev showed it on 15-12 at 16:46 (a one-row UPDATE).
-- Both become visible everywhere. Names, parents, positions and menu_is_active are not touched.
--
-- 144's verbs become {VIEW,PRINT,EXPORT}, the same as 258: a read-only report that can be
-- viewed, printed and exported, and nothing else.
--
-- Rights (public.user_menus) are NOT changed. A user who holds Create / Edit / Delete on 144
-- keeps those flags, and they grant nothing: reports/ledger-statement checks only um_can_view
-- on 258 / 144, and the Qt rights grid shows no box for a verb the menu lacks and writes false
-- for it the next time that user's rights are saved. The same was done when 249 / 250 were
-- narrowed (20260922170000), and every read-only report holds such flags today.
--
-- Safe to run twice: each UPDATE is guarded. On a fresh database both find no row
-- (migrations run before the seeds); prisma/seed/Menu_Master.sql then inserts 258 and 144
-- visible, and its guarded verbs block narrows 144.
UPDATE fixed.menu_master
   SET menu_visiblity   = true,
       menu_modified_on = now()
 WHERE menu_id IN (258, 144)
   AND menu_visiblity IS DISTINCT FROM true;

UPDATE fixed.menu_master
   SET menu_verbs       = '{VIEW,PRINT,EXPORT}'::text[],
       menu_modified_on = now()
 WHERE menu_id = 144
   AND menu_verbs = '{VIEW,CREATE,EDIT,DELETE,PRINT,EXPORT}'::text[];  -- only the default: a site's own verbs stay
