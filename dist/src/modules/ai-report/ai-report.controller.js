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
exports.AiReportController = void 0;
const common_1 = require("@nestjs/common");
const cache_manager_1 = require("@nestjs/cache-manager");
const swagger_1 = require("@nestjs/swagger");
const throttler_1 = require("@nestjs/throttler");
const api_version_1 = require("../../common/constants/api-version");
const http_error_response_dto_1 = require("../../common/dto/http-error-response.dto");
const ai_ask_service_1 = require("./ai-ask.service");
const ai_report_exception_filter_1 = require("./ai-report-exception.filter");
const ai_saved_report_service_1 = require("./ai-saved-report.service");
const ai_report_dto_1 = require("./dto/ai-report.dto");
const SCOPE = "403 AUTH_COMPANY_NOT_ALLOWED when companyId is not the login's working company, " +
    'AUTH_BRANCH_NOT_ALLOWED when branchId is not a live branch of it.';
const NOT_SET_UP = '503 AIR_NOT_SET_UP (errors[0].setup: SERVER_ROLE = not a shop server, SERVER_ROLE=SITE not written; ' +
    "DB_LOGIN = no safe DATABASE_AI_URL login for the AI's SQL).";
const LOGIN_BRANCH = "With ai.branch_scope LOGIN_BRANCH: 403 AUTH_BRANCH_NOT_ALLOWED when branchId is not the login's own " +
    'branch (the counter in the token, else the checked X-Branch-Id), or the login has none.';
const BUSY = '503 AIR_AI_BUSY (errors[0].busy: DB = every AI query connection in use for 5 s; COMPANY = 2 runs of ' +
    'this company already running).';
const ANSWER_KEYS = 'Answer: { askId, reportId, source AI|RERUN|SAVED, outcome ANSWER|CANNOT_ANSWER|NEED_DETAIL, title, counts, ' +
    'reply, sql (null when ai.show_query is off), columns[{field, header, type, align, total}], rows[{<field>: ' +
    'string|null}], rowCount, truncated, rowCap, totals{<field>: decimal string}, chart{type, labelField, ' +
    'valueField}|null, timing{aiMs, dbMs, totalMs}, askedOn, followUpOf, retried, servedBy, usage{companyToday, ' +
    'companyCap, userToday, userCap} }.';
let AiReportController = class AiReportController {
    asks;
    reports;
    constructor(asks, reports) {
        this.asks = asks;
        this.reports = reports;
    }
    async status(q) {
        const data = await this.asks.status(q);
        return { success: true, message: 'Ask NexERP status', data };
    }
    async ask(dto) {
        const data = await this.asks.ask(dto);
        return { success: true, message: 'Asking', data };
    }
    async get(q) {
        const data = await this.asks.get(q);
        return {
            success: true,
            message: data.state === 'DONE' ? 'Answered' : 'Still working',
            data,
        };
    }
    async stop(dto) {
        const data = await this.asks.stop(dto);
        return {
            success: true,
            message: data.state === 'STOPPED' ? 'Stopped' : 'Already finished',
            data,
        };
    }
    async rerun(dto) {
        const data = await this.asks.rerun(dto);
        return { success: true, message: 'Answered', data };
    }
    async asksList(q) {
        const data = await this.reports.listAsks(q);
        return { success: true, message: 'Recent questions', data };
    }
    async reportsList(q) {
        const data = await this.reports.listReports(q);
        return { success: true, message: 'Saved reports', data };
    }
    async save(dto) {
        const data = await this.reports.save(dto);
        return { success: true, message: 'Report saved', data };
    }
    async run(dto) {
        const data = await this.reports.run(dto);
        return { success: true, message: 'Answered', data };
    }
    async rename(dto) {
        const data = await this.reports.rename(dto);
        return { success: true, message: 'Report renamed', data };
    }
    async remove(dto) {
        const data = await this.reports.remove(dto);
        return { success: true, message: 'Report deleted', data };
    }
    async catalogue(q) {
        const data = await this.reports.catalogue(q);
        return { success: true, message: 'Catalogue', data };
    }
};
exports.AiReportController = AiReportController;
__decorate([
    (0, common_1.Get)('status'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: "Ask NexERP status: can this login ask now, today's usage, the rights. Menu 315 VIEW",
        description: 'data: { state READY|OFF|NOT_SET_UP|OFFLINE|LIMIT, reasonCode (AIR_OFF, AIR_NOT_SET_UP, AIR_KEY_INVALID, ' +
            'AIR_OFFLINE, AIR_DAILY_LIMIT or null), model, effort, catalogueVersion, companyToday, companyCap, ' +
            'userToday, userCap, costTodayUsd, costCapUsd, canAsk, canSave, canRename, canDelete, canExport, showQuery, ' +
            'tryQuestions[], checkedOn }. OFFLINE = the AI service did not answer a probe (cached 60 s) or an ask ' +
            "lost the connection in the last 60 s. Closes this company's asks left RUNNING over 3 minutes " +
            '(FAILED AIR_AI_BUSY). NOT_SET_UP (reasonCode AIR_NOT_SET_UP) also when this is not a shop server ' +
            '(SERVER_ROLE=SITE), when DATABASE_AI_URL is unset or its login is unsafe, or when the AI service refuses ' +
            "this server's probe (400 / 404 / 422, e.g. a wrong AI_MODEL; filed in the Bug Log). The probe is " +
            'GET /v1/models/{model}: no tokens. canSave / canRename / canDelete are false off a shop server. ' +
            '403 AIR_RIGHT_VIEW. ' +
            SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ description: 'Status' }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiStatusQueryDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "status", null);
__decorate([
    (0, common_1.Post)('ask'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(common_1.HttpStatus.ACCEPTED),
    (0, swagger_1.ApiOperation)({
        summary: 'Ask a question (202; poll ask/get). Menu 315 VIEW + CREATE',
        description: 'Checks, then logs the ask RUNNING and answers 202 data: { askId, state "RUNNING", usage{companyToday, ' +
            'companyCap, userToday, userCap} } (usage counts this ask). The AI works in the background; poll ' +
            'GET ask/get. 422 AIR_OFF; 503 AIR_NOT_SET_UP (errors[0].setup SERVER_ROLE | AI_KEY | DB_LOGIN); ' +
            '429 AIR_DAILY_LIMIT (errors[0].scope COMPANY|USER|COST; a RUNNING ask counts US$ 0.10 against COST); ' +
            '409 AIR_ASK_RUNNING (data.askId = the running one); 400 AIR_QUESTION_EMPTY / AIR_QUESTION_TOO_LONG / ' +
            'VALIDATION_NO_CONTROL_CHARS; 404 AIR_FOLLOWUP_NOT_FOUND; 403 AIR_RIGHT_VIEW / AIR_RIGHT_CREATE. ' +
            LOGIN_BRANCH +
            ' ' +
            SCOPE,
    }),
    (0, swagger_1.ApiAcceptedResponse)({ description: '{ askId, state, usage }' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiTooManyRequestsResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiServiceUnavailableResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiAskDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "ask", null);
__decorate([
    (0, common_1.Get)('ask/get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, throttler_1.SkipThrottle)(),
    (0, swagger_1.ApiOperation)({
        summary: 'Poll an ask. Menu 315 VIEW (own ask)',
        description: 'RUNNING: data { askId, state "RUNNING", elapsedMs }. DONE: data { askId, state "DONE", answer }. ' +
            ANSWER_KEYS +
            ' A FAILED ask answers its own refusal (HTTP status + errors[0].code) with data.askId: 503 AIR_OFFLINE / ' +
            'AIR_KEY_INVALID / AIR_ACCOUNT_LIMIT / AIR_AI_BUSY / AIR_NOT_SET_UP (setup AI_REQUEST: the AI service ' +
            "refused this server's request, filed in the Bug Log; or DB_LOGIN), 422 AIR_AI_DECLINED / AIR_QUERY_REFUSED / " +
            'AIR_QUERY_FAILED / AIR_QUERY_TOO_SLOW, 502 AIR_AI_ANSWER_BAD; a stopped one 409 AIR_STOPPED. ' +
            '404 AIR_ASK_NOT_FOUND. Not throttled. ' +
            SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ description: 'RUNNING or DONE' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiBadGatewayResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiServiceUnavailableResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiAskGetQueryDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "get", null);
__decorate([
    (0, common_1.Post)('ask/stop'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({
        summary: 'Stop a running ask. Menu 315 VIEW + CREATE (own ask)',
        description: 'data: { askId, state } — "STOPPED", or the state it already had (DONE / FAILED / STOPPED; no error). ' +
            '404 AIR_ASK_NOT_FOUND. ' +
            SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ description: '{ askId, state }' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiAskIdDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "stop", null);
__decorate([
    (0, common_1.Post)('ask/rerun'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({
        summary: 'Run an answer again with fresh rows, no AI. Menu 315 VIEW (own ask)',
        description: 'data: Answer (source "RERUN", askId = the new log row; not counted against the daily caps). ' +
            ANSWER_KEYS +
            ' 404 AIR_ASK_NOT_FOUND; 422 AIR_NOT_AN_ANSWER / AIR_REPORT_NEEDS_UPDATE / AIR_QUERY_FAILED / ' +
            'AIR_QUERY_TOO_SLOW (at most 12 s here). ' +
            NOT_SET_UP +
            ' ' +
            BUSY +
            ' ' +
            LOGIN_BRANCH +
            ' ' +
            SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ description: 'Answer' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiServiceUnavailableResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiAskIdDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "rerun", null);
__decorate([
    (0, common_1.Get)('asks'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: "The login's recent questions (grid 236), a page at a time. Menu 315 VIEW",
        description: 'data: { items[] (grid 236 rows: ask_id, question, kind, state, outcome, row_count, asked_on, ' +
            'asked_on_text), meta{page, limit, total} }. Newest first; search = the question. ' +
            SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ description: 'Grid 236 page' }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiListQueryDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "asksList", null);
__decorate([
    (0, common_1.Get)('reports'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: "The company's saved reports (grid 237), a page at a time. Menu 315 VIEW",
        description: 'data: { items[] (grid 237 rows: report_id, name, title, question, saved_by, saved_on, saved_on_text), ' +
            'meta{page, limit, total} }. By name; search = the name. ' +
            SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ description: 'Grid 237 page' }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiListQueryDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "reportsList", null);
__decorate([
    (0, common_1.Post)('report/save'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(common_1.HttpStatus.CREATED),
    (0, swagger_1.ApiOperation)({
        summary: 'Save an answer as a report (company-wide). Menu 315 VIEW + CREATE',
        description: 'data: { reportId, name }. The SQL, columns and chart are copied from the ask log. 404 AIR_ASK_NOT_FOUND; ' +
            '422 AIR_NOT_AN_ANSWER; 400 AIR_REPORT_NAME_EMPTY / AIR_REPORT_NAME_TOO_LONG; 409 AIR_REPORT_NAME_TAKEN ' +
            '(errors[0].params {reportId, name} = the other report; send confirmSameName: true to save anyway). ' +
            '503 AIR_NOT_SET_UP (setup SERVER_ROLE) off a shop server. ' +
            SCOPE,
    }),
    (0, swagger_1.ApiCreatedResponse)({ description: '{ reportId, name }' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiServiceUnavailableResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiReportSaveDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "save", null);
__decorate([
    (0, common_1.Post)('report/run'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({
        summary: 'Run a saved report, no AI. Menu 315 VIEW',
        description: 'data: Answer (source "SAVED", reportId set, askId = the SAVED_RUN log row; not counted). ' +
            ANSWER_KEYS +
            ' 404 AIR_REPORT_NOT_FOUND; 422 AIR_REPORT_NEEDS_UPDATE / AIR_QUERY_FAILED / AIR_QUERY_TOO_SLOW. ' +
            NOT_SET_UP +
            ' ' +
            BUSY +
            ' ' +
            LOGIN_BRANCH +
            ' ' +
            SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ description: 'Answer' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiServiceUnavailableResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiReportRunDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "run", null);
__decorate([
    (0, common_1.Post)('report/rename'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({
        summary: 'Rename a saved report. Menu 315 VIEW + EDIT',
        description: 'data: { reportId, name }. 404 AIR_REPORT_NOT_FOUND; 400 AIR_REPORT_NAME_EMPTY / _TOO_LONG; ' +
            '409 AIR_REPORT_NAME_TAKEN (confirmSameName: true keeps it). 503 AIR_NOT_SET_UP (setup SERVER_ROLE) ' +
            'off a shop server. ' +
            SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ description: '{ reportId, name }' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiServiceUnavailableResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiReportRenameDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "rename", null);
__decorate([
    (0, common_1.Post)('report/delete'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(common_1.HttpStatus.OK),
    (0, swagger_1.ApiOperation)({
        summary: 'Delete a saved report (soft). Menu 315 VIEW + DELETE',
        description: 'data: { reportId, deleted: true }. 404 AIR_REPORT_NOT_FOUND. 503 AIR_NOT_SET_UP (setup SERVER_ROLE) ' +
            'off a shop server. ' +
            SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ description: '{ reportId, deleted }' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiServiceUnavailableResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiReportDeleteDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "remove", null);
__decorate([
    (0, common_1.Get)('catalogue'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: 'What the AI can see (the report views and their columns). Menu 315 VIEW',
        description: 'data: { version, views[{name, title, grain, columns[{name, meaning}]}] }. ' + SCOPE,
    }),
    (0, swagger_1.ApiOkResponse)({ description: 'Catalogue' }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [ai_report_dto_1.AiCatalogueQueryDto]),
    __metadata("design:returntype", Promise)
], AiReportController.prototype, "catalogue", null);
exports.AiReportController = AiReportController = __decorate([
    (0, swagger_1.ApiTags)('Ask NexERP'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, common_1.UseFilters)(ai_report_exception_filter_1.AiReportExceptionFilter),
    (0, cache_manager_1.CacheTTL)(0),
    (0, common_1.Controller)('ai-report'),
    __metadata("design:paramtypes", [ai_ask_service_1.AiAskService,
        ai_saved_report_service_1.AiSavedReportService])
], AiReportController);
//# sourceMappingURL=ai-report.controller.js.map