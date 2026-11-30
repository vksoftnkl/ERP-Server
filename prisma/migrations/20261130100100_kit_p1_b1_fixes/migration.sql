-- ═══════════════════════════════════════════════════════════════════════════
--  Kit phase 1, Phase B1 fixes (DB part)                            2026-11-28
--  Folder: prisma/migrations/20261130100100_kit_p1_b1_fixes/ (share copies:
--  Shared/Prathap/inventory/sql/20261130100100_kit_p1_b1_fixes.sql and
--  Shared/Prathap/admin/sql/kit-p1-b1-fixes-migration.sql, run by
--  run-kit-p1-b1-fixes-apply.sh, checked by kit-p1-b1-fixes-assert.sql).
--
--  Found by nestjs-backend while building the B1 server
--  (src/modules/stocks/stock-conversion/); the user OKed this fix on
--  2026-11-28. Sorts after 20261130100000_kit_p1_b1_stock_conversion, which is
--  applied on dev and is not edited. Every id, name and value below was read
--  from the live dev DB on 2026-11-28.
--
--   1 · grid 228 POPUP - MADE STOCK TO BREAK (the Break batch picker, F3).
--       The grid runner (configured-grid-sql/run) takes the first top-level
--       FROM of the main SELECT as the grid's anchor table and refuses a query
--       that does not name it. 20261130100000 shipped "FROM (SELECT ...) b",
--       which names none, so every run was refused: GRID_RUN_SQL_INVALID
--       "Configured query must reference  table". The per-lot stock subquery
--       moves word for word into a CTE (WITH lot_stock AS (...) SELECT ...
--       FROM lot_stock b ...), the house form of grids 201 / 202 / 212-224,
--       and the anchor becomes lot_stock. Unchanged: the 15 columns, the
--       tokens (icompany_id, ibranch_id, igodown_id; compared as text, never
--       cast), the rows and their order. It lists SALEABLE lots with stock > 0
--       in the godown, of items with a live Made from. Made by = the latest
--       POSTED Make of this branch that made the lot. Lots no Make of this
--       branch made come last, with Made by blank. The description and the
--       columns stay as they are.
--       The SQL moves only while it holds the text 20261130100000 shipped
--       (white space folded). Already the new text = nothing to do. Grid
--       absent = skipped (Grid_Details.sql carries the new row). Any other
--       text (edited on this site) = left as is, with a NOTICE. The grid SQL
--       holds no comment marker.
--   2 · wording (notes 120): the 2 rows prisma/seed/Error_Messages.json
--       (2026-11-29.5, 1096 rows) already carries.
--         SCV_NUMBER_TAKEN: another save took the entry's per-device number at
--           the same moment (ux_scv_slno / ux_scv_refno, mapped back from the
--           partition's own index name).
--         SCV_SCRAP_FROM_INVALID, variant rule=MISSING: a scrap line of a Make
--           with several inputs names no From input ({item}).
--       Words as the user chose them on 2026-11-28 (plainer than the first
--       draft: + "If it repeats, call support."; "Pick the input"; "came from").
--       Catalogue 2026-11-29.4 -> 2026-11-29.5.
--
--  prisma/seed/Grid_Details.sql carries the new grid 228 SQL, and
--  Error_Messages.json the two rows. Data only: no DDL, no Prisma change, no
--  function or trigger. Re-runnable: applied twice in one transaction the
--  second run changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1 · grid 228: the lot stock subquery becomes the CTE lot_stock ────────
DO $mig$
DECLARE
    v_old_sql text := $old$SELECT i.item_name_en,
       COALESCE(i.item_code, '') AS item_code,
       COALESCE(u.unit_name, '') AS unit_name,
       COALESCE(l.slt_batch_no, '') AS batch_no,
       CASE WHEN l.slt_expiry_date IS NULL THEN '' ELSE to_char(l.slt_expiry_date, 'DD-MM-YYYY') END AS expiry_text,
       b.on_hand AS stock_qty,
       CASE WHEN mk.scv_id IS NULL THEN ''
            ELSE mk.scv_refno || ' · ' || to_char(mk.scv_doc_date, 'DD-MM-YYYY') END AS made_by_text,
       COALESCE(mk.scvi_cost_rate, 0) AS cost_rate,
       i.item_id,
       b.sbl_lot_id AS lot_id,
       bu.iuc_id AS base_uom_id,
       mk.scv_id AS src_conversion_id,
       mk.scv_acc_year AS src_acc_year,
       mk.scvi_id AS src_line_id,
       CASE WHEN mk.scv_id IS NULL THEN 0 ELSE 1 END AS made_here
  FROM (SELECT s.sbl_item_id, s.sbl_lot_id, SUM(s.sbl_on_hand_qty) AS on_hand
          FROM stock.stock_balance s
         WHERE s.sbl_is_deleted = false
           AND s.sbl_bucket = 'SALEABLE'
           AND s.sbl_lot_id IS NOT NULL
           AND s.sbl_company_id::text = 'icompany_id'
           AND s.sbl_branch_id::text = 'ibranch_id'
           AND s.sbl_godown_id::text = 'igodown_id'
         GROUP BY s.sbl_item_id, s.sbl_lot_id
        HAVING SUM(s.sbl_on_hand_qty) > 0) b
  JOIN inventory.item_master i ON i.item_id = b.sbl_item_id
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN stock.stock_lot l ON l.slt_id = b.sbl_lot_id
  LEFT JOIN inventory.item_unit_conversion bu ON bu.iuc_item_id = i.item_id
                                             AND bu.iuc_is_base_unit = true
                                             AND bu.iuc_is_active = true
                                             AND bu.iuc_is_deleted = false
  LEFT JOIN LATERAL (SELECT h.scv_id, h.scv_acc_year, h.scv_refno, h.scv_doc_date, x.scvi_id, x.scvi_cost_rate
                       FROM stock.stock_conversion_item x
                       JOIN stock.stock_conversion h ON h.scv_id = x.scvi_conversion_id
                                                    AND h.scv_acc_year = x.scvi_acc_year
                      WHERE x.scvi_lot_id = b.sbl_lot_id
                        AND x.scvi_item_id = b.sbl_item_id
                        AND x.scvi_is_deleted = false
                        AND h.scv_mode = 'MAKE'
                        AND h.scv_status = 'POSTED'
                        AND h.scv_is_deleted = false
                        AND h.scv_branch_id::text = 'ibranch_id'
                      ORDER BY h.scv_doc_date DESC, h.scv_doc_datetime DESC
                      LIMIT 1) mk ON true
 WHERE i.item_is_deleted = false
   AND EXISTS (SELECT 1
                 FROM inventory.item_recipe_input r
                WHERE r.iri_item_id = i.item_id
                  AND r.iri_is_deleted = false
                  AND r.iri_is_active = true)
 ORDER BY CASE WHEN mk.scv_id IS NULL THEN 1 ELSE 0 END, i.item_name_en, l.slt_expiry_date NULLS LAST, COALESCE(l.slt_batch_no, '')$old$;
    v_new_sql text := $new$WITH lot_stock AS (
    SELECT s.sbl_item_id,
           s.sbl_lot_id,
           SUM(s.sbl_on_hand_qty) AS on_hand
      FROM stock.stock_balance s
     WHERE s.sbl_is_deleted = false
       AND s.sbl_bucket = 'SALEABLE'
       AND s.sbl_lot_id IS NOT NULL
       AND s.sbl_company_id::text = 'icompany_id'
       AND s.sbl_branch_id::text = 'ibranch_id'
       AND s.sbl_godown_id::text = 'igodown_id'
     GROUP BY s.sbl_item_id, s.sbl_lot_id
    HAVING SUM(s.sbl_on_hand_qty) > 0
)
SELECT i.item_name_en,
       COALESCE(i.item_code, '') AS item_code,
       COALESCE(u.unit_name, '') AS unit_name,
       COALESCE(l.slt_batch_no, '') AS batch_no,
       CASE WHEN l.slt_expiry_date IS NULL THEN '' ELSE to_char(l.slt_expiry_date, 'DD-MM-YYYY') END AS expiry_text,
       b.on_hand AS stock_qty,
       CASE WHEN mk.scv_id IS NULL THEN ''
            ELSE mk.scv_refno || ' · ' || to_char(mk.scv_doc_date, 'DD-MM-YYYY') END AS made_by_text,
       COALESCE(mk.scvi_cost_rate, 0) AS cost_rate,
       i.item_id,
       b.sbl_lot_id AS lot_id,
       bu.iuc_id AS base_uom_id,
       mk.scv_id AS src_conversion_id,
       mk.scv_acc_year AS src_acc_year,
       mk.scvi_id AS src_line_id,
       CASE WHEN mk.scv_id IS NULL THEN 0 ELSE 1 END AS made_here
  FROM lot_stock b
  JOIN inventory.item_master i ON i.item_id = b.sbl_item_id
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN stock.stock_lot l ON l.slt_id = b.sbl_lot_id
  LEFT JOIN inventory.item_unit_conversion bu ON bu.iuc_item_id = i.item_id
                                             AND bu.iuc_is_base_unit = true
                                             AND bu.iuc_is_active = true
                                             AND bu.iuc_is_deleted = false
  LEFT JOIN LATERAL (SELECT h.scv_id, h.scv_acc_year, h.scv_refno, h.scv_doc_date, x.scvi_id, x.scvi_cost_rate
                       FROM stock.stock_conversion_item x
                       JOIN stock.stock_conversion h ON h.scv_id = x.scvi_conversion_id
                                                    AND h.scv_acc_year = x.scvi_acc_year
                      WHERE x.scvi_lot_id = b.sbl_lot_id
                        AND x.scvi_item_id = b.sbl_item_id
                        AND x.scvi_is_deleted = false
                        AND h.scv_mode = 'MAKE'
                        AND h.scv_status = 'POSTED'
                        AND h.scv_is_deleted = false
                        AND h.scv_branch_id::text = 'ibranch_id'
                      ORDER BY h.scv_doc_date DESC, h.scv_doc_datetime DESC
                      LIMIT 1) mk ON true
 WHERE i.item_is_deleted = false
   AND EXISTS (SELECT 1
                 FROM inventory.item_recipe_input r
                WHERE r.iri_item_id = i.item_id
                  AND r.iri_is_deleted = false
                  AND r.iri_is_active = true)
 ORDER BY CASE WHEN mk.scv_id IS NULL THEN 1 ELSE 0 END, i.item_name_en, l.slt_expiry_date NULLS LAST, COALESCE(l.slt_batch_no, '')$new$;
    r         fixed.grid_details%ROWTYPE;
BEGIN
    SELECT * INTO r
      FROM fixed.grid_details g
     WHERE g.grid_id = 228
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20261130100100: grid 228 is not here (Grid_Details.sql carries the new row). Skipped.';
        RETURN;
    END IF;
    IF r.grid_name IS DISTINCT FROM 'POPUP - MADE STOCK TO BREAK' THEN
        RAISE NOTICE '20261130100100: grid 228 is "%", not POPUP - MADE STOCK TO BREAK. Left as is.', r.grid_name;
        RETURN;
    END IF;
    IF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_new_sql, '\s+', ' ', 'g') THEN
        NULL;
    ELSIF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_old_sql, '\s+', ' ', 'g') THEN
        UPDATE fixed.grid_details
           SET grid_sql         = v_new_sql,
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 228;
    ELSE
        RAISE NOTICE '20261130100100: grid 228 SQL is not the text 20261130100000 shipped (edited since?). Left as is.';
    END IF;
END
$mig$;


-- ── 2 · wording rows (notes 120), catalogue 2026-11-29.5 ──────────────────
-- {item} is filled by the server. The rule=MISSING row is picked by the
-- error's own rule key (error-wording.ts: <key>=<value> before the plain row).
INSERT INTO fixed.error_message AS e
    (erm_code, erm_variant, erm_lang, erm_title, erm_line, erm_todo)
VALUES
     ('SCV_NUMBER_TAKEN', '', 'en', 'Number taken', 'Another entry took this number at the same moment.', 'Save again. If it repeats, call support.')
    ,('SCV_SCRAP_FROM_INVALID', 'rule=MISSING', 'en', 'Pick the input', '{item} does not say which input it came from.', 'Pick its input in From input.')
ON CONFLICT (erm_code, erm_variant, erm_lang) DO UPDATE
   SET erm_title       = EXCLUDED.erm_title,
       erm_line        = EXCLUDED.erm_line,
       erm_todo        = EXCLUDED.erm_todo,
       erm_is_active   = true,
       erm_modified_on = now()
 WHERE (e.erm_title, e.erm_line, e.erm_todo, e.erm_is_active)
       IS DISTINCT FROM (EXCLUDED.erm_title, EXCLUDED.erm_line, EXCLUDED.erm_todo, true);

UPDATE fixed.error_message_catalogue
   SET emc_version   = '2026-11-29.5',
       emc_row_count = (SELECT count(*) FROM fixed.error_message WHERE erm_is_active),
       emc_loaded_on = now()
 WHERE emc_id = 1
   AND emc_version < '2026-11-29.5';
