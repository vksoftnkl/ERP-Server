/**
 * Bug capture P2 (Shared/Prathap/admin/bug-capture/plan-bug-capture-2026-12-03.md; P1 = migration
 * 20261213200000_bug_capture): the ids and limits of the Bug Log (menu 311).
 */

/** Bug Log, under 6 Reports right after Audit Logs (Q1). Verbs VIEW / CREATE / EDIT / EXPORT (Q2). */
export const BUG_LOG_MENU_ID = 311;
/** MAIN LIST - BUG LOG: the list and the Excel read this grid's SQL, never a copy of it. */
export const BUG_LOG_GRID_ID = 235;
/** user_menus refusals: BUG_RIGHT_VIEW / _CREATE / _EDIT / _EXPORT. */
export const BUG_RIGHT_PREFIX = 'BUG';

export const BUG_KINDS = ['ERROR', 'CHECK', 'CHECK_BROKEN'] as const;
export type BugKind = (typeof BUG_KINDS)[number];
export const BUG_STATUSES = ['OPEN', 'CLOSED'] as const;
export type BugStatus = (typeof BUG_STATUSES)[number];
export const BUG_RUN_TRIGGERS = ['NIGHTLY', 'STARTUP', 'MANUAL'] as const;
export type BugRunTrigger = (typeof BUG_RUN_TRIGGERS)[number];
export type BugRunStatus = 'RUNNING' | 'DONE' | 'FAILED';

/** Column widths (audit.bug_log), so a long value is cut, never refused by the database. */
export const BUG_COL = {
  source: 100,
  code: 60,
  route: 300,
  docType: 40,
  docId: 64,
  docAccYear: 9,
  docNo: 200,
  appVersion: 40,
  closeNote: 500,
} as const;
/** bl_message is text; kept readable. */
export const BUG_MESSAGE_MAX = 2000;
/** bl_key is in a btree index (ix_bug_log_key): far below the ~2.7 kB index row limit. */
export const BUG_KEY_MAX = 1000;

/** Plan rule contract: each rule runs READ ONLY with this statement timeout. */
export const BUG_RULE_TIMEOUT_MS = 10_000;
/**
 * Review F6 (13-12): a RUNNING run with no progress for this long is a run whose server stopped (or
 * hung). Progress = the run's start, then each rule it finished (bug_check.bc_last_run_on). One rule
 * is at most a 10 s query and a bounded write (BUG_RULE_MAX_HITS), so 3 minutes is far past a slow rule.
 */
export const BUG_RUN_STALE_MS = 3 * 60_000;
/** What a dead run is answered (and marked) with. */
export const BUG_RUN_STOPPED_TEXT =
  'Server stopped: the run made no progress (the server restarted or stopped during it).';
/**
 * Held (session advisory lock, two-int form) by the server that is running a check run, on a
 * connection of its own: when that server dies the connection drops and the lock with it. A RUNNING
 * row nobody holds this lock for is dead — at boot, and in start / last run / one run.
 */
export const BUG_RUN_ALIVE_LOCK = [311, 235_002] as const;
/** Review F5: at most this many hits of one rule are rows of their own; the rest are one "and N more" row per company. */
export const BUG_RULE_MAX_HITS = 2000;
/** Catch-up at API start when the last run started longer ago than this (plan: 20 h). */
export const BUG_STARTUP_CATCH_UP_MS = 20 * 3_600_000;
/** The scheduler looks every 10 minutes (plan P2). */
export const BUG_SCHEDULER_TICK_MS = 10 * 60_000;
/** The startup look waits this long after boot, so it never slows the boot itself. */
export const BUG_SCHEDULER_STARTUP_DELAY_MS = 30_000;
/** Default nightly hour (IST); env BUG_CHECK_HOUR. */
export const BUG_DEFAULT_NIGHTLY_HOUR = 2;

/** List paging and the Excel cap. */
export const BUG_LIST_DEFAULT_LIMIT = 100;
export const BUG_LIST_MAX_LIMIT = 500;
/** The highest list page (with limit ≤ 500, at most a 500-million-row offset): a page past it is 400, never an OFFSET overflow 500. */
export const BUG_LIST_MAX_PAGE = 1_000_000;
export const BUG_EXPORT_MAX_ROWS = 20_000;
/**
 * Grid 235 columns hidden in the grid but in the Excel (owner 13-12), with their sheet width
 * (the grid's own width is 0): Status, Fixed on, Fixed by, Fix note.
 */
export const BUG_EXPORT_EXTRA_COLUMNS: Readonly<Record<string, number>> = {
  status_text: 7,
  closed_on: 12,
  closed_by_name: 8,
  close_note: 24,
};

/** One advisory lock key for "start a run" (also across PM2 instances on one database). */
export const BUG_RUN_LOCK_KEY = 311_235_001;

export const BUG_CLOSE_NOTE_BY_RUN = 'Closed by the check run: the rule no longer finds it.';
export const BUG_CLOSE_NOTE_RULE_CLEAN = 'Closed by the check run: the rule ran clean again.';
export const BUG_CLOSE_NOTE_RULE_GONE = 'Closed by the check run: the rule was switched off or removed.';
export const BUG_CLOSE_NOTE_DUPLICATE = 'Closed by the check run: an older open row has the same key.';
