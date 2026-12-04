import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import * as http from 'node:http';
import * as https from 'node:https';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AppSettingValueService } from '../settings/appSettings/app-setting-value.service';
import { callerIsSuperAdmin } from '../settings/userAdministration/super-admin';
import { istClockSlash, istIso } from '../txn-date/business-day';
import { CLOCK_ERR, clockForbidden, clockUnprocessable } from './clock.errors';
import { CLOCK_INTERNET_URL_CONFIG_KEY, serverRoleOf, type ServerRole } from './server-role';

/**
 * Txn date rule plan rev 2.1 §4.2 (TD-06 … TD-11) — the PC clock, the shop server's clock and
 * the high-water mark.
 *
 * - **PC time** travels only as the `X-Client-Time` header (UTC `Z`, decision 40), at login and
 *   on every write (ClockSkewInterceptor). It is compared with Node's clock. No header (an old
 *   build) passes.
 * - **The mark** (`public.server_clock_mark`, one row, site-local): the latest server time seen
 *   at a login or a write. It is READ inside a document's transaction (TxnDateService rule 1)
 *   and at login; it is RAISED only after the request has ended — after the login answer is
 *   built, and in the interceptor's finalize() — in its own short statement on the plain
 *   client, never inside a `$transaction` callback (decisions 41, 62). An in-memory throttle
 *   lets one UPDATE through per minute per process; the UPDATE itself never lowers the mark.
 *   "Behind" = the mark is later than now() + the clock limit.
 * - **Internet time** (one-PC shop, decision 13): at login, when the role is SITE, the setting
 *   is on and CLOCK_INTERNET_URL is set. One GET, 3 s timeout, cached 10 minutes; a
 *   certificate-date error is retried ONCE without the certificate check (decision 59).
 * - **Modes** (`system.clock_check`, GLOBAL): OFF checks nothing (the mark is still raised);
 *   WARN writes a WARNED row and lets the work go on (PC_SAVE at most once per user per hour);
 *   BLOCK refuses. A SUPER ADMIN is never locked out by the internet check or the mark.
 * - **LIVE** (decision 18): no mark is read or raised, and no `clock_event` row is written —
 *   the app log keeps the line.
 */
export type ClockMode = 'OFF' | 'WARN' | 'BLOCK';

export interface ClockSettings {
  check: ClockMode;
  limitMinutes: number;
  internetCheck: boolean;
}

/** `clockStop` in the login answer: a SUPER ADMIN let in past a server-behind stop (BLOCK only). */
export interface ClockStop {
  code: typeof CLOCK_ERR.BEHIND_LAST_ENTRY;
  /** The mark, ISO on the shop's clock (+05:30). */
  markAt: string;
  /** The server's time now, ISO (+05:30). */
  serverTime: string;
}

export interface ServerClockReading {
  behind: boolean;
  /** The mark as an instant (ISO, UTC `Z`), or null (LIVE, or no row). */
  markAt: string | null;
  /** The database's now() (ISO, UTC `Z`). */
  serverTime: string;
}

export interface ClockResetResult {
  markBefore: string | null;
  markAfter: string | null;
  serverTime: string;
}

type EventKind = 'PC_LOGIN' | 'PC_SAVE' | 'INTERNET' | 'SERVER_BEHIND' | 'MARK_RESET';
type EventAction = 'REFUSED' | 'WARNED' | 'ALLOWED' | 'DONE';

interface ClockEventInput {
  kind: EventKind;
  action: EventAction;
  mode: ClockMode | null;
  userId?: string | null;
  loginName?: string | null;
  deviceId?: string | null;
  companyId?: string | null;
  branchId?: string | null;
  otherTime?: Date | null;
  skewSeconds?: number | null;
  route?: string | null;
  reason?: string | null;
}

/** What one GET of the internet clock gave: (internet time − this server's time), in ms. */
export interface InternetReading {
  offsetMs: number;
}

export interface FetchedTime {
  status: number;
  body: string;
  dateHeader: string | null;
}

export const CLOCK_SETTING_KEYS = {
  CHECK: 'system.clock_check',
  LIMIT_MINUTES: 'system.clock_limit_minutes',
  INTERNET_CHECK: 'system.clock_internet_check',
} as const;

export const CLOCK_DEFAULTS: ClockSettings = {
  check: 'WARN',
  limitMinutes: 10,
  internetCheck: true,
};

const SETTINGS_TTL_MS = 60_000;
const RAISE_THROTTLE_MS = 60_000;
const PC_SAVE_WARN_EVERY_MS = 60 * 60_000;
const INTERNET_TTL_MS = 10 * 60_000;
const INTERNET_TIMEOUT_MS = 3_000;
const CERT_DATE_ERRORS = new Set(['CERT_HAS_EXPIRED', 'CERT_NOT_YET_VALID']);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const uuidOrNull = (v: string | null | undefined): string | null => (v && UUID.test(v) ? v : null);

@Injectable()
export class ClockService {
  private readonly logger = new Logger(ClockService.name);
  private settingsCache: { at: number; value: ClockSettings } | null = null;
  /** The last mark raise of this process (ms), for the one-a-minute throttle. */
  private lastRaiseAt = 0;
  /** userId → when its last PC_SAVE WARNED row was written (ms). */
  private readonly pcSaveWarnedAt = new Map<string, number>();
  private internetCache: { at: number; reading: InternetReading | null } | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly appSettings: AppSettingValueService,
    @Optional() private readonly config?: ConfigService,
    @Optional() private readonly requestContext?: RequestContextService,
  ) {}

  /** Node's clock (ms). A seam for the specs. */
  protected nowMs(): number {
    return Date.now();
  }

  role(): ServerRole {
    return serverRoleOf(this.config);
  }

  internetUrl(): string {
    return (this.config?.get<string>(CLOCK_INTERNET_URL_CONFIG_KEY) ?? '').trim();
  }

  /** The three GLOBAL clock settings, cached 60 s per process. */
  async settings(): Promise<ClockSettings> {
    const now = this.nowMs();
    if (this.settingsCache && now - this.settingsCache.at < SETTINGS_TTL_MS) {
      return this.settingsCache.value;
    }
    let value = CLOCK_DEFAULTS;
    try {
      const effective = await this.appSettings.resolveEffective({
        companyId: null,
        branchId: null,
        deviceId: null,
        userId: null,
      });
      const byKey = new Map(effective.map((item) => [item.asdKey, item.value]));
      value = readClockSettings((key) => byKey.get(key) ?? null);
    } catch (error: unknown) {
      this.logger.warn(
        `Clock settings not read, using ${CLOCK_DEFAULTS.check}: ${describe(error)}`,
      );
    }
    this.settingsCache = { at: now, value };
    return value;
  }

  // ─── PC time ────────────────────────────────────────────────────────────────

  /**
   * The PC's `X-Client-Time` against Node's clock. BLOCK: refused (login 403, a write 422,
   * AUTH_CLOCK_SKEW source=pc). WARN: a WARNED row (a write: at most once per user per hour).
   * OFF, no header or an unreadable one: passes.
   */
  async judgePcTime(p: {
    pcTime: string | null | undefined;
    at: 'LOGIN' | 'SAVE';
    userId?: string | null;
    loginName?: string | null;
    deviceId?: string | null;
    companyId?: string | null;
    branchId?: string | null;
    route?: string | null;
  }): Promise<void> {
    const raw = p.pcTime?.trim();
    if (!raw) {
      return;
    }
    const pcMs = Date.parse(raw);
    if (Number.isNaN(pcMs)) {
      this.logger.warn(`X-Client-Time "${raw.slice(0, 40)}" is not a time: not judged`);
      return;
    }
    const s = await this.settings();
    if (s.check === 'OFF') {
      return;
    }
    const nowMs = this.nowMs();
    const skewSeconds = Math.round((pcMs - nowMs) / 1000);
    if (Math.abs(skewSeconds) <= s.limitMinutes * 60) {
      return;
    }
    const kind: EventKind = p.at === 'LOGIN' ? 'PC_LOGIN' : 'PC_SAVE';
    const scope = this.scopeOf(p);
    const base = {
      kind,
      mode: s.check,
      ...scope,
      otherTime: new Date(pcMs),
      skewSeconds,
      route: p.route ?? null,
    };
    if (s.check === 'WARN') {
      if (kind === 'PC_SAVE') {
        const who = scope.userId ?? 'anonymous';
        const last = this.pcSaveWarnedAt.get(who) ?? 0;
        if (nowMs - last < PC_SAVE_WARN_EVERY_MS) {
          return;
        }
        this.pcSaveWarnedAt.set(who, nowMs);
      }
      await this.logEvent({ ...base, action: 'WARNED' });
      return;
    }
    await this.logEvent({ ...base, action: 'REFUSED' });
    const minutes = Math.round(Math.abs(skewSeconds) / 60);
    const message = `This PC's clock is ${minutes} minutes off the server's (limit ${s.limitMinutes})`;
    const detail = {
      field: 'x-client-time',
      code: CLOCK_ERR.SKEW,
      source: 'pc',
      message,
      params: {
        pcTime: istClockSlash(pcMs),
        serverTime: istClockSlash(nowMs),
        minutes: String(minutes),
      },
    };
    if (p.at === 'LOGIN') {
      clockForbidden('PC date or time is wrong', detail);
    }
    clockUnprocessable('PC date or time is wrong', detail);
  }

  // ─── the mark ───────────────────────────────────────────────────────────────

  /**
   * Is the server's clock behind the mark? Read with `client` — the document's own
   * transaction (rule 1) or the plain client at login. LIVE: never behind, nothing read.
   */
  async readServerClock(
    client: Pick<Prisma.TransactionClient, '$queryRaw'>,
    limitMinutes?: number,
  ): Promise<ServerClockReading> {
    if (this.role() === 'LIVE') {
      return { behind: false, markAt: null, serverTime: new Date(this.nowMs()).toISOString() };
    }
    const limit = limitMinutes ?? (await this.settings()).limitMinutes;
    const rows = await client.$queryRaw<{ mark: Date | null; now: Date; behind: boolean | null }[]>`
      SELECT m.scm_last_seen_at AS mark,
             now()              AS now,
             (m.scm_last_seen_at > now() + make_interval(mins => ${limit}::int)) AS behind
        FROM (SELECT 1) one
        LEFT JOIN public.server_clock_mark m ON m.scm_key = 'SITE'`;
    const row = rows[0];
    return {
      behind: row?.behind === true,
      markAt: row?.mark ? new Date(row.mark).toISOString() : null,
      serverTime: row?.now ? new Date(row.now).toISOString() : new Date(this.nowMs()).toISOString(),
    };
  }

  /**
   * Login step 2: the mark. BLOCK + behind: a SUPER ADMIN gets in with a `clockStop` (ALLOWED
   * row); anyone else 403 TXN_CLOCK_BEHIND_LAST_ENTRY (REFUSED row). WARN + behind: a WARNED
   * row, no stop (§5.9 point 4). OFF and LIVE: nothing.
   */
  async judgeServerClockAtLogin(p: {
    userId: string;
    loginName: string;
    deviceId: string | null;
    companyId: string | null;
    branchId: string | null;
    isSuperAdmin: boolean;
  }): Promise<ClockStop | null> {
    if (this.role() === 'LIVE') {
      return null;
    }
    const s = await this.settings();
    if (s.check === 'OFF') {
      return null;
    }
    // A mark that cannot be READ (the table missing on a half-migrated install, a mocked client)
    // is a log line at login, like the device / audit steps — never a 500. Inside a document's
    // transaction (TxnDateService rule 1) a read error still fails the save.
    let reading: ServerClockReading;
    try {
      reading = await this.readServerClock(this.prisma, s.limitMinutes);
    } catch (error: unknown) {
      this.logger.warn(`Server clock mark not read at login: ${describe(error)}: not judged`);
      return null;
    }
    if (!reading.behind || !reading.markAt) {
      return null;
    }
    const markAt = new Date(reading.markAt);
    const serverNow = new Date(reading.serverTime);
    const event = {
      kind: 'SERVER_BEHIND' as const,
      mode: s.check,
      userId: p.userId,
      loginName: p.loginName,
      deviceId: p.deviceId,
      companyId: p.companyId,
      branchId: p.branchId,
      otherTime: markAt,
      skewSeconds: Math.round((serverNow.getTime() - markAt.getTime()) / 1000),
      route: 'POST /auth/login',
    };
    if (s.check === 'WARN') {
      await this.logEvent({ ...event, action: 'WARNED' });
      return null;
    }
    if (p.isSuperAdmin) {
      await this.logEvent({ ...event, action: 'ALLOWED' });
      return {
        code: CLOCK_ERR.BEHIND_LAST_ENTRY,
        markAt: istIso(markAt),
        serverTime: istIso(serverNow),
      };
    }
    await this.logEvent({ ...event, action: 'REFUSED' });
    return clockForbidden('Server clock went back', {
      field: 'serverTime',
      code: CLOCK_ERR.BEHIND_LAST_ENTRY,
      message:
        `The server's clock (${serverNow.toISOString()}) is behind work already saved at ` +
        `${markAt.toISOString()}: a SUPER ADMIN must clear the stop`,
      params: { serverTime: istClockSlash(serverNow), markAt: istClockSlash(markAt) },
    });
  }

  /**
   * Raise the mark to now(), in its own statement on the plain client. Called only after a
   * request has ended (login answer built, the interceptor's finalize) — never inside a
   * transaction callback. At most one UPDATE per minute per process; the statement never
   * lowers the mark (`scm_last_seen_at < now() - 1 minute`), and a missing row is inserted.
   * Never throws: a failed raise is a log line, not a failed request.
   */
  async raiseMark(source: 'LOGIN' | 'SAVE'): Promise<void> {
    if (this.role() === 'LIVE') {
      return;
    }
    const now = this.nowMs();
    // Math.abs: Node's clock may step back (the host clock corrected); a gap either way of
    // under a minute is the throttle, a bigger one raises again.
    if (Math.abs(now - this.lastRaiseAt) < RAISE_THROTTLE_MS) {
      return;
    }
    this.lastRaiseAt = now;
    try {
      await this.prisma.$executeRaw`
        INSERT INTO public.server_clock_mark (scm_key, scm_last_seen_at, scm_last_source)
        VALUES ('SITE', now(), ${source})
        ON CONFLICT (scm_key) DO UPDATE
           SET scm_last_seen_at = now(),
               scm_last_source  = EXCLUDED.scm_last_source,
               scm_modified_on  = now()
         WHERE server_clock_mark.scm_last_seen_at < now() - interval '1 minute'`;
    } catch (error: unknown) {
      this.logger.warn(`Server clock mark not raised (${source}): ${describe(error)}`);
    }
  }

  // ─── internet time ──────────────────────────────────────────────────────────

  /**
   * Login step 1 (one-PC shop): this server's clock against internet time. SITE + setting on +
   * URL set + mode not OFF. No answer = skipped. Off by more than the limit: BLOCK → 403
   * AUTH_CLOCK_SKEW source=internet, except a SUPER ADMIN (ALLOWED row); WARN → WARNED row.
   */
  async checkInternetTime(p: {
    userId: string;
    loginName?: string | null;
    deviceId?: string | null;
    companyId?: string | null;
    branchId?: string | null;
    isSuperAdmin: boolean;
  }): Promise<void> {
    if (this.role() !== 'SITE') {
      return;
    }
    const url = this.internetUrl();
    if (!url) {
      return;
    }
    const s = await this.settings();
    if (!s.internetCheck || s.check === 'OFF') {
      return;
    }
    const reading = await this.internetReading(url);
    if (!reading) {
      return;
    }
    const skewSeconds = Math.round(reading.offsetMs / 1000);
    if (Math.abs(skewSeconds) <= s.limitMinutes * 60) {
      return;
    }
    const nowMs = this.nowMs();
    const internetMs = nowMs + reading.offsetMs;
    const event = {
      kind: 'INTERNET' as const,
      mode: s.check,
      userId: p.userId,
      loginName: p.loginName ?? null,
      deviceId: p.deviceId ?? null,
      companyId: p.companyId ?? null,
      branchId: p.branchId ?? null,
      otherTime: new Date(internetMs),
      skewSeconds,
      route: 'POST /auth/login',
    };
    if (s.check === 'WARN') {
      await this.logEvent({ ...event, action: 'WARNED' });
      return;
    }
    if (p.isSuperAdmin) {
      await this.logEvent({ ...event, action: 'ALLOWED' });
      return;
    }
    await this.logEvent({ ...event, action: 'REFUSED' });
    const minutes = Math.round(Math.abs(skewSeconds) / 60);
    clockForbidden('Server clock is wrong', {
      field: 'serverTime',
      code: CLOCK_ERR.SKEW,
      source: 'internet',
      message: `The shop server's clock is ${minutes} minutes off internet time (limit ${s.limitMinutes})`,
      params: {
        serverTime: istClockSlash(nowMs),
        internetTime: istClockSlash(internetMs),
        minutes: String(minutes),
      },
    });
  }

  /** One reading of the internet clock, cached 10 minutes (a "no answer" too). */
  private async internetReading(url: string): Promise<InternetReading | null> {
    const now = this.nowMs();
    if (this.internetCache && now - this.internetCache.at < INTERNET_TTL_MS) {
      return this.internetCache.reading;
    }
    const reading = await this.measureInternet(url);
    this.internetCache = { at: this.nowMs(), reading };
    return reading;
  }

  private async measureInternet(url: string): Promise<InternetReading | null> {
    for (const insecure of [false, true]) {
      const t0 = this.nowMs();
      try {
        const fetched = await this.fetchTime(url, insecure);
        const t1 = this.nowMs();
        const remoteMs = remoteTimeOf(fetched);
        if (remoteMs === null) {
          this.logger.warn(`Internet time: no time in the answer from ${url}: skipped`);
          return null;
        }
        return { offsetMs: Math.round(remoteMs + (t1 - t0) / 2 - t1) };
      } catch (error: unknown) {
        const code = (error as { code?: unknown })?.code;
        if (!insecure && typeof code === 'string' && CERT_DATE_ERRORS.has(code)) {
          // Decision 59: a certificate-date error says THIS clock may be wrong; ask once more
          // without the certificate check (no token, no body) and judge the time it gives.
          this.logger.warn(
            `Internet time: ${code} from ${url}; retrying once without the certificate check`,
          );
          continue;
        }
        this.logger.warn(`Internet time: no answer from ${url} (${describe(error)}): skipped`);
        return null;
      }
    }
    return null;
  }

  /** One plain GET (3 s). `insecure` = no certificate check. A seam for the specs. */
  protected fetchTime(url: string, insecure: boolean): Promise<FetchedTime> {
    return new Promise<FetchedTime>((resolve, reject) => {
      let target: URL;
      try {
        target = new URL(url);
      } catch (error: unknown) {
        reject(error instanceof Error ? error : new Error(String(error)));
        return;
      }
      const isHttps = target.protocol === 'https:';
      const options: https.RequestOptions = {
        method: 'GET',
        timeout: INTERNET_TIMEOUT_MS,
        headers: { accept: 'application/json' },
        ...(isHttps ? { rejectUnauthorized: !insecure } : {}),
      };
      const request = (isHttps ? https : http).request(target, options, (response) => {
        let body = '';
        response.setEncoding('utf8');
        response.on('data', (chunk: string) => {
          if (body.length < 65_536) {
            body += chunk;
          }
        });
        response.on('end', () => {
          const date = response.headers.date;
          resolve({
            status: response.statusCode ?? 0,
            body,
            dateHeader: typeof date === 'string' ? date : null,
          });
        });
        response.on('error', reject);
      });
      request.on('timeout', () => request.destroy(new Error('timeout')));
      request.on('error', reject);
      request.end();
    });
  }

  // ─── reset ──────────────────────────────────────────────────────────────────

  /**
   * POST /clock/reset (TD-09): a SUPER ADMIN (read from user_master) clears a "server clock
   * went back" stop with a reason: the mark is set to now() — lowered, which nothing else may
   * do — and a MARK_RESET row is written. LIVE: nothing changes, nulls come back.
   */
  async reset(p: {
    userId: string | null;
    reason: string | null | undefined;
  }): Promise<ClockResetResult> {
    if (!(await callerIsSuperAdmin(this.prisma, p.userId))) {
      clockForbidden('Not allowed', {
        field: 'userId',
        code: CLOCK_ERR.RESET_NOT_SUPER_ADMIN,
        message: 'Only a SUPER ADMIN may clear a clock stop',
      });
    }
    const reason = (p.reason ?? '').trim();
    if (reason.length < 10) {
      clockUnprocessable('Reason needed', {
        field: 'reason',
        code: CLOCK_ERR.RESET_REASON_REQUIRED,
        message: 'The reason must be at least 10 letters',
      });
    }
    if (this.role() === 'LIVE') {
      return { markBefore: null, markAfter: null, serverTime: istIso(this.nowMs()) };
    }
    const [before] = await this.prisma.$queryRaw<{ mark: Date | null }[]>`
      SELECT scm_last_seen_at AS mark FROM public.server_clock_mark WHERE scm_key = 'SITE'`;
    const [after] = await this.prisma.$queryRaw<{ mark: Date; now: Date }[]>`
      INSERT INTO public.server_clock_mark (scm_key, scm_last_seen_at, scm_last_source, scm_reset_on, scm_reset_by)
      VALUES ('SITE', now(), 'RESET', now(), ${uuidOrNull(p.userId)}::uuid)
      ON CONFLICT (scm_key) DO UPDATE
         SET scm_last_seen_at = now(),
             scm_last_source  = 'RESET',
             scm_reset_on     = now(),
             scm_reset_by     = EXCLUDED.scm_reset_by,
             scm_modified_on  = now()
      RETURNING scm_last_seen_at AS mark, now() AS now`;
    // The mark now stands at the corrected clock: the next save may raise it at once.
    this.lastRaiseAt = 0;
    const markBefore = before?.mark ? new Date(before.mark) : null;
    const scope = this.scopeOf({ userId: p.userId });
    await this.logEvent({
      kind: 'MARK_RESET',
      action: 'DONE',
      mode: (await this.settings()).check,
      ...scope,
      otherTime: markBefore,
      skewSeconds: markBefore
        ? Math.round((new Date(after.now).getTime() - markBefore.getTime()) / 1000)
        : null,
      route: 'POST /clock/reset',
      reason,
    });
    return {
      markBefore: markBefore ? istIso(markBefore) : null,
      markAfter: istIso(after.mark),
      serverTime: istIso(after.now),
    };
  }

  // ─── the log ────────────────────────────────────────────────────────────────

  /** One clock_event row (SITE only) plus an app-log line (always). Never throws. */
  private async logEvent(e: ClockEventInput): Promise<void> {
    const line =
      `clock ${e.kind} ${e.action}${e.mode ? ` (${e.mode})` : ''} ` +
      `user=${e.loginName ?? e.userId ?? '-'} skew=${e.skewSeconds ?? '-'}s route=${e.route ?? '-'}`;
    if (e.action === 'REFUSED' || e.action === 'WARNED') {
      this.logger.warn(line);
    } else {
      this.logger.log(line);
    }
    if (this.role() === 'LIVE') {
      return;
    }
    try {
      await this.prisma.clockEvent.create({
        data: {
          ckeKind: e.kind,
          ckeAction: e.action,
          ckeMode: e.mode,
          ckeUserId: uuidOrNull(e.userId),
          ckeLoginName: e.loginName?.slice(0, 100) ?? null,
          ckeDeviceId: uuidOrNull(e.deviceId),
          ckeCompanyId: uuidOrNull(e.companyId),
          ckeBranchId: uuidOrNull(e.branchId),
          ckeOtherTime: e.otherTime ?? null,
          ckeSkewSeconds: e.skewSeconds ?? null,
          ckeRoute: e.route?.slice(0, 200) ?? null,
          ckeReason: e.reason ?? null,
          ckeCreatedBy: e.loginName ?? e.userId ?? null,
        },
      });
    } catch (error: unknown) {
      this.logger.warn(`clock_event not written (${e.kind} ${e.action}): ${describe(error)}`);
    }
  }

  /** The request's own scope where the caller named none. */
  private scopeOf(p: {
    userId?: string | null;
    loginName?: string | null;
    deviceId?: string | null;
    companyId?: string | null;
    branchId?: string | null;
  }): {
    userId: string | null;
    loginName: string | null;
    deviceId: string | null;
    companyId: string | null;
    branchId: string | null;
  } {
    const ctx = this.requestContext;
    return {
      userId: p.userId ?? ctx?.getUserId() ?? null,
      loginName: p.loginName ?? null,
      deviceId: p.deviceId ?? ctx?.getDeviceId() ?? null,
      companyId: p.companyId ?? ctx?.getCompanyId() ?? null,
      branchId: p.branchId ?? ctx?.getWorkBranchId() ?? null,
    };
  }
}

/** The three settings from a key → value reader; anything malformed reads as the default. */
export function readClockSettings(valueOf: (key: string) => string | null): ClockSettings {
  const check = (valueOf(CLOCK_SETTING_KEYS.CHECK) ?? '').trim().toUpperCase();
  const limit = Number.parseInt((valueOf(CLOCK_SETTING_KEYS.LIMIT_MINUTES) ?? '').trim(), 10);
  const internet = (valueOf(CLOCK_SETTING_KEYS.INTERNET_CHECK) ?? '').trim().toLowerCase();
  return {
    check: check === 'OFF' || check === 'WARN' || check === 'BLOCK' ? check : CLOCK_DEFAULTS.check,
    limitMinutes:
      Number.isInteger(limit) && limit >= 1 && limit <= 120 ? limit : CLOCK_DEFAULTS.limitMinutes,
    internetCheck:
      internet === 'false' || internet === '0' || internet === 'no' || internet === 'off'
        ? false
        : internet === 'true' || internet === '1' || internet === 'yes' || internet === 'on'
          ? true
          : CLOCK_DEFAULTS.internetCheck,
  };
}

/** The internet clock's time: the body's `epochMs` (`data.epochMs` too), else the `Date:` header. */
export function remoteTimeOf(fetched: FetchedTime): number | null {
  try {
    const parsed = JSON.parse(fetched.body) as { epochMs?: unknown; data?: { epochMs?: unknown } };
    const epoch = parsed?.data?.epochMs ?? parsed?.epochMs;
    if (typeof epoch === 'number' && Number.isFinite(epoch)) {
      return epoch;
    }
  } catch {
    // not JSON: fall back to the header
  }
  if (fetched.dateHeader) {
    const ms = Date.parse(fetched.dateHeader);
    if (!Number.isNaN(ms)) {
      return ms;
    }
  }
  return null;
}

function describe(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
