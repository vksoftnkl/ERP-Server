import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  setServerErrorSink,
  type ServerErrorReport,
  type ServerErrorSink,
} from 'src/common/bug-capture/server-error-sink';
import { PrismaService } from 'src/database/prisma/prisma.service';
import {
  bugCaptureRoleOf,
  buildErrorRecord,
  errorText,
  resolveBugLogSource,
  type BugErrorRecord,
  type ErrorRequestLike,
} from './bug-log.utils';

/** At most this many distinct errors waiting to be written; more are dropped (and counted in the log). */
const MAX_QUEUED_KEYS = 200;
/** Review F10 (13-12): writes run one at a time — an error storm must not take the pool from real requests. */
const WRITERS = 1;
/** A failing write is logged at most once a minute (an error storm must not become a log storm). */
const WRITE_FAIL_LOG_EVERY_MS = 60_000;

/**
 * Bug capture P2 — every answer with status >= 500 becomes an ERROR row of audit.bug_log
 * (plan P2 `recordError`; menu 311 Bug Log).
 *
 * Registered as the server-error sink (src/common/bug-capture/server-error-sink.ts) only where
 * SERVER_ROLE=SITE is written (owner 13-12, review F1: a LIVE server, or one with no role, writes no
 * bug_log row), and not under NODE_ENV=test (the e2e suites boot the app against the dev database).
 *
 * Never in the way: `record` only queues; the row is built and written on a later tick, through
 * the app's own Prisma client (the failed request's transaction is gone). Its own failures are
 * logged, never thrown.
 *
 * De-dup (no UNIQUE in the table, P1): in one transaction holding an advisory lock on
 * (bl_source, bl_key), the open row (bl_closed_on NULL) is bumped (bl_times_seen + n,
 * bl_last_seen_on) or a new row is inserted. The key holds the company (review F9).
 *
 * One writer (review F10): errors wait in `waiting` (key → latest record + how many times), and a
 * single worker drains it, one transaction at a time. The same error again while it waits is
 * counted in memory; while it is being written it waits for one more write — a storm of one fault
 * is a few statements, not thousands, and never more than WRITERS connections.
 */
@Injectable()
export class BugErrorRecorder implements ServerErrorSink, OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('BugLog');
  readonly source: string;
  private readonly inflight = new Set<string>();
  /** key → the latest record and how many more times it was seen while its write ran. */
  private readonly waiting = new Map<string, { record: BugErrorRecord; times: number }>();
  private workers = 0;
  private dropped = 0;
  private lastFailLogAt = 0;
  private registered = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
  ) {
    this.source = resolveBugLogSource(process.env, this.config.get<string>('database.url'));
  }

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    const role = bugCaptureRoleOf(this.config);
    if (role !== 'SITE') {
      this.logger.log(
        role === 'LIVE'
          ? 'SERVER_ROLE=LIVE: server errors are not written to the Bug Log here'
          : 'SERVER_ROLE=SITE is not set: bug capture is off (server errors are not written to the Bug Log)',
      );
      return;
    }
    setServerErrorSink(this);
    this.registered = true;
  }

  onModuleDestroy(): void {
    if (this.registered) {
      setServerErrorSink(null);
      this.registered = false;
    }
  }

  /** ServerErrorSink: queue only — the answer goes out first. */
  record(report: ServerErrorReport): void {
    setImmediate(() => {
      try {
        this.enqueue(
          buildErrorRecord({
            source: this.source,
            exception: report.exception,
            request: (report.request ?? {}) as ErrorRequestLike,
            statusCode: report.statusCode,
            code: report.code,
          }),
        );
      } catch (error) {
        this.logFailure(`could not read the failed request: ${errorText(error)}`);
      }
    });
  }

  /** Specs: the writes still running / waiting. */
  pendingCount(): number {
    return this.inflight.size + this.waiting.size;
  }

  private enqueue(record: BugErrorRecord): void {
    const id = `${record.source}|${record.key}`;
    const waiting = this.waiting.get(id);
    if (waiting) {
      waiting.times += 1;
      return;
    }
    if (this.inflight.size + this.waiting.size >= MAX_QUEUED_KEYS) {
      this.drop();
      return;
    }
    this.waiting.set(id, { record, times: 1 });
    this.wake();
  }

  /** Start a worker when fewer than WRITERS run. */
  private wake(): void {
    if (this.workers >= WRITERS) {
      return;
    }
    this.workers += 1;
    void this.drain().finally(() => {
      this.workers -= 1;
      // Only for a key no other worker is writing (else that worker takes it next): no spin.
      if (this.nextWaiting()) {
        this.wake();
      }
    });
  }

  /** One worker: the oldest waiting key whose write is not running, one write at a time, till none is left. */
  private async drain(): Promise<void> {
    for (;;) {
      const next = this.nextWaiting();
      if (!next) {
        return;
      }
      const [id, entry] = next;
      this.waiting.delete(id);
      this.inflight.add(id);
      try {
        await this.write(entry.record, entry.times);
      } catch (error) {
        this.logFailure(`${entry.record.route} ${entry.record.code}: ${errorText(error)}`);
      } finally {
        this.inflight.delete(id);
      }
    }
  }

  private nextWaiting(): [string, { record: BugErrorRecord; times: number }] | null {
    for (const entry of this.waiting) {
      if (!this.inflight.has(entry[0])) {
        return entry;
      }
    }
    return null;
  }

  /** Bump the open row of (source, key) by `times`, or insert it. */
  async write(record: BugErrorRecord, times: number): Promise<'BUMPED' | 'INSERTED'> {
    return this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT count(pg_advisory_xact_lock(hashtextextended(${`bug_log|${record.source}|${record.key}`}::text, 0)))::int AS n`;
      const now = new Date();
      const open = await tx.bugLog.findFirst({
        where: { blSource: record.source, blKey: record.key, blClosedOn: null },
        orderBy: { blFirstSeenOn: 'asc' },
        select: { blId: true },
      });
      if (open) {
        await tx.bugLog.update({
          where: { blId: open.blId },
          data: { blTimesSeen: { increment: times }, blLastSeenOn: now, blModifiedOn: now },
        });
        return 'BUMPED';
      }
      await tx.bugLog.create({
        data: {
          blSource: record.source,
          blCompanyId: record.companyId,
          blBranchId: record.branchId,
          blKind: 'ERROR',
          blSeverity: 'BUG',
          blCode: record.code,
          blKey: record.key,
          blMessage: record.message,
          blRoute: record.route,
          blUserId: record.userId,
          blDeviceId: record.deviceId,
          blAppVersion: record.appVersion,
          blDetails: record.details as Prisma.InputJsonValue,
          blFirstSeenOn: now,
          blLastSeenOn: now,
          blTimesSeen: times,
        },
      });
      return 'INSERTED';
    });
  }

  private drop(): void {
    this.dropped += 1;
    this.logFailure(`too many errors waiting: ${this.dropped} dropped so far`);
  }

  private logFailure(text: string): void {
    const now = Date.now();
    if (now - this.lastFailLogAt < WRITE_FAIL_LOG_EVERY_MS) {
      return;
    }
    this.lastFailLogAt = now;
    this.logger.warn(`Bug Log write failed (best effort, the request was answered): ${text}`);
  }
}
