-- Seed: fixed.dropdown_columns -- the column layout of every configured lookup popup (310 rows).
--
-- 72 EMPLOYEES BY DESIGNATION: its four columns (the live uuids 01a1789c-...) copied from the live
-- rows (review step 5, decision 5, 2026-11-20); the dropdown was registered from the share file
-- grids/dropdown_72_employees_by_designation.json and never seeded before.
-- 75 QTY PRICE - SELLING LEVELS: its two columns (pinned uuids ...0750 / ...0751) as migration
-- 20261106160000_qty_price_layout_fixes inserts them.
-- 76 VEHICLE DRIVERS: its five columns (pinned uuids ...0760 - ...0764) as migration
-- 20261112120000_vehicle_transporter_masters inserts them.
-- 77 ITEMS BY COMPANY: its five columns (pinned uuids ...0770 - ...0774) as migration
-- 20261113100000_item_ledger_layouts inserts them.
-- 78 SALE RETURN REASONS: its five columns (pinned uuids ...0780 - ...0784) as migration
-- 20261113160000_sale_return_screen inserts them.
-- 79 DC RETURN REASONS: its five columns (pinned uuids ...0790 - ...0794) as migration
-- 20261118100000_dc_dc_return inserts them.
-- 80 BRANCHES - THIS COMPANY: its three columns (pinned uuids 01a1f5c0-8000-...0800 - ...0802) as migration
-- 20261124090000_change_selling_price_rework_p1 inserts them.
-- 81 STICKER DESIGNS (seven columns, pinned uuids 01a2129c-8100-...0810 - ...0816), 82 DEVICES - THIS BRANCH
-- (...8200-...0820 - ...0822) and 83 USERS - THIS COMPANY (...8300-...0830 - ...0832) as migration
-- 20261126100000_sticker_printing_sp1 inserts them.
-- 84 ITEMS - RECIPE INPUTS: its six columns (pinned uuids 01a2129c-8400-...0840 - ...0845) as migration
-- 20261129100000_kit_p1_made_from inserts them.
-- 85 ITEMS - SCRAP (eight columns, pinned uuids 01a2129c-8500-...0850 - ...0857), 86 ITEMS - MADE FROM
-- (...8600-...0860 - ...0867) and 87 ITEMS - USED AS INPUT (...8700-...0870 - ...0876) as migration
-- 20261130100000_kit_p1_b1_stock_conversion inserts them.
-- 88 SUPPLIERS - THIS COMPANY: dropdown 35's four columns (pinned uuids 01a2129c-8800-...0880 - ...0883) as
-- migration 20261202100000_po_grn_supplier_dropdown inserts them.
-- 89 CUSTOMERS - THIS COMPANY: its four columns (pinned uuids 01a2129c-8900-...0890 - ...0893: # hidden, Customer,
-- Area, Level shown; search on Customer and Area) as migration 20261214160000_price_list_report inserts them.
-- 95 EMPLOYEES BY BILL ROLE: its five columns (pinned uuids 01a1b2c0-9500-...0950 - ...0954: # hidden, Name,
-- Code, Designation, Mobile; search on Name, Code, Mobile) and 56 VEHICLES' hidden 5 Driver id, 6 Driver,
-- 7 Transporter id (...5600-...0565 - ...0567) as migration 20261221100000_sales_bill_r3_charges inserts them.
-- 56 VEHICLES: column 1 Vehicle No (veh_vehicle_no) searchable (dropdown_columns_filter true) as migration
-- 20261202120000_dropdown56_vehicle_search sets it on the live row.
-- 48 PRINT PURPOSES - DESKTOP: column 2 Company (ppo_company_id, hidden; pinned uuid ...0482) as
-- migration 20261116130000_print_purpose_dropdown_company inserts it.
--
-- 2026-12-03: the columns of 64-71 and 74 are carried now, and 59-63 are written as the
-- reference database holds them.
--
-- Runs after Dropdown_Details.sql -- dropdown_columns_dropdown_id is a foreign key
-- into it, ON DELETE CASCADE.
--
-- Same two-part idempotency as Grid_Columns.sql: the exported uuid primary key makes
-- a re-run a no-op, and a dropdown that already has any column is skipped entirely so
-- an independently configured popup is never duplicated.
--
-- dropdown_columns_sql_name is the field the dropdown SQL returns;
-- dropdown_columns_name is the heading, _alias the label the client shows.
-- Regenerate with: npm run seed:export:ui-config
-- Run: psql "$DATABASE_URL" -f prisma/seed/Dropdown_Columns.sql
--      or: npm run seed:run -- --only=Dropdown_Columns.sql

BEGIN;

INSERT INTO fixed.dropdown_columns
    (dropdown_columns_id, dropdown_columns_dropdown_id, dropdown_columns_no, dropdown_columns_name, dropdown_columns_sql_name, dropdown_columns_alias, dropdown_columns_data_type, dropdown_columns_width, dropdown_columns_allignment, dropdown_columns_visiblity, dropdown_columns_filter, dropdown_columns_created_by)
SELECT v.* FROM (VALUES
    -- ============ state dropdown (id 2) ============
     ('019ebb95-1a0f-7aba-8f46-319e5049e42e'::uuid, 2::integer, 1::integer, 'state id'::varchar, 'stm_id'::text, 'state id'::varchar, 'Text'::varchar, 20.00::numeric, 'Left'::varchar, true::boolean, false::boolean, 'system'::text)
    ,('019ebb95-1a0f-7abf-84b0-a3980b73ec7b', 2 , 2, 'state name'          , 'stm_name'          , 'state name'          , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    -- ============ customerGroups (id 3) ============
    ,('019ebb95-1a0f-7a7c-b24d-9784f93a8a44', 3 , 1, 'cgr_name'            , 'cgr_name'          , 'Customer Group Name' , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('019ebb95-1a0f-7a82-9567-b6254048f40d', 3 , 2, 'cgr_alias'           , NULL                , 'Customer Group Alias', 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    -- ============ city master (id 4) ============
    ,('019ebb95-1a0f-7a33-9315-d634cab05a67', 4 , 1, 'City id'             , 'ctm_id'            , 'city id'             , 'Text'   , 50.00 , 'Left'  , true , false, 'system')
    ,('019ebb95-1a0f-7a3e-b0d0-46ba3fd0bcd6', 4 , 2, 'City name'           , 'ctm_name'          , 'City name'           , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    ,('019ebb95-1a0f-7a5c-b1cc-01be71e114e8', 4 , 3, 'City alias'          , 'ctm_alias'         , 'City alias'          , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    -- ============ branch (id 5) ============
    ,('019ebb95-1a0f-7ad9-9f00-1a2eef9f5684', 5 , 1, 'Branch id'           , 'br_id'             , 'branch id'           , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    ,('019ebb95-1a0f-7ade-ba7f-998849f2bf88', 5 , 2, 'Branch name'         , 'br_name'           , 'Branch name'         , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('019ebb95-1a0f-7ae3-8e24-28c91d8830b5', 5 , 3, 'Branch code'         , NULL                , 'Branch code'         , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    ,('019ebb95-1a0f-7ae8-a6b4-3231f85662e3', 5 , 4, 'Branch alias'        , NULL                , 'Branch alias'        , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    ,('019ebb95-1a0f-79ab-860b-74f15fc85573', 5 , 5, 'Branch mailing name' , NULL                , 'Branch mailing name' , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    -- ============ items (id 6) ============
    ,('019ebb95-1a0f-7a61-a396-8f4bbc363ce4', 6 , 1, 'Item id'             , NULL                , 'Item id'             , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    ,('019ebb95-1a0f-7a66-a704-381915eb4972', 6 , 2, 'Item name'           , 'item_name_en'      , 'Item name'           , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('019ebb95-1a0f-7a6b-8974-16c23ef4fe37', 6 , 3, 'Item alias'          , 'item_alias'        , 'Item alias'          , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    -- ============ companyGroups (id 7) ============
    ,('019ebb95-1a0f-7a71-8239-e235453fab9e', 7 , 1, 'cog_group_id'        , NULL                , 'Company Group Id'    , 'Text'   , NULL  , 'Left'  , true , false, 'system')
    ,('019ebb95-1a0f-7a77-9972-cdc99a1fef1c', 7 , 2, 'cog_group_name'      , NULL                , 'Company Group Name'  , 'Text'   , NULL  , 'Left'  , true , true , 'system')
    -- ============ company (id 8) ============
    ,('019ebb95-1a0f-7a88-96d1-fb8224f78d1d', 8 , 1, 'company id'          , 'comp_id'           , 'company id'          , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    ,('019ebb95-1a0f-7a8d-b607-bce843f57e83', 8 , 2, 'company name'        , 'comp_name'         , 'company name'        , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('019ebb95-1a0f-7a92-8831-022246e8b236', 8 , 3, 'company code'        , NULL                , 'company code'        , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    ,('019ebb95-1a0f-7a97-a151-e672139c1665', 8 , 4, 'company short'       , NULL                , 'company short'       , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    -- ============ state code (id 9) ============
    ,('019ebb95-1a0f-7a9c-9b52-7ae819b1128d', 9 , 1, 'state code'          , 'state_code'        , 'state code'          , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('019ebb95-1a0f-7aa1-b1ef-6e1793c4a6ff', 9 , 2, 'state name'          , 'state_name'        , 'state name'          , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    -- ============ Area (id 10) ============
    ,('019ebb95-1a0f-7aa6-b302-0af3e755b21f', 10, 1, 'Area id'             , 'arm_id'            , 'Area id'             , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    ,('019ebb95-1a0f-7aab-9a49-b03e49ae7b08', 10, 2, 'Area name'           , 'arm_name'          , 'Area name'           , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('019ebb95-1a0f-7ab0-aca3-f210f2a5259c', 10, 3, 'Area alias'          , 'arm_alias'         , 'Area alias'          , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('019ebb95-1a0f-7ab5-846d-e74bc44b39d6', 10, 4, 'Area short'          , 'arm_short'         , 'Area short'          , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    -- ============ suppliergroups (id 11) ============
    ,('019ebb95-1a0f-7ac4-9987-bd7ebeeffb25', 11, 1, 'supplier group id'   , 'spg_id'            , 'supplier group id'   , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    ,('019ebb95-1a0f-7aca-a2f2-37df468b5809', 11, 2, 'supplier group name' , 'spg_name'          , 'supplier group name' , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('019ebb95-1a0f-7acf-b4c8-4c612051e6ed', 11, 3, 'supplier group alias', 'spg_alias'         , 'supplier group alias', 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('019ebb95-1a0f-7ad4-b636-bbb406aaed9d', 11, 4, 'supplier group short', 'spg_short'         , 'supplier group short', 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    -- ============ AREA LIST (id 13) ============
    ,('019ec0cc-2352-75c7-a545-23708a592fc1', 13, 0, 'arm_id'              , 'arm_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019ec0e2-de76-7b68-bd6a-9938649f4db3', 13, 1, 'arm_name'            , 'arm_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019ec9e7-3c84-70e8-8894-71296b3c0e23', 13, 2, 'arm_short'           , 'arm_short'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    -- ============ GST UNIT CODES (id 14) ============
    ,('019ecb13-55e7-75bb-9e46-55f528b369b6', 14, 0, '#'                   , 'item_gst_unit_code', NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019ecb13-55e8-7c2c-86ca-97835022222e', 14, 1, 'Name'                , 'item_gst_unit_name', NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ ITEM UNITS (id 15) ============
    ,('019ecb14-f438-7375-a820-9429a8068cbc', 15, 0, '#'                   , 'unit_id'           , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019ecb14-f439-70c6-92f6-70036d86a613', 15, 1, 'Name'                , 'unit_name'         , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ MENUS (id 16) ============
    ,('019ed05f-6f92-7d52-989b-0129501e7595', 16, 0, '#'                   , 'menu_id'           , NULL                  , 'Text'   , 0.00  , 'Left'  , false, false, 'system')
    ,('019ed05f-6f94-7553-b0cd-a69a0bfeb4eb', 16, 1, 'Menu Name'           , 'menu_name'         , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ ITEM GROUPS (id 17) ============
    ,('019ed8fd-9164-794f-bae6-54712d2877b7', 17, 0, '#'                   , 'itg_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019ed8fd-9165-74fd-b6ff-124e52785c9c', 17, 1, 'Group Name'          , 'itg_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019ed8fd-9165-7c2d-aade-aa8276fd9ada', 17, 2, 'Short'               , 'itg_short'         , NULL                  , 'Text'   , 20.00 , 'Left'  , false, true , 'system')
    -- ============ ITEM BRANDS (id 18) ============
    ,('019edac7-d06d-7412-b11e-23ae69c82b11', 18, 0, '#'                   , 'brand_id'          , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019edac7-d06d-7c56-af5b-7c2e7662a196', 18, 1, 'Brand'               , 'brand_name'        , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019edac7-d06e-74c3-bd80-3734a78d1ec4', 18, 2, 'Short'               , 'brand_short'       , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    -- ============ ITEM SECTIONS (id 19) ============
    ,('019edfa9-125f-7860-83c2-400c4205b78c', 19, 0, '#'                   , 'sec_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019edfa9-1260-7a54-8fad-9061bdd8f3ff', 19, 1, 'Short'               , 'sec_short'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('019edfa9-1261-7386-9977-3c111652df7d', 19, 2, 'Section'             , 'sec_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019edfa9-1261-7d61-a7c6-77fb1ae8a0ab', 19, 3, 'Alias'               , 'sec_alias'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    -- ============ ITEM CATEGORIES (id 20) ============
    ,('019ee368-80ab-7834-855d-46cc3eb97808', 20, 0, '#'                   , 'category_id'       , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019ee368-80ac-7af9-8848-d1cfa065b1bc', 20, 1, 'Short'               , 'category_short'    , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('019ee368-80ad-738f-b832-e3641ba3d354', 20, 2, 'Category'            , 'category_name'     , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019ee368-80ad-7bd2-abad-4528d0504c84', 20, 3, 'Alias Name'          , 'category_alias'    , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    -- ============ GST - STATE CODES (id 21) ============
    ,('019ee3a4-0964-7c7f-891d-f585856a3f99', 21, 0, '#'                   , 'state_code'        , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('019ee3a4-0965-78fe-8377-92120f539929', 21, 1, 'State Name'          , 'state_name'        , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ COMPANYS (id 22) ============
    ,('019eee1b-c622-7984-820e-84fc5d2bb16a', 22, 0, 'comp_id'             , 'comp_id'           , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019eee1b-c623-79e0-8d6a-c49bf883aee2', 22, 1, 'comp_code'           , 'comp_code'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('019eee1b-c624-7135-b68b-470105016e48', 22, 2, 'comp_short'          , 'comp_short'        , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('019eee1b-c624-78d0-8f96-5c629a6212b1', 22, 3, 'comp_name'           , 'comp_name'         , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ ACCOUNT GROUPS (id 23) ============
    ,('019eef52-1a09-775a-a26c-282d74aa3163', 23, 0, '#'                   , 'acc_group_id'      , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019eef52-1a0a-7591-9c43-487af6779bb4', 23, 1, 'Short'               , 'acc_group_short'   , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('019eef52-1a0a-7e71-8f55-f7aa72cc2b65', 23, 2, 'Group Name'          , 'acc_group_name'    , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ BRANCH - ACTIVE LIST (id 24) ============
    ,('019ef300-5930-76db-acca-7a6f68de7c76', 24, 0, '#'                   , 'br_id'             , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019ef300-5931-7c0f-a422-b9248900800c', 24, 1, 'Code'                , 'br_code'           , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('019ef300-5932-776e-af3b-9c66d36a3cf1', 24, 2, 'Branch'              , 'br_name'           , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ BANK LEDGERS (id 25) ============
    ,('019ef9aa-4634-75e6-afd8-95c12598edf7', 25, 0, '#'                   , 'led_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019ef9aa-4635-73e4-9b28-1d29fa965923', 25, 1, 'led_name'            , 'led_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ GODOWNS (id 26) ============
    ,('019ef9cb-7dc4-74f6-906e-b8fb4a1d3b1a', 26, 0, '#'                   , 'gdl_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019ef9cb-7dc5-71f1-a742-529a29330b74', 26, 1, 'Godown'              , 'gdl_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019ef9cb-7dc5-7ac4-9f4b-82535b0b8286', 26, 2, 'Short'               , 'gdl_short'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    -- ============ APP THEMES (id 27) ============
    ,('019ef9df-2a94-7a6a-8890-602c3a5ce155', 27, 0, '#'                   , 'thm_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019ef9df-2a95-7830-bf80-4bb918d6eca6', 27, 1, 'Theme'               , 'thm_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ customer group (id 28) ============
    ,('019efdcd-1ac8-79f0-928e-5d2106f33ced', 28, 1, 'Id'                  , 'cgr_id'            , NULL                  , 'Text'   , NULL  , 'Left'  , true , false, 'system')
    ,('019efdcd-1ac9-79ff-aee5-5997137d7e2e', 28, 2, 'Cgr name'            , 'cgr_name'          , NULL                  , 'Text'   , NULL  , 'Left'  , true , true , 'system')
    -- ============ CUSTOMER STATES (id 29) ============
    ,('019f07e2-6777-77ae-9993-edb72ea58031', 29, 0, '#'                   , 'stm_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f07e2-6778-7564-a8e2-02ae25c3dc57', 29, 1, 'State Name'          , 'stm_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019f07e2-6778-7cc4-b49c-2953a634676c', 29, 2, 'Alias Name'          , 'stm_alias'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f07e2-6779-73e0-88c0-c4bcf9ca3e5c', 29, 3, 'Short'               , 'stm_short'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    -- ============ CUSTOMER CITIES (id 30) ============
    ,('019f07e3-fe4a-7d9f-a3b9-84e54393adac', 30, 0, '#'                   , 'ctm_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f07e3-fe4b-7c87-b4d1-86c933a4fc81', 30, 1, 'City Name'           , 'ctm_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019f07e3-fe4c-761e-a2bb-de48d58587fa', 30, 2, 'Alias Name'          , 'ctm_alias'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f07e3-fe4d-7090-95cf-f173f1f8b4c0', 30, 3, 'Short'               , 'ctm_short'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    -- ============ SUPPLIER GROUP (id 31) ============
    ,('019f16d1-93ff-7155-af32-0b7b7916bd18', 31, 0, '#'                   , 'spg_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f16d1-9400-7232-b2ee-f5a46a75c5d3', 31, 1, 'Name'                , 'spg_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019f16d1-9400-7a7c-b866-b27b9c351f4d', 31, 2, 'Short'               , 'spg_short'         , NULL                  , 'Text'   , 10.00 , 'Left'  , true , true , 'system')
    -- ============ BRANCHES (id 32) ============
    ,('019f16f9-dd5b-7e3b-ab15-ee2db399a86b', 32, 0, '#'                   , 'br_id'             , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f16f9-dd5c-7cec-9d53-9a363bb595a5', 32, 1, 'Branch Name'         , 'br_name'           , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019f16f9-dd5d-7682-8a3b-b75e6a1bbae1', 32, 2, 'Code'                , 'br_code'           , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('019f16f9-dd5e-7038-8525-d660fa0fc66c', 32, 3, 'Short'               , 'br_short'          , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    -- ============ CUSTOMER GROUPS (id 33) ============
    ,('019f18b0-9ac4-7fc6-8851-463383885544', 33, 0, '#'                   , 'cgr_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f18b0-9ac5-7c6d-895f-db6cb477673d', 33, 1, 'Name'                , 'cgr_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019f18b0-9ac6-740c-a5fb-b76cd5609006', 33, 2, 'Alias Name'          , 'cgr_alias'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f18b0-9ac6-7b44-8b9d-3c1ae61d659c', 33, 3, 'Short'               , 'cgr_short'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    -- ============ PRICE LEVELS (id 34) ============
    ,('019f18c4-8465-7c97-a961-90e2449e2192', 34, 0, '#'                   , 'ipl_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f18c4-8466-7a98-850f-94b645a403e2', 34, 1, 'Level Name'          , 'ipl_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ SUPPLIERS (id 35) ============
    ,('019f2670-33e6-72f5-8bd2-84869cd8e6a4', 35, 0, '#'                   , 'sup_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f2670-33ea-7a33-bd61-cda44bec76d0', 35, 1, 'Short'               , 'sup_short'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('019f2670-33eb-755c-85dd-0792df0edd4d', 35, 2, 'Supplier Name'       , 'sup_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('019f2670-33ec-70a3-bff9-3d6d0ffaef0e', 35, 3, 'Regional Name'       , 'sup_region_name'   , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    -- ============ TAXES (id 36) ============
    ,('019f2684-f8d4-7e17-bc99-e8fde753f536', 36, 0, '#'                   , 'tax_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f2684-f8d5-7c13-afea-fc48d521faa0', 36, 1, 'Tax Name'            , 'tax_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ HSN/SAC CODES (id 37) ============
    ,('019f2688-4da2-7408-a94a-4625fc338a71', 37, 0, '#'                   , 'hsn_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f2688-4da3-71e1-84a2-47c8f4d58943', 37, 1, 'Code'                , 'hsn_code'          , NULL                  , 'Text'   , 15.00 , 'Left'  , true , true , 'system')
    ,('019f2688-4da3-7a78-ac1a-e20fe9e26e2b', 37, 2, 'Description'         , 'hsn_name'          , NULL                  , 'Text'   , 50.00 , 'Left'  , true , true , 'system')
    ,('01a206e0-37a3-7c4e-9b1d-3f6a2c8e5d01', 37, 3, 'Heading'             , 'hsn_heading'       , NULL                  , 'Text'   , 35.00 , 'Left'  , true , true , 'system')
    -- ============ EMPLOYEES (id 38) ============
    ,('019f4bf2-1c10-791d-bc6f-2598730890eb', 38, 0, '#'                   , 'emp_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f4bf2-1c11-7997-b0c0-e73479c0c896', 38, 1, 'Code'                , 'emp_code'          , NULL                  , 'Text'   , 30.00 , 'Left'  , true , true , 'system')
    ,('019fcafb-6802-73fe-8cc3-f6594ec740df', 38, 2, 'Employee'            , 'emp_name'          , NULL                  , 'Text'   , 70.00 , 'Left'  , true , true , 'system')
    ,('019fcafb-6802-7d23-a9aa-dda16fce0f53', 38, 3, 'Alias Name'          , 'emp_alias'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    -- ============ CUSTOMERS (id 39) ============
    ,('019f514e-9a4d-7366-96e8-b82f2bc280a2', 39, 0, '#'                   , 'cus_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f514e-9a4e-7487-8c61-da33defd3ef4', 39, 1, 'Customer'            , 'cus_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ EMP DESIGNATIONS (id 40) ============
    ,('019f8312-4786-71eb-8278-ea933c8ec83d', 40, 0, '#'                   , 'ed_id'             , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f8312-4787-7229-947a-88407c626bcd', 40, 1, 'Designation'         , 'ed_name'           , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ EMP DEPARTMENTS (id 41) ============
    ,('019f8313-f317-72d5-b276-dd31876b6617', 41, 0, '#'                   , 'edpt_id'           , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f8313-f317-7c8a-a01a-7faa41c95804', 41, 1, 'Department'          , 'edpt_name'         , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ ITEMS (id 42) ============
    ,('019f8d9d-a062-77e4-a9fc-7b2005015eb5', 42, 0, '#'                   , 'item_id'           , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f8d9d-a063-774c-a599-1797e9a472fb', 42, 1, 'Code'                , 'item_code'         , NULL                  , 'Text'   , 0.00  , 'Left'  , false, true , 'system')
    ,('019f8d9d-a064-7194-b1c1-4c0abeb1593c', 42, 2, 'Name'                , 'item_name_en'      , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ LEDGERS - ALL (id 43) ============
    ,('019f934e-a9ce-7901-a3e4-9c79e6bf4a9c', 43, 0, '#'                   , 'led_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019f934e-a9cf-7a3a-9d0b-848a06b0ecf4', 43, 1, 'Short'               , 'led_short'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('019f934e-a9d0-7241-9be6-9124894da867', 43, 2, 'Ledger'              , 'led_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ TENDER TYPES (id 44) ============
    ,('019fb82f-460f-75c2-aebd-0ead978357c0', 44, 0, '#'                   , 'ttm_type_id'       , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019fb82f-4614-781c-b245-1d592d6b8cde', 44, 1, 'Type'                , 'ttm_display_name'  , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ SALES AGENTS (id 45) ============
    ,('019fcaf6-b148-7e6b-9028-143583dcad30', 45, 0, '#'                   , 'sa_id'             , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019fcaf6-b149-7f48-92f1-980769efc20d', 45, 1, 'Code'                , 'sa_code'           , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('019fcaf6-b14a-7877-ba96-d1821605ef58', 45, 2, 'Agent'               , 'sa_name'           , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ INDIAN BANKS LIST (id 46) ============
    ,('019fcbd2-6554-73cc-a08d-6ba8fec791cd', 46, 0, '#'                   , 'bnk_name'          , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('019fcbd2-6554-7db6-842a-e1d000077b77', 46, 1, 'Name'                , 'bnk_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ PRINT PURPOSES (id 47) ============
    ,('01a04345-0e1a-7a92-b83d-afbf321bce1a', 47, 0, '#'                   , 'ppo_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a04345-0e1b-74a8-b2d1-cc868b3c4593', 47, 1, 'Code'                , 'ppo_code'          , NULL                  , 'Text'   , 30.00 , 'Left'  , true , true , 'system')
    ,('01a04345-0e1b-7c83-beca-c6e82a17abee', 47, 2, 'Purpose'             , 'ppo_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('01a04345-0e1c-735d-9987-06337f83b50a', 47, 3, 'Module'              , 'ppo_src_module'    , NULL                  , 'Text'   , 30.00 , 'Left'  , true , true , 'system')
    -- ============ PRINT PURPOSES - DESKTOP (id 48) ============
    ,('01a04345-4501-720d-be0d-5e9ac70cf4e4', 48, 0, '#'                   , 'ppo_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a04345-4501-7cc4-b8f3-a0b893685c36', 48, 1, 'Code'                , 'ppo_code'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    ,('01a1b2c0-4800-7000-8000-000000000482', 48, 2, 'Company'             , 'ppo_company_id'    , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    -- ============ STOCK TRACK PRESETS (id 49) ============
    ,('01a07a56-fd16-79b3-aae0-5517d5571592', 49, 0, '#'                   , 'spt_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a07a56-fd1b-7151-8561-18ee2e4a384d', 49, 1, 'Policy'              , 'spt_code'          , NULL                  , 'Text'   , 0.00  , 'Left'  , false, true , 'system')
    ,('01a07a56-fd1b-7a9f-962c-38f47e675849', 49, 2, 'Desc'                , 'spt_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ STOCK REASONS (id 50) ============
    ,('01a08539-6c51-754b-9180-ec1a2142a687', 50, 0, '#'                   , 'srm_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a08539-6c56-76a8-be3f-6af8f6d42c0a', 50, 1, 'Reason'              , 'srm_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , false, 'system')
    ,('01a08539-6c56-7f73-86d3-a3e167c8a572', 50, 2, 'Code'                , 'srm_code'          , NULL                  , 'Text'   , 20.00 , 'Left'  , false, false, 'system')
    -- ============ LEDGERS FOR POSTING ROLE (id 51) ============
    ,('01a090f4-7957-7c8b-9d1b-48ee21c5c479', 51, 0, '#'                   , 'led_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a090f4-795c-7383-81e0-f2fe77342404', 51, 1, 'Short'               , 'led_short'         , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    ,('01a090f4-795c-7f51-b648-da128a6961a3', 51, 2, 'Ledger'              , 'led_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ POSTING ROLES - RATE WISE (id 52) ============
    ,('01a090f4-c235-78fa-a1a9-0f7939837e41', 52, 0, '#'                   , 'alr_role'          , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a090f4-c236-7478-a287-641595152859', 52, 1, 'Role'                , 'alr_label'         , NULL                  , 'Text'   , 70.00 , 'Left'  , true , true , 'system')
    ,('01a090f4-c236-7c93-816b-5340dad76478', 52, 2, 'Group'               , 'alr_group'         , NULL                  , 'Text'   , 30.00 , 'Left'  , true , true , 'system')
    ,('01a090f4-c237-737f-a1df-7b439dac6e0b', 52, 3, 'ByNat'               , 'alr_by_supply'     , NULL                  , 'Text'   , 10.00 , 'Center', false, false, 'system')
    -- ============ GST RATES (id 53) ============
    ,('01a090f4-c27f-7de1-940f-8532f81a7393', 53, 0, '#'                   , 'tax_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a090f4-c280-77a7-95aa-4e84d9eeb5fc', 53, 1, 'Rate'                , 'tax_name'          , NULL                  , 'Text'   , 60.00 , 'Left'  , true , true , 'system')
    ,('01a090f4-c280-7ecb-8d38-fcb37623729c', 53, 2, '%'                   , 'tax_rate_perc'     , NULL                  , 'Numeric', 20.00 , 'Right' , true , false, 'system')
    ,('01a090f4-c281-7819-bde1-79fc869bc49e', 53, 3, 'Type'                , 'tax_taxability'    , NULL                  , 'Text'   , 30.00 , 'Left'  , true , true , 'system')
    -- ============ CUSTOMERS BY AREA (id 54) ============
    ,('01a0a893-661e-7a85-bed4-2c2ebdda9076', 54, 0, '#'                   , 'cus_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a0a893-662d-7082-8560-81eef9d9e363', 54, 1, 'Customer'            , 'cus_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ TRANSPORTERS (id 55) ============
    ,('01a0ccba-274f-7ac2-8ffc-aeb0fc0da598', 55, 0, '#'                   , 'trn_id'            , NULL                  , 'text'   , 10.00 , NULL    , false, false, 'system')
    ,('01a0ccba-2753-786c-806d-d3cf6912097a', 55, 1, 'Transporter'         , 'trn_name'          , NULL                  , 'text'   , 45.00 , NULL    , true , false, 'system')
    ,('01a0ccba-2754-7128-8799-0e202f1077d9', 55, 2, 'GSTIN / ID'          , 'trn_gstin'         , NULL                  , 'text'   , 25.00 , NULL    , true , false, 'system')
    ,('01a0ccba-2754-7970-9bb2-f9ee24f2abdd', 55, 3, 'Mode'                , 'trn_mode'          , NULL                  , 'text'   , 12.00 , NULL    , true , false, 'system')
    ,('01a0ccba-2755-704b-8ea9-063a44beffc1', 55, 4, 'Phone'               , 'trn_phone'         , NULL                  , 'text'   , 18.00 , NULL    , true , false, 'system')
    -- ============ VEHICLES (id 56) ============
    ,('01a0ccba-27a5-7b86-9ff1-efa2c7073ce7', 56, 0, '#'                   , 'veh_id'            , NULL                  , 'text'   , 10.00 , NULL    , false, false, 'system')
    ,('01a0ccba-27a6-7584-9f4a-debc7bd93031', 56, 1, 'Vehicle No'          , 'veh_vehicle_no'    , NULL                  , 'text'   , 30.00 , NULL    , true , true , 'system')
    ,('01a0ccba-27a6-7d22-ab05-3058de13b3eb', 56, 2, 'Type'                , 'veh_type'          , NULL                  , 'text'   , 20.00 , NULL    , true , false, 'system')
    ,('01a0ccba-27a7-7416-91be-363f08b04725', 56, 3, 'Transporter'         , 'trn_name'          , NULL                  , 'text'   , 35.00 , NULL    , true , false, 'system')
    ,('01a0ccba-27a7-7c9b-ad56-47aabd8c924d', 56, 4, 'Cap. kg'             , 'veh_capacity_kg'   , NULL                  , 'number' , 15.00 , NULL    , true , false, 'system')
    ,('01a1b2c0-5600-7000-8000-000000000565', 56, 5, 'Driver id'          , 'veh_driver_id'    , NULL                  , 'text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a1b2c0-5600-7000-8000-000000000566', 56, 6, 'Driver'             , 'driver_name'      , NULL                  , 'text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a1b2c0-5600-7000-8000-000000000567', 56, 7, 'Transporter id'     , 'veh_transporter_id', NULL                  , 'text'   , 0.00  , NULL    , false, false, 'system')
    -- ============ DC PURPOSES (id 57) ============
    ,('01a0ce44-3c0e-74f0-b4b7-cc0f2f3c88fa', 57, 0, '#'                   , 'purpose'           , NULL                  , 'text'   , 10.00 , NULL    , false, false, 'system')
    ,('01a0ce44-3c0e-7fd0-afa9-4b7aa8b8d77d', 57, 1, 'Purpose'             , 'purpose_name'      , NULL                  , 'text'   , 90.00 , NULL    , true , false, 'system')
    -- ============ CUSTOMERS BY BEAT (id 58) ============
    ,('01a0d1cf-7628-7ac4-8d73-40532e11ee10', 58, 0, '#'                   , 'cus_id'            , NULL                  , 'Text'   , 10.00 , NULL    , false, false, 'system')
    ,('01a0d1cf-7629-78ae-a18c-a187876df1d6', 58, 1, 'Customer'            , 'cus_name'          , NULL                  , 'Text'   , 100.00, NULL    , true , true , 'system')
    -- ============ VOUCHER PARTIES (id 59) ============
    ,('01a0dcb9-0e88-7ced-a060-9528ca44128d', 59, 0, '#'                   , 'led_id'               , NULL                  , 'Text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a0dcb9-0e8c-7dc9-9b13-c2af6e60c887', 59, 1, 'Party'               , 'led_name'             , NULL                  , 'Text'   , 65.00 , NULL    , true , true , 'system')
    ,('01a0dcb9-0e8d-7703-97b7-db3ac20eda02', 59, 2, 'Group'               , 'group_name'           , NULL                  , 'Text'   , 35.00 , NULL    , true , false, 'system')
    -- ============ PAYMENT PAYEES (id 60) ============
    ,('01a0eba0-1c57-7bfc-8f6e-834402910cff', 60, 0, '#'                   , 'led_id'               , NULL                  , 'text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a0eba0-1c5d-7627-98ae-a1ecec3314ee', 60, 1, 'Payee'               , 'led_name'             , NULL                  , 'text'   , 70.00 , NULL    , true , true , 'system')
    ,('01a0eba0-1c5e-717b-84b6-e47919e34e94', 60, 2, 'Group'               , 'group_name'           , NULL                  , 'text'   , 30.00 , NULL    , true , true , 'system')
    ,('01a0eba0-1c5e-7ed2-a6f2-4a58fef8952d', 60, 3, 'Short'               , 'led_short'            , NULL                  , 'text'   , 0.00  , NULL    , false, true , 'system')
    -- ============ BRANCHES BY COMPANY (id 61) ============
    ,('01a0fc6c-7c39-7482-ad17-8508e1ba9542', 61, 0, '#'                   , 'br_id'                , NULL                  , 'Text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a0fc6c-7c3d-7c17-b436-c0792c817708', 61, 1, 'Branch'              , 'br_name'              , NULL                  , 'Text'   , 70.00 , NULL    , true , true , 'system')
    ,('01a0fc6c-7c3e-74e5-9c8f-352972db6b5c', 61, 2, 'GSTIN'               , 'br_gstin_no'          , NULL                  , 'Text'   , 30.00 , NULL    , true , true , 'system')
    -- ============ GST PROVIDERS (id 62) ============
    ,('01a0fc6c-80da-7382-ab1a-a2fbc56bc872', 62, 0, '#'                   , 'gpv_id'               , NULL                  , 'Text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a0fc6c-80da-7d5c-9c0e-804aa40f1740', 62, 1, 'Code'                , 'gpv_code'             , NULL                  , 'Text'   , 25.00 , NULL    , true , true , 'system')
    ,('01a0fc6c-80db-7533-ae22-bb778c8bdc13', 62, 2, 'Provider'            , 'gpv_name'             , NULL                  , 'Text'   , 75.00 , NULL    , true , true , 'system')
    -- ============ STAFF ADVANCE LEDGERS (id 63) ============
    ,('01a1167a-d774-7402-be5f-b22da5352e2e', 63, 0, '#'                   , 'led_id'               , NULL                  , 'text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a1167a-d774-7411-909e-885e1ab3e261', 63, 1, 'Ledger'              , 'led_name'             , NULL                  , 'text'   , 65.00 , NULL    , true , true , 'system')
    ,('01a1167a-d774-7416-a5ad-7c583d156436', 63, 2, 'Group'               , 'group_name'           , NULL                  , 'text'   , 35.00 , NULL    , true , true , 'system')
    ,('01a1167a-d774-741a-8aa0-9bb0827f8dde', 63, 3, 'Short'               , 'led_short'            , NULL                  , 'text'   , 0.00  , NULL    , false, true , 'system')
    -- ============ TILL DEVICES (id 64) ============
    ,('01a11a4d-5a06-7b33-820e-1242e468e4dd', 64, 0, '#'                   , 'dev_id'               , NULL                  , 'text'   , 10.00 , NULL    , false, false, 'system')
    ,('01a11a4d-5a0a-7f6a-a5d8-9fade299c5db', 64, 1, 'Device'              , 'dev_device_name'      , NULL                  , 'text'   , 40.00 , NULL    , true , false, 'system')
    ,('01a11a4d-5a0b-77dd-a35e-bf017de338ae', 64, 2, 'Type'                , 'dev_device_type'      , NULL                  , 'text'   , 20.00 , NULL    , true , false, 'system')
    ,('01a11a4d-5a0c-7042-b676-7d9e1a348193', 64, 3, 'Platform'            , 'dev_platform'         , NULL                  , 'text'   , 15.00 , NULL    , true , false, 'system')
    ,('01a11a4d-5a0c-785a-9828-7191322bdf9b', 64, 4, 'Last IP'             , 'dev_last_ip'          , NULL                  , 'text'   , 15.00 , NULL    , true , false, 'system')
    -- ============ CASH LEDGERS (id 65) ============
    ,('01a11a4d-5a2a-740e-9361-d83b2ebc714a', 65, 0, '#'                   , 'led_id'               , NULL                  , 'text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a11a4d-5a2b-705e-808c-f11a1c2b3625', 65, 1, 'Ledger'              , 'led_name'             , NULL                  , 'text'   , 65.00 , NULL    , true , true , 'system')
    ,('01a11a4d-5a2b-7865-b836-029511639639', 65, 2, 'Group'               , 'group_name'           , NULL                  , 'text'   , 35.00 , NULL    , true , false, 'system')
    -- ============ TILL REASON LEDGERS (id 66) ============
    ,('01a11a4d-5a3d-7031-870d-3ca6e684019e', 66, 0, '#'                   , 'led_id'               , NULL                  , 'text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a11a4d-5a3d-7a19-a0c2-d5c5d8b51174', 66, 1, 'Ledger'              , 'led_name'             , NULL                  , 'text'   , 50.00 , NULL    , true , true , 'system')
    ,('01a11a4d-5a3e-71bf-90ed-8372fa7dc35a', 66, 2, 'Group'               , 'group_name'           , NULL                  , 'text'   , 30.00 , NULL    , true , true , 'system')
    ,('01a11a4d-5a3e-7962-89d0-cbc703e269f2', 66, 3, 'Type'                , 'led_ledger_type'      , NULL                  , 'text'   , 20.00 , NULL    , true , false, 'system')
    -- ============ TILL SAFES (id 67) ============
    ,('01a11a4d-8ec7-7a59-8e3a-dc40df546c51', 67, 0, '#'                   , 'tsf_id'               , NULL                  , 'text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a11a4d-8ec8-72e0-9ad2-ff5c5dce84a3', 67, 1, 'Safe'                , 'safe_name'            , NULL                  , 'text'   , 70.00 , NULL    , true , true , 'system')
    ,('01a11a4d-8ec8-7a07-9c61-fe75e8fc207a', 67, 2, 'Default'             , 'safe_default'         , NULL                  , 'text'   , 30.00 , NULL    , true , false, 'system')
    -- ============ TILL APPROVER USERS (id 68) ============
    ,('01a11f95-61e2-774f-a6a4-5954007ce85f', 68, 0, '#'                   , 'usr_id'               , NULL                  , 'text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a11f95-61e6-75f8-b1da-934bd69322cd', 68, 1, 'User'                , 'usr_name'             , NULL                  , 'text'   , 0.00  , NULL    , false, false, 'system')
    ,('01a11f95-61e6-7e50-8074-48ea844a32a2', 68, 2, 'Login'               , 'usr_login_name'       , NULL                  , 'text'   , 70.00 , NULL    , true , true , 'system')
    ,('01a11f95-61e7-758a-928f-0adf11be483d', 68, 3, 'Role'                , 'usr_type'             , NULL                  , 'text'   , 30.00 , NULL    , true , false, 'system')
    -- ============ INCOME LEDGERS (id 69) ============
    ,('01a1207b-fe69-79a4-b8b7-fc3e5906083b', 69, 0, '#'                   , 'led_id'               , '#'                   , 'text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a1207b-fe69-79fa-9107-e8c859e37a94', 69, 1, 'Ledger'              , 'led_name'             , 'Ledger'              , 'text'   , 50.00 , 'Left'  , true , true , 'system')
    ,('01a1207b-fe69-7a13-9e14-8f16ac9cbaee', 69, 2, 'Group'               , 'group_name'           , 'Group'               , 'text'   , 30.00 , 'Left'  , true , true , 'system')
    ,('01a1207b-fe69-7a25-b442-ce21994385f4', 69, 3, 'Short'               , 'led_short'            , 'Short'               , 'text'   , 10.00 , 'Left'  , true , true , 'system')
    -- ============ ITEM SIZES (id 70) ============
    ,('01a168ee-05c2-73e2-a428-d9f27b3bb922', 70, 0, '#'                   , 'isz_id'               , '#'                   , 'text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a168ee-05c2-7479-9da8-b8a74dca3a5f', 70, 1, 'Size'                , 'isz_name'             , 'Size'                , 'text'   , 45.00 , 'Left'  , true , true , 'system')
    ,('01a168ee-05c2-7496-8588-71d77bd28af1', 70, 2, 'Code'                , 'isz_code'             , 'Code'                , 'text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('01a168ee-05c2-74b2-abd0-896b101dcc40', 70, 3, 'Set'                 , 'isz_size_set'         , 'Set'                 , 'text'   , 25.00 , 'Left'  , true , true , 'system')
    -- ============ ITEM COLOURS (id 71) ============
    ,('01a168ee-05c2-74c8-9245-e6c085ef2b75', 71, 0, '#'                   , 'icl_id'               , '#'                   , 'text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a168ee-05c2-74db-86d6-87f573302047', 71, 1, 'Colour'              , 'icl_name'             , 'Colour'              , 'text'   , 65.00 , 'Left'  , true , true , 'system')
    ,('01a168ee-05c2-74ee-be06-39c25ff966d5', 71, 2, 'Code'                , 'icl_code'             , 'Code'                , 'text'   , 25.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-7300-7000-8000-000000000730', 73, 0, '#'                   , 'pte_id'            , '#'                   , 'text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a1b2c0-7300-7000-8000-000000000731', 73, 1, 'Terms'               , 'pte_name'          , 'Terms'               , 'text'   , 65.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-7300-7000-8000-000000000732', 73, 2, 'Code'                , 'pte_code'          , 'Code'                , 'text'   , 25.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-7300-7000-8000-000000000733', 73, 3, 'Text'                , 'pte_terms_text'    , 'Text'                , 'text'   , NULL  , 'Left'  , false, false, 'system')
    -- ============ EMPLOYEES BY DESIGNATION (id 72) ============
    ,('01a1789c-9a7f-7d92-873c-4e8a02abb3e5', 72, 0, '#'                   , 'emp_id'            , NULL                  , 'Text'   , 10.00 , NULL    , false, false, 'system')
    ,('01a1789c-9a81-71eb-b742-9461aa034fe3', 72, 1, 'Code'                , 'emp_code'          , NULL                  , 'Text'   , 20.00 , NULL    , true , true , 'system')
    ,('01a1789c-9a81-7a1f-85aa-0046a819097f', 72, 2, 'Employee'            , 'emp_name'          , NULL                  , 'Text'   , 50.00 , NULL    , true , true , 'system')
    ,('01a1789c-9a82-718e-87e9-39f73a60c35a', 72, 3, 'Designation'         , 'emp_designation'   , NULL                  , 'Text'   , 30.00 , NULL    , true , false, 'system')
    -- ============ PURCHASE AGENTS (id 74) ============
    ,('01a18cb1-13d1-7100-b798-7c0c262a9c1e', 74, 0, '#'                   , 'pag_id'               , '#'                   , 'text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a18cb1-13d1-7c1f-bc88-365b11917e33', 74, 1, 'Code'                , 'pag_code'             , 'Code'                , 'text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('01a18cb1-13d1-7c52-b840-5a35ed36493c', 74, 2, 'Agent'               , 'pag_name'             , 'Agent'               , 'text'   , 80.00 , 'Left'  , true , true , 'system')
    -- ============ QTY PRICE - SELLING LEVELS (id 75) ============
    ,('01a1b2c0-7500-7000-8000-000000000750', 75, 0, '#'                   , 'ipl_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a1b2c0-7500-7000-8000-000000000751', 75, 1, 'Level Name'          , 'ipl_name'          , NULL                  , 'Text'   , 100.00, 'Left'  , true , true , 'system')
    -- ============ VEHICLE DRIVERS (id 76) ============
    ,('01a1b2c0-7600-7000-8000-000000000760', 76, 0, '#'                   , 'emp_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a1b2c0-7600-7000-8000-000000000761', 76, 1, 'Code'                , 'emp_code'          , NULL                  , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-7600-7000-8000-000000000762', 76, 2, 'Driver'              , 'emp_name'          , NULL                  , 'Text'   , 40.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-7600-7000-8000-000000000763', 76, 3, 'Mobile'              , 'emp_mobile1'       , NULL                  , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-7600-7000-8000-000000000764', 76, 4, 'Branch'              , 'emp_branch'        , NULL                  , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    -- ============ ITEMS BY COMPANY (id 77) ============
    ,('01a1b2c0-7700-7000-8000-000000000770', 77, 0, '#'                   , 'item_id'           , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a1b2c0-7700-7000-8000-000000000771', 77, 1, 'Code'                , 'item_code'         , NULL                  , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-7700-7000-8000-000000000772', 77, 2, 'Item'                , 'item_name_en'      , NULL                  , 'Text'   , 55.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-7700-7000-8000-000000000773', 77, 3, 'Barcode'             , 'item_default_barcode', NULL                , 'Text'   , 25.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-7700-7000-8000-000000000774', 77, 4, 'SKU'                 , 'item_sku'          , NULL                  , 'Text'   , 10.00 , 'Left'  , false, true , 'system')
    -- ============ SALE RETURN REASONS (id 78) ============
    ,('01a1b2c0-7800-7000-8000-000000000780', 78, 0, '#'                   , 'srm_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a1b2c0-7800-7000-8000-000000000781', 78, 1, 'Reason'              , 'srm_name'          , NULL                  , 'Text'   , 60.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-7800-7000-8000-000000000782', 78, 2, 'Code'                , 'srm_code'          , NULL                  , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-7800-7000-8000-000000000783', 78, 3, 'Condition'           , 'srm_default_condition', NULL               , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    ,('01a1b2c0-7800-7000-8000-000000000784', 78, 4, 'Charges back'        , 'srm_refund_charges', NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    -- ============ DC RETURN REASONS (id 79) ============
    ,('01a1e5d0-7900-7000-8000-000000000790', 79, 0, '#'                   , 'srm_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a1e5d0-7900-7000-8000-000000000791', 79, 1, 'Reason'              , 'srm_name'          , NULL                  , 'Text'   , 60.00 , 'Left'  , true , true , 'system')
    ,('01a1e5d0-7900-7000-8000-000000000792', 79, 2, 'Code'                , 'srm_code'          , NULL                  , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
    ,('01a1e5d0-7900-7000-8000-000000000793', 79, 3, 'Condition'           , 'srm_default_condition', NULL               , 'Text'   , 20.00 , 'Left'  , true , false, 'system')
    ,('01a1e5d0-7900-7000-8000-000000000794', 79, 4, 'Remarks needed'      , 'srm_require_remarks', NULL                 , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    -- ============ BRANCHES - THIS COMPANY (id 80) ============
    ,('01a1f5c0-8000-7000-8000-000000000800', 80, 0, '#'                   , 'br_id'             , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a1f5c0-8000-7000-8000-000000000801', 80, 1, 'Branch'              , 'br_name'           , NULL                  , 'Text'   , 75.00 , 'Left'  , true , true , 'system')
    ,('01a1f5c0-8000-7000-8000-000000000802', 80, 2, 'Short'               , 'br_short'          , NULL                  , 'Text'   , 25.00 , 'Left'  , true , true , 'system')
    -- ============ STICKER DESIGNS (id 81) ============
    ,('01a2129c-8100-7000-8000-000000000810', 81, 0, '#'                   , 'ptl_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a2129c-8100-7000-8000-000000000811', 81, 1, 'Design'              , 'ptl_name'          , NULL                  , 'Text'   , 55.00 , 'Left'  , true , true , 'system')
    ,('01a2129c-8100-7000-8000-000000000812', 81, 2, 'Size'                , 'label_size'        , NULL                  , 'Text'   , 30.00 , 'Left'  , true , false, 'system')
    ,('01a2129c-8100-7000-8000-000000000813', 81, 3, 'Purpose'             , 'ppo_code'          , NULL                  , 'Text'   , 15.00 , 'Left'  , true , true , 'system')
    ,('01a2129c-8100-7000-8000-000000000814', 81, 4, 'Width'               , 'ptv_label_width_mm', NULL                  , 'Text'   , 0.00  , 'Left'  , false, false, 'system')
    ,('01a2129c-8100-7000-8000-000000000815', 81, 5, 'Height'              , 'ptv_label_height_mm', NULL                  , 'Text'   , 0.00  , 'Left'  , false, false, 'system')
    ,('01a2129c-8100-7000-8000-000000000816', 81, 6, 'Across'              , 'ptv_label_across'  , NULL                  , 'Text'   , 0.00  , 'Left'  , false, false, 'system')
    -- ============ DEVICES - THIS BRANCH (id 82) ============
    ,('01a2129c-8200-7000-8000-000000000820', 82, 0, '#'                   , 'dev_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a2129c-8200-7000-8000-000000000821', 82, 1, 'Code'                , 'dev_code'          , NULL                  , 'Text'   , 25.00 , 'Left'  , true , true , 'system')
    ,('01a2129c-8200-7000-8000-000000000822', 82, 2, 'Counter'             , 'dev_device_name'   , NULL                  , 'Text'   , 75.00 , 'Left'  , true , true , 'system')
    -- ============ USERS - THIS COMPANY (id 83) ============
    ,('01a2129c-8300-7000-8000-000000000830', 83, 0, '#'                   , 'usr_id'            , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a2129c-8300-7000-8000-000000000831', 83, 1, 'Login'               , 'usr_login_name'    , NULL                  , 'Text'   , 40.00 , 'Left'  , true , true , 'system')
    ,('01a2129c-8300-7000-8000-000000000832', 83, 2, 'Name'                , 'usr_full_name'     , NULL                  , 'Text'   , 60.00 , 'Left'  , true , true , 'system')
    -- ============ ITEMS - RECIPE INPUTS (id 84) ============
    ,('01a2129c-8400-7000-8000-000000000840', 84, 0, '#'                 , 'item_id'             , NULL                  , 'Text'   , 10.00 , 'Left' , false, false, 'system')
    ,('01a2129c-8400-7000-8000-000000000841', 84, 1, 'Code'              , 'item_code'           , NULL                  , 'Text'   , 15.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8400-7000-8000-000000000842', 84, 2, 'Item'              , 'item_name_en'        , NULL                  , 'Text'   , 50.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8400-7000-8000-000000000843', 84, 3, 'Unit'              , 'unit_name'           , NULL                  , 'Text'   , 15.00 , 'Left' , true , false, 'system')
    ,('01a2129c-8400-7000-8000-000000000844', 84, 4, 'Stock'             , 'stock_qty'           , NULL                  , 'Numeric', 20.00 , 'Right', true , false, 'system')
    ,('01a2129c-8400-7000-8000-000000000845', 84, 5, 'Barcode'           , 'item_default_barcode', NULL                  , 'Text'   , 10.00 , 'Left' , false, true , 'system')
    -- ============ ITEMS - SCRAP (id 85) ============
    ,('01a2129c-8500-7000-8000-000000000850', 85, 0, '#'                , 'item_id'               , NULL                  , 'Text'   , 10.00 , 'Left' , false, false, 'system')
    ,('01a2129c-8500-7000-8000-000000000851', 85, 1, 'Code'             , 'item_code'             , NULL                  , 'Text'   , 15.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8500-7000-8000-000000000852', 85, 2, 'Item'             , 'item_name_en'          , NULL                  , 'Text'   , 40.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8500-7000-8000-000000000853', 85, 3, 'Unit'             , 'unit_name'             , NULL                  , 'Text'   , 10.00 , 'Left' , true , false, 'system')
    ,('01a2129c-8500-7000-8000-000000000854', 85, 4, 'Scrap rate'       , 'scrap_rate'            , NULL                  , 'Numeric', 15.00 , 'Right', true , false, 'system')
    ,('01a2129c-8500-7000-8000-000000000855', 85, 5, 'Scrap of'         , 'scrap_of_name'         , NULL                  , 'Text'   , 20.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8500-7000-8000-000000000856', 85, 6, 'Barcode'          , 'item_default_barcode'  , NULL                  , 'Text'   , 10.00 , 'Left' , false, true , 'system')
    ,('01a2129c-8500-7000-8000-000000000857', 85, 7, 'Scrap of id'      , 'item_scrap_of_item_id' , NULL                  , 'Text'   , 0.00  , 'Left' , false, false, 'system')
    -- ============ ITEMS - MADE FROM (id 86) ============
    ,('01a2129c-8600-7000-8000-000000000860', 86, 0, '#'                , 'item_id'               , NULL                  , 'Text'   , 10.00 , 'Left' , false, false, 'system')
    ,('01a2129c-8600-7000-8000-000000000861', 86, 1, 'Code'             , 'item_code'             , NULL                  , 'Text'   , 12.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8600-7000-8000-000000000862', 86, 2, 'Item'             , 'item_name_en'          , NULL                  , 'Text'   , 40.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8600-7000-8000-000000000863', 86, 3, 'Unit'             , 'unit_name'             , NULL                  , 'Text'   , 10.00 , 'Left' , true , false, 'system')
    ,('01a2129c-8600-7000-8000-000000000864', 86, 4, 'Made from'        , 'inputs_text'           , NULL                  , 'Text'   , 20.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8600-7000-8000-000000000865', 86, 5, 'A pack'           , 'pack_text'             , NULL                  , 'Text'   , 6.00  , 'Center', true , false, 'system')
    ,('01a2129c-8600-7000-8000-000000000866', 86, 6, 'Stock'            , 'stock_qty'             , NULL                  , 'Numeric', 12.00 , 'Right', true , false, 'system')
    ,('01a2129c-8600-7000-8000-000000000867', 86, 7, 'Barcode'          , 'item_default_barcode'  , NULL                  , 'Text'   , 10.00 , 'Left' , false, true , 'system')
    -- ============ ITEMS - USED AS INPUT (id 87) ============
    ,('01a2129c-8700-7000-8000-000000000870', 87, 0, '#'                , 'item_id'               , NULL                  , 'Text'   , 10.00 , 'Left' , false, false, 'system')
    ,('01a2129c-8700-7000-8000-000000000871', 87, 1, 'Code'             , 'item_code'             , NULL                  , 'Text'   , 15.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8700-7000-8000-000000000872', 87, 2, 'Item'             , 'item_name_en'          , NULL                  , 'Text'   , 45.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8700-7000-8000-000000000873', 87, 3, 'Unit'             , 'unit_name'             , NULL                  , 'Text'   , 10.00 , 'Left' , true , false, 'system')
    ,('01a2129c-8700-7000-8000-000000000874', 87, 4, 'Goes into'        , 'made_text'             , NULL                  , 'Text'   , 15.00 , 'Left' , true , false, 'system')
    ,('01a2129c-8700-7000-8000-000000000875', 87, 5, 'Stock'            , 'stock_qty'             , NULL                  , 'Numeric', 15.00 , 'Right', true , false, 'system')
    ,('01a2129c-8700-7000-8000-000000000876', 87, 6, 'Barcode'          , 'item_default_barcode'  , NULL                  , 'Text'   , 10.00 , 'Left' , false, true , 'system')
    -- ============ SUPPLIERS - THIS COMPANY (id 88) ============
    ,('01a2129c-8800-7000-8000-000000000880', 88, 0, '#'                , 'sup_id'                , NULL                  , 'Text'   , 10.00 , 'Left' , false, false, 'system')
    ,('01a2129c-8800-7000-8000-000000000881', 88, 1, 'Short'            , 'sup_short'             , NULL                  , 'Text'   , 10.00 , 'Left' , false, true , 'system')
    ,('01a2129c-8800-7000-8000-000000000882', 88, 2, 'Supplier Name'    , 'sup_name'              , NULL                  , 'Text'   , 100.00, 'Left' , true , true , 'system')
    ,('01a2129c-8800-7000-8000-000000000883', 88, 3, 'Regional Name'    , 'sup_region_name'       , NULL                  , 'Text'   , 10.00 , 'Left' , false, false, 'system')
    -- ============ CUSTOMERS - THIS COMPANY (id 89) ============
    ,('01a2129c-8900-7000-8000-000000000890', 89, 0, '#'               , 'cus_id'                , NULL                  , 'Text'   , 10.00 , 'Left' , false, false, 'system')
    ,('01a2129c-8900-7000-8000-000000000891', 89, 1, 'Customer'        , 'cus_name'              , NULL                  , 'Text'   , 42.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8900-7000-8000-000000000892', 89, 2, 'Area'            , 'area'                  , NULL                  , 'Text'   , 20.00 , 'Left' , true , true , 'system')
    ,('01a2129c-8900-7000-8000-000000000893', 89, 3, 'Level'           , 'level'                 , NULL                  , 'Text'   , 16.00 , 'Left' , true , false, 'system')
    ,('01a2129c-8900-7000-8000-000000000894', 89, 4, 'Mobile'          , 'mobile'                , NULL                  , 'Text'   , 22.00 , 'Left' , true , true , 'system')
    -- ============ EMPLOYEES BY BILL ROLE (id 95) ============
    ,('01a1b2c0-9500-7000-8000-000000000950', 95, 0, '#'                  , 'emp_id'           , NULL                  , 'Text'   , 10.00 , 'Left'  , false, false, 'system')
    ,('01a1b2c0-9500-7000-8000-000000000951', 95, 1, 'Name'               , 'emp_name'         , NULL                  , 'Text'   , 40.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-9500-7000-8000-000000000952', 95, 2, 'Code'               , 'emp_code'         , NULL                  , 'Text'   , 15.00 , 'Left'  , true , true , 'system')
    ,('01a1b2c0-9500-7000-8000-000000000953', 95, 3, 'Designation'        , 'emp_designation'  , NULL                  , 'Text'   , 25.00 , 'Left'  , true , false, 'system')
    ,('01a1b2c0-9500-7000-8000-000000000954', 95, 4, 'Mobile'             , 'emp_mobile1'      , NULL                  , 'Text'   , 20.00 , 'Left'  , true , true , 'system')
) AS v(dropdown_columns_id, dropdown_columns_dropdown_id, dropdown_columns_no, dropdown_columns_name, dropdown_columns_sql_name, dropdown_columns_alias, dropdown_columns_data_type, dropdown_columns_width, dropdown_columns_allignment, dropdown_columns_visiblity, dropdown_columns_filter, dropdown_columns_created_by)
WHERE NOT EXISTS (
  SELECT 1 FROM fixed.dropdown_columns existing
   WHERE existing.dropdown_columns_dropdown_id = v.dropdown_columns_dropdown_id
)
ON CONFLICT (dropdown_columns_id) DO NOTHING;

COMMIT;
