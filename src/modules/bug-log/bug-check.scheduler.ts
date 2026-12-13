import { HttpException, Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { BugCheckRunner } from './bug-check.runner';
import {
  BUG_DEFAULT_NIGHTLY_HOUR,
  BUG_SCHEDULER_STARTUP_DELAY_MS,
  BUG_SCHEDULER_TICK_MS,
} from './bug-log.constants';
import { BUG_ERR } from './bug-log.errors';
import { bugCaptureOn, bugChecksEnabled, dueTrigger, errorText, nextNightlyAt, nightlyHourOf } from './bug-log.utils';

/**
 * Bug capture P2 — when the checks run by themselves (plan P2 schedule; no 30-minute job):
 *   - NIGHTLY: past today's BUG_CHECK_HOUR:00 IST (default 02:00) and no run started since then;
 *   - STARTUP: BUG_SCHEDULER_STARTUP_DELAY_MS after the API starts, when the last run started over
 *     20 h ago (a shop PC is off at night).
 * A tick every 10 minutes (house pattern: setInterval + unref, as cloud-sync / backend-update).
 *
 * On only where SERVER_ROLE=SITE is written (owner 13-12, review F1: LIVE and a server with no
 * role write no bug_log row); off under NODE_ENV=test (e2e boots) and with BUG_CHECK_ENABLED=false. A run already going on (another PM2 instance on the same database)
 * is not an error here: that tick simply waits for the next.
 */
@Injectable()
export class BugCheckScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('BugCheck');
  private timer: NodeJS.Timeout | null = null;
  private bootTimer: NodeJS.Timeout | null = null;
  private ticking = false;
  readonly hour: number;
  readonly enabled: boolean;

  constructor(
    private readonly prisma: PrismaService,
    private readonly runner: BugCheckRunner,
    config: ConfigService,
  ) {
    this.hour = nightlyHourOf(process.env.BUG_CHECK_HOUR, BUG_DEFAULT_NIGHTLY_HOUR);
    this.enabled =
      bugChecksEnabled(process.env.BUG_CHECK_ENABLED) &&
      process.env.NODE_ENV !== 'test' &&
      bugCaptureOn(config);
  }

  onApplicationBootstrap(): void {
    if (!this.enabled) {
      this.logger.log(
        'Bug checks are not scheduled on this server (SERVER_ROLE is not SITE, NODE_ENV=test or BUG_CHECK_ENABLED=false)',
      );
      return;
    }
    this.bootTimer = setTimeout(() => void this.tick(true), BUG_SCHEDULER_STARTUP_DELAY_MS);
    this.bootTimer.unref();
    this.timer = setInterval(() => void this.tick(false), BUG_SCHEDULER_TICK_MS);
    this.timer.unref();
  }

  onModuleDestroy(): void {
    if (this.bootTimer) {
      clearTimeout(this.bootTimer);
      this.bootTimer = null;
    }
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** The next nightly run (null when nothing is scheduled here). */
  nextNightly(now: Date = new Date()): Date | null {
    return this.enabled ? nextNightlyAt(now, this.hour) : null;
  }

  /** One look: start the run that is due, if any. Returns the trigger started (specs). */
  async tick(atStartup: boolean, now: Date = new Date()): Promise<string | null> {
    if (this.ticking) {
      return null;
    }
    this.ticking = true;
    try {
      const last = await this.prisma.bugCheckRun.findFirst({
        orderBy: { bcrStartedOn: 'desc' },
        select: { bcrStartedOn: true },
      });
      const trigger = dueTrigger({
        now,
        lastStartedOn: last?.bcrStartedOn ?? null,
        hour: this.hour,
        atStartup,
      });
      if (!trigger) {
        return null;
      }
      const run = await this.runner.start(trigger, null, { now });
      this.logger.log(`${trigger} check run ${run.bcrId} started`);
      return trigger;
    } catch (error) {
      if (isBusy(error)) {
        return null;
      }
      this.logger.warn(`Scheduled check run not started: ${errorText(error)}`);
      return null;
    } finally {
      this.ticking = false;
    }
  }
}

function isBusy(error: unknown): boolean {
  if (!(error instanceof HttpException)) {
    return false;
  }
  const body = error.getResponse() as { errors?: { code?: string }[] };
  return Array.isArray(body?.errors) && body.errors.some((e) => e?.code === BUG_ERR.RUN_BUSY);
}
