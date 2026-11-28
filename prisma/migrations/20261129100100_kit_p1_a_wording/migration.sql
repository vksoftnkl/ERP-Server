-- ═══════════════════════════════════════════════════════════════════════════
--  Kit phase 1, Phase A: review fix batch, the wording rows      2026-11-28
--  Folder: prisma/migrations/20261129100100_kit_p1_a_wording/
--  (share copies: Shared/Prathap/inventory/sql/20261129100100_kit_p1_a_wording.sql
--  and Shared/Prathap/admin/sql/kit-p1-a-wording-migration.sql, run by
--  run-kit-p1-a-wording-apply.sh, checked by kit-p1-a-wording-assert.sql).
--
--  Fix batch: Shared/Prathap/inventory/kit-repack/fix-batch-kit-p1-a-2026-11-28.md,
--  section DB (the user: go, all of it, 2026-11-28). Sorts after
--  20261129100000_kit_p1_made_from. Rows only: no table, column, index,
--  CHECK, function or trigger changes, so no Prisma fragment changes.
--
--  fixed.error_message, 4 new codes ({name} values are filled by the server
--  from each error's params; the filler drops a name it cannot fill):
--    ITEM_IN_USE                  item delete refused, something still uses
--                                 the item (it never had a row). params: what
--                                 (the reference label of
--                                 items-master.service.ts ITEM_DELETE_REFERENCES,
--                                 or the packing-list one), count.
--    ITEM_SCRAP_OF_SELF           Scrap of = the item itself (was
--                                 ITEM_RECIPE_INPUT_SELF). params: item.
--    ITEM_RECIPE_IS_HAMPER_INPUT  an item that goes into a hamper is given a
--                                 hamper recipe of its own (was
--                                 ITEM_RECIPE_INPUT_IS_HAMPER). params: item,
--                                 hamper.
--    ITEM_RECIPE_INPUT_NO_STOCK   an input whose Stock policy is "No stock of
--                                 its own" (NIT 6). params: input.
--  No ITEM_RECIPE_QTY_TOO_SMALL (NIT 10): once the server rounds iri_qty to
--  6 dp and iri_loss_pct to 4 dp before its checks, ITEM_RECIPE_QTY_INVALID
--  ("Each input needs a qty above 0.") and ITEM_RECIPE_LOSS_INVALID ("Allowed
--  loss must be from 0 to below 100 %.") already say what is wrong.
--  ITEM_RECIPE_INPUT_SELF and ITEM_RECIPE_INPUT_IS_HAMPER keep their words
--  (their own cases are unchanged).
--
--  fixed.error_message_catalogue: 2026-11-29.1 -> 2026-11-29.2, row count =
--  the active rows (1053 -> 1057 on dev).
--
--  Seed file carrying the same rows: prisma/seed/Error_Messages.json (version
--  2026-11-29.2). Re-runnable: run twice, or after the boot seed has loaded
--  that file, it changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('ITEM_IN_USE', '', 'en', 'Item still in use', 'This item is still in {what} ({count}).', 'Take it out of those first (stock: sell or adjust it to 0), then try again.')
    ,('ITEM_SCRAP_OF_SELF', '', 'en', 'Scrap of itself', '{item} cannot be the scrap of itself.', 'Pick the item it comes from, or clear Scrap of.')
    ,('ITEM_RECIPE_IS_HAMPER_INPUT', '', 'en', 'One level only', '{item} goes into {hamper}, so it may be a pack, never a hamper.', 'Tick "A pack of its input" and keep one input, or take it out of {hamper} first.')
    ,('ITEM_RECIPE_INPUT_NO_STOCK', '', 'en', 'Input not allowed', '{input} has no stock of its own, so it cannot go into another item.', 'Pick another input, or change its Stock policy first.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-11-29.2',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-11-29.2';
