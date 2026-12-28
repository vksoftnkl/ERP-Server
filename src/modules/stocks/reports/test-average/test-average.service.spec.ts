import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { Prisma } from '@prisma/client';
import { testsSql } from '../meat-day/meat-day.sql';
import { MeatDayService } from '../meat-day/meat-day.service';
import { linesOf, totalsOf } from './test-average.rules';
import { TestAverageService } from './test-average.service';
import { testItemsSql, type TestRow } from './test-average.sql';
import { TEST_AVERAGE_ERROR, TEST_AVERAGE_MENU_ID } from './types/test-average.types';

const D = (v: number) => new Prisma.Decimal(v);
const [BIRD, CUT, MEAT] = ['bird', 'cut', 'meat'];
const scope = { companyId: 'c', branchId: 'b' };
const q = { ...scope, from: '2026-12-22', to: '2026-12-28' };
const meats = [{ itemId: MEAT, name: 'BROILER MEAT' }];

const day = (date: string, tests: number, birds: number, live: number, meat: number, othersLive = 0, othersMeat = 0, inputItemId = CUT) => ({
  date, inputItemId, inputName: inputItemId === CUT ? 'BROILER CUTTING' : 'LIVE BROILER', refnos: [], tests, birds, liveKg: D(live), meatKg: D(meat), othersLiveKg: D(othersLive), othersMeatKg: D(othersMeat),
});
const test = (date: string, at: string, employee: string | null, live: number, meat: number, inputItemId = CUT): TestRow => ({
  date, inputItemId, at: new Date(`${at}:00+05:30`), employee, birds: 3, liveKg: D(live), meatKg: D(meat), refno: `SCV ${at}`, meats,
});
/** As the statement answers: newest day first. 28-12 has only its test. */
const ROWS = [day('2026-12-28', 1, 3, 5.75, 3.9), day('2026-12-26', 2, 6, 11.8, 8, 620.4, 427.5), day('2026-12-22', 1, 3, 5.55, 3.8, 100, 67.6)];
const TESTS = [
  test('2026-12-22', '2026-12-22 06:30', 'KUMAR', 5.55, 3.8),
  test('2026-12-26', '2026-12-26 06:40', 'KUMAR', 5.6, 3.85),
  test('2026-12-26', '2026-12-27 02:00', 'SATHYA', 6.2, 4.15),
  test('2026-12-28', '2026-12-28 06:40', null, 5.75, 3.9),
];

interface World {
  rights?: Record<string, boolean>;
  branch?: boolean;
  birds?: { itemId: string; name: string }[];
  rows?: ReturnType<typeof day>[];
  tests?: TestRow[];
}

/** The statements told apart by what they read. */
function client(w: World) {
  const asked: string[] = [];
  const answer = (text: string): unknown[] => {
    if (text.includes('user_menus')) return [{ um_can_view: true, um_can_print: true, um_can_export: true, ...w.rights }];
    if (text.includes('branch_master')) return w.branch === false ? [] : [{ branchName: 'Main Shop', companyName: 'Acme', nowUs: BigInt(Date.parse('2026-12-28T12:00:00+05:30')) * 1000n }];
    if (text.includes('fn_app_settings_effective')) return [{ v: '04:00' }];
    if (text.includes('"fromItemId"')) return [{ fromItemId: BIRD, toItemId: CUT }];
    if (text.includes('HAVING bool_or(h.scv_is_test)')) return w.rows ?? ROWS;
    if (text.includes('AND h.scv_is_test AND')) return w.tests ?? TESTS;
    if (text.includes('AS "minKg"')) return w.birds ?? [{ itemId: CUT, name: 'BROILER CUTTING' }, { itemId: BIRD, name: 'LIVE BROILER' }, { itemId: 'kaadai', name: 'LIVE KAADAI' }];
    return [];
  };
  const db: Record<string, jest.Mock> = {
    $executeRaw: jest.fn(async (t: TemplateStringsArray) => void asked.push(t.join('?'))),
    $queryRaw: jest.fn(async (s: TemplateStringsArray | Prisma.Sql, ...v: unknown[]) => {
      const { sql } = 'raw' in s ? Prisma.sql(s, ...v) : (s as Prisma.Sql);
      asked.push(sql);
      return answer(sql);
    }),
    $transaction: jest.fn(async (work: (tx: unknown) => Promise<unknown>) => work(db)),
  };
  return { db, asked };
}
const service = (w: World = {}) => {
  const { db, asked } = client(w);
  return { s: new TestAverageService(db as never, { getUserId: () => 'u' } as never), asked };
};
const refusal = async (p: Promise<unknown>): Promise<[number, string, string]> => {
  const e = (await p.then(() => null, (x) => x)) as { getStatus(): number; getResponse(): { errors: { code: string; message: string }[] } } | null;
  if (!e) throw new Error('not refused');
  const [{ code, message }] = e.getResponse().errors;
  return [e.getStatus(), code, message];
};

describe('rights on menu 334', () => {
  it('is 334', () => expect(TEST_AVERAGE_MENU_ID).toBe(334));

  it('without View nothing opens, and nothing else is read', async () => {
    const { s, asked } = service({ rights: { um_can_view: false } });
    for (const p of [s.options(scope), s.show(q), s.export(q), s.printData(q)]) expect((await refusal(p)).slice(0, 2)).toEqual([403, 'TEST_AVERAGE_RIGHT_VIEW']);
    expect(asked.every((t) => t.includes('user_menus'))).toBe(true);
  });

  it('Export and Print are their own rights', async () => {
    expect(await refusal(service({ rights: { um_can_export: false } }).s.export(q))).toEqual([403, 'TEST_AVERAGE_RIGHT_EXPORT', 'This user may not export the Test Average (menu 334: um_can_export is not granted)']);
    expect((await refusal(service({ rights: { um_can_print: false } }).s.printData(q))).slice(0, 2)).toEqual([403, 'TEST_AVERAGE_RIGHT_PRINT']);
    await expect(service({ rights: { um_can_print: false, um_can_export: false } }).s.show(q)).resolves.toMatchObject({ rights: { print: false, export: false } });
  });
});

describe('refusals, in the reference’s order', () => {
  it('dates the wrong way, too long, 92 days is allowed', async () => {
    const { s } = service({ branch: false });
    expect((await refusal(s.show({ ...q, from: '2026-12-29' }))).slice(0, 2)).toEqual([422, TEST_AVERAGE_ERROR.RANGE_REVERSED]);
    expect(await refusal(s.show({ ...q, from: '2026-09-27' }))).toEqual([422, TEST_AVERAGE_ERROR.RANGE_TOO_LONG, 'The report covers 92 days at most.']);
    await expect(service().s.show({ ...q, from: '2026-09-28' })).resolves.toMatchObject({ totals: { days: 92 } });
  });

  it('a branch of another company before the bird; then the bird', async () => {
    const { s } = service({ branch: false, birds: [] });
    for (const p of [s.options(scope), s.show(q), s.export(q)]) expect((await refusal(p)).slice(0, 2)).toEqual([422, TEST_AVERAGE_ERROR.BRANCH_NOT_IN_COMPANY]);
    expect((await refusal(service({ birds: [] }).s.show(q))).slice(0, 2)).toEqual([422, TEST_AVERAGE_ERROR.NO_BIRD]);
    expect((await refusal(service().s.show({ ...q, birdItemId: MEAT }))).slice(0, 2)).toEqual([422, TEST_AVERAGE_ERROR.NO_BIRD]);
  });

  it('every code has one wording', () => {
    const { rows } = JSON.parse(readFileSync(resolve(__dirname, '../../../../../prisma/seed/Error_Messages.json'), 'utf8')) as { rows: { code: string; line: string; todo: string }[] };
    for (const code of Object.values(TEST_AVERAGE_ERROR)) {
      const mine = rows.filter((r) => r.code === code);
      expect([code, mine.length]).toEqual([code, 1]);
      expect(mine[0].line && mine[0].todo).toBeTruthy();
    }
  });
});

describe('the answers', () => {
  it('opens on This month; the cutting item is no bird to pick', async () => {
    await expect(service().s.options(scope)).resolves.toMatchObject({
      today: '2026-12-28', maxDays: 92, birds: [{ itemId: BIRD }, { itemId: 'kaadai' }], defaults: { from: '2026-12-01', to: '2026-12-28', birdItemId: BIRD },
    });
    await expect(service({ birds: [] }).s.options(scope)).resolves.toMatchObject({ birds: [], defaults: { birdItemId: null } });
  });

  it('one line per day, oldest first, the tests of a day added by kg', async () => {
    const { lines, totals, bird, cutting } = await service().s.show(q);
    expect([bird.itemId, cutting.map((c) => c.itemId)]).toEqual([BIRD, [CUT]]);
    expect(lines.map((l) => [l.date, l.pct, l.othersPct, l.diffPct])).toEqual([['2026-12-22', '68.5', '67.6', '-0.9'], ['2026-12-26', '67.8', '68.9', '1.1'], ['2026-12-28', '67.8', null, null]]);
    expect(lines[1]).toMatchObject({ tests: 2, birds: 6, liveKg: '11.800', meatKg: '8.000', othersLiveKg: '620.400', othersMeatKg: '427.500', employees: ['KUMAR', 'SATHYA'], meats });
    // the test at 2 AM stands on the paper's business day, the day before
    expect(lines[1].items).toEqual([
      { at: '2026-12-26T06:40:00+05:30', employee: 'KUMAR', birds: 3, liveKg: '5.600', meatKg: '3.850', pct: '68.8', refno: 'SCV 2026-12-26 06:40' },
      { at: '2026-12-27T02:00:00+05:30', employee: 'SATHYA', birds: 3, liveKg: '6.200', meatKg: '4.150', pct: '66.9', refno: 'SCV 2026-12-27 02:00' },
    ]);
    expect(lines[2]).toMatchObject({ employees: [], items: [{ employee: null }] });
    expect(totals).toEqual({ tests: 4, birds: 12, liveKg: '23.100', meatKg: '15.700', pct: '68.0', othersLiveKg: '720.400', othersMeatKg: '495.100', othersPct: '68.7', diffPct: '0.7', testDays: 3, days: 7 });
  });

  it('no test in the period: no line, and no figure but the kg', async () => {
    const { lines, totals } = await service({ rows: [], tests: [] }).s.show(q);
    expect(lines).toEqual([]);
    expect(totals).toEqual({ tests: 0, birds: 0, liveKg: '0.000', meatKg: '0.000', pct: null, othersLiveKg: '0.000', othersMeatKg: '0.000', othersPct: null, diffPct: null, testDays: 0, days: 7 });
  });

  it('two birds tested on one day are two lines and one test day; the same name is said once', () => {
    const rows = [day('2026-12-26', 2, 6, 11.8, 8), day('2026-12-26', 1, 3, 6, 4, 10, 7, BIRD)];
    const tests = [...TESTS.slice(1, 2), test('2026-12-26', '2026-12-26 07:00', 'KUMAR', 6.2, 4.15), test('2026-12-26', '2026-12-26 08:00', 'RAJA', 6, 4, BIRD)];
    expect(linesOf(rows, tests).map((l) => [l.birdItemId, l.employees, l.items.length])).toEqual([[CUT, ['KUMAR'], 2], [BIRD, ['RAJA'], 1]]);
    expect(totalsOf(rows, '2026-12-26', '2026-12-26', '2026-12-28')).toMatchObject({ tests: 3, testDays: 1, days: 1 });
  });

  it('days that have not come yet are not counted', () => {
    expect(totalsOf(ROWS, '2026-12-22', '2027-01-31', '2026-12-28').days).toBe(7);
    expect(totalsOf([], '2027-01-01', '2027-01-31', '2026-12-28').days).toBe(0);
  });

  it('the total Test % is the Meat Day Report’s own', async () => {
    const { db } = client({});
    const { totals } = await new MeatDayService(db as never, { getUserId: () => 'u' } as never, { shift2Start: async () => '13:30' } as never).show(q);
    expect(totals.testKgPer100).toBe((await service().s.show(q)).totals.pct);
  });

  it('Excel: the same lines, with what they are', async () => {
    const { s } = service();
    const [a, b] = [await s.show(q), await s.export(q)];
    expect(b).toEqual({ ...a, totalRows: 3, printedAs: 'Main Shop · 22-12-2026 → 28-12-2026 · LIVE BROILER, BROILER CUTTING' });
  });

  it('one read-only snapshot', async () => {
    const { s, asked } = service();
    await s.show(q);
    expect(asked).toContain('SET TRANSACTION READ ONLY');
  });
});

it('the list of tests asks for the same papers as the figures', () => {
  const [figures, items] = [testsSql, testItemsSql].map((f) => f(scope, [BIRD, CUT], '2026-03-30', '2026-04-02'));
  expect(items.values).toEqual(figures.values);
  for (const { sql } of [figures, items]) {
    expect(sql).toContain("h.scv_mode = 'MAKE' AND h.scv_status = 'POSTED' AND NOT h.scv_is_deleted");
    expect(sql).toContain('h.scv_doc_date BETWEEN');
    expect(sql).toContain('NOT EXISTS');
  }
});
