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
exports.CouponController = exports.COUPON_MENU_ID = void 0;
const cache_manager_1 = require("@nestjs/cache-manager");
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const rights_1 = require("../../../common/posting/rights");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const coupon_exception_filter_1 = require("./coupon-exception.filter");
const coupon_service_1 = require("./coupon.service");
const coupon_numbers_dto_1 = require("./dto/coupon-numbers.dto");
const save_coupon_dto_1 = require("./dto/save-coupon.dto");
exports.COUPON_MENU_ID = 326;
let CouponController = class CouponController {
    service;
    prisma;
    ctx;
    constructor(service, prisma, ctx) {
        this.service = service;
        this.prisma = prisma;
        this.ctx = ctx;
    }
    async right(right, action) {
        await (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.ctx.getUserId(),
            menuId: exports.COUPON_MENU_ID,
            right,
            codePrefix: 'COUPON',
            action,
        });
    }
    async save(dto) {
        await this.right(dto.lcb_id ? 'edit' : 'create', 'save a coupon');
        return { success: true, message: 'Coupon saved', data: await this.service.save(dto) };
    }
    async get(lcbId) {
        await this.right('view', 'open a coupon');
        return { success: true, message: 'Coupon fetched', data: await this.service.get(lcbId) };
    }
    async seasons() {
        await this.right('view', 'open coupons');
        return { success: true, message: 'Seasons fetched', data: await this.service.seasons() };
    }
    async remove(lcbId) {
        await this.right('delete', 'delete a coupon');
        return { success: true, message: 'Coupon deleted', data: await this.service.remove(lcbId) };
    }
    async make(dto) {
        await this.right('edit', 'make coupon numbers');
        return { success: true, message: 'Numbers made', data: await this.service.makeNumbers(dto) };
    }
    async give(dto) {
        await this.right('edit', 'give coupons');
        return { success: true, message: 'Coupons given', data: await this.service.giveNumbers(dto) };
    }
    async block(dto) {
        await this.right('edit', 'block coupons');
        return {
            success: true,
            message: 'Coupons blocked',
            data: await this.service.blockNumbers(dto),
        };
    }
};
exports.CouponController = CouponController;
__decorate([
    (0, common_1.Post)('create'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Create or update a coupon with its rules (update when lcb_id is sent)',
    }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_coupon_dto_1.SaveCouponDto]),
    __metadata("design:returntype", Promise)
], CouponController.prototype, "save", null);
__decorate([
    (0, common_1.Get)('get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'One coupon: its fields, its rules and the count of its numbers' }),
    (0, swagger_1.ApiQuery)({ name: 'lcb_id', schema: { type: 'string', format: 'uuid' } }),
    __param(0, (0, common_1.Query)('lcb_id', new common_1.ParseUUIDPipe())),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], CouponController.prototype, "get", null);
__decorate([
    (0, common_1.Get)('seasons'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Season names already used by this company, newest first' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], CouponController.prototype, "seasons", null);
__decorate([
    (0, common_1.Delete)('delete'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Delete a coupon none of whose numbers were given' }),
    (0, swagger_1.ApiQuery)({ name: 'lcb_id', schema: { type: 'string', format: 'uuid' } }),
    __param(0, (0, common_1.Query)('lcb_id', new common_1.ParseUUIDPipe())),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], CouponController.prototype, "remove", null);
__decorate([
    (0, common_1.Post)('numbers/make'),
    (0, common_1.HttpCode)(200),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Make numbers from - to. They do not work until they are given.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [coupon_numbers_dto_1.CouponRangeDto]),
    __metadata("design:returntype", Promise)
], CouponController.prototype, "make", null);
__decorate([
    (0, common_1.Post)('numbers/give'),
    (0, common_1.HttpCode)(200),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Give numbers from - to, to a customer or by hand to anyone' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [coupon_numbers_dto_1.GiveCouponsDto]),
    __metadata("design:returntype", Promise)
], CouponController.prototype, "give", null);
__decorate([
    (0, common_1.Post)('numbers/block'),
    (0, common_1.HttpCode)(200),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Block numbers from - to (lost or stolen)' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [coupon_numbers_dto_1.BlockCouponsDto]),
    __metadata("design:returntype", Promise)
], CouponController.prototype, "block", null);
exports.CouponController = CouponController = __decorate([
    (0, swagger_1.ApiTags)('Coupons'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, cache_manager_1.CacheTTL)(1),
    (0, common_1.Controller)('coupons'),
    (0, common_1.UseFilters)(coupon_exception_filter_1.CouponExceptionFilter),
    __metadata("design:paramtypes", [coupon_service_1.CouponService,
        prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService])
], CouponController);
//# sourceMappingURL=coupon.controller.js.map