-- ════════════════════════════════════════════════════════════════════════════
--  Sticker labels: a unit with decimals counts like any other unit   2026-12-19
--  Folder: prisma/migrations/20261219200000_sticker_labels_decimal_units/
--
--  Owner 19-12: Sticker Printing must turn the received quantity into labels
--  whatever the label unit's Decimal Count (0 or more). Before, a Def unit
--  with decimals (kg, litre, or a Pcs / Bag made with the new-unit default of
--  3 decimals) gave 1 label for the whole batch.
--
--   1 · grid 224 POPUP - STICKER SOURCE DOCUMENTS (the Ctrl+O picker):
--       the purchase need's CASE loses its line
--           WHEN it.def_decimals > 0 THEN 1
--       so Labels = GREATEST(1, floor(round(base / def_factor, 6))) for every
--       unit: 10 kg → 10, 2.5 kg → 2, 0.75 kg → 1. Nothing else in the SQL
--       changes (def_decimals is still selected, now unused). The server's
--       neededLabels (sticker-doc-source.service.ts) changes with it, so the
--       picker, the loaded lines and the "left" check agree.
--       The description's "(1 when that unit has decimals)" says the new rule.
--       Removed only when the line is there exactly once; else left as is
--       (NOTICE). Re-runnable: a second run changes nothing.
--
--  No table, column, index, CHECK, function or trigger: no Db_Table_Master
--  row, no ensure_acc_year_partitions change, no Prisma change. Seed file
--  carrying the same row (ON CONFLICT DO NOTHING, so an existing database
--  needs this migration): Grid_Details.sql, changed with it.
-- ════════════════════════════════════════════════════════════════════════════

DO $mig$
DECLARE
    v_line     constant text := '\n[ \t]*WHEN it\.def_decimals > 0 THEN 1[ \t]*\n';
    v_old_desc constant text := '(1 when that unit has decimals)';
    v_new_desc constant text := '(a unit with decimals the same: 10 kg gives 10)';
    r          fixed.grid_details%ROWTYPE;
    v_hits     integer;
    v_sql      text;
    v_desc     text;
BEGIN
    SELECT * INTO r
      FROM fixed.grid_details g
     WHERE g.grid_id = 224
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20261219200000: grid 224 is not here (fresh database: Grid_Details.sql carries the new row). Skipped.';
        RETURN;
    END IF;
    IF r.grid_name IS DISTINCT FROM 'POPUP - STICKER SOURCE DOCUMENTS' THEN
        RAISE NOTICE '20261219200000: grid 224 is "%", not POPUP - STICKER SOURCE DOCUMENTS. Left as is.', r.grid_name;
        RETURN;
    END IF;

    v_sql  := r.grid_sql;
    v_desc := r.grid_description;
    SELECT count(*) INTO v_hits FROM regexp_matches(coalesce(v_sql, ''), v_line, 'g');
    IF v_hits = 1 THEN
        v_sql := regexp_replace(v_sql, v_line, E'\n');
    ELSIF v_hits = 0 THEN
        RAISE NOTICE '20261219200000: grid 224 has no "WHEN it.def_decimals > 0 THEN 1" line (already done?). SQL left as is.';
    ELSE
        RAISE NOTICE '20261219200000: grid 224 has % "WHEN it.def_decimals > 0 THEN 1" lines (edited since?). SQL left as is.', v_hits;
    END IF;
    IF position(v_old_desc IN coalesce(v_desc, '')) > 0 THEN
        v_desc := replace(v_desc, v_old_desc, v_new_desc);
    END IF;

    IF v_sql IS DISTINCT FROM r.grid_sql
    OR v_desc IS DISTINCT FROM r.grid_description THEN
        UPDATE fixed.grid_details
           SET grid_sql         = v_sql,
               grid_description = v_desc,
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 224;
        RAISE NOTICE '20261219200000: grid 224 updated (decimal units count like any unit).';
    END IF;
END
$mig$;
