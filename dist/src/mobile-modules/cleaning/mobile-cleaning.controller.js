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
exports.MobileCleaningController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../common/constants/api-version");
const http_error_response_dto_1 = require("../../common/dto/http-error-response.dto");
const stock_voucher_exception_filter_1 = require("../../modules/stocks/stock-voucher/stock-voucher-exception.filter");
const mobile_cleaning_dto_1 = require("./dto/mobile-cleaning.dto");
const mobile_cleaning_service_1 = require("./mobile-cleaning.service");
let MobileCleaningController = class MobileCleaningController {
    service;
    constructor(service) {
        this.service = service;
    }
    async open(q) {
        return { success: true, message: 'Cleaning opened', data: await this.service.open(q) };
    }
    async save(dto) {
        const data = await this.service.save(dto);
        return { success: true, message: `${data.refno} posted`, data };
    }
};
exports.MobileCleaningController = MobileCleaningController;
__decorate([
    (0, common_1.Get)('open'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: "The phone's branch, its birds, staff and godowns, and today's cleanings, in one read; or the branches to pick from (branch null) when the login has none of its own" }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [mobile_cleaning_dto_1.MobileCleaningOpenQueryDto]),
    __metadata("design:returntype", Promise)
], MobileCleaningController.prototype, "open", null);
__decorate([
    (0, common_1.Post)('save'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Save and post one cleaning (safe to resend: clientUuid)' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [mobile_cleaning_dto_1.MobileCleaningSaveDto]),
    __metadata("design:returntype", Promise)
], MobileCleaningController.prototype, "save", null);
exports.MobileCleaningController = MobileCleaningController = __decorate([
    (0, swagger_1.ApiTags)('Mobile · Cleaning'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'SCV_RIGHT_<RIGHT> on menu 43, or MOBILE_DEVICE_*' }),
    (0, common_1.Controller)('mobile/cleaning'),
    (0, common_1.UseFilters)(stock_voucher_exception_filter_1.StockVoucherExceptionFilter),
    __metadata("design:paramtypes", [mobile_cleaning_service_1.MobileCleaningService])
], MobileCleaningController);
//# sourceMappingURL=mobile-cleaning.controller.js.map