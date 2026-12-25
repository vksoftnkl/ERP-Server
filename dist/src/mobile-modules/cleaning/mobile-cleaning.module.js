"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MobileCleaningModule = void 0;
const common_1 = require("@nestjs/common");
const stock_conversion_module_1 = require("../../modules/stocks/stock-conversion/stock-conversion.module");
const stock_voucher_exception_filter_1 = require("../../modules/stocks/stock-voucher/stock-voucher-exception.filter");
const mobile_cleaning_controller_1 = require("./mobile-cleaning.controller");
const mobile_cleaning_service_1 = require("./mobile-cleaning.service");
let MobileCleaningModule = class MobileCleaningModule {
};
exports.MobileCleaningModule = MobileCleaningModule;
exports.MobileCleaningModule = MobileCleaningModule = __decorate([
    (0, common_1.Module)({
        imports: [stock_conversion_module_1.StockConversionModule],
        controllers: [mobile_cleaning_controller_1.MobileCleaningController],
        providers: [mobile_cleaning_service_1.MobileCleaningService, stock_voucher_exception_filter_1.StockVoucherExceptionFilter],
    })
], MobileCleaningModule);
//# sourceMappingURL=mobile-cleaning.module.js.map