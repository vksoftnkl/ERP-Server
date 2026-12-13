import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { Client } from 'pg';
import { PgService } from 'src/database/pg/pg.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { BugErrorRecorder } from './bug-error.recorder';
import {
  BUG_CLOSE_NOTE_BY_RUN,
  BUG_CLOSE_NOTE_DUPLICATE,
  BUG_CLOSE_NOTE_RULE_CLEAN,
  BUG_CLOSE_NOTE_RULE_GONE,
  BUG_RULE_MAX_HITS,
  BUG_RULE_TIMEOUT_MS,
  BUG_RUN_ALIVE_LOCK,
  BUG_RUN_LOCK_KEY,
  BUG_RUN_STALE_MS,
  BUG_RUN_STOPPED_TEXT,
  type BugRunTrigger,
} from './bug-log.constants';
import { throwBugRunBusy } from './bug-log.errors';
import {
  accYearLabelOf,
  accYearStartIst,
  brokenKey,
  bugCaptureOn,
  capHits,
  checkHitsOf,
  cut,
  errorText,
  insideCheckWindow,
  withoutNul,
  type CheckHit,
  type RuleOutputRow,
} from './bug-log.utils';

/** One active rule as the runner reads it. */
export interface BugRule {
  bcCode: string;
  bcTitle: string;
  bcSeverity: string;
  bcSql: string;
}

export interface RuleOutcome {
  hits: number;
  inserted: number;
  closed: number;
  broken: boolean;
  /** The rule's bug_check row was deleted during the run (P2025): nothing more to write for it. */
  gone?: boolean;
}

/**
 * Is a check run's server alive (review F6)? The server running a run holds BUG_RUN_ALIVE_LOCK on a
 * connection of its own; when it dies the connection drops and the lock with it.
 */
export interface RunLiveness {
  /** Take the lock for the run; the release, or null when it could not be taken. */
  hold(): Promise<(() => Promise<void>) | null>;
  /** Does some server hold the lock now? */
  held(): Promise<boolean>;
}

/** The run's last sign of life: its start, or the newest rule it finished after that. */
export interface RunPulse {
  alive: boolean;
  heartbeat: Date;
}

/**
 * Bug capture P2 — the check runner (plan P2 `bug-check.runner.ts`, rule contract P1; review fix
 * batch 13-12).
 *
 * `start` opens ONE run at a time: under an advisory transaction lock (also across PM2 instances
 * on one database) it refuses with 409 BUG_RUN_BUSY while a LIVE RUNNING run exists, and marks a
 * dead one FAILED ("Server stopped", F6): dead = no server holds BUG_RUN_ALIVE_LOCK, or no progress
 * for BUG_RUN_STALE_MS (3 min). Then it inserts the RUNNING row and runs the rules in the
 * BACKGROUND (Run checks now answers 202 at once, plan Q3). At boot, RUNNING rows no server holds
 * are marked FAILED.
 *
 * Each active rule (bc_sort, bc_code) runs on the read-only pool in a READ ONLY transaction with
 * a 10 s statement timeout, $1 = 01/04 of the current accounting year (IST), $2 = skip test data
 * (NODE_ENV is not production). Then:
 *   - at most BUG_RULE_MAX_HITS hits are rows of their own, the rest one "and N more" row per
 *     company (F5);
 *   - every hit bumps its open CHECK row (key code|company|doc type|doc id) or opens one;
 *   - this rule's open CHECK rows it no longer returns are closed — only those it COULD have
 *     returned: no document year (master rules) or the window's year or later (F7: the year change
 *     is not a fix); a second open row with the same key is closed as a duplicate;
 *   - its open CHECK_BROKEN row (key = code) is closed: the rule ran clean;
 *   - a rule that fails, or whose rows cannot be written (F5), opens / bumps its CHECK_BROKEN row and
 *     keeps its CHECK rows as they are, and the run goes on; a rule deleted mid-run (P2025) is skipped;
 *   - bug_check gets bc_last_run_on / _hits / _ms / _error (bc_last_run_on is the run's heartbeat),
 *     and the run row its counts.
 * CHECK / CHECK_BROKEN rows are found by key whatever their bl_source (F14: a renamed PC or a
 * restored database goes on with the old rows); ERROR rows stay per (source, key) in the recorder.
 * At the end, open CHECK / CHECK_BROKEN rows of rules no longer active (switched off, or deleted
 * by the seed) are closed, and the run is DONE (FAILED when the runner itself broke).
 */
@Injectable()
export class BugCheckRunner implements OnApplicationBootstrap {
  private readonly logger = new Logger('BugCheck');
  /** Runs this process is executing now (never dead to itself). */
  private readonly active = new Set<string>();
  liveness: RunLiveness;

  constructor(
    private readonly prisma: PrismaService,
    private readonly pg: PgService,
    private readonly recorder: BugErrorRecorder,
    private readonly config: ConfigService,
  ) {
    this.liveness = pgRunLiveness(this.config.get<string>('database.url'), this.pg);
  }

  /** This server's bl_source (the error hook's). */
  get source(): string {
    return this.recorder.source;
  }

  /** Review F6: at boot, RUNNING rows no live server holds are runs whose server stopped. */
  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test' || !bugCaptureOn(this.config)) {
      return;
    }
    void this.failDeadRuns().catch((error: unknown) =>
      this.logger.warn(`Could not look for stopped check runs: ${errorText(error)}`),
    );
  }

  /** Marks RUNNING rows FAILED when no server holds the alive lock. Returns how many. */
  async failDeadRuns(now: Date = new Date()): Promise<number> {
    const running = await this.prisma.bugCheckRun.count({ where: { bcrStatus: 'RUNNING' } });
    if (running === 0 || this.active.size > 0 || (await this.liveness.held())) {
      return 0;
    }
    const result = await this.prisma.bugCheckRun.updateMany({
      where: { bcrStatus: 'RUNNING' },
      data: { bcrStatus: 'FAILED', bcrEndedOn: now, bcrError: BUG_RUN_STOPPED_TEXT },
    });
    if (result.count > 0) {
      this.logger.warn(`${result.count} check run(s) left RUNNING by a stopped server marked FAILED`);
    }
    return result.count;
  }

  /**
   * Is this RUNNING run still going (review F6)? Yes when this process runs it; else when some
   * server holds the alive lock AND the run made progress within BUG_RUN_STALE_MS.
   */
  async pulseOf(run: { bcrId: string; bcrStartedOn: Date }, now: Date = new Date()): Promise<RunPulse> {
    const last = await this.prisma.bugCheck.findFirst({
      where: { bcLastRunOn: { gte: run.bcrStartedOn } },
      orderBy: { bcLastRunOn: 'desc' },
      select: { bcLastRunOn: true },
    });
    const heartbeat =
      last?.bcLastRunOn && last.bcLastRunOn.getTime() > run.bcrStartedOn.getTime()
        ? last.bcLastRunOn
        : run.bcrStartedOn;
    if (this.active.has(run.bcrId)) {
      return { alive: true, heartbeat };
    }
    const fresh = now.getTime() - heartbeat.getTime() <= BUG_RUN_STALE_MS;
    return { alive: fresh && (await this.liveness.held()), heartbeat };
  }

  /** Rules skip ZT- / E2E- / ZZ test rows unless this is production (rule contract $2). */
  skipTestData(): boolean {
    return process.env.NODE_ENV !== 'production';
  }

  /**
   * Opens a run and starts it in the background. 409 BUG_RUN_BUSY while another runs.
   * `background` false (specs) awaits the whole run.
   */
  async start(
    trigger: BugRunTrigger,
    userId: string | null,
    options: { background?: boolean; now?: Date } = {},
  ) {
    const now = options.now ?? new Date();
    const since = accYearStartIst(now);
    const run = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT count(pg_advisory_xact_lock(${BUG_RUN_LOCK_KEY}::bigint))::int AS n`;
      const running = await tx.bugCheckRun.findMany({
        where: { bcrStatus: 'RUNNING' },
        orderBy: { bcrStartedOn: 'desc' },
        select: { bcrId: true, bcrStartedOn: true },
      });
      for (const old of running) {
        if ((await this.pulseOf(old, now)).alive) {
          throwBugRunBusy(old.bcrId, old.bcrStartedOn);
        }
      }
      if (running.length > 0) {
        await tx.bugCheckRun.updateMany({
          where: { bcrId: { in: running.map((r) => r.bcrId) }, bcrStatus: 'RUNNING' },
          data: { bcrStatus: 'FAILED', bcrEndedOn: now, bcrError: BUG_RUN_STOPPED_TEXT },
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
    const work = this.execute(run.bcrId, since).catch((error: unknown) => {
      this.logger.error(`Check run ${run.bcrId} broke: ${errorText(error)}`);
    });
    if (options.background === false) {
      await work;
    }
    return run;
  }

  /** The rules, one after another; the run row moves with them. */
  async execute(runId: string, since: Date): Promise<void> {
    let done = 0;
    let broken = 0;
    let hitsNew = 0;
    let hitsClosed = 0;
    const windowYear = accYearLabelOf(since);
    this.active.add(runId);
    const release = await this.liveness.hold().catch((error: unknown) => {
      this.logger.warn(`Check run ${runId}: the alive lock was not taken (${errorText(error)})`);
      return null;
    });
    try {
      const rules: BugRule[] = await this.prisma.bugCheck.findMany({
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
      this.logger.log(
        `Check run ${runId}: ${done} rule(s), ${broken} broken, ${hitsNew} new, ${hitsClosed} closed`,
      );
    } catch (error) {
      await this.prisma.bugCheckRun
        .update({
          where: { bcrId: runId },
          data: {
            bcrStatus: 'FAILED',
            bcrEndedOn: new Date(),
            bcrError: errorText(error),
            bcrRulesDone: done,
            bcrRulesBroken: broken,
            bcrHitsNew: hitsNew,
            bcrHitsClosed: hitsClosed,
          },
        })
        .catch(() => undefined);
      throw error;
    } finally {
      this.active.delete(runId);
      if (release) {
        await release().catch(() => undefined);
      }
    }
  }

  /**
   * One rule: run it read-only, then write its hits (or its CHECK_BROKEN row). Never throws for one
   * rule (review F5): a failed write is the rule's CHECK_BROKEN row and the run goes on.
   */
  async runRule(rule: BugRule, since: Date, windowYear: string = accYearLabelOf(since)): Promise<RuleOutcome> {
    const started = Date.now();
    let rows: RuleOutputRow[] | null = null;
    let failure: string | null = null;
    try {
      const result = await this.pg.queryReadOnlyTx<RuleOutputRow & Record<string, unknown>>(
        rule.bcSql,
        [since, this.skipTestData()],
        BUG_RULE_TIMEOUT_MS,
      );
      rows = result.rows;
    } catch (error) {
      failure = errorText(error);
    }
    const ms = Date.now() - started;
    const now = new Date();
    let outcome: RuleOutcome;
    try {
      if (rows !== null) {
        const hits = checkHitsOf(rule.bcCode, rows);
        const written = await this.writeHits(rule, capHits(rule.bcCode, rule.bcTitle, hits, BUG_RULE_MAX_HITS), now, windowYear);
        outcome = { hits: hits.length, ...written, broken: false };
      } else {
        await this.writeBroken(rule, failure ?? 'unknown error', now);
        outcome = { hits: 0, inserted: 0, closed: 0, broken: true };
        this.logger.warn(`Check ${rule.bcCode} could not run: ${failure}`);
      }
    } catch (error) {
      failure = `its rows could not be written: ${errorText(error)}`;
      this.logger.warn(`Check ${rule.bcCode}: ${failure}`);
      await this.writeBroken(rule, failure, now).catch((again: unknown) =>
        this.logger.warn(`Check ${rule.bcCode}: its CHECK_BROKEN row could not be written either: ${errorText(again)}`),
      );
      outcome = { hits: 0, inserted: 0, closed: 0, broken: true };
    }
    try {
      await this.prisma.bugCheck.update({
        where: { bcCode: rule.bcCode },
        data: {
          bcLastRunOn: now,
          bcLastHits: outcome.broken ? null : outcome.hits,
          bcLastMs: ms,
          bcLastError: outcome.broken ? withoutNul(failure) : null,
        },
      });
    } catch (error) {
      if (isRecordGone(error)) {
        // The seed deleted the rule during the run: its rows close on the next run (rule gone).
        this.logger.log(`Check ${rule.bcCode} was removed during the run`);
        return { ...outcome, gone: true };
      }
      this.logger.warn(`Check ${rule.bcCode}: bug_check could not be updated: ${errorText(error)}`);
    }
    return outcome;
  }

  /** Bump / open the rule's CHECK rows, close the ones it no longer returns and its CHECK_BROKEN row. */
  async writeHits(
    rule: BugRule,
    hits: readonly CheckHit[],
    now: Date,
    windowYear: string,
  ): Promise<{ inserted: number; closed: number }> {
    return this.prisma.$transaction(
      async (tx) => {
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
        const openByKey = new Map<string, (typeof open)[number]>();
        const duplicates: string[] = [];
        for (const row of open) {
          if (openByKey.has(row.blKey)) {
            duplicates.push(row.blId);
          } else {
            openByKey.set(row.blKey, row);
          }
        }
        const matchedIds: string[] = [];
        const fresh: CheckHit[] = [];
        for (const hit of hits) {
          const row = openByKey.get(hit.key);
          if (!row) {
            fresh.push(hit);
            continue;
          }
          matchedIds.push(row.blId);
          // The data may have moved (an amount in the words, a new branch): the row says what is true now.
          if (
            row.blMessage !== hit.message ||
            row.blSeverity !== rule.bcSeverity ||
            row.blBranchId !== hit.branchId ||
            row.blUserId !== hit.userId ||
            row.blDocAccYear !== hit.docAccYear ||
            row.blDocNo !== hit.docNo
          ) {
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
              blCode: cut(rule.bcCode, 60),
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
        // F7: only rows the rule could have returned close; an earlier year's row stays open.
        const gone = open
          .filter((row) => !matched.has(row.blId) && !duplicate.has(row.blId))
          .filter((row) => insideCheckWindow(row.blDocAccYear, windowYear))
          .map((row) => row.blId);
        let closed = 0;
        if (gone.length > 0) {
          closed += (
            await tx.bugLog.updateMany({
              where: { blId: { in: gone }, blClosedOn: null },
              data: { blClosedOn: now, blCloseNote: BUG_CLOSE_NOTE_BY_RUN, blModifiedOn: now },
            })
          ).count;
        }
        if (duplicates.length > 0) {
          closed += (
            await tx.bugLog.updateMany({
              where: { blId: { in: duplicates }, blClosedOn: null },
              data: { blClosedOn: now, blCloseNote: BUG_CLOSE_NOTE_DUPLICATE, blModifiedOn: now },
            })
          ).count;
        }
        closed += (
          await tx.bugLog.updateMany({
            where: {
              blKind: 'CHECK_BROKEN',
              blKey: brokenKey(rule.bcCode),
              blClosedOn: null,
            },
            data: { blClosedOn: now, blCloseNote: BUG_CLOSE_NOTE_RULE_CLEAN, blModifiedOn: now },
          })
        ).count;
        return { inserted: fresh.length, closed };
      },
      { timeout: 60_000, maxWait: 10_000 },
    );
  }

  /** A rule that failed: one CHECK_BROKEN row per rule (key = code), bumped while it keeps failing. */
  async writeBroken(rule: BugRule, rawFailure: string, now: Date): Promise<void> {
    const failure = withoutNul(rawFailure);
    const message = cut(`Check ${rule.bcCode} (${rule.bcTitle}) could not run: ${failure}`, 2000);
    const open = await this.prisma.bugLog.findFirst({
      where: {
        blKind: 'CHECK_BROKEN',
        blKey: brokenKey(rule.bcCode),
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
        blCode: cut(rule.bcCode, 60),
        blKey: brokenKey(rule.bcCode),
        blMessage: message,
        blDetails: { error: failure },
        blFirstSeenOn: now,
        blLastSeenOn: now,
        blTimesSeen: 1,
      },
    });
  }

  /** Open CHECK / CHECK_BROKEN rows (any bl_source, F14) whose rule is no longer active (or no longer exists). */
  async closeRowsOfGoneRules(activeCodes: readonly string[]): Promise<number> {
    const now = new Date();
    const result = await this.prisma.bugLog.updateMany({
      where: {
        blKind: { in: ['CHECK', 'CHECK_BROKEN'] },
        blClosedOn: null,
        ...(activeCodes.length > 0 ? { blCode: { notIn: [...activeCodes] } } : {}),
      },
      data: { blClosedOn: now, blCloseNote: BUG_CLOSE_NOTE_RULE_GONE, blModifiedOn: now },
    });
    return result.count;
  }
}

function jsonOrNull(value: unknown): Prisma.InputJsonValue | typeof Prisma.DbNull {
  return value === null || value === undefined ? Prisma.DbNull : (value as Prisma.InputJsonValue);
}

/** Prisma P2025: the row to update is not there. */
function isRecordGone(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError
      ? error.code === 'P2025'
      : (error as { code?: unknown } | null)?.code === 'P2025'
  );
}

/**
 * BUG_RUN_ALIVE_LOCK on a pg connection of its own (not the pool: the lock must live exactly as
 * long as the run, and die with the server). `held` asks pg_locks on the read-only pool.
 */
export function pgRunLiveness(databaseUrl: string | undefined, pg: PgService): RunLiveness {
  const [classId, objId] = BUG_RUN_ALIVE_LOCK;
  return {
    async hold() {
      if (!databaseUrl) {
        return null;
      }
      const client = new Client({ connectionString: databaseUrl, application_name: 'erp-bug-check-run' });
      // A dropped connection emits 'error'; unhandled it would end the process.
      client.on('error', () => undefined);
      await client.connect();
      try {
        const { rows } = await client.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1::int, $2::int) AS ok', [
          classId,
          objId,
        ]);
        if (rows[0]?.ok !== true) {
          await client.end().catch(() => undefined);
          return null;
        }
      } catch (error) {
        await client.end().catch(() => undefined);
        throw error;
      }
      // Ending the session releases the lock.
      return async () => {
        await client.end().catch(() => undefined);
      };
    },
    async held() {
      const { rows } = await pg.queryReadOnly<{ held: boolean }>(
        `SELECT EXISTS (
           SELECT 1 FROM pg_locks l
            WHERE l.locktype = 'advisory' AND l.granted
              AND l.database = (SELECT d.oid FROM pg_database d WHERE d.datname = current_database())
              AND l.classid = $1::int::oid AND l.objid = $2::int::oid AND l.objsubid = 2
         ) AS held`,
        [classId, objId],
      );
      return rows[0]?.held === true;
    },
  };
}
