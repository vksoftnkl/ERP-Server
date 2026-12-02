-- ═══════════════════════════════════════════════════════════════════════════
--  GRN: supplier required (company setting)                       2026-12-02
--  Folder: prisma/migrations/20261202160000_grn_supplier_required/ (share
--  copy: Shared/Prathap/purchase/sql/20261202160000_grn_supplier_required.sql,
--  run by Shared/Prathap/admin/sql/run-grn-supplier-required-apply.sh,
--  checked by grn-supplier-required-assert.sql there).
--
--  The user's decision of 2026-12-02 evening, on top of the Pending GRNs /
--  placeholder-supplier plan (purchase/mockup-grn-pending-v3-2026-12-02.md;
--  its setting purchase.grn_unknown_supplier_id came with
--  20261202130000_grn_pending). Sorts after
--  20261202150000_app_theme_template_v72, which is applied on dev and is not
--  edited. The key was read as free on the live dev DB on 2026-12-02.
--
--   0 · guard: the key already defined with another module / type / scope
--       stops the migration.
--   1 · setting purchase.grn_supplier_required: PURCHASE / Entry, BOOL (the
--       yes / no type of public.app_setting_def, as
--       purchase.close_po_on_first_bill; no allowed-values list), default
--       true, max scope COMPANY, sort 45 (just before 50 "Supplier not known
--       (GRN)"), no relogin. Yes = every GRN needs its real supplier and
--       SUPPLIER NOT KNOWN is refused; No = a GRN may be saved with the
--       supplier blank, and Save asks and puts it under SUPPLIER NOT KNOWN
--       (the supplier picked in purchase.grn_unknown_supplier_id). The server
--       reads it; nothing here enforces it. No seed file holds settings: this
--       migration is its copy (as purchase.grn_unknown_supplier_id).
--   2 · assert: the row is there, live, BOOL, COMPANY.
--
--  Not here: no table, column, CHECK, index, function, trigger or partition;
--  no db_table_master row; no Prisma change; no wording rows.
--  Offline: one definition row; no row two branches could both write. The
--  value is per company.
--  LOCKING: one INSERT (ROW EXCLUSIVE), which does not wait for the readers of
--  vknex-dbsync; lock_timeout 10s anyway, so an unexpected DDL lock makes the
--  migration give up and roll back instead of queueing the table's readers.
--  Re-runnable: a second run changes nothing.
-- ═══════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '10s';


-- ── 0 · guard: the key must be free or already ours ────────────────────────
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(format('setting %s (%s / %s, %s, %s)', s.asd_key, s.asd_module, s.asd_group, s.asd_data_type, s.asd_max_scope), '; ')
      INTO v_clash
      FROM public.app_setting_def s
     WHERE s.asd_key = 'purchase.grn_supplier_required'
       AND (s.asd_module::text, s.asd_data_type::text, s.asd_max_scope::text) IS DISTINCT FROM ('PURCHASE', 'BOOL', 'COMPANY');
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'GRN supplier required: the key is already defined otherwise: %. Pick another key here and in the server / Qt code.', v_clash;
    END IF;
END $$;


-- ── 1 · setting purchase.grn_supplier_required ─────────────────────────────
INSERT INTO public.app_setting_def
    (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values,
     asd_min_value, asd_max_value, asd_max_scope, asd_label, asd_description, asd_sort_order,
     asd_needs_relogin, asd_created_by)
VALUES
    ('purchase.grn_supplier_required', 'PURCHASE', 'Entry', 'BOOL', 'true', NULL,
     NULL, NULL, 'COMPANY', 'GRN: supplier required',
     'Yes = every GRN needs its real supplier; SUPPLIER NOT KNOWN is refused. No = a GRN may be saved with the supplier blank: Save asks and puts it under SUPPLIER NOT KNOWN (pick that supplier in the next setting).',
     45, false, 'system')
ON CONFLICT (asd_key) DO NOTHING;


-- ── 2 · assert ────────────────────────────────────────────────────────────
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM public.app_setting_def
                    WHERE asd_key = 'purchase.grn_supplier_required'
                      AND asd_data_type = 'BOOL' AND asd_max_scope = 'COMPANY'
                      AND asd_is_active AND NOT asd_is_deleted) THEN
        RAISE EXCEPTION 'GRN supplier required: purchase.grn_supplier_required is not a live BOOL / COMPANY setting after the insert';
    END IF;
END $$;
