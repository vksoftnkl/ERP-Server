-- ═══════════════════════════════════════════════════════════════════════════
--  A NEW database: leave the reference data to the seed files      2026-12-03
--
--  Found installing on a new Windows server (vknexerp): on a new database
--  `prisma migrate deploy` runs every migration first and the seed files
--  (prisma/seed) only afterwards — `npm run db:deploy`, or the startup seed
--  under DB_AUTO_SEED. Two things then went wrong that never show on a
--  database that has been seeded before:
--
--  1. UI configuration. Many migrations insert grids, grid columns, item-grid
--     layouts (ui_tables / ui_table_columns), dropdowns and widget-master
--     forms; later migrations and saved layouts changed a good part of them,
--     and the seed files carry the current rows, exported from the reference
--     database with their ids. On a new database the migrations' rows land
--     first: some at other ids than the client asks for (MAX+1 / nextval —
--     Receipts at 41 instead of 108, App Themes at 124 instead of 125), some
--     in their first, superseded form. The seed files insert with ON CONFLICT
--     DO NOTHING, or skip a grid / layout / menu that already has rows, so the
--     current row never landed: duplicate and out-of-date grids.
--     So the eight tables are cleared here, and the seed files that run next
--     are their only source.
--
--  2. Nineteen settings of the first catalogue (20260812120000_add_app_settings:
--     accounts.allow_backdated_entry … system.session_idle_timeout_min) that no
--     server or client code reads. The reference database dropped them; a new
--     one showed them in App Settings as switches that do nothing. Removed here.
--
--  3. system.font_capitalization (every name field's case, NexLineEditCapz)
--     was added to the reference database by hand on 2026-10-23, never by a
--     migration, so no other database has it and nobody can set it there. It
--     is added below, if missing, on EVERY database.
--
--  Steps 1 and 2 run only on a database that has NEVER BEEN SEEDED: the seed
--  runner has recorded no run (public._erp_seed_history, from 20260829060000,
--  is empty) AND the menu tree is empty (Menu_Master.sql is the first seed, and
--  no migration can add a menu to an empty tree). On every database that has
--  been seeded once — dev, the VPS, each install — they change nothing.
--
--  The rows never left this database, so the cloud-sync tombstones the delete
--  triggers write (zz_sync_log_delete) are removed again: a sync must not be
--  told to delete grid 108 elsewhere.
--
--  From here on a migration that adds or changes a grid, dropdown, item-grid
--  layout or form puts the same final row in the seed file, as before; on a new
--  database it is the seed file's row that counts.
-- ═══════════════════════════════════════════════════════════════════════════

DO $$
DECLARE
    v_last_tombstone bigint;
BEGIN
    IF EXISTS (SELECT 1 FROM public._erp_seed_history)
       OR EXISTS (SELECT 1 FROM fixed.menu_master) THEN
        RETURN;  -- seeded before: nothing to do
    END IF;

    SELECT COALESCE(max(sdr_id), 0) INTO v_last_tombstone FROM public.sync_deleted_rows;

    -- 1 · UI configuration: the seed files provide it
    DELETE FROM fixed.form_field;
    DELETE FROM fixed.form_section;
    DELETE FROM fixed.dropdown_columns;
    DELETE FROM fixed.dropdown_details;
    DELETE FROM fixed.grid_columns;
    DELETE FROM fixed.grid_details;
    DELETE FROM fixed.ui_table_columns;
    DELETE FROM fixed.ui_tables;

    -- 2 · the first catalogue's settings nothing reads (no values on a new database)
    DELETE FROM public.app_setting_def
     WHERE asd_key IN ('accounts.allow_backdated_entry', 'accounts.backdated_entry_days',
                       'accounts.credit_limit_check', 'inventory.batch_expiry_alert_days',
                       'inventory.enforce_batch_on_issue', 'print.bill_copies',
                       'print.default_printer', 'print.print_after_save',
                       'sales.allow_negative_stock', 'sales.allow_rate_edit',
                       'sales.hold_expiry_minutes', 'sales.max_discount_percent',
                       'sales.quotation_validity_days', 'sales.round_off_bill_total',
                       'system.date_format', 'system.decimal_places_qty',
                       'system.decimal_places_rate', 'system.enable_audit_trail',
                       'system.session_idle_timeout_min');

    -- nothing was ever synced from this database: drop the tombstones written above
    DELETE FROM public.sync_deleted_rows WHERE sdr_id > v_last_tombstone;

    RAISE NOTICE 'New database: UI configuration and retired settings cleared; the seed files provide the rest.';
END $$;

-- 3 · system.font_capitalization, as the reference database holds it (every database)
INSERT INTO public.app_setting_def
       (asd_key, asd_module, asd_group, asd_data_type, asd_default_value, asd_allowed_values,
        asd_max_scope, asd_label, asd_description, asd_sort_order, asd_is_active,
        asd_needs_relogin, asd_created_by)
SELECT 'system.font_capitalization', 'SYSTEM', 'Display', 'TEXT', 'TITLE',
       '["TITLE", "UPPER", "LOWER", "MIXED"]'::jsonb,
       'USER', 'Name field capitalization',
       'How every name field rewrites what is typed into it: TITLE capitalizes each word, UPPER and LOWER force a case, MIXED leaves it exactly as typed. Applies to every code and name field on every entry screen. Settable per user, because it is a typing habit rather than a company policy. Tamil words carrying a left-joining vowel sign are always left as typed, since capitalizing one mangles them.',
       25, true, false, 'SYSTEM'
 WHERE NOT EXISTS (SELECT 1 FROM public.app_setting_def WHERE asd_key = 'system.font_capitalization');
