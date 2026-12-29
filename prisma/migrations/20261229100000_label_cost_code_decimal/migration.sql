-- Cost code: letters for the decimals (29-12-2026)
-- Plan: Shared/Prathap/printing/sticker-printing/cost-code-decimals-2026-12-29/plan.md
--
-- One new per-company setting next to inventory.label_cost_code (sort 60).
-- Empty = the codes print whole rupees only, as before. The server checks the
-- value (exactly 10 letters A-Z, none twice: APP_SETTING_COST_CODE_INVALID).
-- No table or column change. Safe to run twice.

INSERT INTO public.app_setting_def
    (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values,
     asd_min_value, asd_max_value, asd_max_scope, asd_label, asd_description, asd_sort_order, asd_created_by)
VALUES
    ('inventory.label_cost_code_decimal', 'INVENTORY', 'Labels', 'TEXT', NULL, NULL,
     NULL, NULL, 'COMPANY', 'Cost code letters for decimals',
     'Ten different letters for the paise; the first stands for 0. Empty = the codes print whole rupees only.',
     62, 'system')
ON CONFLICT (asd_key) DO NOTHING;
