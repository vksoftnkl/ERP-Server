-- Seed: fixed.grid_details -- the configured list/report grids and the SQL behind them (227 rows).
--
-- 116 MAIN LIST - DELIVERY CHALLANS as migration 20261118100000_dc_dc_return leaves it: days,
-- open_pkgs, open_kg, age_level and the tokens iamber_days / iold_days (an unsent one reads as
-- 7 / 30); company / branch compared as text. By (sdc_created_by) is the creator's name and the
-- fulfilment of a challan that is not POSTED reads '—' (fix of 2026-11-17). Grids 219-221 are
-- in DC_Grids_219_221.sql.
--
-- 2026-12-03: every grid of the reference database is carried (the till, purchase, transfer and
-- other lists made by migrations or through the API were missing), and 67, 126, 132 are written
-- as it holds them. A new database takes its grids from this file alone
-- (20261203130000_new_database_alignment).
--
-- 86 TXN MAIN LIST - BILLS as migration 20270101130000_gst_documents_p2 leaves it: print_purpose_code is
-- SALE_EINVOICE for a bill with a live e-invoice.
--
-- 62 MAIN LIST - COMPUTER USERS as migration 20261120110000_users_step6_show_deleted_disc_limit
-- leaves it: Show deleted through the token iusr_is_deleted (read as text; unsent = live
-- users) and Last Login as IST 12-hour text.
--
-- 223 MAIN LIST - STICKER JOBS (Sticker Printing, menu 32, Printed jobs) as migration
-- 20261126100000_sticker_printing_sp1 inserts it and 20261127100000_sticker_printing_sp2 leaves
-- it: tokens icompany_id, ibranch_id, ifrom_date, ito_date, idevice_id, iuser_id, iitem_text,
-- isrc_text (S-P2), every one always sent and compared as text; Printed at as IST 12-hour text;
-- Source = lbj_src_refno, Manual when none; newest first. Its 20 columns are in Grid_Columns.sql.
-- As 20261215233500_sticker_jobs_source_manual_filter leaves it (STK-C19, owner 16-12): the
-- Source box (isrc_text) matches the Source as shown, COALESCE(lbj_src_refno, 'Manual'), so
-- typing Manual lists the jobs printed by hand; a document number filters as before.
--
-- 224 POPUP - STICKER SOURCE DOCUMENTS (Sticker Printing, menu 32, Load from a document ·
-- Ctrl+O) as migration 20261127100000_sticker_printing_sp2 inserts it: posted Purchase Entries
-- and Shortage Receipts of the branch with their sticker counts per document + item + batch
-- (needed, printed, carried from a cancelled bill of the same GRN lines); tokens icompany_id,
-- ibranch_id, ifrom_date, ito_date, idoc_type, isupplier_id, idoc_text, ishow, isticker_only,
-- every one always sent and compared as text. As 20261127100100_sticker_sp2_fixes leaves it
-- (F2): printed and carried count only lines with lbjl_reprint_of_line_id IS NULL (a resend
-- of a failed reprint is a reprint). As 20261209100000_kit_p1_b2_to_pack_make_stickers leaves it
-- (kit phase 1 B2, S-P3): a third source, the POSTED Makes of the branch (type Stock Conversion,
-- idoc_type STOCK_CONVERSION), Labels = the made line's Stickers per item + lot made. As
-- 20261209110000_kit_p1_b2_fixes leaves it (review SHOULD-FIX 3, user 2026-12-09): a Make's line
-- with Stickers > 0 counts whether or not its item is ticked Sticker (isticker_only never filters a
-- Make), and counts as ticked in Lines. Its 13 columns are in Grid_Columns.sql.
--
-- 225 MAIN LIST - STOCK CONVERSION, 227 POPUP - ITEMS MADE FROM AN INPUT (Quick fill) and 228 POPUP - MADE
-- STOCK TO BREAK (Break batch picker) for Stock Conversion, menu 43, as migration
-- 20261130100000_kit_p1_b1_stock_conversion inserts them: tokens always sent and compared as text, never
-- cast; 225 icompany_id, ibranch_id, iacc_year, ifrom_date, ito_date, istatus, imode; 227 icompany_id,
-- iinput_item_id; 228 icompany_id, ibranch_id, igodown_id. 226 is kit phase 1 B2's To Pack grid (below). Their
-- 20 / 15 / 15 columns are in Grid_Columns.sql. 228 as 20261130100100_kit_p1_b1_fixes leaves it: the
-- per-lot stock is the CTE lot_stock (WITH lot_stock AS (...) SELECT ... FROM lot_stock b), because the
-- grid runner anchors a grid on the first top-level FROM of its main SELECT and refuses a FROM (SELECT ...).
--
-- 226 TO PACK - PACKS TO MAKE (To Pack, menu 42, and Stock Conversion menu 43's F7 Fill short packs) as migration
-- 20261209100000_kit_p1_b2_to_pack_make_stickers inserts it: the packs (items ticked A pack of its input) with their
-- shelf levels, short qty and suggestion, and their input's godown (Q18) and stock; tokens icompany_id, ibranch_id,
-- ishelf_godown_id, igroup_id, iinput_item_id, ishow_all, always sent, compared as text, never cast; sorted by the
-- hidden sort_key. Its 33 columns (12 shown) are in Grid_Columns.sql.
--
-- 229 POPUP - PO TIMELINE, 230 POPUP - PO RECEIVED AGAINST and 231 POPUP - ITEM SUPPLIER RATES (Purchase Order,
-- menu 23: History > Timeline / Received against, Last purchases F11) and 71 POPUP - ITEMS with the optional
-- tokens iunits_mode / iunit_side (setting inventory.item_list_units), as migration
-- 20261130100400_po_rework_p2a_seeds inserts / leaves them: tokens compared as text, never cast; 229 ipo_id,
-- iacc_year (a top-level UNION ALL, sorted by its hidden sort_key); 230 ipo_id, iacc_year; 231 icompany_id,
-- iitem_id, iuom_id, ibranch_id. Their 9 / 12 / 14 columns are in Grid_Columns.sql. The same migration
-- moves 199 POPUP - ITEM PURCHASE HISTORY (born in 20261104130000_purchase_entry_v2, which also makes its 19
-- columns; this row was not seeded before) to Landed / unit per the line's unit:
-- round(pii_landed_cost_wot x pii_to_base_factor, 6), the output name unchanged.
-- 231 and 199 as migration 20261201100000_po_rework_p3_grid_fixes leaves them (PO P3 review, 2026-12-01): 231's
-- last_rate and min_rate_12m to 6 places (landed_cost stays at 2, shown only); in both, a scheme billed as an amount
-- or per qty (pii_sch_pct 0, pii_sch_amt > 0) reads as the % it came to, round(pii_sch_amt / (pii_gross_amt -
-- pii_disc_amt) x 100, 4), under the same output name (231: pii_sch_pct inside bill_lines, shown as sch_pct).
--
-- 232 MAIN LIST - PENDING GRN LINES, 233 PENDING GRNS - SUPPLIERS and 234 PENDING GRNS - ITEM-WISE (Pending GRNs,
-- menu 310: Lines tab, Suppliers panel, Item-wise tab) as migration 20261202130000_grn_pending inserts them: one
-- WITH grn_lines / grn_open base (232 holds the master text, 233 / 234 carry it unchanged) lists each line of a
-- POSTED GRN of the branch that no POSTED bill names, with qty > 0; open_value = gri_value - posted returns' taxable
-- value + posted Shortage Receipts' value on its challan short (grniOpen of purchase-invoice.service.ts); a DRAFT
-- bill marks the line ON_DRAFT_BILL. Tokens icompany_id, ibranch_id, igodown_id, ifrom_date, ito_date,
-- iunknown_supplier_id, always sent, compared as text, never cast; sorted by the hidden row_rank (SUPPLIER NOT KNOWN
-- first). Their 31 / 8 / 13 columns are in Grid_Columns.sql.
--
-- 235 MAIN LIST - BUG LOG (Bug Log, menu 311) as migration 20261213200000_bug_capture inserts it. It
-- lists audit.bug_log rows of the company and rows with no company, open first, newest last-seen first
-- (row_rank). Tokens icompany_id, ibranch_id, ifrom_date, ito_date, ikind, istatus, isearch, every
-- one always sent and compared as text; times as IST 12-hour text. Its 26 columns are in
-- Grid_Columns.sql.
--
-- 236 AI ASK - RECENT QUESTIONS and 237 AI ASK - SAVED REPORTS (Ask NexERP, menu 315) as migration
-- 20261213400000_ai_report inserts them; run by the module's own routes (GET /ai-report/asks,
-- /ai-report/reports). 236 lists the login's own ASK / FOLLOW_UP rows of audit.ai_ask_log, newest
-- first (tokens icompany_id, iuser_id); 237 the company's live public.ai_saved_report rows by name
-- (token icompany_id). Tokens always sent and compared as text; times as IST 12-hour text, the hidden
-- sort keys as IST ISO text. Their 8 / 7 columns are in Grid_Columns.sql.
--
-- 238 PRICE LIST - SENT, 239 PRICE LIST - TEMPLATES and 240 PRICE LIST - WHATSAPP RECIPIENTS (Price List,
-- menu 317) as migration 20261214160000_price_list_report inserts them; run by the module's own routes
-- (GET /price-list/sent, /price-list/templates, /price-list/send/customers). 238 lists the company's
-- inventory.price_list_sent rows newest first (tokens icompany_id, ibranch_id, ifrom_date, ito_date,
-- icustomer_id, iway); 239 the company's live inventory.price_list_template rows by name (token icompany_id;
-- summary read from plt_choices; opens_with only on the newest flagged one); 240 the company's customers with
-- their WhatsApp number, language, STOP date and last list (tokens icompany_id, icustomer_id, igroup_id,
-- iarea_id). Tokens always sent, '' = no bound, compared as text; times as IST 12-hour text. Their 14 / 7 / 12
-- columns are in Grid_Columns.sql.
--
-- 74 MAIN LIST - FREIGHT CHARGES, 76 MAIN LIST - LOADING CHARGES and 82 POPUP - CHARGE MASTER as migration
-- 20261221100000_sales_bill_r3_charges leaves them (Sales Bill rework R3, addendum 2 D3 / D4): 74 one row per km band
-- with its Rs a kg (the old per-bag rows are not listed), 76 the kg ranges with loading / unloading Rs a bag,
-- both with "All companies" / "All branches" and the optional token icompany_id (76 also iilc_branch_id);
-- 82 the Add charge picker with Add / Less, How, Taxed, Default and the optional token iskip_roles
-- ('' or unsent = none left out), in display order then name. Their 7 / 8 / 7 columns are in Grid_Columns.sql.
--
-- 189 MAIN LIST - PURCHASE INVOICE as migrations 20261221140000_purchase_invoice_item_card_prices (plan
-- pi-item-card-prices-2026-12-21 rev 2 §4.3) and 20261221190000_purchase_invoice_list_gst_bill_label (its P4 review
-- S4) leave it: + pi_gst_bill, Yes only for a ticked GST bill of a regular supplier (pi_is_gst_bill, and
-- pi_supplier_gst_type not COMP... / UNREG..., as the server maps it), else No; its column 18 GST Bill is in
-- Grid_Columns.sql.
--
-- grid_sql is user-configurable SQL executed by the grid "run" endpoint through the
-- read-only pool, with p_* named tokens bound as parameters (bindGridParams). It is
-- dollar-quoted below ($seed$...$seed$) so quotes and newlines survive verbatim --
-- nothing in the data contains that tag.
--
-- Ids are explicit: fixed.grid_columns references grid_id, and the client requests a
-- grid by id. The setval at the bottom keeps the sequence ahead of them.
--
-- Idempotent: ON CONFLICT (grid_id) DO NOTHING -- an existing grid keeps its locally
-- edited SQL, sort column and description.
-- Regenerate with: npm run seed:export:ui-config
-- Run: psql "$DATABASE_URL" -f prisma/seed/Grid_Details.sql
--      or: npm run seed:run -- --only=Grid_Details.sql

BEGIN;

INSERT INTO fixed.grid_details
    (grid_id, grid_name, grid_description, grid_sort_column, grid_sort_order, grid_device_type, grid_status, grid_is_deleted, grid_created_by, grid_sql)
VALUES
     (1::bigint, 'item master'::text, 'item master'::text, '#'::text, 'Ascending'::text, 'web'::text, true::boolean, false::boolean, 'system'::text, $seed$SELECT
	item_id,
	item_code,
	item_name_en,
	item_name_ta
FROM inventory.item_master
where   item_is_deleted=wantdelete$seed$::text)
    ,(2  , 'state master', 'state master', 'State Name'      , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT
	stm_id,
	stm_name,
	stm_alias,
	stm_short,
	stm_order
FROM
	sales.state_master
WHERE
	stm_is_deleted = wantdelete
ORDER BY
	stm_name$seed$)
    ,(3  , 'Area master', 'area master', 'Area name'       , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT
	arm.arm_id,
	arm.arm_name,
	arm.arm_alias,
	arm.arm_short,
	arm.arm_city_id,
	ctm.ctm_name AS arm_city_name,
	arm.arm_sort,
	arm.arm_distance_km,
	arm.arm_collection_days
FROM
	sales.area_master arm
	LEFT JOIN sales.city_master ctm
		ON ctm.ctm_id = arm.arm_city_id
		AND ctm.ctm_is_deleted = false
WHERE
	arm.arm_is_deleted = false
ORDER BY
	arm.arm_name$seed$)
    ,(4  , 'unit master', 'unit master', 'Unit name'       , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT unit_name, unit_alias, unit_code, unit_description, unit_decimal_count, unit_weight, unit_loading, unit_unloading, unit_attach_charge, unit_is_pack_unit, unit_conversion, unit_is_active,  unit_id, unit_base_unit_id
	FROM inventory.item_unit_master
where unit_is_deleted=wantdelete$seed$)
    ,(6  , 'item group master', 'item group master', 'Group Name'      , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT
    itg.itg_id,
    itg.itg_name,
    itg.itg_short,
    itg.itg_alias,
    itg.itg_description,
    parent.itg_name AS itg_parent_name,    
    itg.itg_sort,
    itg.itg_is_active
FROM inventory.item_group_master AS itg
LEFT JOIN inventory.item_group_master AS parent
    ON parent.itg_id = itg.itg_parent_id
   AND parent.itg_is_deleted = FALSE
WHERE itg.itg_is_deleted = wantdelete
ORDER BY itg.itg_name$seed$)
    ,(7  , 'brand master', 'brand master', 'Brand name'      , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT brand_id, brand_name, brand_alias, brand_short, brand_description, brand_photo, brand_photo_url, brand_parent_id, brand_sort, brand_level, brand_path_ids
	FROM inventory.item_brand_master
where brand_is_deleted=wantdelete$seed$)
    ,(8  , 'Customers', NULL, 'Customer name'   , 'Ascending' , 'desktop', true , false, 'system', $seed$SELECT cus_id, cus_title, cus_short, cus_code, cus_name
	FROM sales.customers where cus_is_deleted=false$seed$)
    ,(9  , 'godown master', 'godown master', '#'               , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT
    g.gdl_id,                        
    g.gdl_code,
    g.gdl_name,
    g.gdl_short,
    g.gdl_type,                      
    g.gdl_level,                     
    p.gdl_name AS parent_name,       
    g.gdl_is_active                  
FROM inventory.godown_locations g
LEFT JOIN inventory.godown_locations p
       ON p.gdl_id = g.gdl_parent_id
WHERE g.gdl_is_deleted = wantdelete$seed$)
    ,(10 , 'section master', NULL, 'Section name'    , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT sec_id, sec_name, sec_alias, sec_short, sec_description, sec_parent_id, sec_sort, sec_level, sec_path_ids, sec_position, sec_color_code,sec_is_active
	FROM inventory.item_section_master where sec_is_deleted=wantdelete$seed$)
    ,(11 , 'item category master', NULL, 'category name'   , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT category_id, category_name, category_alias, category_short, category_description, category_parent_id, category_sort, category_level, category_path_ids_cache, category_photo, category_photo_url, category_is_active FROM inventory.item_category_master where  category_is_deleted=wantdelete$seed$)
    ,(12 , 'company master', NULL, '#'               , 'Ascending' , 'desktop', true , false, 'system', $seed$SELECT
	comp_id,
	comp_code,
	comp_short,
	comp_name,
	comp_legal_name,
	comp_gstin_no,
	comp_gst_reg_type,
	comp_state,
	comp_is_active
FROM public.companys
where   comp_is_deleted = wantdelete
ORDER BY comp_id$seed$)
    ,(13 , 'Branch master', NULL, '#'               , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT
    BR.br_id,               
    CMP.comp_name,
    BR.br_code,             
    BR.br_name,             
    BR.br_short,            
    BR.br_type,             
    BR.br_city,             
    BR.br_state,
    BR.br_contact_person,
    BR.br_phone,
    BR.br_is_default,       
    BR.br_is_active         
FROM public.branch_master BR
	INNER JOIN public.companys CMP ON CMP.comp_id = BR.br_comp_id
WHERE
	BR.br_is_deleted = wantdelete
ORDER BY CMP.comp_id, BR.br_is_default DESC, BR.br_name ASC$seed$)
    ,(14 , 'Employee Master', NULL, 'Employee name'   , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT emp_id,emp_name,  emp_code, emp_alias, emp_mobile1
	FROM public.employee_master
where emp_is_deleted=false$seed$)
    ,(15 , 'Godown master', NULL, 'Name'            , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT gdl_id,gdl_name, gdl_short, gdl_code, gdl_type, gdl_parent_id, gdl_sort, gdl_level
	FROM inventory.godown_locations
where gdl_is_deleted=false$seed$)
    ,(16 , 'opening stock list', NULL, 'Ref No'          , 'Ascending' , 'web'    , true , false, 'system', NULL)
    ,(17 , 'suppliers', 'suppliers', 'supplier address', 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT sup_id, sup_addr1, sup_addr2, sup_addr3, sup_billed_date, sup_branch_id, sup_cash_disc_perc
	FROM purchase.suppliers$seed$)
    ,(18 , 'supplier groups', 'supplier groups', 'Name'            , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT spg_id, spg_name, spg_alias, spg_short, spg_desc, spg_is_active
	FROM purchase.supplier_groups where spg_is_deleted=wantdelete$seed$)
    ,(19 , 'customer group', 'customer group', 'group name'      , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT cgr_id, cgr_branch_id, cgr_name, cgr_alias, cgr_short, cgr_narration, cgr_order, cgr_disc_perc, cgr_collection_days, cgr_debit_allowed, cgr_debit_days, cgr_debit_limit, cgr_bills_limit, cgr_overdue_billing, cgr_company_id
	FROM sales.cust_groups$seed$)
    ,(20 , 'City', 'city', 'Name'            , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT
	ctm.ctm_id,
	ctm.ctm_name,
	ctm.ctm_alias,
	ctm.ctm_short,
	ctm.ctm_state_id,
	stm.stm_name AS ctm_state_name,
	ctm.ctm_order,
	ctm.ctm_is_active
FROM
	sales.city_master ctm
	LEFT JOIN sales.state_master stm
		ON stm.stm_id = ctm.ctm_state_id
		AND stm.stm_is_deleted = false
WHERE
	ctm.ctm_is_deleted = wantdelete
ORDER BY
	ctm.ctm_name$seed$)
    ,(21 , 'Category master', NULL, 'Names'           , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT category_id, category_name, category_alias, category_short, category_description, category_parent_id, category_sort, category_level
	FROM inventory.item_category_master
where category_is_deleted=false$seed$)
    ,(22 , 'Employee Master', NULL, 'Name'            , 'Ascending' , 'web'    , false, true , 'system', $seed$SELECT emp_id,  emp_name, emp_alias, emp_code,emp_branch_id
	FROM sales.emp_master
where emp_is_deleted=false$seed$)
    ,(23 , 'Employee department master', NULL, 'Name'            , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT edpt_id, edpt_name, edpt_code, edpt_alias
	FROM public.employee_departments
where edpt_is_deleted=false$seed$)
    ,(24 , 'Employee designation master', NULL, 'Name'            , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT ed_id, ed_name, ed_code, ed_is_default
	FROM public.employee_designations
where ed_is_deleted=wantdelete$seed$)
    ,(25 , 'Account groups', NULL, '#'               , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT
	GRP.acc_group_id,
	GRP.acc_group_short,
	GRP.acc_group_name,
	GRP.acc_group_alias,	
	PRN.acc_group_name AS parent_group_name,
	GRP.acc_group_description,
	GRP.acc_group_sort,
	GRP.acc_group_type,
	GRP.acc_group_is_reserved
FROM
	accounts.acc_group_master GRP
	LEFT JOIN accounts.acc_group_master PRN ON PRN.acc_group_id = GRP.acc_group_id
WHERE
	GRP.acc_group_is_deleted = wantdelete
ORDER BY
	GRP.acc_group_name$seed$)
    ,(26 , 'Account ledger master', NULL, '#'               , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT
    LM.led_id,                               
    LM.led_short,
    LM.led_name,
    AG.acc_group_name,
    LM.led_ledger_type,
    LM.led_gstin_no,
    LM.led_phone1,
    LM.led_tel,
    LM.led_city,
    LM.led_is_active
FROM accounts.acc_ledger_master LM
    INNER JOIN accounts.acc_group_master AG ON AG.acc_group_id = LM.led_group_id
WHERE
	LM.led_is_deleted = wantdelete
ORDER BY
	LM.led_name$seed$)
    ,(28 , 'device list master', NULL, 'Device UID'      , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT dev_id, dev_company_id, dev_branch_id, dev_user_id, dev_device_uid, dev_device_name, dev_device_type, dev_platform, dev_mac_address, dev_is_blocked, dev_block_reason, dev_last_ip, dev_last_login
	FROM fixed.device_master
where dev_is_deleted=false$seed$)
    ,(29 , 'User administration', NULL, 'ID'              , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT usr_id, usr_company_id, usr_branch_id, usr_employee_id, usr_login_name, usr_display_name, usr_full_name, usr_mobile_no, usr_email, usr_last_login_on
	FROM public.user_master
WHERE usr_is_deleted = iisdeleted$seed$)
    ,(30 , 'loyalty points', NULL, 'ID'              , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT lspt_id, lspt_ls_id, lspt_slno, lspt_item_id, lspt_unit_id, lspt_exceeds, lspt_each, lspt_factor, lspt_points, lspt_notes
	FROM sales.loyalty_sch_points
where lspt_is_deleted=false$seed$)
    ,(31 , 'DESKTOP - DEVICE MASTER LIST', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
       d.dev_id,
       d.dev_device_name,
       d.dev_code,
       d.dev_device_type,
       d.dev_platform,
       c.comp_name                      AS dev_company_name,
       b.br_name                        AS dev_branch_name,
       u.usr_display_name               AS dev_user_name,
       d.dev_mac_address,
       d.dev_last_ip,
       d.dev_last_login,
       d.dev_is_active,
       d.dev_is_blocked,
       d.dev_block_reason,
       d.dev_company_id,
       d.dev_branch_id
  FROM fixed.device_master d
LEFT JOIN public.companys      c ON c.comp_id = d.dev_company_id
LEFT JOIN public.branch_master b ON b.br_id   = d.dev_branch_id
LEFT JOIN public.user_master   u ON u.usr_id  = d.dev_user_id
WHERE COALESCE(d.dev_is_deleted, false) = false
  AND (CASE ('status')::text
         WHEN 'Active Devices'   THEN COALESCE(d.dev_is_active, false)
         WHEN 'Inactive Devices' THEN NOT COALESCE(d.dev_is_active, false)
         ELSE true END)
  AND (CASE upper(('idev_type')::text)
         WHEN 'PC'     THEN upper(COALESCE(d.dev_device_type, '')) IN ('PC', 'DESKTOP')
         WHEN 'MOBILE' THEN upper(COALESCE(d.dev_device_type, '')) = 'MOBILE'
         WHEN 'WEB'    THEN upper(COALESCE(d.dev_device_type, '')) = 'WEB'
         ELSE true END)
ORDER BY c.comp_name NULLS FIRST, b.br_name NULLS FIRST, d.dev_device_name$seed$)
    ,(33 , 'Grid -master', NULL, 'Grid name'       , 'Ascending' , 'web'    , true , false, 'system', $seed$Select Grid_Id, Grid_Name, Grid_Device_Type, Grid_Sort_Column, Grid_Sort_Order, Grid_Description, Grid_Status
    From Fixed.Grid_Details
    Where Grid_Device_Type = 'Desktop' And Grid_Is_Deleted='false'
    Order By Grid_Id$seed$)
    ,(34 , 'GRID MASTER LIST', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	grid_id,
	grid_name,
	grid_device_type,
	grid_sort_column,
	grid_sort_order,
	grid_description,
	grid_status
FROM fixed.grid_details
WHERE grid_device_type = 'Desktop'
ORDER BY grid_id$seed$)
    ,(35 , 'ui-table master', NULL, 'UI id'           , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT ui_tbl_id, ui_tbl_name, ui_tbl_editable, ui_tbl_is_active,ui_tbl_device_type
	FROM fixed.ui_tables
WHERE ui_tbl_device_type='Desktop'
ORDER BY ui_tbl_id$seed$)
    ,(38 , 'MAIN LIST - UI TABLES', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	ui_tbl_id,
	ui_tbl_name,
	ui_tbl_device_type,
	ui_tbl_editable,
	ui_tbl_is_active
FROM fixed.ui_tables
WHERE ui_tbl_device_type = 'Desktop'
ORDER BY ui_tbl_id$seed$)
    ,(39 , 'cv', NULL, NULL              , 'Ascending' , 'web'    , false, true , 'system', NULL)
    ,(40 , 'Loyalty Scheme List', 'Promotion loyalty scheme list grid', 'Scheme'          , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT lsc.lsc_id, lsc.lsc_code, lsc.lsc_name, lsc.lsc_type, lsc.lsc_status, lsc.lsc_branch_id, lsc.lsc_start_date, lsc.lsc_end_date, lsc.lsc_is_active, (SELECT COUNT(*) FROM sales.loyalty_scheme_slab lss WHERE lss.lss_lsc_id = lsc.lsc_id AND lss.lss_is_deleted = false AND lss.lss_is_active = true) AS slabs_count, (SELECT COUNT(*) FROM sales.loyalty_scheme_gift lsg WHERE lsg.lsg_lsc_id = lsc.lsc_id AND lsg.lsg_is_deleted = false AND lsg.lsg_is_active = true) AS gifts_count, (SELECT COUNT(*) FROM sales.loyalty_scheme_party lsp WHERE lsp.lsp_lsc_id = lsc.lsc_id AND lsp.lsp_is_deleted = false AND lsp.lsp_is_active = true) AS parties_count, (SELECT COUNT(*) FROM sales.loyalty_scheme_item lsi WHERE lsi.lsi_lsc_id = lsc.lsc_id AND lsi.lsi_is_deleted = false AND lsi.lsi_is_active = true) AS items_count, (SELECT COUNT(*) FROM sales.loyalty_scheme_branch lsb WHERE lsb.lsb_lsc_id = lsc.lsc_id AND lsb.lsb_is_deleted = false AND lsb.lsb_is_active = true) AS branches_count FROM sales.loyalty_scheme lsc WHERE lsc.lsc_is_deleted = false AND lsc.lsc_comp_id = p_comp_id::uuid AND (NULLIF(p_branch_id, '') IS NULL OR lsc.lsc_branch_id = NULLIF(p_branch_id, '')::uuid) AND (NULLIF(p_status, '') IS NULL OR lsc.lsc_status = NULLIF(p_status, '')) AND (NULLIF(p_type, '') IS NULL OR lsc.lsc_type = NULLIF(p_type, '')) ORDER BY lsc.lsc_name, lsc.lsc_id$seed$)
    ,(41 , 'dropdown master', NULL, 'Id'              , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT dropdown_id, dropdown_name, dropdown_description, dropdown_sql, dropdown_sort_order, dropdown_sort_column, dropdown_completion, dropdown_sql_regional, dropdown_max_visible_items, dropdown_show_header, dropdown_width
	FROM fixed.dropdown_details$seed$)
    ,(42 , 'test', NULL, NULL              , 'Ascending' , 'web'    , false, true , 'system', NULL)
    ,(43 , 'MAIN LIST - DROPDOWN', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	dropdown_id,
	dropdown_name,
	dropdown_device_type, 
	dropdown_description,
	dropdown_max_visible_items
	
FROM
	fixed.dropdown_details
WHERE 
	dropdown_device_type = 'Desktop'
ORDER BY
	dropdown_id$seed$)
    ,(44 , 'tender master', NULL, 'tnd_name'        , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT
	TND.tnd_id,
	TND.tnd_name,
	TND.tnd_short_name,
	TTM.ttm_display_name AS tnd_type_name,
	TND.tnd_ledger_id,
	TND.tnd_min_amount,
	TND.tnd_max_amount,
	TND.tnd_surcharge_perc,
	TND.tnd_display_position,
	TND.tnd_is_active
FROM
	accounts.acc_tender_master TND
	LEFT JOIN accounts.acc_tender_types TTM ON TTM.ttm_type_id = TND.tnd_type_id
WHERE
	TND.tnd_is_deleted = wantdelete
ORDER BY
	TND.tnd_display_position, TND.tnd_name$seed$)
    ,(45 , 'MAIN LIST - ITEM UNIT', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	unit_id,
	unit_name,
	unit_code,
	unit_decimal_count,
	unit_weight,
	unit_is_active
FROM
	inventory.item_unit_master
WHERE
	unit_is_deleted = iunit_is_deleted
ORDER BY
	unit_name$seed$)
    ,(46 , 'widget master', NULL, 'Id'              , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT section_id,section_menu_id,section_name,section_position,section_platform
FROM fixed.form_section where section_platform=platform and section_menu_id=menuid$seed$)
    ,(47 , 'MENU SECTIONS MAIN LIST', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	section_id,
	section_menu_id,
	section_gui_name,
	section_position,
	section_visibility
FROM
	fixed.form_section
WHERE
	section_platform = 'Desktop'
	AND section_menu_id = COALESCE(NULLIF(isection_menu_id, '')::int, 0)
ORDER BY
	section_position$seed$)
    ,(48 , 'MAIN LIST - ITEM GROUPS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	itg_id,
	itg_name,
	itg_short,
	itg_description,
	itg_parent_id,
	itg_sort,
	itg_is_active
FROM inventory.item_group_master
WHERE itg_is_deleted = iitg_is_deleted
ORDER BY itg_name$seed$)
    ,(49 , 'MAIN LIST - ITEM BRAND', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	brand_id,
	brand_name,
	brand_short,
	brand_description,
	brand_sort,
	brand_is_active
FROM inventory.item_brand_master
WHERE brand_is_deleted = ibrand_is_deleted
ORDER BY brand_name$seed$)
    ,(50 , 'MAIN LIST - ITEM SECTION', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	sec_id,
	sec_short,
	sec_name,
	sec_description,
	sec_sort,
	sec_is_active
FROM inventory.item_section_master
WHERE sec_is_deleted = isec_is_deleted
ORDER BY sec_sort NULLS LAST, sec_name$seed$)
    ,(51 , 'MAIN LIST - ITEM CATEGORY', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	category_id,
	category_short,
	category_name,
	category_description,
	category_sort,
	category_is_active
FROM inventory.item_category_master
WHERE category_is_deleted = icategory_is_deleted
ORDER BY category_name$seed$)
    ,(52 , 'MAIN LIST - COMPANYS', NULL, NULL              , 'Ascending' , 'desktop', true , false, 'system', $seed$SELECT
        c.comp_id,
        c.comp_code,
        c.comp_name,
        c.comp_gstin_no,
        c.comp_state,
        (SELECT b.br_name FROM public.branch_master b
          WHERE b.br_comp_id = c.comp_id AND b.br_is_default
            AND NOT b.br_is_deleted LIMIT 1) AS main_branch,
        (SELECT count(*) FROM public.branch_master b
          WHERE b.br_comp_id = c.comp_id
            AND NOT b.br_is_deleted) AS branch_count,
        c.comp_is_active
FROM public.companys c
WHERE c.comp_is_deleted = icomp_is_deleted
ORDER BY c.comp_default DESC, c.comp_name ASC$seed$)
    ,(53 , 'MAIN LIST - ACCOUNT GROUP', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	GRP.acc_group_id,
	GRP.acc_group_short,
	GRP.acc_group_name,
	PRN.acc_group_name AS parent_group_name,
	GRP.acc_group_description,
	GRP.acc_group_sort,
	GRP.acc_group_type,
	GRP.acc_group_is_reserved
FROM
	accounts.acc_group_master GRP
	LEFT JOIN accounts.acc_group_master PRN ON PRN.acc_group_id = GRP.acc_group_parent_id
WHERE
	GRP.acc_group_is_deleted = false
ORDER BY
	GRP.acc_group_name$seed$)
    ,(54 , 'MAIN LIST - LEDGERS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    LM.led_id,
    LM.led_short,
    LM.led_name,
    AG.acc_group_name,
    LM.led_ledger_type,
    LM.led_gstin_no,
    LM.led_phone1,
    LM.led_city,
    LM.led_is_active
FROM accounts.acc_ledger_master LM
    INNER JOIN accounts.acc_group_master AG ON AG.acc_group_id = LM.led_group_id
WHERE
	LM.led_is_deleted = iled_is_deleted
ORDER BY
	LM.led_name$seed$)
    ,(55 , 'MAIN LIST - GODOWNS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    g.gdl_id,                        
    g.gdl_code,
    g.gdl_name,
    g.gdl_short,
    g.gdl_type,                      
    g.gdl_level,                     
    p.gdl_name AS parent_name,       
    g.gdl_is_active                  
FROM inventory.godown_locations g
LEFT JOIN inventory.godown_locations p
       ON p.gdl_id = g.gdl_parent_id
WHERE g.gdl_is_deleted = igdl_is_deleted
ORDER BY g.gdl_level ASC, g.gdl_sort ASC, g.gdl_name ASC$seed$)
    ,(56 , 'MAIN LIST - BRANCHES', NULL, NULL              , 'Ascending' , 'desktop', true , false, 'system', $seed$SELECT
    BR.br_id,
    CMP.comp_name,
    BR.br_code,
    BR.br_name,
    BR.br_short,
    BR.br_type,
    BR.br_city,
    BR.br_state,
    BR.br_phone,
    BR.br_is_default,
    BR.br_is_active
FROM public.branch_master BR
	INNER JOIN public.companys CMP ON CMP.comp_id = BR.br_comp_id
WHERE
	BR.br_is_deleted = ibr_is_deleted
ORDER BY CMP.comp_name, BR.br_is_default DESC, BR.br_name ASC$seed$)
    ,(57 , 'MAIN LIST - CUSTOMER STATES', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	stm_id,
	stm_name,
	stm_short,
	stm_order,
	stm_is_active
FROM sales.state_master
WHERE stm_is_deleted = istm_is_deleted
ORDER BY stm_name$seed$)
    ,(58 , 'MAIN LIST - CUSTOMER CITES', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	CM.ctm_id,
	CM.ctm_name,
	CM.ctm_short,
	SM.stm_name,
	CM.ctm_order,
	CM.ctm_is_active
FROM sales.city_master CM
	 INNER JOIN sales.state_master SM ON SM.stm_id = CM.ctm_state_id
WHERE CM.ctm_is_deleted = ictm_is_deleted
ORDER BY CM.ctm_name$seed$)
    ,(59 , 'MAIN LIST - CUSTOMER AREAS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	AM.arm_id,
	AM.arm_name,
	AM.arm_short,
	CM.ctm_name,
	AM.arm_sort,
	AM.arm_distance_km,
	AM.arm_is_active
FROM sales.area_master AM
	 INNER JOIN sales.city_master CM ON CM.ctm_id = AM.arm_city_id
WHERE AM.arm_is_deleted = iarm_is_deleted
ORDER BY AM.arm_name$seed$)
    ,(60 , 'Ledger shipping address', NULL, 'Name'            , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT saa_id, saa_ledger_id, saa_addr_type, saa_is_default, saa_sort, saa_trade_name
	FROM accounts.acc_ship_addrs where saa_is_deleted=wantdelete$seed$)
    ,(61 , 'MAIN LIST - SUPPLIER GROUPS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	spg_id,
	spg_name,
	spg_short,
	spg_desc,
	spg_is_active
FROM purchase.supplier_groups
WHERE spg_is_deleted = ispg_is_deleted
ORDER BY spg_name$seed$)
    ,(62 , 'MAIN LIST - COMPUTER USERS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    usr_id,
    usr_login_name,
    usr_full_name,
    usr_mobile_no,
    usr_type,
    usr_is_active,
    usr_is_locked,
    to_char(usr_last_login_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS usr_last_login_on
FROM public.user_master
WHERE usr_is_deleted = COALESCE(substring(lower('iusr_is_deleted'::text) FROM '^(true|false)$')::boolean, false)
ORDER BY usr_display_name$seed$)
    ,(63 , 'MAIN LIST - SUPPLIERS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    sup_id,
    sup_name,
    sup_gst_no,
    sup_gst_type,
    sup_city,
    sup_state_name,
    sup_phone,
    sup_credit_days,
    sup_is_active
FROM purchase.suppliers
WHERE sup_is_deleted = isup_is_deleted
ORDER BY sup_sort_order, sup_name$seed$)
    ,(65 , 'MAIN LIST - CUSTOMERS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	cus_id,
	cus_short,
	cus_name,
	cus_city,
	cus_phone1,
	cus_gst_no,
	cus_is_active
FROM sales.customers
WHERE cus_is_deleted = icus_is_deleted
ORDER BY cus_name$seed$)
    ,(66 , 'MAIN LIST - CUSTOMER GROUPS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	cgr_id,
	cgr_short,
	cgr_name,
	cgr_narration,
	cgr_order,
	cgr_is_active
FROM sales.cust_groups
WHERE cgr_is_deleted = icgr_is_deleted
ORDER BY cgr_name$seed$)
    ,(67 , 'MAIN LIST - ITEMS', NULL, NULL               , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	i.item_id,
	i.item_code,
	i.item_name_en,
	i.item_name_ta,
	i.item_default_barcode,
	g.itg_name AS group_name,
	b.brand_name,
	u.unit_name,
	i.item_hsn_code,
	t.tax_name AS gst_rate,
	i.item_is_active
FROM inventory.item_master i
	LEFT JOIN inventory.item_group_master g ON g.itg_id = i.item_group_id
	LEFT JOIN inventory.item_brand_master b ON b.brand_id = i.item_brand_id
	LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
	LEFT JOIN inventory.tax_rate_master t ON t.tax_id = i.item_default_tax_id
WHERE i.item_is_deleted = iitem_is_deleted
ORDER BY i.item_id DESC$seed$)
    ,(68 , 'POPUP - UNITS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	unit_id,
	unit_name,
	unit_weight
FROM inventory.item_unit_master
WHERE unit_is_active = true AND unit_is_deleted = false
ORDER BY unit_name$seed$)
    ,(69 , 'POPUP - GODOWNS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	gdl_id,
	gdl_name
FROM inventory.godown_locations
WHERE gdl_is_active = true AND gdl_is_deleted = false
ORDER BY gdl_name$seed$)
    ,(70 , 'POPUP - BRANCH', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	br_id,
	br_name
FROM public.branch_master
WHERE br_is_active = true AND br_is_deleted = false
ORDER BY br_name$seed$)
    ,(71 , 'POPUP - ITEMS', 'Item picker for every voucher line grid. Scoped by the OPTIONAL iitem_company_id (that company''s items plus the shared ones - a blank item company means every company) and iitem_branch_id (this branch''s items plus the company-wide ones). Either key may be left out of grid_param: an unsent key filters nothing. iunits_mode (the company setting inventory.item_list_units) and iunit_side are optional too: iunits_mode unsent, '''' or EVERY_UNIT = a row per unit (as before); ONE_PER_ITEM = one row per item, in its purchase unit when iunit_side = P (purchase screens) and the item card names a live one, else its default unit, else its base unit, else its first.', NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	IM.item_id,
	CM.iuc_id AS item_uom_id,
	IM.item_name_en,
	UM.unit_name
FROM inventory.item_master IM
	 INNER JOIN inventory.item_unit_conversion CM ON CM.iuc_item_id = IM.item_id
	        AND COALESCE(CM.iuc_is_deleted, false) = false
	 INNER JOIN inventory.item_unit_master UM ON UM.unit_id = CM.iuc_unit_id
	        AND UM.unit_is_deleted = false
WHERE IM.item_is_active = true AND IM.item_is_deleted = false
	AND (NULLIF(NULLIF('iitem_company_id', ''), 'iitem_company' || '_id') IS NULL
	     OR IM.item_company_id IS NULL
	     OR IM.item_company_id::text = lower(NULLIF(NULLIF('iitem_company_id', ''), 'iitem_company' || '_id')))
	AND (NULLIF(NULLIF('iitem_branch_id', ''), 'iitem_branch' || '_id') IS NULL
	     OR IM.item_branch_id IS NULL
	     OR IM.item_branch_id::text = lower(NULLIF(NULLIF('iitem_branch_id', ''), 'iitem_branch' || '_id')))
	AND (COALESCE(NULLIF(NULLIF('iunits_mode', ''), 'iunits' || '_mode'), 'EVERY_UNIT') <> 'ONE_PER_ITEM'
	     OR CM.iuc_id = (SELECT D.iuc_id
	                       FROM inventory.item_unit_conversion D
	                            INNER JOIN inventory.item_unit_master DU ON DU.unit_id = D.iuc_unit_id
	                                   AND DU.unit_is_deleted = false
	                      WHERE D.iuc_item_id = IM.item_id
	                        AND COALESCE(D.iuc_is_deleted, false) = false
	                      ORDER BY CASE WHEN NULLIF(NULLIF('iunit_side', ''), 'iunit' || '_side') = 'P'
	                                         AND D.iuc_id = IM.item_purchase_uom_id THEN 0 ELSE 1 END,
	                               D.iuc_is_default_unit DESC, D.iuc_is_base_unit DESC, D.iuc_unit_slno, D.iuc_id
	                      LIMIT 1))
ORDER BY IM.item_name_en$seed$)
    ,(72 , 'POPUP - COMPANYS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	comp_id, 
	comp_name
FROM public.companys
WHERE comp_is_active = true AND comp_is_deleted = false
ORDER BY comp_id$seed$)
    ,(73 , 'MAIN LIST - EMP DEPARTMENTS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	edpt_id,
	edpt_code,
	edpt_name,
	edpt_remarks
FROM public.employee_departments
WHERE edpt_is_deleted = iedpt_is_deleted
ORDER BY edpt_name$seed$)
    ,(74 , 'MAIN LIST - FREIGHT CHARGES', 'Freight Charges list (menu 130), Sales Bill rework R3: one row per km band with its Rs a kg (fr_rate_per_kg as text, 2-4 places); the old per-bag rows (no rate, from before R3) are not listed. Company / Branch read All companies / All branches when the band has none. Tokens: ifr_is_deleted (true / false, always sent), ifr_branch_id ('''' = every branch), icompany_id (the session company: its bands and the ones for all companies; '''' or unsent = every company). Compared as text.', NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT FM.fr_id,
       COALESCE(CM.comp_name, 'All companies') AS comp_name,
       COALESCE(BM.br_name, 'All branches') AS br_name,
       FM.fr_from_km,
       FM.fr_to_km,
       to_char(FM.fr_rate_per_kg, 'FM99999990.0099') AS fr_rate_per_kg,
       FM.fr_is_active
  FROM sales.sale_freight_charges FM
  LEFT JOIN public.branch_master BM ON BM.br_id = FM.fr_branch_id
  LEFT JOIN public.companys CM ON CM.comp_id = FM.fr_company_id
 WHERE FM.fr_is_deleted = ifr_is_deleted
   AND FM.fr_rate_per_kg IS NOT NULL
   AND ('icompany_id' IN ('', 'icompany' || '_id') OR FM.fr_company_id IS NULL OR FM.fr_company_id::text = 'icompany_id')
   AND (NULLIF('ifr_branch_id', '') IS NULL OR FM.fr_branch_id::text = 'ifr_branch_id')
 ORDER BY FM.fr_company_id NULLS LAST, FM.fr_branch_id NULLS FIRST, FM.fr_from_km$seed$)
    ,(75 , 'MAIN LIST - EMP DESIGNATIONS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	ed_id,
	ed_code,
	ed_name,
	ed_remarks,
	ed_is_active
FROM public.employee_designations
WHERE ed_is_deleted = ied_is_deleted
ORDER BY ed_name$seed$)
    ,(76 , 'MAIN LIST - LOADING CHARGES', 'Loading Charges list (menu 177), Sales Bill rework R3: one row per kg range with its loading and unloading Rs a bag (as text, 2-4 places). Company / Branch read All companies / All branches when the row has none. Tokens: iilc_is_deleted (true / false, always sent), icompany_id (the session company: its rows and the ones for all companies) and iilc_branch_id ('''' or unsent = all). Compared as text.', NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT LC.ilc_id,
       COALESCE(CM.comp_name, 'All companies') AS comp_name,
       COALESCE(BM.br_name, 'All branches') AS br_name,
       trim_scale(LC.ilc_from_weight)::text AS ilc_from_weight,
       trim_scale(LC.ilc_to_weight)::text AS ilc_to_weight,
       to_char(LC.ilc_load_chrg, 'FM999999990.0099') AS ilc_load_chrg,
       to_char(LC.ilc_unload_chrg, 'FM999999990.0099') AS ilc_unload_chrg,
       LC.ilc_is_active
  FROM sales.sale_loading_charges LC
  LEFT JOIN public.companys CM ON CM.comp_id = LC.ilc_comp_id
  LEFT JOIN public.branch_master BM ON BM.br_id = LC.ilc_branch_id
 WHERE LC.ilc_is_deleted = iilc_is_deleted
   AND ('icompany_id' IN ('', 'icompany' || '_id') OR LC.ilc_comp_id IS NULL OR LC.ilc_comp_id::text = 'icompany_id')
   AND ('iilc_branch_id' IN ('', 'iilc_branch' || '_id') OR LC.ilc_branch_id::text = 'iilc_branch_id')
 ORDER BY LC.ilc_comp_id NULLS LAST, LC.ilc_branch_id NULLS FIRST, LC.ilc_from_weight$seed$)
    ,(77 , 'MAIN LIST - EMPLOYEES', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    e.emp_id,
    e.emp_code,
    e.emp_name,
    e.emp_mobile1,
    d.edpt_name              AS department,
    g.ed_name                AS designation,
    e.emp_status
FROM public.employee_master e
INNER JOIN public.employee_departments  d ON d.edpt_id = e.emp_department_id
LEFT JOIN public.employee_designations g ON g.ed_id   = e.emp_designation_id
WHERE e.emp_is_deleted = iemp_is_deleted
ORDER BY e.emp_name$seed$)
    ,(78 , 'POPUP - PRICE LEVELS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	ipl_id,
	ipl_name
FROM inventory.item_price_levels
WHERE ipl_status = true
ORDER BY ipl_id$seed$)
    ,(79 , 'POPUP - CUSTOMERS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	cus_id,
	cus_name,
	cus_short
FROM sales.customers
WHERE cus_is_active = true AND cus_is_deleted = false
ORDER BY cus_name$seed$)
    ,(80 , 'charge master', NULL, '#'               , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT chg_id, chg_name, chg_code, chg_module, chg_role, chg_method, chg_type, chg_apply_on, chg_default_rate, chg_landing_cost, chg_cost_alloc, chg_ledger_code, chg_tax_apl, chg_before_tax, chg_sep_post, chg_man_party, chg_disp_order, chg_auto_apply
	FROM public.charge_master$seed$)
    ,(81 , 'CHARGES MAIN LIST', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    c.chg_id,                                    
    CASE c.chg_module
        WHEN 'P' THEN 'Purchase'
        WHEN 'S' THEN 'Sales'
        WHEN 'B' THEN 'Both'
        ELSE c.chg_module
    END AS chg_module,	
    c.chg_code,
    c.chg_name,
    c.chg_role,
    c.chg_method,
    c.chg_type,
    c.chg_default_rate,
    l.led_name,
    c.chg_auto_apply,
    c.chg_disp_order,
    c.chg_is_active
FROM public.charge_master c
INNER JOIN accounts.acc_ledger_master l
       ON l.led_id = c.chg_ledger_code
 
ORDER BY c.chg_module, c.chg_disp_order, c.chg_name$seed$)
    ,(82 , 'POPUP - CHARGE MASTER', 'Add charge picker of the charge grids (ChargeGridController: Sales Bill, Sales Order, Quotation and the other charge screens), Sales Bill rework R3: the active charges of the module and of both (B), in display order then name, with Add / Less, How (the method), Taxed (with the goods, its own GST %, or none) and the default rate; chg_id and chg_role hidden. Tokens: imodule_name (S / P), iskip_roles (a comma list of roles to leave out; the Sales Bill sends FREIGHT,LOADING,UNLOADING; '''' or unsent = none). Compared as text.', NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT c.chg_id,
       c.chg_name,
       CASE WHEN c.chg_type = 'DEDUCT' THEN 'Less' ELSE 'Add' END AS chg_add_less,
       CASE upper(COALESCE(c.chg_method, ''))
            WHEN 'FIXED' THEN 'Fixed amount'
            WHEN 'PERCENT' THEN '% of goods'
            WHEN 'QTY' THEN 'Per qty'
            WHEN 'NET_QTY' THEN 'Per net qty'
            WHEN 'KG' THEN 'Per kg'
            WHEN 'QTL' THEN 'Per quintal'
            WHEN 'TON' THEN 'Per ton'
            ELSE '' END AS chg_how,
       CASE WHEN c.chg_before_tax THEN 'With goods (before tax)'
            WHEN c.chg_tax_apl AND t.tax_id IS NOT NULL THEN 'Own GST ' || trim_scale(t.tax_rate_perc)::text || ' %'
            WHEN c.chg_tax_apl THEN 'Own GST'
            ELSE 'No GST' END AS chg_taxed,
       to_char(c.chg_default_rate, 'FM9999999990.0099') AS chg_default_rate,
       COALESCE(c.chg_role, '') AS chg_role
  FROM public.charge_master c
  LEFT JOIN inventory.tax_rate_master t ON t.tax_id = c.chg_tax_id
 WHERE c.chg_is_active = true
   AND c.chg_is_deleted = false
   AND c.chg_module IN ('B', 'imodule_name')
   AND (NULLIF('iskip_roles'::text, '') IS NULL
        OR COALESCE(c.chg_role, '') <> ALL (string_to_array('iskip_roles'::text, ',')))
 ORDER BY c.chg_disp_order, c.chg_name$seed$)
    ,(83 , 'TXN MAIN LIST - QUOTATION', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
       q.sq_id,
       q.sq_company_id,
       q.sq_branch_id,
       q.sq_acc_year,
       q.sq_quote_date,
       q.sq_quote_refno,
       q.sq_usr_refno,
       q.sq_cust_name,
       q.sq_cust_phone,
       q.sq_valid_until,
       q.sq_tot_items,
       q.sq_quote_amt,
       q.sq_status,
       q.sq_created_by,
       q.sq_is_deleted,
       q.sq_converted_doc_id
  FROM sales.sale_quotation q

 WHERE q.sq_company_id = 'icompany_id'::uuid
  AND q.sq_branch_id  = 'ibranch_id'::uuid
  AND q.sq_acc_year   = 'iacc_year'
  AND NOT q.sq_is_deleted

   
   
  AND (NULLIF('ifrom_date', '') IS NULL OR q.sq_quote_date >= 'ifrom_date'::date)
  AND (NULLIF('ito_date',   '') IS NULL OR q.sq_quote_date <= 'ito_date'::date)

ORDER BY q.sq_quote_date DESC, q.sq_quote_slno DESC$seed$)
    ,(84 , 'Quotation', NULL, '#'               , 'Ascending' , 'web'    , true , false, 'system', $seed$SELECT     
    q.sq_id,
    q.sq_company_id,
    q.sq_branch_id,
    q.sq_acc_year,    
    q.sq_quote_date,
    q.sq_quote_refno,
    q.sq_usr_refno,
    q.sq_cust_name,
    q.sq_cust_place,
    q.sq_cust_gstin,
    q.sq_cust_phone,
    q.sq_valid_until,
    q.sq_tot_items,
    q.sq_tot_bags,
    q.sq_quote_amt,
    q.sq_status,
    q.sq_created_by,       
    q.sq_is_deleted,
    q.sq_converted_doc_id
FROM sales.sale_quotation q
 WHERE q.sq_company_id = 'icompany_id'::uuid
  AND q.sq_branch_id  = 'ibranch_id'::uuid
  AND q.sq_acc_year   = 'iacc_year' 
   AND (NULLIF('ifrom_date', '') IS NULL OR q.sq_quote_date >= 'ifrom_date'::date)
  AND (NULLIF('ito_date',   '') IS NULL OR q.sq_quote_date <= 'ito_date'::date)
ORDER BY q.sq_quote_date DESC, q.sq_quote_slno DESC$seed$)
    ,(85 , 'MAIN LIST - TENDERS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
     
    tm.tnd_id,

     
    tm.tnd_display_position,
    tm.tnd_name,
    tm.tnd_short_name,
    tt.ttm_display_name              AS tnd_type_name,

    tm.tnd_min_amount,
    tm.tnd_max_amount,
    tm.tnd_daily_limit,
	
    tm.tnd_open_cash_drawer,
    c.comp_name                      AS tnd_company_name,
    b.br_name                        AS tnd_branch_name,
    tm.tnd_is_active

FROM accounts.acc_tender_master tm
JOIN accounts.acc_tender_types  tt ON tt.ttm_type_id = tm.tnd_type_id
JOIN accounts.acc_ledger_master l  ON l.led_id       = tm.tnd_ledger_id

 
 
LEFT JOIN public.companys            c  ON c.comp_id  = tm.tnd_company_id
LEFT JOIN public.branch_master       b  ON b.br_id    = tm.tnd_branch_id

WHERE tm.tnd_is_deleted = itnd_is_deleted::boolean
ORDER BY tm.tnd_display_position, tm.tnd_name$seed$)
    ,(86 , 'TXN MAIN LIST - BILLS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
       b.sb_id,
       b.sb_company_id,
       b.sb_branch_id,
       b.sb_acc_year,
       b.sb_bill_date,
       b.sb_bill_refno,
       vt.vchr_type_short AS sb_vchr_type,
       b.sb_bill_type,
       c.cus_name,
       b.sb_tot_items,
       b.sb_bill_amt,
       b.sb_status,
       b.sb_print_count,
       b.sb_created_by,
       b.sb_delivery_status,
       b.sb_delivery_mode,
       CASE
           WHEN EXISTS (SELECT 1
               FROM accounts.acc_voucher_doc_register gr
               JOIN accounts.acc_voucher_doc_einvoice ge ON ge.gde_gdr_id = gr.gdr_id AND ge.gde_acc_year = gr.gdr_acc_year
              WHERE ge.gde_acc_year = 'iacc_year'
                AND ge.gde_company_id = 'icompany_id'::uuid
                AND ge.gde_branch_id = 'ibranch_id'::uuid
                AND gr.gdr_acc_year = 'iacc_year'
                AND gr.gdr_source_module = 'SALES'
                AND gr.gdr_source_doc_id = b.sb_id
                AND gr.gdr_is_deleted = false
                AND ge.gde_is_deleted = false
                AND ge.gde_status = 'GENERATED'
                AND ge.gde_environment = 'PRODUCTION'
                AND NULLIF(btrim(ge.gde_irn), '') IS NOT NULL)
            AND EXISTS (SELECT 1 FROM public.print_purpose ep
              WHERE ep.ppo_company_id IS NULL AND ep.ppo_code = 'SALE_EINVOICE'
                AND ep.ppo_is_deleted = false AND ep.ppo_is_active = true
                AND EXISTS (SELECT 1
               FROM (SELECT da.pta_template_id
                       FROM public.print_template_assignment da
                      WHERE da.pta_purpose_id = ep.ppo_id
                        AND da.pta_output_mode = 'PRINT'
                        AND da.pta_is_active = true AND da.pta_is_deleted = false
                        AND (da.pta_company_id IS NULL OR da.pta_company_id = b.sb_company_id)
                        AND da.pta_branch_id IS NULL AND da.pta_device_id IS NULL
                      ORDER BY da.pta_specificity DESC, da.pta_created_on DESC
                      LIMIT 1) dw
               JOIN public.print_template dwt ON dwt.ptl_id = dw.pta_template_id
              WHERE dwt.ptl_is_active = true AND dwt.ptl_is_deleted = false
                AND dwt.ptl_published_rev_id IS NOT NULL
                AND (dwt.ptl_company_id IS NULL OR dwt.ptl_company_id = b.sb_company_id)))
               THEN 'SALE_EINVOICE'
           WHEN (cpp.ppo_id IS NOT NULL AND cpp.ppo_is_deleted = false AND cpp.ppo_is_active = true
 AND EXISTS (SELECT 1 FROM public.print_template dl
              WHERE dl.ptl_purpose_id = cpp.ppo_id
                AND dl.ptl_is_active = true AND dl.ptl_is_deleted = false
                AND dl.ptl_published_rev_id IS NOT NULL
                AND (dl.ptl_company_id IS NULL OR dl.ptl_company_id = b.sb_company_id))
 AND EXISTS (SELECT 1
               FROM (SELECT da.pta_template_id
                       FROM public.print_template_assignment da
                      WHERE da.pta_purpose_id = cpp.ppo_id
                        AND da.pta_output_mode = 'PRINT'
                        AND da.pta_is_active = true AND da.pta_is_deleted = false
                        AND (da.pta_company_id IS NULL OR da.pta_company_id = b.sb_company_id)
                        AND da.pta_branch_id IS NULL AND da.pta_device_id IS NULL
                      ORDER BY da.pta_specificity DESC, da.pta_created_on DESC
                      LIMIT 1) dw
               JOIN public.print_template dwt ON dwt.ptl_id = dw.pta_template_id
              WHERE dwt.ptl_is_active = true AND dwt.ptl_is_deleted = false
                AND dwt.ptl_published_rev_id IS NOT NULL
                AND (dwt.ptl_company_id IS NULL OR dwt.ptl_company_id = b.sb_company_id)))
               THEN cpp.ppo_code
           WHEN (bpp.ppo_id IS NOT NULL AND bpp.ppo_is_deleted = false AND bpp.ppo_is_active = true
 AND EXISTS (SELECT 1 FROM public.print_template dl
              WHERE dl.ptl_purpose_id = bpp.ppo_id
                AND dl.ptl_is_active = true AND dl.ptl_is_deleted = false
                AND dl.ptl_published_rev_id IS NOT NULL
                AND (dl.ptl_company_id IS NULL OR dl.ptl_company_id = b.sb_company_id))
 AND EXISTS (SELECT 1
               FROM (SELECT da.pta_template_id
                       FROM public.print_template_assignment da
                      WHERE da.pta_purpose_id = bpp.ppo_id
                        AND da.pta_output_mode = 'PRINT'
                        AND da.pta_is_active = true AND da.pta_is_deleted = false
                        AND (da.pta_company_id IS NULL OR da.pta_company_id = b.sb_company_id)
                        AND da.pta_branch_id IS NULL AND da.pta_device_id IS NULL
                      ORDER BY da.pta_specificity DESC, da.pta_created_on DESC
                      LIMIT 1) dw
               JOIN public.print_template dwt ON dwt.ptl_id = dw.pta_template_id
              WHERE dwt.ptl_is_active = true AND dwt.ptl_is_deleted = false
                AND dwt.ptl_published_rev_id IS NOT NULL
                AND (dwt.ptl_company_id IS NULL OR dwt.ptl_company_id = b.sb_company_id)))
               THEN bpp.ppo_code
           ELSE 'SALE_INVOICE'
       END AS print_purpose_code
  FROM
	sales.sale_bill b
	INNER JOIN sales.customers c on c.cus_id = b.sb_cust_id
	INNER JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = b.sb_vchr_type_id
	LEFT JOIN accounts.acc_voucher_types bt ON bt.vchr_type_id = vt.vchr_parent_id
	LEFT JOIN public.print_purpose cpp ON cpp.ppo_id = vt.vchr_print_purpose_id AND cpp.ppo_is_deleted = false AND cpp.ppo_is_active = true
	LEFT JOIN public.print_purpose bpp ON bpp.ppo_id = bt.vchr_print_purpose_id AND bpp.ppo_is_deleted = false AND bpp.ppo_is_active = true
 WHERE
 	b.sb_company_id = 'icompany_id'::uuid
  	AND b.sb_branch_id  = 'ibranch_id'::uuid
  	AND b.sb_acc_year   = 'iacc_year'
  	AND (NULLIF('ifrom_date', '') IS NULL OR b.sb_bill_date >= 'ifrom_date'::date)
  	AND (NULLIF('ito_date',   '') IS NULL OR b.sb_bill_date <= 'ito_date'::date)
  	AND ('idelivery' NOT IN ('NA', 'PENDING', 'PART', 'OUT', 'DELIVERED', 'RETURNED') OR b.sb_delivery_status = 'idelivery')
ORDER BY
	b.sb_bill_date DESC, b.sb_bill_slno DESC$seed$)
    ,(87 , 'TXN MAIN LIST - SALES ORDER', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	b.so_id,
	b.so_company_id,
	b.so_branch_id,
	b.so_acc_year,
	b.so_order_date,
	b.so_order_refno,
	b.so_order_type,
	c.cus_name,
	c.cus_addr3,
	b.so_tot_items,
	b.so_order_amt,
	b.so_status,
	b.so_print_count,
	COALESCE(u.usr_login_name, b.so_created_by) AS so_created_by,
	b.so_fulfil_status,
	b.so_pending_amt
FROM
	sales.sale_order b
	INNER JOIN sales.customers c on c.cus_id = b.so_cust_id
	LEFT JOIN public.user_master u ON u.usr_id::text = lower(b.so_created_by)
 WHERE
 	b.so_is_deleted = false
 	AND b.so_company_id = 'icompany_id'::uuid
  	AND b.so_branch_id  = 'ibranch_id'::uuid
  	AND (NULLIF('ifrom_date', '') IS NULL OR b.so_order_date >= 'ifrom_date'::date)
  	AND (NULLIF('ito_date',   '') IS NULL OR b.so_order_date <= 'ito_date'::date)
  	AND (lower(NULLIF('ipending_only', '')) IS DISTINCT FROM 'true' OR (b.so_status IN ('CONFIRMED', 'PARTIAL') AND b.so_fulfil_status IN ('PENDING', 'PARTIAL') AND b.so_delivery_hold = false))
ORDER BY
	b.so_order_date DESC, b.so_order_slno DESC$seed$)
    ,(88 , 'POPUP - CUST AREAS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	arm_id,
	arm_short,
	arm_name,
	arm_alias
FROM sales.area_master
WHERE arm_is_active = true AND arm_is_deleted = false
ORDER BY arm_name$seed$)
    ,(89 , 'POPUP - CUST CITIES', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	ctm_id,
	ctm_short,
	ctm_name,
	ctm_alias
FROM sales.city_master
WHERE ctm_is_active = true AND ctm_is_deleted = false
ORDER BY ctm_name$seed$)
    ,(90 , 'POPUP - ITEM GROUPS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	itg_id,
	itg_short,
	itg_name,
	itg_alias
FROM inventory.item_group_master
WHERE itg_is_active = true AND itg_is_deleted = false
ORDER BY itg_name$seed$)
    ,(91 , 'POPUP - ITEM BRANDS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	brand_id,
	brand_short,
	brand_name,
	brand_alias
FROM inventory.item_brand_master
WHERE brand_is_active = true AND brand_is_deleted = false
ORDER BY brand_name$seed$)
    ,(92 , 'POPUP - ITEM CATEGORY', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	category_id,
	category_short,
	category_name,
	category_alias
FROM inventory.item_category_master
WHERE category_is_active = true AND category_is_deleted = false
ORDER BY category_name$seed$)
    ,(93 , 'POPUP - ITEM SECTIONS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	sec_id,
	sec_short,
	sec_name,
	sec_alias
FROM inventory.item_section_master
WHERE sec_is_active = true AND sec_is_deleted = false
ORDER BY sec_name$seed$)
    ,(94 , 'POPUP - CUST GROUPS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	cgr_id, 
	cgr_short,
	cgr_name, 
	cgr_alias
FROM sales.cust_groups
WHERE cgr_is_active = true AND cgr_is_deleted = false
ORDER BY cgr_name$seed$)
    ,(95 , 'MAIN LIST - PROMOTION SCHEMES', 'Promotion scheme master list (menu 247). Filter param: iprm_state = RUNNING|INACTIVE|EXPIRED|DELETED.', NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    pm.prm_id,
    pm.prm_code,
    pm.prm_name,
    CASE
        WHEN pm.prm_status = 'DRAFT'                  THEN 'Draft'
        WHEN pm.prm_status = 'SUSPENDED'              THEN 'Suspended'
        WHEN pm.prm_status = 'CLOSED'                 THEN 'Closed'
        WHEN pm.prm_is_active = false                 THEN 'Inactive'
        WHEN pm.prm_start_date > CURRENT_DATE         THEN 'Scheduled'
        WHEN pm.prm_end_date   < CURRENT_DATE         THEN 'Expired'
        ELSE 'Running'
    END                                        AS prm_state,
	
    pm.prm_status,
    pm.prm_apply_on || ' × ' || pm.prm_benefit AS prm_offer,
    pm.prm_priority,
    pm.prm_stack_mode,
    pm.prm_start_date,
    pm.prm_end_date,
	
    CASE WHEN pm.prm_valid_from_time IS NULL THEN NULL
         ELSE substring(pm.prm_valid_from_time::text, 1, 5)
              || ' - ' || substring(pm.prm_valid_to_time::text, 1, 5)
    END                                        AS prm_time_window,
    pm.prm_valid_weekdays,

     
    CASE WHEN pm.prm_branch_scope = 'ALL' THEN 'All'
         ELSE (SELECT count(*)::text FROM sales.promotion_scheme_branch b
                WHERE b.prb_prm_id = pm.prm_id AND b.prb_is_deleted = false)
    END                                        AS prm_branch_count,
    CASE WHEN pm.prm_cust_scope = 'ALL' THEN 'All'
         ELSE (SELECT count(*)::text FROM sales.promotion_scheme_party p
                WHERE p.prp_prm_id = pm.prm_id AND p.prp_is_deleted = false)
    END                                        AS prm_cust_count,
    CASE WHEN pm.prm_item_scope = 'ALL' THEN 'All'
         ELSE (SELECT count(*)::text FROM sales.promotion_scheme_item i
                WHERE i.pri_prm_id = pm.prm_id AND i.pri_is_deleted = false)
    END                                        AS prm_item_count,
     
     
    (SELECT count(*) FROM sales.promotion_scheme_slab s
      WHERE s.prs_prm_id = pm.prm_id AND s.prs_is_deleted = false)
                                               AS prm_band_count,

     
    NULLIF(pm.prm_budget_amount,        0)     AS prm_budget_amount,
    NULLIF(pm.prm_max_benefit_per_bill, 0)     AS prm_max_benefit_per_bill,
    NULLIF(pm.prm_max_uses_total,       0)     AS prm_max_uses_total,
    NULLIF(pm.prm_max_uses_per_cust,    0)     AS prm_max_uses_per_cust,

     
    c.comp_name                                AS prm_company_name,
     
    COALESCE(b.br_name, 'All branches')        AS prm_branch_name,

    pm.prm_remarks,
    pm.prm_is_active

FROM sales.promotion_scheme pm

LEFT JOIN public.companys      c ON c.comp_id = pm.prm_comp_id
LEFT JOIN public.branch_master b ON b.br_id   = pm.prm_branch_id

WHERE pm.prm_coupon_batch_id IS NULL AND (
        (iprm_state = 'DELETED' AND pm.prm_is_deleted = true)
     OR (iprm_state <> 'DELETED' AND pm.prm_is_deleted = false
         AND (
                (iprm_state = 'RUNNING'
                     AND pm.prm_is_active = true
                     AND pm.prm_end_date >= CURRENT_DATE)
             OR (iprm_state = 'EXPIRED'  AND pm.prm_end_date < CURRENT_DATE)
             OR (iprm_state = 'INACTIVE' AND pm.prm_is_active = false)
         ))
      )
ORDER BY pm.prm_start_date DESC, pm.prm_name$seed$)
    ,(96 , 'HELD DOCUMENTS PICKER', 'Parked documents from public.txn_hold, for the Hold/Pick Held picker on the transaction entry screens.', 'txh_hold_on'     , 'desc'      , 'Desktop', true , false, 'system', $seed$SELECT
    h.txh_id,
    h.txh_company_id,
    h.txh_branch_id,
    h.txh_acc_year,

    h.txh_hold_on,
    h.txh_hold_no,
    h.txh_party_name,
    h.txh_party_mobile,
    h.txh_ref_label,
    h.txh_item_count,
    h.txh_total_qty,
    h.txh_net_amount,
    h.txh_status,
    h.txh_hold_reason,
    h.txh_remarks,
    h.txh_resume_count,
    h.txh_expires_on,

    u.usr_display_name AS txh_held_by_name,

    h.txh_locked_by,
    h.txh_lock_expires_on,
    h.txh_device_id

FROM public.txn_hold h
LEFT JOIN public.user_master u ON u.usr_id = h.txh_held_by

WHERE h.txh_is_deleted = false
  AND h.txh_kind       = 'HOLD'
  AND h.txh_status     IN ('HELD', 'LOCKED')
  AND h.txh_company_id = 'icompany_id'::uuid
  AND h.txh_branch_id  = 'ibranch_id'::uuid
  AND h.txh_acc_year   = 'iacc_year'
  AND h.txh_doc_type   = 'idoc_type'
  AND (h.txh_expires_on IS NULL OR h.txh_expires_on > now())
  AND (NULLIF('ifrom_date', '') IS NULL OR h.txh_hold_on::date >= 'ifrom_date'::date)
  AND (NULLIF('ito_date',   '') IS NULL OR h.txh_hold_on::date <= 'ito_date'::date)

ORDER BY h.txh_hold_on DESC$seed$)
    ,(97 , 'MAIN LIST - LOYALTY SCHEMES', 'Loyalty point schemes, their scope, earn bands and gifts.', 'lsc_start_date'  , 'desc'      , 'Desktop', true , false, 'system', $seed$SELECT
    ls.lsc_id,
    ls.lsc_code,
    ls.lsc_name,
    CASE
        WHEN ls.lsc_status = 'DRAFT'          THEN 'Draft'
        WHEN ls.lsc_status = 'SUSPENDED'      THEN 'Suspended'
        WHEN ls.lsc_status = 'CLOSED'         THEN 'Closed'
        WHEN ls.lsc_is_active = false         THEN 'Inactive'
        WHEN ls.lsc_start_date > CURRENT_DATE THEN 'Scheduled'
        WHEN ls.lsc_end_date   < CURRENT_DATE THEN 'Expired'
        ELSE 'Running'
    END                                        AS lsc_state,

    ls.lsc_status,
    ls.lsc_type,
    ls.lsc_apply_on || ' / ' || ls.lsc_calc_on_amount_type AS lsc_earn_on,
    ls.lsc_priority,
    ls.lsc_start_date,
    ls.lsc_end_date,

    CASE WHEN ls.lsc_valid_from_time IS NULL THEN NULL
         ELSE substring(ls.lsc_valid_from_time::text, 1, 5)
              || ' - ' || substring(ls.lsc_valid_to_time::text, 1, 5)
    END                                        AS lsc_time_window,
    ls.lsc_valid_weekdays,

    CASE WHEN ls.lsc_branch_scope = 'ALL' THEN 'All'
         ELSE (SELECT count(*)::text FROM sales.loyalty_scheme_branch b
                WHERE b.lsb_lsc_id = ls.lsc_id AND b.lsb_is_deleted = false)
    END                                        AS lsc_branch_count,
    CASE WHEN ls.lsc_cust_scope = 'ALL' THEN 'All'
         ELSE (SELECT count(*)::text FROM sales.loyalty_scheme_party p
                WHERE p.lsp_lsc_id = ls.lsc_id AND p.lsp_is_deleted = false)
    END                                        AS lsc_cust_count,
    CASE WHEN ls.lsc_item_scope = 'ALL' THEN 'All'
         ELSE (SELECT count(*)::text FROM sales.loyalty_scheme_item i
                WHERE i.lsi_lsc_id = ls.lsc_id AND i.lsi_is_deleted = false)
    END                                        AS lsc_item_count,

    (SELECT count(*) FROM sales.loyalty_scheme_slab s
      WHERE s.lss_lsc_id = ls.lsc_id AND s.lss_is_deleted = false)
                                               AS lsc_slab_count,
    (SELECT count(*) FROM sales.loyalty_scheme_gift g
      WHERE g.lsg_lsc_id = ls.lsc_id AND g.lsg_is_deleted = false)
                                               AS lsc_gift_count,

    ls.lsc_allow_point_redeem,
    ls.lsc_allow_gift_redeem,
    NULLIF(ls.lsc_redeem_value_per_point, 0)   AS lsc_redeem_value_per_point,
    NULLIF(ls.lsc_max_earn_points,        0)   AS lsc_max_earn_points,
    ls.lsc_expiry_basis,
    NULLIF(ls.lsc_points_valid_days,      0)   AS lsc_points_valid_days,

    c.comp_name                                AS lsc_company_name,
    COALESCE(b.br_name, 'All branches')        AS lsc_branch_name,

    ls.lsc_remarks,
    ls.lsc_is_active

FROM sales.loyalty_scheme ls

LEFT JOIN public.companys      c ON c.comp_id = ls.lsc_comp_id
LEFT JOIN public.branch_master b ON b.br_id   = ls.lsc_branch_id

WHERE (
        (ilsc_state = 'DELETED' AND ls.lsc_is_deleted = true)
     OR (ilsc_state <> 'DELETED' AND ls.lsc_is_deleted = false
         AND (
                (ilsc_state = 'RUNNING'
                     AND ls.lsc_is_active = true
                     AND ls.lsc_end_date >= CURRENT_DATE)
             OR (ilsc_state = 'EXPIRED'  AND ls.lsc_end_date < CURRENT_DATE)
             OR (ilsc_state = 'INACTIVE' AND ls.lsc_is_active = false)
         ))
      )
ORDER BY ls.lsc_start_date DESC, ls.lsc_name$seed$)
    ,(98 , 'MAIN LIST - TRACKING PRESETS', 'Stock tracking presets (stock.stock_track_preset) - shared and company rows merged, a company code hiding the shared one', 'spt_sort_order'  , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
       s.spt_id,
       s.spt_code,
       s.spt_name,
       s.spt_description,
       CASE WHEN s.spt_company_id IS NULL THEN 'Shared' ELSE 'Own' END
                                               AS spt_scope,
       s.spt_track_signature,
       CASE WHEN s.spt_track_signature = 'N' THEN 'Nothing (one holding)'
         ELSE concat_ws(', ',
                CASE WHEN s.spt_track_batch      THEN 'Batch'    END,
                CASE WHEN s.spt_track_mrp        THEN 'MRP'      END,
                CASE WHEN s.spt_track_sale_price THEN 'Sale Price' END,
                CASE WHEN s.spt_track_expiry     THEN 'Expiry'   END,
                CASE WHEN s.spt_track_serial     THEN 'Serial'   END,
                CASE WHEN s.spt_track_supplier   THEN 'Supplier' END)
    END                                        AS spt_tracked_by,
       s.spt_valuation_method,
       s.spt_issue_strategy,
       s.spt_near_expiry_days,
       s.spt_block_expired_sale,
       (SELECT count(*)
       FROM stock.stock_track_policy p
      WHERE p.stp_track_signature = s.spt_track_signature
        AND p.stp_is_deleted = false
        AND (q.company_id IS NULL OR p.stp_company_id = q.company_id))
                                               AS spt_policy_count,
       s.spt_remarks,
       s.spt_is_active
  FROM stock.stock_track_preset s
CROSS JOIN (SELECT NULLIF(ispt_company_id, '')::uuid AS company_id) q
LEFT JOIN public.companys c ON c.comp_id = s.spt_company_id
WHERE s.spt_is_deleted = ispt_is_deleted::boolean
  AND (
        s.spt_company_id = q.company_id
     OR (s.spt_company_id IS NULL
         AND (
               ispt_is_deleted::boolean = true
            OR NOT EXISTS (SELECT 1
                             FROM stock.stock_track_preset o
                            WHERE o.spt_company_id = q.company_id
                              AND o.spt_code       = s.spt_code
                              AND o.spt_is_deleted = false)
         ))
      )
ORDER BY s.spt_sort_order, s.spt_name$seed$)
    ,(99 , 'MAIN LIST - OPENING STOCK', 'Opening stock documents (stock.stock_voucher WHERE svh_voucher_type = ''OPENING'') for one company/branch/acc-year. Totals are read from the header, which fn_svi_refresh_header maintains - the lines are never aggregated here. A CANCELLED voucher stays in the list; only a soft-deleted DRAFT disappears.', NULL              , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT
       v.svh_id,
       v.svh_company_id,
       v.svh_branch_id,
       v.svh_acc_year,
       v.svh_refno,
       v.svh_usr_refno,
       v.svh_doc_date,
       g.gdl_name                         AS godown_name,
       v.svh_line_count,
       v.svh_total_qty,
       v.svh_total_value,
       v.svh_status
  FROM stock.stock_voucher v
  LEFT JOIN inventory.godown_locations g ON g.gdl_id = v.svh_to_godown_id
 WHERE v.svh_company_id   = isvh_company_id::uuid
   AND v.svh_branch_id    = isvh_branch_id::uuid
   AND v.svh_acc_year     = isvh_acc_year::bpchar
   AND v.svh_voucher_type = 'OPENING'
   AND v.svh_is_deleted   = false
   AND (NULLIF(isvh_status, '') IS NULL OR v.svh_status = isvh_status)
   AND (v.svh_doc_date >= NULLIF(isvh_from_date, '')::date OR NULLIF(isvh_from_date, '') IS NULL)
   AND (v.svh_doc_date <= NULLIF(isvh_to_date,   '')::date OR NULLIF(isvh_to_date,   '') IS NULL)
 ORDER BY v.svh_doc_date DESC, v.svh_created_on DESC, v.svh_id DESC$seed$)
    ,(100, 'POPUP - SUPPLIERS', NULL, NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT sup_id, sup_name, sup_short
FROM purchase.suppliers
WHERE sup_is_active = true AND sup_is_deleted = false
ORDER BY sup_name$seed$)
    ,(101, 'MAIN LIST - PHYSICAL STOCK', 'Physical stock count sheets (svh_voucher_type = ''PHYSICAL'').', 'svh_doc_date'    , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT
       v.svh_id,
       v.svh_company_id,
       v.svh_branch_id,
       v.svh_acc_year,
       v.svh_refno,
       v.svh_doc_date,
       g.gdl_name                         AS godown_name,
       (SELECT count(*)
          FROM stock.stock_voucher_item i
         WHERE i.svi_voucher_id = v.svh_id
           AND i.svi_acc_year   = v.svh_acc_year
           AND i.svi_is_deleted = false)  AS svh_line_count,
       (SELECT count(*)
          FROM stock.stock_voucher_item i
         WHERE i.svi_voucher_id = v.svh_id
           AND i.svi_acc_year   = v.svh_acc_year
           AND i.svi_is_deleted = false
           AND COALESCE(i.svi_diff_qty, 0) <> 0) AS variance_lines,
       (SELECT COALESCE(sum(i.svi_diff_qty), 0)
          FROM stock.stock_voucher_item i
         WHERE i.svi_voucher_id = v.svh_id
           AND i.svi_acc_year   = v.svh_acc_year
           AND i.svi_is_deleted = false)  AS net_variance_qty,
       (SELECT COALESCE(sum(l.sml_signed_base_qty * l.sml_cost_rate), 0)
          FROM stock.stock_ledger l
         WHERE l.sml_src_doc_id  = v.svh_id
           AND l.sml_acc_year    = v.svh_acc_year
           AND l.sml_is_deleted  = false
           AND l.sml_is_reversal = false) AS net_variance_value,
       v.svh_status,
       v.svh_freeze_stock,
       r.srm_name                         AS reason_name
  FROM stock.stock_voucher v
  LEFT JOIN inventory.godown_locations g ON g.gdl_id = v.svh_to_godown_id
  LEFT JOIN stock.stock_reason_master  r ON r.srm_id = v.svh_reason_id
 WHERE v.svh_company_id   = isvh_company_id::uuid
   AND v.svh_branch_id    = isvh_branch_id::uuid
   AND v.svh_acc_year     = isvh_acc_year::bpchar
   AND v.svh_voucher_type = 'PHYSICAL'
   AND v.svh_is_deleted   = false
   AND (NULLIF(isvh_status, '') IS NULL OR v.svh_status = isvh_status)
   AND (v.svh_doc_date >= NULLIF(isvh_from_date, '')::date OR NULLIF(isvh_from_date, '') IS NULL)
   AND (v.svh_doc_date <= NULLIF(isvh_to_date,   '')::date OR NULLIF(isvh_to_date,   '') IS NULL)
 ORDER BY v.svh_doc_date DESC, v.svh_created_on DESC, v.svh_id DESC$seed$)
    ,(102, 'POPUP - STOCK REASONS', 'Reason picker for a physical count line (svi_reason_id).', 'srm_name'        , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT srm_id,
       srm_name,
       srm_code,
       srm_direction
  FROM stock.stock_reason_master
 WHERE srm_is_active = true
   AND srm_is_deleted = false
   AND (srm_allowed_txn_types = '{}'
        OR srm_allowed_txn_types && ARRAY['PHYSICAL_PLUS','PHYSICAL_MINUS'])
 ORDER BY srm_sort_order, srm_name$seed$)
    ,(103, 'MAIN LIST - GST RATES', 'GST rates with their cess and override count', NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
	t.tax_id,
	t.tax_name,
	t.tax_code,
	t.tax_taxability, 
	t.tax_rate_perc,
	t.tax_cgst_perc,
	t.tax_sgst_perc,
	t.tax_igst_perc,
	t.tax_cess_basis,
	t.tax_cess_perc,
	t.tax_acess_basis,
	(SELECT count(*) FROM inventory.tax_rate_ledger x WHERE x.trl_tax_id = t.tax_id AND x.trl_is_active AND NOT x.trl_is_deleted) AS ledger_overrides,
	s.tax_name AS supersedes_name,
	t.tax_is_active
FROM inventory.tax_rate_master t
	 LEFT JOIN inventory.tax_rate_master s ON s.tax_id = t.tax_supersedes_id
WHERE NOT t.tax_is_deleted
	AND (NOT itax_is_active OR t.tax_is_active)
ORDER BY t.tax_sort_order, t.tax_name$seed$)
    ,(104, 'POPUP - POSTING ROLES', 'Role picker for the Ledgers tab of the GST rate master (tax_rate_ledger.trl_role). Only roles whose alr_by_rate is true.', 'alr_sort_order'  , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT alr_role,
       alr_label,
       alr_group,
       alr_by_supply
  FROM accounts.acc_ledger_role
 WHERE alr_is_active
   AND alr_by_rate
 ORDER BY alr_sort_order, alr_label$seed$)
    ,(105, 'POPUP - LEDGERS FOR ROLE', 'Ledger picker for the Ledgers tab of the GST rate master, filtered by the row''s posting role (itrl_role). Same rule as dropdown 51.', 'led_name'        , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT l.led_id,
       l.led_name,
       l.led_short,
       g.acc_group_name,
       l.led_ledger_type
  FROM accounts.acc_ledger_master l
  LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
  JOIN accounts.acc_ledger_role r ON r.alr_role = itrl_role
 WHERE l.led_is_active
   AND NOT l.led_is_deleted
   AND l.led_company_id IS NULL
   AND (r.alr_want_type   IS NULL OR l.led_ledger_type    = r.alr_want_type)
   AND (r.alr_want_duty   IS NULL OR l.led_gst_duty_head  = r.alr_want_duty)
   AND (r.alr_want_nature IS NULL OR g.acc_group_nature   = r.alr_want_nature)
 ORDER BY l.led_name$seed$)
    ,(106, 'SETUP - POSTING LEDGER MAP', 'Every active posting role with its current global mapping, local and interstate. One row per role — the Posting Ledgers screen (accounts.acc_ledger_map) builds itself from this.', 'alr_sort_order'  , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT r.alr_role,
       r.alr_label,
       r.alr_group,
       r.alr_sort_order,
       r.alr_by_supply,
       loc.alm_id         AS local_map_id,
       loc.alm_ledger_id  AS local_ledger_id,
       ll.led_name        AS local_ledger_name,
       intr.alm_id        AS inter_map_id,
       intr.alm_ledger_id AS inter_ledger_id,
       il.led_name        AS inter_ledger_name
  FROM accounts.acc_ledger_role r
  LEFT JOIN LATERAL (
        SELECT m.* FROM accounts.acc_ledger_map m
         WHERE m.alm_role = r.alr_role AND NOT m.alm_is_deleted AND m.alm_is_active
           AND m.alm_company_id IS NULL AND m.alm_branch_id IS NULL
           AND (m.alm_supply_nature IS NULL OR m.alm_supply_nature = 'INTRA')
         ORDER BY m.alm_supply_nature NULLS FIRST LIMIT 1) loc ON true
  LEFT JOIN accounts.acc_ledger_master ll ON ll.led_id = loc.alm_ledger_id
  LEFT JOIN LATERAL (
        SELECT m.* FROM accounts.acc_ledger_map m
         WHERE m.alm_role = r.alr_role AND NOT m.alm_is_deleted AND m.alm_is_active
           AND m.alm_company_id IS NULL AND m.alm_branch_id IS NULL
           AND m.alm_supply_nature = 'INTER' LIMIT 1) intr ON true
  LEFT JOIN accounts.acc_ledger_master il ON il.led_id = intr.alm_ledger_id
 WHERE r.alr_is_active
 ORDER BY r.alr_sort_order, r.alr_label$seed$)
    ,(107, 'POPUP - LEDGERS', 'Balance-sheet ledgers for the Opening Balances picker (menu 55)', 'led_name'        , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT l.led_id,
       l.led_name,
       g.acc_group_name,
       g.acc_group_nature,
       CASE WHEN l.led_is_bill_by_bill THEN 'Bill-wise' ELSE '' END AS bill_wise
  FROM accounts.acc_ledger_master l
  INNER JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
 WHERE l.led_is_active = true
   AND l.led_is_deleted = false
   AND g.acc_group_nature IN ('Assets','Liabilities')
   AND (l.led_company_id IS NULL
        OR l.led_company_id = NULLIF('iled_company_id','')::uuid)
 ORDER BY l.led_name$seed$)
    ,(108, 'MAIN LIST - RECEIPTS', 'Receipt vouchers for a company / branch / year. PDC vouchers are excluded — they show under their receipt.', 'Date'            , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT
       h.avh_voucher_id,
       h.avh_company_id,
       h.avh_branch_id,
       h.avh_acc_year,
       h.avh_voucher_refno,
       h.avh_voucher_date,
       p.led_name                       AS party_name,
       h.avh_doc_amount,
       h.avh_adjust_amount,
       (h.avh_doc_amount - h.avh_adjust_amount) AS on_account_amount,
       (SELECT string_agg(DISTINCT t.ttm_display_name, ', ' ORDER BY t.ttm_display_name)
          FROM accounts.acc_tender_detail d
          JOIN accounts.acc_tender_types  t ON t.ttm_type_id = d.td_tender_type_id
         WHERE d.td_src_doc_id = h.avh_voucher_id
           AND d.td_acc_year   = h.avh_acc_year
           AND d.td_is_deleted = false)  AS instruments,
       (SELECT count(*)
          FROM accounts.acc_pdc_register r
         WHERE r.apd_voucher_acc_year = h.avh_acc_year
           AND r.apd_is_deleted = false
           AND r.apd_voucher_id IN (
                 SELECT c.avh_voucher_id FROM accounts.acc_voucher_header c
                  WHERE c.avh_acc_year = h.avh_acc_year
                    AND (c.avh_voucher_id = h.avh_voucher_id
                     OR  c.avh_against_voucher_id = h.avh_voucher_id))) AS pdc_count,
       h.avh_voucher_status
  FROM accounts.acc_voucher_header h
  JOIN accounts.acc_voucher_types  vt ON vt.vchr_type_id = h.avh_voucher_type_id
  JOIN accounts.acc_ledger_master  p  ON p.led_id = h.avh_party_id
  LEFT JOIN accounts.acc_voucher_header rv
         ON rv.avh_voucher_id = h.avh_reversal_voucher_id
        AND rv.avh_acc_year   = h.avh_reversal_acc_year
 WHERE h.avh_company_id = iavh_company_id::uuid
   AND h.avh_branch_id  = iavh_branch_id::uuid
   AND h.avh_acc_year   = iavh_acc_year::bpchar
   AND vt.vchr_type_code = 'Rct'
   AND h.avh_is_deleted = false
   AND h.avh_against_voucher_id IS NULL
   AND (NULLIF(iavh_status, '') IS NULL OR h.avh_voucher_status = iavh_status)
   AND (NULLIF(ifrom_date, '') IS NULL OR h.avh_voucher_date::date >= NULLIF(ifrom_date, '')::date)
   AND (NULLIF(ito_date,   '') IS NULL OR h.avh_voucher_date::date <= NULLIF(ito_date,   '')::date)
 ORDER BY h.avh_voucher_date DESC,
         h.avh_voucher_slno DESC NULLS LAST,
         h.avh_created_on   DESC$seed$)
    ,(109, 'MAIN LIST - RECEIVED CHEQUES', 'Received cheques and mandates for a company / branch / year, with the due bucket computed from the instrument date.', 'Instrument Date' , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
       r.apd_id,
       r.apd_acc_year,
       r.apd_company_id,
       r.apd_branch_id,
       r.apd_instrument_no,
       r.apd_instrument_type,
       r.apd_instrument_date,
       p.led_name                        AS party_name,
       r.apd_amount,
       r.apd_bank_name,
       r.apd_drawer_name,
       r.apd_status,
       CASE
         WHEN r.apd_status <> 'HELD' AND r.apd_status <> 'DEPOSITED' THEN NULL
         WHEN r.apd_instrument_date > CURRENT_DATE                 THEN 'FUTURE'
         WHEN r.apd_instrument_date = CURRENT_DATE                 THEN 'DUE_TODAY'
         WHEN r.apd_instrument_date < CURRENT_DATE - INTERVAL '3 months' THEN 'STALE'
         ELSE 'OVERDUE'
       END                               AS due_bucket,
       r.apd_posting_mode,
       r.apd_deposit_date,
       r.apd_deposit_slip_no,
       b.led_name                        AS deposit_bank_name,
       r.apd_present_count,
       r.apd_clear_date,
       r.apd_bounce_date,
       r.apd_bounce_reason,
       r.apd_bounce_charges,
       rv.avh_voucher_refno              AS receipt_refno,
       cv.avh_voucher_refno              AS clear_refno,
       bv.avh_voucher_refno              AS bounce_refno,
       rep.apd_instrument_no             AS replaced_by_no,
       r.apd_remarks
  FROM accounts.acc_pdc_register    r
  JOIN accounts.acc_ledger_master   p   ON p.led_id = r.apd_party_id
  LEFT JOIN accounts.acc_ledger_master b ON b.led_id = r.apd_bank_ledger_id
  LEFT JOIN accounts.acc_tender_detail t
         ON t.td_id = r.apd_tender_id
        AND t.td_is_deleted = false
  LEFT JOIN accounts.acc_ledger_master cih ON cih.led_id = t.td_tender_ledger_id
  LEFT JOIN accounts.acc_voucher_header rv
         ON rv.avh_voucher_id = r.apd_voucher_id
        AND rv.avh_acc_year   = r.apd_voucher_acc_year
  LEFT JOIN accounts.acc_voucher_header cv
         ON cv.avh_voucher_id = r.apd_clear_voucher_id
        AND cv.avh_acc_year   = r.apd_clear_acc_year
  LEFT JOIN accounts.acc_voucher_header bv
         ON bv.avh_voucher_id = r.apd_bounce_voucher_id
        AND bv.avh_acc_year   = r.apd_bounce_acc_year
  LEFT JOIN accounts.acc_pdc_register rep
         ON rep.apd_id       = r.apd_replaced_by_id
        AND rep.apd_acc_year = r.apd_replaced_by_acc_year
 WHERE r.apd_company_id = iapd_company_id::uuid
   AND r.apd_branch_id  = iapd_branch_id::uuid
   AND r.apd_acc_year   = iapd_acc_year::bpchar
   AND r.apd_tra_type   = 'R'
   AND r.apd_is_deleted = false
   AND (NULLIF(istatus, '') IS NULL
        OR r.apd_status = ANY (string_to_array(istatus, ',')))
   AND (NULLIF(ifrom, '') IS NULL OR r.apd_instrument_date >= NULLIF(ifrom, '')::date)
   AND (NULLIF(ito,   '') IS NULL OR r.apd_instrument_date <= NULLIF(ito,   '')::date)
   AND (NULLIF(ibank_ledger_id, '') IS NULL
        OR r.apd_bank_ledger_id = NULLIF(ibank_ledger_id, '')::uuid)
   AND (NULLIF(iparty_id, '') IS NULL
        OR r.apd_party_id = NULLIF(iparty_id, '')::uuid)
   AND (NULLIF(isearch, '') IS NULL
        OR r.apd_instrument_no ILIKE '%' || isearch || '%'
        OR p.led_name          ILIKE '%' || isearch || '%'
        OR COALESCE(r.apd_drawer_name, '') ILIKE '%' || isearch || '%'
        OR COALESCE(r.apd_bank_name,   '') ILIKE '%' || isearch || '%')
 ORDER BY r.apd_instrument_date ASC, r.apd_created_on ASC$seed$)
    ,(110, 'CUSTOMER - SHIP TO ADDRESSES', 'Ship-to addresses of one customer (accounts.acc_ship_addrs), scoped by isaa_ledger_id.', 'saa_trade_name'  , 'ASC'       , 'Desktop', true , false, 'system', $seed$SELECT
       s.saa_id,
       s.saa_trade_name,
       s.saa_gstin,
       s.saa_addr_type,
       s.saa_contact_name,
       s.saa_addr1,
       s.saa_location,
       s.saa_pin,
       s.saa_state_name,
       s.saa_distance_km,
       s.saa_phone,
       s.saa_is_default,
       s.saa_is_active
  FROM accounts.acc_ship_addrs s
 WHERE s.saa_ledger_id = isaa_ledger_id::uuid
   AND s.saa_is_deleted = false
 ORDER BY s.saa_is_default DESC, s.saa_sort, s.saa_trade_name$seed$)
    ,(111, 'POPUP - BANKS', 'Drawee bank picker for a cheque row (fixed.bank_master). Name is what is stored — td_bank_name is a varchar, not an FK.', 'bnk_name'        , 'ASC'       , 'Desktop', true , false, 'system', $seed$SELECT b.bnk_id,
       b.bnk_name,
       b.bnk_short_name,
       b.bnk_rbi_code
  FROM fixed.bank_master b
 WHERE b.bnk_is_active = true
   AND b.bnk_is_deleted = false
 ORDER BY b.bnk_name$seed$)
    ,(112, 'POPUP - BILL PAYMENT HISTORY', 'Every adjustment that has touched ONE bill — 3.0''s PaymentHistory (grid 699). Scoped by iabj_bill_id + iabj_acc_year.', 'abj_adj_date'    , 'ASC'       , 'Desktop', true , false, 'system', $seed$SELECT a.abj_id,
       a.abj_adj_date,
       COALESCE(h.avh_voucher_refno, a.abj_adj_type)  AS voucher,
       vt.vchr_type_name                              AS voucher_type,
       a.abj_adj_type,
       a.abj_dr_cr,
       a.abj_amount,
       a.abj_settlement_mode,
       t.tnd_name                                     AS tender,
       a.abj_remarks,
       a.abj_created_by,
       a.abj_created_on
  FROM accounts.acc_bill_adjustment a
  LEFT JOIN accounts.acc_voucher_header h
         ON h.avh_voucher_id = a.abj_voucher_id
        AND h.avh_acc_year   = a.abj_voucher_acc_year
  LEFT JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = h.avh_voucher_type_id
  LEFT JOIN accounts.acc_tender_master  t  ON t.tnd_id = a.abj_tender_id
 WHERE a.abj_bill_id  = iabj_bill_id::uuid
   AND a.abj_acc_year = iabj_acc_year::bpchar
   AND a.abj_is_deleted = false
 ORDER BY a.abj_adj_date, a.abj_created_on$seed$)
    ,(113, 'MAIN LIST - BILL DELIVERY', 'Posted sale bills with a delivery still to move (menu 226, plan-qt-sales 1.11). Default = not NA / DELIVERED; idelivery_status narrows to one step; search on customer / bill no / phone.', 'sb_bill_date'    , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT b.sb_id, b.sb_company_id, b.sb_branch_id, b.sb_acc_year,
       b.sb_bill_date, b.sb_bill_refno, b.sb_cust_name, b.sb_cust_place, b.sb_cust_phone,
       b.sb_bill_amt, b.sb_delivery_status, b.sb_delivered_on, b.sb_vehicle_no,
       e.emp_name AS driver_name, b.sb_status, b.sb_created_by
  FROM sales.sale_bill b
  LEFT JOIN public.employee_master e ON e.emp_id = b.sb_driver_id
 WHERE b.sb_company_id = 'icompany_id'::uuid
   AND b.sb_branch_id = 'ibranch_id'::uuid
   AND b.sb_acc_year = 'iacc_year'
   AND b.sb_is_deleted = false
   AND b.sb_status = 'POSTED'
   AND (NULLIF('ifrom_date', '') IS NULL OR b.sb_bill_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR b.sb_bill_date::text <= 'ito_date')
   AND (CASE WHEN NULLIF('idelivery_status', '') IS NULL THEN b.sb_delivery_status NOT IN ('NA', 'DELIVERED')
             WHEN 'idelivery_status' = 'ALL' THEN true
             ELSE b.sb_delivery_status = 'idelivery_status' END)
 ORDER BY b.sb_bill_date DESC, b.sb_bill_datetime DESC$seed$)
    ,(114, 'MAIN LIST - TEMP CREDITS', 'accounts.acc_temp_credit — the who-owes list (menu 257, plan-qt-sales 1.12). Default OPEN + PARTIAL; istatus = one status or ALL; ioverdue_only = true; search on name / mobile / bill no. days_overdue is computed, 0 once the balance is 0.', 'atc_due_date'    , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
       t.atc_id,
       t.atc_company_id,
       t.atc_branch_id,
       t.atc_acc_year,
       t.atc_bill_date,
       t.atc_bill_refno,
       t.atc_name,
       t.atc_mobile,
       t.atc_place,
       t.atc_credit_amount,
       t.atc_balance_amount,
       t.atc_due_date,
       CASE WHEN t.atc_balance_amount > 0 AND t.atc_due_date < CURRENT_DATE
            THEN (CURRENT_DATE - t.atc_due_date) ELSE 0 END AS days_overdue,
       t.atc_status,
       t.atc_promise_date,
       COALESCE(cu.usr_login_name, t.atc_created_by) AS atc_created_by,    
       t.atc_src_doc_id,
       t.atc_abl_id,
       b.abl_party_id AS atc_party_id,
       COALESCE(l.led_name, '') AS atc_party_name
  FROM accounts.acc_temp_credit t
   
   
  LEFT JOIN accounts.acc_bill_balance  b ON b.abl_id = t.atc_abl_id AND b.abl_acc_year = t.atc_abl_acc_year
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = b.abl_party_id
  LEFT JOIN public.user_master        cu ON cu.usr_id::text = t.atc_created_by
 WHERE t.atc_company_id = 'icompany_id'::uuid
   AND (NULLIF('ibranch_id', '') IS NULL OR t.atc_branch_id::text = 'ibranch_id')
   AND t.atc_is_deleted = false
   AND (NULLIF('ifrom_date', '') IS NULL OR t.atc_bill_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR t.atc_bill_date::text <= 'ito_date')
   AND (CASE WHEN NULLIF('istatus', '') IS NULL THEN t.atc_status IN ('OPEN', 'PARTIAL')
             WHEN 'istatus' = 'ALL' THEN true
             ELSE t.atc_status = 'istatus' END)
   AND (NULLIF('ioverdue_only', '') IS NULL OR 'ioverdue_only' <> 'true'
        OR (t.atc_balance_amount > 0 AND t.atc_due_date < CURRENT_DATE))
 ORDER BY t.atc_due_date, t.atc_created_on$seed$)
    ,(115, 'POPUP - RECENT BILLS FOR RE-TENDER', 'Ctrl+F6 picker (plan-qt-sales 1.7b): this device''s bills today, newest first; a typed bill no (search) reaches any bill. Shows how each was tendered (non-voided rows).', 'sb_bill_datetime', 'Descending', 'Desktop', true , false, 'system', $seed$SELECT b.sb_id, b.sb_company_id, b.sb_branch_id, b.sb_acc_year,
       b.sb_bill_refno, b.sb_bill_datetime, b.sb_cust_name, b.sb_bill_amt, b.sb_pay_mode, b.sb_status,
       (SELECT string_agg(coalesce(m.tnd_name, '?') || ' ' || d.td_amount::text, ', ' ORDER BY d.td_row_no)
          FROM accounts.acc_tender_detail d
          LEFT JOIN accounts.acc_tender_master m ON m.tnd_id = d.td_tender_id
         WHERE d.td_src_doc_id = b.sb_id AND d.td_acc_year = b.sb_acc_year
           AND d.td_is_deleted = false AND d.td_is_voided = false) AS tenders
  FROM sales.sale_bill b
 WHERE b.sb_company_id = 'icompany_id'::uuid
   AND b.sb_branch_id = 'ibranch_id'::uuid
   AND b.sb_acc_year = 'iacc_year'
   AND b.sb_is_deleted = false
   AND b.sb_status IN ('POSTED', 'DRAFT')
   AND ((NULLIF('idevice_id', '') IS NULL OR b.sb_device_id::text = 'idevice_id')
            AND (NULLIF('ifrom_date', '') IS NULL OR b.sb_bill_date::text >= 'ifrom_date')
            AND (NULLIF('ito_date', '') IS NULL OR b.sb_bill_date::text <= 'ito_date'))
 ORDER BY b.sb_bill_datetime DESC$seed$)
    ,(116, 'MAIN LIST - DELIVERY CHALLANS', 'Delivery challans (menu 182, TxnMainView). Tokens (send every one; '''' = no bound / all): icompany_id, ibranch_id, iacc_year, ifrom_date, ito_date (yyyy-MM-dd), ifulfil ('''' = all, OPEN = OPEN+PARTIAL, else that status; only a POSTED challan matches), iamber_days, iold_days (the company''s sales.delivery_amber_days / delivery_old_days; '''' or not sent = 7 / 30). days = today minus the challan date; open_pkgs / open_kg = what is still out on a POSTED challan (its lines with sdi_open_qty > 0; 0 on a draft or a cancelled one); age_level '''' / AMBER / RED, only while something is open (plan §5.6: Supply amber past iamber_days and red past iold_days; any other purpose red past DC_RETURN_WINDOW_DAYS from public.statutory_limits, the company row first, on the challan date; no row = never red). sdc_created_by = the creator''s name (user_master display name, else login name, else the stored id, as grid 219); sdc_fulfil_status = ''—'' on a challan that is not POSTED (a draft or a cancelled one). Search on DC no / customer / phone. Newest first.', 'sdc_dc_date'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT
       d.sdc_id,
       d.sdc_company_id,
       d.sdc_branch_id,
       d.sdc_acc_year,
       d.sdc_dc_date,
       d.sdc_dc_refno,
       d.sdc_purpose,
       d.sdc_cust_name,
       d.sdc_cust_place,
       d.sdc_cust_phone,
       d.sdc_tot_items,
       d.sdc_dc_amt,
       d.sdc_status,
       CASE WHEN d.sdc_status <> 'POSTED' THEN '—' ELSE d.sdc_fulfil_status END AS sdc_fulfil_status,
       d.sdc_vehicle_no,
       d.sdc_src_doc_refno,
       COALESCE(NULLIF(us.usr_display_name, ''), us.usr_login_name, d.sdc_created_by) AS sdc_created_by,
       (CURRENT_DATE - d.sdc_dc_date) AS days,
       round(COALESCE(ol.open_pkgs, 0), 3) AS open_pkgs,
       round(COALESCE(ol.open_kg, 0), 3) AS open_kg,
       CASE WHEN d.sdc_status <> 'POSTED' OR COALESCE(ol.open_pkgs, 0) <= 0 THEN ''
            WHEN d.sdc_purpose = 'SUPPLY' THEN
                 CASE WHEN CURRENT_DATE - d.sdc_dc_date > lim.old_days THEN 'RED'
                      WHEN CURRENT_DATE - d.sdc_dc_date > lim.amber_days THEN 'AMBER'
                      ELSE '' END
            WHEN win.window_days IS NOT NULL AND CURRENT_DATE - d.sdc_dc_date > win.window_days THEN 'RED'
            ELSE '' END AS age_level
  FROM sales.sale_dc d
  CROSS JOIN (SELECT COALESCE(substring('iamber_days' FROM '^[0-9]{1,4}$')::integer, 7) AS amber_days,
                     COALESCE(substring('iold_days' FROM '^[0-9]{1,4}$')::integer, 30) AS old_days) lim
  LEFT JOIN LATERAL (SELECT SUM(di.sdi_open_qty) AS open_pkgs,
                            SUM(di.sdi_open_qty * CASE WHEN di.sdi_weight_qty > 0 AND di.sdi_dc_qty > 0
                                                       THEN di.sdi_weight_qty / di.sdi_dc_qty
                                                       ELSE COALESCE(u.iuc_uom_weight, 0) END) AS open_kg
                       FROM sales.sale_dc_item di
                       LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = di.sdi_item_unit_id
                      WHERE d.sdc_status = 'POSTED'
                        AND di.sdi_dc_id = d.sdc_id
                        AND di.sdi_acc_year = d.sdc_acc_year
                        AND di.sdi_is_deleted = false
                        AND di.sdi_open_qty > 0) ol ON true
  LEFT JOIN LATERAL (SELECT s.stl_value AS window_days
                       FROM public.statutory_limits s
                      WHERE d.sdc_purpose <> 'SUPPLY'
                        AND s.stl_code = 'DC_RETURN_WINDOW_DAYS'
                        AND s.stl_is_deleted = false
                        AND s.stl_is_active = true
                        AND (s.stl_company_id IS NULL OR s.stl_company_id = d.sdc_company_id)
                        AND s.stl_applies_to = 'ALL'
                        AND s.stl_aato_class IS NULL
                        AND s.stl_effective_from <= d.sdc_dc_date
                        AND (s.stl_effective_to IS NULL OR s.stl_effective_to >= d.sdc_dc_date)
                      ORDER BY (s.stl_company_id IS NOT NULL) DESC, s.stl_effective_from DESC
                      LIMIT 1) win ON true
  LEFT JOIN public.user_master us ON us.usr_id::text = d.sdc_created_by
 WHERE d.sdc_company_id::text = 'icompany_id'
   AND d.sdc_branch_id::text = 'ibranch_id'
   AND d.sdc_acc_year = 'iacc_year'
   AND d.sdc_is_deleted = false
   AND (NULLIF('ifrom_date', '') IS NULL OR d.sdc_dc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR d.sdc_dc_date::text <= 'ito_date')
   AND (CASE WHEN NULLIF('ifulfil', '') IS NULL THEN true
             WHEN d.sdc_status <> 'POSTED' THEN false
             WHEN 'ifulfil' = 'OPEN' THEN d.sdc_fulfil_status IN ('OPEN', 'PARTIAL')
             ELSE d.sdc_fulfil_status = 'ifulfil' END)
 ORDER BY d.sdc_dc_date DESC, d.sdc_created_on DESC$seed$)
    ,(117, 'TXN MAIN LIST - VOUCHER REGISTER', 'Voucher Register vouchers for a company / branch / year, only the types the user may view. itype_code narrows to one type; '''' = every permitted type. Rev mirrors are not listed (they hang off their original); a CANCELLED original stays listed.', 'Date'            , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT
       h.avh_voucher_id,
       h.avh_company_id,
       h.avh_branch_id,
       h.avh_acc_year,
       vt.vchr_type_code,
       vt.vchr_type_name                AS type_name,
       h.avh_voucher_refno,
       h.avh_voucher_date,
       CASE WHEN vt.vchr_party_mode = 'MANY' AND h.avh_party_id IS NULL THEN '— several —'
            ELSE p.led_name END          AS party_name,
       h.avh_doc_refno,
       h.avh_remarks,
       h.avh_total_debit,
       h.avh_total_credit,
       h.avh_voucher_status,
       rv.avh_voucher_refno             AS reversal_refno
  FROM accounts.acc_voucher_header h
  JOIN accounts.acc_voucher_types  vt ON vt.vchr_type_id = h.avh_voucher_type_id
  JOIN public.user_menus           um ON um.um_menu_id = vt.vchr_menu_id
                                    AND um.um_user_id = iuser_id::uuid
                                    AND um.um_is_deleted = false
                                    AND um.um_can_view = true
  LEFT JOIN accounts.acc_ledger_master p ON p.led_id = h.avh_party_id
  LEFT JOIN accounts.acc_voucher_header rv
         ON rv.avh_voucher_id = h.avh_reversal_voucher_id
        AND rv.avh_acc_year   = h.avh_reversal_acc_year
 WHERE h.avh_company_id = icompany_id::uuid
   AND h.avh_branch_id  = ibranch_id::uuid
   AND h.avh_acc_year   = iacc_year::bpchar
   AND vt.vchr_in_register = true
   AND h.avh_is_deleted = false
   AND (NULLIF(itype_code, '') IS NULL OR vt.vchr_type_code = itype_code)
   AND (NULLIF(ifrom_date, '') IS NULL OR h.avh_voucher_date >= NULLIF(ifrom_date, '')::date)
   AND (NULLIF(ito_date,   '') IS NULL OR h.avh_voucher_date <= NULLIF(ito_date,   '')::date)
 ORDER BY h.avh_voucher_date DESC, h.avh_voucher_slno DESC NULLS LAST, h.avh_created_on DESC$seed$)
    ,(118, 'VOUCHER REGISTER - EXCEPTIONS', 'Register vouchers (Journal, Debit Note, Credit Note) whose bill-wise allocations touch a SALES or PURCHASE bill in the period — a hand-journalled settlement, made visible.', 'Date'            , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT h.avh_voucher_id,
       h.avh_company_id,
       h.avh_branch_id,
       h.avh_acc_year,
       vt.vchr_type_name                AS type_name,
       h.avh_voucher_refno,
       h.avh_voucher_date,
       p.led_name                       AS party_name,
       b.abl_bill_type,
       b.abl_doc_refno                  AS bill_refno,
       j.abj_adj_type,
       j.abj_amount,
       h.avh_voucher_status,
       h.avh_remarks
  FROM accounts.acc_bill_adjustment j
  JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = j.abj_voucher_id AND h.avh_acc_year = j.abj_voucher_acc_year
  JOIN accounts.acc_voucher_types  vt ON vt.vchr_type_id = h.avh_voucher_type_id
  JOIN accounts.acc_bill_balance   b  ON b.abl_id = j.abj_bill_id AND b.abl_acc_year = j.abj_bill_acc_year
  JOIN accounts.acc_ledger_master  p  ON p.led_id = j.abj_party_id
 WHERE h.avh_company_id = icompany_id::uuid
   AND h.avh_branch_id  = ibranch_id::uuid
   AND h.avh_acc_year   = iacc_year::bpchar
   AND vt.vchr_type_code IN ('Jrl', 'DrN', 'CrN')
   AND b.abl_bill_type IN ('SALES', 'PURCHASE')
   AND j.abj_is_deleted = false
   AND j.abj_reversal_of_id IS NULL
   AND h.avh_is_deleted = false
   AND (NULLIF(ifrom_date, '') IS NULL OR h.avh_voucher_date >= NULLIF(ifrom_date, '')::date)
   AND (NULLIF(ito_date,   '') IS NULL OR h.avh_voucher_date <= NULLIF(ito_date,   '')::date)
 ORDER BY h.avh_voucher_date DESC, h.avh_voucher_refno DESC, j.abj_row_no$seed$)
    ,(119, 'POPUP - VOUCHER LEDGERS', 'Voucher Register ledger cell (menus 101-104,163,259-262): ledgers legal on one side of one type. Mirrors GET /vouchers/ledger-pick (share/grids/voucher_ledger_picker.sql). Params ALWAYS sent: icompany_id, itype_code, iside (DR|CR).', 'led_name'        , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT l.led_id,
       l.led_name,
       g.acc_group_name                                              AS group_name,
       CASE WHEN EXISTS (
                WITH RECURSIVE up AS (
                    SELECT x.acc_group_id, x.acc_group_parent_id, lower(x.acc_group_name) AS n, 0 AS d
                      FROM accounts.acc_group_master x WHERE x.acc_group_id = l.led_group_id
                    UNION ALL
                    SELECT p.acc_group_id, p.acc_group_parent_id, lower(p.acc_group_name), up.d + 1
                      FROM up JOIN accounts.acc_group_master p ON p.acc_group_id = up.acc_group_parent_id
                     WHERE up.d < 24)
                SELECT 1 FROM up WHERE up.n IN ('sundry debtors', 'sundry creditors'))
            THEN 'Yes' ELSE '' END                                   AS is_party,
       CASE WHEN l.led_is_bill_by_bill THEN 'Yes' ELSE '' END        AS is_bill_by_bill,
       l.led_tax_id::text                                            AS led_tax_id,
       CASE WHEN l.led_is_tds_applicable THEN 'Yes' ELSE '' END      AS is_tds,
       COALESCE(l.led_tds_nature_of_payment, '')                     AS tds_section,
       COALESCE(l.led_alias, '')                                     AS led_alias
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
   AND COALESCE(l.led_ledger_type, '') NOT IN ('CASH', 'BANK')
   AND NOT EXISTS (
        WITH RECURSIVE up AS (
            SELECT x.acc_group_parent_id, lower(x.acc_group_name) AS n, 0 AS d
              FROM accounts.acc_group_master x WHERE x.acc_group_id = l.led_group_id
            UNION ALL
            SELECT p.acc_group_parent_id, lower(p.acc_group_name), up.d + 1
              FROM up JOIN accounts.acc_group_master p ON p.acc_group_id = up.acc_group_parent_id
             WHERE up.d < 24)
        SELECT 1 FROM up WHERE up.n IN ('cash-in-hand', 'bank accounts', 'bank od a/c'))
   AND NOT EXISTS (SELECT 1 FROM accounts.acc_voucher_types t
                    WHERE t.vchr_type_code = 'itype_code'
                      AND ((t.vchr_nature = 'RECEIPT' AND 'iside' = 'DR')
                        OR (t.vchr_nature = 'PAYMENT' AND 'iside' = 'CR')))
 ORDER BY l.led_name$seed$)
    ,(120, 'MAIN LIST - CHEQUE BOOKS', 'notes (55): our cheque books for a company. ibank_ledger_id narrows to one bank, istatus to ACTIVE / FINISHED / CLOSED; '''' = all.', 'Bank'            , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
       b.acb_id,
       l.led_name AS bank_name,
       b.acb_book_no,
       lpad(b.acb_leaf_from::text, b.acb_leaf_width, '0') AS leaf_from,
       lpad(b.acb_leaf_to::text,   b.acb_leaf_width, '0') AS leaf_to,
       CASE WHEN b.acb_next_leaf > b.acb_leaf_to THEN NULL
            ELSE lpad(b.acb_next_leaf::text, b.acb_leaf_width, '0') END AS next_leaf,
       (b.acb_leaf_to - b.acb_next_leaf + 1)::int AS leaves_left,
       b.acb_status,
       b.acb_remarks
  FROM accounts.acc_cheque_book b
  JOIN accounts.acc_ledger_master l ON l.led_id = b.acb_bank_ledger_id
 WHERE b.acb_company_id = icompany_id::uuid
   AND b.acb_is_deleted = false
   AND (NULLIF(ibank_ledger_id, '') IS NULL OR b.acb_bank_ledger_id = NULLIF(ibank_ledger_id, '')::uuid)
   AND (NULLIF(istatus, '') IS NULL OR b.acb_status = istatus)
 ORDER BY l.led_name, b.acb_leaf_from$seed$)
    ,(121, 'MAIN LIST - ISSUED CHEQUES', 'notes (55): our cheques handed to suppliers (apd_tra_type P) for a company / branch / year. istatus is a CSV of HELD, CLEARED, BOUNCED, CANCELLED, REPLACED; every other token '''' = no bound.', 'Cheque Date'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT p.apd_id,
       p.apd_acc_year,
       p.apd_company_id,
       p.apd_branch_id,
       p.apd_instrument_no,
       p.apd_instrument_date,
       p.apd_received_on AS issued_on,
       p.apd_party_id,
       s.led_name AS party_name,
       p.apd_favouring,
       p.apd_amount,
       p.apd_bank_ledger_id,
       bk.led_name AS bank_name,
       b.acb_book_no,
       p.apd_ac_payee,
       p.apd_status,
       p.apd_clear_date,
       p.apd_bounce_date,
       p.apd_cancel_reason,
       h.avh_voucher_refno,
       vt.vchr_type_code,
       p.apd_print_count,
       CASE WHEN p.apd_status = 'HELD' AND p.apd_instrument_date > CURRENT_DATE THEN 'POST-DATED'
            WHEN p.apd_status = 'HELD' THEN 'OUTSTANDING'
            ELSE p.apd_status END AS state
  FROM accounts.acc_pdc_register p
  JOIN accounts.acc_ledger_master s ON s.led_id = p.apd_party_id
  LEFT JOIN accounts.acc_ledger_master bk ON bk.led_id = p.apd_bank_ledger_id
  LEFT JOIN accounts.acc_cheque_book b ON b.acb_id = p.apd_cheque_book_id
  LEFT JOIN accounts.acc_voucher_header h
         ON h.avh_voucher_id = p.apd_voucher_id AND h.avh_acc_year = p.apd_voucher_acc_year
  LEFT JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = h.avh_voucher_type_id
 WHERE p.apd_company_id = icompany_id::uuid
   AND (NULLIF(ibranch_id, '') IS NULL OR p.apd_branch_id = NULLIF(ibranch_id, '')::uuid)
   AND (NULLIF(iacc_year, '') IS NULL OR p.apd_acc_year = NULLIF(iacc_year, '')::bpchar)
   AND p.apd_tra_type = 'P'
   AND p.apd_is_deleted = false
   AND (NULLIF(istatus, '') IS NULL OR p.apd_status = ANY (string_to_array(istatus, ',')))
   AND (NULLIF(ifrom, '') IS NULL OR p.apd_instrument_date >= NULLIF(ifrom, '')::date)
   AND (NULLIF(ito,   '') IS NULL OR p.apd_instrument_date <= NULLIF(ito,   '')::date)
   AND (NULLIF(ibank_ledger_id, '') IS NULL OR p.apd_bank_ledger_id = NULLIF(ibank_ledger_id, '')::uuid)
   AND (NULLIF(iparty_id, '') IS NULL OR p.apd_party_id = NULLIF(iparty_id, '')::uuid)
   AND (NULLIF(isearch, '') IS NULL OR p.apd_instrument_no ILIKE '%' || isearch || '%'
        OR s.led_name ILIKE '%' || isearch || '%' OR p.apd_favouring ILIKE '%' || isearch || '%')
 ORDER BY p.apd_instrument_date DESC, bk.led_name, p.apd_instrument_no DESC$seed$)
    ,(122, 'TXN MAIN LIST - STOCK ADJUSTMENT', 'Stock adjustments, issues, damage and expiry write-offs, re-lots and bucket moves for a company / branch / year (menu 264). ikind narrows to one kind code (ADJUSTMENT, RELOT, BUCKET_MOVE, ISSUE, DAMAGE, EXPIRY_WRITEOFF); istatus to one status; '''' = all.', 'Date'            , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT
       h.svh_id,
       h.svh_company_id,
       h.svh_branch_id,
       h.svh_acc_year,
       CASE k.kind_code
         WHEN 'ADJUSTMENT'      THEN 'Stock adjustment'
         WHEN 'RELOT'           THEN 'Re-lot'
         WHEN 'BUCKET_MOVE'     THEN 'Move stock'
         WHEN 'ISSUE'           THEN 'Stock issue'
         WHEN 'DAMAGE'          THEN 'Damage write-off'
         WHEN 'EXPIRY_WRITEOFF' THEN 'Expiry write-off'
         ELSE k.kind_code END          AS kind_name,
       h.svh_refno,
       h.svh_usr_refno,
       h.svh_doc_date,
       g.gdl_name                      AS godown_name,
       r.srm_name                      AS reason_name,
       h.svh_line_count,
       h.svh_total_qty,
       h.svh_total_value,
       h.svh_status,
       h.svh_remarks
  FROM stock.stock_voucher h
  CROSS JOIN LATERAL (
    SELECT CASE
             WHEN EXISTS (SELECT 1
                            FROM stock.stock_voucher_item i
                           WHERE i.svi_voucher_id = h.svh_id
                             AND i.svi_acc_year   = h.svh_acc_year
                             AND i.svi_is_deleted = false
                             AND i.svi_to_bucket IS NOT NULL)                       THEN 'BUCKET_MOVE'
             WHEN h.svh_voucher_type = 'ADJUSTMENT'
              AND EXISTS (SELECT 1
                            FROM stock.stock_voucher_item i
                            JOIN stock.stock_reason_master rm
                              ON rm.srm_id = COALESCE(i.svi_reason_id, h.svh_reason_id)
                           WHERE i.svi_voucher_id = h.svh_id
                             AND i.svi_acc_year   = h.svh_acc_year
                             AND i.svi_is_deleted = false
                             AND rm.srm_code IN ('RELOT_OUT', 'RELOT_IN'))           THEN 'RELOT'
             ELSE h.svh_voucher_type END AS kind_code
  ) k
  LEFT JOIN inventory.godown_locations g ON g.gdl_id = COALESCE(h.svh_from_godown_id, h.svh_to_godown_id)
  LEFT JOIN stock.stock_reason_master  r ON r.srm_id = h.svh_reason_id
 WHERE h.svh_company_id = icompany_id::uuid
   AND h.svh_branch_id  = ibranch_id::uuid
   AND h.svh_acc_year   = iacc_year::bpchar
   AND h.svh_voucher_type IN ('ADJUSTMENT', 'ISSUE', 'DAMAGE', 'EXPIRY_WRITEOFF')
   AND COALESCE(h.svh_link_src_module, 'STOCK') = 'STOCK'
   AND h.svh_is_deleted = false
   AND (NULLIF(ikind,   '') IS NULL OR k.kind_code  = ikind)
   AND (NULLIF(istatus, '') IS NULL OR h.svh_status = istatus)
   AND (NULLIF(ifrom_date, '') IS NULL OR h.svh_doc_date >= NULLIF(ifrom_date, '')::date)
   AND (NULLIF(ito_date,   '') IS NULL OR h.svh_doc_date <= NULLIF(ito_date,   '')::date)
 ORDER BY h.svh_doc_date DESC, h.svh_created_on DESC, h.svh_id DESC$seed$)
    ,(123, 'MAIN LIST - PAYMENTS', 'Payment vouchers (menu 100) for a company / branch / year. PDC vouchers are excluded — they show under their payment.', 'Date'            , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT
       h.avh_voucher_id,
       h.avh_company_id,
       h.avh_branch_id,
       h.avh_acc_year,
       h.avh_voucher_refno,
       h.avh_voucher_date,
       p.led_name                       AS party_name,
       h.avh_doc_amount,
       h.avh_adjust_amount,
       (h.avh_doc_amount - h.avh_adjust_amount) AS on_account_amount,
       (SELECT string_agg(DISTINCT t.ttm_display_name, ', ' ORDER BY t.ttm_display_name)
          FROM accounts.acc_tender_detail d
          JOIN accounts.acc_tender_types  t ON t.ttm_type_id = d.td_tender_type_id
         WHERE d.td_src_doc_id = h.avh_voucher_id
           AND d.td_acc_year   = h.avh_acc_year
           AND d.td_is_deleted = false)  AS instruments,
       (SELECT count(*)
          FROM accounts.acc_pdc_register r
         WHERE r.apd_voucher_acc_year = h.avh_acc_year
           AND r.apd_is_deleted = false
           AND r.apd_voucher_id IN (
                 SELECT c.avh_voucher_id FROM accounts.acc_voucher_header c
                  WHERE c.avh_acc_year = h.avh_acc_year
                    AND (c.avh_voucher_id = h.avh_voucher_id
                     OR  c.avh_against_voucher_id = h.avh_voucher_id))) AS pdc_count,
       h.avh_voucher_status
  FROM accounts.acc_voucher_header h
  JOIN accounts.acc_voucher_types  vt ON vt.vchr_type_id = h.avh_voucher_type_id
  JOIN accounts.acc_ledger_master  p  ON p.led_id = h.avh_party_id
  LEFT JOIN accounts.acc_voucher_header rv
         ON rv.avh_voucher_id = h.avh_reversal_voucher_id
        AND rv.avh_acc_year   = h.avh_reversal_acc_year
 WHERE h.avh_company_id = iavh_company_id::uuid
   AND h.avh_branch_id  = iavh_branch_id::uuid
   AND h.avh_acc_year   = iavh_acc_year::bpchar
   AND vt.vchr_type_code = 'Pmt'
   AND h.avh_is_deleted = false
   AND h.avh_against_voucher_id IS NULL
   AND (NULLIF(iavh_status, '') IS NULL OR h.avh_voucher_status = iavh_status)
   AND (NULLIF(ifrom_date, '') IS NULL OR h.avh_voucher_date::date >= NULLIF(ifrom_date, '')::date)
   AND (NULLIF(ito_date,   '') IS NULL OR h.avh_voucher_date::date <= NULLIF(ito_date,   '')::date)
 ORDER BY h.avh_voucher_date DESC,
         h.avh_voucher_slno DESC NULLS LAST,
         h.avh_created_on   DESC$seed$)
    ,(125, 'MAIN LIST - APP THEMES', 'App Themes master list (menu "App Themes" under Configuration). theme/plan-app-theme.md §2.5', 'thm_id'          , 'Ascending' , 'Desktop', true , false, 'system', $seed$
SELECT
    t.thm_id,
    t.thm_name,
    t.thm_base,
    t.thm_is_default,
    t.thm_is_active,
    t.thm_is_deleted,
    (SELECT count(*)
       FROM public.companys c
      WHERE c.comp_stylesheet_id = t.thm_id
        AND COALESCE(c.comp_is_deleted, false) = false)  AS thm_used_by,
    t.thm_remarks,
    t.thm_modified_on
FROM public.app_theme_master t
ORDER BY t.thm_id
$seed$)
    ,(126, 'POPUP - TXN HISTORY', 'public.txn_status_log — one document''s status trail (who, when, from→to, device, remarks), for TxnHistoryDialog. Params idoc_id / iacc_year / icompany_id. notes 80.', 'tsl_seq_no'       , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT l.tsl_id,
       l.tsl_seq_no,
       initcap(replace(lower(l.tsl_event), '_', ' ')) AS tsl_event_text,
       CASE WHEN l.tsl_from_status IS NULL OR l.tsl_from_status = l.tsl_to_status
            THEN l.tsl_to_status
            ELSE l.tsl_from_status || ' → ' || l.tsl_to_status END AS tsl_status_text,
       to_char(l.tsl_changed_on, 'DD-MM-YYYY HH12:MI:SS AM') AS tsl_changed_at,
       COALESCE(u.usr_login_name, NULLIF(btrim(l.tsl_created_by), ''), '') AS tsl_user_name,
       COALESCE(d.dev_device_name, '') AS tsl_device_name,
       COALESCE(l.tsl_remarks, '') AS tsl_remarks,
       l.tsl_src_doc_refno,
       l.tsl_src_doc_type
FROM public.txn_status_log l
LEFT JOIN public.user_master   u ON u.usr_id = l.tsl_changed_by
                                AND l.tsl_changed_by <> '00000000-0000-0000-0000-000000000000'
LEFT JOIN fixed.device_master  d ON d.dev_id = l.tsl_device_id
WHERE l.tsl_src_doc_id::text = 'idoc_id'
  AND l.tsl_acc_year = 'iacc_year'
  AND l.tsl_company_id::text = 'icompany_id'
  AND NOT l.tsl_is_deleted$seed$)
    ,(127, 'MAIN LIST - GST PROVIDERS', 'GST Providers list (menu 269). notes 79', NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    p.gpv_id,
    p.gpv_code,
    p.gpv_name,
    (SELECT count(*) FROM public.gst_provider_service s
      WHERE s.gps_gpv_id = p.gpv_id AND NOT s.gps_is_deleted) AS service_count,
    (SELECT count(*) FROM public.gst_provider_endpoint e
       JOIN public.gst_provider_service s ON s.gps_id = e.gpe_gps_id
      WHERE s.gps_gpv_id = p.gpv_id AND NOT e.gpe_is_deleted AND NOT s.gps_is_deleted) AS endpoint_count,
    (SELECT count(*) FROM public.gst_provider_error_map m
      WHERE m.gem_gpv_id = p.gpv_id AND NOT m.gem_is_deleted) AS error_map_count,
    (SELECT count(*) FROM public.gst_company_credential c
      WHERE c.gcc_gpv_id = p.gpv_id AND NOT c.gcc_is_deleted) AS credential_count,
    p.gpv_is_active
FROM public.gst_provider p
WHERE p.gpv_is_deleted = igpv_is_deleted
ORDER BY p.gpv_is_active DESC, p.gpv_code$seed$)
    ,(128, 'GST PROVIDER - SERVICES', 'Services of one provider (menu 269 form). notes 79', NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    s.gps_id,
    s.gps_service,
    s.gps_environment,
    s.gps_base_url,
    s.gps_auth_scheme,
    s.gps_token_ttl_minutes,
    s.gps_payload_encryption,
    (SELECT count(*) FROM public.gst_provider_endpoint e
      WHERE e.gpe_gps_id = s.gps_id AND NOT e.gpe_is_deleted) AS endpoint_count,
    s.gps_is_active
FROM public.gst_provider_service s
WHERE s.gps_gpv_id::text = 'igpv_id'
  AND NOT s.gps_is_deleted
ORDER BY s.gps_service, s.gps_environment DESC$seed$)
    ,(129, 'GST PROVIDER - ENDPOINTS', 'Endpoints of one provider service (menu 269 form). notes 79', NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    e.gpe_id,
    e.gpe_action,
    e.gpe_http_method,
    e.gpe_path_template,
    e.gpe_query_template,
    e.gpe_is_idempotent,
    (SELECT count(*) FROM public.gst_provider_field_map f
      WHERE f.gfm_gpe_id = e.gpe_id AND NOT f.gfm_is_deleted) AS field_map_count,
    e.gpe_timeout_ms,
    e.gpe_is_active
FROM public.gst_provider_endpoint e
WHERE e.gpe_gps_id::text = 'igps_id'
  AND NOT e.gpe_is_deleted
ORDER BY e.gpe_action, e.gpe_http_method$seed$)
    ,(130, 'GST PROVIDER - ERROR MAP', 'Error map of one provider (menu 269 form). notes 79', NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    m.gem_id,
    COALESCE(m.gem_service, '(all)') AS gem_service,
    m.gem_their_code,
    m.gem_our_code,
    m.gem_treat_as,
    m.gem_is_retryable,
    m.gem_should_reauth,
    m.gem_recovery_action,
    m.gem_message
FROM public.gst_provider_error_map m
WHERE m.gem_gpv_id::text = 'igpv_id'
  AND NOT m.gem_is_deleted
ORDER BY m.gem_service NULLS FIRST, m.gem_their_code$seed$)
    ,(131, 'MAIN LIST - GST CREDENTIALS', 'GST Credentials list (menu 270). Non-secret columns only (no _enc). notes 79', NULL              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT
    c.gcc_id,
    co.comp_name,
    COALESCE(b.br_gstin_no, co.comp_gstin_no) AS gstin,
    COALESCE(b.br_name, '(all branches)') AS br_name,
    p.gpv_code,
    COALESCE(c.gcc_service, '(all services)') AS gcc_service,
    c.gcc_environment,
    c.gcc_priority,
    c.gcc_login_id,
    c.gcc_last_verified_on,
    c.gcc_last_error_message,
    c.gcc_is_active
FROM public.gst_company_credential c
JOIN public.companys co ON co.comp_id = c.gcc_company_id
JOIN public.gst_provider p ON p.gpv_id = c.gcc_gpv_id
LEFT JOIN public.branch_master b ON b.br_id = c.gcc_branch_id
WHERE c.gcc_is_deleted = igcc_is_deleted
ORDER BY co.comp_name, c.gcc_environment, c.gcc_service NULLS FIRST, c.gcc_priority$seed$)
    ,(132, 'POPUP - TEMP CREDIT HISTORY', 'One temp credit''s whole story, oldest first: the bill''s status trail (txn_status_log by atc_src_doc_id), credit given (acc_temp_credit), follow-ups (audit_log acc_temp_credit), receipts / write-offs / reversals (acc_bill_adjustment on atc_abl_id). Params iatc_id / iacc_year / icompany_id. Sort th_sort.', 'th_sort'          , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT t.atc_id::text || ':given' AS th_key,
       to_char(t.atc_created_on, 'YYYYMMDDHH24MISSUS') || '2' AS th_sort,
       to_char(t.atc_created_on, 'DD-MM-YYYY HH12:MI:SS AM') AS th_when,
       'Credit given' AS th_event,
       concat_ws(' · ', t.atc_name, t.atc_mobile, NULLIF(t.atc_place, ''),
                 t.atc_days || ' days, due ' || to_char(t.atc_due_date, 'DD-MM-YYYY')) AS th_detail,
       t.atc_credit_amount AS th_amount,
       COALESCE(cu.usr_login_name, t.atc_created_by, '') AS th_user,
       t.atc_bill_refno AS th_ref,
       'CREDIT' AS th_kind
FROM accounts.acc_temp_credit t
LEFT JOIN public.user_master cu ON cu.usr_id::text = t.atc_created_by
WHERE t.atc_id::text = 'iatc_id'
  AND t.atc_acc_year = 'iacc_year'
  AND t.atc_company_id::text = 'icompany_id'
UNION ALL
SELECT l.tsl_id::text,
       to_char(l.tsl_changed_on, 'YYYYMMDDHH24MISSUS') || '1',
       to_char(l.tsl_changed_on, 'DD-MM-YYYY HH12:MI:SS AM'),
       'Bill ' || lower(replace(l.tsl_event, '_', ' ')),
       concat_ws(' · ',
                 CASE WHEN l.tsl_from_status IS NULL OR l.tsl_from_status = l.tsl_to_status
                      THEN l.tsl_to_status
                      ELSE l.tsl_from_status || ' → ' || l.tsl_to_status END,
                 NULLIF(btrim(l.tsl_remarks), '')),
       NULL::numeric,
       COALESCE(lu.usr_login_name, NULLIF(btrim(l.tsl_created_by), ''), ''),
       l.tsl_src_doc_refno,
       'BILL'
FROM public.txn_status_log l
JOIN accounts.acc_temp_credit t ON t.atc_src_doc_id = l.tsl_src_doc_id
                               AND t.atc_acc_year = l.tsl_acc_year
LEFT JOIN public.user_master lu ON lu.usr_id = l.tsl_changed_by
                               AND l.tsl_changed_by <> '00000000-0000-0000-0000-000000000000'
WHERE t.atc_id::text = 'iatc_id'
  AND t.atc_acc_year = 'iacc_year'
  AND t.atc_company_id::text = 'icompany_id'
  AND NOT l.tsl_is_deleted
UNION ALL
SELECT a.log_id::text,
       to_char(a.log_date, 'YYYYMMDDHH24MISSUS') || '3',
       to_char(a.log_date, 'DD-MM-YYYY HH12:MI:SS AM'),
       CASE WHEN a.log_notes ILIKE 'Follow-up%' THEN 'Follow-up'
            ELSE initcap(a.log_action::text) END,
       concat_ws(' · ',
                 NULLIF(btrim(regexp_replace(COALESCE(a.log_notes, ''), '^Follow-up recorded:\s*', '')), ''),
                 'promise ' || to_char((a.log_modified_record ->> 'atcPromiseDate')::date, 'DD-MM-YYYY')),
       NULL::numeric,
       COALESCE(au.usr_login_name, ''),
       a.log_display_name,
       'FOLLOWUP'
FROM audit.audit_log a
JOIN accounts.acc_temp_credit t ON a.log_pk = t.atc_id::text
LEFT JOIN public.user_master au ON au.usr_id = a.log_user_id
WHERE a.log_table_name = 'acc_temp_credit'
  AND t.atc_id::text = 'iatc_id'
  AND t.atc_acc_year = 'iacc_year'
  AND t.atc_company_id::text = 'icompany_id'
UNION ALL
SELECT j.abj_id::text,
       to_char(j.abj_created_on, 'YYYYMMDDHH24MISSUS') || '4',
       to_char(j.abj_created_on, 'DD-MM-YYYY HH12:MI:SS AM'),
       CASE WHEN j.abj_reversal_of_id IS NOT NULL OR j.abj_amount < 0 THEN 'Reversed'
            WHEN j.abj_tender_id IS NOT NULL       THEN 'Paid with the bill'
            WHEN j.abj_adj_type = 'ALLOCATION'     THEN 'Received'
            WHEN j.abj_adj_type = 'WRITEOFF'       THEN 'Written off'
            WHEN j.abj_adj_type = 'NOTE_ADJUST'    THEN 'Credit note set-off'
            WHEN j.abj_adj_type = 'ADVANCE_ADJUST' THEN 'Advance set-off'
            ELSE initcap(replace(j.abj_adj_type, '_', ' ')) END,
       concat_ws(' · ',
                 COALESCE(v.avh_voucher_refno, v.avh_voucher_no::text),
                 NULLIF(j.abj_settlement_mode, ''),
                 NULLIF(btrim(COALESCE(j.abj_reversal_reason, j.abj_remarks, '')), '')),
       j.abj_amount,
       COALESCE(ju.usr_login_name, ''),
       COALESCE(v.avh_voucher_refno, v.avh_voucher_no::text, ''),
       CASE WHEN j.abj_tender_id IS NOT NULL THEN 'COUNTER' ELSE 'SETTLE' END
FROM accounts.acc_bill_adjustment j
JOIN accounts.acc_temp_credit t ON j.abj_bill_id = t.atc_abl_id
                               AND j.abj_bill_acc_year = t.atc_abl_acc_year
LEFT JOIN accounts.acc_voucher_header v ON v.avh_voucher_id = j.abj_voucher_id
                                       AND v.avh_acc_year = j.abj_voucher_acc_year
LEFT JOIN public.user_master ju ON ju.usr_id = j.abj_user_id
WHERE t.atc_id::text = 'iatc_id'
  AND t.atc_acc_year = 'iacc_year'
  AND t.atc_company_id::text = 'icompany_id'
  AND NOT j.abj_is_deleted$seed$)
    ,(133, 'MAIN LIST - TILL COUNTERS', 'accounts.till_counter of one branch for the Till Masters screen (menu 275, Counters tab). Live session = OPEN/SUSPENDED/COUNTING/PENDING_APPROVAL, which is what keeps the counter busy.', 'tcn_sort_order'   , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT c.tcn_id, c.tcn_code, c.tcn_name, c.tcn_kind, c.tcn_drawer_mode,
       c.tcn_device_id, COALESCE(d.dev_device_name, '') AS device_name,
       COALESCE(d.dev_device_type, '') AS device_type,
       c.tcn_safe_id, COALESCE(s.tsf_code || ' · ' || s.tsf_name, '') AS safe_name,
       c.tcn_default_float, c.tcn_cash_alert_limit, c.tcn_cash_block_limit, c.tcn_z_last_no,
       c.tcn_requires_session, c.tcn_sort_order, COALESCE(c.tcn_remarks, '') AS tcn_remarks, c.tcn_is_active,
       COALESCE((SELECT ss.tss_session_no FROM accounts.till_session ss
                  WHERE ss.tss_counter_id = c.tcn_id AND ss.tss_is_deleted = false AND ss.tss_status IN ('OPEN','SUSPENDED','COUNTING','PENDING_APPROVAL')
                  ORDER BY ss.tss_opened_on DESC LIMIT 1), '') AS live_session_no,
       COALESCE((SELECT COALESCE(u.usr_full_name, u.usr_login_name) FROM accounts.till_session ss
                   JOIN public.user_master u ON u.usr_id = ss.tss_operator_id
                  WHERE ss.tss_counter_id = c.tcn_id AND ss.tss_is_deleted = false AND ss.tss_status IN ('OPEN','SUSPENDED','COUNTING','PENDING_APPROVAL')
                  ORDER BY ss.tss_opened_on DESC LIMIT 1), '') AS live_operator,
       (SELECT count(*) FROM accounts.till_session ss
         WHERE ss.tss_counter_id = c.tcn_id AND ss.tss_is_deleted = false
           AND ss.tss_opened_on > now() - interval '30 days') AS sessions_30d,
       COALESCE((SELECT to_char(max(ss.tss_closed_on), 'DD-MM-YYYY HH12:MI AM') FROM accounts.till_session ss
                  WHERE ss.tss_counter_id = c.tcn_id AND ss.tss_is_deleted = false), '') AS last_closed
  FROM accounts.till_counter c
  LEFT JOIN fixed.device_master d ON d.dev_id = c.tcn_device_id
  LEFT JOIN accounts.till_safe s ON s.tsf_id = c.tcn_safe_id
 WHERE c.tcn_is_deleted = false
   AND c.tcn_company_id::text = 'icompany_id'
   AND c.tcn_branch_id::text = 'ibranch_id'
   AND ('iinactive' = 'true' OR c.tcn_is_active)
 ORDER BY c.tcn_sort_order, c.tcn_code$seed$)
    ,(134, 'MAIN LIST - TILL REASONS', 'accounts.till_reason for the Till Masters screen (menu 275, Reasons tab): shipped rows (company NULL) plus this company''s. overridden = a shipped row this company has its own copy of (same category + code). used_30d / used_amount_30d from till_cash_movement and till_variance.', 'trs_category'     , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT r.trs_id, COALESCE(r.trs_company_id::text, '') AS trs_company_id, r.trs_category, r.trs_code,
       r.trs_name, r.trs_ledger_id, COALESCE(l.led_name, '') AS ledger_name,
       r.trs_needs_note, r.trs_needs_ref, r.trs_max_amount, r.trs_sort_order, r.trs_is_active,
       (r.trs_company_id IS NULL) AS shipped,
       (r.trs_company_id IS NULL AND EXISTS (SELECT 1 FROM accounts.till_reason o
                                             WHERE o.trs_company_id::text = 'icompany_id' AND o.trs_is_deleted = false
                                               AND o.trs_category = r.trs_category
                                               AND upper(o.trs_code) = upper(r.trs_code))) AS overridden,
       (SELECT count(*) FROM accounts.till_cash_movement m
         WHERE m.tcm_reason_id = r.trs_id AND m.tcm_is_deleted = false AND m.tcm_created_on > now() - interval '30 days')
     + (SELECT count(*) FROM accounts.till_variance v
         WHERE v.tvr_reason_id = r.trs_id AND v.tvr_is_deleted = false AND v.tvr_created_on > now() - interval '30 days') AS used_30d,
       COALESCE((SELECT sum(m.tcm_amount) FROM accounts.till_cash_movement m
                  WHERE m.tcm_reason_id = r.trs_id AND m.tcm_is_deleted = false AND m.tcm_status = 'POSTED'
                    AND m.tcm_created_on > now() - interval '30 days'), 0) AS used_amount_30d
  FROM accounts.till_reason r
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = r.trs_ledger_id
 WHERE r.trs_is_deleted = false
   AND (r.trs_company_id IS NULL OR r.trs_company_id::text = 'icompany_id')
   AND ('icategory' = '' OR r.trs_category = 'icategory')
    
   AND ('iinactive' = 'true'
        OR (r.trs_is_active
            AND NOT (r.trs_company_id IS NULL AND EXISTS (SELECT 1 FROM accounts.till_reason o
                                                         WHERE o.trs_company_id::text = 'icompany_id' AND o.trs_is_deleted = false
                                                           AND o.trs_category = r.trs_category
                                                           AND upper(o.trs_code) = upper(r.trs_code)))))
 ORDER BY r.trs_category, r.trs_sort_order, r.trs_code$seed$)
    ,(135, 'MAIN LIST - TILL DENOMINATIONS', 'accounts.till_denomination for the Till Masters screen (menu 275, Denominations tab): shipped rows (company NULL) plus this company''s. used = some till_count_line names it (value / kind / currency lock).', 'tdn_sort_order'   , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT d.tdn_id, COALESCE(d.tdn_company_id::text, '') AS tdn_company_id, d.tdn_currency, d.tdn_value,
       d.tdn_kind, d.tdn_label, d.tdn_bundle_qty, d.tdn_sort_order,
       COALESCE(to_char(d.tdn_valid_to, 'YYYY-MM-DD'), '') AS tdn_valid_to, d.tdn_is_active,
       (d.tdn_company_id IS NULL) AS shipped,
       (d.tdn_company_id IS NULL AND EXISTS (SELECT 1 FROM accounts.till_denomination o
                                             WHERE o.tdn_company_id::text = 'icompany_id' AND o.tdn_is_deleted = false
                                               AND o.tdn_currency = d.tdn_currency AND o.tdn_kind = d.tdn_kind
                                               AND o.tdn_value = d.tdn_value)) AS overridden,
       EXISTS (SELECT 1 FROM accounts.till_count_line x WHERE x.tcl_denomination_id = d.tdn_id) AS used
  FROM accounts.till_denomination d
 WHERE d.tdn_is_deleted = false
   AND (d.tdn_company_id IS NULL OR d.tdn_company_id::text = 'icompany_id')
    
    
   AND ('iinactive' = 'true'
        OR (d.tdn_is_active
            AND NOT (d.tdn_company_id IS NULL AND EXISTS (SELECT 1 FROM accounts.till_denomination o
                                                         WHERE o.tdn_company_id::text = 'icompany_id' AND o.tdn_is_deleted = false
                                                           AND o.tdn_currency = d.tdn_currency AND o.tdn_kind = d.tdn_kind
                                                           AND o.tdn_value = d.tdn_value))))
 ORDER BY d.tdn_currency, d.tdn_sort_order, d.tdn_value DESC$seed$)
    ,(136, 'MAIN LIST - TILL SAFES', 'accounts.till_safe of one branch for the Till Masters screen (menu 275, Safes tab). Balance is derived from POSTED till_cash_movement rows (in: DROP, PICKUP, CLOSE_HANDOVER, SAFE_TRANSFER to it; out: FLOAT_ISSUE, TOP_UP, REMIT, SAFE_TRANSFER from it). Counters = those pointing here, plus those with no safe when this is the default.', 'tsf_code'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT s.tsf_id, s.tsf_code, s.tsf_name, s.tsf_ledger_id, COALESCE(l.led_name, '') AS ledger_name,
       s.tsf_insured_limit, s.tsf_is_default, s.tsf_is_drop_safe, COALESCE(s.tsf_remarks, '') AS tsf_remarks, s.tsf_is_active,
       COALESCE((SELECT string_agg(c.tcn_code, ' ' ORDER BY c.tcn_sort_order, c.tcn_code)
                   FROM accounts.till_counter c
                  WHERE c.tcn_is_deleted = false AND c.tcn_branch_id = s.tsf_branch_id
                    AND (c.tcn_safe_id = s.tsf_id OR (c.tcn_safe_id IS NULL AND s.tsf_is_default))), '') AS counter_codes,
       (SELECT count(*) FROM accounts.till_counter c
         WHERE c.tcn_is_deleted = false AND c.tcn_branch_id = s.tsf_branch_id
           AND (c.tcn_safe_id = s.tsf_id OR (c.tcn_safe_id IS NULL AND s.tsf_is_default))) AS counter_count,
       COALESCE((SELECT sum(CASE
                    WHEN m.tcm_kind IN ('D' || 'ROP', 'PICKUP', 'CLOSE_HANDOVER') AND m.tcm_safe_id = s.tsf_id THEN m.tcm_amount
                    WHEN m.tcm_kind = 'SAFE_TRANSFER' AND m.tcm_to_safe_id = s.tsf_id THEN m.tcm_amount
                    WHEN m.tcm_kind IN ('FLOAT_ISSUE', 'TOP_UP', 'REMIT', 'SAFE_TRANSFER') AND m.tcm_safe_id = s.tsf_id THEN -m.tcm_amount
                    ELSE 0 END)
                   FROM accounts.till_cash_movement m
                  WHERE (m.tcm_safe_id = s.tsf_id OR m.tcm_to_safe_id = s.tsf_id)
                    AND m.tcm_status = 'POSTED' AND m.tcm_is_deleted = false), 0) AS balance,
       COALESCE((SELECT to_char(k.tct_counted_on, 'DD-MM-YYYY HH12:MI AM') FROM accounts.till_count k
                  WHERE k.tct_safe_id = s.tsf_id AND k.tct_session_id IS NULL AND k.tct_is_deleted = false
                  ORDER BY k.tct_counted_on DESC LIMIT 1), '') AS last_count,
       COALESCE((SELECT to_char(m.tcm_doc_date, 'DD-MM-YYYY') || ' · ' || to_char(m.tcm_amount, 'FM99,99,99,990.00')
                   FROM accounts.till_cash_movement m
                  WHERE m.tcm_safe_id = s.tsf_id AND m.tcm_kind = 'REMIT' AND m.tcm_status = 'POSTED' AND m.tcm_is_deleted = false
                  ORDER BY m.tcm_doc_date DESC, m.tcm_created_on DESC LIMIT 1), '') AS last_remit
  FROM accounts.till_safe s
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = s.tsf_ledger_id
 WHERE s.tsf_is_deleted = false
   AND s.tsf_company_id::text = 'icompany_id'
   AND s.tsf_branch_id::text = 'ibranch_id'
   AND ('iinactive' = 'true' OR s.tsf_is_active)
 ORDER BY s.tsf_code$seed$)
    ,(137, 'MAIN LIST - EXPENSE VOUCHERS', 'Expense vouchers (ExpV, menu 277) for a company / branch / year: what was spent, on which heads, paid by which tenders.', 'Date'             , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT h.avh_voucher_id,
       h.avh_company_id,
       h.avh_branch_id,
       h.avh_acc_year,
       h.avh_voucher_refno,
       h.avh_voucher_date,
       COALESCE(p.led_name, h.avh_remarks) AS paid_to,
       (SELECT string_agg(l.led_name, ', ' ORDER BY (x.e->>'rowNo')::int)
          FROM jsonb_array_elements(COALESCE(h.avh_draft_lines->'lines', '[]'::jsonb)) AS x(e)
          JOIN accounts.acc_ledger_master l ON l.led_id = (x.e->>'ledgerId')::uuid) AS expense_heads,
       h.avh_doc_amount,
       (SELECT string_agg(DISTINCT t.ttm_display_name, ', ' ORDER BY t.ttm_display_name)
          FROM accounts.acc_tender_detail d
          JOIN accounts.acc_tender_types  t ON t.ttm_type_id = d.td_tender_type_id
         WHERE d.td_src_doc_type = 'EXPENSE'
           AND d.td_src_doc_id   = h.avh_voucher_id
           AND d.td_acc_year     = h.avh_acc_year
           AND (d.td_is_deleted = false OR h.avh_voucher_status = 'CANCELLED')) AS tenders,
       h.avh_doc_refno                  AS gst_bill_no,
       h.avh_doc_date                   AS gst_bill_date,
       s.tss_session_no                 AS session_no,
       h.avh_voucher_status,
       h.avh_usr_refno,
       h.avh_remarks,
       rv.avh_voucher_refno             AS reversal_refno,
       h.avh_created_by,
       h.avh_created_on
  FROM accounts.acc_voucher_header h
  JOIN accounts.acc_voucher_types  vt ON vt.vchr_type_id = h.avh_voucher_type_id
  LEFT JOIN accounts.acc_ledger_master p ON p.led_id = h.avh_party_id
  LEFT JOIN accounts.till_session s
         ON s.tss_id = h.avh_session_id AND s.tss_acc_year = h.avh_acc_year
  LEFT JOIN accounts.acc_voucher_header rv
         ON rv.avh_voucher_id = h.avh_reversal_voucher_id
        AND rv.avh_acc_year   = h.avh_reversal_acc_year
 WHERE h.avh_company_id = iavh_company_id::uuid
   AND h.avh_branch_id  = iavh_branch_id::uuid
   AND h.avh_acc_year   = iavh_acc_year::bpchar
   AND vt.vchr_type_code = 'ExpV'
   AND h.avh_is_deleted = false
   AND (NULLIF(iavh_status, '') IS NULL OR h.avh_voucher_status = iavh_status)
   AND (NULLIF(ifrom_date, '') IS NULL OR h.avh_voucher_date::date >= NULLIF(ifrom_date, '')::date)
   AND (NULLIF(ito_date,   '') IS NULL OR h.avh_voucher_date::date <= NULLIF(ito_date,   '')::date)
 ORDER BY h.avh_voucher_date DESC,
         h.avh_voucher_slno DESC NULLS LAST,
         h.avh_created_on   DESC$seed$)
    ,(138, 'MAIN LIST - TENDER SETTLEMENTS', 'Provider payouts imported for a company / branch / year (menu 278): totals, match counts, the TSet.', 'Payout Date'      , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT i.asi_id,
       i.asi_acc_year,
       i.asi_company_id,
       i.asi_branch_id,
       i.asi_payout_date,
       i.asi_payout_ref,
       i.asi_provider,
       i.asi_source,
       m.tnd_name                                   AS tender_name,
       i.asi_file_name,
       i.asi_line_count,
       i.asi_total_gross,
       i.asi_total_fee,
       i.asi_total_tax,
       i.asi_total_net,
       (SELECT count(*) FROM accounts.acc_settlement_line l
         WHERE l.asl_import_id = i.asi_id AND l.asl_acc_year = i.asi_acc_year
           AND l.asl_kind IN ('SALE','REFUND','CHARGEBACK') AND l.asl_match_status = 'MATCHED')    AS matched_count,
       (SELECT count(*) FROM accounts.acc_settlement_line l
         WHERE l.asl_import_id = i.asi_id AND l.asl_acc_year = i.asi_acc_year
           AND l.asl_kind IN ('SALE','REFUND','CHARGEBACK') AND l.asl_match_status = 'SUGGESTED')  AS suggested_count,
       (SELECT count(*) FROM accounts.acc_settlement_line l
         WHERE l.asl_import_id = i.asi_id AND l.asl_acc_year = i.asi_acc_year
           AND l.asl_kind IN ('SALE','REFUND','CHARGEBACK') AND l.asl_match_status = 'UNMATCHED')  AS unmatched_count,
       i.asi_status,
       v.avh_voucher_refno                          AS voucher_refno,
       to_char(i.asi_imported_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') AS asi_imported_on,
       i.asi_void_reason,
       i.asi_notes
  FROM accounts.acc_settlement_import i
  LEFT JOIN accounts.acc_tender_master m ON m.tnd_id = i.asi_tender_id
  LEFT JOIN accounts.acc_voucher_header v
         ON v.avh_voucher_id = i.asi_voucher_id AND v.avh_acc_year = i.asi_voucher_acc_year
 WHERE i.asi_company_id = iasi_company_id::uuid
   AND i.asi_branch_id  = iasi_branch_id::uuid
   AND i.asi_acc_year   = iasi_acc_year::bpchar
   AND i.asi_is_deleted = false
   AND (NULLIF(iasi_status, '') IS NULL OR i.asi_status = iasi_status)
   AND (NULLIF(ifrom_date, '') IS NULL OR i.asi_payout_date >= NULLIF(ifrom_date, '')::date)
   AND (NULLIF(ito_date,   '') IS NULL OR i.asi_payout_date <= NULLIF(ito_date,   '')::date)
 ORDER BY i.asi_payout_date DESC, i.asi_imported_on DESC$seed$)
    ,(139, 'TENDER SETTLEMENT - LINES', 'One payout''s provider lines (iasi_id, iasi_acc_year): kind, amounts, what each matched and how.', 'Row'              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT l.asl_id,
       l.asl_acc_year,
       l.asl_row_no,
       l.asl_kind,
       to_char(l.asl_txn_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') AS asl_txn_on,
       l.asl_terminal_id,
       l.asl_vpa,
       m.tnd_name                                   AS tender_name,
       l.asl_ref_no,
       l.asl_auth_code,
       l.asl_card_last4,
       l.asl_payer,
       l.asl_gross_amount,
       l.asl_fee_amount,
       l.asl_tax_amount,
       l.asl_net_amount,
       l.asl_match_status,
       l.asl_match_rule,
       t.td_src_doc_type,
       COALESCE(b.sb_bill_refno, h.avh_voucher_refno) AS doc_refno,
       t.td_total_amt                               AS row_amount,
       l.asl_amount_diff,
       l.asl_resolution,
       l.asl_notes,
       l.asl_td_id,
       l.asl_td_acc_year
  FROM accounts.acc_settlement_line l
  LEFT JOIN accounts.acc_tender_master m ON m.tnd_id = l.asl_tender_id
  LEFT JOIN accounts.acc_tender_detail t ON t.td_id = l.asl_td_id AND t.td_acc_year = l.asl_td_acc_year
  LEFT JOIN sales.sale_bill b
         ON t.td_src_doc_type = 'SALE_BILL' AND b.sb_id = t.td_src_doc_id AND b.sb_acc_year = t.td_acc_year
  LEFT JOIN accounts.acc_voucher_header h
         ON h.avh_voucher_id = t.td_src_doc_id AND h.avh_acc_year = t.td_acc_year
 WHERE l.asl_import_id = iasi_id::uuid
   AND l.asl_acc_year  = iasi_acc_year::bpchar
 ORDER BY l.asl_row_no$seed$)
    ,(140, 'TENDER SETTLEMENT - NOT RECEIVED', 'Non-cash plan §6.1: card / UPI / wallet rows of POSTED documents still PENDING (or PARTIAL) past the expected settlement + grace days (igrace_days, '''' = 2). A row with no expected date (saved PENDING by the client) is due from its document date.', 'Expected On'      , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT t.td_id,
       t.td_acc_year,
       t.td_company_id,
       t.td_branch_id,
       m.tnd_name                                   AS tender_name,
       t.td_doc_date,
       t.td_expected_settle_on,
       (current_date - COALESCE(t.td_expected_settle_on, t.td_doc_date)) AS days_overdue,
       t.td_src_doc_type,
       COALESCE(b.sb_bill_refno, h.avh_voucher_refno) AS doc_refno,
       s.tss_session_no                             AS session_no,
       u.usr_login_name                             AS cashier,
       t.td_total_amt,
       t.td_settle_amount,
       (t.td_total_amt - COALESCE(t.td_settle_amount, 0)) AS outstanding,
       t.td_ref_no,
       t.td_auth_code,
       t.td_card_last4,
       t.td_settle_status
  FROM accounts.acc_tender_detail t
  JOIN accounts.acc_tender_master m ON m.tnd_id = t.td_tender_id
  LEFT JOIN sales.sale_bill b
         ON t.td_src_doc_type = 'SALE_BILL' AND b.sb_id = t.td_src_doc_id AND b.sb_acc_year = t.td_acc_year
  LEFT JOIN sales.sale_return r
         ON t.td_src_doc_type = 'SALE_RETURN' AND r.sr_id = t.td_src_doc_id AND r.sr_acc_year = t.td_acc_year
  LEFT JOIN accounts.acc_voucher_header h
         ON t.td_voucher_id IS NOT NULL AND h.avh_voucher_id = t.td_voucher_id
  LEFT JOIN accounts.till_session s ON s.tss_id = t.td_session_id AND s.tss_acc_year = t.td_acc_year
  LEFT JOIN public.user_master u ON u.usr_id = t.td_user_id
 WHERE t.td_company_id = itd_company_id::uuid
   AND t.td_branch_id  = itd_branch_id::uuid
   AND t.td_settle_status IN ('PENDING','PARTIAL')
   AND t.td_is_deleted = false AND t.td_is_voided = false
   AND t.td_dr_cr = 'DR'
   AND COALESCE(t.td_expected_settle_on, t.td_doc_date) + COALESCE(NULLIF(igrace_days, '')::int, 2) < current_date
   AND (NULLIF(itender_id, '') IS NULL OR t.td_tender_id = NULLIF(itender_id, '')::uuid)
   AND CASE t.td_src_doc_type
         WHEN 'SALE_BILL'   THEN b.sb_status = 'POSTED'
         WHEN 'SALE_RETURN' THEN r.sr_status = 'POSTED'
         ELSE h.avh_voucher_status = 'POSTED' AND h.avh_is_deleted = false
       END
 ORDER BY COALESCE(t.td_expected_settle_on, t.td_doc_date), t.td_doc_date$seed$)
    ,(141, 'TENDER SETTLEMENT - UNEXPLAINED', 'Non-cash plan §6.2: SALE lines of a provider statement that no tender row explains (money, no bill) — resolve them.', 'Txn On'           , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT l.asl_id,
       l.asl_acc_year,
       i.asi_id,
       i.asi_payout_date,
       i.asi_payout_ref,
       i.asi_provider,
       i.asi_status,
       m.tnd_name                                   AS tender_name,
       l.asl_row_no,
       to_char(l.asl_txn_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') AS asl_txn_on,
       l.asl_terminal_id,
       l.asl_vpa,
       l.asl_ref_no,
       l.asl_auth_code,
       l.asl_card_last4,
       l.asl_payer,
       l.asl_gross_amount,
       l.asl_net_amount,
       (current_date - i.asi_payout_date)           AS age_days
  FROM accounts.acc_settlement_line l
  JOIN accounts.acc_settlement_import i
    ON i.asi_id = l.asl_import_id AND i.asi_acc_year = l.asl_acc_year
  LEFT JOIN accounts.acc_tender_master m ON m.tnd_id = l.asl_tender_id
 WHERE i.asi_company_id = iasi_company_id::uuid
   AND i.asi_branch_id  = iasi_branch_id::uuid
   AND i.asi_is_deleted = false
   AND i.asi_status <> 'VOIDED'
   AND l.asl_match_status = 'UNMATCHED'
   AND l.asl_kind = 'SALE'
 ORDER BY l.asl_txn_on NULLS LAST, l.asl_row_no$seed$)
    ,(142, 'TENDER SETTLEMENT - DUPLICATE REFS', 'Non-cash plan §3.2: live money-in rows sharing a UPI / wallet reference, or a card approval code + last 4 + amount, across the company (ifrom_date / ito_date on the document date).', 'Reference'        , 'Ascending' , 'Desktop', true , false, 'system', $seed$WITH live AS (
  SELECT t.*, y.ttm_type_name
    FROM accounts.acc_tender_detail t
    JOIN accounts.acc_tender_types y ON y.ttm_type_id = t.td_tender_type_id
   WHERE t.td_company_id = itd_company_id::uuid
     AND t.td_is_deleted = false AND t.td_is_voided = false
     AND t.td_dr_cr = 'DR'
     AND (NULLIF(ifrom_date, '') IS NULL OR t.td_doc_date >= NULLIF(ifrom_date, '')::date)
     AND (NULLIF(ito_date,   '') IS NULL OR t.td_doc_date <= NULLIF(ito_date,   '')::date)
), keyed AS (
  SELECT live.*,
         CASE
           WHEN ttm_type_name IN ('UPI','WALLET') AND NULLIF(btrim(td_ref_no), '') IS NOT NULL
             THEN 'REF ' || upper(btrim(td_ref_no))
           WHEN ttm_type_name = 'CARD' AND NULLIF(btrim(td_auth_code), '') IS NOT NULL
             THEN 'AUTH ' || upper(btrim(td_auth_code)) || ' …' || COALESCE(td_card_last4, '????') || ' ' || td_total_amt::text
         END AS dup_key
    FROM live
)
SELECT k.td_id,
       k.td_acc_year,
       k.td_branch_id,
       k.dup_key,
       count(*) OVER (PARTITION BY k.td_tender_id, k.dup_key) AS dup_count,
       m.tnd_name                                   AS tender_name,
       k.td_doc_date,
       k.td_src_doc_type,
       COALESCE(b.sb_bill_refno, h.avh_voucher_refno) AS doc_refno,
       k.td_total_amt,
       k.td_ref_no,
       k.td_auth_code,
       k.td_card_last4,
       s.tss_session_no                             AS session_no,
       to_char(k.td_created_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') AS td_created_on
  FROM keyed k
  JOIN accounts.acc_tender_master m ON m.tnd_id = k.td_tender_id
  LEFT JOIN sales.sale_bill b
         ON k.td_src_doc_type = 'SALE_BILL' AND b.sb_id = k.td_src_doc_id AND b.sb_acc_year = k.td_acc_year
  LEFT JOIN accounts.acc_voucher_header h
         ON h.avh_voucher_id = k.td_src_doc_id AND h.avh_acc_year = k.td_acc_year
  LEFT JOIN accounts.till_session s ON s.tss_id = k.td_session_id AND s.tss_acc_year = k.td_acc_year
 WHERE k.dup_key IS NOT NULL
   AND (k.td_tender_id, k.dup_key) IN (
         SELECT td_tender_id, dup_key FROM keyed
          WHERE dup_key IS NOT NULL
          GROUP BY td_tender_id, dup_key HAVING count(*) > 1)
 ORDER BY k.dup_key, k.td_created_on$seed$)
    ,(143, 'TENDER SETTLEMENT - SUSPENSE', 'Non-cash plan §6.3: every leg on the Tender suspense ledger (role TENDER_SUSPENSE) of a company / branch, with the document that put it there — the balance must reach zero.', 'Date'             , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT v.av_voucher_id,
       v.av_acc_year,
       h.avh_voucher_date,
       h.avh_voucher_refno,
       vt.vchr_type_code,
       h.avh_src_doc_type,
       h.avh_src_doc_id,
       CASE WHEN v.av_dr_cr = 'DR' THEN v.av_amount END AS debit,
       CASE WHEN v.av_dr_cr = 'CR' THEN v.av_amount END AS credit,
       h.avh_voucher_status,
       s.tss_session_no                             AS session_no,
       h.avh_remarks
  FROM accounts.acc_vouchers v
  JOIN accounts.acc_voucher_header h
    ON h.avh_voucher_id = v.av_voucher_id AND h.avh_acc_year = v.av_acc_year
  JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = h.avh_voucher_type_id
  LEFT JOIN accounts.till_session s ON s.tss_id = h.avh_session_id AND s.tss_acc_year = h.avh_acc_year
 WHERE h.avh_company_id = iavh_company_id::uuid
   AND h.avh_branch_id  = iavh_branch_id::uuid
   AND h.avh_is_deleted = false
   AND h.avh_voucher_status IN ('POSTED','CANCELLED')
   AND v.av_is_deleted = false
   AND v.av_ledger_id IN (
         SELECT x.alm_ledger_id FROM accounts.acc_ledger_map x
          WHERE x.alm_role = 'TENDER_SUSPENSE' AND x.alm_is_deleted = false AND x.alm_is_active
            AND (x.alm_company_id IS NULL OR x.alm_company_id = iavh_company_id::uuid))
   AND (NULLIF(ifrom_date, '') IS NULL OR h.avh_voucher_date >= NULLIF(ifrom_date, '')::date)
   AND (NULLIF(ito_date,   '') IS NULL OR h.avh_voucher_date <= NULLIF(ito_date,   '')::date)
 ORDER BY h.avh_voucher_date, h.avh_voucher_slno NULLS LAST, v.av_row_no$seed$)
    ,(144, 'MAIN LIST - TILL SESSIONS', 'accounts.till_session of one branch over a business-date range, for the Till Sessions list (S6, menu 273). istatus = a status or ''''; ivariance = SHORT / EXCESS / PENDING / NONE / TO_APPROVE or ''''.', 'tss_opened_on'    , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT s.tss_id, s.tss_company_id, s.tss_branch_id, s.tss_acc_year, s.tss_session_no,
       to_char(s.tss_business_date, 'DD-MM-YYYY') AS business_date, s.tss_opened_on,
       c.tcn_code AS counter_code, c.tcn_name AS counter_name,
       COALESCE(u.usr_full_name, u.usr_login_name) AS cashier,
       to_char(s.tss_opened_on, 'HH12:MI AM') AS opened_at,
       COALESCE(to_char(s.tss_closed_on, 'HH12:MI AM'), '') AS closed_at,
       round((extract(epoch FROM (COALESCE(s.tss_closed_on, s.tss_billing_ended_on, now()) - s.tss_opened_on)) / 3600)::numeric, 1) AS hours,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_bill_count
            ELSE (SELECT count(*) FROM sales.sale_bill b WHERE b.sb_session_id = s.tss_id AND b.sb_is_deleted = false
                     AND b.sb_status = 'POSTED') END AS bills,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_net_sales END AS net_sales,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_expected ELSE (SELECT v.tvr_expected FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1) END AS cash_expected,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_counted ELSE (SELECT v.tvr_counted FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1) END AS cash_counted,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_variance ELSE (SELECT v.tvr_variance FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1) END AS cash_variance,
       replace(COALESCE((SELECT v.tvr_treatment FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1), ''), 'WITHIN_TOLERANCE', 'WITHIN TOL.') AS treatment,
       concat_ws(' · ',
         CASE WHEN s.tss_count_attempts > 1 THEN 'RECOUNT' END,
         CASE WHEN s.tss_force_closed THEN 'FORCE CLOSED' END,
         CASE WHEN s.tss_float_variance <> 0 THEN 'FLOAT ' || to_char(s.tss_float_variance, 'FM999999990.00') END,
         CASE WHEN s.tss_noncash_variance <> 0 THEN 'NONCASH ' || to_char(s.tss_noncash_variance, 'FM999999990.00') END,
         CASE WHEN s.tss_reopen_count > 0 THEN 'REOPENED' END) AS flags,
       COALESCE(s.tss_z_no::text, '') AS z_no,
       COALESCE((SELECT CASE WHEN bool_or(m.tcm_receipt_status = 'AWAITING') THEN 'TO APPROVE'
                WHEN bool_or(COALESCE(m.tcm_received_amount, 0) <> m.tcm_amount) THEN 'DIFFERENCE'
                ELSE 'APPROVED' END
          FROM accounts.till_cash_movement m
         WHERE m.tcm_session_id = s.tss_id AND m.tcm_status = 'POSTED' AND m.tcm_is_deleted = false
           AND m.tcm_receipt_status IS NOT NULL
        HAVING count(*) > 0), '') AS cash_receipt,
       replace(s.tss_status, '_', ' ') AS status_text, s.tss_status
  FROM accounts.till_session s
  JOIN accounts.till_counter c ON c.tcn_id = s.tss_counter_id
  LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
 WHERE s.tss_is_deleted = false
   AND s.tss_company_id::text = 'icompany_id'
   AND s.tss_branch_id::text = 'ibranch_id'
   AND (NULLIF('ifrom_date', '') IS NULL OR s.tss_business_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR s.tss_business_date::text <= 'ito_date')
   AND (NULLIF('istatus', '') IS NULL OR s.tss_status = 'istatus')
   AND (NULLIF('ivariance', '') IS NULL
        OR ('ivariance' = 'SHORT'   AND COALESCE(CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_variance
                                                      ELSE (SELECT v.tvr_variance FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1) END, 0) < 0)
        OR ('ivariance' = 'EXCESS'  AND COALESCE(CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_variance
                                                      ELSE (SELECT v.tvr_variance FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1) END, 0) > 0)
        OR ('ivariance' = 'PENDING' AND (s.tss_status = 'PENDING_APPROVAL' OR s.tss_variance_status = 'PENDING'))
        OR ('ivariance' = 'NONE'    AND s.tss_status = 'CLOSED' AND COALESCE(s.tss_cash_variance, 0) = 0)
        OR ('ivariance' = 'TO_APPROVE' AND (SELECT CASE WHEN bool_or(m.tcm_receipt_status = 'AWAITING') THEN 'TO APPROVE'
                WHEN bool_or(COALESCE(m.tcm_received_amount, 0) <> m.tcm_amount) THEN 'DIFFERENCE'
                ELSE 'APPROVED' END
          FROM accounts.till_cash_movement m
         WHERE m.tcm_session_id = s.tss_id AND m.tcm_status = 'POSTED' AND m.tcm_is_deleted = false
           AND m.tcm_receipt_status IS NOT NULL
        HAVING count(*) > 0) = 'TO APPROVE'))
 ORDER BY s.tss_business_date DESC, s.tss_opened_on DESC$seed$)
    ,(145, 'TILL SESSION EVENTS', 'accounts.till_event of one till session, oldest first — the Ctrl+H history of the Till Sessions list (S6). itss_id.', 'tev_event_on'     , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT e.tev_id, e.tev_event_on, to_char(e.tev_event_on, 'HH12:MI:SS AM') AS te_time,
       e.tev_event_code, COALESCE(e.tev_src_refno, '') AS te_ref,
       e.tev_amount, COALESCE(u.usr_full_name, u.usr_login_name, '') AS te_user,
       COALESCE(r.trs_name, '') AS te_reason,
       COALESCE(e.tev_payload::text, '') AS te_payload
  FROM accounts.till_event e
  LEFT JOIN public.user_master u ON u.usr_id = e.tev_user_id
  LEFT JOIN accounts.till_reason r ON r.trs_id = e.tev_reason_id
 WHERE e.tev_session_id::text = 'itss_id'
 ORDER BY e.tev_event_on, e.tev_created_on$seed$)
    ,(146, 'TILL SESSION BILLS', 'Bills and returns of one till session for the Session Cockpit (S5) — itss_id. Returns are negative.', 'tb_time'          , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT b.sb_id AS tb_id, 'BILL' AS tb_kind, b.sb_bill_refno AS tb_refno,
       COALESCE(b.sb_bill_datetime, b.sb_created_on) AS tb_time,
       to_char(COALESCE(b.sb_bill_datetime, b.sb_created_on), 'HH12:MI AM') AS tb_clock,
       COALESCE(b.sb_cust_name, '') AS tb_party, b.sb_bill_amt AS tb_amount, b.sb_status AS tb_status
  FROM sales.sale_bill b
 WHERE b.sb_session_id::text = 'itss_id' AND b.sb_is_deleted = false
UNION ALL
SELECT r.sr_id, 'RETURN', r.sr_return_refno, r.sr_return_datetime, to_char(r.sr_return_datetime, 'HH12:MI AM'),
       COALESCE(r.sr_cust_name, ''), -r.sr_return_amt, r.sr_status
  FROM sales.sale_return r
 WHERE r.sr_session_id::text = 'itss_id' AND r.sr_is_deleted = false
 ORDER BY 4$seed$)
    ,(147, 'TILL SESSION MONEY DOCS', 'The money documents of one till session for the Session Cockpit (S5): its own movements (float, drop, paid in, pickup, top-up, hand-over) and the receipts / payments / expense vouchers posted in it. itss_id.', 'md_time'          , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT m.tcm_id AS md_id, m.tcm_created_on AS md_time, to_char(m.tcm_created_on, 'HH12:MI AM') AS md_clock,
       m.tcm_doc_no AS md_doc, m.tcm_kind AS md_kind, m.tcm_amount AS md_amount,
       concat_ws(' · ', NULLIF(r.trs_name, ''), NULLIF(m.tcm_party_name, ''),
                 CASE WHEN m.tcm_bag_no IS NOT NULL THEN 'bag ' || m.tcm_bag_no || COALESCE(' / ' || m.tcm_seal_no, '') END) AS md_detail,
       COALESCE(ub.usr_full_name, ub.usr_login_name, m.tcm_created_by, '') AS md_by,
       COALESCE(uw.usr_full_name, uw.usr_login_name, '') AS md_witness, m.tcm_status AS md_status
  FROM accounts.till_cash_movement m
  LEFT JOIN accounts.till_reason r ON r.trs_id = m.tcm_reason_id
  LEFT JOIN public.user_master ub ON ub.usr_id = m.tcm_done_by
  LEFT JOIN public.user_master uw ON uw.usr_id = m.tcm_witness_by
 WHERE m.tcm_session_id::text = 'itss_id' AND m.tcm_is_deleted = false
UNION ALL
SELECT h.avh_voucher_id, h.avh_created_on, to_char(h.avh_created_on, 'HH12:MI AM'),
       COALESCE(h.avh_voucher_refno, h.avh_voucher_no::text), upper(t.vchr_type_name), h.avh_doc_amount,
       COALESCE(l.led_name, ''), COALESCE(u.usr_full_name, u.usr_login_name, ''), '', h.avh_voucher_status
  FROM accounts.acc_voucher_header h
  JOIN accounts.acc_voucher_types t ON t.vchr_type_id = h.avh_voucher_type_id
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = h.avh_party_id
  LEFT JOIN public.user_master u ON u.usr_id = h.avh_user_id
 WHERE h.avh_session_id::text = 'itss_id' AND h.avh_is_deleted = false
   AND t.vchr_type_code IN ('Rct', 'RcpV', 'Pmt', 'PmtV', 'ExpV', 'ARc')
 ORDER BY 2$seed$)
    ,(148, 'TILL SESSION COUNTS', 'Every count attempt of one till session (till_count), kept never overwritten — Session Cockpit (S5). itss_id.', 'tct_counted_on'   , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT c.tct_id, c.tct_counted_on, c.tct_attempt_no, c.tct_kind, to_char(c.tct_counted_on, 'HH12:MI AM') AS tc_clock,
       c.tct_total_counted, c.tct_expected, CASE WHEN c.tct_is_blind THEN 'yes' ELSE 'no' END AS tc_blind,
       COALESCE(u.usr_full_name, u.usr_login_name, c.tct_created_by, '') AS tc_by,
       CASE WHEN c.tct_is_final THEN 'final' ELSE '' END AS tc_final
  FROM accounts.till_count c
  LEFT JOIN public.user_master u ON u.usr_id = c.tct_counted_by
 WHERE c.tct_session_id::text = 'itss_id' AND c.tct_is_deleted = false AND c.tct_kind IN ('OPEN', 'CLOSE', 'RECOUNT')
 ORDER BY c.tct_counted_on$seed$)
    ,(149, 'MAIN LIST - TILL BUSINESS DAYS', 'accounts.till_business_day of one branch over a date range, newest first — the List tab of the Business Day screen (menu 274). Session figures are live sums of the day''s sessions.', 'tbd_business_date', 'Descending', 'Desktop', true , false, 'system', $seed$SELECT d.tbd_id, d.tbd_company_id, d.tbd_branch_id, d.tbd_acc_year, d.tbd_business_date,
       to_char(d.tbd_business_date, 'DD-MM-YYYY') AS bd_date, d.tbd_status,
       to_char(d.tbd_opened_on, 'HH12:MI AM') AS bd_opened, COALESCE(to_char(d.tbd_closed_on, 'HH12:MI AM'), '') AS bd_closed,
       (SELECT count(*) FROM accounts.till_session s WHERE s.tss_day_id = d.tbd_id AND s.tss_is_deleted = false) AS bd_sessions,
       (SELECT count(*) FROM accounts.till_session s WHERE s.tss_day_id = d.tbd_id AND s.tss_is_deleted = false
           AND s.tss_status = 'CLOSED') AS bd_closed_sessions,
       (SELECT COALESCE(sum(s.tss_net_sales), 0) FROM accounts.till_session s WHERE s.tss_day_id = d.tbd_id
           AND s.tss_is_deleted = false AND s.tss_status = 'CLOSED') AS bd_net_sales,
       (SELECT COALESCE(sum(s.tss_cash_variance), 0) FROM accounts.till_session s WHERE s.tss_day_id = d.tbd_id
           AND s.tss_is_deleted = false AND s.tss_status = 'CLOSED') AS bd_cash_variance,
       COALESCE(d.tbd_z_no::text, '') AS bd_z, d.tbd_reopen_count
  FROM accounts.till_business_day d
 WHERE d.tbd_is_deleted = false
   AND d.tbd_company_id::text = 'icompany_id'
   AND d.tbd_branch_id::text = 'ibranch_id'
   AND (NULLIF('ifrom_date', '') IS NULL OR d.tbd_business_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR d.tbd_business_date::text <= 'ito_date')
 ORDER BY d.tbd_business_date DESC$seed$)
    ,(150, 'TILL DAY SESSIONS', 'The sessions of one business day for the Business Day screen (menu 274) — the Till Sessions list SQL (grid 144) with the slim S8 column set.', 'tss_opened_on'    , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT s.tss_id, s.tss_company_id, s.tss_branch_id, s.tss_acc_year, s.tss_session_no,
       to_char(s.tss_business_date, 'DD-MM-YYYY') AS business_date, s.tss_opened_on,
       c.tcn_code AS counter_code, c.tcn_name AS counter_name,
       COALESCE(u.usr_full_name, u.usr_login_name) AS cashier,
       to_char(s.tss_opened_on, 'HH12:MI AM') AS opened_at,
       COALESCE(to_char(s.tss_closed_on, 'HH12:MI AM'), '') AS closed_at,
       round((extract(epoch FROM (COALESCE(s.tss_closed_on, s.tss_billing_ended_on, now()) - s.tss_opened_on)) / 3600)::numeric, 1) AS hours,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_bill_count
            ELSE (SELECT count(*) FROM sales.sale_bill b WHERE b.sb_session_id = s.tss_id AND b.sb_is_deleted = false
                     AND b.sb_status = 'POSTED') END AS bills,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_net_sales END AS net_sales,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_expected ELSE (SELECT v.tvr_expected FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1) END AS cash_expected,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_counted ELSE (SELECT v.tvr_counted FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1) END AS cash_counted,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_variance ELSE (SELECT v.tvr_variance FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1) END AS cash_variance,
       replace(COALESCE((SELECT v.tvr_treatment FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1), ''), 'WITHIN_TOLERANCE', 'WITHIN TOL.') AS treatment,
       concat_ws(' · ',
         CASE WHEN s.tss_count_attempts > 1 THEN 'RECOUNT' END,
         CASE WHEN s.tss_force_closed THEN 'FORCE CLOSED' END,
         CASE WHEN s.tss_float_variance <> 0 THEN 'FLOAT ' || to_char(s.tss_float_variance, 'FM999999990.00') END,
         CASE WHEN s.tss_noncash_variance <> 0 THEN 'NONCASH ' || to_char(s.tss_noncash_variance, 'FM999999990.00') END,
         CASE WHEN s.tss_reopen_count > 0 THEN 'REOPENED' END) AS flags,
       COALESCE(s.tss_z_no::text, '') AS z_no,
       COALESCE((SELECT CASE WHEN bool_or(m.tcm_receipt_status = 'AWAITING') THEN 'TO APPROVE'
                WHEN bool_or(COALESCE(m.tcm_received_amount, 0) <> m.tcm_amount) THEN 'DIFFERENCE'
                ELSE 'APPROVED' END
          FROM accounts.till_cash_movement m
         WHERE m.tcm_session_id = s.tss_id AND m.tcm_status = 'POSTED' AND m.tcm_is_deleted = false
           AND m.tcm_receipt_status IS NOT NULL
        HAVING count(*) > 0), '') AS cash_receipt,
       replace(s.tss_status, '_', ' ') AS status_text, s.tss_status
  FROM accounts.till_session s
  JOIN accounts.till_counter c ON c.tcn_id = s.tss_counter_id
  LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
 WHERE s.tss_is_deleted = false
   AND s.tss_company_id::text = 'icompany_id'
   AND s.tss_branch_id::text = 'ibranch_id'
   AND (NULLIF('ifrom_date', '') IS NULL OR s.tss_business_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR s.tss_business_date::text <= 'ito_date')
   AND (NULLIF('istatus', '') IS NULL OR s.tss_status = 'istatus')
   AND (NULLIF('ivariance', '') IS NULL
        OR ('ivariance' = 'SHORT'   AND COALESCE(CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_variance
                                                      ELSE (SELECT v.tvr_variance FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1) END, 0) < 0)
        OR ('ivariance' = 'EXCESS'  AND COALESCE(CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_variance
                                                      ELSE (SELECT v.tvr_variance FROM accounts.till_variance v
          WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage <> 'OPEN' AND v.tvr_tender_type_id = 1
          ORDER BY v.tvr_created_on DESC LIMIT 1) END, 0) > 0)
        OR ('ivariance' = 'PENDING' AND (s.tss_status = 'PENDING_APPROVAL' OR s.tss_variance_status = 'PENDING'))
        OR ('ivariance' = 'NONE'    AND s.tss_status = 'CLOSED' AND COALESCE(s.tss_cash_variance, 0) = 0)
        OR ('ivariance' = 'TO_APPROVE' AND (SELECT CASE WHEN bool_or(m.tcm_receipt_status = 'AWAITING') THEN 'TO APPROVE'
                WHEN bool_or(COALESCE(m.tcm_received_amount, 0) <> m.tcm_amount) THEN 'DIFFERENCE'
                ELSE 'APPROVED' END
          FROM accounts.till_cash_movement m
         WHERE m.tcm_session_id = s.tss_id AND m.tcm_status = 'POSTED' AND m.tcm_is_deleted = false
           AND m.tcm_receipt_status IS NOT NULL
        HAVING count(*) > 0) = 'TO APPROVE'))
 ORDER BY (COALESCE((SELECT CASE WHEN bool_or(m.tcm_receipt_status = 'AWAITING') THEN 'TO APPROVE'
                WHEN bool_or(COALESCE(m.tcm_received_amount, 0) <> m.tcm_amount) THEN 'DIFFERENCE'
                ELSE 'APPROVED' END
          FROM accounts.till_cash_movement m
         WHERE m.tcm_session_id = s.tss_id AND m.tcm_status = 'POSTED' AND m.tcm_is_deleted = false
           AND m.tcm_receipt_status IS NOT NULL
        HAVING count(*) > 0), '') = 'TO APPROVE' OR s.tss_status = 'PENDING_APPROVAL'
           OR s.tss_variance_status = 'PENDING') DESC,
          s.tss_business_date DESC, s.tss_opened_on DESC$seed$)
    ,(151, 'TILL APPROVAL RULES', 'accounts.till_approval_rule rows a company sees (shipped + company + its branches) for Till Approval Setup (menu 276). The screen resolves branch > company > shipped, latest effective-from.', 'tar_event_code'   , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT r.tar_id, r.tar_company_id, r.tar_branch_id, COALESCE(b.br_name, '') AS branch_name,
       CASE WHEN r.tar_branch_id IS NOT NULL THEN 'BRANCH' WHEN r.tar_company_id IS NOT NULL THEN 'COMPANY'
            ELSE 'SHIPPED' END AS layer,
       r.tar_event_code, r.tar_mode, r.tar_threshold_amount, r.tar_threshold_count, r.tar_threshold_percent,
       r.tar_channel, r.tar_min_role, r.tar_two_person, r.tar_allow_self, r.tar_blocks_till, r.tar_expire_minutes,
       to_char(r.tar_effective_from, 'YYYY-MM-DD') AS tar_effective_from, COALESCE(r.tar_remarks, '') AS tar_remarks,
       r.tar_is_active
  FROM accounts.till_approval_rule r
  LEFT JOIN public.branch_master b ON b.br_id = r.tar_branch_id
 WHERE r.tar_is_deleted = false
   AND (r.tar_company_id IS NULL OR r.tar_company_id::text = 'icompany_id')
 ORDER BY r.tar_event_code, r.tar_effective_from$seed$)
    ,(152, 'TILL APPROVAL GRANTS', 'accounts.till_approval_authority grants that reach a company (company NULL = every company, or the company): the list of Till Approval Authority (menu 285), also read by Till Approval Rules (276) and Who can approve?. icompany_id; iinactive ''true'' = ended / switched-off grants too.', 'taa_user_id'      , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT a.taa_id, a.taa_user_id, COALESCE(NULLIF(u.usr_full_name, ''), NULLIF(u.usr_display_name, ''), u.usr_login_name) AS approver,
       COALESCE(u.usr_type, '') AS user_role, (u.usr_pin_hash IS NOT NULL) AS pin_set,
       a.taa_company_id, COALESCE(c.comp_name, '(every company)') AS company_name,
       a.taa_branch_id, COALESCE(b.br_name, '(every branch)') AS branch_name,
       a.taa_role, COALESCE(a.taa_event_code, '') AS taa_event_code,
       COALESCE(a.taa_event_code, '(every event)') AS event_label,
       a.taa_max_amount,
       CASE WHEN a.taa_max_amount IS NULL THEN 'no ceiling'
            ELSE to_char(a.taa_max_amount, 'FM99,99,99,99,990.00') END AS max_label,
       a.taa_can_remote,
       to_char(a.taa_valid_from, 'YYYY-MM-DD') AS taa_valid_from, COALESCE(to_char(a.taa_valid_to, 'YYYY-MM-DD'), '') AS taa_valid_to,
       to_char(a.taa_valid_from, 'DD-MM-YYYY') AS valid_from_label, COALESCE(to_char(a.taa_valid_to, 'DD-MM-YYYY'), '') AS valid_to_label,
       COALESCE(a.taa_remarks, '') AS taa_remarks, a.taa_is_active,
       (a.taa_is_active AND (a.taa_valid_to IS NULL OR a.taa_valid_to >= CURRENT_DATE)) AS grant_open,
       CASE WHEN NOT a.taa_is_active THEN 'OFF'
            WHEN a.taa_valid_from > CURRENT_DATE THEN 'FUTURE'
            WHEN a.taa_valid_to < CURRENT_DATE THEN 'ENDED'
            ELSE 'ACTIVE' END AS grant_status
  FROM accounts.till_approval_authority a
  JOIN public.user_master u ON u.usr_id = a.taa_user_id
  LEFT JOIN public.companys c ON c.comp_id = a.taa_company_id
  LEFT JOIN public.branch_master b ON b.br_id = a.taa_branch_id
 WHERE a.taa_is_deleted = false
   AND (a.taa_company_id IS NULL OR a.taa_company_id::text = 'icompany_id')
   AND ('iinactive' = 'true' OR (a.taa_is_active AND (a.taa_valid_to IS NULL OR a.taa_valid_to >= CURRENT_DATE)))
 ORDER BY 3, a.taa_valid_from$seed$)
    ,(154, 'TENDER SETTLEMENT - PICK ROW', 'Non-cash plan §5.4: the tender rows a statement line of one kind (iline_kind SALE | REFUND | CHARGEBACK, '''' = SALE) may be matched or linked to — as the matcher judges them, of POSTED documents, not held by another line of that kind. Optional itender_id, ifrom_date, ito_date ('''' = none).', 'Date'             , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT t.td_id,
       t.td_acc_year,
       m.tnd_name                                   AS tender_name,
       t.td_doc_date,
       to_char(t.td_created_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS"+05:30"') AS td_created_on,
       t.td_src_doc_type,
       COALESCE(b.sb_bill_refno, r.sr_return_refno, h.avh_voucher_refno) AS doc_refno,
       s.tss_session_no                             AS session_no,
       u.usr_login_name                             AS cashier,
       t.td_dr_cr,
       t.td_total_amt,
       t.td_settle_amount,
       (t.td_total_amt - COALESCE(t.td_settle_amount, 0)) AS outstanding,
       t.td_ref_no,
       t.td_auth_code,
       t.td_card_last4,
       t.td_payer_vpa,
       t.td_settle_status,
       t.td_expected_settle_on
  FROM accounts.acc_tender_detail t
  JOIN accounts.acc_tender_master m ON m.tnd_id = t.td_tender_id
  LEFT JOIN sales.sale_bill b
         ON t.td_src_doc_type = 'SALE_BILL' AND b.sb_id = t.td_src_doc_id AND b.sb_acc_year = t.td_acc_year
  LEFT JOIN sales.sale_return r
         ON t.td_src_doc_type = 'SALE_RETURN' AND r.sr_id = t.td_src_doc_id AND r.sr_acc_year = t.td_acc_year
  LEFT JOIN accounts.acc_voucher_header h
         ON t.td_voucher_id IS NOT NULL AND h.avh_voucher_id = t.td_voucher_id
  LEFT JOIN accounts.till_session s ON s.tss_id = t.td_session_id AND s.tss_acc_year = t.td_acc_year
  LEFT JOIN public.user_master u ON u.usr_id = t.td_user_id
 WHERE t.td_company_id = itd_company_id::uuid
   AND t.td_branch_id  = itd_branch_id::uuid
   AND (NULLIF(itender_id, '') IS NULL OR t.td_tender_id = NULLIF(itender_id, '')::uuid)
   AND t.td_is_deleted = false AND t.td_is_voided = false
   AND CASE COALESCE(NULLIF(iline_kind, ''), 'SALE')
         WHEN 'SALE'       THEN t.td_dr_cr = 'DR' AND t.td_settle_status IN ('PENDING','PARTIAL')
         WHEN 'REFUND'     THEN t.td_dr_cr = 'CR' AND t.td_settle_status IN ('PENDING','PARTIAL')
         WHEN 'CHARGEBACK' THEN t.td_dr_cr = 'DR' AND t.td_settle_status IN ('SETTLED','PARTIAL')
         ELSE false
       END
   AND (NULLIF(ifrom_date, '') IS NULL OR t.td_doc_date >= NULLIF(ifrom_date, '')::date)
   AND (NULLIF(ito_date,   '') IS NULL OR t.td_doc_date <= NULLIF(ito_date,   '')::date)
   AND CASE t.td_src_doc_type
         WHEN 'SALE_BILL'   THEN b.sb_status = 'POSTED'
         WHEN 'SALE_RETURN' THEN r.sr_status = 'POSTED'
         ELSE h.avh_voucher_status = 'POSTED' AND h.avh_is_deleted = false
       END
   AND NOT EXISTS (
         SELECT 1
           FROM accounts.acc_settlement_line l
           JOIN accounts.acc_settlement_import i
             ON i.asi_id = l.asl_import_id AND i.asi_acc_year = l.asl_acc_year
          WHERE l.asl_td_id = t.td_id AND l.asl_td_acc_year = t.td_acc_year
            AND l.asl_kind = COALESCE(NULLIF(iline_kind, ''), 'SALE')
            AND i.asi_is_deleted = false AND i.asi_status <> 'VOIDED'
            AND (l.asl_match_status IN ('MATCHED','SUGGESTED')
                 OR (l.asl_match_status = 'RESOLVED' AND l.asl_resolution = 'LINKED')))
 ORDER BY t.td_doc_date DESC, t.td_created_on DESC$seed$)
    ,(155, 'POPUP - EXPENSE REASONS', 'Expense Voucher (menu 277) reason cell: active EXPENSE till reasons, a company copy replacing the shipped one (as grid 134). Param ALWAYS sent: icompany_id. The reason''s ledger (with its GST rate / HSN) fills the line.', 'trs_name'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT r.trs_id,
       r.trs_name,
       COALESCE(l.led_name, '')             AS ledger_name,
       CASE WHEN l.led_id IS NULL THEN '' ELSE r.trs_ledger_id::text END AS trs_ledger_id,
       r.trs_code,
       COALESCE(l.led_tax_id::text, '')     AS led_tax_id,
       COALESCE(t.tax_name, '')             AS tax_name,
       COALESCE(l.led_hsn_sac, '')          AS led_hsn_sac,
       COALESCE(r.trs_max_amount, 0)        AS trs_max_amount
  FROM accounts.till_reason r
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = r.trs_ledger_id AND l.led_is_deleted = false
  LEFT JOIN inventory.tax_rate_master t ON t.tax_id = l.led_tax_id
 WHERE r.trs_is_deleted = false
   AND r.trs_is_active
   AND r.trs_category = 'EXPENSE'
   AND (r.trs_company_id IS NULL OR r.trs_company_id::text = 'icompany_id')
    
   AND NOT (r.trs_company_id IS NULL AND EXISTS (SELECT 1 FROM accounts.till_reason o
                                                WHERE o.trs_company_id::text = 'icompany_id' AND o.trs_is_deleted = false
                                                  AND o.trs_category = r.trs_category
                                                  AND upper(o.trs_code) = upper(r.trs_code)))
 ORDER BY r.trs_sort_order, r.trs_name$seed$)
    ,(156, 'POPUP - EXPENSE LEDGERS', 'Expense Voucher (menu 277) ledger cell: ledgers under an Expenses-nature group, as GET /expenses/ledger-pick. Param ALWAYS sent: icompany_id. Carries the ledger''s GST rate, HSN/SAC and ITC class to prefill the line.', 'led_name'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT l.led_id,
       l.led_name,
       grp.acc_group_name                    AS group_name,
       COALESCE(l.led_tax_id::text, '')      AS led_tax_id,
       COALESCE(t.tax_name, '')              AS tax_name,
       COALESCE(l.led_hsn_sac, '')           AS led_hsn_sac,
       COALESCE(l.led_itc_eligibility, '')   AS led_itc_eligibility
  FROM accounts.acc_ledger_master l
  JOIN accounts.acc_group_master grp ON grp.acc_group_id = l.led_group_id
  LEFT JOIN inventory.tax_rate_master t ON t.tax_id = l.led_tax_id
 WHERE l.led_is_active AND NOT l.led_is_deleted
   AND (l.led_company_id IS NULL OR l.led_company_id::text = 'icompany_id')
    
   AND l.led_group_id IN (
        WITH RECURSIVE g AS (
            SELECT acc_group_id FROM accounts.acc_group_master
             WHERE acc_group_nature = 'Expenses' AND acc_group_is_deleted = false
               AND (acc_group_company_id IS NULL OR acc_group_company_id::text = 'icompany_id')
            UNION
            SELECT c.acc_group_id FROM accounts.acc_group_master c JOIN g ON c.acc_group_parent_id = g.acc_group_id
             WHERE c.acc_group_is_deleted = false)
        SELECT acc_group_id FROM g)
 ORDER BY l.led_name$seed$)
    ,(157, 'TILL REMITTANCES', 'REMIT movements of one branch over a business-date range, newest first — the Remittances tab of the Cash Office (menu 287, till notes 118). istatus = DEPOSITED / IN_TRANSIT / CONFIRMED / VOIDED or ''''.', 'tcm_created_on'   , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT m.tcm_id, m.tcm_acc_year, m.tcm_created_on, m.tcm_doc_no,
       to_char(m.tcm_doc_date, 'DD-MM-YYYY') AS rm_date, sf.tsf_name AS rm_safe,
       CASE m.tcm_remit_mode WHEN 'CIT' THEN 'CIT agency' ELSE 'Bank deposit' END AS rm_mode,
       l.led_name AS rm_bank, concat_ws(' / ', NULLIF(m.tcm_bag_no, ''), NULLIF(m.tcm_seal_no, '')) AS rm_bag_seal,
       COALESCE(m.tcm_cit_agency, '') AS rm_agency, COALESCE(m.tcm_ref_no, '') AS rm_slip,
       m.tcm_amount AS rm_amount, m.tcm_bank_amount AS rm_credited,
       CASE WHEN m.tcm_status = 'VOIDED' THEN 'VOIDED' ELSE replace(m.tcm_remit_status, '_', ' ') END AS rm_status,
       CASE WHEN m.tcm_status = 'POSTED' AND m.tcm_remit_status = 'IN_TRANSIT'
            THEN (now() AT TIME ZONE 'Asia/Kolkata')::date - m.tcm_doc_date END AS rm_age,
       COALESCE(to_char(m.tcm_bank_date, 'DD-MM-YYYY'), '') AS rm_bank_date, COALESCE(m.tcm_bank_ref, '') AS rm_bank_ref,
       COALESCE(u.usr_full_name, u.usr_login_name) AS rm_by,
       m.tcm_remit_status, m.tcm_status
  FROM accounts.till_cash_movement m
  LEFT JOIN accounts.till_safe sf ON sf.tsf_id = m.tcm_safe_id
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = m.tcm_ledger_id
  LEFT JOIN public.user_master u ON u.usr_id = m.tcm_done_by
 WHERE m.tcm_is_deleted = false AND m.tcm_kind = 'REMIT'
   AND m.tcm_company_id::text = 'icompany_id'
   AND m.tcm_branch_id::text = 'ibranch_id'
   AND (NULLIF('ifrom_date', '') IS NULL OR m.tcm_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR m.tcm_doc_date::text <= 'ito_date')
   AND (NULLIF('istatus', '') IS NULL
        OR CASE WHEN m.tcm_status = 'VOIDED' THEN 'VOIDED' ELSE m.tcm_remit_status END = 'istatus')
 ORDER BY m.tcm_created_on DESC$seed$)
    ,(158, 'TILL SAFE BOOK', 'Every movement in and out of one safe (isafe_id) since its last SAFE count, newest first — the safe book of the Cash Office (menu 287, till notes 118). Same rules as GET /till/safes/balance.', 'sb_at'            , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT f.sb_at, to_char(f.sb_at AT TIME ZONE 'Asia/Kolkata', 'DD-MM') AS sb_date,
       to_char(f.sb_at AT TIME ZONE 'Asia/Kolkata', 'HH12:MI AM') AS sb_time,
       replace(f.cat, '_', ' ') || CASE WHEN f.amt < 0 THEN ' VOID' ELSE '' END AS sb_kind,
       f.doc_no AS sb_doc, f.who AS sb_who,
       CASE WHEN f.cat IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'TRANSFER_IN', 'MONEY_IN') THEN f.amt END AS sb_in,
       CASE WHEN f.cat IN ('FLOAT_ISSUE', 'TOP_UP', 'REMIT', 'SAFE_TRANSFER', 'MONEY_OUT') THEN f.amt END AS sb_out,
       f.cat AS sb_cat
  FROM accounts.till_safe sf
 CROSS JOIN LATERAL (
        SELECT m.tcm_kind::text AS cat, x.at AS sb_at, x.amt, m.tcm_doc_no AS doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name)) AS who
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = COALESCE(s.tss_operator_id, m.tcm_done_by)
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_receipt_status IS NULL
           AND m.tcm_kind IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'FLOAT_ISSUE', 'TOP_UP', 'REMIT',
                              'SAFE_TRANSFER', 'EXCHANGE')
           AND x.at IS NOT NULL
        UNION ALL
        SELECT m.tcm_kind::text, m.tcm_received_on, m.tcm_received_amount, m.tcm_doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name))
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_status = 'POSTED'
           AND m.tcm_receipt_status = 'RECEIVED'
        UNION ALL
        SELECT 'TRANSFER_IN', x.at, x.amt, m.tcm_doc_no, f2.tsf_name
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_safe f2 ON f2.tsf_id = m.tcm_safe_id
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_to_safe_id = sf.tsf_id AND m.tcm_kind = 'SAFE_TRANSFER' AND m.tcm_is_deleted = false
           AND x.at IS NOT NULL
        UNION ALL
        SELECT CASE t.td_dr_cr WHEN 'DR' THEN 'MONEY_IN' ELSE 'MONEY_OUT' END, x.at, x.amt,
               h.avh_voucher_refno, l.led_name
          FROM accounts.acc_tender_detail t
          JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = t.td_voucher_id
          LEFT JOIN accounts.acc_ledger_master l ON l.led_id = h.avh_party_id
         CROSS JOIN LATERAL (VALUES
               (COALESCE(h.avh_posted_on, h.avh_created_on), t.td_total_amt),
               (CASE WHEN h.avh_voucher_status = 'CANCELLED' THEN h.avh_status_on END, -t.td_total_amt)) AS x(at, amt)
         WHERE t.td_tender_ledger_id = sf.tsf_ledger_id AND t.td_tender_type_id = 1
           AND t.td_src_doc_type <> 'VOUCHER'
           AND h.avh_is_deleted = false
           AND ((h.avh_voucher_status = 'POSTED' AND t.td_is_deleted = false AND t.td_is_voided = false)
                OR h.avh_voucher_status = 'CANCELLED')
           AND x.at IS NOT NULL
      ) f
 WHERE sf.tsf_is_deleted = false
   AND sf.tsf_company_id::text = 'icompany_id'
   AND sf.tsf_branch_id::text = 'ibranch_id'
   AND sf.tsf_id::text = 'isafe_id'
   AND f.sb_at > COALESCE((SELECT max(c.tct_counted_on) FROM accounts.till_count c
                            WHERE c.tct_safe_id = sf.tsf_id AND c.tct_kind = 'SAFE' AND c.tct_is_deleted = false),
                          '-infinity'::timestamptz)
 ORDER BY f.sb_at DESC$seed$)
    ,(159, 'TILL RPT CASHIER VARIANCE', 'Till Reports, Cashier variance tab: one row per cashier over a business-date range — sessions, hours, net sales, shorts / excesses (any cash difference at close), recounts, force closes, card/UPI gaps, pending, treatments. inoncash = ''1'' adds the non-cash gap to the net variance.', 'cashier'          , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT u.usr_id AS cashier_id, COALESCE(u.usr_full_name, u.usr_login_name) AS cashier,
       count(*) AS sessions,
       sum(round((extract(epoch FROM (COALESCE(s.tss_closed_on, s.tss_billing_ended_on, now()) - s.tss_opened_on)) / 3600)::numeric, 1)) AS hours,
       sum(CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_net_sales ELSE 0 END) AS net_sales,
       count(*) FILTER (WHERE cv.tvr_variance < 0) AS short_n,
       sum(cv.tvr_variance) FILTER (WHERE cv.tvr_variance < 0) AS short_amt,
       count(*) FILTER (WHERE cv.tvr_variance > 0) AS excess_n,
       sum(cv.tvr_variance) FILTER (WHERE cv.tvr_variance > 0) AS excess_amt,
       COALESCE(sum(cv.tvr_variance), 0)
         + CASE WHEN 'inoncash' = '1' THEN COALESCE(sum(s.tss_noncash_variance), 0) ELSE 0 END AS net_variance,
       round((COALESCE(sum(cv.tvr_variance), 0)
               + CASE WHEN 'inoncash' = '1' THEN COALESCE(sum(s.tss_noncash_variance), 0) ELSE 0 END)
             / NULLIF(sum(CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_net_sales ELSE 0 END), 0) * 100000, 2) AS per_lakh,
       sum(GREATEST(s.tss_count_attempts - 1, 0)) AS recounts,
       count(*) FILTER (WHERE s.tss_force_closed) AS force_closed,
       sum(s.tss_noncash_variance) FILTER (WHERE s.tss_noncash_variance <> 0) AS noncash_gap,
       count(*) FILTER (WHERE cv.tvr_treatment = 'PENDING') AS pending,
       concat_ws(' · ',
         'PENDING ' || NULLIF(count(*) FILTER (WHERE cv.tvr_treatment = 'PENDING'), 0),
         'EXPENSE ' || NULLIF(count(*) FILTER (WHERE cv.tvr_treatment = 'EXPENSE'), 0),
         'RECOVER ' || NULLIF(count(*) FILTER (WHERE cv.tvr_treatment = 'RECOVER'), 0),
         'SUSPENSE ' || NULLIF(count(*) FILTER (WHERE cv.tvr_treatment = 'SUSPENSE'), 0),
         'RETENDERED ' || NULLIF(count(*) FILTER (WHERE cv.tvr_treatment = 'RETENDERED'), 0),
         'WITHIN TOL. ' || NULLIF(count(*) FILTER (WHERE cv.tvr_treatment = 'WITHIN_TOLERANCE' AND cv.tvr_variance <> 0), 0)
       ) AS treatments
  FROM accounts.till_session s
  LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
  LEFT JOIN LATERAL (SELECT v.tvr_expected, v.tvr_counted, v.tvr_variance, v.tvr_treatment, v.tvr_decided_by,
                          v.tvr_notes
                     FROM accounts.till_variance v
                    WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage = 'CLOSE' AND v.tvr_tender_type_id = 1
                      AND v.tvr_is_deleted = false AND v.tvr_status <> 'REVERSED'
                    ORDER BY v.tvr_created_on DESC LIMIT 1) cv ON true
 WHERE s.tss_is_deleted = false AND s.tss_status <> 'VOIDED'
   AND s.tss_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')
   AND s.tss_business_date::text >= 'ifrom_date' AND s.tss_business_date::text <= 'ito_date'
   AND (NULLIF('icounter_id', '') IS NULL OR s.tss_counter_id::text = 'icounter_id')
   AND (NULLIF('ioperator_id', '') IS NULL OR s.tss_operator_id::text = 'ioperator_id')
 GROUP BY u.usr_id, u.usr_full_name, u.usr_login_name
 ORDER BY 2$seed$)
    ,(160, 'TILL RPT CASHIER SESSIONS', 'Till Reports, Cashier variance tab, lower grid: every session of the filter (the screen sends the picked cashier as ioperator_id), newest first, with its cash expected / counted / variance, attempts, treatment and who decided it.', 'tss_opened_on'    , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT s.tss_id, s.tss_acc_year, s.tss_company_id, s.tss_branch_id, s.tss_session_no,
       to_char(s.tss_business_date, 'DD-MM-YYYY') AS business_date, c.tcn_code AS counter_code,
       COALESCE(u.usr_full_name, u.usr_login_name) AS cashier, round((extract(epoch FROM (COALESCE(s.tss_closed_on, s.tss_billing_ended_on, now()) - s.tss_opened_on)) / 3600)::numeric, 1) AS hours,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_net_sales END AS net_sales,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_expected ELSE cv.tvr_expected END AS cash_expected,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_counted ELSE cv.tvr_counted END AS cash_counted,
       CASE WHEN s.tss_status = 'CLOSED' THEN s.tss_cash_variance ELSE cv.tvr_variance END AS cash_variance,
       s.tss_count_attempts AS attempts,
       replace(COALESCE(cv.tvr_treatment, ''), 'WITHIN_TOLERANCE', 'WITHIN TOL.') AS treatment,
       COALESCE(du.usr_full_name, du.usr_login_name, '') AS decided_by,
       concat_ws(' · ', CASE WHEN s.tss_force_closed THEN 'FORCE CLOSED' END, NULLIF(cv.tvr_notes, '')) AS note,
       replace(s.tss_status, '_', ' ') AS status_text, s.tss_opened_on
  FROM accounts.till_session s
  JOIN accounts.till_counter c ON c.tcn_id = s.tss_counter_id
  LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
  LEFT JOIN LATERAL (SELECT v.tvr_expected, v.tvr_counted, v.tvr_variance, v.tvr_treatment, v.tvr_decided_by,
                          v.tvr_notes
                     FROM accounts.till_variance v
                    WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage = 'CLOSE' AND v.tvr_tender_type_id = 1
                      AND v.tvr_is_deleted = false AND v.tvr_status <> 'REVERSED'
                    ORDER BY v.tvr_created_on DESC LIMIT 1) cv ON true
  LEFT JOIN public.user_master du ON du.usr_id = cv.tvr_decided_by
 WHERE s.tss_is_deleted = false AND s.tss_status <> 'VOIDED'
   AND s.tss_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')
   AND s.tss_business_date::text >= 'ifrom_date' AND s.tss_business_date::text <= 'ito_date'
   AND (NULLIF('icounter_id', '') IS NULL OR s.tss_counter_id::text = 'icounter_id')
   AND (NULLIF('ioperator_id', '') IS NULL OR s.tss_operator_id::text = 'ioperator_id')
 ORDER BY s.tss_business_date DESC, s.tss_opened_on DESC$seed$)
    ,(161, 'TILL RPT EXCEPTIONS', 'Till Reports, Exceptions tab: one row per person, the count of each exception (till_event) in the range. A PIN_FAIL is the person whose PIN was wrong; every other event is the session''s cashier.', 'person'           , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT u.usr_id AS person_id, COALESCE(u.usr_full_name, u.usr_login_name) AS person,
       count(*) FILTER (WHERE x.code = 'PICKUP') AS pickups,
       count(*) FILTER (WHERE x.code = 'TOP_UP') AS top_ups,
       count(*) FILTER (WHERE x.code = 'SESSION_RECOUNT') AS recounts,
       count(*) FILTER (WHERE x.code = 'SESSION_FORCE_CLOSE') AS force_closed,
       count(*) FILTER (WHERE x.code = 'SESSION_REOPEN') AS reopens,
       count(*) FILTER (WHERE x.code = 'PIN_FAIL') AS pin_fails,
       count(*) FILTER (WHERE x.code = 'MOVEMENT_VOIDED') AS movement_voids,
       count(*) FILTER (WHERE x.code = 'RETENDER') AS retenders,
       count(*) FILTER (WHERE x.code = 'SESSION_SUSPEND') AS suspends,
       count(*) FILTER (WHERE x.code = 'OVER_MAX_HOURS') AS over_hours,
       count(*) FILTER (WHERE x.code = 'NO_SALE') AS no_sales,
       count(*) AS total
  FROM public.user_master u
 CROSS JOIN LATERAL (SELECT k.code, e.tev_event_on AS at, e.tev_session_id AS sid, e.tev_amount AS amount, e.tev_src_refno AS ref,
               e.tev_reason_id AS reason_id, e.tev_device_id AS device_id, e.tev_payload AS payload,
               e.tev_user_id AS actor_id
          FROM accounts.till_event e
          LEFT JOIN accounts.till_session s ON s.tss_id = e.tev_session_id
         CROSS JOIN LATERAL (SELECT CASE WHEN e.tev_event_code = 'MOVEMENT_POSTED' THEN e.tev_payload->>'kind'
                                         ELSE e.tev_event_code END AS code) k
         WHERE e.tev_company_id::text = 'icompany_id'
           AND (NULLIF('ibranch_id', '') IS NULL OR e.tev_branch_id::text = 'ibranch_id')
           AND (e.tev_event_on AT TIME ZONE 'Asia/Kolkata')::date::text >= 'ifrom_date' AND (e.tev_event_on AT TIME ZONE 'Asia/Kolkata')::date::text <= 'ito_date'
           AND (NULLIF('icounter_id', '') IS NULL OR COALESCE(e.tev_counter_id, s.tss_counter_id)::text = 'icounter_id')
           AND k.code IN ('PICKUP', 'TOP_UP', 'SESSION_RECOUNT', 'SESSION_FORCE_CLOSE', 'SESSION_REOPEN', 'PIN_FAIL', 'MOVEMENT_VOIDED', 'RETENDER', 'SESSION_SUSPEND', 'NO_SALE')
           AND CASE WHEN k.code = 'PIN_FAIL' THEN COALESCE(NULLIF(e.tev_payload->>'witnessBy', '')::uuid, e.tev_user_id) ELSE COALESCE(s.tss_operator_id, e.tev_user_id) END = u.usr_id
        UNION ALL
        SELECT 'OVER_MAX_HOURS', s.tss_opened_on, s.tss_id, NULL::numeric, s.tss_session_no, NULL::uuid, s.tss_device_id,
               jsonb_build_object('hours', round((extract(epoch FROM (COALESCE(s.tss_closed_on, s.tss_billing_ended_on, now()) - s.tss_opened_on)) / 3600)::numeric, 1), 'max', COALESCE(
         (SELECT NULLIF(v.asv_value, '')::numeric FROM public.app_setting_value v
           WHERE v.asv_setting_key = 'till.session_max_hours' AND v.asv_is_deleted = false
             AND ((v.asv_scope = 'BRANCH' AND v.asv_branch_id = s.tss_branch_id)
                  OR (v.asv_scope = 'COMPANY' AND v.asv_company_id = s.tss_company_id))
           ORDER BY CASE v.asv_scope WHEN 'BRANCH' THEN 0 ELSE 1 END LIMIT 1),
         (SELECT NULLIF(d.asd_default_value, '')::numeric FROM public.app_setting_def d
           WHERE d.asd_key = 'till.session_max_hours' LIMIT 1), 14)), s.tss_operator_id
          FROM accounts.till_session s
         WHERE s.tss_is_deleted = false AND s.tss_status <> 'VOIDED'
   AND s.tss_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')
   AND s.tss_business_date::text >= 'ifrom_date' AND s.tss_business_date::text <= 'ito_date'
   AND (NULLIF('icounter_id', '') IS NULL OR s.tss_counter_id::text = 'icounter_id') AND s.tss_operator_id = u.usr_id
           AND round((extract(epoch FROM (COALESCE(s.tss_closed_on, s.tss_billing_ended_on, now()) - s.tss_opened_on)) / 3600)::numeric, 1) > COALESCE(
         (SELECT NULLIF(v.asv_value, '')::numeric FROM public.app_setting_value v
           WHERE v.asv_setting_key = 'till.session_max_hours' AND v.asv_is_deleted = false
             AND ((v.asv_scope = 'BRANCH' AND v.asv_branch_id = s.tss_branch_id)
                  OR (v.asv_scope = 'COMPANY' AND v.asv_company_id = s.tss_company_id))
           ORDER BY CASE v.asv_scope WHEN 'BRANCH' THEN 0 ELSE 1 END LIMIT 1),
         (SELECT NULLIF(d.asd_default_value, '')::numeric FROM public.app_setting_def d
           WHERE d.asd_key = 'till.session_max_hours' LIMIT 1), 14)) x
 WHERE (NULLIF('ioperator_id', '') IS NULL OR u.usr_id::text = 'ioperator_id') AND (NULLIF('ievent', '') IS NULL OR x.code = 'ievent')
 GROUP BY u.usr_id, u.usr_full_name, u.usr_login_name
 ORDER BY 2$seed$)
    ,(162, 'TILL RPT EXCEPTION HOURS', 'Till Reports, Exceptions tab, by-hour strip: the same exceptions counted by hour of day (IST, 0–23).', 'hr'               , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT extract(hour FROM (x.at AT TIME ZONE 'Asia/Kolkata'))::int AS hr, count(*) AS events
  FROM public.user_master u
 CROSS JOIN LATERAL (SELECT k.code, e.tev_event_on AS at, e.tev_session_id AS sid, e.tev_amount AS amount, e.tev_src_refno AS ref,
               e.tev_reason_id AS reason_id, e.tev_device_id AS device_id, e.tev_payload AS payload,
               e.tev_user_id AS actor_id
          FROM accounts.till_event e
          LEFT JOIN accounts.till_session s ON s.tss_id = e.tev_session_id
         CROSS JOIN LATERAL (SELECT CASE WHEN e.tev_event_code = 'MOVEMENT_POSTED' THEN e.tev_payload->>'kind'
                                         ELSE e.tev_event_code END AS code) k
         WHERE e.tev_company_id::text = 'icompany_id'
           AND (NULLIF('ibranch_id', '') IS NULL OR e.tev_branch_id::text = 'ibranch_id')
           AND (e.tev_event_on AT TIME ZONE 'Asia/Kolkata')::date::text >= 'ifrom_date' AND (e.tev_event_on AT TIME ZONE 'Asia/Kolkata')::date::text <= 'ito_date'
           AND (NULLIF('icounter_id', '') IS NULL OR COALESCE(e.tev_counter_id, s.tss_counter_id)::text = 'icounter_id')
           AND k.code IN ('PICKUP', 'TOP_UP', 'SESSION_RECOUNT', 'SESSION_FORCE_CLOSE', 'SESSION_REOPEN', 'PIN_FAIL', 'MOVEMENT_VOIDED', 'RETENDER', 'SESSION_SUSPEND', 'NO_SALE')
           AND CASE WHEN k.code = 'PIN_FAIL' THEN COALESCE(NULLIF(e.tev_payload->>'witnessBy', '')::uuid, e.tev_user_id) ELSE COALESCE(s.tss_operator_id, e.tev_user_id) END = u.usr_id
        UNION ALL
        SELECT 'OVER_MAX_HOURS', s.tss_opened_on, s.tss_id, NULL::numeric, s.tss_session_no, NULL::uuid, s.tss_device_id,
               jsonb_build_object('hours', round((extract(epoch FROM (COALESCE(s.tss_closed_on, s.tss_billing_ended_on, now()) - s.tss_opened_on)) / 3600)::numeric, 1), 'max', COALESCE(
         (SELECT NULLIF(v.asv_value, '')::numeric FROM public.app_setting_value v
           WHERE v.asv_setting_key = 'till.session_max_hours' AND v.asv_is_deleted = false
             AND ((v.asv_scope = 'BRANCH' AND v.asv_branch_id = s.tss_branch_id)
                  OR (v.asv_scope = 'COMPANY' AND v.asv_company_id = s.tss_company_id))
           ORDER BY CASE v.asv_scope WHEN 'BRANCH' THEN 0 ELSE 1 END LIMIT 1),
         (SELECT NULLIF(d.asd_default_value, '')::numeric FROM public.app_setting_def d
           WHERE d.asd_key = 'till.session_max_hours' LIMIT 1), 14)), s.tss_operator_id
          FROM accounts.till_session s
         WHERE s.tss_is_deleted = false AND s.tss_status <> 'VOIDED'
   AND s.tss_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')
   AND s.tss_business_date::text >= 'ifrom_date' AND s.tss_business_date::text <= 'ito_date'
   AND (NULLIF('icounter_id', '') IS NULL OR s.tss_counter_id::text = 'icounter_id') AND s.tss_operator_id = u.usr_id
           AND round((extract(epoch FROM (COALESCE(s.tss_closed_on, s.tss_billing_ended_on, now()) - s.tss_opened_on)) / 3600)::numeric, 1) > COALESCE(
         (SELECT NULLIF(v.asv_value, '')::numeric FROM public.app_setting_value v
           WHERE v.asv_setting_key = 'till.session_max_hours' AND v.asv_is_deleted = false
             AND ((v.asv_scope = 'BRANCH' AND v.asv_branch_id = s.tss_branch_id)
                  OR (v.asv_scope = 'COMPANY' AND v.asv_company_id = s.tss_company_id))
           ORDER BY CASE v.asv_scope WHEN 'BRANCH' THEN 0 ELSE 1 END LIMIT 1),
         (SELECT NULLIF(d.asd_default_value, '')::numeric FROM public.app_setting_def d
           WHERE d.asd_key = 'till.session_max_hours' LIMIT 1), 14)) x
 WHERE (NULLIF('ioperator_id', '') IS NULL OR u.usr_id::text = 'ioperator_id') AND (NULLIF('ievent', '') IS NULL OR x.code = 'ievent')
 GROUP BY 1
 ORDER BY 1$seed$)
    ,(163, 'TILL RPT EXCEPTION EVENTS', 'Till Reports, Exceptions tab, event list: the exceptions themselves, newest first. ihour = '''' or 0–23.', 'at'               , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT x.at, to_char(x.at AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS at_text,
       COALESCE(s.tss_session_no, '') AS session_no, s.tss_id, s.tss_acc_year, s.tss_company_id, s.tss_branch_id,
       COALESCE(c.tcn_code, '') AS counter_code, COALESCE(u.usr_full_name, u.usr_login_name) AS person,
       x.code AS event_code, x.amount,
       concat_ws(' · ', NULLIF(r.trs_name, ''), NULLIF(x.ref, ''), x.payload->>'event',
                 CASE WHEN x.code = 'OVER_MAX_HOURS'
                      THEN (x.payload->>'hours') || ' h open (limit ' || (x.payload->>'max') || ')' END,
                 CASE WHEN x.actor_id IS DISTINCT FROM u.usr_id
                      THEN 'by ' || COALESCE(au.usr_full_name, au.usr_login_name) END) AS detail,
       COALESCE(d.dev_device_name, '') AS device
  FROM public.user_master u
 CROSS JOIN LATERAL (SELECT k.code, e.tev_event_on AS at, e.tev_session_id AS sid, e.tev_amount AS amount, e.tev_src_refno AS ref,
               e.tev_reason_id AS reason_id, e.tev_device_id AS device_id, e.tev_payload AS payload,
               e.tev_user_id AS actor_id
          FROM accounts.till_event e
          LEFT JOIN accounts.till_session s ON s.tss_id = e.tev_session_id
         CROSS JOIN LATERAL (SELECT CASE WHEN e.tev_event_code = 'MOVEMENT_POSTED' THEN e.tev_payload->>'kind'
                                         ELSE e.tev_event_code END AS code) k
         WHERE e.tev_company_id::text = 'icompany_id'
           AND (NULLIF('ibranch_id', '') IS NULL OR e.tev_branch_id::text = 'ibranch_id')
           AND (e.tev_event_on AT TIME ZONE 'Asia/Kolkata')::date::text >= 'ifrom_date' AND (e.tev_event_on AT TIME ZONE 'Asia/Kolkata')::date::text <= 'ito_date'
           AND (NULLIF('icounter_id', '') IS NULL OR COALESCE(e.tev_counter_id, s.tss_counter_id)::text = 'icounter_id')
           AND k.code IN ('PICKUP', 'TOP_UP', 'SESSION_RECOUNT', 'SESSION_FORCE_CLOSE', 'SESSION_REOPEN', 'PIN_FAIL', 'MOVEMENT_VOIDED', 'RETENDER', 'SESSION_SUSPEND', 'NO_SALE')
           AND CASE WHEN k.code = 'PIN_FAIL' THEN COALESCE(NULLIF(e.tev_payload->>'witnessBy', '')::uuid, e.tev_user_id) ELSE COALESCE(s.tss_operator_id, e.tev_user_id) END = u.usr_id
        UNION ALL
        SELECT 'OVER_MAX_HOURS', s.tss_opened_on, s.tss_id, NULL::numeric, s.tss_session_no, NULL::uuid, s.tss_device_id,
               jsonb_build_object('hours', round((extract(epoch FROM (COALESCE(s.tss_closed_on, s.tss_billing_ended_on, now()) - s.tss_opened_on)) / 3600)::numeric, 1), 'max', COALESCE(
         (SELECT NULLIF(v.asv_value, '')::numeric FROM public.app_setting_value v
           WHERE v.asv_setting_key = 'till.session_max_hours' AND v.asv_is_deleted = false
             AND ((v.asv_scope = 'BRANCH' AND v.asv_branch_id = s.tss_branch_id)
                  OR (v.asv_scope = 'COMPANY' AND v.asv_company_id = s.tss_company_id))
           ORDER BY CASE v.asv_scope WHEN 'BRANCH' THEN 0 ELSE 1 END LIMIT 1),
         (SELECT NULLIF(d.asd_default_value, '')::numeric FROM public.app_setting_def d
           WHERE d.asd_key = 'till.session_max_hours' LIMIT 1), 14)), s.tss_operator_id
          FROM accounts.till_session s
         WHERE s.tss_is_deleted = false AND s.tss_status <> 'VOIDED'
   AND s.tss_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')
   AND s.tss_business_date::text >= 'ifrom_date' AND s.tss_business_date::text <= 'ito_date'
   AND (NULLIF('icounter_id', '') IS NULL OR s.tss_counter_id::text = 'icounter_id') AND s.tss_operator_id = u.usr_id
           AND round((extract(epoch FROM (COALESCE(s.tss_closed_on, s.tss_billing_ended_on, now()) - s.tss_opened_on)) / 3600)::numeric, 1) > COALESCE(
         (SELECT NULLIF(v.asv_value, '')::numeric FROM public.app_setting_value v
           WHERE v.asv_setting_key = 'till.session_max_hours' AND v.asv_is_deleted = false
             AND ((v.asv_scope = 'BRANCH' AND v.asv_branch_id = s.tss_branch_id)
                  OR (v.asv_scope = 'COMPANY' AND v.asv_company_id = s.tss_company_id))
           ORDER BY CASE v.asv_scope WHEN 'BRANCH' THEN 0 ELSE 1 END LIMIT 1),
         (SELECT NULLIF(d.asd_default_value, '')::numeric FROM public.app_setting_def d
           WHERE d.asd_key = 'till.session_max_hours' LIMIT 1), 14)) x
  LEFT JOIN accounts.till_session s ON s.tss_id = x.sid
  LEFT JOIN accounts.till_counter c ON c.tcn_id = s.tss_counter_id
  LEFT JOIN accounts.till_reason r ON r.trs_id = x.reason_id
  LEFT JOIN public.user_master au ON au.usr_id = x.actor_id
  LEFT JOIN fixed.device_master d ON d.dev_id = x.device_id
 WHERE (NULLIF('ioperator_id', '') IS NULL OR u.usr_id::text = 'ioperator_id') AND (NULLIF('ievent', '') IS NULL OR x.code = 'ievent')
   AND (NULLIF('ihour', '') IS NULL OR extract(hour FROM (x.at AT TIME ZONE 'Asia/Kolkata'))::int::text = 'ihour')
 ORDER BY x.at DESC$seed$)
    ,(164, 'TILL RPT APPROVERS', 'Till Reports, Approver activity tab: one row per approver — till_approval decided in the range: approved / recount / rejected, amounts, own-session decisions, median wait, by event. Level = the approver''s active 285 grants (SUPER ADMIN = implicit HO FINANCE).', 'approver'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT u.usr_id AS approver_id, COALESCE(u.usr_full_name, u.usr_login_name) AS approver,
       COALESCE(NULLIF(concat_ws(' / ',
         CASE WHEN u.usr_type = 'SUPER ADMIN' THEN 'HO FINANCE' END,
         (SELECT string_agg(DISTINCT replace(g.taa_role, '_', ' '), ' / ')
            FROM accounts.till_approval_authority g
           WHERE g.taa_user_id = u.usr_id AND g.taa_is_deleted = false AND g.taa_is_active
             AND (g.taa_company_id IS NULL OR g.taa_company_id::text = 'icompany_id'))), ''), '—') AS level,
       count(*) AS decided,
       count(*) FILTER (WHERE a.tap_status = 'APPROVED') AS approved,
       count(*) FILTER (WHERE CASE WHEN a.tap_status = 'APPROVED' THEN 'APPROVED'
                  WHEN a.tap_rule_snapshot->>'decision' = 'RECOUNT' THEN 'RECOUNT' ELSE 'REJECTED' END = 'RECOUNT') AS recounts,
       count(*) FILTER (WHERE CASE WHEN a.tap_status = 'APPROVED' THEN 'APPROVED'
                  WHEN a.tap_rule_snapshot->>'decision' = 'RECOUNT' THEN 'RECOUNT' ELSE 'REJECTED' END = 'REJECTED') AS rejected,
       sum(abs(a.tap_amount)) FILTER (WHERE a.tap_status = 'APPROVED') AS amount_approved,
       max(abs(a.tap_amount)) FILTER (WHERE a.tap_status = 'APPROVED') AS largest,
       count(*) FILTER (WHERE a.tap_decided_by = s.tss_operator_id) AS own_session,
       CASE WHEN (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (a.tap_decided_on - a.tap_requested_on)) / 60)) IS NULL THEN ''
            WHEN (percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (a.tap_decided_on - a.tap_requested_on)) / 60)) < 60 THEN round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (a.tap_decided_on - a.tap_requested_on)) / 60)))::int || ' min'
            ELSE floor((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (a.tap_decided_on - a.tap_requested_on)) / 60)) / 60)::int || ' h ' || (round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM (a.tap_decided_on - a.tap_requested_on)) / 60)))::int % 60) || ' min' END AS median_wait,
       (SELECT string_agg(q.ev || ' ' || q.n, ' · ' ORDER BY q.n DESC, q.ev)
          FROM (SELECT a2.tap_event_code AS ev, count(*) AS n FROM accounts.till_approval a2
                 WHERE a2.tap_is_deleted = false AND a2.tap_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR a2.tap_branch_id::text = 'ibranch_id')
   AND (NULLIF('icounter_id', '') IS NULL OR a2.tap_counter_id::text = 'icounter_id')
   AND (NULLIF('ioperator_id', '') IS NULL OR a2.tap_requested_by::text = 'ioperator_id') AND (a2.tap_decided_on AT TIME ZONE 'Asia/Kolkata')::date::text >= 'ifrom_date' AND (a2.tap_decided_on AT TIME ZONE 'Asia/Kolkata')::date::text <= 'ito_date' AND a2.tap_decided_by = u.usr_id
                 GROUP BY 1) q) AS by_event
  FROM accounts.till_approval a
  JOIN public.user_master u ON u.usr_id = a.tap_decided_by
  LEFT JOIN accounts.till_session s ON s.tss_id = a.tap_session_id
 WHERE a.tap_is_deleted = false AND a.tap_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR a.tap_branch_id::text = 'ibranch_id')
   AND (NULLIF('icounter_id', '') IS NULL OR a.tap_counter_id::text = 'icounter_id')
   AND (NULLIF('ioperator_id', '') IS NULL OR a.tap_requested_by::text = 'ioperator_id') AND (a.tap_decided_on AT TIME ZONE 'Asia/Kolkata')::date::text >= 'ifrom_date' AND (a.tap_decided_on AT TIME ZONE 'Asia/Kolkata')::date::text <= 'ito_date'
   AND (NULLIF('iapprover_id', '') IS NULL OR a.tap_decided_by::text = 'iapprover_id')
 GROUP BY u.usr_id, u.usr_full_name, u.usr_login_name, u.usr_type
 ORDER BY 2$seed$)
    ,(165, 'TILL RPT APPROVER DECISIONS', 'Till Reports, Approver activity tab, lower grid: the decisions of the range (iapprover_id = '''' for everyone), newest first: event, session / document, requester, amount, decision, wait, channel, own.', 'tap_decided_on'   , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT a.tap_id, a.tap_decided_on, to_char(a.tap_decided_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS decided_at,
       a.tap_event_code AS event_code, COALESCE(a.tap_src_refno, s.tss_session_no, '') AS ref,
       s.tss_id, s.tss_acc_year, s.tss_company_id, s.tss_branch_id,
       COALESCE(ru.usr_full_name, ru.usr_login_name, '') AS requested_by,
       COALESCE(u.usr_full_name, u.usr_login_name) AS approver, abs(a.tap_amount) AS amount,
       CASE WHEN a.tap_status = 'APPROVED' THEN 'APPROVED'
                  WHEN a.tap_rule_snapshot->>'decision' = 'RECOUNT' THEN 'RECOUNT' ELSE 'REJECTED' END AS decision,
       CASE WHEN (extract(epoch FROM (a.tap_decided_on - a.tap_requested_on)) / 60) IS NULL THEN ''
            WHEN (extract(epoch FROM (a.tap_decided_on - a.tap_requested_on)) / 60) < 60 THEN round((extract(epoch FROM (a.tap_decided_on - a.tap_requested_on)) / 60))::int || ' min'
            ELSE floor((extract(epoch FROM (a.tap_decided_on - a.tap_requested_on)) / 60) / 60)::int || ' h ' || (round((extract(epoch FROM (a.tap_decided_on - a.tap_requested_on)) / 60))::int % 60) || ' min' END AS wait,
       replace(COALESCE(a.tap_channel, ''), '_', ' ') AS channel,
       CASE WHEN a.tap_decided_by = s.tss_operator_id THEN 'OWN' ELSE '' END AS own,
       COALESCE(a.tap_decision_note, '') AS note
  FROM accounts.till_approval a
  JOIN public.user_master u ON u.usr_id = a.tap_decided_by
  LEFT JOIN public.user_master ru ON ru.usr_id = a.tap_requested_by
  LEFT JOIN accounts.till_session s ON s.tss_id = a.tap_session_id
 WHERE a.tap_is_deleted = false AND a.tap_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR a.tap_branch_id::text = 'ibranch_id')
   AND (NULLIF('icounter_id', '') IS NULL OR a.tap_counter_id::text = 'icounter_id')
   AND (NULLIF('ioperator_id', '') IS NULL OR a.tap_requested_by::text = 'ioperator_id') AND (a.tap_decided_on AT TIME ZONE 'Asia/Kolkata')::date::text >= 'ifrom_date' AND (a.tap_decided_on AT TIME ZONE 'Asia/Kolkata')::date::text <= 'ito_date'
   AND (NULLIF('iapprover_id', '') IS NULL OR a.tap_decided_by::text = 'iapprover_id')
 ORDER BY a.tap_decided_on DESC$seed$)
    ,(166, 'TILL RPT UNDECIDED', 'Till Reports, Approver activity tab, the ''not decided'' band: requests of the range still PENDING or EXPIRED (never decided), newest first.', 'tap_requested_on' , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT a.tap_id, a.tap_requested_on, a.tap_status, a.tap_event_code AS event_code,
       COALESCE(a.tap_src_refno, s.tss_session_no, '') AS ref, COALESCE(c.tcn_code, '') AS counter_code,
       abs(a.tap_amount) AS amount, COALESCE(ru.usr_full_name, ru.usr_login_name, '') AS requested_by,
       to_char(a.tap_requested_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS requested_at,
       CASE WHEN (extract(epoch FROM (COALESCE(CASE WHEN a.tap_status = 'EXPIRED' THEN a.tap_expires_on END, now()) - a.tap_requested_on)) / 60) IS NULL THEN ''
            WHEN (extract(epoch FROM (COALESCE(CASE WHEN a.tap_status = 'EXPIRED' THEN a.tap_expires_on END, now()) - a.tap_requested_on)) / 60) < 60 THEN round((extract(epoch FROM (COALESCE(CASE WHEN a.tap_status = 'EXPIRED' THEN a.tap_expires_on END, now()) - a.tap_requested_on)) / 60))::int || ' min'
            ELSE floor((extract(epoch FROM (COALESCE(CASE WHEN a.tap_status = 'EXPIRED' THEN a.tap_expires_on END, now()) - a.tap_requested_on)) / 60) / 60)::int || ' h ' || (round((extract(epoch FROM (COALESCE(CASE WHEN a.tap_status = 'EXPIRED' THEN a.tap_expires_on END, now()) - a.tap_requested_on)) / 60))::int % 60) || ' min' END AS waited
  FROM accounts.till_approval a
  LEFT JOIN public.user_master ru ON ru.usr_id = a.tap_requested_by
  LEFT JOIN accounts.till_session s ON s.tss_id = a.tap_session_id
  LEFT JOIN accounts.till_counter c ON c.tcn_id = COALESCE(a.tap_counter_id, s.tss_counter_id)
 WHERE a.tap_is_deleted = false AND a.tap_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR a.tap_branch_id::text = 'ibranch_id')
   AND (NULLIF('icounter_id', '') IS NULL OR a.tap_counter_id::text = 'icounter_id')
   AND (NULLIF('ioperator_id', '') IS NULL OR a.tap_requested_by::text = 'ioperator_id') AND a.tap_status IN ('PENDING', 'EXPIRED')
   AND (a.tap_requested_on AT TIME ZONE 'Asia/Kolkata')::date::text >= 'ifrom_date' AND (a.tap_requested_on AT TIME ZONE 'Asia/Kolkata')::date::text <= 'ito_date'
   AND ('iapprover_id' = 'iapprover_id')
 ORDER BY a.tap_requested_on DESC$seed$)
    ,(167, 'TILL RPT SAFE DAYS', 'Till Reports, Safe book tab: one safe (isafe_id), one row per day of the range — opening, cash from tills, floats / top-ups out, remitted, other, book closing, the day''s SAFE count and its difference, bags awaiting, bag differences, insured limit. Cash Office flow rules (grid 158), all time.', 'day'              , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT g.d::date AS day, to_char(g.d, 'DD-MM-YYYY') AS day_text, op.opening,
       COALESCE(fl.from_tills, 0) AS from_tills, -COALESCE(fl.floats_out, 0) AS floats_out,
       -COALESCE(fl.topups_out, 0) AS topups_out, -COALESCE(fl.remitted, 0) AS remitted,
       COALESCE(fl.other, 0) AS other,
       op.opening + COALESCE(fl.net, 0) AS book_closing,
       cnt.counted, cnt.diff,
       (SELECT count(*) FROM accounts.till_cash_movement m
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_status = 'POSTED'
           AND m.tcm_receipt_status = 'AWAITING' AND m.tcm_created_on >= b.t0 AND m.tcm_created_on < b.t1) AS bags_awaiting,
       (SELECT sum(m.tcm_received_amount - m.tcm_amount) FROM accounts.till_cash_movement m
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_status = 'POSTED'
           AND m.tcm_receipt_status = 'RECEIVED' AND m.tcm_received_amount <> m.tcm_amount
           AND m.tcm_received_on >= b.t0 AND m.tcm_received_on < b.t1) AS bag_diff,
       CASE WHEN sf.tsf_insured_limit > 0
                 AND op.opening + COALESCE(fl.from_tills, 0) + GREATEST(COALESCE(fl.other, 0), 0) > sf.tsf_insured_limit
            THEN 'OVER LIMIT' ELSE '' END AS limit_flag,
       sf.tsf_insured_limit
  FROM accounts.till_safe sf
 CROSS JOIN LATERAL generate_series(to_date('ifrom_date', 'YYYY-MM-DD'), to_date('ito_date', 'YYYY-MM-DD'),
                                    interval '1 day') g(d)
 CROSS JOIN LATERAL (SELECT (g.d::date)::timestamp AT TIME ZONE 'Asia/Kolkata' AS t0,
                          (g.d::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' AS t1) b
 CROSS JOIN LATERAL (
        SELECT COALESCE(lc.total, 0)
               + COALESCE((SELECT sum(CASE WHEN f.cat IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'TRANSFER_IN', 'MONEY_IN') THEN f.amt WHEN f.cat IN ('FLOAT_ISSUE', 'TOP_UP', 'REMIT', 'SAFE_TRANSFER', 'MONEY_OUT') THEN -f.amt ELSE 0 END) FROM (
        SELECT m.tcm_kind::text AS cat, x.at AS sb_at, x.amt, m.tcm_doc_no AS doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name)) AS who
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = COALESCE(s.tss_operator_id, m.tcm_done_by)
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_receipt_status IS NULL
           AND m.tcm_kind IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'FLOAT_ISSUE', 'TOP_UP', 'REMIT',
                              'SAFE_TRANSFER', 'EXCHANGE')
           AND x.at IS NOT NULL
        UNION ALL
        SELECT m.tcm_kind::text, m.tcm_received_on, m.tcm_received_amount, m.tcm_doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name))
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_status = 'POSTED'
           AND m.tcm_receipt_status = 'RECEIVED'
        UNION ALL
        SELECT 'TRANSFER_IN', x.at, x.amt, m.tcm_doc_no, f2.tsf_name
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_safe f2 ON f2.tsf_id = m.tcm_safe_id
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_to_safe_id = sf.tsf_id AND m.tcm_kind = 'SAFE_TRANSFER' AND m.tcm_is_deleted = false
           AND x.at IS NOT NULL
        UNION ALL
        SELECT CASE t.td_dr_cr WHEN 'DR' THEN 'MONEY_IN' ELSE 'MONEY_OUT' END, x.at, x.amt,
               h.avh_voucher_refno, l.led_name
          FROM accounts.acc_tender_detail t
          JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = t.td_voucher_id
          LEFT JOIN accounts.acc_ledger_master l ON l.led_id = h.avh_party_id
         CROSS JOIN LATERAL (VALUES
               (COALESCE(h.avh_posted_on, h.avh_created_on), t.td_total_amt),
               (CASE WHEN h.avh_voucher_status = 'CANCELLED' THEN h.avh_status_on END, -t.td_total_amt)) AS x(at, amt)
         WHERE t.td_tender_ledger_id = sf.tsf_ledger_id AND t.td_tender_type_id = 1
           AND t.td_src_doc_type <> 'VOUCHER'
           AND h.avh_is_deleted = false
           AND ((h.avh_voucher_status = 'POSTED' AND t.td_is_deleted = false AND t.td_is_voided = false)
                OR h.avh_voucher_status = 'CANCELLED')
           AND x.at IS NOT NULL) f
                            WHERE f.sb_at > COALESCE(lc.at, '-infinity'::timestamptz) AND f.sb_at < b.t0), 0) AS opening
          FROM (SELECT 1) one
          LEFT JOIN LATERAL (SELECT c.tct_total_counted AS total, c.tct_counted_on AS at FROM accounts.till_count c
                              WHERE c.tct_safe_id = sf.tsf_id AND c.tct_kind = 'SAFE' AND c.tct_is_deleted = false
                                AND c.tct_counted_on < b.t0
                              ORDER BY c.tct_counted_on DESC LIMIT 1) lc ON true) op
 CROSS JOIN LATERAL (
        SELECT sum(f.amt) FILTER (WHERE f.cat IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP')) AS from_tills,
               sum(f.amt) FILTER (WHERE f.cat = 'FLOAT_ISSUE') AS floats_out,
               sum(f.amt) FILTER (WHERE f.cat = 'TOP_UP') AS topups_out,
               sum(f.amt) FILTER (WHERE f.cat = 'REMIT') AS remitted,
               sum(CASE WHEN f.cat IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'TRANSFER_IN', 'MONEY_IN') THEN f.amt WHEN f.cat IN ('FLOAT_ISSUE', 'TOP_UP', 'REMIT', 'SAFE_TRANSFER', 'MONEY_OUT') THEN -f.amt ELSE 0 END) FILTER (WHERE f.cat IN ('TRANSFER_IN', 'MONEY_IN', 'SAFE_TRANSFER', 'MONEY_OUT')) AS other,
               sum(CASE WHEN f.cat IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'TRANSFER_IN', 'MONEY_IN') THEN f.amt WHEN f.cat IN ('FLOAT_ISSUE', 'TOP_UP', 'REMIT', 'SAFE_TRANSFER', 'MONEY_OUT') THEN -f.amt ELSE 0 END) AS net
          FROM (
        SELECT m.tcm_kind::text AS cat, x.at AS sb_at, x.amt, m.tcm_doc_no AS doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name)) AS who
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = COALESCE(s.tss_operator_id, m.tcm_done_by)
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_receipt_status IS NULL
           AND m.tcm_kind IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'FLOAT_ISSUE', 'TOP_UP', 'REMIT',
                              'SAFE_TRANSFER', 'EXCHANGE')
           AND x.at IS NOT NULL
        UNION ALL
        SELECT m.tcm_kind::text, m.tcm_received_on, m.tcm_received_amount, m.tcm_doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name))
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_status = 'POSTED'
           AND m.tcm_receipt_status = 'RECEIVED'
        UNION ALL
        SELECT 'TRANSFER_IN', x.at, x.amt, m.tcm_doc_no, f2.tsf_name
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_safe f2 ON f2.tsf_id = m.tcm_safe_id
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_to_safe_id = sf.tsf_id AND m.tcm_kind = 'SAFE_TRANSFER' AND m.tcm_is_deleted = false
           AND x.at IS NOT NULL
        UNION ALL
        SELECT CASE t.td_dr_cr WHEN 'DR' THEN 'MONEY_IN' ELSE 'MONEY_OUT' END, x.at, x.amt,
               h.avh_voucher_refno, l.led_name
          FROM accounts.acc_tender_detail t
          JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = t.td_voucher_id
          LEFT JOIN accounts.acc_ledger_master l ON l.led_id = h.avh_party_id
         CROSS JOIN LATERAL (VALUES
               (COALESCE(h.avh_posted_on, h.avh_created_on), t.td_total_amt),
               (CASE WHEN h.avh_voucher_status = 'CANCELLED' THEN h.avh_status_on END, -t.td_total_amt)) AS x(at, amt)
         WHERE t.td_tender_ledger_id = sf.tsf_ledger_id AND t.td_tender_type_id = 1
           AND t.td_src_doc_type <> 'VOUCHER'
           AND h.avh_is_deleted = false
           AND ((h.avh_voucher_status = 'POSTED' AND t.td_is_deleted = false AND t.td_is_voided = false)
                OR h.avh_voucher_status = 'CANCELLED')
           AND x.at IS NOT NULL) f
         WHERE f.sb_at >= b.t0 AND f.sb_at < b.t1) fl
  LEFT JOIN LATERAL (
        SELECT (array_agg(c.tct_total_counted ORDER BY c.tct_counted_on DESC))[1] AS counted,
               sum(c.tct_total_counted - COALESCE(c.tct_expected, c.tct_total_counted)) AS diff
          FROM accounts.till_count c
         WHERE c.tct_safe_id = sf.tsf_id AND c.tct_kind = 'SAFE' AND c.tct_is_deleted = false
           AND c.tct_counted_on >= b.t0 AND c.tct_counted_on < b.t1) cnt ON true
 WHERE sf.tsf_is_deleted = false AND sf.tsf_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR sf.tsf_branch_id::text = 'ibranch_id')
   AND sf.tsf_id::text = 'isafe_id'
   AND ('icounter_id' = 'icounter_id') AND ('ioperator_id' = 'ioperator_id')
 ORDER BY g.d$seed$)
    ,(168, 'TILL RPT SAFE DAY LINES', 'Till Reports, Safe book tab, the day''s lines: every flow of one safe (isafe_id) on one day (iday, ISO) plus that day''s SAFE counts (their difference), oldest first, with the running balance from the day''s opening.', 'sb_at'            , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT f.sb_at, to_char(f.sb_at AT TIME ZONE 'Asia/Kolkata', 'HH12:MI AM') AS at_text, f.doc_no,
       replace(f.cat, '_', ' ') || CASE WHEN f.amt < 0 AND f.cat <> 'SAFE_COUNT' THEN ' VOID' ELSE '' END AS kind,
       f.cat, COALESCE(f.who, '') AS who,
       CASE WHEN f.signed > 0 THEN f.signed END AS money_in,
       CASE WHEN f.signed < 0 THEN -f.signed END AS money_out,
       op.opening + sum(f.signed) OVER (ORDER BY f.sb_at, f.doc_no ROWS UNBOUNDED PRECEDING) AS balance,
       op.opening
  FROM accounts.till_safe sf
 CROSS JOIN LATERAL (SELECT to_date('iday', 'YYYY-MM-DD') AS d) g
 CROSS JOIN LATERAL (SELECT (g.d::date)::timestamp AT TIME ZONE 'Asia/Kolkata' AS t0,
                          (g.d::date + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' AS t1) b
 CROSS JOIN LATERAL (
        SELECT COALESCE(lc.total, 0)
               + COALESCE((SELECT sum(CASE WHEN f.cat IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'TRANSFER_IN', 'MONEY_IN') THEN f.amt WHEN f.cat IN ('FLOAT_ISSUE', 'TOP_UP', 'REMIT', 'SAFE_TRANSFER', 'MONEY_OUT') THEN -f.amt ELSE 0 END) FROM (
        SELECT m.tcm_kind::text AS cat, x.at AS sb_at, x.amt, m.tcm_doc_no AS doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name)) AS who
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = COALESCE(s.tss_operator_id, m.tcm_done_by)
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_receipt_status IS NULL
           AND m.tcm_kind IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'FLOAT_ISSUE', 'TOP_UP', 'REMIT',
                              'SAFE_TRANSFER', 'EXCHANGE')
           AND x.at IS NOT NULL
        UNION ALL
        SELECT m.tcm_kind::text, m.tcm_received_on, m.tcm_received_amount, m.tcm_doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name))
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_status = 'POSTED'
           AND m.tcm_receipt_status = 'RECEIVED'
        UNION ALL
        SELECT 'TRANSFER_IN', x.at, x.amt, m.tcm_doc_no, f2.tsf_name
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_safe f2 ON f2.tsf_id = m.tcm_safe_id
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_to_safe_id = sf.tsf_id AND m.tcm_kind = 'SAFE_TRANSFER' AND m.tcm_is_deleted = false
           AND x.at IS NOT NULL
        UNION ALL
        SELECT CASE t.td_dr_cr WHEN 'DR' THEN 'MONEY_IN' ELSE 'MONEY_OUT' END, x.at, x.amt,
               h.avh_voucher_refno, l.led_name
          FROM accounts.acc_tender_detail t
          JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = t.td_voucher_id
          LEFT JOIN accounts.acc_ledger_master l ON l.led_id = h.avh_party_id
         CROSS JOIN LATERAL (VALUES
               (COALESCE(h.avh_posted_on, h.avh_created_on), t.td_total_amt),
               (CASE WHEN h.avh_voucher_status = 'CANCELLED' THEN h.avh_status_on END, -t.td_total_amt)) AS x(at, amt)
         WHERE t.td_tender_ledger_id = sf.tsf_ledger_id AND t.td_tender_type_id = 1
           AND t.td_src_doc_type <> 'VOUCHER'
           AND h.avh_is_deleted = false
           AND ((h.avh_voucher_status = 'POSTED' AND t.td_is_deleted = false AND t.td_is_voided = false)
                OR h.avh_voucher_status = 'CANCELLED')
           AND x.at IS NOT NULL) f
                            WHERE f.sb_at > COALESCE(lc.at, '-infinity'::timestamptz) AND f.sb_at < b.t0), 0) AS opening
          FROM (SELECT 1) one
          LEFT JOIN LATERAL (SELECT c.tct_total_counted AS total, c.tct_counted_on AS at FROM accounts.till_count c
                              WHERE c.tct_safe_id = sf.tsf_id AND c.tct_kind = 'SAFE' AND c.tct_is_deleted = false
                                AND c.tct_counted_on < b.t0
                              ORDER BY c.tct_counted_on DESC LIMIT 1) lc ON true) op
 CROSS JOIN LATERAL (
        SELECT f.cat, f.sb_at, f.amt, f.doc_no, f.who, CASE WHEN f.cat IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'TRANSFER_IN', 'MONEY_IN') THEN f.amt WHEN f.cat IN ('FLOAT_ISSUE', 'TOP_UP', 'REMIT', 'SAFE_TRANSFER', 'MONEY_OUT') THEN -f.amt ELSE 0 END AS signed FROM (
        SELECT m.tcm_kind::text AS cat, x.at AS sb_at, x.amt, m.tcm_doc_no AS doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name)) AS who
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = COALESCE(s.tss_operator_id, m.tcm_done_by)
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_receipt_status IS NULL
           AND m.tcm_kind IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'FLOAT_ISSUE', 'TOP_UP', 'REMIT',
                              'SAFE_TRANSFER', 'EXCHANGE')
           AND x.at IS NOT NULL
        UNION ALL
        SELECT m.tcm_kind::text, m.tcm_received_on, m.tcm_received_amount, m.tcm_doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name))
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_status = 'POSTED'
           AND m.tcm_receipt_status = 'RECEIVED'
        UNION ALL
        SELECT 'TRANSFER_IN', x.at, x.amt, m.tcm_doc_no, f2.tsf_name
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_safe f2 ON f2.tsf_id = m.tcm_safe_id
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_to_safe_id = sf.tsf_id AND m.tcm_kind = 'SAFE_TRANSFER' AND m.tcm_is_deleted = false
           AND x.at IS NOT NULL
        UNION ALL
        SELECT CASE t.td_dr_cr WHEN 'DR' THEN 'MONEY_IN' ELSE 'MONEY_OUT' END, x.at, x.amt,
               h.avh_voucher_refno, l.led_name
          FROM accounts.acc_tender_detail t
          JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = t.td_voucher_id
          LEFT JOIN accounts.acc_ledger_master l ON l.led_id = h.avh_party_id
         CROSS JOIN LATERAL (VALUES
               (COALESCE(h.avh_posted_on, h.avh_created_on), t.td_total_amt),
               (CASE WHEN h.avh_voucher_status = 'CANCELLED' THEN h.avh_status_on END, -t.td_total_amt)) AS x(at, amt)
         WHERE t.td_tender_ledger_id = sf.tsf_ledger_id AND t.td_tender_type_id = 1
           AND t.td_src_doc_type <> 'VOUCHER'
           AND h.avh_is_deleted = false
           AND ((h.avh_voucher_status = 'POSTED' AND t.td_is_deleted = false AND t.td_is_voided = false)
                OR h.avh_voucher_status = 'CANCELLED')
           AND x.at IS NOT NULL) f
         WHERE f.sb_at >= b.t0 AND f.sb_at < b.t1
        UNION ALL
        SELECT 'SAFE_COUNT', c.tct_counted_on, c.tct_total_counted - COALESCE(c.tct_expected, c.tct_total_counted),
               'count ' || c.tct_attempt_no, COALESCE(cu.usr_full_name, cu.usr_login_name),
               c.tct_total_counted - COALESCE(c.tct_expected, c.tct_total_counted)
          FROM accounts.till_count c
          LEFT JOIN public.user_master cu ON cu.usr_id = c.tct_counted_by
         WHERE c.tct_safe_id = sf.tsf_id AND c.tct_kind = 'SAFE' AND c.tct_is_deleted = false
           AND c.tct_counted_on >= b.t0 AND c.tct_counted_on < b.t1) f
 WHERE sf.tsf_is_deleted = false AND sf.tsf_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR sf.tsf_branch_id::text = 'ibranch_id')
   AND sf.tsf_id::text = 'isafe_id'
 ORDER BY f.sb_at, f.doc_no$seed$)
    ,(169, 'TILL RPT PEOPLE', 'Till Reports pickers: the people met in the company''s till data — irole CASHIER (session cashiers) or APPROVER (people who decided an approval). ibranch_id '''' = every branch.', 'person'           , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT u.usr_id AS person_id, COALESCE(u.usr_full_name, u.usr_login_name) AS person, u.usr_login_name, u.usr_type
  FROM public.user_master u
 WHERE ('irole' = 'CASHIER' AND EXISTS (
            SELECT 1 FROM accounts.till_session s
             WHERE s.tss_operator_id = u.usr_id AND s.tss_is_deleted = false AND s.tss_company_id::text = 'icompany_id'
               AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')))
    OR ('irole' = 'APPROVER' AND EXISTS (
            SELECT 1 FROM accounts.till_approval a
             WHERE a.tap_decided_by = u.usr_id AND a.tap_is_deleted = false AND a.tap_company_id::text = 'icompany_id'
               AND (NULLIF('ibranch_id', '') IS NULL OR a.tap_branch_id::text = 'ibranch_id')))
 ORDER BY 2$seed$)
    ,(170, 'TILL CASH POSITION', 'S11 Cash Position: one row per branch with a till counter or safe, as at the end of iday — day status, an older day still open, live sessions, awaiting receipt, safe book and insured limit, oldest safe count, in transit, variance on the day and month to date, approvals waiting, last till activity, HO''s last review, flags.', 'branch_name'      , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT br.br_id AS branch_id, br.br_name AS branch_name,
       COALESCE(dy.tbd_status, 'NOT OPEN') AS day_status, dy.tbd_id, dy.tbd_acc_year,
       to_char(od.d, 'DD-MM') AS old_open_day,
       lv.live, lv.over_hours, lv.longest_hours, lv.max_hours,
       COALESCE(aw.awaiting, 0) AS awaiting,
       COALESCE(sb.safe_book, 0) AS safe_book, COALESCE(sb.insured_limit, 0) AS insured_limit,
       sb.safes, sb.oldest_count_on,
       CASE WHEN sb.safes = 0 THEN '' WHEN sb.oldest_count_on IS NULL THEN 'never'
            WHEN sb.oldest_count_on = g.d THEN 'today' ELSE to_char(sb.oldest_count_on, 'DD-MM') END AS safe_count,
       COALESCE(tr.in_transit, 0) AS in_transit, tr.transit_days,
       COALESCE(vt.var_day, 0) AS var_day, COALESCE(vm.var_mtd, 0) AS var_mtd,
       COALESCE(ap.pending, 0) AS approvals,
       la.last_at,
       CASE WHEN la.last_at IS NULL THEN '' WHEN (la.last_at AT TIME ZONE 'Asia/Kolkata')::date = g.d THEN to_char(la.last_at AT TIME ZONE 'Asia/Kolkata', 'HH12:MI AM')
            ELSE to_char(la.last_at AT TIME ZONE 'Asia/Kolkata', 'DD-MM HH12:MI AM') END AS last_activity,
       COALESCE(rv.outcome || ' ' || to_char(rv.reviewed_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM'), '') AS last_review,
       concat_ws(' · ',
         CASE WHEN od.d IS NOT NULL THEN 'business day ' || to_char(od.d, 'DD-MM') || ' is still open' END,
         CASE WHEN lv.over_hours > 0 THEN lv.over_hours || ' session(s) open ' || lv.longest_hours || ' h (max ' || lv.max_hours || ' h)' END,
         CASE WHEN sb.safes > 0 AND (sb.oldest_count_on IS NULL OR sb.oldest_count_on < g.d - 1)
              THEN 'safe last counted ' || COALESCE(to_char(sb.oldest_count_on, 'DD-MM'), 'never') END,
         CASE WHEN tr.transit_days >= 2 THEN to_char(tr.in_transit, 'FM99,99,99,990.00') || ' in transit for ' || tr.transit_days || ' days' END,
         CASE WHEN sb.insured_limit > 0 AND sb.safe_book >= sb.insured_limit * 0.95
              THEN 'safe at ' || round(sb.safe_book / sb.insured_limit * 100) || '% of its insured limit' END
       ) AS flags
  FROM public.branch_master br
 CROSS JOIN LATERAL (SELECT to_date('iday', 'YYYY-MM-DD') AS d,
                          (to_date('iday', 'YYYY-MM-DD') + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' AS t1,
                          date_trunc('month', to_date('iday', 'YYYY-MM-DD'))::date AS m0) g
  LEFT JOIN accounts.till_business_day dy
         ON dy.tbd_branch_id = br.br_id AND dy.tbd_business_date = g.d AND dy.tbd_is_deleted = false
  LEFT JOIN LATERAL (SELECT min(d2.tbd_business_date) AS d FROM accounts.till_business_day d2
                      WHERE d2.tbd_branch_id = br.br_id AND d2.tbd_is_deleted = false AND d2.tbd_business_date < g.d
                        AND (d2.tbd_closed_on IS NULL OR d2.tbd_closed_on >= g.t1)
                        AND d2.tbd_opened_on < g.t1) od ON true
 CROSS JOIN LATERAL (SELECT count(*) AS live,
                            count(*) FILTER (WHERE round((extract(epoch FROM (LEAST(now(), g.t1) - s.tss_opened_on)) / 3600)::numeric, 1) > COALESCE(
         (SELECT NULLIF(v.asv_value, '')::numeric FROM public.app_setting_value v
           WHERE v.asv_setting_key = 'till.session_max_hours' AND v.asv_is_deleted = false
             AND ((v.asv_scope = 'BRANCH' AND v.asv_branch_id = s.tss_branch_id)
                  OR (v.asv_scope = 'COMPANY' AND v.asv_company_id = s.tss_company_id))
           ORDER BY CASE v.asv_scope WHEN 'BRANCH' THEN 0 ELSE 1 END LIMIT 1),
         (SELECT NULLIF(d.asd_default_value, '')::numeric FROM public.app_setting_def d
           WHERE d.asd_key = 'till.session_max_hours' LIMIT 1), 14)) AS over_hours,
                            max(round((extract(epoch FROM (LEAST(now(), g.t1) - s.tss_opened_on)) / 3600)::numeric, 1)) AS longest_hours,
                            max(COALESCE(
         (SELECT NULLIF(v.asv_value, '')::numeric FROM public.app_setting_value v
           WHERE v.asv_setting_key = 'till.session_max_hours' AND v.asv_is_deleted = false
             AND ((v.asv_scope = 'BRANCH' AND v.asv_branch_id = s.tss_branch_id)
                  OR (v.asv_scope = 'COMPANY' AND v.asv_company_id = s.tss_company_id))
           ORDER BY CASE v.asv_scope WHEN 'BRANCH' THEN 0 ELSE 1 END LIMIT 1),
         (SELECT NULLIF(d.asd_default_value, '')::numeric FROM public.app_setting_def d
           WHERE d.asd_key = 'till.session_max_hours' LIMIT 1), 14)) AS max_hours
                       FROM accounts.till_session s
                      WHERE s.tss_branch_id = br.br_id AND s.tss_is_deleted = false AND s.tss_status <> 'VOIDED' AND s.tss_opened_on < g.t1
   AND (s.tss_closed_on IS NULL OR s.tss_closed_on >= g.t1)) lv
 CROSS JOIN LATERAL (SELECT sum(m.tcm_amount) AS awaiting FROM accounts.till_cash_movement m
                      WHERE m.tcm_branch_id = br.br_id AND m.tcm_is_deleted = false AND m.tcm_status = 'POSTED'
                        AND m.tcm_receipt_status IS NOT NULL AND m.tcm_created_on < g.t1
                        AND (m.tcm_received_on IS NULL OR m.tcm_received_on >= g.t1)) aw
 CROSS JOIN LATERAL (
        SELECT count(*) AS safes, sum(bk.book) AS safe_book,
               sum(sf.tsf_insured_limit) FILTER (WHERE sf.tsf_insured_limit > 0) AS insured_limit,
               min((bk.counted_at AT TIME ZONE 'Asia/Kolkata')::date) AS oldest_count_on
          FROM accounts.till_safe sf
         CROSS JOIN LATERAL (
                SELECT lc.at AS counted_at,
                       COALESCE(lc.total, 0)
                       + COALESCE((SELECT sum(CASE WHEN f.cat IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'TRANSFER_IN', 'MONEY_IN') THEN f.amt WHEN f.cat IN ('FLOAT_ISSUE', 'TOP_UP', 'REMIT', 'SAFE_TRANSFER', 'MONEY_OUT') THEN -f.amt ELSE 0 END) FROM (
        SELECT m.tcm_kind::text AS cat, x.at AS sb_at, x.amt, m.tcm_doc_no AS doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name)) AS who
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = COALESCE(s.tss_operator_id, m.tcm_done_by)
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_receipt_status IS NULL
           AND m.tcm_kind IN ('CLOSE_HANDOVER', ('DR' || 'OP'), 'PICKUP', 'FLOAT_ISSUE', 'TOP_UP', 'REMIT',
                              'SAFE_TRANSFER', 'EXCHANGE')
           AND x.at IS NOT NULL
        UNION ALL
        SELECT m.tcm_kind::text, m.tcm_received_on, m.tcm_received_amount, m.tcm_doc_no,
               concat_ws(' · ', s.tss_session_no, COALESCE(u.usr_full_name, u.usr_login_name))
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_session s ON s.tss_id = m.tcm_session_id
          LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
         WHERE m.tcm_safe_id = sf.tsf_id AND m.tcm_is_deleted = false AND m.tcm_status = 'POSTED'
           AND m.tcm_receipt_status = 'RECEIVED'
        UNION ALL
        SELECT 'TRANSFER_IN', x.at, x.amt, m.tcm_doc_no, f2.tsf_name
          FROM accounts.till_cash_movement m
          LEFT JOIN accounts.till_safe f2 ON f2.tsf_id = m.tcm_safe_id
         CROSS JOIN LATERAL (VALUES (m.tcm_created_on, m.tcm_amount),
                                    (m.tcm_voided_on, -m.tcm_amount)) AS x(at, amt)
         WHERE m.tcm_to_safe_id = sf.tsf_id AND m.tcm_kind = 'SAFE_TRANSFER' AND m.tcm_is_deleted = false
           AND x.at IS NOT NULL
        UNION ALL
        SELECT CASE t.td_dr_cr WHEN 'DR' THEN 'MONEY_IN' ELSE 'MONEY_OUT' END, x.at, x.amt,
               h.avh_voucher_refno, l.led_name
          FROM accounts.acc_tender_detail t
          JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = t.td_voucher_id
          LEFT JOIN accounts.acc_ledger_master l ON l.led_id = h.avh_party_id
         CROSS JOIN LATERAL (VALUES
               (COALESCE(h.avh_posted_on, h.avh_created_on), t.td_total_amt),
               (CASE WHEN h.avh_voucher_status = 'CANCELLED' THEN h.avh_status_on END, -t.td_total_amt)) AS x(at, amt)
         WHERE t.td_tender_ledger_id = sf.tsf_ledger_id AND t.td_tender_type_id = 1
           AND t.td_src_doc_type <> 'VOUCHER'
           AND h.avh_is_deleted = false
           AND ((h.avh_voucher_status = 'POSTED' AND t.td_is_deleted = false AND t.td_is_voided = false)
                OR h.avh_voucher_status = 'CANCELLED')
           AND x.at IS NOT NULL) f
                                    WHERE f.sb_at > COALESCE(lc.at, '-infinity'::timestamptz) AND f.sb_at < g.t1), 0) AS book
                  FROM (SELECT 1) one
                  LEFT JOIN LATERAL (SELECT c.tct_total_counted AS total, c.tct_counted_on AS at FROM accounts.till_count c
                                      WHERE c.tct_safe_id = sf.tsf_id AND c.tct_kind = 'SAFE' AND c.tct_is_deleted = false
                                        AND c.tct_counted_on < g.t1
                                      ORDER BY c.tct_counted_on DESC LIMIT 1) lc ON true) bk
         WHERE sf.tsf_branch_id = br.br_id AND sf.tsf_is_deleted = false AND sf.tsf_is_active = true) sb
 CROSS JOIN LATERAL (SELECT sum(m.tcm_amount) AS in_transit, (g.d - min(m.tcm_doc_date)::date) AS transit_days
                       FROM accounts.till_cash_movement m
                      WHERE m.tcm_branch_id = br.br_id AND m.tcm_kind = 'REMIT' AND m.tcm_is_deleted = false
                        AND m.tcm_created_on < g.t1 AND (m.tcm_voided_on IS NULL OR m.tcm_voided_on >= g.t1)
                        AND (m.tcm_confirmed_on IS NULL OR m.tcm_confirmed_on >= g.t1)) tr
 CROSS JOIN LATERAL (SELECT sum(cv.tvr_variance) AS var_day FROM accounts.till_session s
                      CROSS JOIN LATERAL (SELECT v.tvr_variance, v.tvr_treatment
                     FROM accounts.till_variance v
                    WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage = 'CLOSE' AND v.tvr_tender_type_id = 1
                      AND v.tvr_is_deleted = false AND v.tvr_status <> 'REVERSED'
                    ORDER BY v.tvr_created_on DESC LIMIT 1) cv
                      WHERE s.tss_branch_id = br.br_id AND s.tss_is_deleted = false AND s.tss_business_date = g.d) vt
 CROSS JOIN LATERAL (SELECT sum(cv.tvr_variance) AS var_mtd FROM accounts.till_session s
                      CROSS JOIN LATERAL (SELECT v.tvr_variance, v.tvr_treatment
                     FROM accounts.till_variance v
                    WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage = 'CLOSE' AND v.tvr_tender_type_id = 1
                      AND v.tvr_is_deleted = false AND v.tvr_status <> 'REVERSED'
                    ORDER BY v.tvr_created_on DESC LIMIT 1) cv
                      WHERE s.tss_branch_id = br.br_id AND s.tss_is_deleted = false
                        AND s.tss_business_date >= g.m0 AND s.tss_business_date <= g.d) vm
 CROSS JOIN LATERAL (SELECT count(*) AS pending FROM accounts.till_approval a
                      WHERE a.tap_branch_id = br.br_id AND a.tap_is_deleted = false AND a.tap_requested_on < g.t1
                        AND (a.tap_status = 'PENDING' OR a.tap_decided_on >= g.t1)
                        AND (a.tap_expires_on IS NULL OR a.tap_expires_on >= LEAST(now(), g.t1))) ap
 CROSS JOIN LATERAL (SELECT max(e.tev_event_on) AS last_at FROM accounts.till_event e
                      WHERE e.tev_branch_id = br.br_id AND e.tev_event_on < g.t1) la
  LEFT JOIN LATERAL (SELECT r.tsr_outcome AS outcome, r.tsr_reviewed_on AS reviewed_on
                       FROM accounts.till_session_review r
                      WHERE r.tsr_branch_id = br.br_id AND r.tsr_reviewed_on < g.t1
                      ORDER BY r.tsr_reviewed_on DESC LIMIT 1) rv ON true
 WHERE br.br_is_deleted = false AND br.br_comp_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR br.br_id::text = 'ibranch_id')
   AND (EXISTS (SELECT 1 FROM accounts.till_counter c WHERE c.tcn_branch_id = br.br_id AND c.tcn_is_deleted = false)
        OR EXISTS (SELECT 1 FROM accounts.till_safe f WHERE f.tsf_branch_id = br.br_id AND f.tsf_is_deleted = false))
 ORDER BY br.br_name$seed$)
    ,(171, 'TILL CASH POSITION LIVE', 'S11 Cash Position: the sessions still holding a drawer at the end of iday, every branch of the company (ibranch_id narrows) — the screen asks /till/sessions/expected for each one''s cash.', 'tss_opened_on'    , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT s.tss_id, s.tss_acc_year, s.tss_branch_id, s.tss_session_no, s.tss_status, s.tss_opened_on,
       COALESCE(u.usr_full_name, u.usr_login_name) AS cashier, c.tcn_code AS counter_code
  FROM accounts.till_session s
 CROSS JOIN LATERAL (SELECT to_date('iday', 'YYYY-MM-DD') AS d,
                          (to_date('iday', 'YYYY-MM-DD') + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' AS t1,
                          date_trunc('month', to_date('iday', 'YYYY-MM-DD'))::date AS m0) g
  LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
  LEFT JOIN accounts.till_counter c ON c.tcn_id = s.tss_counter_id
 WHERE s.tss_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')
   AND s.tss_is_deleted = false AND s.tss_status <> 'VOIDED' AND s.tss_opened_on < g.t1
   AND (s.tss_closed_on IS NULL OR s.tss_closed_on >= g.t1)
 ORDER BY s.tss_opened_on$seed$)
    ,(172, 'TILL CASH POSITION EVENTS', 'S11 Cash Position: the exceptions of iday (IST), every branch, newest first — pickups, top-ups, recounts, force closes, reopens, wrong PINs, movement voids, re-tenders, suspends, approval requests.', 'tev_event_on'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT e.tev_event_on, to_char(e.tev_event_on AT TIME ZONE 'Asia/Kolkata', 'HH12:MI AM') AS at_text,
       br.br_name AS branch_name, k.code,
       concat_ws(' — ',
         concat_ws(' ', COALESCE(s.tss_session_no, c.tcn_code), COALESCE(u.usr_full_name, u.usr_login_name)),
         CASE k.code
           WHEN 'PICKUP' THEN 'pickup'
           WHEN 'TOP_UP' THEN 'top-up'
           WHEN 'SESSION_RECOUNT' THEN 'recount'
           WHEN 'SESSION_FORCE_CLOSE' THEN 'force closed'
           WHEN 'SESSION_REOPEN' THEN 'reopened'
           WHEN 'PIN_FAIL' THEN 'wrong PIN'
           WHEN 'MOVEMENT_VOIDED' THEN 'movement voided'
           WHEN 'RETENDER' THEN 're-tendered'
           WHEN 'SESSION_SUSPEND' THEN 'suspended'
           WHEN 'APPROVAL_REQUESTED' THEN 'approval asked' || COALESCE(' (' || (e.tev_payload->>'event') || ')', '')
           ELSE lower(replace(k.code, '_', ' ')) END
         || COALESCE(' ' || to_char(e.tev_amount, 'FM99,99,99,990.00'), '')) AS what,
       e.tev_amount, e.tev_session_id, s.tss_acc_year
  FROM accounts.till_event e
 CROSS JOIN LATERAL (SELECT to_date('iday', 'YYYY-MM-DD') AS d,
                          (to_date('iday', 'YYYY-MM-DD') + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' AS t1,
                          date_trunc('month', to_date('iday', 'YYYY-MM-DD'))::date AS m0) g
  LEFT JOIN accounts.till_session s ON s.tss_id = e.tev_session_id
  LEFT JOIN accounts.till_counter c ON c.tcn_id = COALESCE(e.tev_counter_id, s.tss_counter_id)
  LEFT JOIN public.branch_master br ON br.br_id = e.tev_branch_id
 CROSS JOIN LATERAL (SELECT CASE WHEN e.tev_event_code = 'MOVEMENT_POSTED' THEN e.tev_payload->>'kind'
                                 ELSE e.tev_event_code END AS code) k
  LEFT JOIN public.user_master u
         ON u.usr_id = CASE WHEN k.code = 'PIN_FAIL' THEN COALESCE(NULLIF(e.tev_payload->>'witnessBy', '')::uuid, e.tev_user_id) ELSE COALESCE(s.tss_operator_id, e.tev_user_id) END
 WHERE e.tev_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR e.tev_branch_id::text = 'ibranch_id')
   AND (e.tev_event_on AT TIME ZONE 'Asia/Kolkata')::date = g.d
   AND k.code IN ('PICKUP', 'TOP_UP', 'SESSION_RECOUNT', 'SESSION_FORCE_CLOSE', 'SESSION_REOPEN', 'PIN_FAIL', 'MOVEMENT_VOIDED', 'RETENDER', 'SESSION_SUSPEND', 'NO_SALE', 'APPROVAL_REQUESTED')
 ORDER BY e.tev_event_on DESC$seed$)
    ,(173, 'TILL CASH POSITION CASHIERS', 'S11 Cash Position: month to date (1st of iday''s month → iday), every branch — cashiers with a cash short at the close: sessions, shorts, total short, recovered; worst first.', 'short_total'      , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT u.usr_id AS cashier_id, COALESCE(u.usr_full_name, u.usr_login_name) AS cashier,
       string_agg(DISTINCT br.br_name, ', ') AS stores,
       count(*) AS sessions,
       count(*) FILTER (WHERE cv.tvr_variance < 0) AS shorts,
       COALESCE(sum(cv.tvr_variance) FILTER (WHERE cv.tvr_variance < 0), 0) AS short_total,
       COALESCE(-sum(cv.tvr_variance) FILTER (WHERE cv.tvr_variance < 0 AND cv.tvr_treatment = 'RECOVER'), 0) AS recovered
  FROM accounts.till_session s
 CROSS JOIN LATERAL (SELECT to_date('iday', 'YYYY-MM-DD') AS d,
                          (to_date('iday', 'YYYY-MM-DD') + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' AS t1,
                          date_trunc('month', to_date('iday', 'YYYY-MM-DD'))::date AS m0) g
  LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
  LEFT JOIN public.branch_master br ON br.br_id = s.tss_branch_id
  LEFT JOIN LATERAL (SELECT v.tvr_variance, v.tvr_treatment
                     FROM accounts.till_variance v
                    WHERE v.tvr_session_id = s.tss_id AND v.tvr_stage = 'CLOSE' AND v.tvr_tender_type_id = 1
                      AND v.tvr_is_deleted = false AND v.tvr_status <> 'REVERSED'
                    ORDER BY v.tvr_created_on DESC LIMIT 1) cv ON true
 WHERE s.tss_is_deleted = false AND s.tss_status <> 'VOIDED'
   AND s.tss_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')
   AND s.tss_business_date >= g.m0 AND s.tss_business_date <= g.d
 GROUP BY u.usr_id, u.usr_full_name, u.usr_login_name
HAVING count(*) FILTER (WHERE cv.tvr_variance < 0) > 0
 ORDER BY 6, 2$seed$)
    ,(174, 'TILL CASH POSITION REVIEWS', 'S11 Cash Position, Add HO review: one branch''s till_session_review rows up to the end of iday, newest first — what was reviewed (the day or a session), outcome, who, note.', 'tsr_reviewed_on'  , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT r.tsr_id, r.tsr_reviewed_on, to_char(r.tsr_reviewed_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM HH12:MI AM') AS on_text,
       COALESCE(s.tss_session_no, 'day ' || to_char(d.tbd_business_date, 'DD-MM')) AS reviewing,
       r.tsr_outcome, COALESCE(u.usr_full_name, u.usr_login_name) AS reviewer, COALESCE(r.tsr_note, '') AS note
  FROM accounts.till_session_review r
 CROSS JOIN LATERAL (SELECT to_date('iday', 'YYYY-MM-DD') AS d,
                          (to_date('iday', 'YYYY-MM-DD') + 1)::timestamp AT TIME ZONE 'Asia/Kolkata' AS t1,
                          date_trunc('month', to_date('iday', 'YYYY-MM-DD'))::date AS m0) g
  LEFT JOIN accounts.till_session s ON s.tss_id = r.tsr_session_id
  LEFT JOIN accounts.till_business_day d ON d.tbd_id = r.tsr_day_id
  LEFT JOIN public.user_master u ON u.usr_id = r.tsr_reviewed_by
 WHERE r.tsr_company_id::text = 'icompany_id' AND r.tsr_branch_id::text = 'ibranch_id'
   AND r.tsr_reviewed_on < g.t1
 ORDER BY r.tsr_reviewed_on DESC$seed$)
    ,(175, 'TILL RPT CASHIER PERFORMANCE', 'Till Reports, Cashier performance tab: one row per cashier over a business-date range — sessions, billing hours, posted bills, item lines, items per bill, bills per hour, average bill, minutes between bills, bills cancelled, re-tenders. Bills are those keyed in the cashier''s sessions (sb_session_id).', 'cashier'          , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT u.usr_id AS cashier_id, COALESCE(u.usr_full_name, u.usr_login_name) AS cashier,
       count(*) AS sessions,
       sum(round((extract(epoch FROM (COALESCE(s.tss_billing_ended_on, s.tss_closed_on, now()) - s.tss_opened_on)) / 3600)::numeric, 2)) AS hours,
       sum(bl.bills) AS bills,
       sum(bl.lines) AS lines,
       round(sum(bl.lines)::numeric / NULLIF(sum(bl.bills), 0), 1) AS items_per_bill,
       round(sum(bl.bills)::numeric / NULLIF(sum(round((extract(epoch FROM (COALESCE(s.tss_billing_ended_on, s.tss_closed_on, now()) - s.tss_opened_on)) / 3600)::numeric, 2)), 0), 1) AS bills_per_hour,
       sum(bl.sales) AS sales,
       round(sum(bl.sales) / NULLIF(sum(bl.bills), 0), 2) AS avg_bill,
       round((sum(extract(epoch FROM (bl.last_at - bl.first_at))) FILTER (WHERE bl.bills > 1)
              / NULLIF(sum(bl.bills - 1) FILTER (WHERE bl.bills > 1), 0) / 60)::numeric, 1) AS gap_minutes,
       sum(bl.cancelled) AS cancelled,
       sum(rt.retenders) AS retenders
  FROM accounts.till_session s
  LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
  LEFT JOIN LATERAL (SELECT count(*) FILTER (WHERE b.sb_status = 'POSTED') AS bills,
                          count(*) FILTER (WHERE b.sb_status = 'CANCELLED') AS cancelled,
                          COALESCE(sum(b.sb_bill_amt) FILTER (WHERE b.sb_status = 'POSTED'), 0) AS sales,
                          min(b.sb_created_on) FILTER (WHERE b.sb_status = 'POSTED') AS first_at,
                          max(b.sb_created_on) FILTER (WHERE b.sb_status = 'POSTED') AS last_at,
                          COALESCE(sum((SELECT count(*) FROM sales.sale_bill_item i
                                         WHERE i.sbi_bill_id = b.sb_id AND i.sbi_acc_year = b.sb_acc_year
                                           AND i.sbi_is_deleted = false)) FILTER (WHERE b.sb_status = 'POSTED'), 0) AS lines
                     FROM sales.sale_bill b
                    WHERE b.sb_session_id = s.tss_id AND b.sb_is_deleted = false) bl ON true
  LEFT JOIN LATERAL (SELECT count(*) AS retenders FROM accounts.till_event e
                    WHERE e.tev_session_id = s.tss_id AND e.tev_event_code = 'RETENDER') rt ON true
 WHERE s.tss_is_deleted = false AND s.tss_status <> 'VOIDED'
   AND s.tss_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')
   AND s.tss_business_date::text >= 'ifrom_date' AND s.tss_business_date::text <= 'ito_date'
   AND (NULLIF('icounter_id', '') IS NULL OR s.tss_counter_id::text = 'icounter_id')
   AND (NULLIF('ioperator_id', '') IS NULL OR s.tss_operator_id::text = 'ioperator_id')
 GROUP BY u.usr_id, u.usr_full_name, u.usr_login_name
 ORDER BY 2$seed$)
    ,(176, 'TILL RPT PERFORMANCE SESSIONS', 'Till Reports, Cashier performance tab, lower grid: the same figures per session (the screen sends the picked cashier as ioperator_id), newest first.', 'tss_opened_on'    , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT s.tss_id, s.tss_acc_year, s.tss_company_id, s.tss_branch_id, s.tss_session_no,
       to_char(s.tss_business_date, 'DD-MM-YYYY') AS business_date, c.tcn_code AS counter_code, COALESCE(u.usr_full_name, u.usr_login_name) AS cashier,
       to_char(s.tss_opened_on AT TIME ZONE 'Asia/Kolkata', 'HH12:MI AM') AS opened_at,
       round((extract(epoch FROM (COALESCE(s.tss_billing_ended_on, s.tss_closed_on, now()) - s.tss_opened_on)) / 3600)::numeric, 2) AS hours, bl.bills, bl.lines,
       round(bl.lines::numeric / NULLIF(bl.bills, 0), 1) AS items_per_bill,
       round(bl.bills::numeric / NULLIF(round((extract(epoch FROM (COALESCE(s.tss_billing_ended_on, s.tss_closed_on, now()) - s.tss_opened_on)) / 3600)::numeric, 2), 0), 1) AS bills_per_hour,
       bl.sales, round(bl.sales / NULLIF(bl.bills, 0), 2) AS avg_bill,
       CASE WHEN bl.bills > 1
            THEN round((extract(epoch FROM (bl.last_at - bl.first_at)) / (bl.bills - 1) / 60)::numeric, 1) END AS gap_minutes,
       bl.cancelled, rt.retenders, replace(s.tss_status, '_', ' ') AS status_text, s.tss_opened_on
  FROM accounts.till_session s
  JOIN accounts.till_counter c ON c.tcn_id = s.tss_counter_id
  LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
  LEFT JOIN LATERAL (SELECT count(*) FILTER (WHERE b.sb_status = 'POSTED') AS bills,
                          count(*) FILTER (WHERE b.sb_status = 'CANCELLED') AS cancelled,
                          COALESCE(sum(b.sb_bill_amt) FILTER (WHERE b.sb_status = 'POSTED'), 0) AS sales,
                          min(b.sb_created_on) FILTER (WHERE b.sb_status = 'POSTED') AS first_at,
                          max(b.sb_created_on) FILTER (WHERE b.sb_status = 'POSTED') AS last_at,
                          COALESCE(sum((SELECT count(*) FROM sales.sale_bill_item i
                                         WHERE i.sbi_bill_id = b.sb_id AND i.sbi_acc_year = b.sb_acc_year
                                           AND i.sbi_is_deleted = false)) FILTER (WHERE b.sb_status = 'POSTED'), 0) AS lines
                     FROM sales.sale_bill b
                    WHERE b.sb_session_id = s.tss_id AND b.sb_is_deleted = false) bl ON true
  LEFT JOIN LATERAL (SELECT count(*) AS retenders FROM accounts.till_event e
                    WHERE e.tev_session_id = s.tss_id AND e.tev_event_code = 'RETENDER') rt ON true
 WHERE s.tss_is_deleted = false AND s.tss_status <> 'VOIDED'
   AND s.tss_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')
   AND s.tss_business_date::text >= 'ifrom_date' AND s.tss_business_date::text <= 'ito_date'
   AND (NULLIF('icounter_id', '') IS NULL OR s.tss_counter_id::text = 'icounter_id')
   AND (NULLIF('ioperator_id', '') IS NULL OR s.tss_operator_id::text = 'ioperator_id')
 ORDER BY s.tss_opened_on DESC$seed$)
    ,(177, 'TILL RPT LEDGER CHECK', 'Till Reports, Ledger check tab: one row per session — the till cash ledger''s legs of the session (the branch''s CASH tender ledger, av_session_id) against what they must come to once it is closed (tss_float_left − the carried-in float). OFF = a posting bug, not a cash problem. idiff = ''1'' lists OFF only. LIVE sessions show what the books hold so far.', 'tss_opened_on'    , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT s.tss_id, s.tss_acc_year, s.tss_company_id, s.tss_branch_id, s.tss_session_no,
       to_char(s.tss_business_date, 'DD-MM-YYYY') AS business_date, c.tcn_code AS counter_code, COALESCE(u.usr_full_name, u.usr_login_name) AS cashier,
       replace(s.tss_status, '_', ' ') AS status_text, s.tss_status, s.tss_float_mode,
       s.tss_float_issued, s.tss_float_left,
       COALESCE(lg.books, 0) AS books, COALESCE(lg.legs, 0) AS legs,
       CASE WHEN s.tss_status = 'CLOSED'
            THEN s.tss_float_left - CASE WHEN s.tss_float_mode = 'CARRIED' THEN s.tss_float_issued ELSE 0 END END AS should,
       CASE WHEN s.tss_status = 'CLOSED'
            THEN COALESCE(lg.books, 0) - (s.tss_float_left
                   - CASE WHEN s.tss_float_mode = 'CARRIED' THEN s.tss_float_issued ELSE 0 END) END AS diff,
       CASE WHEN s.tss_status <> 'CLOSED' THEN 'LIVE'
            WHEN abs(COALESCE(lg.books, 0) - (s.tss_float_left
                   - CASE WHEN s.tss_float_mode = 'CARRIED' THEN s.tss_float_issued ELSE 0 END)) < 0.005 THEN 'OK'
            ELSE 'OFF' END AS verdict,
       s.tss_opened_on
  FROM accounts.till_session s
  JOIN accounts.till_counter c ON c.tcn_id = s.tss_counter_id
  LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
  LEFT JOIN LATERAL (SELECT sum(v.av_signed_amount) AS books, count(*) AS legs
                       FROM accounts.acc_vouchers v
                      WHERE v.av_session_id = s.tss_id AND v.av_is_deleted = false
                        AND v.av_ledger_id = (SELECT t.tnd_ledger_id FROM accounts.acc_tender_master t
           WHERE t.tnd_type_id = 1 AND t.tnd_company_id = s.tss_company_id
             AND (t.tnd_branch_id = s.tss_branch_id OR t.tnd_branch_id IS NULL)
             AND t.tnd_is_active = true AND t.tnd_is_deleted = false
           ORDER BY (t.tnd_branch_id IS NULL), t.tnd_is_default DESC, t.tnd_display_position, t.tnd_created_on
           LIMIT 1)) lg ON true
 WHERE s.tss_is_deleted = false AND s.tss_status <> 'VOIDED'
   AND s.tss_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')
   AND s.tss_business_date::text >= 'ifrom_date' AND s.tss_business_date::text <= 'ito_date'
   AND (NULLIF('icounter_id', '') IS NULL OR s.tss_counter_id::text = 'icounter_id')
   AND (NULLIF('ioperator_id', '') IS NULL OR s.tss_operator_id::text = 'ioperator_id')
   AND (NULLIF('idiff', '') IS NULL OR (s.tss_status = 'CLOSED' AND abs(COALESCE(lg.books, 0) - (s.tss_float_left - CASE WHEN s.tss_float_mode = 'CARRIED' THEN s.tss_float_issued ELSE 0 END)) >= 0.005))
 ORDER BY (s.tss_status = 'CLOSED' AND abs(COALESCE(lg.books, 0) - (s.tss_float_left - CASE WHEN s.tss_float_mode = 'CARRIED' THEN s.tss_float_issued ELSE 0 END)) >= 0.005) DESC, s.tss_opened_on DESC$seed$)
    ,(178, 'TILL RPT LEDGER LEGS', 'Till Reports, Ledger check tab, lower grid: one session''s legs on the till cash ledger in the order they were written, with a running balance (Dr +).', 'av_created_on'    , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT v.av_id, v.av_created_on, to_char(v.av_created_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM HH12:MI AM') AS at_text,
       v.av_voucher_refno AS refno, vt.vchr_type_code AS type_code, vt.vchr_type_name AS type_name,
       v.av_dr_cr AS dr_cr,
       CASE WHEN v.av_signed_amount > 0 THEN v.av_signed_amount END AS dr,
       CASE WHEN v.av_signed_amount < 0 THEN -v.av_signed_amount END AS cr,
       sum(v.av_signed_amount) OVER (ORDER BY v.av_created_on, v.av_voucher_refno, v.av_row_no) AS running,
       COALESCE(v.av_remarks, '') AS remarks
  FROM accounts.acc_vouchers v
  JOIN accounts.till_session s ON s.tss_id = v.av_session_id
  LEFT JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = v.av_voucher_type_id
 WHERE v.av_session_id::text = 'itss_id' AND v.av_is_deleted = false
   AND s.tss_company_id::text = 'icompany_id'
   AND v.av_ledger_id = (SELECT t.tnd_ledger_id FROM accounts.acc_tender_master t
           WHERE t.tnd_type_id = 1 AND t.tnd_company_id = s.tss_company_id
             AND (t.tnd_branch_id = s.tss_branch_id OR t.tnd_branch_id IS NULL)
             AND t.tnd_is_active = true AND t.tnd_is_deleted = false
           ORDER BY (t.tnd_branch_id IS NULL), t.tnd_is_default DESC, t.tnd_display_position, t.tnd_created_on
           LIMIT 1)
 ORDER BY v.av_created_on, v.av_voucher_refno, v.av_row_no$seed$)
    ,(179, 'TILL RPT TENDER RECON', 'Till Reports, Tender reconciliation tab: one row per session and non-cash tender (card, UPI, wallet, cheque, bank) — expected (Dr − Cr of the session''s tender rows, voided left out), settled (the gross the provider paid, td_settle_amount), MDR, gap, rows pending / failed / not tracked, oldest unsettled age. ipending = ''1'' lists the ones not fully settled.', 'tss_opened_on'    , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT s.tss_id, s.tss_acc_year, s.tss_company_id, s.tss_branch_id, s.tss_session_no,
       to_char(s.tss_business_date, 'DD-MM-YYYY') AS business_date, c.tcn_code AS counter_code, COALESCE(u.usr_full_name, u.usr_login_name) AS cashier,
       y.ttm_type_id AS tender_type_id, y.ttm_display_name AS tender,
       count(*) AS txns,
       sum(CASE WHEN t.td_dr_cr = 'CR' THEN -t.td_amount ELSE t.td_amount END) AS expected,
       COALESCE(sum(t.td_settle_amount) FILTER (WHERE t.td_settle_status IN ('SETTLED', 'PARTIAL')), 0) AS settled,
       COALESCE(sum(t.td_mdr_amt) FILTER (WHERE t.td_settle_status IN ('SETTLED', 'PARTIAL')), 0) AS mdr,
       sum(CASE WHEN t.td_dr_cr = 'CR' THEN -t.td_amount ELSE t.td_amount END)
         - COALESCE(sum(t.td_settle_amount) FILTER (WHERE t.td_settle_status IN ('SETTLED', 'PARTIAL')), 0) AS gap,
       count(*) FILTER (WHERE t.td_settle_status IN ('PENDING', 'PARTIAL')) AS pending_n,
       count(*) FILTER (WHERE t.td_settle_status = 'FAILED') AS failed_n,
       count(*) FILTER (WHERE t.td_settle_status = 'NA') AS not_tracked,
       (current_date - min(t.td_doc_date) FILTER (WHERE t.td_settle_status IN ('PENDING', 'PARTIAL', 'FAILED'))) AS oldest_days,
       CASE WHEN count(*) FILTER (WHERE t.td_settle_status = 'FAILED') > 0 THEN 'FAILED'
            WHEN count(*) FILTER (WHERE t.td_settle_status IN ('PENDING', 'PARTIAL')) = 0
                 AND count(*) FILTER (WHERE t.td_settle_status = 'NA') = count(*) THEN 'NOT TRACKED'
            WHEN count(*) FILTER (WHERE t.td_settle_status IN ('PENDING', 'PARTIAL')) = 0 THEN 'SETTLED'
            WHEN count(*) FILTER (WHERE t.td_settle_status IN ('SETTLED', 'PARTIAL')) > 0 THEN 'PARTIAL'
            ELSE 'PENDING' END AS state
  FROM accounts.till_session s
  JOIN accounts.till_counter c ON c.tcn_id = s.tss_counter_id
  LEFT JOIN public.user_master u ON u.usr_id = s.tss_operator_id
  JOIN accounts.acc_tender_detail t ON t.td_session_id = s.tss_id AND t.td_is_deleted = false
                                   AND COALESCE(t.td_is_voided, false) = false
  JOIN accounts.acc_tender_types y ON y.ttm_type_id = t.td_tender_type_id AND y.ttm_type_name IN ('CARD', 'UPI', 'WALLET', 'CHEQUE', 'BANK')
 WHERE s.tss_is_deleted = false AND s.tss_status <> 'VOIDED'
   AND s.tss_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR s.tss_branch_id::text = 'ibranch_id')
   AND s.tss_business_date::text >= 'ifrom_date' AND s.tss_business_date::text <= 'ito_date'
   AND (NULLIF('icounter_id', '') IS NULL OR s.tss_counter_id::text = 'icounter_id')
   AND (NULLIF('ioperator_id', '') IS NULL OR s.tss_operator_id::text = 'ioperator_id')
 GROUP BY s.tss_id, s.tss_acc_year, s.tss_company_id, s.tss_branch_id, s.tss_session_no, s.tss_business_date,
          s.tss_opened_on, c.tcn_code, u.usr_full_name, u.usr_login_name, y.ttm_type_id, y.ttm_display_name
HAVING (NULLIF('ipending', '') IS NULL
        OR count(*) FILTER (WHERE t.td_settle_status IN ('PENDING', 'PARTIAL', 'FAILED')) > 0)
 ORDER BY count(*) FILTER (WHERE t.td_settle_status = 'FAILED') > 0 DESC, s.tss_opened_on DESC, y.ttm_type_id$seed$)
    ,(180, 'TILL RPT TENDER ROWS', 'Till Reports, Tender reconciliation tab, lower grid: one session''s tender rows of one tender type — the document, reference, amount and how it settled.', 'td_created_on'    , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT t.td_id, t.td_created_on, to_char(t.td_created_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM HH12:MI AM') AS at_text,
       t.td_src_doc_type AS doc_type,
       COALESCE(h.avh_voucher_refno, b.sb_bill_refno, '') AS doc_refno,
       tm.tnd_name AS tender_name,
       CASE WHEN t.td_dr_cr = 'CR' THEN -t.td_amount ELSE t.td_amount END AS amount,
       concat_ws(' · ', NULLIF(t.td_ref_no, ''), NULLIF('xx' || t.td_card_last4, 'xx'), NULLIF(t.td_payer_vpa, '')) AS reference,
       t.td_settle_status AS settle_status,
       to_char(t.td_settled_on, 'DD-MM-YYYY') AS settled_on, t.td_settle_amount AS settled, t.td_mdr_amt AS mdr,
       COALESCE(t.td_settle_ref_no, '') AS settle_ref,
       CASE WHEN t.td_settle_status IN ('PENDING', 'PARTIAL', 'FAILED') THEN current_date - t.td_doc_date END AS age_days
  FROM accounts.acc_tender_detail t
  JOIN accounts.till_session s ON s.tss_id = t.td_session_id
  LEFT JOIN accounts.acc_tender_master tm ON tm.tnd_id = t.td_tender_id
  LEFT JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = t.td_voucher_id AND h.avh_acc_year = t.td_acc_year
  LEFT JOIN sales.sale_bill b ON b.sb_id = t.td_src_doc_id AND b.sb_acc_year = t.td_acc_year AND t.td_src_doc_type = 'SALE_BILL'
 WHERE t.td_session_id::text = 'itss_id' AND t.td_tender_type_id::text = 'itender_type_id'
   AND s.tss_company_id::text = 'icompany_id'
   AND t.td_is_deleted = false AND COALESCE(t.td_is_voided, false) = false
 ORDER BY t.td_created_on$seed$)
    ,(181, 'MAIN LIST - ITEM SIZE', 'Textile sizes (inventory.item_size_master): this company''s and the shared ones, by sort then name. iisz_is_deleted ''true''/''false''; iisz_company_id ('''' = shared rows only).', 'isz_sort'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT s.isz_id,
       s.isz_code,
       s.isz_name,
       s.isz_size_set,
       CASE WHEN s.isz_company_id IS NULL THEN 'Shared' ELSE 'Own' END AS isz_scope,
       s.isz_sort,
       s.isz_is_active
  FROM inventory.item_size_master s
 WHERE s.isz_is_deleted = iisz_is_deleted::boolean
   AND (s.isz_company_id IS NULL OR s.isz_company_id = NULLIF(iisz_company_id, '')::uuid)
 ORDER BY s.isz_sort, s.isz_name$seed$)
    ,(182, 'MAIN LIST - ITEM COLOUR', 'Textile colours (inventory.item_colour_master): this company''s and the shared ones, by sort then name. iicl_is_deleted ''true''/''false''; iicl_company_id ('''' = shared rows only).', 'icl_sort'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT c.icl_id,
       c.icl_code,
       c.icl_name,
       CASE WHEN c.icl_company_id IS NULL THEN 'Shared' ELSE 'Own' END AS icl_scope,
       c.icl_sort,
       c.icl_is_active
  FROM inventory.item_colour_master c
 WHERE c.icl_is_deleted = iicl_is_deleted::boolean
   AND (c.icl_company_id IS NULL OR c.icl_company_id = NULLIF(iicl_company_id, '')::uuid)
 ORDER BY c.icl_sort, c.icl_name$seed$)
    ,(183, 'MAIN LIST - GODOWN TRANSFER', 'Same-branch stock transfers (TRANSFER_OUT, svh_to_branch_id NULL or this branch) for the Godown Transfer list, menu 41. istatus = DRAFT / POSTED / CANCELLED or ''''.', 'svh_doc_date'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT h.svh_id, h.svh_company_id, h.svh_branch_id, h.svh_acc_year,
       h.svh_refno, h.svh_usr_refno, h.svh_doc_date,
       gf.gdl_name AS from_godown, gt.gdl_name AS to_godown,
       COALESCE(r.srm_name, '') AS reason_name,
       h.svh_line_count, h.svh_total_qty, h.svh_total_value,
       h.svh_status, h.svh_remarks, h.svh_created_on
  FROM stock.stock_voucher h
  LEFT JOIN inventory.godown_locations gf ON gf.gdl_id = h.svh_from_godown_id
  LEFT JOIN inventory.godown_locations gt ON gt.gdl_id = h.svh_to_godown_id
  LEFT JOIN stock.stock_reason_master r ON r.srm_id = h.svh_reason_id
 WHERE h.svh_voucher_type = 'TRANSFER_OUT'
   AND h.svh_is_deleted = false
   AND (h.svh_to_branch_id IS NULL OR h.svh_to_branch_id = h.svh_branch_id)
   AND h.svh_company_id::text = 'icompany_id'
   AND h.svh_branch_id::text = 'ibranch_id'
   AND h.svh_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR h.svh_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR h.svh_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR h.svh_doc_date::text <= 'ito_date')
 ORDER BY h.svh_doc_date DESC, h.svh_created_on DESC, h.svh_id DESC$seed$)
    ,(184, 'MAIN LIST - BRANCH OUTWARD', 'Stock despatched to ANOTHER branch (TRANSFER_OUT with svh_to_branch_id) for the Branch Outward list, menu 192. istatus = DRAFT / IN_TRANSIT / RECEIVED or ''''. In transit = what the far end has not keyed yet.', 'svh_doc_date'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT h.svh_id, h.svh_company_id, h.svh_branch_id, h.svh_acc_year,
       h.svh_refno, h.svh_doc_date,
       gf.gdl_name AS from_godown, b.br_name AS to_branch, gt.gdl_name AS to_godown,
       COALESCE((SELECT max(t.stt_lr_no) FROM stock.stock_transit t
         WHERE t.stt_out_voucher_id = h.svh_id AND t.stt_out_acc_year = h.svh_acc_year AND t.stt_is_deleted = false), '') AS lr_no,
       COALESCE((SELECT max(t.stt_vehicle_no) FROM stock.stock_transit t
         WHERE t.stt_out_voucher_id = h.svh_id AND t.stt_out_acc_year = h.svh_acc_year AND t.stt_is_deleted = false), '') AS vehicle_no,
       h.svh_line_count, h.svh_total_qty, h.svh_total_value,
       COALESCE((SELECT sum(t.stt_sent_qty - t.stt_received_qty - t.stt_damage_qty) FROM stock.stock_transit t
         WHERE t.stt_out_voucher_id = h.svh_id AND t.stt_out_acc_year = h.svh_acc_year AND t.stt_is_deleted = false
                   AND t.stt_status IN ('IN_TRANSIT', 'PARTIAL')), 0) AS in_transit_qty,
       replace(h.svh_status, '_', ' ') AS status_text, h.svh_status,
       h.svh_remarks, h.svh_created_on
  FROM stock.stock_voucher h
  LEFT JOIN inventory.godown_locations gf ON gf.gdl_id = h.svh_from_godown_id
  LEFT JOIN inventory.godown_locations gt ON gt.gdl_id = h.svh_to_godown_id
  LEFT JOIN public.branch_master b ON b.br_id = h.svh_to_branch_id
 WHERE h.svh_voucher_type = 'TRANSFER_OUT'
   AND h.svh_is_deleted = false
   AND h.svh_to_branch_id IS NOT NULL AND h.svh_to_branch_id <> h.svh_branch_id
   AND h.svh_company_id::text = 'icompany_id'
   AND h.svh_branch_id::text = 'ibranch_id'
   AND h.svh_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR h.svh_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR h.svh_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR h.svh_doc_date::text <= 'ito_date')
 ORDER BY h.svh_doc_date DESC, h.svh_created_on DESC, h.svh_id DESC$seed$)
    ,(185, 'MAIN LIST - BRANCH INWARD', 'Transfer receipts (TRANSFER_IN) keyed at this branch, for the Branch Inward list, menu 193. istatus = DRAFT / POSTED or ''''.', 'svh_doc_date'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT h.svh_id, h.svh_company_id, h.svh_branch_id, h.svh_acc_year,
       h.svh_refno, h.svh_doc_date,
       COALESCE(o.svh_refno, '') AS against_refno, COALESCE(b.br_name, '') AS from_branch,
       gt.gdl_name AS to_godown,
       h.svh_line_count, h.svh_total_qty, h.svh_total_value,
       h.svh_status, h.svh_remarks, h.svh_created_on
  FROM stock.stock_voucher h
  LEFT JOIN stock.stock_voucher o ON o.svh_id = h.svh_link_src_doc_id AND o.svh_acc_year = h.svh_link_src_acc_year
  LEFT JOIN public.branch_master b ON b.br_id = o.svh_branch_id
  LEFT JOIN inventory.godown_locations gt ON gt.gdl_id = h.svh_to_godown_id
 WHERE h.svh_voucher_type = 'TRANSFER_IN'
   AND h.svh_is_deleted = false
   AND h.svh_company_id::text = 'icompany_id'
   AND h.svh_branch_id::text = 'ibranch_id'
   AND h.svh_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR h.svh_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR h.svh_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR h.svh_doc_date::text <= 'ito_date')
 ORDER BY h.svh_doc_date DESC, h.svh_created_on DESC, h.svh_id DESC$seed$)
    ,(186, 'BRANCH INWARD - IN TRANSIT', 'The Branch Inward worklist (menu 193): one row per despatch still IN_TRANSIT to this branch, with what remains to receive. icompany_id, ibranch_id; no year — a transfer may cross the year end.', 'sent_at'          , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT o.svh_id AS out_id, o.svh_acc_year AS out_acc_year, o.svh_refno AS out_refno,
       o.svh_doc_date AS out_date, COALESCE(fb.br_name, '') AS from_branch,
       COALESCE(fg.gdl_name, '') AS from_godown, COALESCE(tg.gdl_name, '') AS to_godown,
       x.lines, x.sent_qty, x.remaining_qty, round(x.remaining_value, 2) AS remaining_value,
       COALESCE(x.lr_no, '') AS lr_no, COALESCE(x.vehicle_no, '') AS vehicle_no,
       COALESCE(to_char(x.expected_on, 'DD-MM-YYYY'), '') AS expected_on,
       to_char(x.sent_on, 'DD-MM-YYYY HH12:MI AM') AS sent_at,
       EXTRACT(DAY FROM now() - x.sent_on)::int AS days_in_flight,
       CASE WHEN x.partial THEN 'PART RECEIVED' ELSE 'IN TRANSIT' END AS transit_status
  FROM stock.stock_voucher o
  CROSS JOIN LATERAL (
    SELECT count(*) AS lines, sum(t.stt_sent_qty) AS sent_qty,
           sum(t.stt_sent_qty - t.stt_received_qty - t.stt_damage_qty) AS remaining_qty,
           sum((t.stt_sent_qty - t.stt_received_qty - t.stt_damage_qty) * t.stt_cost_rate) AS remaining_value,
           max(t.stt_lr_no) AS lr_no, max(t.stt_vehicle_no) AS vehicle_no,
           max(t.stt_expected_on) AS expected_on, min(t.stt_sent_on) AS sent_on,
           bool_or(t.stt_status = 'PARTIAL') AS partial
      FROM stock.stock_transit t
     WHERE t.stt_out_voucher_id = o.svh_id AND t.stt_out_acc_year = o.svh_acc_year
       AND t.stt_is_deleted = false AND t.stt_status IN ('IN_TRANSIT', 'PARTIAL')
  ) x
  LEFT JOIN public.branch_master fb ON fb.br_id = o.svh_branch_id
  LEFT JOIN inventory.godown_locations fg ON fg.gdl_id = o.svh_from_godown_id
  LEFT JOIN inventory.godown_locations tg ON tg.gdl_id = o.svh_to_godown_id
 WHERE o.svh_voucher_type = 'TRANSFER_OUT'
   AND o.svh_status = 'IN_TRANSIT'
   AND o.svh_is_deleted = false
   AND x.lines > 0
   AND o.svh_company_id::text = 'icompany_id'
   AND o.svh_to_branch_id::text = 'ibranch_id'
 ORDER BY x.sent_on$seed$)
    ,(187, 'MAIN LIST - EMPLOYEES', 'Employee master list (2026-10-26, replaces grid 77). iemp_is_deleted.', 'emp_name'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT e.emp_id, e.emp_code, e.emp_name,
       COALESCE(g.ed_name, '') AS designation,
       COALESCE(d.edpt_name, '') AS department,
       COALESCE(b.br_name, '') AS branch_name,
       COALESCE(e.emp_mobile1, '') AS emp_mobile1,
       e.emp_joined_on,
       COALESCE(initcap(e.emp_employment_type), '') AS employment_type,
       COALESCE(initcap(e.emp_status), '') AS emp_status,
       e.emp_is_active
  FROM public.employee_master e
  LEFT JOIN public.employee_departments d ON d.edpt_id = e.emp_department_id
  LEFT JOIN public.employee_designations g ON g.ed_id = e.emp_designation_id
  LEFT JOIN public.branch_master b ON b.br_id = e.emp_branch_id
 WHERE e.emp_is_deleted::text = 'iemp_is_deleted'
 ORDER BY e.emp_name$seed$)
    ,(188, 'MAIN LIST - STOCK REASONS', 'Stock reasons (shared + this company''s own), for the Stock Reasons master. icompany_id, iinactive.', 'srm_sort_order'   , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT r.srm_id, r.srm_code, r.srm_name,
       CASE r.srm_direction WHEN 'IN' THEN 'In' WHEN 'OUT' THEN 'Out' ELSE 'Both' END AS direction_text,
       r.srm_direction,
       COALESCE(NULLIF(array_to_string(ARRAY(SELECT CASE t WHEN 'ADJUST_PLUS' THEN 'Adjustment in' WHEN 'ADJUST_MINUS' THEN 'Adjustment out'
              WHEN 'PHYSICAL_PLUS' THEN 'Count excess' WHEN 'PHYSICAL_MINUS' THEN 'Count shortage'
              WHEN 'DAMAGE' THEN 'Damage' WHEN 'EXPIRY_WRITEOFF' THEN 'Expiry'
              WHEN 'SAMPLE_ISSUE' THEN 'Sample' WHEN 'GIFT_ISSUE' THEN 'Gift'
              WHEN 'BUCKET_OUT' THEN 'Move out' WHEN 'BUCKET_IN' THEN 'Move in'
              WHEN 'TRANSFER_OUT' THEN 'Transfer out' WHEN 'TRANSFER_IN' THEN 'Transfer in' ELSE t END FROM unnest(r.srm_allowed_txn_types) t), ', '), ''), 'Any') AS used_on,
       array_to_string(r.srm_allowed_txn_types, ',') AS srm_allowed_txn_types,
       r.srm_require_remarks, r.srm_gl_ledger_id, COALESCE(l.led_name, '') AS ledger_name,
       r.srm_sort_order, COALESCE(r.srm_remarks, '') AS srm_remarks,
       CASE WHEN r.srm_company_id IS NULL THEN 'Shared' ELSE 'Own' END AS scope_text,
       (r.srm_company_id IS NULL) AS shipped, r.srm_is_active
  FROM stock.stock_reason_master r
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = r.srm_gl_ledger_id
 WHERE r.srm_is_deleted = false
   AND (r.srm_company_id IS NULL OR r.srm_company_id::text = 'icompany_id')
   AND ('iinactive' = 'true' OR r.srm_is_active)
   AND NOT (r.srm_company_id IS NULL AND EXISTS (
         SELECT 1 FROM stock.stock_reason_master o
          WHERE o.srm_company_id::text = 'icompany_id' AND o.srm_code = r.srm_code AND o.srm_is_deleted = false))
 ORDER BY r.srm_sort_order, r.srm_code$seed$)
    ,(189, 'MAIN LIST - PURCHASE INVOICE', 'Purchase invoices (purchase.pur_invoice) for the Purchase Entry list, menu 24. istatus = DRAFT / POSTED / CANCELLED or ''''. pi_gst_bill = Yes for a GST bill of a regular supplier (pi_is_gst_bill ticked and pi_supplier_gst_type not COMPOSITION / UNREGISTERED), else No (a bill of supply, or GST Bill unticked).', 'pi_doc_date'      , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT pi.pi_id, pi.pi_company_id, pi.pi_branch_id, pi.pi_acc_year,
       pi.pi_refno, pi.pi_supplier_inv_no, pi.pi_supplier_inv_date, pi.pi_doc_date,
       s.sup_name, pi.pi_taxable_amt, pi.pi_cgst_amt + pi.pi_sgst_amt + pi.pi_igst_amt + pi.pi_cess_amt AS tax_amt,
       pi.pi_net_payable, pi.pi_short_value, pi.pi_status, pi.pi_payment_hold, pi.pi_remarks, pi.pi_created_on,
       CASE WHEN pi.pi_is_gst_bill
             AND left(upper(coalesce(pi.pi_supplier_gst_type, '')), 4) <> 'COMP'
             AND left(upper(coalesce(pi.pi_supplier_gst_type, '')), 5) <> 'UNREG'
            THEN 'Yes' ELSE 'No' END AS pi_gst_bill
  FROM purchase.pur_invoice pi
  JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
 WHERE pi.pi_is_deleted = false
   AND pi.pi_company_id::text = 'icompany_id'
   AND pi.pi_branch_id::text = 'ibranch_id'
   AND pi.pi_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR pi.pi_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR pi.pi_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR pi.pi_doc_date::text <= 'ito_date')
 ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC$seed$)
    ,(190, 'MAIN LIST - PURCHASE ORDER', 'Purchase orders (purchase.pur_order) for the Purchase Order list, menu 23. istatus = DRAFT / POSTED / CANCELLED or ''''.', 'po_doc_date'      , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT po.po_id, po.po_company_id, po.po_branch_id, po.po_acc_year,
       po.po_refno, po.po_doc_date, s.sup_name, po.po_expected_date,
       po.po_taxable_amt, po.po_tax_amt, po.po_net_amt, po.po_status,
       CASE WHEN po.po_is_short_closed THEN 'SHORT-CLOSED' ELSE '' END AS po_closed,
       po.po_remarks, po.po_created_on, po.po_revision_no,
       CASE WHEN EXISTS (SELECT 1 FROM purchase.pur_grn_item gri
                           JOIN purchase.pur_grn g ON g.grn_id = gri.gri_grn_id AND g.grn_acc_year = gri.gri_acc_year
                          WHERE gri.gri_src_doc_type = 'PURCHASE_ORDER' AND gri.gri_src_doc_id = po.po_id
                            AND NOT gri.gri_is_deleted AND NOT g.grn_is_deleted AND g.grn_status <> 'CANCELLED')
              OR EXISTS (SELECT 1 FROM purchase.pur_invoice_item pii
                           JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
                          WHERE pii.pii_src_doc_type = 'PURCHASE_ORDER' AND pii.pii_src_doc_id = po.po_id
                            AND NOT pii.pii_is_deleted AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED')
            THEN 'CONVERTED' ELSE '' END AS po_converted
  FROM purchase.pur_order po
  JOIN purchase.suppliers s ON s.sup_id = po.po_supplier_id
 WHERE po.po_is_deleted = false
   AND po.po_company_id::text = 'icompany_id'
   AND po.po_branch_id::text = 'ibranch_id'
   AND po.po_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR po.po_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR po.po_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR po.po_doc_date::text <= 'ito_date')
 ORDER BY po.po_doc_date DESC, po.po_created_on DESC$seed$)
    ,(191, 'MAIN LIST - GRN', 'Goods received notes (purchase.pur_grn) for the GRN list, menu 196. istatus = DRAFT / POSTED / CANCELLED or ''''.', 'grn_doc_date'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT g.grn_id, g.grn_company_id, g.grn_branch_id, g.grn_acc_year,
       g.grn_refno, g.grn_doc_date, s.sup_name, g.grn_challan_no, g.grn_vehicle_no,
       g.grn_provisional_value, g.grn_offbill_charges, g.grn_status,
       CASE WHEN EXISTS (SELECT 1 FROM purchase.pur_invoice_item pii
                          JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
                         WHERE pii.pii_src_doc_type = 'GRN' AND pii.pii_src_doc_id = g.grn_id
                           AND NOT pii.pii_is_deleted AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED')
            THEN 'BILLED' ELSE '' END AS grn_billed,
       g.grn_remarks, g.grn_created_on
  FROM purchase.pur_grn g
  LEFT JOIN purchase.suppliers s ON s.sup_id = g.grn_supplier_id
 WHERE g.grn_is_deleted = false
   AND g.grn_company_id::text = 'icompany_id'
   AND g.grn_branch_id::text = 'ibranch_id'
   AND g.grn_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR g.grn_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR g.grn_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR g.grn_doc_date::text <= 'ito_date')
 ORDER BY g.grn_doc_date DESC, g.grn_created_on DESC$seed$)
    ,(192, 'MAIN LIST - PURCHASE RETURN', 'Purchase returns / claims (purchase.pur_return) for the Purchase Return list, menu 25. istatus = DRAFT / POSTED / CANCELLED or ''''.', 'pr_doc_date'      , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT pr.pr_id, pr.pr_company_id, pr.pr_branch_id, pr.pr_acc_year,
       pr.pr_refno, pr.pr_doc_date, s.sup_name, pr.pr_our_ref,
       CASE pr.pr_kind WHEN 'AGAINST_GRN' THEN 'GRN' ELSE 'BILL' END AS pr_against,
       pr.pr_return_value, pr.pr_claim_value, pr.pr_supplier_cn_no, pr.pr_status, pr.pr_remarks, pr.pr_created_on
  FROM purchase.pur_return pr
  JOIN purchase.suppliers s ON s.sup_id = pr.pr_supplier_id
 WHERE pr.pr_is_deleted = false
   AND pr.pr_company_id::text = 'icompany_id'
   AND pr.pr_branch_id::text = 'ibranch_id'
   AND pr.pr_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR pr.pr_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR pr.pr_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR pr.pr_doc_date::text <= 'ito_date')
 ORDER BY pr.pr_doc_date DESC, pr.pr_created_on DESC$seed$)
    ,(193, 'MAIN LIST - SHORTAGE RECEIPT', 'Shortage receipts (purchase.pur_shortage_receipt) for the Shortage Receipt list, menu 195. istatus = DRAFT / POSTED / CANCELLED or ''''.', 'psr_doc_date'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT r.psr_id, r.psr_company_id, r.psr_branch_id, r.psr_acc_year,
       r.psr_refno, r.psr_doc_date, s.sup_name, r.psr_challan_no, r.psr_value, r.psr_status, r.psr_remarks, r.psr_created_on
  FROM purchase.pur_shortage_receipt r
  JOIN purchase.suppliers s ON s.sup_id = r.psr_supplier_id
 WHERE r.psr_is_deleted = false
   AND r.psr_company_id::text = 'icompany_id'
   AND r.psr_branch_id::text = 'ibranch_id'
   AND r.psr_acc_year::text = 'iacc_year'
   AND (NULLIF('istatus', '') IS NULL OR r.psr_status = 'istatus')
   AND (NULLIF('ifrom_date', '') IS NULL OR r.psr_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR r.psr_doc_date::text <= 'ito_date')
 ORDER BY r.psr_doc_date DESC, r.psr_created_on DESC$seed$)
    ,(194, 'MAIN LIST - PURCHASE AGENTS', 'Purchase agents (purchase.pur_agent + ledger) for the Agents Master, menu 28. iinactive = ''true'' shows switched-off ones.', 'pag_name'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT a.pag_id, a.pag_company_id, a.pag_code, a.pag_name, a.pag_alias, a.pag_mobile1, a.pag_mobile2,
       a.pag_addr1, a.pag_addr2, a.pag_city, a.pag_district, a.pag_state, a.pag_pincode, a.pag_pan_no, a.pag_gstin,
       a.pag_default_comm_pct, a.pag_remarks, a.pag_is_active, l.led_name, g.acc_group_name AS ledger_group
  FROM purchase.pur_agent a
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = a.pag_id
  LEFT JOIN accounts.acc_group_master g ON g.acc_group_id = l.led_group_id
 WHERE a.pag_is_deleted = false
   AND (a.pag_company_id IS NULL OR a.pag_company_id::text = 'icompany_id')
   AND ('iinactive' = 'true' OR a.pag_is_active)
 ORDER BY a.pag_name$seed$)
    ,(195, 'MAIN LIST - SUPPLIER ITEMS', 'Supplier–Item map (purchase.pur_supplier_item), menu 295. isupplier_id '''' = all; last rate / date / bills from posted bills.', 'sup_name'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT p.psi_id, p.psi_company_id, p.psi_supplier_id, p.psi_item_id, p.psi_buy_uom_id,
       s.sup_name, im.item_name_en AS item_name, p.psi_supplier_item_code, p.psi_supplier_barcode, um.unit_name AS buy_unit,
       p.psi_pack_qty, p.psi_moq, p.psi_lead_days, p.psi_scheme_buy_qty, p.psi_scheme_free_qty, st.last_rate, st.last_date, COALESCE(st.bill_count, 0) AS bill_count,
       p.psi_is_preferred, p.psi_is_active, CASE p.psi_source WHEN 'AUTO' THEN 'auto (bill)' ELSE 'typed' END AS source_text
  FROM purchase.pur_supplier_item p
  JOIN purchase.suppliers s ON s.sup_id = p.psi_supplier_id
  JOIN inventory.item_master im ON im.item_id = p.psi_item_id
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = p.psi_buy_uom_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
  LEFT JOIN LATERAL (
    SELECT (array_agg(pii.pii_rate ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC))[1] AS last_rate,
           max(pi.pi_doc_date) AS last_date, count(DISTINCT pi.pi_id) AS bill_count
      FROM purchase.pur_invoice_item pii
      JOIN purchase.pur_invoice pi ON pi.pi_id = pii.pii_pi_id AND pi.pi_acc_year = pii.pii_acc_year
     WHERE pi.pi_supplier_id = p.psi_supplier_id AND pii.pii_item_id = p.psi_item_id
       AND pi.pi_status = 'POSTED' AND pi.pi_is_deleted = false AND pii.pii_is_deleted = false
       AND pi.pi_company_id::text = 'icompany_id') st ON true
 WHERE p.psi_is_deleted = false
   AND (p.psi_company_id IS NULL OR p.psi_company_id::text = 'icompany_id')
   AND (NULLIF('isupplier_id', '') IS NULL OR p.psi_supplier_id::text = 'isupplier_id')
   AND ('iinactive' = 'true' OR p.psi_is_active)
 ORDER BY s.sup_name, im.item_name_en$seed$)
    ,(196, 'MAIN LIST - PRINT TEMPLATES', 'Print designs (menu 62): this company''s and the shipped ones it may use — purpose, owner, published revision, engine, who prints with it.', 'Code'             , 'Ascending' , 'Desktop', true , false, 'system', $seed$
SELECT t.ptl_id,
       t.ptl_company_id,
       t.ptl_purpose_id,
       t.ptl_published_rev_id,
       t.ptl_code,
       t.ptl_name,
       p.ppo_code AS purpose_code,
       COALESCE(NULLIF(p.ppo_name, ''), p.ppo_code) AS purpose_name,
       CASE WHEN t.ptl_company_id IS NULL THEN 'SHIPPED' ELSE 'OWN' END AS owner,
       CASE WHEN pv.ptv_id IS NULL THEN 'NOT PUBLISHED' ELSE 'PUBLISHED' END AS state,
       CASE WHEN pv.ptv_id IS NULL THEN '—' ELSE 'rev ' || pv.ptv_rev_no END AS published,
       COALESCE(pv.ptv_engine, lv.ptv_engine) AS engine,
       CASE WHEN lv.ptv_id IS NULL THEN '' ELSE 'rev ' || lv.ptv_rev_no || ' · ' || lv.ptv_status END AS latest,
       CASE WHEN t.ptl_forked_from_id IS NULL THEN ''
            ELSE COALESCE(f.ptl_code, '?') || COALESCE(' rev ' || t.ptl_forked_from_rev, '') END AS cloned_from,
       u.used_by,
       u.assignments,
       t.ptl_is_active,
       t.ptl_modified_on
  FROM public.print_template t
  LEFT JOIN public.print_purpose p ON p.ppo_id = t.ptl_purpose_id
  LEFT JOIN public.print_template_version pv ON pv.ptv_id = t.ptl_published_rev_id
  LEFT JOIN LATERAL (SELECT v.ptv_id, v.ptv_rev_no, v.ptv_status, v.ptv_engine
                       FROM public.print_template_version v
                      WHERE v.ptv_template_id = t.ptl_id AND v.ptv_is_deleted = false
                      ORDER BY v.ptv_rev_no DESC LIMIT 1) lv ON true
  LEFT JOIN public.print_template f ON f.ptl_id = t.ptl_forked_from_id
  LEFT JOIN LATERAL (
       SELECT count(*) AS assignments,
              CASE WHEN count(*) = 0 THEN '—'
                   WHEN count(*) FILTER (WHERE a.pta_device_id IS NULL AND a.pta_branch_id IS NULL) > 0
                        AND count(a.pta_device_id) = 0 AND count(a.pta_branch_id) = 0 THEN 'every counter'
                   ELSE concat_ws(', ',
                        CASE WHEN count(DISTINCT a.pta_device_id) > 0
                             THEN count(DISTINCT a.pta_device_id) || CASE WHEN count(DISTINCT a.pta_device_id) = 1 THEN ' counter' ELSE ' counters' END END,
                        CASE WHEN count(DISTINCT a.pta_branch_id) > 0
                             THEN count(DISTINCT a.pta_branch_id) || CASE WHEN count(DISTINCT a.pta_branch_id) = 1 THEN ' branch' ELSE ' branches' END END,
                        CASE WHEN count(*) FILTER (WHERE a.pta_device_id IS NULL AND a.pta_branch_id IS NULL) > 0
                             THEN 'company-wide' END)
              END AS used_by
         FROM public.print_template_assignment a
        WHERE a.pta_template_id = t.ptl_id
          AND a.pta_is_deleted = false
          AND a.pta_is_active = true
          AND (a.pta_company_id = iptl_company_id::uuid OR a.pta_company_id IS NULL)) u ON true
 WHERE t.ptl_is_deleted = false
   AND (t.ptl_company_id = iptl_company_id::uuid
        OR (t.ptl_company_id IS NULL AND NULLIF(iptl_owned, '') IS NULL))
   AND (NULLIF(iptl_active, '') IS NULL OR t.ptl_is_active = true)
   AND (NULLIF(iptl_purpose_id, '') IS NULL OR t.ptl_purpose_id = NULLIF(iptl_purpose_id, '')::uuid)
   AND (NULLIF(iptl_state, '') IS NULL
        OR (iptl_state = 'PUBLISHED'   AND t.ptl_published_rev_id IS NOT NULL)
        OR (iptl_state = 'UNPUBLISHED' AND t.ptl_published_rev_id IS NULL))
   AND (NULLIF(iptl_engine, '') IS NULL OR COALESCE(pv.ptv_engine, lv.ptv_engine) = iptl_engine)
 ORDER BY t.ptl_code
$seed$)
    ,(197, 'POPUP - PURCHASE RETURN BILLS', 'Purchase Return bill picker (menu 25, Against = Bill): a supplier''s POSTED purchase bills with lines, lines still returnable, bill value, value already returned and age. Tokens (send every one; '''' = no date bound): icompany_id, ibranch_id, isupplier_id, ifrom_date, ito_date.', 'pi_doc_date'      , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT pi.pi_id, pi.pi_acc_year, pi.pi_refno, pi.pi_supplier_inv_no, pi.pi_doc_date,
       (SELECT count(*) FROM purchase.pur_invoice_item x
         WHERE x.pii_pi_id = pi.pi_id AND x.pii_acc_year = pi.pi_acc_year AND NOT x.pii_is_deleted) AS pi_line_count,
       (SELECT count(*) FROM purchase.pur_invoice_item x
         WHERE x.pii_pi_id = pi.pi_id AND x.pii_acc_year = pi.pi_acc_year AND NOT x.pii_is_deleted
           AND x.pii_received_qty + x.pii_damaged_qty + x.pii_free_qty >
               COALESCE((SELECT SUM(ri.pri_qty + ri.pri_free_qty) FROM purchase.pur_return_item ri
                           JOIN purchase.pur_return r ON r.pr_id = ri.pri_pr_id AND r.pr_acc_year = ri.pri_acc_year
                          WHERE ri.pri_src_item_id = x.pii_id AND NOT ri.pri_is_deleted AND NOT r.pr_is_deleted
                            AND r.pr_status <> 'CANCELLED'), 0)) AS pi_open_lines,
       pi.pi_net_payable,
       (SELECT COALESCE(SUM(r.pr_return_value + r.pr_claim_value), 0) FROM purchase.pur_return r
         WHERE r.pr_src_doc_id = pi.pi_id AND r.pr_src_acc_year = pi.pi_acc_year
           AND NOT r.pr_is_deleted AND r.pr_status <> 'CANCELLED') AS pi_returned_value,
       (CURRENT_DATE - pi.pi_doc_date) AS pi_age_days
  FROM purchase.pur_invoice pi
 WHERE pi.pi_company_id::text = 'icompany_id' AND pi.pi_branch_id::text = 'ibranch_id'
   AND pi.pi_supplier_id::text = 'isupplier_id'
   AND pi.pi_status = 'POSTED' AND NOT pi.pi_is_deleted
   AND (NULLIF('ifrom_date', '') IS NULL OR pi.pi_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR pi.pi_doc_date::text <= 'ito_date')
 ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC$seed$)
    ,(198, 'POPUP - PURCHASE RETURN GRNS', 'Purchase Return bill picker (menu 25, Against = GRN): a supplier''s POSTED GRNs with lines, lines still returnable (a line already billed goes back against the bill, so it is not open), provisional value, value already returned and age. Tokens (send every one; '''' = no date bound): icompany_id, ibranch_id, isupplier_id, ifrom_date, ito_date.', 'grn_doc_date'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT g.grn_id, g.grn_acc_year, g.grn_refno, g.grn_challan_no, g.grn_doc_date,
       (SELECT count(*) FROM purchase.pur_grn_item x
         WHERE x.gri_grn_id = g.grn_id AND x.gri_acc_year = g.grn_acc_year AND NOT x.gri_is_deleted) AS grn_line_count,
       (SELECT count(*) FROM purchase.pur_grn_item x
         WHERE x.gri_grn_id = g.grn_id AND x.gri_acc_year = g.grn_acc_year AND NOT x.gri_is_deleted
           AND NOT EXISTS (SELECT 1 FROM purchase.pur_invoice_item b
                             JOIN purchase.pur_invoice p ON p.pi_id = b.pii_pi_id AND p.pi_acc_year = b.pii_acc_year
                            WHERE b.pii_src_doc_type = 'GRN' AND b.pii_src_item_id = x.gri_id
                              AND NOT b.pii_is_deleted AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED')
           AND x.gri_received_qty + x.gri_damaged_qty + x.gri_free_qty >
               COALESCE((SELECT SUM(ri.pri_qty + ri.pri_free_qty) FROM purchase.pur_return_item ri
                           JOIN purchase.pur_return r ON r.pr_id = ri.pri_pr_id AND r.pr_acc_year = ri.pri_acc_year
                          WHERE ri.pri_src_item_id = x.gri_id AND NOT ri.pri_is_deleted AND NOT r.pr_is_deleted
                            AND r.pr_status <> 'CANCELLED'), 0)) AS grn_open_lines,
       g.grn_provisional_value,
       (SELECT round(COALESCE(SUM(ri.pri_qty * x.gri_value / NULLIF(x.gri_received_qty + x.gri_damaged_qty, 0)), 0), 2)
          FROM purchase.pur_return_item ri
          JOIN purchase.pur_return r ON r.pr_id = ri.pri_pr_id AND r.pr_acc_year = ri.pri_acc_year
          JOIN purchase.pur_grn_item x ON x.gri_id = ri.pri_src_item_id
         WHERE r.pr_src_doc_id = g.grn_id AND r.pr_src_acc_year = g.grn_acc_year
           AND NOT ri.pri_is_deleted AND NOT r.pr_is_deleted AND r.pr_status = 'POSTED') AS grn_returned_value,
       (CURRENT_DATE - g.grn_doc_date) AS grn_age_days
  FROM purchase.pur_grn g
 WHERE g.grn_company_id::text = 'icompany_id' AND g.grn_branch_id::text = 'ibranch_id'
   AND g.grn_supplier_id::text = 'isupplier_id'
   AND g.grn_status = 'POSTED' AND NOT g.grn_is_deleted
   AND (NULLIF('ifrom_date', '') IS NULL OR g.grn_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR g.grn_doc_date::text <= 'ito_date')
 ORDER BY g.grn_doc_date DESC, g.grn_created_on DESC$seed$)
    ,(200, 'MAIN LIST - TRANSPORTERS', 'Transporters (public.transporter_master) for the Transporters master, menu 149: the company''s own rows and the shared ones (no company). Tokens (send every one): icompany_id, iinactive (''true'' shows switched-off ones).', 'trn_name'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT t.trn_id, t.trn_company_id, t.trn_code, t.trn_name, t.trn_gstin,
       initcap(t.trn_mode) AS trn_mode, t.trn_phone, t.trn_place,
       t.trn_state_code, t.trn_is_active
  FROM public.transporter_master t
 WHERE t.trn_is_deleted = false
   AND (t.trn_company_id IS NULL OR t.trn_company_id::text = 'icompany_id')
   AND ('iinactive' = 'true' OR t.trn_is_active)
 ORDER BY t.trn_name$seed$)
    ,(201, 'MAIN LIST - SALE ORDER DESK', 'Sales Order Management (menu 299): confirmed / part-billed orders of this branch with an open line, all years unless iacc_year is set, no amounts (they come from POST /sale-order-desk/figures). Page with sort_by=desk_rank, sort_dir=asc. Tokens (send every one; '''' = off): icompany_id, ibranch_id, iacc_year, iarea_ids (comma-separated arm_id), iitem_id, iquick / ipartial / idup (''true'' = on).', 'desk_rank'        , 'Ascending' , 'Desktop', true , false, 'system', $seed$WITH ord AS (
  SELECT so.so_id, so.so_company_id, so.so_branch_id, so.so_acc_year, so.so_order_refno,
         so.so_order_date, so.so_order_datetime, so.so_cust_id, so.so_cust_place, so.so_cust_phone,
         so.so_priority, so.so_status, so.so_print_count, so.so_packed_id,
         so.so_delivery_hold, so.so_delivery_hold_reason, so.so_delivery_hold_by, so.so_delivery_hold_on,
         l.open_items, l.open_qty, l.open_kg, l.open_value, l.order_open_value,
         l.big_items, l.rate_changed, l.is_part_billed,
         COUNT(*) OVER (PARTITION BY so.so_cust_id) AS cust_open_orders
    FROM sales.sale_order so
    JOIN LATERAL (
      SELECT COUNT(*) FILTER (WHERE d.soi_pending_qty > 0 AND ('iitem_id' = '' OR d.soi_item_id::text = 'iitem_id')) AS open_items,
             COALESCE(SUM(d.soi_pending_qty) FILTER (WHERE d.soi_pending_qty > 0 AND ('iitem_id' = '' OR d.soi_item_id::text = 'iitem_id')), 0) AS open_qty,
             COALESCE(SUM(d.soi_pending_qty * COALESCE(u.iuc_uom_weight, 0)) FILTER (WHERE d.soi_pending_qty > 0 AND ('iitem_id' = '' OR d.soi_item_id::text = 'iitem_id')), 0) AS open_kg,
             COALESCE(SUM(CASE WHEN d.soi_net_qty > 0 THEN d.soi_net_amt * d.soi_pending_qty / d.soi_net_qty ELSE 0 END) FILTER (WHERE d.soi_pending_qty > 0 AND ('iitem_id' = '' OR d.soi_item_id::text = 'iitem_id')), 0) AS open_value,
             COALESCE(SUM(CASE WHEN d.soi_net_qty > 0 THEN d.soi_net_amt * d.soi_pending_qty / d.soi_net_qty ELSE 0 END) FILTER (WHERE d.soi_pending_qty > 0), 0) AS order_open_value,
             COUNT(*) FILTER (WHERE d.soi_pending_qty > 0 AND ('iitem_id' = '' OR d.soi_item_id::text = 'iitem_id') AND u.iuc_is_big_unit) AS big_items,
             COUNT(*) FILTER (WHERE d.soi_pending_qty > 0 AND ('iitem_id' = '' OR d.soi_item_id::text = 'iitem_id') AND d.soi_rate_diff <> 0) AS rate_changed,
             COALESCE(bool_or(d.soi_delivered_qty > 0), false) AS is_part_billed
        FROM sales.sale_order_item d
        LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = d.soi_item_unit_id
       WHERE d.soi_order_id = so.so_id AND d.soi_acc_year = so.so_acc_year AND d.soi_is_deleted = false
    ) l ON l.open_items > 0
   WHERE so.so_company_id = 'icompany_id'::uuid
     AND so.so_branch_id = 'ibranch_id'::uuid
     AND so.so_is_deleted = false
     AND so.so_status IN ('CONFIRMED', 'PARTIAL')
     AND ('iacc_year' = '' OR so.so_acc_year = 'iacc_year')
),
dues AS (
  SELECT b.abl_party_id,
         SUM(b.abl_pending_amount) AS cus_pending,
         COUNT(*) AS cus_open_bills,
         COALESCE(SUM(b.abl_pending_amount) FILTER (WHERE b.abl_due_date <= CURRENT_DATE), 0) AS cus_overdue,
         COUNT(*) FILTER (WHERE b.abl_due_date <= CURRENT_DATE) AS cus_overdue_bills,
         MIN(b.abl_doc_date) AS oldest_date
    FROM accounts.acc_bill_balance b
   WHERE b.abl_company_id = 'icompany_id'::uuid
     AND b.abl_party_id IN (SELECT o.so_cust_id FROM ord o)
     AND b.abl_dr_cr = 'DR'
     AND b.abl_is_deleted = false
     AND b.abl_is_active = true
     AND b.abl_pending_amount > 0
   GROUP BY b.abl_party_id
)
SELECT o.so_id, o.so_company_id, o.so_branch_id, o.so_acc_year,
       o.so_order_refno, o.so_order_date, o.so_cust_id, c.cus_name,
       COALESCE(NULLIF(btrim(o.so_cust_place), ''), NULLIF(btrim(c.cus_city), ''), a.arm_name) AS cus_place,
       COALESCE(NULLIF(btrim(o.so_cust_phone), ''), c.cus_phone1) AS cus_phone,
       a.arm_id, a.arm_name, ct.ctm_id, ct.ctm_name,
       CASE WHEN o.so_delivery_hold THEN 'DELIVERY HOLD'
            WHEN o.is_part_billed THEN 'PART-DELIVERED'
            ELSE 'FRESH' END AS desk_status,
       o.is_part_billed, o.so_status, o.so_priority, (o.so_priority = 'URGENT') AS is_quick,
       o.so_delivery_hold, o.so_delivery_hold_reason,
       COALESCE(hu.usr_login_name, o.so_delivery_hold_by) AS hold_by_name,
       to_char(o.so_delivery_hold_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS hold_on,
       o.open_items, round(o.open_qty, 3) AS open_qty, round(o.open_kg, 3) AS open_kg,
       (o.rate_changed > 0) AS rate_changed,
       CASE WHEN COALESCE(cardinality(o.so_packed_id), 0) > 0 OR o.big_items = o.open_items
            THEN 'PACKED' ELSE 'PENDING' END AS packing,
       o.so_print_count, o.cust_open_orders,
       COALESCE(du.cus_open_bills, 0) AS cus_open_bills, COALESCE(du.cus_overdue_bills, 0) AS cus_overdue_bills,
       (CURRENT_DATE - du.oldest_date) AS cus_oldest_days,
       (c.cus_credit_amt_limit > 0) AS has_credit_limit, c.cus_credit_bill_limit, c.cus_credit_days,
       (c.cus_credit_amt_limit > 0
        AND COALESCE(du.cus_pending, 0) + o.order_open_value > c.cus_credit_amt_limit) AS is_credit_limit,
       (c.cus_credit_bill_limit > 0
        AND COALESCE(du.cus_open_bills, 0) >= c.cus_credit_bill_limit) AS is_bill_limit,
       (c.cus_credit_days > 0 AND du.oldest_date IS NOT NULL
        AND CURRENT_DATE - du.oldest_date > c.cus_credit_days) AS is_days_over,
       row_number() OVER (ORDER BY CASE WHEN 'idup' = 'true' THEN c.cus_name END,
                          o.so_order_date DESC, o.so_order_datetime DESC, o.so_id) AS desk_rank
  FROM ord o
  JOIN sales.customers c ON c.cus_id = o.so_cust_id
  JOIN sales.area_master a ON a.arm_id = c.cus_area_id
  LEFT JOIN sales.city_master ct ON ct.ctm_id = a.arm_city_id
  LEFT JOIN dues du ON du.abl_party_id = o.so_cust_id
  LEFT JOIN public.user_master hu ON hu.usr_id::text = lower(o.so_delivery_hold_by)
 WHERE ('iarea_ids' = '' OR a.arm_id::text = ANY (string_to_array('iarea_ids', ',')))
   AND ('iquick' <> 'true' OR o.so_priority = 'URGENT')
   AND ('ipartial' <> 'true' OR o.is_part_billed)
   AND ('idup' <> 'true' OR o.cust_open_orders > 1)$seed$)
    ,(202, 'SALE ORDER DESK - BEATS', 'Sales Order Management (menu 299) beat tree: one row per area with open orders, city then area. so_count / so_kg / so_ton follow the iquick / ipartial / idup filters; all_count and the *_count columns count the whole open book. Page with sort_by=beat_rank. Tokens (send every one; '''' = off): icompany_id, ibranch_id, iacc_year, iitem_id, iquick, ipartial, idup.', 'beat_rank'        , 'Ascending' , 'Desktop', true , false, 'system', $seed$WITH ord AS (
  SELECT so.so_id, so.so_cust_id, so.so_priority, so.so_delivery_hold,
         c.cus_area_id,
         l.open_kg, l.is_part_billed,
         COUNT(*) OVER (PARTITION BY so.so_cust_id) AS cust_open_orders
    FROM sales.sale_order so
    JOIN sales.customers c ON c.cus_id = so.so_cust_id
    JOIN LATERAL (
      SELECT COUNT(*) FILTER (WHERE d.soi_pending_qty > 0 AND ('iitem_id' = '' OR d.soi_item_id::text = 'iitem_id')) AS open_items,
             COALESCE(SUM(d.soi_pending_qty * COALESCE(u.iuc_uom_weight, 0)) FILTER (WHERE d.soi_pending_qty > 0 AND ('iitem_id' = '' OR d.soi_item_id::text = 'iitem_id')), 0) AS open_kg,
             COALESCE(bool_or(d.soi_delivered_qty > 0), false) AS is_part_billed
        FROM sales.sale_order_item d
        LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = d.soi_item_unit_id
       WHERE d.soi_order_id = so.so_id AND d.soi_acc_year = so.so_acc_year AND d.soi_is_deleted = false
    ) l ON l.open_items > 0
   WHERE so.so_company_id = 'icompany_id'::uuid
     AND so.so_branch_id = 'ibranch_id'::uuid
     AND so.so_is_deleted = false
     AND so.so_status IN ('CONFIRMED', 'PARTIAL')
     AND ('iacc_year' = '' OR so.so_acc_year = 'iacc_year')
),
shown AS (
  SELECT o.*,
         (('iquick' <> 'true' OR o.so_priority = 'URGENT')
          AND ('ipartial' <> 'true' OR o.is_part_billed)
          AND ('idup' <> 'true' OR o.cust_open_orders > 1)) AS is_shown
    FROM ord o
)
SELECT ct.ctm_id, ct.ctm_name, ct.ctm_order, a.arm_id, a.arm_name, a.arm_sort,
       COUNT(*) FILTER (WHERE s.is_shown) AS so_count,
       round(COALESCE(SUM(s.open_kg) FILTER (WHERE s.is_shown), 0), 3) AS so_kg,
       round(COALESCE(SUM(s.open_kg) FILTER (WHERE s.is_shown), 0) / 1000, 2) AS so_ton,
       COUNT(*) AS all_count,
       COUNT(*) FILTER (WHERE s.so_priority = 'URGENT') AS quick_count,
       COUNT(*) FILTER (WHERE s.is_part_billed) AS partial_count,
       COUNT(*) FILTER (WHERE s.so_delivery_hold) AS hold_count,
       COUNT(DISTINCT s.so_cust_id) FILTER (WHERE s.cust_open_orders > 1) AS dup_cust_count,
       row_number() OVER (ORDER BY ct.ctm_order, ct.ctm_name, a.arm_sort, a.arm_name, a.arm_id) AS beat_rank
  FROM shown s
  JOIN sales.area_master a ON a.arm_id = s.cus_area_id
  LEFT JOIN sales.city_master ct ON ct.ctm_id = a.arm_city_id
 GROUP BY ct.ctm_id, ct.ctm_name, ct.ctm_order, a.arm_id, a.arm_name, a.arm_sort$seed$)
    ,(203, 'SALE ORDER DESK - NOT ORDERED', 'Sales Order Management (menu 299) Not ordered popup: active customers of this company / branch (or shared) in the ticked beats with no confirmed or part-billed order left open. Page with sort_by=cus_rank. Tokens (send every one; '''' = off): icompany_id, ibranch_id, iacc_year, iarea_ids.', 'cus_rank'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT c.cus_id, c.cus_code, c.cus_name,
       COALESCE(NULLIF(btrim(c.cus_city), ''), a.arm_name) AS cus_place,
       c.cus_phone1, a.arm_id, a.arm_name, ct.ctm_name,
       c.cus_billed_date,
       lo.last_order_date,
       (CURRENT_DATE - lo.last_order_date) AS days_since_order,
       row_number() OVER (ORDER BY ct.ctm_order, a.arm_sort, a.arm_name, c.cus_sort_order, c.cus_name, c.cus_id) AS cus_rank
  FROM sales.customers c
  JOIN sales.area_master a ON a.arm_id = c.cus_area_id
  LEFT JOIN sales.city_master ct ON ct.ctm_id = a.arm_city_id
  LEFT JOIN LATERAL (
    SELECT MAX(h.so_order_date) AS last_order_date
      FROM sales.sale_order h
     WHERE h.so_cust_id = c.cus_id
       AND h.so_company_id = 'icompany_id'::uuid
       AND h.so_branch_id = 'ibranch_id'::uuid
       AND h.so_is_deleted = false
       AND h.so_status <> 'DRAFT'
  ) lo ON true
 WHERE c.cus_is_active = true
   AND c.cus_is_deleted = false
   AND (c.cus_company_id IS NULL OR c.cus_company_id = 'icompany_id'::uuid)
   AND (c.cus_branch_id IS NULL OR c.cus_branch_id = 'ibranch_id'::uuid)
   AND ('iarea_ids' = '' OR a.arm_id::text = ANY (string_to_array('iarea_ids', ',')))
   AND NOT EXISTS (
     SELECT 1
       FROM sales.sale_order so
       JOIN sales.sale_order_item d
         ON d.soi_order_id = so.so_id AND d.soi_acc_year = so.so_acc_year
        AND d.soi_is_deleted = false AND d.soi_pending_qty > 0
      WHERE so.so_cust_id = c.cus_id
        AND so.so_company_id = 'icompany_id'::uuid
        AND so.so_branch_id = 'ibranch_id'::uuid
        AND so.so_is_deleted = false
        AND so.so_status IN ('CONFIRMED', 'PARTIAL')
        AND ('iacc_year' = '' OR so.so_acc_year = 'iacc_year'))$seed$)
    ,(204, 'POPUP - GODOWN STOCK (SALES)', 'Sales Order entry (menu 11) F12 popup: the line item''s stock in each godown of this branch, in the line''s unit (stock.stock_balance SALEABLE divided by iuc_to_base_factor): on hand, held for confirmed orders, available. Lists the godowns that hold the item plus the line''s current one. Page with sort_by=gd_rank. Tokens (send every one): icompany_id, ibranch_id, iitem_id, iitem_unit_id (the line''s iuc_id), icurrent_godown_id (the line''s godown, '''' = none).', 'gd_rank'          , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT g.gdl_id, g.gdl_name,
       round(COALESCE(b.on_hand, 0) / NULLIF(u.iuc_to_base_factor, 0), 3) AS on_hand_qty,
       round(COALESCE(b.reserved, 0) / NULLIF(u.iuc_to_base_factor, 0), 3) AS reserved_qty,
       round(COALESCE(b.available, 0) / NULLIF(u.iuc_to_base_factor, 0), 3) AS available_qty,
       um.unit_name,
       CASE WHEN g.gdl_id = NULLIF('icurrent_godown_id', '')::uuid THEN 'NOW' ELSE '' END AS current_mark,
       row_number() OVER (ORDER BY (COALESCE(b.available, 0) > 0) DESC, g.gdl_sort, g.gdl_name) AS gd_rank
  FROM inventory.godown_locations g
  JOIN inventory.item_unit_conversion u ON u.iuc_id = 'iitem_unit_id'::uuid
  JOIN inventory.item_unit_master um ON um.unit_id = u.iuc_unit_id
  LEFT JOIN LATERAL (
        SELECT SUM(s.sbl_on_hand_qty) AS on_hand, SUM(s.sbl_reserved_qty) AS reserved,
               SUM(s.sbl_available_qty) AS available
          FROM stock.stock_balance s
         WHERE s.sbl_company_id = 'icompany_id'::uuid
           AND s.sbl_branch_id = 'ibranch_id'::uuid
           AND s.sbl_godown_id = g.gdl_id
           AND s.sbl_item_id = 'iitem_id'::uuid
           AND s.sbl_bucket = 'SALEABLE'
           AND s.sbl_is_deleted = false AND s.sbl_is_active = true
       ) b ON true
 WHERE g.gdl_branch_id = 'ibranch_id'::uuid
   AND g.gdl_is_active = true AND g.gdl_is_deleted = false
   AND (COALESCE(b.on_hand, 0) <> 0 OR g.gdl_id = NULLIF('icurrent_godown_id', '')::uuid)$seed$)
    ,(205, 'SO ENTRY - CUSTOMER PENDING LINES', 'Sales Order entry (menu 11) pending panel: one row per open line (soi_pending_qty > 0) of the customer''s DRAFT / CONFIRMED / PARTIAL orders in this company and branch, every year unless iacc_year is set, leaving out iexclude_so_id (the order on screen). No amounts. Page with sort_by=pend_rank. Tokens (send every one; '''' = off): icompany_id, ibranch_id, icust_id ('''' = no rows), iacc_year, iexclude_so_id.', 'pend_rank'        , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT so.so_id, so.so_company_id, so.so_branch_id, so.so_acc_year,
       so.so_order_refno, so.so_order_date,
       d.soi_id, d.soi_item_id, d.soi_item_unit_id,
       i.item_name_en AS item_name,
       round(d.soi_pending_qty, 3) AS pending_qty, um.unit_name,
       CASE WHEN so.so_delivery_hold THEN 'DELIVERY HOLD'
            WHEN so.so_status = 'PARTIAL' THEN 'PART-BILLED'
            ELSE so.so_status END AS order_state,
       so.so_delivery_date,
       row_number() OVER (ORDER BY so.so_order_date DESC, so.so_order_refno DESC, d.soi_line_no) AS pend_rank
  FROM sales.sale_order so
  JOIN sales.sale_order_item d ON d.soi_order_id = so.so_id AND d.soi_acc_year = so.so_acc_year
                              AND d.soi_is_deleted = false
  JOIN inventory.item_master i ON i.item_id = d.soi_item_id
  JOIN inventory.item_unit_conversion u ON u.iuc_id = d.soi_item_unit_id
  JOIN inventory.item_unit_master um ON um.unit_id = u.iuc_unit_id
 WHERE so.so_company_id = 'icompany_id'::uuid
   AND so.so_branch_id = 'ibranch_id'::uuid
   AND so.so_cust_id = NULLIF('icust_id', '')::uuid
   AND so.so_is_deleted = false
   AND so.so_status IN ('DRAFT', 'CONFIRMED', 'PARTIAL')
   AND d.soi_pending_qty > 0
   AND ('iacc_year' = '' OR so.so_acc_year = 'iacc_year')
   AND ('iexclude_so_id' = '' OR so.so_id <> NULLIF('iexclude_so_id', '')::uuid)$seed$)
    ,(206, 'MAIN LIST - VEHICLES', 'Vehicle Master (menu 125): this company''s live vehicles with transporter, driver and home branch. Tokens (send every one): icompany_id (uuid), ibranch_id ('''' = all branches), iinactive (''true'' = show switched-off ones too).', 'veh_vehicle_no'   , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT v.veh_id, v.veh_company_id, v.veh_vehicle_no,
       CASE v.veh_type WHEN 'REGULAR' THEN 'Regular' ELSE v.veh_type END AS veh_type,
       v.veh_description, v.veh_capacity_kg,
       CASE WHEN v.veh_is_own THEN 'Own' ELSE 'Hired' END AS veh_ownership,
       t.trn_name, e.emp_name AS driver_name, e.emp_mobile1 AS driver_mobile, b.br_name AS home_branch,
       v.veh_is_active
  FROM public.vehicle_master v
  LEFT JOIN public.transporter_master t ON t.trn_id = v.veh_transporter_id
  LEFT JOIN public.employee_master   e ON e.emp_id = v.veh_driver_id
  LEFT JOIN public.branch_master     b ON b.br_id  = v.veh_branch_id
 WHERE v.veh_is_deleted = false
   AND v.veh_company_id = 'icompany_id'::uuid
   AND ('ibranch_id' = '' OR v.veh_branch_id::text = 'ibranch_id')
   AND ('iinactive' = 'true' OR v.veh_is_active)
 ORDER BY v.veh_vehicle_no$seed$)
    ,(207, 'MAIN LIST - SALE RETURNS', 'Sale Return list (menu 13, TxnMainView). Tokens (send every one; '''' = no bound / all): icompany_id, ibranch_id, ifrom_date, ito_date (yyyy-MM-dd), ikind ('''' / RETURN / CLAIM), ifilter ('''' / CLAIMS_WAITING = claims still DRAFT / AWAITING_APPROVAL = latest till_approval PENDING), ibill_id ('''' = every bill; a sale bill''s sb_id = only the returns against that bill: the Sale Bill''s returns chip, D62). Status text adds AWAITING APPROVAL, DRAFT · REJECTED, DRAFT · CLAIM WAITING, POSTED · REVIEW REJECTED from the latest till_approval row of the return. Newest first.', 'sr_return_date'   , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT sr.sr_id, sr.sr_company_id, sr.sr_branch_id, sr.sr_acc_year,
       sr.sr_return_refno, sr.sr_return_date,
       CASE sr.sr_return_kind WHEN 'CLAIM' THEN 'Claim' ELSE 'Return' END AS sr_kind_text,
       sr.sr_cust_name,
       CASE WHEN sr.sr_is_against_bill THEN COALESCE(sr.sr_bill_refno, '') ELSE 'no bill' END AS sr_against,
       sr.sr_tot_items, sr.sr_return_amt,
       CASE sr.sr_settle_mode WHEN 'CASH' THEN 'Refund' WHEN 'ADJUST' THEN 'Adjust'
                              WHEN 'ADVANCE' THEN 'Credit note' ELSE sr.sr_settle_mode END AS sr_settle_by,
       sr.sr_settle_status,
       CASE WHEN sr.sr_status = 'DRAFT' AND ap.tap_status = 'PENDING' THEN 'AWAITING APPROVAL'
            WHEN sr.sr_status = 'DRAFT' AND ap.tap_status = 'REJECTED' THEN 'DRAFT · REJECTED'
            WHEN sr.sr_status = 'DRAFT' AND sr.sr_return_kind = 'CLAIM' THEN 'DRAFT · CLAIM WAITING'
            WHEN sr.sr_status = 'POSTED' AND ap.tap_status = 'REJECTED' THEN 'POSTED · REVIEW REJECTED'
            ELSE sr.sr_status END AS sr_status_text,
       CASE WHEN sr.sr_status = 'DRAFT' THEN ''
            WHEN ei.gde_status = 'NA' THEN 'N/A'
            WHEN ei.gde_status = 'CANCELED' THEN 'CANCELLED'
            WHEN ei.gde_status IS NOT NULL THEN ei.gde_status
            WHEN sr.sr_gst_mode = 'FINANCIAL' THEN 'N/A'
            ELSE 'NOT SENT' END AS sr_irn_status,
       COALESCE(rm.srm_name, sr.sr_return_reason, '') AS sr_reason_text,
       sr.sr_status, sr.sr_return_kind, sr.sr_settle_mode,
       COALESCE(ap.tap_status, '') AS sr_approval_status,
       sr.sr_bill_id, sr.sr_bill_acc_year, sr.sr_cust_id, sr.sr_return_slno, sr.sr_gst_mode
  FROM sales.sale_return sr
  LEFT JOIN stock.stock_reason_master rm ON rm.srm_id = sr.sr_reason_id
  LEFT JOIN LATERAL (SELECT a.tap_status
                       FROM accounts.till_approval a
                      WHERE a.tap_src_doc_type = 'SALE_RETURN'
                        AND a.tap_src_doc_id = sr.sr_id
                        AND a.tap_is_deleted = false
                      ORDER BY a.tap_requested_on DESC
                      LIMIT 1) ap ON true
  LEFT JOIN LATERAL (SELECT e.gde_status::text AS gde_status
                       FROM accounts.acc_voucher_doc_register g
                       JOIN accounts.acc_voucher_doc_einvoice e ON e.gde_gdr_id = g.gdr_id AND e.gde_is_deleted = false
                      WHERE g.gdr_source_doc_id = sr.sr_id
                        AND g.gdr_acc_year = sr.sr_acc_year
                        AND g.gdr_is_deleted = false
                      ORDER BY e.gde_created_on DESC
                      LIMIT 1) ei ON true
 WHERE sr.sr_is_deleted = false
   AND sr.sr_company_id::text = 'icompany_id'
   AND (NULLIF('ibranch_id', '') IS NULL OR sr.sr_branch_id::text = 'ibranch_id')
   AND (NULLIF('ifrom_date', '') IS NULL OR sr.sr_return_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR sr.sr_return_date::text <= 'ito_date')
   AND (NULLIF('ikind', '') IS NULL OR sr.sr_return_kind = 'ikind')
   AND (NULLIF('ibill_id', '') IS NULL OR sr.sr_bill_id::text = 'ibill_id')
   AND (NULLIF('ifilter', '') IS NULL
        OR ('ifilter' = 'CLAIMS_WAITING' AND sr.sr_return_kind = 'CLAIM' AND sr.sr_status = 'DRAFT')
        OR ('ifilter' = 'AWAITING_APPROVAL' AND ap.tap_status = 'PENDING' AND sr.sr_status <> 'CANCELLED'))
 ORDER BY sr.sr_return_date DESC, sr.sr_return_slno DESC$seed$)
    ,(208, 'POPUP - SALE RETURN BILLS', 'Sale Return bill picker (menu 13, popup A): POSTED bills with their line count, lines with qty left (base units, D68: the line''s own factor when > 0, else the unit conversion, else 1; POSTED returns only), bill value, returned, still due and age. Tokens (send every one; '''' = no bound / all): icompany_id, ibranch_id, icust_id ('''' = every customer), iall_branches (''true'' = every branch of the company, D14), ihide_full (''true'' = hide bills with no qty left), ifrom_date, ito_date (yyyy-MM-dd). Searches bill no, bill value, customer name and phone.', 'sb_bill_date'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT b.sb_id, b.sb_acc_year, b.sb_branch_id, b.sb_cust_id,
       b.sb_bill_refno, b.sb_bill_date,
       COALESCE(b.sb_pay_mode, '') AS sb_paid_by,
       ls.line_count AS sb_line_count,
       ls.open_lines AS sb_open_lines,
       b.sb_bill_amt, b.sb_returned_amt,
       COALESCE(bal.pending, 0) AS sb_still_due,
       (CURRENT_DATE - b.sb_bill_date) AS sb_age_days,
       b.sb_cust_name,
       COALESCE(b.sb_cust_phone, '') AS sb_cust_phone,
       COALESCE(br.br_name, '') AS sb_branch_name,
       COALESCE(b.sb_return_status, '') AS sb_return_status,
       b.sb_company_id
  FROM sales.sale_bill b
  LEFT JOIN public.branch_master br ON br.br_id = b.sb_branch_id
  LEFT JOIN LATERAL (SELECT SUM(a.abl_pending_amount) AS pending
                       FROM accounts.acc_bill_balance a
                      WHERE a.abl_src_doc_type = 'SALE_BILL'
                        AND a.abl_src_doc_id = b.sb_id
                        AND a.abl_acc_year = b.sb_acc_year
                        AND a.abl_is_deleted = false
                        AND a.abl_is_active = true) bal ON true
  CROSS JOIN LATERAL (SELECT count(*) AS line_count,
                             count(*) FILTER (WHERE q.bill_base > q.back_base) AS open_lines
                        FROM (SELECT bi.sbi_bill_qty
                                     * CASE WHEN bi.sbi_to_base_factor > 0 THEN bi.sbi_to_base_factor
                                            ELSE COALESCE(NULLIF(bu.iuc_to_base_factor, 0), 1) END AS bill_base,
                                     COALESCE((SELECT SUM((ri.sri_return_qty + ri.sri_free_qty)
                                                          * CASE WHEN ri.sri_to_base_factor > 0 THEN ri.sri_to_base_factor
                                                                 ELSE COALESCE(NULLIF(ru.iuc_to_base_factor, 0), 1) END)
                                                 FROM sales.sale_return_item ri
                                                 JOIN sales.sale_return r ON r.sr_id = ri.sri_return_id AND r.sr_acc_year = ri.sri_acc_year
                                                 LEFT JOIN inventory.item_unit_conversion ru ON ru.iuc_id = ri.sri_item_unit_id
                                                WHERE ri.sri_bill_item_id = bi.sbi_id
                                                  AND ri.sri_bill_acc_year = bi.sbi_acc_year
                                                  AND ri.sri_is_deleted = false
                                                  AND r.sr_is_deleted = false
                                                  AND r.sr_status = 'POSTED'), 0) AS back_base
                                FROM sales.sale_bill_item bi
                                LEFT JOIN inventory.item_unit_conversion bu ON bu.iuc_id = bi.sbi_item_unit_id
                               WHERE bi.sbi_bill_id = b.sb_id
                                 AND bi.sbi_acc_year = b.sb_acc_year
                                 AND bi.sbi_is_deleted = false) q) ls
 WHERE b.sb_is_deleted = false
   AND b.sb_status = 'POSTED'
   AND b.sb_company_id::text = 'icompany_id'
   AND ('iall_branches' = 'true' OR b.sb_branch_id::text = 'ibranch_id')
   AND (NULLIF('icust_id', '') IS NULL OR b.sb_cust_id::text = 'icust_id')
   AND (NULLIF('ifrom_date', '') IS NULL OR b.sb_bill_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR b.sb_bill_date::text <= 'ito_date')
   AND ('ihide_full' <> 'true' OR ls.open_lines > 0)
 ORDER BY b.sb_bill_date DESC, b.sb_bill_slno DESC$seed$)
    ,(209, 'POPUP - SALE RETURN APPROVALS', 'Sale Return History, Approvals tab (D55, D72): the till_approval rows of one return (tap_src_doc_type SALE_RETURN), newest first; times as IST 12-hour text. Tokens: icompany_id, idoc_id (sr_id), iacc_year (accepted, not filtered: an approval is filed in the session''s year, which may be the next one).', 'tap_sort'         , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT a.tap_id, a.tap_acc_year, a.tap_event_code,
       to_char(a.tap_requested_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS tap_asked_at,
       COALESCE(NULLIF(rq.usr_display_name, ''), rq.usr_login_name, '') AS tap_asked_by,
       COALESCE(a.tap_request_note, '') AS tap_request_note,
       a.tap_status,
       CASE WHEN a.tap_decided_on IS NULL THEN ''
            ELSE to_char(a.tap_decided_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') END AS tap_decided_at,
       COALESCE(NULLIF(dc.usr_display_name, ''), dc.usr_login_name, '') AS tap_decided_by,
       COALESCE(a.tap_decision_note, '') AS tap_decision_note,
       a.tap_amount, a.tap_channel, a.tap_required_role,
       to_char(a.tap_requested_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS') AS tap_sort
  FROM accounts.till_approval a
  LEFT JOIN public.user_master rq ON rq.usr_id = a.tap_requested_by
  LEFT JOIN public.user_master dc ON dc.usr_id = a.tap_decided_by
 WHERE a.tap_is_deleted = false
   AND a.tap_src_doc_type = 'SALE_RETURN'
   AND a.tap_company_id::text = 'icompany_id'
   AND a.tap_src_doc_id::text = 'idoc_id'
 ORDER BY a.tap_requested_on DESC$seed$)
    ,(210, 'POPUP - SALE RETURN CREDIT USES', 'Sale Return History, Used on tab (D55): where the credit note went. The live NOTE_ADJUST / ADVANCE_ADJUST rows on the note''s balance row (abl_src_doc_type SALE_RETURN), reversed rows and the rows they reverse left out. How: Receipt (a RECEIPT voucher), Adjust at Post (the note''s own set-off at its post: a voucher-less NOTE_ADJUST against a DR bill created before the note, as the server''s OWN_ADJUST_AT_POST), Bill F4 (any other voucher-less use: a bill raised after the note). Tokens: icompany_id, idoc_id (sr_id), iacc_year (the return''s year).', 'cu_date'          , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT a.abj_id, a.abj_acc_year,
       CASE WHEN vt.vchr_nature = 'RECEIPT' THEN COALESCE(h.avh_voucher_refno, o.abl_doc_refno, '')
            ELSE COALESCE(o.abl_doc_refno, '') END AS cu_document,
       a.abj_adj_date AS cu_date,
       CASE WHEN vt.vchr_nature = 'RECEIPT' THEN 'Receipt'
            WHEN a.abj_voucher_id IS NULL
                 AND a.abj_adj_type = 'NOTE_ADJUST'
                 AND o.abl_dr_cr = 'DR'
                 AND o.abl_created_on < n.abl_created_on THEN 'Adjust at Post'
            WHEN a.abj_voucher_id IS NULL THEN 'Bill F4'
            ELSE COALESCE(vt.vchr_type_name, initcap(replace(a.abj_adj_type, '_', ' '))) END AS cu_how,
       a.abj_amount AS cu_amount,
       COALESCE(o.abl_doc_refno, '') AS cu_bill_refno,
       COALESCE(o.abl_src_doc_type, '') AS cu_bill_doc_type,
       o.abl_src_doc_id AS cu_bill_doc_id,
       o.abl_src_acc_year AS cu_bill_acc_year,
       COALESCE(h.avh_voucher_refno, '') AS cu_voucher_refno,
       a.abj_adj_type,
       n.abl_pending_amount AS cu_note_left
  FROM accounts.acc_bill_balance n
  JOIN accounts.acc_bill_adjustment a ON a.abj_bill_id = n.abl_id AND a.abj_bill_acc_year = n.abl_acc_year
  LEFT JOIN accounts.acc_bill_balance o ON o.abl_id = a.abj_against_bill_id
  LEFT JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = a.abj_voucher_id
                                         AND h.avh_acc_year = a.abj_voucher_acc_year
  LEFT JOIN accounts.acc_voucher_types vt ON vt.vchr_type_id = h.avh_voucher_type_id
 WHERE n.abl_is_deleted = false
   AND n.abl_src_doc_type = 'SALE_RETURN'
   AND n.abl_company_id::text = 'icompany_id'
   AND n.abl_src_doc_id::text = 'idoc_id'
   AND n.abl_src_acc_year::text = 'iacc_year'
   AND a.abj_is_deleted = false
   AND a.abj_adj_type IN ('NOTE_ADJUST', 'ADVANCE_ADJUST')
   AND a.abj_reversal_of_id IS NULL
   AND NOT EXISTS (SELECT 1 FROM accounts.acc_bill_adjustment x
                    WHERE x.abj_reversal_of_id = a.abj_id AND x.abj_is_deleted = false)
 ORDER BY a.abj_adj_date, a.abj_created_on$seed$)
    ,(211, 'POPUP - SALE RETURN LAST SALES', 'Sale Return popup N, a no-bill line (D56, D78): one customer''s POSTED bill lines of one item in every branch of the company, newest first. Billed in the line''s unit, Left = billed less POSTED returns (base units, D68) in the line''s unit, Rate paid = the line''s taxable value per BASE unit (after discounts, before tax), GST %, age at the return date, In window Y / N (0 = any date). Tokens (send every one): icompany_id, icust_id, iitem_id, iwindow_days (sales.return_window_days), ireturn_date (yyyy-MM-dd; '''' = today).', 'sb_bill_date'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT bi.sbi_id, bi.sbi_acc_year, b.sb_id, b.sb_branch_id,
       b.sb_bill_refno, b.sb_bill_date,
       COALESCE(br.br_name, '') AS sb_branch_name,
       COALESCE(um.unit_name, '') AS unit_name,
       bi.sbi_bill_qty,
       round(GREATEST(f.bill_base - rt.back_base, 0) / f.factor, 3) AS sbi_left_qty,
       CASE WHEN f.bill_base > 0 THEN round(bi.sbi_taxable_amt / f.bill_base, 4) ELSE 0 END AS rate_paid_base,
       bi.sbi_tax_perc,
       (p.return_date - b.sb_bill_date) AS age_days,
       CASE WHEN p.window_days = 0 OR (p.return_date - b.sb_bill_date) <= p.window_days THEN 'Y' ELSE 'N' END AS in_window,
       COALESCE(bum.unit_name, '') AS base_unit_name,
       bi.sbi_item_unit_id, f.factor AS to_base_factor, bi.sbi_tax_id, bi.sbi_lot_id
  FROM sales.sale_bill_item bi
  JOIN sales.sale_bill b ON b.sb_id = bi.sbi_bill_id AND b.sb_acc_year = bi.sbi_acc_year
  LEFT JOIN public.branch_master br ON br.br_id = b.sb_branch_id
  LEFT JOIN inventory.item_unit_conversion bu ON bu.iuc_id = bi.sbi_item_unit_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = bu.iuc_unit_id
  LEFT JOIN inventory.item_unit_master bum ON bum.unit_id = bu.iuc_base_unit_id
  CROSS JOIN LATERAL (SELECT x.factor, bi.sbi_bill_qty * x.factor AS bill_base
                        FROM (SELECT CASE WHEN bi.sbi_to_base_factor > 0 THEN bi.sbi_to_base_factor
                                          ELSE COALESCE(NULLIF(bu.iuc_to_base_factor, 0), 1) END AS factor) x) f
  CROSS JOIN LATERAL (SELECT COALESCE(SUM((ri.sri_return_qty + ri.sri_free_qty)
                                          * CASE WHEN ri.sri_to_base_factor > 0 THEN ri.sri_to_base_factor
                                                 ELSE COALESCE(NULLIF(ru.iuc_to_base_factor, 0), 1) END), 0) AS back_base
                        FROM sales.sale_return_item ri
                        JOIN sales.sale_return r ON r.sr_id = ri.sri_return_id AND r.sr_acc_year = ri.sri_acc_year
                        LEFT JOIN inventory.item_unit_conversion ru ON ru.iuc_id = ri.sri_item_unit_id
                       WHERE ri.sri_bill_item_id = bi.sbi_id
                         AND ri.sri_bill_acc_year = bi.sbi_acc_year
                         AND ri.sri_is_deleted = false
                         AND r.sr_is_deleted = false
                         AND r.sr_status = 'POSTED') rt
  CROSS JOIN (SELECT CASE WHEN 'ireturn_date' ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
                          THEN ('ireturn_date'::text)::date ELSE CURRENT_DATE END AS return_date,
                     CASE WHEN 'iwindow_days' ~ '^[0-9]{1,6}$'
                          THEN ('iwindow_days'::text)::integer ELSE 0 END AS window_days) p
 WHERE b.sb_is_deleted = false
   AND bi.sbi_is_deleted = false
   AND b.sb_status = 'POSTED'
   AND b.sb_company_id::text = 'icompany_id'
   AND b.sb_cust_id::text = 'icust_id'
   AND bi.sbi_item_id::text = 'iitem_id'
 ORDER BY b.sb_bill_date DESC, b.sb_bill_slno DESC, bi.sbi_line_no$seed$)
    ,(212, 'MAIN LIST - PENDING DELIVERIES', 'Pending Deliveries (menu 304) bill-wise list. One BILL row per posted Pickup / Dispatch bill with an eligible line still to give (pending = billed - settled, never stored; an over-given line counts too, shown negative), oldest first; then one DC row per posted delivery challan with open lines (sdi_open_qty > 0). No money. Tokens (send every one; '''' = no filter): icompany_id, ibranch_id, igodown_id (open lines of that godown; godown_names lists every godown still to give), icust_id, isalesman_id, iarea_ids (comma list of arm_id; NONE = customers with no area), imodes (''PICKUP,DISPATCH''), ichallans (''true'' = add the DC rows), iamber_days, iold_days (age_band NEW / AMBER / OLD; '''' = 7 / 30).', 'doc_date'         , 'Ascending' , 'Desktop', true , false, 'system', $seed$WITH pl AS (
  SELECT b.sb_id, b.sb_acc_year, i.sbi_godown_id,
         i.sbi_bill_qty - COALESCE(ev.settled_qty, 0) AS pending_qty,
         CASE WHEN i.sbi_weight_qty > 0 AND i.sbi_bill_qty > 0 THEN i.sbi_weight_qty / i.sbi_bill_qty
              ELSE COALESCE(u.iuc_uom_weight, 0) END AS unit_kg,
         ('igodown_id' = '' OR i.sbi_godown_id::text = 'igodown_id') AS in_scope
    FROM sales.sale_bill b
    JOIN sales.sale_bill_item i ON i.sbi_bill_id = b.sb_id AND i.sbi_acc_year = b.sb_acc_year
    LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = i.sbi_item_unit_id
    LEFT JOIN LATERAL (SELECT SUM(e.sde_settle_qty) AS settled_qty
                         FROM sales.sale_delivery_event e
                        WHERE e.sde_bill_item_id = i.sbi_id
                          AND e.sde_bill_acc_year = i.sbi_acc_year
                          AND e.sde_is_deleted = false) ev ON true
   WHERE b.sb_company_id::text = 'icompany_id'
     AND b.sb_branch_id::text = 'ibranch_id'
     AND b.sb_is_deleted = false
     AND b.sb_status = 'POSTED'
     AND b.sb_delivery_mode IN ('PICKUP', 'DISPATCH')
     AND b.sb_delivery_status IN ('PENDING', 'PART', 'OUT')
     AND ('imodes' = '' OR b.sb_delivery_mode = ANY (string_to_array('imodes', ',')))
     AND ('icust_id' = '' OR b.sb_cust_id::text = 'icust_id')
     AND ('isalesman_id' = '' OR 'isalesman_id' = ANY (b.sb_salesman_id::text[]))
     AND i.sbi_is_deleted = false
     AND i.sbi_is_service = false
     AND COALESCE(i.sbi_src_doc_type, '') <> 'DELIVERY_CHALLAN'
     AND i.sbi_bill_qty > 0
),
ob AS (
  SELECT p.sb_id, p.sb_acc_year,
         count(*) FILTER (WHERE p.in_scope) AS open_lines,
         SUM(p.pending_qty) FILTER (WHERE p.in_scope) AS open_pkgs,
         SUM(p.pending_qty * p.unit_kg) FILTER (WHERE p.in_scope) AS open_kg,
         string_agg(DISTINCT g.gdl_name, ', ') AS godown_names,
         count(DISTINCT p.sbi_godown_id) AS godown_count
    FROM pl p
    LEFT JOIN inventory.godown_locations g ON g.gdl_id = p.sbi_godown_id
   WHERE p.pending_qty <> 0
   GROUP BY p.sb_id, p.sb_acc_year
  HAVING count(*) FILTER (WHERE p.in_scope) > 0
),
dl AS (
  SELECT d.sdc_id, d.sdc_acc_year,
         count(*) FILTER (WHERE di.sdi_open_qty > 0 AND ('igodown_id' = '' OR di.sdi_godown_id::text = 'igodown_id')) AS open_lines,
         SUM(di.sdi_open_qty) FILTER (WHERE di.sdi_open_qty > 0 AND ('igodown_id' = '' OR di.sdi_godown_id::text = 'igodown_id')) AS open_pkgs,
         SUM(di.sdi_open_qty * CASE WHEN di.sdi_weight_qty > 0 AND di.sdi_dc_qty > 0 THEN di.sdi_weight_qty / di.sdi_dc_qty
                                    ELSE COALESCE(u.iuc_uom_weight, 0) END)
             FILTER (WHERE di.sdi_open_qty > 0 AND ('igodown_id' = '' OR di.sdi_godown_id::text = 'igodown_id')) AS open_kg,
         SUM(di.sdi_dc_qty) AS total_pkgs,
         SUM(di.sdi_billed_qty) AS billed_pkgs,
         string_agg(DISTINCT g.gdl_name, ', ') FILTER (WHERE di.sdi_open_qty > 0) AS godown_names,
         count(DISTINCT di.sdi_godown_id) FILTER (WHERE di.sdi_open_qty > 0) AS godown_count
    FROM sales.sale_dc d
    JOIN sales.sale_dc_item di ON di.sdi_dc_id = d.sdc_id AND di.sdi_acc_year = d.sdc_acc_year
    LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = di.sdi_item_unit_id
    LEFT JOIN inventory.godown_locations g ON g.gdl_id = di.sdi_godown_id
   WHERE 'ichallans' = 'true'
     AND d.sdc_company_id::text = 'icompany_id'
     AND d.sdc_branch_id::text = 'ibranch_id'
     AND d.sdc_is_deleted = false
     AND d.sdc_status = 'POSTED'
     AND ('icust_id' = '' OR d.sdc_cust_id::text = 'icust_id')
     AND ('isalesman_id' = '' OR 'isalesman_id' = ANY (d.sdc_salesman_id::text[]))
     AND di.sdi_is_deleted = false
   GROUP BY d.sdc_id, d.sdc_acc_year
  HAVING count(*) FILTER (WHERE di.sdi_open_qty > 0 AND ('igodown_id' = '' OR di.sdi_godown_id::text = 'igodown_id')) > 0
),
lim AS (
  SELECT COALESCE(NULLIF('iamber_days', '')::integer, 7) AS amber_days,
         COALESCE(NULLIF('iold_days', '')::integer, 30) AS old_days
),
r AS (
  SELECT 'BILL' AS row_kind, 0 AS kind_sort,
         b.sb_id AS doc_id, b.sb_acc_year AS doc_acc_year, b.sb_company_id AS company_id, b.sb_branch_id AS branch_id,
         b.sb_bill_refno AS doc_refno, b.sb_bill_date AS doc_date,
         b.sb_cust_id AS cust_id, COALESCE(c.cus_name, b.sb_cust_name) AS cust_name,
         c.cus_area_id AS area_uuid, b.sb_salesman_id AS salesman_ids,
         b.sb_delivery_mode AS delivery_mode, b.sb_delivery_status AS delivery_status,
         ob.godown_names, ob.godown_count, ob.open_lines, ob.open_pkgs, ob.open_kg,
         COALESCE(lg.sde_src_refno || ' · ' || to_char(lg.sde_event_datetime AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM'), '') AS last_given,
         lg.sde_src_doc_id AS last_note_id, lg.sde_src_acc_year AS last_note_acc_year
    FROM ob
    JOIN sales.sale_bill b ON b.sb_id = ob.sb_id AND b.sb_acc_year = ob.sb_acc_year
    LEFT JOIN sales.customers c ON c.cus_id = b.sb_cust_id
    LEFT JOIN LATERAL (SELECT e.sde_src_refno, e.sde_event_datetime, e.sde_src_doc_id, e.sde_src_acc_year
                         FROM sales.sale_delivery_event e
                        WHERE e.sde_bill_id = b.sb_id
                          AND e.sde_bill_acc_year = b.sb_acc_year
                          AND e.sde_kind = 'GIVEN'
                          AND e.sde_is_deleted = false
                          AND NOT EXISTS (SELECT 1 FROM sales.sale_delivery_event x
                                           WHERE x.sde_reverses_id = e.sde_id
                                             AND x.sde_kind = 'CANCEL')
                        ORDER BY e.sde_event_datetime DESC, e.sde_created_on DESC
                        LIMIT 1) lg ON true
  UNION ALL
  SELECT 'DC', 1,
         d.sdc_id, d.sdc_acc_year, d.sdc_company_id, d.sdc_branch_id,
         d.sdc_dc_refno, d.sdc_dc_date,
         d.sdc_cust_id, COALESCE(c.cus_name, d.sdc_cust_name),
         c.cus_area_id, d.sdc_salesman_id,
         'DC', CASE WHEN dl.billed_pkgs > 0 THEN 'DC PART-BILLED' ELSE 'DC OPEN' END,
         dl.godown_names, dl.godown_count, dl.open_lines, dl.open_pkgs, dl.open_kg,
         'open ' || trim_scale(dl.open_pkgs) || ' of ' || trim_scale(dl.total_pkgs),
         NULL::uuid, NULL::character(9)
    FROM dl
    JOIN sales.sale_dc d ON d.sdc_id = dl.sdc_id AND d.sdc_acc_year = dl.sdc_acc_year
    LEFT JOIN sales.customers c ON c.cus_id = d.sdc_cust_id
)
SELECT r.row_kind, r.doc_id, r.doc_acc_year, r.company_id, r.branch_id,
       r.doc_refno, r.doc_date,
       (CURRENT_DATE - r.doc_date) AS days_old,
       CASE WHEN CURRENT_DATE - r.doc_date > lim.old_days THEN 'OLD'
            WHEN CURRENT_DATE - r.doc_date > lim.amber_days THEN 'AMBER'
            ELSE 'NEW' END AS age_band,
       r.cust_id, r.cust_name,
       COALESCE(a.arm_id::text, 'NONE') AS area_id, COALESCE(a.arm_name, '(no area)') AS area_name,
       COALESCE(ct.ctm_name, '') AS city_name,
       COALESCE(sm.names, '') AS salesman_names,
       r.delivery_mode, r.delivery_status,
       COALESCE(r.godown_names, '') AS godown_names, r.godown_count, r.open_lines,
       round(r.open_pkgs, 3) AS open_pkgs, round(COALESCE(r.open_kg, 0), 3) AS open_kg,
       r.last_given, r.last_note_id, r.last_note_acc_year
  FROM r
  CROSS JOIN lim
  LEFT JOIN sales.area_master a ON a.arm_id = r.area_uuid
  LEFT JOIN sales.city_master ct ON ct.ctm_id = a.arm_city_id
  LEFT JOIN LATERAL (SELECT string_agg(em.emp_name, ', ' ORDER BY em.emp_name) AS names
                       FROM public.employee_master em
                      WHERE em.emp_id = ANY (r.salesman_ids)) sm ON true
 WHERE ('iarea_ids' = '' OR COALESCE(a.arm_id::text, 'NONE') = ANY (string_to_array('iarea_ids', ',')))
 ORDER BY r.kind_sort, r.doc_date, r.doc_refno$seed$)
    ,(213, 'PENDING DELIVERIES - BEATS', 'Pending Deliveries (menu 304) beats tree: one row per city and area of the customers with something to give: bills, kg and ton of their open lines, and the open challans when ichallans = ''true''. NONE / (no area) for a customer with no area. Tokens as grid 212 without iarea_ids: icompany_id, ibranch_id, igodown_id, icust_id, isalesman_id, imodes, ichallans.', 'city_name'        , 'Ascending' , 'Desktop', true , false, 'system', $seed$WITH pl AS (
  SELECT b.sb_id, b.sb_acc_year, b.sb_cust_id,
         i.sbi_bill_qty - COALESCE(ev.settled_qty, 0) AS pending_qty,
         CASE WHEN i.sbi_weight_qty > 0 AND i.sbi_bill_qty > 0 THEN i.sbi_weight_qty / i.sbi_bill_qty
              ELSE COALESCE(u.iuc_uom_weight, 0) END AS unit_kg
    FROM sales.sale_bill b
    JOIN sales.sale_bill_item i ON i.sbi_bill_id = b.sb_id AND i.sbi_acc_year = b.sb_acc_year
    LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = i.sbi_item_unit_id
    LEFT JOIN LATERAL (SELECT SUM(e.sde_settle_qty) AS settled_qty
                         FROM sales.sale_delivery_event e
                        WHERE e.sde_bill_item_id = i.sbi_id
                          AND e.sde_bill_acc_year = i.sbi_acc_year
                          AND e.sde_is_deleted = false) ev ON true
   WHERE b.sb_company_id::text = 'icompany_id'
     AND b.sb_branch_id::text = 'ibranch_id'
     AND b.sb_is_deleted = false
     AND b.sb_status = 'POSTED'
     AND b.sb_delivery_mode IN ('PICKUP', 'DISPATCH')
     AND b.sb_delivery_status IN ('PENDING', 'PART', 'OUT')
     AND ('imodes' = '' OR b.sb_delivery_mode = ANY (string_to_array('imodes', ',')))
     AND ('icust_id' = '' OR b.sb_cust_id::text = 'icust_id')
     AND ('isalesman_id' = '' OR 'isalesman_id' = ANY (b.sb_salesman_id::text[]))
     AND ('igodown_id' = '' OR i.sbi_godown_id::text = 'igodown_id')
     AND i.sbi_is_deleted = false
     AND i.sbi_is_service = false
     AND COALESCE(i.sbi_src_doc_type, '') <> 'DELIVERY_CHALLAN'
     AND i.sbi_bill_qty > 0
),
ob AS (
  SELECT p.sb_id, p.sb_cust_id, SUM(p.pending_qty * p.unit_kg) AS open_kg
    FROM pl p
   WHERE p.pending_qty <> 0
   GROUP BY p.sb_id, p.sb_acc_year, p.sb_cust_id
),
dl AS (
  SELECT d.sdc_id, d.sdc_cust_id,
         SUM(di.sdi_open_qty * CASE WHEN di.sdi_weight_qty > 0 AND di.sdi_dc_qty > 0 THEN di.sdi_weight_qty / di.sdi_dc_qty
                                    ELSE COALESCE(u.iuc_uom_weight, 0) END) AS open_kg
    FROM sales.sale_dc d
    JOIN sales.sale_dc_item di ON di.sdi_dc_id = d.sdc_id AND di.sdi_acc_year = d.sdc_acc_year
    LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = di.sdi_item_unit_id
   WHERE 'ichallans' = 'true'
     AND d.sdc_company_id::text = 'icompany_id'
     AND d.sdc_branch_id::text = 'ibranch_id'
     AND d.sdc_is_deleted = false
     AND d.sdc_status = 'POSTED'
     AND ('icust_id' = '' OR d.sdc_cust_id::text = 'icust_id')
     AND ('isalesman_id' = '' OR 'isalesman_id' = ANY (d.sdc_salesman_id::text[]))
     AND ('igodown_id' = '' OR di.sdi_godown_id::text = 'igodown_id')
     AND di.sdi_is_deleted = false
     AND di.sdi_open_qty > 0
   GROUP BY d.sdc_id, d.sdc_acc_year, d.sdc_cust_id
),
r AS (
  SELECT 'BILL' AS row_kind, ob.sb_cust_id AS cust_id, ob.open_kg FROM ob
  UNION ALL
  SELECT 'DC', dl.sdc_cust_id, dl.open_kg FROM dl
)
SELECT COALESCE(ct.ctm_id::text, 'NONE') AS city_id,
       COALESCE(ct.ctm_name, '(no city)') AS city_name,
       COALESCE(a.arm_id::text, 'NONE') AS area_id,
       COALESCE(a.arm_name, '(no area)') AS area_name,
       count(*) FILTER (WHERE r.row_kind = 'BILL') AS bill_count,
       round(COALESCE(SUM(r.open_kg) FILTER (WHERE r.row_kind = 'BILL'), 0), 3) AS open_kg,
       round(COALESCE(SUM(r.open_kg) FILTER (WHERE r.row_kind = 'BILL'), 0) / 1000, 2) AS open_ton,
       count(*) FILTER (WHERE r.row_kind = 'DC') AS dc_count,
       round(COALESCE(SUM(r.open_kg) FILTER (WHERE r.row_kind = 'DC'), 0), 3) AS dc_kg,
       min(ct.ctm_order) AS city_sort,
       min(a.arm_sort) AS area_sort
  FROM r
  LEFT JOIN sales.customers c ON c.cus_id = r.cust_id
  LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
  LEFT JOIN sales.city_master ct ON ct.ctm_id = a.arm_city_id
 GROUP BY 1, 2, 3, 4
 ORDER BY min(ct.ctm_order) NULLS LAST, 2, min(a.arm_sort) NULLS LAST, 4$seed$)
    ,(214, 'PENDING DELIVERIES - ITEM-WISE', 'Pending Deliveries (menu 304) Item-wise tab: one row per item and godown of the open lines: pending in the item''s selling unit (iuc_is_default_unit, else base), bills, kg, oldest days, on shelf (Physical = owned SALEABLE + billed not delivered, base / selling factor) and short (pending above the shelf). Tokens as grid 212: icompany_id, ibranch_id, igodown_id, icust_id, isalesman_id, iarea_ids, imodes.', 'item_name'        , 'Ascending' , 'Desktop', true , false, 'system', $seed$WITH op AS (
  SELECT b.sb_id, b.sb_bill_date, b.sb_cust_id, b.sb_salesman_id, b.sb_delivery_mode,
         i.sbi_item_id, i.sbi_godown_id, i.sbi_bucket,
         i.sbi_bill_qty - COALESCE(ev.settled_qty, 0) AS pending_qty,
         CASE WHEN i.sbi_to_base_factor > 0 THEN i.sbi_to_base_factor
              ELSE COALESCE(NULLIF(u.iuc_to_base_factor, 0), 1) END AS base_factor,
         CASE WHEN i.sbi_weight_qty > 0 AND i.sbi_bill_qty > 0 THEN i.sbi_weight_qty / i.sbi_bill_qty
              ELSE COALESCE(u.iuc_uom_weight, 0) END AS unit_kg
    FROM sales.sale_bill b
    JOIN sales.sale_bill_item i ON i.sbi_bill_id = b.sb_id AND i.sbi_acc_year = b.sb_acc_year
    LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = i.sbi_item_unit_id
    LEFT JOIN LATERAL (SELECT SUM(e.sde_settle_qty) AS settled_qty
                         FROM sales.sale_delivery_event e
                        WHERE e.sde_bill_item_id = i.sbi_id
                          AND e.sde_bill_acc_year = i.sbi_acc_year
                          AND e.sde_is_deleted = false) ev ON true
   WHERE b.sb_company_id::text = 'icompany_id'
     AND b.sb_branch_id::text = 'ibranch_id'
     AND b.sb_is_deleted = false
     AND b.sb_status = 'POSTED'
     AND b.sb_delivery_mode IN ('PICKUP', 'DISPATCH')
     AND b.sb_delivery_status IN ('PENDING', 'PART', 'OUT')
     AND i.sbi_is_deleted = false
     AND i.sbi_is_service = false
     AND COALESCE(i.sbi_src_doc_type, '') <> 'DELIVERY_CHALLAN'
     AND i.sbi_bill_qty > 0
     AND i.sbi_bill_qty - COALESCE(ev.settled_qty, 0) <> 0
),
flt AS (
  SELECT o.*
    FROM op o
    LEFT JOIN sales.customers c ON c.cus_id = o.sb_cust_id
   WHERE ('igodown_id' = '' OR o.sbi_godown_id::text = 'igodown_id')
     AND ('imodes' = '' OR o.sb_delivery_mode = ANY (string_to_array('imodes', ',')))
     AND ('icust_id' = '' OR o.sb_cust_id::text = 'icust_id')
     AND ('isalesman_id' = '' OR 'isalesman_id' = ANY (o.sb_salesman_id::text[]))
     AND ('iarea_ids' = '' OR COALESCE(c.cus_area_id::text, 'NONE') = ANY (string_to_array('iarea_ids', ',')))
),
grp AS (
  SELECT f.sbi_item_id, f.sbi_godown_id,
         SUM(f.pending_qty * f.base_factor) AS pending_base,
         count(DISTINCT f.sb_id) AS bill_count,
         SUM(f.pending_qty * f.unit_kg) AS open_kg,
         MAX(CURRENT_DATE - f.sb_bill_date) AS oldest_days
    FROM flt f
   GROUP BY f.sbi_item_id, f.sbi_godown_id
),
bnd AS (
  SELECT o.sbi_item_id, o.sbi_godown_id, SUM(o.pending_qty * o.base_factor) AS bnd_base
    FROM op o
   WHERE o.sbi_bucket = 'SALEABLE'
   GROUP BY o.sbi_item_id, o.sbi_godown_id
),
own AS (
  SELECT s.sbl_item_id, s.sbl_godown_id, SUM(s.sbl_on_hand_qty) AS owned_base
    FROM stock.stock_balance s
   WHERE s.sbl_company_id::text = 'icompany_id'
     AND s.sbl_branch_id::text = 'ibranch_id'
     AND s.sbl_bucket = 'SALEABLE'
     AND s.sbl_is_deleted = false
     AND (s.sbl_item_id, s.sbl_godown_id) IN (SELECT g.sbi_item_id, g.sbi_godown_id FROM grp g)
   GROUP BY s.sbl_item_id, s.sbl_godown_id
)
SELECT g.sbi_item_id AS item_id,
       im.item_code,
       im.item_name_en AS item_name,
       g.sbi_godown_id AS godown_id,
       COALESCE(gd.gdl_name, '') AS godown_name,
       COALESCE(su.unit_name, bu.unit_name, '') AS unit_name,
       COALESCE(dfl.factor, 1) AS sell_factor,
       round(g.pending_base / COALESCE(dfl.factor, 1), 3) AS pending_qty,
       g.bill_count,
       round(g.open_kg, 3) AS open_kg,
       g.oldest_days,
       round((COALESCE(ow.owned_base, 0) + COALESCE(bd.bnd_base, 0)) / COALESCE(dfl.factor, 1), 3) AS on_shelf_qty,
       round(GREATEST(g.pending_base - COALESCE(ow.owned_base, 0) - COALESCE(bd.bnd_base, 0), 0) / COALESCE(dfl.factor, 1), 3) AS short_qty
  FROM grp g
  JOIN inventory.item_master im ON im.item_id = g.sbi_item_id
  LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = g.sbi_godown_id
  LEFT JOIN bnd bd ON bd.sbi_item_id = g.sbi_item_id AND bd.sbi_godown_id = g.sbi_godown_id
  LEFT JOIN own ow ON ow.sbl_item_id = g.sbi_item_id AND ow.sbl_godown_id = g.sbi_godown_id
  LEFT JOIN LATERAL (SELECT COALESCE(NULLIF(x.iuc_to_base_factor, 0), 1) AS factor, x.iuc_unit_id
                       FROM inventory.item_unit_conversion x
                      WHERE x.iuc_item_id = g.sbi_item_id
                        AND x.iuc_is_default_unit = true
                        AND x.iuc_is_deleted = false
                      ORDER BY x.iuc_unit_slno
                      LIMIT 1) dfl ON true
  LEFT JOIN inventory.item_unit_master su ON su.unit_id = dfl.iuc_unit_id
  LEFT JOIN inventory.item_unit_master bu ON bu.unit_id = im.item_base_unit_id
 ORDER BY im.item_name_en, gd.gdl_name$seed$)
    ,(215, 'PENDING DELIVERIES - OPEN LINES', 'One bill''s eligible lines for Pending Deliveries (menu 304, OPEN LINES pane): billed, given (sum of out), pending (billed - settled), kg, and the last note that gave it (qty, refno, IST time, by). Tokens: icompany_id, ibill_id (sb_id), iacc_year (sb_acc_year).', 'line_no'          , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT i.sbi_id AS line_id,
       i.sbi_acc_year AS line_acc_year,
       i.sbi_line_no AS line_no,
       i.sbi_item_id AS item_id,
       im.item_code,
       im.item_name_en AS item_name,
       i.sbi_godown_id AS godown_id,
       COALESCE(gd.gdl_name, '') AS godown_name,
       i.sbi_lot_id AS lot_id,
       COALESCE(lt.slt_batch_no, '') AS lot_no,
       COALESCE(um.unit_name, '') AS unit_name,
       i.sbi_bill_qty AS billed_qty,
       COALESCE(ev.given_qty, 0) AS given_qty,
       i.sbi_bill_qty - COALESCE(ev.settled_qty, 0) AS pending_qty,
       round((i.sbi_bill_qty - COALESCE(ev.settled_qty, 0))
             * CASE WHEN i.sbi_weight_qty > 0 AND i.sbi_bill_qty > 0 THEN i.sbi_weight_qty / i.sbi_bill_qty
                    ELSE COALESCE(u.iuc_uom_weight, 0) END, 3) AS pending_kg,
       COALESCE(trim_scale(lg.sde_out_qty) || ' on ' || lg.sde_src_refno || ' · '
                || to_char(lg.sde_event_datetime AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM')
                || ' · ' || COALESCE(NULLIF(lu.usr_display_name, ''), lu.usr_login_name, lg.sde_created_by), '') AS given_on,
       lg.sde_src_doc_id AS last_note_id,
       lg.sde_src_acc_year AS last_note_acc_year,
       b.sb_id AS bill_id,
       b.sb_acc_year AS bill_acc_year
  FROM sales.sale_bill b
  JOIN sales.sale_bill_item i ON i.sbi_bill_id = b.sb_id AND i.sbi_acc_year = b.sb_acc_year
  JOIN inventory.item_master im ON im.item_id = i.sbi_item_id
  LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = i.sbi_item_unit_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = u.iuc_unit_id
  LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = i.sbi_godown_id
  LEFT JOIN stock.stock_lot lt ON lt.slt_id = i.sbi_lot_id
  LEFT JOIN LATERAL (SELECT SUM(e.sde_settle_qty) AS settled_qty, SUM(e.sde_out_qty) AS given_qty
                       FROM sales.sale_delivery_event e
                      WHERE e.sde_bill_item_id = i.sbi_id
                        AND e.sde_bill_acc_year = i.sbi_acc_year
                        AND e.sde_is_deleted = false) ev ON true
  LEFT JOIN LATERAL (SELECT e.sde_out_qty, e.sde_src_refno, e.sde_event_datetime, e.sde_created_by,
                            e.sde_src_doc_id, e.sde_src_acc_year
                       FROM sales.sale_delivery_event e
                      WHERE e.sde_bill_item_id = i.sbi_id
                        AND e.sde_bill_acc_year = i.sbi_acc_year
                        AND e.sde_kind = 'GIVEN'
                        AND e.sde_is_deleted = false
                        AND NOT EXISTS (SELECT 1 FROM sales.sale_delivery_event x
                                         WHERE x.sde_reverses_id = e.sde_id
                                           AND x.sde_kind = 'CANCEL')
                      ORDER BY e.sde_event_datetime DESC, e.sde_created_on DESC
                      LIMIT 1) lg ON true
  LEFT JOIN public.user_master lu ON lu.usr_id::text = lg.sde_created_by
 WHERE b.sb_company_id::text = 'icompany_id'
   AND b.sb_id::text = 'ibill_id'
   AND b.sb_acc_year = 'iacc_year'
   AND b.sb_is_deleted = false
   AND b.sb_status = 'POSTED'
   AND b.sb_delivery_mode IN ('PICKUP', 'DISPATCH')
   AND i.sbi_is_deleted = false
   AND i.sbi_is_service = false
   AND COALESCE(i.sbi_src_doc_type, '') <> 'DELIVERY_CHALLAN'
   AND i.sbi_bill_qty > 0
 ORDER BY i.sbi_line_no$seed$)
    ,(216, 'MAIN LIST - DELIVERY NOTES', 'Delivery Note list (menu 305, TxnMainView). Tokens (send every one; '''' = no bound / all): icompany_id, ibranch_id, ifrom_date, ito_date (yyyy-MM-dd, on sdn_date), igodown_id, istatus ('''' / DRAFT / POSTED / CANCELLED). Newest first.', 'sdn_date'         , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT n.sdn_id,
       n.sdn_company_id,
       n.sdn_branch_id,
       n.sdn_acc_year,
       n.sdn_refno,
       n.sdn_date,
       COALESCE(g.gdl_name, '') AS godown_name,
       CASE n.sdn_mode WHEN 'SELF' THEN 'Self pickup'
                       WHEN 'VEHICLE' THEN 'Vehicle'
                       WHEN 'TRANSPORTER' THEN 'Transporter'
                       ELSE n.sdn_mode END AS sdn_mode_text,
       CASE n.sdn_mode WHEN 'SELF' THEN COALESCE(n.sdn_collected_by, '')
                       WHEN 'TRANSPORTER' THEN COALESCE(t.ttd_transporter_name, '')
                       ELSE COALESCE(NULLIF(n.sdn_vehicle_no, ''), v.veh_vehicle_no, '') END AS sdn_vehicle_text,
       n.sdn_bill_count,
       n.sdn_tot_lines,
       n.sdn_tot_qty,
       n.sdn_tot_weight_kg,
       n.sdn_status,
       n.sdn_print_count,
       COALESCE(NULLIF(u.usr_display_name, ''), u.usr_login_name, n.sdn_created_by) AS sdn_created_by_name,
       CASE WHEN n.sdn_posted_on IS NULL THEN ''
            ELSE to_char(n.sdn_posted_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') END AS sdn_posted_at,
       n.sdn_mode,
       n.sdn_godown_id,
       n.sdn_device_id,
       n.sdn_slno
  FROM sales.sale_delivery_note n
  LEFT JOIN inventory.godown_locations g ON g.gdl_id = n.sdn_godown_id
  LEFT JOIN public.vehicle_master v ON v.veh_id = n.sdn_vehicle_id
  LEFT JOIN public.txn_transport_detail t ON t.ttd_doc_type = 'DELIVERY_NOTE'
                                         AND t.ttd_doc_id = n.sdn_id
                                         AND t.ttd_acc_year = n.sdn_acc_year
                                         AND t.ttd_is_deleted = false
  LEFT JOIN public.user_master u ON u.usr_id::text = n.sdn_created_by
 WHERE n.sdn_company_id::text = 'icompany_id'
   AND n.sdn_branch_id::text = 'ibranch_id'
   AND n.sdn_is_deleted = false
   AND (NULLIF('ifrom_date', '') IS NULL OR n.sdn_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR n.sdn_date::text <= 'ito_date')
   AND ('igodown_id' = '' OR n.sdn_godown_id::text = 'igodown_id')
   AND ('istatus' = '' OR n.sdn_status = 'istatus')
 ORDER BY n.sdn_date DESC, n.sdn_created_on DESC$seed$)
    ,(217, 'POPUP - DELIVERY NOTE PENDINGS', 'Delivery Note (menu 305) F4: the bills with something still to give from ONE godown: lines, packages and kg here, and what waits in other godowns. Tokens: icompany_id, ibranch_id, igodown_id (required).', 'sb_bill_date'     , 'Ascending' , 'Desktop', true , false, 'system', $seed$WITH op AS (
  SELECT b.sb_id, b.sb_acc_year, i.sbi_godown_id,
         (i.sbi_godown_id::text = 'igodown_id') AS is_here,
         i.sbi_bill_qty - COALESCE(ev.settled_qty, 0) AS pending_qty,
         CASE WHEN i.sbi_weight_qty > 0 AND i.sbi_bill_qty > 0 THEN i.sbi_weight_qty / i.sbi_bill_qty
              ELSE COALESCE(u.iuc_uom_weight, 0) END AS unit_kg
    FROM sales.sale_bill b
    JOIN sales.sale_bill_item i ON i.sbi_bill_id = b.sb_id AND i.sbi_acc_year = b.sb_acc_year
    LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = i.sbi_item_unit_id
    LEFT JOIN LATERAL (SELECT SUM(e.sde_settle_qty) AS settled_qty
                         FROM sales.sale_delivery_event e
                        WHERE e.sde_bill_item_id = i.sbi_id
                          AND e.sde_bill_acc_year = i.sbi_acc_year
                          AND e.sde_is_deleted = false) ev ON true
   WHERE b.sb_company_id::text = 'icompany_id'
     AND b.sb_branch_id::text = 'ibranch_id'
     AND b.sb_is_deleted = false
     AND b.sb_status = 'POSTED'
     AND b.sb_delivery_mode IN ('PICKUP', 'DISPATCH')
     AND b.sb_delivery_status IN ('PENDING', 'PART', 'OUT')
     AND i.sbi_is_deleted = false
     AND i.sbi_is_service = false
     AND COALESCE(i.sbi_src_doc_type, '') <> 'DELIVERY_CHALLAN'
     AND i.sbi_bill_qty > 0
     AND i.sbi_bill_qty - COALESCE(ev.settled_qty, 0) > 0
),
ob AS (
  SELECT o.sb_id, o.sb_acc_year,
         count(*) FILTER (WHERE o.is_here) AS lines_here,
         SUM(o.pending_qty) FILTER (WHERE o.is_here) AS pkgs_here,
         SUM(o.pending_qty * o.unit_kg) FILTER (WHERE o.is_here) AS kg_here,
         count(*) FILTER (WHERE NOT o.is_here) AS lines_elsewhere,
         string_agg(DISTINCT g.gdl_name, ', ') FILTER (WHERE NOT o.is_here) AS godowns_elsewhere
    FROM op o
    LEFT JOIN inventory.godown_locations g ON g.gdl_id = o.sbi_godown_id
   GROUP BY o.sb_id, o.sb_acc_year
  HAVING count(*) FILTER (WHERE o.is_here) > 0
)
SELECT b.sb_id,
       b.sb_acc_year,
       b.sb_bill_refno,
       b.sb_bill_date,
       (CURRENT_DATE - b.sb_bill_date) AS days_old,
       b.sb_cust_id,
       COALESCE(c.cus_name, b.sb_cust_name) AS cust_name,
       COALESCE(a.arm_name, '(no area)') AS area_name,
       b.sb_delivery_mode,
       b.sb_delivery_status,
       ob.lines_here,
       round(ob.pkgs_here, 3) AS pkgs_here,
       round(COALESCE(ob.kg_here, 0), 3) AS kg_here,
       ob.lines_elsewhere,
       CASE WHEN ob.lines_elsewhere = 0 THEN ''
            WHEN ob.lines_elsewhere = 1 THEN '1 line in ' || ob.godowns_elsewhere
            ELSE ob.lines_elsewhere || ' lines in ' || ob.godowns_elsewhere END AS elsewhere_text
  FROM ob
  JOIN sales.sale_bill b ON b.sb_id = ob.sb_id AND b.sb_acc_year = ob.sb_acc_year
  LEFT JOIN sales.customers c ON c.cus_id = b.sb_cust_id
  LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
 ORDER BY b.sb_bill_date, b.sb_bill_refno$seed$)
    ,(218, 'POPUP - BILL DELIVERIES', 'One bill''s delivery events (the Sale Bill''s DELIVERY chip): when (IST, 12-hour), what, the note or return, line, item, qty settled and qty out of the godown, unit, godown, lot, by, reason. Tokens: icompany_id, ibill_id (sb_id), iacc_year (sb_acc_year).', 'event_sort'       , 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT e.sde_id,
       e.sde_acc_year,
       to_char(e.sde_event_datetime AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS event_at,
       e.sde_kind,
       CASE e.sde_kind WHEN 'GIVEN' THEN 'Given'
                       WHEN 'CANCEL' THEN 'Note cancelled'
                       WHEN 'GOODS_BACK' THEN 'Goods back'
                       WHEN 'RETURN' THEN 'Returned, never taken'
                       WHEN 'RETURN_CANCEL' THEN 'Return cancelled'
                       WHEN 'CLEANUP' THEN 'Marked delivered at go-live'
                       ELSE e.sde_kind END AS kind_text,
       COALESCE(e.sde_src_refno, '') AS src_refno,
       e.sde_src_doc_type,
       e.sde_src_doc_id,
       e.sde_src_acc_year,
       e.sde_bill_line_no AS line_no,
       im.item_name_en AS item_name,
       e.sde_settle_qty AS qty,
       e.sde_out_qty AS out_qty,
       COALESCE(um.unit_name, '') AS unit_name,
       COALESCE(gd.gdl_name, '') AS godown_name,
       COALESCE(lt.slt_batch_no, '') AS lot_no,
       COALESCE(NULLIF(u.usr_display_name, ''), u.usr_login_name, e.sde_created_by) AS by_name,
       COALESCE(e.sde_reason, '') AS reason,
       e.sde_bill_item_id,
       to_char(e.sde_event_datetime AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS') AS event_sort
  FROM sales.sale_delivery_event e
  JOIN sales.sale_bill_item i ON i.sbi_id = e.sde_bill_item_id AND i.sbi_acc_year = e.sde_bill_acc_year
  JOIN inventory.item_master im ON im.item_id = e.sde_item_id
  LEFT JOIN inventory.item_unit_conversion iu ON iu.iuc_id = i.sbi_item_unit_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iu.iuc_unit_id
  LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = e.sde_godown_id
  LEFT JOIN stock.stock_lot lt ON lt.slt_id = e.sde_lot_id
  LEFT JOIN public.user_master u ON u.usr_id::text = e.sde_created_by
 WHERE e.sde_company_id::text = 'icompany_id'
   AND e.sde_bill_id::text = 'ibill_id'
   AND e.sde_bill_acc_year = 'iacc_year'
   AND e.sde_is_deleted = false
 ORDER BY e.sde_event_datetime, e.sde_created_on, e.sde_bill_line_no$seed$)
    ,(219, 'MAIN LIST - DC RETURNS', 'Challan Return list (menu 251, TxnMainView). Tokens (send every one; '''' = no bound): icompany_id, ibranch_id, iacc_year, ifrom_date, ito_date (yyyy-MM-dd, on sdr_return_date). One row per return: its lines, the qty and kg back (kg from the challan line''s per-unit weight, else the unit''s), the cost back, the status. Newest first.', 'sdr_return_date'  , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT r.sdr_id,
       r.sdr_company_id,
       r.sdr_branch_id,
       r.sdr_acc_year,
       r.sdr_return_date,
       r.sdr_return_refno,
       r.sdr_dc_refno,
       r.sdr_cust_name,
       COALESCE(rs.srm_name, r.sdr_return_reason, '') AS reason_name,
       COALESCE(li.line_count, 0) AS line_count,
       round(COALESCE(li.return_qty, 0), 3) AS return_qty,
       round(COALESCE(li.return_kg, 0), 3) AS return_kg,
       r.sdr_total_cost,
       r.sdr_status,
       COALESCE(NULLIF(u.usr_display_name, ''), u.usr_login_name, r.sdr_created_by) AS sdr_created_by_name,
       r.sdr_dc_id,
       r.sdr_dc_acc_year,
       r.sdr_dc_date,
       r.sdr_cust_id,
       r.sdr_print_count,
       r.sdr_device_id,
       r.sdr_return_slno
  FROM sales.sale_dc_return r
  LEFT JOIN stock.stock_reason_master rs ON rs.srm_id = r.sdr_reason_id
  LEFT JOIN LATERAL (SELECT count(*) AS line_count,
                            SUM(ri.sdri_return_qty) AS return_qty,
                            SUM(ri.sdri_return_qty * CASE WHEN di.sdi_weight_qty > 0 AND di.sdi_dc_qty > 0
                                                          THEN di.sdi_weight_qty / di.sdi_dc_qty
                                                          ELSE COALESCE(u2.iuc_uom_weight, 0) END) AS return_kg
                       FROM sales.sale_dc_return_item ri
                       LEFT JOIN sales.sale_dc_item di ON di.sdi_id = ri.sdri_dc_item_id AND di.sdi_acc_year = ri.sdri_dc_acc_year
                       LEFT JOIN inventory.item_unit_conversion u2 ON u2.iuc_id = ri.sdri_item_unit_id
                      WHERE ri.sdri_return_id = r.sdr_id
                        AND ri.sdri_acc_year = r.sdr_acc_year
                        AND ri.sdri_is_deleted = false) li ON true
  LEFT JOIN public.user_master u ON u.usr_id::text = r.sdr_created_by
 WHERE r.sdr_company_id::text = 'icompany_id'
   AND r.sdr_branch_id::text = 'ibranch_id'
   AND r.sdr_acc_year = 'iacc_year'
   AND r.sdr_is_deleted = false
   AND (NULLIF('ifrom_date', '') IS NULL OR r.sdr_return_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR r.sdr_return_date::text <= 'ito_date')
 ORDER BY r.sdr_return_date DESC, r.sdr_created_on DESC$seed$)
    ,(220, 'POPUP - CHALLANS TO RETURN', 'Challan Return (menu 251) F4 picker: one row per POSTED, live challan of the branch with something still open (a line with sdi_open_qty > 0). Tokens (send every one; '''' = all): icompany_id, ibranch_id, icust_id, igodown_id (only challans with an open line in that godown; godown_names lists every godown with an open line), iamber_days, iold_days (as grid 116). open_text = open of sent, over the whole challan; on_drafts = the qty on its DRAFT returns (a draft holds nothing, Q17). Newest first.', 'sdc_dc_date'      , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT d.sdc_id,
       d.sdc_acc_year,
       d.sdc_company_id,
       d.sdc_branch_id,
       d.sdc_dc_refno,
       d.sdc_dc_date,
       (CURRENT_DATE - d.sdc_dc_date) AS days,
       CASE WHEN d.sdc_purpose = 'SUPPLY' THEN
                 CASE WHEN CURRENT_DATE - d.sdc_dc_date > lim.old_days THEN 'RED'
                      WHEN CURRENT_DATE - d.sdc_dc_date > lim.amber_days THEN 'AMBER'
                      ELSE '' END
            WHEN win.window_days IS NOT NULL AND CURRENT_DATE - d.sdc_dc_date > win.window_days THEN 'RED'
            ELSE '' END AS age_level,
       d.sdc_cust_id,
       COALESCE(c.cus_name, d.sdc_cust_name) AS cust_name,
       COALESCE(a.arm_name, '') AS area_name,
       d.sdc_purpose,
       initcap(replace(d.sdc_purpose, '_', ' ')) AS purpose_name,
       COALESCE(ol.godown_names, '') AS godown_names,
       trim_scale(round(ol.open_pkgs, 3)) || ' of ' || trim_scale(round(ol.total_pkgs, 3)) AS open_text,
       round(ol.open_pkgs, 3) AS open_pkgs,
       round(ol.total_pkgs, 3) AS total_pkgs,
       round(COALESCE(ol.open_kg, 0), 3) AS open_kg,
       round(COALESCE(dr.on_drafts, 0), 3) AS on_drafts
  FROM sales.sale_dc d
  CROSS JOIN (SELECT COALESCE(substring('iamber_days' FROM '^[0-9]{1,4}$')::integer, 7) AS amber_days,
                     COALESCE(substring('iold_days' FROM '^[0-9]{1,4}$')::integer, 30) AS old_days) lim
  JOIN LATERAL (SELECT SUM(di.sdi_open_qty) FILTER (WHERE di.sdi_open_qty > 0) AS open_pkgs,
                       SUM(di.sdi_dc_qty) AS total_pkgs,
                       SUM(di.sdi_open_qty * CASE WHEN di.sdi_weight_qty > 0 AND di.sdi_dc_qty > 0
                                                  THEN di.sdi_weight_qty / di.sdi_dc_qty
                                                  ELSE COALESCE(u.iuc_uom_weight, 0) END)
                           FILTER (WHERE di.sdi_open_qty > 0) AS open_kg,
                       string_agg(DISTINCT g.gdl_name, ', ') FILTER (WHERE di.sdi_open_qty > 0) AS godown_names,
                       count(*) FILTER (WHERE di.sdi_open_qty > 0
                                          AND ('igodown_id' = '' OR di.sdi_godown_id::text = 'igodown_id')) AS lines_in_scope
                  FROM sales.sale_dc_item di
                  LEFT JOIN inventory.item_unit_conversion u ON u.iuc_id = di.sdi_item_unit_id
                  LEFT JOIN inventory.godown_locations g ON g.gdl_id = di.sdi_godown_id
                 WHERE di.sdi_dc_id = d.sdc_id
                   AND di.sdi_acc_year = d.sdc_acc_year
                   AND di.sdi_is_deleted = false) ol ON ol.lines_in_scope > 0
  LEFT JOIN sales.customers c ON c.cus_id = d.sdc_cust_id
  LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
  LEFT JOIN LATERAL (SELECT SUM(ri.sdri_return_qty) AS on_drafts
                       FROM sales.sale_dc_return h
                       JOIN sales.sale_dc_return_item ri ON ri.sdri_return_id = h.sdr_id AND ri.sdri_acc_year = h.sdr_acc_year
                      WHERE h.sdr_dc_id = d.sdc_id
                        AND h.sdr_dc_acc_year = d.sdc_acc_year
                        AND h.sdr_status = 'DRAFT'
                        AND h.sdr_is_deleted = false
                        AND ri.sdri_is_deleted = false) dr ON true
  LEFT JOIN LATERAL (SELECT s.stl_value AS window_days
                       FROM public.statutory_limits s
                      WHERE d.sdc_purpose <> 'SUPPLY'
                        AND s.stl_code = 'DC_RETURN_WINDOW_DAYS'
                        AND s.stl_is_deleted = false
                        AND s.stl_is_active = true
                        AND (s.stl_company_id IS NULL OR s.stl_company_id = d.sdc_company_id)
                        AND s.stl_applies_to = 'ALL'
                        AND s.stl_aato_class IS NULL
                        AND s.stl_effective_from <= d.sdc_dc_date
                        AND (s.stl_effective_to IS NULL OR s.stl_effective_to >= d.sdc_dc_date)
                      ORDER BY (s.stl_company_id IS NOT NULL) DESC, s.stl_effective_from DESC
                      LIMIT 1) win ON true
 WHERE d.sdc_company_id::text = 'icompany_id'
   AND d.sdc_branch_id::text = 'ibranch_id'
   AND d.sdc_is_deleted = false
   AND d.sdc_status = 'POSTED'
   AND ('icust_id' = '' OR d.sdc_cust_id::text = 'icust_id')
 ORDER BY d.sdc_dc_date DESC, d.sdc_created_on DESC$seed$)
    ,(221, 'CHALLAN - USED ON', 'Challan History, Used on (menus 182 / 251): every POSTED Sales Bill line that names a line of this challan (sbi_src_doc_type DELIVERY_CHALLAN) and every POSTED challan-return line. Tokens (send every one): icompany_id, idc_id (the sdc_id), iacc_year (the challan''s year). when_text is IST 12-hour; kind BILL opens menu 12, RETURN opens menu 251. Newest first.', 'when_sort'        , 'Descending', 'Desktop', true , false, 'system', $seed$WITH used_on AS (
        SELECT to_char(b.sb_bill_datetime AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS when_text,
               'Sales Bill ' || b.sb_bill_refno AS doc_text,
               'bill line ' || bi.sbi_line_no || ' ← challan line ' || di.sdi_line_no AS line_text,
               im.item_name_en AS item_name,
               round(bi.sbi_bill_qty, 3) AS qty,
               COALESCE(um.unit_name, '') AS unit_name,
               COALESCE(NULLIF(us.usr_display_name, ''), us.usr_login_name, b.sb_created_by) AS by_name,
               'BILL' AS kind,
               b.sb_id AS doc_id,
               b.sb_acc_year AS doc_acc_year,
               b.sb_bill_refno AS doc_refno,
               bi.sbi_line_no AS doc_line_no,
               di.sdi_line_no AS dc_line_no,
               di.sdi_id AS dc_item_id,
               '' AS condition,
               to_char(b.sb_bill_datetime AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS') AS when_sort,
               b.sb_bill_datetime AS when_at
          FROM sales.sale_dc d
          JOIN sales.sale_dc_item di ON di.sdi_dc_id = d.sdc_id AND di.sdi_acc_year = d.sdc_acc_year
          JOIN sales.sale_bill_item bi ON bi.sbi_src_item_id = di.sdi_id AND bi.sbi_src_doc_type = 'DELIVERY_CHALLAN'
          JOIN sales.sale_bill b ON b.sb_id = bi.sbi_bill_id AND b.sb_acc_year = bi.sbi_acc_year
          JOIN inventory.item_master im ON im.item_id = bi.sbi_item_id
          LEFT JOIN inventory.item_unit_conversion iu ON iu.iuc_id = bi.sbi_item_unit_id
          LEFT JOIN inventory.item_unit_master um ON um.unit_id = iu.iuc_unit_id
          LEFT JOIN public.user_master us ON us.usr_id::text = b.sb_created_by
         WHERE d.sdc_company_id::text = 'icompany_id'
           AND d.sdc_id::text = 'idc_id'
           AND d.sdc_acc_year = 'iacc_year'
           AND di.sdi_is_deleted = false
           AND bi.sbi_is_deleted = false
           AND b.sb_is_deleted = false
           AND b.sb_status = 'POSTED'
        UNION ALL
        SELECT to_char(h.sdr_return_datetime AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM'),
               'Challan Return ' || h.sdr_return_refno,
               'line ' || di.sdi_line_no
                 || CASE WHEN row_number() OVER (PARTITION BY ri.sdri_return_id, ri.sdri_dc_item_id ORDER BY ri.sdri_line_no) > 1
                         THEN '·' || row_number() OVER (PARTITION BY ri.sdri_return_id, ri.sdri_dc_item_id ORDER BY ri.sdri_line_no)
                         ELSE '' END
                 || ' · ' || initcap(ri.sdri_condition),
               im.item_name_en,
               round(ri.sdri_return_qty, 3),
               COALESCE(um.unit_name, ''),
               COALESCE(NULLIF(us.usr_display_name, ''), us.usr_login_name, h.sdr_created_by),
               'RETURN',
               h.sdr_id,
               h.sdr_acc_year,
               h.sdr_return_refno,
               ri.sdri_line_no,
               di.sdi_line_no,
               di.sdi_id,
               ri.sdri_condition,
               to_char(h.sdr_return_datetime AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS'),
               h.sdr_return_datetime
          FROM sales.sale_dc d
          JOIN sales.sale_dc_item di ON di.sdi_dc_id = d.sdc_id AND di.sdi_acc_year = d.sdc_acc_year
          JOIN sales.sale_dc_return_item ri ON ri.sdri_dc_item_id = di.sdi_id AND ri.sdri_dc_acc_year = di.sdi_acc_year
          JOIN sales.sale_dc_return h ON h.sdr_id = ri.sdri_return_id AND h.sdr_acc_year = ri.sdri_acc_year
          JOIN inventory.item_master im ON im.item_id = ri.sdri_item_id
          LEFT JOIN inventory.item_unit_conversion iu ON iu.iuc_id = ri.sdri_item_unit_id
          LEFT JOIN inventory.item_unit_master um ON um.unit_id = iu.iuc_unit_id
          LEFT JOIN public.user_master us ON us.usr_id::text = h.sdr_created_by
         WHERE d.sdc_company_id::text = 'icompany_id'
           AND d.sdc_id::text = 'idc_id'
           AND d.sdc_acc_year = 'iacc_year'
           AND di.sdi_is_deleted = false
           AND ri.sdri_is_deleted = false
           AND h.sdr_is_deleted = false
           AND h.sdr_status = 'POSTED')
SELECT x.when_text,
       x.doc_text,
       x.line_text,
       x.item_name,
       x.qty,
       x.unit_name,
       x.by_name,
       x.kind,
       x.doc_id,
       x.doc_acc_year,
       x.doc_refno,
       x.doc_line_no,
       x.dc_line_no,
       x.dc_item_id,
       x.condition,
       x.when_sort
  FROM used_on x
 ORDER BY x.when_at DESC, x.kind, x.doc_refno, x.doc_line_no$seed$)
    ,(222, 'MAIN LIST - WHATSAPP LOG', 'WhatsApp Log (menu 309): one row per send try, newest first. Tokens (send every one; '''' = no filter): p_company_id, p_branch_id, p_from, p_to (yyyy-MM-dd, on the IST send date), p_kind ('''' / BILL / ORDER / RECEIPT / REMINDER / COUPON / TEST), p_status ('''' / SKIPPED / SENDING / SENT / DELIVERED / READ / FAILED), p_party_id (led_id). Reason = the plain line of wml_error_code (fixed.error_message, en), else the relay / Meta words; with no error, the language note. Note = the document is now cancelled (read at run time).', 'sort_key'         , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT l.wml_id,
       l.wml_acc_year,
       l.wml_company_id,
       l.wml_branch_id,
       to_char(l.wml_created_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS sent_at,
       CASE l.wml_kind WHEN 'BILL' THEN 'Sale bill'
                       WHEN 'ORDER' THEN 'Sales order'
                       WHEN 'RECEIPT' THEN 'Receipt'
                       WHEN 'REMINDER' THEN 'Payment reminder'
                       WHEN 'COUPON' THEN 'Coupon'
                       WHEN 'TEST' THEN 'Test message'
                       ELSE l.wml_kind END AS kind_text,
       CASE WHEN l.wml_src_doc_refno IS NOT NULL THEN l.wml_src_doc_refno
            WHEN l.wml_kind = 'REMINDER' AND l.wml_as_on IS NOT NULL THEN 'Statement as on ' || to_char(l.wml_as_on, 'DD-MM-YYYY')
            ELSE '' END AS doc_text,
       COALESCE(l.wml_party_name, '') AS party_name,
       COALESCE(l.wml_phone, '') AS phone,
       CASE WHEN l.wml_template_name IS NULL THEN ''
            ELSE l.wml_template_name || ' · ' || COALESCE(l.wml_lang_sent, l.wml_lang_wanted, '') END AS template_text,
       CASE l.wml_status WHEN 'SKIPPED' THEN 'Skipped'
                         WHEN 'SENDING' THEN 'Sending'
                         WHEN 'SENT' THEN 'Sent'
                         WHEN 'DELIVERED' THEN 'Delivered'
                         WHEN 'READ' THEN 'Read'
                         WHEN 'FAILED' THEN 'Failed'
                         ELSE l.wml_status END AS status_text,
       to_char(COALESCE(CASE l.wml_status WHEN 'READ' THEN l.wml_read_on
                                          WHEN 'DELIVERED' THEN l.wml_delivered_on
                                          WHEN 'SENT' THEN l.wml_sent_on
                                          WHEN 'FAILED' THEN l.wml_failed_on
                                          WHEN 'SENDING' THEN l.wml_sending_on END,
                        l.wml_created_on) AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS status_at,
       CASE WHEN l.wml_error_code IS NULL THEN COALESCE(l.wml_lang_note, '')
            ELSE COALESCE(e.erm_line, l.wml_error_text, l.wml_error_code) END AS reason_text,
       COALESCE(e.erm_todo, '') AS reason_todo,
       COALESCE(l.wml_error_text, '') AS error_detail,
       CASE l.wml_reply WHEN 'PAID_ALREADY' THEN 'Paid already'
                        WHEN 'STOP_REMINDERS' THEN 'Stop reminders'
                        WHEN 'STOP_ALL' THEN 'STOP'
                        ELSE '' END AS reply_text,
       COALESCE(NULLIF(l.wml_user_name, ''), NULLIF(u.usr_display_name, ''), u.usr_login_name, l.wml_created_by) AS by_name,
       COALESCE(b.br_name, '') AS branch_name,
       l.wml_try_no,
       CASE WHEN COALESCE(sb.sb_status, so.so_status, vh.avh_voucher_status) = 'CANCELLED'
                 AND l.wml_status IN ('SENT', 'DELIVERED', 'READ') THEN 'Cancelled after it was sent'
            WHEN COALESCE(sb.sb_status, so.so_status, vh.avh_voucher_status) = 'CANCELLED' THEN 'Document cancelled'
            ELSE '' END AS note_text,
       l.wml_kind,
       l.wml_status,
       l.wml_trigger,
       l.wml_error_code,
       l.wml_src_doc_type,
       l.wml_src_doc_id,
       l.wml_src_acc_year,
       l.wml_party_id,
       l.wml_retry_of,
       l.wml_batch_id,
       l.wml_gap_override,
       to_char(l.wml_created_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD HH24:MI:SS.US') AS sort_key
  FROM public.wa_message_log l
  LEFT JOIN fixed.error_message e ON e.erm_code = l.wml_error_code
                                 AND e.erm_variant = ''
                                 AND e.erm_lang = 'en'
                                 AND e.erm_is_active = true
  LEFT JOIN public.user_master u ON u.usr_id = l.wml_user_id
  LEFT JOIN public.branch_master b ON b.br_id = l.wml_branch_id
  LEFT JOIN sales.sale_bill sb ON l.wml_src_doc_type = 'SALE_BILL'
                              AND sb.sb_id = l.wml_src_doc_id
                              AND sb.sb_acc_year = l.wml_src_acc_year
  LEFT JOIN sales.sale_order so ON l.wml_src_doc_type = 'SALES_ORDER'
                               AND so.so_id = l.wml_src_doc_id
                               AND so.so_acc_year = l.wml_src_acc_year
  LEFT JOIN accounts.acc_voucher_header vh ON l.wml_src_doc_type = 'RECEIPT'
                                          AND vh.avh_voucher_id = l.wml_src_doc_id
                                          AND vh.avh_acc_year = l.wml_src_acc_year
 WHERE l.wml_company_id::text = 'p_company_id'
   AND l.wml_is_deleted = false
   AND ('p_branch_id' = '' OR l.wml_branch_id::text = 'p_branch_id')
   AND (NULLIF('p_from', '') IS NULL OR to_char(l.wml_created_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') >= 'p_from')
   AND (NULLIF('p_to', '') IS NULL OR to_char(l.wml_created_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') <= 'p_to')
   AND ('p_kind' = '' OR l.wml_kind = 'p_kind')
   AND ('p_status' = '' OR l.wml_status = 'p_status')
   AND ('p_party_id' = '' OR l.wml_party_id::text = 'p_party_id')
 ORDER BY l.wml_created_on DESC, l.wml_try_no DESC$seed$)
    ,(223, 'MAIN LIST - STICKER JOBS', 'Sticker Printing (menu 32) Printed jobs tab: one row per sticker job of this branch, newest first. Tokens (send every one): icompany_id, ibranch_id, ifrom_date, ito_date (yyyy-MM-dd on the IST print date; '''' = no bound), idevice_id ('''' = all counters), iuser_id ('''' = all users), iitem_text ('''' = all; else jobs with a line whose item name contains it), isrc_text ('''' = all; else jobs whose Source as shown contains it: the source document number, or Manual for a job with none; an unsent isrc_text also reads as all, so a caller from before S-P2 still lists every job). Kind = Print or Reprint of <job no>; Source = the source document number (lbj_src_refno), Manual when none; Reason = the fixed reason words, then ": note". Hidden: lbj_id, lbj_acc_year, status_code, kind_code, lbj_device_id, lbj_src_doc_type, lbj_src_doc_id, lbj_src_acc_year.', 'lbj_id', 'Descending', 'Desktop', true , false, 'system', $seed$SELECT j.lbj_refno,
       to_char(j.lbj_printed_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS printed_at,
       COALESCE(u.usr_login_name, '') AS by_name,
       COALESCE(NULLIF(d.dev_device_name, ''), d.dev_code, '') AS counter_name,
       COALESCE(t.ptl_name, '') AS design_name,
       j.lbj_printer_name,
       j.lbj_line_count,
       j.lbj_label_count,
       CASE WHEN j.lbj_kind = 'REPRINT' THEN 'Reprint of ' || COALESCE(o.lbj_refno, '')
            ELSE 'Print' END AS kind_text,
       COALESCE(j.lbj_src_refno, 'Manual') AS source_text,
       CASE j.lbj_reason_code WHEN 'JAMMED' THEN 'Labels jammed / spoiled'
                              WHEN 'ROLL_OUT' THEN 'Roll ran out in the middle'
                              WHEN 'TORN' THEN 'Label torn / fell off'
                              WHEN 'OTHER' THEN 'Other'
                              ELSE '' END
       || CASE WHEN j.lbj_reason_code IS NOT NULL AND length(btrim(COALESCE(j.lbj_reason_note, ''))) > 0
               THEN ': ' || btrim(j.lbj_reason_note)
               ELSE '' END AS reason_text,
       CASE j.lbj_status WHEN 'PRINTED' THEN 'Printed'
                         WHEN 'FAILED' THEN 'Failed'
                         WHEN 'SENT' THEN 'Sent'
                         ELSE j.lbj_status END AS status_text,
       j.lbj_id,
       j.lbj_acc_year,
       j.lbj_status AS status_code,
       j.lbj_kind AS kind_code,
       j.lbj_device_id,
       j.lbj_src_doc_type,
       j.lbj_src_doc_id,
       j.lbj_src_acc_year
  FROM inventory.label_job j
  LEFT JOIN public.user_master u ON u.usr_id = j.lbj_printed_by
  LEFT JOIN fixed.device_master d ON d.dev_id = j.lbj_device_id
  LEFT JOIN public.print_template t ON t.ptl_id = j.lbj_template_id
  LEFT JOIN inventory.label_job o ON o.lbj_id = j.lbj_reprint_of_id
                                 AND o.lbj_acc_year = j.lbj_reprint_of_acc_year
 WHERE j.lbj_company_id::text = 'icompany_id'
   AND j.lbj_branch_id::text = 'ibranch_id'
   AND (NULLIF('ifrom_date', '') IS NULL OR to_char(j.lbj_printed_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR to_char(j.lbj_printed_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') <= 'ito_date')
   AND ('idevice_id' = '' OR j.lbj_device_id::text = 'idevice_id')
   AND ('iuser_id' = '' OR j.lbj_printed_by::text = 'iuser_id')
   AND ('iitem_text' = ''
        OR EXISTS (SELECT 1
                     FROM inventory.label_job_line l
                     JOIN inventory.item_master i ON i.item_id = l.lbjl_item_id
                    WHERE l.lbjl_job_id = j.lbj_id
                      AND l.lbjl_acc_year = j.lbj_acc_year
                      AND i.item_name_en ILIKE '%' || 'iitem_text' || '%'))
   AND ('isrc_text' IN ('', 'isrc' || '_text') OR COALESCE(j.lbj_src_refno, 'Manual') ILIKE '%' || 'isrc_text' || '%')
 ORDER BY j.lbj_printed_on DESC, j.lbj_id DESC$seed$)
    ,(224, 'POPUP - STICKER SOURCE DOCUMENTS', 'Sticker Printing (menu 32) Load from a document picker (Ctrl+O): one row per posted Purchase Entry, Shortage Receipt or Stock Conversion Make of this branch, newest document date first, with the stickers it needs and those printed. Tokens (send every one; compared as text): icompany_id, ibranch_id, ifrom_date, ito_date (yyyy-MM-dd on the document date; '''' = no bound), idoc_type ('''' / PURCHASE_BILL / SHORTAGE_RECEIPT / STOCK_CONVERSION), isupplier_id ('''' = all; a Make has no supplier, so a supplier leaves Makes out), idoc_text ('''' = all; else part of the number), ishow (NOTPART = not printed + part printed, the default; NOT / PART / DONE / ALL), isticker_only (1 = items ticked Sticker only, and documents with nothing to print left out; 0 = every item). Per document + item + batch: Labels = saleable received + free in the item''s default unit, rounded down, at least 1 (a unit with decimals the same: 10 kg gives 10); Printed = the labels of the document''s PRINT jobs that did not fail plus, for a bill made from a GRN, the labels of cancelled bills of the same GRN lines, at most Labels; a line that reprints another (a resend of a failed reprint) never counts. A Make (type Stock Conversion): Labels = the made line''s Stickers per item + lot made, one label per pack (the line''s own unit), whether or not the item is ticked Sticker (a typed count counts, so isticker_only never filters a Make''s lines), Printed = its PRINT jobs that did not fail (docType STOCK_CONVERSION). Lines = lines ticked Sticker of all lines (a Make''s line also counts when its Stickers > 0). Hidden: doc_type, doc_id, acc_year, state_code (NONE / NOT / PART / DONE), source_kind (NULL for a shortage receipt and a Make).', 'refno', 'Descending', 'Desktop', true , false, 'system', $seed$WITH docs AS (
    SELECT 'PURCHASE_BILL'::text AS doc_type,
           p.pi_id AS doc_id,
           p.pi_acc_year AS acc_year,
           p.pi_refno AS refno,
           p.pi_doc_date AS doc_date,
           p.pi_supplier_id AS supplier_id,
           p.pi_source_kind::text AS source_kind
      FROM purchase.pur_invoice p
     WHERE p.pi_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND p.pi_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND p.pi_is_deleted = false
       AND p.pi_status = 'POSTED'
       AND 'idoc_type' IN ('', 'PURCHASE_BILL')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(p.pi_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(p.pi_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND ('isupplier_id' = '' OR p.pi_supplier_id::text = 'isupplier_id')
       AND ('idoc_text' = '' OR p.pi_refno ILIKE '%' || 'idoc_text' || '%')
    UNION ALL
    SELECT 'SHORTAGE_RECEIPT'::text,
           r.psr_id,
           r.psr_acc_year,
           r.psr_refno,
           r.psr_doc_date,
           r.psr_supplier_id,
           NULL::text
      FROM purchase.pur_shortage_receipt r
     WHERE r.psr_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND r.psr_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND r.psr_is_deleted = false
       AND r.psr_status = 'POSTED'
       AND 'idoc_type' IN ('', 'SHORTAGE_RECEIPT')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(r.psr_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(r.psr_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND ('isupplier_id' = '' OR r.psr_supplier_id::text = 'isupplier_id')
       AND ('idoc_text' = '' OR r.psr_refno ILIKE '%' || 'idoc_text' || '%')
    UNION ALL
    SELECT 'STOCK_CONVERSION'::text,
           h.scv_id,
           h.scv_acc_year,
           h.scv_refno,
           h.scv_doc_date,
           NULL::uuid,
           NULL::text
      FROM stock.stock_conversion h
     WHERE h.scv_company_id = (SELECT c.comp_id FROM public.companys c WHERE c.comp_id::text = 'icompany_id')
       AND h.scv_branch_id = (SELECT b.br_id FROM public.branch_master b WHERE b.br_id::text = 'ibranch_id')
       AND h.scv_is_deleted = false
       AND h.scv_mode = 'MAKE'
       AND h.scv_status = 'POSTED'
       AND 'idoc_type' IN ('', 'STOCK_CONVERSION')
       AND (NULLIF('ifrom_date', '') IS NULL OR to_char(h.scv_doc_date, 'YYYY-MM-DD') >= 'ifrom_date')
       AND (NULLIF('ito_date', '') IS NULL OR to_char(h.scv_doc_date, 'YYYY-MM-DD') <= 'ito_date')
       AND 'isupplier_id' = ''
       AND ('idoc_text' = '' OR h.scv_refno ILIKE '%' || 'idoc_text' || '%')
),
lines AS (
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           l.pii_item_id AS item_id,
           COALESCE(NULLIF(l.pii_to_base_factor, 0), 1) AS factor,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN 'GRN' ELSE 'PURCHASE_BILL' END AS alloc_type,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id ELSE l.pii_id END AS alloc_line_id,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year ELSE l.pii_acc_year END AS alloc_year,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_item_id END AS grn_line_id,
           CASE WHEN l.pii_src_doc_type = 'GRN' THEN l.pii_src_doc_year END AS grn_year
      FROM docs d
      JOIN purchase.pur_invoice_item l
        ON l.pii_pi_id = d.doc_id
       AND l.pii_acc_year = d.acc_year
       AND l.pii_is_deleted = false
     WHERE d.doc_type = 'PURCHASE_BILL'
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           l.psri_item_id,
           COALESCE(NULLIF(l.psri_to_base_factor, 0), 1),
           'SHORTAGE_RECEIPT'::text,
           l.psri_id,
           l.psri_acc_year,
           NULL::uuid,
           NULL::character(9)
      FROM docs d
      JOIN purchase.pur_shortage_receipt_item l
        ON l.psri_psr_id = d.doc_id
       AND l.psri_acc_year = d.acc_year
       AND l.psri_is_deleted = false
     WHERE d.doc_type = 'SHORTAGE_RECEIPT'
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           x.scvi_item_id,
           1::numeric,
           NULL::text,
           NULL::uuid,
           NULL::character(9),
           NULL::uuid,
           NULL::character(9)
      FROM docs d
      JOIN stock.stock_conversion_item x
        ON x.scvi_conversion_id = d.doc_id
       AND x.scvi_acc_year = d.acc_year
       AND x.scvi_is_deleted = false
     WHERE d.doc_type = 'STOCK_CONVERSION'
),
items AS (
    SELECT i.item_id,
           i.item_barcode_sticker AS ticked,
           COALESCE(u.factor, 1) AS def_factor,
           COALESCE(u.decimals, 0) AS def_decimals
      FROM (SELECT DISTINCT item_id FROM lines) x
      JOIN inventory.item_master i ON i.item_id = x.item_id
      LEFT JOIN LATERAL (
            SELECT COALESCE(NULLIF(c.iuc_to_base_factor, 0), 1) AS factor,
                   COALESCE(m.unit_decimal_count, 0) AS decimals
              FROM inventory.item_unit_conversion c
              LEFT JOIN inventory.item_unit_master m ON m.unit_id = c.iuc_unit_id
             WHERE c.iuc_item_id = i.item_id
               AND c.iuc_is_deleted = false
             ORDER BY c.iuc_is_default_unit DESC, c.iuc_is_base_unit DESC, c.iuc_unit_slno
             LIMIT 1) u ON true
),
alloc AS (
    SELECT ln.doc_type,
           ln.doc_id,
           ln.acc_year,
           ln.item_id,
           a.pia_lot_id AS lot_id,
           SUM((a.pia_qty + a.pia_free_qty) * ln.factor) AS base_qty
      FROM lines ln
      JOIN purchase.pur_item_alloc a
        ON a.pia_doc_type = ln.alloc_type
       AND a.pia_line_id = ln.alloc_line_id
       AND a.pia_acc_year = ln.alloc_year
       AND a.pia_is_deleted = false
     WHERE a.pia_bucket = 'SALEABLE'
       AND a.pia_lot_id IS NOT NULL
     GROUP BY ln.doc_type, ln.doc_id, ln.acc_year, ln.item_id, a.pia_lot_id
),
need AS (
    SELECT a.doc_type,
           a.doc_id,
           a.acc_year,
           a.item_id,
           a.lot_id,
           CASE WHEN a.base_qty <= 0 THEN 0
                ELSE GREATEST(1, floor(round(a.base_qty / it.def_factor, 6)))
           END AS needed
      FROM alloc a
      JOIN items it ON it.item_id = a.item_id
     WHERE 'isticker_only' = '0' OR it.ticked
    UNION ALL
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           x.scvi_item_id,
           x.scvi_lot_id,
           SUM(x.scvi_stickers)
      FROM docs d
      JOIN stock.stock_conversion_item x
        ON x.scvi_conversion_id = d.doc_id
       AND x.scvi_acc_year = d.acc_year
       AND x.scvi_is_deleted = false
     WHERE d.doc_type = 'STOCK_CONVERSION'
       AND x.scvi_stickers > 0
       AND x.scvi_lot_id IS NOT NULL
     GROUP BY d.doc_type, d.doc_id, d.acc_year, x.scvi_item_id, x.scvi_lot_id
),
printed AS (
    SELECT k.doc_id,
           k.acc_year,
           l.lbjl_item_id AS item_id,
           l.lbjl_lot_id AS lot_id,
           SUM(l.lbjl_labels) AS labels
      FROM (SELECT DISTINCT doc_type, doc_id, acc_year FROM need) k
      JOIN inventory.label_job j
        ON j.lbj_src_doc_id = k.doc_id
       AND j.lbj_src_acc_year = k.acc_year
       AND j.lbj_src_doc_type = k.doc_type
       AND j.lbj_src_doc_id IS NOT NULL
      JOIN inventory.label_job_line l
        ON l.lbjl_job_id = j.lbj_id
       AND l.lbjl_acc_year = j.lbj_acc_year
     WHERE j.lbj_kind = 'PRINT'
       AND j.lbj_status <> 'FAILED'
       AND l.lbjl_reprint_of_line_id IS NULL
     GROUP BY k.doc_id, k.acc_year, l.lbjl_item_id, l.lbjl_lot_id
),
carried_from AS (
    SELECT DISTINCT ln.doc_id,
           ln.acc_year,
           ln.item_id,
           x.pi_id AS from_id,
           x.pi_acc_year AS from_year
      FROM lines ln
      JOIN purchase.pur_invoice_item xl
        ON xl.pii_src_doc_type = 'GRN'
       AND xl.pii_src_item_id = ln.grn_line_id
       AND xl.pii_src_doc_year = ln.grn_year
       AND xl.pii_src_item_id IS NOT NULL
       AND xl.pii_is_deleted = false
       AND xl.pii_item_id = ln.item_id
      JOIN purchase.pur_invoice x
        ON x.pi_id = xl.pii_pi_id
       AND x.pi_acc_year = xl.pii_acc_year
       AND x.pi_status = 'CANCELLED'
     WHERE ln.grn_line_id IS NOT NULL
       AND x.pi_id <> ln.doc_id
),
carried AS (
    SELECT cf.doc_id,
           cf.acc_year,
           l.lbjl_item_id AS item_id,
           l.lbjl_lot_id AS lot_id,
           SUM(l.lbjl_labels) AS labels
      FROM carried_from cf
      JOIN inventory.label_job j
        ON j.lbj_src_doc_id = cf.from_id
       AND j.lbj_src_acc_year = cf.from_year
       AND j.lbj_src_doc_type = 'PURCHASE_BILL'
       AND j.lbj_src_doc_id IS NOT NULL
      JOIN inventory.label_job_line l
        ON l.lbjl_job_id = j.lbj_id
       AND l.lbjl_acc_year = j.lbj_acc_year
       AND l.lbjl_item_id = cf.item_id
     WHERE j.lbj_kind = 'PRINT'
       AND j.lbj_status <> 'FAILED'
       AND l.lbjl_reprint_of_line_id IS NULL
     GROUP BY cf.doc_id, cf.acc_year, l.lbjl_item_id, l.lbjl_lot_id
),
per_doc AS (
    SELECT n.doc_id,
           n.acc_year,
           SUM(n.needed) AS needed,
           SUM(LEAST(n.needed, COALESCE(p.labels, 0) + COALESCE(c.labels, 0))) AS printed,
           SUM(COALESCE(p.labels, 0) + COALESCE(c.labels, 0)) AS done_all,
           bool_and(COALESCE(p.labels, 0) + COALESCE(c.labels, 0) >= n.needed) AS all_done
      FROM need n
      LEFT JOIN printed p
        ON p.doc_id = n.doc_id
       AND p.acc_year = n.acc_year
       AND p.item_id = n.item_id
       AND p.lot_id = n.lot_id
      LEFT JOIN carried c
        ON c.doc_id = n.doc_id
       AND c.acc_year = n.acc_year
       AND c.item_id = n.item_id
       AND c.lot_id = n.lot_id
     GROUP BY n.doc_id, n.acc_year
),
line_counts AS (
    SELECT ln.doc_id,
           ln.acc_year,
           count(*) AS lines_all,
           count(*) FILTER (WHERE it.ticked) AS lines_ticked
      FROM lines ln
      JOIN items it ON it.item_id = ln.item_id
     WHERE ln.doc_type <> 'STOCK_CONVERSION'
     GROUP BY ln.doc_id, ln.acc_year
    UNION ALL
    SELECT d.doc_id,
           d.acc_year,
           count(*),
           count(*) FILTER (WHERE it.ticked OR x.scvi_stickers > 0)
      FROM docs d
      JOIN stock.stock_conversion_item x
        ON x.scvi_conversion_id = d.doc_id
       AND x.scvi_acc_year = d.acc_year
       AND x.scvi_is_deleted = false
      JOIN items it ON it.item_id = x.scvi_item_id
     WHERE d.doc_type = 'STOCK_CONVERSION'
     GROUP BY d.doc_id, d.acc_year
),
shown AS (
    SELECT d.doc_type,
           d.doc_id,
           d.acc_year,
           d.refno,
           d.doc_date,
           d.supplier_id,
           d.source_kind,
           COALESCE(pd.needed, 0)::int AS needed,
           COALESCE(pd.printed, 0)::int AS printed,
           COALESCE(lc.lines_all, 0)::int AS lines_all,
           COALESCE(lc.lines_ticked, 0)::int AS lines_ticked,
           CASE WHEN COALESCE(pd.needed, 0) = 0 THEN 'NONE'
                WHEN COALESCE(pd.done_all, 0) = 0 THEN 'NOT'
                WHEN pd.all_done THEN 'DONE'
                ELSE 'PART'
           END AS state_code
      FROM docs d
      LEFT JOIN per_doc pd
        ON pd.doc_id = d.doc_id
       AND pd.acc_year = d.acc_year
      LEFT JOIN line_counts lc
        ON lc.doc_id = d.doc_id
       AND lc.acc_year = d.acc_year
)
SELECT COALESCE(s.refno, '') AS refno,
       to_char(s.doc_date, 'DD-MM-YYYY') AS doc_date_text,
       CASE WHEN s.doc_type = 'STOCK_CONVERSION' THEN 'Stock Conversion'
            WHEN s.doc_type = 'SHORTAGE_RECEIPT' THEN 'Shortage Receipt'
            WHEN s.source_kind = 'GRN' THEN 'Purchase Entry · from GRN'
            WHEN s.source_kind = 'SISTER_SALE' THEN 'Purchase Entry · sister'
            ELSE 'Purchase Entry'
       END AS type_text,
       COALESCE(sp.sup_name, '') AS supplier_name,
       s.lines_ticked || ' of ' || s.lines_all AS lines_text,
       s.needed,
       s.printed,
       CASE s.state_code WHEN 'NOT' THEN 'Not printed'
                         WHEN 'PART' THEN 'Part · ' || s.printed || ' of ' || s.needed
                         WHEN 'DONE' THEN 'Printed'
                         ELSE 'No labels'
       END AS state_text,
       s.doc_type,
       s.doc_id,
       s.acc_year,
       s.state_code,
       s.source_kind
  FROM shown s
  LEFT JOIN purchase.suppliers sp ON sp.sup_id = s.supplier_id
 WHERE ('isticker_only' = '0' OR s.needed > 0)
   AND (   'ishow' = 'ALL'
        OR ('ishow' = 'NOT' AND s.state_code = 'NOT')
        OR ('ishow' = 'PART' AND s.state_code = 'PART')
        OR ('ishow' = 'DONE' AND s.state_code = 'DONE')
        OR ('ishow' NOT IN ('ALL', 'NOT', 'PART', 'DONE') AND s.state_code IN ('NOT', 'PART')))
 ORDER BY s.doc_date DESC, s.refno DESC$seed$)
    ,(225, 'MAIN LIST - STOCK CONVERSION', 'Stock Conversion (menu 43) list, TxnMainView: one row per Make / Break of this branch and year, newest first. Tokens (send every one; compared as text): icompany_id, ibranch_id, iacc_year, ifrom_date, ito_date (yyyy-MM-dd on scv_doc_date; '''' = no bound), istatus ('''' / DRAFT / POSTED / CANCELLED), imode ('''' / MAKE / BREAK / REPACK; MAKE lists the repacks too). Title = Repack when every line is a pack, else Make; Break. Godown = the To godown of a Make, the From godown of a Break. Values w/o GST. Hidden: scv_id, scv_company_id, scv_branch_id, scv_acc_year, scv_mode, title_code, scv_device_id.', 'scv_doc_date', 'Descending', 'Desktop', true , false, 'system', $seed$SELECT h.scv_refno,
       h.scv_doc_date,
       CASE t.title_code WHEN 'REPACK' THEN 'Repack' WHEN 'BREAK' THEN 'Break' ELSE 'Make' END AS title_text,
       h.scv_status,
       COALESCE(g.gdl_name, '') AS godown_name,
       h.scv_line_count,
       h.scv_made_qty,
       h.scv_made_value,
       h.scv_written_off_value,
       COALESCE(e.emp_name, '') AS packed_by_name,
       COALESCE(NULLIF(d.dev_device_name, ''), d.dev_code, '') AS device_name,
       COALESCE(NULLIF(u.usr_display_name, ''), u.usr_login_name, h.scv_created_by, '') AS created_by_name,
       COALESCE(h.scv_remarks, '') AS scv_remarks,
       h.scv_id,
       h.scv_company_id,
       h.scv_branch_id,
       h.scv_acc_year,
       h.scv_mode,
       t.title_code,
       h.scv_device_id
  FROM stock.stock_conversion h
  CROSS JOIN LATERAL (
    SELECT CASE
             WHEN h.scv_mode = 'BREAK' THEN 'BREAK'
             WHEN EXISTS (SELECT 1
                            FROM stock.stock_conversion_item i
                           WHERE i.scvi_conversion_id = h.scv_id
                             AND i.scvi_acc_year = h.scv_acc_year
                             AND i.scvi_is_deleted = false)
              AND NOT EXISTS (SELECT 1
                                FROM stock.stock_conversion_item i
                                JOIN inventory.item_master m ON m.item_id = i.scvi_item_id
                               WHERE i.scvi_conversion_id = h.scv_id
                                 AND i.scvi_acc_year = h.scv_acc_year
                                 AND i.scvi_is_deleted = false
                                 AND m.item_is_pack_of_input = false) THEN 'REPACK'
             ELSE 'MAKE' END AS title_code
  ) t
  LEFT JOIN inventory.godown_locations g
         ON g.gdl_id = CASE WHEN h.scv_mode = 'BREAK' THEN h.scv_from_godown_id ELSE h.scv_to_godown_id END
  LEFT JOIN public.employee_master e ON e.emp_id = h.scv_packed_by_emp_id
  LEFT JOIN fixed.device_master d ON d.dev_id = h.scv_device_id
  LEFT JOIN public.user_master u ON u.usr_id::text = h.scv_created_by
 WHERE h.scv_company_id::text = 'icompany_id'
   AND h.scv_branch_id::text = 'ibranch_id'
   AND h.scv_acc_year = 'iacc_year'
   AND h.scv_is_deleted = false
   AND (NULLIF('ifrom_date', '') IS NULL OR h.scv_doc_date::text >= 'ifrom_date')
   AND (NULLIF('ito_date', '') IS NULL OR h.scv_doc_date::text <= 'ito_date')
   AND ('istatus' = '' OR h.scv_status = 'istatus')
   AND ('imode' = '' OR h.scv_mode = 'imode' OR t.title_code = 'imode')
 ORDER BY h.scv_doc_date DESC, h.scv_doc_datetime DESC, h.scv_id DESC$seed$)
    ,(226, 'TO PACK - PACKS TO MAKE', 'To Pack (menu 42), and Stock Conversion (menu 43) F7 Fill short packs: one row per live item ticked A pack of its input (not No stock of its own) with a live Made from row: its first choice, or the row naming iinput_item_id when sent. Tokens (send every one; compared as text): icompany_id, ibranch_id, ishelf_godown_id ('''' = the branch''s default godown; menu 43 sends its To godown), igroup_id ('''' = all; else the group and its sub-groups), iinput_item_id ('''' = all; menu 43 F7 sends the one input), ishow_all (1 = every pack; else only short packs, On shelf below Shelf min). Shelf min / Fill up to = the pack''s reorder row at this branch in its base unit, the shelf godown''s row else the branch''s (as the item card); Fill up to = Max, else Min. On shelf = SALEABLE stock in the shelf godown. Short = Shelf min - On shelf; Suggested = Fill up to - On shelf, never below 0 (0 with no reorder row); Input needed = Suggested x qty per 1. Input godown (Q18) = the input''s own bulk godown row at this branch, else the branch''s Bulk godown setting, else the shelf godown; Input available = its SALEABLE stock there, lots expired before today left out. Input, godown, available and Note show on the input''s first row only (sorted: input, then bigger packs first); Note = no input: order X (NONE) or the input is enough for N packs / short by Q (PART). Hidden: input_name, item_id (the pack), base_uom_id, pack_code, input_item_id, iri_line_no, iri_choice_no, qty_per_1, input_needed, input_available, input_needed_total, input_unit_name, input_godown_name, input_godown_id, input_godown_rule (OWN_ROW / BULK_GODOWN / TO_GODOWN), can_make, note_code (NONE / PART / ''''), is_short (1 / 0), input_row_no, input_pack_count, sort_key.', 'sort_key', 'Ascending', 'Desktop', true , false, 'system', $seed$WITH scope AS (
    SELECT c.comp_id AS company_id,
           b.br_id AS branch_id,
           COALESCE(g.gdl_id, CASE WHEN 'ishelf_godown_id' = '' THEN b.br_default_godown_id END) AS shelf_id,
           (now() AT TIME ZONE 'Asia/Kolkata')::date AS today
      FROM public.companys c
      JOIN public.branch_master b
        ON b.br_comp_id = c.comp_id
       AND b.br_id::text = 'ibranch_id'
      LEFT JOIN inventory.godown_locations g
        ON g.gdl_id::text = 'ishelf_godown_id'
       AND g.gdl_branch_id = b.br_id
     WHERE c.comp_id::text = 'icompany_id'
),
packs AS (
    SELECT p.item_id AS pack_id,
           p.item_name_en AS pack_name,
           COALESCE(p.item_code, '') AS pack_code,
           p.item_base_unit_id AS pack_unit_id,
           r.iri_input_item_id AS input_id,
           r.iri_line_no,
           r.iri_choice_no,
           r.iri_qty AS qty_per_1
      FROM inventory.item_master p
      CROSS JOIN LATERAL (
            SELECT x.iri_input_item_id,
                   x.iri_line_no,
                   x.iri_choice_no,
                   x.iri_qty
              FROM inventory.item_recipe_input x
             WHERE x.iri_item_id = p.item_id
               AND x.iri_is_deleted = false
               AND x.iri_is_active = true
             ORDER BY (x.iri_input_item_id::text = 'iinput_item_id') DESC, x.iri_line_no, x.iri_choice_no
             LIMIT 1) r
     WHERE p.item_is_pack_of_input = true
       AND p.item_is_deleted = false
       AND p.item_is_active = true
       AND p.item_stock_policy <> 'NO_STOCK'
       AND (p.item_company_id IS NULL OR p.item_company_id::text = 'icompany_id')
       AND ('iinput_item_id' = '' OR r.iri_input_item_id::text = 'iinput_item_id')
       AND (   'igroup_id' = ''
            OR p.item_group_id IN (WITH RECURSIVE gt AS (
                                        SELECT g.itg_id
                                          FROM inventory.item_group_master g
                                         WHERE g.itg_id::text = 'igroup_id'
                                        UNION
                                        SELECT c.itg_id
                                          FROM inventory.item_group_master c
                                          JOIN gt ON c.itg_parent_id = gt.itg_id)
                                   SELECT gt.itg_id FROM gt))
),
levels AS (
    SELECT DISTINCT ON (ir.ir_item_id)
           ir.ir_item_id AS pack_id,
           ir.ir_min_level AS min_level,
           ir.ir_max_level AS max_level
      FROM scope s
      JOIN inventory.item_reorders ir
        ON ir.ir_branch_id = s.branch_id
       AND (ir.ir_godown_id IS NULL OR ir.ir_godown_id = s.shelf_id)
      JOIN inventory.item_unit_conversion c
        ON c.iuc_id = ir.ir_uc_unit_id
       AND c.iuc_is_base_unit = true
       AND c.iuc_is_deleted = false
     WHERE ir.ir_is_deleted = false
       AND ir.ir_item_id IN (SELECT k.pack_id FROM packs k)
     ORDER BY ir.ir_item_id, (ir.ir_godown_id IS NULL), ir.ir_modified_on DESC
),
shelf AS (
    SELECT b.sbl_item_id AS pack_id,
           SUM(b.sbl_on_hand_qty) AS qty
      FROM scope s
      JOIN stock.stock_balance b
        ON b.sbl_company_id = s.company_id
       AND b.sbl_branch_id = s.branch_id
       AND b.sbl_godown_id = s.shelf_id
     WHERE b.sbl_is_deleted = false
       AND b.sbl_bucket = 'SALEABLE'
       AND b.sbl_item_id IN (SELECT k.pack_id FROM packs k)
     GROUP BY b.sbl_item_id
),
bulk AS (
    SELECT g.gdl_id AS godown_id
      FROM scope s
      CROSS JOIN LATERAL public.fn_app_settings_effective(s.company_id, s.branch_id, NULL::uuid, NULL::uuid) e
      JOIN inventory.godown_locations g
        ON g.gdl_id::text = lower(btrim(e.out_effective_value))
       AND g.gdl_branch_id = s.branch_id
       AND g.gdl_is_deleted = false
       AND g.gdl_is_active = true
     WHERE e.out_asd_key = 'inventory.bulk_godown'
),
inputs AS (
    SELECT i.input_id,
           COALESCE(o.godown_id, (SELECT bk.godown_id FROM bulk bk LIMIT 1), (SELECT s.shelf_id FROM scope s)) AS godown_id,
           CASE WHEN o.godown_id IS NOT NULL THEN 'OWN_ROW'
                WHEN EXISTS (SELECT 1 FROM bulk) THEN 'BULK_GODOWN'
                ELSE 'TO_GODOWN' END AS godown_rule
      FROM (SELECT DISTINCT k.input_id FROM packs k) i
      LEFT JOIN LATERAL (
            SELECT ib.ibg_godown_id AS godown_id
              FROM scope s
              JOIN inventory.item_bulk_godown ib
                ON ib.ibg_branch_id = s.branch_id
              JOIN inventory.godown_locations g
                ON g.gdl_id = ib.ibg_godown_id
               AND g.gdl_branch_id = ib.ibg_branch_id
               AND g.gdl_is_deleted = false
               AND g.gdl_is_active = true
             WHERE ib.ibg_item_id = i.input_id
               AND ib.ibg_is_deleted = false
             ORDER BY ib.ibg_modified_on DESC
             LIMIT 1) o ON true
),
avail AS (
    SELECT n.input_id,
           SUM(b.sbl_on_hand_qty) AS qty
      FROM inputs n
      CROSS JOIN scope s
      JOIN stock.stock_balance b
        ON b.sbl_company_id = s.company_id
       AND b.sbl_branch_id = s.branch_id
       AND b.sbl_godown_id = n.godown_id
       AND b.sbl_item_id = n.input_id
     WHERE b.sbl_is_deleted = false
       AND b.sbl_bucket = 'SALEABLE'
       AND NOT EXISTS (SELECT 1
                         FROM stock.stock_lot l
                        WHERE l.slt_id = b.sbl_lot_id
                          AND l.slt_expiry_date < s.today)
     GROUP BY n.input_id
),
calc AS (
    SELECT k.pack_id,
           k.pack_name,
           k.pack_code,
           k.input_id,
           k.iri_line_no,
           k.iri_choice_no,
           k.qty_per_1,
           COALESCE(im.item_name_en, '') AS input_name,
           COALESCE(pu.unit_name, '') AS unit_name,
           COALESCE(iu.unit_name, '') AS input_unit_name,
           COALESCE(iu.unit_decimal_count, 3) AS input_decimals,
           bu.iuc_id AS base_uom_id,
           COALESCE(sh.qty, 0) AS on_shelf,
           lv.min_level AS shelf_min,
           CASE WHEN lv.pack_id IS NULL THEN NULL
                WHEN lv.max_level > 0 THEN lv.max_level
                ELSE lv.min_level END AS fill_up_to,
           CASE WHEN lv.pack_id IS NOT NULL AND COALESCE(sh.qty, 0) < lv.min_level
                THEN lv.min_level - COALESCE(sh.qty, 0) END AS short_qty,
           CASE WHEN lv.pack_id IS NULL THEN 0
                ELSE GREATEST((CASE WHEN lv.max_level > 0 THEN lv.max_level ELSE lv.min_level END) - COALESCE(sh.qty, 0), 0)
           END AS suggested_qty,
           n.godown_id AS input_godown_id,
           n.godown_rule AS input_godown_rule,
           COALESCE(gd.gdl_name, '') AS input_godown_name,
           COALESCE(av.qty, 0) AS input_available
      FROM packs k
      LEFT JOIN levels lv ON lv.pack_id = k.pack_id
      LEFT JOIN shelf sh ON sh.pack_id = k.pack_id
      LEFT JOIN inputs n ON n.input_id = k.input_id
      LEFT JOIN avail av ON av.input_id = k.input_id
      LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = n.godown_id
      LEFT JOIN inventory.item_master im ON im.item_id = k.input_id
      LEFT JOIN inventory.item_unit_master pu ON pu.unit_id = k.pack_unit_id
      LEFT JOIN inventory.item_unit_master iu ON iu.unit_id = im.item_base_unit_id
      LEFT JOIN inventory.item_unit_conversion bu
             ON bu.iuc_item_id = k.pack_id
            AND bu.iuc_is_base_unit = true
            AND bu.iuc_is_active = true
            AND bu.iuc_is_deleted = false
),
shown AS (
    SELECT c.*,
           round(c.suggested_qty * c.qty_per_1, 6) AS input_needed
      FROM calc c
     WHERE 'ishow_all' = '1'
        OR c.short_qty IS NOT NULL
),
fin AS (
    SELECT w.*,
           SUM(w.input_needed) OVER (PARTITION BY w.input_id) AS input_needed_total,
           count(*) OVER (PARTITION BY w.input_id) AS input_pack_count,
           count(*) FILTER (WHERE w.input_needed > 0) OVER (PARTITION BY w.input_id) AS input_needing_count,
           max(CASE WHEN w.input_needed > 0 AND w.input_available > 0 THEN floor(w.input_available / w.qty_per_1) END)
               OVER (PARTITION BY w.input_id) AS needing_can_make,
           row_number() OVER (PARTITION BY w.input_id ORDER BY w.qty_per_1 DESC, w.pack_name, w.pack_id) AS input_row_no,
           row_number() OVER (ORDER BY w.input_name, w.input_id, w.qty_per_1 DESC, w.pack_name, w.pack_id) AS sort_key,
           CASE WHEN w.input_available > 0 THEN floor(w.input_available / w.qty_per_1) ELSE 0 END AS can_make
      FROM shown w
)
SELECT CASE WHEN f.input_row_no = 1 THEN f.input_name ELSE '' END AS input_text,
       f.pack_name,
       f.unit_name,
       f.on_shelf,
       f.shelf_min,
       f.fill_up_to,
       f.short_qty,
       f.suggested_qty,
       round(f.input_needed, f.input_decimals)::text
           || CASE WHEN f.input_unit_name = '' THEN '' ELSE ' ' || f.input_unit_name END AS input_needed_text,
       CASE WHEN f.input_row_no = 1 THEN f.input_godown_name ELSE '' END AS input_godown_text,
       CASE WHEN f.input_row_no > 1 THEN ''
            ELSE round(f.input_available, f.input_decimals)::text
                 || CASE WHEN f.input_unit_name = '' THEN '' ELSE ' ' || f.input_unit_name END
       END AS input_available_text,
       CASE WHEN f.input_row_no > 1 THEN ''
            WHEN f.input_needed_total <= 0 THEN ''
            WHEN f.input_available <= 0 THEN 'no input: order ' || f.input_name
            WHEN f.input_available >= f.input_needed_total THEN ''
            WHEN f.input_needing_count = 1 THEN 'the input is enough for ' || COALESCE(f.needing_can_make, 0)::text || ' packs'
            ELSE 'the input is short by ' || round(f.input_needed_total - f.input_available, f.input_decimals)::text
                 || CASE WHEN f.input_unit_name = '' THEN '' ELSE ' ' || f.input_unit_name END
       END AS note_text,
       f.input_name,
       f.pack_id AS item_id,
       f.base_uom_id,
       f.pack_code,
       f.input_id AS input_item_id,
       f.iri_line_no,
       f.iri_choice_no,
       f.qty_per_1,
       f.input_needed,
       f.input_available,
       f.input_needed_total,
       f.input_unit_name,
       f.input_godown_name,
       f.input_godown_id,
       f.input_godown_rule,
       f.can_make,
       CASE WHEN f.input_needed_total <= 0 THEN ''
            WHEN f.input_available <= 0 THEN 'NONE'
            WHEN f.input_available < f.input_needed_total THEN 'PART'
            ELSE '' END AS note_code,
       CASE WHEN f.short_qty IS NULL THEN 0 ELSE 1 END AS is_short,
       f.input_row_no,
       f.input_pack_count,
       f.sort_key
  FROM fin f
 ORDER BY f.sort_key
$seed$)
    ,(227, 'POPUP - ITEMS MADE FROM AN INPUT', 'Stock Conversion (menu 43) Quick fill: the live, active items whose Made from names this input (first choice or an "or" row), "No stock of its own" items left out (SCV_ITEM_NO_STOCK). Tokens (send every one; compared as text): icompany_id, iinput_item_id (ibranch_id may be sent, it is not used). Packs first. Hidden: item_id, base_uom_id (the made item''s base unit row), iri_line_no, iri_choice_no, item_is_pack_of_input, item_stock_policy.', 'item_name_en', 'Ascending', 'Desktop', true , false, 'system', $seed$SELECT i.item_name_en,
       COALESCE(i.item_code, '') AS item_code,
       COALESCE(u.unit_name, '') AS unit_name,
       r.iri_qty AS qty_per_1,
       COALESCE(iu.unit_name, '') AS input_unit_name,
       i.item_packing_charge,
       CASE WHEN i.item_is_pack_of_input THEN 'Yes' ELSE '' END AS pack_text,
       CASE i.item_stock_policy WHEN 'MAKE_WHEN_SHORT' THEN 'Make when short' ELSE 'Normal' END AS policy_text,
       CASE WHEN r.iri_choice_no > 1 THEN 'or' ELSE '' END AS choice_text,
       i.item_id,
       bu.iuc_id AS base_uom_id,
       r.iri_line_no,
       r.iri_choice_no,
       i.item_is_pack_of_input,
       i.item_stock_policy
  FROM inventory.item_recipe_input r
  JOIN inventory.item_master i ON i.item_id = r.iri_item_id
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN inventory.item_master ii ON ii.item_id = r.iri_input_item_id
  LEFT JOIN inventory.item_unit_master iu ON iu.unit_id = ii.item_base_unit_id
  LEFT JOIN inventory.item_unit_conversion bu ON bu.iuc_item_id = i.item_id
                                             AND bu.iuc_is_base_unit = true
                                             AND bu.iuc_is_active = true
                                             AND bu.iuc_is_deleted = false
 WHERE r.iri_input_item_id::text = 'iinput_item_id'
   AND r.iri_is_deleted = false
   AND r.iri_is_active = true
   AND i.item_is_deleted = false
   AND i.item_is_active = true
   AND (i.item_company_id IS NULL OR i.item_company_id::text = 'icompany_id')
   AND i.item_stock_policy <> 'NO_STOCK'
 ORDER BY i.item_is_pack_of_input DESC, r.iri_qty DESC, i.item_name_en$seed$)
    ,(228, 'POPUP - MADE STOCK TO BREAK', 'Stock Conversion (menu 43) Break batch picker (F3): the SALEABLE lots in this godown of items with a live Made from, stock > 0. Made by = the latest POSTED Make of THIS branch that made the lot (refno · date), its cost per 1 (w/o GST); a lot no Make of this branch made shows Made by blank and is refused by the Break (SCV_BREAK_NOT_MADE_HERE), listed last. Tokens (send every one; compared as text): icompany_id, ibranch_id, igodown_id. Hidden: item_id, lot_id, base_uom_id, src_conversion_id, src_acc_year, src_line_id, made_here (1 / 0).', 'item_name_en', 'Ascending', 'Desktop', true , false, 'system', $seed$WITH lot_stock AS (
    SELECT s.sbl_item_id,
           s.sbl_lot_id,
           SUM(s.sbl_on_hand_qty) AS on_hand
      FROM stock.stock_balance s
     WHERE s.sbl_is_deleted = false
       AND s.sbl_bucket = 'SALEABLE'
       AND s.sbl_lot_id IS NOT NULL
       AND s.sbl_company_id::text = 'icompany_id'
       AND s.sbl_branch_id::text = 'ibranch_id'
       AND s.sbl_godown_id::text = 'igodown_id'
     GROUP BY s.sbl_item_id, s.sbl_lot_id
    HAVING SUM(s.sbl_on_hand_qty) > 0
)
SELECT i.item_name_en,
       COALESCE(i.item_code, '') AS item_code,
       COALESCE(u.unit_name, '') AS unit_name,
       COALESCE(l.slt_batch_no, '') AS batch_no,
       CASE WHEN l.slt_expiry_date IS NULL THEN '' ELSE to_char(l.slt_expiry_date, 'DD-MM-YYYY') END AS expiry_text,
       b.on_hand AS stock_qty,
       CASE WHEN mk.scv_id IS NULL THEN ''
            ELSE mk.scv_refno || ' · ' || to_char(mk.scv_doc_date, 'DD-MM-YYYY') END AS made_by_text,
       COALESCE(mk.scvi_cost_rate, 0) AS cost_rate,
       i.item_id,
       b.sbl_lot_id AS lot_id,
       bu.iuc_id AS base_uom_id,
       mk.scv_id AS src_conversion_id,
       mk.scv_acc_year AS src_acc_year,
       mk.scvi_id AS src_line_id,
       CASE WHEN mk.scv_id IS NULL THEN 0 ELSE 1 END AS made_here
  FROM lot_stock b
  JOIN inventory.item_master i ON i.item_id = b.sbl_item_id
  LEFT JOIN inventory.item_unit_master u ON u.unit_id = i.item_base_unit_id
  LEFT JOIN stock.stock_lot l ON l.slt_id = b.sbl_lot_id
  LEFT JOIN inventory.item_unit_conversion bu ON bu.iuc_item_id = i.item_id
                                             AND bu.iuc_is_base_unit = true
                                             AND bu.iuc_is_active = true
                                             AND bu.iuc_is_deleted = false
  LEFT JOIN LATERAL (SELECT h.scv_id, h.scv_acc_year, h.scv_refno, h.scv_doc_date, x.scvi_id, x.scvi_cost_rate
                       FROM stock.stock_conversion_item x
                       JOIN stock.stock_conversion h ON h.scv_id = x.scvi_conversion_id
                                                    AND h.scv_acc_year = x.scvi_acc_year
                      WHERE x.scvi_lot_id = b.sbl_lot_id
                        AND x.scvi_item_id = b.sbl_item_id
                        AND x.scvi_is_deleted = false
                        AND h.scv_mode = 'MAKE'
                        AND h.scv_status = 'POSTED'
                        AND h.scv_is_deleted = false
                        AND h.scv_branch_id::text = 'ibranch_id'
                      ORDER BY h.scv_doc_date DESC, h.scv_doc_datetime DESC
                      LIMIT 1) mk ON true
 WHERE i.item_is_deleted = false
   AND EXISTS (SELECT 1
                 FROM inventory.item_recipe_input r
                WHERE r.iri_item_id = i.item_id
                  AND r.iri_is_deleted = false
                  AND r.iri_is_active = true)
 ORDER BY CASE WHEN mk.scv_id IS NULL THEN 1 ELSE 0 END, i.item_name_en, l.slt_expiry_date NULLS LAST, COALESCE(l.slt_batch_no, '')$seed$)
    ,(229, 'POPUP - PO TIMELINE', 'Purchase Order (menu 23) History > Timeline, a TxnHistoryTrail (sortField sort_key ascending, eventField what): everything that happened to one PO, oldest first: its status steps (txn_status_log), every saved revision (audit_log screen 160), the GRNs and purchase bills made against it (one row per document, at its creation, with its status now), prints and previews (print_log) and the hold or autosave it came from (txn_hold). Tokens (compared as text): ipo_id, iacc_year. When = IST 12-hour text. Hidden: link_type (REVISION / GRN / PURCHASE_BILL), link_id, link_year, sort_key.', 'sort_key', 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT to_char(t.tsl_changed_on AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '2' || lpad(t.tsl_seq_no::text, 6, '0') AS sort_key,
       to_char(t.tsl_changed_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM') AS "when",
       CASE t.tsl_event WHEN 'CREATED' THEN 'Created' WHEN 'POSTED' THEN 'Confirmed' WHEN 'AMENDED' THEN 'Amended'
            WHEN 'CANCELLED' THEN 'Cancelled' WHEN 'CLOSED' THEN 'Short-closed' WHEN 'SUBMITTED' THEN 'Sent for approval'
            WHEN 'APPROVED' THEN 'Approved' WHEN 'REJECTED' THEN 'Not approved'
            ELSE initcap(replace(lower(t.tsl_event), '_', ' ')) END AS what,
       COALESCE(u.usr_login_name, NULLIF(btrim(t.tsl_created_by), ''), '') AS by_user,
       COALESCE(t.tsl_remarks, '') AS detail,
       NULL::text AS link_type,
       NULL::text AS link_id,
       NULL::text AS link_year,
       NULL::text AS link_refno
  FROM public.txn_status_log t
  LEFT JOIN public.user_master u ON u.usr_id = t.tsl_changed_by
                               AND t.tsl_changed_by <> '00000000-0000-0000-0000-000000000000'
 WHERE t.tsl_src_doc_type = 'PURCHASE_ORDER'
   AND t.tsl_src_doc_id::text = 'ipo_id'
   AND t.tsl_acc_year = 'iacc_year'
   AND NOT t.tsl_is_deleted
UNION ALL
SELECT to_char(l.log_date AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '3' || lpad(l.log_rev_no::text, 6, '0'),
       to_char(l.log_date AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM'),
       'Saved (revision ' || l.log_rev_no || ')',
       COALESCE(u.usr_login_name, ''),
       COALESCE(l.log_notes, ''),
       'REVISION',
       l.log_id::text,
       NULL,
       'Rev ' || l.log_rev_no
  FROM audit.audit_log l
  LEFT JOIN public.user_master u ON u.usr_id = l.log_user_id
 WHERE l.log_screen_id = 160
   AND l.log_table_name = 'pur_order'
   AND l.log_pk = 'ipo_id'
   AND l.log_rev_no IS NOT NULL
UNION ALL
SELECT to_char(g.grn_created_on AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '4000000',
       to_char(g.grn_created_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM'),
       'GRN ' || lower(g.grn_status),
       COALESCE(u.usr_login_name, g.grn_created_by, ''),
       count(*) || ' line(s) received against this order',
       'GRN',
       g.grn_id::text,
       g.grn_acc_year::text,
       g.grn_refno
  FROM purchase.pur_grn_item gi
  JOIN purchase.pur_grn g ON g.grn_id = gi.gri_grn_id AND g.grn_acc_year = gi.gri_acc_year
  LEFT JOIN public.user_master u ON u.usr_id::text = g.grn_created_by
 WHERE gi.gri_src_doc_type = 'PURCHASE_ORDER'
   AND gi.gri_src_doc_id::text = 'ipo_id'
   AND NOT gi.gri_is_deleted
   AND NOT g.grn_is_deleted
 GROUP BY g.grn_id, g.grn_acc_year, g.grn_refno, g.grn_status, g.grn_created_on, g.grn_created_by, u.usr_login_name
UNION ALL
SELECT to_char(p.pi_created_on AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '5000000',
       to_char(p.pi_created_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM'),
       'Purchase bill ' || lower(p.pi_status),
       COALESCE(u.usr_login_name, p.pi_created_by, ''),
       count(*) || ' line(s) billed against this order',
       'PURCHASE_BILL',
       p.pi_id::text,
       p.pi_acc_year::text,
       p.pi_refno
  FROM purchase.pur_invoice_item pii
  JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
  LEFT JOIN purchase.pur_grn_item g2 ON pii.pii_src_doc_type = 'GRN' AND g2.gri_id = pii.pii_src_item_id
  LEFT JOIN public.user_master u ON u.usr_id::text = p.pi_created_by
 WHERE NOT pii.pii_is_deleted
   AND NOT p.pi_is_deleted
   AND ((pii.pii_src_doc_type = 'PURCHASE_ORDER' AND pii.pii_src_doc_id::text = 'ipo_id')
        OR (g2.gri_src_doc_type = 'PURCHASE_ORDER' AND g2.gri_src_doc_id::text = 'ipo_id'))
 GROUP BY p.pi_id, p.pi_acc_year, p.pi_refno, p.pi_status, p.pi_created_on, p.pi_created_by, u.usr_login_name
UNION ALL
SELECT to_char(pl.plg_printed_on AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '6000000',
       to_char(pl.plg_printed_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM'),
       CASE pl.plg_output_mode WHEN 'PREVIEW' THEN 'Print preview' WHEN 'FILE' THEN 'Saved as a file'
            WHEN 'EMAIL' THEN 'Sent by email' WHEN 'REPRINT' THEN 'Reprinted' ELSE 'Printed' END,
       COALESCE(u.usr_login_name, ''),
       concat_ws(' · ', 'copy ' || pl.plg_copy_no, lower(pl.plg_status)),
       NULL,
       NULL,
       NULL,
       NULL
  FROM public.print_log pl
  LEFT JOIN public.user_master u ON u.usr_id = pl.plg_printed_by
 WHERE pl.plg_src_doc_type = 'PURCHASE_ORDER'
   AND pl.plg_src_doc_id::text = 'ipo_id'
UNION ALL
SELECT to_char(h.txh_converted_on AT TIME ZONE 'Asia/Kolkata', 'YYYYMMDDHH24MISSUS') || '1000000',
       to_char(h.txh_converted_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI:SS AM'),
       CASE h.txh_kind WHEN 'AUTOSAVE' THEN 'Brought back after a close' ELSE 'Picked from hold' END,
       COALESCE(u.usr_login_name, ''),
       'held ' || to_char(h.txh_hold_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM'),
       NULL,
       NULL,
       NULL,
       NULL
  FROM public.txn_hold h
  LEFT JOIN public.user_master u ON u.usr_id = h.txh_converted_by
 WHERE h.txh_doc_type = 'PURCHASE_ORDER'
   AND h.txh_converted_doc_id::text = 'ipo_id'
 ORDER BY sort_key$seed$)
    ,(230, 'POPUP - PO RECEIVED AGAINST', 'Purchase Order (menu 23) History > Received against: per PO line, every GRN line and purchase bill line made from it (any status, shown), qty in the PO line''s unit, the bill rate on bill rows. Tokens (compared as text): ipo_id, iacc_year. Hidden: doc_type (GRN / PURCHASE_BILL), doc_id, acc_year.', 'line_no', 'Ascending' , 'Desktop', true , false, 'system', $seed$SELECT poi.poi_line_no AS line_no,
       im.item_name_en AS item_name,
       um.unit_name AS unit_name,
       r.doc_kind AS doc_kind,
       r.refno AS refno,
       r.doc_date AS doc_date,
       r.status AS status,
       round(r.base_qty / NULLIF(poi.poi_to_base_factor, 0), 3) AS qty_in_po_unit,
       r.rate AS bill_rate,
       r.doc_type AS doc_type,
       r.doc_id::text AS doc_id,
       r.acc_year AS acc_year
  FROM purchase.pur_order_item poi
  JOIN inventory.item_master im ON im.item_id = poi.poi_item_id
  JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = poi.poi_uom_id
  JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
  JOIN (SELECT gi.gri_src_item_id AS po_line, 'GRN' AS doc_kind, 'GRN' AS doc_type, g.grn_id AS doc_id,
               g.grn_acc_year::text AS acc_year, g.grn_refno AS refno, g.grn_doc_date AS doc_date, g.grn_status AS status,
               (gi.gri_received_qty + gi.gri_damaged_qty) * gi.gri_to_base_factor AS base_qty, NULL::numeric AS rate
          FROM purchase.pur_grn_item gi
          JOIN purchase.pur_grn g ON g.grn_id = gi.gri_grn_id AND g.grn_acc_year = gi.gri_acc_year
         WHERE gi.gri_src_doc_type = 'PURCHASE_ORDER'
           AND gi.gri_src_doc_id::text = 'ipo_id'
           AND NOT gi.gri_is_deleted
           AND NOT g.grn_is_deleted
        UNION ALL
        SELECT pii.pii_src_item_id, 'Bill', 'PURCHASE_BILL', p.pi_id, p.pi_acc_year::text, p.pi_refno, p.pi_doc_date,
               p.pi_status, pii.pii_billed_qty * pii.pii_to_base_factor, pii.pii_rate
          FROM purchase.pur_invoice_item pii
          JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
         WHERE pii.pii_src_doc_type = 'PURCHASE_ORDER'
           AND pii.pii_src_doc_id::text = 'ipo_id'
           AND NOT pii.pii_is_deleted
           AND NOT p.pi_is_deleted) r ON r.po_line = poi.poi_id
 WHERE poi.poi_po_id::text = 'ipo_id'
   AND poi.poi_acc_year = 'iacc_year'
   AND NOT poi.poi_is_deleted
 ORDER BY poi.poi_line_no, r.doc_date, r.refno$seed$)
    ,(231, 'POPUP - ITEM SUPPLIER RATES', 'Last purchases (F11) top list, Rate by supplier: per supplier, the newest POSTED purchase bill line of the item in this company, its rate, disc %, sch % and landed cost per unit w/o GST, all in the asked unit; bills, lowest rate and qty of the last 365 days; is_cheapest marks the lowest landed. Rates to 6 places (Take copies them; landed to 2, shown only). A scheme billed as an amount or per qty (sch % 0) reads as the % it came to: scheme / (gross - discount) x 100, 4 places. Tokens (send every one; compared as text): icompany_id, iitem_id, iuom_id (the unit the figures are shown in), ibranch_id ('''' = every branch). Hidden: is_cheapest, supplier_id, pi_id, acc_year.', 'landed_cost', 'Ascending' , 'Desktop', true , false, 'system', $seed$WITH asked AS (
  SELECT iuc.iuc_to_base_factor AS f
    FROM inventory.item_unit_conversion iuc
   WHERE iuc.iuc_id::text = 'iuom_id'
), bill_lines AS (
  SELECT pi.pi_supplier_id, s.sup_name, pi.pi_id, pi.pi_acc_year, pi.pi_refno, pi.pi_doc_date, pi.pi_created_on, pii.pii_line_no,
         pii.pii_rate / NULLIF(pii.pii_to_base_factor, 0) AS rate_base,
         pii.pii_landed_cost_wot AS landed_base,
         pii.pii_disc_pct,
         CASE WHEN pii.pii_sch_pct > 0 THEN pii.pii_sch_pct
              WHEN pii.pii_sch_amt > 0 AND pii.pii_gross_amt - pii.pii_disc_amt > 0
                   THEN round(pii.pii_sch_amt / (pii.pii_gross_amt - pii.pii_disc_amt) * 100, 4)
              ELSE pii.pii_sch_pct END AS pii_sch_pct,
         pii.pii_billed_qty * pii.pii_to_base_factor AS qty_base
    FROM purchase.pur_invoice_item pii
    JOIN purchase.pur_invoice pi ON pi.pi_id = pii.pii_pi_id AND pi.pi_acc_year = pii.pii_acc_year
    JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
   WHERE pi.pi_company_id::text = 'icompany_id'
     AND pii.pii_item_id::text = 'iitem_id'
     AND (NULLIF('ibranch_id', '') IS NULL OR pi.pi_branch_id::text = 'ibranch_id')
     AND pi.pi_status = 'POSTED'
     AND NOT pi.pi_is_deleted
     AND NOT pii.pii_is_deleted
     AND pii.pii_billed_qty > 0
), latest AS (
  SELECT DISTINCT ON (b.pi_supplier_id) b.*
    FROM bill_lines b
   ORDER BY b.pi_supplier_id, b.pi_doc_date DESC, b.pi_created_on DESC, b.pii_line_no
), last_12m AS (
  SELECT b.pi_supplier_id, count(DISTINCT b.pi_id) AS bills, min(b.rate_base) AS min_rate_base, sum(b.qty_base) AS qty_base
    FROM bill_lines b
   WHERE b.pi_doc_date >= current_date - 365
   GROUP BY b.pi_supplier_id
)
SELECT l.sup_name AS supplier_name,
       l.pi_doc_date AS last_date,
       l.pi_refno AS last_refno,
       round(l.rate_base * a.f, 6) AS last_rate,
       l.pii_disc_pct AS disc_pct,
       l.pii_sch_pct AS sch_pct,
       round(l.landed_base * a.f, 2) AS landed_cost,
       COALESCE(y.bills, 0) AS bills_12m,
       round(y.min_rate_base * a.f, 6) AS min_rate_12m,
       round(y.qty_base / NULLIF(a.f, 0), 3) AS qty_12m,
       (rank() OVER (ORDER BY l.landed_base) = 1) AS is_cheapest,
       l.pi_supplier_id::text AS supplier_id,
       l.pi_id::text AS pi_id,
       l.pi_acc_year::text AS acc_year
  FROM latest l
 CROSS JOIN asked a
  LEFT JOIN last_12m y ON y.pi_supplier_id = l.pi_supplier_id
 ORDER BY l.landed_base, l.sup_name$seed$)
    ,(199, 'POPUP - ITEM PURCHASE HISTORY', 'Last purchases of one item (COM-04: Purchase Entry 24, PO 23, GRN): its last 50 POSTED bill lines, newest first, with unit, qty, free, rate, disc %, sch %, landed cost per unit of the line (w/o GST, in the line''s unit, as the rate), MRP and GST %. A scheme billed as an amount or per qty (sch % 0) reads as the % it came to: scheme / (gross - discount) x 100, 4 places. Tokens (send every one; '''' = all): icompany_id, iitem_id, isupplier_id, ibranch_id.', 'pi_doc_date'     , 'Descending', 'Desktop', true , false, 'system', $seed$SELECT pi.pi_id, pi.pi_company_id, pi.pi_branch_id, pi.pi_acc_year, pi.pi_doc_date, pi.pi_refno, s.sup_name, pi.pi_supplier_inv_no,
       um.unit_name, pii.pii_billed_qty, pii.pii_free_qty, pii.pii_rate, pii.pii_disc_pct,
       CASE WHEN pii.pii_sch_pct > 0 THEN pii.pii_sch_pct
            WHEN pii.pii_sch_amt > 0 AND pii.pii_gross_amt - pii.pii_disc_amt > 0
                 THEN round(pii.pii_sch_amt / (pii.pii_gross_amt - pii.pii_disc_amt) * 100, 4)
            ELSE pii.pii_sch_pct END AS pii_sch_pct,
       round(pii.pii_landed_cost_wot * pii.pii_to_base_factor, 6) AS pii_landed_cost_wot, pii.pii_mrp, pii.pii_gst_pct, pii.pii_uom_id, pi.pi_supplier_id
  FROM purchase.pur_invoice_item pii
  JOIN purchase.pur_invoice pi ON pi.pi_id = pii.pii_pi_id AND pi.pi_acc_year = pii.pii_acc_year
  JOIN purchase.suppliers s ON s.sup_id = pi.pi_supplier_id
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = pii.pii_uom_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
 WHERE pi.pi_company_id::text = 'icompany_id' AND pii.pii_item_id::text = 'iitem_id'
   AND (NULLIF('isupplier_id', '') IS NULL OR pi.pi_supplier_id::text = 'isupplier_id')
   AND (NULLIF('ibranch_id', '') IS NULL OR pi.pi_branch_id::text = 'ibranch_id')
   AND pi.pi_status = 'POSTED' AND NOT pi.pi_is_deleted AND NOT pii.pii_is_deleted
 ORDER BY pi.pi_doc_date DESC, pi.pi_created_on DESC
 LIMIT 50$seed$)
    ,(232, 'MAIN LIST - PENDING GRN LINES', 'Pending GRNs (menu 310) Lines tab: one row per open line of a POSTED, not deleted GRN of this company and branch: no POSTED purchase bill names the line (a cancelled one does not count; a DRAFT one marks it ON_DRAFT_BILL) and its qty is above 0. qty = received + damaged + free - returned (qty + free, posted returns against the line) + received on posted Shortage Receipts (in the line unit). open_value = gri_value - taxable value of posted returns against the line + value of posted Shortage Receipts on its challan short: the figure the bill post debits GRNI with (purchase-invoice.service.ts grnFacts / grniOpen). status NOT_BILLED, or ON_DRAFT_BILL (draft_bill_refno, draft_bill_id, draft_bill_acc_year). Notes figures: excess_held_qty (gri_excess_qty when Hold for bill), short_open_qty (challan short still open), damaged_qty. SUPPLIER NOT KNOWN first (is_unknown_supplier), then GRN date, GRN no, line (row_rank). THIS grid holds the master text of the WITH grn_lines / grn_open base; 233 and 234 carry it unchanged. Tokens (send every one, compared as text): icompany_id, ibranch_id, igodown_id (blank = all godowns), ifrom_date, ito_date (YYYY-MM-DD on grn_doc_date, blank = no bound), iunknown_supplier_id (the company setting purchase.grn_unknown_supplier_id, blank = none). Hidden: the ids, years, line, flags, row_rank.', 'row_rank', 'Ascending', 'Desktop', true , false, 'system', $seed$WITH grn_lines AS (
  SELECT g.grn_id, g.grn_acc_year, g.grn_refno, g.grn_doc_date, g.grn_supplier_id, g.grn_godown_id,
         g.grn_vehicle_no, g.grn_area_id, g.grn_challan_no,
         gri.gri_id, gri.gri_acc_year, gri.gri_line_no, gri.gri_item_id, gri.gri_uom_id, gri.gri_to_base_factor,
         gri.gri_received_qty, gri.gri_damaged_qty, gri.gri_free_qty, gri.gri_excess_qty, gri.gri_excess_action,
         gri.gri_provisional_rate, gri.gri_value, gri.gri_src_doc_type, gri.gri_src_doc_id, gri.gri_src_doc_year,
         COALESCE(ret.qty, 0) AS returned_qty,
         COALESCE(ret.free, 0) AS returned_free,
         COALESCE(ret.value, 0) AS returned_value,
         sh.psh_id AS short_id,
         sh.psh_qty_base AS short_qty_base,
         COALESCE(sh.rcv_base, 0) AS short_rcv_base,
         COALESCE(sh.rcv_value, 0) AS short_rcv_value,
         COALESCE(sh.closed_base, 0) AS short_closed_base,
         dr.pi_id AS draft_bill_id,
         dr.pi_acc_year AS draft_bill_acc_year,
         dr.pi_refno AS draft_bill_refno
    FROM purchase.pur_grn g
    JOIN purchase.pur_grn_item gri ON gri.gri_grn_id = g.grn_id AND gri.gri_acc_year = g.grn_acc_year
    LEFT JOIN LATERAL (
      SELECT SUM(ri.pri_qty) AS qty, SUM(ri.pri_free_qty) AS free, SUM(ri.pri_taxable_amt) AS value
        FROM purchase.pur_return_item ri
        JOIN purchase.pur_return pr ON pr.pr_id = ri.pri_pr_id AND pr.pr_acc_year = ri.pri_acc_year
       WHERE ri.pri_src_doc_type = 'GRN' AND ri.pri_src_item_id = gri.gri_id AND NOT ri.pri_is_deleted
         AND pr.pr_status = 'POSTED' AND NOT pr.pr_is_deleted) ret ON true
    LEFT JOIN LATERAL (
      SELECT s.psh_id, s.psh_qty_base,
             (SELECT SUM(i.psri_qty * i.psri_to_base_factor) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_base,
             (SELECT SUM(i.psri_value) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_value,
             (SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted) AS closed_base
        FROM purchase.pur_shortage s
       WHERE s.psh_src_doc_type = 'GRN' AND s.psh_src_item_id = gri.gri_id AND s.psh_src_doc_year = gri.gri_acc_year
         AND s.psh_reason = 'SHORT_CHALLAN' AND s.psh_bill_item_id IS NULL AND NOT s.psh_is_deleted
       LIMIT 1) sh ON true
    LEFT JOIN LATERAL (
      SELECT p.pi_id, p.pi_acc_year, p.pi_refno
        FROM purchase.pur_invoice_item x
        JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
       WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
         AND NOT p.pi_is_deleted AND p.pi_status = 'DRAFT'
       ORDER BY p.pi_created_on, p.pi_id
       LIMIT 1) dr ON true
   WHERE g.grn_company_id::text = 'icompany_id'
     AND g.grn_branch_id::text = 'ibranch_id'
     AND g.grn_status = 'POSTED'
     AND NOT g.grn_is_deleted
     AND NOT gri.gri_is_deleted
     AND (NULLIF('igodown_id', '') IS NULL OR g.grn_godown_id::text = 'igodown_id')
     AND (NULLIF('ifrom_date', '') IS NULL OR g.grn_doc_date::text >= 'ifrom_date')
     AND (NULLIF('ito_date', '') IS NULL OR g.grn_doc_date::text <= 'ito_date')
     AND NOT EXISTS (SELECT 1 FROM purchase.pur_invoice_item x
                       JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
                      WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
                        AND NOT p.pi_is_deleted AND p.pi_status = 'POSTED')
), grn_open AS (
  SELECT l.*,
         (l.grn_supplier_id::text = 'iunknown_supplier_id') AS is_unknown_supplier,
         round(l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
               + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) AS open_qty,
         l.gri_value - l.returned_value + l.short_rcv_value AS open_value,
         CASE WHEN l.short_id IS NULL THEN 0
              ELSE round(GREATEST(0, l.short_qty_base - l.short_rcv_base - l.short_closed_base)
                         / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) END AS short_open_qty,
         CASE WHEN l.gri_excess_action = 'HOLD_FOR_BILL' THEN l.gri_excess_qty ELSE 0 END AS excess_held_qty
    FROM grn_lines l
   WHERE l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
         + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1) > 0
)
SELECT o.grn_id::text AS grn_id,
       o.grn_acc_year::text AS grn_acc_year,
       o.gri_id::text AS gri_id,
       o.gri_acc_year::text AS gri_acc_year,
       o.gri_line_no AS gri_line_no,
       o.grn_refno AS grn_refno,
       o.grn_doc_date AS grn_doc_date,
       (current_date - o.grn_doc_date) AS days,
       o.grn_supplier_id::text AS supplier_id,
       COALESCE(s.sup_name, '') AS supplier_name,
       o.is_unknown_supplier AS is_unknown_supplier,
       COALESCE(o.grn_vehicle_no, '') AS vehicle_no,
       COALESCE(ar.arm_name, '') AS area_name,
       o.gri_item_id::text AS item_id,
       im.item_name_en AS item_name,
       o.gri_uom_id::text AS uom_id,
       COALESCE(um.unit_name, '') AS unit_name,
       o.open_qty AS qty,
       o.gri_provisional_rate AS provisional_rate,
       o.open_value AS open_value,
       CASE WHEN o.draft_bill_id IS NULL THEN 'NOT_BILLED' ELSE 'ON_DRAFT_BILL' END AS status,
       COALESCE(o.draft_bill_refno, '') AS draft_bill_refno,
       o.draft_bill_id::text AS draft_bill_id,
       o.draft_bill_acc_year::text AS draft_bill_acc_year,
       COALESCE(o.grn_challan_no, '') AS challan_no,
       COALESCE(po.po_refno, '') AS po_refno,
       o.excess_held_qty AS excess_held_qty,
       o.short_open_qty AS short_open_qty,
       o.gri_damaged_qty AS damaged_qty,
       o.grn_godown_id::text AS godown_id,
       row_number() OVER (ORDER BY o.is_unknown_supplier DESC, o.grn_doc_date, o.grn_refno, o.gri_line_no, o.gri_id)::integer AS row_rank
  FROM grn_open o
  LEFT JOIN purchase.suppliers s ON s.sup_id = o.grn_supplier_id
  JOIN inventory.item_master im ON im.item_id = o.gri_item_id
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = o.gri_uom_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
  LEFT JOIN sales.area_master ar ON ar.arm_id = o.grn_area_id
  LEFT JOIN purchase.pur_order po ON o.gri_src_doc_type = 'PURCHASE_ORDER' AND po.po_id = o.gri_src_doc_id AND po.po_acc_year = o.gri_src_doc_year
 ORDER BY row_rank$seed$)
    ,(233, 'PENDING GRNS - SUPPLIERS', 'Pending GRNs (menu 310) Suppliers panel: the open GRN lines of grid 232 (the same WITH grn_lines / grn_open base, copied unchanged from 232, the master) grouped per supplier: GRNs, lines, open value, oldest GRN date. SUPPLIER NOT KNOWN first, then by value (row_rank). Tokens as grid 232 (send every one, compared as text): icompany_id, ibranch_id, igodown_id, ifrom_date, ito_date, iunknown_supplier_id. Hidden: supplier_id, is_unknown_supplier, row_rank.', 'row_rank', 'Ascending', 'Desktop', true , false, 'system', $seed$WITH grn_lines AS (
  SELECT g.grn_id, g.grn_acc_year, g.grn_refno, g.grn_doc_date, g.grn_supplier_id, g.grn_godown_id,
         g.grn_vehicle_no, g.grn_area_id, g.grn_challan_no,
         gri.gri_id, gri.gri_acc_year, gri.gri_line_no, gri.gri_item_id, gri.gri_uom_id, gri.gri_to_base_factor,
         gri.gri_received_qty, gri.gri_damaged_qty, gri.gri_free_qty, gri.gri_excess_qty, gri.gri_excess_action,
         gri.gri_provisional_rate, gri.gri_value, gri.gri_src_doc_type, gri.gri_src_doc_id, gri.gri_src_doc_year,
         COALESCE(ret.qty, 0) AS returned_qty,
         COALESCE(ret.free, 0) AS returned_free,
         COALESCE(ret.value, 0) AS returned_value,
         sh.psh_id AS short_id,
         sh.psh_qty_base AS short_qty_base,
         COALESCE(sh.rcv_base, 0) AS short_rcv_base,
         COALESCE(sh.rcv_value, 0) AS short_rcv_value,
         COALESCE(sh.closed_base, 0) AS short_closed_base,
         dr.pi_id AS draft_bill_id,
         dr.pi_acc_year AS draft_bill_acc_year,
         dr.pi_refno AS draft_bill_refno
    FROM purchase.pur_grn g
    JOIN purchase.pur_grn_item gri ON gri.gri_grn_id = g.grn_id AND gri.gri_acc_year = g.grn_acc_year
    LEFT JOIN LATERAL (
      SELECT SUM(ri.pri_qty) AS qty, SUM(ri.pri_free_qty) AS free, SUM(ri.pri_taxable_amt) AS value
        FROM purchase.pur_return_item ri
        JOIN purchase.pur_return pr ON pr.pr_id = ri.pri_pr_id AND pr.pr_acc_year = ri.pri_acc_year
       WHERE ri.pri_src_doc_type = 'GRN' AND ri.pri_src_item_id = gri.gri_id AND NOT ri.pri_is_deleted
         AND pr.pr_status = 'POSTED' AND NOT pr.pr_is_deleted) ret ON true
    LEFT JOIN LATERAL (
      SELECT s.psh_id, s.psh_qty_base,
             (SELECT SUM(i.psri_qty * i.psri_to_base_factor) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_base,
             (SELECT SUM(i.psri_value) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_value,
             (SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted) AS closed_base
        FROM purchase.pur_shortage s
       WHERE s.psh_src_doc_type = 'GRN' AND s.psh_src_item_id = gri.gri_id AND s.psh_src_doc_year = gri.gri_acc_year
         AND s.psh_reason = 'SHORT_CHALLAN' AND s.psh_bill_item_id IS NULL AND NOT s.psh_is_deleted
       LIMIT 1) sh ON true
    LEFT JOIN LATERAL (
      SELECT p.pi_id, p.pi_acc_year, p.pi_refno
        FROM purchase.pur_invoice_item x
        JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
       WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
         AND NOT p.pi_is_deleted AND p.pi_status = 'DRAFT'
       ORDER BY p.pi_created_on, p.pi_id
       LIMIT 1) dr ON true
   WHERE g.grn_company_id::text = 'icompany_id'
     AND g.grn_branch_id::text = 'ibranch_id'
     AND g.grn_status = 'POSTED'
     AND NOT g.grn_is_deleted
     AND NOT gri.gri_is_deleted
     AND (NULLIF('igodown_id', '') IS NULL OR g.grn_godown_id::text = 'igodown_id')
     AND (NULLIF('ifrom_date', '') IS NULL OR g.grn_doc_date::text >= 'ifrom_date')
     AND (NULLIF('ito_date', '') IS NULL OR g.grn_doc_date::text <= 'ito_date')
     AND NOT EXISTS (SELECT 1 FROM purchase.pur_invoice_item x
                       JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
                      WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
                        AND NOT p.pi_is_deleted AND p.pi_status = 'POSTED')
), grn_open AS (
  SELECT l.*,
         (l.grn_supplier_id::text = 'iunknown_supplier_id') AS is_unknown_supplier,
         round(l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
               + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) AS open_qty,
         l.gri_value - l.returned_value + l.short_rcv_value AS open_value,
         CASE WHEN l.short_id IS NULL THEN 0
              ELSE round(GREATEST(0, l.short_qty_base - l.short_rcv_base - l.short_closed_base)
                         / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) END AS short_open_qty,
         CASE WHEN l.gri_excess_action = 'HOLD_FOR_BILL' THEN l.gri_excess_qty ELSE 0 END AS excess_held_qty
    FROM grn_lines l
   WHERE l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
         + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1) > 0
)
SELECT o.grn_supplier_id::text AS supplier_id,
       COALESCE(s.sup_name, '') AS supplier_name,
       o.is_unknown_supplier AS is_unknown_supplier,
       count(DISTINCT o.grn_id)::integer AS grns,
       count(*)::integer AS lines,
       sum(o.open_value) AS open_value,
       min(o.grn_doc_date) AS oldest_date,
       row_number() OVER (ORDER BY o.is_unknown_supplier DESC, sum(o.open_value) DESC, COALESCE(s.sup_name, ''), o.grn_supplier_id)::integer AS row_rank
  FROM grn_open o
  LEFT JOIN purchase.suppliers s ON s.sup_id = o.grn_supplier_id
 GROUP BY o.grn_supplier_id, s.sup_name, o.is_unknown_supplier
 ORDER BY row_rank$seed$)
    ,(234, 'PENDING GRNS - ITEM-WISE', 'Pending GRNs (menu 310) Item-wise tab: the open GRN lines of grid 232 (the same WITH grn_lines / grn_open base, copied unchanged from 232, the master) grouped per item x unit x supplier (SUPPLIER NOT KNOWN is its own supplier): GRN lines, qty in that unit, open value, oldest GRN date and its days. By item, then oldest GRN first, then supplier (row_rank). Tokens as grid 232 (send every one, compared as text): icompany_id, ibranch_id, igodown_id, ifrom_date, ito_date, iunknown_supplier_id. Hidden: item_id, uom_id, supplier_id, is_unknown_supplier, row_rank.', 'row_rank', 'Ascending', 'Desktop', true , false, 'system', $seed$WITH grn_lines AS (
  SELECT g.grn_id, g.grn_acc_year, g.grn_refno, g.grn_doc_date, g.grn_supplier_id, g.grn_godown_id,
         g.grn_vehicle_no, g.grn_area_id, g.grn_challan_no,
         gri.gri_id, gri.gri_acc_year, gri.gri_line_no, gri.gri_item_id, gri.gri_uom_id, gri.gri_to_base_factor,
         gri.gri_received_qty, gri.gri_damaged_qty, gri.gri_free_qty, gri.gri_excess_qty, gri.gri_excess_action,
         gri.gri_provisional_rate, gri.gri_value, gri.gri_src_doc_type, gri.gri_src_doc_id, gri.gri_src_doc_year,
         COALESCE(ret.qty, 0) AS returned_qty,
         COALESCE(ret.free, 0) AS returned_free,
         COALESCE(ret.value, 0) AS returned_value,
         sh.psh_id AS short_id,
         sh.psh_qty_base AS short_qty_base,
         COALESCE(sh.rcv_base, 0) AS short_rcv_base,
         COALESCE(sh.rcv_value, 0) AS short_rcv_value,
         COALESCE(sh.closed_base, 0) AS short_closed_base,
         dr.pi_id AS draft_bill_id,
         dr.pi_acc_year AS draft_bill_acc_year,
         dr.pi_refno AS draft_bill_refno
    FROM purchase.pur_grn g
    JOIN purchase.pur_grn_item gri ON gri.gri_grn_id = g.grn_id AND gri.gri_acc_year = g.grn_acc_year
    LEFT JOIN LATERAL (
      SELECT SUM(ri.pri_qty) AS qty, SUM(ri.pri_free_qty) AS free, SUM(ri.pri_taxable_amt) AS value
        FROM purchase.pur_return_item ri
        JOIN purchase.pur_return pr ON pr.pr_id = ri.pri_pr_id AND pr.pr_acc_year = ri.pri_acc_year
       WHERE ri.pri_src_doc_type = 'GRN' AND ri.pri_src_item_id = gri.gri_id AND NOT ri.pri_is_deleted
         AND pr.pr_status = 'POSTED' AND NOT pr.pr_is_deleted) ret ON true
    LEFT JOIN LATERAL (
      SELECT s.psh_id, s.psh_qty_base,
             (SELECT SUM(i.psri_qty * i.psri_to_base_factor) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_base,
             (SELECT SUM(i.psri_value) FROM purchase.pur_shortage_receipt_item i
                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_value,
             (SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted) AS closed_base
        FROM purchase.pur_shortage s
       WHERE s.psh_src_doc_type = 'GRN' AND s.psh_src_item_id = gri.gri_id AND s.psh_src_doc_year = gri.gri_acc_year
         AND s.psh_reason = 'SHORT_CHALLAN' AND s.psh_bill_item_id IS NULL AND NOT s.psh_is_deleted
       LIMIT 1) sh ON true
    LEFT JOIN LATERAL (
      SELECT p.pi_id, p.pi_acc_year, p.pi_refno
        FROM purchase.pur_invoice_item x
        JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
       WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
         AND NOT p.pi_is_deleted AND p.pi_status = 'DRAFT'
       ORDER BY p.pi_created_on, p.pi_id
       LIMIT 1) dr ON true
   WHERE g.grn_company_id::text = 'icompany_id'
     AND g.grn_branch_id::text = 'ibranch_id'
     AND g.grn_status = 'POSTED'
     AND NOT g.grn_is_deleted
     AND NOT gri.gri_is_deleted
     AND (NULLIF('igodown_id', '') IS NULL OR g.grn_godown_id::text = 'igodown_id')
     AND (NULLIF('ifrom_date', '') IS NULL OR g.grn_doc_date::text >= 'ifrom_date')
     AND (NULLIF('ito_date', '') IS NULL OR g.grn_doc_date::text <= 'ito_date')
     AND NOT EXISTS (SELECT 1 FROM purchase.pur_invoice_item x
                       JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
                      WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
                        AND NOT p.pi_is_deleted AND p.pi_status = 'POSTED')
), grn_open AS (
  SELECT l.*,
         (l.grn_supplier_id::text = 'iunknown_supplier_id') AS is_unknown_supplier,
         round(l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
               + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) AS open_qty,
         l.gri_value - l.returned_value + l.short_rcv_value AS open_value,
         CASE WHEN l.short_id IS NULL THEN 0
              ELSE round(GREATEST(0, l.short_qty_base - l.short_rcv_base - l.short_closed_base)
                         / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1), 6) END AS short_open_qty,
         CASE WHEN l.gri_excess_action = 'HOLD_FOR_BILL' THEN l.gri_excess_qty ELSE 0 END AS excess_held_qty
    FROM grn_lines l
   WHERE l.gri_received_qty + l.gri_damaged_qty + l.gri_free_qty - l.returned_qty - l.returned_free
         + l.short_rcv_base / COALESCE(NULLIF(l.gri_to_base_factor, 0), 1) > 0
)
SELECT o.gri_item_id::text AS item_id,
       im.item_name_en AS item_name,
       o.gri_uom_id::text AS uom_id,
       COALESCE(um.unit_name, '') AS unit_name,
       o.grn_supplier_id::text AS supplier_id,
       COALESCE(s.sup_name, '') AS supplier_name,
       o.is_unknown_supplier AS is_unknown_supplier,
       count(*)::integer AS lines,
       sum(o.open_qty) AS qty,
       sum(o.open_value) AS open_value,
       min(o.grn_doc_date) AS oldest_date,
       (current_date - min(o.grn_doc_date)) AS days,
       row_number() OVER (ORDER BY im.item_name_en, min(o.grn_doc_date), COALESCE(s.sup_name, ''), o.gri_item_id, o.gri_uom_id, o.grn_supplier_id)::integer AS row_rank
  FROM grn_open o
  JOIN inventory.item_master im ON im.item_id = o.gri_item_id
  LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = o.gri_uom_id
  LEFT JOIN inventory.item_unit_master um ON um.unit_id = iuc.iuc_unit_id
  LEFT JOIN purchase.suppliers s ON s.sup_id = o.grn_supplier_id
 GROUP BY o.gri_item_id, im.item_name_en, o.gri_uom_id, um.unit_name, o.grn_supplier_id, s.sup_name, o.is_unknown_supplier
 ORDER BY row_rank$seed$)
    ,(235, 'MAIN LIST - BUG LOG', 'Bug Log (menu 311, plan-bug-capture-2026-12-03): audit.bug_log rows of the company (and rows with no company), open first, newest last-seen first (row_rank). Tokens (send every one, compared as text): icompany_id, ibranch_id ('''' = all; a branch also lists rows with no branch), ifrom_date / ito_date (''YYYY-MM-DD'' IST days, '''' = no bound; a row is listed when it was seen inside the range), ikind ('''' = all, ERROR / CHECK / CHECK_BROKEN), istatus ('''' = all, OPEN, CLOSED), isearch (code, message, document no, route, user). Times are IST 12-hour text. Hidden: last seen, severity, status, closed on / by / note, doc_type, doc_id, doc_acc_year, doc_no, route, menu_id, app_version, source, branch_id, user_id, bl_id, row_rank.', 'row_rank', 'Ascending', 'Desktop', true , false, 'system', $seed$WITH bl AS (
  SELECT b.*
    FROM audit.bug_log b
   WHERE (b.bl_company_id IS NULL OR b.bl_company_id::text = 'icompany_id')
     AND ('ibranch_id' = '' OR b.bl_branch_id IS NULL OR b.bl_branch_id::text = 'ibranch_id')
     AND ('ifrom_date' = '' OR to_char(b.bl_last_seen_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') >= 'ifrom_date')
     AND ('ito_date' = '' OR to_char(b.bl_first_seen_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') <= 'ito_date')
     AND ('ikind' = '' OR b.bl_kind = 'ikind')
     AND ('istatus' = ''
          OR ('istatus' = 'OPEN' AND b.bl_closed_on IS NULL)
          OR ('istatus' = 'CLOSED' AND b.bl_closed_on IS NOT NULL))
)
SELECT b.bl_id::text AS bl_id,
       row_number() OVER (ORDER BY (b.bl_closed_on IS NULL) DESC, b.bl_last_seen_on DESC, b.bl_id) AS row_rank,
       to_char(b.bl_first_seen_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS found_on,
       b.bl_kind AS kind,
       b.bl_code AS code,
       CASE WHEN COALESCE(b.bl_doc_no, '') <> ''
            THEN concat_ws(' ',
                           replace(replace(initcap(lower(replace(COALESCE(b.bl_doc_type, ''), '_', ' '))), 'Grn', 'GRN'), 'Dc ', 'DC '),
                           b.bl_doc_no)
            ELSE COALESCE(b.bl_route, '') END AS doc_text,
       b.bl_message AS message,
       COALESCE(br.br_name, '') AS branch_name,
       COALESCE(u.usr_login_name, '') AS user_name,
       b.bl_times_seen AS times_seen,
       to_char(b.bl_last_seen_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM') AS last_seen_on,
       b.bl_severity AS severity,
       CASE WHEN b.bl_closed_on IS NULL THEN 'Open' ELSE 'Fixed' END AS status_text,
       COALESCE(to_char(b.bl_closed_on AT TIME ZONE 'Asia/Kolkata', 'DD-MM-YYYY HH12:MI AM'), '') AS closed_on,
       COALESCE(cu.usr_login_name, '') AS closed_by_name,
       COALESCE(b.bl_close_note, '') AS close_note,
       COALESCE(b.bl_doc_type, '') AS doc_type,
       COALESCE(b.bl_doc_id, '') AS doc_id,
       COALESCE(b.bl_doc_acc_year, '') AS doc_acc_year,
       COALESCE(b.bl_doc_no, '') AS doc_no,
       COALESCE(b.bl_route, '') AS route,
       b.bl_menu_id AS menu_id,
       COALESCE(b.bl_app_version, '') AS app_version,
       b.bl_source AS source,
       COALESCE(b.bl_branch_id::text, '') AS branch_id,
       COALESCE(b.bl_user_id::text, '') AS user_id
  FROM bl b
  LEFT JOIN public.branch_master br ON br.br_id = b.bl_branch_id
  LEFT JOIN public.user_master u ON u.usr_id = b.bl_user_id
  LEFT JOIN public.user_master cu ON cu.usr_id = b.bl_closed_by
 WHERE ('isearch' = ''
        OR concat_ws(' ', b.bl_code, b.bl_message, b.bl_doc_no, b.bl_route, u.usr_login_name) ILIKE '%' || 'isearch' || '%')
 ORDER BY row_rank$seed$)
    ,(236, 'AI ASK - RECENT QUESTIONS', 'Ask NexERP (menu 315, plan-ask-nexerp-2026-12-13 3.5): the login''s own questions and follow-ups (audit.ai_ask_log kinds ASK, FOLLOW_UP) in this company, newest first. Run by GET /ai-report/asks. Tokens (send both, compared as text): icompany_id, iuser_id (the login, set by the server). Search: question. asked_on_text is IST 12-hour text; asked_on is the IST sort key. Hidden: ask_id, asked_on, kind, state.', 'asked_on', 'Descending', 'Desktop', true , false, 'system', $seed$SELECT l.ail_id::text AS ask_id,
       l.ail_question AS question,
       l.ail_kind AS kind,
       l.ail_state AS state,
       COALESCE(l.ail_outcome, '') AS outcome,
       l.ail_row_count AS row_count,
       to_char(l.ail_asked_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS asked_on,
       to_char(l.ail_asked_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM') AS asked_on_text
  FROM audit.ai_ask_log l
 WHERE l.ail_company_id::text = 'icompany_id'
   AND l.ail_user_id::text = 'iuser_id'
   AND l.ail_kind IN ('ASK', 'FOLLOW_UP')
 ORDER BY l.ail_asked_on DESC, l.ail_id DESC$seed$)
    ,(237, 'AI ASK - SAVED REPORTS', 'Ask NexERP (menu 315, plan-ask-nexerp-2026-12-13 3.5): the company''s saved reports (public.ai_saved_report, not deleted), by name. Run by GET /ai-report/reports. Token (compared as text): icompany_id. Search: name. Saved by = the user''s display name, else the login name. saved_on_text is IST 12-hour text; saved_on is the IST sort key. Hidden: report_id, title, question, saved_on.', 'name', 'Ascending', 'Desktop', true , false, 'system', $seed$SELECT r.asr_id::text AS report_id,
       r.asr_name AS name,
       r.asr_title AS title,
       r.asr_question AS question,
       COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name, '') AS saved_by,
       to_char(r.asr_created_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS saved_on,
       to_char(r.asr_created_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM') AS saved_on_text
  FROM public.ai_saved_report r
  LEFT JOIN public.user_master u ON u.usr_id = r.asr_created_by
 WHERE r.asr_company_id::text = 'icompany_id'
   AND r.asr_is_deleted = false
 ORDER BY lower(r.asr_name), r.asr_created_on$seed$)
    ,(238, 'PRICE LIST - SENT', 'Price List (menu 317, plan-price-list-2026-12-14 4.2), the Sent tab: inventory.price_list_sent rows of the company, newest first. Run by GET /price-list/sent. Tokens (always sent, '''' = no bound, compared as text): icompany_id, ibranch_id, ifrom_date, ito_date (YYYY-MM-DD on the IST send date), icustomer_id, iway (CHAT / BUSINESS). Search: customer, number. sent_on_text is IST 12-hour text; sent_on is the IST sort key. their_list = levels · units · paper. Hidden: sent_id, sent_on, way_code.', 'sent_on', 'Descending', 'Desktop', true , false, 'system', $seed$SELECT s.pls_id::text AS sent_id,
       to_char(s.pls_sent_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS sent_on,
       to_char(s.pls_sent_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM') AS sent_on_text,
       COALESCE(c.cus_name, l.led_name, '') AS customer,
       s.pls_number AS number,
       CASE s.pls_way WHEN 'CHAT' THEN 'Chat on this PC' WHEN 'BUSINESS' THEN 'WhatsApp Business' ELSE s.pls_way END AS way,
       s.pls_way AS way_code,
       to_char(s.pls_as_on, 'DD/MM/YYYY') AS as_on_text,
       concat_ws(' · ',
                 NULLIF(btrim(s.pls_levels), ''),
                 CASE s.pls_units WHEN 'TWO' THEN 'Two units' WHEN 'EVERY' THEN 'Every unit'
                                  WHEN 'FIRST' THEN 'First unit' WHEN 'BASE' THEN 'Base unit' END,
                 CASE s.pls_paper WHEN 'STANDARD' THEN 'Standard' WHEN 'COMPACT' THEN 'Compact' END) AS their_list,
       s.pls_row_count AS row_count,
       s.pls_page_count AS page_count,
       CASE s.pls_way WHEN 'CHAT' THEN 'CHAT OPENED' ELSE 'SENT' END AS status,
       COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name, '') AS sent_by,
       COALESCE(s.pls_template_name, '') AS template_name
  FROM inventory.price_list_sent s
  LEFT JOIN sales.customers c ON c.cus_id = s.pls_customer_id
  LEFT JOIN accounts.acc_ledger_master l ON l.led_id = s.pls_customer_id
  LEFT JOIN public.user_master u ON u.usr_id = s.pls_user_id
 WHERE s.pls_company_id::text = 'icompany_id'
   AND ('ibranch_id' = '' OR s.pls_branch_id::text = 'ibranch_id')
   AND ('ifrom_date' = '' OR to_char(s.pls_sent_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') >= 'ifrom_date')
   AND ('ito_date' = '' OR to_char(s.pls_sent_on AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') <= 'ito_date')
   AND ('icustomer_id' = '' OR s.pls_customer_id::text = 'icustomer_id')
   AND ('iway' = '' OR s.pls_way = 'iway')
 ORDER BY s.pls_sent_on DESC, s.pls_id DESC$seed$)
    ,(239, 'PRICE LIST - TEMPLATES', 'Price List (menu 317, plan-price-list-2026-12-14 4.2), the Template list (T1): the company''s live inventory.price_list_template rows by name. Run by GET /price-list/templates. Token (compared as text): icompany_id. Search: name. summary = customer · Stock · units · paper · filters, read from plt_choices (customerId, stock, units, paper, groupIds, brandIds, categoryIds). opens_with is true only on the newest flagged template (decision 12). saved_by / saved_on_text = the last save (modified, else created), IST 12-hour text. Hidden: template_id, modified_on (the same instant as UTC ISO text to the millisecond, as JavaScript toISOString).', 'name', 'Ascending', 'Desktop', true , false, 'system', $seed$SELECT t.plt_id::text AS template_id,
       t.plt_name AS name,
       concat_ws(' · ',
                 c.cus_name,
                 CASE WHEN t.plt_choices ->> 'stock' = 'true' THEN 'Stock' END,
                 CASE t.plt_choices ->> 'units' WHEN 'TWO' THEN 'Two units' WHEN 'EVERY' THEN 'Every unit'
                                                WHEN 'FIRST' THEN 'First unit' WHEN 'BASE' THEN 'Base unit' END,
                 CASE t.plt_choices ->> 'paper' WHEN 'STANDARD' THEN 'Standard' WHEN 'COMPACT' THEN 'Compact' END,
                 NULLIF(concat_ws(', ',
                                  CASE k.n_groups WHEN 0 THEN NULL WHEN 1 THEN '1 group' ELSE k.n_groups || ' groups' END,
                                  CASE k.n_brands WHEN 0 THEN NULL WHEN 1 THEN '1 brand' ELSE k.n_brands || ' brands' END,
                                  CASE k.n_categories WHEN 0 THEN NULL WHEN 1 THEN '1 category' ELSE k.n_categories || ' categories' END),
                        '')) AS summary,
       COALESCE(NULLIF(btrim(u.usr_display_name), ''), u.usr_login_name, '') AS saved_by,
       to_char(COALESCE(t.plt_modified_on, t.plt_created_on) AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM') AS saved_on_text,
       (t.plt_opens_with
        AND NOT EXISTS (SELECT 1
                          FROM inventory.price_list_template o
                         WHERE o.plt_company_id = t.plt_company_id
                           AND o.plt_opens_with
                           AND o.plt_is_deleted = false
                           AND (COALESCE(o.plt_modified_on, o.plt_created_on), o.plt_id)
                               > (COALESCE(t.plt_modified_on, t.plt_created_on), t.plt_id))) AS opens_with,
       to_char(COALESCE(t.plt_modified_on, t.plt_created_on) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS modified_on
  FROM inventory.price_list_template t
  CROSS JOIN LATERAL (SELECT CASE WHEN jsonb_typeof(t.plt_choices -> 'groupIds') = 'array'
                                  THEN jsonb_array_length(t.plt_choices -> 'groupIds') ELSE 0 END AS n_groups,
                             CASE WHEN jsonb_typeof(t.plt_choices -> 'brandIds') = 'array'
                                  THEN jsonb_array_length(t.plt_choices -> 'brandIds') ELSE 0 END AS n_brands,
                             CASE WHEN jsonb_typeof(t.plt_choices -> 'categoryIds') = 'array'
                                  THEN jsonb_array_length(t.plt_choices -> 'categoryIds') ELSE 0 END AS n_categories) k
  LEFT JOIN sales.customers c ON c.cus_id::text = t.plt_choices ->> 'customerId'
  LEFT JOIN public.user_master u ON u.usr_id = COALESCE(t.plt_modified_by, t.plt_created_by)
 WHERE t.plt_company_id::text = 'icompany_id'
   AND t.plt_is_deleted = false
 ORDER BY lower(t.plt_name), t.plt_created_on, t.plt_id$seed$)
    ,(240, 'PRICE LIST - WHATSAPP RECIPIENTS', 'Price List (menu 317, plan-price-list-2026-12-14 4.2), the WhatsApp popup''s "+ Customers of a group / area" (F3) and the rows it adds: the company''s customers (sales.customers active, not deleted, company NULL or the company) with their WhatsApp facts from the ledger (one partyId). Run by GET /price-list/send/customers. Tokens (always sent, '''' = any, compared as text): icompany_id, icustomer_id, igroup_id, iarea_id. Search: name, area, number. number = led_whatsapp_no, else led_phone1, else led_phone2; number_from = WHATSAPP / PHONE1 / PHONE2 / '''' (the WhatsApp module''s WaPhoneSource); lang = led_wa_lang, '''' = the company default (whatsapp.default_language); stopped_on_text = led_wa_all_off_on (STOP); last_sent_text = the customer''s newest Sent row in this company (decision 8), IST 12-hour text. Hidden: customer_id, number_from, lang, level_id, allow_promotion.', 'name', 'Ascending', 'Desktop', true , false, 'system', $seed$SELECT c.cus_id::text AS customer_id,
       c.cus_name AS name,
       COALESCE(a.arm_name, '') AS area,
       COALESCE(g.cgr_name, '') AS group_name,
       COALESCE(NULLIF(btrim(l.led_whatsapp_no), ''), NULLIF(btrim(l.led_phone1), ''),
                NULLIF(btrim(l.led_phone2), ''), '') AS number,
       CASE WHEN NULLIF(btrim(l.led_whatsapp_no), '') IS NOT NULL THEN 'WHATSAPP'
            WHEN NULLIF(btrim(l.led_phone1), '') IS NOT NULL THEN 'PHONE1'
            WHEN NULLIF(btrim(l.led_phone2), '') IS NOT NULL THEN 'PHONE2'
            ELSE '' END AS number_from,
       COALESCE(l.led_wa_lang, '') AS lang,
       COALESCE(to_char(l.led_wa_all_off_on AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM'), '') AS stopped_on_text,
       c.cus_price_level_id AS level_id,
       COALESCE(NULLIF(btrim(f.price_lvl_name), ''), p.ipl_name, '') AS level_name,
       c.cus_allow_promotion AS allow_promotion,
       COALESCE((SELECT to_char(max(x.pls_sent_on) AT TIME ZONE 'Asia/Kolkata', 'DD/MM/YYYY HH12:MI AM')
                   FROM inventory.price_list_sent x
                  WHERE x.pls_customer_id = c.cus_id
                    AND x.pls_company_id::text = 'icompany_id'), '') AS last_sent_text
  FROM sales.customers c
  JOIN accounts.acc_ledger_master l ON l.led_id = c.cus_id
  LEFT JOIN sales.area_master a ON a.arm_id = c.cus_area_id
  LEFT JOIN sales.cust_groups g ON g.cgr_id = c.cus_group_id
  LEFT JOIN inventory.item_price_levels p ON p.ipl_id = c.cus_price_level_id
  LEFT JOIN fixed.price_levels f ON f.price_lvl_id = c.cus_price_level_id
 WHERE c.cus_is_active = true
   AND c.cus_is_deleted = false
   AND (c.cus_company_id IS NULL OR c.cus_company_id::text = 'icompany_id')
   AND ('icustomer_id' = '' OR c.cus_id::text = 'icustomer_id')
   AND ('igroup_id' = '' OR c.cus_group_id::text = 'igroup_id')
   AND ('iarea_id' = '' OR c.cus_area_id::text = 'iarea_id')
 ORDER BY lower(c.cus_name), c.cus_id$seed$)
ON CONFLICT (grid_id) DO NOTHING;

-- Keep the identity sequence ahead of the seeded ids, so the next row created from
-- the UI does not collide with one of them.
SELECT setval(
    pg_get_serial_sequence('fixed.grid_details', 'grid_id'),
    (SELECT GREATEST(COALESCE(MAX(grid_id), 0), 1) FROM fixed.grid_details),
    true
);

COMMIT;
