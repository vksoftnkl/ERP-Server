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
exports.SuppliersController = void 0;
const cache_manager_1 = require("@nestjs/cache-manager");
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const data_change_service_1 = require("../../../common/data-changes/data-change.service");
const party_response_dto_1 = require("../../../common/party/party-response.dto");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const save_supplier_dto_1 = require("./dto/save-supplier.dto");
const supplier_response_dto_1 = require("./dto/supplier-response.dto");
const supplier_exception_filter_1 = require("./supplier-exception.filter");
const suppliers_service_1 = require("./suppliers.service");
const api_version_1 = require("../../../common/constants/api-version");
let SuppliersController = class SuppliersController {
    suppliersService;
    dataChangeService;
    constructor(suppliersService, dataChangeService) {
        this.suppliersService = suppliersService;
        this.dataChangeService = dataChangeService;
    }
    async save(saveSupplierDto, request) {
        await this.suppliersService.assertSaveRight(!saveSupplierDto.supId);
        const data = await this.suppliersService.save(saveSupplierDto);
        if (data.partySync?.otherRoleUpdated) {
            this.dataChangeService.publish({
                resource: 'customers',
                method: 'POST',
                at: Date.now(),
                originSessionId: request.user?.sid ?? null,
            });
        }
        return {
            success: true,
            message: saveSupplierDto.supId
                ? 'Supplier updated successfully'
                : 'Supplier created successfully',
            data,
        };
    }
    async getById(supId) {
        const data = await this.suppliersService.getById(supId);
        return {
            success: true,
            message: 'Supplier fetched successfully',
            data,
        };
    }
    async deleteCheck(supId) {
        const data = await this.suppliersService.deleteCheck(supId);
        return { success: true, message: 'Supplier delete check', data };
    }
    async remove(supId) {
        const data = await this.suppliersService.softDelete(supId);
        return {
            success: true,
            message: 'Supplier deleted successfully',
            data,
        };
    }
};
exports.SuppliersController = SuppliersController;
__decorate([
    (0, common_1.Post)('create'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Create or update supplier (by supId presence)',
        description: 'Menu-22 right: create (no supId) or edit (supId) — 403 PURCHASE_SUPPLIER_RIGHT_CREATE / _EDIT. ' +
            '409 PARTY_GSTIN_IN_USE (confirmable) when the GST No is new or changed and another supplier / ' +
            'customer / ledger of the company holds it; re-post with supGstinConfirmed: true to save anyway. ' +
            '409 PURCHASE_SUPPLIER_NAME_EXISTS on supName for EVERY name clash (another supplier, a customer, ' +
            'any account ledger in reach, or the race). A NEW supplier\'s error item carries the offer: ' +
            'offer ("yes" when a suggestion is usable, else "no"; it picks the wording), params {holderWord, holder}, ' +
            'holder {id, name, kind CUSTOMER|SUPPLIER|PARTY|LEDGER, city? mobile? (a supplier), areaName? mobile? (a customer)}, ' +
            'suggestions[{kind CITY|MOBILE, name, free, usable, reason PARTY_NAME_OFFER_TAKEN|_NO_CITY|_NO_MOBILE|_TOO_LONG, reasonText}] ' +
            '(from supCity and the last 10 digits of supPhone), looksSame[{by CITY|MOBILE|CUSTOMER, value, code ' +
            'PARTY_NAME_OFFER_SAME_CITY|_SAME_SUPPLIER_MOBILE|_IS_CUSTOMER, text}]. Re-post the same body with the chosen supName. ' +
            'A rename (supId) gets holder + offer "no" only; a link create (supLinkLedId) is unchanged.',
    }),
    (0, swagger_1.ApiCreatedResponse)({ type: supplier_response_dto_1.SupplierSuccessSaveDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_supplier_dto_1.SaveSupplierDto, Object]),
    __metadata("design:returntype", Promise)
], SuppliersController.prototype, "save", null);
__decorate([
    (0, common_1.Get)('get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Get supplier by id' }),
    (0, swagger_1.ApiQuery)({ name: 'supId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiOkResponse)({ type: supplier_response_dto_1.SupplierSuccessSingleDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    __param(0, (0, common_1.Query)('supId', new common_1.ParseUUIDPipe({ version: '7' }))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], SuppliersController.prototype, "getById", null);
__decorate([
    (0, common_1.Get)('delete-check'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Would DELETE /suppliers/delete go through? (uses, balance per company, cheques, drafts)',
        description: 'Party rules D1-4. 200 even when the delete would be refused: canDelete / refusalCode / refusals[] say why; uses[] lists what uses the supplier. Needs the menu-22 delete right.',
    }),
    (0, swagger_1.ApiQuery)({ name: 'supId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiOkResponse)({ type: party_response_dto_1.PartyDeleteCheckSuccessDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    __param(0, (0, common_1.Query)('supId', new common_1.ParseUUIDPipe({ version: '7' }))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], SuppliersController.prototype, "deleteCheck", null);
__decorate([
    (0, common_1.Delete)('delete'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Soft delete supplier by id',
        description: 'Menu-22 delete right. 409 PURCHASE_SUPPLIER_IN_USE (first, with uses[]) when any document but a cancelled one, a voucher or a master uses it; ' +
            '409 PURCHASE_SUPPLIER_HAS_BALANCE / _HAS_CHEQUE_IN_HAND when the ledger goes with the supplier and is not settled.',
    }),
    (0, swagger_1.ApiConflictResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    (0, swagger_1.ApiQuery)({ name: 'supId', schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiOkResponse)({ type: supplier_response_dto_1.SupplierSuccessDeleteDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: supplier_response_dto_1.SupplierErrorResponseDto }),
    __param(0, (0, common_1.Query)('supId', new common_1.ParseUUIDPipe({ version: '7' }))),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [String]),
    __metadata("design:returntype", Promise)
], SuppliersController.prototype, "remove", null);
exports.SuppliersController = SuppliersController = __decorate([
    (0, swagger_1.ApiTags)('Suppliers'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, cache_manager_1.CacheTTL)(1),
    (0, common_1.Controller)('suppliers'),
    (0, common_1.UseFilters)(supplier_exception_filter_1.SupplierExceptionFilter),
    __metadata("design:paramtypes", [suppliers_service_1.SuppliersService,
        data_change_service_1.DataChangeService])
], SuppliersController);
//# sourceMappingURL=suppliers.controller.js.map