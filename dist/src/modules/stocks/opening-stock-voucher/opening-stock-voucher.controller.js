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
exports.OpeningStockVoucherController = exports.OPENING_STOCK_MENU_ID = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const txn_status_log_helper_1 = require("../../../common/txn-status-log/txn-status-log.helper");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const rights_1 = require("../../../common/posting/rights");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const error_wording_1 = require("../../../common/error-wording/error-wording");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const stock_voucher_exception_filter_1 = require("../stock-voucher/stock-voucher-exception.filter");
const stock_error_codes_1 = require("../types/stock-error-codes");
const stock_voucher_service_1 = require("../stock-voucher/stock-voucher.service");
const opening_stock_lookup_service_1 = require("./opening-stock-lookup.service");
const save_opening_stock_voucher_dto_1 = require("./dto/save-opening-stock-voucher.dto");
const list_opening_stock_voucher_query_dto_1 = require("./dto/list-opening-stock-voucher-query.dto");
const post_opening_stock_voucher_dto_1 = require("./dto/post-opening-stock-voucher.dto");
const import_opening_stock_voucher_dto_1 = require("./dto/import-opening-stock-voucher.dto");
const opening_stock_voucher_response_dto_1 = require("./dto/opening-stock-voucher-response.dto");
const OPENING_VCHR_TYPE_ID = 1;
exports.OPENING_STOCK_MENU_ID = 44;
const OPENING_RULES = {
    voucherType: 'OPENING',
    typeCode: 'OPN',
    refnoVchrTypeId: OPENING_VCHR_TYPE_ID,
    displayName: 'Opening stock',
    requiresToGodown: true,
    requiresFromGodown: false,
    isInward: true,
    ledgerTxnTypes: ['OPENING'],
    quantityMode: 'QTY',
    allowsCount: false,
    allowsToBranch: false,
    autoBatchNo: true,
    auditScreenName: 'Opening Stock',
    txnDateKind: 'SETUP',
    statusDocType: txn_status_log_helper_1.TxnStatusDocType.OPENING_STOCK,
    postShape: 'SIMPLE',
    refuseTypes: ['TRANSFER_IN', 'TRANSFER_OUT', 'REPACK_IN', 'REPACK_OUT'],
};
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
let OpeningStockVoucherController = class OpeningStockVoucherController {
    stockVoucherService;
    lookupService;
    prisma;
    ctx;
    constructor(stockVoucherService, lookupService, prisma, ctx) {
        this.stockVoucherService = stockVoucherService;
        this.lookupService = lookupService;
        this.prisma = prisma;
        this.ctx = ctx;
    }
    async right(right, action) {
        await (0, rights_1.assertMenuRight)(this.prisma, { userId: this.ctx.getUserId(), menuId: exports.OPENING_STOCK_MENU_ID, right, codePrefix: 'OPS', action });
    }
    async lookupItem(query) {
        const data = await this.lookupService.lookupItem(query);
        return {
            success: true,
            message: data.alreadyOpened
                ? `${data.itemName} already has an opening in this branch this year`
                : 'Item fetched successfully',
            data,
        };
    }
    async save(dto) {
        await this.right(dto.header.svhId ? 'edit' : 'create', 'save an opening stock');
        if (dto.header.status === 'POSTED' || dto.header.post === true) {
            await this.right('post', 'post an opening stock');
        }
        const data = await this.stockVoucherService.save(OPENING_RULES, dto);
        const saved = dto.header.svhId ? 'updated' : 'created';
        return {
            success: true,
            message: data.rowsPosted === null
                ? `Opening stock ${saved} successfully`
                : `Opening stock ${saved} and posted successfully — ${data.rowsPosted} ledger rows`,
            data,
        };
    }
    async load(query) {
        await this.right('view', 'open an opening stock');
        const data = await this.stockVoucherService.getById(OPENING_RULES, query.svhId, query.accYear, query.companyId, query.branchId);
        return { success: true, message: 'Opening stock fetched successfully', data };
    }
    async validate(query, req) {
        await this.right('view', 'check an opening stock');
        const data = await this.stockVoucherService.validate(OPENING_RULES, query.svhId, query.accYear, query.companyId, query.branchId);
        const dates = await this.stockVoucherService.validateDates(OPENING_RULES, query.svhId, query.accYear, query.companyId, query.branchId);
        const failing = data.filter((row) => row.problem !== null).length;
        return {
            success: true,
            message: (dates.length ? `${dates.length} date problem(s); ` : '') +
                (failing ? `${failing} of ${data.length} lines have problems` : `All ${data.length} lines are clean`),
            data,
            dateRefusals: (0, error_wording_1.withUserWording)({ errors: dates }, (0, error_wording_1.wordingLangOf)(req)).errors,
        };
    }
    async post(dto) {
        await this.right('post', 'post an opening stock');
        const data = await this.stockVoucherService.post(OPENING_RULES, dto.svhId, dto.accYear, dto.companyId, dto.branchId, dto.userId);
        return {
            success: true,
            message: `Opening stock posted successfully — ${data.rowsPosted} ledger rows`,
            data,
        };
    }
    async cancel(dto) {
        await this.right('cancel', 'cancel an opening stock');
        const data = await this.stockVoucherService.cancel(OPENING_RULES, dto.svhId, dto.accYear, dto.reason, dto.companyId, dto.branchId, dto.userId);
        return {
            success: true,
            message: data.rowsReversed
                ? `Opening stock cancelled successfully — ${data.rowsReversed} reversal rows`
                : 'Opening stock cancelled successfully — no stock had moved, so nothing was reversed',
            data,
        };
    }
    async import(dto, file) {
        await this.right('edit', 'import opening stock lines');
        const csvText = this.readCsv(file);
        const data = await this.stockVoucherService.importLines(OPENING_RULES, dto.svhId, dto.accYear, dto.companyId, dto.branchId, csvText, dto.userId);
        const failing = data.problems.filter((row) => row.problem !== null).length;
        return {
            success: true,
            message: failing
                ? `${data.linesImported} lines imported; ${failing} have problems`
                : `${data.linesImported} lines imported, all clean`,
            data,
        };
    }
    async reconcile(query) {
        await this.right('view', 'see the opening reconciliation');
        const data = await this.stockVoucherService.reconcile(OPENING_RULES, query.companyId, query.branchId, query.accYear, query.limit, query.offset);
        return { success: true, message: 'Opening reconciliation fetched successfully', data };
    }
    readCsv(file) {
        if (!file?.buffer?.length) {
            throw new common_1.BadRequestException({
                success: false,
                message: 'No file uploaded',
                errors: [
                    {
                        field: 'file',
                        code: stock_error_codes_1.StockErrorCode.IMPORT_FILE_MISSING,
                        message: 'Attach the CSV as the "file" part of the form.',
                    },
                ],
            });
        }
        if (file.buffer.length > MAX_IMPORT_BYTES) {
            throw new common_1.BadRequestException({
                success: false,
                message: 'File too large',
                errors: [
                    {
                        field: 'file',
                        code: stock_error_codes_1.StockErrorCode.IMPORT_FILE_TOO_LARGE,
                        message: `The file is ${Math.round(file.buffer.length / 1024)}KB; the limit is ${MAX_IMPORT_BYTES / 1024 / 1024}MB.`,
                    },
                ],
            });
        }
        return file.buffer.toString('utf8');
    }
};
exports.OpeningStockVoucherController = OpeningStockVoucherController;
__decorate([
    (0, common_1.Get)('item-lookup'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'The item picker — fill an opening line for one item',
        description: 'Unit, base unit (as an iuc_id), conversion factor, tax and cess, the tracking signature in force on onDate, an MRP / sale-price seed for the bucket, and whether the item already has an opening in this branch in the year onDate falls in (in godownId / bucket when sent; notes 143 #8). Deliberately returns no cost: the cost cell stays empty unless a human types one, so the engine can apply the rate source. 404 names which of the four causes left the item unpickable.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockItemLookupSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [list_opening_stock_voucher_query_dto_1.OpeningStockItemLookupQueryDto]),
    __metadata("design:returntype", Promise)
], OpeningStockVoucherController.prototype, "lookupItem", null);
__decorate([
    (0, common_1.Post)('create'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Create or update an opening stock document (by header.svhId presence)',
        description: "Update is a full replace of the lines. Saves a DRAFT unless header.status is 'POSTED', which saves and posts in one transaction — preflight, lots, ledger, balance and the status trail — so a line the preflight refuses fails the save too. rowsPosted on the response is null for a draft.",
    }),
    (0, swagger_1.ApiCreatedResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockSaveSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_opening_stock_voucher_dto_1.SaveOpeningStockVoucherDto]),
    __metadata("design:returntype", Promise)
], OpeningStockVoucherController.prototype, "save", null);
__decorate([
    (0, common_1.Get)('get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Load one opening stock document by svhId',
        description: 'Loads the document named by svhId, header and lines. This route does not list: svhId is required, and there are no status, date, search or paging filters — sending one is a 400.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockDocumentSuccessDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [list_opening_stock_voucher_query_dto_1.GetOpeningStockVoucherQueryDto]),
    __metadata("design:returntype", Promise)
], OpeningStockVoucherController.prototype, "load", null);
__decorate([
    (0, common_1.Get)('validate'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Preflight one opening stock document, line by line',
        description: 'Resolves the lot the way the engine would — without creating anything — and reports every line, problem null on the clean ones. Advisory: another till can post the same holding between this call and the post. ' +
            'Txn date rule (P2-2): dateRefusals[] (beside data) lists the date refusals the POST of this DRAFT would meet — field docDate (TXN_YEAR_NOT_SET_UP, VCH_YEAR_CLOSED, TXN_DATE_OUTSIDE_YEAR, TXN_DATE_FUTURE, TXN_DATE_BOOKS_LOCKED, TXN_DATE_NO_RIGHT …) and lines.{i}.mfgDate (TXN_PARTY_DATE_AFTER_DOC, with lineNo and sviId), each { field, code, message, params, rule?, lineNo?, sviId?, user }; empty for a posted / cancelled document.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockValidateSuccessDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __param(1, (0, common_1.Req)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [list_opening_stock_voucher_query_dto_1.OpeningStockVoucherRefQueryDto, Object]),
    __metadata("design:returntype", Promise)
], OpeningStockVoucherController.prototype, "validate", null);
__decorate([
    (0, common_1.Post)('post'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Post the opening — stock.fn_svh_post, the whole engine in one statement',
        description: 'Returns the reloaded document: the post fills lotId and costRateWot and recomputes every total on rows the client is still holding.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockPostSuccessDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [post_opening_stock_voucher_dto_1.PostOpeningStockVoucherDto]),
    __metadata("design:returntype", Promise)
], OpeningStockVoucherController.prototype, "post", null);
__decorate([
    (0, common_1.Post)('cancel'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Cancel a DRAFT or a POSTED opening — never a delete',
        description: 'A DRAFT is cancelled by moving the header: it has written no ledger row, so `rowsReversed` is 0 and nothing about stock can refuse it. Cancelling a draft is not the same act as deleting one — a cancelled draft stays on the list, numbered, with the reason on its trail, while a soft delete takes it out of play as though it had never been raised. Both are offered; the reason is what makes cancel the honest choice for an abandoned document.\n\n' +
            'A POSTED opening is reversed, and that can legitimately fail with 409: cancelling an opening after stock has been sold from it drives the holding negative, which fn_sml_apply refuses under BLOCK. The fix is an ADJUSTMENT, not a retry.\n\n' +
            'An already-CANCELLED opening is refused with the date it was cancelled on.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockCancelSuccessDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [post_opening_stock_voucher_dto_1.CancelOpeningStockVoucherDto]),
    __metadata("design:returntype", Promise)
], OpeningStockVoucherController.prototype, "cancel", null);
__decorate([
    (0, common_1.Post)('import'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file')),
    (0, swagger_1.ApiConsumes)('multipart/form-data'),
    (0, swagger_1.ApiBody)({ type: import_opening_stock_voucher_dto_1.ImportOpeningStockVoucherDto }),
    (0, swagger_1.ApiOperation)({
        summary: "Replace an existing DRAFT's lines from a CSV",
        description: 'Resolves item code and unit name to ids server-side, then goes through the ordinary save path so every line rule still applies. Ambiguity is refused, never guessed, and every bad row is reported at once. It never posts and never creates the document.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockImportSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: opening_stock_voucher_response_dto_1.OpeningStockErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [import_opening_stock_voucher_dto_1.ImportOpeningStockVoucherDto, Object]),
    __metadata("design:returntype", Promise)
], OpeningStockVoucherController.prototype, "import", null);
__decorate([
    (0, common_1.Get)('reconcile'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'What the branch started with, what it holds now, the difference',
        description: 'The opening figure comes from the ledger, not the document, so a cancelled opening correctly reads as zero.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: opening_stock_voucher_response_dto_1.OpeningReconcileSuccessDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [list_opening_stock_voucher_query_dto_1.OpeningStockReportQueryDto]),
    __metadata("design:returntype", Promise)
], OpeningStockVoucherController.prototype, "reconcile", null);
exports.OpeningStockVoucherController = OpeningStockVoucherController = __decorate([
    (0, swagger_1.ApiTags)('Opening Stock'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, common_1.Controller)('stock/opening'),
    (0, common_1.UseFilters)(stock_voucher_exception_filter_1.StockVoucherExceptionFilter),
    __metadata("design:paramtypes", [stock_voucher_service_1.StockVoucherService,
        opening_stock_lookup_service_1.OpeningStockLookupService,
        prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService])
], OpeningStockVoucherController);
//# sourceMappingURL=opening-stock-voucher.controller.js.map