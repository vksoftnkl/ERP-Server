-- Seed: fixed.dropdown_details -- the configured lookup popups and their SQL (87 rows).
--
-- 75 QTY PRICE - SELLING LEVELS (menu 244's Price level picker) as migration
-- 20261106160000_qty_price_layout_fixes inserts it.
-- 76 VEHICLE DRIVERS (Vehicle Master's Driver picker) as migration
-- 20261112120000_vehicle_transporter_masters inserts it.
-- 77 ITEMS BY COMPANY (Item Ledger's Item picker) as migration
-- 20261113100000_item_ledger_layouts inserts it.
-- 78 SALE RETURN REASONS (Sale Return's Reason picker) as migration
-- 20261113160000_sale_return_screen inserts it.
-- 79 DC RETURN REASONS (Challan Return's Reason picker, dropdown 78 on DC_RETURN) as migration
-- 20261118100000_dc_dc_return inserts it.
-- 80 BRANCHES - THIS COMPANY (Change Selling Price's Filter popup Branch picker, head office) as
-- migration 20261124090000_change_selling_price_rework_p1 inserts it.
-- 81 STICKER DESIGNS (item card Sticker design; Sticker Printing Design filter and F7), 82 DEVICES - THIS
-- BRANCH and 83 USERS - THIS COMPANY (Printed jobs Counter / User filters) as migration
-- 20261126100000_sticker_printing_sp1 inserts them.
-- 82 also lists the counters with no branch of their own that printed sticker jobs at this branch
-- (D8 VKPOS1 at Acme CBE), as migration 20261126100100_sticker_sp1_wording leaves it.
-- 84 ITEMS - RECIPE INPUTS (item card Made from tab Input item picker; menu 30 Filter Made from) as
-- migration 20261129100000_kit_p1_made_from inserts it.
-- 85 ITEMS - SCRAP (Stock Conversion Scrap item picker; App Settings inventory.empty_bag_item), 86 ITEMS - MADE
-- FROM (Stock Conversion Item made picker) and 87 ITEMS - USED AS INPUT (Quick fill input picker) as migration
-- 20261130100000_kit_p1_b1_stock_conversion inserts them.
-- 88 SUPPLIERS - THIS COMPANY (Purchase Order and GRN Supplier picker: dropdown 35's columns, this company's
-- suppliers and the shared ones; param icompany_id) as migration 20261202100000_po_grn_supplier_dropdown inserts it.
-- 89 CUSTOMERS - THIS COMPANY (Price List customer picker: this company's customers and the shared ones, with area
-- and price level; param icompany_id) as migration 20261214160000_price_list_report inserts it.
-- 95 EMPLOYEES BY BILL ROLE (the Sales Bill staff pickers: this company's active, not Resigned employees of the
-- branch or of no branch whose designation is irole; everyone while nobody holds it; params icompany_id,
-- ibranch_id, irole) and 56 VEHICLES with its hidden driver / transporter columns as migration
-- 20261221100000_sales_bill_r3_charges inserts / leaves them (Sales Bill rework R3, addendum 2 D5 / D6).
-- 48 PRINT PURPOSES - DESKTOP returns ppo_company_id (Voucher Types decision 61) as migration
-- 20261116130000_print_purpose_dropdown_company sets it.
-- 8 company and 5 branch list active, not-deleted rows only, regional SQL NULL (review list
-- 11-19, D1 / 239.1) as migration 20261119213000_company_branch_dropdowns_active_only sets them.
-- 38 EMPLOYEES, 72 EMPLOYEES BY DESIGNATION and 76 VEHICLE DRIVERS leave out Resigned employees,
-- 76 matches the designation by code or name DRIVER (review list 11-19, H5) as migration
-- 20261120100000_hr_masters_codes_status_fields sets them. 72 (registered from the share file
-- grids/dropdown_72_employees_by_designation.json, never seeded before) is copied from the live row
-- after that migration (review step 5, decision 5, 2026-11-20).
--
-- 2026-12-03: 64-71 and 74 are carried now, and 37, 60, 63, 73 are written as the reference
-- database holds them.
--
-- dropdown_sql is user-configurable SQL run through the read-only pool, same contract
-- as grid_sql; dollar-quoted below so quotes and newlines survive verbatim.
-- dropdown_sql_regional is the localized variant where one exists.
--
-- Ids are explicit: fixed.dropdown_columns references dropdown_id and screens request
-- a dropdown by id. The setval at the bottom keeps the sequence ahead of them.
--
-- Idempotent: ON CONFLICT (dropdown_id) DO NOTHING.
-- Regenerate with: npm run seed:export:ui-config
-- Run: psql "$DATABASE_URL" -f prisma/seed/Dropdown_Details.sql
--      or: npm run seed:run -- --only=Dropdown_Details.sql

BEGIN;

INSERT INTO fixed.dropdown_details
    (dropdown_id, dropdown_name, dropdown_description, dropdown_sort_column, dropdown_sort_order, dropdown_max_visible_items, dropdown_show_header, dropdown_width, dropdown_device_type, dropdown_completion, dropdown_created_by, dropdown_sql, dropdown_sql_regional)
VALUES
     (2::integer, 'state dropdown'::varchar, 'state dropdown'::text, 'state id'::varchar, 'ASC'::varchar, 2::integer, true::boolean, 20::integer, NULL::text, NULL::text, 'system'::text, $seed$SELECT stm_id, stm_name FROM sales.state_master$seed$::text, $seed$SELECT stm_id, stm_name, 
	FROM sales.state_master;$seed$::text)
    ,(3 , 'customerGroups'           , 'customer group', 'cgr_name'            , 'ASC'      , 2 , true , 20  , NULL     , NULL                , 'system', $seed$SELECT cgr_id, cgr_name, cgr_alias FROM sales.cust_groups WHERE cgr_is_deleted = false AND cgr_is_active = true$seed$, $seed$SELECT cgr_id, cgr_name, cgr_alias FROM sales.cust_groups WHERE cgr_is_deleted = false AND cgr_is_active = true$seed$)
    ,(4 , 'city master'              , 'city master', 'City id'             , 'ASC'      , 2 , true , 20  , NULL     , 'city master'       , 'system', $seed$SELECT ctm_id, ctm_name, ctm_alias FROM sales.city_master$seed$, $seed$SELECT ctm_id, ctm_name, ctm_alias,FROM sales.city_master;$seed$)
    ,(5 , 'branch'                   , 'Branch pickers (lookup module branches): active and not deleted branches of every company, by name. Devices Branch combo.', 'br_name'             , 'ASC'      , 2 , false, 10  , NULL     , NULL                , 'system', $seed$SELECT br_id, br_name FROM public.branch_master WHERE br_is_deleted = false AND br_is_active = true ORDER BY br_name, br_id$seed$, NULL)
    ,(6 , 'items'                    , 'items', 'Item id'             , 'ASC'      , 2 , true , 10  , NULL     , 'items'             , 'system', $seed$SELECT item_id, item_branch_id, item_code, item_sku, item_name_en, item_name_ta, item_alias FROM inventory.item_master$seed$, $seed$SELECT item_id, item_branch_id, item_code, item_sku, item_name_en, item_name_ta, item_alias, 
	FROM inventory.item_master;$seed$)
    ,(7 , 'companyGroups'            , 'Master lookup for active company groups', 'cog_group_name'      , 'ASC'      , 20, true , NULL, NULL     , NULL                , 'system', $seed$SELECT cog_group_id, cog_group_name FROM public.company_group_master WHERE cog_is_deleted = false AND cog_is_active = true$seed$, NULL)
    ,(8 , 'company'                  , 'Company pickers (lookup module companies): active and not deleted companies, by name. Main-window company switch, Devices, App Settings, Loyalty Scheme, Print Assignments.', 'comp_name'           , 'ASC'      , 10, true , 20  , NULL     , NULL                , 'system', $seed$SELECT comp_name, comp_id FROM public.companys WHERE comp_is_active = true AND comp_is_deleted = false ORDER BY comp_name, comp_id$seed$, NULL)
    ,(9 , 'state code'               , 'state code', 'state name'          , 'ASC'      , 11, true , 20  , NULL     , NULL                , 'system', $seed$SELECT state_code, state_name FROM fixed.state_codes$seed$, $seed$SELECT state_code, state_name, 
	FROM fixed.state_codes;$seed$)
    ,(10, 'Area'                     , 'area master', 'Area short'          , 'ASC'      , 10, true , 32  , NULL     , NULL                , 'system', $seed$SELECT arm_id, arm_name, arm_alias, arm_short
	FROM sales.area_master;$seed$, $seed$SELECT arm_id, arm_name, arm_alias, arm_short
	FROM sales.area_master;$seed$)
    ,(11, 'suppliergroups'           , 'supplier groups', 'supplier group short', 'ASC'      , 10, true , 20  , NULL     , 'logic'             , 'system', $seed$SELECT spg_id, spg_name, spg_alias, spg_short FROM purchase.supplier_groups$seed$, $seed$SELECT "spgId", "spgName", "spgAlias", "spgShort", 
	FROM purchase.supplier_groups;$seed$)
    ,(13, 'AREA LIST'                , NULL, 'arm_id'              , 'asc'      , 10, false, 0   , 'Desktop', 'arm_name'          , 'system', $seed$SELECT
	arm_id,
	arm_name,
	arm_short
FROM sales.area_master
WHERE arm_is_deleted = false AND arm_is_active = true
ORDER BY arm_name;$seed$, NULL)
    ,(14, 'GST UNIT CODES'           , NULL, 'item_gst_unit_code'  , 'asc'      , 10, false, 0   , 'Desktop', 'item_gst_unit_name', 'system', $seed$SELECT
	item_gst_unit_code,
	item_gst_unit_name
FROM
	inventory.item_gst_units
ORDER BY
	item_gst_unit_id;$seed$, NULL)
    ,(15, 'ITEM UNITS'               , NULL, NULL                  , 'asc'      , 10, false, 0   , 'Desktop', NULL                , 'system', $seed$SELECT
	unit_id,
	unit_name
FROM
	inventory.item_unit_master
WHERE
	unit_is_active = true AND unit_is_deleted = false
ORDER BY
	unit_name;$seed$, NULL)
    ,(16, 'MENUS'                    , NULL, 'menu_id'             , 'asc'      , 10, false, 0   , 'Desktop', 'menu_name'         , 'system', $seed$SELECT
	menu_id,
	menu_name
FROM
	fixed.menu_master
ORDER BY
	menu_name;$seed$, NULL)
    ,(17, 'ITEM GROUPS'              , NULL, 'itg_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'itg_name'          , 'system', $seed$SELECT
	g.itg_id,
	g.itg_name,
	g.itg_short
FROM inventory.item_group_master g
WHERE g.itg_is_active = true AND g.itg_is_deleted = false
	AND g.itg_id NOT IN (
		WITH RECURSIVE sub(id) AS (
			SELECT s.itg_id FROM inventory.item_group_master s
			 WHERE s.itg_id::text = NULLIF(NULLIF('iexclude_id', ''), 'iexclude' || '_id')
			UNION
			SELECT c.itg_id FROM inventory.item_group_master c JOIN sub ON c.itg_parent_id = sub.id)
		SELECT id FROM sub)
ORDER BY g.itg_name$seed$, NULL)
    ,(18, 'ITEM BRANDS'              , NULL, 'brand_name'          , 'asc'      , 10, false, 0   , 'Desktop', 'brand_name'        , 'system', $seed$SELECT
	b.brand_id,
	b.brand_name,
	b.brand_short
FROM inventory.item_brand_master b
WHERE b.brand_is_active = true AND b.brand_is_deleted = false
	AND b.brand_id NOT IN (
		WITH RECURSIVE sub(id) AS (
			SELECT s.brand_id FROM inventory.item_brand_master s
			 WHERE s.brand_id::text = NULLIF(NULLIF('iexclude_id', ''), 'iexclude' || '_id')
			UNION
			SELECT c.brand_id FROM inventory.item_brand_master c JOIN sub ON c.brand_parent_id = sub.id)
		SELECT id FROM sub)
ORDER BY b.brand_name$seed$, NULL)
    ,(19, 'ITEM SECTIONS'            , NULL, 'sec_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'sec_name'          , 'system', $seed$SELECT
	s0.sec_id,
	s0.sec_short,
	s0.sec_name,
	s0.sec_alias
FROM inventory.item_section_master s0
WHERE s0.sec_is_active = true AND s0.sec_is_deleted = false
	AND s0.sec_id NOT IN (
		WITH RECURSIVE sub(id) AS (
			SELECT s.sec_id FROM inventory.item_section_master s
			 WHERE s.sec_id::text = NULLIF(NULLIF('iexclude_id', ''), 'iexclude' || '_id')
			UNION
			SELECT c.sec_id FROM inventory.item_section_master c JOIN sub ON c.sec_parent_id = sub.id)
		SELECT id FROM sub)
ORDER BY s0.sec_sort NULLS LAST, s0.sec_name$seed$, NULL)
    ,(20, 'ITEM CATEGORIES'          , NULL, 'category_name'       , 'asc'      , 10, false, 0   , 'Desktop', 'category_name'     , 'system', $seed$SELECT
	g.category_id,
	g.category_short,
	g.category_name,
	g.category_alias
FROM inventory.item_category_master g
WHERE g.category_is_active = true AND g.category_is_deleted = false
	AND g.category_id NOT IN (
		WITH RECURSIVE sub(id) AS (
			SELECT s.category_id FROM inventory.item_category_master s
			 WHERE s.category_id::text = NULLIF(NULLIF('iexclude_id', ''), 'iexclude' || '_id')
			UNION
			SELECT c.category_id FROM inventory.item_category_master c JOIN sub ON c.category_parent_id = sub.id)
		SELECT id FROM sub)
ORDER BY g.category_name$seed$, NULL)
    ,(21, 'GST - STATE CODES'        , NULL, 'state_name'          , 'asc'      , 10, false, 0   , 'Desktop', 'state_name'        , 'system', $seed$SELECT
	state_code,
	state_name
FROM fixed.state_codes
ORDER BY state_code ASC ;$seed$, NULL)
    ,(22, 'COMPANYS'                 , NULL, 'comp_name'           , 'asc'      , 10, false, 0   , 'Desktop', 'comp_name'         , 'system', $seed$SELECT
	comp_id,
	comp_code,
	comp_short,
	comp_name	
FROM public.companys
WHERE comp_is_active = true AND comp_is_deleted = false
ORDER BY comp_name;$seed$, NULL)
    ,(23, 'ACCOUNT GROUPS'           , NULL, 'acc_group_name'      , 'asc'      , 10, false, 0   , 'Desktop', 'acc_group_name'    , 'system', $seed$SELECT
	acc_group_id,
	acc_group_short,
	acc_group_name
FROM accounts.acc_group_master
WHERE acc_group_is_active = true AND acc_group_is_deleted = false
ORDER BY acc_group_name;$seed$, NULL)
    ,(24, 'BRANCH - ACTIVE LIST'     , NULL, 'br_name'             , 'asc'      , 10, false, 0   , 'Desktop', 'br_name'           , 'system', $seed$SELECT
	br_id,
	br_code,
	br_name
FROM public.branch_master
WHERE br_is_deleted = false AND br_is_active = true
ORDER BY br_id;$seed$, NULL)
    ,(25, 'BANK LEDGERS'             , NULL, 'led_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'led_name'          , 'system', $seed$SELECT
	led_id,
	led_name
FROM accounts.acc_ledger_master
WHERE led_group_id = '019eee86-f34b-7e27-8aee-2b5930314c8a'
	AND led_is_active = true
	AND led_is_deleted = false
ORDER BY led_name;$seed$, NULL)
    ,(26, 'GODOWNS'                  , NULL, 'gdl_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'gdl_name'          , 'system', $seed$SELECT
	g.gdl_id,
	g.gdl_name,
	g.gdl_short
FROM inventory.godown_locations g
WHERE g.gdl_is_active = true AND g.gdl_is_deleted = false
	AND (NULLIF(NULLIF('ibranch_id', ''), 'ibranch' || '_id') IS NULL
	     OR g.gdl_branch_id::text = NULLIF(NULLIF('ibranch_id', ''), 'ibranch' || '_id'))
	AND g.gdl_id NOT IN (
		WITH RECURSIVE sub(id) AS (
			SELECT s.gdl_id FROM inventory.godown_locations s
			 WHERE s.gdl_id::text = NULLIF(NULLIF('iexclude_id', ''), 'iexclude' || '_id')
			UNION
			SELECT c.gdl_id FROM inventory.godown_locations c JOIN sub ON c.gdl_parent_id = sub.id)
		SELECT id FROM sub)
ORDER BY g.gdl_name$seed$, NULL)
    ,(27, 'APP THEMES'               , NULL, 'thm_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'thm_name'          , 'system', $seed$SELECT
	thm_id::text AS thm_id,
	thm_name
FROM public.app_theme_master
WHERE thm_is_active = true AND thm_is_deleted = false
ORDER BY thm_id ASC;$seed$, NULL)
    ,(28, 'customer group'           , NULL, 'Id'                  , 'ASC'      , 10, true , NULL, NULL     , NULL                , 'system', $seed$SELECT cgr_id, cgr_branch_id, cgr_name
	FROM sales.cust_groups$seed$, $seed$SELECT cgr_id, cgr_branch_id, cgr_name
	FROM sales.cust_groups$seed$)
    ,(29, 'CUSTOMER STATES'          , NULL, 'stm_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'stm_name'          , 'system', $seed$SELECT
	stm_id,
	stm_name,
	stm_alias,
	stm_short
FROM sales.state_master
WHERE stm_is_active = true AND stm_is_deleted = false
ORDER BY stm_name;$seed$, NULL)
    ,(30, 'CUSTOMER CITIES'          , NULL, 'ctm_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'ctm_name'          , 'system', $seed$SELECT
	ctm_id,
	ctm_name,
	ctm_alias,
	ctm_short
FROM sales.city_master
WHERE ctm_is_active = true AND ctm_is_deleted = false
ORDER BY ctm_name;$seed$, NULL)
    ,(31, 'SUPPLIER GROUP'           , NULL, 'spg_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'spg_name'          , 'system', $seed$SELECT
	spg_id,
	spg_name,
	spg_short
FROM purchase.supplier_groups
WHERE spg_is_deleted = false AND spg_is_active = true
ORDER BY spg_name;$seed$, NULL)
    ,(32, 'BRANCHES'                 , NULL, 'br_name'             , 'asc'      , 10, false, 0   , 'Desktop', 'br_name'           , 'system', $seed$SELECT
	br_id,
	br_name,
	br_code,
	br_short
FROM public.branch_master
WHERE br_is_deleted = false AND br_is_active = true
ORDER BY br_name;$seed$, NULL)
    ,(33, 'CUSTOMER GROUPS'          , NULL, 'cgr_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'cgr_name'          , 'system', $seed$SELECT
	cgr_id,
	cgr_name,
	cgr_alias,
	cgr_short
FROM sales.cust_groups
WHERE cgr_is_active = true AND cgr_is_deleted = false
ORDER BY cgr_name;$seed$, NULL)
    ,(34, 'PRICE LEVELS'             , NULL, 'ipl_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'ipl_name'          , 'system', $seed$SELECT
	ipl_id,
	ipl_name
FROM inventory.item_price_levels
WHERE ipl_status = true
ORDER BY ipl_id;$seed$, NULL)
    ,(35, 'SUPPLIERS'                , NULL, 'sup_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'sup_name'          , 'system', $seed$SELECT
	sup_id,
	sup_short,
	sup_name,
	sup_region_name
FROM purchase.suppliers
WHERE sup_is_active = true AND sup_is_deleted = false
ORDER BY sup_name;$seed$, NULL)
    ,(36, 'TAXES'                    , NULL, 'tax_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'tax_name'          , 'system', $seed$SELECT
	tax_id,
	tax_name
FROM inventory.tax_rate_master
WHERE tax_is_active = true AND tax_is_deleted = false
ORDER BY tax_name;$seed$, NULL)
    ,(37, 'HSN/SAC CODES'             , NULL, 'hsn_code'            , 'asc'      , 10, true , 45  , 'Desktop', 'hsn_code'          , 'system', $seed$SELECT h.hsn_id, h.hsn_code, h.hsn_name, hd.hsn_name AS hsn_heading FROM fixed.hsn_master h LEFT JOIN LATERAL (SELECT p.hsn_name FROM fixed.hsn_master p WHERE length(h.hsn_code) > 4 AND p.hsn_code = left(h.hsn_code, 4) AND p.hsn_is_active = true ORDER BY p.hsn_uqc IS NULL DESC, p.hsn_id LIMIT 1) hd ON true WHERE h.hsn_is_active = true ORDER BY h.hsn_code, h.hsn_id$seed$, NULL)
    ,(38, 'EMPLOYEES'                , 'Staff picker: active, not deleted, not Resigned employees of the branch iemp_branch_id plus the branch-less ones, by name. Param iemp_branch_id, cast to uuid, so always sent.', 'emp_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'emp_name'          , 'system', $seed$SELECT
    emp_id,
    emp_code,
    emp_name,
    emp_alias
FROM public.employee_master
WHERE emp_is_active = true
    AND emp_is_deleted = false
    AND upper(btrim(COALESCE(emp_status, ''))) <> 'RESIGNED'
    AND (
        emp_branch_id IS NULL
        OR emp_branch_id = iemp_branch_id::uuid
    )
ORDER BY emp_name;$seed$, NULL)
    ,(39, 'CUSTOMERS'                , NULL, 'cus_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'cus_name'          , 'system', $seed$SELECT
	cus_id,
	cus_name
FROM sales.customers
WHERE cus_is_active = true AND cus_is_deleted = false
ORDER BY cus_name;$seed$, NULL)
    ,(40, 'EMP DESIGNATIONS'         , NULL, 'ed_name'             , 'asc'      , 10, false, 0   , 'Desktop', 'ed_name'           , 'system', $seed$SELECT
	ed_id,
	ed_name
FROM public.employee_designations
WHERE ed_is_active = true AND ed_is_deleted = false
ORDER BY ed_name;$seed$, NULL)
    ,(41, 'EMP DEPARTMENTS'          , NULL, 'edpt_name'           , 'asc'      , 10, false, 0   , 'Desktop', 'edpt_name'         , 'system', $seed$SELECT
	edpt_id,
	edpt_name
FROM public.employee_departments
WHERE edpt_is_active = true AND edpt_is_deleted = false
ORDER BY edpt_name;$seed$, NULL)
    ,(42, 'ITEMS'                    , NULL, 'item_name_en'        , 'asc'      , 10, false, 0   , 'Desktop', 'item_name_en'      , 'system', $seed$SELECT
	item_id,
	item_code,
	item_name_en	
FROM inventory.item_master
WHERE item_is_active = true AND item_is_deleted = false
ORDER BY item_name_en;$seed$, NULL)
    ,(43, 'LEDGERS - ALL'            , NULL, 'led_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'led_name'          , 'system', $seed$SELECT
	led_id,
	led_short,
	led_name
FROM accounts.acc_ledger_master
WHERE led_is_active = true AND led_is_deleted = false
ORDER BY led_name;$seed$, NULL)
    ,(44, 'TENDER TYPES'             , NULL, 'ttm_display_name'    , 'asc'      , 10, false, 0   , 'Desktop', 'ttm_display_name'  , 'system', $seed$SELECT
	ttm_type_id,
	ttm_display_name	
FROM accounts.acc_tender_types
WHERE ttm_is_active = true AND ttm_is_deleted = false
ORDER BY ttm_type_id;$seed$, NULL)
    ,(45, 'SALES AGENTS'             , NULL, 'sa_name'             , 'asc'      , 10, false, 0   , 'Desktop', 'sa_name'           , 'system', $seed$SELECT a.sa_id,
       a.sa_code,
       a.sa_name
  FROM sales.sale_agents a
  JOIN public.branch_master b ON b.br_id::text = 'isa_branch_id' AND b.br_comp_id = a.sa_company_id
 WHERE a.sa_is_active = true
   AND a.sa_is_deleted = false
   AND (a.sa_branch_id IS NULL OR a.sa_branch_id = b.br_id)
 ORDER BY a.sa_name$seed$, NULL)
    ,(46, 'INDIAN BANKS LIST'        , NULL, 'bnk_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'bnk_name'          , 'system', $seed$SELECT
	bnk_name,
	bnk_name
FROM fixed.bank_master
ORDER BY bnk_name;$seed$, NULL)
    ,(47, 'PRINT PURPOSES'           , 'What can be printed. Shipped purposes (no company) plus the caller''s own.', 'ppo_sort_order'      , 'asc'      , 12, true , NULL, 'Web'    , 'ppo_code'          , 'system', $seed$SELECT
	ppo_id,
	ppo_code,
	ppo_name,
	ppo_src_module
FROM public.print_purpose
WHERE ppo_is_deleted = false
  AND ppo_is_active = true
ORDER BY ppo_sort_order$seed$, NULL)
    ,(48, 'PRINT PURPOSES - DESKTOP' , 'What a design prints. print_purpose is a TABLE, not a client constant — a shop may add its own (a kitchen order ticket, a loading sheet). Used by the Print Designer, menu 62.', 'ppo_code'            , 'asc'      , 12, false, 0   , 'Desktop', 'ppo_code'          , 'system', $seed$SELECT
	ppo_id,
	ppo_code,
	ppo_company_id
FROM public.print_purpose
WHERE ppo_is_active = true AND ppo_is_deleted = false
ORDER BY ppo_code;$seed$, NULL)
    ,(49, 'STOCK TRACK PRESETS'      , NULL, 'spt_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'spt_name'          , 'system', $seed$SELECT
	spt_id,
	spt_code,
	spt_name
FROM stock.stock_track_preset
WHERE spt_is_active = true AND spt_is_deleted = false
ORDER BY spt_id;$seed$, NULL)
    ,(50, 'STOCK REASONS'            , 'Reasons a physical-count variance is accepted under.', 'srm_name'            , 'desc'     , 10, true , 0   , 'Desktop', 'srm_name'          , 'system', $seed$SELECT srm_id, srm_name, srm_code
FROM stock.stock_reason_master
WHERE srm_is_active = true AND srm_is_deleted = false
  AND (srm_allowed_txn_types = '{}'
       OR srm_allowed_txn_types && ARRAY['PHYSICAL_PLUS','PHYSICAL_MINUS'])
ORDER BY srm_sort_order, srm_name$seed$, NULL)
    ,(51, 'LEDGERS FOR POSTING ROLE' , 'Ledgers accounts.acc_ledger_role permits for the role passed as itrl_role.', 'led_name'            , 'asc'      , 12, false, NULL, 'Desktop', 'led_name'          , 'system', $seed$SELECT l.led_id, l.led_short, l.led_name FROM accounts.acc_ledger_master l LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id JOIN accounts.acc_ledger_role r ON r.alr_role = itrl_role WHERE l.led_is_active AND NOT l.led_is_deleted AND l.led_company_id IS NULL AND (r.alr_want_type IS NULL OR l.led_ledger_type = r.alr_want_type) AND (r.alr_want_duty IS NULL OR l.led_gst_duty_head = r.alr_want_duty) AND (r.alr_want_nature IS NULL OR g.acc_group_nature = r.alr_want_nature) ORDER BY l.led_name$seed$, NULL)
    ,(52, 'POSTING ROLES - RATE WISE', 'Roles a GST rate may override (alr_by_rate). Carries alr_by_supply so the grid knows which rows take a supply nature.', 'alr_sort_order'      , 'asc'      , 12, false, NULL, 'Desktop', 'alr_label'         , 'system', $seed$SELECT alr_role, alr_label, alr_group, alr_by_supply FROM accounts.acc_ledger_role WHERE alr_is_active AND alr_by_rate ORDER BY alr_sort_order$seed$, NULL)
    ,(53, 'GST RATES'                , 'Every GST rate, active or not, for tax_supersedes_id.', 'tax_sort_order'      , 'asc'      , 12, true , NULL, 'Desktop', 'tax_name'          , 'system', $seed$SELECT tax_id, tax_name, tax_rate_perc, tax_taxability FROM inventory.tax_rate_master WHERE NOT tax_is_deleted ORDER BY tax_sort_order, tax_name$seed$, NULL)
    ,(54, 'CUSTOMERS BY AREA'        , 'Customers, narrowed to one area / beat when iarea_id is supplied. Dropdown 39 unchanged.', 'cus_name'            , 'desc'     , 15, false, 0   , 'Desktop', 'cus_name'          , 'system', $seed$SELECT
    cus_id,
    cus_name
  FROM sales.customers
 WHERE cus_is_active = true
   AND cus_is_deleted = false
   AND (NULLIF('iarea_id', '') IS NULL OR cus_area_id = NULLIF('iarea_id', '')::uuid)
 ORDER BY cus_name;$seed$, NULL)
    ,(55, 'TRANSPORTERS'             , 'public.transporter_master for the shared transport band (plan-qt-sales 1.6). Shared rows (NULL company) plus the company''s own. Param itrn_company_id.', 'trn_name'            , 'Ascending', 10, true , 0   , 'Desktop', 'trn_name'          , 'system', $seed$SELECT trn_id, trn_name, trn_gstin, trn_mode, trn_phone
FROM public.transporter_master
WHERE trn_is_active = true AND trn_is_deleted = false
  AND (trn_company_id IS NULL OR trn_company_id = itrn_company_id::uuid)
ORDER BY trn_name$seed$, NULL)
    ,(56, 'VEHICLES'                 , 'public.vehicle_master for the shared transport band (plan-qt-sales 1.6). Shared rows (NULL company) plus the company''s own. Param iveh_company_id. The pick writes the document''s HEADER vehicle (sbVehicleId / sbVehicleNo). Sales Bill rework R3 (D6): hidden columns veh_driver_id / driver_name (the vehicle''s driver while an active, not deleted, not Resigned employee) and veh_transporter_id, so a picked vehicle fills the Driver and the Transporter.', 'veh_vehicle_no'      , 'Ascending', 10, true , 0   , 'Desktop', 'veh_vehicle_no'    , 'system', $seed$SELECT v.veh_id, v.veh_vehicle_no, v.veh_type, t.trn_name, v.veh_capacity_kg,
       dr.emp_id::text AS veh_driver_id,
       COALESCE(dr.emp_name, '') AS driver_name,
       v.veh_transporter_id::text AS veh_transporter_id
FROM public.vehicle_master v
LEFT JOIN public.transporter_master t ON t.trn_id = v.veh_transporter_id
LEFT JOIN public.employee_master dr ON dr.emp_id = v.veh_driver_id
                                   AND dr.emp_is_active = true
                                   AND dr.emp_is_deleted = false
                                   AND upper(btrim(COALESCE(dr.emp_status, ''))) <> 'RESIGNED'
WHERE v.veh_is_active = true AND v.veh_is_deleted = false
  AND (v.veh_company_id IS NULL OR v.veh_company_id = iveh_company_id::uuid)
ORDER BY v.veh_vehicle_no$seed$, NULL)
    ,(57, 'DC PURPOSES'              , 'Delivery challan purposes enabled for the company (public.companys.comp_dc_purposes, plan-qt-sales 4). Param icomp_id.', 'purpose_name'        , 'Ascending', 10, false, 0   , 'Desktop', 'purpose_name'      , 'system', $seed$SELECT p AS purpose, initcap(replace(p, '_', ' ')) AS purpose_name
FROM public.companys c, unnest(c.comp_dc_purposes) AS p
WHERE c.comp_id = icomp_id::uuid
ORDER BY purpose_name$seed$, NULL)
    ,(58, 'CUSTOMERS BY BEAT'        , 'Dropdown 39 with an optional beat filter for the sale bill: picking a Beat narrows the Customer list to that area. Param icus_area_id - ALWAYS sent, '''' = every beat. Compared as text, never cast (the runner binds the token, an unsent or empty token cast to uuid would 400).', 'cus_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'cus_name'          , 'system', $seed$SELECT
	cus_id,
	cus_name
FROM sales.customers
WHERE cus_is_active = true AND cus_is_deleted = false
  AND ('icus_area_id' = '' OR cus_area_id::text = 'icus_area_id')
ORDER BY cus_name$seed$, NULL)
    ,(59, 'VOUCHER PARTIES'          , 'Voucher Register party field: party ledgers (Sundry Debtors/Creditors) legal on the type''s party side. Same rule as grid 119 POPUP - VOUCHER LEDGERS (share/grids/voucher_ledger_picker.sql). Params ALWAYS sent: icompany_id, itype_code, iside.', 'led_name'            , 'asc'      , 10, true , 0   , 'Desktop', 'led_name'          , 'system', $seed$SELECT l.led_id,
       l.led_name,
       g.acc_group_name AS group_name
  FROM accounts.acc_ledger_master l
  JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
 WHERE (l.led_company_id IS NULL OR l.led_company_id::text = 'icompany_id')
   AND l.led_is_deleted = false
   AND l.led_is_active = true
   AND EXISTS (SELECT 1 FROM accounts.acc_voucher_types t
                WHERE t.vchr_type_code = 'itype_code' AND t.vchr_in_register = true)
   AND l.led_group_id IN (
        WITH RECURSIVE vt AS (
            SELECT CASE WHEN 'iside' = 'CR' THEN t.vchr_cr_groups ELSE t.vchr_dr_groups END AS grp
              FROM accounts.acc_voucher_types t
             WHERE t.vchr_type_code = 'itype_code' AND t.vchr_in_register = true),
        allowed AS (
            SELECT x.acc_group_id FROM accounts.acc_group_master x, vt
             WHERE cardinality(vt.grp) = 0 OR x.acc_group_id = ANY (vt.grp)
            UNION
            SELECT x.acc_group_id FROM accounts.acc_group_master x
              JOIN allowed a ON x.acc_group_parent_id = a.acc_group_id)
        SELECT acc_group_id FROM allowed)
   AND l.led_id NOT IN (
        WITH RECURSIVE tl AS (
            SELECT t.tnd_ledger_id AS led_id
              FROM accounts.acc_tender_master t
              JOIN accounts.acc_tender_types y ON y.ttm_type_id = t.tnd_type_id
             WHERE t.tnd_company_id::text = 'icompany_id' AND t.tnd_is_deleted = false
               AND y.ttm_is_cash = false AND t.tnd_ledger_id IS NOT NULL
            UNION
            SELECT t.tnd_settlement_ledger_id
              FROM accounts.acc_tender_master t
              JOIN accounts.acc_tender_types y ON y.ttm_type_id = t.tnd_type_id
             WHERE t.tnd_company_id::text = 'icompany_id' AND t.tnd_is_deleted = false
               AND y.ttm_is_cash = false AND t.tnd_settlement_ledger_id IS NOT NULL),
        anc AS (
            SELECT tl.led_id, x.acc_group_parent_id, lower(x.acc_group_name) AS n, 0 AS d
              FROM tl
              JOIN accounts.acc_ledger_master m ON m.led_id = tl.led_id
              JOIN accounts.acc_group_master x ON x.acc_group_id = m.led_group_id
            UNION ALL
            SELECT anc.led_id, p.acc_group_parent_id, lower(p.acc_group_name), anc.d + 1
              FROM anc JOIN accounts.acc_group_master p ON p.acc_group_id = anc.acc_group_parent_id
             WHERE anc.d < 24)
        SELECT led_id FROM tl
         WHERE led_id NOT IN (SELECT led_id FROM anc
                               WHERE n IN ('cash-in-hand', 'bank accounts', 'bank od a/c'))
        UNION
        SELECT m.led_id FROM accounts.acc_ledger_master m
         WHERE (m.led_company_id IS NULL OR m.led_company_id::text = 'icompany_id')
           AND m.led_is_deleted = false
           AND accounts.fn_is_cheques_in_hand_ledger(m.led_id))
   AND EXISTS (
                WITH RECURSIVE up AS (
                    SELECT x.acc_group_id, x.acc_group_parent_id, lower(x.acc_group_name) AS n, 0 AS d
                      FROM accounts.acc_group_master x WHERE x.acc_group_id = l.led_group_id
                    UNION ALL
                    SELECT p.acc_group_id, p.acc_group_parent_id, lower(p.acc_group_name), up.d + 1
                      FROM up JOIN accounts.acc_group_master p ON p.acc_group_id = up.acc_group_parent_id
                     WHERE up.d < 24)
                SELECT 1 FROM up WHERE up.n IN ('sundry debtors', 'sundry creditors'))
 ORDER BY l.led_name$seed$, NULL)
    ,(60, 'PAYMENT PAYEES'            , 'Party ledgers only (group profile Party, or led_ledger_type PARTY) for the Payment payee, menu 100. Shared (NULL company) plus this company. Param icompany_id, always sent.', 'led_name'            , 'desc'     , 12, true , 0   , 'Desktop', 'led_name'          , 'system', $seed$SELECT l.led_id,
       l.led_name,
       g.acc_group_name AS group_name,
       l.led_short
  FROM accounts.acc_ledger_master l
  JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
 WHERE (l.led_company_id IS NULL OR l.led_company_id::text = 'icompany_id')
   AND l.led_is_deleted = false
   AND l.led_is_active = true
   AND (g.acc_ledger_profile = 'Party' OR l.led_ledger_type = 'PARTY')
 ORDER BY l.led_name$seed$, NULL)
    ,(61, 'BRANCHES BY COMPANY'      , 'Branches of one company (GST Credentials, menu 270). Param ibr_comp_id - ALWAYS sent, '''' = every company. Compared as text, never cast.', 'br_name'             , 'asc'      , 10, false, 0   , 'Desktop', 'br_name'           , 'system', $seed$SELECT
	br_id,
	br_name,
	br_gstin_no
FROM public.branch_master
WHERE br_is_deleted = false AND br_is_active = true
  AND ('ibr_comp_id' = '' OR br_comp_id::text = 'ibr_comp_id')
ORDER BY br_name$seed$, NULL)
    ,(62, 'GST PROVIDERS'            , 'GST providers (GST Credentials, menu 270). Not deleted; inactive ones listed too, a credential may be set up before the provider goes live.', 'gpv_code'            , 'asc'      , 10, false, 0   , 'Desktop', 'gpv_name'          , 'system', $seed$SELECT
	gpv_id,
	gpv_code,
	gpv_name
FROM public.gst_provider
WHERE gpv_is_deleted = false
ORDER BY gpv_is_active DESC, gpv_code$seed$, NULL)
    ,(63, 'STAFF ADVANCE LEDGERS'     , 'Staff advance ledgers for the Employee master (notes 95): live ledgers in Loans & Advances (Asset) or any sub-group of it - the rule /employee-masters/create applies to empLoanLedgerId. Shared (NULL company) plus this company. Param icompany_id, always sent.', 'led_name'            , 'desc'     , 12, true , 0   , 'Desktop', 'led_name'          , 'system', $seed$SELECT l.led_id,
       l.led_name,
       g.acc_group_name AS group_name,
       l.led_short
  FROM accounts.acc_ledger_master l
  JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
 WHERE (l.led_company_id IS NULL OR l.led_company_id::text = 'icompany_id')
   AND l.led_is_deleted = false
   AND l.led_is_active = true
   AND EXISTS (WITH RECURSIVE up(id, parent_id, d) AS (
                    SELECT x.acc_group_id, x.acc_group_parent_id, 0
                      FROM accounts.acc_group_master x WHERE x.acc_group_id = l.led_group_id
                    UNION ALL
                    SELECT p.acc_group_id, p.acc_group_parent_id, up.d + 1
                      FROM up JOIN accounts.acc_group_master p ON p.acc_group_id = up.parent_id
                     WHERE up.d < 24)
                SELECT 1
                  FROM up JOIN accounts.acc_group_master r ON r.acc_group_id = up.id
                 WHERE r.acc_group_name = 'Loans & Advances (Asset)'
                   AND r.acc_group_company_id IS NULL)
 ORDER BY l.led_name$seed$, NULL)
    ,(64, 'TILL DEVICES'              , 'Desktop / Mobile devices a till counter may be linked to (never Web, plan-till-counter-claim 7.1): active, not blocked, last seen in this branch (or never), and not linked to ANOTHER counter (ux_tcn_device). Params ibranch_id, icounter_id ('''' for a new counter).', 'dev_device_name'     , 'Ascending', 10, true , 0   , 'Desktop', 'dev_device_name'   , 'system', $seed$SELECT d.dev_id, d.dev_device_name, d.dev_device_type, COALESCE(d.dev_platform, '') AS dev_platform,
       COALESCE(d.dev_last_ip, '') AS dev_last_ip
  FROM fixed.device_master d
 WHERE d.dev_is_deleted = false AND d.dev_is_active = true AND d.dev_is_blocked = false
   AND lower(d.dev_device_type) <> 'web'
   AND (d.dev_branch_id IS NULL OR d.dev_branch_id::text = 'ibranch_id')
   AND NOT EXISTS (SELECT 1 FROM accounts.till_counter c
                    WHERE c.tcn_device_id = d.dev_id AND c.tcn_is_deleted = false
                      AND c.tcn_id::text <> 'icounter_id')
 ORDER BY d.dev_device_name$seed$, NULL)
    ,(65, 'CASH LEDGERS'              , 'CASH-type ledgers (led_ledger_type = CASH) of the company plus shared ones — a till safe''s ledger. Param icompany_id.', 'led_name'            , 'desc'     , 10, true , 0   , 'Desktop', 'led_name'          , 'system', $seed$SELECT l.led_id, l.led_name, g.acc_group_name AS group_name, COALESCE(l.led_short, '') AS led_short
  FROM accounts.acc_ledger_master l
  JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
 WHERE l.led_is_deleted = false AND l.led_is_active = true AND l.led_ledger_type = 'CASH'
   AND (l.led_company_id IS NULL OR l.led_company_id::text = 'icompany_id')
 ORDER BY l.led_name$seed$, NULL)
    ,(66, 'TILL REASON LEDGERS'       , 'EXPENSE and INCOME ledgers of the company plus shared ones — a till reason''s default ledger (EXPENSE / PAID_IN reasons). Param icompany_id.', 'led_name'            , 'desc'     , 10, true , 0   , 'Desktop', 'led_name'          , 'system', $seed$SELECT l.led_id, l.led_name, g.acc_group_name AS group_name, l.led_ledger_type
  FROM accounts.acc_ledger_master l
  JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
 WHERE l.led_is_deleted = false AND l.led_is_active = true AND l.led_ledger_type IN ('EXPENSE', 'INCOME')
   AND (l.led_company_id IS NULL OR l.led_company_id::text = 'icompany_id')
 ORDER BY l.led_name$seed$, NULL)
    ,(67, 'TILL SAFES'                , 'Active safes of one branch, for a counter''s ''Drops go to''. Params icompany_id, ibranch_id.', 'safe_name'           , 'desc'     , 10, true , 0   , 'Desktop', 'safe_name'         , 'system', $seed$SELECT s.tsf_id, s.tsf_code || ' · ' || s.tsf_name AS safe_name,
       CASE WHEN s.tsf_is_default THEN 'default' ELSE '' END AS safe_default
  FROM accounts.till_safe s
 WHERE s.tsf_is_deleted = false AND s.tsf_is_active = true
   AND s.tsf_company_id::text = 'icompany_id' AND s.tsf_branch_id::text = 'ibranch_id'
 ORDER BY s.tsf_code$seed$, NULL)
    ,(68, 'TILL APPROVER USERS'       , 'Active users of a company (and users with no company) — Add approver in Till Approval Setup (menu 276). Param icompany_id.', 'usr_name'            , 'desc'     , 10, true , 0   , 'Desktop', 'usr_name'          , 'system', $seed$SELECT u.usr_id, COALESCE(NULLIF(u.usr_full_name, ''), NULLIF(u.usr_display_name, ''), u.usr_login_name) AS usr_name,
       u.usr_login_name, COALESCE(u.usr_type, '') AS usr_type
  FROM public.user_master u
 WHERE u.usr_is_active = true AND COALESCE(u.usr_is_deleted, false) = false
   AND (u.usr_company_id IS NULL OR u.usr_company_id::text = 'icompany_id')
 ORDER BY 2$seed$, NULL)
    ,(69, 'INCOME LEDGERS'            , 'Income ledgers (notes 99 §5): live ledgers under an Income group at any level - the rule /tender-settlement/resolve INCOME applies to incomeLedgerId. Shared (NULL company) plus this company. Param icompany_id, always sent.', 'led_name'            , 'Ascending', 12, true , 0   , 'Desktop', 'led_name'          , 'system', $seed$SELECT l.led_id,
       l.led_name,
       g.acc_group_name AS group_name,
       l.led_short
  FROM accounts.acc_ledger_master l
  JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
 WHERE (l.led_company_id IS NULL OR l.led_company_id::text = 'icompany_id')
   AND l.led_is_deleted = false
   AND l.led_is_active = true
   AND EXISTS (WITH RECURSIVE up(id, parent_id, d) AS (
                    SELECT x.acc_group_id, x.acc_group_parent_id, 0
                      FROM accounts.acc_group_master x WHERE x.acc_group_id = l.led_group_id
                    UNION ALL
                    SELECT p.acc_group_id, p.acc_group_parent_id, up.d + 1
                      FROM up JOIN accounts.acc_group_master p ON p.acc_group_id = up.parent_id
                     WHERE up.d < 24)
                SELECT 1
                  FROM up JOIN accounts.acc_group_master r ON r.acc_group_id = up.id
                 WHERE r.acc_group_nature = 'Income')
 ORDER BY l.led_name$seed$, NULL)
    ,(70, 'ITEM SIZES'                , 'Textile sizes for an inward line (notes 147): live and active, this company''s and the shared ones, by sort then name. Param icompany_id, always sent.', NULL                  , 'Ascending', 12, true , 0   , 'Desktop', 'isz_name'          , 'system', $seed$SELECT isz_id,
       isz_name,
       COALESCE(isz_code, '') AS isz_code,
       COALESCE(isz_size_set, '') AS isz_size_set
  FROM inventory.item_size_master
 WHERE isz_is_deleted = false
   AND isz_is_active = true
   AND (isz_company_id IS NULL OR isz_company_id::text = 'icompany_id')
 ORDER BY isz_sort, isz_name$seed$, NULL)
    ,(71, 'ITEM COLOURS'              , 'Textile colours for an inward line (notes 147): live and active, this company''s and the shared ones, by sort then name. Param icompany_id, always sent.', NULL                  , 'Ascending', 12, true , 0   , 'Desktop', 'icl_name'          , 'system', $seed$SELECT icl_id,
       icl_name,
       COALESCE(icl_code, '') AS icl_code
  FROM inventory.item_colour_master
 WHERE icl_is_deleted = false
   AND icl_is_active = true
   AND (icl_company_id IS NULL OR icl_company_id::text = 'icompany_id')
 ORDER BY icl_sort, icl_name$seed$, NULL)
    ,(72, 'EMPLOYEES BY DESIGNATION', 'Crew pickers (GRN Supervisor / Loadmen, transfer Loading / Unloading, shortage receipt, payees). Params iemp_branch_id and iemp_role - ALWAYS sent, compared as text. iemp_role matches the designation code or name (LOADMAN / DRIVER / SUPERVISOR); '''' = everyone. Lists the branch''s employees and the branch-less employees of the branch''s company; Resigned employees are left out. While no one (not Resigned) holds that designation the list falls back to every such employee (a new company is never stuck with an empty picker) - unless iemp_strict = ''Y'' (GRN Supervisor): then only the designation.', 'emp_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'emp_name'          , 'system', $seed$SELECT
	e.emp_id,
	e.emp_code,
	e.emp_name,
	d.ed_name AS emp_designation
FROM public.employee_master e
LEFT JOIN public.employee_designations d ON d.ed_id = e.emp_designation_id AND d.ed_is_deleted = false
WHERE e.emp_is_active = true AND e.emp_is_deleted = false
  AND upper(btrim(COALESCE(e.emp_status, ''))) <> 'RESIGNED'
  AND (e.emp_branch_id::text = 'iemp_branch_id'
       OR (e.emp_branch_id IS NULL
           AND e.emp_company_id = (SELECT b.br_comp_id FROM public.branch_master b WHERE b.br_id::text = 'iemp_branch_id')))
  AND ('iemp_role' = ''
       OR upper(d.ed_code) = upper('iemp_role')
       OR upper(d.ed_name) = upper('iemp_role')
       OR ('iemp_strict' <> 'Y' AND NOT EXISTS (
            SELECT 1
            FROM public.employee_master e2
            JOIN public.employee_designations d2 ON d2.ed_id = e2.emp_designation_id AND d2.ed_is_deleted = false
            WHERE e2.emp_is_active = true AND e2.emp_is_deleted = false
              AND upper(btrim(COALESCE(e2.emp_status, ''))) <> 'RESIGNED'
              AND (e2.emp_branch_id::text = 'iemp_branch_id'
                   OR (e2.emp_branch_id IS NULL
                       AND e2.emp_company_id = (SELECT b2.br_comp_id FROM public.branch_master b2 WHERE b2.br_id::text = 'iemp_branch_id')))
              AND (upper(d2.ed_code) = upper('iemp_role') OR upper(d2.ed_name) = upper('iemp_role')))))
ORDER BY e.emp_name$seed$, NULL)
    ,(73, 'PO TERMS'                  , 'Purchase order terms (purchase.pur_terms): live and active, this company''s and the shared ones, by sort then name. pte_terms_text (hidden) fills the PO terms box. Param icompany_id, always sent.', NULL                  , 'Ascending', 12, true , 0   , 'Desktop', 'pte_name'          , 'system', $seed$SELECT pte_id,
       pte_name,
       pte_code,
       pte_terms_text
  FROM purchase.pur_terms
 WHERE pte_is_deleted = false
   AND pte_is_active = true
   AND (pte_company_id IS NULL OR pte_company_id::text = 'icompany_id')
 ORDER BY pte_sort, pte_name$seed$, NULL)
    ,(74, 'PURCHASE AGENTS'           , 'Purchase agents / brokers (purchase.pur_agent): live and active, this company''s and the shared ones, by name. Param icompany_id, always sent.', 'pag_name'            , 'asc'      , 10, false, 0   , 'Desktop', 'pag_name'          , 'system', $seed$SELECT pag_id,
       pag_code,
       pag_name
  FROM purchase.pur_agent
 WHERE pag_is_deleted = false
   AND pag_is_active = true
   AND (pag_company_id IS NULL OR pag_company_id::text = 'icompany_id')
 ORDER BY pag_name$seed$, NULL)
    ,(75, 'QTY PRICE - SELLING LEVELS', 'Qty-wise Prices (menu 244) Price level picker: the active selling levels 1-4 of fixed.price_levels (plan C6 / D19). Same keys as 34 PRICE LEVELS (ipl_id, ipl_name); 34 stays the list every other screen reads.', 'ipl_id'              , 'asc'      , 10, false, 0   , 'Desktop', 'ipl_name'          , 'system', $seed$SELECT price_lvl_id AS ipl_id,
       price_lvl_name AS ipl_name
  FROM fixed.price_levels
 WHERE price_lvl_is_active = true
   AND "price_lvl_isDeleted" = false
   AND price_lvl_id BETWEEN 1 AND 4
 ORDER BY price_lvl_id$seed$, NULL)
    ,(76, 'VEHICLE DRIVERS', 'Vehicle Master (menu 125) Driver picker: this company''s active, not Resigned employees whose designation code or name is DRIVER (everyone while nobody holds it), with their mobile. Param idrv_company_id, always sent.', 'emp_name'            , 'asc'      , 10, true , 0   , 'Desktop', 'emp_name'          , 'system', $seed$SELECT e.emp_id, e.emp_code, e.emp_name, e.emp_mobile1, b.br_name AS emp_branch
  FROM public.employee_master e
  LEFT JOIN public.branch_master b ON b.br_id = e.emp_branch_id
  LEFT JOIN public.employee_designations d ON d.ed_id = e.emp_designation_id AND d.ed_is_deleted = false
 WHERE e.emp_is_active = true AND e.emp_is_deleted = false
   AND upper(btrim(COALESCE(e.emp_status, ''))) <> 'RESIGNED'
   AND e.emp_company_id::text = 'idrv_company_id'
   AND (upper(d.ed_code) = 'DRIVER' OR upper(d.ed_name) = 'DRIVER'
        OR NOT EXISTS (SELECT 1 FROM public.employee_master e2
                         JOIN public.employee_designations d2 ON d2.ed_id = e2.emp_designation_id AND d2.ed_is_deleted = false
                        WHERE e2.emp_is_active = true AND e2.emp_is_deleted = false
                          AND upper(btrim(COALESCE(e2.emp_status, ''))) <> 'RESIGNED'
                          AND e2.emp_company_id::text = 'idrv_company_id'
                          AND (upper(d2.ed_code) = 'DRIVER' OR upper(d2.ed_name) = 'DRIVER')))
 ORDER BY e.emp_name$seed$, NULL)
    ,(77, 'ITEMS BY COMPANY', 'Item Ledger (menu 301) Item picker: one row per item, not deleted (inactive ones included), this company''s or shared (item_company_id NULL), as the item-ledger routes accept them; by name. Searches code, name, barcode and SKU. Param icompany_id, always sent; compared as text, never cast.', 'item_name_en'        , 'asc'      , 12, true , 0   , 'Desktop', 'item_name_en'      , 'system', $seed$SELECT item_id,
       COALESCE(item_code, '') AS item_code,
       item_name_en,
       COALESCE(item_default_barcode, '') AS item_default_barcode,
       COALESCE(item_sku, '') AS item_sku
  FROM inventory.item_master
 WHERE item_is_deleted = false
   AND (item_company_id IS NULL OR item_company_id::text = 'icompany_id')
 ORDER BY item_name_en$seed$, NULL)
    ,(78, 'SALE RETURN REASONS', 'Sale Return (menu 13) Reason picker: active SALE_RETURN reasons, shared (company NULL) and this company''s; a company row with a shared row''s code hides the shared one. Gives the default line Condition and whether after-tax charges go back (D12). Param icompany_id, always sent; compared as text, never cast.', 'srm_name'            , 'asc'      , 10, true , 0   , 'Desktop', 'srm_name'          , 'system', $seed$SELECT r.srm_id, r.srm_name, r.srm_code,
       COALESCE(r.srm_default_condition, '') AS srm_default_condition,
       COALESCE(r.srm_refund_charges, false) AS srm_refund_charges
  FROM stock.stock_reason_master r
 WHERE r.srm_is_active = true
   AND r.srm_is_deleted = false
   AND r.srm_allowed_txn_types && ARRAY['SALE_RETURN']
   AND (r.srm_company_id IS NULL OR r.srm_company_id::text = 'icompany_id')
   AND NOT (r.srm_company_id IS NULL
            AND EXISTS (SELECT 1 FROM stock.stock_reason_master c
                         WHERE c.srm_company_id::text = 'icompany_id'
                           AND c.srm_code = r.srm_code
                           AND c.srm_is_deleted = false))
 ORDER BY r.srm_sort_order, r.srm_name$seed$, NULL)
    ,(79, 'DC RETURN REASONS', 'Challan Return (menu 251) Reason picker: active DC_RETURN reasons, shared (company NULL) and this company''s; a company row with a shared row''s code hides the shared one. Gives the default line Condition and whether the reason needs remarks. Param icompany_id, always sent; compared as text, never cast.', 'srm_name'            , 'asc'      , 10, true , 0   , 'Desktop', 'srm_name'          , 'system', $seed$SELECT r.srm_id, r.srm_name, r.srm_code,
       COALESCE(r.srm_default_condition, '') AS srm_default_condition,
       r.srm_require_remarks
  FROM stock.stock_reason_master r
 WHERE r.srm_is_active = true
   AND r.srm_is_deleted = false
   AND r.srm_allowed_txn_types && ARRAY['DC_RETURN']
   AND (r.srm_company_id IS NULL OR r.srm_company_id::text = 'icompany_id')
   AND NOT (r.srm_company_id IS NULL
            AND EXISTS (SELECT 1 FROM stock.stock_reason_master c
                         WHERE c.srm_company_id::text = 'icompany_id'
                           AND c.srm_code = r.srm_code
                           AND c.srm_is_deleted = false))
 ORDER BY r.srm_sort_order, r.srm_name$seed$, NULL)
    ,(80, 'BRANCHES - THIS COMPANY', 'Change Selling Price (menu 30) Filter popup: the Branch head office picks to work on another branch (plan C7). Live, active branches of this company, by name. Param icompany_id, always sent; compared as text, never cast.', 'br_name'             , 'asc'      , 10, true , 0   , 'Desktop', 'br_name'           , 'system', $seed$SELECT br_id, br_name, COALESCE(br_short, '') AS br_short
  FROM public.branch_master
 WHERE br_is_deleted = false
   AND br_is_active = true
   AND br_comp_id::text = 'icompany_id'
 ORDER BY br_name$seed$, NULL)
    ,(81, 'STICKER DESIGNS', 'Sticker designs: live, active templates with a published revision of the label purposes ITEM_LABEL / PACK_LABEL / SHELF_LABEL, shipped or this company''s, with their label size. Item card Sticker design (ippo_code ''''), Sticker Printing Design filter and F7 (ippo_code = the list''s purpose). Params icompany_id, ippo_code, always sent; compared as text, never cast.', 'ptl_name'           , 'asc'      , 10, true , 0   , 'Desktop', 'ptl_name'         , 'system', $seed$SELECT t.ptl_id,
       t.ptl_name,
       COALESCE(trim_scale(v.ptv_label_width_mm)::text || ' × ' || trim_scale(v.ptv_label_height_mm)::text
                || ' mm · ' || v.ptv_label_across::text || ' across', '') AS label_size,
       p.ppo_code,
       v.ptv_label_width_mm,
       v.ptv_label_height_mm,
       v.ptv_label_across
  FROM public.print_template t
  JOIN public.print_purpose p ON p.ppo_id = t.ptl_purpose_id
  JOIN public.print_template_version v ON v.ptv_id = t.ptl_published_rev_id
 WHERE t.ptl_is_deleted = false
   AND t.ptl_is_active = true
   AND p.ppo_is_deleted = false
   AND p.ppo_code IN ('ITEM_LABEL', 'PACK_LABEL', 'SHELF_LABEL')
   AND v.ptv_status = 'PUBLISHED'
   AND v.ptv_is_deleted = false
   AND (t.ptl_company_id IS NULL OR t.ptl_company_id::text = 'icompany_id')
   AND (p.ppo_company_id IS NULL OR p.ppo_company_id::text = 'icompany_id')
   AND ('ippo_code' = '' OR p.ppo_code = 'ippo_code')
 ORDER BY p.ppo_sort_order, t.ptl_name$seed$, NULL)
    ,(82, 'DEVICES - THIS BRANCH', 'Sticker Printing Printed jobs Counter filter: live, active devices (counters) of this branch, and the counters with no branch of their own (or another one) that printed sticker jobs at this branch, by name. Param ibranch_id, always sent; compared as text, never cast.', 'dev_device_name'    , 'asc'      , 10, true , 0   , 'Desktop', 'dev_device_name'  , 'system', $seed$SELECT d.dev_id,
       COALESCE(d.dev_code, '') AS dev_code,
       COALESCE(d.dev_device_name, '') AS dev_device_name
  FROM fixed.device_master d
 WHERE d.dev_is_deleted = false
   AND d.dev_is_active = true
   AND (d.dev_branch_id::text = 'ibranch_id'
        OR EXISTS (SELECT 1
                     FROM inventory.label_job j
                    WHERE j.lbj_device_id = d.dev_id
                      AND j.lbj_branch_id::text = 'ibranch_id'))
 ORDER BY d.dev_device_name, d.dev_code$seed$, NULL)
    ,(83, 'USERS - THIS COMPANY', 'Sticker Printing Printed jobs User filter: live, active users of this company and the users with no company (all-company logins, as dropdown 68), by login. Param icompany_id, always sent; compared as text, never cast.', 'usr_login_name'     , 'asc'      , 10, true , 0   , 'Desktop', 'usr_login_name'   , 'system', $seed$SELECT u.usr_id,
       u.usr_login_name,
       COALESCE(u.usr_full_name, '') AS usr_full_name
  FROM public.user_master u
 WHERE u.usr_is_deleted = false
   AND u.usr_is_active = true
   AND (u.usr_company_id IS NULL OR u.usr_company_id::text = 'icompany_id')
 ORDER BY u.usr_login_name$seed$, NULL)
    ,(84, 'ITEMS - RECIPE INPUTS', 'Item card Made from tab (menu 29) Input item picker, and Change Selling Price (menu 30) Filter Made from: live, active, non-service items of this company or shared (company NULL), without the "No stock of its own" items and the hampers (a live recipe that is not a pack; a pack may go into a hamper, Q10); code, name, base unit, SALEABLE on-hand stock at this branch (all godowns, base unit), barcode searched but hidden. Params icompany_id, ibranch_id, always sent; compared as text, never cast.', 'item_name_en'       , 'asc'      , 12, true , 0   , 'Desktop', 'item_name_en'     , 'system', $seed$SELECT i.item_id,
       COALESCE(i.item_code, '') AS item_code,
       i.item_name_en,
       COALESCE(u.unit_name, '') AS unit_name,
       COALESCE(s.stock_qty, 0) AS stock_qty,
       COALESCE(i.item_default_barcode, '') AS item_default_barcode
  FROM inventory.item_master i
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN (SELECT b.sbl_item_id, SUM(b.sbl_on_hand_qty) AS stock_qty
               FROM stock.stock_balance b
              WHERE b.sbl_is_deleted = false
                AND b.sbl_bucket = 'SALEABLE'
                AND b.sbl_company_id::text = 'icompany_id'
                AND b.sbl_branch_id::text = 'ibranch_id'
              GROUP BY b.sbl_item_id) s ON s.sbl_item_id = i.item_id
 WHERE i.item_is_deleted = false
   AND i.item_is_active = true
   AND i.item_is_service = false
   AND (i.item_company_id IS NULL OR i.item_company_id::text = 'icompany_id')
   AND i.item_stock_policy <> 'NO_STOCK'
   AND (i.item_is_pack_of_input = true
        OR NOT EXISTS (SELECT 1
                         FROM inventory.item_recipe_input r
                        WHERE r.iri_item_id = i.item_id
                          AND r.iri_is_deleted = false
                          AND r.iri_is_active = true))
 ORDER BY i.item_name_en$seed$, NULL)
    ,(85, 'ITEMS - SCRAP', 'Stock Conversion (menu 43) Scrap item picker, and App Settings inventory.empty_bag_item (N4): live, active items ticked Scrap of this company or shared (company NULL); code, name, base unit, Scrap rate (w/o GST per base unit, 0 when none), Scrap of; barcode searched but hidden; item_scrap_of_item_id hidden. Param icompany_id, always sent; compared as text, never cast.', 'item_name_en'       , 'asc'      , 12, true , 0   , 'Desktop', 'item_name_en'     , 'system', $seed$SELECT i.item_id,
       COALESCE(i.item_code, '') AS item_code,
       i.item_name_en,
       COALESCE(u.unit_name, '') AS unit_name,
       COALESCE(i.item_scrap_rate, 0) AS scrap_rate,
       COALESCE(so.item_name_en, '') AS scrap_of_name,
       COALESCE(i.item_default_barcode, '') AS item_default_barcode,
       i.item_scrap_of_item_id
  FROM inventory.item_master i
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN inventory.item_master so ON so.item_id = i.item_scrap_of_item_id
 WHERE i.item_is_deleted = false
   AND i.item_is_active = true
   AND i.item_is_scrap = true
   AND (i.item_company_id IS NULL OR i.item_company_id::text = 'icompany_id')
 ORDER BY i.item_name_en$seed$, NULL)
    ,(86, 'ITEMS - MADE FROM', 'Stock Conversion (menu 43) Item made picker: live, active, non-service items of this company or shared that have a live Made from, "No stock of its own" left out; code, name, base unit, Made from (the one input''s name, or "6 inputs"), A pack, SALEABLE on-hand stock at this branch (all godowns, base unit); barcode searched but hidden. Params icompany_id, ibranch_id, always sent; compared as text, never cast.', 'item_name_en'       , 'asc'      , 12, true , 0   , 'Desktop', 'item_name_en'     , 'system', $seed$SELECT i.item_id,
       COALESCE(i.item_code, '') AS item_code,
       i.item_name_en,
       COALESCE(u.unit_name, '') AS unit_name,
       CASE WHEN rc.line_count = 1 THEN COALESCE(f.item_name_en, '')
            ELSE rc.line_count || ' inputs' END AS inputs_text,
       CASE WHEN i.item_is_pack_of_input THEN 'Yes' ELSE '' END AS pack_text,
       COALESCE(s.stock_qty, 0) AS stock_qty,
       COALESCE(i.item_default_barcode, '') AS item_default_barcode
  FROM inventory.item_master i
  JOIN (SELECT r.iri_item_id, count(DISTINCT r.iri_line_no) AS line_count
          FROM inventory.item_recipe_input r
         WHERE r.iri_is_deleted = false
           AND r.iri_is_active = true
         GROUP BY r.iri_item_id) rc ON rc.iri_item_id = i.item_id
  LEFT JOIN LATERAL (SELECT m.item_name_en
                       FROM inventory.item_recipe_input r
                       JOIN inventory.item_master m ON m.item_id = r.iri_input_item_id
                      WHERE r.iri_item_id = i.item_id
                        AND r.iri_is_deleted = false
                        AND r.iri_is_active = true
                      ORDER BY r.iri_line_no, r.iri_choice_no
                      LIMIT 1) f ON true
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN (SELECT b.sbl_item_id, SUM(b.sbl_on_hand_qty) AS stock_qty
               FROM stock.stock_balance b
              WHERE b.sbl_is_deleted = false
                AND b.sbl_bucket = 'SALEABLE'
                AND b.sbl_company_id::text = 'icompany_id'
                AND b.sbl_branch_id::text = 'ibranch_id'
              GROUP BY b.sbl_item_id) s ON s.sbl_item_id = i.item_id
 WHERE i.item_is_deleted = false
   AND i.item_is_active = true
   AND i.item_is_service = false
   AND (i.item_company_id IS NULL OR i.item_company_id::text = 'icompany_id')
   AND i.item_stock_policy <> 'NO_STOCK'
 ORDER BY i.item_name_en$seed$, NULL)
    ,(87, 'ITEMS - USED AS INPUT', 'Stock Conversion (menu 43) Quick fill input picker: live, active items that a live Made from of a live item of this company names (first choice or an "or" row; "No stock of its own" made items not counted); code, name, base unit, Goes into ("3 items"), SALEABLE on-hand stock at this branch (all godowns, base unit); barcode searched but hidden. Params icompany_id, ibranch_id, always sent; compared as text, never cast.', 'item_name_en'       , 'asc'      , 12, true , 0   , 'Desktop', 'item_name_en'     , 'system', $seed$SELECT i.item_id,
       COALESCE(i.item_code, '') AS item_code,
       i.item_name_en,
       COALESCE(u.unit_name, '') AS unit_name,
       uc.made_count || CASE WHEN uc.made_count = 1 THEN ' item' ELSE ' items' END AS made_text,
       COALESCE(s.stock_qty, 0) AS stock_qty,
       COALESCE(i.item_default_barcode, '') AS item_default_barcode
  FROM inventory.item_master i
  JOIN (SELECT r.iri_input_item_id, count(DISTINCT r.iri_item_id) AS made_count
          FROM inventory.item_recipe_input r
          JOIN inventory.item_master m ON m.item_id = r.iri_item_id
         WHERE r.iri_is_deleted = false
           AND r.iri_is_active = true
           AND m.item_is_deleted = false
           AND m.item_is_active = true
           AND m.item_stock_policy <> 'NO_STOCK'
           AND (m.item_company_id IS NULL OR m.item_company_id::text = 'icompany_id')
         GROUP BY r.iri_input_item_id) uc ON uc.iri_input_item_id = i.item_id
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN (SELECT b.sbl_item_id, SUM(b.sbl_on_hand_qty) AS stock_qty
               FROM stock.stock_balance b
              WHERE b.sbl_is_deleted = false
                AND b.sbl_bucket = 'SALEABLE'
                AND b.sbl_company_id::text = 'icompany_id'
                AND b.sbl_branch_id::text = 'ibranch_id'
              GROUP BY b.sbl_item_id) s ON s.sbl_item_id = i.item_id
 WHERE i.item_is_deleted = false
   AND i.item_is_active = true
   AND (i.item_company_id IS NULL OR i.item_company_id::text = 'icompany_id')
 ORDER BY i.item_name_en$seed$, NULL)
    ,(88, 'SUPPLIERS - THIS COMPANY', 'Purchase Order (menu 23) and GRN (menu 196) Supplier picker (PO / GRN batch 2026-12-02, D4): dropdown 35 SUPPLIERS'' columns and order (active, not deleted, by name), but only this company''s suppliers and the shared ones (sup_company_id NULL). Dropdown 35 stays for the other purchase forms. Param icompany_id, always sent; compared as text, never cast.', 'sup_name'           , 'asc'      , 10, false, 0   , 'Desktop', 'sup_name'          , 'system', $seed$SELECT sup_id,
       sup_short,
       sup_name,
       sup_region_name
  FROM purchase.suppliers
 WHERE sup_is_active = true
   AND sup_is_deleted = false
   AND (sup_company_id IS NULL OR sup_company_id::text = 'icompany_id')
 ORDER BY sup_name$seed$, NULL)
    ,(89, 'CUSTOMERS - THIS COMPANY', 'Price List (menu 317, plan-price-list-2026-12-14 decision 20) Customer picker (F8 More filters, WhatsApp popup + Customer F2): this company''s customers and the shared ones (cus_company_id NULL), active, not deleted, by name, with area and price level. Dropdown 39 CUSTOMERS stays for the other forms. Param icompany_id, always sent; compared as text, never cast.', 'cus_name'           , 'asc'      , 10, true , 0   , 'Desktop', 'cus_name'          , 'system', $seed$SELECT c.cus_id,
       c.cus_name,
       COALESCE(a.arm_name, '') AS area,
       COALESCE(p.ipl_name, '') AS level,
       COALESCE(NULLIF(btrim(c.cus_whatsapp_no), ''), NULLIF(btrim(c.cus_phone1), ''), NULLIF(btrim(c.cus_phone2), ''), '') AS mobile
  FROM sales.customers c
  LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
  LEFT JOIN inventory.item_price_levels p ON p.ipl_id = c.cus_price_level_id
 WHERE c.cus_is_active = true
   AND c.cus_is_deleted = false
   AND (c.cus_company_id IS NULL OR c.cus_company_id::text = 'icompany_id')
 ORDER BY c.cus_name$seed$, NULL)
    ,(95, 'EMPLOYEES BY BILL ROLE'   , 'Sales Bill (menu 12) staff pickers, R3 (SBR-58): Salesman, Driver, Supervisor (single) and Loadman, Packed by (several). This company''s active, not Resigned employees of the branch or of no branch, whose designation code or name is irole (SALESMAN, LOADMAN, DRIVER, PACKER, SUPERVISOR); everyone while nobody holds that role, or when irole is ''''. Params icompany_id (required), ibranch_id ('''' or unsent = every branch), irole; compared as text, never cast.', 'emp_name'           , 'asc'      , 10, true , 0   , 'Desktop', 'emp_name'          , 'system', $seed$SELECT e.emp_id,
       e.emp_name,
       e.emp_code,
       COALESCE(d.ed_name, '') AS emp_designation,
       e.emp_mobile1
  FROM public.employee_master e
  LEFT JOIN public.employee_designations d ON d.ed_id = e.emp_designation_id AND d.ed_is_deleted = false
 WHERE e.emp_is_active = true
   AND e.emp_is_deleted = false
   AND upper(btrim(COALESCE(e.emp_status, ''))) <> 'RESIGNED'
   AND e.emp_company_id::text = 'icompany_id'
   AND ('ibranch_id' IN ('', 'ibranch' || '_id') OR e.emp_branch_id IS NULL OR e.emp_branch_id::text = 'ibranch_id')
   AND (NULLIF('irole'::text, '') IS NULL
        OR upper(d.ed_code) = upper('irole'::text)
        OR upper(d.ed_name) = upper('irole'::text)
        OR NOT EXISTS (SELECT 1
                         FROM public.employee_master e2
                         JOIN public.employee_designations d2 ON d2.ed_id = e2.emp_designation_id AND d2.ed_is_deleted = false
                        WHERE e2.emp_is_active = true
                          AND e2.emp_is_deleted = false
                          AND upper(btrim(COALESCE(e2.emp_status, ''))) <> 'RESIGNED'
                          AND e2.emp_company_id::text = 'icompany_id'
                          AND ('ibranch_id' IN ('', 'ibranch' || '_id') OR e2.emp_branch_id IS NULL OR e2.emp_branch_id::text = 'ibranch_id')
                          AND (upper(d2.ed_code) = upper('irole'::text) OR upper(d2.ed_name) = upper('irole'::text))))
 ORDER BY e.emp_name$seed$, NULL)
ON CONFLICT (dropdown_id) DO NOTHING;

-- Keep the identity sequence ahead of the seeded ids, so the next row created from
-- the UI does not collide with one of them.
SELECT setval(
    pg_get_serial_sequence('fixed.dropdown_details', 'dropdown_id'),
    (SELECT GREATEST(COALESCE(MAX(dropdown_id), 0), 1) FROM fixed.dropdown_details),
    true
);

COMMIT;
