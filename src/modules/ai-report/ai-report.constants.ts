/**
 * Ask NexERP (menu 315) — fixed ids, setting keys and limits.
 * Plan: Shared/Prathap/admin/ai-assistant/plan-ask-nexerp-2026-12-13.md (§3, §4).
 */

export const AI_REPORT_MENU_ID = 315;
/** Grid 236 = my questions (ai_ask_log), grid 237 = saved reports (ai_saved_report). */
export const AI_ASK_GRID_ID = 236;
export const AI_SAVED_REPORT_GRID_ID = 237;

/** `public.app_setting_def` keys (module AI, group "Ask NexERP"), §3.6. */
export const AI_SETTING = {
  ASK_ENABLED: 'ai.ask_enabled',
  DAILY_QUESTIONS_COMPANY: 'ai.daily_questions_company',
  DAILY_QUESTIONS_USER: 'ai.daily_questions_user',
  DAILY_COST_LIMIT_USD: 'ai.daily_cost_limit_usd',
  SHOW_QUERY: 'ai.show_query',
  BRANCH_SCOPE: 'ai.branch_scope',
  ROW_CAP: 'ai.row_cap',
  QUERY_TIMEOUT_SECONDS: 'ai.query_timeout_seconds',
  EFFORT: 'ai.effort',
} as const;

/** How hard the AI thinks (setting ai.effort). Sent explicitly: Opus 5.5's own default is medium. */
export type AiEffort = 'low' | 'medium' | 'high';
export const AI_EFFORTS: readonly AiEffort[] = ['low', 'medium', 'high'];
export const AI_DEFAULT_EFFORT: AiEffort = 'medium';

export const AI_DEFAULT_MODEL = 'claude-opus-5-5';
/** AI_ENGINE=OLLAMA: a local model names one ready-made report (plan-ask-nexerp-ollama-2026-12-24). */
export const OLLAMA_DEFAULT_URL = 'http://127.0.0.1:11434';
export const OLLAMA_DEFAULT_MODEL = 'qwen3.5:4b';
/** How long Ollama keeps the model loaded after a question (loading it takes some seconds). */
export const OLLAMA_KEEP_ALIVE = '10m';
export const AI_DEFAULT_TIMEOUT_MS = 60_000;
/** Non-streaming request: kept at 16k so one call stays inside the SDK's HTTP timeout. */
export const AI_MAX_TOKENS = 16_000;
/** Server-side refusal fallbacks (`fallbacks: 'default'`). */
export const AI_FALLBACK_BETA = 'server-side-fallback-2026-07-01';
/** The reachability probe (`models.retrieve`, no tokens billed). */
export const AI_PROBE_TIMEOUT_MS = 5_000;

/** A question starting with this is answered by the fake client (dev / tests only). */
export const AI_FAKE_PREFIX = 'ZT-FAKE:';
/** The fake answers file, relative to the server's working folder. */
export const AI_FAKE_FILE = 'test/fixtures/ai-fake-answers.json';
export const AI_FAKE_MODEL = 'fake';

export const AI_QUESTION_MAX_CHARS = 500;
/** The guard's first text check (§4.6). */
export const AI_SQL_MAX_CHARS = 8_000;
/** Steps of an earlier thread sent with a follow-up (§4.5). */
export const AI_FOLLOW_UP_STEPS = 3;

/** The parameter CTE the runner puts in front of every query; the AI may not use the name. */
export const AI_PARAMS_CTE = 'ai_params';

/** Defaults of the GLOBAL settings, used when a setting row is missing. */
export const AI_DEFAULT_ROW_CAP = 2_000;
export const AI_DEFAULT_QUERY_TIMEOUT_MS = 10_000;

// ─── P1b: the routes ──────────────────────────────────────────────────────────

/** assertMenuRight codePrefix: AIR_RIGHT_VIEW / _CREATE / _EDIT / _DELETE. */
export const AI_RIGHT_PREFIX = 'AIR';

/** A RUNNING row older than this that this process does not hold reads as FAILED AIR_AI_BUSY (§4.3 step 2). */
export const AI_ASK_STALE_MS = 3 * 60_000;
/** Answers kept in memory for the poll (§4.3 step 7); after that the poll re-runs the SQL without the AI. */
export const AI_ANSWER_CACHE_MS = 10 * 60_000;
/** The status probe (`models.retrieve`) is cached this long; an ask's connection error shows OFFLINE this long. */
export const AI_STATUS_PROBE_TTL_MS = 60_000;
export const AI_OFFLINE_TTL_MS = 60_000;
/**
 * Re-run and saved-report run answer in the request itself, and the house TimeoutInterceptor
 * cuts every request at 15 s: their query timeout is ai.query_timeout_seconds but at most this,
 * so a slow query answers 422 AIR_QUERY_TOO_SLOW, not a bare 408.
 */
export const AI_SYNC_QUERY_TIMEOUT_CAP_MS = 12_000;

/** The response-size cap (P1a open risk 12): one value, and all values of one answer. */
export const AI_MAX_CELL_CHARS = 8_000;
export const AI_MAX_RESULT_CHARS = 6_000_000;

// ─── security review 13-12 (owner D1 / D2, findings 4–11) ─────────────────────

// The AI's SQL runs only on its own small pool (DATABASE_AI_URL, never DATABASE_URL or
// DATABASE_READONLY_URL): 3 connections, 5 s wait, then AIR_AI_BUSY — PgService (database/pg).
/** SET LOCAL work_mem of one AI query, in kB (temp_file_limit is set on the role itself). */
export const AI_SQL_WORK_MEM_KB = 32 * 1024;
/** An unsafe (or unreadable) AI DB login is checked again after this long. */
export const AI_SQL_RECHECK_MS = 60_000;
/** Re-runs, saved-report runs and poll re-runs of one company running at once (more: AIR_AI_BUSY). */
export const AI_COMPANY_SQL_RUNS_MAX = 2;
/**
 * What a RUNNING ask is counted as against the daily cost cap until its real cost is written
 * (finding 10): a run of asks started together cannot all slip under the cap at US$ 0.
 */
export const AI_RUNNING_COST_RESERVE_USD = '0.10';
/** One ask's AI calls (the first try and the one retry) end within this, whatever the network does. */
export const AI_ASK_AI_BUDGET_MS = 90_000;
/** The SDK's own retries of one call (its default is 2). */
export const AI_SDK_MAX_RETRIES = 1;
/** The answers kept for the poll, all together, in characters (beside the count cap). */
export const AI_ANSWER_CACHE_MAX_CHARS = 50_000_000;

export const AI_REPORT_NAME_MAX = 80;
export const AI_LIST_DEFAULT_LIMIT = 50;
export const AI_LIST_MAX_LIMIT = 500;

/** The "Try:" chips (status.tryQuestions), served so they change without a Qt build. */
export const AI_TRY_QUESTIONS: readonly string[] = [
  "Today's sales by branch",
  'Suppliers with dues over 30 days',
  'Items below reorder level',
  'This month vs last month',
  'Customers who stopped buying',
];

export const AI_ASK_KINDS = ['ASK', 'FOLLOW_UP', 'RERUN', 'SAVED_RUN'] as const;
export type AiAskKind = (typeof AI_ASK_KINDS)[number];
export const AI_ASK_STATES = ['RUNNING', 'DONE', 'FAILED', 'STOPPED'] as const;
export type AiAskState = (typeof AI_ASK_STATES)[number];
