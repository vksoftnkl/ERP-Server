import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma, type AiAskLog } from '@prisma/client';
import { reportServerError } from 'src/common/bug-capture/server-error-sink';
import { PrismaService } from 'src/database/prisma/prisma.service';
import type { AskAnswer } from './ai-answer.schema';
import { AiAskRegistry } from './ai-ask.registry';
import { AiClaudeClient } from './ai-claude.client';
import type { AiAskResult, AiClient } from './ai-client.types';
import type { AiCost } from './ai-cost';
import { AiFakeClient, useFakeFor } from './ai-fake.client';
import { buildRetryTurn, buildVolatileTurn, type FollowUpStep } from './ai-prompt';
import { AiOllamaClient } from './ai-ollama.client';
import { AiQueryRunner, istDateTime, type AiRunResult, type AiRunScope } from './ai-query.runner';
import {
  AI_ASK_AI_BUDGET_MS,
  AI_FAKE_MODEL,
  AI_FOLLOW_UP_STEPS,
  AI_QUESTION_MAX_CHARS,
  AI_TRY_QUESTIONS,
} from './ai-report.constants';
import {
  AiReportCore,
  normalizeQuestion,
  sanitizeChart,
  type AiAnswer,
  type AiCaller,
  type AiUsage,
} from './ai-report.core';
import {
  AIR_ERR,
  AiReportError,
  isAirCode,
  isAiReportError,
  type AirCode,
} from './ai-report.errors';
import { buildColumns } from './ai-query.runner';
import { istDay, limitReached, type AiSettings } from './ai-settings';
import { AiSqlAccess } from './ai-sql-access';
import { AI_CATALOGUE_VERSION } from './catalogue/catalogue';
import type { AiAskDto, AiAskGetQueryDto, AiAskIdDto, AiStatusQueryDto } from './dto/ai-report.dto';

export type AiStatusState = 'READY' | 'OFF' | 'NOT_SET_UP' | 'OFFLINE' | 'LIMIT';

/** Status (plan §4.2). */
export interface AiStatus {
  state: AiStatusState;
  reasonCode: string | null;
  model: string;
  effort: string;
  catalogueVersion: string;
  companyToday: number;
  companyCap: number;
  userToday: number;
  userCap: number;
  costTodayUsd: string;
  costCapUsd: string;
  canAsk: boolean;
  canSave: boolean;
  canRename: boolean;
  canDelete: boolean;
  canExport: boolean;
  showQuery: boolean;
  tryQuestions: string[];
  checkedOn: string;
}

export type AiAskPoll =
  | { askId: string; state: 'RUNNING'; elapsedMs: number }
  | { askId: string; state: 'DONE'; answer: AiAnswer };

/** One ask's work, captured when the request is answered (the request context is gone by then). */
interface AskJob {
  askId: string;
  caller: AiCaller;
  question: string;
  followUps: FollowUpStep[];
  client: AiClient;
  model: string;
  settings: AiSettings;
  scope: AiRunScope;
  turn: string;
  branchNames: readonly string[];
  timeoutMs: number;
  startedAt: number;
  /** Stop (the user's): aborted only by POST ask/stop or a shutdown. */
  signal: AbortSignal;
}

/** Tokens and cost of every AI call of one ask, added up (a retry is two calls). */
class Spend {
  inputTokens = 0;
  outputTokens = 0;
  cacheReadTokens = 0;
  cacheWriteTokens = 0;
  costUsd = new Prisma.Decimal(0);
  aiMs = 0;
  fallbackUsed = false;
  servedBy: string | null = null;
  stopReason: string | null = null;

  add(cost: AiCost, servedBy: string, aiMs: number, stopReason?: string): void {
    this.inputTokens += cost.inputTokens;
    this.outputTokens += cost.outputTokens;
    this.cacheReadTokens += cost.cacheReadTokens;
    this.cacheWriteTokens += cost.cacheWriteTokens;
    this.costUsd = this.costUsd.plus(cost.costUsd);
    this.aiMs += aiMs;
    this.fallbackUsed ||= cost.fallbackUsed;
    this.servedBy = servedBy;
    if (stopReason !== undefined) this.stopReason = stopReason.slice(0, 40);
  }

  addResult(r: AiAskResult): void {
    this.add(r.cost, r.servedBy, r.aiMs, r.stopReason);
  }

  data(): Prisma.AiAskLogUpdateManyMutationInput {
    return {
      ailInputTokens: this.inputTokens,
      ailOutputTokens: this.outputTokens,
      ailCacheReadTokens: this.cacheReadTokens,
      ailCacheWriteTokens: this.cacheWriteTokens,
      ailCostUsd: this.costUsd,
      ailAiMs: this.aiMs,
      ailFallbackUsed: this.fallbackUsed,
      ...(this.servedBy ? { ailModel: this.servedBy.slice(0, 60) } : {}),
      ...(this.stopReason ? { ailStopReason: this.stopReason } : {}),
    };
  }
}

const RETRY_CODES: ReadonlySet<AirCode> = new Set<AirCode>([
  AIR_ERR.QUERY_REFUSED,
  AIR_ERR.QUERY_FAILED,
  AIR_ERR.QUERY_TOO_SLOW,
]);

function cut(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max);
}

/**
 * Ask NexERP — the ask itself (plan §4.3): status, ask (202 + background work), poll, stop and
 * re-run. The AI is called only by `ask`; everything else runs stored SQL or reads the log.
 */
@Injectable()
export class AiAskService {
  private readonly logger = new Logger(AiAskService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly core: AiReportCore,
    private readonly registry: AiAskRegistry,
    private readonly runner: AiQueryRunner,
    private readonly claude: AiClaudeClient,
    private readonly fake: AiFakeClient,
    private readonly access: AiSqlAccess,
    private readonly ollama: AiOllamaClient,
  ) {}

  /** The AI this server asks (AI_ENGINE in .env): Claude, or a local Ollama. */
  private get engine(): AiClaudeClient | AiOllamaClient {
    return this.config.get<string>('ai.engine') === 'OLLAMA' ? this.ollama : this.claude;
  }

  /** One ask's AI wall-clock (finding 11); a spec shortens it. */
  protected aiBudgetMs = AI_ASK_AI_BUDGET_MS;

  // ── status ───────────────────────────────────────────────────────────────────

  async status(q: AiStatusQueryDto): Promise<AiStatus> {
    const rights = await this.core.rights(['view'], 'open Ask NexERP');
    const c = await this.core.caller(q.companyId, q.branchId);
    const s = await this.core.settings(c);
    await this.core.closeStale({ ailCompanyId: c.companyId });
    const u = await this.core.usageToday(c);

    const fakeOnly = !this.engine.isConfigured() && this.fakeAllowed();
    // Owner D2: a shop server only (SERVER_ROLE=SITE). D1: AI SQL needs its own safe DB login.
    const site = this.access.siteOnly() === null;
    let state: AiStatusState = 'READY';
    let reasonCode: string | null = null;
    const limit = limitReached(s, u);
    if (!site) {
      state = 'NOT_SET_UP';
      reasonCode = AIR_ERR.NOT_SET_UP;
    } else if (!s.askEnabled) {
      state = 'OFF';
      reasonCode = AIR_ERR.OFF;
    } else if (!this.engine.isConfigured() && !fakeOnly) {
      state = 'NOT_SET_UP';
      reasonCode = AIR_ERR.NOT_SET_UP;
    } else if (!(await this.access.state()).ready) {
      state = 'NOT_SET_UP';
      reasonCode = AIR_ERR.NOT_SET_UP;
    } else if (this.registry.isMarkedOffline()) {
      state = 'OFFLINE';
      reasonCode = AIR_ERR.OFFLINE;
    } else if (!fakeOnly) {
      // GET /v1/models/{AI_MODEL} (models.retrieve): no tokens, no cost; cached 60 s.
      const probe = await this.registry.probe(() => this.probe());
      if (probe === AIR_ERR.OFFLINE) {
        state = 'OFFLINE';
        reasonCode = AIR_ERR.OFFLINE;
      } else if (probe === AIR_ERR.KEY_INVALID) {
        state = 'NOT_SET_UP';
        reasonCode = AIR_ERR.KEY_INVALID;
      } else if (probe === AIR_ERR.NOT_SET_UP) {
        // finding 4: the service refused our probe (a wrong AI_MODEL is a 404).
        state = 'NOT_SET_UP';
        reasonCode = AIR_ERR.NOT_SET_UP;
      }
    }
    if (state === 'READY' && limit) {
      state = 'LIMIT';
      reasonCode = AIR_ERR.DAILY_LIMIT;
    }
    return {
      state,
      reasonCode,
      model: fakeOnly ? AI_FAKE_MODEL : this.engine.model,
      effort: s.effort,
      catalogueVersion: AI_CATALOGUE_VERSION,
      companyToday: u.companyToday,
      companyCap: s.dailyQuestionsCompany,
      userToday: u.userToday,
      userCap: s.dailyQuestionsUser,
      costTodayUsd: u.costTodayUsd.toFixed(6),
      costCapUsd: s.dailyCostLimitUsd.toFixed(2),
      canAsk: rights.create && state === 'READY',
      // Save works even when asking is blocked (owner 13-12) — but only on a shop server (D2).
      canSave: rights.create && site,
      canRename: rights.edit && site,
      canDelete: rights.delete && site,
      canExport: rights.export,
      showQuery: s.showQuery,
      tryQuestions: [...AI_TRY_QUESTIONS],
      checkedOn: istDateTime(new Date()),
    };
  }

  /** null = reachable; the AIR_ code the probe failed with otherwise. */
  private async probe(): Promise<AirCode | null> {
    try {
      await this.engine.probe(this.engine.model);
      return null;
    } catch (e) {
      const code = isAiReportError(e) ? e.code : AIR_ERR.AI_BUSY;
      this.logger.warn(`Ask NexERP probe: ${code}`);
      if (isAiReportError(e) && e.bugReport) {
        // Our fault (finding 4): to the Bug Log, as a failure of GET ai-report/status.
        reportServerError({
          exception: new Error(e.bugReport),
          request: { method: 'GET', originalUrl: '/api/v1/ai-report/status', body: {} },
          statusCode: e.httpStatus,
          code: e.code,
        });
      }
      return code;
    }
  }

  // ── ask ──────────────────────────────────────────────────────────────────────

  async ask(dto: AiAskDto): Promise<{ askId: string; state: 'RUNNING'; usage: AiUsage }> {
    await this.core.rights(['view', 'create'], 'ask Ask NexERP a question');
    const c = await this.core.caller(dto.companyId, dto.branchId);
    this.access.assertSite();
    const s = await this.core.settings(c);
    if (!s.askEnabled) {
      throw new AiReportError(
        AIR_ERR.OFF,
        'Ask NexERP is switched off for this company (ai.ask_enabled).',
      );
    }
    const question = normalizeQuestion(dto.question ?? '');
    if (question === '') {
      throw new AiReportError(AIR_ERR.QUESTION_EMPTY, 'The question is empty.', {
        field: 'question',
      });
    }
    if (question.length > AI_QUESTION_MAX_CHARS) {
      throw new AiReportError(
        AIR_ERR.QUESTION_TOO_LONG,
        `The question has ${question.length} characters (at most ${AI_QUESTION_MAX_CHARS}).`,
        { field: 'question' },
      );
    }
    const useFake = useFakeFor(question, process.env.NODE_ENV, this.fakeAllowed());
    const client: AiClient = useFake ? this.fake : this.engine;
    if (!client.isConfigured()) {
      throw new AiReportError(
        AIR_ERR.NOT_SET_UP,
        'This server has no AI key (ANTHROPIC_API_KEY).',
        {
          extra: { setup: 'AI_KEY' },
        },
      );
    }
    // Owner D1: the answer's SQL could not run here — refuse before the AI is paid for.
    await this.access.assertReady();
    const followUps = dto.followUpOf ? await this.thread(c, dto.followUpOf) : [];

    await this.core.closeStale({ ailUserId: c.userId });
    const todayIso = istDay();
    const model = useFake ? AI_FAKE_MODEL : this.engine.model;
    // Everything the work needs is read before the row goes in: nothing after it may fail.
    const branches = await this.core.branchScope(c, s);
    const turn = buildVolatileTurn({
      todayIso,
      financialYear: await this.core.financialYear(c.companyId, todayIso),
      branchNames: branches.branchNames,
      loginBranchName: branches.loginBranchName,
      followUps,
      question,
    });
    const row = await this.prisma.$transaction(async (tx) => {
      // One ask at a time per company while the caps are counted and the row goes in.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${'ai-ask:' + c.companyId}, 0))`;
      // Stale rows were closed above, so any RUNNING row left is live (young, or held here).
      const running = await tx.aiAskLog.findFirst({
        where: { ailUserId: c.userId, ailState: 'RUNNING' },
        select: { ailId: true },
      });
      if (running) {
        throw new AiReportError(AIR_ERR.ASK_RUNNING, `Ask ${running.ailId} is still running.`, {
          data: { askId: running.ailId },
        });
      }
      const u = await this.core.usageToday(c, tx, todayIso);
      const scope = limitReached(s, u);
      if (scope) {
        throw new AiReportError(
          AIR_ERR.DAILY_LIMIT,
          `Today's ${scope.toLowerCase()} limit is reached.`,
          {
            extra: { scope },
          },
        );
      }
      return tx.aiAskLog.create({
        data: {
          ailCompanyId: c.companyId,
          ailBranchId: c.branchId,
          ailUserId: c.userId,
          ailDeviceId: c.deviceId ? cut(c.deviceId, 250) : null,
          ailKind: dto.followUpOf ? 'FOLLOW_UP' : 'ASK',
          ailFollowupOf: dto.followUpOf ? dto.followUpOf.toLowerCase() : null,
          ailQuestion: question,
          ailState: 'RUNNING',
          ailCatalogueVersion: AI_CATALOGUE_VERSION,
          ailAiCalled: true,
          ailModel: cut(model, 60),
          ailEffort: s.effort,
          ailDay: new Date(`${todayIso}T00:00:00Z`),
        },
      });
    });

    const job: AskJob = {
      askId: row.ailId,
      caller: c,
      question,
      followUps,
      client,
      model,
      settings: s,
      scope: this.core.runScope(c, branches, todayIso),
      turn,
      branchNames: branches.branchNames,
      timeoutMs: this.engine.timeoutMs,
      startedAt: Date.now(),
      signal: this.registry.start(row.ailId),
    };
    void this.work(job);
    return { askId: row.ailId, state: 'RUNNING', usage: await this.core.usage(c, s) };
  }

  /** The earlier steps of a follow-up (own, DONE asks), oldest first, at most 3. */
  private async thread(c: AiCaller, followUpOf: string): Promise<FollowUpStep[]> {
    const steps: FollowUpStep[] = [];
    let id: string | null = followUpOf.toLowerCase();
    const seen = new Set<string>();
    while (id && steps.length < AI_FOLLOW_UP_STEPS && !seen.has(id)) {
      seen.add(id);
      const row: AiAskLog | null = await this.prisma.aiAskLog.findFirst({
        where: { ailId: id, ailCompanyId: c.companyId, ailUserId: c.userId, ailState: 'DONE' },
      });
      if (!row) {
        if (steps.length === 0) {
          throw new AiReportError(
            AIR_ERR.FOLLOWUP_NOT_FOUND,
            `Ask ${followUpOf} is not one of this login's answers.`,
            {
              field: 'followUpOf',
            },
          );
        }
        break;
      }
      steps.unshift({ question: await this.questionOf(row), sql: row.ailSql ?? '' });
      id = row.ailFollowupOf;
    }
    return steps;
  }

  /** A SAVED_RUN row holds the report's name; the thread wants the report's question. */
  private async questionOf(row: AiAskLog): Promise<string> {
    if (row.ailKind !== 'SAVED_RUN' || !row.ailSavedReportId) return row.ailQuestion;
    const r = await this.prisma.aiSavedReport.findUnique({
      where: { asrId: row.ailSavedReportId },
      select: { asrQuestion: true },
    });
    return r?.asrQuestion ?? row.ailQuestion;
  }

  private fakeAllowed(): boolean {
    return (
      this.config.get<boolean>('ai.allowFake') === true && process.env.NODE_ENV !== 'production'
    );
  }

  // ── the background work (§4.3 steps 3–7) ─────────────────────────────────────

  private async work(job: AskJob): Promise<void> {
    const spend = new Spend();
    let retried = false;
    let sql: string | null = null;
    // Finding 11: every AI call of this ask ends within AI_ASK_AI_BUDGET_MS (a dead network would
    // otherwise take the SDK's timeout x retries x two calls). Stop still aborts at once.
    const budget = AbortSignal.timeout(this.aiBudgetMs);
    const aiSignal = AbortSignal.any([job.signal, budget]);
    try {
      const first = await job.client.ask({
        question: job.question,
        turn: job.turn,
        todayIso: job.scope.todayIso,
        branchNames: job.branchNames,
        attempt: 1,
        followUps: job.followUps,
        model: job.model,
        effort: job.settings.effort,
        timeoutMs: job.timeoutMs,
        signal: aiSignal,
      });
      spend.addResult(first);
      let answer: AskAnswer = first.answer;
      let run: AiRunResult | null = null;
      if (answer.kind === 'ANSWER') {
        sql = answer.sql;
        try {
          run = await this.run(job, answer.sql);
        } catch (e) {
          // A ready-made query would only come back the same.
          if (job.client.kind === 'OLLAMA') throw e;
          if (!isAiReportError(e) || !RETRY_CODES.has(e.code) || job.signal.aborted) throw e;
          retried = true;
          const second = await job.client.ask({
            question: job.question,
            turn: buildRetryTurn(job.turn, answer.sql, this.retryReason(e, job.settings)),
            todayIso: job.scope.todayIso,
            branchNames: job.branchNames,
            attempt: 2,
            followUps: job.followUps,
            model: job.model,
            effort: job.settings.effort,
            timeoutMs: job.timeoutMs,
            signal: aiSignal,
          });
          spend.addResult(second);
          answer = second.answer;
          sql = answer.kind === 'ANSWER' ? answer.sql : null;
          if (answer.kind === 'ANSWER') run = await this.run(job, answer.sql);
        }
      }
      if (job.signal.aborted) throw new AiReportError(AIR_ERR.STOPPED, 'Stopped by the user.');
      await this.finishDone(job, answer, run, spend, retried);
    } catch (e) {
      await this.finishFailed(job, this.overBudget(job, budget, e), spend, retried, sql);
    } finally {
      this.registry.finish(job.askId);
    }
  }

  /** An abort by the budget, not by Stop, is the AI service not answering in time: AIR_OFFLINE. */
  private overBudget(job: AskJob, budget: AbortSignal, e: unknown): unknown {
    if (job.signal.aborted || !budget.aborted) return e;
    if (!isAiReportError(e) || e.code !== AIR_ERR.STOPPED) return e;
    return new AiReportError(
      AIR_ERR.OFFLINE,
      `The AI service did not answer within ${Math.round(this.aiBudgetMs / 1000)} s (one ask's limit).`,
      { cause: e, spend: e.spend },
    );
  }

  private run(job: AskJob, sql: string): Promise<AiRunResult> {
    return this.runner.run(sql, job.scope, {
      timeoutMs: job.settings.queryTimeoutMs,
      rowCap: job.settings.rowCap,
    });
  }

  private retryReason(e: AiReportError, s: AiSettings): string {
    const reason = e.params?.reason ?? e.message;
    if (e.code === AIR_ERR.QUERY_TOO_SLOW) {
      return (
        `the query ran past the ${s.queryTimeoutMs / 1000} s limit (${reason}); make it cheaper: ` +
        'fewer joins, a shorter period, group before joining'
      );
    }
    return reason;
  }

  private async finishDone(
    job: AskJob,
    answer: AskAnswer,
    run: AiRunResult | null,
    spend: Spend,
    retried: boolean,
  ): Promise<void> {
    const columns = run ? buildColumns(answer.columns, run.fields) : [];
    const chart = run ? sanitizeChart(answer.chart, columns) : null;
    if (run) this.registry.keep(job.askId, run);
    const data: Prisma.AiAskLogUpdateManyMutationInput = {
      ...spend.data(),
      ailState: 'DONE',
      ailOutcome: answer.kind,
      ailTitle: cut(answer.title, 200),
      ailCountsText: cut(answer.counts, 500),
      ailReply: answer.kind === 'ANSWER' ? null : answer.reply,
      ailSql: answer.kind === 'ANSWER' ? answer.sql : null,
      ailColumns:
        answer.kind === 'ANSWER' ? (columns as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
      ailChart: chart ? (chart as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
      ailRowCount: run ? run.rowCount : null,
      ailTruncated: run?.truncated ?? false,
      ailRetried: retried,
      ailDbMs: run?.dbMs ?? null,
      ailTotalMs: Date.now() - job.startedAt,
      ailDoneOn: new Date(),
    };
    await this.writeEnd(job, data, spend);
  }

  private async finishFailed(
    job: AskJob,
    e: unknown,
    spend: Spend,
    retried: boolean,
    sql: string | null,
  ): Promise<void> {
    const err = isAiReportError(e)
      ? e
      : new AiReportError(AIR_ERR.AI_BUSY, e instanceof Error ? e.message : String(e), {
          cause: e,
        });
    if (!isAiReportError(e)) {
      this.logger.error(
        `Ask ${job.askId} failed unexpectedly`,
        e instanceof Error ? e.stack : String(e),
      );
      // The user reads AIR_AI_BUSY, but this is a bug of ours: it goes to the Bug Log.
      this.reportBug(job, e);
    } else if (err.bugReport) {
      // Finding 4: the AI service refused OUR request. The user reads AIR_NOT_SET_UP (an outside
      // code, so the filter files nothing); the fault is ours, so it is filed here, once per ask.
      this.reportBug(job, new Error(err.bugReport), err.code, err.httpStatus);
    }
    if (err.spend) spend.add(err.spend.cost, err.spend.servedBy, err.spend.aiMs);
    if (err.code === AIR_ERR.OFFLINE) this.registry.markOffline();
    if (err.code === AIR_ERR.STOPPED || job.signal.aborted) {
      // The stop route wrote STOPPED; only what the calls cost is added (a shutdown leaves it RUNNING).
      await this.writeSpend(job, spend);
      return;
    }
    const detail = [err.message, err.params?.reason].filter(Boolean).join(' — ');
    this.logger.warn(`Ask ${job.askId} failed: ${err.code}`);
    await this.writeEnd(
      job,
      {
        ...spend.data(),
        ailState: 'FAILED',
        ailErrorCode: err.code,
        ailErrorDetail: cut(detail, 4000),
        ailSql: sql,
        ailRetried: retried,
        ailTotalMs: Date.now() - job.startedAt,
        ailDoneOn: new Date(),
      },
      spend,
    );
  }

  /**
   * A real bug in the background work (not an AIR_ refusal: those are in the ask log) reaches the
   * Bug Log as a 500 of POST ai-report/ask — the request that started it has been answered (202).
   */
  private reportBug(job: AskJob, e: unknown, code = 'INTERNAL_ERROR', statusCode = 500): void {
    const scope = { company_id: job.caller.companyId, branch_id: job.caller.branchId };
    reportServerError({
      exception: e,
      request: {
        method: 'POST',
        originalUrl: '/api/v1/ai-report/ask',
        body: { askId: job.askId },
        user: { sub: job.caller.userId, device_id: job.caller.deviceId, ...scope },
        contextScope: scope,
      },
      statusCode,
      code,
    });
  }

  /** The end of a RUNNING row; a row stopped meanwhile keeps STOPPED and only gets the spend. */
  private async writeEnd(
    job: AskJob,
    data: Prisma.AiAskLogUpdateManyMutationInput,
    spend: Spend,
  ): Promise<void> {
    try {
      const res = await this.prisma.aiAskLog.updateMany({
        where: { ailId: job.askId, ailState: 'RUNNING' },
        data,
      });
      if (res.count === 0) await this.writeSpend(job, spend);
    } catch (e) {
      this.logger.error(
        `Ask ${job.askId}: the log row was not updated`,
        e instanceof Error ? e.stack : String(e),
      );
      this.reportBug(job, e);
    }
  }

  private async writeSpend(job: AskJob, spend: Spend): Promise<void> {
    const askId = job.askId;
    try {
      await this.prisma.aiAskLog.updateMany({ where: { ailId: askId }, data: spend.data() });
    } catch (e) {
      this.reportBug(job, e);
      this.logger.error(
        `Ask ${askId}: the spend was not written`,
        e instanceof Error ? e.stack : String(e),
      );
    }
  }

  // ── poll ─────────────────────────────────────────────────────────────────────

  async get(q: AiAskGetQueryDto): Promise<AiAskPoll> {
    await this.core.rights(['view'], 'open Ask NexERP');
    const c = await this.core.caller(q.companyId, q.branchId);
    const askId = q.askId.toLowerCase();
    let row = await this.ownAsk(c, askId, ['ASK', 'FOLLOW_UP']);
    // Finding 8: an ask is closed as stale only once it is known to be this login's own.
    if (row.ailState === 'RUNNING' && (await this.core.closeStale({ ailId: row.ailId })) > 0) {
      row = await this.ownAsk(c, askId, ['ASK', 'FOLLOW_UP']);
    }
    if (row.ailState === 'RUNNING') {
      return {
        askId: row.ailId,
        state: 'RUNNING',
        elapsedMs: Math.max(0, Date.now() - row.ailAskedOn.getTime()),
      };
    }
    if (row.ailState === 'STOPPED') {
      throw new AiReportError(AIR_ERR.STOPPED, `Ask ${row.ailId} was stopped.`, {
        data: { askId: row.ailId },
      });
    }
    if (row.ailState === 'FAILED') {
      const code = isAirCode(row.ailErrorCode) ? row.ailErrorCode : AIR_ERR.AI_BUSY;
      throw new AiReportError(code, `Ask ${row.ailId} failed (${code}).`, {
        data: { askId: row.ailId },
      });
    }
    const s = await this.core.settings(c);
    let run: AiRunResult | null = null;
    if (row.ailOutcome === 'ANSWER' && row.ailSql) {
      run = this.registry.kept(row.ailId);
      if (!run) {
        // The rows are gone (10 minutes, a restart): run the stored SQL again, no AI.
        const rowCaller: AiCaller = { ...c, branchId: row.ailBranchId ?? c.branchId };
        const branches = await this.core.branchScope(rowCaller, s);
        run = await this.core.runStored(
          row.ailSql,
          row.ailCatalogueVersion,
          this.core.runScope(rowCaller, branches),
          s,
        );
      }
    }
    const answer = this.core.answerOf(row, run, s, await this.core.usage(c, s), { source: 'AI' });
    return { askId: row.ailId, state: 'DONE', answer };
  }

  /** An ask of this login in this company, else 404 AIR_ASK_NOT_FOUND. */
  async ownAsk(c: AiCaller, askId: string, kinds?: readonly string[]): Promise<AiAskLog> {
    const row = await this.prisma.aiAskLog.findFirst({
      where: {
        ailId: askId.toLowerCase(),
        ailCompanyId: c.companyId,
        ailUserId: c.userId,
        ...(kinds ? { ailKind: { in: [...kinds] } } : {}),
      },
    });
    if (!row) {
      throw new AiReportError(
        AIR_ERR.ASK_NOT_FOUND,
        `Ask ${askId} is not one of this login's questions.`,
        {
          field: 'askId',
        },
      );
    }
    return row;
  }

  // ── stop ─────────────────────────────────────────────────────────────────────

  async stop(dto: AiAskIdDto): Promise<{ askId: string; state: string }> {
    await this.core.rights(['view', 'create'], 'stop an Ask NexERP question');
    const c = await this.core.caller(dto.companyId, dto.branchId);
    const row = await this.ownAsk(c, dto.askId, ['ASK', 'FOLLOW_UP']);
    if (row.ailState !== 'RUNNING') return { askId: row.ailId, state: row.ailState };
    const res = await this.prisma.aiAskLog.updateMany({
      where: { ailId: row.ailId, ailState: 'RUNNING' },
      data: {
        ailState: 'STOPPED',
        ailErrorCode: AIR_ERR.STOPPED,
        ailTotalMs: Math.max(0, Date.now() - row.ailAskedOn.getTime()),
        ailDoneOn: new Date(),
      },
    });
    this.registry.abort(row.ailId);
    if (res.count === 0) {
      const now = await this.prisma.aiAskLog.findUnique({
        where: { ailId: row.ailId },
        select: { ailState: true },
      });
      return { askId: row.ailId, state: now?.ailState ?? 'STOPPED' };
    }
    return { askId: row.ailId, state: 'STOPPED' };
  }

  // ── re-run (no AI) ───────────────────────────────────────────────────────────

  async rerun(dto: AiAskIdDto): Promise<AiAnswer> {
    await this.core.rights(['view'], 'run an Ask NexERP answer again');
    const c = await this.core.caller(dto.companyId, dto.branchId);
    await this.access.assertReady();
    const src = await this.ownAsk(c, dto.askId);
    if (src.ailState !== 'DONE' || src.ailOutcome !== 'ANSWER' || !src.ailSql) {
      throw new AiReportError(
        AIR_ERR.NOT_AN_ANSWER,
        `Ask ${src.ailId} has no answer with rows to run again.`,
        {
          field: 'askId',
        },
      );
    }
    const s = await this.core.settings(c);
    const started = Date.now();
    const todayIso = istDay();
    const branches = await this.core.branchScope(c, s);
    const base: Prisma.AiAskLogUncheckedCreateInput = {
      ailCompanyId: c.companyId,
      ailBranchId: c.branchId,
      ailUserId: c.userId,
      ailDeviceId: c.deviceId ? cut(c.deviceId, 250) : null,
      ailKind: 'RERUN',
      // Same place in the thread as the answer it re-runs, so a follow-up of it sees the same steps.
      ailFollowupOf: src.ailFollowupOf,
      ailSavedReportId: src.ailSavedReportId,
      ailQuestion: src.ailQuestion,
      ailTitle: src.ailTitle,
      ailCountsText: src.ailCountsText,
      ailSql: src.ailSql,
      ailColumns: (src.ailColumns ?? []) as Prisma.InputJsonValue,
      ailChart: src.ailChart === null ? Prisma.DbNull : (src.ailChart as Prisma.InputJsonValue),
      ailCatalogueVersion: src.ailCatalogueVersion,
      ailAiCalled: false,
      ailDay: new Date(`${todayIso}T00:00:00Z`),
    };
    let run: AiRunResult;
    try {
      run = await this.core.runStored(
        src.ailSql,
        src.ailCatalogueVersion,
        this.core.runScope(c, branches, todayIso),
        s,
      );
    } catch (e) {
      await this.logFailedRun(base, e, started);
      throw e;
    }
    const row = await this.prisma.aiAskLog.create({
      data: {
        ...base,
        ailState: 'DONE',
        ailOutcome: 'ANSWER',
        ailRowCount: run.rowCount,
        ailTruncated: run.truncated,
        ailDbMs: run.dbMs,
        ailTotalMs: Date.now() - started,
        ailDoneOn: new Date(),
      },
    });
    // Not kept for a poll (finding 6): the poll reads ASK / FOLLOW_UP asks only.
    return this.core.answerOf(row, run, s, await this.core.usage(c, s), { source: 'RERUN' });
  }

  /** A re-run or saved run that failed still leaves its log row (FAILED, the code, the reason). */
  async logFailedRun(
    base: Prisma.AiAskLogUncheckedCreateInput,
    e: unknown,
    started: number,
  ): Promise<void> {
    if (!isAiReportError(e)) return;
    try {
      await this.prisma.aiAskLog.create({
        data: {
          ...base,
          ailState: 'FAILED',
          ailErrorCode: e.code,
          ailErrorDetail: cut([e.message, e.params?.reason].filter(Boolean).join(' — '), 4000),
          ailTotalMs: Date.now() - started,
          ailDoneOn: new Date(),
        },
      });
    } catch (logErr) {
      this.logger.error(
        'A failed run was not logged',
        logErr instanceof Error ? logErr.stack : String(logErr),
      );
    }
  }
}
