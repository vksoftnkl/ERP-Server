-- Seed: audit.audit_screen -- the screens the audit log files changes under (97 rows).
--
-- Every audited save names its screen, and the history popups list a record's changes
-- by screen. A caller that passes a screen NAME gets a row made on first use
-- (AuditLogService.resolveAuditScreen), but several pass a pinned ID -- Sale Order 87,
-- Stock Reason Master 169 and others -- and an absent id is refused with
-- SCREEN_NOT_FOUND, which fails the save. Screens 1-160 were never inserted by a
-- migration (they were made on the reference database before migrations carried
-- them), so before this file a new database had only the eight that later migrations
-- insert (found 2026-12-03 installing on a new Windows server).
--
-- screen_audit_sql is the SELECT whose column labels are the audited fields; the
-- server rewrites it from src/modules/audit-log/audit-screen-sql.constants.ts when the
-- two differ (syncAuditScreenSqlIfNeeded), so the copy here only has to be a start.
-- screen_created_by is NULL: the reference database's user ids mean nothing elsewhere.
--
-- Idempotent: ON CONFLICT (screen_id) DO NOTHING -- an existing screen keeps its row.
-- Regenerate with: npm run seed:export:ui-config
-- Run: psql "$DATABASE_URL" -f prisma/seed/Audit_Screen.sql
--      or: npm run seed:run -- --only=Audit_Screen.sql

BEGIN;

INSERT INTO audit.audit_screen
    (screen_id, screen_name, screen_type, screen_module, screen_status, screen_created_by, screen_audit_sql)
VALUES
     (1::integer, 'Item Group Master'::text, 'master'::audit.audit_screen_type, NULL::text, true::boolean, NULL::uuid, $seed$SELECT
    itg_name AS "Item Group Name",
    itg_alias AS "Item Group Alias",
    itg_short AS "Short Code",
    itg_description AS "Description",
    itg_parent_id AS "Parent Group ID",
    itg_sort AS "Sort Order",
    itg_level AS "Hierarchy Level",
    itg_path_ids_cache AS "Path IDs Cache",
    itg_tax_claim AS "Tax Claim",
    itg_default_tax_id AS "Default Tax ID",
    itg_default_hsn AS "Default HSN Code",
    itg_default_uom_id AS "Default UOM ID",
    itg_photo_url AS "Photo URL",
    itg_is_active AS "Is Active",
    itg_is_deleted AS "Is Deleted",
    itg_created_on AS "Created On",
    itg_created_by AS "Created By"
FROM inventory.item_group_master;$seed$::text)
    ,(3  , 'Item Brand Master'          , 'master'     , NULL       , true, NULL, $seed$SELECT
    brand_name AS "Brand Name",
    brand_alias AS "Alias",
    brand_short AS "Short Code",
    brand_description AS "Description",
    brand_parent_id AS "Parent Brand ID",
    brand_sort AS "Sort Order",
    brand_level AS "Hierarchy Level",
    brand_path_ids AS "Path IDs",
    brand_photo_url AS "Photo URL",
    brand_is_active AS "Is Active",
    brand_is_deleted AS "Is Deleted",
    brand_created_on AS "Created On",
    brand_created_by AS "Created By"
FROM inventory.item_brand_master;$seed$)
    ,(4  , 'Account Group Master'       , 'master'     , NULL       , true, NULL, $seed$SELECT
    acc_group_name AS "Group Name",
    acc_group_alias AS "Alias",
    acc_group_short AS "Short Code",
    acc_group_description AS "Description",
    acc_group_tally_name AS "Tally Name",
    acc_group_primary_name AS "Primary Name",
    acc_group_nature AS "Nature",
    acc_group_tally_guid AS "Tally GUID",
    acc_group_tally_master_id AS "Tally Master ID",
    acc_group_tally_alter_id AS "Tally Alter ID",
    acc_group_type AS "Type",
    acc_group_parent_id AS "Parent Group ID",
    acc_group_sort AS "Sort Order",
    acc_group_company_id AS "Company ID",
    acc_group_is_default AS "Is Default",
    acc_group_is_reserved AS "Is Reserved",
    acc_group_behave_as_subledger AS "Behave As Subledger",
    acc_group_net_debit_credit AS "Net Debit/Credit",
    acc_group_used_for_calculation AS "Used For Calculation",
    acc_group_affects_gross_profit AS "Affects Gross Profit",
    acc_group_is_active AS "Is Active",
    acc_group_is_deleted AS "Is Deleted",
    acc_group_created_on AS "Created On",
    acc_group_created_by AS "Created By"
FROM accounts.acc_group_master;$seed$)
    ,(5  , 'Category Master'            , 'master'     , NULL       , true, NULL, $seed$SELECT
    category_name AS "Category Name",
    category_alias AS "Alias",
    category_short AS "Short Code",
    category_description AS "Description",
    category_parent_id AS "Parent Category ID",
    category_sort AS "Sort Order",
    category_level AS "Hierarchy Level",
    category_path_ids_cache AS "Path IDs Cache",
    category_photo_url AS "Photo URL",
    category_is_active AS "Is Active",
    category_is_deleted AS "Is Deleted",
    category_created_on AS "Created On",
    category_created_by AS "Created By"
FROM inventory.item_category_master;$seed$)
    ,(6  , 'Company Master'             , 'master'     , NULL       , true, NULL, $seed$SELECT
    comp_code AS "Company Code",
    comp_name AS "Company Name",
    comp_short AS "Short Name",
    comp_legal_name AS "Legal Name",
    comp_gstin_no AS "GSTIN",
    comp_gst_reg_type AS "GST Reg Type",
    comp_pan_no AS "PAN",
    comp_fssai_no AS "FSSAI No",
    comp_udyam_no AS "Udyam No",
    comp_addr1 AS "Address 1",
    comp_addr2 AS "Address 2",
    comp_addr3 AS "Address 3",
    comp_city AS "City",
    comp_district AS "District",
    comp_state AS "State",
    comp_state_code AS "State Code",
    comp_pin AS "PIN Code",
    comp_country AS "Country",
    comp_tel AS "Telephone",
    comp_phone AS "Phone",
    comp_mail AS "Email",
    comp_support_email AS "Support Email",
    comp_support_phone AS "Support Phone",
    comp_website_name AS "Website",
    comp_books_lock_date AS "Books Lock Date",
    comp_signatory_name AS "Authorised Signatory",
    comp_fin_year_from AS "Fin Year From",
    comp_fin_year_to AS "Fin Year To",
    comp_gst_applicable AS "GST Applicable",
    comp_einvoice_applicable AS "E-Invoice Applicable",
    comp_eway_applicable AS "E-Way Applicable",
    comp_currency_code AS "Currency Code",
    comp_currency_symbol AS "Currency Symbol",
    comp_locale_code AS "Locale Code",
    comp_default AS "Is Default",
    comp_is_active AS "Is Active",
    comp_is_deleted AS "Is Deleted",
    comp_created_on AS "Created On",
    comp_created_by AS "Created By"
FROM public.companys;$seed$)
    ,(7  , 'Branch Master'              , 'master'     , NULL       , true, NULL, $seed$SELECT
    br_code AS "Branch Code",
    br_name AS "Branch Name",
    br_mailing_name AS "Mailing Name",
    br_alias AS "Alias",
    br_short AS "Short Name",
    br_type AS "Branch Type",
    br_is_default AS "Is Default",
    br_is_active AS "Is Active",
    br_gstin_no AS "GSTIN",
    br_gst_reg_type AS "GST Reg Type",
    br_pan_no AS "PAN",
    br_addr1 AS "Address 1",
    br_addr2 AS "Address 2",
    br_addr3 AS "Address 3",
    br_city AS "City",
    br_district AS "District",
    br_state AS "State",
    br_state_code AS "State Code",
    br_pin AS "PIN Code",
    br_country AS "Country",
    br_landmark AS "Landmark",
    br_region_name AS "Region Name",
    br_region_addr1 AS "Region Address 1",
    br_region_addr2 AS "Region Address 2",
    br_region_addr3 AS "Region Address 3",
    br_region_city AS "Region City",
    br_region_district AS "Region District",
    br_region_state AS "Region State",
    br_region_country AS "Region Country",
    br_contact_person AS "Contact Person",
    br_tel AS "Telephone",
    br_phone AS "Phone",
    br_mail AS "Email",
    br_bill_prefix AS "Bill Prefix",
    br_rounding_mode AS "Rounding Mode",
    br_rounding_value AS "Rounding Value",
    br_pos_type AS "POS Type",
    br_allow_negative_stock AS "Allow Negative Stock",
    br_fssai_no AS "FSSAI No",
    br_fssai_license_type AS "FSSAI License Type",
    br_fssai_valid_upto AS "FSSAI Valid Upto",
    br_is_deleted AS "Is Deleted",
    br_created_on AS "Created On",
    br_created_by AS "Created By"
FROM public.branch_master;$seed$)
    ,(8  , 'Account Ledger Master'      , 'master'     , NULL       , true, NULL, $seed$SELECT
    led_name AS "Ledger Name",
    led_alias AS "Alias",
    led_short AS "Short Code",
    led_tally_name AS "Tally Name",
    led_category AS "Category",
    led_group_id AS "Group ID",
    led_company_id AS "Company ID",
    led_branch_id AS "Branch ID",
    led_contact_person AS "Contact Person",
    led_email AS "Email",
    led_tel AS "Telephone",
    led_phone1 AS "Phone 1",
    led_phone2 AS "Phone 2",
    led_whatsapp_no AS "WhatsApp",
    led_addr1 AS "Address 1",
    led_addr2 AS "Address 2",
    led_addr3 AS "Address 3",
    led_city AS "City",
    led_district AS "District",
    led_state_name AS "State",
    led_state_code AS "State Code",
    led_pin AS "PIN Code",
    led_country AS "Country",
    led_gst_party_reg_type AS "GST Reg Type",
    led_gstin_no AS "GSTIN",
    led_pan_no AS "PAN",
    led_aadhar_no AS "Aadhaar",
    led_ecommerce_gstin AS "E-Commerce GSTIN",
    led_is_sez AS "Is SEZ",
    led_ob_amount AS "Opening Balance",
    led_ob_type AS "Opening Balance Type",
    led_ob_as_on AS "Opening Balance As On",
    led_total_dr AS "Total Debit",
    led_total_cr AS "Total Credit",
    led_total_balance AS "Total Balance",
    led_is_active AS "Is Active",
    led_is_deleted AS "Is Deleted",
    led_allow_edit AS "Allow Edit",
    led_is_entry AS "Is Entry",
    led_allow_sms AS "Allow SMS",
    led_remarks AS "Remarks",
    led_created_on AS "Created On",
    led_created_by AS "Created By"
FROM accounts.acc_ledger_master;$seed$)
    ,(9  , 'State Master'               , 'master'     , NULL       , true, NULL, $seed$SELECT
    stm_name AS "State Name",
    stm_alias AS "Alias",
    stm_short AS "Short Code",
    stm_order AS "Sort Order",
    stm_is_active AS "Is Active",
    stm_is_deleted AS "Is Deleted",
    stm_sync_date AS "Sync Date",
    stm_created_on AS "Created On",
    stm_created_by AS "Created By",
    stm_modified_on AS "Modified On",
    stm_modified_by AS "Modified By"
FROM sales.state_master;$seed$)
    ,(10 , 'City Master'                , 'master'     , NULL       , true, NULL, $seed$SELECT
    ctm_name AS "City Name",
    ctm_alias AS "Alias",
    ctm_short AS "Short Code",
    ctm_state_id AS "State ID",
    ctm_order AS "Sort Order",
    ctm_is_active AS "Is Active",
    ctm_is_deleted AS "Is Deleted",
    ctm_sync_date AS "Sync Date",
    ctm_created_on AS "Created On",
    ctm_created_by AS "Created By",
    ctm_modified_on AS "Modified On",
    ctm_modified_by AS "Modified By"
FROM sales.city_master;$seed$)
    ,(11 , 'Area Master'                , 'master'     , NULL       , true, NULL, $seed$SELECT
    arm_name AS "Area Name",
    arm_alias AS "Alias",
    arm_short AS "Short Code",
    arm_city_id AS "City ID",
    arm_sort AS "Sort Order",
    arm_distance_km AS "Distance KM",
    arm_collection_days AS "Collection Days",
    arm_is_active AS "Is Active",
    arm_is_deleted AS "Is Deleted",
    arm_created_on AS "Created On",
    arm_created_by AS "Created By"
FROM sales.area_master;$seed$)
    ,(12 , 'Units Master'               , 'master'     , NULL       , true, NULL, $seed$SELECT
    unit_name AS "Unit Name",
    unit_alias AS "Alias",
    unit_code AS "Code",
    unit_description AS "Description",
    unit_decimal_count AS "Decimal Count",
    unit_weight AS "Weight",
    unit_loading AS "Loading",
    unit_unloading AS "Unloading",
    unit_attach_charge AS "Attach Charge",
    unit_is_pack_unit AS "Is Pack Unit",
    unit_base_unit_id AS "Base Unit ID",
    unit_conversion AS "Conversion Factor",
    unit_is_active AS "Is Active",
    unit_is_deleted AS "Is Deleted",
    unit_created_on AS "Created On",
    unit_created_by AS "Created By"
FROM inventory.item_unit_master;$seed$)
    ,(13 , 'Item Section Master'        , 'master'     , NULL       , true, NULL, $seed$SELECT
    sec_name AS "Section Name",
    sec_alias AS "Alias",
    sec_short AS "Short Code",
    sec_description AS "Description",
    sec_parent_id AS "Parent Section ID",
    sec_sort AS "Sort Order",
    sec_level AS "Hierarchy Level",
    sec_path_ids AS "Path IDs",
    sec_position AS "Position",
    sec_color_code AS "Color Code",
    sec_icon AS "Icon",
    sec_photo_url AS "Photo URL",
    sec_is_active AS "Is Active",
    sec_is_deleted AS "Is Deleted",
    sec_created_on AS "Created On",
    sec_created_by AS "Created By"
FROM inventory.item_section_master;$seed$)
    ,(14 , 'Godown Location Master'     , 'master'     , NULL       , true, NULL, $seed$SELECT
    gdl_branch_id AS "Branch ID",
    gdl_name AS "Location Name",
    gdl_short AS "Short Code",
    gdl_code AS "Code",
    gdl_type AS "Type",
    gdl_parent_id AS "Parent Location ID",
    gdl_sort AS "Sort Order",
    gdl_level AS "Hierarchy Level",
    gdl_path_ids_cache AS "Path IDs Cache",
    gdl_del_sheet AS "Delivery Sheet",
    gdl_split_stock AS "Split Stock",
    gdl_negative_stock AS "Allow Negative Stock",
    gdl_volume AS "Volume",
    gdl_remarks AS "Remarks",
    gdl_is_active AS "Is Active",
    gdl_is_deleted AS "Is Deleted",
    gdl_created_on AS "Created On",
    gdl_created_by AS "Created By"
FROM inventory.godown_locations;$seed$)
    ,(15 , 'Supplier Group Master'      , 'master'     , NULL       , true, NULL, $seed$SELECT
    spg_name AS "Supplier Group Name",
    spg_alias AS "Alias",
    spg_short AS "Short Code",
    spg_desc AS "Description",
    spg_is_active AS "Is Active",
    spg_is_deleted AS "Is Deleted",
    spg_sync_date AS "Sync Date",
    spg_created_on AS "Created On",
    spg_created_by AS "Created By",
    spg_modified_on AS "Modified On",
    spg_modified_by AS "Modified By"
FROM purchase.supplier_groups;$seed$)
    ,(16 , 'Ledger Shipping Address'    , 'master'     , NULL       , true, NULL, $seed$SELECT
    saa_company_id AS "Company ID",
    saa_branch_id AS "Branch ID",
    saa_ledger_id AS "Ledger ID",
    saa_addr_type AS "Address Type",
    saa_is_default AS "Is Default",
    saa_sort AS "Sort Order",
    saa_trade_name AS "Trade Name",
    saa_contact_name AS "Contact Name",
    saa_addr1 AS "Address 1",
    saa_addr2 AS "Address 2",
    saa_addr3 AS "Address 3",
    saa_location AS "Location",
    saa_pin AS "PIN Code",
    saa_state_code AS "State Code",
    saa_state_name AS "State Name",
    saa_country_code AS "Country Code",
    saa_distance_km AS "Distance KM",
    saa_phone AS "Phone",
    saa_email AS "Email",
    saa_gstin AS "GSTIN",
    saa_is_active AS "Is Active",
    saa_is_deleted AS "Is Deleted",
    saa_created_on AS "Created On",
    saa_created_by AS "Created By",
    saa_remarks AS "Remarks"
FROM accounts.acc_ship_addrs;$seed$)
    ,(17 , 'GSP Provider Master'        , 'master'     , NULL       , true, NULL, $seed$SELECT
    gsp_provider_name AS "Provider Name",
    gsp_provider_code AS "Provider Code",
    gsp_base_url AS "Base URL",
    gsp_route AS "Route",
    gsp_ip_address AS "IP Address",
    gsp_user_name AS "Username",
    gsp_is_active AS "Is Active",
    gsp_is_deleted AS "Is Deleted",
    gsp_created_on AS "Created On",
    gsp_created_by AS "Created By",
    gsp_modified_on AS "Modified On",
    gsp_modified_by AS "Modified By"
FROM fixed.gsp_provider_master;$seed$)
    ,(18 , 'Employee Designation Master', 'master'     , NULL       , true, NULL, $seed$SELECT
    ed_name AS "Designation Name",
    ed_code AS "Code",
    ed_remarks AS "Remarks",
    ed_is_active AS "Is Active",
    ed_is_deleted AS "Is Deleted",
    ed_created_on AS "Created On",
    ed_created_by AS "Created By"
FROM public.employee_designations;$seed$)
    ,(19 , 'Employee Master'            , 'master'     , NULL       , true, NULL, $seed$SELECT
    emp_company_id AS "Company ID",
    emp_branch_id AS "Branch ID",
    emp_code AS "Employee Code",
    emp_name AS "Employee Name",
    emp_alias AS "Alias",
    emp_mobile1 AS "Mobile 1",
    emp_mobile2 AS "Mobile 2",
    emp_email AS "Email",
    emp_addr1 AS "Address 1",
    emp_addr2 AS "Address 2",
    emp_addr3 AS "Address 3",
    emp_city AS "City",
    emp_district AS "District",
    emp_state AS "State",
    emp_pincode AS "PIN Code",
    emp_gender AS "Gender",
    emp_marital_status AS "Marital Status",
    emp_blood_group AS "Blood Group",
    emp_dob AS "Date of Birth",
    emp_department_id AS "Department ID",
    emp_designation_id AS "Designation ID",
    emp_employment_type AS "Employment Type",
    emp_status AS "Status",
    emp_joined_on AS "Date of Joining",
    emp_probation_end_on AS "Probation End On",
    emp_confirmation_on AS "Confirmation On",
    emp_left_on AS "Date of Leaving",
    emp_overtime_allowed AS "Overtime Allowed",
    emp_has_commission AS "Has Commission",
    emp_commission_type AS "Commission Type",
    emp_commission_value AS "Commission Value",
    emp_commission_ledger_id AS "Commission Ledger",
    emp_commission_tds AS "TDS on Commission",
    emp_salary_type AS "Salary Type",
    emp_salary_amount AS "Salary Amount",
    emp_bata_amount AS "Bata Amount",
    emp_km_bata_amount AS "KM Bata Amount",
    emp_pan_no AS "PAN",
    emp_aadhar_no AS "Aadhaar",
    emp_pf_no AS "PF No",
    emp_esi_no AS "ESI No",
    emp_uan_no AS "UAN",
    emp_bank_name AS "Bank Name",
    emp_bank_account_no AS "Bank Account No",
    emp_bank_ifsc AS "IFSC",
    emp_emergency_contact_name AS "Emergency Contact Name",
    emp_emergency_contact_phone AS "Emergency Contact Phone",
    emp_loan_ledger_id AS "Staff Advance Ledger",
    emp_photo_url AS "Photo URL",
    emp_remarks AS "Remarks",
    emp_is_active AS "Is Active",
    emp_is_deleted AS "Is Deleted",
    emp_created_on AS "Created On",
    emp_created_by AS "Created By"
FROM public.employee_master;$seed$)
    ,(20 , 'Customer Group Master'      , 'master'     , NULL       , true, NULL, $seed$SELECT
    cgr_company_id AS "Company ID",
    cgr_branch_id AS "Branch ID",
    cgr_name AS "Customer Group Name",
    cgr_alias AS "Alias",
    cgr_short AS "Short Code",
    cgr_narration AS "Narration",
    cgr_order AS "Sort Order",
    cgr_disc_perc AS "Discount %",
    cgr_collection_days AS "Collection Days",
    cgr_debit_allowed AS "Credit Allowed",
    cgr_debit_days AS "Credit Days",
    cgr_debit_limit AS "Credit Limit",
    cgr_bills_limit AS "Bills Limit",
    cgr_overdue_billing AS "Overdue Billing",
    cgr_is_active AS "Is Active",
    cgr_is_deleted AS "Is Deleted",
    cgr_created_on AS "Created On",
    cgr_modified_on AS "Modified On"
FROM sales.cust_groups;$seed$)
    ,(21 , 'Customer Master'            , 'master'     , NULL       , true, NULL, $seed$SELECT
    cus_company_id AS "Company ID",
    cus_branch_id AS "Branch ID",
    cus_area_id AS "Area ID",
    cus_group_id AS "Customer Group ID",
    cus_title AS "Title",
    cus_short AS "Short Name",
    cus_code AS "Customer Code",
    cus_name AS "Customer Name",
    cus_addr1 AS "Address 1",
    cus_addr2 AS "Address 2",
    cus_addr3 AS "Address 3",
    cus_city AS "City",
    cus_district AS "District",
    cus_state_name AS "State",
    cus_country AS "Country",
    cus_state_code AS "State Code",
    cus_landmark AS "Landmark",
    cus_pin AS "PIN Code",
    cus_tel AS "Telephone",
    cus_phone1 AS "Phone 1",
    cus_phone2 AS "Phone 2",
    cus_whatsapp_no AS "WhatsApp",
    cus_email AS "Email",
    cus_contact_person AS "Contact Person",
    cus_credit_allowed AS "Credit Allowed",
    cus_credit_bill_limit AS "Credit Bill Limit",
    cus_credit_amt_limit AS "Credit Amount Limit",
    cus_credit_days AS "Credit Days",
    cus_disc_perc AS "Discount %",
    cus_allow_promotion AS "Allow Promotion",
    cus_allow_loyalty AS "Allow Loyalty",
    cus_allow_discount AS "Allow Discount",
    cus_gst_no AS "GSTIN",
    cus_pan_no AS "PAN",
    cus_gst_type AS "GST Type",
    cus_ecommerce_gstin AS "E-Commerce GSTIN",
    cus_tcs_applicable AS "TCS Applicable",
    cus_price_level_id AS "Price Level ID",
    cus_notes AS "Notes",
    cus_is_active AS "Is Active",
    cus_is_deleted AS "Is Deleted",
    cus_created_on AS "Created On",
    cus_created_by AS "Created By"
FROM sales.customers;$seed$)
    ,(22 , 'Supplier Master'            , 'master'     , NULL       , true, NULL, $seed$SELECT
    sup_company_id AS "Company ID",
    sup_branch_id AS "Branch ID",
    sup_group_id AS "Supplier Group ID",
    sup_purchase_type AS "Purchase Type",
    sup_name AS "Supplier Name",
    sup_short AS "Short Name",
    sup_addr1 AS "Address 1",
    sup_addr2 AS "Address 2",
    sup_addr3 AS "Address 3",
    sup_city AS "City",
    sup_district AS "District",
    sup_state_name AS "State",
    sup_country AS "Country",
    sup_pincode AS "PIN Code",
    sup_tel AS "Telephone",
    sup_phone AS "Phone",
    sup_mail_id AS "Email",
    sup_whatsapp_no AS "WhatsApp",
    sup_website_address AS "Website",
    sup_cheque_pre_name AS "Cheque Prefix Name",
    sup_notes AS "Notes",
    sup_credit_days AS "Credit Days",
    sup_cash_disc_perc AS "Cash Discount %",
    sup_collection_days AS "Collection Days",
    sup_gst_no AS "GSTIN",
    sup_state_code AS "State Code",
    sup_pan_no AS "PAN",
    sup_gst_type AS "GST Type",
    sup_sup_cst AS "CST No",
    sup_drug_liscence_no AS "Drug License No",
    sup_is_active AS "Is Active",
    sup_is_deleted AS "Is Deleted",
    sup_created_on AS "Created On",
    sup_created_by AS "Created By"
FROM purchase.suppliers;$seed$)
    ,(23 , 'GSP Company Service'        , 'master'     , NULL       , true, NULL, $seed$SELECT
    csg_company_id AS "Company ID",
    csg_gsp_provider_id AS "GSP Provider ID",
    csg_service_type AS "Service Type",
    csg_euser_name AS "E-User Name",
    csg_auth_token_valid_till AS "Auth Token Valid Till",
    csg_is_active AS "Is Active",
    csg_is_deleted AS "Is Deleted",
    csg_sync_date AS "Sync Date",
    csg_created_on AS "Created On",
    csg_created_by AS "Created By",
    csg_modified_on AS "Modified On",
    csg_modified_by AS "Modified By"
FROM fixed.gsp_company_service;$seed$)
    ,(24 , 'Employee Department Master' , 'master'     , NULL       , true, NULL, $seed$SELECT
    edpt_name AS "Department Name",
    edpt_alias AS "Alias",
    edpt_code AS "Code",
    edpt_remarks AS "Remarks",
    edpt_is_active AS "Is Active",
    edpt_is_deleted AS "Is Deleted",
    edpt_created_on AS "Created On",
    edpt_created_by AS "Created By"
FROM public.employee_departments;$seed$)
    ,(25 , 'Item Master'                , 'master'     , NULL       , true, NULL, $seed$SELECT
    im.item_code AS "Item Code",
    im.item_sku AS "Item SKU",
    im.item_name_en AS "Item Name (English)",
    im.item_name_ta AS "Item Name (Tamil)",
    im.item_alias AS "Item Alias",
    im.item_stock_type AS "Stock Type",
    im.item_default_barcode AS "Default Barcode",
    im.item_group_id AS "Item Group ID",
    im.item_category_id AS "Category ID",
    im.item_brand_id AS "Brand ID",
    im.item_section_id AS "Section ID",
    im.item_base_unit_id AS "Base Unit ID",
    im.item_default_tax_id AS "Default Tax ID",
    im.item_hsn_code AS "HSN Code",
    im.item_is_service AS "Is Service",
    im.item_is_batch_based AS "Is Batch Based",
    im.item_is_expiry_item AS "Is Expiry Item",
    im.item_allow_sales AS "Allow Sales",
    im.item_allow_purchase AS "Allow Purchase",
    im.item_is_active AS "Is Active",
    im.item_is_deleted AS "Is Deleted",
    im.item_created_on AS "Created On",
    im.item_created_by AS "Created By",
    iuc.iuc_unit_id AS "Unit ID",
    iuc.iuc_base_unit_id AS "Unit Base Unit ID",
    iuc.iuc_to_base_factor AS "Unit To-Base Factor",
    iuc.iuc_unit_factor AS "Unit Factor",
    iuc.iuc_unit_slno AS "Unit Sl No",
    iuc.iuc_is_default_unit AS "Unit Is Default",
    iuc.iuc_is_base_unit AS "Unit Is Base",
    iuc.iuc_is_big_unit AS "Unit Is Big",
    iuc.iuc_uom_weight AS "Unit UOM Weight",
    ean.ean_code AS "EAN / Barcode",
    ean.ean_sl_no AS "EAN Sl No",
    ean.ean_is_default AS "EAN Is Default",
    ir.ir_godown_id AS "Reorder Godown ID",
    ir.ir_min_level AS "Reorder Min Level",
    ir.ir_max_level AS "Reorder Max Level",
    ir.ir_reorder_level AS "Reorder Level",
    ir.ir_reorder_qty AS "Reorder Qty",
    ir.ir_lead_time_days AS "Reorder Lead Time Days",
    ir.ir_reorder_type AS "Reorder Type",
    ipm.ipm_cost_price AS "Cost Price",
    ipm.ipm_sales_price_a AS "Sales Price A",
    ipm.ipm_sales_price_b AS "Sales Price B",
    ipm.ipm_sales_price_c AS "Sales Price C",
    ipm.ipm_sales_price_d AS "Sales Price D",
    ipm.ipm_max_price AS "Max Price",
    ipm.ipm_min_price AS "Min Price",
    ipm.ipm_disc_perc AS "Price Discount %",
    ipm.ipm_profit_type AS "Profit Type"
FROM inventory.item_master im
LEFT JOIN inventory.item_unit_conversion iuc
    ON iuc.iuc_item_id = im.item_id
   AND iuc.iuc_is_deleted = false
LEFT JOIN inventory.item_ean_codes ean
    ON ean.ean_uc_unit_id = iuc.iuc_id
   AND ean.ean_is_deleted = false
LEFT JOIN inventory.item_reorders ir
    ON ir.ir_uc_unit_id = iuc.iuc_id
   AND ir.ir_is_deleted = false
LEFT JOIN inventory.item_price_master ipm
    ON ipm.ipm_uc_unit_id = iuc.iuc_id
   AND ipm.ipm_is_deleted = false;$seed$)
    ,(26 , 'Item Price Master'          , 'master'     , NULL       , true, NULL, $seed$SELECT
    ipm_company_id AS "Company ID",
    ipm_branch_id AS "Branch ID",
    ipm_item_id AS "Item ID",
    ipm_uc_unit_id AS "Unit ID",
    ipm_godown_id AS "Godown ID",
    ipm_sl_no AS "Sl No",
    ipm_cost_price AS "Cost Price",
    ipm_cost_wot AS "Cost Without Tax",
    ipm_sales_price_a AS "Sales Price A",
    ipm_sales_price_b AS "Sales Price B",
    ipm_sales_price_c AS "Sales Price C",
    ipm_sales_price_d AS "Sales Price D",
    ipm_price_a_wot AS "Price A Without Tax",
    ipm_price_b_wot AS "Price B Without Tax",
    ipm_price_c_wot AS "Price C Without Tax",
    ipm_price_d_wot AS "Price D Without Tax",
    ipm_price_a_markup_perc AS "Price A Markup %",
    ipm_price_b_markup_perc AS "Price B Markup %",
    ipm_price_c_markup_perc AS "Price C Markup %",
    ipm_price_d_markup_perc AS "Price D Markup %",
    ipm_max_price AS "Max Price",
    ipm_bucket_mrp AS "MRP Bucket",
    ipm_bucket_sp AS "Sale Price Bucket",
    ipm_min_price AS "Min Price",
    ipm_disc_perc AS "Discount %",
    ipm_disc_qty AS "Discount Qty",
    ipm_addl_cess AS "Additional Cess",
    ipm_profit_type AS "Profit Type",
    ipm_round_off AS "Round Off",
    ipm_loading_charge AS "Loading Charge",
    ipm_freight_charge AS "Freight Charge",
    ipm_loyalty_points AS "Loyalty Points",
    ipm_uom_remarks AS "UOM Remarks",
    ipm_cost_remarks AS "Cost Remarks",
    ipm_is_active AS "Is Active",
    ipm_is_deleted AS "Is Deleted",
    ipm_created_on AS "Created On",
    ipm_created_by AS "Created By"
FROM inventory.item_price_master;$seed$)
    ,(27 , 'Item Reorder Master'        , 'master'     , NULL       , true, NULL, $seed$SELECT
    ir_branch_id AS "Branch ID",
    ir_item_id AS "Item ID",
    ir_godown_id AS "Godown ID",
    ir_uc_unit_id AS "Unit ID",
    ir_min_level AS "Min Level",
    ir_max_level AS "Max Level",
    ir_reorder_level AS "Reorder Level",
    ir_reorder_qty AS "Reorder Qty",
    ir_lead_time_days AS "Lead Time Days",
    ir_review_cycle_days AS "Review Cycle Days",
    ir_reorder_days AS "Reorder Days",
    ir_expiry_buffer_days AS "Expiry Buffer Days",
    ir_reorder_type AS "Reorder Type",
    ir_is_active AS "Is Active",
    ir_is_deleted AS "Is Deleted",
    ir_created_on AS "Created On",
    ir_created_by AS "Created By",
    ir_remarks AS "Remarks"
FROM inventory.item_reorders;$seed$)
    ,(30 , 'Item EAN Code Master'       , 'master'     , NULL       , true, NULL, $seed$SELECT
    ean_item_id AS "Item ID",
    ean_uc_unit_id AS "Unit ID",
    ean_code AS "EAN / Barcode",
    ean_is_default AS "Is Default",
    ean_is_active AS "Is Active",
    ean_is_deleted AS "Is Deleted",
    ean_created_on AS "Created On",
    ean_created_by AS "Created By",
    ean_remarks AS "Remarks"
FROM inventory.item_ean_codes;$seed$)
    ,(31 , 'UI Table Master'            , 'master'     , NULL       , true, NULL, NULL)
    ,(32 , 'UI Table Columns'           , 'master'     , NULL       , true, NULL, NULL)
    ,(65 , 'Item Tax Master'            , 'master'     , NULL       , true, NULL, $seed$SELECT
    tax_name AS "Tax Name",
    tax_code AS "Tax Code",
    tax_taxability_type AS "Taxability Type",
    tax_is_reverse_charge AS "Is Reverse Charge",
    tax_cgst_perc AS "CGST %",
    tax_sgst_perc AS "SGST %",
    tax_igst_perc AS "IGST %",
    tax_cgst_pur_perc AS "CGST Purchase %",
    tax_sgst_pur_perc AS "SGST Purchase %",
    tax_igst_pur_perc AS "IGST Purchase %",
    tax_cess_type AS "Cess Type",
    tax_cess_perc AS "Cess %",
    tax_cess_unit AS "Cess Unit",
    tax_cess_pur_perc AS "Cess Purchase %",
    tax_cess_pur_unit AS "Cess Purchase Unit",
    tax_gst_rate_total AS "GST Rate Total",
    tax_is_active AS "Is Active",
    tax_is_deleted AS "Is Deleted",
    tax_sync_date AS "Sync Date",
    tax_created_on AS "Created On",
    tax_created_by AS "Created By",
    tax_modified_on AS "Modified On",
    tax_modified_by AS "Modified By"
FROM inventory.item_tax_master;$seed$)
    ,(66 , 'Item Unit Conversion Master', 'master'     , NULL       , true, NULL, $seed$SELECT
    iuc_item_id AS "Item ID",
    iuc_unit_id AS "Unit ID",
    iuc_base_unit_id AS "Base Unit ID",
    iuc_to_base_factor AS "To-Base Factor",
    iuc_unit_factor AS "Unit Factor",
    iuc_unit_slno AS "Sl No",
    iuc_is_default_unit AS "Is Default Unit",
    iuc_is_base_unit AS "Is Base Unit",
    iuc_is_big_unit AS "Is Big Unit",
    iuc_uom_weight AS "UOM Weight",
    iuc_uom_remarks AS "UOM Remarks",
    iuc_is_active AS "Is Active",
    iuc_is_deleted AS "Is Deleted",
    iuc_created_on AS "Created On",
    iuc_created_by AS "Created By"
FROM inventory.item_unit_conversion;$seed$)
    ,(67 , 'Opening Stock'              , 'transaction', NULL       , true, NULL, NULL)
    ,(68 , 'Promotion Loyalty Points'   , 'master'     , NULL       , true, NULL, NULL)
    ,(69 , 'Batch Prefix'               , 'master'     , NULL       , true, NULL, NULL)
    ,(70 , 'User Administration'        , 'master'     , NULL       , true, NULL, $seed$SELECT
    u.usr_login_name AS "Login Name",
    u.usr_display_name AS "Display Name",
    u.usr_full_name AS "Full Name",
    u.usr_type AS "User Role",
    u.usr_company_id AS "Company ID",
    u.usr_branch_id AS "Branch ID",
    u.usr_employee_id AS "Employee ID",
    u.usr_mobile_no AS "Mobile No",
    u.usr_email AS "Email",
    u.usr_desktop_login AS "Desktop Login",
    u.usr_web_login AS "Web Login",
    u.usr_mobile_login AS "Mobile Login",
    u.usr_edit_date AS "Allow Edit Date",
    u.usr_edit_entry AS "Allow Edit Entry",
    u.usr_edit_rate AS "Allow Rate / Discount Change",
    u.usr_max_disc_perc AS "Max Discount %",
    (u.usr_pin_hash IS NOT NULL) AS "PIN Set",
    u.usr_must_change_password AS "Must Change Password",
    u.usr_password_changed_on AS "Password Changed On",
    u.usr_password_expires_on AS "Password Expires On",
    u.usr_is_locked AS "Is Locked",
    u.usr_locked_on AS "Locked On",
    u.usr_locked_by AS "Locked By",
    u.usr_timezone AS "Time Zone",
    u.usr_language AS "Language",
    u.usr_avatar_url AS "Avatar URL",
    u.usr_notes AS "Notes",
    u.usr_is_active AS "Is Active",
    u.usr_is_deleted AS "Is Deleted",
    u.usr_created_on AS "Created On",
    u.usr_created_by AS "Created By",
    (SELECT json_object_agg(m.menu_name, concat_ws(', ',
  CASE WHEN um.um_can_view THEN 'View' END,
  CASE WHEN um.um_can_create THEN 'Create' END,
  CASE WHEN um.um_can_edit THEN 'Edit' END,
  CASE WHEN um.um_can_delete THEN 'Delete' END,
  CASE WHEN um.um_can_print THEN 'Print' END,
  CASE WHEN um.um_can_export THEN 'Export' END,
  CASE WHEN um.um_can_post THEN 'Post' END,
  CASE WHEN um.um_can_cancel THEN 'Cancel' END,
  CASE WHEN um.um_can_amend THEN 'Amend' END,
  CASE WHEN um.um_can_override THEN 'Override' END,
  CASE WHEN um.um_can_retender THEN 'Retender' END,
  CASE WHEN um.um_can_read_bill THEN 'Read bill' END
  ))
  FROM public.user_menus um
  JOIN fixed.menu_master m ON m.menu_id = um.um_menu_id
  WHERE um.um_user_id = u.usr_id AND um.um_is_deleted = false) AS "Menu Rights"
FROM public.user_master u;$seed$)
    ,(71 , 'Device List Master'         , 'master'     , NULL       , true, NULL, $seed$SELECT
    dev_device_name AS "Device Name",
    dev_code AS "Device Code",
    dev_device_uid AS "Device UID",
    dev_device_type AS "Device Type",
    dev_platform AS "Platform",
    dev_company_id AS "Company ID",
    dev_branch_id AS "Branch ID",
    dev_user_id AS "User ID",
    dev_mac_address AS "MAC Address",
    dev_is_blocked AS "Is Blocked",
    dev_block_reason AS "Block Reason",
    dev_is_active AS "Is Active",
    dev_is_deleted AS "Is Deleted",
    dev_created_on AS "Created On",
    dev_created_by AS "Created By"
FROM fixed.device_master;$seed$)
    ,(72 , 'Physical Stock'             , 'transaction', NULL       , true, NULL, NULL)
    ,(73 , 'Grid Details'               , 'master'     , NULL       , true, NULL, NULL)
    ,(74 , 'Dropdown Details'           , 'master'     , NULL       , true, NULL, NULL)
    ,(75 , 'Ledger Bank Account'        , 'master'     , NULL       , true, NULL, $seed$SELECT
    lba_ledger_id AS "Ledger ID",
    lba_account_holder AS "Account Holder",
    lba_bank_name AS "Bank Name",
    lba_branch_name AS "Bank Branch",
    lba_account_no AS "Account Number",
    lba_ifsc_code AS "IFSC Code",
    lba_micr_code AS "MICR Code",
    lba_account_type AS "Account Type",
    lba_upi_id AS "UPI ID",
    lba_cheque_name AS "Cheque Name",
    lba_is_default AS "Is Default",
    lba_is_active AS "Is Active",
    lba_is_deleted AS "Is Deleted",
    lba_created_on AS "Created On",
    lba_created_by AS "Created By",
    lba_remarks AS "Remarks"
FROM accounts.acc_ledger_bank_accounts;$seed$)
    ,(76 , 'Configs'                    , 'settings'   , NULL       , true, NULL, NULL)
    ,(77 , 'Freight Charges'            , 'master'     , NULL       , true, NULL, NULL)
    ,(78 , 'Sale Freight Charges'       , 'master'     , NULL       , true, NULL, NULL)
    ,(79 , 'Sale Loading Charges'       , 'master'     , NULL       , true, NULL, NULL)
    ,(80 , 'Item Qty Price Master'      , 'master'     , NULL       , true, NULL, NULL)
    ,(81 , 'Sale Agent Master'          , 'master'     , NULL       , true, NULL, $seed$SELECT sa_id, sa_company_id, sa_branch_id, sa_group_id, sa_code, sa_name, sa_alias, sa_mobile1, sa_mobile2, sa_addr1, sa_addr2, sa_city, sa_district, sa_state, sa_pincode, sa_pan_no, sa_gstin, sa_remarks, sa_is_active, sa_is_deleted, sa_sync_date, sa_created_by, sa_created_on, sa_modified_by, sa_modified_on
	FROM sales.sale_agents;$seed$)
    ,(82 , 'Charge Master'              , 'master'     , NULL       , true, NULL, $seed$SELECT
    chg_name AS "Charge Name",
    chg_code AS "Charge Code",
    chg_module AS "Module",
    chg_role AS "Role",
    chg_method AS "Method",
    chg_type AS "Type",
    chg_apply_on AS "Apply On",
    chg_default_rate AS "Default Rate",
    chg_ledger_code AS "Ledger",
    chg_tax_apl AS "Tax Applicable",
    chg_tax_id AS "Tax Rate",
    chg_before_tax AS "Apply Before Tax",
    chg_sep_post AS "Separate Posting",
    chg_man_party AS "Party Mandatory",
    chg_on_bill AS "On Supplier Bill",
    chg_landing_cost AS "Landing Cost",
    chg_cost_alloc AS "Cost Allocation",
    chg_auto_apply AS "Auto Apply",
    chg_disp_order AS "Display Order",
    chg_is_active AS "Is Active",
    chg_is_deleted AS "Is Deleted",
    chg_created_on AS "Created On",
    chg_created_by AS "Created By"
FROM public.charge_master;$seed$)
    ,(83 , 'Sale Quotation'             , 'transaction', NULL       , true, NULL, NULL)
    ,(84 , 'Tender Master'              , 'master'     , NULL       , true, NULL, $seed$SELECT
    tnd_type_id AS "Tender Type ID",
    tnd_name AS "Tender Name",
    tnd_short_name AS "Tender Short Name",
    tnd_ledger_id AS "Ledger ID",
    tnd_min_amount AS "Min Amount",
    tnd_max_amount AS "Max Amount",
    tnd_display_position AS "Display Position",
    tnd_surcharge_perc AS "Surcharge %",
    tnd_edit_surcharge AS "Edit Surcharge",
    tnd_edit_ledger AS "Edit Ledger",
    tnd_is_active AS "Is Active",
    tnd_is_deleted AS "Is Deleted",
    tnd_created_on AS "Created On",
    tnd_created_by AS "Created By",
    tnd_remarks AS "Remarks"
FROM accounts.acc_tender_master;$seed$)
    ,(85 , 'Sale Bill'                  , 'transaction', NULL       , true, NULL, NULL)
    ,(86 , 'Transaction Hold'           , 'transaction', NULL       , true, NULL, NULL)
    ,(87 , 'Sale Order'                 , 'transaction', NULL       , true, NULL, NULL)
    ,(88 , 'App Settings'               , 'settings'   , NULL       , true, NULL, $seed$SELECT
    d.asd_label AS "Setting",
    v.asv_setting_key AS "Setting Key",
    v.asv_scope AS "Scope",
    v.asv_company_id AS "Company ID",
    v.asv_branch_id AS "Branch ID",
    v.asv_device_id AS "Device ID",
    v.asv_user_id AS "User ID",
    v.asv_value AS "Value",
    v.asv_remarks AS "Remarks",
    v.asv_is_deleted AS "Is Deleted",
    v.asv_created_on AS "Created On",
    v.asv_created_by AS "Created By"
FROM public.app_setting_value v
JOIN public.app_setting_def d ON d.asd_key = v.asv_setting_key;$seed$)
    ,(89 , 'Promotion Scheme'           , 'master'     , NULL       , true, NULL, NULL)
    ,(90 , 'Print Template'             , 'settings'   , NULL       , true, NULL, $seed$SELECT
    ptl.ptl_code AS "Template Code",
    ptl.ptl_name AS "Template Name",
    ptl.ptl_company_id AS "Company ID",
    ptl.ptl_purpose_id AS "Purpose",
    ptl.ptl_description AS "Description",
    ptl.ptl_forked_from_id AS "Forked From",
    ptl.ptl_forked_from_rev AS "Forked Revision",
    ptl.ptl_sort_order AS "Sort Order",
    ptl.ptl_is_active AS "Is Active",
    ptv.ptv_rev_no AS "Revision",
    ptv.ptv_status AS "Revision Status",
    ptv.ptv_engine AS "Engine",
    ptv.ptv_paper_code AS "Paper",
    ptv.ptv_orientation AS "Orientation",
    ptv.ptv_width_mm AS "Width mm",
    ptv.ptv_height_mm AS "Height mm",
    ptv.ptv_margin_top_mm AS "Top Margin mm",
    ptv.ptv_margin_bottom_mm AS "Bottom Margin mm",
    ptv.ptv_margin_left_mm AS "Left Margin mm",
    ptv.ptv_margin_right_mm AS "Right Margin mm",
    ptv.ptv_columns AS "Columns",
    ptv.ptv_lang AS "Language",
    ptv.ptv_font_family AS "Font",
    ptv.ptv_params AS "Prompts",
    ptv.ptv_note AS "Revision Note",
    ptv.ptv_body AS "Layout",
    ptv.ptv_approved_on AS "Approved On",
    ptv.ptv_approved_by AS "Approved By",
    ptd.ptd_dataset_no AS "Dataset No",
    ptd.ptd_name AS "Dataset Name",
    ptd.ptd_label AS "Dataset Label",
    ptd.ptd_role AS "Dataset Role",
    ptd.ptd_source_kind AS "Dataset Source",
    ptd.ptd_provider_code AS "Dataset Provider",
    ptd.ptd_sql AS "Dataset SQL",
    ptd.ptd_parent_no AS "Parent Dataset No",
    ptd.ptd_link_fields AS "Link Fields",
    ptd.ptd_row_limit AS "Row Limit",
    ptd.ptd_timeout_ms AS "Timeout ms",
    ptd.ptd_sort_order AS "Dataset Sort Order",
    ptd.ptd_remarks AS "Dataset Remarks",
    COALESCE(ptl.ptl_is_deleted, ptv.ptv_is_deleted, ptd.ptd_is_deleted) AS "Is Deleted",
    COALESCE(ptl.ptl_created_on, ptv.ptv_created_on, ptd.ptd_created_on) AS "Created On",
    COALESCE(ptl.ptl_created_by, ptv.ptv_created_by, ptd.ptd_created_by) AS "Created By"
FROM public.print_template ptl
LEFT JOIN public.print_template_version ptv ON ptv.ptv_template_id = ptl.ptl_id
LEFT JOIN public.print_template_dataset ptd ON ptd.ptd_version_id = ptv.ptv_id;$seed$)
    ,(91 , 'Print Template Assignments' , 'master'     , NULL       , true, NULL, $seed$SELECT
    pta_company_id AS "Company ID",
    pta_branch_id AS "Branch ID",
    pta_device_id AS "Device ID",
    pta_purpose_id AS "Purpose",
    pta_template_id AS "Template",
    pta_output_mode AS "Output",
    pta_printer_id AS "Printer",
    pta_printer_name AS "Printer Name",
    pta_copies AS "Copies",
    pta_remarks AS "Remarks",
    pta_is_active AS "Is Active",
    pta_is_deleted AS "Is Deleted",
    pta_created_on AS "Created On",
    pta_created_by AS "Created By"
FROM public.print_template_assignment;$seed$)
    ,(92 , 'Stock Track Policy'         , 'master'     , NULL       , true, NULL, NULL)
    ,(93 , 'Physical Stock Count'       , 'transaction', NULL       , true, NULL, NULL)
    ,(94 , 'Stock Transfer'             , 'transaction', NULL       , true, NULL, NULL)
    ,(95 , 'Stock Transfer Receipt'     , 'transaction', NULL       , true, NULL, NULL)
    ,(96 , 'Tax Rate Master'            , 'master'     , NULL       , true, NULL, $seed$SELECT
    tax.tax_name AS "Tax Name",
    tax.tax_code AS "Tax Code",
    tax.tax_sort_order AS "Sort Order",
    tax.tax_taxability AS "Taxability",
    tax.tax_is_reverse_charge AS "Reverse Charge",
    tax.tax_rate_perc AS "GST Rate %",
    tax.tax_cgst_perc AS "CGST %",
    tax.tax_sgst_perc AS "SGST %",
    tax.tax_igst_perc AS "IGST %",
    tax.tax_cess_basis AS "Cess Basis",
    tax.tax_cess_perc AS "Cess %",
    tax.tax_cess_per_unit AS "Cess Per Unit",
    tax.tax_acess_basis AS "Additional Cess Basis",
    tax.tax_acess_perc AS "Additional Cess %",
    tax.tax_acess_per_unit AS "Additional Cess Per Unit",
    tax.tax_supersedes_id AS "Supersedes",
    trl.trl_role AS "Ledger Role",
    trl.trl_supply_nature AS "Supply Nature",
    trl.trl_ledger_id AS "Ledger",
    trl.trl_remarks AS "Remarks",
    COALESCE(tax.tax_is_active, trl.trl_is_active) AS "Is Active",
    COALESCE(tax.tax_is_deleted, trl.trl_is_deleted) AS "Is Deleted",
    COALESCE(tax.tax_created_on, trl.trl_created_on) AS "Created On",
    COALESCE(tax.tax_created_by, trl.trl_created_by) AS "Created By"
FROM inventory.tax_rate_master tax
LEFT JOIN inventory.tax_rate_ledger trl ON trl.trl_tax_id = tax.tax_id;$seed$)
    ,(97 , 'Receipt'                    , 'transaction', NULL       , true, NULL, NULL)
    ,(98 , 'Posting Ledger Map'         , 'master'     , NULL       , true, NULL, $seed$SELECT
    m.alm_role AS "Role",
    r.alr_label AS "Role Name",
    m.alm_ledger_id AS "Ledger",
    m.alm_is_active AS "Is Active",
    m.alm_is_deleted AS "Is Deleted",
    m.alm_remarks AS "Remarks"
FROM accounts.acc_ledger_map m
JOIN accounts.acc_ledger_role r ON r.alr_role = m.alm_role;$seed$)
    ,(99 , 'Delivery Challan'           , 'transaction', NULL       , true, NULL, NULL)
    ,(100, 'DC Return'                  , 'transaction', NULL       , true, NULL, NULL)
    ,(101, 'Sale Return'                , 'transaction', NULL       , true, NULL, NULL)
    ,(102, 'Temporary Credit'           , 'transaction', NULL       , true, NULL, NULL)
    ,(103, 'Sales Order'                , 'transaction', NULL       , true, NULL, NULL)
    ,(104, 'Voucher Register'           , 'transaction', NULL       , true, NULL, NULL)
    ,(105, 'Payment'                    , 'transaction', NULL       , true, NULL, NULL)
    ,(106, 'Stock Adjustment'           , 'transaction', NULL       , true, NULL, NULL)
    ,(116, 'App Theme Master'           , 'master'     , NULL       , true, NULL, $seed$SELECT
    thm_name AS "Theme",
    thm_base AS "Base",
    thm_tokens AS "Colour Tokens",
    thm_is_default AS "Default",
    thm_is_active AS "Is Active",
    thm_is_deleted AS "Is Deleted",
    thm_remarks AS "Remarks",
    thm_created_on AS "Created On",
    thm_created_by AS "Created By",
    thm_modified_on AS "Modified On",
    thm_modified_by AS "Modified By"
FROM public.app_theme_master;$seed$)
    ,(118, 'App Theme Template'         , 'master'     , NULL       , true, NULL, $seed$SELECT
    tpl_name AS "Template",
    encode(sha256(convert_to(tpl_qss, 'UTF8')), 'hex') AS "Stylesheet Hash",
    octet_length(tpl_qss) AS "Stylesheet Size",
    array_length(string_to_array(tpl_qss, chr(10)), 1) AS "Stylesheet Lines",
    tpl_remarks AS "Remarks",
    tpl_is_active AS "Is Active",
    tpl_is_deleted AS "Is Deleted",
    tpl_created_on AS "Created On",
    tpl_created_by AS "Created By"
FROM public.app_theme_template;$seed$)
    ,(140, 'GST Provider'               , 'master'     , NULL       , true, NULL, NULL)
    ,(141, 'GST Provider Service'       , 'master'     , NULL       , true, NULL, NULL)
    ,(142, 'GST Provider Error Map'     , 'master'     , NULL       , true, NULL, NULL)
    ,(143, 'GST Provider Endpoint'      , 'master'     , NULL       , true, NULL, NULL)
    ,(144, 'GST Provider Field Map'     , 'master'     , NULL       , true, NULL, NULL)
    ,(145, 'GST Provider Account'       , 'master'     , NULL       , true, NULL, NULL)
    ,(146, 'GST Company Credential'     , 'master'     , NULL       , true, NULL, NULL)
    ,(147, 'Till Masters'               , 'master'     , NULL       , true, NULL, NULL)
    ,(148, 'Expense Voucher'            , 'transaction', NULL       , true, NULL, NULL)
    ,(149, 'Tender Detail'              , 'transaction', NULL       , true, NULL, NULL)
    ,(153, 'Item Size Master'           , 'master'     , NULL       , true, NULL, NULL)
    ,(156, 'Item Colour Master'         , 'master'     , NULL       , true, NULL, NULL)
    ,(160, 'purchase order'             , 'transaction', NULL       , true, NULL, NULL)
    ,(161, 'Vehicle Master'             , 'master'     , 'TRANSPORT', true, NULL, $seed$SELECT
    veh_company_id AS "Company ID",
    veh_branch_id AS "Home Branch ID",
    veh_vehicle_no AS "Vehicle No",
    veh_type AS "Type",
    veh_description AS "Description",
    veh_capacity_kg AS "Capacity (kg)",
    veh_is_own AS "Own Vehicle",
    veh_transporter_id AS "Transporter ID",
    veh_driver_id AS "Driver ID",
    veh_is_active AS "Is Active",
    veh_is_deleted AS "Is Deleted",
    veh_created_on AS "Created On",
    veh_created_by AS "Created By"
FROM public.vehicle_master;$seed$)
    ,(162, 'Transporter Master'         , 'master'     , 'TRANSPORT', true, NULL, $seed$SELECT
    trn_company_id AS "Company ID",
    trn_code AS "Code",
    trn_name AS "Name",
    trn_gstin AS "GSTIN / TRANSIN",
    trn_is_enrolment_id AS "Is TRANSIN",
    trn_mode AS "Mode",
    trn_ledger_id AS "Ledger ID",
    trn_phone AS "Phone",
    trn_email AS "Email",
    trn_addr AS "Address",
    trn_place AS "Place",
    trn_pin AS "PIN",
    trn_state_code AS "State Code",
    trn_remarks AS "Remarks",
    trn_is_active AS "Is Active",
    trn_is_deleted AS "Is Deleted",
    trn_created_on AS "Created On",
    trn_created_by AS "Created By"
FROM public.transporter_master;$seed$)
    ,(163, 'Voucher Types'              , 'master'     , NULL       , true, NULL, $seed$SELECT
    vchr_type_code AS "Code",
    vchr_type_name AS "Name",
    vchr_type_short AS "Abbreviation",
    vchr_parent_id AS "Base Type ID",
    vchr_company_id AS "Company ID",
    vchr_numbering_mode AS "Method",
    vchr_no_prefix AS "Prefix",
    vchr_no_suffix AS "Suffix",
    vchr_no_width AS "Width",
    vchr_reset_freq AS "Restart",
    vchr_start_no AS "Starting No",
    vchr_print_title AS "Print Title",
    vchr_print_purpose_id AS "Print Design ID",
    vchr_print_after_post AS "Print After Posting",
    vchr_sort_order AS "Sort Order",
    vchr_is_active AS "Is Active",
    vchr_tally_voucher_type_name AS "Tally Voucher Type",
    vchr_delivery_mode AS "Delivery Mode",
    vchr_created_on AS "Created On",
    vchr_created_by AS "Created By"
FROM accounts.acc_voucher_types;$seed$)
    ,(164, 'Delivery Note'              , 'transaction', 'SALES'    , true, NULL, $seed$SELECT
    sdn_refno AS "Note No",
    sdn_date AS "Date",
    sdn_datetime AS "Goods Left At",
    sdn_status AS "Status",
    sdn_godown_id AS "Godown ID",
    sdn_mode AS "Mode",
    sdn_vehicle_id AS "Vehicle ID",
    sdn_vehicle_no AS "Vehicle No",
    sdn_driver_id AS "Driver ID",
    sdn_supervisor_id AS "Supervisor ID",
    sdn_loadman_id AS "Loadman IDs",
    sdn_collected_by AS "Collected By",
    sdn_collector_phone AS "Collector Phone",
    sdn_tot_lines AS "Lines",
    sdn_tot_qty AS "Packages",
    sdn_tot_weight_kg AS "Weight (kg)",
    sdn_bill_count AS "Bills",
    sdn_overrides AS "Overrides",
    sdn_cancel_reason AS "Cancel Reason",
    sdn_remarks AS "Remarks",
    sdn_revision_no AS "Revision",
    sdn_device_id AS "Device ID",
    sdn_posted_on AS "Posted On",
    sdn_posted_by AS "Posted By",
    sdn_cancelled_on AS "Cancelled On",
    sdn_cancelled_by AS "Cancelled By",
    sdn_created_on AS "Created On",
    sdn_created_by AS "Created By",
    sdn_modified_on AS "Modified On",
    sdn_modified_by AS "Modified By"
FROM sales.sale_delivery_note;$seed$)
    ,(165, 'WhatsApp'                   , 'settings'   , NULL       , true, NULL, NULL)
    ,(166, 'Item Customer Rate Master'  , 'master'     , NULL       , true, NULL, $seed$SELECT
    csr_branch_id AS "Branch ID",
    csr_customer_id AS "Customer ID",
    csr_unit_rate_id AS "Unit Rate ID",
    csr_rate_type AS "Rate Type",
    csr_item_rate AS "Item Rate",
    csr_disc_perc AS "Discount %",
    csr_disc_qty AS "Discount Qty",
    csr_price_level AS "Price Level",
    csr_valid_from AS "Valid From",
    csr_valid_to AS "Valid To",
    csr_priority AS "Priority",
    csr_is_active AS "Is Active",
    csr_is_deleted AS "Is Deleted",
    csr_created_on AS "Created On",
    csr_created_by AS "Created By",
    csr_uploaded_at AS "Uploaded At",
    csr_uploaded_by AS "Uploaded By",
    csr_remarks AS "Remarks"
FROM sales.cust_item_rates;$seed$)
    ,(167, 'Item Tax History'           , 'master'     , NULL       , true, NULL, $seed$SELECT
    ith_item_id AS "Item ID",
    ith_tax_id AS "Tax ID",
    ith_effective_from AS "Effective From",
    ith_effective_to AS "Effective To",
    ith_reason AS "Reason",
    ith_created_on AS "Created On",
    ith_created_by AS "Created By"
FROM inventory.item_tax_history;$seed$)
    ,(168, 'Stock Track Preset'         , 'master'     , 'INVENTORY', true, NULL, $seed$SELECT
    spt_code AS "Code",
    spt_name AS "Name",
    spt_description AS "Description",
    spt_company_id AS "Company ID",
    spt_sort_order AS "Sort Order",
    spt_track_batch AS "Track Batch",
    spt_track_expiry AS "Track Expiry",
    spt_track_mrp AS "Track MRP",
    spt_track_sale_price AS "Track Sale Price",
    spt_track_serial AS "Track Serial No",
    spt_track_supplier AS "Track Supplier",
    spt_valuation_method AS "Valuation",
    spt_issue_strategy AS "Issue Order",
    spt_allow_negative AS "Negative Stock",
    spt_shelf_life_days AS "Shelf Life Days",
    spt_near_expiry_days AS "Near Expiry Warning Days",
    spt_ageing_basis AS "Ageing Basis",
    spt_block_expired_sale AS "Do Not Sell Expired Stock",
    spt_remarks AS "Remarks",
    spt_is_active AS "Is Active",
    spt_is_deleted AS "Is Deleted",
    spt_created_on AS "Created On",
    spt_created_by AS "Created By"
FROM stock.stock_track_preset;$seed$)
    ,(169, 'Stock Reason Master'        , 'master'     , 'INVENTORY', true, NULL, $seed$SELECT
    srm_code AS "Code",
    srm_name AS "Name",
    srm_company_id AS "Company ID",
    srm_direction AS "Way",
    srm_sort_order AS "Sort Order",
    srm_allowed_txn_types AS "Used On",
    srm_gl_ledger_id AS "Ledger",
    srm_require_remarks AS "Remarks Required",
    srm_remarks AS "Notes",
    srm_is_active AS "Is Active",
    srm_is_deleted AS "Is Deleted",
    srm_created_on AS "Created On",
    srm_created_by AS "Created By"
FROM stock.stock_reason_master;$seed$)
    ,(170, 'Item Revision'              , 'transaction', 'INVENTORY', true, NULL, NULL)
    ,(171, 'Stock Conversion'           , 'transaction', 'INVENTORY', true, NULL, NULL)
ON CONFLICT (screen_id) DO NOTHING;

-- 172 by name as well: the server finds this screen by its name and makes it on the first save
-- of a purchase bill, so a shop may have it under another id. A second row of the name would
-- hide the revisions kept under the first.
INSERT INTO audit.audit_screen
    (screen_id, screen_name, screen_type, screen_module, screen_status, screen_created_by, screen_audit_sql)
SELECT 172, 'purchase invoice', 'transaction', 'PURCHASE', true, NULL, NULL
 WHERE NOT EXISTS (SELECT 1 FROM audit.audit_screen s WHERE s.screen_name = 'purchase invoice')
ON CONFLICT (screen_id) DO NOTHING;

-- Coupons (menu 326, 20261225233000_coupons_step2_screen).
INSERT INTO audit.audit_screen
    (screen_id, screen_name, screen_type, screen_module, screen_status, screen_created_by, screen_audit_sql)
VALUES (174, 'Coupons', 'master', 'SALES', true, NULL, NULL)
ON CONFLICT (screen_id) DO NOTHING;

-- Salesman Commission Scheme (menu 332, 20261226180000_salesman_comm_scheme). By name as well, like 172.
INSERT INTO audit.audit_screen
    (screen_id, screen_name, screen_type, screen_module, screen_status, screen_created_by, screen_audit_sql)
SELECT 175, 'Salesman Commission Scheme', 'master', 'SALES', true, NULL, NULL
 WHERE NOT EXISTS (SELECT 1 FROM audit.audit_screen s WHERE lower(s.screen_name) = 'salesman commission scheme')
ON CONFLICT (screen_id) DO NOTHING;

-- Keep the identity sequence ahead of the seeded ids, so the next row created from
-- the UI does not collide with one of them.
SELECT setval(
    pg_get_serial_sequence('audit.audit_screen', 'screen_id'),
    (SELECT GREATEST(COALESCE(MAX(screen_id), 0), 1) FROM audit.audit_screen),
    true
);

COMMIT;
