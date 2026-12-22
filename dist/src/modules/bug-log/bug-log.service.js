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
exports.BugLogService = void 0;
exports.grid235Params = grid235Params;
exports.toRowDto = toRowDto;
exports.toRunDto = toRunDto;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const configured_grid_sql_service_1 = require("../../common/configured-grid-sql/configured-grid-sql.service");
const grid_run_error_codes_1 = require("../../common/configured-grid-sql/types/grid-run-error-codes");
const import_scope_1 = require("../../common/master-import/import-scope");
const rights_1 = require("../../common/posting/rights");
const request_context_service_1 = require("../../common/request-context/request-context.service");
const module_shared_utils_1 = require("../../common/utils/module-shared.utils");
const pg_service_1 = require("../../database/pg/pg.service");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const auth_error_codes_1 = require("../auth/types/auth-error-codes");
const bug_check_runner_1 = require("./bug-check.runner");
const bug_check_scheduler_1 = require("./bug-check.scheduler");
const bug_log_constants_1 = require("./bug-log.constants");
const bug_log_errors_1 = require("./bug-log.errors");
const bug_log_utils_1 = require("./bug-log.utils");
let BugLogService = class BugLogService {
    prisma;
    pg;
    grids;
    requestContext;
    runner;
    scheduler;
    config;
    constructor(prisma, pg, grids, requestContext, runner, scheduler, config) {
        this.prisma = prisma;
        this.pg = pg;
        this.grids = grids;
        this.requestContext = requestContext;
        this.runner = runner;
        this.scheduler = scheduler;
        this.config = config;
    }
    async list(q) {
        await this.assertRight('view', 'open the Bug Log');
        await this.assertScope(q.companyId, q.branchId);
        const bound = await this.boundGrid(q);
        const page = q.page ?? 1;
        const limit = q.limit ?? bug_log_constants_1.BUG_LIST_DEFAULT_LIMIT;
        const [paged, counts] = await Promise.all([
            this.grids.runPagedQuery({
                baseSql: bound.sql,
                params: bound.params,
                alias: 'g235',
                limit,
                skip: (page - 1) * limit,
                sortBy: 'row_rank',
                sortDir: 'asc',
            }),
            this.counts(bound),
        ]);
        return { items: paged.items, meta: { page, limit, total: paged.total }, counts };
    }
    async export(q) {
        await this.assertRight('view', 'open the Bug Log');
        await this.assertRight('export', 'export the Bug Log');
        await this.assertScope(q.companyId, q.branchId);
        const bound = await this.boundGrid(q);
        const [paged, counts, columns] = await Promise.all([
            this.grids.runPagedQuery({
                baseSql: bound.sql,
                params: bound.params,
                alias: 'g235',
                limit: bug_log_constants_1.BUG_EXPORT_MAX_ROWS,
                skip: 0,
                sortBy: 'row_rank',
                sortDir: 'asc',
            }),
            this.counts(bound),
            this.grids.loadGridColumns(BigInt(bug_log_constants_1.BUG_LOG_GRID_ID)),
        ]);
        const visible = columns
            .filter((c) => c.grid_column_sql_field_name &&
            (c.grid_column_visibility || c.grid_column_sql_field_name in bug_log_constants_1.BUG_EXPORT_EXTRA_COLUMNS))
            .sort((a, b) => (a.grid_column_position ?? 0) - (b.grid_column_position ?? 0))
            .map((c) => {
            const field = c.grid_column_sql_field_name;
            const width = Number(c.grid_column_width ?? 0);
            return {
                field,
                header: c.grid_column_name,
                width: width > 0 ? width : (bug_log_constants_1.BUG_EXPORT_EXTRA_COLUMNS[field] ?? 10),
                align: c.grid_column_alignment ?? 'Left',
                dataType: c.grid_column_data_type ?? 'Text',
            };
        });
        return {
            columns: visible,
            items: paged.items,
            totalRows: paged.total,
            truncated: paged.total > paged.items.length,
            counts,
        };
    }
    async boundGrid(q) {
        const [candidate] = await this.grids.loadCandidates({
            tableName: '',
            fixedGridId: BigInt(bug_log_constants_1.BUG_LOG_GRID_ID),
            applyTableNameFilter: false,
        });
        if (!candidate?.gridSql) {
            (0, module_shared_utils_1.throwNotFound)(`Grid ${bug_log_constants_1.BUG_LOG_GRID_ID} (Bug Log) is not installed: run migration 20261213200000_bug_capture.`, 'gridId', `Grid ${bug_log_constants_1.BUG_LOG_GRID_ID} not found`, grid_run_error_codes_1.GridRunErrorCode.GRID_NOT_FOUND);
        }
        const validation = this.grids.validateBaseSql({
            sql: candidate.gridSql,
            tableName: this.grids.extractTopLevelFromTableName(candidate.gridSql) ?? '',
        });
        if (!validation.isValid) {
            (0, module_shared_utils_1.throwNotFound)(`Grid ${bug_log_constants_1.BUG_LOG_GRID_ID}: ${validation.message}`, 'gridId', `Grid ${bug_log_constants_1.BUG_LOG_GRID_ID}: ${validation.message}`, grid_run_error_codes_1.GridRunErrorCode.SQL_INVALID);
        }
        return this.grids.bindGridParams(validation.normalizedSql, grid235Params(q));
    }
    async counts(bound) {
        const { rows } = await this.pg.queryReadOnly(`SELECT count(*)::int AS rows,
              count(*) FILTER (WHERE g.status_text = 'Open')::int AS open,
              count(*) FILTER (WHERE g.status_text <> 'Open')::int AS fixed,
              count(*) FILTER (WHERE g.kind = 'ERROR')::int AS errors,
              count(*) FILTER (WHERE g.kind = 'CHECK')::int AS checks,
              count(*) FILTER (WHERE g.kind = 'CHECK_BROKEN')::int AS broken
         FROM (${bound.sql}) AS g`, bound.params);
        const r = rows[0] ?? {};
        return {
            rows: Number(r.rows ?? 0),
            open: Number(r.open ?? 0),
            fixed: Number(r.fixed ?? 0),
            errors: Number(r.errors ?? 0),
            checks: Number(r.checks ?? 0),
            broken: Number(r.broken ?? 0),
        };
    }
    async get(id) {
        await this.assertRight('view', 'open the Bug Log');
        return toRowDto(await this.loadVisibleRow(id));
    }
    async close(id, dto) {
        await this.assertRight('edit', 'mark Bug Log rows fixed');
        this.assertCaptureOn('Mark fixed');
        const row = await this.loadVisibleRow(id);
        if (row.bl_kind !== 'ERROR') {
            (0, bug_log_errors_1.throwBugCloseNotError)(id, row.bl_kind);
        }
        if (row.bl_closed_on === null) {
            const now = new Date();
            const note = dto.note?.trim();
            await this.prisma.bugLog.updateMany({
                where: { blId: row.bl_id, blClosedOn: null },
                data: {
                    blClosedOn: now,
                    blClosedBy: this.requestContext.getUserId(),
                    blCloseNote: note ? (0, bug_log_utils_1.cut)(note, bug_log_constants_1.BUG_COL.closeNote) : null,
                    blModifiedOn: now,
                },
            });
        }
        return toRowDto(await this.loadVisibleRow(id));
    }
    async loadVisibleRow(id) {
        const companyId = this.workCompanyOrRefuse();
        const [row] = await this.prisma.$queryRaw `
      SELECT b.bl_id::text AS bl_id, b.bl_source, b.bl_company_id::text AS bl_company_id,
             b.bl_branch_id::text AS bl_branch_id, b.bl_kind, b.bl_severity, b.bl_code, b.bl_message,
             b.bl_menu_id, b.bl_route, b.bl_doc_type, b.bl_doc_id, b.bl_doc_acc_year, b.bl_doc_no,
             b.bl_user_id::text AS bl_user_id, b.bl_device_id::text AS bl_device_id, b.bl_app_version,
             b.bl_details, b.bl_first_seen_on, b.bl_last_seen_on, b.bl_times_seen, b.bl_closed_on,
             b.bl_closed_by::text AS bl_closed_by, b.bl_close_note,
             br.br_name::text AS branch_name, u.usr_login_name::text AS user_name,
             cu.usr_login_name::text AS closed_by_name
        FROM audit.bug_log b
        LEFT JOIN public.branch_master br ON br.br_id = b.bl_branch_id
        LEFT JOIN public.user_master u ON u.usr_id = b.bl_user_id
        LEFT JOIN public.user_master cu ON cu.usr_id = b.bl_closed_by
       WHERE b.bl_id = ${id}::uuid
         AND (b.bl_company_id IS NULL OR b.bl_company_id = ${companyId}::uuid)`;
        if (!row) {
            (0, bug_log_errors_1.throwBugNotFound)('id', `Bug Log row ${id}`);
        }
        return row;
    }
    async startRun() {
        await this.assertRight('create', 'run the bug checks');
        this.assertCaptureOn('Run checks now');
        const run = await this.runner.start('MANUAL', this.requestContext.getUserId());
        return this.getRun(run.bcrId, false);
    }
    async lastRun() {
        await this.assertRight('view', 'open the Bug Log');
        const [row] = await this.runRows(null);
        const run = row ? await this.answeredRun(row) : null;
        const next = this.scheduler.nextNightly();
        const role = (0, bug_log_utils_1.bugCaptureRoleOf)(this.config);
        return {
            run,
            running: run?.status === 'RUNNING',
            scheduled: this.scheduler.enabled,
            nextRunOn: next ? next.toISOString() : null,
            nextRunOnText: (0, bug_log_utils_1.istText)(next),
            serverRole: role,
            captureOn: role === 'SITE',
        };
    }
    async getRun(id, checkRight = true) {
        if (checkRight) {
            await this.assertRight('view', 'open the Bug Log');
        }
        const [row] = await this.runRows(id);
        if (!row) {
            (0, bug_log_errors_1.throwBugNotFound)('id', `Check run ${id}`);
        }
        return this.answeredRun(row);
    }
    async answeredRun(row) {
        if (row.bcr_status !== 'RUNNING') {
            return toRunDto(row);
        }
        const pulse = await this.runner.pulseOf({ bcrId: row.bcr_id, bcrStartedOn: row.bcr_started_on });
        return pulse.alive
            ? toRunDto(row)
            : toRunDto({ ...row, bcr_status: 'FAILED', bcr_ended_on: pulse.heartbeat, bcr_error: bug_log_constants_1.BUG_RUN_STOPPED_TEXT });
    }
    assertCaptureOn(action) {
        const role = (0, bug_log_utils_1.bugCaptureRoleOf)(this.config);
        if (role !== 'SITE') {
            (0, bug_log_errors_1.throwBugLiveReadOnly)(action, role);
        }
    }
    runRows(id) {
        return this.prisma.$queryRaw `
      SELECT r.bcr_id::text AS bcr_id, r.bcr_trigger, r.bcr_user_id::text AS bcr_user_id,
             u.usr_login_name::text AS user_name, r.bcr_since, r.bcr_started_on, r.bcr_ended_on,
             r.bcr_status, r.bcr_rules_total, r.bcr_rules_done, r.bcr_rules_broken, r.bcr_hits_new,
             r.bcr_hits_closed, r.bcr_error
        FROM audit.bug_check_run r
        LEFT JOIN public.user_master u ON u.usr_id = r.bcr_user_id
       WHERE (${id}::uuid IS NULL OR r.bcr_id = ${id}::uuid)
       ORDER BY r.bcr_started_on DESC, r.bcr_id DESC
       LIMIT 1`;
    }
    async assertRight(right, action) {
        await (0, rights_1.assertMenuRight)(this.prisma, {
            userId: this.requestContext.getUserId(),
            menuId: bug_log_constants_1.BUG_LOG_MENU_ID,
            right,
            codePrefix: bug_log_constants_1.BUG_RIGHT_PREFIX,
            action,
        });
    }
    workCompanyOrRefuse() {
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
        return work;
    }
    async assertScope(companyId, branchId) {
        const work = this.workCompanyOrRefuse();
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
    }
};
exports.BugLogService = BugLogService;
exports.BugLogService = BugLogService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        pg_service_1.PgService,
        configured_grid_sql_service_1.ConfiguredGridSqlService,
        request_context_service_1.RequestContextService,
        bug_check_runner_1.BugCheckRunner,
        bug_check_scheduler_1.BugCheckScheduler,
        config_1.ConfigService])
], BugLogService);
function grid235Params(q) {
    return {
        icompany_id: q.companyId.toLowerCase(),
        ibranch_id: (q.branchId ?? '').toLowerCase(),
        ifrom_date: q.fromDate ?? '',
        ito_date: q.toDate ?? '',
        ikind: q.kind ?? '',
        istatus: q.status ?? '',
        isearch: (0, bug_log_utils_1.escapeLike)(q.search ?? ''),
    };
}
function toRowDto(row) {
    return {
        blId: row.bl_id,
        kind: row.bl_kind,
        severity: row.bl_severity,
        code: row.bl_code,
        message: row.bl_message,
        status: row.bl_closed_on ? 'CLOSED' : 'OPEN',
        menuId: row.bl_menu_id,
        route: row.bl_route,
        docType: row.bl_doc_type,
        docId: row.bl_doc_id,
        docAccYear: row.bl_doc_acc_year,
        docNo: row.bl_doc_no,
        companyId: row.bl_company_id,
        branchId: row.bl_branch_id,
        branchName: row.branch_name,
        userId: row.bl_user_id,
        userName: row.user_name,
        deviceId: row.bl_device_id,
        appVersion: row.bl_app_version,
        source: row.bl_source,
        details: row.bl_details ?? null,
        timesSeen: row.bl_times_seen,
        firstSeenOn: row.bl_first_seen_on.toISOString(),
        firstSeenOnText: (0, bug_log_utils_1.istText)(row.bl_first_seen_on),
        lastSeenOn: row.bl_last_seen_on.toISOString(),
        lastSeenOnText: (0, bug_log_utils_1.istText)(row.bl_last_seen_on),
        closedOn: row.bl_closed_on ? row.bl_closed_on.toISOString() : null,
        closedOnText: (0, bug_log_utils_1.istText)(row.bl_closed_on),
        closedBy: row.bl_closed_by,
        closedByName: row.closed_by_name,
        closeNote: row.bl_close_note,
    };
}
function toRunDto(row) {
    return {
        runId: row.bcr_id,
        trigger: row.bcr_trigger,
        status: row.bcr_status,
        userId: row.bcr_user_id,
        userName: row.user_name,
        since: row.bcr_since ? row.bcr_since.toISOString() : null,
        startedOn: row.bcr_started_on.toISOString(),
        startedOnText: (0, bug_log_utils_1.istText)(row.bcr_started_on),
        endedOn: row.bcr_ended_on ? row.bcr_ended_on.toISOString() : null,
        endedOnText: (0, bug_log_utils_1.istText)(row.bcr_ended_on),
        durationMs: row.bcr_ended_on ? row.bcr_ended_on.getTime() - row.bcr_started_on.getTime() : null,
        rulesTotal: row.bcr_rules_total,
        rulesDone: row.bcr_rules_done,
        rulesBroken: row.bcr_rules_broken,
        hitsNew: row.bcr_hits_new,
        hitsClosed: row.bcr_hits_closed,
        error: row.bcr_error,
    };
}
//# sourceMappingURL=bug-log.service.js.map