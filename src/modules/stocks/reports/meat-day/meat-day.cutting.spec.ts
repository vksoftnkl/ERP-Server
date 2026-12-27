import { BIRD, CLOCK, D, KGB, MEAT, count, countBirds, holding, movementsOf, run, us, type Paper } from './__fixtures__/meat-day.fixture';
import { buildLines, countsOf, dayPlus, detailOf, holdingsOf, savedOf, slotsOf, testOf, totalsOf } from './meat-day.rules';
import { arrivalsSql, birdCountsSql, birdPairsSql, movementsSql, testsSql, type BirdCountRow, type CountRow } from './meat-day.sql';
import { MeatDayService } from './meat-day.service';

/** Meat shop step 8b: LIVE BROILER in the store, BROILER CUTTING in the cutting area, Shop inwards between them. */
const CUT = 'cut';
const DAY = '2026-12-24';
const start = [countBirds('2026-12-23 21:48', '2026-12-23', 2, 142), countCut('2026-12-23 21:48', '2026-12-23', 2, 0), count('2026-12-23 21:48', '2026-12-23', 2, MEAT, 22.2)];
function countCut(at: string, day: string, shift: number, birds: number): CountRow {
  return count(at, day, shift, CUT, D(birds).times(KGB).toNumber(), { birds });
}
interface Inward { at: string; birds: number; kg: number; doc: string; averageKg?: number | null; sign?: 1 | -1; back?: boolean }
const inward = (i: Inward): Paper[] => [
  { at: i.at, item: i.back ? CUT : BIRD, txn: 'REPACK_OUT', kg: -i.kg * (i.sign ?? 1), doc: i.doc },
  { at: i.at, item: i.back ? BIRD : CUT, txn: 'REPACK_IN', kg: i.kg * (i.sign ?? 1), doc: i.doc },
];
const cleaning = (at: string, item: string, birds: number, meat: number): Paper[] => [
  { at, item, txn: 'REPACK_OUT', kg: D(birds).times(-KGB).toNumber(), birds, doc: `cl${at}` },
  { at, item: MEAT, txn: 'REPACK_IN', kg: meat, doc: `cl${at}` },
];

function shop(o: { papers: Paper[]; inwards?: Inward[]; counts?: CountRow[]; to?: string }) {
  const inwards = o.inwards ?? [];
  const papers = [...o.papers, ...inwards.flatMap(inward)];
  const slots = slotsOf(dayPlus(DAY, -1), o.to ?? DAY, CLOCK);
  const counts = countsOf(o.counts ?? start, CLOCK);
  const holdings = holdingsOf([holding(BIRD), holding(CUT), holding(MEAT)], [BIRD, CUT], counts, slots);
  const own: BirdCountRow[] = [
    ...o.papers.flatMap((p, i) => (p.birds === undefined ? [] : [{ doc: p.doc ?? `doc${i}`, itemId: p.item, birds: p.birds, kg: null }])),
    ...inwards.filter((i) => i.sign !== -1).flatMap((i) => [BIRD, CUT].map((itemId) => ({ doc: i.doc, itemId, birds: i.birds, kg: D(i.kg), inward: true, outward: i.back === true, averageKg: i.averageKg === null ? null : D(i.averageKg ?? i.birds * KGB) }))),
  ];
  const built = buildLines({
    slots, holdings, movements: movementsOf(papers, holdings), birdCounts: own, perBird: (_d, itemId) => D(itemId === CUT ? 2.2 : KGB), cutting: [CUT], clock: CLOCK, nowUs: us('2026-12-31 12:00'),
  });
  const shown = built.lines.slice(2);
  const names = new Map([[BIRD, 'LIVE BROILER'], [CUT, 'BROILER CUTTING'], [MEAT, 'BROILER MEAT']]);
  return { lines: shown.map((l) => l.line), totals: totalsOf(shown), detail: (i: number) => detailOf(built, i + 2, { slots, counts, parties: new Map(), names, birds: [BIRD, CUT] }), saved: holdings.map(savedOf) };
}

describe('a Shop inward in the Meat Day Report', () => {
  const at = `${DAY} 09:00`;

  it('Had, Should be and Short do not change: the birds are still in the shop', () => {
    const papers: Paper[] = [{ at: `${DAY} 08:00`, item: BIRD, txn: 'PURCHASE', kg: 100 * KGB, birds: 100 }];
    const [without] = shop({ papers }).lines;
    const [withIt] = shop({ papers, inwards: [{ at, birds: 60, kg: 131, doc: 'i1' }] }).lines;
    expect(withIt).toEqual({ ...without, birds: { ...without.birds, toCutting: 60 } });
    expect(withIt.birds).toMatchObject({ had: 142, bought: 100, toCutting: 60, cleaned: 0, other: 0, shouldBe: 242 });
  });

  it('store and cutting apart, and the yield is of what was cleaned, not of what was moved', () => {
    const r = shop({
      papers: [...cleaning(`${DAY} 10:00`, CUT, 50, 70), { at: `${DAY} 11:00`, item: BIRD, txn: 'SALE', kg: -2 * KGB }],
      inwards: [{ at, birds: 60, kg: 131, doc: 'i1', averageKg: 123.96 }],
      counts: [...start, countBirds(`${DAY} 13:42`, DAY, 1, 80), countCut(`${DAY} 13:42`, DAY, 1, 9), count(`${DAY} 13:42`, DAY, 1, MEAT, 92.2)],
    });
    expect(r.lines[0].birds).toMatchObject({ had: 142, toCutting: 60, cleaned: 50, soldAlive: 2, other: 0, shouldBe: 90, counted: 89, short: 1 });
    const d = r.detail(0);
    expect(d.places).toMatchObject([
      { itemId: BIRD, item: 'LIVE BROILER', place: 'STORE', had: 142, toCutting: 60, fromStore: 0, soldAlive: 2, cleaned: 0, shouldBe: 80, counted: 80, short: 0 },
      { itemId: CUT, item: 'BROILER CUTTING', place: 'CUTTING', had: 0, toCutting: 0, fromStore: 60, cleaned: 50, shouldBe: 10, counted: 9, short: 1 },
    ]);
    expect(d.scale).toEqual({ birds: 60, kg: '131.000', averageKg: '123.960', diffKg: '7.040' });
    expect(d.yieldKgPer100).toBe(D(70).times(100).dividedBy(D(50).times(KGB)).toFixed(1));
    expect(d.birdsOther).toEqual([]);
    expect(r.totals.birds).toMatchObject({ toCutting: 60, cleaned: 50 });
  });

  it('birds cleaned straight from the store still count as cleaned', () => {
    expect(shop({ papers: cleaning(at, BIRD, 5, 7) }).lines[0].birds).toMatchObject({ toCutting: 0, cleaned: 5, shouldBe: 137 });
  });

  it('cancelled in the same shift nothing is left; in a later shift every bird comes back on both sides', () => {
    const one = { at, birds: 61, kg: 131, doc: 'i1' };
    const gone = shop({ papers: [], inwards: [one, { ...one, at: `${DAY} 09:30`, sign: -1 }] });
    expect(gone.lines[0].birds).toMatchObject({ toCutting: 0, shouldBe: 142 });
    expect(gone.detail(0).scale).toBeNull();
    const later = shop({ papers: [], inwards: [one, { ...one, at: `${DAY} 18:00`, sign: -1 }] });
    expect(later.lines.map((l) => [l.birds.toCutting, l.birds.other, l.birds.shouldBe])).toEqual([[61, 0, 142], [-61, 0, 142]]);
    expect(later.detail(1).places?.map((p) => p.shouldBe)).toEqual([142, 0]);
  });

  it('store counted before the inward, cutting after it: the line still adds up, and nobody is short', () => {
    const r = shop({
      papers: [], inwards: [{ at: `${DAY} 13:45`, birds: 10, kg: 21, doc: 'i1' }],
      counts: [...start, countBirds(`${DAY} 13:42`, DAY, 1, 142), countCut(`${DAY} 13:50`, DAY, 1, 10)],
    });
    for (const { birds: b } of r.lines) expect(b.had + b.bought - b.sent - b.soldAlive - b.cleaned - b.dead + b.other).toBe(b.shouldBe);
    expect(r.lines[0].birds).toMatchObject({ shouldBe: 152, counted: 152, short: 0, other: 10 });
    expect(r.lines[1].birds).toMatchObject({ had: 152, toCutting: 10, other: -10, shouldBe: 142 });
    expect(r.detail(0).birdsOther).toMatchObject([{ what: 'moved between the store and cutting', birds: 10 }]);
  });

  it('10 taken, 5 cleaned, 5 brought back at night: cutting is empty, the store has 5 less, and Had to Short are as if nothing had moved', () => {
    const taken = { at, birds: 10, kg: 10 * KGB, doc: 'i1' };
    const back = { at: `${DAY} 21:00`, birds: 5, kg: 5 * KGB, doc: 'o1', back: true };
    const r = shop({ papers: cleaning(`${DAY} 10:00`, CUT, 5, 7), inwards: [taken, back] });
    // the inward in the first shift, the outward in the second
    expect(r.lines.map((l) => [l.birds.toCutting, l.birds.cleaned, l.birds.other, l.birds.shouldBe])).toEqual([[10, 5, 0, 137], [-5, 0, 0, 137]]);
    expect(r.totals.birds).toMatchObject({ toCutting: 5, cleaned: 5, other: 0 });
    expect(r.detail(0).places?.map((p) => [p.toCutting, p.fromStore, p.back, p.shouldBe])).toEqual([[10, 0, 0, 132], [0, 10, 0, 5]]);
    const [store, cut] = r.detail(1).places!;
    expect([store.back, store.shouldBe, cut.back, cut.shouldBe, cut.shouldBeKg]).toEqual([5, 137, -5, 0, '0.000']);
    expect(r.detail(0).scale).not.toHaveProperty('back');
    expect(r.detail(1).scale).toEqual({ birds: 0, kg: '0.000', averageKg: '0.000', diffKg: '0.000', back: { birds: 5, kg: D(5 * KGB).toFixed(3), averageKg: D(5 * KGB).toFixed(3), diffKg: '0.000' } });
    expect(r.detail(1).birdsOther).toEqual([]);
    expect(shop({ papers: cleaning(`${DAY} 10:00`, BIRD, 5, 7) }).lines.map((l) => l.birds.shouldBe)).toEqual([137, 137]);
  });

  it('both ways in one shift: the line has the difference, each place and the scale both figures; every place adds up', () => {
    const r = shop({ papers: [], inwards: [{ at, birds: 60, kg: 131, doc: 'i1' }, { at: `${DAY} 12:00`, birds: 7, kg: 14.2, doc: 'o1', back: true, averageKg: 15 }] });
    expect(r.lines[0].birds).toMatchObject({ toCutting: 53, other: 0, shouldBe: 142 });
    const d = r.detail(0);
    expect(d.scale).toMatchObject({ birds: 60, kg: '131.000', back: { birds: 7, kg: '14.200', averageKg: '15.000', diffKg: '-0.800' } });
    for (const p of d.places!) expect(p.had + p.bought + p.fromStore + p.back - p.sent - p.soldAlive - p.toCutting - p.cleaned - p.dead + p.other).toBe(p.shouldBe);
  });

  it('an outward cancelled in a later shift gives the birds back to cutting', () => {
    const one = { at, birds: 5, kg: 11, doc: 'o1', back: true };
    const r = shop({ papers: [], inwards: [{ at: `${DAY} 08:00`, birds: 10, kg: 22, doc: 'i1' }, one, { ...one, at: `${DAY} 18:00`, sign: -1 }] });
    expect(r.lines.map((l) => [l.birds.toCutting, l.birds.other, l.birds.shouldBe])).toEqual([[5, 0, 142], [5, 0, 142]]);
    expect(r.detail(1).places?.map((p) => [p.back, p.shouldBe])).toEqual([[-5, 132], [5, 10]]);
  });

  it('an inward without a receipt has no average', () => {
    expect(shop({ papers: [], inwards: [{ at, birds: 10, kg: 21, doc: 'i', averageKg: null }] }).detail(0).scale).toEqual({ birds: 10, kg: '21.000', averageKg: null, diffKg: null });
  });
});

describe('a shop with one live item', () => {
  it('has not one key more', () => {
    const r = run({ from: DAY, papers: [], counts: [] });
    expect('toCutting' in r.lines[0].birds || 'toCutting' in r.totals.birds).toBe(false);
    expect(Object.keys(r.detail(0)).filter((k) => ['places', 'scale'].includes(k))).toEqual([]);
  });
});

describe('the service with two live items', () => {
  const answers = (pairs: object[], tests: (from: string, to: string) => object[] = () => []) => {
    const seen: { sql: string; values: unknown[] }[] = [];
    const db: Record<string, unknown> = {
      $executeRaw: async () => 0,
      $transaction: async (w: (t: unknown) => unknown) => w(db),
      $queryRaw: async (q: { strings?: readonly string[]; values?: unknown[]; sql?: string } & readonly string[], ...v: unknown[]) => {
        const sql = q.sql ?? q.join('?');
        seen.push({ sql, values: q.values ?? v });
        if (sql.includes('user_menus')) return [{ um_can_view: true, um_can_print: true, um_can_export: true }];
        if (sql.includes('branch_master')) return [{ branchName: 'Main', companyName: 'Acme', nowUs: BigInt(us('2026-12-26 12:00')) }];
        if (sql.includes('fn_app_settings_effective')) return [{ v: '04:00' }];
        if (sql.includes('"othersLiveKg"')) return tests(...((q.values ?? v).filter((x) => /^\d{4}-\d\d-\d\d$/.test(String(x))) as [string, string]));
        if (sql.includes('"toItemId"')) return pairs;
        if (sql.includes('WITH recipe')) return [{ itemId: MEAT, name: 'BROILER MEAT' }];
        if (sql.includes('"minKg"')) return [{ itemId: CUT, name: 'BROILER CUTTING' }, { itemId: 'kaadai', name: 'LIVE KAADAI' }, { itemId: BIRD, name: 'LIVE BROILER' }].map((b) => ({ ...b, minKg: null, maxKg: null }));
        return [];
      },
    };
    return { s: new MeatDayService(db as never, { getUserId: () => 'u' } as never, { shift2Start: async () => '13:30' } as never), seen };
  };
  const q = { companyId: 'c', branchId: 'b', from: DAY, to: DAY };
  const pair = [{ fromItemId: BIRD, toItemId: CUT }];

  it('the cutting item is no bird of its own to pick; asked for, it answers its bird', async () => {
    const { s, seen } = answers(pair);
    await expect(s.options(q)).resolves.toMatchObject({ birds: [{ itemId: 'kaadai' }, { itemId: BIRD }] });
    for (const birdItemId of [BIRD, CUT]) {
      const r = await s.show({ ...q, birdItemId });
      expect(r).toMatchObject({ bird: { itemId: BIRD }, cutting: [{ itemId: CUT, name: 'BROILER CUTTING' }], totals: { birds: { toCutting: 0 } } });
    }
    expect(seen.some((x) => (JSON.stringify(x.values) ?? '').includes(JSON.stringify([BIRD, CUT, MEAT])))).toBe(true);
    await expect(s.export({ ...q, birdItemId: BIRD })).resolves.toMatchObject({ printedAs: expect.stringContaining('LIVE BROILER, BROILER CUTTING and the meat made from them') });
    expect(await s.show({ ...q, birdItemId: 'kaadai' })).not.toHaveProperty('cutting');
  });

  it('the tests: all of the period added by kg in the total, the day\'s own on both of its lines; no test, no key', async () => {
    const test = (date: string, inputItemId: string, liveKg: number, meatKg: number, others = [0, 0]) =>
      ({ date, inputItemId, inputName: '', refnos: ['SCV'], tests: 1, birds: 3, liveKg: D(liveKg), meatKg: D(meatKg), othersLiveKg: D(others[0]), othersMeatKg: D(others[1]) });
    // the cancelled test of the 23rd is not read: see 'the SQL' below
    const all = [test(DAY, CUT, 6.35, 4.375, [100, 67.5]), test(DAY, BIRD, 2, 1.4), test('2026-12-22', CUT, 20, 12)];
    const { s } = answers(pair, (from, to) => all.filter((t) => t.date >= from && t.date <= to));
    const total = async (from: string, to = from) => (await s.show({ ...q, from, to, birdItemId: BIRD })).totals.testKgPer100;
    expect(await total('2026-12-22', DAY)).toBe('62.7'); // 17.775 / 28.35, not the average of 69.2 and 60.0
    expect(await total(DAY)).toBe('69.2');
    expect('testKgPer100' in (await s.show({ ...q, from: '2026-12-23', to: '2026-12-23', birdItemId: BIRD })).totals).toBe(false);
    for (const shift of [1, 2] as const) {
      const { line } = await s.line({ companyId: 'c', branchId: 'b', date: DAY, shift, birdItemId: BIRD });
      expect(line?.test).toEqual({ date: DAY, tests: 2, birds: 6, liveKg: '8.350', meatKg: '5.775', pct: '69.2', othersPct: '67.5', diffPct: '-1.7' });
    }
    expect((await s.line({ companyId: 'c', branchId: 'b', date: '2026-12-23', shift: 1, birdItemId: BIRD })).line).not.toHaveProperty('test');
  });

  it('a day with nothing but its test has nothing to compare with', () => {
    expect(testOf([{ date: DAY, inputItemId: CUT, inputName: '', refnos: [], tests: 1, birds: 3, liveKg: D(6), meatKg: D(4), othersLiveKg: D(0), othersMeatKg: D(0) }])).toMatchObject({ pct: '66.7', othersPct: null, diffPct: null });
    expect(testOf([])).toBeNull();
  });

  it('two birds made from each other do not hang it, and one stays to be picked', async () => {
    const { s } = answers([...pair, { fromItemId: CUT, toItemId: BIRD }]);
    await expect(s.options(q)).resolves.toMatchObject({ birds: [{ itemId: 'kaadai' }, { itemId: BIRD }] });
  });
});

describe('the SQL with two live items', () => {
  const scope = { companyId: 'c', branchId: 'b' };
  it('both items everywhere, and an inward under each of them once', () => {
    const counts = birdCountsSql([BIRD, CUT], ['d']);
    expect(counts.values.filter((v) => Array.isArray(v) && v.includes(CUT))).toHaveLength(5);
    expect(counts.sql).toContain('AND NOT EXISTS (SELECT 1');
    expect(movementsSql(scope, { birdItemId: [BIRD, CUT], holdings: [holding(BIRD)], cuts: [[0, 1]], savedUs: [[1]], detail: 0 }).values.filter((v) => Array.isArray(v) && v.includes(CUT))).toHaveLength(2);
    expect(birdPairsSql(scope).sql).toContain("h.scv_status = 'POSTED' AND NOT h.scv_is_deleted");
  });
  it('the tests are posted cleanings of both items: a cancelled one, and the Shop inward of a test, are left out', () => {
    const { sql, values } = testsSql(scope, [BIRD, CUT], '2026-03-30', '2026-04-02');
    expect(sql).toContain("h.scv_status = 'POSTED' AND NOT h.scv_is_deleted");
    expect(sql).toContain('NOT EXISTS');
    expect(values.filter((v) => Array.isArray(v))).toEqual([['2025-2026', '2026-2027'], [BIRD, CUT], [BIRD, CUT]]);
  });
  it('an outward is no arrival, and does not turn the pair round', () => {
    const outward = (q: { sql: string; values: unknown[] }) => [q.sql.match(/scvu_recipe_line_no = /g)?.length, q.values.filter((v) => v === 9999).length];
    expect(outward(arrivalsSql(scope, BIRD, DAY, ['y'], [CUT]))).toEqual([1, 1]);
    expect(outward(birdPairsSql(scope))).toEqual([1, 1]);
    expect(outward(birdCountsSql([BIRD, CUT], ['d']))).toEqual([1, 1]);
  });
  it('the inwards are read for the cutting item only; without one the statement is the old one', () => {
    expect(arrivalsSql(scope, BIRD, DAY, ['y']).sql).not.toContain('stock_conversion');
    expect(arrivalsSql(scope, BIRD, DAY, ['y'], [CUT]).values).toContainEqual([CUT]);
  });
});
