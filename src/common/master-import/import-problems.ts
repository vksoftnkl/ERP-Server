import { wordingFor } from '../error-wording/error-wording';
import type { HeaderMatch, ImportColumnSpec } from './import-columns';
import type { ImportCounts, ImportProblem, ImportRowStatus, ImportSeverity } from './import-types';

/**
 * Supplier Import plan rev 1 §5.0 (P1-E) — the row-problem parts every master import shares,
 * moved out of customer-import.rows.ts / .service.ts unchanged: the worded problem, the status
 * order, the counts, the file-level notes and the DTO safety net. Each takes the master's own
 * codes; no DB.
 */

/** At most this many holders are named in a warning, then "and N more". */
export const MAX_SHOWN = 3;

/** DUPLICATE before ERROR before WARNING before READY (§4.2). */
export const STATUS_RANK: Record<ImportRowStatus, number> = { READY: 0, WARNING: 1, ERROR: 2, DUPLICATE: 3 };
const SEVERITY_STATUS: Partial<Record<ImportSeverity, ImportRowStatus>> = {
  ERROR: 'ERROR',
  WARNING: 'WARNING',
  DUPLICATE: 'DUPLICATE',
};

/** A problem with its catalogue wording ({placeholders} filled); bare when there is no row. */
export function wordedProblem(input: {
  severity: ImportSeverity;
  code: string;
  field?: string | null;
  column?: string | null;
  params?: Record<string, string>;
  message?: string;
}): ImportProblem {
  const params = { ...(input.column ? { column: input.column } : {}), ...(input.params ?? {}) };
  const problem: ImportProblem = {
    severity: input.severity,
    code: input.code,
    field: input.field ?? null,
    column: input.column ?? null,
    ...(Object.keys(params).length > 0 ? { params } : {}),
  };
  // Item Import P1-E: the severity too, so a code worded per severity (a `severity=ERROR` variant,
  // ITEM_IMPORT_PRICE_BELOW_COST under "restrict") picks its own words. No other row has one.
  const words = wordingFor({ code: input.code, field: input.field ?? undefined, severity: input.severity, params });
  if (words) {
    problem.title = words.title;
    problem.line = words.line;
    problem.todo = words.todo;
  }
  if (input.message) {
    problem.message = input.message;
  }
  return problem;
}

/** A row's status from its problems: DUPLICATE when it has one, else the worst severity. */
export function rowStatusOf(problems: readonly ImportProblem[], duplicate: ImportProblem | null): ImportRowStatus {
  if (duplicate) {
    return 'DUPLICATE';
  }
  let status: ImportRowStatus = 'READY';
  for (const problem of problems) {
    const next = SEVERITY_STATUS[problem.severity];
    if (next && STATUS_RANK[next] > STATUS_RANK[status]) {
      status = next;
    }
  }
  return status;
}

/** dd/MM/yyyy in India time (a party's created-on). */
export function addedOnText(date: Date | null): string {
  if (!date || Number.isNaN(date.getTime())) {
    return '';
  }
  // Review S1: by parts, not toLocaleDateString — the Windows exe's small-ICU Node prints a
  // locale string in US order. The parts are the same whatever the order of the locale.
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).formatToParts(date);
  const part = (type: string) => parts.find((p) => p.type === type)?.value ?? '';
  return `${part('day')}/${part('month')}/${part('year')}`;
}

/** What `countRows` reads of one checked row. */
export interface CountedRow {
  status: ImportRowStatus;
  filled: Record<string, string>;
  /** A "looks like the same party" warning on a row that would be imported. */
  looksSame: boolean;
}

/**
 * The check answer's `counts`: by status, `renamed` (READY / WARNING rows saved under a new
 * name: `filled[nameKey]` RENAMED) and `looksSame`. Keys in the answer's order.
 */
export function countRows(rows: readonly CountedRow[], nameKey: string): ImportCounts {
  const counts: ImportCounts = {
    all: rows.length,
    ready: 0,
    warning: 0,
    duplicate: 0,
    error: 0,
    renamed: 0,
    looksSame: 0,
  };
  for (const row of rows) {
    counts[row.status.toLowerCase() as 'ready' | 'warning' | 'duplicate' | 'error'] += 1;
    if (row.filled[nameKey] === 'RENAMED' && (row.status === 'READY' || row.status === 'WARNING')) {
      counts.renamed += 1;
    }
    if (row.looksSame) {
      counts.looksSame += 1;
    }
  }
  return counts;
}

/**
 * The file-level notes: hidden and unknown columns (`<prefix>_COLUMN_HIDDEN` / `_COLUMN_UNKNOWN`),
 * a template value that is gone (`<prefix>_DEFAULT_GONE`, by its key and header).
 */
export function fileNotes(
  match: Pick<HeaderMatch, 'hidden' | 'unknown'>,
  gone: readonly string[],
  codePrefix: string,
  headerOf: (key: string) => string,
): ImportProblem[] {
  return [
    ...match.hidden.map((column) =>
      wordedProblem({ severity: 'NOTE', code: `${codePrefix}_COLUMN_HIDDEN`, column }),
    ),
    ...match.unknown.map((column) =>
      wordedProblem({ severity: 'NOTE', code: `${codePrefix}_COLUMN_UNKNOWN`, column }),
    ),
    ...gone.map((key) =>
      wordedProblem({ severity: 'NOTE', code: `${codePrefix}_DEFAULT_GONE`, field: key, column: headerOf(key) }),
    ),
  ];
}

/** What `applyDtoRefusal` changes on a checked row. */
export interface RefusableRow {
  status: ImportRowStatus;
  ticked: boolean;
  values: Record<string, string>;
  marks: Record<string, 'ERROR' | 'WARNING'>;
  problems: ImportProblem[];
  dto: Record<string, unknown> | null;
}

/**
 * The DTO safety net (§5.3 step 8): each refusal of the house pipe becomes `valueInvalidCode` on
 * its column, and the row an Error. Should never fire once the cell readers are right.
 */
export function applyDtoRefusal(
  outcome: RefusableRow,
  details: readonly { field?: string | null }[],
  specs: readonly ImportColumnSpec[],
  valueInvalidCode: string,
): void {
  for (const detail of details) {
    const key = detail.field ?? null;
    const header = specs.find((spec) => spec.key === key)?.header ?? key ?? '';
    outcome.problems.push(
      wordedProblem({
        severity: 'ERROR',
        code: valueInvalidCode,
        field: key,
        column: header,
        params: { value: key ? (outcome.values[key] ?? '') : '' },
      }),
    );
    if (key) {
      outcome.marks[key] = 'ERROR';
    }
  }
  outcome.status = 'ERROR';
  outcome.ticked = false;
  outcome.dto = null;
}
