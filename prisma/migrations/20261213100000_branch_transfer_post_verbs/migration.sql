-- ═══════════════════════════════════════════════════════════════════════════
--  Branch Outward / Branch Inward: a POST right to tick          2026-12-13
--  (GT / BO / Branches batch, owner decisions 13-12, BO-I07)
--
--  fixed.menu_master.menu_verbs says which right cells Users & Rights draws
--  for a menu: a verb the menu lacks gets no checkbox at all.
--
--  A. 192 Branch Outward. Every route on a branch-to-branch transfer is now
--     judged on 192 (it used 41 Godown Transfer). Despatch and "settle short"
--     need um_can_post on 192, but 192 held VIEW, CREATE, EDIT, DELETE, PRINT,
--     EXPORT and CANCEL (CANCEL since 20261027110000_transfers_notes_160), no
--     POST, so the admin could not tick it. POST is added before CANCEL, where
--     the other posting menus (41, 264, 195) keep it.
--
--  B. 193 Branch Inward. /stock/transfer/receive/* is now judged on 193 by
--     action: VIEW (inbound, get, prefill), CREATE / EDIT (save), POST (post),
--     DELETE (delete). 193 held the default VIEW, CREATE, EDIT, DELETE, PRINT,
--     EXPORT: POST is the one missing, added after EXPORT.
--
--  No user is granted anything here: the admin ticks Post per user (rule
--  11-20, no presets). A true um_can_post already on these rows is left as is.
--
--  A row is set to the full list only when it holds exactly the list this
--  migration expects; a site that edited the row's verbs keeps its own list
--  and only gains POST at the end. On a new database neither row exists yet
--  (menus come from prisma/seed/Menu_Master.sql, which runs after the
--  migrations), so nothing happens here and the seed's 192 / 193 blocks give
--  the same lists.
--
--  Re-runnable: every statement checks before it writes.
-- ═══════════════════════════════════════════════════════════════════════════

UPDATE fixed.menu_master m
   SET menu_verbs       = v.verbs::text[],
       menu_modified_on = now()
  FROM (VALUES (192, '{VIEW,CREATE,EDIT,DELETE,PRINT,EXPORT,CANCEL}', '{VIEW,CREATE,EDIT,DELETE,PRINT,EXPORT,POST,CANCEL}'),
               (193, '{VIEW,CREATE,EDIT,DELETE,PRINT,EXPORT}',        '{VIEW,CREATE,EDIT,DELETE,PRINT,EXPORT,POST}')
       ) AS v(id, was, verbs)
 WHERE m.menu_id = v.id
   AND m.menu_verbs = v.was::text[];

UPDATE fixed.menu_master
   SET menu_verbs       = array_append(menu_verbs, 'POST'),
       menu_modified_on = now()
 WHERE menu_id IN (192, 193)
   AND NOT ('POST' = ANY (menu_verbs));
