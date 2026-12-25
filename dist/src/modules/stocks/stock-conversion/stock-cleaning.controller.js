"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.StockCleaningController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const rights_1 = require("../../../common/posting/rights");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const stock_voucher_exception_filter_1 = require("../stock-voucher/stock-voucher-exception.filter");
const save_stock_conversion_dto_1 = require("./dto/save-stock-conversion.dto");
const stock_conversion_constants_1 = require("./stock-conversion.constants");
const stock_cleaning_service_1 = require("./stock-cleaning.service");
let StockCleaningController = class StockCleaningController {
    service;
    prisma;
    requestContext;
    constructor(service, prisma, requestContext) {
        this.service = service;
        this.prisma = prisma;
        this.requestContext = requestContext;
    }
    async setup(q) {
        await this.requireView();
        return { success: true, message: 'Cleaning setup fetched', data: await this.service.setup(q) };
    }
    async day(q) {
        await this.requireView();
        return { success: true, message: 'Cleanings fetched', data: await this.service.day(q) };
    }
    async requireView() {
        await (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.requestContext.getUserId(),
            menuId: stock_conversion_constants_1.STOCK_CONVERSION_MENU_ID,
            right: 'view',
            codePrefix: stock_conversion_constants_1.SCV_RIGHT_PREFIX,
            action: 'open the cleanings',
        });
    }
};
exports.StockCleaningController = StockCleaningController;
__decorate([
    (0, common_1.Get)('setup'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'What a cleaning entry offers: the birds and their meat, the last kg a bird, stock, staff, godowns' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_stock_conversion_dto_1.StockCleaningQueryDto]),
    __metadata("design:returntype", Promise)
], StockCleaningController.prototype, "setup", null);
__decorate([
    (0, common_1.Get)('day'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: "One day's cleanings at a branch, with totals per bird and per cleaner" }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_stock_conversion_dto_1.StockCleaningQueryDto]),
    __metadata("design:returntype", Promise)
], StockCleaningController.prototype, "day", null);
exports.StockCleaningController = StockCleaningController = __decorate([
    (0, swagger_1.ApiTags)('Stock Conversion'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'SCV_RIGHT_VIEW: View is not ticked on menu 43.' }),
    (0, common_1.Controller)('stock/cleaning'),
    (0, common_1.UseFilters)(stock_voucher_exception_filter_1.StockVoucherExceptionFilter),
    __metadata("design:paramtypes", [stock_cleaning_service_1.StockCleaningService,
        prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService])
], StockCleaningController);
//# sourceMappingURL=stock-cleaning.controller.js.map