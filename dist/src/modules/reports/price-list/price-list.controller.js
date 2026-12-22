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
exports.PriceListController = void 0;
const common_1 = require("@nestjs/common");
const cache_manager_1 = require("@nestjs/cache-manager");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const price_list_run_dto_1 = require("./dto/price-list-run.dto");
const price_list_sent_dto_1 = require("./dto/price-list-sent.dto");
const price_list_template_dto_1 = require("./dto/price-list-template.dto");
const price_list_sent_service_1 = require("./price-list-sent.service");
const price_list_template_service_1 = require("./price-list-template.service");
const price_list_service_1 = require("./price-list.service");
const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const RUN_NOTE = 'Reads the run kept by Show (no SQL beyond the rights row). A run lives 15 min idle (each read ' +
    'renews) and answers only its own user: anything else is 410 PRICE_LIST_RUN_EXPIRED — Show again.';
const RUN_REFUSALS = 'PRICE_LIST_COMPANY_NOT_FOUND, _BRANCH_NOT_IN_COMPANY, _AS_ON_PAST, _VALID_UNTIL_BEFORE, ' +
    '_CHANGED_SINCE_FUTURE, _CUSTOMER_NOT_FOUND, _GODOWN_NOT_IN_BRANCH, _GROUP_NOT_FOUND, _BRAND_NOT_FOUND, ' +
    '_CATEGORY_NOT_FOUND, _NO_LEVEL, _LEVEL_NOT_ON, _TEXT_TOO_LONG, _TOO_MANY_ITEMS (in that order)';
let PriceListController = class PriceListController {
    service;
    templates;
    sent;
    constructor(service, templates, sent) {
        this.service = service;
        this.templates = templates;
        this.sent = sent;
    }
    async options(q) {
        const data = await this.service.options(q);
        return { success: true, message: 'Price list options', data };
    }
    async run(dto) {
        const data = await this.service.run(dto);
        return { success: true, message: `${data.total} product(s)`, data };
    }
    async rows(q) {
        const data = await this.service.rows(q);
        return { success: true, message: `${data.total} row(s)`, data };
    }
    async item(q) {
        const data = await this.service.item(q);
        return { success: true, message: 'Product detail', data };
    }
    async export(q, response) {
        const file = await this.service.export(q);
        response.setHeader('Content-Type', XLSX_CONTENT_TYPE);
        response.setHeader('Content-Length', String(file.bytes.length));
        response.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
        response.setHeader('Cache-Control', 'no-store');
        response.end(file.bytes);
    }
    async templateList(q) {
        const data = await this.templates.list(q);
        return { success: true, message: `${data.meta.total} template(s)`, data };
    }
    async templateGet(q) {
        const data = await this.templates.get(q);
        return { success: true, message: 'Template', data };
    }
    async templateSave(dto) {
        const data = await this.templates.save(dto);
        return { success: true, message: 'Template saved', data };
    }
    async templateRename(dto) {
        const data = await this.templates.rename(dto);
        return { success: true, message: 'Template renamed', data };
    }
    async templateDelete(dto) {
        const data = await this.templates.remove(dto);
        return { success: true, message: 'Template deleted', data };
    }
    async sendCustomers(q) {
        const data = await this.sent.customers(q);
        return { success: true, message: `${data.meta.total} customer(s)`, data };
    }
    async sentRecord(dto) {
        const data = await this.sent.record(dto);
        return { success: true, message: 'Sent list recorded', data };
    }
    async sentList(q) {
        const data = await this.sent.list(q);
        return { success: true, message: `${data.meta.total} sent list(s)`, data };
    }
    async sentGet(q) {
        const data = await this.sent.get(q);
        return { success: true, message: 'Sent list', data };
    }
};
exports.PriceListController = PriceListController;
__decorate([
    (0, common_1.Get)('options'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({
        summary: 'The screen\'s choices: switched-on levels, godowns, today, FY, rights, defaults',
        description: 'Call when the screen opens and when the Company or Branch changes.',
    }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_COMPANY_NOT_FOUND, _BRANCH_NOT_IN_COMPANY' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_run_dto_1.PriceListOptionsDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "options", null);
__decorate([
    (0, common_1.Post)('run'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({
        summary: 'Show: compute the list once, keep it, answer page 1',
        description: 'head, levels, tiles (null when not asked), changedSinceFrom, groups, schemes (numbered), ' +
            'warnings[] (PRICE_LIST_NO_TICKED_ITEMS), one page of rows. Later pages / Find / tiles go to ' +
            '/rows with runId. Cost / Min only with OVERRIDE.',
    }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: RUN_REFUSALS }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_run_dto_1.PriceListRunDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "run", null);
__decorate([
    (0, common_1.Get)('rows'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({ summary: 'Another page / tile / Find of a run', description: RUN_NOTE }),
    (0, swagger_1.ApiGoneResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_RUN_EXPIRED' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_run_dto_1.PriceListRowsDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "rows", null);
__decorate([
    (0, common_1.Get)('item'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({
        summary: 'The selected product\'s pane: units with scheduled prices, offers, schemes, stock, paper lines',
        description: `Stock (godowns, open orders) is read now, for this one product. ${RUN_NOTE}`,
    }),
    (0, swagger_1.ApiGoneResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_RUN_EXPIRED' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_ITEM_NOT_FOUND' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_run_dto_1.PriceListItemDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "item", null);
__decorate([
    (0, common_1.Get)('export'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({
        summary: 'The run as an .xlsx (sheets "Price list" and "Schemes"). Needs EXPORT',
        description: `One row per product (per unit with Every unit); Cost / Min with OVERRIDE only. ${RUN_NOTE}`,
    }),
    (0, swagger_1.ApiProduces)(XLSX_CONTENT_TYPE),
    (0, swagger_1.ApiOkResponse)({ description: 'The workbook bytes (attachment price-list-<company>-<asOn>.xlsx).' }),
    (0, swagger_1.ApiGoneResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_RUN_EXPIRED' }),
    __param(0, (0, common_1.Query)()),
    __param(1, (0, common_1.Res)({ passthrough: true })),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_run_dto_1.PriceListExportDto, Object]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "export", null);
__decorate([
    (0, common_1.Get)('templates'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({ summary: 'Grid 239 — the company\'s templates', description: 'data: { items[], meta{page, limit, total} }.' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_template_dto_1.PriceListTemplatesQueryDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "templateList", null);
__decorate([
    (0, common_1.Get)('template/get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({ summary: 'One template: name, opens-with, choices, saved by, modifiedOn (the stamp)' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NOT_FOUND' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_template_dto_1.PriceListTemplateGetDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "templateGet", null);
__decorate([
    (0, common_1.Post)('template/save'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'Save a template: CREATE when new, EDIT with templateId',
        description: '409 PRICE_LIST_TEMPLATE_NAME_TAKEN carries data.existingTemplateId / existingModifiedOn ' +
            '("Replace" resends with that id and stamp); 409 _TEMPLATE_CHANGED when expectedModifiedOn differs.',
    }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NAME_EMPTY, _NAME_TOO_LONG, _CHOICES_INVALID' }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NAME_TAKEN, _TEMPLATE_CHANGED' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NOT_FOUND' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_template_dto_1.PriceListTemplateSaveDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "templateSave", null);
__decorate([
    (0, common_1.Post)('template/rename'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({ summary: 'Rename a template (EDIT)', description: '409 NAME_TAKEN here is the variant action=rename (no Replace).' }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NAME_EMPTY, _NAME_TOO_LONG' }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NAME_TAKEN, _TEMPLATE_CHANGED' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NOT_FOUND' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_template_dto_1.PriceListTemplateRenameDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "templateRename", null);
__decorate([
    (0, common_1.Post)('template/delete'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({ summary: 'Delete a template (DELETE; soft delete)' }),
    (0, swagger_1.ApiConflictResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_CHANGED' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NOT_FOUND' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_template_dto_1.PriceListTemplateDeleteDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "templateDelete", null);
__decorate([
    (0, common_1.Get)('send/customers'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({
        summary: 'Grid 240 — the Send popup\'s customers (number, language, STOP, level, last sent)',
        description: 'VIEW + POST (Send; 403 PRICE_LIST_RIGHT_SEND). Filter by customerId / groupId / areaId; ' +
            'search = the grid\'s filter columns. data: { items[], meta }.',
    }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_sent_dto_1.PriceListSendCustomersQueryDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "sendCustomers", null);
__decorate([
    (0, common_1.Post)('sent/record'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({
        summary: 'Record one send (POST on 317) after the chat opened',
        description: 'Choices, levels, units, paper, Tamil and row count are taken from the caller\'s run.',
    }),
    (0, swagger_1.ApiBadRequestResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_SENT_NUMBER_INVALID' }),
    (0, swagger_1.ApiUnprocessableEntityResponse)({
        type: http_error_response_dto_1.HttpErrorResponseDto,
        description: 'PRICE_LIST_SENT_STOPPED, _CUSTOMER_NOT_FOUND (also inactive), _TEXT_TOO_LONG, _SENT_OTHER_CUSTOMER ' +
            '(the run was made for another customer; params.customer)',
    }),
    (0, swagger_1.ApiGoneResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_RUN_EXPIRED' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_sent_dto_1.PriceListSentRecordDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "sentRecord", null);
__decorate([
    (0, common_1.Get)('sent'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({ summary: 'Grid 238 — the Sent tab, newest first', description: 'data: { items[], meta{page, limit, total} }.' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_sent_dto_1.PriceListSentQueryDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "sentList", null);
__decorate([
    (0, common_1.Get)('sent/get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, cache_manager_1.CacheTTL)(0),
    (0, swagger_1.ApiOperation)({ summary: 'One Sent row\'s choices (Enter on a row re-runs them with As on = today)' }),
    (0, swagger_1.ApiNotFoundResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_SENT_NOT_FOUND' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [price_list_sent_dto_1.PriceListSentGetDto]),
    __metadata("design:returntype", Promise)
], PriceListController.prototype, "sentGet", null);
exports.PriceListController = PriceListController = __decorate([
    (0, swagger_1.ApiTags)('Reports — Price List'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto, description: 'PRICE_LIST_RIGHT_VIEW (+ the route\'s own right)' }),
    (0, common_1.Controller)('price-list'),
    __metadata("design:paramtypes", [price_list_service_1.PriceListService,
        price_list_template_service_1.PriceListTemplateService,
        price_list_sent_service_1.PriceListSentService])
], PriceListController);
//# sourceMappingURL=price-list.controller.js.map