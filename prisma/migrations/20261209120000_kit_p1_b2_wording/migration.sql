-- ════════════════════════════════════════════════════════════════════════════
--  Kit phase 1 B2: the wording of a Make's wrong-unit sticker refusal   2026-12-09
--  Folder: prisma/migrations/20261209120000_kit_p1_b2_wording/
--  (share copies: Shared/Prathap/inventory/sql/20261209120000_kit_p1_b2_wording.sql and
--  Shared/Prathap/admin/sql/kit-p1-b2-wording-migration.sql, run by
--  run-kit-p1-b2-wording-apply.sh, checked by kit-p1-b2-wording-assert.sql).
--
--  Since 20261209110000_kit_p1_b2_fixes (review SHOULD-FIX 2) a Make's labels
--  print in the made line's own unit (scvi_uom_id, normally the base unit),
--  not the item's Def unit. A sticker print sent in another unit is refused
--  with 422 STICKER_DOC_LINE_NOT_ON_DOC, field unitId, rule UNIT, params
--  {doc} {item} (sticker-doc-source.service.ts, checkDocLines; the same rule
--  for every document type today). The rule=UNIT row says "in its default
--  unit only": right for a purchase bill and a shortage receipt, wrong for a
--  Make.
--
--  fixed.error_message, 1 new row: STICKER_DOC_LINE_NOT_ON_DOC rule=MAKE_UNIT
--  {item} {doc}. The rule=UNIT row is left as it is (bill / receipt). The
--  wording lookup (src/common/error-wording/error-wording.ts, pick()) takes a
--  <key>=<value> row on the error's own key, so this row is read once the
--  server sends rule 'MAKE_UNIT' for a Make: one line in checkDocLines,
--  rule: head.docType === 'STOCK_CONVERSION' ? 'MAKE_UNIT' : 'UNIT'.
--  Until then a Make keeps reading the rule=UNIT row, as today.
--
--  fixed.error_message_catalogue: 2026-12-09.1 -> 2026-12-09.2, row count =
--  the active rows (1263 -> 1264 on dev).
--
--  No table, column, index, CHECK, function or trigger: no Db_Table_Master
--  row, no ensure_acc_year_partitions change, no Prisma change. Seed file
--  carrying the same row (changed with this migration by
--  run-kit-p1-b2-wording-apply.sh, never before it): Error_Messages.json
--  (version 2026-12-09.2). Re-runnable: run twice, or after the boot seed has
--  loaded that file, it changes nothing.
-- ════════════════════════════════════════════════════════════════════════════


INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('STICKER_DOC_LINE_NOT_ON_DOC', 'rule=MAKE_UNIT', 'en', 'Wrong unit', '{item} prints from {doc} in the Make line''s own unit only: one label per pack.', 'Load the Make again (Ctrl+O).')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-12-09.2',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-12-09.2';
