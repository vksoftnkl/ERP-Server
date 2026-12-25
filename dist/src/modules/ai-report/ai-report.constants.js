"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AI_ASK_STATES = exports.AI_ASK_KINDS = exports.AI_TRY_QUESTIONS = exports.AI_LIST_MAX_LIMIT = exports.AI_LIST_DEFAULT_LIMIT = exports.AI_REPORT_NAME_MAX = exports.AI_ANSWER_CACHE_MAX_CHARS = exports.AI_SDK_MAX_RETRIES = exports.AI_ASK_AI_BUDGET_MS = exports.AI_RUNNING_COST_RESERVE_USD = exports.AI_COMPANY_SQL_RUNS_MAX = exports.AI_SQL_RECHECK_MS = exports.AI_SQL_WORK_MEM_KB = exports.AI_MAX_RESULT_CHARS = exports.AI_MAX_CELL_CHARS = exports.AI_SYNC_QUERY_TIMEOUT_CAP_MS = exports.AI_OFFLINE_TTL_MS = exports.AI_STATUS_PROBE_TTL_MS = exports.AI_ANSWER_CACHE_MS = exports.AI_ASK_STALE_MS = exports.AI_RIGHT_PREFIX = exports.AI_DEFAULT_QUERY_TIMEOUT_MS = exports.AI_DEFAULT_ROW_CAP = exports.AI_PARAMS_CTE = exports.AI_FOLLOW_UP_STEPS = exports.AI_SQL_MAX_CHARS = exports.AI_QUESTION_MAX_CHARS = exports.AI_FAKE_MODEL = exports.AI_FAKE_FILE = exports.AI_FAKE_PREFIX = exports.AI_PROBE_TIMEOUT_MS = exports.AI_FALLBACK_BETA = exports.AI_MAX_TOKENS = exports.AI_DEFAULT_TIMEOUT_MS = exports.OLLAMA_KEEP_ALIVE = exports.OLLAMA_DEFAULT_MODEL = exports.OLLAMA_DEFAULT_URL = exports.AI_DEFAULT_MODEL = exports.AI_DEFAULT_EFFORT = exports.AI_EFFORTS = exports.AI_SETTING = exports.AI_SAVED_REPORT_GRID_ID = exports.AI_ASK_GRID_ID = exports.AI_REPORT_MENU_ID = void 0;
exports.AI_REPORT_MENU_ID = 315;
exports.AI_ASK_GRID_ID = 236;
exports.AI_SAVED_REPORT_GRID_ID = 237;
exports.AI_SETTING = {
    ASK_ENABLED: 'ai.ask_enabled',
    DAILY_QUESTIONS_COMPANY: 'ai.daily_questions_company',
    DAILY_QUESTIONS_USER: 'ai.daily_questions_user',
    DAILY_COST_LIMIT_USD: 'ai.daily_cost_limit_usd',
    SHOW_QUERY: 'ai.show_query',
    BRANCH_SCOPE: 'ai.branch_scope',
    ROW_CAP: 'ai.row_cap',
    QUERY_TIMEOUT_SECONDS: 'ai.query_timeout_seconds',
    EFFORT: 'ai.effort',
};
exports.AI_EFFORTS = ['low', 'medium', 'high'];
exports.AI_DEFAULT_EFFORT = 'medium';
exports.AI_DEFAULT_MODEL = 'claude-opus-5-5';
exports.OLLAMA_DEFAULT_URL = 'http://127.0.0.1:11434';
exports.OLLAMA_DEFAULT_MODEL = 'qwen3.5:4b';
exports.OLLAMA_KEEP_ALIVE = '10m';
exports.AI_DEFAULT_TIMEOUT_MS = 60_000;
exports.AI_MAX_TOKENS = 16_000;
exports.AI_FALLBACK_BETA = 'server-side-fallback-2026-07-01';
exports.AI_PROBE_TIMEOUT_MS = 5_000;
exports.AI_FAKE_PREFIX = 'ZT-FAKE:';
exports.AI_FAKE_FILE = 'test/fixtures/ai-fake-answers.json';
exports.AI_FAKE_MODEL = 'fake';
exports.AI_QUESTION_MAX_CHARS = 500;
exports.AI_SQL_MAX_CHARS = 8_000;
exports.AI_FOLLOW_UP_STEPS = 3;
exports.AI_PARAMS_CTE = 'ai_params';
exports.AI_DEFAULT_ROW_CAP = 2_000;
exports.AI_DEFAULT_QUERY_TIMEOUT_MS = 10_000;
exports.AI_RIGHT_PREFIX = 'AIR';
exports.AI_ASK_STALE_MS = 3 * 60_000;
exports.AI_ANSWER_CACHE_MS = 10 * 60_000;
exports.AI_STATUS_PROBE_TTL_MS = 60_000;
exports.AI_OFFLINE_TTL_MS = 60_000;
exports.AI_SYNC_QUERY_TIMEOUT_CAP_MS = 12_000;
exports.AI_MAX_CELL_CHARS = 8_000;
exports.AI_MAX_RESULT_CHARS = 6_000_000;
exports.AI_SQL_WORK_MEM_KB = 32 * 1024;
exports.AI_SQL_RECHECK_MS = 60_000;
exports.AI_COMPANY_SQL_RUNS_MAX = 2;
exports.AI_RUNNING_COST_RESERVE_USD = '0.10';
exports.AI_ASK_AI_BUDGET_MS = 90_000;
exports.AI_SDK_MAX_RETRIES = 1;
exports.AI_ANSWER_CACHE_MAX_CHARS = 50_000_000;
exports.AI_REPORT_NAME_MAX = 80;
exports.AI_LIST_DEFAULT_LIMIT = 50;
exports.AI_LIST_MAX_LIMIT = 500;
exports.AI_TRY_QUESTIONS = [
    "Today's sales by branch",
    'Suppliers with dues over 30 days',
    'Items below reorder level',
    'This month vs last month',
    'Customers who stopped buying',
];
exports.AI_ASK_KINDS = ['ASK', 'FOLLOW_UP', 'RERUN', 'SAVED_RUN'];
exports.AI_ASK_STATES = ['RUNNING', 'DONE', 'FAILED', 'STOPPED'];
//# sourceMappingURL=ai-report.constants.js.map