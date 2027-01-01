import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  CustomTypesConfig,
  Pool,
  PoolClient,
  QueryResult,
  QueryResultRow,
  types as pgTypes,
} from 'pg';

/**
 * Hand `date` columns back exactly as PostgreSQL wrote them — `'2026-08-15'`.
 *
 * node-pg's default parser turns a `date` into a JS Date at LOCAL midnight, and every one of these
 * rows is then JSON-serialized for an API response, which stamps it as UTC: on an IST server
 * `sq_quote_date = 2026-08-15` leaves as `2026-08-14T18:30:00.000Z` and every client reading the
 * first ten characters shows the day before. A calendar date names no instant, so there is nothing
 * for a timezone to do to it — the text form is the whole value.
 *
 * Scoped to the pools below rather than set globally (`pgTypes.setTypeParser`) so it stays visible
 * to whoever reads this service. `timestamptz` is untouched: that one IS an instant, and its
 * round-trip through UTC is correct.
 */
type PgValueParser = (value: string) => unknown;
const DATE_AS_TEXT: CustomTypesConfig = {
  getTypeParser: (oid, format): PgValueParser =>
    oid === pgTypes.builtins.DATE
      ? (value: string) => value
      : (pgTypes.getTypeParser(oid, format) as PgValueParser),
};

/**
 * The AI pool (Ask NexERP, owner D1): small, and a request waits at most 5 s for a connection.
 * At most 4: the nexerp_ai_reader role has CONNECTION LIMIT 5 across the cluster (migration
 * 20261214100000_ai_reader_role), and the role check needs no extra one.
 */
const AI_POOL_MAX = 3;
const AI_POOL_WAIT_MS = 5_000;
/** pg-pool's error when connectionTimeoutMillis passed while every client was checked out. */
const POOL_WAIT_TIMEOUT_MESSAGE = 'timeout exceeded when trying to connect';

/**
 * Why the AI pool gave no connection: NOT_CONFIGURED (no DATABASE_AI_URL), BUSY (every connection
 * in use for AI_POOL_WAIT_MS), CONNECT (the login or the network failed). The message holds no
 * password (pg's own error text names the user and the host only).
 */
export class AiPoolError extends Error {
  constructor(
    readonly kind: 'NOT_CONFIGURED' | 'BUSY' | 'CONNECT',
    message: string,
    opts?: { cause?: unknown },
  ) {
    super(message, opts);
    this.name = 'AiPoolError';
  }
}

@Injectable()
export class PgService implements OnModuleDestroy {
  private readonly logger = new Logger(PgService.name);
  private readonly pool: Pool;
  private readonly readOnlyPool: Pool;
  /**
   * Ask NexERP's own pool (owner D1, 13-12): AI-written SQL runs ONLY here, under the
   * DATABASE_AI_URL login (its own read-only role). Null when that is not set — there is no
   * fallback to the primary or the read-only pool.
   */
  private readonly aiPool: Pool | null;
  constructor(configService: ConfigService) {
    const connectionString = configService.get<string>('database.url');
    this.pool = new Pool({
      ...(connectionString ? { connectionString } : {}),
      types: DATE_AS_TEXT,
    });
    // Executor for user-configured SQL (grid/dropdown "run"). Prefer a dedicated
    // read-only DB role via DATABASE_READONLY_URL; in every case force sessions to
    // read-only so a statement that slips past validation still cannot write.
    const readOnlyConnectionString =
      configService.get<string>('database.readOnlyUrl') || connectionString;
    this.readOnlyPool = new Pool({
      ...(readOnlyConnectionString ? { connectionString: readOnlyConnectionString } : {}),
      options: '-c default_transaction_read_only=on',
      types: DATE_AS_TEXT,
    });
    const aiConnectionString = configService.get<string>('database.aiUrl')?.trim() || '';
    this.aiPool = aiConnectionString
      ? new Pool({
          connectionString: aiConnectionString,
          max: AI_POOL_MAX,
          connectionTimeoutMillis: AI_POOL_WAIT_MS,
          idleTimeoutMillis: 60_000,
          application_name: 'nexerp-ai',
          options: '-c default_transaction_read_only=on',
          types: DATE_AS_TEXT,
        })
      : null;
    // An idle connection the server dropped must not crash the process (no listener = throw).
    this.aiPool?.on('error', (error) =>
      this.logger.warn(`Ask NexERP AI pool: an idle connection failed (${error.message})`),
    );
    if (!configService.get<string>('database.readOnlyUrl')) {
      this.logger.warn(
        'DATABASE_READONLY_URL is not set — configured grid/dropdown SQL runs under the primary DB role with session-level read-only enforcement only. Configure a dedicated read-only role for defense in depth.',
      );
    }
  }
  /**
   * Run a parameterized query against the shared connection pool. Values are always passed as bound
   * parameters ($N) — never string-concatenated into the SQL.
   */
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[],
  ): Promise<QueryResult<T>> {
    return this.pool.query<T>(text, params as unknown[] | undefined);
  }
  /**
   * Run a parameterized query on the read-only pool. Use this for any SQL that originates from
   * user-configurable storage (grid_details.grid_sql, dropdown_details.dropdown_sql): the pool
   * connects with DATABASE_READONLY_URL when configured and forces
   * default_transaction_read_only=on, so write/DDL statements are rejected by PostgreSQL itself.
   */
  queryReadOnly<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[],
  ): Promise<QueryResult<T>> {
    return this.readOnlyPool.query<T>(text, params as unknown[] | undefined);
  }
  /**
   * Run one stored query inside an explicit `READ ONLY` transaction with its own statement timeout.
   *
   * `queryReadOnly` above already forces `default_transaction_read_only=on` at session level, which
   * makes each statement its own implicit read-only transaction. This adds the two things a stored
   * report query needs and an implicit transaction cannot give it:
   *
   *   * `BEGIN ... READ ONLY` explicitly, so the read-only property is a property of THIS
   *     transaction rather than of a session setting that a future `SET` could move. The printing
   *     engine's §4 names "the query run in a READ ONLY transaction" as one of its three runtime
   *     boundaries, and this is the statement that makes that literally true rather than nearly so.
   *   * `SET LOCAL statement_timeout`, which is per-transaction and reverts on COMMIT. A template
   *     author sets `ptd_timeout_ms` per dataset, and a timeout applied to the pool would apply to
   *     every other caller sharing it.
   *
   * A dedicated client is checked out for the transaction and always released, including when the
   * statement is cancelled by the timeout — that path throws, and an unreleased client would leak a
   * pool slot per bad query until the counter queue stalled.
   */
  async queryReadOnlyTx<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: readonly unknown[] | undefined,
    timeoutMs: number,
    opts: { jit?: boolean } = {},
  ): Promise<QueryResult<T>> {
    const client = await this.readOnlyPool.connect();
    try {
      await client.query('BEGIN READ ONLY');
      // Bound as a literal because SET does not take parameters. The value is an
      // integer this service computed, never caller text.
      await client.query(`SET LOCAL statement_timeout = ${Math.trunc(timeoutMs)}`);
      // A wide list over a year of bills: compiling the plan costs more than running it.
      if (opts.jit === false) {
        await client.query('SET LOCAL jit = off');
      }
      const result = await client.query<T>(text, params as unknown[] | undefined);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      // Best-effort: the transaction may already be aborted, and a rollback that
      // throws must not replace the error that actually explains the failure.
      try {
        await client.query('ROLLBACK');
      } catch {
        // ignored on purpose — see above
      }
      throw error;
    } finally {
      client.release();
    }
  }
  /** A DATABASE_AI_URL login is configured (owner D1): AI-written SQL may run, once checked safe. */
  hasAiPool(): boolean {
    return this.aiPool !== null;
  }
  /**
   * One plain statement on the AI pool, as the AI's own role (the role check of Ask NexERP reads
   * pg_roles / pg_class / pg_proc through it). Never for anything the AI wrote: that goes through
   * {@link queryAiTxCapped}.
   */
  async queryAi<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: readonly unknown[],
  ): Promise<QueryResult<T>> {
    const client = await this.connectAi();
    try {
      return await client.query<T>(text, params as unknown[] | undefined);
    } finally {
      client.release();
    }
  }
  /**
   * Ask NexERP (plan §4.7, owner D1): one AI-written query, on the AI's own pool and login
   * (DATABASE_AI_URL — never the primary or the read-only pool), whose size is not known in
   * advance. The rows are read through a cursor, at most `maxRows + 1` of them, so a query that
   * would return a million rows never sends them; `truncated` says there were more.
   *
   * `BEGIN READ ONLY`, `SET LOCAL statement_timeout` (it applies to the DECLARE and to the FETCH,
   * each), `SET LOCAL work_mem` (temp_file_limit is set on the role: it is superuser-only), plus
   * for an ad-hoc report query `plan_cache_mode = force_custom_plan`, `jit = off` and
   * `cursor_tuple_fraction = 1.0` (every row up to the cap is read).
   *
   * No connection within AI_SQL_POOL_WAIT_MS throws {@link AiPoolError} BUSY (all in use) or
   * CONNECT (the login failed); no DATABASE_AI_URL throws NOT_CONFIGURED.
   */
  async queryAiTxCapped<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params: readonly unknown[] | undefined,
    opts: { timeoutMs: number; maxRows: number; workMemKb: number },
  ): Promise<{ rows: T[]; fields: QueryResult<T>['fields']; truncated: boolean }> {
    const cap = Math.max(1, Math.trunc(opts.maxRows));
    const client = await this.connectAi();
    let broken = false;
    try {
      await client.query('BEGIN READ ONLY');
      // Nothing a session set before carries into this run (the role's defaults and the pool's
      // connection options come back); the SET LOCALs below then end with the transaction.
      await client.query('RESET ALL');
      // Literals because SET does not take parameters; every value is an integer computed here.
      await client.query(`SET LOCAL statement_timeout = ${Math.max(1, Math.trunc(opts.timeoutMs))}`);
      await client.query(`SET LOCAL work_mem = ${Math.max(64, Math.trunc(opts.workMemKb))}`);
      await client.query('SET LOCAL plan_cache_mode = force_custom_plan');
      await client.query('SET LOCAL jit = off');
      await client.query('SET LOCAL cursor_tuple_fraction = 1.0');
      await client.query(
        `DECLARE ai_capped NO SCROLL CURSOR FOR ${text}`,
        params as unknown[] | undefined,
      );
      const result = await client.query<T>(`FETCH FORWARD ${cap + 1} FROM ai_capped`);
      await client.query('CLOSE ai_capped');
      await client.query('COMMIT');
      const truncated = result.rows.length > cap;
      return {
        rows: truncated ? result.rows.slice(0, cap) : result.rows,
        fields: result.fields,
        truncated,
      };
    } catch (error) {
      try {
        await client.query('ROLLBACK');
      } catch {
        // The connection itself is gone: it must not go back to the pool.
        broken = true;
      }
      throw error;
    } finally {
      client.release(broken);
    }
  }
  private async connectAi(): Promise<PoolClient> {
    if (!this.aiPool) {
      throw new AiPoolError('NOT_CONFIGURED', 'DATABASE_AI_URL is not set');
    }
    try {
      return await this.aiPool.connect();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      // pg-pool's own words for "waited connectionTimeoutMillis for a free client".
      const busy = message === POOL_WAIT_TIMEOUT_MESSAGE;
      throw new AiPoolError(
        busy ? 'BUSY' : 'CONNECT',
        busy
          ? `no free AI query connection within ${AI_POOL_WAIT_MS} ms (${AI_POOL_MAX} in use)`
          : `the AI database login failed: ${message}`,
        { cause: error },
      );
    }
  }
  async onModuleDestroy(): Promise<void> {
    await Promise.all([this.pool.end(), this.readOnlyPool.end(), this.aiPool?.end()]);
  }
}
