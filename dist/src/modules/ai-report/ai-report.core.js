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
exports.AiReportCore = void 0;
exports.sanitizeChart = sanitizeChart;
exports.storedColumns = storedColumns;
exports.normalizeQuestion = normalizeQuestion;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const import_scope_1 = require("../../common/master-import/import-scope");
const rights_1 = require("../../common/posting/rights");
const request_context_service_1 = require("../../common/request-context/request-context.service");
const module_shared_utils_1 = require("../../common/utils/module-shared.utils");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const auth_error_codes_1 = require("../auth/types/auth-error-codes");
const app_setting_value_service_1 = require("../settings/appSettings/app-setting-value.service");
const ai_ask_registry_1 = require("./ai-ask.registry");
const ai_query_runner_1 = require("./ai-query.runner");
const ai_report_constants_1 = require("./ai-report.constants");
const ai_report_errors_1 = require("./ai-report.errors");
const ai_settings_1 = require("./ai-settings");
const ai_sql_access_1 = require("./ai-sql-access");
const catalogue_1 = require("./catalogue/catalogue");
const NUMBER_TYPES = new Set(['money', 'qty', 'count', 'percent']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function sanitizeChart(chart, columns) {
    if (!chart || typeof chart !== 'object')
        return null;
    const c = chart;
    if (c.type !== 'hbar' && c.type !== 'bar' && c.type !== 'line')
        return null;
    if (typeof c.labelField !== 'string' || typeof c.valueField !== 'string')
        return null;
    const label = columns.find((col) => col.field === c.labelField);
    const value = columns.find((col) => col.field === c.valueField);
    if (!label || !value || !NUMBER_TYPES.has(value.type))
        return null;
    return { type: c.type, labelField: c.labelField, valueField: c.valueField };
}
function storedColumns(json) {
    if (!Array.isArray(json))
        return [];
    const out = [];
    for (const c of json) {
        if (!c || typeof c !== 'object' || Array.isArray(c))
            continue;
        const o = c;
        if (typeof o.field !== 'string')
            continue;
        out.push({
            field: o.field,
            header: typeof o.header === 'string' ? o.header : o.field,
            type: (typeof o.type === 'string' ? o.type : 'text'),
            align: (o.align === 'right' || o.align === 'center'
                ? o.align
                : 'left'),
            total: o.total === 'sum' ? 'sum' : 'none',
        });
    }
    return out;
}
function normalizeQuestion(text) {
    return text.replace(/\s+/g, ' ').trim();
}
let AiReportCore = class AiReportCore {
    prisma;
    requestContext;
    appSettings;
    runner;
    registry;
    access;
    logger = new common_1.Logger('AskNexERP');
    constructor(prisma, requestContext, appSettings, runner, registry, access) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.appSettings = appSettings;
        this.runner = runner;
        this.registry = registry;
        this.access = access;
    }
    async rights(required, action) {
        const userId = this.requestContext.getUserId();
        let rights = { ...rights_1.NO_RIGHTS };
        for (const right of required) {
            rights = await (0, rights_1.assertMenuRight)(this.prisma, {
                userId,
                menuId: ai_report_constants_1.AI_REPORT_MENU_ID,
                right,
                codePrefix: ai_report_constants_1.AI_RIGHT_PREFIX,
                action,
            });
        }
        if (required.length === 0 && userId)
            rights = await (0, rights_1.loadRights)(this.prisma, userId, ai_report_constants_1.AI_REPORT_MENU_ID);
        return rights;
    }
    async caller(companyId, branchId) {
        const work = this.requestContext.getCompanyId();
        if (!work) {
            (0, module_shared_utils_1.throwForbidden)('No company', [
                {
                    field: 'companyId',
                    code: auth_error_codes_1.AuthErrorCode.COMPANY_NOT_ALLOWED,
                    message: 'This login works in no company (no home company, and none picked at login)',
                },
            ]);
        }
        if (work.toLowerCase() !== companyId.toLowerCase()) {
            (0, module_shared_utils_1.throwForbidden)('Another company', [
                {
                    field: 'companyId',
                    code: auth_error_codes_1.AuthErrorCode.COMPANY_NOT_ALLOWED,
                    message: `Company ${companyId} is not the company this login works in (${work})`,
                },
            ]);
        }
        if (branchId && !(await (0, import_scope_1.isLiveBranchOf)(this.prisma, companyId, branchId))) {
            (0, module_shared_utils_1.throwForbidden)("Another company's branch", [
                {
                    field: 'branchId',
                    code: auth_error_codes_1.AuthErrorCode.BRANCH_NOT_ALLOWED,
                    message: `Branch ${branchId} is not a live branch of company ${companyId}`,
                },
            ]);
        }
        const userId = this.requestContext.getUserId();
        if (!userId) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.ASK_NOT_FOUND, 'No login user');
        }
        return {
            userId,
            companyId: companyId.toLowerCase(),
            branchId: branchId ? branchId.toLowerCase() : null,
            deviceId: this.requestContext.getDeviceId(),
        };
    }
    async settings(c) {
        const effective = await this.appSettings.resolveEffective({
            companyId: c.companyId,
            branchId: c.branchId,
            deviceId: c.deviceId && UUID_RE.test(c.deviceId) ? c.deviceId : null,
            userId: c.userId,
        });
        const byKey = new Map(effective.map((item) => [item.asdKey, item.value]));
        return (0, ai_settings_1.readAiSettings)((key) => byKey.get(key) ?? null);
    }
    async usageToday(c, client = this.prisma, day = (0, ai_settings_1.istDay)()) {
        const [row] = await client.$queryRaw `
      SELECT count(*)::int                                           AS company_today,
             count(*) FILTER (WHERE ail_user_id = ${c.userId}::uuid)::int AS user_today,
             COALESCE(sum(ail_cost_usd), 0)::text                    AS cost_today,
             count(*) FILTER (WHERE ail_state = 'RUNNING')::int      AS running_today
        FROM audit.ai_ask_log
       WHERE ail_company_id = ${c.companyId}::uuid
         AND ail_day = ${day}::date
         AND ail_ai_called`;
        return {
            companyToday: row?.company_today ?? 0,
            userToday: row?.user_today ?? 0,
            costTodayUsd: new client_1.Prisma.Decimal(row?.cost_today ?? '0'),
            runningToday: row?.running_today ?? 0,
        };
    }
    usageOf(s, u) {
        return {
            companyToday: u.companyToday,
            companyCap: s.dailyQuestionsCompany,
            userToday: u.userToday,
            userCap: s.dailyQuestionsUser,
        };
    }
    async usage(c, s) {
        return this.usageOf(s, await this.usageToday(c));
    }
    async closeStale(where) {
        const before = new Date(Date.now() - ai_report_constants_1.AI_ASK_STALE_MS);
        const stale = await this.prisma.aiAskLog.findMany({
            where: { ...where, ailState: 'RUNNING', ailAskedOn: { lt: before } },
            select: { ailId: true },
            take: 200,
        });
        const ids = stale.map((r) => r.ailId).filter((id) => !this.registry.holds(id));
        if (ids.length === 0)
            return 0;
        const res = await this.prisma.aiAskLog.updateMany({
            where: { ailId: { in: ids }, ailState: 'RUNNING' },
            data: {
                ailState: 'FAILED',
                ailErrorCode: ai_report_errors_1.AIR_ERR.AI_BUSY,
                ailErrorDetail: 'Left RUNNING for over 3 minutes with no process working on it (server restart?)',
                ailDoneOn: new Date(),
            },
        });
        return res.count;
    }
    async loginBranch(c) {
        const work = this.requestContext.getWorkBranchId()?.toLowerCase() ?? null;
        const refuse = (message) => (0, module_shared_utils_1.throwForbidden)('Not the login branch', [
            { field: 'branchId', code: auth_error_codes_1.AuthErrorCode.BRANCH_NOT_ALLOWED, message },
        ]);
        if (!work) {
            return refuse('Ask NexERP covers only the login branch here (ai.branch_scope LOGIN_BRANCH), and this login works in no branch the server knows (no counter, no picked branch)');
        }
        if (c.branchId && c.branchId !== work) {
            return refuse(`Ask NexERP covers only the login branch here (ai.branch_scope LOGIN_BRANCH): branch ${c.branchId} is not this login's branch`);
        }
        if (!c.branchId && !(await (0, import_scope_1.isLiveBranchOf)(this.prisma, c.companyId, work))) {
            return refuse(`The login branch ${work} is not a live branch of company ${c.companyId}`);
        }
        return work;
    }
    async branchScope(c, s) {
        const rows = await this.prisma.$queryRaw `
      SELECT br_id::text AS id, btrim(br_name) AS name
        FROM public.branch_master
       WHERE br_comp_id = ${c.companyId}::uuid
         AND br_is_deleted = false
         AND COALESCE(br_is_active, true)
       ORDER BY btrim(br_name), br_id`;
        const scoped = s.branchScope === 'LOGIN_BRANCH' ? await this.loginBranch(c) : null;
        const loginId = scoped ?? c.branchId;
        const login = loginId ? rows.find((r) => r.id.toLowerCase() === loginId) : undefined;
        let loginName = login?.name ?? null;
        if (!login && loginId) {
            const [b] = await this.prisma.$queryRaw `
        SELECT btrim(br_name) AS name FROM public.branch_master WHERE br_id = ${loginId}::uuid`;
            loginName = b?.name ?? null;
        }
        const branches = scoped
            ? [{ id: scoped, name: loginName ?? '' }]
            : rows.length > 0
                ? rows
                : c.branchId
                    ? [{ id: c.branchId, name: loginName ?? '' }]
                    : rows;
        return {
            branchIds: branches.map((b) => b.id.toLowerCase()),
            branchNames: branches.map((b) => b.name),
            loginBranchName: loginName,
        };
    }
    async financialYear(companyId, todayIso) {
        const [row] = await this.prisma.$queryRaw `
      SELECT fy_year_name AS name
        FROM public.fiscal_years
       WHERE comp_id = ${companyId}::uuid
         AND is_deleted = false
         AND ${todayIso}::date BETWEEN fy_begin_date AND fy_end_date
       ORDER BY fy_begin_date DESC
       LIMIT 1`;
        return row?.name ?? null;
    }
    runScope(c, b, todayIso = (0, ai_settings_1.istDay)()) {
        return { companyId: c.companyId, branchIds: b.branchIds, todayIso };
    }
    async runStored(sql, catalogueVersion, scope, s) {
        try {
            return await this.access.withCompanySlot(scope.companyId, () => this.runner.run(sql, scope, {
                timeoutMs: Math.min(s.queryTimeoutMs, ai_report_constants_1.AI_SYNC_QUERY_TIMEOUT_CAP_MS),
                rowCap: s.rowCap,
            }));
        }
        catch (e) {
            if ((0, ai_report_errors_1.isAiReportError)(e) &&
                catalogueVersion !== catalogue_1.AI_CATALOGUE_VERSION &&
                (e.code === ai_report_errors_1.AIR_ERR.QUERY_REFUSED || e.code === ai_report_errors_1.AIR_ERR.QUERY_FAILED)) {
                const reason = `saved with catalogue ${catalogueVersion}, this server has ${catalogue_1.AI_CATALOGUE_VERSION}: ` +
                    [e.message, e.params?.reason].filter(Boolean).join(' — ');
                this.logger.warn(`Ask NexERP stored SQL needs an update: ${reason.slice(0, 500)}`);
                throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.REPORT_NEEDS_UPDATE, 'This report uses a report view this server does not have yet.', { cause: e, params: { reason: reason.slice(0, 2000) } });
            }
            throw e;
        }
    }
    answerOf(row, run, s, usage, opts) {
        const outcome = (row.ailOutcome ?? 'ANSWER');
        const columns = run ? (0, ai_query_runner_1.buildColumns)(storedColumns(row.ailColumns), run.fields) : [];
        const rows = run?.rows ?? [];
        const dbMs = opts.dbMs ?? run?.dbMs ?? row.ailDbMs ?? 0;
        return {
            askId: row.ailId,
            reportId: opts.reportId ?? row.ailSavedReportId ?? null,
            source: opts.source,
            outcome,
            title: row.ailTitle ?? '',
            counts: row.ailCountsText ?? '',
            reply: outcome === 'ANSWER' ? '' : (row.ailReply ?? ''),
            sql: s.showQuery && outcome === 'ANSWER' ? (row.ailSql ?? null) : null,
            columns,
            rows,
            rowCount: rows.length,
            truncated: run?.truncated ?? false,
            rowCap: s.rowCap,
            totals: run ? (0, ai_query_runner_1.sumTotals)(columns, rows) : {},
            chart: outcome === 'ANSWER' && rows.length > 0 ? sanitizeChart(row.ailChart, columns) : null,
            timing: {
                aiMs: opts.source === 'AI' ? (row.ailAiMs ?? 0) : 0,
                dbMs,
                totalMs: opts.totalMs ?? row.ailTotalMs ?? dbMs,
            },
            askedOn: (0, ai_query_runner_1.istDateTime)(row.ailAskedOn),
            followUpOf: row.ailFollowupOf ?? null,
            retried: row.ailRetried,
            servedBy: opts.source === 'AI' ? (row.ailModel ?? null) : null,
            usage,
        };
    }
};
exports.AiReportCore = AiReportCore;
exports.AiReportCore = AiReportCore = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        app_setting_value_service_1.AppSettingValueService,
        ai_query_runner_1.AiQueryRunner,
        ai_ask_registry_1.AiAskRegistry,
        ai_sql_access_1.AiSqlAccess])
], AiReportCore);
//# sourceMappingURL=ai-report.core.js.map