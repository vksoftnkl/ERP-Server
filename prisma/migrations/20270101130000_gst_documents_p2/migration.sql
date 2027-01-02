-- E-invoice and e-way bill, phase 2: inside the bills, and the prints.
-- Plan: Shared/Prathap/gst/einvoice-ewaybill-2026-12-31/plan-einvoice-ewaybill-2026-12-31.md, sections C5 and G.
--   1  two settings (SALES, GST): sales.print_before_einvoice, sales.gst_reminder
--   2  print purpose SALE_EINVOICE "Tax Invoice with e-invoice", 3 copies
--   3  that purpose prints on the design SALE_INVOICE_A4, for every company (only where the design is installed;
--      a new shop gets the same row from prisma/seed/Print_Sale_Einvoice.sql after its designs are in)
--   4  grid 86 (list of bills): print_purpose_code answers SALE_EINVOICE for a bill with a live e-invoice
-- No table, column, menu or right. No design, assignment or setting value that is there is changed.
-- CREDIT_NOTE_A4 comes with its own script (docs/print-templates/credit-note-a4), like every design.
-- Seeds: Grid_Details.sql (86), Print_Sale_Einvoice.sql, seed.manifest.json. Safe to run twice.
SET LOCAL lock_timeout = '3s';

DO $$
DECLARE v text;
BEGIN
    SELECT string_agg(x, '; ') INTO v FROM (
        SELECT format('print purpose %s is %s / %s', ppo_id, ppo_code, ppo_doc_type) x FROM public.print_purpose
         WHERE (ppo_id = '01a2d102-c595-711a-b92f-e7be62f4eee0'::uuid OR (ppo_company_id IS NULL AND NOT ppo_is_deleted AND lower(ppo_code) = 'sale_einvoice'))
           AND (ppo_id, ppo_code::text, ppo_src_module::text, ppo_doc_type::text)
               IS DISTINCT FROM ('01a2d102-c595-711a-b92f-e7be62f4eee0'::uuid, 'SALE_EINVOICE', 'SALES', 'SALE_BILL')
        UNION ALL
        SELECT format('setting %s is of another kind', asd_key) FROM public.app_setting_def
         WHERE (asd_key = 'sales.print_before_einvoice' AND (asd_module, asd_data_type, asd_max_scope)::text <> ('SALES', 'TEXT', 'COMPANY')::text)
            OR (asd_key = 'sales.gst_reminder' AND (asd_module, asd_data_type, asd_max_scope)::text <> ('SALES', 'BOOL', 'DEVICE')::text)
    ) c;
    IF v IS NOT NULL THEN RAISE EXCEPTION 'E-invoice phase 2: %. Nothing was changed.', v; END IF;
END $$;

-- 1
INSERT INTO public.app_setting_def
       (asd_id, asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values, asd_max_scope,
        asd_label, asd_description, asd_sort_order, asd_created_by)
VALUES ('01a2d11e-267f-79cb-b3f6-5ba5a2736160', 'sales.print_before_einvoice', 'SALES', 'GST', 'TEXT', 'ASK', '["ASK", "ALLOW", "STOP"]'::jsonb, 'COMPANY',
        'Print before the e-invoice is ready',
        'For a customer with a GST number. ASK = asks before it prints, ALLOW = prints, STOP = does not print until the e-invoice is made.', 123, 'system'),
       ('01a2d11e-2694-76bc-bd66-5e6687f9d4f2', 'sales.gst_reminder', 'SALES', 'GST', 'BOOL', 'true', NULL, 'DEVICE',
        'Remind when NexERP opens',
        'Shows how many bills are waiting, failed or near the last day. Only when there is something to do, and only to users who may open the list.', 124, 'system')
ON CONFLICT (asd_key) DO NOTHING;

-- 2
INSERT INTO public.print_purpose
       (ppo_id, ppo_company_id, ppo_code, ppo_name, ppo_src_module, ppo_doc_type, ppo_copy_count,
        ppo_copy_labels, ppo_allow_reprint, ppo_sort_order, ppo_notes, ppo_is_active, ppo_is_deleted)
VALUES ('01a2d102-c595-711a-b92f-e7be62f4eee0', NULL, 'SALE_EINVOICE', 'Tax Invoice with e-invoice', 'SALES', 'SALE_BILL', 3,
        'ORIGINAL,DUPLICATE,TRIPLICATE', true, 12,
        'A Sales Bill with a live e-invoice: the QR must be on the paper, so it prints on an A4 that has a place for it. Chosen by the program. docId = sb_id, accYear = sb_acc_year.',
        true, false)
ON CONFLICT (ppo_id) DO NOTHING;

-- 3
INSERT INTO public.print_template_assignment
       (pta_id, pta_company_id, pta_branch_id, pta_device_id, pta_purpose_id, pta_template_id, pta_template_company_key,
        pta_output_mode, pta_remarks, pta_is_active)
SELECT '01a2d102-c5a4-7348-975a-6d691f3ee84d'::uuid, NULL, NULL, NULL, p.ppo_id, t.ptl_id, t.ptl_company_key,
       'PRINT', 'Tax Invoice A4 for a bill with an e-invoice, every company, branch and counter', true
  FROM public.print_purpose p
  JOIN public.print_template t ON t.ptl_company_id IS NULL AND t.ptl_code = 'SALE_INVOICE_A4'
                              AND t.ptl_is_deleted = false AND t.ptl_is_active = true AND t.ptl_published_rev_id IS NOT NULL
 WHERE p.ppo_id = '01a2d102-c595-711a-b92f-e7be62f4eee0'::uuid AND p.ppo_is_deleted = false
   AND NOT EXISTS (SELECT 1 FROM public.print_template_assignment a
                    WHERE a.pta_id = '01a2d102-c5a4-7348-975a-6d691f3ee84d'::uuid
                       OR (a.pta_purpose_id = p.ppo_id AND a.pta_company_id IS NULL AND a.pta_branch_id IS NULL
                           AND a.pta_device_id IS NULL AND a.pta_output_mode = 'PRINT' AND a.pta_is_deleted = false));

-- 4 Never stops: a grid that somebody edited is left as it is, with a notice (as 20261116110000 does).
DO $do$
DECLARE
    v_old text := $sql$       CASE
           WHEN (cpp.ppo_id IS NOT NULL$sql$;
    v_new text := $sql$       CASE
           WHEN EXISTS (SELECT 1
               FROM accounts.acc_voucher_doc_register gr
               JOIN accounts.acc_voucher_doc_einvoice ge ON ge.gde_gdr_id = gr.gdr_id AND ge.gde_acc_year = gr.gdr_acc_year
              WHERE ge.gde_acc_year = 'iacc_year'
                AND ge.gde_company_id = 'icompany_id'::uuid
                AND ge.gde_branch_id = 'ibranch_id'::uuid
                AND gr.gdr_acc_year = 'iacc_year'
                AND gr.gdr_source_module = 'SALES'
                AND gr.gdr_source_doc_id = b.sb_id
                AND gr.gdr_is_deleted = false
                AND ge.gde_is_deleted = false
                AND ge.gde_status = 'GENERATED'
                AND ge.gde_environment = 'PRODUCTION'
                AND NULLIF(btrim(ge.gde_irn), '') IS NOT NULL)
            AND EXISTS (SELECT 1 FROM public.print_purpose ep
              WHERE ep.ppo_company_id IS NULL AND ep.ppo_code = 'SALE_EINVOICE'
                AND ep.ppo_is_deleted = false AND ep.ppo_is_active = true
                AND EXISTS (SELECT 1
               FROM (SELECT da.pta_template_id
                       FROM public.print_template_assignment da
                      WHERE da.pta_purpose_id = ep.ppo_id
                        AND da.pta_output_mode = 'PRINT'
                        AND da.pta_is_active = true AND da.pta_is_deleted = false
                        AND (da.pta_company_id IS NULL OR da.pta_company_id = b.sb_company_id)
                        AND da.pta_branch_id IS NULL AND da.pta_device_id IS NULL
                      ORDER BY da.pta_specificity DESC, da.pta_created_on DESC
                      LIMIT 1) dw
               JOIN public.print_template dwt ON dwt.ptl_id = dw.pta_template_id
              WHERE dwt.ptl_is_active = true AND dwt.ptl_is_deleted = false
                AND dwt.ptl_published_rev_id IS NOT NULL
                AND (dwt.ptl_company_id IS NULL OR dwt.ptl_company_id = b.sb_company_id)))
               THEN 'SALE_EINVOICE'
           WHEN (cpp.ppo_id IS NOT NULL$sql$;
    v_sql text;
BEGIN
    SELECT grid_sql INTO v_sql FROM fixed.grid_details WHERE grid_id = 86 FOR UPDATE;
    IF NOT FOUND THEN
        RAISE NOTICE '20270101130000_gst_documents_p2: grid 86 is not here (new database: Grid_Details.sql brings it). Skipped.'; RETURN;
    ELSIF position('SALE_EINVOICE' IN v_sql) > 0 THEN
        RAISE NOTICE '20270101130000_gst_documents_p2: grid 86 knows SALE_EINVOICE already. Nothing to do.'; RETURN;
    ELSIF md5(btrim(regexp_replace(v_sql, '\s+', ' ', 'g'))) <> '3cf4ab10ed97bb322714af26e79014e8'
          OR length(v_sql) - length(replace(v_sql, v_old, '')) <> length(v_old) THEN
        RAISE NOTICE '20270101130000_gst_documents_p2: the SQL of grid 86 was edited here. Left as it is: from the list of bills, a bill with an e-invoice prints on the usual design.'; RETURN;
    END IF;
    UPDATE fixed.grid_details
       SET grid_sql = replace(v_sql, v_old, v_new), grid_modified_by = 'system', grid_modified_on = now()
     WHERE grid_id = 86;
END $do$;
