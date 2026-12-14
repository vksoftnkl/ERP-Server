import { Prisma } from '@prisma/client';
import type { AskAnswerColumn } from './ai-answer.schema';
import { AiAskRegistry, answerChars } from './ai-ask.registry';
import { AiReportCore, normalizeQuestion, sanitizeChart, storedColumns } from './ai-report.core';
import {
  AIR_ERR,
  AiReportError,
  isAirCode,
  type AirCode,
  publicAirError,
  toAirHttpException,
} from './ai-report.errors';
import { costWithReserve, istDay, limitReached, readAiSettings } from './ai-settings';
import type { AiRunResult } from './ai-query.runner';
import { AiSqlAccess } from './ai-sql-access';
import { AI_CATALOGUE_VERSION } from './catalogue/catalogue';

const cols: AskAnswerColumn[] = [
  { field: 'branch_name', header: 'Branch', type: 'text', align: 'left', total: 'none' },
  { field: 'net_sales', header: 'Net sales', type: 'money', align: 'right', total: 'sum' },
];

describe('readAiSettings', () => {
  const from = (o: Record<string, string | null>) => (k: string) => (k in o ? o[k] : null);

  it('reads the catalogue defaults when nothing is set', () => {
    const s = readAiSettings(from({}));
    expect(s.askEnabled).toBe(false);
    expect(s.dailyQuestionsCompany).toBe(100);
    expect(s.dailyQuestionsUser).toBe(30);
    expect(s.dailyCostLimitUsd.toFixed(2)).toBe('5.00');
    expect(s.showQuery).toBe(true);
    expect(s.branchScope).toBe('COMPANY');
    expect(s.rowCap).toBe(2000);
    expect(s.queryTimeoutMs).toBe(10_000);
    expect(s.effort).toBe('medium');
  });

  it('reads set values and clamps a hand-edited one to the bounds', () => {
    const s = readAiSettings(
      from({
        'ai.ask_enabled': 'true',
        'ai.daily_questions_company': '7',
        'ai.daily_questions_user': '-3',
        'ai.daily_cost_limit_usd': '0.50',
        'ai.show_query': 'false',
        'ai.branch_scope': 'login_branch',
        'ai.row_cap': '50',
        'ai.query_timeout_seconds': '999',
        'ai.effort': 'HIGH',
      }),
    );
    expect(s).toMatchObject({
      askEnabled: true,
      dailyQuestionsCompany: 7,
      dailyQuestionsUser: 0,
      showQuery: false,
      branchScope: 'LOGIN_BRANCH',
      rowCap: 100,
      queryTimeoutMs: 60_000,
      effort: 'high',
    });
    expect(s.dailyCostLimitUsd.toString()).toBe('0.5');
  });

  it('falls back on rubbish', () => {
    const s = readAiSettings(
      from({
        'ai.ask_enabled': 'maybe',
        'ai.row_cap': 'abc',
        'ai.daily_cost_limit_usd': 'x',
        'ai.effort': 'max',
      }),
    );
    expect(s.askEnabled).toBe(false);
    expect(s.rowCap).toBe(2000);
    expect(s.dailyCostLimitUsd.toFixed(2)).toBe('5.00');
    expect(s.effort).toBe('medium');
  });
});

describe('limitReached', () => {
  const s = readAiSettings(
    (k) =>
      ({
        'ai.daily_questions_company': '10',
        'ai.daily_questions_user': '3',
        'ai.daily_cost_limit_usd': '1',
      })[k] ?? null,
  );
  const u = (companyToday: number, userToday: number, cost: string) => ({
    companyToday,
    userToday,
    costTodayUsd: new Prisma.Decimal(cost),
  });

  it('is null under every cap', () => expect(limitReached(s, u(9, 2, '0.99'))).toBeNull());
  it('checks the company count first', () =>
    expect(limitReached(s, u(10, 3, '2'))).toBe('COMPANY'));
  it('then the user count', () => expect(limitReached(s, u(4, 3, '2'))).toBe('USER'));
  it('then the cost', () => expect(limitReached(s, u(4, 1, '1.000000'))).toBe('COST'));
  it('finding 10: a RUNNING ask reserves US$ 0.10 of the cost cap', () => {
    expect(costWithReserve({ ...u(4, 1, '0.75'), runningToday: 2 }).toFixed(2)).toBe('0.95');
    expect(limitReached(s, { ...u(4, 1, '0.75'), runningToday: 2 })).toBeNull();
    expect(limitReached(s, { ...u(4, 1, '0.75'), runningToday: 3 })).toBe('COST');
    expect(limitReached(s, { ...u(4, 1, '0.75'), runningToday: 0 })).toBeNull();
  });
});

describe('istDay', () => {
  it('is the India day, whatever the server zone', () => {
    expect(istDay(new Date('2026-12-13T18:29:00Z'))).toBe('2026-12-13');
    expect(istDay(new Date('2026-12-13T18:31:00Z'))).toBe('2026-12-14');
  });
});

describe('normalizeQuestion', () => {
  it('trims and folds white space', () => {
    expect(normalizeQuestion("  Today's   sales\n by\tbranch  ")).toBe("Today's sales by branch");
    expect(normalizeQuestion(' \n ')).toBe('');
  });
});

describe('sanitizeChart', () => {
  it('keeps a chart over a label and a number column', () => {
    expect(
      sanitizeChart({ type: 'bar', labelField: 'branch_name', valueField: 'net_sales' }, cols),
    ).toEqual({
      type: 'bar',
      labelField: 'branch_name',
      valueField: 'net_sales',
    });
  });

  it('drops none, an unknown field and a text value', () => {
    expect(sanitizeChart({ type: 'none', labelField: '', valueField: '' }, cols)).toBeNull();
    expect(
      sanitizeChart({ type: 'bar', labelField: 'x', valueField: 'net_sales' }, cols),
    ).toBeNull();
    expect(
      sanitizeChart({ type: 'hbar', labelField: 'net_sales', valueField: 'branch_name' }, cols),
    ).toBeNull();
    expect(sanitizeChart(null, cols)).toBeNull();
  });
});

describe('AiReportCore.answerOf — the chart (eval 14-12, c1)', () => {
  const core = new AiReportCore(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
    new AiAskRegistry(),
    {} as never,
  );
  const s = readAiSettings(() => null);
  const usage = {} as never;
  const row = {
    ailId: '01a272d9-cda7-7977-af6e-ce13f88c85a7',
    ailOutcome: 'ANSWER',
    ailTitle: 'Sales today',
    ailCountsText: 'posted sale bills dated today',
    ailReply: null,
    ailSql: 'SELECT branch_name, net_sales FROM sales_bill',
    ailColumns: cols as unknown as Prisma.JsonValue,
    ailChart: { type: 'bar', labelField: 'branch_name', valueField: 'net_sales' },
    ailSavedReportId: null,
    ailDbMs: 3,
    ailTotalMs: 4000,
    ailAiMs: 3900,
    ailAskedOn: new Date('2026-12-14T04:40:06Z'),
    ailFollowupOf: null,
    ailRetried: false,
    ailModel: 'claude-opus-5-5',
  } as never;
  const run = (rows: Array<Record<string, string>>): AiRunResult => ({
    fields: [
      { name: 'branch_name', dataTypeId: 25, kind: 'text' },
      { name: 'net_sales', dataTypeId: 1700, kind: 'number' },
    ],
    rows,
    rowCount: rows.length,
    truncated: false,
    dbMs: 3,
    views: ['sales_bill'],
  });

  it('no rows: no chart, though the AI asked for one (the stored chart is kept for a later run)', () => {
    const a = core.answerOf(row, run([]), s, usage, { source: 'AI' });
    expect(a.rowCount).toBe(0);
    expect(a.chart).toBeNull();
  });

  it('rows: the stored chart is drawn', () => {
    const a = core.answerOf(row, run([{ branch_name: 'Main', net_sales: '10.00' }]), s, usage, {
      source: 'RERUN',
    });
    expect(a.chart).toEqual({ type: 'bar', labelField: 'branch_name', valueField: 'net_sales' });
  });
});

describe('storedColumns', () => {
  it('reads the jsonb back and drops malformed entries', () => {
    expect(
      storedColumns([
        { field: 'a', header: 'A', type: 'money', align: 'right', total: 'sum' },
        { header: 'no field' },
        'junk',
        { field: 'b' },
      ]),
    ).toEqual([
      { field: 'a', header: 'A', type: 'money', align: 'right', total: 'sum' },
      { field: 'b', header: 'b', type: 'text', align: 'left', total: 'none' },
    ]);
    expect(storedColumns(null)).toEqual([]);
  });
});

describe('the refusal a client gets', () => {
  it('puts the AIR_DAILY_LIMIT variant on the detail itself', () => {
    const err = new AiReportError(AIR_ERR.DAILY_LIMIT, 'limit', { extra: { scope: 'USER' } });
    const ex = toAirHttpException(publicAirError(err));
    expect(ex.getStatus()).toBe(429);
    expect(ex.getResponse()).toEqual({
      success: false,
      message: 'limit',
      errors: [{ scope: 'USER', field: 'ask', code: 'AIR_DAILY_LIMIT', message: 'limit' }],
    });
  });

  it('keeps the reason of a refused query in the log only', () => {
    const err = new AiReportError(
      AIR_ERR.QUERY_FAILED,
      'The query failed (SQLSTATE 42703: column "x").',
      {
        params: { reason: 'SQLSTATE 42703: column "x"' },
      },
    );
    const body = toAirHttpException(publicAirError(err, { askId: 'a1' })).getResponse() as Record<
      string,
      unknown
    >;
    expect(JSON.stringify(body)).not.toContain('42703');
    expect(body.data).toEqual({ askId: 'a1' });
    expect((body.errors as Array<Record<string, unknown>>)[0]).toEqual({
      field: 'ask',
      code: 'AIR_QUERY_FAILED',
      message: 'The query failed.',
    });
  });

  it('keeps the other report of AIR_REPORT_NAME_TAKEN', () => {
    const err = new AiReportError(AIR_ERR.REPORT_NAME_TAKEN, 'taken', {
      field: 'name',
      params: { reportId: 'r1', name: 'Daily' },
    });
    const body = toAirHttpException(publicAirError(err)).getResponse() as {
      errors: Array<{ params?: unknown }>;
    };
    expect(body.errors[0].params).toEqual({ reportId: 'r1', name: 'Daily' });
  });

  it('knows its codes', () => {
    expect(isAirCode('AIR_OFFLINE')).toBe(true);
    expect(isAirCode('AIR_NOPE')).toBe(false);
    expect(isAirCode(null)).toBe(false);
  });
});

describe('AiAskRegistry', () => {
  const run: AiRunResult = {
    fields: [],
    rows: [],
    rowCount: 0,
    truncated: false,
    dbMs: 1,
    views: [],
  };

  it('holds a running ask until it finishes, and Stop aborts it', () => {
    const r = new AiAskRegistry();
    const signal = r.start('a1');
    expect(r.holds('a1')).toBe(true);
    expect(r.abort('a1')).toBe(true);
    expect(signal.aborted).toBe(true);
    r.finish('a1');
    expect(r.holds('a1')).toBe(false);
    expect(r.abort('a1')).toBe(false);
  });

  it('keeps answers for 10 minutes', () => {
    const r = new AiAskRegistry();
    r.keep('a1', run, 1_000);
    expect(r.kept('a1', 1_000 + 9 * 60_000)).toBe(run);
    expect(r.kept('a1', 1_000 + 10 * 60_000)).toBeNull();
  });

  it('finding 6: keeps at most the character cap, the oldest dropped first', () => {
    const big = (n: number): AiRunResult => ({ ...run, rows: [{ v: 'x'.repeat(n) }], rowCount: 1 });
    expect(answerChars(big(99))).toBe(100); // 'v' + 99
    const r = new AiAskRegistry();
    r.keep('a1', big(399), 0, 1000);
    r.keep('a2', big(399), 0, 1000);
    expect(r.keptSize()).toEqual({ answers: 2, chars: 800 });
    r.keep('a3', big(399), 0, 1000); // 1200 > 1000: a1 goes
    expect(r.kept('a1', 0)).toBeNull();
    expect(r.kept('a2', 0)).not.toBeNull();
    expect(r.keptSize()).toEqual({ answers: 2, chars: 800 });
    r.keep('a4', big(1500), 0, 1000); // bigger than the whole cap: not kept, nothing dropped
    expect(r.kept('a4', 0)).toBeNull();
    expect(r.keptSize()).toEqual({ answers: 2, chars: 800 });
    r.keep('a2', big(99), 0, 1000); // kept again: counted once
    expect(r.keptSize()).toEqual({ answers: 2, chars: 500 });
    r.onModuleDestroy();
    expect(r.keptSize()).toEqual({ answers: 0, chars: 0 });
  });

  it('shows OFFLINE for 60 s after a connection error', () => {
    const r = new AiAskRegistry();
    r.markOffline(0);
    expect(r.isMarkedOffline(59_000)).toBe(true);
    expect(r.isMarkedOffline(60_000)).toBe(false);
  });

  it('shares one probe and caches it 60 s', async () => {
    const r = new AiAskRegistry();
    const probe = jest.fn(async (): Promise<AirCode | null> => AIR_ERR.OFFLINE);
    const [a, b] = await Promise.all([r.probe(probe), r.probe(probe)]);
    expect(a).toBe('AIR_OFFLINE');
    expect(b).toBe('AIR_OFFLINE');
    await r.probe(probe);
    expect(probe).toHaveBeenCalledTimes(1);
  });

  it('aborts what it holds on shutdown', () => {
    const r = new AiAskRegistry();
    const signal = r.start('a1');
    r.onModuleDestroy();
    expect(signal.aborted).toBe(true);
    expect(r.holds('a1')).toBe(false);
  });
});

describe('AiReportCore — ai.branch_scope LOGIN_BRANCH (finding 3)', () => {
  const C = '019c8ea6-0000-7000-8000-00000000c001';
  const B1 = '019c8ea6-0000-7000-8000-0000000000b1';
  const B2 = '019c8ea6-0000-7000-8000-0000000000b2';
  const caller = (branchId: string | null) => ({ userId: 'u1', companyId: C, branchId, deviceId: null });
  const settings = (scope: string) =>
    readAiSettings((k) => (k === 'ai.branch_scope' ? scope : null));

  function core(work: string | null, live = true) {
    const branches = [
      { id: B1, name: 'Main' },
      { id: B2, name: 'Second' },
    ];
    const prisma = {
      $queryRaw: jest.fn(async (strings: TemplateStringsArray) =>
        strings.join('').includes('EXISTS') ? [{ ok: live }] : branches,
      ),
    };
    const ctx = { getWorkBranchId: jest.fn(() => work) };
    return new AiReportCore(
      prisma as never,
      ctx as never,
      {} as never,
      {} as never,
      new AiAskRegistry(),
      {} as never,
    );
  }

  it('COMPANY scope: every live branch, whatever the body says', async () => {
    const out = await core(null).branchScope(caller(null), settings('COMPANY'));
    expect(out.branchIds).toEqual([B1, B2]);
  });

  it("LOGIN_BRANCH: the login's own branch only, also when the body names none", async () => {
    await expect(core(B1).branchScope(caller(B1), settings('LOGIN_BRANCH'))).resolves.toMatchObject(
      { branchIds: [B1], branchNames: ['Main'], loginBranchName: 'Main' },
    );
    await expect(core(B1).branchScope(caller(null), settings('LOGIN_BRANCH'))).resolves.toMatchObject(
      { branchIds: [B1] },
    );
  });

  it('LOGIN_BRANCH: another branch in the body is 403 AUTH_BRANCH_NOT_ALLOWED', async () => {
    const err = await core(B1)
      .branchScope(caller(B2), settings('LOGIN_BRANCH'))
      .catch((e: unknown) => e);
    expect((err as { getStatus(): number }).getStatus()).toBe(403);
    expect(JSON.stringify((err as { getResponse(): unknown }).getResponse())).toContain(
      'AUTH_BRANCH_NOT_ALLOWED',
    );
  });

  it('LOGIN_BRANCH: a login with no branch the server knows is 403, never all branches', async () => {
    for (const body of [null, B1]) {
      const err = await core(null)
        .branchScope(caller(body), settings('LOGIN_BRANCH'))
        .catch((e: unknown) => e);
      expect((err as { getStatus(): number }).getStatus()).toBe(403);
    }
  });
});

describe('AiReportCore.runStored', () => {
  const scope = { companyId: 'c1', branchIds: ['b1'], todayIso: '2026-12-13' };
  const s = readAiSettings(() => null);

  function core(run: () => Promise<AiRunResult>) {
    const config = { get: (k: string) => (k === 'SERVER_ROLE' ? 'SITE' : undefined) };
    const access = new AiSqlAccess(config as never, {} as never);
    const c = new AiReportCore(
      {} as never,
      {} as never,
      {} as never,
      { run: jest.fn(run) } as never,
      new AiAskRegistry(),
      access,
    );
    return { c, access };
  }

  it('finding 9: AIR_REPORT_NEEDS_UPDATE keeps the reason out of the message', async () => {
    const { c } = core(async () => {
      throw new AiReportError(AIR_ERR.QUERY_REFUSED, 'The query was refused: sales_x is not a report view', {
        params: { reason: 'sales_x is not a report view' },
      });
    });
    const err = (await c.runStored('SELECT 1 AS a', '0.9-old', scope, s).catch((e) => e)) as AiReportError;
    expect(err.code).toBe('AIR_REPORT_NEEDS_UPDATE');
    expect(err.message).toBe('This report uses a report view this server does not have yet.');
    expect(err.params?.reason).toContain('sales_x is not a report view');
    expect(err.params?.reason).toContain(AI_CATALOGUE_VERSION);
    const body = JSON.stringify(toAirHttpException(publicAirError(err)).getResponse());
    expect(body).not.toContain('sales_x');
  });

  it('finding 5: a third run of one company at once is 503 AIR_AI_BUSY (busy COMPANY)', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const { c, access } = core(async () => {
      await gate;
      return { fields: [], rows: [], rowCount: 0, truncated: false, dbMs: 1, views: [] };
    });
    const first = c.runStored('SELECT 1 AS a', AI_CATALOGUE_VERSION, scope, s);
    const second = c.runStored('SELECT 1 AS a', AI_CATALOGUE_VERSION, scope, s);
    await expect(c.runStored('SELECT 1 AS a', AI_CATALOGUE_VERSION, scope, s)).rejects.toMatchObject({
      code: 'AIR_AI_BUSY',
      extra: { busy: 'COMPANY' },
    });
    // Another company is not held up.
    expect(access.runningFor('c2')).toBe(0);
    release();
    await Promise.all([first, second]);
    expect(access.runningFor('c1')).toBe(0);
  });
});
