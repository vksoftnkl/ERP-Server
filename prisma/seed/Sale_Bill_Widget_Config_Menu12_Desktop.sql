-- Sales Bill ("Sales Bill", menu 12) — its Desktop widget-master config, the R1
-- screen's hide tree: the same rows migration 20261218100000_sales_bill_r1_widgets
-- writes (plan Shared/Prathap/sales/sales-bill-rework-2026-12-18/
-- plan-sales-bill-rework-2026-12-18.md §4.2 step 5, §4.4.6), with the 7 R2 quick
-- buttons and their positions as migration 20261218200000_sales_bill_r2_lines writes them
-- (addendum-1-r2-line-filling-2026-12-18.md §4.2 D4), and R3's 5 transport fields and the
-- col.chargeLine label as migration 20261221100000_sales_bill_r3_charges writes them
-- (addendum-2-r3-charges-2026-12-18.md §4.2 D9).
--
-- 9 fixed.form_section rows (platform Desktop) and the 57 fixed.form_field rows
-- under them: what the Qt screen's right-click "Visibility Settings" and menu 243
-- "Widgets" edit, and what NexDialog reads (/widget-masters/config?menu_id=12&
-- platform=Desktop) to hide a widget whose .ui fieldKey / sectionKey matches.
--
--   header        sbCustAddr, sbCustGstin, sbBillType, sbPriceLevel, godown,
--                 sbDeliveryMode, sbVchrTypeId, sbHasPromo, sbHasLoyalty, beat,
--                 sbUsrRefno (Order No + its date), sbVehicleNo (30-12)
--   staff         sbSalesmanId, sbLoadmanId, sbDriverId, sbPackedId (off),
--                 sbSupervisorId, sbAgentId (off)
--   transport     sbVehicleId, sbTransporterId, sbLrNo, sbDistanceKm,
--                 sbShipAddrId (R3)
--   remarks       (section only)
--   account       (section only)
--   charges       sbHasFreight, sbHasLoad, sbHasUnload, otherCharges
--   line_strip    (section only)
--   line_columns  col.godown, col.sch, col.mrp, col.disc, col.gst, col.stock,
--                 col.delivered, col.batch (off), col.chargeLine (off),
--                 col.taxDetail (off)
--   quick         q.fromQuote, q.fromOrder, q.fromChallan, q.hold,
--                 q.discountAll, q.raiseRates, q.lastRates (R2), q.checkPrice
--                 (R2), q.cost, q.addCustomer, q.custHistory (R2), q.ledger
--                 (R2), q.receipt (R2), q.returns (R2), q.splitStock (R2),
--                 q.eInvoice, q.eWay, q.whatsapp, q.prevNext, q.history
--
-- field_name is the save payload's key (godown, otherCharges, col.* and q.* are
-- screen-only keys); field_gui_name is the label. Packed by and Agent ship hidden
-- (the bill has hidden them since 24-09), and so do the three optional grid-column
-- fields; everything else ships visible. Bill date, Customer, Mobile, Barcode,
-- Item, Qty, Rate, Amount, Net, the bill amount and Save are never listed (D26).
-- The menu-12 Web sections (Sale_Bill_Widget_Config_Menu12.sql) are a different
-- platform and are not touched.
--
-- WHY A TARGETED SEED: Form_Section.sql skips a menu that already has any section
-- (menu 12 has its Web pair) and Form_Field.sql a section that already has any
-- field, so neither adds a newly configured screen to a laid-out database
-- (precedent: Sale_Order_Widget_Config_Menu11_Desktop.sql).
--
-- Matched by NAME, never by id: a section by menu 12 + Desktop + section_name, a
-- field by its name anywhere under menu 12 Desktop. Ids come from the sequences
-- (pushed past the table's max first). Existing rows are never updated, so a
-- site's own hides and labels survive every run. Runs after Menu_Master.sql (FK)
-- and Form_Section.sql / Form_Field.sql (manifest order); does nothing while menu
-- 12 is absent.
--
-- Idempotent: a second run inserts nothing. Safe to re-run.
-- Run: psql "$DATABASE_URL" -f prisma/seed/Sale_Bill_Widget_Config_Menu12_Desktop.sql
--      or: npm run seed:run -- --only=Sale_Bill_Widget_Config_Menu12_Desktop.sql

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
SELECT 12, v.name, v.gui, v.pos, true, 'Desktop', 'system'
  FROM (VALUES
               ('header', 'Header', 1),
               ('staff', 'Staff', 2),
               ('transport', 'Transport', 3),
               ('remarks', 'Remarks', 4),
               ('account', 'Account', 5),
               ('charges', 'Charges', 6),
               ('line_strip', 'Line strip', 7),
               ('line_columns', 'Line columns', 8),
               ('quick', 'Quick buttons', 9)
       ) AS v(name, gui, pos)
 WHERE EXISTS (SELECT 1 FROM fixed.menu_master WHERE menu_id = 12)
   AND NOT EXISTS (SELECT 1 FROM fixed.form_section s
                    WHERE s.section_menu_id = 12
                      AND s.section_platform = 'Desktop'
                      AND lower(btrim(s.section_name)) = v.name)
 ORDER BY v.pos;

WITH sec AS (
    SELECT DISTINCT ON (lower(btrim(section_name))) lower(btrim(section_name)) AS sname, section_id
      FROM fixed.form_section
     WHERE section_menu_id = 12
       AND section_platform = 'Desktop'
     ORDER BY lower(btrim(section_name)), section_id
)
INSERT INTO fixed.form_field
       (field_section_id, field_name, field_gui_name, field_position,
        field_visibility, field_created_by)
SELECT sec.section_id, v.fname, v.gui, v.pos, v.vis, 'system'
  FROM (VALUES
    ('header', 'sbCustAddr', 'Address · Place · PIN', 1, true),
    ('header', 'sbCustGstin', 'GSTIN', 2, true),
    ('header', 'sbBillType', 'Term', 3, true),
    ('header', 'sbPriceLevel', 'Price level', 4, true),
    ('header', 'godown', 'Godown', 5, true),
    ('header', 'sbDeliveryMode', 'Delivery', 6, true),
    ('header', 'sbVchrTypeId', 'Type', 7, true),
    ('header', 'sbHasPromo', 'Promo', 8, true),
    ('header', 'sbHasLoyalty', 'Loyalty', 9, true),
    ('header', 'beat', 'Beat', 10, true),
    ('header', 'sbUsrRefno', 'Order No · Date', 11, true),
    ('header', 'sbVehicleNo', 'Vehicle No', 12, true),
    ('staff', 'sbSalesmanId', 'Salesman', 1, true),
    ('staff', 'sbLoadmanId', 'Loadman', 2, true),
    ('staff', 'sbDriverId', 'Driver', 3, true),
    ('staff', 'sbPackedId', 'Packed by', 4, false),
    ('staff', 'sbSupervisorId', 'Supervisor', 5, true),
    ('staff', 'sbAgentId', 'Agent', 6, false),
    ('transport', 'sbVehicleId', 'Vehicle', 1, true),
    ('transport', 'sbTransporterId', 'Transporter', 2, true),
    ('transport', 'sbLrNo', 'LR no · date', 3, true),
    ('transport', 'sbDistanceKm', 'Distance km', 4, true),
    ('transport', 'sbShipAddrId', 'Ship-to address', 5, true),
    ('charges', 'sbHasFreight', 'Freight', 1, true),
    ('charges', 'sbHasLoad', 'Loading', 2, true),
    ('charges', 'sbHasUnload', 'Unloading', 3, true),
    ('charges', 'otherCharges', 'Other charges', 4, true),
    ('line_columns', 'col.godown', 'Godown', 1, true),
    ('line_columns', 'col.sch', 'Sch (free qty)', 2, true),
    ('line_columns', 'col.mrp', 'MRP', 3, true),
    ('line_columns', 'col.disc', 'Disc%', 4, true),
    ('line_columns', 'col.gst', 'GST%', 5, true),
    ('line_columns', 'col.stock', 'Stock', 6, true),
    ('line_columns', 'col.delivered', 'Delivered · Returned', 7, true),
    ('line_columns', 'col.batch', 'Batch', 8, false),
    ('line_columns', 'col.chargeLine', 'Freight · Loading · Unloading per line', 9, false),
    ('line_columns', 'col.taxDetail', 'Taxable · GST amount', 10, false),
    ('quick', 'q.fromQuote', 'From quotation', 1, true),
    ('quick', 'q.fromOrder', 'From order', 2, true),
    ('quick', 'q.fromChallan', 'From challan', 3, true),
    ('quick', 'q.hold', 'Hold · Pick held', 4, true),
    ('quick', 'q.discountAll', 'Discount all', 5, true),
    ('quick', 'q.raiseRates', 'Raise / lower rates', 6, true),
    ('quick', 'q.lastRates', 'Last rates', 7, true),
    ('quick', 'q.checkPrice', 'Check price', 8, true),
    ('quick', 'q.cost', 'Cost', 9, true),
    ('quick', 'q.addCustomer', 'Quick add customer', 10, true),
    ('quick', 'q.custHistory', 'Customer history', 11, true),
    ('quick', 'q.ledger', 'Ledger', 12, true),
    ('quick', 'q.receipt', 'Receipt', 13, true),
    ('quick', 'q.returns', 'Returns', 14, true),
    ('quick', 'q.splitStock', 'Split stock', 15, true),
    ('quick', 'q.eInvoice', 'E-invoice', 16, true),
    ('quick', 'q.eWay', 'E-way', 17, true),
    ('quick', 'q.whatsapp', 'WhatsApp', 18, true),
    ('quick', 'q.prevNext', 'Previous · Next', 19, true),
    ('quick', 'q.history', 'History', 20, true)
       ) AS v(sname, fname, gui, pos, vis)
  JOIN sec ON sec.sname = v.sname
 WHERE NOT EXISTS (SELECT 1
                     FROM fixed.form_field f
                     JOIN fixed.form_section s ON s.section_id = f.field_section_id
                    WHERE s.section_menu_id = 12
                      AND s.section_platform = 'Desktop'
                      AND lower(btrim(f.field_name)) = lower(v.fname))
 ORDER BY sec.section_id, v.pos;

COMMIT;
