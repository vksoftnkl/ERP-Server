import { hostname } from 'node:os';
import type { ConfigService } from '@nestjs/config';
import {
  BUG_COL,
  BUG_KEY_MAX,
  BUG_MESSAGE_MAX,
  BUG_STARTUP_CATCH_UP_MS,
  type BugRunTrigger,
} from './bug-log.constants';

/**
 * Bug capture P2 — the pure parts of the Bug Log: the ERROR row built from a failed request, the
 * CHECK row built from a rule's output row, the de-dup keys, and the IST clock of the scheduler.
 * No database, no Nest: every rule here is unit-tested on its own (bug-log.utils.spec.ts).
 */

const IST_OFFSET_MS = 330 * 60_000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

export function uuidOrNull(value: unknown): string | null {
  return isUuid(value) ? value.toLowerCase() : null;
}

/** The text cut to `max` characters (no ellipsis: a column width, not a display). */
export function cut(value: string, max: number): string {
  return value.length > max ? value.slice(0, max) : value;
}

/** A non-empty trimmed string cut to `max`, else null. */
export function textOrNull(value: unknown, max: number): string | null {
  if (value === null || value === undefined) {
    return null;
  }
  const text = (typeof value === 'string' ? value : String(value)).trim();
  return text.length > 0 ? cut(text, max) : null;
}

// ─── the server's id (bl_source) ──────────────────────────────────────────────────────────

/**
 * Which server wrote a row: env BUG_LOG_SOURCE, else `<host name>/<database name>`. Stable across
 * restarts, the same for two API processes on one PC and one database (PM2 + the dev watcher
 * write one row, not two), different for two sites.
 */
export function resolveBugLogSource(
  env: Record<string, string | undefined>,
  databaseUrl: string | undefined,
  host: string = hostname(),
): string {
  const configured = env.BUG_LOG_SOURCE?.trim();
  if (configured) {
    return cut(configured, BUG_COL.source);
  }
  let database = '';
  if (databaseUrl) {
    try {
      database = decodeURIComponent(new URL(databaseUrl).pathname.replace(/^\//, ''));
    } catch {
      database = '';
    }
  }
  const name = (host || 'server').trim().toLowerCase();
  return cut(database ? `${name}/${database}` : name, BUG_COL.source);
}

// ─── secrets (plan Q4) ────────────────────────────────────────────────────────────────────

/**
 * A key holding one of these words (camelCase / snake / kebab, plural too) is stripped.
 * `key` is a whole word (review F4, 13-12): apiKey, appKey, privateKey, access_key, x-api-key — and so
 * also sortKey or settingKey, whose values are lost from the details (a lost value beats a leaked one).
 * The run-together forms (apikey, appkey …) are words of their own: no case or separator splits them.
 */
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
export const SECRET_MASK = '[removed]';

/**
 * usrPassword, witnessPin, refresh_token, x-access-token, set-cookie, otpCode, apiKey, appKey,
 * client_credentials, x-signature, hmac → true; pincode, shipping, keyword, monkey → false.
 */
export function isSecretKey(key: string): boolean {
  const words = key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.toLowerCase());
  return words.some((word) => SECRET_WORDS.has(word) || SECRET_WORDS.has(word.replace(/s$/, '')));
}

/**
 * How much of a value stripSecrets walks (review N6, 13-12): the request body of a failed request
 * may be megabytes, and the walk runs on the event loop. Past these the rest is a marker, so the
 * work is bounded BEFORE anything is stringified (capJson then caps what is stored).
 */
export const STRIP_LIMITS = {
  /** Values visited in one walk (objects, arrays, strings, numbers …). */
  nodes: 5000,
  /** Characters of string values kept in one walk. */
  chars: 64_000,
  /** Keys read from one object. */
  keys: 200,
  /** Items read from one array. */
  items: 200,
  /** Characters kept from one string. */
  string: 8000,
} as const;

interface StripBudget {
  nodes: number;
  chars: number;
}

/**
 * A deep copy with every secret key's value replaced. Depth, keys per object, items per array,
 * string length and the whole walk (STRIP_LIMITS) are capped.
 */
export function stripSecrets(
  value: unknown,
  depth = 0,
  budget: StripBudget = { nodes: STRIP_LIMITS.nodes, chars: STRIP_LIMITS.chars },
): unknown {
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
    const keep = Math.min(value.length, STRIP_LIMITS.string, budget.chars);
    budget.chars -= keep;
    return keep < value.length ? `${value.slice(0, keep)}[${value.length - keep} more characters]` : value;
  }
  if (Array.isArray(value)) {
    const items = value.slice(0, STRIP_LIMITS.items).map((item) => stripSecrets(item, depth + 1, budget));
    return value.length > STRIP_LIMITS.items ? [...items, `[${value.length - STRIP_LIMITS.items} more]`] : items;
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
    const out: Record<string, unknown> = {};
    let read = 0;
    let more = 0;
    // for…in, not Object.entries: an object with a million keys is not copied into an array first.
    for (const key in value as Record<string, unknown>) {
      if (!Object.prototype.hasOwnProperty.call(value, key)) {
        continue;
      }
      if (read >= STRIP_LIMITS.keys) {
        more += 1;
        if (more >= 10_000) {
          break;
        }
        continue;
      }
      read += 1;
      const item = (value as Record<string, unknown>)[key];
      out[key] = isSecretKey(key) ? SECRET_MASK : stripSecrets(item, depth + 1, budget);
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

/** The value as it is when its JSON stays under `maxChars`, else a marker with a preview. */
export function capJson(value: unknown, maxChars: number): unknown {
  let json: string | undefined;
  try {
    json = JSON.stringify(value);
  } catch {
    return '[not serialisable]';
  }
  if (json === undefined || json.length <= maxChars) {
    return value;
  }
  return { truncated: true, size: json.length, preview: json.slice(0, Math.min(4000, maxChars)) };
}

/** A URL with its secret query parameters replaced. */
export function stripUrlSecrets(url: string): string {
  const at = url.indexOf('?');
  if (at < 0) {
    return url;
  }
  const params = new URLSearchParams(url.slice(at + 1));
  for (const key of [...params.keys()]) {
    if (isSecretKey(key)) {
      params.set(key, SECRET_MASK);
    }
  }
  const query = params.toString();
  return query ? `${url.slice(0, at)}?${query}` : url.slice(0, at);
}

/**
 * The URL kept in an ERROR row's details (review F4, 13-12): the ROUTE PATTERN
 * (/api/v1/print-share/:token), never the path as sent — a path can carry a secret
 * (/print-share/<token>) — then the query with its secret parameters replaced. With no matched
 * route, the raw path with ids, numbers and token-like segments masked.
 */
export function detailUrl(routePath: string | null, url: string): string {
  const at = url.indexOf('?');
  const query = at < 0 ? '' : stripUrlSecrets(`?${url.slice(at + 1)}`);
  const path = routePath ?? maskPath(at < 0 ? url : url.slice(0, at));
  return `${path}${query === '?' ? '' : query}`;
}

/** A raw path's segments: uuids → :id, numbers → :n, 16+ characters with a digit → :value. */
export function maskPath(path: string): string {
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

// ─── ERROR rows ───────────────────────────────────────────────────────────────────────────

/** ids, numbers and quoted values masked, so one fault on many documents is ONE row (plan: bl_key). */
export function maskForKey(message: string): string {
  return message
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/"[^"\n]*"/g, '"?"')
    .replace(/'[^'\n]*'/g, "'?'")
    .replace(/\b[0-9a-f]{16,}\b/gi, ':hex')
    .replace(/\d+(\.\d+)?/g, '#')
    .replace(/\s+/g, ' ')
    .trim();
}

/** '/api/v1/purchase/grns/save' → 'purchase/grns/save'; ids, numbers and tokens in a raw path masked (maskPath). */
export function routeLabel(method: string, routePath: string | null, url: string): string {
  const path = (routePath ?? maskPath(url.split('?')[0] ?? ''))
    .replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi, ':id')
    .replace(/^\/?api\/v\d+\//i, '')
    .replace(/^\//, '');
  return cut(`${method.toUpperCase()} ${path}`.trim(), BUG_COL.route);
}

export interface ErrorRequestLike {
  method?: unknown;
  originalUrl?: unknown;
  url?: unknown;
  route?: { path?: unknown } | null;
  params?: unknown;
  query?: unknown;
  body?: unknown;
  ip?: unknown;
  user?: { sub?: unknown; device_id?: unknown; company_id?: unknown; branch_id?: unknown } | null;
  contextScope?: { company_id?: unknown; branch_id?: unknown } | null;
  clientInfo?: Record<string, unknown> | null;
}

export interface BugErrorRecord {
  source: string;
  companyId: string | null;
  branchId: string | null;
  code: string;
  key: string;
  message: string;
  route: string;
  userId: string | null;
  deviceId: string | null;
  appVersion: string | null;
  details: Record<string, unknown>;
}

/** The exception's own words: an HttpException's house message, else Error.message, one line. */
export function errorMessageOf(exception: unknown): string {
  const raw = (() => {
    if (exception && typeof exception === 'object') {
      const response = (exception as { getResponse?: () => unknown }).getResponse?.();
      if (response && typeof response === 'object') {
        const errors = (response as { errors?: unknown }).errors;
        const first = Array.isArray(errors) ? (errors[0] as { message?: unknown } | undefined) : undefined;
        if (first && typeof first.message === 'string' && first.message) {
          return first.message;
        }
        const message = (response as { message?: unknown }).message;
        if (typeof message === 'string' && message) {
          return message;
        }
      }
      const message = (exception as { message?: unknown }).message;
      if (typeof message === 'string' && message) {
        return isPrismaClientError(exception) ? prismaSafeMessage(message) : message;
      }
    }
    if (typeof exception === 'string' && exception) {
      return exception;
    }
    return 'Internal server error';
  })();
  return cut(raw.replace(/\s+/g, ' ').trim() || 'Internal server error', BUG_MESSAGE_MAX);
}

/** A Prisma client error (PrismaClientValidationError, …KnownRequestError …) by its class name. */
function isPrismaClientError(exception: unknown): boolean {
  return exception instanceof Error && /^PrismaClient[A-Za-z]*Error$/.test(exception.name);
}

/**
 * A Prisma client error's message, LAST line only (review F4, 13-12). Its other lines are the call
 * site and, for a PrismaClientValidationError, the call's ARGUMENTS printed with their values — a
 * credential or password being saved would land in the Bug Log. The last line is the reason
 * ("Argument `x` is missing.", "Unique constraint failed on the fields: (`y`)").
 * The app keeps Prisma's default errorFormat (its logs and other filters read the long form);
 * only what the Bug Log stores is cut.
 */
export function prismaSafeMessage(message: string): string {
  const lines = message
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.length > 0 ? lines[lines.length - 1] : message.trim();
}

/** The exception's message as the Bug Log may store it (Prisma errors: the last line). */
function storableMessage(exception: unknown): string {
  if (exception instanceof Error) {
    return isPrismaClientError(exception) ? prismaSafeMessage(exception.message ?? '') : (exception.message ?? '');
  }
  return safeString(exception);
}

/** The stack as the Bug Log may store it: a Prisma error's stack repeats its message, so only the frames are kept. */
function storableStack(exception: unknown): string | null {
  if (!(exception instanceof Error) || !exception.stack) {
    return null;
  }
  if (!isPrismaClientError(exception)) {
    return exception.stack;
  }
  const frames = exception.stack.split('\n').filter((line) => /^\s+at\s/.test(line));
  return [`${exception.name}: ${prismaSafeMessage(exception.message ?? '')}`, ...frames].join('\n');
}

/** A driver code worth keeping in the details: Prisma P2010, a SQLSTATE 23505 … */
function driverCodeOf(exception: unknown): string | null {
  if (exception && typeof exception === 'object') {
    const code = (exception as { code?: unknown }).code;
    if (typeof code === 'string' && /^[A-Z0-9_]{2,40}$/i.test(code)) {
      return code;
    }
  }
  return null;
}

/**
 * The ERROR row for one failed request (plan P2): key = route | code | message with ids and
 * numbers masked; details = the request with secrets stripped (Q4) + the error and its stack.
 * Company / branch / user / device come from the VERIFIED token only (request.user /
 * request.contextScope), never from a header nobody checked.
 */
export function buildErrorRecord(input: {
  source: string;
  exception: unknown;
  request: ErrorRequestLike;
  statusCode: number;
  code: string | null;
}): BugErrorRecord {
  const request = input.request ?? {};
  const method = typeof request.method === 'string' ? request.method : 'GET';
  const url =
    typeof request.originalUrl === 'string'
      ? request.originalUrl
      : typeof request.url === 'string'
        ? request.url
        : '';
  const routePath = typeof request.route?.path === 'string' ? request.route.path : null;
  const route = routeLabel(method, routePath, url);
  const code = cut(input.code?.trim() || 'INTERNAL_ERROR', BUG_COL.code);
  const message = errorMessageOf(input.exception);
  const companyId = uuidOrNull(request.contextScope?.company_id ?? request.user?.company_id);
  // Review F9 (13-12): the company is part of the key, as in a CHECK key — the same fault in company
  // B is B's own row, never a bump of company A's row that B cannot see.
  const key = cut(`${route}|${code}|${companyId ?? '-'}|${cut(maskForKey(message), 600)}`, BUG_KEY_MAX);
  const client = request.clientInfo ?? null;
  const exception = input.exception;
  const error =
    exception instanceof Error
      ? {
          name: exception.name,
          message: cut(storableMessage(exception), 4000),
          code: driverCodeOf(exception),
          meta: capJson(stripSecrets((exception as { meta?: unknown }).meta ?? null), 4000),
        }
      : { name: typeof exception, message: cut(storableMessage(exception), 4000), code: driverCodeOf(exception) };
  const stack = storableStack(exception);
  const details: Record<string, unknown> = {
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
  // A NUL in the request (a%00b) is often WHY it failed, and Postgres refuses it in text and jsonb:
  // left in, the row itself would fail to write. Every text of the record loses it.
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
    appVersion: textOrNull(client?.version, BUG_COL.appVersion),
    details,
  });
}

/** What a NUL becomes in a Bug Log text: U+2400 (␀), so Copy details still shows where it was. */
export const NUL_MARK = '\u2400';

/**
 * The value with every NUL (U+0000) replaced by NUL_MARK — in strings, in object keys and values,
 * in arrays, at any depth. Postgres stores no NUL in text or jsonb ("invalid byte sequence" /
 * "unsupported Unicode escape sequence"), so a row holding one is refused. Only plain JSON values
 * are walked (the record is built from them); anything else is returned as it is.
 */
export function withoutNul<T>(value: T): T {
  return clean(value, 0) as T;
}

function clean(value: unknown, depth: number): unknown {
  if (typeof value === 'string') {
    // eslint-disable-next-line no-control-regex
    return value.includes('\u0000') ? value.replace(/\u0000/g, NUL_MARK) : value;
  }
  if (depth > 32 || value === null || typeof value !== 'object') {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => clean(item, depth + 1));
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  if (proto !== Object.prototype && proto !== null) {
    return value;
  }
  const out: Record<string, unknown> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    out[clean(key, depth + 1) as string] = clean(item, depth + 1);
  }
  return out;
}

/**
 * A search text for `ILIKE '%' || text || '%'`: its LIKE wildcards (% and _) and the escape
 * character itself (\, ILIKE's default ESCAPE) are escaped, so "%" finds a literal percent
 * instead of every row.
 */
export function escapeLike(text: string): string {
  return text.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

function safeString(value: unknown): string {
  try {
    return typeof value === 'string' ? value : (JSON.stringify(value) ?? String(value));
  } catch {
    return String(value);
  }
}

// ─── CHECK rows ───────────────────────────────────────────────────────────────────────────

/** One output row of a rule, as the contract names its columns (P1 Bug_Checks.sql header). */
export interface RuleOutputRow {
  company_id?: unknown;
  branch_id?: unknown;
  doc_type?: unknown;
  doc_id?: unknown;
  doc_acc_year?: unknown;
  doc_no?: unknown;
  user_id?: unknown;
  message?: unknown;
  detail?: unknown;
}

export interface CheckHit {
  key: string;
  companyId: string | null;
  branchId: string | null;
  docType: string | null;
  docId: string | null;
  docAccYear: string | null;
  docNo: string | null;
  userId: string | null;
  message: string;
  detail: unknown;
}

/** The de-dup key of a CHECK row: code|company|doc type|doc id (found by key alone, any bl_source: review F14). */
export function checkKey(code: string, companyId: string | null, docType: string | null, docId: string | null): string {
  return cut(`${code}|${companyId ?? ''}|${docType ?? ''}|${docId ?? ''}`, BUG_KEY_MAX);
}

/** The CHECK_BROKEN row's key: the rule code alone. */
export function brokenKey(code: string): string {
  return cut(code, BUG_KEY_MAX);
}

/** Every row of one rule as hits, the same key once (the first row wins). */
export function checkHitsOf(code: string, rows: readonly RuleOutputRow[]): CheckHit[] {
  const byKey = new Map<string, CheckHit>();
  for (const row of rows) {
    const companyId = uuidOrNull(row.company_id);
    const docType = textOrNull(row.doc_type, BUG_COL.docType);
    const docId = textOrNull(row.doc_id, BUG_COL.docId);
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
      docAccYear: textOrNull(row.doc_acc_year, BUG_COL.docAccYear),
      docNo: textOrNull(row.doc_no, BUG_COL.docNo),
      userId: uuidOrNull(row.user_id),
      message: textOrNull(row.message, BUG_MESSAGE_MAX) ?? `Check ${code} found this.`,
      detail: row.detail === undefined ? null : capJson(row.detail, 32_000),
    });
  }
  return [...byKey.values()];
}

// ─── the IST clock (scheduler + rule $1) ──────────────────────────────────────────────────

/** 01/04 00:00 IST of the accounting year `now` falls in (the rules' $1, plan Q3). */
export function accYearStartIst(now: Date): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCMonth() + 1 >= 4 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  return new Date(Date.UTC(year, 3, 1) - IST_OFFSET_MS);
}

/** Today's (IST date) `hour`:00 IST as an instant. */
export function istTodayAt(now: Date, hour: number): Date {
  const ist = new Date(now.getTime() + IST_OFFSET_MS);
  return new Date(
    Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate(), hour) - IST_OFFSET_MS,
  );
}

/**
 * Which run is due now, if any (plan P2 schedule):
 *  - at startup, STARTUP when the last run started over 20 h ago (or there never was one);
 *  - NIGHTLY when it is past today's `hour`:00 IST and no run started since then.
 */
export function dueTrigger(input: {
  now: Date;
  lastStartedOn: Date | null;
  hour: number;
  atStartup: boolean;
}): BugRunTrigger | null {
  const { now, lastStartedOn } = input;
  if (input.atStartup && (lastStartedOn === null || now.getTime() - lastStartedOn.getTime() > BUG_STARTUP_CATCH_UP_MS)) {
    return 'STARTUP';
  }
  const slot = istTodayAt(now, input.hour);
  if (now.getTime() >= slot.getTime() && (lastStartedOn === null || lastStartedOn.getTime() < slot.getTime())) {
    return 'NIGHTLY';
  }
  return null;
}

/** The next nightly slot after `now`: today's `hour`:00 IST, else tomorrow's. */
export function nextNightlyAt(now: Date, hour: number): Date {
  const today = istTodayAt(now, hour);
  return now.getTime() < today.getTime() ? today : new Date(today.getTime() + 24 * 3_600_000);
}

/** 'DD-MM-YYYY hh:mm AM' in IST (house: 12-hour times), null for null. */
export function istText(value: Date | null | undefined): string | null {
  if (!value) {
    return null;
  }
  const ist = new Date(value.getTime() + IST_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, '0');
  const hours = ist.getUTCHours();
  const h12 = hours % 12 === 0 ? 12 : hours % 12;
  return (
    `${pad(ist.getUTCDate())}-${pad(ist.getUTCMonth() + 1)}-${ist.getUTCFullYear()} ` +
    `${pad(h12)}:${pad(ist.getUTCMinutes())} ${hours < 12 ? 'AM' : 'PM'}`
  );
}

/** env BUG_CHECK_HOUR (0..23), else 2. */
export function nightlyHourOf(raw: string | undefined, fallback: number): number {
  const value = Number(raw?.trim());
  return raw?.trim() && Number.isInteger(value) && value >= 0 && value <= 23 ? value : fallback;
}

/**
 * What this server is FOR THE BUG LOG (owner 13-12, review F1): the SERVER_ROLE value as written,
 * not the txn date rule's reading of it (missing = SITE there, clock/server-role.ts, untouched).
 *   SITE — written explicitly: bug capture works (error hook, scheduler, Run checks now, Mark
 *          fixed, the Bug_Checks.sql seed);
 *   LIVE — the online copy: none of it;
 *   NONE — not set (or not SITE / LIVE): none of it either, so a VPS installed without the setting
 *          writes nothing.
 */
export type BugCaptureRole = 'SITE' | 'LIVE' | 'NONE';

export const SERVER_ROLE_ENV = 'SERVER_ROLE';

export function bugCaptureRoleOf(config: Pick<ConfigService, 'get'> | null | undefined): BugCaptureRole {
  const raw = config?.get<string>(SERVER_ROLE_ENV);
  return bugCaptureRoleFromText(typeof raw === 'string' ? raw : undefined);
}

export function bugCaptureRoleFromText(raw: string | undefined): BugCaptureRole {
  const value = raw?.trim().toUpperCase() ?? '';
  return value === 'SITE' || value === 'LIVE' ? value : 'NONE';
}

/** Bug capture is on only where SERVER_ROLE=SITE is written. */
export function bugCaptureOn(config: Pick<ConfigService, 'get'> | null | undefined): boolean {
  return bugCaptureRoleOf(config) === 'SITE';
}

/** '2026-2027': the accounting year (April–March, IST) an instant falls in — the label of acc_year columns. */
export function accYearLabelOf(at: Date): string {
  const ist = new Date(at.getTime() + IST_OFFSET_MS);
  const year = ist.getUTCMonth() + 1 >= 4 ? ist.getUTCFullYear() : ist.getUTCFullYear() - 1;
  return `${year}-${year + 1}`;
}

/**
 * Review F7 (owner 13-12): may this run close an open CHECK row its rule no longer returns? Only
 * when the rule could have returned it: a row with no document year (a master rule) or whose
 * document year is the window's year or later. A row of an earlier year stays as it is — the
 * year change is not a fix.
 */
export function insideCheckWindow(docAccYear: string | null, windowYear: string): boolean {
  return docAccYear === null || docAccYear.trim() === '' || docAccYear.trim() >= windowYear;
}

/** The key of a rule's "and N more" row for one company (review F5 hit cap). */
export function moreKey(code: string, companyId: string | null): string {
  return cut(`${code}|${companyId ?? ''}|MORE|`, BUG_KEY_MAX);
}

/**
 * Review F5 (13-12): at most `max` hits of one rule are rows of their own; the rest become ONE
 * "and N more" row per company. The hits are taken in key order, so the same ones are kept from
 * run to run (rules have no ORDER BY).
 */
export function capHits(code: string, title: string, hits: readonly CheckHit[], max: number): CheckHit[] {
  if (hits.length <= max) {
    return [...hits];
  }
  const sorted = [...hits].sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
  const kept = sorted.slice(0, max);
  const overByCompany = new Map<string | null, number>();
  for (const hit of sorted.slice(max)) {
    overByCompany.set(hit.companyId, (overByCompany.get(hit.companyId) ?? 0) + 1);
  }
  const more: CheckHit[] = [...overByCompany.entries()].map(([companyId, count]) => ({
    key: moreKey(code, companyId),
    companyId,
    branchId: null,
    docType: null,
    docId: null,
    docAccYear: null,
    docNo: null,
    userId: null,
    message: cut(
      `Check ${code} (${title}) found ${count} more problem(s) here; only the first ${max} of the rule are listed one by one. Fix these, then Run checks now to see the rest.`,
      BUG_MESSAGE_MAX,
    ),
    detail: { more: count, listed: max, total: hits.length },
  }));
  return [...kept, ...more];
}

/** env BUG_CHECK_ENABLED: off only for 0 / false / no / off. */
export function bugChecksEnabled(raw: string | undefined): boolean {
  return !['0', 'false', 'no', 'off'].includes((raw ?? '').trim().toLowerCase());
}

/** The error's message, one line, for logs and bc_last_error. */
export function errorText(error: unknown): string {
  const text = error instanceof Error ? error.message : safeString(error);
  return cut(text.replace(/\s+/g, ' ').trim() || 'unknown error', BUG_MESSAGE_MAX);
}
