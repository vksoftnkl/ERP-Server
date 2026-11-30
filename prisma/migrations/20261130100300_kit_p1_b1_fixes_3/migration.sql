-- ═══════════════════════════════════════════════════════════════════════════
--  Kit phase 1, Phase B1 fix batch 2 (DB part)                      2026-11-30
--  Folder: prisma/migrations/20261130100300_kit_p1_b1_fixes_3/ (share copies:
--  Shared/Prathap/inventory/sql/20261130100300_kit_p1_b1_fixes_3.sql and
--  Shared/Prathap/admin/sql/kit-p1-b1-fixes-3-migration.sql, run by
--  run-kit-p1-b1-fixes-3-apply.sh, checked by kit-p1-b1-fixes-3-assert.sql).
--
--  Section "DB (db-schema)" of inventory/kit-repack/
--  fix-batch-2-kit-p1-b1-2026-11-30.md, items E1-E3 (the user's answers
--  V1-V4, 2026-11-30, all as recommended). Sorts after
--  20261130100200_kit_p1_b1_fixes_2, which is applied on dev and is not
--  edited. Every name and value below was read from the live dev DB on
--  2026-11-30.
--
--   1 · E1 (V1): stock.stock_conversion's ck_scv_totals loses its
--       scv_packing_value >= 0 term, so the header may store the signed
--       packing value. A made line's value is ROUND(cost rate (6 dp) x qty,
--       2); its packing is that value less what its inputs put in, so past a
--       qty of 10,000 the rate's rounding can leave the packing at -0.01
--       (packing rate 0, inputs 1,000.00, qty 30,000). The lines and the SCV
--       voucher (DR PACKING_CHARGES / CR INVENTORY 0.01) already carry it;
--       the old check refused the header row (a 500). The other six
--       terms are kept exactly: scv_line_count, scv_made_qty,
--       scv_input_value, scv_scrap_value, scv_written_off_value and
--       scv_made_value stay >= 0.
--       The header is LIST-partitioned by scv_acc_year (4 partitions on dev,
--       2024-2025 .. 2027-2028, each holding ck_scv_totals as inherited, not
--       local). The check is dropped and added on the parent, which carries
--       it to every partition; partitions made later by
--       public.ensure_acc_year_partitions (CREATE TABLE ... PARTITION OF)
--       take it from the parent. Validated on add: the old check was
--       stricter, so no stored row can break the new one. A value-shape
--       relaxation, so offline-safe: every row the old check let in, the new
--       one lets in too. (A -0.01 header made at a branch that has this
--       migration needs the cloud DB to have it too before it syncs.)
--   2 · E2 (V4 b) wording (notes 120), catalogue 2026-11-30.1 ->
--       2026-11-30.2 (1099 -> 1100 rows):
--         SCV_ITEM_INACTIVE (422, items.N.itemId): a made item missing,
--           deleted or switched off after its draft, refused at /validate,
--           /save and /post (a deleted or inactive item no longer reads as
--           SCV_ITEM_NO_RECIPE). {item}. Title as COST_BULK_INACTIVE.
--       prisma/seed/Error_Messages.json carries the same row and version.
--   3 · E3, a correction to 20261130100200 (applied, not edited, so its
--       checksum stands): its section 3 says the server sends
--       SCV_SCRAP_ABOVE_INPUT's {scrapValue} / {outValue} "as plain
--       numbers". They are en-IN money text, two decimals with Indian
--       grouping ("1,000.00", "3,600.00"). The words carry the rupee sign,
--       so the row itself is right as it is: nothing to change here.
--
--  prisma/stocks/stockConversion.prisma's check list says the same (Prisma
--  holds no CHECK, so no schema change). No function, no trigger, no table:
--  the db_table_master registry is untouched.
--  Re-runnable: applied twice in one transaction the second run changes
--  nothing. On a fresh database (the seeds run after the migrations) the
--  catalogue row is absent here and comes from the seed.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1 · E1 (V1): ck_scv_totals without the packing term ──────────────────
ALTER TABLE stock.stock_conversion
    DROP CONSTRAINT IF EXISTS ck_scv_totals,
    ADD CONSTRAINT ck_scv_totals CHECK (scv_line_count >= 0 AND scv_made_qty >= 0 AND scv_input_value >= 0
                                        AND scv_scrap_value >= 0
                                        AND scv_written_off_value >= 0 AND scv_made_value >= 0);

-- every partition holds the parent's check, inherited and validated
DO $check$
DECLARE
    v_def  text;
    v_cols text;
    v_bad  text;
BEGIN
    SELECT pg_get_constraintdef(con.oid),
           (SELECT string_agg(a.attname, ',' ORDER BY a.attname)
              FROM pg_attribute a
             WHERE a.attrelid = con.conrelid AND a.attnum = ANY (con.conkey))
      INTO v_def, v_cols
      FROM pg_constraint con
     WHERE con.conrelid = 'stock.stock_conversion'::regclass
       AND con.conname = 'ck_scv_totals'
       AND con.contype = 'c'
       AND con.convalidated;
    IF v_cols IS DISTINCT FROM 'scv_input_value,scv_line_count,scv_made_qty,scv_made_value,scv_scrap_value,scv_written_off_value' THEN
        RAISE EXCEPTION 'Kit phase 1 B1 fixes 3: stock.stock_conversion ck_scv_totals reads columns [%], expected the six totals without scv_packing_value.', v_cols;
    END IF;

    SELECT string_agg(i.inhrelid::regclass::text, ', ' ORDER BY i.inhrelid::regclass::text)
      INTO v_bad
      FROM pg_inherits i
     WHERE i.inhparent = 'stock.stock_conversion'::regclass
       AND (SELECT count(*)
              FROM pg_constraint con
             WHERE con.conrelid = i.inhrelid
               AND con.conname = 'ck_scv_totals'
               AND con.contype = 'c'
               AND con.convalidated
               AND con.coninhcount >= 1
               AND NOT con.conislocal
               AND pg_get_constraintdef(con.oid) = v_def) <> 1;
    IF v_bad IS NOT NULL THEN
        RAISE EXCEPTION USING
            MESSAGE = format('Kit phase 1 B1 fixes 3: these partitions do not carry the parent''s ck_scv_totals: %s.', v_bad),
            HINT = 'A partition with its own (local) ck_scv_totals keeps it when the parent''s is dropped. Drop the local one on that partition by a migration, then deploy again.';
    END IF;
END
$check$;


-- ── 2 · E2 (V4 b): wording row (notes 120), catalogue 2026-11-30.2 ───────
-- {item} is filled by the server.
INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('SCV_ITEM_INACTIVE', '', 'en', 'Item switched off', '{item} is switched off or deleted.', 'Remove the line, or switch the item on in its card.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-11-30.2',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-11-30.2';
