"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BillModule = void 0;
const common_1 = require("@nestjs/common");
const audit_log_module_1 = require("../../audit-log/audit-log.module");
const charge_detail_module_1 = require("../../master/charge-detail/charge-detail.module");
const tender_detail_module_1 = require("../../accountsModule/tenderDetail/tender-detail.module");
const bill_controller_1 = require("./bill.controller");
const bill_exception_filter_1 = require("./bill-exception.filter");
const bill_service_1 = require("./bill.service");
const bill_lifecycle_service_1 = require("./bill-lifecycle.service");
const bill_read_service_1 = require("./bill-read.service");
const bill_band_service_1 = require("./bill-band.service");
const bill_retender_service_1 = require("./bill-retender.service");
const bill_void_service_1 = require("./bill-void.service");
const bill_voucher_type_service_1 = require("./bill-voucher-type.service");
const bill_auto_charges_service_1 = require("./bill-auto-charges.service");
const sale_order_module_1 = require("../sale-order/sale-order.module");
const quotation_module_1 = require("../quotation/quotation.module");
const posting_module_1 = require("../posting/posting.module");
const bill_balance_module_1 = require("../../accountsModule/billBalance/bill-balance.module");
const till_module_1 = require("../../till/till.module");
const delivery_core_module_1 = require("../delivery/core/delivery-core.module");
let BillModule = class BillModule {
};
exports.BillModule = BillModule;
exports.BillModule = BillModule = __decorate([
    (0, common_1.Module)({
        imports: [
            audit_log_module_1.AuditLogModule,
            charge_detail_module_1.ChargeDetailModule,
            tender_detail_module_1.TenderDetailModule,
            sale_order_module_1.SaleOrderModule,
            quotation_module_1.QuotationModule,
            posting_module_1.SalesPostingModule,
            bill_balance_module_1.BillBalanceModule,
            till_module_1.TillModule,
            delivery_core_module_1.DeliveryCoreModule,
        ],
        controllers: [bill_controller_1.BillController],
        providers: [
            bill_service_1.BillService,
            bill_read_service_1.BillReadService,
            bill_lifecycle_service_1.BillLifecycleService,
            bill_band_service_1.BillBandService,
            bill_retender_service_1.BillRetenderService,
            bill_void_service_1.BillVoidService,
            bill_voucher_type_service_1.BillVoucherTypeService,
            bill_auto_charges_service_1.BillAutoChargesService,
            bill_exception_filter_1.BillExceptionFilter,
        ],
        exports: [bill_service_1.BillService, bill_read_service_1.BillReadService, bill_lifecycle_service_1.BillLifecycleService],
    })
], BillModule);
//# sourceMappingURL=bill.module.js.map