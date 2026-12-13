import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ConfiguredGridSqlService } from 'src/common/configured-grid-sql/configured-grid-sql.service';
import { GridRunErrorCode } from 'src/common/configured-grid-sql/types/grid-run-error-codes';
import { isLiveBranchOf } from 'src/common/master-import/import-scope';
import { assertMenuRight, type MenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { throwForbidden, throwNotFound } from 'src/common/utils/module-shared.utils';
import { PgService } from 'src/database/pg/pg.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AuthErrorCode } from '../auth/types/auth-error-codes';
import { BugCheckRunner } from './bug-check.runner';
import { BugCheckScheduler } from './bug-check.scheduler';
import {
  BUG_COL,
  BUG_EXPORT_EXTRA_COLUMNS,
  BUG_EXPORT_MAX_ROWS,
  BUG_LIST_DEFAULT_LIMIT,
  BUG_LOG_GRID_ID,
  BUG_LOG_MENU_ID,
  BUG_RIGHT_PREFIX,
  BUG_RUN_STOPPED_TEXT,
} from './bug-log.constants';
import { throwBugCloseNotError, throwBugLiveReadOnly, throwBugNotFound } from './bug-log.errors';
import { bugCaptureRoleOf, cut, escapeLike, istText } from './bug-log.utils';
import type {
  BugCheckLastRunDto,
  BugCheckRunDto,
  BugLogCloseDto,
  BugLogCountsDto,
  BugLogExportColumnDto,
  BugLogListQueryDto,
  BugLogRowDto,
} from './dto/bug-log.dto';

interface BugLogDbRow {
  bl_id: string;
  bl_source: string;
  bl_company_id: string | null;
  bl_branch_id: string | null;
  bl_kind: string;
  bl_severity: string;
  bl_code: string;
  bl_message: string;
  bl_menu_id: number | null;
  bl_route: string | null;
  bl_doc_type: string | null;
  bl_doc_id: string | null;
  bl_doc_acc_year: string | null;
  bl_doc_no: string | null;
  bl_user_id: string | null;
  bl_device_id: string | null;
  bl_app_version: string | null;
  bl_details: unknown;
  bl_first_seen_on: Date;
  bl_last_seen_on: Date;
  bl_times_seen: number;
  bl_closed_on: Date | null;
  bl_closed_by: string | null;
  bl_close_note: string | null;
  branch_name: string | null;
  user_name: string | null;
  closed_by_name: string | null;
}

interface BugRunDbRow {
  bcr_id: string;
  bcr_trigger: string;
  bcr_user_id: string | null;
  user_name: string | null;
  bcr_since: Date | null;
  bcr_started_on: Date;
  bcr_ended_on: Date | null;
  bcr_status: string;
  bcr_rules_total: number;
  bcr_rules_done: number;
  bcr_rules_broken: number;
  bcr_hits_new: number;
  bcr_hits_closed: number;
  bcr_error: string | null;
}

/**
 * Bug capture P2 — the Bug Log screen's server (menu 311; plan P2 routes, Q2 rights):
 *   VIEW   the list (grid 235's own SQL, bound tokens, read-only pool), one row, the runs;
 *   CREATE Run checks now (whole current year, in the background, plan Q3);
 *   EDIT   Mark fixed (ERROR rows only);
 *   EXPORT every row of the list for Excel (with VIEW).
 * Rights are user_menus on menu 311 with no SUPER ADMIN bypass (403 BUG_RIGHT_*), read before
 * anything else. A row is visible to the login's working company when it is that company's or
 * has no company (a server error before login has none).
 */
@Injectable()
export class BugLogService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pg: PgService,
    private readonly grids: ConfiguredGridSqlService,
    private readonly requestContext: RequestContextService,
    private readonly runner: BugCheckRunner,
    private readonly scheduler: BugCheckScheduler,
    private readonly config: ConfigService,
  ) {}

  // ── the list (grid 235) ──────────────────────────────────────────────────────────────

  async list(q: BugLogListQueryDto) {
    await this.assertRight('view', 'open the Bug Log');
    await this.assertScope(q.companyId, q.branchId);
    const bound = await this.boundGrid(q);
    const page = q.page ?? 1;
    const limit = q.limit ?? BUG_LIST_DEFAULT_LIMIT;
    const [paged, counts] = await Promise.all([
      this.grids.runPagedQuery<Record<string, unknown>>({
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

  async export(q: BugLogListQueryDto) {
    await this.assertRight('view', 'open the Bug Log');
    await this.assertRight('export', 'export the Bug Log');
    await this.assertScope(q.companyId, q.branchId);
    const bound = await this.boundGrid(q);
    const [paged, counts, columns] = await Promise.all([
      this.grids.runPagedQuery<Record<string, unknown>>({
        baseSql: bound.sql,
        params: bound.params,
        alias: 'g235',
        limit: BUG_EXPORT_MAX_ROWS,
        skip: 0,
        sortBy: 'row_rank',
        sortDir: 'asc',
      }),
      this.counts(bound),
      this.grids.loadGridColumns(BigInt(BUG_LOG_GRID_ID)),
    ]);
    // The grid's visible columns, plus Status / Fixed on / Fixed by / Fix note (hidden in the
    // grid, wanted in the sheet: owner 13-12), all in grid position order — the four come after Seen.
    const visible: BugLogExportColumnDto[] = columns
      .filter(
        (c) =>
          c.grid_column_sql_field_name &&
          (c.grid_column_visibility || c.grid_column_sql_field_name in BUG_EXPORT_EXTRA_COLUMNS),
      )
      .sort((a, b) => (a.grid_column_position ?? 0) - (b.grid_column_position ?? 0))
      .map((c) => {
        const field = c.grid_column_sql_field_name!;
        const width = Number(c.grid_column_width ?? 0);
        return {
          field,
          header: c.grid_column_name,
          width: width > 0 ? width : (BUG_EXPORT_EXTRA_COLUMNS[field] ?? 10),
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

  /** Grid 235's stored SQL, checked as /configured-grid-sql/run checks it, every token bound ('' = all). */
  private async boundGrid(q: BugLogListQueryDto): Promise<{ sql: string; params: unknown[] }> {
    const [candidate] = await this.grids.loadCandidates({
      tableName: '',
      fixedGridId: BigInt(BUG_LOG_GRID_ID),
      applyTableNameFilter: false,
    });
    if (!candidate?.gridSql) {
      throwNotFound(
        `Grid ${BUG_LOG_GRID_ID} (Bug Log) is not installed: run migration 20261213200000_bug_capture.`,
        'gridId',
        `Grid ${BUG_LOG_GRID_ID} not found`,
        GridRunErrorCode.GRID_NOT_FOUND,
      );
    }
    const validation = this.grids.validateBaseSql({
      sql: candidate.gridSql,
      tableName: this.grids.extractTopLevelFromTableName(candidate.gridSql) ?? '',
    });
    if (!validation.isValid) {
      throwNotFound(
        `Grid ${BUG_LOG_GRID_ID}: ${validation.message}`,
        'gridId',
        `Grid ${BUG_LOG_GRID_ID}: ${validation.message}`,
        GridRunErrorCode.SQL_INVALID,
      );
    }
    return this.grids.bindGridParams(validation.normalizedSql, grid235Params(q));
  }

  private async counts(bound: { sql: string; params: unknown[] }): Promise<BugLogCountsDto> {
    const { rows } = await this.pg.queryReadOnly<Record<string, string | number>>(
      `SELECT count(*)::int AS rows,
              count(*) FILTER (WHERE g.status_text = 'Open')::int AS open,
              count(*) FILTER (WHERE g.status_text <> 'Open')::int AS fixed,
              count(*) FILTER (WHERE g.kind = 'ERROR')::int AS errors,
              count(*) FILTER (WHERE g.kind = 'CHECK')::int AS checks,
              count(*) FILTER (WHERE g.kind = 'CHECK_BROKEN')::int AS broken
         FROM (${bound.sql}) AS g`,
      bound.params,
    );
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

  // ── one row, Mark fixed ──────────────────────────────────────────────────────────────

  async get(id: string): Promise<BugLogRowDto> {
    await this.assertRight('view', 'open the Bug Log');
    return toRowDto(await this.loadVisibleRow(id));
  }

  async close(id: string, dto: BugLogCloseDto): Promise<BugLogRowDto> {
    await this.assertRight('edit', 'mark Bug Log rows fixed');
    this.assertCaptureOn('Mark fixed');
    const row = await this.loadVisibleRow(id);
    if (row.bl_kind !== 'ERROR') {
      throwBugCloseNotError(id, row.bl_kind);
    }
    if (row.bl_closed_on === null) {
      const now = new Date();
      const note = dto.note?.trim();
      await this.prisma.bugLog.updateMany({
        where: { blId: row.bl_id, blClosedOn: null },
        data: {
          blClosedOn: now,
          blClosedBy: this.requestContext.getUserId(),
          blCloseNote: note ? cut(note, BUG_COL.closeNote) : null,
          blModifiedOn: now,
        },
      });
    }
    return toRowDto(await this.loadVisibleRow(id));
  }

  private async loadVisibleRow(id: string): Promise<BugLogDbRow> {
    const companyId = this.workCompanyOrRefuse();
    const [row] = await this.prisma.$queryRaw<BugLogDbRow[]>`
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
      throwBugNotFound('id', `Bug Log row ${id}`);
    }
    return row;
  }

  // ── runs ─────────────────────────────────────────────────────────────────────────────

  async startRun(): Promise<BugCheckRunDto> {
    await this.assertRight('create', 'run the bug checks');
    this.assertCaptureOn('Run checks now');
    const run = await this.runner.start('MANUAL', this.requestContext.getUserId());
    return this.getRun(run.bcrId, false);
  }

  async lastRun(): Promise<BugCheckLastRunDto> {
    await this.assertRight('view', 'open the Bug Log');
    const [row] = await this.runRows(null);
    const run = row ? await this.answeredRun(row) : null;
    const next = this.scheduler.nextNightly();
    const role = bugCaptureRoleOf(this.config);
    return {
      run,
      running: run?.status === 'RUNNING',
      scheduled: this.scheduler.enabled,
      nextRunOn: next ? next.toISOString() : null,
      nextRunOnText: istText(next),
      serverRole: role,
      captureOn: role === 'SITE',
    };
  }

  async getRun(id: string, checkRight = true): Promise<BugCheckRunDto> {
    if (checkRight) {
      await this.assertRight('view', 'open the Bug Log');
    }
    const [row] = await this.runRows(id);
    if (!row) {
      throwBugNotFound('id', `Check run ${id}`);
    }
    return this.answeredRun(row);
  }

  /**
   * Review F6: a RUNNING run whose server stopped (no server holds its alive lock, or no progress for
   * 3 minutes) is answered FAILED "Server stopped", ended at its last progress. The row itself is
   * marked by the next start or the next boot.
   */
  private async answeredRun(row: BugRunDbRow): Promise<BugCheckRunDto> {
    if (row.bcr_status !== 'RUNNING') {
      return toRunDto(row);
    }
    const pulse = await this.runner.pulseOf({ bcrId: row.bcr_id, bcrStartedOn: row.bcr_started_on });
    return pulse.alive
      ? toRunDto(row)
      : toRunDto({ ...row, bcr_status: 'FAILED', bcr_ended_on: pulse.heartbeat, bcr_error: BUG_RUN_STOPPED_TEXT });
  }

  /** Owner 13-12 (review F1): Run checks now / Mark fixed only where SERVER_ROLE=SITE is written. */
  private assertCaptureOn(action: string): void {
    const role = bugCaptureRoleOf(this.config);
    if (role !== 'SITE') {
      throwBugLiveReadOnly(action, role);
    }
  }

  /** One run by id, or the newest when id is null. */
  private runRows(id: string | null): Promise<BugRunDbRow[]> {
    return this.prisma.$queryRaw<BugRunDbRow[]>`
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

  // ── rights and scope ─────────────────────────────────────────────────────────────────

  /** 403 BUG_RIGHT_<RIGHT> without the menu-311 right (no SUPER ADMIN bypass). */
  private async assertRight(right: MenuRight, action: string): Promise<void> {
    await assertMenuRight(this.prisma, {
      userId: this.requestContext.getUserId(),
      menuId: BUG_LOG_MENU_ID,
      right,
      codePrefix: BUG_RIGHT_PREFIX,
      action,
    });
  }

  /** The login's working company, else 403 AUTH_COMPANY_NOT_ALLOWED. */
  private workCompanyOrRefuse(): string {
    const work = this.requestContext.getCompanyId();
    if (!work) {
      throwForbidden('No company', [
        {
          field: 'companyId',
          code: AuthErrorCode.COMPANY_NOT_ALLOWED,
          message: 'This login works in no company (no home company, and none picked at login)',
        },
      ]);
    }
    return work;
  }

  /** companyId = the working company; branchId (when sent) a live branch of it. */
  private async assertScope(companyId: string, branchId: string | undefined): Promise<void> {
    const work = this.workCompanyOrRefuse();
    if (work.toLowerCase() !== companyId.toLowerCase()) {
      throwForbidden('Another company', [
        {
          field: 'companyId',
          code: AuthErrorCode.COMPANY_NOT_ALLOWED,
          message: `Company ${companyId} is not the company this login works in (${work})`,
        },
      ]);
    }
    if (branchId && !(await isLiveBranchOf(this.prisma, companyId, branchId))) {
      throwForbidden("Another company's branch", [
        {
          field: 'branchId',
          code: AuthErrorCode.BRANCH_NOT_ALLOWED,
          message: `Branch ${branchId} is not a live branch of company ${companyId}`,
        },
      ]);
    }
  }
}

/** Grid 235's tokens: every one sent, '' = all (P1 grid contract). */
export function grid235Params(q: BugLogListQueryDto): Record<string, string> {
  return {
    icompany_id: q.companyId.toLowerCase(),
    ibranch_id: (q.branchId ?? '').toLowerCase(),
    ifrom_date: q.fromDate ?? '',
    ito_date: q.toDate ?? '',
    ikind: q.kind ?? '',
    istatus: q.status ?? '',
    // grid 235 matches it with ILIKE '%' || isearch || '%': % and _ are literal text here, not wildcards.
    isearch: escapeLike(q.search ?? ''),
  };
}

export function toRowDto(row: BugLogDbRow): BugLogRowDto {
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
    firstSeenOnText: istText(row.bl_first_seen_on)!,
    lastSeenOn: row.bl_last_seen_on.toISOString(),
    lastSeenOnText: istText(row.bl_last_seen_on)!,
    closedOn: row.bl_closed_on ? row.bl_closed_on.toISOString() : null,
    closedOnText: istText(row.bl_closed_on),
    closedBy: row.bl_closed_by,
    closedByName: row.closed_by_name,
    closeNote: row.bl_close_note,
  };
}

export function toRunDto(row: BugRunDbRow): BugCheckRunDto {
  return {
    runId: row.bcr_id,
    trigger: row.bcr_trigger,
    status: row.bcr_status,
    userId: row.bcr_user_id,
    userName: row.user_name,
    since: row.bcr_since ? row.bcr_since.toISOString() : null,
    startedOn: row.bcr_started_on.toISOString(),
    startedOnText: istText(row.bcr_started_on)!,
    endedOn: row.bcr_ended_on ? row.bcr_ended_on.toISOString() : null,
    endedOnText: istText(row.bcr_ended_on),
    durationMs: row.bcr_ended_on ? row.bcr_ended_on.getTime() - row.bcr_started_on.getTime() : null,
    rulesTotal: row.bcr_rules_total,
    rulesDone: row.bcr_rules_done,
    rulesBroken: row.bcr_rules_broken,
    hitsNew: row.bcr_hits_new,
    hitsClosed: row.bcr_hits_closed,
    error: row.bcr_error,
  };
}
