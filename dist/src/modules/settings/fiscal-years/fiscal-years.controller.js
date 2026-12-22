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
exports.FiscalYearsController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const start_next_year_dto_1 = require("./dto/start-next-year.dto");
const fiscal_years_service_1 = require("./fiscal-years.service");
let FiscalYearsController = class FiscalYearsController {
    service;
    constructor(service) {
        this.service = service;
    }
    async startNext(dto) {
        const data = await this.service.startNext(dto.companyId);
        return { success: true, message: `${data.fyYearName} started`, data };
    }
};
exports.FiscalYearsController = FiscalYearsController;
__decorate([
    (0, common_1.Post)('start-next'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(common_1.HttpStatus.CREATED),
    (0, swagger_1.ApiOperation)({
        summary: 'Start the company’s next accounting year (menu 312 Start New Year)',
        description: 'The year after the latest one (`fy_end_date` + 1 … one year on), OPEN, books beginning on its ' +
            'first day, id = UUID v5 of (company, year name). Allowed from its first business day (01/04 after ' +
            'the till cut-off). `fy_is_current` is never moved: the screens pick the default year by date. A ' +
            'soft-deleted row of that year (same v5 id) is revived as a fresh start. The year’s partitions are ' +
            'made right after the commit, in their own statement (a failure there is logged; the year stands).\n\n' +
            '403 `FY_START_RIGHT` without CREATE on menu 312 (Company edit is not enough); 403 ' +
            '`AUTH_COMPANY_NOT_ALLOWED` for another company; 422 `FY_START_TOO_EARLY` (params accYear, ' +
            'beginDate); 409 `FY_NEXT_EXISTS` (params accYear) when the year is already there, also on a race ' +
            '(its partitions are still ensured); 409 `FY_START_ON_LIVE` on a LIVE-role server.',
    }),
    (0, swagger_1.ApiCreatedResponse)({ type: start_next_year_dto_1.StartedYearSuccessDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [start_next_year_dto_1.StartNextYearDto]),
    __metadata("design:returntype", Promise)
], FiscalYearsController.prototype, "startNext", null);
exports.FiscalYearsController = FiscalYearsController = __decorate([
    (0, swagger_1.ApiTags)('Fiscal Years'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, common_1.Controller)('fiscal-years'),
    __metadata("design:paramtypes", [fiscal_years_service_1.FiscalYearsService])
], FiscalYearsController);
//# sourceMappingURL=fiscal-years.controller.js.map