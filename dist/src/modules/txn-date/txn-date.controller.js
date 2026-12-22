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
exports.TxnDateController = void 0;
const common_1 = require("@nestjs/common");
const cache_manager_1 = require("@nestjs/cache-manager");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../common/constants/api-version");
const http_error_response_dto_1 = require("../../common/dto/http-error-response.dto");
const request_context_service_1 = require("../../common/request-context/request-context.service");
const module_shared_utils_1 = require("../../common/utils/module-shared.utils");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const auth_error_codes_1 = require("../auth/types/auth-error-codes");
const business_day_1 = require("./business-day");
const date_window_dto_1 = require("./dto/date-window.dto");
const txn_date_service_1 = require("./txn-date.service");
let TxnDateController = class TxnDateController {
    service;
    prisma;
    requestContext;
    constructor(service, prisma, requestContext) {
        this.service = service;
        this.prisma = prisma;
        this.requestContext = requestContext;
    }
    async window(q) {
        const companyId = this.requestContext.getCompanyId();
        if (!companyId) {
            const message = 'This login works in no company (no home company, and none picked at login): ' +
                'it has no date window. Pick a company at login.';
            throw new common_1.ForbiddenException((0, module_shared_utils_1.buildErrorResponse)('This login has no company', [
                { field: 'x-company-id', code: auth_error_codes_1.AuthErrorCode.COMPANY_NOT_ALLOWED, message },
            ]));
        }
        const data = await this.service.window(this.prisma, {
            companyId,
            branchId: this.requestContext.getWorkBranchId(),
            accYear: q.accYear,
            userId: this.requestContext.getUserId(),
        });
        return {
            success: true,
            message: data.minDate && data.maxDate
                ? `Dates from ${(0, business_day_1.ddmmyyyy)(data.minDate)} to ${(0, business_day_1.ddmmyyyy)(data.maxDate)}`
                : `No date in ${data.accYear} can be given now`,
            data,
        };
    }
};
exports.TxnDateController = TxnDateController;
__decorate([
    (0, common_1.Get)('date-window'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({
        summary: 'The dates this user may give a document now, in this year',
        description: 'Txn date rule TD-03. Logged in; no menu right. The company and branch are the request’s ' +
            '(the token’s, else X-Company-Id / X-Branch-Id); no branch = the company’s day cut-off. ' +
            '`businessToday` = (now in Asia/Kolkata) − till.day_cutoff. `maxDate` = min(today, year end); ' +
            '`minDate` = max(books begin, books lock + 1, [no tick → today], [tick + N → today − N]). ' +
            'Both null when the year is not OPEN or no day fits. `canChangeDate` = the tick AND minDate < maxDate. ' +
            '`minReason` names the floor (ties: the user’s own limit first). The server judges every save ' +
            'anyway; this only helps the screen.\n\n' +
            '422 `TXN_YEAR_NOT_SET_UP` (field accYear) when the company has no such year; 400 VALIDATION_* ' +
            'on a bad accYear; 403 `AUTH_COMPANY_NOT_ALLOWED` when the login works in no company.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: date_window_dto_1.TxnDateWindowSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [date_window_dto_1.TxnDateWindowQueryDto]),
    __metadata("design:returntype", Promise)
], TxnDateController.prototype, "window", null);
exports.TxnDateController = TxnDateController = __decorate([
    (0, swagger_1.ApiTags)('Transactions'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, common_1.Controller)('txn'),
    __metadata("design:paramtypes", [txn_date_service_1.TxnDateService,
        prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService])
], TxnDateController);
//# sourceMappingURL=txn-date.controller.js.map