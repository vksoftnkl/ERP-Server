-- Seed: fixed.ui_tables -- the registry of entry-screen item grids (101 rows).
--
-- 56-59 / 62 / 65 / 66: the purchase screens and Supplier Dues (migration 20261029140000).
-- 67: Cost Price – Bulk Change, menu 298 (migration 20261105120000_cost_price_bulk_change).
-- 68: Qty-wise Prices card rate band, menu 244 (migration 20261106140000_qty_price_card_rate_form).
-- 69: Sales Order charges grid, tblCharges (migration 20261110100000_sales_order_charges_layout).
-- 70: Sales Order Management list, menu 299 (migration 20261110180000_sale_order_desk).
-- 71-73: Item Ledger (menu 301) Vouchers / Day-wise / Month-wise grids (migration
--        20261113100000_item_ledger_layouts).
-- 74-77: Sale Return (menu 13) lines / charges / adjust bills (popup 25) / refund tenders
--        (popup B) (migration 20261113160000_sale_return_screen).
-- 78-79: Stock Summary (menu 302) Item-wise / Group summary grids (migration
--        20261115100000_stock_summary_report).
-- 80-86: delivery tracking P1 (migration 20261117100000_delivery_tracking): Pending Deliveries
--        (menu 304) bills / items / open lines, Delivery Note (menu 305) lines, Godown Stock
--        Position (menu 306) rows / bills behind, and the Delivery Note goods-back popup.
-- 87: Challan Return (menu 251) lines (migration 20261118100000_dc_dc_return).
-- 88-90: Sticker Printing (menu 32) Print list / Printed jobs' job lines / Reprint dialog lines
--        (migration 20261126100000_sticker_printing_sp1).
-- 91-93: the item card's Made from tab (menu 29) Inputs / Used in / Bulk godowns grids
--        (migration 20261129100000_kit_p1_made_from).
-- 94-98: Stock Conversion (menu 43) Items made / What goes in / Scrap / Break items / What comes
--        back grids (migration 20261130100000_kit_p1_b1_stock_conversion).
-- 99-100: Pending GRNs (menu 310) Lines / Item-wise grids (migration 20261202130000_grn_pending).
-- 101: Price List (menu 317) WhatsApp send popup recipients (migration 20261214160000_price_list_report).
-- 108: Sales Bill (menu 12) charge rows, tblCharges (migration 20261221100000_sales_bill_r3_charges).
-- 109: Meat Day Report (menu 327) day and shift lines (migration 20261226160000_meat_shop_step8_meat_day_report).
-- 110-113: Salesman Commission Schemes (menu 332) entry tables (migration 20261226180000_salesman_comm_scheme).
-- 114-118: Salesman Commission (menu 333), the statement and its windows (migration 20261227120000_salesman_comm_month).
-- 119: Test Average (menu 334) day lines (migration 20261228110000_test_average_report).
-- 120-121: E-invoice and E-way Bills (menu 335), the list and Check before sending (migration 20261231141000_gst_documents_p1).
-- 2026-12-03: 51-55, 60, 61, 63, 64 (registered through the API) are carried now, so a new
-- database gets every item grid the client asks for.
--
-- Every "Quotation-item"/"Sale bill item" style grid the entry screens render is a
-- row here, and fixed.ui_table_columns hangs off it (fk_ui_tables). The client asks
-- for a grid by ui_tbl_id -- quotation.constants.ts pins ITEM_GRID_UI_TABLE_ID = 23
-- -- so the ids are written out rather than left to the sequence, and the setval at
-- the bottom keeps the sequence ahead of them.
--
-- ui_tbl_created_by is written as 'system' instead of the exporting environment's
-- user uuid, which would mean nothing in another database.
-- Regenerate with: npm run seed:export:ui-config
-- Run: psql "$DATABASE_URL" -f prisma/seed/Ui_Tables.sql
--      or: npm run seed:run -- --only=Ui_Tables.sql

BEGIN;

INSERT INTO fixed.ui_tables
    (ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_device_type, ui_tbl_is_active, ui_tbl_is_deleted, ui_tbl_created_by)
VALUES
     (1::bigint, 'Item Master Grid'::text, false::boolean, 'web'::text, true::boolean, false::boolean, 'system'::varchar)
    ,(2 , 'Item reorder'                 , true , 'web'    , true , false, 'system')
    ,(3 , 'Item price list'              , false, 'web'    , true , false, 'system')
    ,(4 , 'Item Ean code'                , true , 'web'    , true , false, 'system')
    ,(5 , 'opening stock'                , true , 'web'    , true , false, 'system')
    ,(6 , 'physicalstock'                , false, 'web'    , true , false, 'system')
    ,(7 , 'Grid Master'                  , false, 'Desktop', true , false, 'system')
    ,(8 , 'Grid master'                  , true , 'web'    , false, true , 'system')
    ,(9 , 'Ui table master'              , true , 'web'    , false, true , 'system')
    ,(10, 'Nex Table Entry'              , false, 'desktop', true , false, 'system')
    ,(11, 'zsf'                          , true , NULL     , false, true , 'system')
    ,(12, 'Nex Combo Master Entry Table' , true , 'Desktop', true , false, 'system')
    ,(13, 'ACC LEDGER - BANK GRID'       , true , 'Desktop', true , false, 'system')
    ,(14, 'ITEM MASTER - UNIT CONVERSION', true , 'Desktop', true , false, 'system')
    ,(15, 'ITEM MASTER - ALT BARCODES'   , true , 'Desktop', true , false, 'system')
    ,(16, 'ITEM MASTER - REORDER'        , true , 'Desktop', true , false, 'system')
    ,(17, 'ITEM MASTER - PRICE'          , true , 'Desktop', true , false, 'system')
    ,(18, 'QUOTATION - LINES'            , true , 'Desktop', true , false, 'system')
    ,(19, 'ITEM QTY WISE PRICE'          , true , 'Desktop', true , false, 'system')
    ,(20, 'Item Qty Wise Price web'      , false, 'web'    , true , false, 'system')
    ,(21, 'CHARGES'                      , false, 'Desktop', true , false, 'system')
    ,(22, 'SALE BILL - LINES'            , true , 'Desktop', true , false, 'system')
    ,(23, 'Quotation-item'               , true , 'web'    , true , false, 'system')
    ,(24, 'SO - ITEM'                    , true , 'Desktop', true , false, 'system')
    ,(25, 'ADVANCE ADJ'                  , true , 'Desktop', true , false, 'system')
    ,(26, 'QUOTATION - CHARGES'          , true , 'web'    , true , false, 'system')
    ,(27, 'OPENING STOCK - LINES'        , true , 'Desktop', true , false, 'system')
    ,(28, 'PHYSICAL STOCK - LINES'       , true , 'Desktop', true , false, 'system')
    ,(29, 'TAX RATE - LEDGER GRID'       , true , 'Desktop', true , false, 'system')
    ,(30, 'OPENING BALANCE - LEDGERS'    , true , 'Desktop', true , false, 'system')
    ,(31, 'OPENING BALANCE - BILLS'      , true , 'Desktop', true , false, 'system')
    ,(32, 'RECEIPT - BILLS'              , true , 'Desktop', true , false, 'system')
    ,(33, 'RECEIPT - TENDERS'            , true , 'Desktop', true , false, 'system')
    ,(34, 'LEDGER - SHIP TO GRID'        , true , 'Desktop', true , false, 'system')
    ,(35, 'Test'                         , false, 'Desktop', false, true , 'system')
    ,(36, 'Dws'                          , false, 'Web'    , true , false, 'system')
    ,(37, 'LEDGER MAP - POSTING ROLES'   , true , 'Desktop', true , false, 'system')
    ,(38, 'DELIVERY CHALLAN - LINES'     , true , 'Desktop', true , false, 'system')
    ,(39, 'VOUCHER REGISTER - LEGS'      , true , 'Desktop', true , false, 'system')
    ,(40, 'VOUCHER REGISTER - BILLWISE'  , true , 'Desktop', true , false, 'system')
    ,(41, 'STOCK ADJUSTMENT - ITEM'      , true , 'Desktop', true , false, 'system')
    ,(42, 'PAYMENT - BILLS'              , true , 'Desktop', true , false, 'system')
    ,(43, 'PAYMENT - TENDERS'            , true , 'Desktop', true , false, 'system')
    ,(44, 'CHANGE SELLING PRICE - ROWS'  , true , 'Desktop', true , false, 'system')
    ,(45, 'LOYALTY STATUS - MEMBERS'     , false, NULL     , true , false, 'system')
    ,(46, 'LOYALTY STATUS - STATEMENT'   , false, NULL     , true , false, 'system')
    ,(47, 'LOYALTY STATUS - OPEN LOTS'   , false, NULL     , false, true , 'system')
    ,(48, 'LOYALTY STATUS - EXPIRING'    , false, NULL     , true , false, 'system')
    ,(49, 'LOYALTY STATUS - SCHEMES'     , false, NULL     , true , false, 'system')
    ,(50, 'LOYALTY STATUS - GIFTS'       , false, NULL     , true , false, 'system')
    ,(51 , 'EXPENSE VOUCHER - LINES', true , 'Desktop', true , false, 'system')
    ,(52 , 'EXPENSE VOUCHER - TENDERS', true , 'Desktop', true , false, 'system')
    ,(53 , 'TEXTILE TAGS - NEW TAG LINES', true , 'Desktop', true , false, 'system')
    ,(54 , 'GODOWN TRANSFER - LINES', true , 'Desktop', true , false, 'system')
    ,(55 , 'BRANCH INWARD - LINES', true , 'Desktop', true , false, 'system')
    ,(56, 'PURCHASE INVOICE - LINES'    , true , 'Desktop', true , false, 'system')
    ,(57, 'PURCHASE ORDER - LINES'      , true , 'Desktop', true , false, 'system')
    ,(58, 'GRN - LINES'                 , true , 'Desktop', true , false, 'system')
    ,(59, 'PURCHASE RETURN - LINES'     , true , 'Desktop', true , false, 'system')
    ,(60 , 'PURCHASE CLAIMS - OPEN', true , 'Desktop', true , false, 'system')
    ,(61 , 'SHORTAGE RECEIPT - LINES', true , 'Desktop', true , false, 'system')
    ,(62, 'PURCHASE INVOICE - CHARGES'  , true , 'Desktop', true , false, 'system')
    ,(63 , 'PURCHASE - ALLOCATION ROWS', true , 'Desktop', true , false, 'system')
    ,(64 , 'PURCHASE REORDER - LINES', true , 'Desktop', true , false, 'system')
    ,(65, 'SUPPLIER DUES - CLAIMS'      , false, 'Desktop', true , false, 'system')
    ,(66, 'SUPPLIER DUES - SHORTAGES'   , false, 'Desktop', true , false, 'system')
    ,(67, 'COST PRICE BULK CHANGE - ROWS', true , 'Desktop', true , false, 'system')
    ,(68, 'QTY-WISE PRICES - CARD RATE'  , true , 'Desktop', true , false, 'system')
    ,(69, 'SALES ORDER - CHARGES'        , true , 'Desktop', true , false, 'system')
    ,(70, 'SALE ORDER DESK - LIST'       , false, 'Desktop', true , false, 'system')
    ,(71, 'ITEM LEDGER - VOUCHERS'       , false, 'Desktop', true , false, 'system')
    ,(72, 'ITEM LEDGER - DAY-WISE'       , false, 'Desktop', true , false, 'system')
    ,(73, 'ITEM LEDGER - MONTH-WISE'     , false, 'Desktop', true , false, 'system')
    ,(74, 'SALE RETURN - LINES'          , true , 'Desktop', true , false, 'system')
    ,(75, 'SALE RETURN - CHARGES'        , true , 'Desktop', true , false, 'system')
    ,(76, 'SALE RETURN - ADJUST BILLS'   , true , 'Desktop', true , false, 'system')
    ,(77, 'SALE RETURN - REFUND TENDERS' , true , 'Desktop', true , false, 'system')
    ,(78, 'STOCK SUMMARY - ITEMS'        , false, 'Desktop', true , false, 'system')
    ,(79, 'STOCK SUMMARY - GROUPS'       , false, 'Desktop', true , false, 'system')
    ,(80, 'PENDING DELIVERIES - BILLS'      , false, 'Desktop', true , false, 'system')
    ,(81, 'PENDING DELIVERIES - ITEMS'      , false, 'Desktop', true , false, 'system')
    ,(82, 'PENDING DELIVERIES - OPEN LINES' , false, 'Desktop', true , false, 'system')
    ,(83, 'DELIVERY NOTE - LINES'           , true , 'Desktop', true , false, 'system')
    ,(84, 'GODOWN POSITION - ROWS'          , false, 'Desktop', true , false, 'system')
    ,(85, 'GODOWN POSITION - BEHIND'        , false, 'Desktop', true , false, 'system')
    ,(86, 'DELIVERY NOTE - GOODS BACK'      , true , 'Desktop', true , false, 'system')
    ,(87, 'DC RETURN - LINES'               , true , 'Desktop', true , false, 'system')
    ,(88, 'STICKER PRINTING - PRINT LIST'    , true , 'Desktop', true , false, 'system')
    ,(89, 'STICKER PRINTING - JOB LINES'     , false, 'Desktop', true , false, 'system')
    ,(90, 'STICKER PRINTING - REPRINT LINES' , true , 'Desktop', true , false, 'system')
    ,(91, 'ITEM MADE FROM - INPUTS'          , true , 'Desktop', true , false, 'system')
    ,(92, 'ITEM MADE FROM - USED IN'         , false, 'Desktop', true , false, 'system')
    ,(93, 'ITEM MADE FROM - BULK GODOWNS'    , true , 'Desktop', true , false, 'system')
    ,(94, 'STOCK CONVERSION - ITEMS MADE'       , true , 'Desktop', true , false, 'system')
    ,(95, 'STOCK CONVERSION - WHAT GOES IN'     , true , 'Desktop', true , false, 'system')
    ,(96, 'STOCK CONVERSION - SCRAP'            , true , 'Desktop', true , false, 'system')
    ,(97, 'STOCK CONVERSION - BREAK ITEMS'      , true , 'Desktop', true , false, 'system')
    ,(98, 'STOCK CONVERSION - WHAT COMES BACK'  , true , 'Desktop', true , false, 'system')
    ,(99, 'PENDING GRNS - LINES'                , false, 'Desktop', true , false, 'system')
    ,(100, 'PENDING GRNS - ITEMS'               , false, 'Desktop', true , false, 'system')
    ,(101, 'PRICE LIST - WHATSAPP SEND'         , true , 'Desktop', true , false, 'system')
    ,(108, 'SALE BILL - CHARGES'               , true , 'Desktop', true , false, 'system')
    ,(109, 'MEAT DAY REPORT'                   , false, 'Desktop', true , false, 'system')
    ,(110, 'SALESMAN COMMISSION SCHEME - SALESMEN', true , 'Desktop', true , false, 'system')
    ,(111, 'SALESMAN COMMISSION SCHEME - ROWS', true , 'Desktop', true , false, 'system')
    ,(112, 'SALESMAN COMMISSION SCHEME - GROUPS', true , 'Desktop', true , false, 'system')
    ,(113, 'SALESMAN COMMISSION SCHEME - GROUP ROWS', true , 'Desktop', true , false, 'system')
    ,(114, 'SALESMAN COMMISSION - SALESMEN', false, 'Desktop', true , false, 'system')
    ,(115, 'SALESMAN COMMISSION - HOW IT IS WORKED OUT', false, 'Desktop', true , false, 'system')
    ,(116, 'SALESMAN COMMISSION - BILLS OF ONE SALESMAN', false, 'Desktop', true , false, 'system')
    ,(117, 'SALESMAN COMMISSION - LEFT OUT', false, 'Desktop', true , false, 'system')
    ,(118, 'SALESMAN COMMISSION - SHOPS', false, 'Desktop', true , false, 'system')
    ,(119, 'TEST AVERAGE REPORT'               , false, 'Desktop', true , false, 'system')
    ,(120, 'E-INVOICE AND E-WAY BILLS - LIST', false, 'Desktop', true , false, 'system')
    ,(121, 'E-INVOICE AND E-WAY BILLS - CHECK BEFORE SENDING', false, 'Desktop', true , false, 'system')
ON CONFLICT (ui_tbl_id) DO NOTHING;

-- Keep the identity sequence ahead of the seeded ids, so the next row created from
-- the UI does not collide with one of them.
SELECT setval(
    pg_get_serial_sequence('fixed.ui_tables', 'ui_tbl_id'),
    (SELECT GREATEST(COALESCE(MAX(ui_tbl_id), 0), 1) FROM fixed.ui_tables),
    true
);

COMMIT;
