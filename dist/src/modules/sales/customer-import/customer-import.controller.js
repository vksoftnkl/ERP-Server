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
exports.CustomerImportController = void 0;
const common_1 = require("@nestjs/common");
const platform_express_1 = require("@nestjs/platform-express");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const data_change_service_1 = require("../../../common/data-changes/data-change.service");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const import_file_reader_1 = require("../../../common/master-import/import-file.reader");
const customer_import_exception_filter_1 = require("./customer-import-exception.filter");
const customer_import_service_1 = require("./customer-import.service");
const customer_import_dto_1 = require("./dto/customer-import.dto");
const IMPORT_UPLOAD = {
    limits: { fileSize: import_file_reader_1.IMPORT_MULTER_MAX_BYTES, files: 1 },
    defParamCharset: 'utf8',
};
const PROBLEM_FILE_UPLOAD = {
    ...IMPORT_UPLOAD,
    limits: { ...IMPORT_UPLOAD.limits, fieldSize: 4 * 1024 * 1024 },
};
const FILE_REFUSALS = 'Refusals: 400 CUSTOMER_IMPORT_FILE_MISSING; 422 CUSTOMER_IMPORT_FILE_TOO_BIG / _FILE_TYPE / ' +
    '_FILE_UNREADABLE / _CSV_NOT_UTF8 / _SHEET_NOT_FOUND / _NO_NAME_COLUMN / _HEADER_TWICE / _TOO_MANY_ROWS; ' +
    '403 AUTH_COMPANY_NOT_ALLOWED / AUTH_BRANCH_NOT_ALLOWED.';
let CustomerImportController = class CustomerImportController {
    customerImportService;
    dataChangeService;
    constructor(customerImportService, dataChangeService) {
        this.customerImportService = customerImportService;
        this.dataChangeService = dataChangeService;
    }
    async template(dto, response) {
        this.send(response, await this.customerImportService.template(dto));
    }
    async check(dto, file) {
        const data = await this.customerImportService.check(dto, file);
        return {
            success: true,
            message: `${data.counts.all} row(s) checked: ${data.counts.ready} ready, ${data.counts.warning} warning, ${data.counts.duplicate} duplicate, ${data.counts.error} error`,
            data,
        };
    }
    async run(dto, request, file) {
        const data = await this.customerImportService.run(dto, file);
        if (data.counts.added > 0) {
            this.dataChangeService.publish({
                resource: 'customers',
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
        this.send(response, await this.customerImportService.problemFile(dto, file));
    }
    send(response, file) {
        const safe = file.fileName.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 120) || 'customers.xlsx';
        response.setHeader('Content-Type', customer_import_service_1.XLSX_CONTENT_TYPE);
        response.setHeader('Content-Length', String(file.bytes.length));
        response.setHeader('Content-Disposition', `attachment; filename="${safe}"`);
        response.setHeader('Cache-Control', 'no-store');
        response.end(file.bytes);
    }
};
exports.CustomerImportController = CustomerImportController;
__decorate([
    (0, common_1.Post)('template'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'The .xlsx template for this company / branch. Menu 313 VIEW',
        description: 'Sheets "Customers" (header only, the Customer card\'s visible fields in card order), "How to fill" ' +
            'and "Lists" (areas, customer types, price levels, states, GST types, Yes / No). ' +
            '403 CUSTOMER_IMPORT_RIGHT_VIEW / AUTH_COMPANY_NOT_ALLOWED / AUTH_BRANCH_NOT_ALLOWED.',
    }),
    (0, swagger_1.ApiProduces)(customer_import_service_1.XLSX_CONTENT_TYPE),
    (0, swagger_1.ApiOkResponse)({ description: 'The workbook bytes (attachment customer-import-template.xlsx).' }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [customer_import_dto_1.CustomerImportTemplateDto, Object]),
    __metadata("design:returntype", Promise)
], CustomerImportController.prototype, "template", null);
__decorate([
    (0, common_1.Post)('check'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', IMPORT_UPLOAD)),
    (0, swagger_1.ApiConsumes)('multipart/form-data'),
    (0, swagger_1.ApiBody)({ type: customer_import_dto_1.CustomerImportCheckDto }),
    (0, swagger_1.ApiOperation)({
        summary: 'Check every row of the file; nothing is saved. Menu 313 VIEW',
        description: 'data: { fileName, fileHash, sheet, sheets[], nameTaken, columns[{key, header, required, inFile, frozen, kind}], ' +
            'notes[problem], defaults[{key, header, value, display, source}], counts{all, ready, warning, duplicate, ' +
            'error, renamed, looksSame}, rows[{rowNo, status, ticked, values{}, filled{}, marks{}, problems[], ' +
            'nameInFile?}] }. A problem is {severity, code, field, column, params?, title, line, todo}. ' +
            `${FILE_REFUSALS} 422 CUSTOMER_IMPORT_NO_ROWS; 403 CUSTOMER_IMPORT_RIGHT_VIEW.`,
    }),
    (0, swagger_1.ApiOkResponse)({ description: 'The check answer (plan §4.2).' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [customer_import_dto_1.CustomerImportCheckDto, Object]),
    __metadata("design:returntype", Promise)
], CustomerImportController.prototype, "check", null);
__decorate([
    (0, common_1.Post)('import'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', IMPORT_UPLOAD)),
    (0, swagger_1.ApiConsumes)('multipart/form-data'),
    (0, swagger_1.ApiBody)({ type: customer_import_dto_1.CustomerImportRunDto }),
    (0, swagger_1.ApiOperation)({
        summary: 'Import one batch of checked rows, each through the Customer save. Menu 313 CREATE',
        description: 'data: { fileName, counts{sent, added, notAdded}, results[{rowNo, status ADDED|NOT_ADDED, cusId?, cusName?, ' +
            'nameInFile?, problems?[]}] }. Each row is its own save; History reads "Imported from <file>, row N". ' +
            `${FILE_REFUSALS} 400 CUSTOMER_IMPORT_ROWS_MISSING / _BATCH_TOO_BIG; 409 CUSTOMER_IMPORT_FILE_CHANGED; ` +
            '403 CUSTOMER_IMPORT_RIGHT_CREATE.',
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
    __metadata("design:paramtypes", [customer_import_dto_1.CustomerImportRunDto, Object, Object]),
    __metadata("design:returntype", Promise)
], CustomerImportController.prototype, "run", null);
__decorate([
    (0, common_1.Post)('problem-file'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, common_1.UseInterceptors)((0, platform_express_1.FileInterceptor)('file', PROBLEM_FILE_UPLOAD)),
    (0, swagger_1.ApiConsumes)('multipart/form-data'),
    (0, swagger_1.ApiBody)({ type: customer_import_dto_1.CustomerImportProblemFileDto }),
    (0, swagger_1.ApiOperation)({
        summary: 'The rows not imported as an .xlsx, with "Problem" and "Row" in front. Menu 313 VIEW',
        description: `${FILE_REFUSALS} 400 CUSTOMER_IMPORT_PROBLEMS_INVALID; 409 CUSTOMER_IMPORT_FILE_CHANGED; ` +
            '403 CUSTOMER_IMPORT_RIGHT_VIEW.',
    }),
    (0, swagger_1.ApiProduces)(customer_import_service_1.XLSX_CONTENT_TYPE),
    (0, swagger_1.ApiOkResponse)({ description: 'The workbook bytes (attachment <file>-problems.xlsx).' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __param(2, (0, common_1.UploadedFile)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [customer_import_dto_1.CustomerImportProblemFileDto, Object, Object]),
    __metadata("design:returntype", Promise)
], CustomerImportController.prototype, "problemFile", null);
exports.CustomerImportController = CustomerImportController = __decorate([
    (0, swagger_1.ApiTags)('Customer Import'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, common_1.UseFilters)(customer_import_exception_filter_1.CustomerImportExceptionFilter),
    (0, common_1.Controller)('customer-import'),
    __metadata("design:paramtypes", [customer_import_service_1.CustomerImportService,
        data_change_service_1.DataChangeService])
], CustomerImportController);
//# sourceMappingURL=customer-import.controller.js.map