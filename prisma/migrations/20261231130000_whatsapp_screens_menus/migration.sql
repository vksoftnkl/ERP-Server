-- Show WhatsApp (307) and WhatsApp Log (309) on every database (owner 2026-12-31, plan
-- Shared/Prathap/whatsapp/plan-whatsapp-settings-log-2026-12-31.md section 4). Ships with the two
-- desktop screens and GET /whatsapp/log.
--
-- Both were made hidden by 20261119100000_whatsapp and by the seed. The seed never changes a menu
-- that exists (ON CONFLICT DO NOTHING), so it needs this UPDATE. 308 Payment Reminders stays hidden.
-- Names, parents, positions and verbs are not touched.
--
-- Rights (public.user_menus) are NOT changed: a user sees a menu only when the admin ticks it.
--
-- Safe to run twice: the UPDATE is guarded. On a fresh database it finds no row (migrations run
-- before the seeds); prisma/seed/Menu_Master.sql then inserts both visible.
-- Way back: UPDATE fixed.menu_master SET menu_visiblity = false, menu_modified_on = now() WHERE menu_id = 309;
UPDATE fixed.menu_master
   SET menu_visiblity   = true,
       menu_modified_on = now()
 WHERE menu_id IN (307, 309)
   AND menu_visiblity IS DISTINCT FROM true;
