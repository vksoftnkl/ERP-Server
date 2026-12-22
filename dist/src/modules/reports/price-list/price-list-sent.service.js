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
Object.defineProperty(exports, "__esModule", { value: true });
exports.PriceListSentService = void 0;
const common_1 = require("@nestjs/common");
const configured_grid_sql_service_1 = require("../../../common/configured-grid-sql/configured-grid-sql.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const wa_phone_1 = require("../../whatsapp/wa-phone");
const price_list_errors_1 = require("./price-list.errors");
const price_list_grids_1 = require("./price-list-grids");
const price_list_rules_1 = require("./price-list.rules");
const price_list_service_1 = require("./price-list.service");
let PriceListSentService = class PriceListSentService {
    prisma;
    requestContext;
    grids;
    priceList;
    constructor(prisma, requestContext, grids, priceList) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.grids = grids;
        this.priceList = priceList;
    }
    async customers(q) {
        const rights = await this.assertView();
        (0, price_list_errors_1.assertPriceListRight)(rights, 'post', 'send the price list on WhatsApp');
        const companyId = q.companyId.toLowerCase();
        await (0, price_list_grids_1.assertGridScope)(this.prisma, companyId, q.branchId?.toLowerCase() ?? null);
        return (0, price_list_grids_1.runPriceListGrid)(this.grids, price_list_grids_1.PRICE_LIST_GRID.SEND_CUSTOMERS, {
            icompany_id: companyId,
            icustomer_id: q.customerId?.toLowerCase() ?? '',
            igroup_id: q.groupId?.toLowerCase() ?? '',
            iarea_id: q.areaId?.toLowerCase() ?? '',
        }, { page: q.page, limit: q.limit, search: q.search, sortBy: 'name', sortDir: 'asc', defaultLimit: 200 });
    }
    async list(q) {
        await this.assertView();
        const companyId = q.companyId.toLowerCase();
        await (0, price_list_grids_1.assertGridScope)(this.prisma, companyId, q.branchId?.toLowerCase() ?? null);
        return (0, price_list_grids_1.runPriceListGrid)(this.grids, price_list_grids_1.PRICE_LIST_GRID.SENT, {
            icompany_id: companyId,
            ibranch_id: q.branchId?.toLowerCase() ?? '',
            ifrom_date: q.from ?? '',
            ito_date: q.to ?? '',
            icustomer_id: q.customerId?.toLowerCase() ?? '',
            iway: q.way ?? '',
        }, { page: q.page, limit: q.limit, sortBy: 'sent_on', sortDir: 'desc', defaultLimit: 200 });
    }
    async get(q) {
        await this.assertView();
        const row = await this.prisma.priceListSent.findUnique({ where: { plsId: q.sentId.toLowerCase() } });
        if (!row)
            (0, price_list_errors_1.refuse404)(price_list_errors_1.PRICE_LIST_ERROR.SENT_NOT_FOUND, 'sentId', 'This sent list is not in the log.');
        return {
            sentId: row.plsId,
            customerId: row.plsCustomerId,
            asOn: row.plsAsOn.toISOString().slice(0, 10),
            choices: row.plsChoices,
        };
    }
    async record(dto) {
        const rights = await this.assertView();
        (0, price_list_errors_1.assertPriceListRight)(rights, 'post', 'send the price list on WhatsApp');
        const run = this.priceList.liveRun(dto.runId);
        const phone = (0, wa_phone_1.normalisePhone)(dto.number);
        if (!phone.ok) {
            (0, price_list_errors_1.refuse400)(price_list_errors_1.PRICE_LIST_ERROR.SENT_NUMBER_INVALID, 'number', 'This is not a mobile number WhatsApp can open.');
        }
        const greeting = dto.greeting === undefined ? run.choices.greeting : (dto.greeting?.trim() || null);
        const message = dto.message === undefined ? run.choices.message : (dto.message?.trim() || null);
        if ((greeting?.length ?? 0) > price_list_rules_1.GREETING_MAX || (message?.length ?? 0) > price_list_rules_1.MESSAGE_MAX) {
            (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.TEXT_TOO_LONG, (greeting?.length ?? 0) > price_list_rules_1.GREETING_MAX ? 'greeting' : 'message', 'The greeting can have 200 letters and the message 400.');
        }
        const customerId = dto.customerId ? dto.customerId.toLowerCase() : null;
        if (customerId) {
            const [cus] = await this.prisma.$queryRaw `
        SELECT (c.cus_is_deleted = false AND c.cus_is_active = true
                AND (c.cus_company_id IS NULL OR c.cus_company_id = ${run.companyId}::uuid)) AS ok,
               (l.led_wa_all_off_on IS NOT NULL) AS stopped
          FROM sales.customers c
          JOIN accounts.acc_ledger_master l ON l.led_id = c.cus_id
         WHERE c.cus_id = ${customerId}::uuid`;
            if (!cus?.ok) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.CUSTOMER_NOT_FOUND, 'customerId', 'This customer is not in this company\'s list.');
            }
            if (cus.stopped) {
                (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.SENT_STOPPED, 'customerId', 'This customer asked for no WhatsApp messages.');
            }
        }
        const runCustomer = run.head.customer;
        if (runCustomer && runCustomer.id.toLowerCase() !== customerId) {
            (0, price_list_errors_1.refuse422)(price_list_errors_1.PRICE_LIST_ERROR.SENT_OTHER_CUSTOMER, 'customerId', `This list carries ${runCustomer.name}'s own rates. Send the general list to others.`, { params: { customer: runCustomer.name } });
        }
        const c = run.choices;
        const sentOn = new Date();
        const lang = dto.lang ?? (customerId && run.head.customer?.id === customerId ? run.head.customer.lang : 'en');
        const saved = await this.prisma.priceListSent.create({
            data: {
                plsCompanyId: c.companyId,
                plsBranchId: c.branchId,
                plsDeviceId: this.requestContext.getDeviceId() ?? dto.deviceId?.toLowerCase() ?? null,
                plsUserId: this.requestContext.getUserId() ?? '',
                plsCustomerId: customerId,
                plsNumber: phone.phone,
                plsWay: 'CHAT',
                plsLang: lang,
                plsAsOn: new Date(`${c.asOn}T00:00:00Z`),
                plsLevels: (0, price_list_service_1.levelsTextOf)(run).slice(0, 120),
                plsUnits: c.units,
                plsPaper: c.paper,
                plsTamil: run.head.tamil,
                plsSameList: dto.sameList ?? false,
                plsTemplateId: dto.templateId?.toLowerCase() ?? c.templateId,
                plsTemplateName: dto.templateName?.trim() || null,
                plsGreeting: greeting,
                plsMessage: message,
                plsText: dto.text ?? null,
                plsChoices: c,
                plsRowCount: run.rows.length,
                plsPageCount: dto.pageCount ?? null,
                plsFileName: dto.fileName?.trim() || null,
                plsSentOn: sentOn,
            },
        });
        const ist = new Date(saved.plsSentOn.getTime() + 330 * 60_000).toISOString();
        return { sentId: saved.plsId, sentOnText: (0, price_list_rules_1.istText)(ist.slice(0, 19)) };
    }
    assertView() {
        return (0, price_list_errors_1.assertPriceListView)(this.prisma, this.requestContext.getUserId());
    }
};
exports.PriceListSentService = PriceListSentService;
exports.PriceListSentService = PriceListSentService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        configured_grid_sql_service_1.ConfiguredGridSqlService,
        price_list_service_1.PriceListService])
], PriceListSentService);
//# sourceMappingURL=price-list-sent.service.js.map