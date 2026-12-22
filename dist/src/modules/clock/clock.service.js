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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
var ClockService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.ClockService = exports.CLOCK_DEFAULTS = exports.CLOCK_SETTING_KEYS = void 0;
exports.readClockSettings = readClockSettings;
exports.remoteTimeOf = remoteTimeOf;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const http = require("node:http");
const https = require("node:https");
const request_context_service_1 = require("../../common/request-context/request-context.service");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const app_setting_value_service_1 = require("../settings/appSettings/app-setting-value.service");
const super_admin_1 = require("../settings/userAdministration/super-admin");
const business_day_1 = require("../txn-date/business-day");
const clock_errors_1 = require("./clock.errors");
const server_role_1 = require("./server-role");
exports.CLOCK_SETTING_KEYS = {
    CHECK: 'system.clock_check',
    LIMIT_MINUTES: 'system.clock_limit_minutes',
    INTERNET_CHECK: 'system.clock_internet_check',
};
exports.CLOCK_DEFAULTS = {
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
const uuidOrNull = (v) => (v && UUID.test(v) ? v : null);
let ClockService = ClockService_1 = class ClockService {
    prisma;
    appSettings;
    config;
    requestContext;
    logger = new common_1.Logger(ClockService_1.name);
    settingsCache = null;
    lastRaiseAt = 0;
    pcSaveWarnedAt = new Map();
    internetCache = null;
    constructor(prisma, appSettings, config, requestContext) {
        this.prisma = prisma;
        this.appSettings = appSettings;
        this.config = config;
        this.requestContext = requestContext;
    }
    nowMs() {
        return Date.now();
    }
    role() {
        return (0, server_role_1.serverRoleOf)(this.config);
    }
    internetUrl() {
        return (this.config?.get(server_role_1.CLOCK_INTERNET_URL_CONFIG_KEY) ?? '').trim();
    }
    async settings() {
        const now = this.nowMs();
        if (this.settingsCache && now - this.settingsCache.at < SETTINGS_TTL_MS) {
            return this.settingsCache.value;
        }
        let value = exports.CLOCK_DEFAULTS;
        try {
            const effective = await this.appSettings.resolveEffective({
                companyId: null,
                branchId: null,
                deviceId: null,
                userId: null,
            });
            const byKey = new Map(effective.map((item) => [item.asdKey, item.value]));
            value = readClockSettings((key) => byKey.get(key) ?? null);
        }
        catch (error) {
            this.logger.warn(`Clock settings not read, using ${exports.CLOCK_DEFAULTS.check}: ${describe(error)}`);
        }
        this.settingsCache = { at: now, value };
        return value;
    }
    async judgePcTime(p) {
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
        const kind = p.at === 'LOGIN' ? 'PC_LOGIN' : 'PC_SAVE';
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
            code: clock_errors_1.CLOCK_ERR.SKEW,
            source: 'pc',
            message,
            params: {
                pcTime: (0, business_day_1.istClockSlash)(pcMs),
                serverTime: (0, business_day_1.istClockSlash)(nowMs),
                minutes: String(minutes),
            },
        };
        if (p.at === 'LOGIN') {
            (0, clock_errors_1.clockForbidden)('PC date or time is wrong', detail);
        }
        (0, clock_errors_1.clockUnprocessable)('PC date or time is wrong', detail);
    }
    async readServerClock(client, limitMinutes) {
        if (this.role() === 'LIVE') {
            return { behind: false, markAt: null, serverTime: new Date(this.nowMs()).toISOString() };
        }
        const limit = limitMinutes ?? (await this.settings()).limitMinutes;
        const rows = await client.$queryRaw `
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
    async judgeServerClockAtLogin(p) {
        if (this.role() === 'LIVE') {
            return null;
        }
        const s = await this.settings();
        if (s.check === 'OFF') {
            return null;
        }
        let reading;
        try {
            reading = await this.readServerClock(this.prisma, s.limitMinutes);
        }
        catch (error) {
            this.logger.warn(`Server clock mark not read at login: ${describe(error)}: not judged`);
            return null;
        }
        if (!reading.behind || !reading.markAt) {
            return null;
        }
        const markAt = new Date(reading.markAt);
        const serverNow = new Date(reading.serverTime);
        const event = {
            kind: 'SERVER_BEHIND',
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
                code: clock_errors_1.CLOCK_ERR.BEHIND_LAST_ENTRY,
                markAt: (0, business_day_1.istIso)(markAt),
                serverTime: (0, business_day_1.istIso)(serverNow),
            };
        }
        await this.logEvent({ ...event, action: 'REFUSED' });
        return (0, clock_errors_1.clockForbidden)('Server clock went back', {
            field: 'serverTime',
            code: clock_errors_1.CLOCK_ERR.BEHIND_LAST_ENTRY,
            message: `The server's clock (${serverNow.toISOString()}) is behind work already saved at ` +
                `${markAt.toISOString()}: a SUPER ADMIN must clear the stop`,
            params: { serverTime: (0, business_day_1.istClockSlash)(serverNow), markAt: (0, business_day_1.istClockSlash)(markAt) },
        });
    }
    async raiseMark(source) {
        if (this.role() === 'LIVE') {
            return;
        }
        const now = this.nowMs();
        if (Math.abs(now - this.lastRaiseAt) < RAISE_THROTTLE_MS) {
            return;
        }
        this.lastRaiseAt = now;
        try {
            await this.prisma.$executeRaw `
        INSERT INTO public.server_clock_mark (scm_key, scm_last_seen_at, scm_last_source)
        VALUES ('SITE', now(), ${source})
        ON CONFLICT (scm_key) DO UPDATE
           SET scm_last_seen_at = now(),
               scm_last_source  = EXCLUDED.scm_last_source,
               scm_modified_on  = now()
         WHERE server_clock_mark.scm_last_seen_at < now() - interval '1 minute'`;
        }
        catch (error) {
            this.logger.warn(`Server clock mark not raised (${source}): ${describe(error)}`);
        }
    }
    async checkInternetTime(p) {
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
            kind: 'INTERNET',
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
        (0, clock_errors_1.clockForbidden)('Server clock is wrong', {
            field: 'serverTime',
            code: clock_errors_1.CLOCK_ERR.SKEW,
            source: 'internet',
            message: `The shop server's clock is ${minutes} minutes off internet time (limit ${s.limitMinutes})`,
            params: {
                serverTime: (0, business_day_1.istClockSlash)(nowMs),
                internetTime: (0, business_day_1.istClockSlash)(internetMs),
                minutes: String(minutes),
            },
        });
    }
    async internetReading(url) {
        const now = this.nowMs();
        if (this.internetCache && now - this.internetCache.at < INTERNET_TTL_MS) {
            return this.internetCache.reading;
        }
        const reading = await this.measureInternet(url);
        this.internetCache = { at: this.nowMs(), reading };
        return reading;
    }
    async measureInternet(url) {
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
            }
            catch (error) {
                const code = error?.code;
                if (!insecure && typeof code === 'string' && CERT_DATE_ERRORS.has(code)) {
                    this.logger.warn(`Internet time: ${code} from ${url}; retrying once without the certificate check`);
                    continue;
                }
                this.logger.warn(`Internet time: no answer from ${url} (${describe(error)}): skipped`);
                return null;
            }
        }
        return null;
    }
    fetchTime(url, insecure) {
        return new Promise((resolve, reject) => {
            let target;
            try {
                target = new URL(url);
            }
            catch (error) {
                reject(error instanceof Error ? error : new Error(String(error)));
                return;
            }
            const isHttps = target.protocol === 'https:';
            const options = {
                method: 'GET',
                timeout: INTERNET_TIMEOUT_MS,
                headers: { accept: 'application/json' },
                ...(isHttps ? { rejectUnauthorized: !insecure } : {}),
            };
            const request = (isHttps ? https : http).request(target, options, (response) => {
                let body = '';
                response.setEncoding('utf8');
                response.on('data', (chunk) => {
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
    async reset(p) {
        if (!(await (0, super_admin_1.callerIsSuperAdmin)(this.prisma, p.userId))) {
            (0, clock_errors_1.clockForbidden)('Not allowed', {
                field: 'userId',
                code: clock_errors_1.CLOCK_ERR.RESET_NOT_SUPER_ADMIN,
                message: 'Only a SUPER ADMIN may clear a clock stop',
            });
        }
        const reason = (p.reason ?? '').trim();
        if (reason.length < 10) {
            (0, clock_errors_1.clockUnprocessable)('Reason needed', {
                field: 'reason',
                code: clock_errors_1.CLOCK_ERR.RESET_REASON_REQUIRED,
                message: 'The reason must be at least 10 letters',
            });
        }
        if (this.role() === 'LIVE') {
            return { markBefore: null, markAfter: null, serverTime: (0, business_day_1.istIso)(this.nowMs()) };
        }
        const [before] = await this.prisma.$queryRaw `
      SELECT scm_last_seen_at AS mark FROM public.server_clock_mark WHERE scm_key = 'SITE'`;
        const [after] = await this.prisma.$queryRaw `
      INSERT INTO public.server_clock_mark (scm_key, scm_last_seen_at, scm_last_source, scm_reset_on, scm_reset_by)
      VALUES ('SITE', now(), 'RESET', now(), ${uuidOrNull(p.userId)}::uuid)
      ON CONFLICT (scm_key) DO UPDATE
         SET scm_last_seen_at = now(),
             scm_last_source  = 'RESET',
             scm_reset_on     = now(),
             scm_reset_by     = EXCLUDED.scm_reset_by,
             scm_modified_on  = now()
      RETURNING scm_last_seen_at AS mark, now() AS now`;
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
            markBefore: markBefore ? (0, business_day_1.istIso)(markBefore) : null,
            markAfter: (0, business_day_1.istIso)(after.mark),
            serverTime: (0, business_day_1.istIso)(after.now),
        };
    }
    async logEvent(e) {
        const line = `clock ${e.kind} ${e.action}${e.mode ? ` (${e.mode})` : ''} ` +
            `user=${e.loginName ?? e.userId ?? '-'} skew=${e.skewSeconds ?? '-'}s route=${e.route ?? '-'}`;
        if (e.action === 'REFUSED' || e.action === 'WARNED') {
            this.logger.warn(line);
        }
        else {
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
        }
        catch (error) {
            this.logger.warn(`clock_event not written (${e.kind} ${e.action}): ${describe(error)}`);
        }
    }
    scopeOf(p) {
        const ctx = this.requestContext;
        return {
            userId: p.userId ?? ctx?.getUserId() ?? null,
            loginName: p.loginName ?? null,
            deviceId: p.deviceId ?? ctx?.getDeviceId() ?? null,
            companyId: p.companyId ?? ctx?.getCompanyId() ?? null,
            branchId: p.branchId ?? ctx?.getWorkBranchId() ?? null,
        };
    }
};
exports.ClockService = ClockService;
exports.ClockService = ClockService = ClockService_1 = __decorate([
    (0, common_1.Injectable)(),
    __param(2, (0, common_1.Optional)()),
    __param(3, (0, common_1.Optional)()),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        app_setting_value_service_1.AppSettingValueService,
        config_1.ConfigService,
        request_context_service_1.RequestContextService])
], ClockService);
function readClockSettings(valueOf) {
    const check = (valueOf(exports.CLOCK_SETTING_KEYS.CHECK) ?? '').trim().toUpperCase();
    const limit = Number.parseInt((valueOf(exports.CLOCK_SETTING_KEYS.LIMIT_MINUTES) ?? '').trim(), 10);
    const internet = (valueOf(exports.CLOCK_SETTING_KEYS.INTERNET_CHECK) ?? '').trim().toLowerCase();
    return {
        check: check === 'OFF' || check === 'WARN' || check === 'BLOCK' ? check : exports.CLOCK_DEFAULTS.check,
        limitMinutes: Number.isInteger(limit) && limit >= 1 && limit <= 120 ? limit : exports.CLOCK_DEFAULTS.limitMinutes,
        internetCheck: internet === 'false' || internet === '0' || internet === 'no' || internet === 'off'
            ? false
            : internet === 'true' || internet === '1' || internet === 'yes' || internet === 'on'
                ? true
                : exports.CLOCK_DEFAULTS.internetCheck,
    };
}
function remoteTimeOf(fetched) {
    try {
        const parsed = JSON.parse(fetched.body);
        const epoch = parsed?.data?.epochMs ?? parsed?.epochMs;
        if (typeof epoch === 'number' && Number.isFinite(epoch)) {
            return epoch;
        }
    }
    catch {
    }
    if (fetched.dateHeader) {
        const ms = Date.parse(fetched.dateHeader);
        if (!Number.isNaN(ms)) {
            return ms;
        }
    }
    return null;
}
function describe(error) {
    return error instanceof Error ? error.message : String(error);
}
//# sourceMappingURL=clock.service.js.map