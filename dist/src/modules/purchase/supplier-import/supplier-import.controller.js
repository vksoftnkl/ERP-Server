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
exports.SupplierImportController = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const data_change_service_1 = require("../../../common/data-changes/data-change.service");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const import_file_reader_1 = require("../../../common/master-import/import-file.reader");
const supplier_import_exception_filter_1 = require("./supplier-import-exception.filter");
const supplier_import_service_1 = require("./supplier-import.service");
const supplier_import_dto_1 = require("./dto/supplier-import.dto");
const IMPORT_UPLOAD = {
    limits: { fileSize: import_file_reader_1.IMPORT_MULTER_MAX_BYTES, files: 1 },
    defParamCharset: 'utf8',
};
const PROBLEM_FILE_UPLOAD = {
    ...IMPORT_UPLOAD,
    limits: { ...IMPORT_UPLOAD.limits, fieldSize: 4 * 1024 * 1024 },
};
const FILE_REFUSALS = 'Refusals: 400 SUPPLIER_IMPORT_FILE_MISSING; 422 SUPPLIER_IMPORT_FILE_TOO_BIG / _FILE_TYPE / ' +
    '_FILE_UNREADABLE / _CSV_NOT_UTF8 / _SHEET_NOT_FOUND / _NO_NAME_COLUMN / _HEADER_TWICE / _TOO_MANY_ROWS; ' +
    '403 AUTH_COMPANY_NOT_ALLOWED / AUTH_BRANCH_NOT_ALLOWED.';
let SupplierImportController = class SupplierImportController {
    supplierImportService;
    dataChangeService;
    constructor(supplierImportService, dataChangeService) {
        this.supplierImportService = supplierImportService;
        this.dataChangeService = dataChangeService;
    }
    async template(dto, response) {
        this.send(response, await this.supplierImportService.template(dto));
    }
    async check(dto, file) {
        const data = await this.supplierImportService.check(dto, file);
        return {
            success: true,
            message: `${data.counts.all} row(s) checked: ${data.counts.ready} ready, ${data.counts.warning} warning, ${data.counts.duplicate} duplicate, ${data.counts.error} error`,
            data,
        };
    }
    async run(dto, request, file) {
        const data = await this.supplierImportService.run(dto, file);
        if (data.counts.added > 0) {
            this.dataChangeService.publish({
                resource: 'suppliers',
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
        this.send(response, await this.supplierImportService.problemFile(dto, file));
    }
    send(response, file) {
        const safe = file.fileName.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 120) || 'suppliers.xlsx';
        response.setHeader('Content-Type', supplier_import_service_1.XLSX_CONTENT_TYPE);
        response.setHeader('Content-Length', String(file.bytes.length));
        response.setHeader('Content-Disposition', `attachment; filename="${safe}"`);
        response.setHeader('Cache-Control', 'no-store');
        response.end(file.bytes);
    }
};
exports.SupplierImportController = SupplierImportController;
__decorate([
    (0, common_1.Post)('template'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'The .xlsx template for this company / branch. Menu 314 VIEW',
        description: 'Sheets "Suppliers" (header only, the Supplier card\'s visible fields in card order, the bank account, ' +
            'the Regional block last), "How to fill" and "Lists" (supplier groups, states, GST types, purchase types, ' +
            'MSME categories / activities, Yes / No). ' +
            '403 SUPPLIER_IMPORT_RIGHT_VIEW / AUTH_COMPANY_NOT_ALLOWED / AUTH_BRANCH_NOT_ALLOWED.',
    }),
    (0, swagger_1.ApiProduces)(supplier_import_service_1.XLSX_CONTENT_TYPE),
    (0, swagger_1.ApiOkResponse)({ description: 'The workbook bytes (attachment supplier-import-template.xlsx).' }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [supplier_import_dto_1.SupplierImportTemplateDto, Object]),
    __metadata("design:returntype", Promise)
], SupplierImportController.prototype, "template", null);
__decorate([
    (0, common_1.Post)('check'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', IMPORT_UPLOAD)),
    (0, swagger_1.ApiConsumes)('multipart/form-data'),
    (0, swagger_1.ApiBody)({ type: supplier_import_dto_1.SupplierImportCheckDto }),
    (0, swagger_1.ApiOperation)({
        summary: 'Check every row of the file; nothing is saved. Menu 314 VIEW',
        description: 'data: { fileName, fileHash, sheet, sheets[], nameTaken, columns[{key, header, required, inFile, frozen, kind}], ' +
            'notes[problem], defaults[{key, header, value, display, source}], counts{all, ready, warning, duplicate, ' +
            'error, renamed, looksSame}, rows[{rowNo, status, ticked, values{}, filled{}, marks{}, problems[], ' +
            'nameInFile?}] }. nameTaken = SKIP | CITY | MOBILE (else 400 VALIDATION_IS_IN). Bank columns are keyed ' +
            'lbaBankName, lbaAccountNo, lbaIfscCode, lbaAccountHolder, lbaBranchName, lbaUpiId. ' +
            'A problem is {severity, code, field, column, params?, title, line, todo}. ' +
            `${FILE_REFUSALS} 422 SUPPLIER_IMPORT_NO_ROWS; 403 SUPPLIER_IMPORT_RIGHT_VIEW.`,
    }),
    (0, swagger_1.ApiOkResponse)({ description: 'The check answer (plan §4.2).' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [supplier_import_dto_1.SupplierImportCheckDto, Object]),
    __metadata("design:returntype", Promise)
], SupplierImportController.prototype, "check", null);
__decorate([
    (0, common_1.Post)('import'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', IMPORT_UPLOAD)),
    (0, swagger_1.ApiConsumes)('multipart/form-data'),
    (0, swagger_1.ApiBody)({ type: supplier_import_dto_1.SupplierImportRunDto }),
    (0, swagger_1.ApiOperation)({
        summary: 'Import one batch of checked rows, each through the Supplier save. Menu 314 CREATE',
        description: 'data: { fileName, counts{sent, added, notAdded}, results[{rowNo, status ADDED|NOT_ADDED, supId?, supName?, ' +
            'nameInFile?, problems?[]}] }. Each row is its own save (a new ledger every time, never a link); History ' +
            'reads "Imported from <file>, row N". A name taken since the check is PURCHASE_SUPPLIER_NAME_EXISTS ' +
            '(offer=no words). ' +
            `${FILE_REFUSALS} 400 SUPPLIER_IMPORT_ROWS_MISSING / _BATCH_TOO_BIG; 409 SUPPLIER_IMPORT_FILE_CHANGED; ` +
            '403 SUPPLIER_IMPORT_RIGHT_CREATE.',
    }),
    (0, swagger_1.ApiCreatedResponse)({ description: 'The import answer (plan §4.3).' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Req)()),
    __param(2, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [supplier_import_dto_1.SupplierImportRunDto, Object, Object]),
    __metadata("design:returntype", Promise)
], SupplierImportController.prototype, "run", null);
__decorate([
    (0, common_1.Post)('problem-file'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', PROBLEM_FILE_UPLOAD)),
    (0, swagger_1.ApiConsumes)('multipart/form-data'),
    (0, swagger_1.ApiBody)({ type: supplier_import_dto_1.SupplierImportProblemFileDto }),
    (0, swagger_1.ApiOperation)({
        summary: 'The rows not imported as an .xlsx, with "Problem" and "Row" in front. Menu 314 VIEW',
        description: `${FILE_REFUSALS} 400 SUPPLIER_IMPORT_PROBLEMS_INVALID; 409 SUPPLIER_IMPORT_FILE_CHANGED; ` +
            '403 SUPPLIER_IMPORT_RIGHT_VIEW.',
    }),
    (0, swagger_1.ApiProduces)(supplier_import_service_1.XLSX_CONTENT_TYPE),
    (0, swagger_1.ApiOkResponse)({ description: 'The workbook bytes (attachment <file>-problems.xlsx).' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __param(2, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [supplier_import_dto_1.SupplierImportProblemFileDto, Object, Object]),
    __metadata("design:returntype", Promise)
], SupplierImportController.prototype, "problemFile", null);
exports.SupplierImportController = SupplierImportController = __decorate([
    (0, swagger_1.ApiTags)('Supplier Import'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, common_1.UseFilters)(supplier_import_exception_filter_1.SupplierImportExceptionFilter),
    (0, common_1.Controller)('supplier-import'),
    __metadata("design:paramtypes", [supplier_import_service_1.SupplierImportService,
        data_change_service_1.DataChangeService])
], SupplierImportController);
//# sourceMappingURL=supplier-import.controller.js.map