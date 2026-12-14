import { parseSync } from 'libpg-query';
import { AiPoolError, type PgService } from 'src/database/pg/pg.service';
import type { AskAnswerColumn } from './ai-answer.schema';
import {
  AiQueryRunner,
  buildColumns,
  cellText,
  expandAiSql,
  fieldKind,
  istDateTime,
  mapRunError,
  maskQuoted,
  sumTotals,
  assertResultSize,
  type AiField,
} from './ai-query.runner';
import { AI_SQL_WORK_MEM_KB } from './ai-report.constants';
import { AIR_ERR, AiReportError } from './ai-report.errors';
import { notSetUp, type AiSqlAccess } from './ai-sql-access';
import { ensureSqlParser, guardAiSqlSync, type AiSqlGuardPass } from './ai-sql-guard';
import { aiViewByName } from './catalogue/catalogue';

beforeAll(async () => {
  await ensureSqlParser();
});

const pass = (sql: string): AiSqlGuardPass => {
  const r = guardAiSqlSync(sql);
  if (!r.ok) throw new Error(r.reason);
  return r;
};

const oneSelect = (text: string): boolean => {
  const stmts = (parseSync(text) as unknown as { stmts: Array<{ stmt: Record<string, unknown> }> })
    .stmts;
  return stmts.length === 1 && Object.keys(stmts[0].stmt)[0] === 'SelectStmt';
};

describe('expandAiSql', () => {
  it('puts ai_params and the views it uses in front of a plain query', () => {
    const sql = 'SELECT branch_name, count(*) AS n FROM sales_bill GROUP BY branch_name';
    const text = expandAiSql(sql, pass(sql));
    expect(
      text.startsWith(
        'WITH ai_params AS NOT MATERIALIZED (SELECT $1::uuid AS company_id, $2::uuid[] AS branch_ids, $3::date AS today)',
      ),
    ).toBe(true);
    expect(text).toContain(`sales_bill AS NOT MATERIALIZED (${aiViewByName('sales_bill')!.sql()}`);
    expect(text).not.toContain('sales_line AS NOT MATERIALIZED');
    expect(text.endsWith(`\n${sql}`)).toBe(true);
    expect(oneSelect(text)).toBe(true);
  });

  it('joins its list in front of the query’s own WITH list', () => {
    const sql =
      'WITH recent AS (SELECT party_id FROM sales_bill) SELECT p.party_name FROM party p JOIN recent r USING (party_id)';
    const text = expandAiSql(sql, pass(sql));
    expect(text.match(/\bWITH\b/g)?.length).toBeGreaterThanOrEqual(1);
    expect(text).toContain(',\nrecent AS (SELECT party_id FROM sales_bill) SELECT p.party_name');
    expect(text).toContain('party AS NOT MATERIALIZED (');
    expect(oneSelect(text)).toBe(true);
  });

  it.each([
    'TABLE sales_bill',
    "VALUES (1, 'a')",
    'SELECT 1 AS one',
    '(WITH x AS (SELECT doc_no FROM sales_bill) SELECT doc_no FROM x) UNION ALL SELECT doc_no FROM sales_bill',
    'with lower_case AS (SELECT doc_no FROM sales_bill) SELECT * FROM lower_case',
  ])('stays one SELECT: %s', (sql) => {
    expect(oneSelect(expandAiSql(sql, pass(sql)))).toBe(true);
  });
});

describe('errors', () => {
  it('masks quoted values that are not text of the query', () => {
    const sql = "SELECT * FROM sales_bill WHERE doc_no = 'X1'";
    expect(maskQuoted('invalid input syntax for type numeric: "12abc"', sql)).toBe(
      "invalid input syntax for type numeric: '?'",
    );
    expect(maskQuoted('column "doc_no" is ambiguous near \'X1\'', sql)).toBe(
      'column "doc_no" is ambiguous near \'X1\'',
    );
    expect(maskQuoted('Perhaps you meant "sales_line.item_name" or "secret"', sql)).toBe(
      'Perhaps you meant "sales_line.item_name" or \'?\'',
    );
  });

  it('57014 → AIR_QUERY_TOO_SLOW; another SQLSTATE → AIR_QUERY_FAILED; anything else passes through', () => {
    const slow = mapRunError(
      { code: '57014', message: 'canceling statement due to statement timeout' },
      'SELECT 1',
    );
    expect(slow).toBeInstanceOf(AiReportError);
    expect((slow as AiReportError).code).toBe(AIR_ERR.QUERY_TOO_SLOW);
    const bad = mapRunError(
      {
        code: '42703',
        message: 'column "no_such_column" does not exist',
        hint: 'Perhaps you meant "doc_no".',
      },
      'SELECT no_such_column FROM sales_bill',
    ) as AiReportError;
    expect(bad.code).toBe(AIR_ERR.QUERY_FAILED);
    expect(bad.params?.reason).toBe(
      'SQLSTATE 42703: column "no_such_column" does not exist. Hint: Perhaps you meant "doc_no".',
    );
    const conn = new Error('connect ECONNREFUSED');
    expect(mapRunError(conn, 'SELECT 1')).toBe(conn);
  });
});

describe('values', () => {
  it('maps PostgreSQL types', () => {
    expect([23, 20, 21].map(fieldKind)).toEqual(['integer', 'integer', 'integer']);
    expect([1700, 701].map(fieldKind)).toEqual(['number', 'number']);
    expect([1082, 1114, 1184, 16, 25, 2950].map(fieldKind)).toEqual([
      'date',
      'datetime',
      'datetime',
      'boolean',
      'text',
      'text',
    ]);
  });

  it('every cell is a string or null', () => {
    expect(cellText(null)).toBeNull();
    expect(cellText(undefined)).toBeNull();
    expect(cellText('12.50')).toBe('12.50');
    expect(cellText(3)).toBe('3');
    expect(cellText(Number.NaN)).toBeNull();
    expect(cellText(BigInt('9007199254740993'))).toBe('9007199254740993');
    expect(cellText(true)).toBe('true');
    expect(cellText(new Date('2026-12-13T04:30:00Z'))).toBe('13/12/2026 10:00 AM');
    expect(cellText({ toPostgres: () => '3 days' })).toBe('3 days');
    expect(cellText(['a', 'b'])).toBe('["a","b"]');
  });

  it('IST date-times: midnight and noon', () => {
    expect(istDateTime(new Date('2026-12-12T18:30:00Z'))).toBe('13/12/2026 12:00 AM');
    expect(istDateTime(new Date('2026-12-13T06:30:00Z'))).toBe('13/12/2026 12:00 PM');
  });
});

describe('buildColumns / sumTotals', () => {
  const fields: AiField[] = [
    { name: 'branch_name', dataTypeId: 25, kind: 'text' },
    { name: 'bills', dataTypeId: 20, kind: 'integer' },
    { name: 'net_sales', dataTypeId: 1700, kind: 'number' },
    { name: 'qty_sold', dataTypeId: 1700, kind: 'number' },
    { name: 'last_date', dataTypeId: 1082, kind: 'date' },
  ];
  const ai: AskAnswerColumn[] = [
    { field: 'branch_name', header: 'Branch', type: 'money', align: 'right', total: 'sum' },
    { field: 'net_sales', header: 'Net sales', type: 'money', align: 'right', total: 'sum' },
    { field: 'not_in_result', header: 'Gone', type: 'text', align: 'left', total: 'none' },
  ];

  it('follows the result: drops unknown AI columns, fills undescribed ones, fixes types that do not fit', () => {
    expect(buildColumns(ai, fields)).toEqual([
      { field: 'branch_name', header: 'Branch', type: 'text', align: 'right', total: 'none' },
      { field: 'bills', header: 'Bills', type: 'count', align: 'right', total: 'none' },
      { field: 'net_sales', header: 'Net sales', type: 'money', align: 'right', total: 'sum' },
      { field: 'qty_sold', header: 'Qty sold', type: 'qty', align: 'right', total: 'none' },
      { field: 'last_date', header: 'Last date', type: 'date', align: 'center', total: 'none' },
    ]);
  });

  it('adds money exactly (Prisma.Decimal) and skips non-numbers', () => {
    const cols: AskAnswerColumn[] = [
      { field: 'v', header: 'V', type: 'money', align: 'right', total: 'sum' },
    ];
    expect(
      sumTotals(cols, [{ v: '0.1' }, { v: '0.2' }, { v: null }, { v: 'abc' }, { v: '-0.05' }]),
    ).toEqual({ v: '0.25' });
  });

  it('keeps the scale the rows show', () => {
    const cols: AskAnswerColumn[] = [
      { field: 'v', header: 'V', type: 'money', align: 'right', total: 'sum' },
      { field: 'n', header: 'N', type: 'count', align: 'right', total: 'sum' },
    ];
    expect(
      sumTotals(cols, [
        { v: '35278.00', n: '31' },
        { v: '11052.00', n: '3' },
      ]),
    ).toEqual({ v: '46330.00', n: '34' });
  });
});

describe('assertResultSize', () => {
  it('passes a normal answer', () => {
    expect(() => assertResultSize([{ a: 'x'.repeat(100), b: null }], 8000, 1000)).not.toThrow();
  });

  it('refuses one value over the cell cap with AIR_QUERY_FAILED and a reason for the retry', () => {
    let err: unknown;
    try {
      assertResultSize([{ names: 'x'.repeat(9000) }], 8000, 6_000_000);
    } catch (e) {
      err = e;
    }
    expect(err).toBeInstanceOf(AiReportError);
    expect((err as AiReportError).code).toBe('AIR_QUERY_FAILED');
    expect((err as AiReportError).params?.reason).toMatch(/names has 9000 characters/);
  });

  it('refuses an answer over the total cap', () => {
    const rows = Array.from({ length: 20 }, () => ({ a: 'y'.repeat(100) }));
    expect(() => assertResultSize(rows, 8000, 1500)).toThrow(/too large/);
  });
});

describe('AiQueryRunner.run', () => {
  const scope = { companyId: 'c0', branchIds: ['b1', 'b2'], todayIso: '2026-12-13' };
  const opts = { timeoutMs: 10000, rowCap: 2000 };

  function runner(
    impl: (...a: unknown[]) => Promise<unknown>,
    ready: () => Promise<ReadonlySet<string>> = async () => new Set<string>(),
  ) {
    const queryAiTxCapped = jest.fn(impl);
    const access = { assertReady: jest.fn(ready), invalidate: jest.fn() };
    return {
      r: new AiQueryRunner(
        { queryAiTxCapped } as unknown as PgService,
        access as unknown as AiSqlAccess,
      ),
      queryAiTxCapped,
      access,
    };
  }

  it('a refused query never reaches the database', async () => {
    const { r, queryAiTxCapped } = runner(async () => ({
      rows: [],
      fields: [],
      truncated: false,
    }));
    await expect(r.run('SELECT pg_sleep(5)', scope, opts)).rejects.toMatchObject({
      code: AIR_ERR.QUERY_REFUSED,
      params: { reason: 'the function pg_sleep is not allowed' },
    });
    expect(queryAiTxCapped).not.toHaveBeenCalled();
  });

  it('owner D1 / D2: nothing is guarded or run unless the AI login is ready', async () => {
    const { r, queryAiTxCapped } = runner(
      async () => ({ rows: [], fields: [], truncated: false }),
      async () => {
        throw notSetUp('DB_LOGIN', 'DATABASE_AI_URL is not set');
      },
    );
    await expect(
      r.run('SELECT count(*) AS n FROM sales_bill', scope, opts),
    ).rejects.toMatchObject({ code: AIR_ERR.NOT_SET_UP, extra: { setup: 'DB_LOGIN' } });
    expect(queryAiTxCapped).not.toHaveBeenCalled();
  });

  it('the AI login names more functions: alias.<name> is refused for them too', async () => {
    const sql = 'WITH t AS (SELECT branch_name AS my_rowfn FROM sales_bill) SELECT t.my_rowfn FROM t';
    const ok = runner(async () => ({ rows: [], fields: [], truncated: false }));
    await expect(ok.r.run(sql, scope, opts)).resolves.toMatchObject({ rowCount: 0 });
    const strict = runner(
      async () => ({ rows: [], fields: [], truncated: false }),
      async () => new Set(['my_rowfn']),
    );
    await expect(strict.r.run(sql, scope, opts)).rejects.toMatchObject({
      code: AIR_ERR.QUERY_REFUSED,
    });
  });

  it('a busy AI pool is AIR_AI_BUSY; a failing login or a missing grant is AIR_NOT_SET_UP', async () => {
    const busy = runner(async () => {
      throw new AiPoolError('BUSY', 'no free AI query connection');
    });
    await expect(busy.r.run('SELECT count(*) AS n FROM sales_bill', scope, opts)).rejects.toMatchObject(
      { code: AIR_ERR.AI_BUSY, extra: { busy: 'DB' } },
    );
    expect(busy.access.invalidate).not.toHaveBeenCalled();

    const login = runner(async () => {
      throw new AiPoolError('CONNECT', 'password authentication failed for user "nexerp_ai_reader"');
    });
    await expect(login.r.run('SELECT count(*) AS n FROM sales_bill', scope, opts)).rejects.toMatchObject(
      { code: AIR_ERR.NOT_SET_UP, extra: { setup: 'DB_LOGIN' } },
    );
    expect(login.access.invalidate).toHaveBeenCalledTimes(1);

    const grant = runner(async () => {
      throw Object.assign(new Error('permission denied for table sale_bill'), { code: '42501' });
    });
    const err = await grant.r.run('SELECT count(*) AS n FROM sales_bill', scope, opts).catch((e) => e);
    expect(err).toMatchObject({ code: AIR_ERR.NOT_SET_UP });
    expect((err as AiReportError).params?.reason).toContain('permission denied for table sale_bill');
    expect(grant.access.invalidate).toHaveBeenCalledTimes(1);
  });

  it('binds company, branches and today; caps, times out and sets work_mem; returns string cells', async () => {
    const { r, queryAiTxCapped } = runner(async () => ({
      rows: [{ branch_name: 'Coimbatore', n: 3, total: '10.50' }],
      fields: [
        { name: 'branch_name', dataTypeID: 25 },
        { name: 'n', dataTypeID: 20 },
        { name: 'total', dataTypeID: 1700 },
      ],
      truncated: true,
    }));
    const sql =
      'SELECT branch_name, count(*) AS n, sum(net_value) AS total FROM sales_bill GROUP BY branch_name';
    const out = await r.run(sql, scope, opts);
    const [text, params, o] = queryAiTxCapped.mock.calls[0] as unknown[];
    expect(text).toBe(expandAiSql(sql, pass(sql)));
    expect(params).toEqual(['c0', ['b1', 'b2'], '2026-12-13']);
    expect(o).toEqual({ timeoutMs: 10000, maxRows: 2000, workMemKb: AI_SQL_WORK_MEM_KB });
    expect(out).toMatchObject({
      rows: [{ branch_name: 'Coimbatore', n: '3', total: '10.50' }],
      rowCount: 1,
      truncated: true,
      views: ['sales_bill'],
      fields: [
        { name: 'branch_name', kind: 'text' },
        { name: 'n', kind: 'integer' },
        { name: 'total', kind: 'number' },
      ],
    });
  });

  it('an unnamed or doubled output column is AIR_QUERY_FAILED with a reason for the retry', async () => {
    const unnamed = runner(async () => ({
      rows: [],
      fields: [{ name: '?column?', dataTypeID: 23 }],
      truncated: false,
    }));
    await expect(unnamed.r.run('SELECT 1 + 1', scope, opts)).rejects.toMatchObject({
      code: AIR_ERR.QUERY_FAILED,
      params: { reason: expect.stringContaining('AS <name>') },
    });
    const doubled = runner(async () => ({
      rows: [],
      fields: [
        { name: 'a', dataTypeID: 23 },
        { name: 'a', dataTypeID: 23 },
      ],
      truncated: false,
    }));
    await expect(doubled.r.run('SELECT 1 AS a, 2 AS a', scope, opts)).rejects.toMatchObject({
      code: AIR_ERR.QUERY_FAILED,
    });
  });

  it('a timeout from the database is AIR_QUERY_TOO_SLOW', async () => {
    const { r } = runner(async () => {
      throw Object.assign(new Error('canceling statement due to statement timeout'), {
        code: '57014',
      });
    });
    await expect(r.run('SELECT count(*) AS n FROM sales_line', scope, opts)).rejects.toMatchObject({
      code: AIR_ERR.QUERY_TOO_SLOW,
    });
  });
});
