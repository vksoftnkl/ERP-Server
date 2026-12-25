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
exports.StockConversionController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const error_wording_1 = require("../../../common/error-wording/error-wording");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const rights_1 = require("../../../common/posting/rights");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const stock_voucher_exception_filter_1 = require("../stock-voucher/stock-voucher-exception.filter");
const save_stock_conversion_dto_1 = require("./dto/save-stock-conversion.dto");
const stock_conversion_response_dto_1 = require("./dto/stock-conversion-response.dto");
const stock_conversion_constants_1 = require("./stock-conversion.constants");
const stock_conversion_service_1 = require("./stock-conversion.service");
function withNotes(document, notes) {
    return { ...document, notes: notes.map((n) => ({ ...n, user: (0, error_wording_1.wordingFor)(n) })) };
}
let StockConversionController = class StockConversionController {
    service;
    prisma;
    requestContext;
    constructor(service, prisma, requestContext) {
        this.service = service;
        this.prisma = prisma;
        this.requestContext = requestContext;
    }
    async save(dto) {
        const { scvId, newScvId, accYear } = dto.header;
        const edit = !!scvId || (!!newScvId && (await this.service.changesDraft(newScvId, accYear)));
        await this.requireRight(edit ? 'edit' : 'create', edit ? 'edit a stock conversion' : 'create a stock conversion');
        if (dto.header.post === true) {
            await this.requireRight('post', 'post a stock conversion');
        }
        const result = await this.service.save(dto);
        const posted = dto.header.post === true;
        return {
            success: true,
            message: posted ? `${result.document.header.refno} posted` : `${result.document.header.refno} saved`,
            data: posted ? withNotes(result.document, result.notes) : result.document,
        };
    }
    async validate(dto) {
        await this.requireRight('view', 'open a stock conversion');
        const data = await this.service.validate(dto);
        const n = data.problems?.length ?? 0;
        return { success: true, message: n ? `${n} problem${n === 1 ? '' : 's'}` : 'No problems', data };
    }
    async post(dto) {
        await this.requireRight('post', 'post a stock conversion');
        const result = await this.service.post(dto);
        return { success: true, message: `${result.document.header.refno} posted`, data: withNotes(result.document, result.notes) };
    }
    async get(query) {
        await this.requireRight('view', 'open a stock conversion');
        const data = await this.service.get(query);
        return { success: true, message: 'Stock conversion fetched', data };
    }
    async cancel(dto) {
        await this.requireRight('cancel', 'cancel a stock conversion');
        const result = await this.service.cancel(dto);
        return { success: true, message: `${result.document.header.refno} cancelled`, data: withNotes(result.document, result.notes) };
    }
    async requireRight(right, action) {
        await (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.requestContext.getUserId(),
            menuId: stock_conversion_constants_1.STOCK_CONVERSION_MENU_ID,
            right,
            codePrefix: stock_conversion_constants_1.SCV_RIGHT_PREFIX,
            action,
        });
    }
};
exports.StockConversionController = StockConversionController;
__decorate([
    (0, common_1.Post)('save'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Create or update a DRAFT Make / Break; with header.post = true save and post in one call',
        description: 'Numbered at the first save per device (SCV/2026-2027/D14/00012). Lines with Qty 0 are dropped; the recipes are frozen into the entry; What goes in is rebuilt (one row per input, its From godown as sent or by Q15 / Q18); a blank batch on a made line is the entry\'s number (D14-00012); the empty-bag scrap line is suggested (inventory.empty_bag_item, N4). The kept lines are stored 1..n (a Qty-0 line leaves no gap; a refused /save names the positions as sent). The answer is the document (as /get); with post: true it also carries data.notes as /post does.',
    }),
    (0, swagger_1.ApiCreatedResponse)({ type: stock_conversion_response_dto_1.StockConversionDocumentResponseDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'SCV_NOT_DRAFT, SCV_NUMBER_TAKEN; with post: the confirmable SCV_LOSS_ABOVE_ALLOWED / SCV_PRICE_BELOW_COST (warning), SCV / STOCK_GODOWN_FROZEN.' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_stock_conversion_dto_1.SaveStockConversionDto]),
    __metadata("design:returntype", Promise)
], StockConversionController.prototype, "save", null);
__decorate([
    (0, common_1.Post)('validate'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'The worked document for the same body as /save, with every refusal the post would give — writes nothing',
        description: 'problems[]: { code, field, line, message, params, rule?, status, stage SAVE | POST, confirmable, user }. The costs are a preview: the post works them from the lots it actually takes.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: stock_conversion_response_dto_1.StockConversionDocumentResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_stock_conversion_dto_1.SaveStockConversionDto]),
    __metadata("design:returntype", Promise)
], StockConversionController.prototype, "validate", null);
__decorate([
    (0, common_1.Post)('post'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'Post a DRAFT: REPACK_OUT then REPACK_IN through the stock engine, Q4 prices, the SCV accounts voucher (PERPETUAL), in one transaction',
        description: 'data.notes [ { code, field, lineNo, message, params, rule?, user } ] (the /cancel shape): PUR_PRICE_KEPT_NEWER (rule MAKE, field items.N, params n, item, unit, when, who, source) when a typed MRP / RET lost its new price line to another writer at the same moment; usually empty.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: stock_conversion_response_dto_1.StockConversionDocumentResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_stock_conversion_dto_1.PostStockConversionDto]),
    __metadata("design:returntype", Promise)
], StockConversionController.prototype, "post", null);
__decorate([
    (0, common_1.Get)('get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'One entry: a draft re-worked as /validate does (no problems), a posted / cancelled one as it posted' }),
    (0, swagger_1.ApiOkResponse)({ type: stock_conversion_response_dto_1.StockConversionDocumentResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_stock_conversion_dto_1.GetStockConversionQueryDto]),
    __metadata("design:returntype", Promise)
], StockConversionController.prototype, "get", null);
__decorate([
    (0, common_1.Post)('cancel'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'Cancel: a DRAFT → CANCELLED; a POSTED entry reversed (IN, then OUT; accounts; Q4 prices put back when untouched)',
        description: 'data.notes (PUR_PRICE_RESTORED / PUR_PRICE_KEPT_ON_CANCEL, worded) say what happened to the Q4 prices.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: stock_conversion_response_dto_1.StockConversionDocumentResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'SCV_CANCEL_OUTPUT_USED, SCV_NOT_DRAFT (already cancelled).' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'SCV_CANCEL_REASON_REQUIRED.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_stock_conversion_dto_1.CancelStockConversionDto]),
    __metadata("design:returntype", Promise)
], StockConversionController.prototype, "cancel", null);
exports.StockConversionController = StockConversionController = __decorate([
    (0, swagger_1.ApiTags)('Stock Conversion'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'SCV_RIGHT_<RIGHT>: the right is not ticked on menu 43.' }),
    (0, common_1.Controller)('stock/conversion'),
    (0, common_1.UseFilters)(stock_voucher_exception_filter_1.StockVoucherExceptionFilter),
    __metadata("design:paramtypes", [stock_conversion_service_1.StockConversionService,
        prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService])
], StockConversionController);
//# sourceMappingURL=stock-conversion.controller.js.map