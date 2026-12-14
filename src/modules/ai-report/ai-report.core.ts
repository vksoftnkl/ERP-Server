import { Injectable, Logger } from '@nestjs/common';
import { Prisma, type AiAskLog } from '@prisma/client';
import { isLiveBranchOf } from 'src/common/master-import/import-scope';
import {
  assertMenuRight,
  loadRights,
  type MenuRight,
  type MenuRights,
  NO_RIGHTS,
} from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { throwForbidden } from 'src/common/utils/module-shared.utils';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AuthErrorCode } from '../auth/types/auth-error-codes';
import { AppSettingValueService } from '../settings/appSettings/app-setting-value.service';
import type { AiColumnType, AskAnswerColumn } from './ai-answer.schema';
import { AiAskRegistry } from './ai-ask.registry';
import {
  AiQueryRunner,
  buildColumns,
  istDateTime,
  sumTotals,
  type AiCell,
  type AiRunResult,
  type AiRunScope,
} from './ai-query.runner';
import {
  AI_ASK_STALE_MS,
  AI_REPORT_MENU_ID,
  AI_RIGHT_PREFIX,
  AI_SYNC_QUERY_TIMEOUT_CAP_MS,
} from './ai-report.constants';
import { AIR_ERR, AiReportError, isAiReportError } from './ai-report.errors';
import { istDay, readAiSettings, type AiSettings, type AiUsageToday } from './ai-settings';
import { AiSqlAccess } from './ai-sql-access';
import { AI_CATALOGUE_VERSION } from './catalogue/catalogue';

/** The caps beside today's counts (Status, the 202 of ask, every Answer). */
export interface AiUsage {
  companyToday: number;
  companyCap: number;
  userToday: number;
  userCap: number;
}

export interface AiChart {
  type: 'hbar' | 'bar' | 'line';
  labelField: string;
  valueField: string;
}

export type AiAnswerSource = 'AI' | 'RERUN' | 'SAVED';
export type AiOutcome = 'ANSWER' | 'CANNOT_ANSWER' | 'NEED_DETAIL';

/** The Answer (plan §4.2): ask/get DONE, ask/rerun, report/run. */
export interface AiAnswer {
  askId: string;
  reportId: string | null;
  source: AiAnswerSource;
  outcome: AiOutcome;
  title: string;
  counts: string;
  reply: string;
  sql: string | null;
  columns: AskAnswerColumn[];
  rows: Array<Record<string, AiCell>>;
  rowCount: number;
  truncated: boolean;
  rowCap: number;
  totals: Record<string, string>;
  chart: AiChart | null;
  timing: { aiMs: number; dbMs: number; totalMs: number };
  askedOn: string;
  followUpOf: string | null;
  retried: boolean;
  servedBy: string | null;
  usage: AiUsage;
}

/** Who and where: the login, its working company and the branch the screen sent. */
export interface AiCaller {
  userId: string;
  companyId: string;
  branchId: string | null;
  deviceId: string | null;
}

/** The branches a question may cover (setting ai.branch_scope) and the names the AI is told. */
export interface AiBranchScopeInfo {
  branchIds: string[];
  branchNames: string[];
  loginBranchName: string | null;
}

const NUMBER_TYPES: ReadonlySet<AiColumnType> = new Set(['money', 'qty', 'count', 'percent']);
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The chart the screen may draw: both fields in the result, the value a number column. */
export function sanitizeChart(chart: unknown, columns: readonly AskAnswerColumn[]): AiChart | null {
  if (!chart || typeof chart !== 'object') return null;
  const c = chart as { type?: unknown; labelField?: unknown; valueField?: unknown };
  if (c.type !== 'hbar' && c.type !== 'bar' && c.type !== 'line') return null;
  if (typeof c.labelField !== 'string' || typeof c.valueField !== 'string') return null;
  const label = columns.find((col) => col.field === c.labelField);
  const value = columns.find((col) => col.field === c.valueField);
  if (!label || !value || !NUMBER_TYPES.has(value.type)) return null;
  return { type: c.type, labelField: c.labelField, valueField: c.valueField };
}

/** The stored columns (jsonb) read back; anything malformed is dropped (buildColumns re-types from the result). */
export function storedColumns(json: Prisma.JsonValue | null): AskAnswerColumn[] {
  if (!Array.isArray(json)) return [];
  const out: AskAnswerColumn[] = [];
  for (const c of json) {
    if (!c || typeof c !== 'object' || Array.isArray(c)) continue;
    const o = c as Record<string, unknown>;
    if (typeof o.field !== 'string') continue;
    out.push({
      field: o.field,
      header: typeof o.header === 'string' ? o.header : o.field,
      type: (typeof o.type === 'string' ? o.type : 'text') as AskAnswerColumn['type'],
      align: (o.align === 'right' || o.align === 'center'
        ? o.align
        : 'left') as AskAnswerColumn['align'],
      total: o.total === 'sum' ? 'sum' : 'none',
    });
  }
  return out;
}

/** Question normalised as the plan says: trimmed, every run of white space one space. */
export function normalizeQuestion(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * The shared pieces of the Ask NexERP routes: rights (menu 315, no SUPER ADMIN bypass), scope,
 * settings, today's usage, the branch scope, the stored-SQL run (re-run, saved run, a poll whose
 * rows are gone) and the Answer shape.
 */
@Injectable()
export class AiReportCore {
  private readonly logger = new Logger('AskNexERP');

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly appSettings: AppSettingValueService,
    private readonly runner: AiQueryRunner,
    private readonly registry: AiAskRegistry,
    private readonly access: AiSqlAccess,
  ) {}

  // ── rights and scope ─────────────────────────────────────────────────────────

  /** Every right in `required`, in order (the first missing one answers 403 AIR_RIGHT_<RIGHT>). */
  async rights(required: readonly MenuRight[], action: string): Promise<MenuRights> {
    const userId = this.requestContext.getUserId();
    let rights: MenuRights = { ...NO_RIGHTS };
    for (const right of required) {
      rights = await assertMenuRight(this.prisma, {
        userId,
        menuId: AI_REPORT_MENU_ID,
        right,
        codePrefix: AI_RIGHT_PREFIX,
        action,
      });
    }
    if (required.length === 0 && userId)
      rights = await loadRights(this.prisma, userId, AI_REPORT_MENU_ID);
    return rights;
  }

  /** companyId = the login's working company; branchId (when sent) a live branch of it. */
  async caller(companyId: string, branchId: string | undefined): Promise<AiCaller> {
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
    const userId = this.requestContext.getUserId();
    if (!userId) {
      // Unreachable behind the rights check (no user = no rights); kept for the type.
      throw new AiReportError(AIR_ERR.ASK_NOT_FOUND, 'No login user');
    }
    return {
      userId,
      companyId: companyId.toLowerCase(),
      branchId: branchId ? branchId.toLowerCase() : null,
      deviceId: this.requestContext.getDeviceId(),
    };
  }

  // ── settings and usage ───────────────────────────────────────────────────────

  async settings(c: AiCaller): Promise<AiSettings> {
    const effective = await this.appSettings.resolveEffective({
      companyId: c.companyId,
      branchId: c.branchId,
      deviceId: c.deviceId && UUID_RE.test(c.deviceId) ? c.deviceId : null,
      userId: c.userId,
    });
    const byKey = new Map(effective.map((item) => [item.asdKey, item.value]));
    return readAiSettings((key) => byKey.get(key) ?? null);
  }

  /** Today's (IST) rows that called the AI: the company's, the user's, the company's cost. */
  async usageToday(
    c: Pick<AiCaller, 'companyId' | 'userId'>,
    client: Prisma.TransactionClient = this.prisma,
    day = istDay(),
  ): Promise<AiUsageToday> {
    const [row] = await client.$queryRaw<
      { company_today: number; user_today: number; cost_today: string; running_today: number }[]
    >`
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
      costTodayUsd: new Prisma.Decimal(row?.cost_today ?? '0'),
      runningToday: row?.running_today ?? 0,
    };
  }

  usageOf(s: AiSettings, u: AiUsageToday): AiUsage {
    return {
      companyToday: u.companyToday,
      companyCap: s.dailyQuestionsCompany,
      userToday: u.userToday,
      userCap: s.dailyQuestionsUser,
    };
  }

  async usage(c: AiCaller, s: AiSettings): Promise<AiUsage> {
    return this.usageOf(s, await this.usageToday(c));
  }

  // ── stale asks ───────────────────────────────────────────────────────────────

  /**
   * RUNNING rows over 3 minutes old that this process is not working on (a restart, a crash):
   * closed as FAILED AIR_AI_BUSY (§4.3 step 2). `where` narrows to a company, a user or one ask.
   */
  async closeStale(where: Prisma.AiAskLogWhereInput): Promise<number> {
    const before = new Date(Date.now() - AI_ASK_STALE_MS);
    const stale = await this.prisma.aiAskLog.findMany({
      where: { ...where, ailState: 'RUNNING', ailAskedOn: { lt: before } },
      select: { ailId: true },
      take: 200,
    });
    const ids = stale.map((r) => r.ailId).filter((id) => !this.registry.holds(id));
    if (ids.length === 0) return 0;
    const res = await this.prisma.aiAskLog.updateMany({
      where: { ailId: { in: ids }, ailState: 'RUNNING' },
      data: {
        ailState: 'FAILED',
        ailErrorCode: AIR_ERR.AI_BUSY,
        ailErrorDetail:
          'Left RUNNING for over 3 minutes with no process working on it (server restart?)',
        ailDoneOn: new Date(),
      },
    });
    return res.count;
  }

  // ── branch scope and the financial year ──────────────────────────────────────

  /**
   * ai.branch_scope = LOGIN_BRANCH (finding 3, 13-12): the branch the LOGIN works in, never one the
   * request names. That is RequestContextService.getWorkBranchId(): the counter's branch the token
   * carries, else the X-Branch-Id NexERP sends with every request (its main window's pick) — read
   * and checked by AccessTokenGuard only for a token with no home company. A branchId in the body
   * must be that branch; a login with no such branch (a home company and no counter) has none.
   * Else 403 AUTH_BRANCH_NOT_ALLOWED. Ask, follow-up, rerun, saved run and a poll's re-run all
   * come through branchScope.
   */
  async loginBranch(c: AiCaller): Promise<string> {
    const work = this.requestContext.getWorkBranchId()?.toLowerCase() ?? null;
    const refuse = (message: string): never =>
      throwForbidden('Not the login branch', [
        { field: 'branchId', code: AuthErrorCode.BRANCH_NOT_ALLOWED, message },
      ]);
    if (!work) {
      return refuse(
        'Ask NexERP covers only the login branch here (ai.branch_scope LOGIN_BRANCH), and this login works in no branch the server knows (no counter, no picked branch)',
      );
    }
    if (c.branchId && c.branchId !== work) {
      return refuse(
        `Ask NexERP covers only the login branch here (ai.branch_scope LOGIN_BRANCH): branch ${c.branchId} is not this login's branch`,
      );
    }
    if (!c.branchId && !(await isLiveBranchOf(this.prisma, c.companyId, work))) {
      return refuse(`The login branch ${work} is not a live branch of company ${c.companyId}`);
    }
    return work;
  }

  async branchScope(c: AiCaller, s: AiSettings): Promise<AiBranchScopeInfo> {
    const rows = await this.prisma.$queryRaw<{ id: string; name: string }[]>`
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
      // A live but inactive login branch: its name still tells the AI where the user sits.
      const [b] = await this.prisma.$queryRaw<{ name: string }[]>`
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

  async financialYear(companyId: string, todayIso: string): Promise<string | null> {
    const [row] = await this.prisma.$queryRaw<{ name: string }[]>`
      SELECT fy_year_name AS name
        FROM public.fiscal_years
       WHERE comp_id = ${companyId}::uuid
         AND is_deleted = false
         AND ${todayIso}::date BETWEEN fy_begin_date AND fy_end_date
       ORDER BY fy_begin_date DESC
       LIMIT 1`;
    return row?.name ?? null;
  }

  runScope(c: AiCaller, b: AiBranchScopeInfo, todayIso = istDay()): AiRunScope {
    return { companyId: c.companyId, branchIds: b.branchIds, todayIso };
  }

  // ── the stored-SQL run ───────────────────────────────────────────────────────

  /**
   * Runs SQL that was checked and run before (a re-run, a saved report, a poll whose rows are
   * gone), with no AI. It answers inside the request, so its time limit is at most 12 s (the house
   * TimeoutInterceptor cuts at 15 s). At most AI_COMPANY_SQL_RUNS_MAX of one company at once
   * (finding 5: else 503 AIR_AI_BUSY). SQL saved by a server with another catalogue that no longer
   * passes the guard, or no longer runs, answers 422 AIR_REPORT_NEEDS_UPDATE — the guard's or
   * PostgreSQL's reason stays in params.reason (the log row and the server log), never in the
   * answer (finding 9).
   */
  async runStored(
    sql: string,
    catalogueVersion: string,
    scope: AiRunScope,
    s: AiSettings,
  ): Promise<AiRunResult> {
    try {
      return await this.access.withCompanySlot(scope.companyId, () =>
        this.runner.run(sql, scope, {
          timeoutMs: Math.min(s.queryTimeoutMs, AI_SYNC_QUERY_TIMEOUT_CAP_MS),
          rowCap: s.rowCap,
        }),
      );
    } catch (e) {
      if (
        isAiReportError(e) &&
        catalogueVersion !== AI_CATALOGUE_VERSION &&
        (e.code === AIR_ERR.QUERY_REFUSED || e.code === AIR_ERR.QUERY_FAILED)
      ) {
        const reason =
          `saved with catalogue ${catalogueVersion}, this server has ${AI_CATALOGUE_VERSION}: ` +
          [e.message, e.params?.reason].filter(Boolean).join(' — ');
        this.logger.warn(`Ask NexERP stored SQL needs an update: ${reason.slice(0, 500)}`);
        throw new AiReportError(
          AIR_ERR.REPORT_NEEDS_UPDATE,
          'This report uses a report view this server does not have yet.',
          { cause: e, params: { reason: reason.slice(0, 2000) } },
        );
      }
      throw e;
    }
  }

  // ── the Answer ───────────────────────────────────────────────────────────────

  /** The Answer from a DONE log row and (for an ANSWER) its rows. */
  answerOf(
    row: AiAskLog,
    run: AiRunResult | null,
    s: AiSettings,
    usage: AiUsage,
    opts: { source: AiAnswerSource; reportId?: string | null; dbMs?: number; totalMs?: number },
  ): AiAnswer {
    const outcome = (row.ailOutcome ?? 'ANSWER') as AiOutcome;
    const columns = run ? buildColumns(storedColumns(row.ailColumns), run.fields) : [];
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
      totals: run ? sumTotals(columns, rows) : {},
      // Eval 14-12 (c1): no rows, no chart. The stored chart stays, so a re-run or a saved
      // report that has rows on another day draws it again.
      chart: outcome === 'ANSWER' && rows.length > 0 ? sanitizeChart(row.ailChart, columns) : null,
      timing: {
        aiMs: opts.source === 'AI' ? (row.ailAiMs ?? 0) : 0,
        dbMs,
        totalMs: opts.totalMs ?? row.ailTotalMs ?? dbMs,
      },
      askedOn: istDateTime(row.ailAskedOn),
      followUpOf: row.ailFollowupOf ?? null,
      retried: row.ailRetried,
      servedBy: opts.source === 'AI' ? (row.ailModel ?? null) : null,
      usage,
    };
  }
}
