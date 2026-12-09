-- ════════════════════════════════════════════════════════════════════════════
--  Kit phase 1, Phase B2 fixes (review 2026-12-09, user decisions 2026-12-09)   2026-12-09
--  Folder: prisma/migrations/20261209110000_kit_p1_b2_fixes/
--  (share copies: Shared/Prathap/inventory/sql/20261209110000_kit_p1_b2_fixes.sql and
--  Shared/Prathap/admin/sql/kit-p1-b2-fixes-migration.sql, run by
--  run-kit-p1-b2-fixes-apply.sh, checked by kit-p1-b2-fixes-assert.sql).
--
--  Review: Shared/Prathap/inventory/kit-repack/review-kit-p1-b2-2026-12-09.md,
--  SHOULD-FIX 3 (and the unit note of SHOULD-FIX 2). Decision 2 of
--  b2-user-decisions-2026-12-09.md: "a count typed on a Make counts even when
--  the item is not ticked Sticker".
--
--   1 · grid 224 POPUP - STICKER SOURCE DOCUMENTS, the Make branch only:
--       need    a POSTED Make's line with Stickers (scvi_stickers) > 0 and a
--               lot counts whether or not its item is ticked Sticker: the
--               tick condition ('isticker_only' = '0' OR it.ticked) and its
--               join to items are gone from the Make branch, so isticker_only
--               no longer filters a Make's labels (needed, printed, state and
--               the "documents with nothing to print left out" filter follow).
--       Lines   a Make's line counts as ticked when its item is ticked
--               Sticker OR its Stickers > 0 (line_counts gains a Make branch
--               read from stock_conversion_item; the purchase part is the same
--               rows as before, doc_type <> STOCK_CONVERSION).
--       Unit    unchanged and correct: Labels = Σ scvi_stickers per item + lot
--               (one label per pack, the line's own base unit scvi_uom_id, as
--               the server prints a Make), Printed = Σ lbjl_labels of the
--               Make's PRINT jobs that did not fail.
--       The purchase branches (PURCHASE_BILL, SHORTAGE_RECEIPT) are untouched:
--       docs, lines, items, alloc, the purchase need, printed, carried,
--       per_doc, shown and the final SELECT are the same text.
--       Swapped only when the live text is the one 20261209100000 left
--       (whitespace aside); else left as is (NOTICE). The description gains
--       the Make rule.
--
--  No table, column, index, CHECK, function or trigger: no Db_Table_Master
--  row, no ensure_acc_year_partitions change, no Prisma change. Seed file
--  carrying the same row (changed with this migration by
--  run-kit-p1-b2-fixes-apply.sh, never before it): Grid_Details.sql.
--  The SAMPLE-PACK-75X50 label design (decision 9) is NOT here: like S-P1 it
--  is a data row installed by docs/print-templates/sticker-samples/
--  sticker-samples-deploy.sql (parent repo), which the same runner runs.
--  Grid SQL holds no comment marker; its tokens are always sent and compared
--  as text, never cast; no timestamp leaves the grid. Re-runnable: applied
--  twice in one transaction the second run changes nothing.
-- ════════════════════════════════════════════════════════════════════════════


-- ── 1 · grid 224: a Make's Stickers count without the item tick ────────────
DO $mig$
DECLARE
    v_old_sql  constant text := $old$WITH docs AS (
    SELECT 'PURCHASE_BILL'::text AS doc_type,
           p.pi_id AS doc_id,
           p.pi_acc_year AS acc_year,
           p.pi_refno AS refno,
           p.pi_doc_date AS doc_date,
           p.pi_supplier_id AS supplier_id,
           p.pi_source_kind::text AS source_kind
      FROM purchase.pur_invoice p
     WHERE p.pi_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND p.pi_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND p.pi_is_deleted = false
       AND p.pi_status = 'POSTED'
       AND 'idoc_type' IN ('', 'PURCHASE_BILL')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(p.pi_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(p.pi_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND ('isupplier_id' = '' OR p.pi_supplier_id::text = 'isupplier_id')
       AND ('idoc_text' = '' OR p.pi_refno ILIKE '%' || 'idoc_text' || '%')
    UNION ALL
    SELECT 'SHORTAGE_RECEIPT'::text,
           r.psr_id,
           r.psr_acc_year,
           r.psr_refno,
           r.psr_doc_date,
           r.psr_supplier_id,
           NULL::text
      FROM purchase.pur_shortage_receipt r
     WHERE r.psr_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND r.psr_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND r.psr_is_deleted = false
       AND r.psr_status = 'POSTED'
       AND 'idoc_type' IN ('', 'SHORTAGE_RECEIPT')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(r.psr_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(r.psr_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND ('isupplier_id' = '' OR r.psr_supplier_id::text = 'isupplier_id')
       AND ('idoc_text' = '' OR r.psr_refno ILIKE '%' || 'idoc_text' || '%')
    UNION ALL
    SELECT 'STOCK_CONVERSION'::text,
           h.scv_id,
           h.scv_acc_year,
           h.scv_refno,
           h.scv_doc_date,
           NULL::uuid,
           NULL::text
      FROM stock.stock_conversion h
     WHERE h.scv_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND h.scv_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND h.scv_is_deleted = false
       AND h.scv_mode = 'MAKE'
       AND h.scv_status = 'POSTED'
       AND 'idoc_type' IN ('', 'STOCK_CONVERSION')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(h.scv_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(h.scv_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND 'isupplier_id' = ''
       AND ('idoc_text' = '' OR h.scv_refno ILIKE '%' || 'idoc_text' || '%')
),
lines AS (
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           l.pii_item_id AS item_id,
           COALESCE(NULLIF(l.pii_to_base_factor, 0), 1) AS factor,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN 'GRN' ELSE 'PURCHASE_BILL' END AS alloc_type,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id ELSE l.pii_id END AS alloc_line_id,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year ELSE l.pii_acc_year END AS alloc_year,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id END AS grn_line_id,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year END AS grn_year
      FROM docs d
      JOIN purchase.pur_invoice_item l
        ON l.pii_pi_id = d.doc_id
       AND l.pii_acc_year = d.acc_year
       AND l.pii_is_deleted = false
     WHERE d.doc_type = 'PURCHASE_BILL'
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           l.psri_item_id,
           COALESCE(NULLIF(l.psri_to_base_factor, 0), 1),
           'SHORTAGE_RECEIPT'::text,
           l.psri_id,
           l.psri_acc_year,
           NULL::uuid,
           NULL::character(9)
      FROM docs d
      JOIN purchase.pur_shortage_receipt_item l
        ON l.psri_psr_id = d.doc_id
       AND l.psri_acc_year = d.acc_year
       AND l.psri_is_deleted = false
     WHERE d.doc_type = 'SHORTAGE_RECEIPT'
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           x.scvi_item_id,
           1::numeric,
           NULL::text,
           NULL::uuid,
           NULL::character(9),
           NULL::uuid,
           NULL::character(9)
      FROM docs d
      JOIN stock.stock_conversion_item x
        ON x.scvi_conversion_id = d.doc_id
       AND x.scvi_acc_year = d.acc_year
       AND x.scvi_is_deleted = false
     WHERE d.doc_type = 'STOCK_CONVERSION'
),
items AS (
    SELECT i.item_id,
           i.item_barcode_sticker AS ticked,
           COALESCE(u.factor, 1) AS def_factor,
           COALESCE(u.decimals, 0) AS def_decimals
      FROM (SELECT DISTINCT item_id FROM lines) x
      JOIN inventory.item_master i ON i.item_id = x.item_id
      LEFT JOIN LATERAL (
            SELECT COALESCE(NULLIF(c.iuc_to_base_factor, 0), 1) AS factor,
                   COALESCE(m.unit_decimal_count, 0) AS decimals
              FROM inventory.item_unit_conversion c
              LEFT JOIN inventory.item_unit_master m ON m.unit_id = c.iuc_unit_id
             WHERE c.iuc_item_id = i.item_id
               AND c.iuc_is_deleted = false
             ORDER BY c.iuc_is_default_unit DESC, c.iuc_is_base_unit DESC, c.iuc_unit_slno
             LIMIT 1) u ON true
),
alloc AS (
    SELECT ln.doc_type,
           ln.doc_id,
           ln.acc_year,
           ln.item_id,
           a.pia_lot_id AS lot_id,
           SUM((a.pia_qty + a.pia_free_qty) * ln.factor) AS base_qty
      FROM lines ln
      JOIN purchase.pur_item_alloc a
        ON a.pia_doc_type = ln.alloc_type
       AND a.pia_line_id = ln.alloc_line_id
       AND a.pia_acc_year = ln.alloc_year
       AND a.pia_is_deleted = false
     WHERE a.pia_bucket = 'SALEABLE'
       AND a.pia_lot_id IS NOT NULL
     GROUP BY ln.doc_type, ln.doc_id, ln.acc_year, ln.item_id, a.pia_lot_id
),
need AS (
    SELECT a.doc_type,
           a.doc_id,
           a.acc_year,
           a.item_id,
           a.lot_id,
           CASE WHEN a.base_qty <= 0 THEN 0
                WHEN it.def_decimals > 0 THEN 1
                ELSE GREATEST(1, floor(round(a.base_qty / it.def_factor, 6)))
           END AS needed
      FROM alloc a
      JOIN items it ON it.item_id = a.item_id
     WHERE 'isticker_only' = '0' OR it.ticked
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           x.scvi_item_id,
           x.scvi_lot_id,
           SUM(x.scvi_stickers)
      FROM docs d
      JOIN stock.stock_conversion_item x
        ON x.scvi_conversion_id = d.doc_id
       AND x.scvi_acc_year = d.acc_year
       AND x.scvi_is_deleted = false
      JOIN items it ON it.item_id = x.scvi_item_id
     WHERE d.doc_type = 'STOCK_CONVERSION'
       AND x.scvi_stickers > 0
       AND x.scvi_lot_id IS NOT NULL
       AND ('isticker_only' = '0' OR it.ticked)
     GROUP BY d.doc_type, d.doc_id, d.acc_year, x.scvi_item_id, x.scvi_lot_id
),
printed AS (
    SELECT k.doc_id,
           k.acc_year,
           l.lbjl_item_id AS item_id,
           l.lbjl_lot_id AS lot_id,
           SUM(l.lbjl_labels) AS labels
      FROM (SELECT DISTINCT doc_type, doc_id, acc_year FROM need) k
      JOIN inventory.label_job j
        ON j.lbj_src_doc_id = k.doc_id
       AND j.lbj_src_acc_year = k.acc_year
       AND j.lbj_src_doc_type = k.doc_type
       AND j.lbj_src_doc_id IS NOT NULL
      JOIN inventory.label_job_line l
        ON l.lbjl_job_id = j.lbj_id
       AND l.lbjl_acc_year = j.lbj_acc_year
     WHERE j.lbj_kind = 'PRINT'
       AND j.lbj_status <> 'FAILED'
       AND l.lbjl_reprint_of_line_id IS NULL
     GROUP BY k.doc_id, k.acc_year, l.lbjl_item_id, l.lbjl_lot_id
),
carried_from AS (
    SELECT DISTINCT ln.doc_id,
           ln.acc_year,
           ln.item_id,
           x.pi_id AS from_id,
           x.pi_acc_year AS from_year
      FROM lines ln
      JOIN purchase.pur_invoice_item xl
        ON xl.pii_src_doc_type = 'GRN'
       AND xl.pii_src_item_id = ln.grn_line_id
       AND xl.pii_src_doc_year = ln.grn_year
       AND xl.pii_src_item_id IS NOT NULL
       AND xl.pii_is_deleted = false
       AND xl.pii_item_id = ln.item_id
      JOIN purchase.pur_invoice x
        ON x.pi_id = xl.pii_pi_id
       AND x.pi_acc_year = xl.pii_acc_year
       AND x.pi_status = 'CANCELLED'
     WHERE ln.grn_line_id IS NOT NULL
       AND x.pi_id <> ln.doc_id
),
carried AS (
    SELECT cf.doc_id,
           cf.acc_year,
           l.lbjl_item_id AS item_id,
           l.lbjl_lot_id AS lot_id,
           SUM(l.lbjl_labels) AS labels
      FROM carried_from cf
      JOIN inventory.label_job j
        ON j.lbj_src_doc_id = cf.from_id
       AND j.lbj_src_acc_year = cf.from_year
       AND j.lbj_src_doc_type = 'PURCHASE_BILL'
       AND j.lbj_src_doc_id IS NOT NULL
      JOIN inventory.label_job_line l
        ON l.lbjl_job_id = j.lbj_id
       AND l.lbjl_acc_year = j.lbj_acc_year
       AND l.lbjl_item_id = cf.item_id
     WHERE j.lbj_kind = 'PRINT'
       AND j.lbj_status <> 'FAILED'
       AND l.lbjl_reprint_of_line_id IS NULL
     GROUP BY cf.doc_id, cf.acc_year, l.lbjl_item_id, l.lbjl_lot_id
),
per_doc AS (
    SELECT n.doc_id,
           n.acc_year,
           SUM(n.needed) AS needed,
           SUM(LEAST(n.needed, COALESCE(p.labels, 0) + COALESCE(c.labels, 0))) AS printed,
           SUM(COALESCE(p.labels, 0) + COALESCE(c.labels, 0)) AS done_all,
           bool_and(COALESCE(p.labels, 0) + COALESCE(c.labels, 0) >= n.needed) AS all_done
      FROM need n
      LEFT JOIN printed p
        ON p.doc_id = n.doc_id
       AND p.acc_year = n.acc_year
       AND p.item_id = n.item_id
       AND p.lot_id = n.lot_id
      LEFT JOIN carried c
        ON c.doc_id = n.doc_id
       AND c.acc_year = n.acc_year
       AND c.item_id = n.item_id
       AND c.lot_id = n.lot_id
     GROUP BY n.doc_id, n.acc_year
),
line_counts AS (
    SELECT ln.doc_id,
           ln.acc_year,
           count(*) AS lines_all,
           count(*) FILTER (WHERE it.ticked) AS lines_ticked
      FROM lines ln
      JOIN items it ON it.item_id = ln.item_id
     GROUP BY ln.doc_id, ln.acc_year
),
shown AS (
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           d.refno,
           d.doc_date,
           d.supplier_id,
           d.source_kind,
           COALESCE(pd.needed, 0)::int AS needed,
           COALESCE(pd.printed, 0)::int AS printed,
           COALESCE(lc.lines_all, 0)::int AS lines_all,
           COALESCE(lc.lines_ticked, 0)::int AS lines_ticked,
           CASE WHEN COALESCE(pd.needed, 0) = 0 THEN 'NONE'
                WHEN COALESCE(pd.done_all, 0) = 0 THEN 'NOT'
                WHEN pd.all_done THEN 'DONE'
                ELSE 'PART'
           END AS state_code
      FROM docs d
      LEFT JOIN per_doc pd
        ON pd.doc_id = d.doc_id
       AND pd.acc_year = d.acc_year
      LEFT JOIN line_counts lc
        ON lc.doc_id = d.doc_id
       AND lc.acc_year = d.acc_year
)
SELECT COALESCE(s.refno, '') AS refno,
       to_char(s.doc_date, 'DD-MM-YYYY') AS doc_date_text,
       CASE WHEN s.doc_type = 'STOCK_CONVERSION' THEN 'Stock Conversion'
            WHEN s.doc_type = 'SHORTAGE_RECEIPT' THEN 'Shortage Receipt'
            WHEN s.source_kind = 'GRN' THEN 'Purchase Entry · from GRN'
            WHEN s.source_kind = 'SISTER_SALE' THEN 'Purchase Entry · sister'
            ELSE 'Purchase Entry'
       END AS type_text,
       COALESCE(sp.sup_name, '') AS supplier_name,
       s.lines_ticked || ' of ' || s.lines_all AS lines_text,
       s.needed,
       s.printed,
       CASE s.state_code WHEN 'NOT' THEN 'Not printed'
                         WHEN 'PART' THEN 'Part · ' || s.printed || ' of ' || s.needed
                         WHEN 'DONE' THEN 'Printed'
                         ELSE 'No labels'
       END AS state_text,
       s.doc_type,
       s.doc_id,
       s.acc_year,
       s.state_code,
       s.source_kind
  FROM shown s
  LEFT JOIN purchase.suppliers sp ON sp.sup_id = s.supplier_id
 WHERE ('isticker_only' = '0' OR s.needed > 0)
   AND (   'ishow' = 'ALL'
        OR ('ishow' = 'NOT' AND s.state_code = 'NOT')
        OR ('ishow' = 'PART' AND s.state_code = 'PART')
        OR ('ishow' = 'DONE' AND s.state_code = 'DONE')
        OR ('ishow' NOT IN ('ALL', 'NOT', 'PART', 'DONE') AND s.state_code IN ('NOT', 'PART')))
 ORDER BY s.doc_date DESC, s.refno DESC$old$;
    v_new_sql  constant text := $new$WITH docs AS (
    SELECT 'PURCHASE_BILL'::text AS doc_type,
           p.pi_id AS doc_id,
           p.pi_acc_year AS acc_year,
           p.pi_refno AS refno,
           p.pi_doc_date AS doc_date,
           p.pi_supplier_id AS supplier_id,
           p.pi_source_kind::text AS source_kind
      FROM purchase.pur_invoice p
     WHERE p.pi_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND p.pi_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND p.pi_is_deleted = false
       AND p.pi_status = 'POSTED'
       AND 'idoc_type' IN ('', 'PURCHASE_BILL')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(p.pi_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(p.pi_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND ('isupplier_id' = '' OR p.pi_supplier_id::text = 'isupplier_id')
       AND ('idoc_text' = '' OR p.pi_refno ILIKE '%' || 'idoc_text' || '%')
    UNION ALL
    SELECT 'SHORTAGE_RECEIPT'::text,
           r.psr_id,
           r.psr_acc_year,
           r.psr_refno,
           r.psr_doc_date,
           r.psr_supplier_id,
           NULL::text
      FROM purchase.pur_shortage_receipt r
     WHERE r.psr_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND r.psr_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND r.psr_is_deleted = false
       AND r.psr_status = 'POSTED'
       AND 'idoc_type' IN ('', 'SHORTAGE_RECEIPT')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(r.psr_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(r.psr_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND ('isupplier_id' = '' OR r.psr_supplier_id::text = 'isupplier_id')
       AND ('idoc_text' = '' OR r.psr_refno ILIKE '%' || 'idoc_text' || '%')
    UNION ALL
    SELECT 'STOCK_CONVERSION'::text,
           h.scv_id,
           h.scv_acc_year,
           h.scv_refno,
           h.scv_doc_date,
           NULL::uuid,
           NULL::text
      FROM stock.stock_conversion h
     WHERE h.scv_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND h.scv_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND h.scv_is_deleted = false
       AND h.scv_mode = 'MAKE'
       AND h.scv_status = 'POSTED'
       AND 'idoc_type' IN ('', 'STOCK_CONVERSION')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(h.scv_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(h.scv_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND 'isupplier_id' = ''
       AND ('idoc_text' = '' OR h.scv_refno ILIKE '%' || 'idoc_text' || '%')
),
lines AS (
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           l.pii_item_id AS item_id,
           COALESCE(NULLIF(l.pii_to_base_factor, 0), 1) AS factor,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN 'GRN' ELSE 'PURCHASE_BILL' END AS alloc_type,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id ELSE l.pii_id END AS alloc_line_id,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year ELSE l.pii_acc_year END AS alloc_year,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id END AS grn_line_id,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year END AS grn_year
      FROM docs d
      JOIN purchase.pur_invoice_item l
        ON l.pii_pi_id = d.doc_id
       AND l.pii_acc_year = d.acc_year
       AND l.pii_is_deleted = false
     WHERE d.doc_type = 'PURCHASE_BILL'
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           l.psri_item_id,
           COALESCE(NULLIF(l.psri_to_base_factor, 0), 1),
           'SHORTAGE_RECEIPT'::text,
           l.psri_id,
           l.psri_acc_year,
           NULL::uuid,
           NULL::character(9)
      FROM docs d
      JOIN purchase.pur_shortage_receipt_item l
        ON l.psri_psr_id = d.doc_id
       AND l.psri_acc_year = d.acc_year
       AND l.psri_is_deleted = false
     WHERE d.doc_type = 'SHORTAGE_RECEIPT'
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           x.scvi_item_id,
           1::numeric,
           NULL::text,
           NULL::uuid,
           NULL::character(9),
           NULL::uuid,
           NULL::character(9)
      FROM docs d
      JOIN stock.stock_conversion_item x
        ON x.scvi_conversion_id = d.doc_id
       AND x.scvi_acc_year = d.acc_year
       AND x.scvi_is_deleted = false
     WHERE d.doc_type = 'STOCK_CONVERSION'
),
items AS (
    SELECT i.item_id,
           i.item_barcode_sticker AS ticked,
           COALESCE(u.factor, 1) AS def_factor,
           COALESCE(u.decimals, 0) AS def_decimals
      FROM (SELECT DISTINCT item_id FROM lines) x
      JOIN inventory.item_master i ON i.item_id = x.item_id
      LEFT JOIN LATERAL (
            SELECT COALESCE(NULLIF(c.iuc_to_base_factor, 0), 1) AS factor,
                   COALESCE(m.unit_decimal_count, 0) AS decimals
              FROM inventory.item_unit_conversion c
              LEFT JOIN inventory.item_unit_master m ON m.unit_id = c.iuc_unit_id
             WHERE c.iuc_item_id = i.item_id
               AND c.iuc_is_deleted = false
             ORDER BY c.iuc_is_default_unit DESC, c.iuc_is_base_unit DESC, c.iuc_unit_slno
             LIMIT 1) u ON true
),
alloc AS (
    SELECT ln.doc_type,
           ln.doc_id,
           ln.acc_year,
           ln.item_id,
           a.pia_lot_id AS lot_id,
           SUM((a.pia_qty + a.pia_free_qty) * ln.factor) AS base_qty
      FROM lines ln
      JOIN purchase.pur_item_alloc a
        ON a.pia_doc_type = ln.alloc_type
       AND a.pia_line_id = ln.alloc_line_id
       AND a.pia_acc_year = ln.alloc_year
       AND a.pia_is_deleted = false
     WHERE a.pia_bucket = 'SALEABLE'
       AND a.pia_lot_id IS NOT NULL
     GROUP BY ln.doc_type, ln.doc_id, ln.acc_year, ln.item_id, a.pia_lot_id
),
need AS (
    SELECT a.doc_type,
           a.doc_id,
           a.acc_year,
           a.item_id,
           a.lot_id,
           CASE WHEN a.base_qty <= 0 THEN 0
                WHEN it.def_decimals > 0 THEN 1
                ELSE GREATEST(1, floor(round(a.base_qty / it.def_factor, 6)))
           END AS needed
      FROM alloc a
      JOIN items it ON it.item_id = a.item_id
     WHERE 'isticker_only' = '0' OR it.ticked
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           x.scvi_item_id,
           x.scvi_lot_id,
           SUM(x.scvi_stickers)
      FROM docs d
      JOIN stock.stock_conversion_item x
        ON x.scvi_conversion_id = d.doc_id
       AND x.scvi_acc_year = d.acc_year
       AND x.scvi_is_deleted = false
     WHERE d.doc_type = 'STOCK_CONVERSION'
       AND x.scvi_stickers > 0
       AND x.scvi_lot_id IS NOT NULL
     GROUP BY d.doc_type, d.doc_id, d.acc_year, x.scvi_item_id, x.scvi_lot_id
),
printed AS (
    SELECT k.doc_id,
           k.acc_year,
           l.lbjl_item_id AS item_id,
           l.lbjl_lot_id AS lot_id,
           SUM(l.lbjl_labels) AS labels
      FROM (SELECT DISTINCT doc_type, doc_id, acc_year FROM need) k
      JOIN inventory.label_job j
        ON j.lbj_src_doc_id = k.doc_id
       AND j.lbj_src_acc_year = k.acc_year
       AND j.lbj_src_doc_type = k.doc_type
       AND j.lbj_src_doc_id IS NOT NULL
      JOIN inventory.label_job_line l
        ON l.lbjl_job_id = j.lbj_id
       AND l.lbjl_acc_year = j.lbj_acc_year
     WHERE j.lbj_kind = 'PRINT'
       AND j.lbj_status <> 'FAILED'
       AND l.lbjl_reprint_of_line_id IS NULL
     GROUP BY k.doc_id, k.acc_year, l.lbjl_item_id, l.lbjl_lot_id
),
carried_from AS (
    SELECT DISTINCT ln.doc_id,
           ln.acc_year,
           ln.item_id,
           x.pi_id AS from_id,
           x.pi_acc_year AS from_year
      FROM lines ln
      JOIN purchase.pur_invoice_item xl
        ON xl.pii_src_doc_type = 'GRN'
       AND xl.pii_src_item_id = ln.grn_line_id
       AND xl.pii_src_doc_year = ln.grn_year
       AND xl.pii_src_item_id IS NOT NULL
       AND xl.pii_is_deleted = false
       AND xl.pii_item_id = ln.item_id
      JOIN purchase.pur_invoice x
        ON x.pi_id = xl.pii_pi_id
       AND x.pi_acc_year = xl.pii_acc_year
       AND x.pi_status = 'CANCELLED'
     WHERE ln.grn_line_id IS NOT NULL
       AND x.pi_id <> ln.doc_id
),
carried AS (
    SELECT cf.doc_id,
           cf.acc_year,
           l.lbjl_item_id AS item_id,
           l.lbjl_lot_id AS lot_id,
           SUM(l.lbjl_labels) AS labels
      FROM carried_from cf
      JOIN inventory.label_job j
        ON j.lbj_src_doc_id = cf.from_id
       AND j.lbj_src_acc_year = cf.from_year
       AND j.lbj_src_doc_type = 'PURCHASE_BILL'
       AND j.lbj_src_doc_id IS NOT NULL
      JOIN inventory.label_job_line l
        ON l.lbjl_job_id = j.lbj_id
       AND l.lbjl_acc_year = j.lbj_acc_year
       AND l.lbjl_item_id = cf.item_id
     WHERE j.lbj_kind = 'PRINT'
       AND j.lbj_status <> 'FAILED'
       AND l.lbjl_reprint_of_line_id IS NULL
     GROUP BY cf.doc_id, cf.acc_year, l.lbjl_item_id, l.lbjl_lot_id
),
per_doc AS (
    SELECT n.doc_id,
           n.acc_year,
           SUM(n.needed) AS needed,
           SUM(LEAST(n.needed, COALESCE(p.labels, 0) + COALESCE(c.labels, 0))) AS printed,
           SUM(COALESCE(p.labels, 0) + COALESCE(c.labels, 0)) AS done_all,
           bool_and(COALESCE(p.labels, 0) + COALESCE(c.labels, 0) >= n.needed) AS all_done
      FROM need n
      LEFT JOIN printed p
        ON p.doc_id = n.doc_id
       AND p.acc_year = n.acc_year
       AND p.item_id = n.item_id
       AND p.lot_id = n.lot_id
      LEFT JOIN carried c
        ON c.doc_id = n.doc_id
       AND c.acc_year = n.acc_year
       AND c.item_id = n.item_id
       AND c.lot_id = n.lot_id
     GROUP BY n.doc_id, n.acc_year
),
line_counts AS (
    SELECT ln.doc_id,
           ln.acc_year,
           count(*) AS lines_all,
           count(*) FILTER (WHERE it.ticked) AS lines_ticked
      FROM lines ln
      JOIN items it ON it.item_id = ln.item_id
     WHERE ln.doc_type <> 'STOCK_CONVERSION'
     GROUP BY ln.doc_id, ln.acc_year
    UNION ALL
    SELECT d.doc_id,
           d.acc_year,
           count(*),
           count(*) FILTER (WHERE it.ticked OR x.scvi_stickers > 0)
      FROM docs d
      JOIN stock.stock_conversion_item x
        ON x.scvi_conversion_id = d.doc_id
       AND x.scvi_acc_year = d.acc_year
       AND x.scvi_is_deleted = false
      JOIN items it ON it.item_id = x.scvi_item_id
     WHERE d.doc_type = 'STOCK_CONVERSION'
     GROUP BY d.doc_id, d.acc_year
),
shown AS (
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           d.refno,
           d.doc_date,
           d.supplier_id,
           d.source_kind,
           COALESCE(pd.needed, 0)::int AS needed,
           COALESCE(pd.printed, 0)::int AS printed,
           COALESCE(lc.lines_all, 0)::int AS lines_all,
           COALESCE(lc.lines_ticked, 0)::int AS lines_ticked,
           CASE WHEN COALESCE(pd.needed, 0) = 0 THEN 'NONE'
                WHEN COALESCE(pd.done_all, 0) = 0 THEN 'NOT'
                WHEN pd.all_done THEN 'DONE'
                ELSE 'PART'
           END AS state_code
      FROM docs d
      LEFT JOIN per_doc pd
        ON pd.doc_id = d.doc_id
       AND pd.acc_year = d.acc_year
      LEFT JOIN line_counts lc
        ON lc.doc_id = d.doc_id
       AND lc.acc_year = d.acc_year
)
SELECT COALESCE(s.refno, '') AS refno,
       to_char(s.doc_date, 'DD-MM-YYYY') AS doc_date_text,
       CASE WHEN s.doc_type = 'STOCK_CONVERSION' THEN 'Stock Conversion'
            WHEN s.doc_type = 'SHORTAGE_RECEIPT' THEN 'Shortage Receipt'
            WHEN s.source_kind = 'GRN' THEN 'Purchase Entry · from GRN'
            WHEN s.source_kind = 'SISTER_SALE' THEN 'Purchase Entry · sister'
            ELSE 'Purchase Entry'
       END AS type_text,
       COALESCE(sp.sup_name, '') AS supplier_name,
       s.lines_ticked || ' of ' || s.lines_all AS lines_text,
       s.needed,
       s.printed,
       CASE s.state_code WHEN 'NOT' THEN 'Not printed'
                         WHEN 'PART' THEN 'Part · ' || s.printed || ' of ' || s.needed
                         WHEN 'DONE' THEN 'Printed'
                         ELSE 'No labels'
       END AS state_text,
       s.doc_type,
       s.doc_id,
       s.acc_year,
       s.state_code,
       s.source_kind
  FROM shown s
  LEFT JOIN purchase.suppliers sp ON sp.sup_id = s.supplier_id
 WHERE ('isticker_only' = '0' OR s.needed > 0)
   AND (   'ishow' = 'ALL'
        OR ('ishow' = 'NOT' AND s.state_code = 'NOT')
        OR ('ishow' = 'PART' AND s.state_code = 'PART')
        OR ('ishow' = 'DONE' AND s.state_code = 'DONE')
        OR ('ishow' NOT IN ('ALL', 'NOT', 'PART', 'DONE') AND s.state_code IN ('NOT', 'PART')))
 ORDER BY s.doc_date DESC, s.refno DESC$new$;
    v_old_desc constant text := 'Sticker Printing (menu 32) Load from a document picker (Ctrl+O): one row per posted Purchase Entry, Shortage Receipt or Stock Conversion Make of this branch, newest document date first, with the stickers it needs and those printed. Tokens (send every one; compared as text): icompany_id, ibranch_id, ifrom_date, ito_date (yyyy-MM-dd on the document date; '''' = no bound), idoc_type ('''' / PURCHASE_BILL / SHORTAGE_RECEIPT / STOCK_CONVERSION), isupplier_id ('''' = all; a Make has no supplier, so a supplier leaves Makes out), idoc_text ('''' = all; else part of the number), ishow (NOTPART = not printed + part printed, the default; NOT / PART / DONE / ALL), isticker_only (1 = items ticked Sticker only, and documents with nothing to print left out; 0 = every item). Per document + item + batch: Labels = saleable received + free in the item''s default unit, rounded down, at least 1 (1 when that unit has decimals); Printed = the labels of the document''s PRINT jobs that did not fail plus, for a bill made from a GRN, the labels of cancelled bills of the same GRN lines, at most Labels; a line that reprints another (a resend of a failed reprint) never counts. A Make (type Stock Conversion): Labels = the made line''s Stickers per item + lot made, Printed = its PRINT jobs that did not fail (docType STOCK_CONVERSION). Lines = lines ticked Sticker of all lines. Hidden: doc_type, doc_id, acc_year, state_code (NONE / NOT / PART / DONE), source_kind (NULL for a shortage receipt and a Make).';
    v_new_desc constant text := 'Sticker Printing (menu 32) Load from a document picker (Ctrl+O): one row per posted Purchase Entry, Shortage Receipt or Stock Conversion Make of this branch, newest document date first, with the stickers it needs and those printed. Tokens (send every one; compared as text): icompany_id, ibranch_id, ifrom_date, ito_date (yyyy-MM-dd on the document date; '''' = no bound), idoc_type ('''' / PURCHASE_BILL / SHORTAGE_RECEIPT / STOCK_CONVERSION), isupplier_id ('''' = all; a Make has no supplier, so a supplier leaves Makes out), idoc_text ('''' = all; else part of the number), ishow (NOTPART = not printed + part printed, the default; NOT / PART / DONE / ALL), isticker_only (1 = items ticked Sticker only, and documents with nothing to print left out; 0 = every item). Per document + item + batch: Labels = saleable received + free in the item''s default unit, rounded down, at least 1 (1 when that unit has decimals); Printed = the labels of the document''s PRINT jobs that did not fail plus, for a bill made from a GRN, the labels of cancelled bills of the same GRN lines, at most Labels; a line that reprints another (a resend of a failed reprint) never counts. A Make (type Stock Conversion): Labels = the made line''s Stickers per item + lot made, one label per pack (the line''s own unit), whether or not the item is ticked Sticker (a typed count counts, so isticker_only never filters a Make''s lines), Printed = its PRINT jobs that did not fail (docType STOCK_CONVERSION). Lines = lines ticked Sticker of all lines (a Make''s line also counts when its Stickers > 0). Hidden: doc_type, doc_id, acc_year, state_code (NONE / NOT / PART / DONE), source_kind (NULL for a shortage receipt and a Make).';
    r          fixed.grid_details%ROWTYPE;
    v_sql      text;
    v_desc     text;
BEGIN
    SELECT * INTO r
      FROM fixed.grid_details g
     WHERE g.grid_id = 224
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20261209110000: grid 224 is not here (fresh database: Grid_Details.sql carries the new row). Skipped.';
        RETURN;
    END IF;
    IF r.grid_name IS DISTINCT FROM 'POPUP - STICKER SOURCE DOCUMENTS' THEN
        RAISE NOTICE '20261209110000: grid 224 is "%", not POPUP - STICKER SOURCE DOCUMENTS. Left as is.', r.grid_name;
        RETURN;
    END IF;

    v_sql  := r.grid_sql;
    v_desc := r.grid_description;
    IF regexp_replace(coalesce(v_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_new_sql, '\s+', ' ', 'g') THEN
        NULL;
    ELSIF regexp_replace(coalesce(v_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_old_sql, '\s+', ' ', 'g') THEN
        v_sql := v_new_sql;
    ELSE
        RAISE NOTICE '20261209110000: grid 224 SQL is not the text 20261209100000 left (edited since?). Left as is: a Make''s Stickers on an item not ticked Sticker still do not count.';
    END IF;
    IF v_desc = v_old_desc THEN
        v_desc := v_new_desc;
    END IF;

    IF v_sql IS DISTINCT FROM r.grid_sql
    OR v_desc IS DISTINCT FROM r.grid_description THEN
        UPDATE fixed.grid_details
           SET grid_sql         = v_sql,
               grid_description = v_desc,
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 224;
    END IF;
END
$mig$;
