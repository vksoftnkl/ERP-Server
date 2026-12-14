import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { parseSync } from 'libpg-query';
import type { FieldDef } from 'pg';
import { AiPoolError, PgService } from 'src/database/pg/pg.service';
import type { AiColumnType, AskAnswerColumn } from './ai-answer.schema';
import {
  AI_MAX_CELL_CHARS,
  AI_MAX_RESULT_CHARS,
  AI_PARAMS_CTE,
  AI_SQL_WORK_MEM_KB,
} from './ai-report.constants';
import { AIR_ERR, AiReportError } from './ai-report.errors';
import { AiSqlAccess, notSetUp } from './ai-sql-access';
import { guardAiSql, type AiSqlGuardPass } from './ai-sql-guard';
import { AI_VIEWS, aiViewByName } from './catalogue/catalogue';

/**
 * Expand and run the AI's query (plan §4.7).
 *
 *   guard  → refused: AIR_QUERY_REFUSED, params.reason = the guard's words (for the one retry)
 *   expand → WITH ai_params AS NOT MATERIALIZED (…$1 $2 $3…), <each view it names> AS NOT
 *            MATERIALIZED (<view sql>) in front of the query — in front of the query's own WITH
 *            list when it has one. ai_params names all three parameters with their types, so a
 *            query that uses one view still binds $1..$3 (PostgreSQL types an unused parameter
 *            only when some statement part names it).
 *   gate   → AiSqlAccess.assertReady: a SITE server and a safe DATABASE_AI_URL login, else
 *            AIR_NOT_SET_UP (owner D1 / D2, 13-12) — before the guard, so nothing runs elsewhere.
 *   run    → PgService.queryAiTxCapped: the AI's own pool and login, READ ONLY transaction,
 *            statement timeout, work_mem, at most rowCap + 1 rows through a cursor.
 *            No free connection in 5 s: AIR_AI_BUSY; the login fails (or lacks a grant, 42501):
 *            AIR_NOT_SET_UP and the login is checked again at next use.
 *            PostgreSQL error: AIR_QUERY_TOO_SLOW (57014) or AIR_QUERY_FAILED, params.reason =
 *            SQLSTATE + message + hint with every quoted value that is not text of the query
 *            itself replaced by '?', so no data value reaches the AI.
 *   values → every cell a string (numbers as plain digits, dates YYYY-MM-DD, date-times as India
 *            time dd/MM/yyyy hh:mm AM) or null.
 */

export type AiCell = string | null;
export type AiFieldKind = 'number' | 'integer' | 'date' | 'datetime' | 'boolean' | 'text';

export interface AiField {
  name: string;
  dataTypeId: number;
  kind: AiFieldKind;
}

export interface AiRunScope {
  companyId: string;
  /** The branches the question may cover (never empty: the caller checks). */
  branchIds: readonly string[];
  /** Today in India, YYYY-MM-DD. */
  todayIso: string;
}

export interface AiRunOptions {
  timeoutMs: number;
  rowCap: number;
}

export interface AiRunResult {
  fields: AiField[];
  rows: Array<Record<string, AiCell>>;
  rowCount: number;
  truncated: boolean;
  dbMs: number;
  /** The catalogue views the query used. */
  views: string[];
}

// ─── expand ─────────────────────────────────────────────────────────────────

export function expandAiSql(sql: string, pass: AiSqlGuardPass): string {
  const ctes = [
    `${AI_PARAMS_CTE} AS NOT MATERIALIZED (SELECT $1::uuid AS company_id, $2::uuid[] AS branch_ids, $3::date AS today)`,
  ];
  for (const name of pass.views) {
    const view = aiViewByName(name);
    if (!view)
      throw new AiReportError(AIR_ERR.QUERY_REFUSED, `${name} is not a report view`, {
        params: { reason: `${name} is not a report view` },
      });
    ctes.push(`${view.name} AS NOT MATERIALIZED (${view.sql()}\n)`);
  }
  const head = `WITH ${ctes.join(',\n')}`;
  return pass.hasOwnWith
    ? `${head},\n${sql.slice(pass.afterWithOffset).trimStart()}`
    : `${head}\n${sql}`;
}

/** The expanded text must still be exactly one SELECT (a belt to the guard's braces). */
function assertOneSelect(text: string): void {
  let ok = false;
  try {
    const stmts =
      (parseSync(text) as unknown as { stmts?: Array<{ stmt?: Record<string, unknown> }> }).stmts ??
      [];
    ok = stmts.length === 1 && Object.keys(stmts[0].stmt ?? {})[0] === 'SelectStmt';
  } catch {
    ok = false;
  }
  if (!ok) {
    const reason = 'the query cannot be combined with the report views; write one plain SELECT';
    throw new AiReportError(AIR_ERR.QUERY_FAILED, `The expanded query is not one SELECT.`, {
      params: { reason },
    });
  }
}

// ─── errors ─────────────────────────────────────────────────────────────────

interface PgErrorLike {
  code?: unknown;
  message?: unknown;
  hint?: unknown;
}

/** View and column names of the catalogue: an error may quote them (a hint "Perhaps you meant …"). */
let catalogueNames: ReadonlySet<string> | null = null;
function isCatalogueName(inner: string): boolean {
  catalogueNames ??= new Set(AI_VIEWS.flatMap((v) => [v.name, ...v.columns.map((c) => c.name)]));
  const parts = inner.toLowerCase().split('.');
  return parts.length <= 2 && parts.every((p) => catalogueNames!.has(p));
}

/**
 * Quoted segments ('…' or "…") become '?' unless they are text of the query itself or a
 * catalogue view / column name — so a data value PostgreSQL quotes in its message
 * (`invalid input syntax for type numeric: "12abc"`) never goes back to the AI.
 */
export function maskQuoted(text: string, sql: string): string {
  const lowerSql = sql.toLowerCase();
  return text.replace(/'(?:[^']|'')*'|"(?:[^"]|"")*"/g, (m) => {
    const inner = m.slice(1, -1);
    if (inner === '') return m;
    return lowerSql.includes(inner.toLowerCase()) || isCatalogueName(inner) ? m : `'?'`;
  });
}

export function pgErrorReason(e: unknown, sql: string): string {
  const pe = e as PgErrorLike;
  const code = typeof pe.code === 'string' ? pe.code : '';
  const msg = typeof pe.message === 'string' ? pe.message : String(e);
  const hint = typeof pe.hint === 'string' && pe.hint ? ` Hint: ${pe.hint}` : '';
  return maskQuoted(`SQLSTATE ${code}: ${msg}.${hint}`, sql).slice(0, 500);
}

function isSqlState(code: unknown): code is string {
  return typeof code === 'string' && /^[0-9A-Z]{5}$/.test(code);
}

export function mapRunError(e: unknown, sql: string): unknown {
  if (e instanceof AiReportError) return e;
  const code = (e as PgErrorLike)?.code;
  if (!isSqlState(code)) return e; // not PostgreSQL's answer (connection, pool): the caller's problem
  const reason = pgErrorReason(e, sql);
  if (code === '57014') {
    return new AiReportError(
      AIR_ERR.QUERY_TOO_SLOW,
      `The query ran past its time limit (${reason}).`,
      {
        params: { reason },
        cause: e,
      },
    );
  }
  return new AiReportError(AIR_ERR.QUERY_FAILED, `The query failed (${reason}).`, {
    params: { reason },
    cause: e,
  });
}

// ─── values ─────────────────────────────────────────────────────────────────

const OID_KIND: ReadonlyMap<number, AiFieldKind> = new Map([
  [21, 'integer'],
  [23, 'integer'],
  [20, 'integer'],
  [1700, 'number'],
  [700, 'number'],
  [701, 'number'],
  [790, 'number'],
  [1082, 'date'],
  [1114, 'datetime'],
  [1184, 'datetime'],
  [16, 'boolean'],
]);

export function fieldKind(dataTypeId: number): AiFieldKind {
  return OID_KIND.get(dataTypeId) ?? 'text';
}

const IST_OFFSET_MS = 330 * 60 * 1000;
const pad2 = (n: number): string => String(n).padStart(2, '0');

/** dd/MM/yyyy hh:mm AM in India time, whatever the server's own zone. */
export function istDateTime(d: Date): string {
  const ist = new Date(d.getTime() + IST_OFFSET_MS);
  const h = ist.getUTCHours();
  return (
    `${pad2(ist.getUTCDate())}/${pad2(ist.getUTCMonth() + 1)}/${ist.getUTCFullYear()} ` +
    `${pad2(h % 12 === 0 ? 12 : h % 12)}:${pad2(ist.getUTCMinutes())} ${h < 12 ? 'AM' : 'PM'}`
  );
}

export function cellText(v: unknown): AiCell {
  if (v === null || v === undefined) return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? String(v) : null;
  if (typeof v === 'bigint') return v.toString();
  if (typeof v === 'boolean') return v ? 'true' : 'false';
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? null : istDateTime(v);
  if (Buffer.isBuffer(v)) return v.toString('hex');
  const pg = v as { toPostgres?: () => string };
  if (typeof pg.toPostgres === 'function') return pg.toPostgres(); // interval
  return JSON.stringify(v);
}

// ─── columns and totals ─────────────────────────────────────────────────────

const NUMBER_TYPES: ReadonlySet<AiColumnType> = new Set(['money', 'qty', 'count', 'percent']);

function guessNumberType(name: string, kind: AiFieldKind): AiColumnType {
  if (kind === 'integer') return 'count';
  if (/(^|_)(pct|percent|percentage|share)($|_)/.test(name)) return 'percent';
  if (/(^|_)(qty|quantity|units|stock|on_hand|lots|count|days)($|_)/.test(name)) return 'qty';
  return 'money';
}

function headerOf(name: string): string {
  const words = name.replace(/_+/g, ' ').trim();
  return words ? words[0].toUpperCase() + words.slice(1) : name;
}

/**
 * The answer's columns, in the result's order (plan §4.2): an AI column whose field is not in
 * the result is dropped; a result field the AI did not describe gets a header from its name and
 * a type from its PostgreSQL type. A type that does not fit the data is replaced (a number type
 * on text → text), and only number columns may total.
 */
export function buildColumns(
  aiColumns: readonly AskAnswerColumn[],
  fields: readonly AiField[],
): AskAnswerColumn[] {
  const byField = new Map(aiColumns.map((c) => [c.field, c]));
  return fields.map((f) => {
    const ai = byField.get(f.name);
    const numeric = f.kind === 'number' || f.kind === 'integer';
    let type: AiColumnType;
    if (numeric) type = ai && NUMBER_TYPES.has(ai.type) ? ai.type : guessNumberType(f.name, f.kind);
    else if (f.kind === 'date') type = 'date';
    else if (f.kind === 'datetime') type = 'datetime';
    else type = 'text';
    const align = numeric ? 'right' : type === 'date' || type === 'datetime' ? 'center' : 'left';
    return {
      field: f.name,
      header: ai?.header?.trim() || headerOf(f.name),
      type,
      align: ai && ai.align && (numeric ? ai.align !== 'left' : true) ? ai.align : align,
      total: numeric && ai?.total === 'sum' ? 'sum' : 'none',
    };
  });
}

/** Σ of each total:'sum' column over the rows, in Prisma.Decimal; a cell that is not a number is skipped. */
export function sumTotals(
  columns: readonly AskAnswerColumn[],
  rows: ReadonlyArray<Record<string, AiCell>>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of columns) {
    if (c.total !== 'sum') continue;
    let sum = new Prisma.Decimal(0);
    let places = 0;
    for (const r of rows) {
      const v = r[c.field];
      if (v === null || v === undefined || !/^-?\d+(\.\d+)?([eE][-+]?\d+)?$/.test(v)) continue;
      const d = new Prisma.Decimal(v);
      sum = sum.plus(d);
      // Keep the scale the rows show ("35278.00" + "11052.00" = "46330.00", not "46330").
      const dot = /^-?\d+\.(\d+)$/.exec(v);
      places = Math.max(places, dot ? dot[1].length : d.decimalPlaces());
    }
    out[c.field] = sum.toFixed(places);
  }
  return out;
}

// ─── size ───────────────────────────────────────────────────────────────────

/**
 * The response-size cap: no value longer than AI_MAX_CELL_CHARS, no answer over
 * AI_MAX_RESULT_CHARS in all (the row cap alone does not bound a string_agg over a cross join).
 * Over it: AIR_QUERY_FAILED with a reason the AI can act on in its one retry; nothing is sent.
 */
export function assertResultSize(
  rows: ReadonlyArray<Record<string, AiCell>>,
  maxCell = AI_MAX_CELL_CHARS,
  maxTotal = AI_MAX_RESULT_CHARS,
): void {
  let total = 0;
  for (const r of rows) {
    for (const [field, v] of Object.entries(r)) {
      if (v === null) continue;
      if (v.length > maxCell) {
        const reason =
          `the result is too large: the value of ${field} has ${v.length} characters (at most ${maxCell}); ` +
          'never put a long list into one value — return one row per item instead';
        throw new AiReportError(
          AIR_ERR.QUERY_FAILED,
          'The answer holds a value that is too long.',
          {
            params: { reason },
          },
        );
      }
      total += v.length;
    }
    if (total > maxTotal) {
      const reason =
        `the result is too large: more than ${maxTotal} characters in all; ` +
        'return fewer rows or fewer columns (group or rank, and use LIMIT)';
      throw new AiReportError(AIR_ERR.QUERY_FAILED, 'The answer is too large.', {
        params: { reason },
      });
    }
  }
}

// ─── run ────────────────────────────────────────────────────────────────────

@Injectable()
export class AiQueryRunner {
  constructor(
    private readonly pg: PgService,
    private readonly access: AiSqlAccess,
  ) {}

  async run(sql: string, scope: AiRunScope, opts: AiRunOptions): Promise<AiRunResult> {
    const recordFunctions = await this.access.assertReady();
    const pass = await guardAiSql(sql, { recordFunctions });
    if (!pass.ok) {
      throw new AiReportError(AIR_ERR.QUERY_REFUSED, `The query was refused: ${pass.reason}.`, {
        params: { reason: pass.reason },
      });
    }
    const text = expandAiSql(sql, pass);
    assertOneSelect(text);
    const started = Date.now();
    let res: Awaited<ReturnType<PgService['queryAiTxCapped']>>;
    try {
      res = await this.pg.queryAiTxCapped(
        text,
        [scope.companyId, [...scope.branchIds], scope.todayIso],
        { timeoutMs: opts.timeoutMs, maxRows: opts.rowCap, workMemKb: AI_SQL_WORK_MEM_KB },
      );
    } catch (e) {
      throw this.loginError(e) ?? mapRunError(e, sql);
    }
    const dbMs = Date.now() - started;
    const fields = this.fields(res.fields);
    const rows = res.rows.map((r) => {
      const out: Record<string, AiCell> = {};
      for (const f of fields) out[f.name] = cellText((r as Record<string, unknown>)[f.name]);
      return out;
    });
    assertResultSize(rows);
    return {
      fields,
      rows,
      rowCount: rows.length,
      truncated: res.truncated,
      dbMs,
      views: pass.views,
    };
  }

  /**
   * A failure of the AI pool or login, not of the query: never sent back to the AI. BUSY = every
   * AI connection in use (AIR_AI_BUSY); the login failed, or a catalogue table is not granted to
   * it (42501): AIR_NOT_SET_UP, and the login is checked again at next use.
   */
  private loginError(e: unknown): AiReportError | null {
    if (e instanceof AiPoolError) {
      if (e.kind === 'BUSY') {
        return new AiReportError(AIR_ERR.AI_BUSY, 'Ask NexERP is busy right now.', {
          extra: { busy: 'DB' },
          params: { reason: e.message },
          cause: e,
        });
      }
      this.access.invalidate(e.message);
      return notSetUp('DB_LOGIN', e.message);
    }
    if ((e as PgErrorLike | null)?.code === '42501') {
      // PostgreSQL's words name the table, never a data value: "permission denied for table x".
      const why = `the AI database login lacks a grant (${String((e as PgErrorLike).message)})`;
      this.access.invalidate(why);
      return notSetUp('DB_LOGIN', why);
    }
    return null;
  }

  private fields(defs: readonly FieldDef[]): AiField[] {
    const seen = new Set<string>();
    return defs.map((d) => {
      if (d.name === '?column?') {
        const reason = 'every output column needs a name: add AS <name> to each expression';
        throw new AiReportError(AIR_ERR.QUERY_FAILED, 'An output column has no name.', {
          params: { reason },
        });
      }
      if (seen.has(d.name)) {
        const reason = `two output columns are both named ${d.name}: give each its own name with AS`;
        throw new AiReportError(AIR_ERR.QUERY_FAILED, 'Two output columns share a name.', {
          params: { reason },
        });
      }
      seen.add(d.name);
      return { name: d.name, dataTypeId: d.dataTypeID, kind: fieldKind(d.dataTypeID) };
    });
  }
}
