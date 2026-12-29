import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter';
import { HttpCacheInterceptor } from './common/interceptors/http-cache.interceptor';
import { HttpCacheInvalidationInterceptor } from './common/interceptors/http-cache-invalidation.interceptor';
import { TimeoutInterceptor } from './common/interceptors/timeout.interceptor';
import { RequestContextMiddleware } from './common/middleware/request-context.middleware';
import { RequestLoggerMiddleware } from './common/middleware/request-logger.middleware';
import { RequestContextModule } from './common/request-context/request-context.module';
import { RedisModule } from './common/redis/redis.module';
import { DataChangesModule } from './common/data-changes/data-changes.module';
import { QueueModule } from './common/queue/queue.module';
import { ConfiguredGridSqlModule } from './common/configured-grid-sql/configured-grid-sql.module';
import { SequenceModule } from './common/Sequence/sequence.module';
import configuration from './config/configuration';
import { envValidationSchema } from './config/env.validation';
import { PrismaModule } from './database/prisma/prisma.module';
import { PgModule } from './database/pg/pg.module';
import { HealthModule } from './modules/health/health.module';
import { AppVersionModule } from './modules/app-version/app-version.module';
//import { CloudSyncModule } from './modules/cloud-sync/cloud-sync.module';
import { UsersModule } from './modules/users/users.module';
import { AuthModule } from './modules/auth/auth.module';
import { GridDetailsModule } from './modules/grid-details/grid-details.module';
import { DropdownDetailsModule } from './modules/dropdown-details/dropdown-details.module';
import { AuditLogModule } from './modules/audit-log/audit-log.module';
import { AccessTokenGuard } from './modules/auth/guards/access-token.guard';
import { ItemsCustRatesMasterModule } from './modules/items-cust-rates-master/items-cust-rates-master.module';
import { ItemPriceDetailsModule } from './modules/Inventory/item-price-details/item-price-details.module';
import { AccGroupMasterModule } from './modules/accountsModule/accGroupMaster/acc-group-master.module';
import { OpeningBalanceModule } from './modules/accountsModule/openingBalance/opening-balance.module';
import { AccountLedgerMastersModule } from './modules/accountsModule/accountLedgerMasters/account-ledger-masters.module';
import { LedgerBankAccountModule } from './modules/accountsModule/ledgerBankAccount/ledger-bank-account.module';
import { BranchMasterModule } from './modules/settings/branchMaster/branch-master.module';
import { CompanyMasterModule } from './modules/settings/companyMaster/company-master.module';
import { AppThemeModule } from './modules/settings/appTheme/app-theme.module';
import { GstinLookupModule } from './modules/settings/gstinLookup/gstin-lookup.module';
import { GstModule } from './modules/gst/gst.module';
import { CompanyGroupMasterModule } from './modules/accountsModule/companyGroupMaster/company-group-master.module';
import { EmployeeDepartmentMasterModule } from './modules/settings/employeeDepartmentMaster/employee-department-master.module';
import { EmployeeDesignationMasterModule } from './modules/settings/employeeDesignationMaster/employee-designation-master.module';
import { EmployeeMasterModule } from './modules/settings/employeeMaster/employee-master.module';
import { UserAdministrationModule } from './modules/settings/userAdministration/user-administration.module';
import { AppSettingsModule } from './modules/settings/appSettings/app-settings.module';
import { PrintTemplateModule } from './modules/settings/print-template/print-template.module';
import { TenderMasterModule } from './modules/accountsModule/tenderMaster/tender-master.module';
import { TenderTypeMasterModule } from './modules/accountsModule/tenderTypeMaster/tender-type-master.module';
import { TenderDetailModule } from './modules/accountsModule/tenderDetail/tender-detail.module';
import { TransactionModule } from './modules/accountsModule/transaction/transaction.module';
import { ReceiptModule } from './modules/accountsModule/receipt/receipt.module';
import { PaymentModule } from './modules/accountsModule/payment/payment.module';
import { TillModule } from './modules/till/till.module';
import { ClockModule } from './modules/clock/clock.module';
import { ClockSkewInterceptor } from './modules/clock/clock-skew.interceptor';
import { TxnDateModule } from './modules/txn-date/txn-date.module';
import { FiscalYearsModule } from './modules/settings/fiscal-years/fiscal-years.module';
import { ErrorMessagesModule } from './modules/error-messages/error-messages.module';
import { BugLogModule } from './modules/bug-log/bug-log.module';
import { AiReportModule } from './modules/ai-report/ai-report.module';
import { ExpenseModule } from './modules/accountsModule/expense/expense.module';
import { TenderSettlementModule } from './modules/accountsModule/tenderSettlement/tender-settlement.module';
import { ChequesModule } from './modules/accountsModule/cheques/cheques.module';
import { VouchersModule } from './modules/accountsModule/vouchers/vouchers.module';
import { IssuedChequesModule } from './modules/accountsModule/issuedCheques/issued-cheques.module';
import { LedgerStatementModule } from './modules/reports/ledger-statement/ledger-statement.module';
import { LoyaltyStatusModule } from './modules/reports/loyalty-status/loyalty-status.module';
import { CouponReportModule } from './modules/reports/coupon-report/coupon-report.module';
import { SalesmanCommissionModule } from './modules/reports/salesman-commission/salesman-commission.module';
import { ReportsPartyOutstandingModule } from './modules/reports/party-outstanding/party-outstanding.module';
import { DaySummaryModule } from './modules/reports/day-summary/day-summary.module';
import { TenderDayBookModule } from './modules/reports/tender-day-book/tender-day-book.module';
import { PriceListModule } from './modules/reports/price-list/price-list.module';
import { LedgerMapModule } from './modules/accountsModule/ledgerMap/ledger-map.module';
import { BillBalanceModule } from './modules/accountsModule/billBalance/bill-balance.module';
import { LedgerShippingAddressModule } from './modules/accountsModule/ledgerShippingAddress/ledger-shipping-address.module';
import { SupplierGroupModule } from './modules/purchase/supplier-group/supplier-group.module';
import { SuppliersModule } from './modules/purchase/suppliers/suppliers.module';
import { PurchaseModule } from './modules/purchase/purchase.module';
import { AreaModule } from './modules/sales/area/area.module';
import { SaleFreightChargeModule } from './modules/sales/sale-freight-charges/sale-freight-charges.module';
import { SaleLoadingChargeModule } from './modules/sales/sale-loading-charges/sale-loading-charges.module';
import { CityModule } from './modules/sales/city/city.module';
import { StateModule } from './modules/sales/state/state.module';
import { CustomerModule } from './modules/sales/customer/customer.module';
import { CustomerImportModule } from './modules/sales/customer-import/customer-import.module';
import { SupplierImportModule } from './modules/purchase/supplier-import/supplier-import.module';
import { ItemImportModule } from './modules/Inventory/item-import/item-import.module';
import { MobileModulesModule } from './mobile-modules/mobile-modules.module';
import { CustomerGroupModule } from './modules/sales/customer-group/customer-group.module';
import { SaleAgentModule } from './modules/sales/sale-agent/sale-agent.module';
import { QuotationModule } from './modules/sales/quotation/quotation.module';
import { BillModule } from './modules/sales/bill/bill.module';
import { SalesPostingModule } from './modules/sales/posting/posting.module';
import { SaleOrderModule } from './modules/sales/sale-order/sale-order.module';
import { SaleOrderDeskModule } from './modules/sales/sale-order-desk/sale-order-desk.module';
import { DeliveryChallanModule } from './modules/sales/delivery-challan/delivery-challan.module';
import { DcReturnModule } from './modules/sales/dc-return/dc-return.module';
import { SaleReturnModule } from './modules/sales/sale-return/sale-return.module';
import { DeliveryModule } from './modules/sales/delivery/delivery.module';
import { WaPostHookModule } from './modules/whatsapp/hook/wa-post-hook';
import { WhatsappModule } from './modules/whatsapp/whatsapp.module';
import { TempCreditModule } from './modules/sales/temp-credit/temp-credit.module';
import { TxnHoldModule } from './modules/sales/txn-hold/txn-hold.module';
import { BankListModule } from './modules/fixed/bank-list/bank-list.module';
import { DeviceListMasterModule } from './modules/fixed/device-list-master/device-list-master.module';
import { MenuMasterModule } from './modules/fixed/menu-master/menu-master.module';
import { PriceLevelMasterModule } from './modules/fixed/price-level-master/price-level-master.module';
import { HsnCodeMasterModule } from './modules/fixed/hsn-code-master/hsn-code-master.module';
import { StateCodeMasterModule } from './modules/fixed/state-code-master/state-code-master.module';
import { UiTableMasterModule } from './modules/fixed/ui-table-master/ui-table-master.module';
import { UserLoginSessionsModule } from './modules/fixed/user-login-sessions/user-login-sessions.module';
import { StockAdjReasonsModule } from './modules/fixed/stock-adj-reasons/stock-adj-reasons.module';
import { StockTrackPresetsModule } from './modules/stocks/stock-track-presets/stock-track-presets.module';
import { AgeingSlabsModule } from './modules/stocks/ageing-slabs/ageing-slabs.module';
import { StockVoucherModule } from './modules/stocks/stock-voucher/stock-voucher.module';
import { OpeningStockVoucherModule } from './modules/stocks/opening-stock-voucher/opening-stock-voucher.module';
import { PhysicalStockVoucherModule } from './modules/stocks/physical-stock-voucher/physical-stock-voucher.module';
import { StockTransferModule } from './modules/stocks/stock-transfer/stock-transfer.module';
import { TxnStatusModule } from './modules/txn-status/txn-status.module';
import { TxnAdjacentModule } from './modules/txn-adjacent/txn-adjacent.module';
import { ItemPriceLogModule } from './modules/Inventory/item-price-log/item-price-log.module';
import { ItemInwardHistoryModule } from './modules/stocks/item-inward-history/item-inward-history.module';
import { LotByBatchModule } from './modules/stocks/lot-by-batch/lot-by-batch.module';
import { BatchDetailModule } from './modules/stocks/batch-detail/batch-detail.module';
import { StockAdjustmentModule } from './modules/stocks/stock-adjustment/stock-adjustment.module';
import { StockConversionModule } from './modules/stocks/stock-conversion/stock-conversion.module';
import { SellingPriceBulkModule } from './modules/stocks/selling-price-bulk/selling-price-bulk.module';
import { CostPriceBulkModule } from './modules/stocks/cost-price-bulk/cost-price-bulk.module';
import { ItemLedgerModule } from './modules/stocks/reports/item-ledger/item-ledger.module';
import { StockSummaryModule } from './modules/stocks/reports/stock-summary/stock-summary.module';
import { MeatDayModule } from './modules/stocks/reports/meat-day/meat-day.module';
import { TestAverageModule } from './modules/stocks/reports/test-average/test-average.module';
import { GodownPositionModule } from './modules/stocks/reports/godown-position/godown-position.module';
import { MasterLookupModule } from './modules/master-lookup/master-lookup.module';
import { BatchPrefixModule } from './modules/master/batch-prefix/batch-prefix.module';
import { WidgetMasterModule } from './modules/master/widget-master/widget-master.module';
import { ChargeMasterModule } from './modules/master/charge-master/charge-master.module';
import { VehicleModule } from './modules/master/vehicle/vehicle.module';
import { TransporterModule } from './modules/master/transporter/transporter.module';
import { VoucherTypesModule } from './modules/settings/voucher-types/voucher-types.module';
import { ChargeDetailModule } from './modules/master/charge-detail/charge-detail.module';
import { PromotionLoyaltyPointsModule } from './modules/sales/loyalty/promotion-loyalty-points.module';
import { LoyaltyMembersModule } from './modules/sales/loyalty/members/loyalty-members.module';
import { PromotionSchemeModule } from './modules/sales/promotion-scheme/promotion-scheme.module';
import { SalesmanCommSchemeModule } from './modules/sales/salesman-commission-scheme/salesman-comm-scheme.module';
import { CouponModule } from './modules/sales/coupon/coupon.module';
import { QuickCouponModule } from './modules/sales/quick-coupon/quick-coupon.module';
import { OccasionCouponModule } from './modules/sales/occasion-coupon/occasion-coupon.module';
import { PrintTemplateAssignmentModule } from './modules/settings/print-template-assignment/print-template-assignment.module';
import { PrintRenderModule } from './modules/settings/print-render/print-render.module';
import { ItemStockBalanceModule } from './modules/stocks/itemstockbalance/itemStockBalanceModule';
import { ItemBatchStockModule } from './modules/stocks/itembatchstock/itemBatchStockModule';
import { GodownsMasterModule } from './modules/Inventory/godowns-master/godowns-master.module';
import { ItemsGroupMasterModule } from './modules/Inventory/items-group-master/items-group-master.module';
import { ItemsBrandMasterModule } from './modules/Inventory/items-brand-master/items-brand-master.module';
import { ItemsSectionMasterModule } from './modules/Inventory/items-section-master/items-section-master.module';
import { ItemsCategoryMasterModule } from './modules/Inventory/items-category-master/items-category-master.module';
import { UnitsMasterModule } from './modules/Inventory/units-master/units-master.module';
import { ItemSizeColourMasterModule } from './modules/Inventory/item-size-colour-master/item-size-colour-master.module';
import { TaxRateMasterModule } from './modules/Inventory/tax-rate-master/tax-rate-master.module';
import { ItemsEanCodeMasterModule } from './modules/Inventory/items-ean-code-master/items-ean-code-master.module';
import { ItemsGstUnitsMasterModule } from './modules/Inventory/items-gst-units-master/items-gst-units-master.module';
import { ItemsPriceMasterModule } from './modules/Inventory/items-price-master/items-price-master.module';
import { ItemUnitConversionModule } from './modules/Inventory/item-unit-conversion/item-unit-conversion.module';
import { ItemsReorderMasterModule } from './modules/Inventory/items-reorder-master/items-reorder-master.module';
import { ItemsQtyPriceMasterModule } from './modules/Inventory/items-qty-price-master/items-qty-price-master.module';
import { ItemQtyRatesModule } from './modules/Inventory/item-qty-rates/item-qty-rates.module';
import { ItemsTaxHistoryMasterModule } from './modules/Inventory/items-tax-history-master/items-tax-history-master.module';
import { ItemsMasterModule } from './modules/Inventory/items-master/items-master.module';
import { ItemRecipeModule } from './modules/Inventory/item-recipe/item-recipe.module';
import { StickersModule } from './modules/Inventory/stickers/stickers.module';
const parseNumber = (value: string | undefined, fallback: number): number => {
  if (!value) {
    return fallback;
  }
  const parsedValue = Number(value);
  return Number.isFinite(parsedValue) ? parsedValue : fallback;
};
const parseBoolean = (value: string | undefined, fallback = false): boolean => {
  if (value === undefined) {
    return fallback;
  }
  return ['1', 'true', 'yes', 'on'].includes(value.toLowerCase());
};
const isThrottlerEnabled = parseBoolean(process.env.THROTTLE_ENABLED, true);
// The BullMQ queues need a Redis server. Without one (REDIS_ENABLED=false, as on a
// single-PC install) their workers retry the connection forever and flood the console
// with ECONNREFUSED 6379, so the module is left out. Nothing enqueues a job today.
const isRedisEnabled = parseBoolean(process.env.REDIS_ENABLED, Boolean(process.env.REDIS_URL?.trim()));
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      expandVariables: true,
      load: [configuration],
      validationSchema: envValidationSchema,
    }),
    RequestContextModule,
    RedisModule,
    DataChangesModule,
    ...(isRedisEnabled ? [QueueModule] : []),
    ConfiguredGridSqlModule,
    SequenceModule,
    ThrottlerModule.forRoot([
      {
        ttl: parseNumber(process.env.THROTTLE_TTL, 60) * 1000,
        limit: parseNumber(process.env.THROTTLE_LIMIT, 100),
      },
    ]),
    PrismaModule,
    PgModule,
    AuditLogModule,
    HealthModule,
    // Part B Step 2: client build tracking + the optional update notice.
    AppVersionModule,
    //CloudSyncModule,
    UsersModule,
    ItemsGroupMasterModule,
    ItemsBrandMasterModule,
    ItemsSectionMasterModule,
    ItemsCategoryMasterModule,
    UnitsMasterModule,
    ItemSizeColourMasterModule,
    TaxRateMasterModule,
    ItemsEanCodeMasterModule,
    ItemsGstUnitsMasterModule,
    ItemsCustRatesMasterModule,
    ItemsPriceMasterModule,
    ItemUnitConversionModule,
    ItemPriceDetailsModule,
    ItemsReorderMasterModule,
    ItemsQtyPriceMasterModule,
    ItemQtyRatesModule,
    ItemsTaxHistoryMasterModule,
    ItemsMasterModule,
    ItemRecipeModule, // kit phase 1 A: GET /items/recipe/facts
    // Sticker printing S-P1 (menu 32): /stickers/*.
    StickersModule,
    AccGroupMasterModule,
    OpeningBalanceModule,
    AccountLedgerMastersModule,
    LedgerBankAccountModule,
    LedgerShippingAddressModule,
    BranchMasterModule,
    CompanyMasterModule,
    AppThemeModule,
    GstinLookupModule,
    GstModule,
    CompanyGroupMasterModule,
    EmployeeDepartmentMasterModule,
    EmployeeDesignationMasterModule,
    EmployeeMasterModule,
    UserAdministrationModule,
    AppSettingsModule,
    PrintTemplateModule,
    TenderMasterModule,
    TenderTypeMasterModule,
    TenderDetailModule,
    TransactionModule,
    BillBalanceModule,
    ReceiptModule,
    // The Payment (menu 100): the receipt mirrored, money going OUT.
    PaymentModule,
    TillModule,
    // Txn date rule P0: the clocks, the date guard + /txn/date-window, Start New Year.
    ClockModule,
    TxnDateModule,
    FiscalYearsModule,
    ErrorMessagesModule,
    // Bug capture P2 (menu 311 Bug Log): server errors + nightly checks into audit.bug_log.
    BugLogModule,
    // Ask NexERP (menu 315): plain-words questions → read-only reports (plan-ask-nexerp-2026-12-13).
    AiReportModule,
    ExpenseModule,
    TenderSettlementModule,
    ChequesModule,
    // The Voucher Register (voucher_register.md): Journal, Contra, Debit / Credit
    // Note, Purchase / Sales (Accounting), Receipt / Payment Voucher on the ONE
    // posting routine in common/posting.
    VouchersModule,
    IssuedChequesModule,
    LedgerStatementModule,
    // Account Day Summary — the day book (menu 284, Day Book Detail 181).
    DaySummaryModule,
    TenderDayBookModule,
    // Price List (menu 317), /price-list/*.
    PriceListModule,
    ReportsPartyOutstandingModule,
    LoyaltyStatusModule,
    // Coupon Report (menu 331), /reports/coupon-report/*.
    CouponReportModule,
    SalesmanCommissionModule,
    LedgerMapModule,
    SupplierGroupModule,
    SuppliersModule,
    PurchaseModule,
    StateModule,
    CityModule,
    AreaModule,
    SaleFreightChargeModule,
    SaleLoadingChargeModule,
    CustomerModule,
    CustomerImportModule,
    SupplierImportModule,
    ItemImportModule,
    // React Native app routes, /mobile/* (customers first).
    MobileModulesModule,
    CustomerGroupModule,
    SaleAgentModule,
    QuotationModule,
    // A2 — the shared posting services (no routes). Imported here so the DI
    // graph is proven at boot, before A3 hangs the bill and order routes on it.
    SalesPostingModule,
    BillModule,
    SaleOrderModule,
    // Sales Order Management — the order desk (menu 299), /sale-order-desk/*.
    SaleOrderDeskModule,
    // A3 — the four documents of HANDOVER 2026-09-20 §4–§7.
    DeliveryChallanModule,
    DcReturnModule,
    SaleReturnModule,
    // Delivery tracking phase 1: /delivery-notes/* (menu 305), /deliveries/* (304).
    DeliveryModule,
    // WhatsApp option B (whatsapp-plan-v1): the global on-post hook, then /whatsapp/* (307-309).
    WaPostHookModule,
    WhatsappModule,
    TempCreditModule,
    TxnHoldModule,
    BankListModule,
    DeviceListMasterModule,
    MenuMasterModule,
    PriceLevelMasterModule,
    HsnCodeMasterModule,
    StateCodeMasterModule,
    UiTableMasterModule,
    UserLoginSessionsModule,
    StockAdjReasonsModule,
    StockTrackPresetsModule,
    AgeingSlabsModule,
    StockVoucherModule,
    OpeningStockVoucherModule,
    PhysicalStockVoucherModule,
    StockTransferModule,
    TxnStatusModule,
    TxnAdjacentModule,
    ItemPriceLogModule,
    ItemInwardHistoryModule,
    LotByBatchModule,
    BatchDetailModule,
    StockAdjustmentModule,
    // Kit phase 1 B1 — Stock Conversion (menu 43), /stock/conversion/*.
    StockConversionModule,
    SellingPriceBulkModule,
    CostPriceBulkModule,
    // Item Ledger (menu 301), /stock/reports/item-ledger/*.
    ItemLedgerModule,
    // Stock Summary (menu 302), /stock/reports/summary/*.
    StockSummaryModule,
    // Meat Day Report (menu 327), /stock/reports/meat-day/*.
    MeatDayModule,
    // Test Average (menu 334), /stock/reports/test-average/*.
    TestAverageModule,
    // Godown Stock Position (menu 306), /stock/reports/godown-position/*.
    GodownPositionModule,
    MasterLookupModule,
    BatchPrefixModule,
    WidgetMasterModule,
    ChargeMasterModule,
    VehicleModule,
    TransporterModule,
    // Voucher Types master (menu 303), /voucher-types/*.
    VoucherTypesModule,
    ChargeDetailModule,
    ItemStockBalanceModule,
    ItemBatchStockModule,
    PromotionLoyaltyPointsModule,
    LoyaltyMembersModule,
    PromotionSchemeModule,
    SalesmanCommSchemeModule,
    CouponModule,
    QuickCouponModule,
    OccasionCouponModule,
    PrintTemplateAssignmentModule,
    PrintRenderModule,
    GodownsMasterModule,
    GridDetailsModule,
    DropdownDetailsModule,
    AuthModule,
  ],
  providers: [
    RequestContextMiddleware,
    RequestLoggerMiddleware,
    {
      provide: APP_GUARD,
      useClass: AccessTokenGuard,
    },
    ...(isThrottlerEnabled
      ? [
          {
            provide: APP_GUARD,
            useClass: ThrottlerGuard,
          },
        ]
      : []),
    {
      provide: APP_FILTER,
      useClass: AllExceptionsFilter,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: HttpCacheInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: HttpCacheInvalidationInterceptor,
    },
    {
      provide: APP_INTERCEPTOR,
      useClass: TimeoutInterceptor,
    },
    // Txn date rule P0 (§4.2): every write is judged on the PC's X-Client-Time, and the server
    // clock mark is raised after the request ends (guards ran first: the user is known).
    {
      provide: APP_INTERCEPTOR,
      useClass: ClockSkewInterceptor,
    },
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    // Express 5 (Nest 11) parses routes with path-to-regexp v8, which dropped the
    // bare '*' wildcard. '{*path}' is its replacement for "every path, including /".
    consumer.apply(RequestContextMiddleware, RequestLoggerMiddleware).forRoutes('{*path}');
  }
}
