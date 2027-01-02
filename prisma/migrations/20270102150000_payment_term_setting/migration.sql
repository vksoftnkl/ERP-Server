-- Setting "Allow payment term change" (sales.allow_payment_term_change), one row, OFF.
-- NexERP has read this key since 2026-09-24 (Sales Bill, Terms box); the row was never added,
-- so the Settings screen could not show it. OFF = same as today. Idempotent.
-- Way back (only while no branch has a value for it):
--   DELETE FROM public.app_setting_def WHERE asd_key = 'sales.allow_payment_term_change';
INSERT INTO public.app_setting_def
       (asd_id, asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_max_scope,
        asd_label, asd_description, asd_sort_order, asd_created_by)
VALUES ('01a2d5c5-4dd6-7a29-8d86-ef25af674bd1', 'sales.allow_payment_term_change', 'SALES', 'Credit', 'BOOL', 'false', 'BRANCH',
        'Allow payment term change',
        'Sales Bill, Terms box. Off: the bill keeps the customer''s own term (Credit when credit is allowed for the customer, otherwise Cash). On: the user may change Cash / Credit on the bill. A customer without credit is still refused on Credit.',
        61, 'system')
ON CONFLICT (asd_key) DO NOTHING;
