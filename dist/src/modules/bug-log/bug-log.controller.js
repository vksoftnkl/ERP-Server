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
exports.BugLogController = void 0;
const common_1 = require("@nestjs/common");
const cache_manager_1 = require("@nestjs/cache-manager");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../common/constants/api-version");
const http_error_response_dto_1 = require("../../common/dto/http-error-response.dto");
const bug_log_exception_filter_1 = require("./bug-log-exception.filter");
const bug_log_service_1 = require("./bug-log.service");
const bug_log_dto_1 = require("./dto/bug-log.dto");
const SCOPE = '403 AUTH_COMPANY_NOT_ALLOWED when companyId is not the login\'s working company, ' +
    'AUTH_BRANCH_NOT_ALLOWED when branchId is not a live branch of it.';
let BugLogController = class BugLogController {
    service;
    constructor(service) {
        this.service = service;
    }
    async list(q) {
        const data = await this.service.list(q);
        return { success: true, message: `${data.meta.total} row(s)`, data };
    }
    async export(q) {
        const data = await this.service.export(q);
        return { success: true, message: `${data.totalRows} row(s)`, data };
    }
    async lastRun() {
        const data = await this.service.lastRun();
        return {
            success: true,
            message: data.run ? `${data.run.trigger} run ${data.run.status}` : 'No check run yet',
            data,
        };
    }
    async run(p) {
        const data = await this.service.getRun(p.id);
        return { success: true, message: `Run ${data.status}`, data };
    }
    async startRun() {
        const data = await this.service.startRun();
        return { success: true, message: 'Check run started', data };
    }
    async get(p) {
        const data = await this.service.get(p.id);
        return { success: true, message: `${data.kind} ${data.code}`, data };
    }
    async close(p, dto) {
        const data = await this.service.close(p.id, dto);
        return { success: true, message: `${data.code} marked fixed`, data };
    }
};
exports.BugLogController = BugLogController;
__decorate([
    (0, common_1.Get)(),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'The Bug Log list (grid 235), a page at a time. Menu 311 VIEW',
        description: 'Runs grid 235 (MAIN LIST - BUG LOG) with every token bound (a filter left out = all) on the read-only ' +
            'pool. data: { items[] (grid 235 rows, its own column names), meta{page, limit, total}, counts{rows, open, ' +
            'fixed, errors, checks, broken} (over every row the filters match, for the footer "5 open · 2 errors · 3 ' +
            'checks") }. 403 BUG_RIGHT_VIEW. ' + SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ type: bug_log_dto_1.BugLogListSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_RIGHT_VIEW, AUTH_COMPANY_NOT_ALLOWED, AUTH_BRANCH_NOT_ALLOWED' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bug_log_dto_1.BugLogListQueryDto]),
    __metadata("design:returntype", Promise)
], BugLogController.prototype, "list", null);
__decorate([
    (0, common_1.Get)('export'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'Every row of the list (no paging) for Excel. Menu 311 VIEW + EXPORT',
        description: 'The same filters as GET /bug-log (page / limit are ignored). data: { columns[{field, header, width, align, ' +
            'dataType}] (grid 235\'s visible columns, in order), items[] (all grid 235 columns), totalRows, truncated ' +
            '(more than 20,000 rows matched), counts }. The client writes the sheet. 403 BUG_RIGHT_VIEW / ' +
            'BUG_RIGHT_EXPORT. ' + SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ type: bug_log_dto_1.BugLogExportSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_RIGHT_VIEW, BUG_RIGHT_EXPORT, AUTH_COMPANY_NOT_ALLOWED, AUTH_BRANCH_NOT_ALLOWED' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bug_log_dto_1.BugLogListQueryDto]),
    __metadata("design:returntype", Promise)
], BugLogController.prototype, "export", null);
__decorate([
    (0, common_1.Get)('runs/last'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'The Last run strip: the newest check run and the next nightly one. Menu 311 VIEW',
        description: 'data: { run (null when none ever ran) {runId, trigger NIGHTLY|STARTUP|MANUAL, status RUNNING|DONE|FAILED, ' +
            'userId, userName, since, startedOn, startedOnText, endedOn, endedOnText, durationMs, rulesTotal, rulesDone, ' +
            'rulesBroken, hitsNew, hitsClosed, error}, running, scheduled, nextRunOn, nextRunOnText, serverRole }. ' +
            'Times: ISO instants + IST \'DD-MM-YYYY hh:mm AM\' text. 403 BUG_RIGHT_VIEW.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: bug_log_dto_1.BugCheckLastRunSuccessDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_RIGHT_VIEW' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], BugLogController.prototype, "lastRun", null);
__decorate([
    (0, common_1.Get)('runs/:id'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'One check run (F9 progress: rulesDone / rulesTotal while RUNNING). Menu 311 VIEW',
        description: 'data: the run, as in GET /bug-log/runs/last. 404 BUG_NOT_FOUND. 403 BUG_RIGHT_VIEW.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: bug_log_dto_1.BugCheckRunSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_RIGHT_VIEW' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_NOT_FOUND' }),
    __param(0, (0, common_1.Param)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bug_log_dto_1.BugLogIdParamDto]),
    __metadata("design:returntype", Promise)
], BugLogController.prototype, "run", null);
__decorate([
    (0, common_1.Post)('runs'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(common_1.HttpStatus.ACCEPTED),
    (0, swagger_1.ApiOperation)({
        summary: 'Run checks now: every active rule over the whole current accounting year, in the background. Menu 311 CREATE',
        description: 'Answers 202 at once with the RUNNING run (as GET /bug-log/runs/:id); poll that route for progress. ' +
            '409 BUG_RUN_BUSY while another run is going on (params.runId / params.startedOn name it). 422 ' +
            'BUG_LIVE_READ_ONLY on a LIVE server. 403 BUG_RIGHT_CREATE. No body.',
    }),
    (0, swagger_1.ApiAcceptedResponse)({ type: bug_log_dto_1.BugCheckRunSuccessDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_RIGHT_CREATE' }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_RUN_BUSY' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_LIVE_READ_ONLY' }),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", []),
    __metadata("design:returntype", Promise)
], BugLogController.prototype, "startRun", null);
__decorate([
    (0, common_1.Get)(':id'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'One Bug Log row with its details (Copy details). Menu 311 VIEW',
        description: 'data: { blId, kind, severity, code, message, status OPEN|CLOSED, menuId, route, docType, docId, docAccYear, ' +
            'docNo, companyId, branchId, branchName, userId, userName, deviceId, appVersion, source, details, timesSeen, ' +
            'firstSeenOn, firstSeenOnText, lastSeenOn, lastSeenOnText, closedOn, closedOnText, closedBy, closedByName, ' +
            'closeNote }. A row of another company is 404 BUG_NOT_FOUND. 403 BUG_RIGHT_VIEW, AUTH_COMPANY_NOT_ALLOWED.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: bug_log_dto_1.BugLogRowSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_RIGHT_VIEW, AUTH_COMPANY_NOT_ALLOWED' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_NOT_FOUND' }),
    __param(0, (0, common_1.Param)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bug_log_dto_1.BugLogIdParamDto]),
    __metadata("design:returntype", Promise)
], BugLogController.prototype, "get", null);
__decorate([
    (0, common_1.Post)(':id/close'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({
        summary: 'Mark fixed: close an ERROR row by hand. Menu 311 EDIT',
        description: 'Body { note? (≤ 500) }. Stamps closedOn / closedBy / closeNote; a row already closed is answered as it is. ' +
            'data: the row, as GET /bug-log/:id. 422 BUG_CLOSE_NOT_ERROR for a CHECK / CHECK_BROKEN row (those close ' +
            'by themselves on the next run), BUG_LIVE_READ_ONLY on a LIVE server; 404 BUG_NOT_FOUND; 403 BUG_RIGHT_EDIT.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: bug_log_dto_1.BugLogRowSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_RIGHT_EDIT, AUTH_COMPANY_NOT_ALLOWED' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_NOT_FOUND' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'BUG_CLOSE_NOT_ERROR, BUG_LIVE_READ_ONLY' }),
    __param(0, (0, common_1.Param)()),
    __param(1, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bug_log_dto_1.BugLogIdParamDto, bug_log_dto_1.BugLogCloseDto]),
    __metadata("design:returntype", Promise)
], BugLogController.prototype, "close", null);
exports.BugLogController = BugLogController = __decorate([
    (0, swagger_1.ApiTags)('Bug Log'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, common_1.UseFilters)(bug_log_exception_filter_1.BugLogExceptionFilter),
    (0, cache_manager_1.CacheTTL)(0),
    (0, common_1.Controller)('bug-log'),
    __metadata("design:paramtypes", [bug_log_service_1.BugLogService])
], BugLogController);
//# sourceMappingURL=bug-log.controller.js.map