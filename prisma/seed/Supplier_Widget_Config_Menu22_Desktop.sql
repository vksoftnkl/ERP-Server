-- Supplier Master ("Suppliers", menu 22) — its Desktop widget-master config:
-- the same rows migration 20261209130000_supplier_import (step 4) writes.
--
-- 12 fixed.form_section rows (platform Desktop) and the 47 fixed.form_field rows
-- under them: what the Qt Supplier card's right-click "Visibility Settings" and
-- menu 243 "Widgets" edit, what NexCrudForm reads (/widget-masters/config?
-- menu_id=22&platform=Desktop) to hide a heading or field whose key matches, and
-- what Supplier Import (menu 314) reads to leave a hidden field out of its
-- template (plan-supplier-import-2026-12-08 N1 / decision 27, Q15).
--
--   identity         supGstNo supShort supGroupId supCompanyId supBranchId
--                    supGstType supPurchaseType supPanNo supDrugLiscenceNo supIsActive
--   address          supAddr1 supAddr2 supAddr3 supCity supDistrict supStateCode
--                    supPincode supCountry
--   contact          supTel supPhone supMailId supWhatsappNo supWebsiteAddress
--   notes            (tab heading, no field)
--   terms            supChequePreName supCreditDays supCashDiscPerc
--   bankSection      ledgerBankAccount
--   collDaysSection  supCollectionDays supNotes
--   purchaseTab      (tab heading, no field)
--   msmeSection      supMsmeCategory supMsmeActivity supMsmeAgreement supMsmeAgreedDays
--   licenceSection   supDrugLicenceExpiry supFssaiNo supFssaiValidTo
--   entrySection     supDefaultGodownId supShowNotesOnEntry supIsImport
--   regional         supRegionName supRegionAddr1..3 supRegionCity
--                    supRegionDistrict supRegionStateName supRegionCountry
--
-- section_name is the card's heading key and field_name the card's field key
-- (= the save DTO key), as NexERP supplier_entry.cpp declares them;
-- field_gui_name is the card's label. supName has no row: it is always shown.
-- Everything ships visible, so the card looks the same until someone hides
-- something. The 3 Web sections of menu 22 (Supplier_Widget_Config_Menu22.sql,
-- label-named fields for the paused React client) are a separate platform and
-- are never read or matched here.
--
-- WHY A TARGETED SEED: Form_Section.sql skips a menu that already has any section
-- and Form_Field.sql a section that already has any field, so neither adds a newly
-- configured screen to a laid-out database (precedent:
-- Sale_Order_Widget_Config_Menu11_Desktop.sql).
--
-- Matched by NAME, never by id: a section by menu 22 + Desktop + section_name, a
-- field by its name anywhere under menu 22 Desktop. Ids come from the sequences
-- (pushed past the table's max first). Existing rows are never updated, so a
-- site's own hides and labels survive every run. Runs after Menu_Master.sql (FK)
-- and Form_Section.sql / Form_Field.sql (manifest order); does nothing while menu
-- 22 is absent.
--
-- Idempotent: a second run inserts nothing. Safe to re-run.
-- Run: psql "$DATABASE_URL" -f prisma/seed/Supplier_Widget_Config_Menu22_Desktop.sql
--      or: npm run seed:run -- --only=Supplier_Widget_Config_Menu22_Desktop.sql

BEGIN;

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

COMMIT;
