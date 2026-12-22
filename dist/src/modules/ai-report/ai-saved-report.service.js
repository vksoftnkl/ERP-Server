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
exports.AiSavedReportService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const configured_grid_sql_service_1 = require("../../common/configured-grid-sql/configured-grid-sql.service");
const grid_run_error_codes_1 = require("../../common/configured-grid-sql/types/grid-run-error-codes");
const module_shared_utils_1 = require("../../common/utils/module-shared.utils");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const ai_ask_service_1 = require("./ai-ask.service");
const ai_report_constants_1 = require("./ai-report.constants");
const ai_report_core_1 = require("./ai-report.core");
const ai_report_errors_1 = require("./ai-report.errors");
const ai_settings_1 = require("./ai-settings");
const ai_sql_access_1 = require("./ai-sql-access");
const catalogue_1 = require("./catalogue/catalogue");
let AiSavedReportService = class AiSavedReportService {
    prisma;
    grids;
    core;
    asks;
    access;
    constructor(prisma, grids, core, asks, access) {
        this.prisma = prisma;
        this.grids = grids;
        this.core = core;
        this.asks = asks;
        this.access = access;
    }
    async listAsks(q) {
        await this.core.rights(['view'], 'open Ask NexERP');
        const c = await this.core.caller(q.companyId, q.branchId);
        return this.page(ai_report_constants_1.AI_ASK_GRID_ID, 'Ask NexERP - recent questions', c, q, 'g236', 'asked_on', 'desc');
    }
    async listReports(q) {
        await this.core.rights(['view'], 'open Ask NexERP');
        const c = await this.core.caller(q.companyId, q.branchId);
        return this.page(ai_report_constants_1.AI_SAVED_REPORT_GRID_ID, 'Ask NexERP - saved reports', c, q, 'g237', 'name', 'asc');
    }
    async page(gridId, label, c, q, alias, sortBy, sortDir) {
        const [candidate] = await this.grids.loadCandidates({
            tableName: '',
            fixedGridId: BigInt(gridId),
            applyTableNameFilter: false,
        });
        if (!candidate?.gridSql) {
            (0, module_shared_utils_1.throwNotFound)(`Grid ${gridId} (${label}) is not installed: run migration 20261213400000_ai_report.`, 'gridId', `Grid ${gridId} not found`, grid_run_error_codes_1.GridRunErrorCode.GRID_NOT_FOUND);
        }
        const validation = this.grids.validateBaseSql({
            sql: candidate.gridSql,
            tableName: this.grids.extractTopLevelFromTableName(candidate.gridSql) ?? '',
        });
        if (!validation.isValid) {
            (0, module_shared_utils_1.throwNotFound)(`Grid ${gridId}: ${validation.message}`, 'gridId', `Grid ${gridId}: ${validation.message}`, grid_run_error_codes_1.GridRunErrorCode.SQL_INVALID);
        }
        const bound = this.grids.bindGridParams(validation.normalizedSql, {
            icompany_id: c.companyId,
            iuser_id: c.userId.toLowerCase(),
        });
        const page = q.page ?? 1;
        const limit = q.limit ?? ai_report_constants_1.AI_LIST_DEFAULT_LIMIT;
        const res = await this.grids.runPagedQuery({
            baseSql: bound.sql,
            params: bound.params,
            alias,
            limit,
            skip: (page - 1) * limit,
            sortBy,
            sortDir,
            search: q.search,
            gridId: BigInt(gridId),
        });
        return { items: res.items, meta: { page, limit, total: res.total } };
    }
    async save(dto) {
        await this.core.rights(['view', 'create'], 'save an Ask NexERP report');
        const c = await this.core.caller(dto.companyId, dto.branchId);
        this.access.assertSite();
        const name = this.checkName(dto.name);
        const src = await this.asks.ownAsk(c, dto.askId);
        if (src.ailState !== 'DONE' ||
            src.ailOutcome !== 'ANSWER' ||
            !src.ailSql ||
            src.ailColumns === null) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.NOT_AN_ANSWER, `Ask ${src.ailId} has no answer with rows to save.`, {
                field: 'askId',
            });
        }
        if (dto.confirmSameName !== true)
            await this.assertNameFree(c.companyId, name, null);
        let question = src.ailQuestion;
        if (src.ailKind === 'SAVED_RUN' && src.ailSavedReportId) {
            const from = await this.prisma.aiSavedReport.findUnique({
                where: { asrId: src.ailSavedReportId },
                select: { asrQuestion: true },
            });
            question = from?.asrQuestion ?? question;
        }
        const row = await this.prisma.aiSavedReport.create({
            data: {
                asrCompanyId: c.companyId,
                asrName: name,
                asrQuestion: question,
                asrTitle: (src.ailTitle ?? '').trim() || name,
                asrCountsText: src.ailCountsText,
                asrSql: src.ailSql,
                asrColumns: src.ailColumns,
                asrChart: src.ailChart === null ? client_1.Prisma.DbNull : src.ailChart,
                asrCatalogueVersion: src.ailCatalogueVersion,
                asrFromAskId: src.ailId,
                asrCreatedBy: c.userId,
            },
            select: { asrId: true, asrName: true },
        });
        return { reportId: row.asrId, name: row.asrName };
    }
    async rename(dto) {
        await this.core.rights(['view', 'edit'], 'rename an Ask NexERP report');
        const c = await this.core.caller(dto.companyId, dto.branchId);
        this.access.assertSite();
        const name = this.checkName(dto.name);
        const report = await this.liveReport(c.companyId, dto.reportId);
        if (dto.confirmSameName !== true)
            await this.assertNameFree(c.companyId, name, report.asrId);
        const res = await this.prisma.aiSavedReport.updateMany({
            where: { asrId: report.asrId, asrIsDeleted: false },
            data: { asrName: name, asrModifiedOn: new Date(), asrModifiedBy: c.userId },
        });
        if (res.count === 0)
            this.notFound(dto.reportId);
        return { reportId: report.asrId, name };
    }
    async remove(dto) {
        await this.core.rights(['view', 'delete'], 'delete an Ask NexERP report');
        const c = await this.core.caller(dto.companyId, dto.branchId);
        this.access.assertSite();
        const report = await this.liveReport(c.companyId, dto.reportId);
        const res = await this.prisma.aiSavedReport.updateMany({
            where: { asrId: report.asrId, asrIsDeleted: false },
            data: { asrIsDeleted: true, asrModifiedOn: new Date(), asrModifiedBy: c.userId },
        });
        if (res.count === 0)
            this.notFound(dto.reportId);
        return { reportId: report.asrId, deleted: true };
    }
    async run(dto) {
        await this.core.rights(['view'], 'run an Ask NexERP saved report');
        const c = await this.core.caller(dto.companyId, dto.branchId);
        await this.access.assertReady();
        const report = await this.liveReport(c.companyId, dto.reportId);
        const s = await this.core.settings(c);
        const started = Date.now();
        const todayIso = (0, ai_settings_1.istDay)();
        const branches = await this.core.branchScope(c, s);
        const base = {
            ailCompanyId: c.companyId,
            ailBranchId: c.branchId,
            ailUserId: c.userId,
            ailDeviceId: c.deviceId ? c.deviceId.slice(0, 250) : null,
            ailKind: 'SAVED_RUN',
            ailSavedReportId: report.asrId,
            ailQuestion: report.asrName,
            ailTitle: report.asrTitle,
            ailCountsText: report.asrCountsText,
            ailSql: report.asrSql,
            ailColumns: report.asrColumns,
            ailChart: report.asrChart === null ? client_1.Prisma.DbNull : report.asrChart,
            ailCatalogueVersion: report.asrCatalogueVersion,
            ailAiCalled: false,
            ailDay: new Date(`${todayIso}T00:00:00Z`),
        };
        let result;
        try {
            result = await this.core.runStored(report.asrSql, report.asrCatalogueVersion, this.core.runScope(c, branches, todayIso), s);
        }
        catch (e) {
            await this.asks.logFailedRun(base, e, started);
            throw e;
        }
        const row = await this.prisma.aiAskLog.create({
            data: {
                ...base,
                ailState: 'DONE',
                ailOutcome: 'ANSWER',
                ailRowCount: result.rowCount,
                ailTruncated: result.truncated,
                ailDbMs: result.dbMs,
                ailTotalMs: Date.now() - started,
                ailDoneOn: new Date(),
            },
        });
        return this.core.answerOf(row, result, s, await this.core.usage(c, s), {
            source: 'SAVED',
            reportId: report.asrId,
        });
    }
    async catalogue(q) {
        await this.core.rights(['view'], 'open Ask NexERP');
        await this.core.caller(q.companyId, q.branchId);
        return {
            version: catalogue_1.AI_CATALOGUE_VERSION,
            views: catalogue_1.AI_VIEWS.map((v) => ({
                name: v.name,
                title: v.title,
                grain: v.grain,
                columns: v.columns.map((col) => ({ name: col.name, meaning: col.meaning })),
            })),
        };
    }
    checkName(raw) {
        const name = (0, ai_report_core_1.normalizeQuestion)(raw ?? '');
        if (name === '') {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.REPORT_NAME_EMPTY, 'The report name is empty.', {
                field: 'name',
            });
        }
        if (name.length > ai_report_constants_1.AI_REPORT_NAME_MAX) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.REPORT_NAME_TOO_LONG, `The report name has ${name.length} characters (at most ${ai_report_constants_1.AI_REPORT_NAME_MAX}).`, { field: 'name' });
        }
        return name;
    }
    async assertNameFree(companyId, name, exceptId) {
        const other = await this.prisma.aiSavedReport.findFirst({
            where: {
                asrCompanyId: companyId,
                asrIsDeleted: false,
                asrName: { equals: name, mode: 'insensitive' },
                ...(exceptId ? { NOT: { asrId: exceptId } } : {}),
            },
            select: { asrId: true, asrName: true },
        });
        if (other) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.REPORT_NAME_TAKEN, `A saved report is already named "${other.asrName}".`, {
                field: 'name',
                params: { reportId: other.asrId, name: other.asrName },
            });
        }
    }
    async liveReport(companyId, reportId) {
        const report = await this.prisma.aiSavedReport.findFirst({
            where: { asrId: reportId.toLowerCase(), asrCompanyId: companyId, asrIsDeleted: false },
        });
        if (!report)
            this.notFound(reportId);
        return report;
    }
    notFound(reportId) {
        throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.REPORT_NOT_FOUND, `Saved report ${reportId} was not found in this company.`, {
            field: 'reportId',
        });
    }
};
exports.AiSavedReportService = AiSavedReportService;
exports.AiSavedReportService = AiSavedReportService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        configured_grid_sql_service_1.ConfiguredGridSqlService,
        ai_report_core_1.AiReportCore,
        ai_ask_service_1.AiAskService,
        ai_sql_access_1.AiSqlAccess])
], AiSavedReportService);
//# sourceMappingURL=ai-saved-report.service.js.map