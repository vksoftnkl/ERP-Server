"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StockConversionModule = void 0;
const common_1 = require("@nestjs/common");
const posting_module_1 = require("../../../common/posting/posting.module");
const audit_log_module_1 = require("../../audit-log/audit-log.module");
const item_price_log_module_1 = require("../../Inventory/item-price-log/item-price-log.module");
const item_recipe_module_1 = require("../../Inventory/item-recipe/item-recipe.module");
const app_settings_module_1 = require("../../settings/appSettings/app-settings.module");
const txn_date_module_1 = require("../../txn-date/txn-date.module");
const stock_cogs_mode_service_1 = require("../posting/stock-cogs-mode.service");
const stock_posting_module_1 = require("../posting/stock-posting.module");
const selling_price_bulk_module_1 = require("../selling-price-bulk/selling-price-bulk.module");
const stock_voucher_exception_filter_1 = require("../stock-voucher/stock-voucher-exception.filter");
const stock_cleaning_controller_1 = require("./stock-cleaning.controller");
const stock_cleaning_service_1 = require("./stock-cleaning.service");
const stock_conversion_controller_1 = require("./stock-conversion.controller");
const stock_conversion_gateway_1 = require("./stock-conversion.gateway");
const stock_conversion_prices_1 = require("./stock-conversion.prices");
const stock_conversion_service_1 = require("./stock-conversion.service");
const stock_conversion_store_1 = require("./stock-conversion.store");
const stock_conversion_worker_1 = require("./stock-conversion.worker");
let StockConversionModule = class StockConversionModule {
};
exports.StockConversionModule = StockConversionModule;
exports.StockConversionModule = StockConversionModule = __decorate([
    (0, common_1.Module)({
        imports: [
            stock_posting_module_1.StockPostingModule,
            posting_module_1.CommonPostingModule,
            app_settings_module_1.AppSettingsModule,
            item_recipe_module_1.ItemRecipeModule,
            selling_price_bulk_module_1.SellingPriceBulkModule,
            item_price_log_module_1.ItemPriceLogModule,
            audit_log_module_1.AuditLogModule,
            txn_date_module_1.TxnDateModule,
        ],
        controllers: [stock_conversion_controller_1.StockConversionController, stock_cleaning_controller_1.StockCleaningController],
        providers: [
            stock_conversion_service_1.StockConversionService,
            stock_cleaning_service_1.StockCleaningService,
            stock_conversion_worker_1.StockConversionWorker,
            stock_conversion_gateway_1.StockConversionGateway,
            stock_conversion_store_1.StockConversionStore,
            stock_conversion_prices_1.StockConversionPrices,
            stock_cogs_mode_service_1.StockCogsModeService,
            stock_voucher_exception_filter_1.StockVoucherExceptionFilter,
        ],
        exports: [stock_conversion_service_1.StockConversionService, stock_cleaning_service_1.StockCleaningService],
    })
], StockConversionModule);
//# sourceMappingURL=stock-conversion.module.js.map