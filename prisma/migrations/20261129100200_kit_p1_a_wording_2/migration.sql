-- ═══════════════════════════════════════════════════════════════════════════
--  Kit phase 1, Phase A: review fix batch 2, item N5, one wording row  2026-11-28
--  Folder: prisma/migrations/20261129100200_kit_p1_a_wording_2/
--  (share copies: Shared/Prathap/inventory/sql/20261129100200_kit_p1_a_wording_2.sql
--  and Shared/Prathap/admin/sql/kit-p1-a-wording-2-migration.sql, run by
--  run-kit-p1-a-wording-2-apply.sh, checked by kit-p1-a-wording-2-assert.sql).
--
--  Fix batch: Shared/Prathap/inventory/kit-repack/fix-batch-kit-p1-a-2026-11-28.md,
--  section "Batch 2", N5 (the user: go, all of it, 2026-11-28). Sorts after
--  20261129100100_kit_p1_a_wording. Rows only: no table, column, index,
--  CHECK, function or trigger changes, so no Prisma fragment changes.
--
--  fixed.error_message, 1 new row: a VARIANT of ITEM_IN_USE,
--  erm_variant = 'field=item_stock_policy'. The server's wording lookup
--  (src/common/error-wording/error-wording.ts, pick()) tries a field=<name>
--  row first, matched on the error's own `field`, then <key>=<value>, then
--  <key>=*, then the plain row. The Stock policy refusal
--  (item-recipe.service.ts, NIT 6: turning an item into "No stock of its own"
--  while live Made from recipes of other items take it as an input) already
--  goes out as 409 ITEM_IN_USE with field 'item_stock_policy' and params
--  { what, count }, so it reads this row with NO server change. The delete's
--  ITEM_IN_USE (field 'item_id') keeps the plain row. {count} = the number of
--  other items whose Made from takes this item (the filler drops it, with
--  the space before it, if it is ever missing).
--
--  fixed.error_message_catalogue: 2026-11-29.2 -> 2026-11-29.3, row count =
--  the active rows (1057 -> 1058 on dev).
--
--  Seed file carrying the same row: prisma/seed/Error_Messages.json (version
--  2026-11-29.3). Re-runnable: run twice, or after the boot seed has loaded
--  that file, it changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('ITEM_IN_USE', 'field=item_stock_policy', 'en', 'Still an input', 'This item is still an input of {count} recipe(s) of other items, so it must keep stock of its own.', 'Take it out of those recipes first, or keep its Stock policy.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-11-29.3',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-11-29.3';
