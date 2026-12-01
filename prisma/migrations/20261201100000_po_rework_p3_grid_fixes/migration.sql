-- ═══════════════════════════════════════════════════════════════════════════
--  Purchase Order rework (menu 23), P3 review: grids 231 / 199      2026-12-01
--  Folder: prisma/migrations/20261201100000_po_rework_p3_grid_fixes/ (share
--  copy: Shared/Prathap/purchase/sql/20261201100000_po_rework_p3_grid_fixes.sql,
--  run by Shared/Prathap/admin/sql/run-po-rework-p3-grids-apply.sh, checked
--  by po-rework-p3-assert.sql and po-rework-p3-dryrun-checks.sql there).
--
--  The PO's Last purchases (F11) window: Rate by supplier (grid 231) over
--  Every bill (grid 199). Enter ("Take") copies Rate / Disc % / Sch % into
--  the PO line (NexERP purchase_quick.cpp ratesRowAt reads 231's last_rate /
--  disc_pct / sch_pct; PurchaseHistoryRow::fromGridRow reads 199's pii_rate /
--  pii_disc_pct / pii_sch_pct). Approved by the user 2026-12-01 ("Yes,
--  migration now"). Sorts after 20261130100400_po_rework_p2a_seeds, which is
--  applied on dev and is not edited.
--
--   1 · grid 231 POPUP - ITEM SUPPLIER RATES, rounding (reviewer SHOULD-FIX
--       2): last_rate and min_rate_12m were round(rate per base x asked
--       factor, 2). A Box bill at 100.00 (x12) taken onto a PCS line gave
--       8.33 (1,200 PCS = 9,996.00, not 10,000.00) while grid 199's path
--       keeps 6 places. Both now round to 6 places, the scale the bill keeps
--       its rate in (pii_rate numeric(18,6)). landed_cost stays at 2: Take
--       does not copy it (display only). Output names unchanged.
--   2 · grids 231 and 199, a scheme billed as an amount (the user: "Convert
--       to a %"): a bill line whose scheme was typed as an amount or per qty
--       carries pii_sch_pct 0 and pii_sch_amt > 0, so Take copied no scheme.
--       Sch % now reads, under the same output name (231: pii_sch_pct inside
--       bill_lines, shown as sch_pct; 199: pii_sch_pct):
--         sch % > 0                          -> the % as billed;
--         else sch amt > 0 and base > 0      -> round(sch amt / base x 100, 4);
--         else                               -> the stored % (as today).
--       base = pii_gross_amt - pii_disc_amt: the scheme comes off the
--       discounted value (ERP server purchase/common/purchase-calc.ts
--       217-222, NexERP purchase/common/purchase_line_math.h 51-52; the
--       invoice saves those computed gross / disc / sch in pii_gross_amt /
--       pii_disc_amt / pii_sch_amt, purchase-invoice.service.ts 1208-1211).
--       The PO line applies its sch % the same way (purchase-order.ts 337,
--       one calcPurchase) and keeps 4 places (poi_sch_pct numeric(9,4)), so
--       the % taken gives back the bill's scheme at the bill's figures
--       (5 x 100.00, disc 10 % = 50.00, scheme 20.00 -> 4.4444 %; 450.00 x
--       4.4444 % = 20.00). Discount: no bill line has disc % 0 with a disc
--       amount (2026-12-01, every status), so Disc % is unchanged.
--   3 · grid 231's columns 4 "Last rate" (last_rate) and 9 "Lowest (12 m)"
--       (min_rate_12m) shown with 2 places (the user, 2026-12-01: "SHOW 2
--       places"): data type Currency -> NumericDecimal (NexERP
--       nex_json_model.cpp: formatNumber(raw, 2, true); Currency is shown as
--       the raw text, which would now read 200.000000). Display only: the
--       SQL keeps round(..., 6) and Take reads the raw JSON value
--       (purchase_quick.cpp ratesRowAt, NexJson::number(o, "last_rate")),
--       so 8.333333 is still taken. A column row moves only while it still
--       holds P2a's Currency (grid 231, that field, live); any other type =
--       left as is, with a NOTICE. Grid 199's Rate is not touched.
--  Each grid moves only while it holds the text 20261130100400 left
--  (white space folded); already the new text = nothing to do; any other
--  text (edited on a site) = left as is, with a NOTICE; grid absent (a fresh
--  database: the seeds run after the migrations) = skipped, and
--  prisma/seed/Grid_Details.sql carries the new rows; Grid_Columns.sql
--  carries section 3's two data types (no other column, name or width
--  changes).
--  Grid SQL holds no comment marker, no ';', no write word; tokens compared
--  as text, unchanged. No table, column, constraint, index, function,
--  trigger or partition: no db_table_master row, no Prisma change.
--  Offline: seed rows only.
--  Re-runnable: a second run changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1 + 2 · grid 231 POPUP - ITEM SUPPLIER RATES ──────────────────────────
DO $mig231$
DECLARE
    v_old_sql  text := $old231$WITH asked AS (
  SELECT iuc.iuc_to_base_factor AS f
    FROM inventory.item_unit_conversion iuc
   WHERE iuc.iuc_id::text = 'iuom_id'
), bill_lines AS (
  SELECT pi.pi_supplier_id, s.sup_name, pi.pi_id, pi.pi_acc_year, pi.pi_refno, pi.pi_doc_date, pi.pi_created_on, pii.pii_line_no,
         pii.pii_rate / NULLIF(pii.pii_to_base_factor, 0) AS rate_base,
         pii.pii_landed_cost_wot AS landed_base,
         pii.pii_disc_pct, pii.pii_sch_pct,
         pii.pii_billed_qty * pii.pii_to_base_factor AS qty_base
    FROM purchase.pur_invoice_item pii
    JOIN purchase.pur_invoice pi ON pi.pi_id = pii.pii_pi_id AND pi.pi_acc_year = pii.pii_acc_year
    JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
   WHERE pi.pi_company_id::text = 'icompany_id'
     AND pii.pii_item_id::text = 'iitem_id'
     AND (NULLIF('ibranch_id', '') IS NULL OR pi.pi_branch_id::text = 'ibranch_id')
     AND pi.pi_status = 'POSTED'
     AND NOT pi.pi_is_deleted
     AND NOT pii.pii_is_deleted
     AND pii.pii_billed_qty > 0
), latest AS (
  SELECT DISTINCT ON (b.pi_supplier_id) b.*
    FROM bill_lines b
   ORDER BY b.pi_supplier_id, b.pi_doc_date DESC, b.pi_created_on DESC, b.pii_line_no
), last_12m AS (
  SELECT b.pi_supplier_id, count(DISTINCT b.pi_id) AS bills, min(b.rate_base) AS min_rate_base, sum(b.qty_base) AS qty_base
    FROM bill_lines b
   WHERE b.pi_doc_date >= current_date - 365
   GROUP BY b.pi_supplier_id
)
SELECT l.sup_name AS supplier_name,
       l.pi_doc_date AS last_date,
       l.pi_refno AS last_refno,
       round(l.rate_base * a.f, 2) AS last_rate,
       l.pii_disc_pct AS disc_pct,
       l.pii_sch_pct AS sch_pct,
       round(l.landed_base * a.f, 2) AS landed_cost,
       COALESCE(y.bills, 0) AS bills_12m,
       round(y.min_rate_base * a.f, 2) AS min_rate_12m,
       round(y.qty_base / NULLIF(a.f, 0), 3) AS qty_12m,
       (rank() OVER (ORDER BY l.landed_base) = 1) AS is_cheapest,
       l.pi_supplier_id::text AS supplier_id,
       l.pi_id::text AS pi_id,
       l.pi_acc_year::text AS acc_year
  FROM latest l
 CROSS JOIN asked a
  LEFT JOIN last_12m y ON y.pi_supplier_id = l.pi_supplier_id
 ORDER BY l.landed_base, l.sup_name$old231$;
    v_new_sql  text := $new231$WITH asked AS (
  SELECT iuc.iuc_to_base_factor AS f
    FROM inventory.item_unit_conversion iuc
   WHERE iuc.iuc_id::text = 'iuom_id'
), bill_lines AS (
  SELECT pi.pi_supplier_id, s.sup_name, pi.pi_id, pi.pi_acc_year, pi.pi_refno, pi.pi_doc_date, pi.pi_created_on, pii.pii_line_no,
         pii.pii_rate / NULLIF(pii.pii_to_base_factor, 0) AS rate_base,
         pii.pii_landed_cost_wot AS landed_base,
         pii.pii_disc_pct,
         CASE WHEN pii.pii_sch_pct > 0 THEN pii.pii_sch_pct
              WHEN pii.pii_sch_amt > 0 AND pii.pii_gross_amt - pii.pii_disc_amt > 0
                   THEN round(pii.pii_sch_amt / (pii.pii_gross_amt - pii.pii_disc_amt) * 100, 4)
              ELSE pii.pii_sch_pct END AS pii_sch_pct,
         pii.pii_billed_qty * pii.pii_to_base_factor AS qty_base
    FROM purchase.pur_invoice_item pii
    JOIN purchase.pur_invoice pi ON pi.pi_id = pii.pii_pi_id AND pi.pi_acc_year = pii.pii_acc_year
    JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
   WHERE pi.pi_company_id::text = 'icompany_id'
     AND pii.pii_item_id::text = 'iitem_id'
     AND (NULLIF('ibranch_id', '') IS NULL OR pi.pi_branch_id::text = 'ibranch_id')
     AND pi.pi_status = 'POSTED'
     AND NOT pi.pi_is_deleted
     AND NOT pii.pii_is_deleted
     AND pii.pii_billed_qty > 0
), latest AS (
  SELECT DISTINCT ON (b.pi_supplier_id) b.*
    FROM bill_lines b
   ORDER BY b.pi_supplier_id, b.pi_doc_date DESC, b.pi_created_on DESC, b.pii_line_no
), last_12m AS (
  SELECT b.pi_supplier_id, count(DISTINCT b.pi_id) AS bills, min(b.rate_base) AS min_rate_base, sum(b.qty_base) AS qty_base
    FROM bill_lines b
   WHERE b.pi_doc_date >= current_date - 365
   GROUP BY b.pi_supplier_id
)
SELECT l.sup_name AS supplier_name,
       l.pi_doc_date AS last_date,
       l.pi_refno AS last_refno,
       round(l.rate_base * a.f, 6) AS last_rate,
       l.pii_disc_pct AS disc_pct,
       l.pii_sch_pct AS sch_pct,
       round(l.landed_base * a.f, 2) AS landed_cost,
       COALESCE(y.bills, 0) AS bills_12m,
       round(y.min_rate_base * a.f, 6) AS min_rate_12m,
       round(y.qty_base / NULLIF(a.f, 0), 3) AS qty_12m,
       (rank() OVER (ORDER BY l.landed_base) = 1) AS is_cheapest,
       l.pi_supplier_id::text AS supplier_id,
       l.pi_id::text AS pi_id,
       l.pi_acc_year::text AS acc_year
  FROM latest l
 CROSS JOIN asked a
  LEFT JOIN last_12m y ON y.pi_supplier_id = l.pi_supplier_id
 ORDER BY l.landed_base, l.sup_name$new231$;
    v_new_desc text := 'Last purchases (F11) top list, Rate by supplier: per supplier, the newest POSTED purchase bill line of the item in this company, its rate, disc %, sch % and landed cost per unit w/o GST, all in the asked unit; bills, lowest rate and qty of the last 365 days; is_cheapest marks the lowest landed. Rates to 6 places (Take copies them; landed to 2, shown only). A scheme billed as an amount or per qty (sch % 0) reads as the % it came to: scheme / (gross - discount) x 100, 4 places. Tokens (send every one; compared as text): icompany_id, iitem_id, iuom_id (the unit the figures are shown in), ibranch_id ('''' = every branch). Hidden: is_cheapest, supplier_id, pi_id, acc_year.';
    r          fixed.grid_details%ROWTYPE;
BEGIN
    SELECT * INTO r
      FROM fixed.grid_details g
     WHERE g.grid_id = 231
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20261201100000: grid 231 is not here (Grid_Details.sql carries the new row). Skipped.';
        RETURN;
    END IF;
    IF r.grid_name IS DISTINCT FROM 'POPUP - ITEM SUPPLIER RATES' THEN
        RAISE NOTICE '20261201100000: grid 231 is "%", not POPUP - ITEM SUPPLIER RATES. Left as is.', r.grid_name;
        RETURN;
    END IF;
    IF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_new_sql, '\s+', ' ', 'g') THEN
        NULL;
    ELSIF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_old_sql, '\s+', ' ', 'g') THEN
        UPDATE fixed.grid_details
           SET grid_sql         = v_new_sql,
               grid_description = v_new_desc,
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 231;
    ELSE
        RAISE NOTICE '20261201100000: grid 231 SQL is not the text 20261130100400 left (edited on this site?). Left as is: rates stay at 2 places and a scheme billed as an amount stays 0 %% here.';
    END IF;
END
$mig231$;


-- ── 2 · grid 199 POPUP - ITEM PURCHASE HISTORY: scheme as an amount -> % ───
DO $mig199$
DECLARE
    v_old_sql  text := $old199$SELECT pi.pi_id, pi.pi_company_id, pi.pi_branch_id, pi.pi_acc_year, pi.pi_doc_date, pi.pi_refno, s.sup_name, pi.pi_supplier_inv_no,
       um.unit_name, pii.pii_billed_qty, pii.pii_free_qty, pii.pii_rate, pii.pii_disc_pct, pii.pii_sch_pct,
       round(pii.pii_landed_cost_wot * pii.pii_to_base_factor, 6) AS pii_landed_cost_wot, pii.pii_mrp, pii.pii_gst_pct, pii.pii_uom_id, pi.pi_supplier_id
  FROM purchase.pur_invoice_item pii
  JOIN purchase.pur_invoice pi ON pi.pi_id = pii.pii_pi_id AND pi.pi_acc_year = pii.pii_acc_year
  JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = pii.pii_uom_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
 WHERE pi.pi_company_id::text = 'icompany_id' AND pii.pii_item_id::text = 'iitem_id'
   AND (NULLIF('isupplier_id', '') IS NULL OR pi.pi_supplier_id::text = 'isupplier_id')
   AND (NULLIF('ibranch_id', '') IS NULL OR pi.pi_branch_id::text = 'ibranch_id')
   AND pi.pi_status = 'POSTED' AND NOT pi.pi_is_deleted AND NOT pii.pii_is_deleted
 ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC
 LIMIT 50$old199$;
    v_new_sql  text := $new199$SELECT pi.pi_id, pi.pi_company_id, pi.pi_branch_id, pi.pi_acc_year, pi.pi_doc_date, pi.pi_refno, s.sup_name, pi.pi_supplier_inv_no,
       um.unit_name, pii.pii_billed_qty, pii.pii_free_qty, pii.pii_rate, pii.pii_disc_pct,
       CASE WHEN pii.pii_sch_pct > 0 THEN pii.pii_sch_pct
            WHEN pii.pii_sch_amt > 0 AND pii.pii_gross_amt - pii.pii_disc_amt > 0
                 THEN round(pii.pii_sch_amt / (pii.pii_gross_amt - pii.pii_disc_amt) * 100, 4)
            ELSE pii.pii_sch_pct END AS pii_sch_pct,
       round(pii.pii_landed_cost_wot * pii.pii_to_base_factor, 6) AS pii_landed_cost_wot, pii.pii_mrp, pii.pii_gst_pct, pii.pii_uom_id, pi.pi_supplier_id
  FROM purchase.pur_invoice_item pii
  JOIN purchase.pur_invoice pi ON pi.pi_id = pii.pii_pi_id AND pi.pi_acc_year = pii.pii_acc_year
  JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = pii.pii_uom_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
 WHERE pi.pi_company_id::text = 'icompany_id' AND pii.pii_item_id::text = 'iitem_id'
   AND (NULLIF('isupplier_id', '') IS NULL OR pi.pi_supplier_id::text = 'isupplier_id')
   AND (NULLIF('ibranch_id', '') IS NULL OR pi.pi_branch_id::text = 'ibranch_id')
   AND pi.pi_status = 'POSTED' AND NOT pi.pi_is_deleted AND NOT pii.pii_is_deleted
 ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC
 LIMIT 50$new199$;
    v_new_desc text := 'Last purchases of one item (COM-04: Purchase Entry 24, PO 23, GRN): its last 50 POSTED bill lines, newest first, with unit, qty, free, rate, disc %, sch %, landed cost per unit of the line (w/o GST, in the line''s unit, as the rate), MRP and GST %. A scheme billed as an amount or per qty (sch % 0) reads as the % it came to: scheme / (gross - discount) x 100, 4 places. Tokens (send every one; '''' = all): icompany_id, iitem_id, isupplier_id, ibranch_id.';
    r          fixed.grid_details%ROWTYPE;
BEGIN
    SELECT * INTO r
      FROM fixed.grid_details g
     WHERE g.grid_id = 199
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20261201100000: grid 199 is not here (Grid_Details.sql carries the new row). Skipped.';
        RETURN;
    END IF;
    IF r.grid_name IS DISTINCT FROM 'POPUP - ITEM PURCHASE HISTORY' THEN
        RAISE NOTICE '20261201100000: grid 199 is "%", not POPUP - ITEM PURCHASE HISTORY. Left as is.', r.grid_name;
        RETURN;
    END IF;
    IF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_new_sql, '\s+', ' ', 'g') THEN
        NULL;
    ELSIF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_old_sql, '\s+', ' ', 'g') THEN
        UPDATE fixed.grid_details
           SET grid_sql         = v_new_sql,
               grid_description = v_new_desc,
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 199;
    ELSE
        RAISE NOTICE '20261201100000: grid 199 SQL is not the text 20261130100400 left (edited on this site?). Left as is: a scheme billed as an amount stays 0 %% here.';
    END IF;
END
$mig199$;


-- ── 3 · grid 231: Last rate / Lowest (12 m) shown with 2 places ─────────
DO $col231$
DECLARE
    v_moved integer;
    v_other text;
BEGIN
    UPDATE fixed.grid_columns c
       SET grid_column_data_type   = 'NumericDecimal',
           grid_column_modified_by = 'system',
           grid_column_modified_on = now()
     WHERE c.grid_id = 231
       AND c.grid_column_sql_field_name IN ('last_rate', 'min_rate_12m')
       AND c.grid_column_data_type = 'Currency'
       AND c.grid_column_is_deleted = false
       AND EXISTS (SELECT 1 FROM fixed.grid_details d
                    WHERE d.grid_id = 231 AND d.grid_name = 'POPUP - ITEM SUPPLIER RATES');
    GET DIAGNOSTICS v_moved = ROW_COUNT;
    SELECT string_agg(format('%s (%s)', c.grid_column_sql_field_name, c.grid_column_data_type), ', ') INTO v_other
      FROM fixed.grid_columns c
     WHERE c.grid_id = 231
       AND c.grid_column_sql_field_name IN ('last_rate', 'min_rate_12m')
       AND c.grid_column_is_deleted = false
       AND c.grid_column_data_type NOT IN ('Currency', 'NumericDecimal');
    IF v_other IS NOT NULL THEN
        RAISE NOTICE '20261201100000: grid 231 column(s) % are not Currency (edited on this site?). Left as is.', v_other;
    END IF;
    IF v_moved > 0 THEN
        RAISE NOTICE '20261201100000: grid 231: % column(s) now NumericDecimal (2 places shown).', v_moved;
    END IF;
END
$col231$;
