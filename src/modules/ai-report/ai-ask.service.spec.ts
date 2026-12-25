import { Prisma } from '@prisma/client';
import {
  setServerErrorSink,
  type ServerErrorReport,
} from 'src/common/bug-capture/server-error-sink';
import type { AskAnswer } from './ai-answer.schema';
import { AiAskRegistry } from './ai-ask.registry';
import { AiAskService } from './ai-ask.service';
import type { AiAskRequest, AiAskResult } from './ai-client.types';
import { ZERO_COST } from './ai-cost';
import type { AiRunResult } from './ai-query.runner';
import { AIR_ERR, AiReportError } from './ai-report.errors';
import { readAiSettings } from './ai-settings';
import { notSetUp } from './ai-sql-access';

const answer = (over: Partial<AskAnswer> = {}): AskAnswer => ({
  kind: 'ANSWER',
  title: 'Bills',
  counts: 'posted bills',
  sql: 'SELECT count(*) AS bills FROM sales_bill',
  columns: [{ field: 'bills', header: 'Bills', type: 'count', align: 'right', total: 'none' }],
  chart: { type: 'none', labelField: '', valueField: '' },
  reply: '',
  ...over,
});

const result = (a: AskAnswer): AiAskResult => ({
  answer: a,
  servedBy: 'fake',
  cost: { ...ZERO_COST, inputTokens: 10, outputTokens: 5, costUsd: new Prisma.Decimal('0.000100') },
  aiMs: 3,
  requestId: null,
  stopReason: 'end_turn',
});

const ran: AiRunResult = {
  fields: [{ name: 'bills', dataTypeId: 20, kind: 'integer' }],
  rows: [{ bills: '41' }],
  rowCount: 1,
  truncated: false,
  dbMs: 4,
  views: ['sales_bill'],
};

function setup(
  opts: {
    enabled?: boolean;
    settings?: Record<string, string>;
    usage?: [number, number, string];
    /** Owner D2: null = a shop server; else why it is not. */
    notSite?: string;
    /** Owner D1: the AI's DB login is not ready. */
    dbNotReady?: boolean;
    /** AI_ENGINE of this server. */
    engine?: 'OLLAMA';
  } = {},
) {
  const updates: Array<{ where: unknown; data: Record<string, unknown> }> = [];
  let updateCount = 1;
  const tx = {
    $executeRaw: jest.fn(async () => 1),
    aiAskLog: {
      findFirst: jest.fn(async () => null),
      create: jest.fn(async () => ({ ailId: 'a1' })),
    },
  };
  const prisma = {
    $transaction: jest.fn(async (fn: (t: typeof tx) => unknown) => fn(tx)),
    aiAskLog: {
      updateMany: jest.fn(async (args: { where: unknown; data: Record<string, unknown> }) => {
        updates.push(args);
        return { count: updateCount };
      }),
      findFirst: jest.fn(),
      findUnique: jest.fn(),
    },
  };
  const settings = readAiSettings(
    (k) =>
      ({
        'ai.ask_enabled': opts.enabled === false ? 'false' : 'true',
        ...(opts.settings ?? {}),
      })[k] ?? null,
  );
  const [companyToday, userToday, cost] = opts.usage ?? [0, 0, '0'];
  const core = {
    rights: jest.fn(async () => ({ view: true, create: true, edit: true, delete: true })),
    caller: jest.fn(async () => ({
      userId: 'u1',
      companyId: 'c1',
      branchId: 'b1',
      deviceId: null,
    })),
    settings: jest.fn(async () => settings),
    closeStale: jest.fn(async () => 0),
    usageToday: jest.fn(async () => ({
      companyToday,
      userToday,
      costTodayUsd: new Prisma.Decimal(cost),
    })),
    usage: jest.fn(async () => ({ companyToday: 1, companyCap: 100, userToday: 1, userCap: 30 })),
    branchScope: jest.fn(async () => ({
      branchIds: ['b1'],
      branchNames: ['Main'],
      loginBranchName: 'Main',
    })),
    financialYear: jest.fn(async () => '2026-2027'),
    runScope: jest.fn(() => ({ companyId: 'c1', branchIds: ['b1'], todayIso: '2026-12-13' })),
  };
  const registry = new AiAskRegistry();
  const runner = { run: jest.fn<Promise<AiRunResult>, [string]>(async () => ran) };
  const claude = {
    kind: 'CLAUDE',
    isConfigured: () => false,
    model: 'claude-opus-5-5',
    timeoutMs: 60_000,
  };
  const fake = {
    kind: 'FAKE',
    isConfigured: () => true,
    ask: jest.fn<Promise<AiAskResult>, [AiAskRequest]>(),
  };
  const ollama = {
    kind: 'OLLAMA',
    isConfigured: () => true,
    model: 'qwen3.5:4b',
    timeoutMs: 60_000,
    probe: jest.fn(async () => undefined),
    ask: jest.fn<Promise<AiAskResult>, [AiAskRequest]>(),
  };
  const config = {
    get: jest.fn((k: string) =>
      k === 'ai.allowFake' ? true : k === 'ai.engine' ? opts.engine : undefined,
    ),
  };
  const access = {
    siteOnly: jest.fn(() => opts.notSite ?? null),
    assertSite: jest.fn(() => {
      if (opts.notSite) throw notSetUp('SERVER_ROLE', opts.notSite);
    }),
    state: jest.fn(async () =>
      opts.dbNotReady
        ? { ready: false, setup: 'DB_LOGIN', why: 'DATABASE_AI_URL is not set' }
        : { ready: true, recordFunctions: new Set<string>() },
    ),
    assertReady: jest.fn(async () => {
      if (opts.notSite) throw notSetUp('SERVER_ROLE', opts.notSite);
      if (opts.dbNotReady) throw notSetUp('DB_LOGIN', 'DATABASE_AI_URL is not set');
      return new Set<string>();
    }),
  };
  const service = new AiAskService(
    prisma as never,
    config as never,
    core as never,
    registry,
    runner as never,
    claude as never,
    fake as never,
    access as never,
    ollama as never,
  );
  const settle = async () => {
    for (let i = 0; i < 200 && registry.holds('a1'); i++)
      await new Promise((r) => setTimeout(r, 1));
  };
  return {
    service,
    ollama,
    fake,
    runner,
    registry,
    updates,
    tx,
    core,
    prisma,
    access,
    settle,
    setUpdateCount: (n: number) => (updateCount = n),
  };
}

const ASK = { companyId: 'c1', branchId: 'b1', question: 'ZT-FAKE: count bills' };

describe('AiAskService.ask', () => {
  it('answers 202 RUNNING, then the work writes DONE with the answer', async () => {
    const t = setup();
    t.fake.ask.mockResolvedValueOnce(result(answer()));
    const res = await t.service.ask(ASK);
    expect(res).toEqual({
      askId: 'a1',
      state: 'RUNNING',
      usage: { companyToday: 1, companyCap: 100, userToday: 1, userCap: 30 },
    });
    expect(t.tx.aiAskLog.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        ailKind: 'ASK',
        ailState: 'RUNNING',
        ailAiCalled: true,
        ailModel: 'fake',
      }),
    });
    await t.settle();
    expect(t.updates).toHaveLength(1);
    expect(t.updates[0].where).toEqual({ ailId: 'a1', ailState: 'RUNNING' });
    expect(t.updates[0].data).toMatchObject({
      ailState: 'DONE',
      ailOutcome: 'ANSWER',
      ailRetried: false,
      ailRowCount: 1,
      ailInputTokens: 10,
      ailOutputTokens: 5,
      ailModel: 'fake',
    });
    expect((t.updates[0].data.ailCostUsd as Prisma.Decimal).toFixed(6)).toBe('0.000100');
    expect(t.registry.kept('a1')).toBe(ran);
    const turn = t.fake.ask.mock.calls[0][0].turn;
    expect(turn).toMatch(/^Today: \d{2}\/\d{2}\/\d{4} /);
    expect(turn).toContain('financial year 2026-2027');
  });

  it('retries once with the failed query and the reason, and adds both calls up', async () => {
    const t = setup();
    t.fake.ask.mockResolvedValueOnce(result(answer({ sql: 'SELECT nope FROM sales_bill' })));
    t.fake.ask.mockResolvedValueOnce(result(answer()));
    t.runner.run.mockRejectedValueOnce(
      new AiReportError(AIR_ERR.QUERY_FAILED, 'failed', {
        params: { reason: 'SQLSTATE 42703: column "nope"' },
      }),
    );
    await t.service.ask(ASK);
    await t.settle();
    const second = t.fake.ask.mock.calls[1][0];
    expect(second.attempt).toBe(2);
    expect(second.turn).toContain('could not be used');
    expect(second.turn).toContain('SQLSTATE 42703');
    expect(t.updates[0].data).toMatchObject({
      ailState: 'DONE',
      ailRetried: true,
      ailInputTokens: 20,
    });
  });

  it('a second failure is FAILED with the query code and the reason in the log row', async () => {
    const t = setup();
    t.fake.ask.mockResolvedValue(result(answer()));
    t.runner.run.mockRejectedValue(
      new AiReportError(AIR_ERR.QUERY_TOO_SLOW, 'slow', { params: { reason: 'SQLSTATE 57014' } }),
    );
    await t.service.ask(ASK);
    await t.settle();
    expect(t.fake.ask.mock.calls[1][0].turn).toContain('ran past the 10 s limit');
    expect(t.updates[0].data).toMatchObject({
      ailState: 'FAILED',
      ailErrorCode: 'AIR_QUERY_TOO_SLOW',
      ailRetried: true,
    });
    expect(String(t.updates[0].data.ailErrorDetail)).toContain('57014');
  });

  it('a connection error is FAILED AIR_OFFLINE and marks the status OFFLINE', async () => {
    const t = setup();
    t.fake.ask.mockRejectedValueOnce(new AiReportError(AIR_ERR.OFFLINE, 'no connection'));
    await t.service.ask(ASK);
    await t.settle();
    expect(t.updates[0].data).toMatchObject({ ailState: 'FAILED', ailErrorCode: 'AIR_OFFLINE' });
    expect(t.registry.isMarkedOffline()).toBe(true);
  });

  it('an outside failure is not a bug; a real bug in the work reaches the Bug Log (AIR_AI_BUSY to the user)', async () => {
    const reports: ServerErrorReport[] = [];
    setServerErrorSink({ record: (r) => reports.push(r) });
    try {
      const outside = setup();
      outside.fake.ask.mockRejectedValueOnce(new AiReportError(AIR_ERR.AI_BUSY, 'overloaded'));
      await outside.service.ask(ASK);
      await outside.settle();
      expect(reports).toHaveLength(0);

      const bug = setup();
      bug.fake.ask.mockResolvedValueOnce(result(answer()));
      bug.runner.run.mockRejectedValueOnce(new TypeError('cannot read x of undefined'));
      await bug.service.ask(ASK);
      await bug.settle();
      expect(bug.updates[0].data).toMatchObject({
        ailState: 'FAILED',
        ailErrorCode: 'AIR_AI_BUSY',
      });
      expect(reports).toHaveLength(1);
      expect(reports[0]).toMatchObject({
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        request: { method: 'POST', originalUrl: '/api/v1/ai-report/ask', body: { askId: 'a1' } },
      });
    } finally {
      setServerErrorSink(null);
    }
  });

  it('CANNOT_ANSWER is DONE with the reply and runs nothing', async () => {
    const t = setup();
    t.fake.ask.mockResolvedValueOnce(
      result(answer({ kind: 'CANNOT_ANSWER', sql: '', columns: [], reply: 'Not in the views.' })),
    );
    await t.service.ask(ASK);
    await t.settle();
    expect(t.runner.run).not.toHaveBeenCalled();
    expect(t.updates[0].data).toMatchObject({
      ailState: 'DONE',
      ailOutcome: 'CANNOT_ANSWER',
      ailReply: 'Not in the views.',
      ailSql: null,
    });
  });

  it('a stopped ask keeps STOPPED: only the spend is written', async () => {
    const t = setup();
    t.fake.ask.mockResolvedValueOnce(result(answer()));
    t.setUpdateCount(0);
    await t.service.ask(ASK);
    await t.settle();
    expect(t.updates).toHaveLength(2);
    expect(t.updates[1].where).toEqual({ ailId: 'a1' });
    expect(t.updates[1].data).not.toHaveProperty('ailState');
    expect(t.updates[1].data).toMatchObject({ ailInputTokens: 10 });
  });

  it('refuses when switched off, empty, too long or not set up', async () => {
    await expect(setup({ enabled: false }).service.ask(ASK)).rejects.toMatchObject({
      code: 'AIR_OFF',
    });
    await expect(setup().service.ask({ ...ASK, question: ' \n ' })).rejects.toMatchObject({
      code: 'AIR_QUESTION_EMPTY',
    });
    await expect(setup().service.ask({ ...ASK, question: 'x'.repeat(501) })).rejects.toMatchObject({
      code: 'AIR_QUESTION_TOO_LONG',
    });
    await expect(setup().service.ask({ ...ASK, question: "Today's sales" })).rejects.toMatchObject({
      code: 'AIR_NOT_SET_UP',
    });
  });

  it('refuses at a cap with the variant on the error', async () => {
    const t = setup({ settings: { 'ai.daily_questions_user': '2' }, usage: [5, 2, '0'] });
    await expect(t.service.ask(ASK)).rejects.toMatchObject({
      code: 'AIR_DAILY_LIMIT',
      extra: { scope: 'USER' },
    });
    expect(t.tx.aiAskLog.create).not.toHaveBeenCalled();
  });

  it('one ask at a time per user (409 with the running askId)', async () => {
    const t = setup();
    t.tx.aiAskLog.findFirst.mockResolvedValueOnce({ ailId: 'a0' } as never);
    await expect(t.service.ask(ASK)).rejects.toMatchObject({
      code: 'AIR_ASK_RUNNING',
      data: { askId: 'a0' },
    });
  });
  it('finding 4: the AI service refusing OUR request is AIR_NOT_SET_UP to the user and one Bug Log row', async () => {
    const reports: ServerErrorReport[] = [];
    setServerErrorSink({ record: (r) => reports.push(r) });
    try {
      const t = setup();
      t.fake.ask.mockRejectedValueOnce(
        new AiReportError(AIR_ERR.NOT_SET_UP, 'refused (NotFoundError, HTTP 404)', {
          extra: { setup: 'AI_REQUEST' },
          bugReport:
            "Ask NexERP: the AI service refused this server's request (NotFoundError, HTTP 404)",
        }),
      );
      await t.service.ask(ASK);
      await t.settle();
      expect(t.updates[0].data).toMatchObject({
        ailState: 'FAILED',
        ailErrorCode: 'AIR_NOT_SET_UP',
      });
      expect(reports).toHaveLength(1);
      expect(reports[0]).toMatchObject({
        statusCode: 503,
        code: 'AIR_NOT_SET_UP',
        request: { method: 'POST', originalUrl: '/api/v1/ai-report/ask', body: { askId: 'a1' } },
      });
      expect((reports[0].exception as Error).message).toContain('HTTP 404');
      expect((reports[0].exception as Error).message).not.toContain('ZT-FAKE');
    } finally {
      setServerErrorSink(null);
    }
  });

  it('finding 11: an AI call past the ask budget is AIR_OFFLINE (not STOPPED)', async () => {
    const t = setup();
    (t.service as unknown as { aiBudgetMs: number }).aiBudgetMs = 20;
    t.fake.ask.mockImplementationOnce(
      (req) =>
        new Promise((_, reject) =>
          req.signal?.addEventListener('abort', () =>
            reject(new AiReportError(AIR_ERR.STOPPED, 'aborted')),
          ),
        ),
    );
    await t.service.ask(ASK);
    await t.settle();
    expect(t.updates[0].data).toMatchObject({ ailState: 'FAILED', ailErrorCode: 'AIR_OFFLINE' });
    expect(t.registry.isMarkedOffline()).toBe(true);
  });

  it('owner D1 / D2: no ask row and no AI call when this is no shop server or the AI DB login is not ready', async () => {
    const off = setup({ notSite: 'SERVER_ROLE is LIVE' });
    await expect(off.service.ask(ASK)).rejects.toMatchObject({
      code: 'AIR_NOT_SET_UP',
      extra: { setup: 'SERVER_ROLE' },
    });
    const db = setup({ dbNotReady: true });
    await expect(db.service.ask(ASK)).rejects.toMatchObject({
      code: 'AIR_NOT_SET_UP',
      extra: { setup: 'DB_LOGIN' },
    });
    for (const t of [off, db]) {
      expect(t.tx.aiAskLog.create).not.toHaveBeenCalled();
      expect(t.fake.ask).not.toHaveBeenCalled();
    }
  });
});

describe('AiAskService.status', () => {
  const Q = { companyId: 'c1', branchId: 'b1' };

  it('NOT_SET_UP off a shop server (no save / rename / delete there either)', async () => {
    const t = setup({ notSite: 'SERVER_ROLE is not written' });
    const s = await t.service.status(Q);
    expect(s).toMatchObject({
      state: 'NOT_SET_UP',
      reasonCode: 'AIR_NOT_SET_UP',
      canAsk: false,
      canSave: false,
      canRename: false,
      canDelete: false,
    });
  });

  it('NOT_SET_UP without a safe AI DB login; READY with one', async () => {
    await expect(setup({ dbNotReady: true }).service.status(Q)).resolves.toMatchObject({
      state: 'NOT_SET_UP',
      reasonCode: 'AIR_NOT_SET_UP',
      canAsk: false,
    });
    await expect(setup().service.status(Q)).resolves.toMatchObject({
      state: 'READY',
      reasonCode: null,
      canAsk: true,
      canSave: true,
    });
  });
});

describe('AiAskService.get', () => {
  it("finding 8: another login's ask id is 404 and closes nothing", async () => {
    const t = setup();
    t.prisma.aiAskLog.findFirst.mockResolvedValueOnce(null);
    await expect(
      t.service.get({
        companyId: 'c1',
        branchId: 'b1',
        askId: '0190aaaa-0000-7000-8000-000000000001',
      }),
    ).rejects.toMatchObject({ code: 'AIR_ASK_NOT_FOUND' });
    expect(t.core.closeStale).not.toHaveBeenCalled();
  });
});

describe('AI_ENGINE=OLLAMA', () => {
  const REAL = { ...ASK, question: 'total sales last month' };

  it('sends the question, the day and the branches to the local AI', async () => {
    const t = setup({ engine: 'OLLAMA' });
    t.ollama.ask.mockResolvedValueOnce(result(answer()));
    await t.service.ask(REAL);
    await t.settle();
    expect(t.ollama.ask).toHaveBeenCalledTimes(1);
    expect(t.ollama.ask.mock.calls[0][0]).toMatchObject({
      question: 'total sales last month',
      model: 'qwen3.5:4b',
      todayIso: '2026-12-13',
      branchNames: ['Main'],
    });
    expect(t.updates[0].data).toMatchObject({ ailState: 'DONE', ailOutcome: 'ANSWER' });
  });

  it('does not ask again when a ready-made query fails', async () => {
    const t = setup({ engine: 'OLLAMA' });
    t.ollama.ask.mockResolvedValueOnce(result(answer()));
    t.runner.run.mockRejectedValueOnce(new AiReportError(AIR_ERR.QUERY_FAILED, 'failed'));
    await t.service.ask(REAL);
    await t.settle();
    expect(t.ollama.ask).toHaveBeenCalledTimes(1);
    expect(t.updates[0].data).toMatchObject({
      ailState: 'FAILED',
      ailErrorCode: AIR_ERR.QUERY_FAILED,
    });
  });

  it('without it the question still goes to Claude, which here has no key', async () => {
    const t = setup();
    await expect(t.service.ask(REAL)).rejects.toMatchObject({ code: AIR_ERR.NOT_SET_UP });
    expect(t.ollama.ask).not.toHaveBeenCalled();
  });
});
