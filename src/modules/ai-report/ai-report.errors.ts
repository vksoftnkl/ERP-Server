import { HttpException } from '@nestjs/common';
import { buildErrorResponse, type ModuleErrorDetail } from 'src/common/utils/module-shared.utils';
import type { AiCost } from './ai-cost';

/**
 * Ask NexERP — the AIR_ codes (plan §3.7). Every one is a catalogue row in
 * prisma/seed/Error_Messages.json (written by P0); the wording the user reads comes from
 * there, the message here is for the log. AIR_RIGHT_VIEW / _CREATE / _EDIT / _DELETE come
 * from assertMenuRight (prefix AIR).
 */
export const AIR_ERR = {
  OFF: 'AIR_OFF',
  NOT_SET_UP: 'AIR_NOT_SET_UP',
  KEY_INVALID: 'AIR_KEY_INVALID',
  ACCOUNT_LIMIT: 'AIR_ACCOUNT_LIMIT',
  OFFLINE: 'AIR_OFFLINE',
  AI_BUSY: 'AIR_AI_BUSY',
  DAILY_LIMIT: 'AIR_DAILY_LIMIT',
  ASK_RUNNING: 'AIR_ASK_RUNNING',
  QUESTION_EMPTY: 'AIR_QUESTION_EMPTY',
  QUESTION_TOO_LONG: 'AIR_QUESTION_TOO_LONG',
  ASK_NOT_FOUND: 'AIR_ASK_NOT_FOUND',
  FOLLOWUP_NOT_FOUND: 'AIR_FOLLOWUP_NOT_FOUND',
  STOPPED: 'AIR_STOPPED',
  AI_DECLINED: 'AIR_AI_DECLINED',
  AI_ANSWER_BAD: 'AIR_AI_ANSWER_BAD',
  QUERY_REFUSED: 'AIR_QUERY_REFUSED',
  QUERY_FAILED: 'AIR_QUERY_FAILED',
  QUERY_TOO_SLOW: 'AIR_QUERY_TOO_SLOW',
  NOT_AN_ANSWER: 'AIR_NOT_AN_ANSWER',
  REPORT_NOT_FOUND: 'AIR_REPORT_NOT_FOUND',
  REPORT_NAME_EMPTY: 'AIR_REPORT_NAME_EMPTY',
  REPORT_NAME_TOO_LONG: 'AIR_REPORT_NAME_TOO_LONG',
  REPORT_NAME_TAKEN: 'AIR_REPORT_NAME_TAKEN',
  REPORT_NEEDS_UPDATE: 'AIR_REPORT_NEEDS_UPDATE',
} as const;

export type AirCode = (typeof AIR_ERR)[keyof typeof AIR_ERR];

/** The HTTP status each code answers with (§3.7). */
export const AIR_HTTP_STATUS: Readonly<Record<AirCode, number>> = {
  AIR_OFF: 422,
  AIR_NOT_SET_UP: 503,
  AIR_KEY_INVALID: 503,
  AIR_ACCOUNT_LIMIT: 503,
  AIR_OFFLINE: 503,
  AIR_AI_BUSY: 503,
  AIR_DAILY_LIMIT: 429,
  AIR_ASK_RUNNING: 409,
  AIR_QUESTION_EMPTY: 400,
  AIR_QUESTION_TOO_LONG: 400,
  AIR_ASK_NOT_FOUND: 404,
  AIR_FOLLOWUP_NOT_FOUND: 404,
  AIR_STOPPED: 409,
  AIR_AI_DECLINED: 422,
  AIR_AI_ANSWER_BAD: 502,
  AIR_QUERY_REFUSED: 422,
  AIR_QUERY_FAILED: 422,
  AIR_QUERY_TOO_SLOW: 422,
  AIR_NOT_AN_ANSWER: 422,
  AIR_REPORT_NOT_FOUND: 404,
  AIR_REPORT_NAME_EMPTY: 400,
  AIR_REPORT_NAME_TOO_LONG: 400,
  AIR_REPORT_NAME_TAKEN: 409,
  AIR_REPORT_NEEDS_UPDATE: 422,
};

export interface AirErrorDetail extends ModuleErrorDetail {
  params?: Record<string, string>;
}

/** What a failed AI call still cost (a refusal or an unreadable answer is billed). */
export interface AiSpend {
  cost: AiCost;
  servedBy: string;
  aiMs: number;
}

/**
 * A refusal raised inside the ask pipeline (client, guard, runner). The service turns it into
 * the HTTP answer with {@link toAirHttpException}, or stores the code on a FAILED log row.
 * `message` is for the log only: it never holds a data value, a key or a token.
 */
export class AiReportError extends Error {
  readonly code: AirCode;
  readonly field: string;
  readonly params: Record<string, string> | undefined;
  readonly spend: AiSpend | undefined;
  /** Plain values on the error detail itself, e.g. `scope` (the wording variant of AIR_DAILY_LIMIT). */
  readonly extra: Record<string, string> | undefined;
  /** A `data` object beside `errors` in the body (ask/get of a FAILED ask: `data.askId`). */
  readonly data: Record<string, unknown> | undefined;
  /**
   * Set when the failure is OUR fault though its code is an outside one (finding 4: the AI service
   * refused this server's request — a wrong AI_MODEL, a rejected beta header): the text that goes
   * to the Bug Log. It never holds the key, the prompt or a request id (one row per fault).
   */
  readonly bugReport: string | undefined;

  constructor(
    code: AirCode,
    message: string,
    opts: {
      field?: string;
      params?: Record<string, string>;
      cause?: unknown;
      spend?: AiSpend;
      extra?: Record<string, string>;
      data?: Record<string, unknown>;
      bugReport?: string;
    } = {},
  ) {
    super(message, opts.cause === undefined ? undefined : { cause: opts.cause });
    this.name = 'AiReportError';
    this.code = code;
    this.field = opts.field ?? 'ask';
    this.params = opts.params;
    this.spend = opts.spend;
    this.extra = opts.extra;
    this.data = opts.data;
    this.bugReport = opts.bugReport;
  }

  get httpStatus(): number {
    return AIR_HTTP_STATUS[this.code] ?? 503;
  }
}

export function isAiReportError(e: unknown): e is AiReportError {
  return e instanceof AiReportError;
}

/**
 * The house error envelope `{success: false, message, errors: [{field, code, message, params?,
 * …extra}], data?}`. A code this build does not know (an old log row) answers 503.
 */
export function toAirHttpException(err: AiReportError): HttpException {
  const detail: AirErrorDetail = {
    ...(err.extra ?? {}),
    field: err.field,
    code: err.code,
    message: err.message,
  };
  if (err.params) detail.params = err.params;
  const body: ReturnType<typeof buildErrorResponse<AirErrorDetail>> & {
    data?: Record<string, unknown>;
  } = buildErrorResponse<AirErrorDetail>(err.message, [detail]);
  if (err.data) body.data = err.data;
  return new HttpException(body, AIR_HTTP_STATUS[err.code] ?? 503);
}

/** True for a string that is one of the AIR_ codes (a log row's ail_error_code). */
export function isAirCode(code: unknown): code is AirCode {
  return typeof code === 'string' && Object.prototype.hasOwnProperty.call(AIR_HTTP_STATUS, code);
}

/** Codes whose params a client may see (the rest hold a guard / Postgres reason: log only, §3.1). */
const PUBLIC_PARAMS: ReadonlySet<AirCode> = new Set<AirCode>([AIR_ERR.REPORT_NAME_TAKEN]);

/** The log-free line for a code whose message names the reason. */
const PUBLIC_MESSAGE: Partial<Record<AirCode, string>> = {
  AIR_QUERY_REFUSED: 'The query was refused by the SQL guard.',
  AIR_QUERY_FAILED: 'The query failed.',
  AIR_QUERY_TOO_SLOW: 'The query ran past its time limit.',
  AIR_REPORT_NEEDS_UPDATE: 'This report uses a report view this server does not have yet.',
  AIR_NOT_SET_UP: 'Ask NexERP is not set up on this server.',
  AIR_AI_BUSY: 'Ask NexERP is busy right now.',
};

/**
 * The `setup` value on an AIR_NOT_SET_UP detail (a wording variant `setup=…`): what is missing.
 *   SERVER_ROLE — this server is not a shop server (SERVER_ROLE=SITE not written; owner D2);
 *   DB_LOGIN    — no safe AI database login (DATABASE_AI_URL unset, unsafe or failing; owner D1);
 *   AI_KEY      — no ANTHROPIC_API_KEY;
 *   AI_REQUEST  — the AI service refused this server's request (finding 4: our fault, Bug Log).
 * The `busy` value on an AIR_AI_BUSY detail: DB (every AI query connection in use) or COMPANY
 * (this company already runs AI_COMPANY_SQL_RUNS_MAX reports).
 */
export type AirSetupReason = 'SERVER_ROLE' | 'DB_LOGIN' | 'AI_KEY' | 'AI_REQUEST';
export type AirBusyReason = 'DB' | 'COMPANY';

/**
 * The refusal as a client gets it: a reason (the guard's, Postgres's or the SDK's) stays in the log
 * and on the log row (ail_error_detail), never in the answer.
 */
export function publicAirError(err: AiReportError, data?: Record<string, unknown>): AiReportError {
  const keep = PUBLIC_PARAMS.has(err.code);
  const message = keep || !err.params ? err.message : (PUBLIC_MESSAGE[err.code] ?? err.message);
  return new AiReportError(err.code, message, {
    field: err.field,
    params: keep ? err.params : undefined,
    extra: err.extra,
    data: data ?? err.data,
  });
}

/**
 * Failures from outside conditions (owner 13-12): the AI service is unreachable, busy, refuses the
 * key or the account, gives an unreadable answer or declines; or this server has no key. They are
 * not bugs: the ask log records them (ail_error_code), and they are kept out of the Bug Log. Any
 * other 5xx on these routes still goes there.
 */
export const AIR_OUTSIDE_FAILURES: ReadonlySet<AirCode> = new Set<AirCode>([
  AIR_ERR.OFFLINE,
  AIR_ERR.AI_BUSY,
  AIR_ERR.KEY_INVALID,
  AIR_ERR.ACCOUNT_LIMIT,
  AIR_ERR.NOT_SET_UP,
  AIR_ERR.AI_ANSWER_BAD,
  AIR_ERR.AI_DECLINED,
]);

export function isAirOutsideFailure(code: unknown): boolean {
  return isAirCode(code) && AIR_OUTSIDE_FAILURES.has(code);
}
