import { businessDayOf, birdColumn, holdingsOf, countsOf, kgPerBird, meatColumn, slotsOf } from './meat-day.rules';
import { BIRD, CLOCK, D, EXAMPLE, KGB, MEAT, count, countBirds, example, holding, run, us, type Paper } from './__fixtures__/meat-day.fixture';

const DAY = '2026-12-24';
const start = [countBirds('2026-12-23 21:48', '2026-12-23', 2, 142), count('2026-12-23 21:48', '2026-12-23', 2, MEAT, 22.2)];
const cleaned = (at: string, birds: number, kg: number, more: Partial<Paper> = {}): Paper[] => [
  { at, item: BIRD, txn: 'REPACK_OUT', kg: D(birds).times(-KGB).toNumber(), birds, doc: `cv${at}`, ...more },
  { at, item: MEAT, txn: 'REPACK_IN', kg, doc: `cv${at}`, ...more },
];

describe('the worked example of the plan (section 8)', () => {
  const r = run({ from: '2026-12-23', to: '2026-12-25', ...example() });
  const { lines, totals } = r;

  it('birds: had, should be, counted, short', () => {
    expect(lines.map(({ birds: b }) => [b.had, b.shouldBe, b.counted, b.short])).toEqual([
      [120, 260, 259, 1],
      [259, 142, 142, 0],
      [142, 452, 450, 2],
      [450, 284, 284, 0],
      [284, 424, null, null],
      [424, 265, 266, -1],
    ]);
  });

  it('every moved figure is the paper’s', () => {
    expect(lines.map(({ birds: b, meat: m }) => [b.bought, b.sent, b.soldAlive, b.cleaned, b.dead, ...[m.cleaned, m.billed, m.challan, m.spoiled].map(Number)])).toEqual(
      EXAMPLE.map(([, , bought, sent, alive, cl, dead, , made, billed, challan, spoiled]) => [bought, sent, alive, cl, dead, made, billed, challan, spoiled]),
    );
  });

  it('meat to the gram, percent and rupees', () => {
    expect(lines.map(({ meat: m, shortValue }) => [m.had, m.shouldBe, m.counted, m.short, m.shortPct, shortValue])).toEqual([
      ['18.600', '60.700', '58.300', '2.400', '0.6', '773.93'],
      ['58.300', '24.000', '22.200', '1.800', '0.8', '402.39'],
      ['22.200', '113.450', '106.750', '6.700', '1.6', '1972.61'],
      ['106.750', '56.600', '55.900', '0.700', '0.2', '156.49'],
      ['55.900', '99.600', null, null, null, null],
      ['99.600', '52.350', '52.100', '0.250', '0.1', '-181.53'],
    ]);
  });

  it('the period', () => {
    expect(totals).toMatchObject({
      days: 3, shifts: 6, shiftsCounted: 5, shortValue: '3123.90', yieldKgPer100: '68.6',
      birds: { bought: 2085, sent: 700, soldAlive: 38, cleaned: 1187, dead: 12, short: 2, other: 0 },
      meat: { cleaned: '1681.450', billed: '1408.050', challan: '224.000', spoiled: '4.050', short: '11.850', other: '0.000' },
    });
  });

  it('24-12 shift 1 in words', () => {
    expect(r.detail(2)).toMatchObject({
      startAt: '2026-12-23T21:48:00+05:30', endAt: '2026-12-24T13:42:00+05:30', startsAtCount: true, counted: true, partCounted: false,
      challans: [{ party: 'HOTEL ANNAPOORNA', kg: '28.500' }, { party: 'HOTEL SARAVANA', kg: '31.500' }],
      countedBy: ['SATHYARAJ'], countRefnos: ['PHY 2026-12-24 13:42'], counts: 1, yieldKgPer100: '68.9', birdsOther: [], meatOther: [], notCounted: [], late: [],
      birds: { short: 2, shortKg: '4.132', shortValue: '474.83' },
      meat: { short: '6.700', shortValue: '1497.79' },
    });
  });

  it('the same line whatever the period', () => {
    expect(run({ from: DAY, ...example() }).lines[0]).toEqual(lines[2]);
    expect(run({ from: '2026-12-25', ...example() }).lines).toEqual(lines.slice(4));
  });
});

describe('where a shift ends', () => {
  it('at its count, not at 13:30: a sale at 13:35 is before the count at 13:42, one at 13:50 after it', () => {
    const { lines } = run({ from: DAY, papers: [{ at: `${DAY} 13:35`, txn: 'SALE', kg: -2 }, { at: `${DAY} 13:50`, txn: 'SALE', kg: -3 }], counts: [...start, count(`${DAY} 13:42`, DAY, 1, MEAT, 20.2)] });
    expect(lines.map((l) => l.meat.billed)).toEqual(['2.000', '3.000']);
    expect(lines[0].meat.short).toBe('0.000');
  });

  it('a movement at exactly the count’s time is before it: the dead birds saved with the count', () => {
    const { lines } = run({ from: DAY, papers: [{ at: `${DAY} 13:42`, item: BIRD, txn: 'DAMAGE', kg: -3 * KGB, birds: 3 }], counts: [...start, countBirds(`${DAY} 13:42`, DAY, 1, 139)] });
    expect(lines[0].birds).toMatchObject({ dead: 3, shouldBe: 139, short: 0 });
  });

  it('nobody counted: at the set time, and should be becomes the next had', () => {
    const { lines, totals } = run({ from: DAY, papers: [{ at: `${DAY} 13:29`, txn: 'SALE', kg: -2 }, { at: `${DAY} 13:31`, txn: 'SALE', kg: -3 }], counts: start });
    expect(lines[0]).toMatchObject({ counted: false, shortValue: null, endAt: `${DAY}T13:30:00+05:30`, meat: { shouldBe: '20.200', counted: null, short: null } });
    expect(lines[1].meat).toMatchObject({ had: '20.200', billed: '3.000' });
    expect(totals).toMatchObject({ shiftsCounted: 0, shortValue: null, meat: { short: null }, birds: { short: null } });
  });

  it('two counts in a shift: the last one, and the first one’s own difference is part of the short', () => {
    const r = run({ from: DAY, papers: [{ at: `${DAY} 13:45`, txn: 'SALE', kg: -1 }], counts: [...start, count(`${DAY} 13:42`, DAY, 1, MEAT, 21), count(`${DAY} 13:55`, DAY, 1, MEAT, 19.5)] });
    expect(r.lines[0].meat).toMatchObject({ billed: '1.000', shouldBe: '21.200', counted: '19.500', short: '1.700' });
    expect(r.detail(0)).toMatchObject({ counts: 2, countRefnos: [`PHY ${DAY} 13:42`, `PHY ${DAY} 13:55`] });
  });

  it('a sale at 2 AM belongs to the day before; after the night count it is in the next line', () => {
    const papers: Paper[] = [{ at: '2026-12-25 02:00', txn: 'SALE', kg: -1 }];
    expect(run({ from: DAY, papers, counts: start }).lines[1].meat.billed).toBe('1.000');
    const { lines } = run({ from: DAY, to: '2026-12-25', papers, counts: [...start, count(`${DAY} 21:48`, DAY, 2, MEAT, 22.2)] });
    expect(lines.map((l) => l.meat.billed)).toEqual(['0.000', '0.000', '1.000', '0.000']);
    expect(lines[2].startAt).toBe(`${DAY}T21:48:00+05:30`);
    expect(businessDayOf(us('2026-12-25 03:59'), CLOCK)).toBe(DAY);
    expect(businessDayOf(us('2026-12-25 04:00'), CLOCK)).toBe('2026-12-25');
  });

  it('only the birds counted: the meat of that godown ends there too, so a cleaning stays in one line', () => {
    const { lines } = run({ from: DAY, papers: cleaned(`${DAY} 13:35`, 10, 14), counts: [...start, countBirds(`${DAY} 13:42`, DAY, 1, 132)] });
    expect(lines[0]).toMatchObject({ counted: true, partCounted: true, birds: { cleaned: 10, short: 0 }, meat: { cleaned: '14.000', counted: null, short: null } });
  });

  it('a sheet with a wrong shift, taken before the count of the shift before it, ends nothing', () => {
    const counts = countsOf([...start, count(`${DAY} 13:42`, DAY, 1, MEAT, 20), count(`${DAY} 11:00`, DAY, 2, MEAT, 5)], CLOCK);
    const slots = slotsOf(DAY, DAY, CLOCK);
    const [h] = holdingsOf([holding(MEAT)], BIRD, counts, slots);
    expect(h.counted.map((c) => c?.refno ?? null)).toEqual([`PHY ${DAY} 13:42`, null]);
    expect(h.cuts).toEqual([us('2026-12-23 21:48'), us(`${DAY} 13:42`), us('2026-12-25 04:00')]);
  });

  it('a sheet saved without a shift gets it from its time', () => {
    expect(countsOf([count(`${DAY} 13:42`, DAY, null, MEAT, 1), count(`${DAY} 21:48`, DAY, null, MEAT, 1)], CLOCK).map((c) => c.shift)).toEqual([1, 2]);
  });

  it('a shift still running is open', () => {
    const { lines } = run({ from: DAY, papers: [], counts: start, now: `${DAY} 11:00` });
    expect(lines.map((l) => l.open)).toEqual([true, true]);
    expect(run({ from: DAY, papers: [], counts: [...start, count(`${DAY} 13:20`, DAY, 1, MEAT, 22.2)], now: `${DAY} 13:25` }).lines[0].open).toBe(false);
  });
});

describe('a sheet dated on another day than the one it was taken on', () => {
  // counted on the desktop on 26-12 at 9 AM, dated 24-12: it put the stock right on 26-12 at 9 AM
  const late = count('2026-12-26 09:00', DAY, 1, MEAT, 9.5);
  const real = [count(`${DAY} 21:48`, DAY, 2, MEAT, 20), count('2026-12-25 13:42', '2026-12-25', 1, MEAT, 15), count('2026-12-26 13:42', '2026-12-26', 1, MEAT, 8)];
  const papers: Paper[] = [{ at: `${DAY} 11:00`, txn: 'SALE', kg: -2 }, { at: '2026-12-25 11:00', txn: 'SALE', kg: -4 }, { at: '2026-12-25 18:00', txn: 'SALE', kg: -5 }, { at: '2026-12-26 10:00', txn: 'SALE', kg: -1 }];
  const all = { papers, counts: [...start, ...real.slice(0, 2), late, real[2]] };
  const r = run({ from: DAY, to: '2026-12-26', ...all });

  it('leaves its own date uncounted and every real count standing', () => {
    expect(r.lines.map((l) => l.counted)).toEqual([false, true, true, false, true, false]);
    expect(r.lines.map((l) => l.meat.billed)).toEqual(['2.000', '0.000', '4.000', '5.000', '1.000', '0.000']);
    expect(r.lines[0].endAt).toBe(`${DAY}T13:30:00+05:30`);
  });

  it('is a count of the shift it was taken in: the shorts are what the counts posted', () => {
    // posted: 24-12 20 - 20.2, 25-12 15 - 16, 26-12 9 AM 9.5 - 10, 26-12 1:42 PM 8 - 8.5
    expect(r.lines.map((l) => l.meat.short)).toEqual([null, '0.200', '1.000', null, '1.000', null]);
    expect(r.lines[5].meat.had).toBe('8.000');
  });

  it('with no other count that day it ends the shift it was taken in', () => {
    const { lines } = run({ from: '2026-12-26', papers, counts: [...start, ...real.slice(0, 2), late] });
    expect(lines[0]).toMatchObject({ counted: true, endAt: '2026-12-26T09:00:00+05:30', meat: { had: '10.000', counted: '9.500', short: '0.500', billed: '0.000' } });
    expect(lines[1].meat.billed).toBe('1.000');
  });

  it('is no base for a period that starts after its date', () => {
    expect(run({ from: '2026-12-25', to: '2026-12-26', ...all }).lines).toEqual(r.lines.slice(2));
    expect(run({ from: '2026-12-26', ...all }).lines).toEqual(r.lines.slice(4));
  });

  it('is named where it is missed and where it stands', () => {
    const note = [{ refno: 'PHY 2026-12-26 09:00', docDate: DAY, takenAt: '2026-12-26T09:00:00+05:30', date: '2026-12-26', shift: 1 }];
    expect([0, 1, 2, 3, 4, 5].map((i) => r.detail(i).otherDayCounts)).toEqual([note, note, [], [], note, []]);
    expect(r.detail(0)).toMatchObject({ counts: 0, countRefnos: [] });
    expect(r.detail(4)).toMatchObject({ counts: 2, countRefnos: ['PHY 2026-12-26 09:00', 'PHY 2026-12-26 13:42'] });
  });

  it('a sheet dated ahead of its time: the same', () => {
    const { lines } = run({ from: DAY, to: '2026-12-25', papers: [], counts: [...start, count(`${DAY} 13:42`, '2026-12-25', 2, MEAT, 20)] });
    expect(lines.map((l) => l.meat.counted)).toEqual(['20.000', null, null, null]);
  });

  it('never hides that day’s own count, whatever the clock says the shift is', () => {
    // before 8:45 PM a count is shift 1 by its time; the night count of the phone was already in at 7:55 PM
    const counts = countsOf([count('2026-12-26 19:55', '2026-12-26', 2, MEAT, 5), count('2026-12-26 20:00', DAY, 1, MEAT, 4)], CLOCK);
    expect(counts.map((c) => c.shift)).toEqual([2, 2]);
    expect(countsOf([count('2026-12-26 21:00', DAY, 1, MEAT, 4), count('2026-12-26 21:10', '2026-12-26', 1, MEAT, 5)], CLOCK).map((c) => c.shift)).toEqual([1, 1]);
  });

  it('after midnight, before the day cut-off, is still its own day', () => {
    const [c] = countsOf([count('2026-12-25 02:00', DAY, 2, MEAT, 1)], CLOCK);
    expect(c).toMatchObject({ day: DAY, shift: 2 });
  });
});

describe('papers that change later', () => {
  const night = count(`${DAY} 13:42`, DAY, 1, MEAT, 30, { savedAt: `${DAY} 13:42` });

  it('a cleaning that reached the server late corrects its own shift and is named', () => {
    const before = run({ from: DAY, papers: [], counts: [...start, night] });
    expect(before.lines[0].meat.short).toBe('-7.800');
    const after = run({ from: DAY, papers: cleaned(`${DAY} 12:00`, 6, 8, { saved: `${DAY} 15:00` }), counts: [...start, night, countBirds(`${DAY} 13:42`, DAY, 1, 136)] });
    expect(after.lines[0]).toMatchObject({ lateEntries: 1, meat: { short: '0.200' }, birds: { short: 0 } });
    expect(after.lines[1].meat.had).toBe('30.000');
    expect(after.detail(0).late).toEqual([{ refno: `cv${DAY} 12:00`, savedAt: `${DAY}T15:00:00+05:30` }]);
  });

  it('an amended bill stays in the shift of its first version', () => {
    const papers: Paper[] = [
      { at: `${DAY} 12:00`, txn: 'SALE', kg: -8, doc: 'b' },
      { at: `${DAY} 12:00`, txn: 'SALE', kg: 8, doc: 'b', saved: `${DAY} 15:00` },
      { at: `${DAY} 15:00`, first: `${DAY} 12:00`, txn: 'SALE', kg: -5, doc: 'b' },
    ];
    const { lines } = run({ from: DAY, papers, counts: [...start, count(`${DAY} 13:42`, DAY, 1, MEAT, 14.2)] });
    expect(lines.map((l) => [l.meat.billed, l.lateEntries])).toEqual([['5.000', 1], ['0.000', 0]]);
  });

  it('a cancelled bill nets to zero in its shift; a cancelled count is no count (its row does not come)', () => {
    const papers: Paper[] = [{ at: `${DAY} 12:00`, txn: 'SALE', kg: -8, doc: 'b' }, { at: `${DAY} 12:00`, txn: 'SALE', kg: 8, doc: 'b' }];
    const { lines } = run({ from: DAY, papers, counts: start });
    expect(lines[0]).toMatchObject({ counted: false, meat: { billed: '0.000', shouldBe: '22.200' } });
  });
});

describe('godowns, goods waiting, other movements', () => {
  const two = [holding(BIRD), holding(MEAT), holding(MEAT, 'shop')];

  it('two godowns: each one its own count, added up', () => {
    const { lines } = run({
      from: DAY,
      holdings: two,
      papers: [{ at: `${DAY} 13:45`, txn: 'SALE', kg: -1 }, { at: `${DAY} 13:45`, txn: 'SALE', kg: -2, godown: 'shop' }],
      counts: [...start, count('2026-12-23 21:50', '2026-12-23', 2, MEAT, 10, { godown: 'shop' }), count(`${DAY} 13:42`, DAY, 1, MEAT, 22), count(`${DAY} 13:50`, DAY, 1, MEAT, 7.5, { godown: 'shop' })],
    });
    expect(lines[0]).toMatchObject({ endAt: `${DAY}T13:50:00+05:30`, meat: { had: '32.200', billed: '2.000', shouldBe: '30.200', counted: '29.500', short: '0.700' } });
    expect(lines[1].meat).toMatchObject({ had: '29.500', billed: '1.000' });
  });

  it('a godown left out of the count: its should be stands, no short from it, and it is named', () => {
    const r = run({ from: DAY, holdings: two, papers: [], counts: [...start, count('2026-12-23 21:50', '2026-12-23', 2, MEAT, 10, { godown: 'shop' }), count(`${DAY} 13:42`, DAY, 1, MEAT, 22), countBirds(`${DAY} 13:42`, DAY, 1, 142)] });
    expect(r.lines[0]).toMatchObject({ partCounted: true, meat: { counted: '32.000', short: '0.200' } });
    expect(r.detail(0).notCounted).toEqual([{ itemId: MEAT, item: 'BROILER MEAT', godown: 'SHOP', kg: '10.000' }]);
  });

  it('moved between two godowns: in "other", nothing for the shop as a whole', () => {
    const move = (h: string): Paper[] => [
      { at: `${DAY} ${h}`, txn: 'TRANSFER_OUT', kg: -4, internal: true, doc: 't' },
      { at: `${DAY} ${h}`, txn: 'TRANSFER_IN', kg: 4, internal: true, doc: 't', godown: 'shop' },
    ];
    const r = run({ from: DAY, holdings: two, papers: move('12:00'), counts: start });
    expect(r.lines[0].meat).toMatchObject({ other: '0.000', shouldBe: '22.200' });
    expect(r.detail(0).meatOther).toEqual([]);
  });

  it('goods billed but still on the shelf are off both sides, birds too', () => {
    const { lines, detail } = run({
      from: DAY,
      papers: [{ at: `${DAY} 11:00`, txn: 'SALE', kg: -5 }, { at: `${DAY} 11:00`, item: BIRD, txn: 'SALE', kg: -4 * KGB }],
      // on the shelf: 22.200 kg and 142 birds, 5 kg and 4 birds of them sold and waiting
      counts: [
        ...start,
        count(`${DAY} 13:42`, DAY, 1, MEAT, 17.2, { shelfKg: D(22.2), undeliveredKg: D(5) }),
        count(`${DAY} 13:42`, DAY, 1, BIRD, 138 * KGB, { shelfKg: D(142 * KGB), undeliveredKg: D(4 * KGB), birds: 142 }),
      ],
    });
    expect(lines[0]).toMatchObject({ birds: { soldAlive: 4, counted: 138, short: 0 }, meat: { counted: '17.200', short: '0.000' } });
    expect(detail(0).undelivered).toEqual({ birdsKg: '8.264', meatKg: '5.000' });
  });

  it('any other movement is in should be and has its name: the line adds up', () => {
    const r = run({ from: DAY, papers: [{ at: `${DAY} 11:00`, txn: 'ADJUST_PLUS', kg: 1.2 }, { at: `${DAY} 11:00`, txn: 'TRANSFER_OUT', kg: -3 }], counts: start });
    expect(r.lines[0].meat).toMatchObject({ other: '-1.800', shouldBe: '20.400' });
    expect(r.detail(0).meatOther).toEqual([{ what: 'stock adjustment', birds: null, kg: '1.200' }, { what: 'sent to a branch', birds: null, kg: '-3.000' }]);
  });

  it('challan and weekly bill: the bill made from challans moves no stock, so the kg is there once', () => {
    const { lines } = run({ from: DAY, papers: [{ at: `${DAY} 11:00`, txn: 'DC_ISSUE', kg: -20 }, { at: `${DAY} 12:00`, txn: 'DC_RETURN', kg: 2 }], counts: start });
    expect(lines[0].meat).toMatchObject({ challan: '18.000', billed: '0.000', shouldBe: '4.200' });
  });

  it('a cut of 1 kg that takes 1.400 kg is billed with the kg of the meat', () => {
    expect(run({ from: DAY, papers: [{ at: `${DAY} 11:00`, txn: 'SALE', kg: -1.4 }], counts: start }).lines[0].meat.billed).toBe('1.400');
  });

  it('a day with nothing still has its two lines', () => {
    const { lines } = run({ from: DAY, papers: [], counts: [] });
    expect(lines).toHaveLength(2);
    expect(lines[0]).toMatchObject({ counted: false, birds: { had: 0, shouldBe: 0 }, meat: { shouldBe: '0.000' }, lateEntries: 0 });
  });

  it('never counted: had is every movement so far', () => {
    const { lines } = run({ from: DAY, papers: [{ at: '2026-11-02 10:00', item: BIRD, txn: 'PURCHASE', kg: 100 * KGB, birds: 100 }, { at: '2026-11-03 10:00', txn: 'OPENING', kg: 7 }] });
    expect(lines[0]).toMatchObject({ birds: { had: 100, bought: 0 }, meat: { had: '7.000' } });
  });
});

describe('numbers of birds', () => {
  const alive = (kg: number, doc: string): Paper => ({ at: `${DAY} 11:00`, item: BIRD, txn: 'SALE', kg: -kg, doc });

  it('sold alive: rounded per bill, and a bill is one bird at least', () => {
    expect(run({ from: DAY, papers: [alive(2.5, 'a'), alive(2.5, 'b'), alive(2.5, 'c'), alive(0.9, 'd')], counts: start }).lines[0].birds.soldAlive).toBe(4);
  });

  it('a paper over two godowns adds up to the paper', () => {
    const { lines } = run({
      from: DAY,
      holdings: [holding(BIRD), holding(BIRD, 'shed'), holding(MEAT)],
      papers: [{ at: `${DAY} 11:00`, item: BIRD, txn: 'REPACK_OUT', kg: -11, doc: 'c', birds: 9 }, { at: `${DAY} 11:00`, item: BIRD, godown: 'shed', txn: 'REPACK_OUT', kg: -7.6, doc: 'c' }],
      counts: start,
    });
    expect(lines[0].birds.cleaned).toBe(9);
  });

  it('kg a bird: the last receipt up to the day, else the first one after, else the item card', () => {
    const arrivals = [{ docDate: '2026-12-10', perCount: D(2) }, { docDate: '2026-12-20', perCount: D(2.2) }];
    const of = kgPerBird(arrivals, { minKg: D(1.8), maxKg: D(2.4) });
    expect(['2026-12-01', '2026-12-15', '2026-12-20'].map((d) => Number(of(d)))).toEqual([2, 2, 2.2]);
    expect(Number(kgPerBird([], { minKg: D(1.8), maxKg: D(2.4) })(DAY))).toBeCloseTo(2.1);
    expect(kgPerBird([], { minKg: null, maxKg: null })(DAY)).toBeNull();
  });
});

describe('which column', () => {
  it.each([
    ['PURCHASE', 'bought', 'other'], ['PURCHASE_RETURN', 'bought', 'other'], ['TRANSFER_OUT', 'sent', 'other'], ['SALE_RETURN', 'soldAlive', 'billed'],
    ['DC_ISSUE', 'soldAlive', 'challan'], ['REPACK_OUT', 'cleaned', 'other'], ['REPACK_IN', 'other', 'cleaned'], ['DAMAGE', 'dead', 'spoiled'], ['ADJUST_MINUS', 'other', 'other'],
  ])('%s', (txn, bird, meat) => {
    const m = { txn, internal: false, fromBird: true };
    expect([birdColumn(m), meatColumn(m)]).toEqual([bird, meat]);
  });
  it('meat made of another bird is not this bird’s cleaning', () => expect(meatColumn({ txn: 'REPACK_IN', internal: false, fromBird: false })).toBe('other'));
});
