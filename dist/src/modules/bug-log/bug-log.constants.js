"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BUG_CLOSE_NOTE_DUPLICATE = exports.BUG_CLOSE_NOTE_RULE_GONE = exports.BUG_CLOSE_NOTE_RULE_CLEAN = exports.BUG_CLOSE_NOTE_BY_RUN = exports.BUG_RUN_LOCK_KEY = exports.BUG_EXPORT_EXTRA_COLUMNS = exports.BUG_EXPORT_MAX_ROWS = exports.BUG_LIST_MAX_PAGE = exports.BUG_LIST_MAX_LIMIT = exports.BUG_LIST_DEFAULT_LIMIT = exports.BUG_DEFAULT_NIGHTLY_HOUR = exports.BUG_SCHEDULER_STARTUP_DELAY_MS = exports.BUG_SCHEDULER_TICK_MS = exports.BUG_STARTUP_CATCH_UP_MS = exports.BUG_RULE_MAX_HITS = exports.BUG_RUN_ALIVE_LOCK = exports.BUG_RUN_STOPPED_TEXT = exports.BUG_RUN_STALE_MS = exports.BUG_RULE_TIMEOUT_MS = exports.BUG_KEY_MAX = exports.BUG_MESSAGE_MAX = exports.BUG_COL = exports.BUG_RUN_TRIGGERS = exports.BUG_STATUSES = exports.BUG_KINDS = exports.BUG_RIGHT_PREFIX = exports.BUG_LOG_GRID_ID = exports.BUG_LOG_MENU_ID = void 0;
exports.BUG_LOG_MENU_ID = 311;
exports.BUG_LOG_GRID_ID = 235;
exports.BUG_RIGHT_PREFIX = 'BUG';
exports.BUG_KINDS = ['ERROR', 'CHECK', 'CHECK_BROKEN'];
exports.BUG_STATUSES = ['OPEN', 'CLOSED'];
exports.BUG_RUN_TRIGGERS = ['NIGHTLY', 'STARTUP', 'MANUAL'];
exports.BUG_COL = {
    source: 100,
    code: 60,
    route: 300,
    docType: 40,
    docId: 64,
    docAccYear: 9,
    docNo: 200,
    appVersion: 40,
    closeNote: 500,
};
exports.BUG_MESSAGE_MAX = 2000;
exports.BUG_KEY_MAX = 1000;
exports.BUG_RULE_TIMEOUT_MS = 10_000;
exports.BUG_RUN_STALE_MS = 3 * 60_000;
exports.BUG_RUN_STOPPED_TEXT = 'Server stopped: the run made no progress (the server restarted or stopped during it).';
exports.BUG_RUN_ALIVE_LOCK = [311, 235_002];
exports.BUG_RULE_MAX_HITS = 2000;
exports.BUG_STARTUP_CATCH_UP_MS = 20 * 3_600_000;
exports.BUG_SCHEDULER_TICK_MS = 10 * 60_000;
exports.BUG_SCHEDULER_STARTUP_DELAY_MS = 30_000;
exports.BUG_DEFAULT_NIGHTLY_HOUR = 2;
exports.BUG_LIST_DEFAULT_LIMIT = 100;
exports.BUG_LIST_MAX_LIMIT = 500;
exports.BUG_LIST_MAX_PAGE = 1_000_000;
exports.BUG_EXPORT_MAX_ROWS = 20_000;
exports.BUG_EXPORT_EXTRA_COLUMNS = {
    status_text: 7,
    closed_on: 12,
    closed_by_name: 8,
    close_note: 24,
};
exports.BUG_RUN_LOCK_KEY = 311_235_001;
exports.BUG_CLOSE_NOTE_BY_RUN = 'Closed by the check run: the rule no longer finds it.';
exports.BUG_CLOSE_NOTE_RULE_CLEAN = 'Closed by the check run: the rule ran clean again.';
exports.BUG_CLOSE_NOTE_RULE_GONE = 'Closed by the check run: the rule was switched off or removed.';
exports.BUG_CLOSE_NOTE_DUPLICATE = 'Closed by the check run: an older open row has the same key.';
//# sourceMappingURL=bug-log.constants.js.map