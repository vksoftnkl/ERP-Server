import { ArgumentsHost, BadRequestException, ConflictException, HttpException, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { reportServerError, setServerErrorSink, type ServerErrorReport } from 'src/common/bug-capture/server-error-sink';
import { AllExceptionsFilter } from 'src/common/filters/all-exceptions.filter';
import { BugLogExceptionFilter } from './bug-log-exception.filter';
import { BugCheckRunner } from './bug-check.runner';
import { BugCheckScheduler } from './bug-check.scheduler';
import { BugErrorRecorder } from './bug-error.recorder';
import type { BugErrorRecord } from './bug-log.utils';

/**
 * Bug capture P2 on an in-memory audit.bug_log / bug_check / bug_check_run: the ERROR recorder,
 * the check runner (dedup, close, broken, orphans, busy, stale), the scheduler and the filter hook.
 */

type Row = Record<string, unknown>;

function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  return Object.entries(where).every(([field, cond]) => {
    const value = row[field];
    if (cond === null) return value === null || value === undefined;
    if (cond instanceof Date) return value instanceof Date && value.getTime() === cond.getTime();
    if (typeof cond === 'object') {
      const c = cond as { in?: unknown[]; notIn?: unknown[]; lte?: Date; gte?: Date };
      if (c.in) return c.in.includes(value);
      if (c.notIn) return !c.notIn.includes(value);
      if (c.lte) return (value as Date).getTime() <= c.lte.getTime();
      if (c.gte) return value instanceof Date && value.getTime() >= c.gte.getTime();
    }
    return value === cond;
  });
}

function apply(row: Row, data: Row): void {
  for (const [field, value] of Object.entries(data)) {
    if (value && typeof value === 'object' && 'increment' in (value as Row)) {
      row[field] = Number(row[field] ?? 0) + Number((value as { increment: number }).increment);
    } else {
      row[field] = value;
    }
  }
}

function table(idField: string, defaults: () => Row = () => ({})) {
  const rows: Row[] = [];
  const sorted = (list: Row[], orderBy?: Row | Row[]) => {
    const orders = orderBy ? (Array.isArray(orderBy) ? orderBy : [orderBy]) : [];
    return [...list].sort((a, b) => {
      for (const order of orders) {
        const [field, dir] = Object.entries(order)[0] as [string, string];
        const av = a[field] as number | string | Date;
        const bv = b[field] as number | string | Date;
        const cmp = av < bv ? -1 : av > bv ? 1 : 0;
        if (cmp !== 0) return dir === 'desc' ? -cmp : cmp;
      }
      return 0;
    });
  };
  return {
    rows,
    async findFirst(args: { where?: Row; orderBy?: Row | Row[] }) {
      return sorted(rows.filter((r) => matches(r, args.where)), args.orderBy)[0] ?? null;
    },
    async findMany(args: { where?: Row; orderBy?: Row | Row[] } = {}) {
      return sorted(rows.filter((r) => matches(r, args.where)), args.orderBy);
    },
    async count(args: { where?: Row } = {}) {
      return rows.filter((r) => matches(r, args.where)).length;
    },
    async create(args: { data: Row }) {
      const row = { [idField]: randomUUID(), ...defaults(), ...args.data };
      rows.push(row);
      return row;
    },
    async createMany(args: { data: Row[] }) {
      for (const data of args.data) rows.push({ [idField]: randomUUID(), ...defaults(), ...data });
      return { count: args.data.length };
    },
    async update(args: { where: Row; data: Row }) {
      const row = rows.find((r) => matches(r, args.where));
      if (!row) throw Object.assign(new Error(`update: no row ${JSON.stringify(args.where)}`), { code: 'P2025' });
      apply(row, args.data);
      return row;
    },
    async updateMany(args: { where: Row; data: Row }) {
      const hit = rows.filter((r) => matches(r, args.where));
      hit.forEach((r) => apply(r, args.data));
      return { count: hit.length };
    },
  };
}

function fakeDb() {
  const db = {
    bugLog: table('blId', () => ({ blClosedOn: null, blTimesSeen: 1 })),
    bugCheck: table('bcCode'),
    bugCheckRun: table('bcrId', () => ({ bcrRulesDone: 0, bcrRulesBroken: 0, bcrHitsNew: 0, bcrHitsClosed: 0 })),
    transactions: 0,
    /** Transactions running at once now / at most (review F10: one recorder writer). */
    openTransactions: 0,
    maxOpenTransactions: 0,
    failNextTransaction: false,
    /** Fail the transaction after this many more start (writeHits of the Nth rule). */
    failTransactionAt: 0,
    delayMs: 0,
    async $queryRaw() {
      return [{ n: 1 }];
    },
    async $transaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      db.transactions += 1;
      db.openTransactions += 1;
      db.maxOpenTransactions = Math.max(db.maxOpenTransactions, db.openTransactions);
      try {
        if (db.delayMs > 0) await new Promise((resolve) => setTimeout(resolve, db.delayMs));
        if (db.failNextTransaction || (db.failTransactionAt > 0 && db.transactions === db.failTransactionAt)) {
          db.failNextTransaction = false;
          throw new Error('database is down');
        }
        return await fn(db);
      } finally {
        db.openTransactions -= 1;
      }
    },
  };
  return db;
}

/** SERVER_ROLE as written (NONE = not set) and the txn date rule's reading of it (missing = SITE). */
const config = (role: 'SITE' | 'LIVE' | 'NONE' = 'SITE') =>
  ({
    get: (key: string) =>
      key === 'SERVER_ROLE' ? (role === 'NONE' ? undefined : role) : key === 'server.role' ? (role === 'LIVE' ? 'LIVE' : 'SITE') : undefined,
  }) as never;

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const SOURCE = 'test-pc/ERP';

function recorderOn(db: ReturnType<typeof fakeDb>) {
  const recorder = new BugErrorRecorder(db as never, config());
  (recorder as unknown as { source: string }).source = SOURCE;
  return recorder;
}

async function settle(recorder: BugErrorRecorder) {
  for (let i = 0; i < 200 && (i < 2 || recorder.pendingCount() > 0); i++) {
    await new Promise((resolve) => setTimeout(resolve, 2));
  }
}

const errorReport = (message: string, status = 500): ServerErrorReport => ({
  exception: new Error(message),
  statusCode: status,
  code: 'INTERNAL_ERROR',
  request: { method: 'POST', originalUrl: '/api/v1/purchase/grns/save', route: { path: '/api/v1/purchase/grns/save' }, body: { usrPassword: 'x' } },
});

let warn: jest.SpyInstance;
let log: jest.SpyInstance;
let error: jest.SpyInstance;
beforeEach(() => {
  warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  error = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
  warn.mockRestore();
  log.mockRestore();
  error.mockRestore();
  setServerErrorSink(null);
});

describe('BugErrorRecorder — ERROR rows', () => {
  it('inserts one row, then bumps it for the same fault on another document', async () => {
    const db = fakeDb();
    const recorder = recorderOn(db);
    recorder.record(errorReport('GRN D1/00004 produced no voucher legs'));
    await settle(recorder);
    recorder.record(errorReport('GRN D1/00017 produced no voucher legs'));
    await settle(recorder);
    expect(db.bugLog.rows).toHaveLength(1);
    expect(db.bugLog.rows[0]).toMatchObject({
      blSource: SOURCE,
      blKind: 'ERROR',
      blSeverity: 'BUG',
      blCode: 'INTERNAL_ERROR',
      blRoute: 'POST purchase/grns/save',
      blTimesSeen: 2,
      blClosedOn: null,
    });
    expect((db.bugLog.rows[0].blDetails as Row).body).toEqual({ usrPassword: '[removed]' });
  });

  it('writes the row of a 500 caused by a NUL in the input, with no NUL left in it', async () => {
    const db = fakeDb();
    const recorder = recorderOn(db);
    recorder.record({
      exception: new Error('invalid byte sequence for encoding "UTF8": 0x00'),
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      request: { method: 'GET', originalUrl: '/api/v1/batch-prefixes/list?search=a%00b', route: { path: '/api/v1/batch-prefixes/list' }, query: { search: 'a\u0000b' } },
    });
    await settle(recorder);
    expect(db.bugLog.rows).toHaveLength(1);
    expect(JSON.stringify(db.bugLog.rows[0])).not.toContain('\\u0000');
    expect((db.bugLog.rows[0].blDetails as Row).query).toEqual({ search: 'a\u2400b' });
  });

  it('a storm of one fault is a couple of writes, every time counted', async () => {
    const db = fakeDb();
    db.delayMs = 20; // a real write takes a few ms: the errors arrive while it runs
    const recorder = recorderOn(db);
    for (let i = 0; i < 25; i++) recorder.record(errorReport(`boom ${i}`));
    await settle(recorder);
    expect(db.bugLog.rows).toHaveLength(1);
    expect(db.bugLog.rows[0].blTimesSeen).toBe(25);
    expect(db.transactions).toBeLessThanOrEqual(3);
  });

  it('opens a new row when the old one was marked fixed', async () => {
    const db = fakeDb();
    const recorder = recorderOn(db);
    recorder.record(errorReport('boom'));
    await settle(recorder);
    db.bugLog.rows[0].blClosedOn = new Date();
    recorder.record(errorReport('boom'));
    await settle(recorder);
    expect(db.bugLog.rows).toHaveLength(2);
    expect(db.bugLog.rows.filter((r) => r.blClosedOn === null)).toHaveLength(1);
  });

  it('never throws: a failing write is logged and forgotten', async () => {
    const db = fakeDb();
    const recorder = recorderOn(db);
    db.failNextTransaction = true;
    expect(() => recorder.record(errorReport('boom'))).not.toThrow();
    await settle(recorder);
    expect(recorder.pendingCount()).toBe(0);
    expect(db.bugLog.rows).toHaveLength(0);
    expect(warn).toHaveBeenCalled();
  });

  it('keeps one row per company for the same fault (review F9: the company is in the key)', async () => {
    const db = fakeDb();
    const recorder = recorderOn(db);
    const other = '019c8ea6-0000-7000-8000-000000000002';
    const inCompany = (company: string): ServerErrorReport => ({
      ...errorReport('boom'),
      request: { ...(errorReport('boom').request as Row), contextScope: { company_id: company } },
    });
    recorder.record(inCompany(COMPANY));
    await settle(recorder);
    recorder.record(inCompany(other));
    await settle(recorder);
    recorder.record(inCompany(COMPANY));
    await settle(recorder);
    expect(db.bugLog.rows).toHaveLength(2);
    expect(db.bugLog.rows.map((r) => [r.blCompanyId, r.blTimesSeen])).toEqual([
      [COMPANY, 2],
      [other, 1],
    ]);
    expect(String(db.bugLog.rows[0].blKey)).toContain(`|${COMPANY}|`);
  });

  it('writes one error at a time, however many different ones arrive (review F10)', async () => {
    const db = fakeDb();
    db.delayMs = 5;
    const recorder = recorderOn(db);
    for (let i = 0; i < 12; i++) recorder.record(errorReport(`fault kind ${String.fromCharCode(97 + i)}`));
    for (let i = 0; i < 12; i++) recorder.record(errorReport(`fault kind ${String.fromCharCode(97 + i)}`));
    await settle(recorder);
    expect(db.bugLog.rows).toHaveLength(12);
    expect(db.bugLog.rows.every((r) => r.blTimesSeen === 2)).toBe(true);
    expect(db.maxOpenTransactions).toBe(1);
  });

  it('registers itself only where SERVER_ROLE=SITE is written: not under NODE_ENV=test, on LIVE or with no role', () => {
    const db = fakeDb();
    const sink = jest.fn();
    setServerErrorSink({ record: sink });
    recorderOn(db).onModuleInit(); // NODE_ENV=test under jest: stays out
    reportServerError(errorReport('x'));
    expect(sink).toHaveBeenCalledTimes(1);

    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      const live = new BugErrorRecorder(db as never, config('LIVE'));
      live.onModuleInit();
      reportServerError(errorReport('x'));
      expect(sink).toHaveBeenCalledTimes(2);
      const none = new BugErrorRecorder(db as never, config('NONE'));
      none.onModuleInit();
      reportServerError(errorReport('x'));
      expect(sink).toHaveBeenCalledTimes(3);
      expect(log).toHaveBeenCalledWith(expect.stringContaining('SERVER_ROLE=SITE is not set'));
      const site = new BugErrorRecorder(db as never, config('SITE'));
      const record = jest.spyOn(site, 'record').mockImplementation(() => undefined);
      site.onModuleInit();
      reportServerError(errorReport('x'));
      expect(record).toHaveBeenCalledTimes(1);
      site.onModuleDestroy();
    } finally {
      process.env.NODE_ENV = env;
    }
  });
});

describe('server-error sink and the filters', () => {
  const host = (url = '/api/v1/x') => {
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    return {
      host: {
        switchToHttp: () => ({
          getRequest: () => ({ method: 'GET', url, originalUrl: url, headers: {} }),
          getResponse: () => ({ status }),
        }),
      } as unknown as ArgumentsHost,
      status,
    };
  };

  it('ignores a status below 500 and swallows a sink that throws', () => {
    const sink = jest.fn(() => {
      throw new Error('sink broke');
    });
    setServerErrorSink({ record: sink });
    expect(() => reportServerError({ exception: null, request: {}, statusCode: 404, code: 'X' })).not.toThrow();
    expect(sink).not.toHaveBeenCalled();
    expect(() => reportServerError({ exception: null, request: {}, statusCode: 500, code: 'X' })).not.toThrow();
    expect(sink).toHaveBeenCalledTimes(1);
  });

  it('a module filter reports a plain 500 and a thrown 5xx, not a refusal', () => {
    const reports: ServerErrorReport[] = [];
    setServerErrorSink({ record: (r) => reports.push(r) });
    const filter = new BugLogExceptionFilter();
    const a = host();
    filter.catch(new TypeError("Cannot read properties of undefined (reading 'get')"), a.host);
    expect(a.status).toHaveBeenCalledWith(500);
    filter.catch(new HttpException({ success: false, message: 'm', errors: [{ field: 'f', code: 'TILL_DOWN', message: 'm' }] }, 503), host().host);
    filter.catch(new BadRequestException({ success: false, message: 'm', errors: [{ field: 'f', code: 'ACC_NO_LINES', message: 'm' }] }), host().host);
    filter.catch(new ConflictException('busy'), host().host);
    expect(reports.map((r) => [r.statusCode, r.code])).toEqual([
      [500, 'INTERNAL_ERROR'],
      [503, 'TILL_DOWN'],
    ]);
  });

  it('AllExceptionsFilter reports a 500 with its code', () => {
    const reports: ServerErrorReport[] = [];
    setServerErrorSink({ record: (r) => reports.push(r) });
    new AllExceptionsFilter().catch(new Error('boom'), host().host);
    new AllExceptionsFilter().catch(new BadRequestException('no'), host().host);
    expect(reports).toHaveLength(1);
    expect(reports[0].statusCode).toBe(500);
  });
});

// ─── the check runner ─────────────────────────────────────────────────────────────────────

type RuleSql = Record<string, Row[] | Error>;

function runnerOn(db: ReturnType<typeof fakeDb>, sqlRows: RuleSql) {
  const calls: { sql: string; params: unknown[]; timeout: number }[] = [];
  const pg = {
    async queryReadOnlyTx(sql: string, params: unknown[], timeout: number) {
      calls.push({ sql, params, timeout });
      const out = sqlRows[sql];
      if (out instanceof Error) throw out;
      return { rows: out ?? [] };
    },
  };
  const recorder = { source: SOURCE } as BugErrorRecorder;
  const runner = new BugCheckRunner(db as never, pg as never, recorder, config());
  // The alive lock (review F6): held by "some server" while `alive.held` is true.
  const alive = { held: false, holds: 0, releases: 0 };
  runner.liveness = {
    hold: async () => {
      alive.holds += 1;
      alive.held = true;
      return async () => {
        alive.releases += 1;
        alive.held = false;
      };
    },
    held: async () => alive.held,
  };
  return { runner, calls, alive };
}

function rule(db: ReturnType<typeof fakeDb>, code: string, sql: string, sort = 1, severity = 'BUG') {
  db.bugCheck.rows.push({ bcCode: code, bcTitle: `Rule ${code}`, bcSeverity: severity, bcSql: sql, bcActive: true, bcSort: sort });
}

const hit = (docId: string, message = `doc ${docId} is wrong`): Row => ({
  company_id: COMPANY,
  branch_id: null,
  doc_type: 'VOUCHER',
  doc_id: docId,
  doc_acc_year: '2026-2027',
  doc_no: `rct${docId}`,
  user_id: null,
  message,
  detail: { docId },
});

const open = (db: ReturnType<typeof fakeDb>, kind = 'CHECK') => db.bugLog.rows.filter((r) => r.blKind === kind && r.blClosedOn === null);

describe('BugCheckRunner', () => {
  const now = new Date('2026-12-13T08:00:00Z');

  it('runs every active rule read-only from 01/04 IST, opens a row per hit, and finishes DONE', async () => {
    const db = fakeDb();
    rule(db, 'G2', 'sql-g2', 1);
    rule(db, 'M9', 'sql-m9', 2, 'WARN');
    db.bugCheck.rows.push({ bcCode: 'OFF', bcTitle: 'off', bcSeverity: 'BUG', bcSql: 'sql-off', bcActive: false, bcSort: 0 });
    const { runner, calls } = runnerOn(db, { 'sql-g2': [hit('148')], 'sql-m9': [hit('a'), hit('b')] });
    const run = await runner.start('MANUAL', null, { background: false, now });
    expect(calls.map((c) => c.sql)).toEqual(['sql-g2', 'sql-m9']);
    expect(calls[0].params).toEqual([new Date('2026-03-31T18:30:00.000Z'), true]);
    expect(calls[0].timeout).toBe(10_000);
    expect(open(db)).toHaveLength(3);
    expect(open(db).find((r) => r.blCode === 'M9')).toMatchObject({ blSeverity: 'WARN', blKey: `M9|${COMPANY}|VOUCHER|a`, blSource: SOURCE });
    const saved = db.bugCheckRun.rows.find((r) => r.bcrId === run.bcrId)!;
    expect(saved).toMatchObject({ bcrStatus: 'DONE', bcrRulesTotal: 2, bcrRulesDone: 2, bcrRulesBroken: 0, bcrHitsNew: 3, bcrHitsClosed: 0 });
    expect(db.bugCheck.rows.find((r) => r.bcCode === 'M9')).toMatchObject({ bcLastHits: 2, bcLastError: null });
    expect(db.bugCheck.rows.find((r) => r.bcCode === 'OFF')!.bcLastRunOn).toBeUndefined();
  });

  it('a second run bumps the same rows (no duplicates) and closes the hit that went away', async () => {
    const db = fakeDb();
    rule(db, 'M9', 'sql-m9');
    const sql: RuleSql = { 'sql-m9': [hit('a'), hit('b')] };
    const { runner } = runnerOn(db, sql);
    await runner.start('MANUAL', null, { background: false, now });
    sql['sql-m9'] = [hit('a', 'doc a moved')];
    await runner.start('NIGHTLY', null, { background: false, now: new Date(now.getTime() + 3_600_000) });
    expect(db.bugLog.rows).toHaveLength(2);
    const a = db.bugLog.rows.find((r) => r.blDocId === 'a')!;
    const b = db.bugLog.rows.find((r) => r.blDocId === 'b')!;
    expect(a).toMatchObject({ blTimesSeen: 2, blClosedOn: null, blMessage: 'doc a moved' });
    expect(b.blClosedOn).toBeInstanceOf(Date);
    expect(b.blCloseNote).toMatch(/run/i);
    const last = await db.bugCheckRun.findFirst({ orderBy: { bcrStartedOn: 'desc' } });
    expect(last).toMatchObject({ bcrHitsNew: 0, bcrHitsClosed: 1 });
  });

  it('a failing rule opens one CHECK_BROKEN row, keeps its CHECK rows, and the run goes on', async () => {
    const db = fakeDb();
    rule(db, 'D4', 'sql-d4', 1);
    rule(db, 'M8', 'sql-m8', 2);
    const sql: RuleSql = { 'sql-d4': [hit('g1')], 'sql-m8': [hit('x')] };
    const { runner } = runnerOn(db, sql);
    await runner.start('MANUAL', null, { background: false, now });
    sql['sql-d4'] = new Error('column "avh_doc_amount" does not exist');
    await runner.start('MANUAL', null, { background: false, now: new Date(now.getTime() + 60_000) });
    sql['sql-d4'] = new Error('canceling statement due to statement timeout');
    await runner.start('MANUAL', null, { background: false, now: new Date(now.getTime() + 120_000) });
    const broken = open(db, 'CHECK_BROKEN');
    expect(broken).toHaveLength(1);
    expect(broken[0]).toMatchObject({ blCode: 'D4', blKey: 'D4', blTimesSeen: 2 });
    expect(String(broken[0].blMessage)).toContain('statement timeout');
    expect(open(db).map((r) => r.blCode).sort()).toEqual(['D4', 'M8']);
    expect(db.bugCheck.rows.find((r) => r.bcCode === 'D4')).toMatchObject({ bcLastHits: null, bcLastError: expect.stringContaining('timeout') });
    const last = await db.bugCheckRun.findFirst({ orderBy: { bcrStartedOn: 'desc' } });
    expect(last).toMatchObject({ bcrStatus: 'DONE', bcrRulesBroken: 1, bcrRulesDone: 2 });

    // Runs clean again: its CHECK_BROKEN row closes.
    sql['sql-d4'] = [];
    await runner.start('MANUAL', null, { background: false, now: new Date(now.getTime() + 180_000) });
    expect(open(db, 'CHECK_BROKEN')).toHaveLength(0);
    expect(open(db).map((r) => r.blCode)).toEqual(['M8']);
  });

  it('closes the open rows of a rule switched off or deleted', async () => {
    const db = fakeDb();
    rule(db, 'T2', 'sql-t2');
    rule(db, 'M2', 'sql-m2');
    const { runner } = runnerOn(db, { 'sql-t2': [hit('t')], 'sql-m2': [hit('m')] });
    await runner.start('MANUAL', null, { background: false, now });
    db.bugCheck.rows.find((r) => r.bcCode === 'T2')!.bcActive = false;
    await runner.start('MANUAL', null, { background: false, now: new Date(now.getTime() + 60_000) });
    expect(open(db).map((r) => r.blCode)).toEqual(['M2']);
    expect(db.bugLog.rows.find((r) => r.blCode === 'T2')!.blCloseNote).toMatch(/rule/i);
  });

  it('finds, bumps and closes CHECK rows by key whatever their bl_source (review F14)', async () => {
    const db = fakeDb();
    rule(db, 'M9', 'sql-m9');
    const key = (doc: string) => `M9|${COMPANY}|VOUCHER|${doc}`;
    // Opened before the PC was renamed / the database restored on another PC.
    db.bugLog.rows.push(
      { blId: 'old-a', blSource: 'old-pc/ERP', blKind: 'CHECK', blCode: 'M9', blKey: key('a'), blClosedOn: null, blTimesSeen: 4, blFirstSeenOn: new Date('2026-12-01'), blDocAccYear: '2026-2027' },
      { blId: 'old-b', blSource: 'old-pc/ERP', blKind: 'CHECK', blCode: 'M9', blKey: key('b'), blClosedOn: null, blTimesSeen: 1, blFirstSeenOn: new Date('2026-12-01'), blDocAccYear: '2026-2027' },
      { blId: 'old-broken', blSource: 'old-pc/ERP', blKind: 'CHECK_BROKEN', blCode: 'M9', blKey: 'M9', blClosedOn: null, blTimesSeen: 1 },
      { blId: 'err', blSource: 'old-pc/ERP', blKind: 'ERROR', blCode: 'INTERNAL_ERROR', blKey: 'M9|x', blClosedOn: null, blTimesSeen: 1 },
    );
    const { runner } = runnerOn(db, { 'sql-m9': [hit('a')] });
    await runner.start('MANUAL', null, { background: false, now });
    expect(db.bugLog.rows.filter((r) => r.blKind === 'CHECK')).toHaveLength(2); // no new row for a
    expect(db.bugLog.rows.find((r) => r.blId === 'old-a')).toMatchObject({ blTimesSeen: 5, blClosedOn: null });
    expect(db.bugLog.rows.find((r) => r.blId === 'old-b')!.blClosedOn).toBeInstanceOf(Date);
    expect(db.bugLog.rows.find((r) => r.blId === 'old-broken')!.blClosedOn).toBeInstanceOf(Date);
    expect(db.bugLog.rows.find((r) => r.blId === 'err')!.blClosedOn).toBeNull();
  });

  it('closes a second open row with the same key as a duplicate', async () => {
    const db = fakeDb();
    rule(db, 'M9', 'sql-m9');
    const key = `M9|${COMPANY}|VOUCHER|a`;
    db.bugLog.rows.push(
      { blId: 'first', blSource: 'old-pc/ERP', blKind: 'CHECK', blCode: 'M9', blKey: key, blClosedOn: null, blTimesSeen: 3, blFirstSeenOn: new Date('2026-12-01') },
      { blId: 'second', blSource: SOURCE, blKind: 'CHECK', blCode: 'M9', blKey: key, blClosedOn: null, blTimesSeen: 1, blFirstSeenOn: new Date('2026-12-05') },
    );
    const { runner } = runnerOn(db, { 'sql-m9': [hit('a')] });
    await runner.start('MANUAL', null, { background: false, now });
    expect(db.bugLog.rows.find((r) => r.blId === 'first')).toMatchObject({ blTimesSeen: 4, blClosedOn: null });
    expect(db.bugLog.rows.find((r) => r.blId === 'second')).toMatchObject({ blCloseNote: expect.stringMatching(/same key/) });
  });

  it('keeps an earlier year\'s open rows open at the year change (review F7)', async () => {
    const db = fakeDb();
    rule(db, 'T2', 'sql-t2');
    db.bugLog.rows.push(
      { blId: 'last-year', blSource: SOURCE, blKind: 'CHECK', blCode: 'T2', blKey: `T2|${COMPANY}|VOUCHER|old`, blClosedOn: null, blTimesSeen: 9, blFirstSeenOn: new Date('2027-03-01'), blDocAccYear: '2026-2027' },
      { blId: 'this-year', blSource: SOURCE, blKind: 'CHECK', blCode: 'T2', blKey: `T2|${COMPANY}|VOUCHER|new`, blClosedOn: null, blTimesSeen: 1, blFirstSeenOn: new Date('2027-04-01'), blDocAccYear: '2027-2028' },
    );
    const { runner, calls } = runnerOn(db, { 'sql-t2': [] });
    const firstOfApril = new Date('2027-04-01T03:00:00Z'); // 08:30 IST, 01-04-2027: the window is 2027-2028
    await runner.start('NIGHTLY', null, { background: false, now: firstOfApril });
    expect(calls[0].params[0]).toEqual(new Date('2027-03-31T18:30:00.000Z'));
    expect(db.bugLog.rows.find((r) => r.blId === 'last-year')).toMatchObject({ blClosedOn: null, blTimesSeen: 9 });
    expect(db.bugLog.rows.find((r) => r.blId === 'this-year')!.blClosedOn).toBeInstanceOf(Date);
  });

  it('a rule whose rows cannot be written is CHECK_BROKEN and the run goes on (review F5)', async () => {
    const db = fakeDb();
    rule(db, 'T2', 'sql-t2', 1);
    rule(db, 'M2', 'sql-m2', 2);
    const { runner } = runnerOn(db, { 'sql-t2': [hit('t')], 'sql-m2': [hit('m')] });
    db.failTransactionAt = 2; // 1 = start(), 2 = T2's writeHits
    const run = await runner.start('MANUAL', null, { background: false, now });
    expect(db.bugCheckRun.rows.find((r) => r.bcrId === run.bcrId)).toMatchObject({ bcrStatus: 'DONE', bcrRulesDone: 2, bcrRulesBroken: 1, bcrHitsNew: 1 });
    expect(open(db, 'CHECK_BROKEN')).toEqual([expect.objectContaining({ blCode: 'T2', blMessage: expect.stringContaining('could not be written') })]);
    expect(open(db).map((r) => r.blCode)).toEqual(['M2']);
    expect(db.bugCheck.rows.find((r) => r.bcCode === 'T2')).toMatchObject({ bcLastHits: null, bcLastError: expect.stringContaining('database is down') });
  });

  it('a rule deleted during the run (P2025) is skipped, not broken', async () => {
    const db = fakeDb();
    rule(db, 'X1', 'sql-x1', 1);
    rule(db, 'M2', 'sql-m2', 2);
    const { runner } = runnerOn(db, { 'sql-x1': [], 'sql-m2': [hit('m')] });
    const pg = (runner as unknown as { pg: { queryReadOnlyTx: (sql: string, ...rest: unknown[]) => Promise<unknown> } }).pg;
    const query = pg.queryReadOnlyTx.bind(pg);
    pg.queryReadOnlyTx = async (sql: string, ...rest: unknown[]) => {
      if (sql === 'sql-x1') db.bugCheck.rows.splice(db.bugCheck.rows.findIndex((r) => r.bcCode === 'X1'), 1);
      return query(sql, ...rest);
    };
    const run = await runner.start('MANUAL', null, { background: false, now });
    expect(db.bugCheckRun.rows.find((r) => r.bcrId === run.bcrId)).toMatchObject({ bcrStatus: 'DONE', bcrRulesDone: 2, bcrRulesBroken: 0 });
    expect(open(db, 'CHECK_BROKEN')).toHaveLength(0);
  });

  it('keeps at most 2000 hits of a rule as rows, the rest one "and N more" row per company (review F5)', async () => {
    const db = fakeDb();
    rule(db, 'T2', 'sql-t2');
    const many = Array.from({ length: 2003 }, (_, i) => hit(`d${String(i).padStart(5, '0')}`));
    const { runner } = runnerOn(db, { 'sql-t2': many });
    await runner.start('MANUAL', null, { background: false, now });
    expect(open(db)).toHaveLength(2001);
    const more = open(db).find((r) => String(r.blKey).endsWith('|MORE|'))!;
    expect(more).toMatchObject({ blCompanyId: COMPANY, blDocId: null, blDetails: { more: 3, listed: 2000, total: 2003 } });
    expect(String(more.blMessage)).toContain('3 more');
    expect(db.bugCheck.rows[0].bcLastHits).toBe(2003);
  });

  it('refuses 409 BUG_RUN_BUSY while a live run goes on; a run with no progress for 3 min is "server stopped" (review F6)', async () => {
    const db = fakeDb();
    rule(db, 'G2', 'sql-g2');
    const { runner, alive } = runnerOn(db, {});
    db.bugCheckRun.rows.push({ bcrId: 'r1', bcrStatus: 'RUNNING', bcrStartedOn: new Date(now.getTime() - 10 * 60_000) });
    db.bugCheck.rows[0].bcLastRunOn = new Date(now.getTime() - 60_000); // progress 1 min ago
    alive.held = true; // another server holds the alive lock
    await expect(runner.start('MANUAL', null, { background: false, now })).rejects.toMatchObject({
      status: 409,
      response: { errors: [expect.objectContaining({ code: 'BUG_RUN_BUSY', field: 'run' })] },
    });
    expect((await runner.pulseOf({ bcrId: 'r1', bcrStartedOn: db.bugCheckRun.rows[0].bcrStartedOn as Date }, now)).alive).toBe(true);
    // Its last progress 4 minutes ago: hung or gone.
    db.bugCheck.rows[0].bcLastRunOn = new Date(now.getTime() - 4 * 60_000);
    const pulse = await runner.pulseOf({ bcrId: 'r1', bcrStartedOn: db.bugCheckRun.rows[0].bcrStartedOn as Date }, now);
    expect(pulse).toEqual({ alive: false, heartbeat: new Date(now.getTime() - 4 * 60_000) });
    const run = await runner.start('MANUAL', 'u1', { background: false, now });
    expect(db.bugCheckRun.rows.find((r) => r.bcrId === 'r1')).toMatchObject({ bcrStatus: 'FAILED', bcrError: expect.stringMatching(/^Server stopped/) });
    expect(db.bugCheckRun.rows.find((r) => r.bcrId === run.bcrId)).toMatchObject({ bcrStatus: 'DONE', bcrTrigger: 'MANUAL', bcrUserId: 'u1' });
    expect(alive).toMatchObject({ holds: 1, releases: 1, held: false });
  });

  it('a RUNNING run no server holds the alive lock for is dead at once, and boot marks it FAILED (review F6)', async () => {
    const db = fakeDb();
    rule(db, 'G2', 'sql-g2');
    const { runner, alive } = runnerOn(db, {});
    db.bugCheckRun.rows.push({ bcrId: 'r1', bcrStatus: 'RUNNING', bcrStartedOn: new Date(now.getTime() - 20_000) });
    alive.held = true;
    expect(await runner.failDeadRuns(now)).toBe(0); // some server runs it
    expect((await runner.pulseOf({ bcrId: 'r1', bcrStartedOn: new Date(now.getTime() - 20_000) }, now)).alive).toBe(true);
    alive.held = false; // that server stopped: its connection, and the lock, are gone
    expect((await runner.pulseOf({ bcrId: 'r1', bcrStartedOn: new Date(now.getTime() - 20_000) }, now)).alive).toBe(false);
    expect(await runner.failDeadRuns(now)).toBe(1);
    expect(db.bugCheckRun.rows[0]).toMatchObject({ bcrStatus: 'FAILED', bcrEndedOn: now, bcrError: expect.stringMatching(/^Server stopped/) });
  });

  it('asks rules to keep test data only in production', () => {
    const db = fakeDb();
    const { runner } = runnerOn(db, {});
    const env = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      expect(runner.skipTestData()).toBe(false);
      process.env.NODE_ENV = 'development';
      expect(runner.skipTestData()).toBe(true);
    } finally {
      process.env.NODE_ENV = env;
    }
  });
});

describe('BugCheckScheduler', () => {
  function schedulerOn(db: ReturnType<typeof fakeDb>, enabledEnv = 'development') {
    const runner = { start: jest.fn(async (trigger: string) => ({ bcrId: `run-${trigger}` })) };
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = enabledEnv;
    try {
      return { scheduler: new BugCheckScheduler(db as never, runner as never, config()), runner };
    } finally {
      process.env.NODE_ENV = env;
    }
  }

  it('is off under NODE_ENV=test, on a LIVE server and with no SERVER_ROLE (review F1)', () => {
    const db = fakeDb();
    expect(schedulerOn(db, 'test').scheduler.enabled).toBe(false);
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = 'development';
    try {
      expect(new BugCheckScheduler(db as never, {} as never, config('LIVE')).enabled).toBe(false);
      expect(new BugCheckScheduler(db as never, {} as never, config('NONE')).enabled).toBe(false);
      expect(new BugCheckScheduler(db as never, {} as never, config('SITE')).enabled).toBe(true);
    } finally {
      process.env.NODE_ENV = env;
    }
  });

  it('catches up at start after 20 h, runs nightly once past 02:00 IST, and is quiet otherwise', async () => {
    const db = fakeDb();
    const { scheduler, runner } = schedulerOn(db);
    expect(scheduler.enabled).toBe(true);
    const now = new Date('2026-12-13T08:00:00Z'); // 13:30 IST
    expect(await scheduler.tick(true, now)).toBe('STARTUP');
    db.bugCheckRun.rows.push({ bcrId: 'r', bcrStartedOn: new Date('2026-12-12T21:00:00Z') }); // 02:30 IST today
    expect(await scheduler.tick(true, now)).toBeNull();
    expect(await scheduler.tick(false, new Date('2026-12-13T20:40:00Z'))).toBe('NIGHTLY'); // 02:10 IST tomorrow
    expect(runner.start.mock.calls.map((c) => c[0])).toEqual(['STARTUP', 'NIGHTLY']);
    expect(scheduler.nextNightly(now)!.toISOString()).toBe('2026-12-13T20:30:00.000Z');
  });

  it('a run already going on is not an error for the tick', async () => {
    const db = fakeDb();
    const { scheduler, runner } = schedulerOn(db);
    runner.start.mockRejectedValueOnce(
      new ConflictException({ success: false, message: 'busy', errors: [{ field: 'run', code: 'BUG_RUN_BUSY', message: 'busy' }] }),
    );
    expect(await scheduler.tick(true, new Date())).toBeNull();
    expect(warn).not.toHaveBeenCalled();
  });
});

// Keeps the BugErrorRecord type import honest (isolatedModules).
export type _Record = BugErrorRecord;
