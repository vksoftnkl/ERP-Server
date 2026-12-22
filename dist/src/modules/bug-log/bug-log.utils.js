"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SERVER_ROLE_ENV = exports.NUL_MARK = exports.STRIP_LIMITS = exports.SECRET_MASK = void 0;
exports.isUuid = isUuid;
exports.uuidOrNull = uuidOrNull;
exports.cut = cut;
exports.textOrNull = textOrNull;
exports.resolveBugLogSource = resolveBugLogSource;
exports.isSecretKey = isSecretKey;
exports.stripSecrets = stripSecrets;
exports.capJson = capJson;
exports.stripUrlSecrets = stripUrlSecrets;
exports.detailUrl = detailUrl;
exports.maskPath = maskPath;
exports.maskForKey = maskForKey;
exports.routeLabel = routeLabel;
exports.errorMessageOf = errorMessageOf;
exports.prismaSafeMessage = prismaSafeMessage;
exports.buildErrorRecord = buildErrorRecord;
exports.withoutNul = withoutNul;
exports.escapeLike = escapeLike;
exports.checkKey = checkKey;
exports.brokenKey = brokenKey;
exports.checkHitsOf = checkHitsOf;
exports.accYearStartIst = accYearStartIst;
exports.istTodayAt = istTodayAt;
exports.dueTrigger = dueTrigger;
exports.nextNightlyAt = nextNightlyAt;
exports.istText = istText;
exports.nightlyHourOf = nightlyHourOf;
exports.bugCaptureRoleOf = bugCaptureRoleOf;
exports.bugCaptureRoleFromText = bugCaptureRoleFromText;
exports.bugCaptureOn = bugCaptureOn;
exports.accYearLabelOf = accYearLabelOf;
exports.insideCheckWindow = insideCheckWindow;
exports.moreKey = moreKey;
exports.capHits = capHits;
exports.bugChecksEnabled = bugChecksEnabled;
exports.errorText = errorText;
const node_os_1 = require("node:os");
const bug_log_constants_1 = require("./bug-log.constants");
const IST_OFFSET_MS = 330 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function isUuid(value) {
    return typeof value === 'string' && UUID.test(value);
}
function uuidOrNull(value) {
    return isUuid(value) ? value.toLowerCase() : null;
}
function cut(value, max) {
    return value.length > max ? value.slice(0, max) : value;
}
function textOrNull(value, max) {
    if (value === null || value === undefined) {
        return null;
    }
    const text = (typeof value === 'string' ? value : String(value)).trim();
    return text.length > 0 ? cut(text, max) : null;
}
function resolveBugLogSource(env, databaseUrl, host = (0, node_os_1.hostname)()) {
    const configured = env.BUG_LOG_SOURCE?.trim();
    if (configured) {
        return cut(configured, bug_log_constants_1.BUG_COL.source);
    }
    let database = '';
    if (databaseUrl) {
        try {
            database = decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, ''));
        }
        catch {
            database = '';
        }
    }
    const name = (host || 'server').trim().toLowerCase();
    return cut(database ? `${name}/${database}` : name, bug_log_constants_1.BUG_COL.source);
}
const SECRET_WORDS = new Set([
    'password',
    'passwd',
    'passphrase',
    'passcode',
    'pwd',
    'pin',
    'mpin',
    'otp',
    'token',
    'jwt',
    'authorization',
    'cookie',
    'secret',
    'key',
    'apikey',
    'appkey',
    'privatekey',
    'accesskey',
    'secretkey',
    'credential',
    'signature',
    'hmac',
]);
exports.SECRET_MASK = '[removed]';
function isSecretKey(key) {
    const words = key
        .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
        .split(/[^A-Za-z0-9]+/)
        .filter(Boolean)
        .map((word) => word.toLowerCase());
    return words.some((word) => SECRET_WORDS.has(word) || SECRET_WORDS.has(word.replace(/s$/, '')));
}
exports.STRIP_LIMITS = {
    nodes: 5000,
    chars: 64_000,
    keys: 200,
    items: 200,
    string: 8000,
};
function stripSecrets(value, depth = 0, budget = { nodes: exports.STRIP_LIMITS.nodes, chars: exports.STRIP_LIMITS.chars }) {
    if (value === null || value === undefined) {
        return value ?? null;
    }
    if (depth > 8) {
        return '[too deep]';
    }
    if (budget.nodes <= 0) {
        return '[cut]';
    }
    budget.nodes -= 1;
    if (typeof value === 'string') {
        if (budget.chars <= 0) {
            return '[cut]';
        }
        const keep = Math.min(value.length, exports.STRIP_LIMITS.string, budget.chars);
        budget.chars -= keep;
        return keep < value.length ? `${value.slice(0, keep)}[${value.length - keep} more characters]` : value;
    }
    if (Array.isArray(value)) {
        const items = value.slice(0, exports.STRIP_LIMITS.items).map((item) => stripSecrets(item, depth + 1, budget));
        return value.length > exports.STRIP_LIMITS.items ? [...items, `[${value.length - exports.STRIP_LIMITS.items} more]`] : items;
    }
    if (typeof value === 'bigint') {
        return value.toString();
    }
    if (value instanceof Date) {
        return Number.isNaN(value.getTime()) ? null : value.toISOString();
    }
    if (typeof value === 'object') {
        if (Buffer.isBuffer(value)) {
            return `[${value.length} bytes]`;
        }
        const out = {};
        let read = 0;
        let more = 0;
        for (const key in value) {
            if (!Object.prototype.hasOwnProperty.call(value, key)) {
                continue;
            }
            if (read >= exports.STRIP_LIMITS.keys) {
                more += 1;
                if (more >= 10_000) {
                    break;
                }
                continue;
            }
            read += 1;
            const item = value[key];
            out[key] = isSecretKey(key) ? exports.SECRET_MASK : stripSecrets(item, depth + 1, budget);
        }
        if (more > 0) {
            out['[more keys]'] = more >= 10_000 ? '10000 or more' : more;
        }
        return out;
    }
    if (typeof value === 'function' || typeof value === 'symbol') {
        return undefined;
    }
    return value;
}
function capJson(value, maxChars) {
    let json;
    try {
        json = JSON.stringify(value);
    }
    catch {
        return '[not serialisable]';
    }
    if (json === undefined || json.length <= maxChars) {
        return value;
    }
    return { truncated: true, size: json.length, preview: json.slice(0, Math.min(4000, maxChars)) };
}
function stripUrlSecrets(url) {
    const at = url.indexOf('?');
    if (at < 0) {
        return url;
    }
    const params = new URLSearchParams(url.slice(at + 1));
    for (const key of [...params.keys()]) {
        if (isSecretKey(key)) {
            params.set(key, exports.SECRET_MASK);
        }
    }
    const query = params.toString();
    return query ? `${url.slice(0, at)}?${query}` : url.slice(0, at);
}
function detailUrl(routePath, url) {
    const at = url.indexOf('?');
    const query = at < 0 ? '' : stripUrlSecrets(`?${url.slice(at + 1)}`);
    const path = routePath ?? maskPath(at < 0 ? url : url.slice(0, at));
    return `${path}${query === '?' ? '' : query}`;
}
function maskPath(path) {
    return path
        .split('/')
        .map((segment) => {
        if (UUID.test(segment)) {
            return ':id';
        }
        if (/^\d+$/.test(segment)) {
            return ':n';
        }
        if (segment.length >= 16 && /\d/.test(segment)) {
            return ':value';
        }
        return segment;
    })
        .join('/');
}
function maskForKey(message) {
    return message
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
        .replace(/"[^"\n]*"/g, '"?"')
        .replace(/'[^'\n]*'/g, "'?'")
        .replace(/\b[0-9a-f]{16,}\b/gi, ':hex')
        .replace(/\d+(\.\d+)?/g, '#')
        .replace(/\s+/g, ' ')
        .trim();
}
function routeLabel(method, routePath, url) {
    const path = (routePath ?? maskPath(url.split('?')[0] ?? ''))
        .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
        .replace(/^\/?api\/v\d+\//i, '')
        .replace(/^\//, '');
    return cut(`${method.toUpperCase()} ${path}`.trim(), bug_log_constants_1.BUG_COL.route);
}
function errorMessageOf(exception) {
    const raw = (() => {
        if (exception && typeof exception === 'object') {
            const response = exception.getResponse?.();
            if (response && typeof response === 'object') {
                const errors = response.errors;
                const first = Array.isArray(errors) ? errors[0] : undefined;
                if (first && typeof first.message === 'string' && first.message) {
                    return first.message;
                }
                const message = response.message;
                if (typeof message === 'string' && message) {
                    return message;
                }
            }
            const message = exception.message;
            if (typeof message === 'string' && message) {
                return isPrismaClientError(exception) ? prismaSafeMessage(message) : message;
            }
        }
        if (typeof exception === 'string' && exception) {
            return exception;
        }
        return 'Internal server error';
    })();
    return cut(raw.replace(/\s+/g, ' ').trim() || 'Internal server error', bug_log_constants_1.BUG_MESSAGE_MAX);
}
function isPrismaClientError(exception) {
    return exception instanceof Error && /^PrismaClient[A-Za-z]*Error$/.test(exception.name);
}
function prismaSafeMessage(message) {
    const lines = message
        .split('\n')
        .map((line) => line.trim())
        .filter(Boolean);
    return lines.length > 0 ? lines[lines.length - 1] : message.trim();
}
function storableMessage(exception) {
    if (exception instanceof Error) {
        return isPrismaClientError(exception) ? prismaSafeMessage(exception.message ?? '') : (exception.message ?? '');
    }
    return safeString(exception);
}
function storableStack(exception) {
    if (!(exception instanceof Error) || !exception.stack) {
        return null;
    }
    if (!isPrismaClientError(exception)) {
        return exception.stack;
    }
    const frames = exception.stack.split('\n').filter((line) => /^\s+at\s/.test(line));
    return [`${exception.name}: ${prismaSafeMessage(exception.message ?? '')}`, ...frames].join('\n');
}
function driverCodeOf(exception) {
    if (exception && typeof exception === 'object') {
        const code = exception.code;
        if (typeof code === 'string' && /^[A-Z0-9_]{2,40}$/i.test(code)) {
            return code;
        }
    }
    return null;
}
function buildErrorRecord(input) {
    const request = input.request ?? {};
    const method = typeof request.method === 'string' ? request.method : 'GET';
    const url = typeof request.originalUrl === 'string'
        ? request.originalUrl
        : typeof request.url === 'string'
            ? request.url
            : '';
    const routePath = typeof request.route?.path === 'string' ? request.route.path : null;
    const route = routeLabel(method, routePath, url);
    const code = cut(input.code?.trim() || 'INTERNAL_ERROR', bug_log_constants_1.BUG_COL.code);
    const message = errorMessageOf(input.exception);
    const companyId = uuidOrNull(request.contextScope?.company_id ?? request.user?.company_id);
    const key = cut(`${route}|${code}|${companyId ?? '-'}|${cut(maskForKey(message), 600)}`, bug_log_constants_1.BUG_KEY_MAX);
    const client = request.clientInfo ?? null;
    const exception = input.exception;
    const error = exception instanceof Error
        ? {
            name: exception.name,
            message: cut(storableMessage(exception), 4000),
            code: driverCodeOf(exception),
            meta: capJson(stripSecrets(exception.meta ?? null), 4000),
        }
        : { name: typeof exception, message: cut(storableMessage(exception), 4000), code: driverCodeOf(exception) };
    const stack = storableStack(exception);
    const details = {
        status: input.statusCode,
        method,
        url: cut(detailUrl(routePath, url), 2000),
        route: routePath,
        params: capJson(stripSecrets(request.params ?? null), 4000),
        query: capJson(stripSecrets(request.query ?? null), 8000),
        body: capJson(stripSecrets(request.body ?? null), 32_000),
        error,
        stack: stack ? cut(stack, 8000) : null,
        client: client ? stripSecrets(client) : null,
        ip: typeof request.ip === 'string' ? request.ip : null,
    };
    return withoutNul({
        source: input.source,
        companyId,
        branchId: uuidOrNull(request.contextScope?.branch_id ?? request.user?.branch_id),
        code,
        key,
        message,
        route,
        userId: uuidOrNull(request.user?.sub),
        deviceId: uuidOrNull(request.user?.device_id),
        appVersion: textOrNull(client?.version, bug_log_constants_1.BUG_COL.appVersion),
        details,
    });
}
exports.NUL_MARK = '\u2400';
function withoutNul(value) {
    return clean(value, 0);
}
function clean(value, depth) {
    if (typeof value === 'string') {
        return value.includes('\u0000') ? value.replace(/\u0000/g, exports.NUL_MARK) : value;
    }
    if (depth > 32 || value === null || typeof value !== 'object') {
        return value;
    }
    if (Array.isArray(value)) {
        return value.map((item) => clean(item, depth + 1));
    }
    const proto = Object.getPrototypeOf(value);
    if (proto !== Object.prototype && proto !== null) {
        return value;
    }
    const out = {};
    for (const [key, item] of Object.entries(value)) {
        out[clean(key, depth + 1)] = clean(item, depth + 1);
    }
    return out;
}
function escapeLike(text) {
    return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}
function safeString(value) {
    try {
        return typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
    }
    catch {
        return String(value);
    }
}
function checkKey(code, companyId, docType, docId) {
    return cut(`${code}|${companyId ?? ''}|${docType ?? ''}|${docId ?? ''}`, bug_log_constants_1.BUG_KEY_MAX);
}
function brokenKey(code) {
    return cut(code, bug_log_constants_1.BUG_KEY_MAX);
}
function checkHitsOf(code, rows) {
    const byKey = new Map();
    for (const row of rows) {
        const companyId = uuidOrNull(row.company_id);
        const docType = textOrNull(row.doc_type, bug_log_constants_1.BUG_COL.docType);
        const docId = textOrNull(row.doc_id, bug_log_constants_1.BUG_COL.docId);
        const key = checkKey(code, companyId, docType, docId);
        if (byKey.has(key)) {
            continue;
        }
        byKey.set(key, {
            key,
            companyId,
            branchId: uuidOrNull(row.branch_id),
            docType,
            docId,
            docAccYear: textOrNull(row.doc_acc_year, bug_log_constants_1.BUG_COL.docAccYear),
            docNo: textOrNull(row.doc_no, bug_log_constants_1.BUG_COL.docNo),
            userId: uuidOrNull(row.user_id),
            message: textOrNull(row.message, bug_log_constants_1.BUG_MESSAGE_MAX) ?? `Check ${code} found this.`,
            detail: row.detail === undefined ? null : capJson(row.detail, 32_000),
        });
    }
    return [...byKey.values()];
}
function accYearStartIst(now) {
    const ist = new Date(now.getTime() + IST_OFFSET_MS);
    const year = ist.getUTCMonth() + 1 >= 4 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
    return new Date(Date.UTC(year, 3, 1) - IST_OFFSET_MS);
}
function istTodayAt(now, hour) {
    const ist = new Date(now.getTime() + IST_OFFSET_MS);
    return new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), hour) - IST_OFFSET_MS);
}
function dueTrigger(input) {
    const { now, lastStartedOn } = input;
    if (input.atStartup && (lastStartedOn === null || now.getTime() - lastStartedOn.getTime() > bug_log_constants_1.BUG_STARTUP_CATCH_UP_MS)) {
        return 'STARTUP';
    }
    const slot = istTodayAt(now, input.hour);
    if (now.getTime() >= slot.getTime() && (lastStartedOn === null || lastStartedOn.getTime() < slot.getTime())) {
        return 'NIGHTLY';
    }
    return null;
}
function nextNightlyAt(now, hour) {
    const today = istTodayAt(now, hour);
    return now.getTime() < today.getTime() ? today : new Date(today.getTime() + 24 * 3_600_000);
}
function istText(value) {
    if (!value) {
        return null;
    }
    const ist = new Date(value.getTime() + IST_OFFSET_MS);
    const pad = (n) => String(n).padStart(2, '0');
    const hours = ist.getUTCHours();
    const h12 = hours % 12 === 0 ? 12 : hours % 12;
    return (`${pad(ist.getUTCDate())}-${pad(ist.getUTCMonth() + 1)}-${ist.getUTCFullYear()} ` +
        `${pad(h12)}:${pad(ist.getUTCMinutes())} ${hours < 12 ? 'AM' : 'PM'}`);
}
function nightlyHourOf(raw, fallback) {
    const value = Number(raw?.trim());
    return raw?.trim() && Number.isInteger(value) && value >= 0 && value <= 23 ? value : fallback;
}
exports.SERVER_ROLE_ENV = 'SERVER_ROLE';
function bugCaptureRoleOf(config) {
    const raw = config?.get(exports.SERVER_ROLE_ENV);
    return bugCaptureRoleFromText(typeof raw === 'string' ? raw : undefined);
}
function bugCaptureRoleFromText(raw) {
    const value = raw?.trim().toUpperCase() ?? '';
    return value === 'SITE' || value === 'LIVE' ? value : 'NONE';
}
function bugCaptureOn(config) {
    return bugCaptureRoleOf(config) === 'SITE';
}
function accYearLabelOf(at) {
    const ist = new Date(at.getTime() + IST_OFFSET_MS);
    const year = ist.getUTCMonth() + 1 >= 4 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
    return `${year}-${year + 1}`;
}
function insideCheckWindow(docAccYear, windowYear) {
    return docAccYear === null || docAccYear.trim() === '' || docAccYear.trim() >= windowYear;
}
function moreKey(code, companyId) {
    return cut(`${code}|${companyId ?? ''}|MORE|`, bug_log_constants_1.BUG_KEY_MAX);
}
function capHits(code, title, hits, max) {
    if (hits.length <= max) {
        return [...hits];
    }
    const sorted = [...hits].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
    const kept = sorted.slice(0, max);
    const overByCompany = new Map();
    for (const hit of sorted.slice(max)) {
        overByCompany.set(hit.companyId, (overByCompany.get(hit.companyId) ?? 0) + 1);
    }
    const more = [...overByCompany.entries()].map(([companyId, count]) => ({
        key: moreKey(code, companyId),
        companyId,
        branchId: null,
        docType: null,
        docId: null,
        docAccYear: null,
        docNo: null,
        userId: null,
        message: cut(`Check ${code} (${title}) found ${count} more problem(s) here; only the first ${max} of the rule are listed one by one. Fix these, then Run checks now to see the rest.`, bug_log_constants_1.BUG_MESSAGE_MAX),
        detail: { more: count, listed: max, total: hits.length },
    }));
    return [...kept, ...more];
}
function bugChecksEnabled(raw) {
    return !['0', 'false', 'no', 'off'].includes((raw ?? '').trim().toLowerCase());
}
function errorText(error) {
    const text = error instanceof Error ? error.message : safeString(error);
    return cut(text.replace(/\s+/g, ' ').trim() || 'unknown error', bug_log_constants_1.BUG_MESSAGE_MAX);
}
//# sourceMappingURL=bug-log.utils.js.map