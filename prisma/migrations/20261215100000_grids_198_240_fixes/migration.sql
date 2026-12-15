-- ═══════════════════════════════════════════════════════════════════════════
--  Grid fixes: 198 Returned value (PR-J07) and 240 price level name  2026-12-15
--  Folder: prisma/migrations/20261215100000_grids_198_240_fixes/ (share
--  copies: Shared/Prathap/purchase/sql/20261215100000_grids_198_240_fixes.sql
--  and Shared/Prathap/inventory/sql/ under the same name).
--  Sorts after 20261214160000_price_list_report, which is applied on dev and
--  is not edited.
--
--   1 · grid 198 POPUP - PURCHASE RETURN GRNS (Purchase Return, menu 25,
--       Against = GRN, the GRN picker), bug PR-J07: Returned stayed 0.00
--       after a GRN return. grn_returned_value summed pr_return_value +
--       pr_claim_value of the GRN's returns, and a return against a GRN
--       keeps both at 0.00. It now sums the returned lines at the GRN
--       line's value per unit:
--         pri_qty x gri_value / (gri_received_qty + gri_damaged_qty)
--       (NULLIF guards a line with nothing received), over return lines
--       not deleted, of returns not deleted and POSTED only (a DRAFT is not
--       counted any more; CANCELLED never was), rounded to 2 places (the
--       column's type is Currency, which NexERP shows as the raw text:
--       200.00, and 0.00 when nothing went back). Open lines still subtracts
--       DRAFT returns, on purpose: a line cannot be returned twice, while
--       Returned shows only the money that really went back. Output name,
--       columns and the other values unchanged.
--   2 · grid 240 PRICE LIST - WHATSAPP RECIPIENTS (Price List, menu 317,
--       WhatsApp popup F3): level_name now reads the price level master's
--       name (fixed.price_levels.price_lvl_name, joined on
--       c.cus_price_level_id), falling back to the old
--       inventory.item_price_levels.ipl_name, then ''. Output name, columns
--       and tokens unchanged.
--  The SQL text of each grid is the one in prisma/seed/Grid_Details.sql
--  (its grid 198 and 240 blocks), copied exactly; the descriptions are not
--  changed. Each grid moves only while it holds the text shipped before
--  (198: as left by 20261105110000_grn_supplier_optional and the seed;
--  240: as 20261214160000_price_list_report inserted it), white space
--  folded; already the new text = nothing to do; any other text (edited on
--  a site) = left as is, with a NOTICE; grid absent (a fresh database: the
--  seeds run after the migrations) = skipped, and Grid_Details.sql carries
--  the new rows.
--  Grid SQL holds no comment marker, no ';', no write word; tokens compared
--  as text, unchanged. No table, column, constraint, index, function,
--  trigger or partition: no db_table_master row, no Prisma change.
--  Offline: seed rows only (the row's grid_sync_on is marked by the sync
--  trigger, as any grid edit).
--  Re-runnable: a second run changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════


-- ── 1 · grid 198 POPUP - PURCHASE RETURN GRNS ─────────────────────────────
DO $mig198$
DECLARE
    v_old_sql  text := $old198$SELECT g.grn_id, g.grn_acc_year, g.grn_refno, g.grn_challan_no, g.grn_doc_date,
       (SELECT count(*) FROM purchase.pur_grn_item x
         WHERE x.gri_grn_id = g.grn_id AND x.gri_acc_year = g.grn_acc_year AND NOT x.gri_is_deleted) AS grn_line_count,
       (SELECT count(*) FROM purchase.pur_grn_item x
         WHERE x.gri_grn_id = g.grn_id AND x.gri_acc_year = g.grn_acc_year AND NOT x.gri_is_deleted
           AND NOT EXISTS (SELECT 1 FROM purchase.pur_invoice_item b
                             JOIN purchase.pur_invoice p ON p.pi_id = b.pii_pi_id AND p.pi_acc_year = b.pii_acc_year
                            WHERE b.pii_src_doc_type = 'GRN' AND b.pii_src_item_id = x.gri_id
                              AND NOT b.pii_is_deleted AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED')
           AND x.gri_received_qty + x.gri_damaged_qty + x.gri_free_qty >
               COALESCE((SELECT SUM(ri.pri_qty + ri.pri_free_qty) FROM purchase.pur_return_item ri
                           JOIN purchase.pur_return r ON r.pr_id = ri.pri_pr_id AND r.pr_acc_year = ri.pri_acc_year
                          WHERE ri.pri_src_item_id = x.gri_id AND NOT ri.pri_is_deleted AND NOT r.pr_is_deleted
                            AND r.pr_status <> 'CANCELLED'), 0)) AS grn_open_lines,
       g.grn_provisional_value,
       (SELECT COALESCE(SUM(r.pr_return_value + r.pr_claim_value), 0) FROM purchase.pur_return r
         WHERE r.pr_src_doc_id = g.grn_id AND r.pr_src_acc_year = g.grn_acc_year
           AND NOT r.pr_is_deleted AND r.pr_status <> 'CANCELLED') AS grn_returned_value,
       (CURRENT_DATE - g.grn_doc_date) AS grn_age_days
  FROM purchase.pur_grn g
 WHERE g.grn_company_id::text = 'icompany_id' AND g.grn_branch_id::text = 'ibranch_id'
   AND g.grn_supplier_id::text = 'isupplier_id'
   AND g.grn_status = 'POSTED' AND NOT g.grn_is_deleted
   AND (NULLIF('ifrom_date', '') IS NULL OR g.grn_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR g.grn_doc_date::text <= 'ito_date')
 ORDER BY g.grn_doc_date DESC, g.grn_created_on DESC$old198$;
    v_new_sql  text := $new198$SELECT g.grn_id, g.grn_acc_year, g.grn_refno, g.grn_challan_no, g.grn_doc_date,
       (SELECT count(*) FROM purchase.pur_grn_item x
         WHERE x.gri_grn_id = g.grn_id AND x.gri_acc_year = g.grn_acc_year AND NOT x.gri_is_deleted) AS grn_line_count,
       (SELECT count(*) FROM purchase.pur_grn_item x
         WHERE x.gri_grn_id = g.grn_id AND x.gri_acc_year = g.grn_acc_year AND NOT x.gri_is_deleted
           AND NOT EXISTS (SELECT 1 FROM purchase.pur_invoice_item b
                             JOIN purchase.pur_invoice p ON p.pi_id = b.pii_pi_id AND p.pi_acc_year = b.pii_acc_year
                            WHERE b.pii_src_doc_type = 'GRN' AND b.pii_src_item_id = x.gri_id
                              AND NOT b.pii_is_deleted AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED')
           AND x.gri_received_qty + x.gri_damaged_qty + x.gri_free_qty >
               COALESCE((SELECT SUM(ri.pri_qty + ri.pri_free_qty) FROM purchase.pur_return_item ri
                           JOIN purchase.pur_return r ON r.pr_id = ri.pri_pr_id AND r.pr_acc_year = ri.pri_acc_year
                          WHERE ri.pri_src_item_id = x.gri_id AND NOT ri.pri_is_deleted AND NOT r.pr_is_deleted
                            AND r.pr_status <> 'CANCELLED'), 0)) AS grn_open_lines,
       g.grn_provisional_value,
       (SELECT round(COALESCE(SUM(ri.pri_qty * x.gri_value / NULLIF(x.gri_received_qty + x.gri_damaged_qty, 0)), 0), 2)
          FROM purchase.pur_return_item ri
          JOIN purchase.pur_return r ON r.pr_id = ri.pri_pr_id AND r.pr_acc_year = ri.pri_acc_year
          JOIN purchase.pur_grn_item x ON x.gri_id = ri.pri_src_item_id
         WHERE r.pr_src_doc_id = g.grn_id AND r.pr_src_acc_year = g.grn_acc_year
           AND NOT ri.pri_is_deleted AND NOT r.pr_is_deleted AND r.pr_status = 'POSTED') AS grn_returned_value,
       (CURRENT_DATE - g.grn_doc_date) AS grn_age_days
  FROM purchase.pur_grn g
 WHERE g.grn_company_id::text = 'icompany_id' AND g.grn_branch_id::text = 'ibranch_id'
   AND g.grn_supplier_id::text = 'isupplier_id'
   AND g.grn_status = 'POSTED' AND NOT g.grn_is_deleted
   AND (NULLIF('ifrom_date', '') IS NULL OR g.grn_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR g.grn_doc_date::text <= 'ito_date')
 ORDER BY g.grn_doc_date DESC, g.grn_created_on DESC$new198$;
    r          fixed.grid_details%ROWTYPE;
BEGIN
    SELECT * INTO r
      FROM fixed.grid_details g
     WHERE g.grid_id = 198
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20261215100000: grid 198 is not here (Grid_Details.sql carries the new row). Skipped.';
        RETURN;
    END IF;
    IF r.grid_name IS DISTINCT FROM 'POPUP - PURCHASE RETURN GRNS' THEN
        RAISE NOTICE '20261215100000: grid 198 is "%", not POPUP - PURCHASE RETURN GRNS. Left as is.', r.grid_name;
        RETURN;
    END IF;
    IF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_new_sql, '\s+', ' ', 'g') THEN
        NULL;
    ELSIF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_old_sql, '\s+', ' ', 'g') THEN
        UPDATE fixed.grid_details
           SET grid_sql         = v_new_sql,
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 198;
    ELSE
        RAISE NOTICE '20261215100000: grid 198 SQL is not the text shipped before (edited on this site?). Left as is: Returned stays the bill value sum (0.00 after a GRN return) here.';
    END IF;
END
$mig198$;

-- ── 2 · grid 240 PRICE LIST - WHATSAPP RECIPIENTS ─────────────────────────
DO $mig240$
DECLARE
    v_old_sql  text := $old240$SELECT c.cus_id::text AS customer_id,
       c.cus_name AS name,
       COALESCE(a.arm_name, '') AS area,
       COALESCE(g.cgr_name, '') AS group_name,
       COALESCE(NULLIF(btrim(l.led_whatsapp_no), ''), NULLIF(btrim(l.led_phone1), ''),
                NULLIF(btrim(l.led_phone2), ''), '') AS number,
       CASE WHEN NULLIF(btrim(l.led_whatsapp_no), '') IS NOT NULL THEN 'WHATSAPP'
            WHEN NULLIF(btrim(l.led_phone1), '') IS NOT NULL THEN 'PHONE1'
            WHEN NULLIF(btrim(l.led_phone2), '') IS NOT NULL THEN 'PHONE2'
            ELSE '' END AS number_from,
       COALESCE(l.led_wa_lang, '') AS lang,
       COALESCE(to_char(l.led_wa_all_off_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM'), '') AS stopped_on_text,
       c.cus_price_level_id AS level_id,
       COALESCE(p.ipl_name, '') AS level_name,
       c.cus_allow_promotion AS allow_promotion,
       COALESCE((SELECT to_char(max(x.pls_sent_on) AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM')
                   FROM inventory.price_list_sent x
                  WHERE x.pls_customer_id = c.cus_id
                    AND x.pls_company_id::text = 'icompany_id'), '') AS last_sent_text
  FROM sales.customers c
  JOIN accounts.acc_ledger_master l ON l.led_id = c.cus_id
  LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
  LEFT JOIN sales.cust_groups g ON g.cgr_id = c.cus_group_id
  LEFT JOIN inventory.item_price_levels p ON p.ipl_id = c.cus_price_level_id
 WHERE c.cus_is_active = true
   AND c.cus_is_deleted = false
   AND (c.cus_company_id IS NULL OR c.cus_company_id::text = 'icompany_id')
   AND ('icustomer_id' = '' OR c.cus_id::text = 'icustomer_id')
   AND ('igroup_id' = '' OR c.cus_group_id::text = 'igroup_id')
   AND ('iarea_id' = '' OR c.cus_area_id::text = 'iarea_id')
 ORDER BY lower(c.cus_name), c.cus_id$old240$;
    v_new_sql  text := $new240$SELECT c.cus_id::text AS customer_id,
       c.cus_name AS name,
       COALESCE(a.arm_name, '') AS area,
       COALESCE(g.cgr_name, '') AS group_name,
       COALESCE(NULLIF(btrim(l.led_whatsapp_no), ''), NULLIF(btrim(l.led_phone1), ''),
                NULLIF(btrim(l.led_phone2), ''), '') AS number,
       CASE WHEN NULLIF(btrim(l.led_whatsapp_no), '') IS NOT NULL THEN 'WHATSAPP'
            WHEN NULLIF(btrim(l.led_phone1), '') IS NOT NULL THEN 'PHONE1'
            WHEN NULLIF(btrim(l.led_phone2), '') IS NOT NULL THEN 'PHONE2'
            ELSE '' END AS number_from,
       COALESCE(l.led_wa_lang, '') AS lang,
       COALESCE(to_char(l.led_wa_all_off_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM'), '') AS stopped_on_text,
       c.cus_price_level_id AS level_id,
       COALESCE(NULLIF(btrim(f.price_lvl_name), ''), p.ipl_name, '') AS level_name,
       c.cus_allow_promotion AS allow_promotion,
       COALESCE((SELECT to_char(max(x.pls_sent_on) AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM')
                   FROM inventory.price_list_sent x
                  WHERE x.pls_customer_id = c.cus_id
                    AND x.pls_company_id::text = 'icompany_id'), '') AS last_sent_text
  FROM sales.customers c
  JOIN accounts.acc_ledger_master l ON l.led_id = c.cus_id
  LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
  LEFT JOIN sales.cust_groups g ON g.cgr_id = c.cus_group_id
  LEFT JOIN inventory.item_price_levels p ON p.ipl_id = c.cus_price_level_id
  LEFT JOIN fixed.price_levels f ON f.price_lvl_id = c.cus_price_level_id
 WHERE c.cus_is_active = true
   AND c.cus_is_deleted = false
   AND (c.cus_company_id IS NULL OR c.cus_company_id::text = 'icompany_id')
   AND ('icustomer_id' = '' OR c.cus_id::text = 'icustomer_id')
   AND ('igroup_id' = '' OR c.cus_group_id::text = 'igroup_id')
   AND ('iarea_id' = '' OR c.cus_area_id::text = 'iarea_id')
 ORDER BY lower(c.cus_name), c.cus_id$new240$;
    r          fixed.grid_details%ROWTYPE;
BEGIN
    SELECT * INTO r
      FROM fixed.grid_details g
     WHERE g.grid_id = 240
       FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20261215100000: grid 240 is not here (Grid_Details.sql carries the new row). Skipped.';
        RETURN;
    END IF;
    IF r.grid_name IS DISTINCT FROM 'PRICE LIST - WHATSAPP RECIPIENTS' THEN
        RAISE NOTICE '20261215100000: grid 240 is "%", not PRICE LIST - WHATSAPP RECIPIENTS. Left as is.', r.grid_name;
        RETURN;
    END IF;
    IF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_new_sql, '\s+', ' ', 'g') THEN
        NULL;
    ELSIF regexp_replace(coalesce(r.grid_sql, ''), '\s+', ' ', 'g') = regexp_replace(v_old_sql, '\s+', ' ', 'g') THEN
        UPDATE fixed.grid_details
           SET grid_sql         = v_new_sql,
               grid_modified_by = 'system',
               grid_modified_on = now()
         WHERE grid_id = 240;
    ELSE
        RAISE NOTICE '20261215100000: grid 240 SQL is not the text shipped before (edited on this site?). Left as is: Level stays the item price level name here.';
    END IF;
END
$mig240$;
