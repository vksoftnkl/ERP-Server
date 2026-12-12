-- ═══════════════════════════════════════════════════════════════════════════
--  Supplier Import (menu 314) + the Supplier card's default template and its
--  Desktop Visibility Settings rows: seeds only                  2026-12-09
--  Folder: prisma/migrations/20261209130000_supplier_import/ (share copy:
--  Shared/Prathap/purchase/sql/20261209130000_supplier_import.sql).
--
--  Plan: Shared/Prathap/purchase/plan-supplier-import-2026-12-08.md rev 1,
--  section 3.2 (SI-01, SI-02, SI-03), decisions 1 / 2 / 3 / 19 / 27, N1; the
--  user's answers are at the foot of supplier-import-questions-v1-2026-12-08.md
--  ("All recommended" 08-12; "go" 09-12 with N1-N3, Q-A, Q-B). Sorts after
--  20261209120000_kit_p1_b2_wording, which is applied on dev and is not edited.
--  Read from the live dev DB on 2026-12-09: menu_master max id 313 (sequence
--  last_value 313), menu 314 free, nothing under 2 Purchase at 11.00
--  (22 Suppliers 10.00 with a separator, 26 Purchase Masters 20.00), no menu
--  named like "import" but 313; 0 user_menus rows for 314; one live
--  user_master row with login VKPOS; no app_setting_def row
--  masters.supplier_form_defaults; menu 22 has 3 Web form_section rows and
--  0 Desktop; form_section max id 177 and form_field max id 1292 (both
--  sequences at their max).
--
--   0 · guard: menu 314 held by another name / parent, or "Supplier Import"
--       under another id, stops the migration.
--   1 · menu 314 "Supplier Import" under 2 Purchase at 11.00 (right after
--       22 Suppliers), visible, active, no separator, no alias, no icons,
--       verbs {VIEW,CREATE} (Q2: VIEW opens the screen, downloads the
--       template, checks a file and saves the problem rows; CREATE imports;
--       Create on Suppliers 22 does not imply it). Parent 2 absent (a new
--       database: the seeds run after the migrations) = skipped;
--       Menu_Master.sql carries the row and its verbs. Then the sequence is
--       moved past the highest id (never back).
--   2 · VKPOS grant (Q2, for the tests): one public.user_menus row for each
--       live user_master row whose login is exactly VKPOS (one on dev):
--       view + create, visible, every other flag false, created by VKPOS's
--       own usr_id. Skipped when VKPOS is absent (a new database gets none),
--       when menu 314 is absent, and when VKPOS already has a 314 row, live
--       or deleted (a deleted row is an admin's untick: it is left as it is).
--       Every other user gets nothing: the admin ticks the right per user
--       (rule 11-20).
--   3 · public.app_setting_def masters.supplier_form_defaults (Q3): what the
--       Supplier card's "Save as Default Template" writes (this branch, else
--       the company) and what the import's "Blank cells take" strip reads.
--       The same columns and values as masters.customer_form_defaults /
--       masters.item_form_defaults (20260829061000_seed_masters_form_defaults):
--       MASTERS / Defaults / TEXT / default NULL / max scope BRANCH / no
--       relogin, sort 30. ON CONFLICT (asd_key) DO NOTHING
--       (ux_app_setting_def_key). app_setting_value.fk_asv_setting points at
--       asd_key, so the card cannot save a template before this row exists.
--       Needs no seeded row, so it runs on a new database too.
--   4 · menu 22 (Suppliers) Desktop Visibility Settings rows (N1): 12
--       fixed.form_section rows (platform Desktop) and 47 fixed.form_field rows
--       under them, everything visible, created by 'system'. Checked against
--       NexERP src/modules/purchase/master/supplier/supplier_entry.cpp
--       (ba87194) on 2026-12-09: section_name = the card's F::heading key (what
--       NexCrudForm::applyFieldConfig matches the server's sectionName with),
--       field_name = the card's field key (= the save DTO key; matched with
--       fieldName), field_gui_name = the card's label (the heading text where
--       the card's control has none: ledgerBankAccount, supCollectionDays).
--       supName has no row: it is always shown (as cusName on the Customer
--       card, menu 10 sections 85-94). "notes" and "purchaseTab" are the tab
--       headings: they hold no field of their own (the fields sit under the
--       headings that follow them), as "notes" (section 90) on the Customer card.
--
--         pos  section_name     section_gui_name   fields
--          1   identity         Identity           supGstNo supShort supGroupId supCompanyId
--                                                  supBranchId supGstType supPurchaseType
--                                                  supPanNo supDrugLiscenceNo supIsActive
--          2   address          Address            supAddr1 supAddr2 supAddr3 supCity
--                                                  supDistrict supStateCode supPincode supCountry
--          3   contact          Contact            supTel supPhone supMailId supWhatsappNo
--                                                  supWebsiteAddress
--          4   notes            Notes              (tab heading)
--          5   terms            Terms              supChequePreName supCreditDays supCashDiscPerc
--          6   bankSection      Bank Details       ledgerBankAccount
--          7   collDaysSection  Collection Days    supCollectionDays supNotes
--          8   purchaseTab      Purchase           (tab heading)
--          9   msmeSection      MSME               supMsmeCategory supMsmeActivity
--                                                  supMsmeAgreement supMsmeAgreedDays
--         10   licenceSection   Licences           supDrugLicenceExpiry supFssaiNo supFssaiValidTo
--         11   entrySection     On entry           supDefaultGodownId supShowNotesOnEntry supIsImport
--         12   regional         Regional Details   supRegionName supRegionAddr1 supRegionAddr2
--                                                  supRegionAddr3 supRegionCity supRegionDistrict
--                                                  supRegionStateName supRegionCountry
--
--       Matched by NAME, never by id: a section by menu 22 + Desktop +
--       section_name, a field by its name anywhere under menu 22 Desktop (the
--       3 Web sections and their label-named fields are never read). Ids come
--       from the sequences, pushed past the table's max first (never back).
--       Existing rows are never updated, so a site's own hides and labels
--       survive. Menu 22 absent (a new database) = nothing; the seed file
--       Supplier_Widget_Config_Menu22_Desktop.sql carries the same rows.
--
--  Not here (plan 3.2 / 3.3): no table, column, CHECK, UNIQUE, index,
--  function, trigger or partition: no db_table_master row, nothing for
--  ensure_acc_year_partitions, no ledger role, no Prisma model change (only
--  the stale index comment in prisma/purchase/suppliers.prisma). No grid,
--  ui_table or dropdown (the screen's grid is fed by the check answer). No
--  wording rows: the 58 SUPPLIER_IMPORT_* rows, PURCHASE_SUPPLIER_NAME_EXISTS
--  offer=yes|no and the 4 new PARTY_NAME_OFFER_* rows are in
--  prisma/seed/Error_Messages.json (catalogue 2026-12-09.3), loaded by the
--  error-messages seed.
--  Offline: seed rows only; no row two branches could both write, no
--  constraint sync could break, no number allocated.
--  Seed files carrying the same rows: Menu_Master.sql (314 + its verbs),
--  Supplier_Widget_Config_Menu22_Desktop.sql (step 4). The VKPOS grant is
--  test data and is in no seed file; the setting row lives in migrations only,
--  as the other two masters.*_form_defaults rows do.
--  LOCKING: INSERTs and setvals only (ROW EXCLUSIVE); lock_timeout 10s anyway,
--  so an unexpected DDL lock makes the migration give up and roll back instead
--  of queueing the tables' readers.
--  Re-runnable: applied twice in one transaction the second run changes
--  nothing; run after the boot seeds it changes nothing they did not.
-- ═══════════════════════════════════════════════════════════════════════════

SET LOCAL lock_timeout = '10s';


-- ── 0 · guard: the id and the name must be free or already ours ───────────
DO $$
DECLARE
    v_clash text;
BEGIN
    SELECT string_agg(x, '; ') INTO v_clash FROM (
        SELECT format('menu %s is "%s" under %s', m.menu_id, m.menu_name, m.menu_parent) AS x
          FROM fixed.menu_master m
         WHERE m.menu_id = 314
           AND (m.menu_name, m.menu_parent) IS DISTINCT FROM ('Supplier Import'::varchar, 2)
        UNION ALL
        SELECT format('"%s" is already menu %s under %s', m.menu_name, m.menu_id, m.menu_parent)
          FROM fixed.menu_master m
         WHERE lower(btrim(m.menu_name)) = 'supplier import'
           AND m.menu_id <> 314
    ) c;
    IF v_clash IS NOT NULL THEN
        RAISE EXCEPTION 'Supplier Import: id or name already taken: %. Pick a free id here, in Menu_Master.sql and in the server / Qt code.', v_clash;
    END IF;
END $$;


-- ── 1 · menu 314 Supplier Import (Q1, Q2) ─────────────────────────────────
INSERT INTO fixed.menu_master
       (menu_id, menu_parent, menu_name, menu_alias, menu_visiblity, menu_position, menu_is_active,
        menu_separator, menu_verbs, menu_created_on, menu_modified_on)
SELECT 314, 2, 'Supplier Import', NULL, true, 11.00, true, false, '{VIEW,CREATE}'::text[], now(), now()
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master p WHERE p.menu_id = 2)
   AND NOT EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 314);

SELECT setval('fixed.menu_master_menu_id_seq',
              GREATEST((SELECT COALESCE(max(menu_id), 1) FROM fixed.menu_master),
                       (SELECT last_value FROM fixed.menu_master_menu_id_seq)));


-- ── 2 · VKPOS: view + create on 314 (Q2, tests only) ──────────────────────
INSERT INTO public.user_menus
       (um_user_id, um_menu_id, um_can_view, um_can_create, um_can_edit, um_can_delete,
        um_can_print, um_can_export, um_visibility, um_is_favourite, um_is_pinned,
        um_sort_order, um_is_deleted, um_created_by, um_can_post, um_can_cancel,
        um_can_amend, um_can_override, um_can_retender)
SELECT u.usr_id, 314, true, true, false, false,
       false, false, true, false, false,
       0, false, u.usr_id, false, false,
       false, false, false
  FROM public.user_master u
 WHERE u.usr_login_name = 'VKPOS'
   AND u.usr_is_deleted = false
   AND EXISTS (SELECT 1 FROM fixed.menu_master m WHERE m.menu_id = 314 AND m.menu_name = 'Supplier Import')
   AND NOT EXISTS (SELECT 1 FROM public.user_menus x WHERE x.um_user_id = u.usr_id AND x.um_menu_id = 314)
ON CONFLICT (um_user_id, um_menu_id) DO NOTHING;


-- ── 3 · masters.supplier_form_defaults (Q3) ───────────────────────────────
INSERT INTO public.app_setting_def
    (asd_key, asd_module, asd_group, asd_data_type, asd_default_value,
     asd_allowed_values, asd_min_value, asd_max_value, asd_max_scope,
     asd_label, asd_description, asd_sort_order, asd_needs_relogin,
     asd_created_by)
VALUES
('masters.supplier_form_defaults', 'MASTERS', 'Defaults', 'TEXT', NULL,
 NULL, NULL, NULL, 'BRANCH',
 'Supplier form defaults',
 'Values the new-supplier form starts with (group, state, purchase type, terms), so a branch that buys from the same kind of supplier does not retype them. Free text; the client reads it and pre-fills the form.',
 30, false, 'SYSTEM')
ON CONFLICT (asd_key) DO NOTHING;


-- ── 4 · menu 22 Desktop Visibility Settings rows (N1) ─────────────────────
SELECT setval(pg_get_serial_sequence('fixed.form_section', 'section_id'), MAX(section_id))
  FROM fixed.form_section
HAVING MAX(section_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.form_section', 'section_id')::regclass), 0);

SELECT setval(pg_get_serial_sequence('fixed.form_field', 'field_id'), MAX(field_id))
  FROM fixed.form_field
HAVING MAX(field_id) > COALESCE(
           pg_sequence_last_value(pg_get_serial_sequence('fixed.form_field', 'field_id')::regclass), 0);

INSERT INTO fixed.form_section
       (section_menu_id, section_name, section_gui_name, section_position,
        section_visibility, section_platform, section_created_by)
SELECT 22, v.name, v.gui, v.pos, true, 'Desktop', 'system'
  FROM (VALUES
               ('identity',        'Identity',          1),
               ('address',         'Address',           2),
               ('contact',         'Contact',           3),
               ('notes',           'Notes',             4),
               ('terms',           'Terms',             5),
               ('bankSection',     'Bank Details',      6),
               ('collDaysSection', 'Collection Days',   7),
               ('purchaseTab',     'Purchase',          8),
               ('msmeSection',     'MSME',              9),
               ('licenceSection',  'Licences',         10),
               ('entrySection',    'On entry',         11),
               ('regional',        'Regional Details', 12)
       ) AS v(name, gui, pos)
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master WHERE menu_id = 22)
   AND NOT EXISTS (SELECT 1 FROM fixed.form_section s
                    WHERE s.section_menu_id = 22
                      AND s.section_platform = 'Desktop'
                      AND lower(btrim(s.section_name)) = lower(v.name))
 ORDER BY v.pos;

WITH sec AS (
    SELECT DISTINCT ON (lower(btrim(section_name))) lower(btrim(section_name)) AS sname, section_id
      FROM fixed.form_section
     WHERE section_menu_id = 22
       AND section_platform = 'Desktop'
     ORDER BY lower(btrim(section_name)), section_id
)
INSERT INTO fixed.form_field
       (field_section_id, field_name, field_gui_name, field_position,
        field_visibility, field_created_by)
SELECT sec.section_id, v.fname, v.gui, v.pos, true, 'system'
  FROM (VALUES
    ('identity',        'supGstNo',             'GST No',                                  1),
    ('identity',        'supShort',             'Short Name',                              2),
    ('identity',        'supGroupId',           'Group',                                   3),
    ('identity',        'supCompanyId',         'Company',                                 4),
    ('identity',        'supBranchId',          'Branch',                                  5),
    ('identity',        'supGstType',           'GST Type',                                6),
    ('identity',        'supPurchaseType',      'Purchase Type',                           7),
    ('identity',        'supPanNo',             'PAN No',                                  8),
    ('identity',        'supDrugLiscenceNo',    'Drug Licence No',                         9),
    ('identity',        'supIsActive',          'Active',                                 10),
    ('address',         'supAddr1',             'Address 1',                               1),
    ('address',         'supAddr2',             'Address 2',                               2),
    ('address',         'supAddr3',             'Address 3',                               3),
    ('address',         'supCity',              'City',                                    4),
    ('address',         'supDistrict',          'District',                                5),
    ('address',         'supStateCode',         'State',                                   6),
    ('address',         'supPincode',           'Pincode',                                 7),
    ('address',         'supCountry',           'Country',                                 8),
    ('contact',         'supTel',               'Telephone',                               1),
    ('contact',         'supPhone',             'Phone',                                   2),
    ('contact',         'supMailId',            'Email',                                   3),
    ('contact',         'supWhatsappNo',        'WhatsApp',                                4),
    ('contact',         'supWebsiteAddress',    'Website',                                 5),
    ('terms',           'supChequePreName',     'Cheque Pre-Name',                         1),
    ('terms',           'supCreditDays',        'Credit Days',                             2),
    ('terms',           'supCashDiscPerc',      'Cash Disc %',                             3),
    ('bankSection',     'ledgerBankAccount',    'Bank Details',                            1),
    ('collDaysSection', 'supCollectionDays',    'Collection Days',                         1),
    ('collDaysSection', 'supNotes',             'Notes',                                   2),
    ('msmeSection',     'supMsmeCategory',      'MSME Category',                           1),
    ('msmeSection',     'supMsmeActivity',      'MSME Activity',                           2),
    ('msmeSection',     'supMsmeAgreement',     'Written agreement (agreed days, max 45)', 3),
    ('msmeSection',     'supMsmeAgreedDays',    'Agreed Days',                             4),
    ('licenceSection',  'supDrugLicenceExpiry', 'Drug Licence To',                         1),
    ('licenceSection',  'supFssaiNo',           'FSSAI No',                                2),
    ('licenceSection',  'supFssaiValidTo',      'FSSAI Valid To',                          3),
    ('entrySection',    'supDefaultGodownId',   'Default Godown',                          1),
    ('entrySection',    'supShowNotesOnEntry',  'Show the notes when picked on a bill',    2),
    ('entrySection',    'supIsImport',          'Import / overseas supplier',              3),
    ('regional',        'supRegionName',        'Regional Name',                           1),
    ('regional',        'supRegionAddr1',       'Address 1',                               2),
    ('regional',        'supRegionAddr2',       'Address 2',                               3),
    ('regional',        'supRegionAddr3',       'Address 3',                               4),
    ('regional',        'supRegionCity',        'City',                                    5),
    ('regional',        'supRegionDistrict',    'District',                                6),
    ('regional',        'supRegionStateName',   'State',                                   7),
    ('regional',        'supRegionCountry',     'Country',                                 8)
       ) AS v(sname, fname, gui, pos)
  JOIN sec ON sec.sname = lower(v.sname)
 WHERE NOT EXISTS (SELECT 1
                     FROM fixed.form_field f
                     JOIN fixed.form_section s ON s.section_id = f.field_section_id
                    WHERE s.section_menu_id = 22
                      AND s.section_platform = 'Desktop'
                      AND lower(btrim(f.field_name)) = lower(v.fname))
 ORDER BY sec.section_id, v.pos;
