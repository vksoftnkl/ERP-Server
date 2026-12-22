-- 20261221190000_purchase_invoice_list_gst_bill_label
--
-- Purchase Entry list (grid 189, menu 24): the GST Bill column tells the truth for a bill of supply
-- (P4 review S4 of plan pi-item-card-prices-2026-12-21 rev 2, decision 26 "so the list tells the truth").
-- Sorts after 20261221140000_purchase_invoice_item_card_prices.
--
-- Why: 20261221140000 added pi_is_gst_bill DEFAULT true with no backfill, so every bill saved before it reads
-- true, the bills of unregistered or composition suppliers too, and the list said "Yes" for them. A bill
-- saved since then stores false for those suppliers (gstBillState). Posting never read the tick for them
-- (calcPurchase: a COMPOSITION / UNREGISTERED supplier is no-tax whatever the tick says), so only the label
-- is wrong; no data is written here.
--
-- What: grid 189's pi_gst_bill becomes 'Yes' only when the bill is ticked AND its stored supplier GST type is
-- a regular one, the same test the server uses at save
-- (purchase-invoice.service.ts: upper(type) starting COMP = COMPOSITION, UNREG = UNREGISTERED, anything else,
-- NULL included, = REGULAR). pi_supplier_gst_type holds that mapped value on every bill saved by the
-- rework; an older or odd value is mapped the same way (SEZ / OVERSEAS / NULL = regular, follow the tick).
-- The SQL moves only while it holds the text 20261221140000 shipped (white space folded); already the new
-- text = no change; any other text (edited on a site) = left as is, with a NOTICE; grid absent (a new
-- database) = skipped, Grid_Details.sql brings the new text. Columns unchanged (column 18 GST Bill stays).
-- The grid SQL holds no comment marker, no ';', no write word; tokens compared as text, as before.

SET LOCAL lock_timeout = '10s';

DO $g189$
DECLARE
    v_old text := $old189$SELECT pi.pi_id, pi.pi_company_id, pi.pi_branch_id, pi.pi_acc_year,
       pi.pi_refno, pi.pi_supplier_inv_no, pi.pi_supplier_inv_date, pi.pi_doc_date,
       s.sup_name, pi.pi_taxable_amt, pi.pi_cgst_amt + pi.pi_sgst_amt + pi.pi_igst_amt + pi.pi_cess_amt AS tax_amt,
       pi.pi_net_payable, pi.pi_short_value, pi.pi_status, pi.pi_payment_hold, pi.pi_remarks, pi.pi_created_on,
       CASE WHEN pi.pi_is_gst_bill THEN 'Yes' ELSE 'No' END AS pi_gst_bill
  FROM purchase.pur_invoice pi
  JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
 WHERE pi.pi_is_deleted = false
   AND pi.pi_company_id::text = 'icompany_id'
   AND pi.pi_branch_id::text = 'ibranch_id'
   AND pi.pi_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR pi.pi_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR pi.pi_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR pi.pi_doc_date::text <= 'ito_date')
 ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC$old189$;
    v_new text := $mig189$SELECT pi.pi_id, pi.pi_company_id, pi.pi_branch_id, pi.pi_acc_year,
       pi.pi_refno, pi.pi_supplier_inv_no, pi.pi_supplier_inv_date, pi.pi_doc_date,
       s.sup_name, pi.pi_taxable_amt, pi.pi_cgst_amt + pi.pi_sgst_amt + pi.pi_igst_amt + pi.pi_cess_amt AS tax_amt,
       pi.pi_net_payable, pi.pi_short_value, pi.pi_status, pi.pi_payment_hold, pi.pi_remarks, pi.pi_created_on,
       CASE WHEN pi.pi_is_gst_bill
             AND left(upper(coalesce(pi.pi_supplier_gst_type, '')), 4) <> 'COMP'
             AND left(upper(coalesce(pi.pi_supplier_gst_type, '')), 5) <> 'UNREG'
            THEN 'Yes' ELSE 'No' END AS pi_gst_bill
  FROM purchase.pur_invoice pi
  JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
 WHERE pi.pi_is_deleted = false
   AND pi.pi_company_id::text = 'icompany_id'
   AND pi.pi_branch_id::text = 'ibranch_id'
   AND pi.pi_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR pi.pi_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR pi.pi_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR pi.pi_doc_date::text <= 'ito_date')
 ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC$mig189$;
    v_cur text;
BEGIN
    SELECT g.grid_sql INTO v_cur FROM fixed.grid_details g WHERE g.grid_id = 189;
    IF NOT FOUND THEN
        RETURN;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) = btrim(regexp_replace(v_new, '\s+', ' ', 'g')) THEN
        RETURN;
    ELSIF btrim(regexp_replace(coalesce(v_cur, ''), '\s+', ' ', 'g')) <> btrim(regexp_replace(v_old, '\s+', ' ', 'g')) THEN
        RAISE NOTICE '20261221190000: grid 189 SQL is not the text 20261221140000 shipped (edited on this site?). Left as is: its GST Bill column still reads the tick alone.';
        RETURN;
    END IF;

    UPDATE fixed.grid_details
       SET grid_sql         = v_new,
           grid_description = 'Purchase invoices (purchase.pur_invoice) for the Purchase Entry list, menu 24. istatus = DRAFT / POSTED / CANCELLED or ''''. pi_gst_bill = Yes for a GST bill of a regular supplier (pi_is_gst_bill ticked and pi_supplier_gst_type not COMPOSITION / UNREGISTERED), else No (a bill of supply, or GST Bill unticked).',
           grid_modified_by = 'migration 20261221190000',
           grid_modified_on = now()
     WHERE grid_id = 189;
END
$g189$;
