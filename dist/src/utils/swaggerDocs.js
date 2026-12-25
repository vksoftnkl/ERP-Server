"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.swaggerModuleDocuments = void 0;
const audit_log_module_1 = require("../modules/audit-log/audit-log.module");
const sequence_module_1 = require("../common/Sequence/sequence.module");
const account_ledger_masters_module_1 = require("../modules/accountsModule/accountLedgerMasters/account-ledger-masters.module");
const acc_group_master_module_1 = require("../modules/accountsModule/accGroupMaster/acc-group-master.module");
const ledger_bank_account_module_1 = require("../modules/accountsModule/ledgerBankAccount/ledger-bank-account.module");
const branch_master_module_1 = require("../modules/settings/branchMaster/branch-master.module");
const company_group_master_module_1 = require("../modules/accountsModule/companyGroupMaster/company-group-master.module");
const company_master_module_1 = require("../modules/settings/companyMaster/company-master.module");
const app_theme_module_1 = require("../modules/settings/appTheme/app-theme.module");
const gst_module_1 = require("../modules/gst/gst.module");
const employee_department_master_module_1 = require("../modules/settings/employeeDepartmentMaster/employee-department-master.module");
const employee_designation_master_module_1 = require("../modules/settings/employeeDesignationMaster/employee-designation-master.module");
const employee_master_module_1 = require("../modules/settings/employeeMaster/employee-master.module");
const user_administration_module_1 = require("../modules/settings/userAdministration/user-administration.module");
const app_settings_module_1 = require("../modules/settings/appSettings/app-settings.module");
const print_template_assignment_module_1 = require("../modules/settings/print-template-assignment/print-template-assignment.module");
const print_template_module_1 = require("../modules/settings/print-template/print-template.module");
const ledger_shipping_address_module_1 = require("../modules/accountsModule/ledgerShippingAddress/ledger-shipping-address.module");
const tender_master_module_1 = require("../modules/accountsModule/tenderMaster/tender-master.module");
const tender_type_master_module_1 = require("../modules/accountsModule/tenderTypeMaster/tender-type-master.module");
const tender_detail_module_1 = require("../modules/accountsModule/tenderDetail/tender-detail.module");
const transaction_module_1 = require("../modules/accountsModule/transaction/transaction.module");
const opening_balance_module_1 = require("../modules/accountsModule/openingBalance/opening-balance.module");
const receipt_module_1 = require("../modules/accountsModule/receipt/receipt.module");
const payment_module_1 = require("../modules/accountsModule/payment/payment.module");
const expense_module_1 = require("../modules/accountsModule/expense/expense.module");
const tender_settlement_module_1 = require("../modules/accountsModule/tenderSettlement/tender-settlement.module");
const cheques_module_1 = require("../modules/accountsModule/cheques/cheques.module");
const vouchers_module_1 = require("../modules/accountsModule/vouchers/vouchers.module");
const issued_cheques_module_1 = require("../modules/accountsModule/issuedCheques/issued-cheques.module");
const ledger_map_module_1 = require("../modules/accountsModule/ledgerMap/ledger-map.module");
const auth_module_1 = require("../modules/auth/auth.module");
const area_module_1 = require("../modules/sales/area/area.module");
const sale_freight_charges_module_1 = require("../modules/sales/sale-freight-charges/sale-freight-charges.module");
const sale_loading_charges_module_1 = require("../modules/sales/sale-loading-charges/sale-loading-charges.module");
const city_module_1 = require("../modules/sales/city/city.module");
const sale_agent_module_1 = require("../modules/sales/sale-agent/sale-agent.module");
const customer_group_module_1 = require("../modules/sales/customer-group/customer-group.module");
const customer_module_1 = require("../modules/sales/customer/customer.module");
const quotation_module_1 = require("../modules/sales/quotation/quotation.module");
const bill_module_1 = require("../modules/sales/bill/bill.module");
const sale_order_module_1 = require("../modules/sales/sale-order/sale-order.module");
const delivery_challan_module_1 = require("../modules/sales/delivery-challan/delivery-challan.module");
const dc_return_module_1 = require("../modules/sales/dc-return/dc-return.module");
const sale_return_module_1 = require("../modules/sales/sale-return/sale-return.module");
const temp_credit_module_1 = require("../modules/sales/temp-credit/temp-credit.module");
const txn_hold_module_1 = require("../modules/sales/txn-hold/txn-hold.module");
const grid_details_module_1 = require("../modules/grid-details/grid-details.module");
const dropdown_details_module_1 = require("../modules/dropdown-details/dropdown-details.module");
const health_module_1 = require("../modules/health/health.module");
const app_version_module_1 = require("../modules/app-version/app-version.module");
const items_cust_rates_master_module_1 = require("../modules/items-cust-rates-master/items-cust-rates-master.module");
const item_price_details_module_1 = require("../modules/Inventory/item-price-details/item-price-details.module");
const users_module_1 = require("../modules/users/users.module");
const master_lookup_module_1 = require("../modules/master-lookup/master-lookup.module");
const batch_prefix_module_1 = require("../modules/master/batch-prefix/batch-prefix.module");
const charge_master_module_1 = require("../modules/master/charge-master/charge-master.module");
const charge_detail_module_1 = require("../modules/master/charge-detail/charge-detail.module");
const supplier_group_module_1 = require("../modules/purchase/supplier-group/supplier-group.module");
const suppliers_module_1 = require("../modules/purchase/suppliers/suppliers.module");
const state_module_1 = require("../modules/sales/state/state.module");
const bank_list_module_1 = require("../modules/fixed/bank-list/bank-list.module");
const device_list_master_module_1 = require("../modules/fixed/device-list-master/device-list-master.module");
const menu_master_module_1 = require("../modules/fixed/menu-master/menu-master.module");
const price_level_master_module_1 = require("../modules/fixed/price-level-master/price-level-master.module");
const hsn_code_master_module_1 = require("../modules/fixed/hsn-code-master/hsn-code-master.module");
const state_code_master_module_1 = require("../modules/fixed/state-code-master/state-code-master.module");
const ui_table_master_module_1 = require("../modules/fixed/ui-table-master/ui-table-master.module");
const user_login_sessions_module_1 = require("../modules/fixed/user-login-sessions/user-login-sessions.module");
const stock_adj_reasons_module_1 = require("../modules/fixed/stock-adj-reasons/stock-adj-reasons.module");
const stock_track_presets_module_1 = require("../modules/stocks/stock-track-presets/stock-track-presets.module");
const ageing_slabs_module_1 = require("../modules/stocks/ageing-slabs/ageing-slabs.module");
const opening_stock_voucher_module_1 = require("../modules/stocks/opening-stock-voucher/opening-stock-voucher.module");
const physical_stock_voucher_module_1 = require("../modules/stocks/physical-stock-voucher/physical-stock-voucher.module");
const stock_transfer_module_1 = require("../modules/stocks/stock-transfer/stock-transfer.module");
const selling_price_bulk_module_1 = require("../modules/stocks/selling-price-bulk/selling-price-bulk.module");
const item_recipe_module_1 = require("../modules/Inventory/item-recipe/item-recipe.module");
const promotion_loyalty_points_module_1 = require("../modules/sales/loyalty/promotion-loyalty-points.module");
const promotion_scheme_module_1 = require("../modules/sales/promotion-scheme/promotion-scheme.module");
const items_group_master_module_1 = require("../modules/Inventory/items-group-master/items-group-master.module");
const items_brand_master_module_1 = require("../modules/Inventory/items-brand-master/items-brand-master.module");
const items_section_master_module_1 = require("../modules/Inventory/items-section-master/items-section-master.module");
const items_category_master_module_1 = require("../modules/Inventory/items-category-master/items-category-master.module");
const units_master_module_1 = require("../modules/Inventory/units-master/units-master.module");
const tax_rate_master_module_1 = require("../modules/Inventory/tax-rate-master/tax-rate-master.module");
const items_price_master_module_1 = require("../modules/Inventory/items-price-master/items-price-master.module");
const item_unit_conversion_module_1 = require("../modules/Inventory/item-unit-conversion/item-unit-conversion.module");
const items_reorder_master_module_1 = require("../modules/Inventory/items-reorder-master/items-reorder-master.module");
const items_qty_price_master_module_1 = require("../modules/Inventory/items-qty-price-master/items-qty-price-master.module");
const items_tax_history_master_module_1 = require("../modules/Inventory/items-tax-history-master/items-tax-history-master.module");
const items_master_module_1 = require("../modules/Inventory/items-master/items-master.module");
const items_ean_code_master_module_1 = require("../modules/Inventory/items-ean-code-master/items-ean-code-master.module");
const items_gst_units_master_module_1 = require("../modules/Inventory/items-gst-units-master/items-gst-units-master.module");
const godowns_master_module_1 = require("../modules/Inventory/godowns-master/godowns-master.module");
const itemStockBalanceModule_1 = require("../modules/stocks/itemstockbalance/itemStockBalanceModule");
const itemBatchStockModule_1 = require("../modules/stocks/itembatchstock/itemBatchStockModule");
const print_render_module_1 = require("../modules/settings/print-render/print-render.module");
const widget_master_module_1 = require("../modules/master/widget-master/widget-master.module");
const configured_grid_sql_module_1 = require("../common/configured-grid-sql/configured-grid-sql.module");
const ledger_statement_module_1 = require("../modules/reports/ledger-statement/ledger-statement.module");
const gstin_lookup_module_1 = require("../modules/settings/gstinLookup/gstin-lookup.module");
const loyalty_members_module_1 = require("../modules/sales/loyalty/members/loyalty-members.module");
const loyalty_status_module_1 = require("../modules/reports/loyalty-status/loyalty-status.module");
const party_outstanding_module_1 = require("../modules/reports/party-outstanding/party-outstanding.module");
const day_summary_module_1 = require("../modules/reports/day-summary/day-summary.module");
const till_module_1 = require("../modules/till/till.module");
const stock_adjustment_module_1 = require("../modules/stocks/stock-adjustment/stock-adjustment.module");
const stock_posting_module_1 = require("../modules/stocks/posting/stock-posting.module");
const txn_status_module_1 = require("../modules/txn-status/txn-status.module");
const error_messages_module_1 = require("../modules/error-messages/error-messages.module");
const mobile_customer_module_1 = require("../mobile-modules/customer/mobile-customer.module");
const mobile_item_module_1 = require("../mobile-modules/item/mobile-item.module");
const mobile_order_module_1 = require("../mobile-modules/order/mobile-order.module");
const mobile_cleaning_module_1 = require("../mobile-modules/cleaning/mobile-cleaning.module");
const mobile_visit_module_1 = require("../mobile-modules/visit/mobile-visit.module");
const mobile_bill_module_1 = require("../mobile-modules/bill/mobile-bill.module");
const mobile_receipt_module_1 = require("../mobile-modules/receipt/mobile-receipt.module");
const mobile_return_module_1 = require("../mobile-modules/return/mobile-return.module");
const mobile_me_module_1 = require("../mobile-modules/me/mobile-me.module");
const mobile_bank_module_1 = require("../mobile-modules/bank/mobile-bank.module");
const mobile_scheme_module_1 = require("../mobile-modules/scheme/mobile-scheme.module");
exports.swaggerModuleDocuments = [
    {
        path: 'auth',
        title: 'Auth API',
        description: 'Auth module endpoints',
        include: [auth_module_1.AuthModule],
    },
    {
        path: 'health',
        title: 'Health API',
        description: 'Health module endpoints',
        include: [health_module_1.HealthModule],
    },
    {
        path: 'app-version',
        title: 'App Version API',
        description: 'Client build tracking, update check, release registration (Part B Step 2)',
        include: [app_version_module_1.AppVersionModule],
    },
    {
        path: 'users',
        title: 'Users API',
        description: 'Users module endpoints',
        include: [users_module_1.UsersModule],
    },
    {
        path: 'batch-prefixes',
        title: 'Batch Prefix API',
        description: 'Batch prefix module endpoints',
        include: [batch_prefix_module_1.BatchPrefixModule],
    },
    {
        path: 'charges',
        title: 'Charge Master API',
        description: 'Charge master (shared sales/purchase additional charges) endpoints',
        include: [charge_master_module_1.ChargeMasterModule],
    },
    {
        path: 'charge-details',
        title: 'Charge Detail API',
        description: 'Per-document applied charge lines (txn_charge_detail) endpoints',
        include: [charge_detail_module_1.ChargeDetailModule],
    },
    {
        path: 'items-group-master',
        title: 'Item Group API',
        description: 'Item group module endpoints',
        include: [items_group_master_module_1.ItemsGroupMasterModule],
    },
    {
        path: 'items-brand-master',
        title: 'Item Brand API',
        description: 'Item brand module endpoints',
        include: [items_brand_master_module_1.ItemsBrandMasterModule],
    },
    {
        path: 'items-section-master',
        title: 'Item Section API',
        description: 'Item section module endpoints',
        include: [items_section_master_module_1.ItemsSectionMasterModule],
    },
    {
        path: 'items-category-master',
        title: 'Item Category API',
        description: 'Item category module endpoints',
        include: [items_category_master_module_1.ItemsCategoryMasterModule],
    },
    {
        path: 'units-master',
        title: 'Units API',
        description: 'Units module endpoints',
        include: [units_master_module_1.UnitsMasterModule],
    },
    {
        path: 'tax-rates',
        title: 'Tax Rate Master API',
        description: 'GST rate master — the header and its per-rate ledger overrides, saved and read as one ' +
            'payload. Replaces the retired item_tax_master and its /item-taxes routes (retired 2026-09-30).',
        include: [tax_rate_master_module_1.TaxRateMasterModule],
    },
    {
        path: 'item-cust-rates',
        title: 'Item Customer Rates API',
        description: 'Item customer rates module endpoints',
        include: [items_cust_rates_master_module_1.ItemsCustRatesMasterModule],
    },
    {
        path: 'item-prices',
        title: 'Item Prices API',
        description: 'Item prices module endpoints',
        include: [items_price_master_module_1.ItemsPriceMasterModule],
    },
    {
        path: 'item-unit-conversions',
        title: 'Item Unit Conversions API',
        description: 'Item unit conversion module endpoints',
        include: [item_unit_conversion_module_1.ItemUnitConversionModule],
    },
    {
        path: 'item-price-details',
        title: 'Item Price Details API',
        description: 'Item price details module endpoints',
        include: [item_price_details_module_1.ItemPriceDetailsModule],
    },
    {
        path: 'item-reorders',
        title: 'Item Reorders API',
        description: 'Item reorders module endpoints',
        include: [items_reorder_master_module_1.ItemsReorderMasterModule],
    },
    {
        path: 'item-qty-prices',
        title: 'Item Qty Prices API',
        description: 'Item qty prices module endpoints',
        include: [items_qty_price_master_module_1.ItemsQtyPriceMasterModule],
    },
    {
        path: 'item-tax-histories',
        title: 'Item Tax History API',
        description: 'Item tax history module endpoints',
        include: [items_tax_history_master_module_1.ItemsTaxHistoryMasterModule],
    },
    {
        path: 'items',
        title: 'Items API',
        description: 'Items module endpoints',
        include: [items_master_module_1.ItemsMasterModule, item_recipe_module_1.ItemRecipeModule],
    },
    {
        path: 'accounts-group',
        title: 'Account Group API',
        description: 'Account group module endpoints',
        include: [acc_group_master_module_1.AccGroupMasterModule],
    },
    {
        path: 'account-ledger-masters',
        title: 'Account Ledger Masters API',
        description: 'Account ledger masters module endpoints',
        include: [account_ledger_masters_module_1.AccountLedgerMastersModule],
    },
    {
        path: 'ledger-bank-accounts',
        title: 'Ledger Bank Accounts API',
        description: 'Ledger bank accounts module endpoints',
        include: [ledger_bank_account_module_1.LedgerBankAccountModule],
    },
    {
        path: 'ledger-shipping-addresses',
        title: 'Ledger Shipping Addresses API',
        description: 'Ledger shipping address module endpoints',
        include: [ledger_shipping_address_module_1.LedgerShippingAddressModule],
    },
    {
        path: 'branch-master',
        title: 'Branch Master API',
        description: 'Branch master module endpoints',
        include: [branch_master_module_1.BranchMasterModule],
    },
    {
        path: 'company-master',
        title: 'Company Master API',
        description: 'Company master module endpoints',
        include: [company_master_module_1.CompanyMasterModule],
    },
    {
        path: 'app-themes',
        title: 'App Themes API',
        description: 'Company colour themes: named colour tokens per theme, never CSS. /effective is the theme a company is painted in, read by both clients at login and on company switch.',
        include: [app_theme_module_1.AppThemeModule],
    },
    {
        path: 'gst-config',
        title: 'GST Providers & Credentials API',
        description: 'The GSP layer’s masters (notes 79): providers, their services, endpoints, field and error maps, the GSP accounts, and the company credentials with Verify and status. Secrets are write-only: they come back as has* flags, never a value.',
        include: [gst_module_1.GstModule],
    },
    {
        path: 'gstin-lookup',
        title: 'GSTIN Lookup API',
        description: "GET /gst/search — a GSTIN's registered details (legal and trade name, status, registration " +
            'type, state code, PAN, address) through whichever provider the GST Provider screen has ' +
            'switched on for GSTIN_VERIFY. 404 no details, 502 provider failure, 503 switched off',
        include: [gstin_lookup_module_1.GstinLookupModule],
    },
    {
        path: 'company-group-master',
        title: 'Company Group Master API',
        description: 'Company group master module endpoints',
        include: [company_group_master_module_1.CompanyGroupMasterModule],
    },
    {
        path: 'employee-department-master',
        title: 'Employee Department Master API',
        description: 'Employee department master module endpoints',
        include: [employee_department_master_module_1.EmployeeDepartmentMasterModule],
    },
    {
        path: 'employee-designation-master',
        title: 'Employee Designation Master API',
        description: 'Employee designation master module endpoints',
        include: [employee_designation_master_module_1.EmployeeDesignationMasterModule],
    },
    {
        path: 'employee-masters',
        title: 'Employee Master API',
        description: 'Employee master module endpoints',
        include: [employee_master_module_1.EmployeeMasterModule],
    },
    {
        path: 'user-administration',
        title: 'User Administration API',
        description: 'User administration module endpoints — manages UserMaster and UserMenus in a single call',
        include: [user_administration_module_1.UserAdministrationModule],
    },
    {
        path: 'app-settings',
        title: 'App Settings API',
        description: 'Setting overrides (app_setting_value) and the GLOBAL < COMPANY < BRANCH < DEVICE < USER ' +
            'resolver. The catalog (app_setting_def) is maintained in SQL and has no endpoints',
        include: [app_settings_module_1.AppSettingsModule],
    },
    {
        path: 'print-template-assignments',
        title: 'Print Template Assignments API',
        description: 'Which print design wins, and where. One row IS one choice \u2014 there is no is_default ' +
            'flag \u2014 so changing the design for a scope is an update of a single row. Resolution ' +
            'walks narrowest first: counter, then branch, then company, then the every-company ' +
            'default a shipped design may hold',
        include: [print_template_assignment_module_1.PrintTemplateAssignmentModule],
    },
    {
        path: 'print-template',
        title: 'Print Template API',
        description: 'Print template endpoints. One payload carries the design whole — the template, its ' +
            "versions array, and each version's nested datasets array — because a dataset hangs off " +
            'the VERSION, not the template. A published version is never updated: revisions are ' +
            "appended, and publishing moves the template's published pointer",
        include: [print_template_module_1.PrintTemplateModule],
    },
    {
        path: 'print-render',
        title: 'Print Render API',
        description: 'Print render endpoints: preview resolves a template against live data and returns the ' +
            'rendered output, print sends it to a configured provider, and providers lists the ' +
            'output targets available to the caller',
        include: [print_render_module_1.PrintRenderModule],
    },
    {
        path: 'tender-master',
        title: 'Tender Master API',
        description: 'Tender master module endpoints',
        include: [tender_master_module_1.TenderMasterModule],
    },
    {
        path: 'tender-type-masters',
        title: 'Tender Type Master API',
        description: 'Tender type master module endpoints',
        include: [tender_type_master_module_1.TenderTypeMasterModule],
    },
    {
        path: 'tender-details',
        title: 'Tender Detail API',
        description: 'Per-document tender lines (acc_tender_detail) endpoints',
        include: [tender_detail_module_1.TenderDetailModule],
    },
    {
        path: 'transactions',
        title: 'Transaction API',
        description: 'Settlement reads over acc_bill_balance — the unspent credits (ADVANCE / SALES_RETURN) a ' +
            'party holds, which the adjustment panel offers and acc_bill_adjustment is posted from',
        include: [transaction_module_1.TransactionModule],
    },
    {
        path: 'receipts',
        title: 'Receipt API',
        description: 'Money received from a party, split across instruments and allocated due-date-first against ' +
            "their open bills and any credit they hold. One voucher carries today's money; each " +
            'post-dated cheque gets a voucher of its own dated the cheque, and its bills settle on ' +
            'maturity. The remainder is always held as an ADVANCE bill',
        include: [receipt_module_1.ReceiptModule],
    },
    {
        path: 'payments',
        title: 'Payment API',
        description: 'Money paid to a party (menu 100) — the receipt mirrored, the money going OUT. Split across ' +
            'instruments and allocated against the bills we owe them and the debits of ours they hold. ' +
            'A cheque takes the next leaf of our cheque book at post; a post-dated cheque gets a voucher ' +
            'of its own dated the cheque. TDS is seeded server-side from accounts.tds_rates. The ' +
            'remainder is always held as an ADVANCE (DR) bill',
        include: [payment_module_1.PaymentModule],
    },
    {
        path: 'expenses',
        title: 'Expense Voucher API',
        description: 'An expense paid by one or more tenders (ExpV, menu 277): expense-ledger lines, an optional supplier ' +
            'GST bill (input tax + the GSTR-2 row), and the tenders. On a till device the cash is the live ' +
            'session’s drawer; on a back-office device in a till branch it comes from the default safe. ' +
            'DRAFT → POSTED → CANCELLED (a mirror in the Rev series)',
        include: [expense_module_1.ExpenseModule],
    },
    {
        path: 'tender-settlement',
        title: 'Tender Settlement API',
        description: 'Non-cash tender control (menu 278): a card / UPI / wallet provider statement imported with the ' +
            'tender’s column map, matched to our tender rows (reference, approval code, amount + time), posted ' +
            'as one TSet per payout; the not-received rows written off and the unexplained lines resolved ' +
            '(OVERRIDE stands in for their approvals until the approval gate ships)',
        include: [tender_settlement_module_1.TenderSettlementModule],
    },
    {
        path: 'till',
        title: 'Till API',
        description: 'Till management under /till: the business day, the cashier’s session (open, suspend, ' +
            'resume, end billing, count, close, slip check) and the till journal (movements, change, ' +
            'void, offline event batch), judged on menus 272–274; and the till masters — counters, ' +
            'safes, reasons, denominations, approval rules and authorities — each on its own screen’s ' +
            'menu. GETs are never cached. Lists are configured grids, not routes, except ' +
            '/denominations/list',
        include: [till_module_1.TillModule],
    },
    {
        path: 'vouchers',
        title: 'Voucher Register API',
        description: 'One register screen for every accountant voucher — Journal, Contra, Debit Note, Credit ' +
            'Note, Purchase (Accounting), Sales (Accounting), Receipt Voucher, Payment Voucher — and ' +
            'ONE posting routine behind it. The voucher TYPE carries the rules; the client sends only ' +
            'the lines the operator typed and the server works out every tax, TDS and party leg. ' +
            'Thirteen+ routes under /vouchers: the types the caller may view (with rights on each type’s ' +
            'own menu), the ledger picker, a ledger balance, party facts, open bills, tax rates, ' +
            'create (draft), validate (dry), post, cancel (a Rev reversal), delete (draft), get, the ' +
            'Prev / Next walk, and the instruments (tenders) a Receipt Voucher line may come in by — a ' +
            'cheque becomes a HELD row on the Received Cheques screen and a post-dated one a voucher of ' +
            'its own on its date. No list: the F8 list and the exceptions report are registered grids.',
        include: [vouchers_module_1.VouchersModule],
    },
    {
        path: 'cheques',
        title: 'Received Cheques API',
        description: 'A received cheque through HELD -> DEPOSITED -> CLEARED | BOUNCED -> re-presented | ' +
            'REPLACED, or HELD -> RETURNED | CANCELLED. Each step writes one register update, one ' +
            'status-log row and — when money moves — one voucher, never editing a row. The posting ' +
            "mode is honoured per ROW, and Cheques in Hand comes from the cheque's own tender row",
        include: [cheques_module_1.ChequesModule],
    },
    {
        path: 'issued-cheques',
        title: 'Issued Cheques & Cheque Books API',
        description: 'notes (55) — our cheques, handed to suppliers by a Payment Voucher (menu 52). A PmtV cheque ' +
            'line names a cheque BOOK, never a leaf: /vouchers/post takes the next leaf under a lock. ' +
            'An issued cheque is posted when written (DR supplier / CR bank), so presenting it moves no ' +
            'money; returned / stop / void reverse its ONE line through a ChqBnc voucher (bills reopen, ' +
            'the line’s TDS comes back) and the leaf stays used; replace raises a new Payment Voucher on ' +
            'a new leaf. Cheque books: get, create (upsert), close. Lists: grids 120 and 121',
        include: [issued_cheques_module_1.IssuedChequesModule],
    },
    {
        path: 'ledger-map',
        title: 'Posting Ledger Map API',
        description: 'Role -> ledger: the table every posting engine resolves a DISCOUNT_ALLOWED, an OUTPUT_CGST ' +
            'or a ROUND_OFF through. One shared mapping per role, the same for every company; the ' +
            "catalogue of roles is the server's, so a role with no ledger is reported as loudly as a " +
            'mapped one, and a ledger that cannot hold its role is refused when it is typed rather than ' +
            'when money is taken',
        include: [ledger_map_module_1.LedgerMapModule],
    },
    {
        path: 'opening-balances',
        title: 'Opening Balance API',
        description: 'What each balance-sheet ledger was worth on the day the books begin — one row per ledger ' +
            "per company-year in acc_opening_balance, the bill-by-bill breakup that owns a party's " +
            "figure, and the carry-forward that derives one year from the previous year's closings",
        include: [opening_balance_module_1.OpeningBalanceModule],
    },
    {
        path: 'sequences',
        title: 'Sequence API',
        description: 'Sequence module endpoints',
        include: [sequence_module_1.SequenceModule],
    },
    {
        path: 'items-ean-code-master',
        title: 'Item EAN Code API',
        description: 'Item EAN code module endpoints',
        include: [items_ean_code_master_module_1.ItemsEanCodeMasterModule],
    },
    {
        path: 'items-gst-units-master',
        title: 'Item GST Units API',
        description: 'Item GST units module endpoints',
        include: [items_gst_units_master_module_1.ItemsGstUnitsMasterModule],
    },
    {
        path: 'godowns-master',
        title: 'Godowns API',
        description: 'Godowns module endpoints',
        include: [godowns_master_module_1.GodownsMasterModule],
    },
    {
        path: 'item-stock-balance',
        title: 'Item Stock Balance API',
        description: 'Item stock balance lookup endpoints',
        include: [itemStockBalanceModule_1.ItemStockBalanceModule],
    },
    {
        path: 'item-batch-stock',
        title: 'Item Batch Stock API',
        description: 'Item batch stock lookup endpoints',
        include: [itemBatchStockModule_1.ItemBatchStockModule],
    },
    {
        path: 'promotion-loyalty-points',
        title: 'Promotion Loyalty Points API',
        description: 'Single-call loyalty scheme endpoints with nested branches, parties, items, earn slabs ' +
            'and gifts',
        include: [promotion_loyalty_points_module_1.PromotionLoyaltyPointsModule],
    },
    {
        path: 'loyalty-members',
        title: 'Loyalty Members API',
        description: 'The Loyalty Status screen’s actions on one member (menu 79): change status, adjust ' +
            'points and read the status trail. Edit rights for both actions, delete as well for a ' +
            'forced close, view for the history',
        include: [loyalty_members_module_1.LoyaltyMembersModule],
    },
    {
        path: 'promotion-scheme',
        title: 'Promotion Scheme API',
        description: 'Promotion scheme header endpoints plus the branch, party, item and slab scope grids saved ' +
            'a page of rows at a time',
        include: [promotion_scheme_module_1.PromotionSchemeModule],
    },
    {
        path: 'grid-details',
        title: 'Grid Details API',
        description: 'Grid details module endpoints',
        include: [grid_details_module_1.GridDetailsModule],
    },
    {
        path: 'configured-grid-sql',
        title: 'Configured Grid SQL API',
        description: "Configured grid endpoints: fetch a grid's columns by grid id, and run its stored base " +
            'SQL to return rows plus column styles',
        include: [configured_grid_sql_module_1.ConfiguredGridSqlModule],
    },
    {
        path: 'widget-masters',
        title: 'Widget Master API',
        description: 'Dashboard widget master endpoints: create (single and bulk), fetch, per-user config, ' +
            'visibility toggle, and delete',
        include: [widget_master_module_1.WidgetMasterModule],
    },
    {
        path: 'dropdown-details',
        title: 'Dropdown Details API',
        description: 'Dropdown details module endpoints',
        include: [dropdown_details_module_1.DropdownDetailsModule],
    },
    {
        path: 'master-lookups',
        title: 'Master Lookup API',
        description: 'Centralized id-name lookup endpoints for accounts and master modules',
        include: [master_lookup_module_1.MasterLookupModule],
    },
    {
        path: 'supplier-groups',
        title: 'Supplier Groups API',
        description: 'Supplier groups module endpoints',
        include: [supplier_group_module_1.SupplierGroupModule],
    },
    {
        path: 'suppliers',
        title: 'Suppliers API',
        description: 'Suppliers module endpoints',
        include: [suppliers_module_1.SuppliersModule],
    },
    {
        path: 'areas',
        title: 'Areas API',
        description: 'Areas module endpoints',
        include: [area_module_1.AreaModule],
    },
    {
        path: 'sale-freight-charges',
        title: 'Sale Freight Charges API',
        description: 'Sale freight charges module endpoints',
        include: [sale_freight_charges_module_1.SaleFreightChargeModule],
    },
    {
        path: 'sale-loading-charges',
        title: 'Sale Loading Charges API',
        description: 'Sale loading charges module endpoints',
        include: [sale_loading_charges_module_1.SaleLoadingChargeModule],
    },
    {
        path: 'cities',
        title: 'Cities API',
        description: 'Cities module endpoints',
        include: [city_module_1.CityModule],
    },
    {
        path: 'sale-agents',
        title: 'Sale Agents API',
        description: 'Sale agents module endpoints',
        include: [sale_agent_module_1.SaleAgentModule],
    },
    {
        path: 'states',
        title: 'States API',
        description: 'States module endpoints',
        include: [state_module_1.StateModule],
    },
    {
        path: 'customers',
        title: 'Customers API',
        description: 'Customers module endpoints',
        include: [customer_module_1.CustomerModule],
    },
    {
        path: 'mobile-customers',
        title: 'Mobile Customers API',
        description: 'React Native app, /mobile/customers/*: paged list with search, filter chips (ALL / ' +
            'OUTSTANDING / UNREGISTERED / INACTIVE), chip counts and the closing balance in the login ' +
            'company; form options; get; create; PUT update; delete-check; delete. Writes go through ' +
            'the desktop Customer service (same linked ledger, rules and CUSTOMER_* codes). Not cached',
        include: [mobile_customer_module_1.MobileCustomerModule],
    },
    {
        path: 'mobile-items',
        title: 'Mobile Items API',
        description: 'React Native app, /mobile/items/*: options (companies, item groups, brands, price ' +
            'levels without Cost) and the paged list of items orderable for a company, with each ' +
            "unit's iucId, factor, prices of levels 1-4, MRP, minimum, loading / freight charge " +
            '(picked as /master-lookups/item-price picks them) and free saleable stock. No cost price',
        include: [mobile_item_module_1.MobileItemModule],
    },
    {
        path: 'mobile-orders',
        title: 'Mobile Orders API',
        description: 'React Native app, /mobile/orders/create: upload one sale order with its lines (the ' +
            'desktop so* / soi* payload). The server fills device (registered phone), branch, acc ' +
            'year and number; saved DRAFT; safe to resend (soClientUuid)',
        include: [mobile_order_module_1.MobileOrderModule],
    },
    {
        path: 'mobile-visits',
        title: 'Mobile Visits API',
        description: 'React Native app, /mobile/visits/create: a salesman check-in at a customer (reason ' +
            'code, remarks, GPS fix, visit time) into sales.customer_visit; safe to resend (cvClientUuid)',
        include: [mobile_visit_module_1.MobileVisitModule],
    },
    {
        path: 'mobile-cleaning',
        title: 'Mobile Cleaning API',
        description: 'Shop app, /mobile/cleaning/*: open (birds, staff, godowns and the day of the phone\'s ' +
            'branch) and save (one cleaning, posted; safe to resend).',
        include: [mobile_cleaning_module_1.MobileCleaningModule],
    },
    {
        path: 'mobile-bills',
        title: 'Mobile Bills API',
        description: 'React Native app, /mobile/bills/*: options (the branch the phone bills in and its ' +
            'godowns) and create: one credit bill with its lines (the desktop sb* / sbi* payload, ' +
            "sbiGodownId per line), saved AND posted in one call through the desktop's save-and-post; " +
            "VK Nex numbers it (the phone's number rides in sbUsrRefno); safe to resend (sbClientUuid)",
        include: [mobile_bill_module_1.MobileBillModule],
    },
    {
        path: 'mobile-receipts',
        title: 'Mobile Receipts API',
        description: 'React Native app, /mobile/receipts/*: options (the branch, the tenders a salesman may ' +
            "collect with and the receipt rules), open-bills (every customer's open bills, paged, in " +
            'open-items order, with PPD steps; withCredits adds the held credits), create: the money ' +
            "collected from one customer, saved AND posted in one call through the desktop's " +
            'save-and-post, as the phone settled it (bills moved since Sync adjusted, never refused) or ' +
            'oldest bills first for older phones; safe to resend (avhClientUuid); and status: what ' +
            "became of this phone's receipts and cheques since a time",
        include: [mobile_receipt_module_1.MobileReceiptModule],
    },
    {
        path: 'mobile-returns',
        title: 'Mobile Returns API',
        description: 'React Native app, /mobile/returns/*: options (branch, SALE_RETURN reasons, godowns, return ' +
            "settings, the login's menu-13 rights), bill-lines (posted bills of the branch over the bill " +
            "window, every customer, paged, with the desktop's qty left per line), create: one sale return " +
            'saved through the desktop and posted at once (POSTED, or the DRAFT kept HELD / SENT_BACK); ' +
            'safe to resend (srClientUuid); delete (a DRAFT the phone sent) and status: what became of ' +
            "this phone's returns since a time",
        include: [mobile_return_module_1.MobileReturnModule],
    },
    {
        path: 'mobile-me',
        title: 'Mobile Me API',
        description: 'React Native app, /mobile/me: the signed-in login, its employee (the receipt collector) ' +
            'and its rights on menus 11 / 12 / 99, keyed by menu id. Not cached',
        include: [mobile_me_module_1.MobileMeModule],
    },
    {
        path: 'mobile-banks',
        title: 'Mobile Banks API',
        description: 'React Native app, /mobile/banks/list: the banks a phone cheque can be drawn on ' +
            '(fixed.bank_master, active, by name) for its Bank dropdown, read at Sync and kept for ' +
            'offline use; the name goes as tdBankName. Needs a registered phone. Not cached',
        include: [mobile_bank_module_1.MobileBankModule],
    },
    {
        path: 'mobile-schemes',
        title: 'Mobile Schemes API',
        description: 'React Native app, /mobile/schemes/active: the promotion schemes of a company that the ' +
            "phone's offline offer engine can apply by itself (approved, active, auto-apply, no " +
            'coupon, not ended), each with its live branch, party, item and slab rows, keyed by the ' +
            'VK Nex column names. Read-only, not cached',
        include: [mobile_scheme_module_1.MobileSchemeModule],
    },
    {
        path: 'customer-groups',
        title: 'Customer Groups API',
        description: 'Customer groups module endpoints',
        include: [customer_group_module_1.CustomerGroupModule],
    },
    {
        path: 'quotations',
        title: 'Quotations API',
        description: 'Single-call sale quotation endpoints with nested line items',
        include: [quotation_module_1.QuotationModule],
    },
    {
        path: 'bills',
        title: 'Bills API',
        description: 'Single-call sale bill (tax invoice) endpoints with nested line items',
        include: [bill_module_1.BillModule],
    },
    {
        path: 'sale-orders',
        title: 'Sale Orders API',
        description: 'Single-call sale order endpoints with nested line items, applied charges, tendered ' +
            'advances and advance allocations',
        include: [sale_order_module_1.SaleOrderModule],
    },
    {
        path: 'delivery-challans',
        title: 'Delivery Challans API',
        description: 'Delivery challan endpoints (HANDOVER §4): draft, validate, post, cancel, amend, convert-purpose, transport',
        include: [delivery_challan_module_1.DeliveryChallanModule],
    },
    {
        path: 'dc-returns',
        title: 'DC Returns API',
        description: 'Delivery challan return endpoints (HANDOVER §5)',
        include: [dc_return_module_1.DcReturnModule],
    },
    {
        path: 'sale-returns',
        title: 'Sale Returns API',
        description: 'Sale return / credit note endpoints (HANDOVER §6)',
        include: [sale_return_module_1.SaleReturnModule],
    },
    {
        path: 'temp-credits',
        title: 'Temporary Credits API',
        description: 'Temporary credit follow-up endpoints (HANDOVER §7)',
        include: [temp_credit_module_1.TempCreditModule],
    },
    {
        path: 'txn-holds',
        title: 'Transaction Hold API',
        description: 'Parked (held) transaction endpoints for public.txn_hold',
        include: [txn_hold_module_1.TxnHoldModule],
    },
    {
        path: 'bank-lists',
        title: 'Bank List API',
        description: 'Bank list module endpoints',
        include: [bank_list_module_1.BankListModule],
    },
    {
        path: 'device-list-masters',
        title: 'Device List Master API',
        description: 'Device list master module endpoints',
        include: [device_list_master_module_1.DeviceListMasterModule],
    },
    {
        path: 'menu-master',
        title: 'Menu Master API',
        description: 'Menu hierarchy endpoints for fixed.menu_master',
        include: [menu_master_module_1.MenuMasterModule],
    },
    {
        path: 'price-level-master',
        title: 'Price Level Master API',
        description: 'Price level endpoints for fixed.price_levels',
        include: [price_level_master_module_1.PriceLevelMasterModule],
    },
    {
        path: 'hsn-code-master',
        title: 'HSN Code Master API',
        description: 'HSN code endpoints for fixed.hsn_master',
        include: [hsn_code_master_module_1.HsnCodeMasterModule],
    },
    {
        path: 'state-code-masters',
        title: 'State Code Master API',
        description: 'State code master module endpoints',
        include: [state_code_master_module_1.StateCodeMasterModule],
    },
    {
        path: 'ui-table-master',
        title: 'UI Table Master API',
        description: 'UI table master and columns endpoints',
        include: [ui_table_master_module_1.UiTableMasterModule],
    },
    {
        path: 'user-login-sessions',
        title: 'User Login Sessions API',
        description: 'User login sessions module endpoints',
        include: [user_login_sessions_module_1.UserLoginSessionsModule],
    },
    {
        path: 'stock-adj-reasons',
        title: 'Stock Adj Reasons API',
        description: 'Stock adjustment reasons endpoints for fixed.stock_adj_reasons',
        include: [stock_adj_reasons_module_1.StockAdjReasonsModule],
    },
    {
        path: 'stock-track-presets',
        title: 'Stock Track Presets API',
        description: 'Stock tracking presets from stock.stock_track_preset — the combo behind item_track_preset_id / itg_track_preset_id, and (notes 159) the company\'s own presets: save / deactivate on menu 249',
        include: [stock_track_presets_module_1.StockTrackPresetsModule],
    },
    {
        path: 'ageing-slabs',
        title: 'Ageing Slabs API',
        description: 'The ageing ladder from stock.stock_ageing_slab (notes 159, menu 294): the company\'s own slabs or the shared default, saved whole, reverted whole',
        include: [ageing_slabs_module_1.AgeingSlabsModule],
    },
    {
        path: 'opening-stock',
        title: 'Opening Stock API',
        description: 'Opening stock on the stock voucher engine — stock.stock_voucher OPENING documents, their preflight, post and cancel, and the two go-live reports. There is no opening-stock table: the document IS a stock voucher.',
        include: [opening_stock_voucher_module_1.OpeningStockVoucherModule],
    },
    {
        path: 'physical-stock',
        title: 'Physical Stock API',
        description: 'Physical stock counts on the stock voucher engine — stock.stock_voucher PHYSICAL documents, the count sheet GENERATED from stock_balance, the preflight, post, cancel and the variance report. There is no physical-stock table: the document IS a stock voucher, and the operator types one number per line. Only the difference posts, and a line that agrees writes nothing while the document still closes POSTED.',
        include: [physical_stock_voucher_module_1.PhysicalStockVoucherModule],
    },
    {
        path: 'stock-transfer',
        title: 'Stock Transfer API',
        description: 'Stock transfers on the stock voucher engine — godown → godown and branch → branch, ONE endpoint set and two screens. There is no transfer table: the documents are stock.stock_voucher rows of type TRANSFER_OUT and TRANSFER_IN, plus stock.stock_transit for the inter-branch leg. The engine picks the shape from svh_to_branch_id: same branch writes both ledger rows as a pair and ends POSTED; another branch writes the OUT row plus a transit row per line and ends IN_TRANSIT until the destination receives it. A transfer MOVES existing stock, so every line names the lot it moves and nobody enters a cost — the engine stamps it and it travels. An inter-branch despatch is never POSTED, so a status filter that offers only POSTED loses every transfer in flight.',
        include: [stock_transfer_module_1.StockTransferModule],
    },
    {
        path: 'stock-adjustment',
        title: 'Stock Adjustment API',
        description: 'Stock adjustments on the stock voucher engine (menu 264) — ONE screen with a Type selector ' +
            'for ADJUSTMENT, ISSUE, DAMAGE, EXPIRY_WRITEOFF, re-lot and Move stock: save, get, validate, ' +
            'post, cancel, delete and the pick-stock lookup under /stock/adjustment, plus the ' +
            'stock.stock_reason_master picker and maintenance under /stock/reasons. No list route: the ' +
            'list is grid 122',
        include: [stock_adjustment_module_1.StockAdjustmentModule],
    },
    {
        path: 'stock-admin',
        title: 'Stock Admin API',
        description: 'Two administrative routes over the stock engine, neither a screen: post-missing-vouchers ' +
            'posts the accounts voucher for POSTED OPENING / PHYSICAL documents that have none ' +
            '(idempotent), and balance-assertion re-derives every derived stock figure from its source ' +
            'and reports mismatches without fixing them',
        include: [stock_posting_module_1.StockPostingModule],
    },
    {
        path: 'change-selling-price',
        title: 'Change Selling Price API',
        description: 'Bulk selling-price maintenance over stock.stock_mrp_price — menu 30. One item at one ' +
            'unit can be priced four ways at once (a chain row, a branch override, a bucket row, a ' +
            'headline row), so the grid says which one it is showing (priceSource + priceScope) and ' +
            'the header scope says which one Save will touch. Prices resolve through ' +
            'fn_smp_effective and never through a second implementation here.',
        include: [selling_price_bulk_module_1.SellingPriceBulkModule],
    },
    {
        path: 'reports-ledger-statement',
        title: 'Reports — Ledger Statement API',
        description: 'Read-only Ledger Statement report (menu 258) and Ledger Monthly Summary (menu 144) over ' +
            'the acc_vouchers legs of ONE ledger for ONE period, starting from that year’s ' +
            'acc_opening_balance. Seven GET routes under reports/ledger-statement: the ledger picker, ' +
            'the header panels, the paged voucher grid with running balance, one voucher’s legs, the ' +
            'daily and monthly tabs, and an unpaged export capped at 20,000 rows. Counts POSTED and ' +
            'CANCELLED vouchers (a cancelled pair nets to zero), never DRAFT. Shares no URL, DTO or ' +
            'payload with any other module.',
        include: [ledger_statement_module_1.LedgerStatementModule],
    },
    {
        path: 'reports-day-summary',
        title: 'Reports — Account Day Summary API',
        description: 'Read-only Account Day Summary — the day book (menu 284; 181 Day Book Detail opens it on ' +
            'the Vouchers tab) over the acc_vouchers legs of one company, one branch or all, one day ' +
            'or a range inside one fiscal year. Seven GET routes under reports/day-summary: the type ' +
            'combo, the summary snapshot (tiles, type / money / group grids and checks), the paged ' +
            'voucher list, the day-wise tab, a group’s ledgers, the rows behind a check, and an ' +
            'export capped at 20,000 vouchers. Counts POSTED and CANCELLED vouchers and leaves out a ' +
            'cancelled pair wholly inside the range. Not cached',
        include: [day_summary_module_1.DaySummaryModule],
    },
    {
        path: 'reports-loyalty-status',
        title: 'Reports — Loyalty Status API',
        description: 'Read-only Loyalty Status report (menu 79): nine GET routes under reports/loyalty-status — ' +
            'members, statement, one member, expiring points and their calendar, scheme summary, ' +
            'monthly and gift breakdowns, and an export. companyId is required; branchId absent means ' +
            'every branch. Not cached',
        include: [loyalty_status_module_1.LoyaltyStatusModule],
    },
    {
        path: 'reports-party-outstanding',
        title: 'Reports — Party-wise Outstanding API',
        description: 'Read-only Party-wise Outstanding report (menu 279): nine GET routes under ' +
            'reports/party-outstanding — options, parties, one party, bills, bill-wise, bill history, ' +
            'summary, due calendar and an export. Receivable or Payable, pending as on a date as the ' +
            'books stand today; branchId absent means every branch. Not cached',
        include: [party_outstanding_module_1.ReportsPartyOutstandingModule],
    },
    {
        path: 'txn-status',
        title: 'Transaction Status API',
        description: 'The day-close question answered from public.txn_status_log: every document whose latest ' +
            'status step is still DRAFT, HELD, CONFIRMED or IN_TRANSIT, with counts per module, doc ' +
            'type and status',
        include: [txn_status_module_1.TxnStatusModule],
    },
    {
        path: 'error-messages',
        title: 'Error Messages API',
        description: 'GET /error-messages (notes 120) — the plain wording for every error code from ' +
            'fixed.error_message, for the apps to cache: one language per call (query, else ' +
            'Accept-Language, else en), and `since` = the version held answers `unchanged: true` with ' +
            'no rows. Login only, no menu right',
        include: [error_messages_module_1.ErrorMessagesModule],
    },
    {
        path: 'audit-logs',
        title: 'Audit Log API',
        description: 'Audit log module endpoints',
        include: [audit_log_module_1.AuditLogModule],
    },
];
//# sourceMappingURL=swaggerDocs.js.map