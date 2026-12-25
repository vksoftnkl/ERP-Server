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
var AiAskService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.AiAskService = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const client_1 = require("@prisma/client");
const server_error_sink_1 = require("../../common/bug-capture/server-error-sink");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const ai_ask_registry_1 = require("./ai-ask.registry");
const ai_claude_client_1 = require("./ai-claude.client");
const ai_fake_client_1 = require("./ai-fake.client");
const ai_prompt_1 = require("./ai-prompt");
const ai_ollama_client_1 = require("./ai-ollama.client");
const ai_query_runner_1 = require("./ai-query.runner");
const ai_report_constants_1 = require("./ai-report.constants");
const ai_report_core_1 = require("./ai-report.core");
const ai_report_errors_1 = require("./ai-report.errors");
const ai_query_runner_2 = require("./ai-query.runner");
const ai_settings_1 = require("./ai-settings");
const ai_sql_access_1 = require("./ai-sql-access");
const catalogue_1 = require("./catalogue/catalogue");
class Spend {
    inputTokens = 0;
    outputTokens = 0;
    cacheReadTokens = 0;
    cacheWriteTokens = 0;
    costUsd = new client_1.Prisma.Decimal(0);
    aiMs = 0;
    fallbackUsed = false;
    servedBy = null;
    stopReason = null;
    add(cost, servedBy, aiMs, stopReason) {
        this.inputTokens += cost.inputTokens;
        this.outputTokens += cost.outputTokens;
        this.cacheReadTokens += cost.cacheReadTokens;
        this.cacheWriteTokens += cost.cacheWriteTokens;
        this.costUsd = this.costUsd.plus(cost.costUsd);
        this.aiMs += aiMs;
        this.fallbackUsed ||= cost.fallbackUsed;
        this.servedBy = servedBy;
        if (stopReason !== undefined)
            this.stopReason = stopReason.slice(0, 40);
    }
    addResult(r) {
        this.add(r.cost, r.servedBy, r.aiMs, r.stopReason);
    }
    data() {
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
const RETRY_CODES = new Set([
    ai_report_errors_1.AIR_ERR.QUERY_REFUSED,
    ai_report_errors_1.AIR_ERR.QUERY_FAILED,
    ai_report_errors_1.AIR_ERR.QUERY_TOO_SLOW,
]);
function cut(text, max) {
    return text.length <= max ? text : text.slice(0, max);
}
let AiAskService = AiAskService_1 = class AiAskService {
    prisma;
    config;
    core;
    registry;
    runner;
    claude;
    fake;
    access;
    ollama;
    logger = new common_1.Logger(AiAskService_1.name);
    constructor(prisma, config, core, registry, runner, claude, fake, access, ollama) {
        this.prisma = prisma;
        this.config = config;
        this.core = core;
        this.registry = registry;
        this.runner = runner;
        this.claude = claude;
        this.fake = fake;
        this.access = access;
        this.ollama = ollama;
    }
    get engine() {
        return this.config.get('ai.engine') === 'OLLAMA' ? this.ollama : this.claude;
    }
    aiBudgetMs = ai_report_constants_1.AI_ASK_AI_BUDGET_MS;
    async status(q) {
        const rights = await this.core.rights(['view'], 'open Ask NexERP');
        const c = await this.core.caller(q.companyId, q.branchId);
        const s = await this.core.settings(c);
        await this.core.closeStale({ ailCompanyId: c.companyId });
        const u = await this.core.usageToday(c);
        const fakeOnly = !this.engine.isConfigured() && this.fakeAllowed();
        const site = this.access.siteOnly() === null;
        let state = 'READY';
        let reasonCode = null;
        const limit = (0, ai_settings_1.limitReached)(s, u);
        if (!site) {
            state = 'NOT_SET_UP';
            reasonCode = ai_report_errors_1.AIR_ERR.NOT_SET_UP;
        }
        else if (!s.askEnabled) {
            state = 'OFF';
            reasonCode = ai_report_errors_1.AIR_ERR.OFF;
        }
        else if (!this.engine.isConfigured() && !fakeOnly) {
            state = 'NOT_SET_UP';
            reasonCode = ai_report_errors_1.AIR_ERR.NOT_SET_UP;
        }
        else if (!(await this.access.state()).ready) {
            state = 'NOT_SET_UP';
            reasonCode = ai_report_errors_1.AIR_ERR.NOT_SET_UP;
        }
        else if (this.registry.isMarkedOffline()) {
            state = 'OFFLINE';
            reasonCode = ai_report_errors_1.AIR_ERR.OFFLINE;
        }
        else if (!fakeOnly) {
            const probe = await this.registry.probe(() => this.probe());
            if (probe === ai_report_errors_1.AIR_ERR.OFFLINE) {
                state = 'OFFLINE';
                reasonCode = ai_report_errors_1.AIR_ERR.OFFLINE;
            }
            else if (probe === ai_report_errors_1.AIR_ERR.KEY_INVALID) {
                state = 'NOT_SET_UP';
                reasonCode = ai_report_errors_1.AIR_ERR.KEY_INVALID;
            }
            else if (probe === ai_report_errors_1.AIR_ERR.NOT_SET_UP) {
                state = 'NOT_SET_UP';
                reasonCode = ai_report_errors_1.AIR_ERR.NOT_SET_UP;
            }
        }
        if (state === 'READY' && limit) {
            state = 'LIMIT';
            reasonCode = ai_report_errors_1.AIR_ERR.DAILY_LIMIT;
        }
        return {
            state,
            reasonCode,
            model: fakeOnly ? ai_report_constants_1.AI_FAKE_MODEL : this.engine.model,
            effort: s.effort,
            catalogueVersion: catalogue_1.AI_CATALOGUE_VERSION,
            companyToday: u.companyToday,
            companyCap: s.dailyQuestionsCompany,
            userToday: u.userToday,
            userCap: s.dailyQuestionsUser,
            costTodayUsd: u.costTodayUsd.toFixed(6),
            costCapUsd: s.dailyCostLimitUsd.toFixed(2),
            canAsk: rights.create && state === 'READY',
            canSave: rights.create && site,
            canRename: rights.edit && site,
            canDelete: rights.delete && site,
            canExport: rights.export,
            showQuery: s.showQuery,
            tryQuestions: [...ai_report_constants_1.AI_TRY_QUESTIONS],
            checkedOn: (0, ai_query_runner_1.istDateTime)(new Date()),
        };
    }
    async probe() {
        try {
            await this.engine.probe(this.engine.model);
            return null;
        }
        catch (e) {
            const code = (0, ai_report_errors_1.isAiReportError)(e) ? e.code : ai_report_errors_1.AIR_ERR.AI_BUSY;
            this.logger.warn(`Ask NexERP probe: ${code}`);
            if ((0, ai_report_errors_1.isAiReportError)(e) && e.bugReport) {
                (0, server_error_sink_1.reportServerError)({
                    exception: new Error(e.bugReport),
                    request: { method: 'GET', originalUrl: '/api/v1/ai-report/status', body: {} },
                    statusCode: e.httpStatus,
                    code: e.code,
                });
            }
            return code;
        }
    }
    async ask(dto) {
        await this.core.rights(['view', 'create'], 'ask Ask NexERP a question');
        const c = await this.core.caller(dto.companyId, dto.branchId);
        this.access.assertSite();
        const s = await this.core.settings(c);
        if (!s.askEnabled) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.OFF, 'Ask NexERP is switched off for this company (ai.ask_enabled).');
        }
        const question = (0, ai_report_core_1.normalizeQuestion)(dto.question ?? '');
        if (question === '') {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.QUESTION_EMPTY, 'The question is empty.', {
                field: 'question',
            });
        }
        if (question.length > ai_report_constants_1.AI_QUESTION_MAX_CHARS) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.QUESTION_TOO_LONG, `The question has ${question.length} characters (at most ${ai_report_constants_1.AI_QUESTION_MAX_CHARS}).`, { field: 'question' });
        }
        const useFake = (0, ai_fake_client_1.useFakeFor)(question, process.env.NODE_ENV, this.fakeAllowed());
        const client = useFake ? this.fake : this.engine;
        if (!client.isConfigured()) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.NOT_SET_UP, 'This server has no AI key (ANTHROPIC_API_KEY).', {
                extra: { setup: 'AI_KEY' },
            });
        }
        await this.access.assertReady();
        const followUps = dto.followUpOf ? await this.thread(c, dto.followUpOf) : [];
        await this.core.closeStale({ ailUserId: c.userId });
        const todayIso = (0, ai_settings_1.istDay)();
        const model = useFake ? ai_report_constants_1.AI_FAKE_MODEL : this.engine.model;
        const branches = await this.core.branchScope(c, s);
        const turn = (0, ai_prompt_1.buildVolatileTurn)({
            todayIso,
            financialYear: await this.core.financialYear(c.companyId, todayIso),
            branchNames: branches.branchNames,
            loginBranchName: branches.loginBranchName,
            followUps,
            question,
        });
        const row = await this.prisma.$transaction(async (tx) => {
            await tx.$executeRaw `SELECT pg_advisory_xact_lock(hashtextextended(${'ai-ask:' + c.companyId}, 0))`;
            const running = await tx.aiAskLog.findFirst({
                where: { ailUserId: c.userId, ailState: 'RUNNING' },
                select: { ailId: true },
            });
            if (running) {
                throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.ASK_RUNNING, `Ask ${running.ailId} is still running.`, {
                    data: { askId: running.ailId },
                });
            }
            const u = await this.core.usageToday(c, tx, todayIso);
            const scope = (0, ai_settings_1.limitReached)(s, u);
            if (scope) {
                throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.DAILY_LIMIT, `Today's ${scope.toLowerCase()} limit is reached.`, {
                    extra: { scope },
                });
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
                    ailCatalogueVersion: catalogue_1.AI_CATALOGUE_VERSION,
                    ailAiCalled: true,
                    ailModel: cut(model, 60),
                    ailEffort: s.effort,
                    ailDay: new Date(`${todayIso}T00:00:00Z`),
                },
            });
        });
        const job = {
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
    async thread(c, followUpOf) {
        const steps = [];
        let id = followUpOf.toLowerCase();
        const seen = new Set();
        while (id && steps.length < ai_report_constants_1.AI_FOLLOW_UP_STEPS && !seen.has(id)) {
            seen.add(id);
            const row = await this.prisma.aiAskLog.findFirst({
                where: { ailId: id, ailCompanyId: c.companyId, ailUserId: c.userId, ailState: 'DONE' },
            });
            if (!row) {
                if (steps.length === 0) {
                    throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.FOLLOWUP_NOT_FOUND, `Ask ${followUpOf} is not one of this login's answers.`, {
                        field: 'followUpOf',
                    });
                }
                break;
            }
            steps.unshift({ question: await this.questionOf(row), sql: row.ailSql ?? '' });
            id = row.ailFollowupOf;
        }
        return steps;
    }
    async questionOf(row) {
        if (row.ailKind !== 'SAVED_RUN' || !row.ailSavedReportId)
            return row.ailQuestion;
        const r = await this.prisma.aiSavedReport.findUnique({
            where: { asrId: row.ailSavedReportId },
            select: { asrQuestion: true },
        });
        return r?.asrQuestion ?? row.ailQuestion;
    }
    fakeAllowed() {
        return (this.config.get('ai.allowFake') === true && process.env.NODE_ENV !== 'production');
    }
    async work(job) {
        const spend = new Spend();
        let retried = false;
        let sql = null;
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
            let answer = first.answer;
            let run = null;
            if (answer.kind === 'ANSWER') {
                sql = answer.sql;
                try {
                    run = await this.run(job, answer.sql);
                }
                catch (e) {
                    if (job.client.kind === 'OLLAMA')
                        throw e;
                    if (!(0, ai_report_errors_1.isAiReportError)(e) || !RETRY_CODES.has(e.code) || job.signal.aborted)
                        throw e;
                    retried = true;
                    const second = await job.client.ask({
                        question: job.question,
                        turn: (0, ai_prompt_1.buildRetryTurn)(job.turn, answer.sql, this.retryReason(e, job.settings)),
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
                    if (answer.kind === 'ANSWER')
                        run = await this.run(job, answer.sql);
                }
            }
            if (job.signal.aborted)
                throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.STOPPED, 'Stopped by the user.');
            await this.finishDone(job, answer, run, spend, retried);
        }
        catch (e) {
            await this.finishFailed(job, this.overBudget(job, budget, e), spend, retried, sql);
        }
        finally {
            this.registry.finish(job.askId);
        }
    }
    overBudget(job, budget, e) {
        if (job.signal.aborted || !budget.aborted)
            return e;
        if (!(0, ai_report_errors_1.isAiReportError)(e) || e.code !== ai_report_errors_1.AIR_ERR.STOPPED)
            return e;
        return new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.OFFLINE, `The AI service did not answer within ${Math.round(this.aiBudgetMs / 1000)} s (one ask's limit).`, { cause: e, spend: e.spend });
    }
    run(job, sql) {
        return this.runner.run(sql, job.scope, {
            timeoutMs: job.settings.queryTimeoutMs,
            rowCap: job.settings.rowCap,
        });
    }
    retryReason(e, s) {
        const reason = e.params?.reason ?? e.message;
        if (e.code === ai_report_errors_1.AIR_ERR.QUERY_TOO_SLOW) {
            return (`the query ran past the ${s.queryTimeoutMs / 1000} s limit (${reason}); make it cheaper: ` +
                'fewer joins, a shorter period, group before joining');
        }
        return reason;
    }
    async finishDone(job, answer, run, spend, retried) {
        const columns = run ? (0, ai_query_runner_2.buildColumns)(answer.columns, run.fields) : [];
        const chart = run ? (0, ai_report_core_1.sanitizeChart)(answer.chart, columns) : null;
        if (run)
            this.registry.keep(job.askId, run);
        const data = {
            ...spend.data(),
            ailState: 'DONE',
            ailOutcome: answer.kind,
            ailTitle: cut(answer.title, 200),
            ailCountsText: cut(answer.counts, 500),
            ailReply: answer.kind === 'ANSWER' ? null : answer.reply,
            ailSql: answer.kind === 'ANSWER' ? answer.sql : null,
            ailColumns: answer.kind === 'ANSWER' ? columns : client_1.Prisma.DbNull,
            ailChart: chart ? chart : client_1.Prisma.DbNull,
            ailRowCount: run ? run.rowCount : null,
            ailTruncated: run?.truncated ?? false,
            ailRetried: retried,
            ailDbMs: run?.dbMs ?? null,
            ailTotalMs: Date.now() - job.startedAt,
            ailDoneOn: new Date(),
        };
        await this.writeEnd(job, data, spend);
    }
    async finishFailed(job, e, spend, retried, sql) {
        const err = (0, ai_report_errors_1.isAiReportError)(e)
            ? e
            : new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.AI_BUSY, e instanceof Error ? e.message : String(e), {
                cause: e,
            });
        if (!(0, ai_report_errors_1.isAiReportError)(e)) {
            this.logger.error(`Ask ${job.askId} failed unexpectedly`, e instanceof Error ? e.stack : String(e));
            this.reportBug(job, e);
        }
        else if (err.bugReport) {
            this.reportBug(job, new Error(err.bugReport), err.code, err.httpStatus);
        }
        if (err.spend)
            spend.add(err.spend.cost, err.spend.servedBy, err.spend.aiMs);
        if (err.code === ai_report_errors_1.AIR_ERR.OFFLINE)
            this.registry.markOffline();
        if (err.code === ai_report_errors_1.AIR_ERR.STOPPED || job.signal.aborted) {
            await this.writeSpend(job, spend);
            return;
        }
        const detail = [err.message, err.params?.reason].filter(Boolean).join(' — ');
        this.logger.warn(`Ask ${job.askId} failed: ${err.code}`);
        await this.writeEnd(job, {
            ...spend.data(),
            ailState: 'FAILED',
            ailErrorCode: err.code,
            ailErrorDetail: cut(detail, 4000),
            ailSql: sql,
            ailRetried: retried,
            ailTotalMs: Date.now() - job.startedAt,
            ailDoneOn: new Date(),
        }, spend);
    }
    reportBug(job, e, code = 'INTERNAL_ERROR', statusCode = 500) {
        const scope = { company_id: job.caller.companyId, branch_id: job.caller.branchId };
        (0, server_error_sink_1.reportServerError)({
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
    async writeEnd(job, data, spend) {
        try {
            const res = await this.prisma.aiAskLog.updateMany({
                where: { ailId: job.askId, ailState: 'RUNNING' },
                data,
            });
            if (res.count === 0)
                await this.writeSpend(job, spend);
        }
        catch (e) {
            this.logger.error(`Ask ${job.askId}: the log row was not updated`, e instanceof Error ? e.stack : String(e));
            this.reportBug(job, e);
        }
    }
    async writeSpend(job, spend) {
        const askId = job.askId;
        try {
            await this.prisma.aiAskLog.updateMany({ where: { ailId: askId }, data: spend.data() });
        }
        catch (e) {
            this.reportBug(job, e);
            this.logger.error(`Ask ${askId}: the spend was not written`, e instanceof Error ? e.stack : String(e));
        }
    }
    async get(q) {
        await this.core.rights(['view'], 'open Ask NexERP');
        const c = await this.core.caller(q.companyId, q.branchId);
        const askId = q.askId.toLowerCase();
        let row = await this.ownAsk(c, askId, ['ASK', 'FOLLOW_UP']);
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
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.STOPPED, `Ask ${row.ailId} was stopped.`, {
                data: { askId: row.ailId },
            });
        }
        if (row.ailState === 'FAILED') {
            const code = (0, ai_report_errors_1.isAirCode)(row.ailErrorCode) ? row.ailErrorCode : ai_report_errors_1.AIR_ERR.AI_BUSY;
            throw new ai_report_errors_1.AiReportError(code, `Ask ${row.ailId} failed (${code}).`, {
                data: { askId: row.ailId },
            });
        }
        const s = await this.core.settings(c);
        let run = null;
        if (row.ailOutcome === 'ANSWER' && row.ailSql) {
            run = this.registry.kept(row.ailId);
            if (!run) {
                const rowCaller = { ...c, branchId: row.ailBranchId ?? c.branchId };
                const branches = await this.core.branchScope(rowCaller, s);
                run = await this.core.runStored(row.ailSql, row.ailCatalogueVersion, this.core.runScope(rowCaller, branches), s);
            }
        }
        const answer = this.core.answerOf(row, run, s, await this.core.usage(c, s), { source: 'AI' });
        return { askId: row.ailId, state: 'DONE', answer };
    }
    async ownAsk(c, askId, kinds) {
        const row = await this.prisma.aiAskLog.findFirst({
            where: {
                ailId: askId.toLowerCase(),
                ailCompanyId: c.companyId,
                ailUserId: c.userId,
                ...(kinds ? { ailKind: { in: [...kinds] } } : {}),
            },
        });
        if (!row) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.ASK_NOT_FOUND, `Ask ${askId} is not one of this login's questions.`, {
                field: 'askId',
            });
        }
        return row;
    }
    async stop(dto) {
        await this.core.rights(['view', 'create'], 'stop an Ask NexERP question');
        const c = await this.core.caller(dto.companyId, dto.branchId);
        const row = await this.ownAsk(c, dto.askId, ['ASK', 'FOLLOW_UP']);
        if (row.ailState !== 'RUNNING')
            return { askId: row.ailId, state: row.ailState };
        const res = await this.prisma.aiAskLog.updateMany({
            where: { ailId: row.ailId, ailState: 'RUNNING' },
            data: {
                ailState: 'STOPPED',
                ailErrorCode: ai_report_errors_1.AIR_ERR.STOPPED,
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
    async rerun(dto) {
        await this.core.rights(['view'], 'run an Ask NexERP answer again');
        const c = await this.core.caller(dto.companyId, dto.branchId);
        await this.access.assertReady();
        const src = await this.ownAsk(c, dto.askId);
        if (src.ailState !== 'DONE' || src.ailOutcome !== 'ANSWER' || !src.ailSql) {
            throw new ai_report_errors_1.AiReportError(ai_report_errors_1.AIR_ERR.NOT_AN_ANSWER, `Ask ${src.ailId} has no answer with rows to run again.`, {
                field: 'askId',
            });
        }
        const s = await this.core.settings(c);
        const started = Date.now();
        const todayIso = (0, ai_settings_1.istDay)();
        const branches = await this.core.branchScope(c, s);
        const base = {
            ailCompanyId: c.companyId,
            ailBranchId: c.branchId,
            ailUserId: c.userId,
            ailDeviceId: c.deviceId ? cut(c.deviceId, 250) : null,
            ailKind: 'RERUN',
            ailFollowupOf: src.ailFollowupOf,
            ailSavedReportId: src.ailSavedReportId,
            ailQuestion: src.ailQuestion,
            ailTitle: src.ailTitle,
            ailCountsText: src.ailCountsText,
            ailSql: src.ailSql,
            ailColumns: (src.ailColumns ?? []),
            ailChart: src.ailChart === null ? client_1.Prisma.DbNull : src.ailChart,
            ailCatalogueVersion: src.ailCatalogueVersion,
            ailAiCalled: false,
            ailDay: new Date(`${todayIso}T00:00:00Z`),
        };
        let run;
        try {
            run = await this.core.runStored(src.ailSql, src.ailCatalogueVersion, this.core.runScope(c, branches, todayIso), s);
        }
        catch (e) {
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
        return this.core.answerOf(row, run, s, await this.core.usage(c, s), { source: 'RERUN' });
    }
    async logFailedRun(base, e, started) {
        if (!(0, ai_report_errors_1.isAiReportError)(e))
            return;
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
        }
        catch (logErr) {
            this.logger.error('A failed run was not logged', logErr instanceof Error ? logErr.stack : String(logErr));
        }
    }
};
exports.AiAskService = AiAskService;
exports.AiAskService = AiAskService = AiAskService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        config_1.ConfigService,
        ai_report_core_1.AiReportCore,
        ai_ask_registry_1.AiAskRegistry,
        ai_query_runner_1.AiQueryRunner,
        ai_claude_client_1.AiClaudeClient,
        ai_fake_client_1.AiFakeClient,
        ai_sql_access_1.AiSqlAccess,
        ai_ollama_client_1.AiOllamaClient])
], AiAskService);
//# sourceMappingURL=ai-ask.service.js.map