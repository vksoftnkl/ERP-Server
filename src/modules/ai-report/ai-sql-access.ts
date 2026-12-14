import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiPoolError, PgService } from 'src/database/pg/pg.service';
import { bugCaptureRoleOf } from '../bug-log/bug-log.utils';
import { AI_COMPANY_SQL_RUNS_MAX, AI_SQL_RECHECK_MS } from './ai-report.constants';
import { AIR_ERR, AiReportError, type AirSetupReason } from './ai-report.errors';

/**
 * Who may run AI-written SQL on this server (security review 13-12, owner D1 / D2).
 *
 *   D2 — only a shop server: SERVER_ROLE=SITE written, read exactly as the Bug Log reads it
 *        (bugCaptureRoleOf: SITE | LIVE | NONE). LIVE / NONE = not set up.
 *   D1 — only under its own login (DATABASE_AI_URL, PgService's AI pool), and only when that login
 *        is SAFE: not a superuser, no BYPASSRLS, not a member of a role that is either, owns no
 *        table (nor is a member of a table owner), and can INSERT / UPDATE / DELETE / TRUNCATE no
 *        table. Checked once at first use, as the login itself (pg_has_role / has_table_privilege
 *        on its own session), and kept; an unsafe or unreadable login is checked again after
 *        AI_SQL_RECHECK_MS, and a run that fails on the login (connection, 42501) drops what was
 *        kept. One server line says why whenever the answer changes.
 *
 * The same check reads, as that login sees them, the names of the functions a whole row could be
 * passed to (one argument of record / composite / "any" / anyelement …): the SQL guard refuses
 * `alias.<name>` for them (attribute notation, finding 1), beside its own static list.
 *
 * Also the per-company limit of stored-SQL runs at once (finding 5): re-run, saved run, a poll
 * whose rows are gone — at most AI_COMPANY_SQL_RUNS_MAX, the next answers AIR_AI_BUSY.
 */

export type AiSqlAccessState =
  | { ready: true; recordFunctions: ReadonlySet<string> }
  | { ready: false; setup: AirSetupReason; why: string };

interface RoleCheckRow {
  role_name: string;
  is_super: boolean;
  bypass_rls: boolean;
  member_of_super: boolean;
  owns_table: boolean;
  can_write: boolean;
}

/** Runs as the AI login itself: every privilege function answers for current_user. */
export const AI_ROLE_CHECK_SQL = `
SELECT current_user::text AS role_name,
       r.rolsuper AS is_super,
       r.rolbypassrls AS bypass_rls,
       EXISTS (SELECT 1 FROM pg_roles m
                WHERE m.oid <> r.oid AND (m.rolsuper OR m.rolbypassrls)
                  AND pg_has_role(r.oid, m.oid, 'MEMBER')) AS member_of_super,
       EXISTS (SELECT 1 FROM pg_class c
                WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f', 'S')
                  AND pg_has_role(r.oid, c.relowner, 'MEMBER')) AS owns_table,
       EXISTS (SELECT 1 FROM pg_class c
                 JOIN pg_namespace n ON n.oid = c.relnamespace
                WHERE c.relkind IN ('r', 'p', 'v', 'm', 'f')
                  AND n.nspname NOT IN ('pg_catalog', 'information_schema')
                  AND n.nspname NOT LIKE 'pg\\_toast%'
                  AND (has_table_privilege(r.oid, c.oid, 'INSERT, UPDATE, DELETE, TRUNCATE')
                       OR has_any_column_privilege(r.oid, c.oid, 'INSERT, UPDATE'))) AS can_write
  FROM pg_roles r
 WHERE r.rolname = current_user`;

/**
 * Functions one whole-row value can be passed to: first argument record, "any", anyelement,
 * anynonarray, anycompatible, anycompatiblenonarray or a composite type (a RECORD coerces to any
 * composite type), or variadic of one of those, and callable with one argument.
 */
export const AI_RECORD_FUNCTIONS_SQL = `
WITH danger AS (
  SELECT unnest(ARRAY['record'::regtype, '"any"'::regtype, 'anyelement'::regtype,
                      'anynonarray'::regtype, 'anycompatible'::regtype,
                      'anycompatiblenonarray'::regtype])::oid AS t
)
SELECT DISTINCT lower(p.proname) AS name
  FROM pg_proc p
 WHERE p.pronargs >= 1
   AND p.pronargs - p.pronargdefaults <= 1
   AND (p.proargtypes[0] IN (SELECT t FROM danger)
        OR p.provariadic IN (SELECT t FROM danger)
        OR EXISTS (SELECT 1 FROM pg_type ty
                    WHERE ty.oid = p.proargtypes[0] AND (ty.typtype = 'c' OR ty.typrelid <> 0)))`;

/** The plain reasons a login is unsafe, or [] when it is safe. */
export function unsafeReasons(row: RoleCheckRow): string[] {
  const out: string[] = [];
  if (row.is_super) out.push('is a superuser');
  if (row.bypass_rls) out.push('has BYPASSRLS');
  if (row.member_of_super) out.push('is a member of a superuser / BYPASSRLS role');
  if (row.owns_table) out.push('owns a table (or is a member of a table owner)');
  if (row.can_write) out.push('can INSERT / UPDATE / DELETE / TRUNCATE a table');
  return out;
}

@Injectable()
export class AiSqlAccess {
  private readonly logger = new Logger('AskNexERP');
  private kept: { state: AiSqlAccessState; at: number } | null = null;
  private pending: Promise<AiSqlAccessState> | null = null;
  private lastWhy: string | null = null;
  private readonly companyRuns = new Map<string, number>();

  constructor(
    private readonly config: ConfigService,
    private readonly pg: PgService,
  ) {}

  /** D2: a shop server (SERVER_ROLE=SITE written). Save / rename / delete need only this. */
  siteOnly(): AiSqlAccessState | null {
    const role = bugCaptureRoleOf(this.config);
    if (role === 'SITE') return null;
    return this.not(
      'SERVER_ROLE',
      role === 'LIVE'
        ? 'SERVER_ROLE=LIVE: Ask NexERP works only on a shop server (SERVER_ROLE=SITE)'
        : 'SERVER_ROLE=SITE is not set: Ask NexERP works only on a shop server',
    );
  }

  /** D2 + D1: may AI-written SQL run here now? (Status; never throws.) */
  async state(now = Date.now()): Promise<AiSqlAccessState> {
    const site = this.siteOnly();
    if (site) return site;
    if (!this.pg.hasAiPool()) {
      return this.not(
        'DB_LOGIN',
        'DATABASE_AI_URL is not set: the AI SQL of Ask NexERP does not run on this server',
      );
    }
    const k = this.kept;
    if (k && (k.state.ready || now - k.at < AI_SQL_RECHECK_MS)) return k.state;
    this.pending ??= this.check().finally(() => {
      this.pending = null;
    });
    return this.pending;
  }

  /** 503 AIR_NOT_SET_UP (detail `setup`) unless AI-written SQL may run; else the function names. */
  async assertReady(): Promise<ReadonlySet<string>> {
    const s = await this.state();
    if (!s.ready) throw notSetUp(s.setup, s.why);
    return s.recordFunctions;
  }

  /** 503 AIR_NOT_SET_UP on a server that is not a shop server (owner D2). */
  assertSite(): void {
    const s = this.siteOnly();
    if (s && !s.ready) throw notSetUp(s.setup, s.why);
  }

  /** A run failed on the login itself: check it again at next use. */
  invalidate(why: string): void {
    if (this.kept) this.logger.warn(`AI database login: ${why}; it is checked again at next use`);
    this.kept = null;
  }

  /** At most AI_COMPANY_SQL_RUNS_MAX stored-SQL runs of one company at once; more: 503 AIR_AI_BUSY. */
  async withCompanySlot<T>(companyId: string, run: () => Promise<T>): Promise<T> {
    const key = companyId.toLowerCase();
    const n = this.companyRuns.get(key) ?? 0;
    if (n >= AI_COMPANY_SQL_RUNS_MAX) {
      throw new AiReportError(
        AIR_ERR.AI_BUSY,
        `Ask NexERP is busy: this company already runs ${n} reports.`,
        {
          extra: { busy: 'COMPANY' },
          params: { reason: `${n} stored-SQL runs of company ${key} at once` },
        },
      );
    }
    this.companyRuns.set(key, n + 1);
    try {
      return await run();
    } finally {
      const left = (this.companyRuns.get(key) ?? 1) - 1;
      if (left > 0) this.companyRuns.set(key, left);
      else this.companyRuns.delete(key);
    }
  }

  /** Specs: runs of a company now. */
  runningFor(companyId: string): number {
    return this.companyRuns.get(companyId.toLowerCase()) ?? 0;
  }

  private async check(): Promise<AiSqlAccessState> {
    let state: AiSqlAccessState;
    let keep = true;
    try {
      const { rows } = await this.pg.queryAi<RoleCheckRow>(AI_ROLE_CHECK_SQL);
      const row = rows[0];
      const reasons = row ? unsafeReasons(row) : ['could not be read from pg_roles'];
      if (reasons.length > 0) {
        state = this.not(
          'DB_LOGIN',
          `DATABASE_AI_URL logs in as ${row?.role_name ?? '?'}, which ${reasons.join(', ')}: ` +
            'Ask NexERP will not run AI SQL with it',
        );
      } else {
        const fns = await this.pg.queryAi<{ name: string }>(AI_RECORD_FUNCTIONS_SQL);
        state = { ready: true, recordFunctions: new Set(fns.rows.map((r) => r.name)) };
        this.say(`AI database login ${row.role_name} checked: read-only, AI SQL runs under it`);
      }
    } catch (e) {
      // A busy pool is not an answer about the login: nothing is kept, the next use checks again.
      keep = !(e instanceof AiPoolError && e.kind === 'BUSY');
      const text = e instanceof Error ? e.message : String(e);
      state = this.not('DB_LOGIN', `DATABASE_AI_URL: the login check failed (${text.slice(0, 300)})`);
    }
    this.kept = keep ? { state, at: Date.now() } : null;
    return state;
  }

  private not(setup: AirSetupReason, why: string): AiSqlAccessState {
    this.say(why, true);
    return { ready: false, setup, why };
  }

  /** One line whenever the answer changes, never one per request. */
  private say(why: string, warn = false): void {
    if (why === this.lastWhy) return;
    this.lastWhy = why;
    if (warn) this.logger.warn(why);
    else this.logger.log(why);
  }
}

export function notSetUp(setup: AirSetupReason, why: string): AiReportError {
  return new AiReportError(AIR_ERR.NOT_SET_UP, 'Ask NexERP is not set up on this server.', {
    extra: { setup },
    params: { reason: why },
  });
}
