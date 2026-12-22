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
exports.ItemImportController = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const data_change_service_1 = require("../../../common/data-changes/data-change.service");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const import_file_reader_1 = require("../../../common/master-import/import-file.reader");
const item_import_exception_filter_1 = require("./item-import-exception.filter");
const item_import_service_1 = require("./item-import.service");
const item_import_dto_1 = require("./dto/item-import.dto");
const IMPORT_UPLOAD = {
    limits: { fileSize: import_file_reader_1.IMPORT_MULTER_MAX_BYTES, files: 1 },
    defParamCharset: 'utf8',
};
const PROBLEM_FILE_UPLOAD = {
    ...IMPORT_UPLOAD,
    limits: { ...IMPORT_UPLOAD.limits, fieldSize: 8 * 1024 * 1024 },
};
const FILE_REFUSALS = 'Refusals: 400 ITEM_IMPORT_FILE_MISSING; 422 ITEM_IMPORT_FILE_TOO_BIG / _FILE_TYPE / _FILE_UNREADABLE / ' +
    '_CSV_NOT_UTF8 / _SHEET_NOT_FOUND / _NO_NAME_COLUMN / _HEADER_TWICE / _TOO_MANY_ROWS (5,000) / ' +
    '_OLD_TEMPLATE (rev 3: a file of the 14-12 template; params column, sheet; no sheets list: another sheet cannot mend it); ' +
    '403 AUTH_COMPANY_NOT_ALLOWED / AUTH_BRANCH_NOT_ALLOWED.';
let ItemImportController = class ItemImportController {
    itemImportService;
    dataChangeService;
    constructor(itemImportService, dataChangeService) {
        this.itemImportService = itemImportService;
        this.dataChangeService = dataChangeService;
    }
    async template(dto, response) {
        this.send(response, await this.itemImportService.template(dto));
    }
    async check(dto, file) {
        const data = await this.itemImportService.check(dto, file);
        return {
            success: true,
            message: `${data.counts.all} row(s) checked: ${data.counts.ready} ready, ${data.counts.warning} warning, ${data.counts.duplicate} duplicate, ${data.counts.error} error`,
            data,
        };
    }
    async run(dto, request, file) {
        const data = await this.itemImportService.run(dto, file);
        if (data.counts.added > 0) {
            this.dataChangeService.publish({
                resource: 'items',
                method: 'POST',
                at: Date.now(),
                originSessionId: request.user?.sid ?? null,
            });
        }
        return {
            success: true,
            message: `${data.counts.added} of ${data.counts.sent} row(s) added`,
            data,
        };
    }
    async problemFile(dto, response, file) {
        this.send(response, await this.itemImportService.problemFile(dto, file));
    }
    send(response, file) {
        const safe = file.fileName.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 120) || 'items.xlsx';
        response.setHeader('Content-Type', item_import_service_1.XLSX_CONTENT_TYPE);
        response.setHeader('Content-Length', String(file.bytes.length));
        response.setHeader('Content-Disposition', `attachment; filename="${safe}"`);
        response.setHeader('Cache-Control', 'no-store');
        response.end(file.bytes);
    }
};
exports.ItemImportController = ItemImportController;
__decorate([
    (0, common_1.Post)('template'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'The .xlsx template for this company / branch. Menu 316 VIEW',
        description: 'Sheets "Items" (rev 3: row 1 a band naming each block — ITEM, UNIT 1, UNIT 2, UNIT 3, MORE (optional); ' +
            'row 2 the column names; rows 1-2 and Item name frozen; units biggest first, the last filled = the base; ' +
            'MORE grouped and collapsed behind Excel\'s [+]; no data rows), "How to fill" (8 steps, then one line per ' +
            'column) and "Lists" (units, groups, brands, categories, sections, taxes, Tracked as, suppliers, this ' +
            'branch\'s godowns, Yes / No, reorder types, food types, ITC). ' +
            '403 ITEM_IMPORT_RIGHT_VIEW / AUTH_COMPANY_NOT_ALLOWED / AUTH_BRANCH_NOT_ALLOWED.',
    }),
    (0, swagger_1.ApiProduces)(item_import_service_1.XLSX_CONTENT_TYPE),
    (0, swagger_1.ApiOkResponse)({ description: 'The workbook bytes (attachment item-import-template.xlsx).' }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [item_import_dto_1.ItemImportTemplateDto, Object]),
    __metadata("design:returntype", Promise)
], ItemImportController.prototype, "template", null);
__decorate([
    (0, common_1.Post)('check'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', IMPORT_UPLOAD)),
    (0, swagger_1.ApiConsumes)('multipart/form-data'),
    (0, swagger_1.ApiBody)({ type: item_import_dto_1.ItemImportCheckDto }),
    (0, swagger_1.ApiOperation)({
        summary: 'Check every row of the file; nothing is saved. Menu 316 VIEW',
        description: 'data: { fileName, fileHash, sheet, sheets[], columns[{key, header, required, inFile, frozen, kind}], ' +
            'notes[problem], defaults[{key, header, value, display, source}], priceLevels[{slot, id, name, short}], ' +
            'counts{all, ready, warning, duplicate, error, renamed, looksSame}, rows[{rowNo, status, ticked, values{}, ' +
            'filled{}, marks{}, tips{}, problems[]}] }. Keys (rev 3): the item save\'s own (item_name_en …) and ' +
            'price_with_tax, cost_with_tax, u1_unit, u1_weight, u1_barcode, u2_unit, u2_count, u2_barcode, u2_weight, ' +
            'u3_unit, u3_count, u3_barcode, u3_weight, default_unit, big_unit, uN_cost, uN_price_<slot>, uN_mrp, uN_min, ' +
            'ro_godown, ro_min, ro_max, ro_level, ro_qty, ro_type (uN_barcode = a comma list). tips = column key → ' +
            'tooltip line(s) (a worked-out cost, a figure\'s other figure at the tax). filled = DEFAULT | GROUP | CATEGORY | CARD | ' +
            'RULE. A problem is {severity, code, field, column, params?, title, line, todo}. ' +
            `${FILE_REFUSALS} 422 ITEM_IMPORT_NO_ROWS; 403 ITEM_IMPORT_RIGHT_VIEW.`,
    }),
    (0, swagger_1.ApiOkResponse)({ description: 'The check answer (plan rev 1 §4.2).' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [item_import_dto_1.ItemImportCheckDto, Object]),
    __metadata("design:returntype", Promise)
], ItemImportController.prototype, "check", null);
__decorate([
    (0, common_1.Post)('import'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', IMPORT_UPLOAD)),
    (0, swagger_1.ApiConsumes)('multipart/form-data'),
    (0, swagger_1.ApiBody)({ type: item_import_dto_1.ItemImportRunDto }),
    (0, swagger_1.ApiOperation)({
        summary: 'Import one batch of checked rows, each through the Item card\'s composite save. Menu 316 CREATE',
        description: 'data: { fileName, counts{sent, added, notAdded}, results[{rowNo, status ADDED|NOT_ADDED, itemId?, itemName?, ' +
            'problems?[]}] }. Each row is checked again, then saved as the card saves (one transaction per item); ' +
            'History reads "Imported from <file>, row N". A WARNING row not in yesRows is ITEM_IMPORT_NOT_CONFIRMED. ' +
            `${FILE_REFUSALS} 400 ITEM_IMPORT_ROWS_MISSING / _BATCH_TOO_BIG (200); 409 ITEM_IMPORT_FILE_CHANGED; ` +
            '403 ITEM_IMPORT_RIGHT_CREATE.',
    }),
    (0, swagger_1.ApiCreatedResponse)({ description: 'The import answer (plan rev 1 §4.3).' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __param(2, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [item_import_dto_1.ItemImportRunDto, Object, Object]),
    __metadata("design:returntype", Promise)
], ItemImportController.prototype, "run", null);
__decorate([
    (0, common_1.Post)('problem-file'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', PROBLEM_FILE_UPLOAD)),
    (0, swagger_1.ApiConsumes)('multipart/form-data'),
    (0, swagger_1.ApiBody)({ type: item_import_dto_1.ItemImportProblemFileDto }),
    (0, swagger_1.ApiOperation)({
        summary: 'The rows not imported as an .xlsx, with "Problem" and "Row" in front. Menu 316 VIEW',
        description: `${FILE_REFUSALS} 400 ITEM_IMPORT_PROBLEMS_INVALID; 409 ITEM_IMPORT_FILE_CHANGED; ` +
            '403 ITEM_IMPORT_RIGHT_VIEW.',
    }),
    (0, swagger_1.ApiProduces)(item_import_service_1.XLSX_CONTENT_TYPE),
    (0, swagger_1.ApiOkResponse)({ description: 'The workbook bytes (attachment <file>-problems.xlsx).' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __param(2, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [item_import_dto_1.ItemImportProblemFileDto, Object, Object]),
    __metadata("design:returntype", Promise)
], ItemImportController.prototype, "problemFile", null);
exports.ItemImportController = ItemImportController = __decorate([
    (0, swagger_1.ApiTags)('Item Import'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, common_1.UseFilters)(item_import_exception_filter_1.ItemImportExceptionFilter),
    (0, common_1.Controller)('item-import'),
    __metadata("design:paramtypes", [item_import_service_1.ItemImportService,
        data_change_service_1.DataChangeService])
], ItemImportController);
//# sourceMappingURL=item-import.controller.js.map