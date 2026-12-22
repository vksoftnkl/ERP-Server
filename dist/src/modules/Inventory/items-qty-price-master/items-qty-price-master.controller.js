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
exports.ItemsQtyPriceMasterController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const item_qty_price_response_dto_1 = require("./dto/item-qty-price-response.dto");
const get_item_qty_price_query_dto_1 = require("./dto/get-item-qty-price-query.dto");
const delete_item_qty_price_dto_1 = require("./dto/delete-item-qty-price.dto");
const save_item_qty_price_dto_1 = require("./dto/save-item-qty-price.dto");
const item_qty_price_exception_filter_1 = require("./item-qty-price-exception.filter");
const items_qty_price_master_service_1 = require("./items-qty-price-master.service");
const item_qty_price_error_codes_1 = require("./types/item-qty-price-error-codes");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const request_payload_validation_util_1 = require("../../../common/utils/request-payload-validation.util");
const api_version_1 = require("../../../common/constants/api-version");
let ItemsQtyPriceMasterController = class ItemsQtyPriceMasterController {
    itemsQtyPriceMasterService;
    constructor(itemsQtyPriceMasterService) {
        this.itemsQtyPriceMasterService = itemsQtyPriceMasterService;
    }
    async save(body) {
        await this.itemsQtyPriceMasterService.assertSaveRightsOfBody(body);
        const saveItemQtyPriceDtos = await this.resolveSavePayload(body);
        await this.itemsQtyPriceMasterService.assertSaveRights(saveItemQtyPriceDtos);
        await this.itemsQtyPriceMasterService.assertItemsVisibleOf(saveItemQtyPriceDtos);
        await this.itemsQtyPriceMasterService.assertOwnCompanySlabsOf(saveItemQtyPriceDtos);
        await this.itemsQtyPriceMasterService.assertSlabBranchesOfCompanyOf(saveItemQtyPriceDtos);
        await this.itemsQtyPriceMasterService.assertSellingLevelsOf(saveItemQtyPriceDtos);
        await this.itemsQtyPriceMasterService.assertChainSlabsAllowedOf(saveItemQtyPriceDtos);
        await this.itemsQtyPriceMasterService.assertOwnBranchSlabsOf(saveItemQtyPriceDtos);
        const data = await this.itemsQtyPriceMasterService.save(saveItemQtyPriceDtos);
        return {
            success: true,
            message: 'Item qty prices saved successfully',
            data,
        };
    }
    async getById(query) {
        const queryDto = await (0, request_payload_validation_util_1.validateDto)(query, get_item_qty_price_query_dto_1.GetItemQtyPriceQueryDto, {
            type: 'query',
        });
        await this.itemsQtyPriceMasterService.assertRight('view', 'open Qty-wise Prices');
        if (queryDto.iqp_id) {
            const data = await this.itemsQtyPriceMasterService.getById(queryDto.iqp_id);
            return { success: true, message: 'Item qty price fetched successfully', data };
        }
        const result = await this.itemsQtyPriceMasterService.list(queryDto);
        return {
            success: true,
            message: 'Item qty prices fetched successfully',
            data: result.items,
            meta: result.meta,
        };
    }
    async remove(body, iqpId) {
        await this.itemsQtyPriceMasterService.assertRight('delete', 'remove qty-wise prices');
        const deleteItemQtyPriceDto = await this.resolveDeletePayload(body, iqpId);
        const isArray = Array.isArray(deleteItemQtyPriceDto);
        const ids = isArray
            ? deleteItemQtyPriceDto.map((item) => item.iqp_id)
            : deleteItemQtyPriceDto.iqp_id;
        await this.itemsQtyPriceMasterService.assertSlabItemsVisibleOf(ids);
        await this.itemsQtyPriceMasterService.assertOwnCompanySlabIdsOf(ids);
        await this.itemsQtyPriceMasterService.assertOwnBranchSlabIdsOf(ids);
        const data = await this.itemsQtyPriceMasterService.softDelete(ids);
        return {
            success: true,
            message: this.buildToggleDeleteMessage(data),
            data,
        };
    }
    async restore(body, iqpId) {
        await this.itemsQtyPriceMasterService.assertRight('delete', 'restore qty-wise prices');
        const deleteItemQtyPriceDto = await this.resolveDeletePayload(body, iqpId);
        const isArray = Array.isArray(deleteItemQtyPriceDto);
        const ids = isArray
            ? deleteItemQtyPriceDto.map((item) => item.iqp_id)
            : deleteItemQtyPriceDto.iqp_id;
        await this.itemsQtyPriceMasterService.assertSlabItemsVisibleOf(ids);
        await this.itemsQtyPriceMasterService.assertOwnCompanySlabIdsOf(ids);
        await this.itemsQtyPriceMasterService.assertOwnBranchSlabIdsOf(ids);
        const data = await this.itemsQtyPriceMasterService.restore(ids);
        return {
            success: true,
            message: this.buildToggleDeleteMessage(data),
            data,
        };
    }
    async resolveSavePayload(body) {
        if (!Array.isArray(body)) {
            (0, module_service_utils_1.throwInventoryBadRequest)('Validation failed', [
                {
                    field: 'request',
                    code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.PAYLOAD_NOT_ARRAY,
                    message: 'Request payload must be an array of item qty prices',
                },
            ]);
        }
        return (await (0, request_payload_validation_util_1.validateSingleOrArrayDto)(body, save_item_qty_price_dto_1.SaveItemQtyPriceDto));
    }
    buildToggleDeleteMessage(data) {
        if (Array.isArray(data)) {
            if (data.every((item) => item.deleted)) {
                return 'Item qty prices deleted successfully';
            }
            if (data.every((item) => !item.deleted)) {
                return 'Item qty prices restored successfully';
            }
            return 'Item qty prices updated successfully';
        }
        return data.deleted
            ? 'Item qty price deleted successfully'
            : 'Item qty price restored successfully';
    }
    async resolveDeletePayload(body, iqpId) {
        if ((0, request_payload_validation_util_1.hasRequestPayload)(body)) {
            return await (0, request_payload_validation_util_1.validateSingleOrArrayDto)(body, delete_item_qty_price_dto_1.DeleteItemQtyPriceDto);
        }
        if (!iqpId?.trim()) {
            (0, module_service_utils_1.throwInventoryBadRequest)('Validation failed', [
                { field: 'iqp_id', code: item_qty_price_error_codes_1.ItemQtyPriceErrorCode.ID_REQUIRED, message: 'iqp_id is required' },
            ]);
        }
        return await (0, request_payload_validation_util_1.validateDto)({
            iqp_id: iqpId,
        }, delete_item_qty_price_dto_1.DeleteItemQtyPriceDto, {
            type: 'query',
        });
    }
};
exports.ItemsQtyPriceMasterController = ItemsQtyPriceMasterController;
__decorate([
    (0, common_1.Post)('create'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Create or update item qty prices (array; each row updates when iqp_id is present)',
        description: 'Menu 244 rights (plan 2026-11-05 §4.3): CREATE for a row without iqp_id, EDIT for a row ' +
            'with one (403 ITEM_QTY_PRICE_RIGHT_CREATE / _EDIT). The price level, after the save, must ' +
            'be blank or an active selling level 1–4 (422 ITEM_QTY_PRICE_LEVEL_NOT_SELLING). A slab ' +
            'for all branches (branch blank) needs a head-office user type (403 ' +
            'ITEM_QTY_PRICE_CHAIN_HQ_ONLY); any other user type saves only slabs of the branch it ' +
            'logged in at — the stored branch and the branch after the save (403 ' +
            'ITEM_QTY_PRICE_OTHER_BRANCH, field <index>.iqp_branch_id). A slab of another company than ' +
            "the login's (stored, or after the save) is 403 AUTH_COMPANY_NOT_ALLOWED (rule " +
            'OTHER_COMPANY_SLAB, field <index>.iqp_company_id); a company-blank slab is for every ' +
            'company. A slab added or changed with a branch must name a branch of its company (company ' +
            "blank: of the login's), else 403 AUTH_BRANCH_NOT_ALLOWED (rule SLAB_BRANCH_OF_COMPANY, field " +
            "<index>.iqp_branch_id). An item the login's company (and branch, when it has one) cannot " +
            'see is 404 LOOKUP_ITEM_NOT_FOUND (field <index>.iqp_item_id), before the company checks. A ' +
            "company-blank slab on a branch is that branch's company's. % off below 0 or 100 and above is " +
            '422 ITEM_QTY_PRICE_PCT_RANGE, a ₹ off / fixed price ' +
            'below 0 422 ITEM_QTY_PRICE_VALUE_NEGATIVE. The rights are checked before the body is ' +
            'validated.',
    }),
    (0, swagger_1.ApiBody)({
        schema: {
            type: 'array',
            items: { $ref: (0, swagger_1.getSchemaPath)(save_item_qty_price_dto_1.SaveItemQtyPriceDto) },
        },
    }),
    (0, swagger_1.ApiCreatedResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceSuccessSaveDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ItemsQtyPriceMasterController.prototype, "save", null);
__decorate([
    (0, common_1.Get)('get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Get item qty price by iqp_id, or list with optional filters/pagination',
        description: 'Needs VIEW on menu 244 (403 ITEM_QTY_PRICE_RIGHT_VIEW).',
    }),
    (0, swagger_1.ApiQuery)({ name: 'iqp_item_id', required: false, schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiOkResponse)({
        schema: {
            oneOf: [
                { $ref: (0, swagger_1.getSchemaPath)(item_qty_price_response_dto_1.ItemQtyPriceSuccessSingleDto) },
                { $ref: (0, swagger_1.getSchemaPath)(item_qty_price_response_dto_1.ItemQtyPriceSuccessListDto) },
            ],
        },
    }),
    (0, swagger_1.ApiBadRequestResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object]),
    __metadata("design:returntype", Promise)
], ItemsQtyPriceMasterController.prototype, "getById", null);
__decorate([
    (0, common_1.Delete)('delete'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Soft delete item qty price slab(s) by id',
        description: 'Deletes only — it is not a toggle: a slab that is already deleted is a 409 (use POST ' +
            '/item-qty-prices/restore). A batch is all-or-nothing. Needs DELETE on menu 244 (403 ' +
            'ITEM_QTY_PRICE_RIGHT_DELETE), checked first; a user type that is not head office removes ' +
            'only slabs of the branch it logged in at (403 ITEM_QTY_PRICE_OTHER_BRANCH). A slab of ' +
            "another company than the login's (its company, else its branch's) is 403 " +
            'AUTH_COMPANY_NOT_ALLOWED (rule OTHER_COMPANY_SLAB). A slab whose item the login cannot see ' +
            'is 404 LOOKUP_ITEM_NOT_FOUND first.',
    }),
    (0, swagger_1.ApiQuery)({ name: 'iqp_id', required: false, schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiBody)({
        required: false,
        schema: {
            oneOf: [
                { $ref: (0, swagger_1.getSchemaPath)(delete_item_qty_price_dto_1.DeleteItemQtyPriceDto) },
                {
                    type: 'array',
                    items: { $ref: (0, swagger_1.getSchemaPath)(delete_item_qty_price_dto_1.DeleteItemQtyPriceDto) },
                },
            ],
        },
    }),
    (0, swagger_1.ApiOkResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceSuccessDeleteDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Query)('iqp_id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], ItemsQtyPriceMasterController.prototype, "remove", null);
__decorate([
    (0, common_1.Post)('restore'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Restore soft-deleted item qty price slab(s) by id',
        description: '409 when a slab is not deleted, or when a live slab now holds the same key. A batch is ' +
            'all-or-nothing. Needs DELETE on menu 244 (403 ITEM_QTY_PRICE_RIGHT_DELETE), checked ' +
            'first; a user type that is not head office restores only slabs of the branch it logged ' +
            "in at (403 ITEM_QTY_PRICE_OTHER_BRANCH). A slab of another company than the login's is " +
            '403 AUTH_COMPANY_NOT_ALLOWED (rule OTHER_COMPANY_SLAB; a company-blank slab is its ' +
            "branch's company's). A slab whose item the login cannot see is 404 LOOKUP_ITEM_NOT_FOUND first.",
    }),
    (0, swagger_1.ApiQuery)({ name: 'iqp_id', required: false, schema: { type: 'string', format: 'uuid' } }),
    (0, swagger_1.ApiBody)({
        required: false,
        schema: {
            oneOf: [
                { $ref: (0, swagger_1.getSchemaPath)(delete_item_qty_price_dto_1.DeleteItemQtyPriceDto) },
                {
                    type: 'array',
                    items: { $ref: (0, swagger_1.getSchemaPath)(delete_item_qty_price_dto_1.DeleteItemQtyPriceDto) },
                },
            ],
        },
    }),
    (0, swagger_1.ApiCreatedResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceSuccessDeleteDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Query)('iqp_id')),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [Object, String]),
    __metadata("design:returntype", Promise)
], ItemsQtyPriceMasterController.prototype, "restore", null);
exports.ItemsQtyPriceMasterController = ItemsQtyPriceMasterController = __decorate([
    (0, swagger_1.ApiTags)('Item Qty Prices'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiExtraModels)(save_item_qty_price_dto_1.SaveItemQtyPriceDto, delete_item_qty_price_dto_1.DeleteItemQtyPriceDto, item_qty_price_response_dto_1.ItemQtyPricePayloadDto, item_qty_price_response_dto_1.ItemQtyPriceDeleteResultDto, item_qty_price_response_dto_1.ItemQtyPriceSuccessSingleDto, item_qty_price_response_dto_1.ItemQtyPriceSuccessListDto),
    (0, swagger_1.ApiForbiddenResponse)({ type: item_qty_price_response_dto_1.ItemQtyPriceErrorResponseDto }),
    (0, common_1.Controller)('item-qty-prices'),
    (0, common_1.UseFilters)(item_qty_price_exception_filter_1.ItemQtyPriceExceptionFilter),
    __metadata("design:paramtypes", [items_qty_price_master_service_1.ItemsQtyPriceMasterService])
], ItemsQtyPriceMasterController);
//# sourceMappingURL=items-qty-price-master.controller.js.map