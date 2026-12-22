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
exports.BugCheckRunner = void 0;
exports.pgRunLiveness = pgRunLiveness;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const client_1 = require("@prisma/client");
const pg_1 = require("pg");
const pg_service_1 = require("../../database/pg/pg.service");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const bug_error_recorder_1 = require("./bug-error.recorder");
const bug_log_constants_1 = require("./bug-log.constants");
const bug_log_errors_1 = require("./bug-log.errors");
const bug_log_utils_1 = require("./bug-log.utils");
let BugCheckRunner = class BugCheckRunner {
    prisma;
    pg;
    recorder;
    config;
    logger = new common_1.Logger('BugCheck');
    active = new Set();
    liveness;
    constructor(prisma, pg, recorder, config) {
        this.prisma = prisma;
        this.pg = pg;
        this.recorder = recorder;
        this.config = config;
        this.liveness = pgRunLiveness(this.config.get('database.url'), this.pg);
    }
    get source() {
        return this.recorder.source;
    }
    onApplicationBootstrap() {
        if (process.env.NODE_ENV === 'test' || !(0, bug_log_utils_1.bugCaptureOn)(this.config)) {
            return;
        }
        void this.failDeadRuns().catch((error) => this.logger.warn(`Could not look for stopped check runs: ${(0, bug_log_utils_1.errorText)(error)}`));
    }
    async failDeadRuns(now = new Date()) {
        const running = await this.prisma.bugCheckRun.count({ where: { bcrStatus: 'RUNNING' } });
        if (running === 0 || this.active.size > 0 || (await this.liveness.held())) {
            return 0;
        }
        const result = await this.prisma.bugCheckRun.updateMany({
            where: { bcrStatus: 'RUNNING' },
            data: { bcrStatus: 'FAILED', bcrEndedOn: now, bcrError: bug_log_constants_1.BUG_RUN_STOPPED_TEXT },
        });
        if (result.count > 0) {
            this.logger.warn(`${result.count} check run(s) left RUNNING by a stopped server marked FAILED`);
        }
        return result.count;
    }
    async pulseOf(run, now = new Date()) {
        const last = await this.prisma.bugCheck.findFirst({
            where: { bcLastRunOn: { gte: run.bcrStartedOn } },
            orderBy: { bcLastRunOn: 'desc' },
            select: { bcLastRunOn: true },
        });
        const heartbeat = last?.bcLastRunOn && last.bcLastRunOn.getTime() > run.bcrStartedOn.getTime()
            ? last.bcLastRunOn
            : run.bcrStartedOn;
        if (this.active.has(run.bcrId)) {
            return { alive: true, heartbeat };
        }
        const fresh = now.getTime() - heartbeat.getTime() <= bug_log_constants_1.BUG_RUN_STALE_MS;
        return { alive: fresh && (await this.liveness.held()), heartbeat };
    }
    skipTestData() {
        return process.env.NODE_ENV !== 'production';
    }
    async start(trigger, userId, options = {}) {
        const now = options.now ?? new Date();
        const since = (0, bug_log_utils_1.accYearStartIst)(now);
        const run = await this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(${bug_log_constants_1.BUG_RUN_LOCK_KEY}::bigint))::int AS n`;
            const running = await tx.bugCheckRun.findMany({
                where: { bcrStatus: 'RUNNING' },
                orderBy: { bcrStartedOn: 'desc' },
                select: { bcrId: true, bcrStartedOn: true },
            });
            for (const old of running) {
                if ((await this.pulseOf(old, now)).alive) {
                    (0, bug_log_errors_1.throwBugRunBusy)(old.bcrId, old.bcrStartedOn);
                }
            }
            if (running.length > 0) {
                await tx.bugCheckRun.updateMany({
                    where: { bcrId: { in: running.map((r) => r.bcrId) }, bcrStatus: 'RUNNING' },
                    data: { bcrStatus: 'FAILED', bcrEndedOn: now, bcrError: bug_log_constants_1.BUG_RUN_STOPPED_TEXT },
                });
            }
            const rulesTotal = await tx.bugCheck.count({ where: { bcActive: true } });
            return tx.bugCheckRun.create({
                data: {
                    bcrTrigger: trigger,
                    bcrUserId: userId,
                    bcrSince: since,
                    bcrStartedOn: now,
                    bcrStatus: 'RUNNING',
                    bcrRulesTotal: rulesTotal,
                },
            });
        });
        const work = this.execute(run.bcrId, since).catch((error) => {
            this.logger.error(`Check run ${run.bcrId} broke: ${(0, bug_log_utils_1.errorText)(error)}`);
        });
        if (options.background === false) {
            await work;
        }
        return run;
    }
    async execute(runId, since) {
        let done = 0;
        let broken = 0;
        let hitsNew = 0;
        let hitsClosed = 0;
        const windowYear = (0, bug_log_utils_1.accYearLabelOf)(since);
        this.active.add(runId);
        const release = await this.liveness.hold().catch((error) => {
            this.logger.warn(`Check run ${runId}: the alive lock was not taken (${(0, bug_log_utils_1.errorText)(error)})`);
            return null;
        });
        try {
            const rules = await this.prisma.bugCheck.findMany({
                where: { bcActive: true },
                orderBy: [{ bcSort: 'asc' }, { bcCode: 'asc' }],
                select: { bcCode: true, bcTitle: true, bcSeverity: true, bcSql: true },
            });
            await this.prisma.bugCheckRun.update({
                where: { bcrId: runId },
                data: { bcrRulesTotal: rules.length },
            });
            for (const rule of rules) {
                const outcome = await this.runRule(rule, since, windowYear);
                done += 1;
                broken += outcome.broken ? 1 : 0;
                hitsNew += outcome.inserted;
                hitsClosed += outcome.closed;
                await this.prisma.bugCheckRun.update({
                    where: { bcrId: runId },
                    data: {
                        bcrRulesDone: done,
                        bcrRulesBroken: broken,
                        bcrHitsNew: hitsNew,
                        bcrHitsClosed: hitsClosed,
                    },
                });
            }
            hitsClosed += await this.closeRowsOfGoneRules(rules.map((rule) => rule.bcCode));
            await this.prisma.bugCheckRun.update({
                where: { bcrId: runId },
                data: { bcrStatus: 'DONE', bcrEndedOn: new Date(), bcrHitsClosed: hitsClosed },
            });
            this.logger.log(`Check run ${runId}: ${done} rule(s), ${broken} broken, ${hitsNew} new, ${hitsClosed} closed`);
        }
        catch (error) {
            await this.prisma.bugCheckRun
                .update({
                where: { bcrId: runId },
                data: {
                    bcrStatus: 'FAILED',
                    bcrEndedOn: new Date(),
                    bcrError: (0, bug_log_utils_1.errorText)(error),
                    bcrRulesDone: done,
                    bcrRulesBroken: broken,
                    bcrHitsNew: hitsNew,
                    bcrHitsClosed: hitsClosed,
                },
            })
                .catch(() => undefined);
            throw error;
        }
        finally {
            this.active.delete(runId);
            if (release) {
                await release().catch(() => undefined);
            }
        }
    }
    async runRule(rule, since, windowYear = (0, bug_log_utils_1.accYearLabelOf)(since)) {
        const started = Date.now();
        let rows = null;
        let failure = null;
        try {
            const result = await this.pg.queryReadOnlyTx(rule.bcSql, [since, this.skipTestData()], bug_log_constants_1.BUG_RULE_TIMEOUT_MS);
            rows = result.rows;
        }
        catch (error) {
            failure = (0, bug_log_utils_1.errorText)(error);
        }
        const ms = Date.now() - started;
        const now = new Date();
        let outcome;
        try {
            if (rows !== null) {
                const hits = (0, bug_log_utils_1.checkHitsOf)(rule.bcCode, rows);
                const written = await this.writeHits(rule, (0, bug_log_utils_1.capHits)(rule.bcCode, rule.bcTitle, hits, bug_log_constants_1.BUG_RULE_MAX_HITS), now, windowYear);
                outcome = { hits: hits.length, ...written, broken: false };
            }
            else {
                await this.writeBroken(rule, failure ?? 'unknown error', now);
                outcome = { hits: 0, inserted: 0, closed: 0, broken: true };
                this.logger.warn(`Check ${rule.bcCode} could not run: ${failure}`);
            }
        }
        catch (error) {
            failure = `its rows could not be written: ${(0, bug_log_utils_1.errorText)(error)}`;
            this.logger.warn(`Check ${rule.bcCode}: ${failure}`);
            await this.writeBroken(rule, failure, now).catch((again) => this.logger.warn(`Check ${rule.bcCode}: its CHECK_BROKEN row could not be written either: ${(0, bug_log_utils_1.errorText)(again)}`));
            outcome = { hits: 0, inserted: 0, closed: 0, broken: true };
        }
        try {
            await this.prisma.bugCheck.update({
                where: { bcCode: rule.bcCode },
                data: {
                    bcLastRunOn: now,
                    bcLastHits: outcome.broken ? null : outcome.hits,
                    bcLastMs: ms,
                    bcLastError: outcome.broken ? (0, bug_log_utils_1.withoutNul)(failure) : null,
                },
            });
        }
        catch (error) {
            if (isRecordGone(error)) {
                this.logger.log(`Check ${rule.bcCode} was removed during the run`);
                return { ...outcome, gone: true };
            }
            this.logger.warn(`Check ${rule.bcCode}: bug_check could not be updated: ${(0, bug_log_utils_1.errorText)(error)}`);
        }
        return outcome;
    }
    async writeHits(rule, hits, now, windowYear) {
        return this.prisma.$transaction(async (tx) => {
            const open = await tx.bugLog.findMany({
                where: { blKind: 'CHECK', blCode: rule.bcCode, blClosedOn: null },
                orderBy: { blFirstSeenOn: 'asc' },
                select: {
                    blId: true,
                    blKey: true,
                    blMessage: true,
                    blSeverity: true,
                    blBranchId: true,
                    blUserId: true,
                    blDocAccYear: true,
                    blDocNo: true,
                },
            });
            const openByKey = new Map();
            const duplicates = [];
            for (const row of open) {
                if (openByKey.has(row.blKey)) {
                    duplicates.push(row.blId);
                }
                else {
                    openByKey.set(row.blKey, row);
                }
            }
            const matchedIds = [];
            const fresh = [];
            for (const hit of hits) {
                const row = openByKey.get(hit.key);
                if (!row) {
                    fresh.push(hit);
                    continue;
                }
                matchedIds.push(row.blId);
                if (row.blMessage !== hit.message ||
                    row.blSeverity !== rule.bcSeverity ||
                    row.blBranchId !== hit.branchId ||
                    row.blUserId !== hit.userId ||
                    row.blDocAccYear !== hit.docAccYear ||
                    row.blDocNo !== hit.docNo) {
                    await tx.bugLog.update({
                        where: { blId: row.blId },
                        data: {
                            blMessage: hit.message,
                            blSeverity: rule.bcSeverity,
                            blBranchId: hit.branchId,
                            blUserId: hit.userId,
                            blDocAccYear: hit.docAccYear,
                            blDocNo: hit.docNo,
                            blDetails: jsonOrNull(hit.detail),
                        },
                    });
                }
            }
            if (matchedIds.length > 0) {
                await tx.bugLog.updateMany({
                    where: { blId: { in: matchedIds } },
                    data: { blTimesSeen: { increment: 1 }, blLastSeenOn: now, blModifiedOn: now },
                });
            }
            if (fresh.length > 0) {
                await tx.bugLog.createMany({
                    data: fresh.map((hit) => ({
                        blSource: this.source,
                        blCompanyId: hit.companyId,
                        blBranchId: hit.branchId,
                        blKind: 'CHECK',
                        blSeverity: rule.bcSeverity,
                        blCode: (0, bug_log_utils_1.cut)(rule.bcCode, 60),
                        blKey: hit.key,
                        blMessage: hit.message,
                        blDocType: hit.docType,
                        blDocId: hit.docId,
                        blDocAccYear: hit.docAccYear,
                        blDocNo: hit.docNo,
                        blUserId: hit.userId,
                        blDetails: jsonOrNull(hit.detail),
                        blFirstSeenOn: now,
                        blLastSeenOn: now,
                        blTimesSeen: 1,
                    })),
                });
            }
            const matched = new Set(matchedIds);
            const duplicate = new Set(duplicates);
            const gone = open
                .filter((row) => !matched.has(row.blId) && !duplicate.has(row.blId))
                .filter((row) => (0, bug_log_utils_1.insideCheckWindow)(row.blDocAccYear, windowYear))
                .map((row) => row.blId);
            let closed = 0;
            if (gone.length > 0) {
                closed += (await tx.bugLog.updateMany({
                    where: { blId: { in: gone }, blClosedOn: null },
                    data: { blClosedOn: now, blCloseNote: bug_log_constants_1.BUG_CLOSE_NOTE_BY_RUN, blModifiedOn: now },
                })).count;
            }
            if (duplicates.length > 0) {
                closed += (await tx.bugLog.updateMany({
                    where: { blId: { in: duplicates }, blClosedOn: null },
                    data: { blClosedOn: now, blCloseNote: bug_log_constants_1.BUG_CLOSE_NOTE_DUPLICATE, blModifiedOn: now },
                })).count;
            }
            closed += (await tx.bugLog.updateMany({
                where: {
                    blKind: 'CHECK_BROKEN',
                    blKey: (0, bug_log_utils_1.brokenKey)(rule.bcCode),
                    blClosedOn: null,
                },
                data: { blClosedOn: now, blCloseNote: bug_log_constants_1.BUG_CLOSE_NOTE_RULE_CLEAN, blModifiedOn: now },
            })).count;
            return { inserted: fresh.length, closed };
        }, { timeout: 60_000, maxWait: 10_000 });
    }
    async writeBroken(rule, rawFailure, now) {
        const failure = (0, bug_log_utils_1.withoutNul)(rawFailure);
        const message = (0, bug_log_utils_1.cut)(`Check ${rule.bcCode} (${rule.bcTitle}) could not run: ${failure}`, 2000);
        const open = await this.prisma.bugLog.findFirst({
            where: {
                blKind: 'CHECK_BROKEN',
                blKey: (0, bug_log_utils_1.brokenKey)(rule.bcCode),
                blClosedOn: null,
            },
            orderBy: { blFirstSeenOn: 'asc' },
            select: { blId: true },
        });
        if (open) {
            await this.prisma.bugLog.update({
                where: { blId: open.blId },
                data: {
                    blTimesSeen: { increment: 1 },
                    blLastSeenOn: now,
                    blModifiedOn: now,
                    blMessage: message,
                    blDetails: { error: failure },
                },
            });
            return;
        }
        await this.prisma.bugLog.create({
            data: {
                blSource: this.source,
                blKind: 'CHECK_BROKEN',
                blSeverity: 'BUG',
                blCode: (0, bug_log_utils_1.cut)(rule.bcCode, 60),
                blKey: (0, bug_log_utils_1.brokenKey)(rule.bcCode),
                blMessage: message,
                blDetails: { error: failure },
                blFirstSeenOn: now,
                blLastSeenOn: now,
                blTimesSeen: 1,
            },
        });
    }
    async closeRowsOfGoneRules(activeCodes) {
        const now = new Date();
        const result = await this.prisma.bugLog.updateMany({
            where: {
                blKind: { in: ['CHECK', 'CHECK_BROKEN'] },
                blClosedOn: null,
                ...(activeCodes.length > 0 ? { blCode: { notIn: [...activeCodes] } } : {}),
            },
            data: { blClosedOn: now, blCloseNote: bug_log_constants_1.BUG_CLOSE_NOTE_RULE_GONE, blModifiedOn: now },
        });
        return result.count;
    }
};
exports.BugCheckRunner = BugCheckRunner;
exports.BugCheckRunner = BugCheckRunner = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        pg_service_1.PgService,
        bug_error_recorder_1.BugErrorRecorder,
        config_1.ConfigService])
], BugCheckRunner);
function jsonOrNull(value) {
    return value === null || value === undefined ? client_1.Prisma.DbNull : value;
}
function isRecordGone(error) {
    return (error instanceof client_1.Prisma.PrismaClientKnownRequestError
        ? error.code === 'P2025'
        : error?.code === 'P2025');
}
function pgRunLiveness(databaseUrl, pg) {
    const [classId, objId] = bug_log_constants_1.BUG_RUN_ALIVE_LOCK;
    return {
        async hold() {
            if (!databaseUrl) {
                return null;
            }
            const client = new pg_1.Client({ connectionString: databaseUrl, application_name: 'erp-bug-check-run' });
            client.on('error', () => undefined);
            await client.connect();
            try {
                const { rows } = await client.query('SELECT pg_try_advisory_lock($1::int, $2::int) AS ok', [
                    classId,
                    objId,
                ]);
                if (rows[0]?.ok !== true) {
                    await client.end().catch(() => undefined);
                    return null;
                }
            }
            catch (error) {
                await client.end().catch(() => undefined);
                throw error;
            }
            return async () => {
                await client.end().catch(() => undefined);
            };
        },
        async held() {
            const { rows } = await pg.queryReadOnly(`SELECT EXISTS (
           SELECT 1 FROM pg_locks l
            WHERE l.locktype = 'advisory' AND l.granted
              AND l.database = (SELECT d.oid FROM pg_database d WHERE d.datname = current_database())
              AND l.classid = $1::int::oid AND l.objid = $2::int::oid AND l.objsubid = 2
         ) AS held`, [classId, objId]);
            return rows[0]?.held === true;
        },
    };
}
//# sourceMappingURL=bug-check.runner.js.map