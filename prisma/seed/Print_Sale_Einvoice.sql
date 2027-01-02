-- Seed: the print design of a Sales Bill with an e-invoice (purpose SALE_EINVOICE), for every company.
-- The purpose comes from migration 20270101130000_gst_documents_p2, which also makes this row where the design
-- SALE_INVOICE_A4 is installed already. In a new shop the designs come after the migrations: the first start after
-- that makes the row here. It never changes a row, and one that the shop deleted or replaced stays so.
BEGIN;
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

COMMIT;
