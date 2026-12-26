import { AuditLogModule } from '../modules/audit-log/audit-log.module';
import { SequenceModule } from '../common/Sequence/sequence.module';
import { AccountLedgerMastersModule } from '../modules/accountsModule/accountLedgerMasters/account-ledger-masters.module';
import { AccGroupMasterModule } from '../modules/accountsModule/accGroupMaster/acc-group-master.module';
import { LedgerBankAccountModule } from '../modules/accountsModule/ledgerBankAccount/ledger-bank-account.module';
import { BranchMasterModule } from '../modules/settings/branchMaster/branch-master.module';
import { CompanyGroupMasterModule } from '../modules/accountsModule/companyGroupMaster/company-group-master.module';
import { CompanyMasterModule } from '../modules/settings/companyMaster/company-master.module';
import { AppThemeModule } from '../modules/settings/appTheme/app-theme.module';
import { GstModule } from '../modules/gst/gst.module';
import { EmployeeDepartmentMasterModule } from '../modules/settings/employeeDepartmentMaster/employee-department-master.module';
import { EmployeeDesignationMasterModule } from '../modules/settings/employeeDesignationMaster/employee-designation-master.module';
import { EmployeeMasterModule } from '../modules/settings/employeeMaster/employee-master.module';
import { UserAdministrationModule } from '../modules/settings/userAdministration/user-administration.module';
import { AppSettingsModule } from '../modules/settings/appSettings/app-settings.module';
import { PrintTemplateAssignmentModule } from '../modules/settings/print-template-assignment/print-template-assignment.module';
import { PrintTemplateModule } from '../modules/settings/print-template/print-template.module';
import { LedgerShippingAddressModule } from '../modules/accountsModule/ledgerShippingAddress/ledger-shipping-address.module';
import { TenderMasterModule } from '../modules/accountsModule/tenderMaster/tender-master.module';
import { TenderTypeMasterModule } from '../modules/accountsModule/tenderTypeMaster/tender-type-master.module';
import { TenderDetailModule } from '../modules/accountsModule/tenderDetail/tender-detail.module';
import { TransactionModule } from '../modules/accountsModule/transaction/transaction.module';
import { OpeningBalanceModule } from '../modules/accountsModule/openingBalance/opening-balance.module';
import { ReceiptModule } from '../modules/accountsModule/receipt/receipt.module';
import { PaymentModule } from '../modules/accountsModule/payment/payment.module';
import { ExpenseModule } from '../modules/accountsModule/expense/expense.module';
import { TenderSettlementModule } from '../modules/accountsModule/tenderSettlement/tender-settlement.module';
import { ChequesModule } from '../modules/accountsModule/cheques/cheques.module';
import { VouchersModule } from '../modules/accountsModule/vouchers/vouchers.module';
import { IssuedChequesModule } from '../modules/accountsModule/issuedCheques/issued-cheques.module';
import { LedgerMapModule } from '../modules/accountsModule/ledgerMap/ledger-map.module';
import { AuthModule } from '../modules/auth/auth.module';
import { AreaModule } from '../modules/sales/area/area.module';
import { SaleFreightChargeModule } from '../modules/sales/sale-freight-charges/sale-freight-charges.module';
import { SaleLoadingChargeModule } from '../modules/sales/sale-loading-charges/sale-loading-charges.module';
import { CityModule } from '../modules/sales/city/city.module';
import { SaleAgentModule } from '../modules/sales/sale-agent/sale-agent.module';
import { CustomerGroupModule } from '../modules/sales/customer-group/customer-group.module';
import { CustomerModule } from '../modules/sales/customer/customer.module';
import { QuotationModule } from '../modules/sales/quotation/quotation.module';
import { BillModule } from '../modules/sales/bill/bill.module';
import { SaleOrderModule } from '../modules/sales/sale-order/sale-order.module';
import { DeliveryChallanModule } from '../modules/sales/delivery-challan/delivery-challan.module';
import { DcReturnModule } from '../modules/sales/dc-return/dc-return.module';
import { SaleReturnModule } from '../modules/sales/sale-return/sale-return.module';
import { TempCreditModule } from '../modules/sales/temp-credit/temp-credit.module';
import { TxnHoldModule } from '../modules/sales/txn-hold/txn-hold.module';
import { GridDetailsModule } from '../modules/grid-details/grid-details.module';
import { DropdownDetailsModule } from '../modules/dropdown-details/dropdown-details.module';
import { HealthModule } from '../modules/health/health.module';
import { AppVersionModule } from '../modules/app-version/app-version.module';
import { ItemsCustRatesMasterModule } from '../modules/items-cust-rates-master/items-cust-rates-master.module';
import { ItemPriceDetailsModule } from '../modules/Inventory/item-price-details/item-price-details.module';
import { UsersModule } from '../modules/users/users.module';
import { MasterLookupModule } from '../modules/master-lookup/master-lookup.module';
import { BatchPrefixModule } from '../modules/master/batch-prefix/batch-prefix.module';
import { ChargeMasterModule } from '../modules/master/charge-master/charge-master.module';
import { ChargeDetailModule } from '../modules/master/charge-detail/charge-detail.module';
import { SupplierGroupModule } from '../modules/purchase/supplier-group/supplier-group.module';
import { SuppliersModule } from '../modules/purchase/suppliers/suppliers.module';
import { StateModule } from '../modules/sales/state/state.module';
import { BankListModule } from '../modules/fixed/bank-list/bank-list.module';
import { DeviceListMasterModule } from '../modules/fixed/device-list-master/device-list-master.module';
import { MenuMasterModule } from '../modules/fixed/menu-master/menu-master.module';
import { PriceLevelMasterModule } from '../modules/fixed/price-level-master/price-level-master.module';
import { HsnCodeMasterModule } from '../modules/fixed/hsn-code-master/hsn-code-master.module';
import { StateCodeMasterModule } from '../modules/fixed/state-code-master/state-code-master.module';
import { UiTableMasterModule } from '../modules/fixed/ui-table-master/ui-table-master.module';
import { UserLoginSessionsModule } from '../modules/fixed/user-login-sessions/user-login-sessions.module';
import { StockAdjReasonsModule } from '../modules/fixed/stock-adj-reasons/stock-adj-reasons.module';
import { StockTrackPresetsModule } from '../modules/stocks/stock-track-presets/stock-track-presets.module';
import { AgeingSlabsModule } from '../modules/stocks/ageing-slabs/ageing-slabs.module';
import { OpeningStockVoucherModule } from '../modules/stocks/opening-stock-voucher/opening-stock-voucher.module';
import { PhysicalStockVoucherModule } from '../modules/stocks/physical-stock-voucher/physical-stock-voucher.module';
import { StockTransferModule } from '../modules/stocks/stock-transfer/stock-transfer.module';
import { SellingPriceBulkModule } from '../modules/stocks/selling-price-bulk/selling-price-bulk.module';
import { ItemRecipeModule } from '../modules/Inventory/item-recipe/item-recipe.module';
import { PromotionLoyaltyPointsModule } from '../modules/sales/loyalty/promotion-loyalty-points.module';
import { PromotionSchemeModule } from '../modules/sales/promotion-scheme/promotion-scheme.module';
import { ItemsGroupMasterModule } from 'src/modules/Inventory/items-group-master/items-group-master.module';
import { ItemsBrandMasterModule } from 'src/modules/Inventory/items-brand-master/items-brand-master.module';
import { ItemsSectionMasterModule } from 'src/modules/Inventory/items-section-master/items-section-master.module';
import { ItemsCategoryMasterModule } from 'src/modules/Inventory/items-category-master/items-category-master.module';
import { UnitsMasterModule } from 'src/modules/Inventory/units-master/units-master.module';
import { TaxRateMasterModule } from 'src/modules/Inventory/tax-rate-master/tax-rate-master.module';
import { ItemsPriceMasterModule } from 'src/modules/Inventory/items-price-master/items-price-master.module';
import { ItemUnitConversionModule } from 'src/modules/Inventory/item-unit-conversion/item-unit-conversion.module';
import { ItemsReorderMasterModule } from 'src/modules/Inventory/items-reorder-master/items-reorder-master.module';
import { ItemsQtyPriceMasterModule } from 'src/modules/Inventory/items-qty-price-master/items-qty-price-master.module';
import { ItemsTaxHistoryMasterModule } from 'src/modules/Inventory/items-tax-history-master/items-tax-history-master.module';
import { ItemsMasterModule } from 'src/modules/Inventory/items-master/items-master.module';
import { ItemsEanCodeMasterModule } from 'src/modules/Inventory/items-ean-code-master/items-ean-code-master.module';
import { ItemsGstUnitsMasterModule } from 'src/modules/Inventory/items-gst-units-master/items-gst-units-master.module';
import { GodownsMasterModule } from 'src/modules/Inventory/godowns-master/godowns-master.module';
import { ItemStockBalanceModule } from 'src/modules/stocks/itemstockbalance/itemStockBalanceModule';
import { ItemBatchStockModule } from 'src/modules/stocks/itembatchstock/itemBatchStockModule';
import { PrintRenderModule } from 'src/modules/settings/print-render/print-render.module';
import { WidgetMasterModule } from 'src/modules/master/widget-master/widget-master.module';
import { ConfiguredGridSqlModule } from 'src/common/configured-grid-sql/configured-grid-sql.module';
import { LedgerStatementModule } from 'src/modules/reports/ledger-statement/ledger-statement.module';
import { GstinLookupModule } from '../modules/settings/gstinLookup/gstin-lookup.module';
import { LoyaltyMembersModule } from '../modules/sales/loyalty/members/loyalty-members.module';
import { LoyaltyStatusModule } from '../modules/reports/loyalty-status/loyalty-status.module';
import { ReportsPartyOutstandingModule } from '../modules/reports/party-outstanding/party-outstanding.module';
import { DaySummaryModule } from '../modules/reports/day-summary/day-summary.module';
import { TillModule } from '../modules/till/till.module';
import { StockAdjustmentModule } from '../modules/stocks/stock-adjustment/stock-adjustment.module';
import { StockPostingModule } from '../modules/stocks/posting/stock-posting.module';
import { TxnStatusModule } from '../modules/txn-status/txn-status.module';
import { ErrorMessagesModule } from '../modules/error-messages/error-messages.module';
import { MobileCustomerModule } from '../mobile-modules/customer/mobile-customer.module';
import { MobileItemModule } from '../mobile-modules/item/mobile-item.module';
import { MobileOrderModule } from '../mobile-modules/order/mobile-order.module';
import { MobileCleaningModule } from '../mobile-modules/cleaning/mobile-cleaning.module';
import { MobileMeatCountModule } from '../mobile-modules/meat-count/mobile-meat-count.module';
import { MobileVisitModule } from '../mobile-modules/visit/mobile-visit.module';
import { MobileBillModule } from '../mobile-modules/bill/mobile-bill.module';
import { MobileReceiptModule } from '../mobile-modules/receipt/mobile-receipt.module';
import { MobileReturnModule } from '../mobile-modules/return/mobile-return.module';
import { MobileMeModule } from '../mobile-modules/me/mobile-me.module';
import { MobileBankModule } from '../mobile-modules/bank/mobile-bank.module';
import { MobileSchemeModule } from '../mobile-modules/scheme/mobile-scheme.module';
export const swaggerModuleDocuments = [
  {
    path: 'auth',
    title: 'Auth API',
    description: 'Auth module endpoints',
    include: [AuthModule],
  },
  {
    path: 'health',
    title: 'Health API',
    description: 'Health module endpoints',
    include: [HealthModule],
  },
  {
    path: 'app-version',
    title: 'App Version API',
    description: 'Client build tracking, update check, release registration (Part B Step 2)',
    include: [AppVersionModule],
  },
  {
    path: 'users',
    title: 'Users API',
    description: 'Users module endpoints',
    include: [UsersModule],
  },
  {
    path: 'batch-prefixes',
    title: 'Batch Prefix API',
    description: 'Batch prefix module endpoints',
    include: [BatchPrefixModule],
  },
  {
    path: 'charges',
    title: 'Charge Master API',
    description: 'Charge master (shared sales/purchase additional charges) endpoints',
    include: [ChargeMasterModule],
  },
  {
    path: 'charge-details',
    title: 'Charge Detail API',
    description: 'Per-document applied charge lines (txn_charge_detail) endpoints',
    include: [ChargeDetailModule],
  },
  {
    path: 'items-group-master',
    title: 'Item Group API',
    description: 'Item group module endpoints',
    include: [ItemsGroupMasterModule],
  },
  {
    path: 'items-brand-master',
    title: 'Item Brand API',
    description: 'Item brand module endpoints',
    include: [ItemsBrandMasterModule],
  },
  {
    path: 'items-section-master',
    title: 'Item Section API',
    description: 'Item section module endpoints',
    include: [ItemsSectionMasterModule],
  },
  {
    path: 'items-category-master',
    title: 'Item Category API',
    description: 'Item category module endpoints',
    include: [ItemsCategoryMasterModule],
  },
  {
    path: 'units-master',
    title: 'Units API',
    description: 'Units module endpoints',
    include: [UnitsMasterModule],
  },
  {
    path: 'tax-rates',
    title: 'Tax Rate Master API',
    description:
      'GST rate master — the header and its per-rate ledger overrides, saved and read as one ' +
      'payload. Replaces the retired item_tax_master and its /item-taxes routes (retired 2026-09-30).',
    include: [TaxRateMasterModule],
  },
  {
    path: 'item-cust-rates',
    title: 'Item Customer Rates API',
    description: 'Item customer rates module endpoints',
    include: [ItemsCustRatesMasterModule],
  },
  {
    path: 'item-prices',
    title: 'Item Prices API',
    description: 'Item prices module endpoints',
    include: [ItemsPriceMasterModule],
  },
  {
    path: 'item-unit-conversions',
    title: 'Item Unit Conversions API',
    description: 'Item unit conversion module endpoints',
    include: [ItemUnitConversionModule],
  },
  {
    path: 'item-price-details',
    title: 'Item Price Details API',
    description: 'Item price details module endpoints',
    include: [ItemPriceDetailsModule],
  },
  {
    path: 'item-reorders',
    title: 'Item Reorders API',
    description: 'Item reorders module endpoints',
    include: [ItemsReorderMasterModule],
  },
  {
    path: 'item-qty-prices',
    title: 'Item Qty Prices API',
    description: 'Item qty prices module endpoints',
    include: [ItemsQtyPriceMasterModule],
  },
  {
    path: 'item-tax-histories',
    title: 'Item Tax History API',
    description: 'Item tax history module endpoints',
    include: [ItemsTaxHistoryMasterModule],
  },
  {
    path: 'items',
    title: 'Items API',
    description: 'Items module endpoints',
    include: [ItemsMasterModule, ItemRecipeModule],
  },
  {
    path: 'accounts-group',
    title: 'Account Group API',
    description: 'Account group module endpoints',
    include: [AccGroupMasterModule],
  },
  {
    path: 'account-ledger-masters',
    title: 'Account Ledger Masters API',
    description: 'Account ledger masters module endpoints',
    include: [AccountLedgerMastersModule],
  },
  {
    path: 'ledger-bank-accounts',
    title: 'Ledger Bank Accounts API',
    description: 'Ledger bank accounts module endpoints',
    include: [LedgerBankAccountModule],
  },
  {
    path: 'ledger-shipping-addresses',
    title: 'Ledger Shipping Addresses API',
    description: 'Ledger shipping address module endpoints',
    include: [LedgerShippingAddressModule],
  },
  {
    path: 'branch-master',
    title: 'Branch Master API',
    description: 'Branch master module endpoints',
    include: [BranchMasterModule],
  },
  {
    path: 'company-master',
    title: 'Company Master API',
    description: 'Company master module endpoints',
    include: [CompanyMasterModule],
  },
  {
    path: 'app-themes',
    title: 'App Themes API',
    description:
      'Company colour themes: named colour tokens per theme, never CSS. /effective is the theme a company is painted in, read by both clients at login and on company switch.',
    include: [AppThemeModule],
  },
  {
    path: 'gst-config',
    title: 'GST Providers & Credentials API',
    description:
      'The GSP layer’s masters (notes 79): providers, their services, endpoints, field and error maps, the GSP accounts, and the company credentials with Verify and status. Secrets are write-only: they come back as has* flags, never a value.',
    include: [GstModule],
  },
  {
    path: 'gstin-lookup',
    title: 'GSTIN Lookup API',
    description:
      "GET /gst/search — a GSTIN's registered details (legal and trade name, status, registration " +
      'type, state code, PAN, address) through whichever provider the GST Provider screen has ' +
      'switched on for GSTIN_VERIFY. 404 no details, 502 provider failure, 503 switched off',
    include: [GstinLookupModule],
  },
  {
    path: 'company-group-master',
    title: 'Company Group Master API',
    description: 'Company group master module endpoints',
    include: [CompanyGroupMasterModule],
  },
  {
    path: 'employee-department-master',
    title: 'Employee Department Master API',
    description: 'Employee department master module endpoints',
    include: [EmployeeDepartmentMasterModule],
  },
  {
    path: 'employee-designation-master',
    title: 'Employee Designation Master API',
    description: 'Employee designation master module endpoints',
    include: [EmployeeDesignationMasterModule],
  },
  {
    path: 'employee-masters',
    title: 'Employee Master API',
    description: 'Employee master module endpoints',
    include: [EmployeeMasterModule],
  },
  {
    path: 'user-administration',
    title: 'User Administration API',
    description:
      'User administration module endpoints — manages UserMaster and UserMenus in a single call',
    include: [UserAdministrationModule],
  },
  {
    path: 'app-settings',
    title: 'App Settings API',
    description:
      'Setting overrides (app_setting_value) and the GLOBAL < COMPANY < BRANCH < DEVICE < USER ' +
      'resolver. The catalog (app_setting_def) is maintained in SQL and has no endpoints',
    include: [AppSettingsModule],
  },
  {
    path: 'print-template-assignments',
    title: 'Print Template Assignments API',
    description:
      'Which print design wins, and where. One row IS one choice \u2014 there is no is_default ' +
      'flag \u2014 so changing the design for a scope is an update of a single row. Resolution ' +
      'walks narrowest first: counter, then branch, then company, then the every-company ' +
      'default a shipped design may hold',
    include: [PrintTemplateAssignmentModule],
  },
  {
    path: 'print-template',
    title: 'Print Template API',
    description:
      'Print template endpoints. One payload carries the design whole — the template, its ' +
      "versions array, and each version's nested datasets array — because a dataset hangs off " +
      'the VERSION, not the template. A published version is never updated: revisions are ' +
      "appended, and publishing moves the template's published pointer",
    include: [PrintTemplateModule],
  },
  {
    path: 'print-render',
    title: 'Print Render API',
    description:
      'Print render endpoints: preview resolves a template against live data and returns the ' +
      'rendered output, print sends it to a configured provider, and providers lists the ' +
      'output targets available to the caller',
    include: [PrintRenderModule],
  },
  {
    path: 'tender-master',
    title: 'Tender Master API',
    description: 'Tender master module endpoints',
    include: [TenderMasterModule],
  },
  {
    path: 'tender-type-masters',
    title: 'Tender Type Master API',
    description: 'Tender type master module endpoints',
    include: [TenderTypeMasterModule],
  },
  {
    path: 'tender-details',
    title: 'Tender Detail API',
    description: 'Per-document tender lines (acc_tender_detail) endpoints',
    include: [TenderDetailModule],
  },
  {
    path: 'transactions',
    title: 'Transaction API',
    description:
      'Settlement reads over acc_bill_balance — the unspent credits (ADVANCE / SALES_RETURN) a ' +
      'party holds, which the adjustment panel offers and acc_bill_adjustment is posted from',
    include: [TransactionModule],
  },
  {
    path: 'receipts',
    title: 'Receipt API',
    description:
      'Money received from a party, split across instruments and allocated due-date-first against ' +
      "their open bills and any credit they hold. One voucher carries today's money; each " +
      'post-dated cheque gets a voucher of its own dated the cheque, and its bills settle on ' +
      'maturity. The remainder is always held as an ADVANCE bill',
    include: [ReceiptModule],
  },
  {
    path: 'payments',
    title: 'Payment API',
    description:
      'Money paid to a party (menu 100) — the receipt mirrored, the money going OUT. Split across ' +
      'instruments and allocated against the bills we owe them and the debits of ours they hold. ' +
      'A cheque takes the next leaf of our cheque book at post; a post-dated cheque gets a voucher ' +
      'of its own dated the cheque. TDS is seeded server-side from accounts.tds_rates. The ' +
      'remainder is always held as an ADVANCE (DR) bill',
    include: [PaymentModule],
  },
  {
    path: 'expenses',
    title: 'Expense Voucher API',
    description:
      'An expense paid by one or more tenders (ExpV, menu 277): expense-ledger lines, an optional supplier ' +
      'GST bill (input tax + the GSTR-2 row), and the tenders. On a till device the cash is the live ' +
      'session’s drawer; on a back-office device in a till branch it comes from the default safe. ' +
      'DRAFT → POSTED → CANCELLED (a mirror in the Rev series)',
    include: [ExpenseModule],
  },
  {
    path: 'tender-settlement',
    title: 'Tender Settlement API',
    description:
      'Non-cash tender control (menu 278): a card / UPI / wallet provider statement imported with the ' +
      'tender’s column map, matched to our tender rows (reference, approval code, amount + time), posted ' +
      'as one TSet per payout; the not-received rows written off and the unexplained lines resolved ' +
      '(OVERRIDE stands in for their approvals until the approval gate ships)',
    include: [TenderSettlementModule],
  },
  {
    path: 'till',
    title: 'Till API',
    description:
      'Till management under /till: the business day, the cashier’s session (open, suspend, ' +
      'resume, end billing, count, close, slip check) and the till journal (movements, change, ' +
      'void, offline event batch), judged on menus 272–274; and the till masters — counters, ' +
      'safes, reasons, denominations, approval rules and authorities — each on its own screen’s ' +
      'menu. GETs are never cached. Lists are configured grids, not routes, except ' +
      '/denominations/list',
    include: [TillModule],
  },
  {
    path: 'vouchers',
    title: 'Voucher Register API',
    description:
      'One register screen for every accountant voucher — Journal, Contra, Debit Note, Credit ' +
      'Note, Purchase (Accounting), Sales (Accounting), Receipt Voucher, Payment Voucher — and ' +
      'ONE posting routine behind it. The voucher TYPE carries the rules; the client sends only ' +
      'the lines the operator typed and the server works out every tax, TDS and party leg. ' +
      'Thirteen+ routes under /vouchers: the types the caller may view (with rights on each type’s ' +
      'own menu), the ledger picker, a ledger balance, party facts, open bills, tax rates, ' +
      'create (draft), validate (dry), post, cancel (a Rev reversal), delete (draft), get, the ' +
      'Prev / Next walk, and the instruments (tenders) a Receipt Voucher line may come in by — a ' +
      'cheque becomes a HELD row on the Received Cheques screen and a post-dated one a voucher of ' +
      'its own on its date. No list: the F8 list and the exceptions report are registered grids.',
    include: [VouchersModule],
  },
  {
    path: 'cheques',
    title: 'Received Cheques API',
    description:
      'A received cheque through HELD -> DEPOSITED -> CLEARED | BOUNCED -> re-presented | ' +
      'REPLACED, or HELD -> RETURNED | CANCELLED. Each step writes one register update, one ' +
      'status-log row and — when money moves — one voucher, never editing a row. The posting ' +
      "mode is honoured per ROW, and Cheques in Hand comes from the cheque's own tender row",
    include: [ChequesModule],
  },
  {
    path: 'issued-cheques',
    title: 'Issued Cheques & Cheque Books API',
    description:
      'notes (55) — our cheques, handed to suppliers by a Payment Voucher (menu 52). A PmtV cheque ' +
      'line names a cheque BOOK, never a leaf: /vouchers/post takes the next leaf under a lock. ' +
      'An issued cheque is posted when written (DR supplier / CR bank), so presenting it moves no ' +
      'money; returned / stop / void reverse its ONE line through a ChqBnc voucher (bills reopen, ' +
      'the line’s TDS comes back) and the leaf stays used; replace raises a new Payment Voucher on ' +
      'a new leaf. Cheque books: get, create (upsert), close. Lists: grids 120 and 121',
    include: [IssuedChequesModule],
  },
  {
    path: 'ledger-map',
    title: 'Posting Ledger Map API',
    description:
      'Role -> ledger: the table every posting engine resolves a DISCOUNT_ALLOWED, an OUTPUT_CGST ' +
      'or a ROUND_OFF through. One shared mapping per role, the same for every company; the ' +
      "catalogue of roles is the server's, so a role with no ledger is reported as loudly as a " +
      'mapped one, and a ledger that cannot hold its role is refused when it is typed rather than ' +
      'when money is taken',
    include: [LedgerMapModule],
  },
  {
    path: 'opening-balances',
    title: 'Opening Balance API',
    description:
      'What each balance-sheet ledger was worth on the day the books begin — one row per ledger ' +
      "per company-year in acc_opening_balance, the bill-by-bill breakup that owns a party's " +
      "figure, and the carry-forward that derives one year from the previous year's closings",
    include: [OpeningBalanceModule],
  },
  {
    path: 'sequences',
    title: 'Sequence API',
    description: 'Sequence module endpoints',
    include: [SequenceModule],
  },
  {
    path: 'items-ean-code-master',
    title: 'Item EAN Code API',
    description: 'Item EAN code module endpoints',
    include: [ItemsEanCodeMasterModule],
  },
  {
    path: 'items-gst-units-master',
    title: 'Item GST Units API',
    description: 'Item GST units module endpoints',
    include: [ItemsGstUnitsMasterModule],
  },
  {
    path: 'godowns-master',
    title: 'Godowns API',
    description: 'Godowns module endpoints',
    include: [GodownsMasterModule],
  },
  {
    path: 'item-stock-balance',
    title: 'Item Stock Balance API',
    description: 'Item stock balance lookup endpoints',
    include: [ItemStockBalanceModule],
  },
  {
    path: 'item-batch-stock',
    title: 'Item Batch Stock API',
    description: 'Item batch stock lookup endpoints',
    include: [ItemBatchStockModule],
  },
  {
    path: 'promotion-loyalty-points',
    title: 'Promotion Loyalty Points API',
    description:
      'Single-call loyalty scheme endpoints with nested branches, parties, items, earn slabs ' +
      'and gifts',
    include: [PromotionLoyaltyPointsModule],
  },
  {
    path: 'loyalty-members',
    title: 'Loyalty Members API',
    description:
      'The Loyalty Status screen’s actions on one member (menu 79): change status, adjust ' +
      'points and read the status trail. Edit rights for both actions, delete as well for a ' +
      'forced close, view for the history',
    include: [LoyaltyMembersModule],
  },
  {
    path: 'promotion-scheme',
    title: 'Promotion Scheme API',
    description:
      'Promotion scheme header endpoints plus the branch, party, item and slab scope grids saved ' +
      'a page of rows at a time',
    include: [PromotionSchemeModule],
  },
  {
    path: 'grid-details',
    title: 'Grid Details API',
    description: 'Grid details module endpoints',
    include: [GridDetailsModule],
  },
  {
    path: 'configured-grid-sql',
    title: 'Configured Grid SQL API',
    description:
      "Configured grid endpoints: fetch a grid's columns by grid id, and run its stored base " +
      'SQL to return rows plus column styles',
    include: [ConfiguredGridSqlModule],
  },
  {
    path: 'widget-masters',
    title: 'Widget Master API',
    description:
      'Dashboard widget master endpoints: create (single and bulk), fetch, per-user config, ' +
      'visibility toggle, and delete',
    include: [WidgetMasterModule],
  },
  {
    path: 'dropdown-details',
    title: 'Dropdown Details API',
    description: 'Dropdown details module endpoints',
    include: [DropdownDetailsModule],
  },
  {
    path: 'master-lookups',
    title: 'Master Lookup API',
    description: 'Centralized id-name lookup endpoints for accounts and master modules',
    include: [MasterLookupModule],
  },
  {
    path: 'supplier-groups',
    title: 'Supplier Groups API',
    description: 'Supplier groups module endpoints',
    include: [SupplierGroupModule],
  },
  {
    path: 'suppliers',
    title: 'Suppliers API',
    description: 'Suppliers module endpoints',
    include: [SuppliersModule],
  },
  {
    path: 'areas',
    title: 'Areas API',
    description: 'Areas module endpoints',
    include: [AreaModule],
  },
  {
    path: 'sale-freight-charges',
    title: 'Sale Freight Charges API',
    description: 'Sale freight charges module endpoints',
    include: [SaleFreightChargeModule],
  },
  {
    path: 'sale-loading-charges',
    title: 'Sale Loading Charges API',
    description: 'Sale loading charges module endpoints',
    include: [SaleLoadingChargeModule],
  },
  {
    path: 'cities',
    title: 'Cities API',
    description: 'Cities module endpoints',
    include: [CityModule],
  },
  {
    path: 'sale-agents',
    title: 'Sale Agents API',
    description: 'Sale agents module endpoints',
    include: [SaleAgentModule],
  },
  {
    path: 'states',
    title: 'States API',
    description: 'States module endpoints',
    include: [StateModule],
  },
  {
    path: 'customers',
    title: 'Customers API',
    description: 'Customers module endpoints',
    include: [CustomerModule],
  },
  {
    path: 'mobile-customers',
    title: 'Mobile Customers API',
    description:
      'React Native app, /mobile/customers/*: paged list with search, filter chips (ALL / ' +
      'OUTSTANDING / UNREGISTERED / INACTIVE), chip counts and the closing balance in the login ' +
      'company; form options; get; create; PUT update; delete-check; delete. Writes go through ' +
      'the desktop Customer service (same linked ledger, rules and CUSTOMER_* codes). Not cached',
    include: [MobileCustomerModule],
  },
  {
    path: 'mobile-items',
    title: 'Mobile Items API',
    description:
      'React Native app, /mobile/items/*: options (companies, item groups, brands, price ' +
      'levels without Cost) and the paged list of items orderable for a company, with each ' +
      "unit's iucId, factor, prices of levels 1-4, MRP, minimum, loading / freight charge " +
      '(picked as /master-lookups/item-price picks them) and free saleable stock. No cost price',
    include: [MobileItemModule],
  },
  {
    path: 'mobile-orders',
    title: 'Mobile Orders API',
    description:
      'React Native app, /mobile/orders/create: upload one sale order with its lines (the ' +
      'desktop so* / soi* payload). The server fills device (registered phone), branch, acc ' +
      'year and number; saved DRAFT; safe to resend (soClientUuid)',
    include: [MobileOrderModule],
  },
  {
    path: 'mobile-visits',
    title: 'Mobile Visits API',
    description:
      'React Native app, /mobile/visits/create: a salesman check-in at a customer (reason ' +
      'code, remarks, GPS fix, visit time) into sales.customer_visit; safe to resend (cvClientUuid)',
    include: [MobileVisitModule],
  },
  {
    path: 'mobile-cleaning',
    title: 'Mobile Cleaning API',
    description:
      'Shop app, /mobile/cleaning/*: open (birds, staff, godowns and the day of the phone\'s ' +
      'branch) and save (one cleaning, posted; safe to resend).',
    include: [MobileCleaningModule],
  },
  {
    path: 'mobile-meat-count',
    title: 'Mobile Meat Count API',
    description:
      'Shop app, /mobile/meat-count/*: open (birds, meat, godowns and the day\'s counts, never a stock figure) and save ' +
      '(one count with its dead birds, posted; safe to resend).',
    include: [MobileMeatCountModule],
  },
  {
    path: 'mobile-bills',
    title: 'Mobile Bills API',
    description:
      'React Native app, /mobile/bills/*: options (the branch the phone bills in and its ' +
      'godowns) and create: one credit bill with its lines (the desktop sb* / sbi* payload, ' +
      "sbiGodownId per line), saved AND posted in one call through the desktop's save-and-post; " +
      "VK Nex numbers it (the phone's number rides in sbUsrRefno); safe to resend (sbClientUuid)",
    include: [MobileBillModule],
  },
  {
    path: 'mobile-receipts',
    title: 'Mobile Receipts API',
    description:
      'React Native app, /mobile/receipts/*: options (the branch, the tenders a salesman may ' +
      "collect with and the receipt rules), open-bills (every customer's open bills, paged, in " +
      'open-items order, with PPD steps; withCredits adds the held credits), create: the money ' +
      "collected from one customer, saved AND posted in one call through the desktop's " +
      'save-and-post, as the phone settled it (bills moved since Sync adjusted, never refused) or ' +
      'oldest bills first for older phones; safe to resend (avhClientUuid); and status: what ' +
      "became of this phone's receipts and cheques since a time",
    include: [MobileReceiptModule],
  },
  {
    path: 'mobile-returns',
    title: 'Mobile Returns API',
    description:
      'React Native app, /mobile/returns/*: options (branch, SALE_RETURN reasons, godowns, return ' +
      "settings, the login's menu-13 rights), bill-lines (posted bills of the branch over the bill " +
      "window, every customer, paged, with the desktop's qty left per line), create: one sale return " +
      'saved through the desktop and posted at once (POSTED, or the DRAFT kept HELD / SENT_BACK); ' +
      'safe to resend (srClientUuid); delete (a DRAFT the phone sent) and status: what became of ' +
      "this phone's returns since a time",
    include: [MobileReturnModule],
  },
  {
    path: 'mobile-me',
    title: 'Mobile Me API',
    description:
      'React Native app, /mobile/me: the signed-in login, its employee (the receipt collector) ' +
      'and its rights on menus 11 / 12 / 99, keyed by menu id. Not cached',
    include: [MobileMeModule],
  },
  {
    path: 'mobile-banks',
    title: 'Mobile Banks API',
    description:
      'React Native app, /mobile/banks/list: the banks a phone cheque can be drawn on ' +
      '(fixed.bank_master, active, by name) for its Bank dropdown, read at Sync and kept for ' +
      'offline use; the name goes as tdBankName. Needs a registered phone. Not cached',
    include: [MobileBankModule],
  },
  {
    path: 'mobile-schemes',
    title: 'Mobile Schemes API',
    description:
      'React Native app, /mobile/schemes/active: the promotion schemes of a company that the ' +
      "phone's offline offer engine can apply by itself (approved, active, auto-apply, no " +
      'coupon, not ended), each with its live branch, party, item and slab rows, keyed by the ' +
      'VK Nex column names. Read-only, not cached',
    include: [MobileSchemeModule],
  },
  {
    path: 'customer-groups',
    title: 'Customer Groups API',
    description: 'Customer groups module endpoints',
    include: [CustomerGroupModule],
  },
  {
    path: 'quotations',
    title: 'Quotations API',
    description: 'Single-call sale quotation endpoints with nested line items',
    include: [QuotationModule],
  },
  {
    path: 'bills',
    title: 'Bills API',
    description: 'Single-call sale bill (tax invoice) endpoints with nested line items',
    include: [BillModule],
  },
  {
    path: 'sale-orders',
    title: 'Sale Orders API',
    description:
      'Single-call sale order endpoints with nested line items, applied charges, tendered ' +
      'advances and advance allocations',
    include: [SaleOrderModule],
  },
  {
    path: 'delivery-challans',
    title: 'Delivery Challans API',
    description:
      'Delivery challan endpoints (HANDOVER §4): draft, validate, post, cancel, amend, convert-purpose, transport',
    include: [DeliveryChallanModule],
  },
  {
    path: 'dc-returns',
    title: 'DC Returns API',
    description: 'Delivery challan return endpoints (HANDOVER §5)',
    include: [DcReturnModule],
  },
  {
    path: 'sale-returns',
    title: 'Sale Returns API',
    description: 'Sale return / credit note endpoints (HANDOVER §6)',
    include: [SaleReturnModule],
  },
  {
    path: 'temp-credits',
    title: 'Temporary Credits API',
    description: 'Temporary credit follow-up endpoints (HANDOVER §7)',
    include: [TempCreditModule],
  },
  {
    path: 'txn-holds',
    title: 'Transaction Hold API',
    description: 'Parked (held) transaction endpoints for public.txn_hold',
    include: [TxnHoldModule],
  },
  {
    path: 'bank-lists',
    title: 'Bank List API',
    description: 'Bank list module endpoints',
    include: [BankListModule],
  },
  {
    path: 'device-list-masters',
    title: 'Device List Master API',
    description: 'Device list master module endpoints',
    include: [DeviceListMasterModule],
  },
  {
    path: 'menu-master',
    title: 'Menu Master API',
    description: 'Menu hierarchy endpoints for fixed.menu_master',
    include: [MenuMasterModule],
  },
  {
    path: 'price-level-master',
    title: 'Price Level Master API',
    description: 'Price level endpoints for fixed.price_levels',
    include: [PriceLevelMasterModule],
  },
  {
    path: 'hsn-code-master',
    title: 'HSN Code Master API',
    description: 'HSN code endpoints for fixed.hsn_master',
    include: [HsnCodeMasterModule],
  },
  {
    path: 'state-code-masters',
    title: 'State Code Master API',
    description: 'State code master module endpoints',
    include: [StateCodeMasterModule],
  },
  {
    path: 'ui-table-master',
    title: 'UI Table Master API',
    description: 'UI table master and columns endpoints',
    include: [UiTableMasterModule],
  },
  {
    path: 'user-login-sessions',
    title: 'User Login Sessions API',
    description: 'User login sessions module endpoints',
    include: [UserLoginSessionsModule],
  },
  {
    path: 'stock-adj-reasons',
    title: 'Stock Adj Reasons API',
    description: 'Stock adjustment reasons endpoints for fixed.stock_adj_reasons',
    include: [StockAdjReasonsModule],
  },
  {
    path: 'stock-track-presets',
    title: 'Stock Track Presets API',
    description:
      'Stock tracking presets from stock.stock_track_preset — the combo behind item_track_preset_id / itg_track_preset_id, and (notes 159) the company\'s own presets: save / deactivate on menu 249',
    include: [StockTrackPresetsModule],
  },
  {
    path: 'ageing-slabs',
    title: 'Ageing Slabs API',
    description:
      'The ageing ladder from stock.stock_ageing_slab (notes 159, menu 294): the company\'s own slabs or the shared default, saved whole, reverted whole',
    include: [AgeingSlabsModule],
  },
  {
    path: 'opening-stock',
    title: 'Opening Stock API',
    description:
      'Opening stock on the stock voucher engine — stock.stock_voucher OPENING documents, their preflight, post and cancel, and the two go-live reports. There is no opening-stock table: the document IS a stock voucher.',
    include: [OpeningStockVoucherModule],
  },
  {
    path: 'physical-stock',
    title: 'Physical Stock API',
    description:
      'Physical stock counts on the stock voucher engine — stock.stock_voucher PHYSICAL documents, the count sheet GENERATED from stock_balance, the preflight, post, cancel and the variance report. There is no physical-stock table: the document IS a stock voucher, and the operator types one number per line. Only the difference posts, and a line that agrees writes nothing while the document still closes POSTED.',
    include: [PhysicalStockVoucherModule],
  },
  {
    path: 'stock-transfer',
    title: 'Stock Transfer API',
    description:
      'Stock transfers on the stock voucher engine — godown → godown and branch → branch, ONE endpoint set and two screens. There is no transfer table: the documents are stock.stock_voucher rows of type TRANSFER_OUT and TRANSFER_IN, plus stock.stock_transit for the inter-branch leg. The engine picks the shape from svh_to_branch_id: same branch writes both ledger rows as a pair and ends POSTED; another branch writes the OUT row plus a transit row per line and ends IN_TRANSIT until the destination receives it. A transfer MOVES existing stock, so every line names the lot it moves and nobody enters a cost — the engine stamps it and it travels. An inter-branch despatch is never POSTED, so a status filter that offers only POSTED loses every transfer in flight.',
    include: [StockTransferModule],
  },
  {
    path: 'stock-adjustment',
    title: 'Stock Adjustment API',
    description:
      'Stock adjustments on the stock voucher engine (menu 264) — ONE screen with a Type selector ' +
      'for ADJUSTMENT, ISSUE, DAMAGE, EXPIRY_WRITEOFF, re-lot and Move stock: save, get, validate, ' +
      'post, cancel, delete and the pick-stock lookup under /stock/adjustment, plus the ' +
      'stock.stock_reason_master picker and maintenance under /stock/reasons. No list route: the ' +
      'list is grid 122',
    include: [StockAdjustmentModule],
  },
  {
    path: 'stock-admin',
    title: 'Stock Admin API',
    description:
      'Two administrative routes over the stock engine, neither a screen: post-missing-vouchers ' +
      'posts the accounts voucher for POSTED OPENING / PHYSICAL documents that have none ' +
      '(idempotent), and balance-assertion re-derives every derived stock figure from its source ' +
      'and reports mismatches without fixing them',
    include: [StockPostingModule],
  },
  {
    path: 'change-selling-price',
    title: 'Change Selling Price API',
    description:
      'Bulk selling-price maintenance over stock.stock_mrp_price — menu 30. One item at one ' +
      'unit can be priced four ways at once (a chain row, a branch override, a bucket row, a ' +
      'headline row), so the grid says which one it is showing (priceSource + priceScope) and ' +
      'the header scope says which one Save will touch. Prices resolve through ' +
      'fn_smp_effective and never through a second implementation here.',
    include: [SellingPriceBulkModule],
  },
  {
    path: 'reports-ledger-statement',
    title: 'Reports — Ledger Statement API',
    description:
      'Read-only Ledger Statement report (menu 258) and Ledger Monthly Summary (menu 144) over ' +
      'the acc_vouchers legs of ONE ledger for ONE period, starting from that year’s ' +
      'acc_opening_balance. Seven GET routes under reports/ledger-statement: the ledger picker, ' +
      'the header panels, the paged voucher grid with running balance, one voucher’s legs, the ' +
      'daily and monthly tabs, and an unpaged export capped at 20,000 rows. Counts POSTED and ' +
      'CANCELLED vouchers (a cancelled pair nets to zero), never DRAFT. Shares no URL, DTO or ' +
      'payload with any other module.',
    include: [LedgerStatementModule],
  },
  {
    path: 'reports-day-summary',
    title: 'Reports — Account Day Summary API',
    description:
      'Read-only Account Day Summary — the day book (menu 284; 181 Day Book Detail opens it on ' +
      'the Vouchers tab) over the acc_vouchers legs of one company, one branch or all, one day ' +
      'or a range inside one fiscal year. Seven GET routes under reports/day-summary: the type ' +
      'combo, the summary snapshot (tiles, type / money / group grids and checks), the paged ' +
      'voucher list, the day-wise tab, a group’s ledgers, the rows behind a check, and an ' +
      'export capped at 20,000 vouchers. Counts POSTED and CANCELLED vouchers and leaves out a ' +
      'cancelled pair wholly inside the range. Not cached',
    include: [DaySummaryModule],
  },
  {
    path: 'reports-loyalty-status',
    title: 'Reports — Loyalty Status API',
    description:
      'Read-only Loyalty Status report (menu 79): nine GET routes under reports/loyalty-status — ' +
      'members, statement, one member, expiring points and their calendar, scheme summary, ' +
      'monthly and gift breakdowns, and an export. companyId is required; branchId absent means ' +
      'every branch. Not cached',
    include: [LoyaltyStatusModule],
  },
  {
    path: 'reports-party-outstanding',
    title: 'Reports — Party-wise Outstanding API',
    description:
      'Read-only Party-wise Outstanding report (menu 279): nine GET routes under ' +
      'reports/party-outstanding — options, parties, one party, bills, bill-wise, bill history, ' +
      'summary, due calendar and an export. Receivable or Payable, pending as on a date as the ' +
      'books stand today; branchId absent means every branch. Not cached',
    include: [ReportsPartyOutstandingModule],
  },
  {
    path: 'txn-status',
    title: 'Transaction Status API',
    description:
      'The day-close question answered from public.txn_status_log: every document whose latest ' +
      'status step is still DRAFT, HELD, CONFIRMED or IN_TRANSIT, with counts per module, doc ' +
      'type and status',
    include: [TxnStatusModule],
  },
  {
    path: 'error-messages',
    title: 'Error Messages API',
    description:
      'GET /error-messages (notes 120) — the plain wording for every error code from ' +
      'fixed.error_message, for the apps to cache: one language per call (query, else ' +
      'Accept-Language, else en), and `since` = the version held answers `unchanged: true` with ' +
      'no rows. Login only, no menu right',
    include: [ErrorMessagesModule],
  },
  {
    path: 'audit-logs',
    title: 'Audit Log API',
    description: 'Audit log module endpoints',
    include: [AuditLogModule],
  },
];
