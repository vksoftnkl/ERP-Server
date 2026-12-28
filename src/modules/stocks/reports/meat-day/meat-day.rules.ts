import { Prisma } from '@prisma/client';
import { countShiftAt } from '../../physical-stock-voucher/meat-sheet.service';
import type { TestDayRow } from '../../stock-conversion/stock-cleaning.service';
import type { ArrivalRow, BirdCountRow, CountRow, HoldingRow, MovementRow } from './meat-day.sql';
import type { BirdCells, MeatCells, MeatDayLine, MeatDayLineDetail, MeatDayOther, MeatDayPlace, MeatDayScale, MeatDayTest, MeatDayTotals } from './types/meat-day.types';

/**
 * How the lines are made (plan step 8, section 4). Pure.
 *
 * - A HOLDING is one item (lot) in one godown. It runs from count to count: had = the last counted, or the last "should be"
 *   when nobody counted. A line is the sum of its holdings, birds and meat apart.
 * - Should be, Counted and Short are all in the BOOKS' kg: a bill takes its goods off when it is made, so goods billed but
 *   still on the shelf are taken off the shelf figure too (svi_counted_qty = shelf − undelivered). Birds likewise.
 * - What a count posts is no movement: it is the Short.
 * - A second live item (BROILER CUTTING, meat shop step 8b) is a holding like any other. A Shop inward takes birds from the
 *   first item (toCutting) and gives them to the second (fromStore): in the shop's line the two cancel out.
 */
type Dec = Prisma.Decimal;
const D0 = new Prisma.Decimal(0);
const D = (v: Prisma.Decimal.Value): Dec => new Prisma.Decimal(v);
const MIN_US = 60_000_000;
const DAY_US = 1_440 * MIN_US;
const IST_US = 330 * MIN_US;
/** "Saved at" of a shift nobody counted: no paper is later. */
const NEVER_US = 9_000_000_000_000_000;

export const kg3 = (v: Dec): string => v.toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP).plus(0).toFixed(3);
const money = (v: Dec): string => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).plus(0).toFixed(2);
/** Half away from zero, never -0. */
const whole = (v: Dec): number => v.toDecimalPlaces(0, Prisma.Decimal.ROUND_HALF_UP).toNumber() || 0;
const sum = (list: readonly Dec[]): Dec => list.reduce((s, v) => s.plus(v), D0);
const add = (list: readonly number[]): number => list.reduce((s, v) => s + v, 0);

export const dayPlus = (iso: string, days: number): string => new Date(Date.parse(`${iso}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const daysOf = (from: string, to: string): number => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
export const istOf = (us: number): string => `${new Date(Math.floor(us / 1000) + 330 * 60_000).toISOString().slice(0, 19)}+05:30`;

const minutesOf = (clock: string): number => Number(clock.slice(0, 2)) * 60 + Number(clock.slice(3, 5));

export interface Clock {
  /** The day cut-off and the start of shift 2, 'HH:MM'. */
  dayStart: string;
  shift2Start: string;
}

/** The business day of a moment. */
export const businessDayOf = (us: number, clock: Pick<Clock, 'dayStart'>): string =>
  new Date(Math.floor((us + IST_US - minutesOf(clock.dayStart) * MIN_US) / 1000)).toISOString().slice(0, 10);

export interface Slot {
  date: string;
  shift: 1 | 2;
  /** The set times: used where nobody counted. */
  startUs: number;
  endUs: number;
}

/** Every shift from `from` to `to`, whether it has begun or not. */
export function slotsOf(from: string, to: string, clock: Clock): Slot[] {
  const start = minutesOf(clock.dayStart);
  const toShift2 = (((minutesOf(clock.shift2Start) - start) % 1_440) + 1_440) % 1_440;
  const out: Slot[] = [];
  for (let d = from; d <= to; d = dayPlus(d, 1)) {
    const at = Date.parse(`${d}T00:00:00Z`) * 1000 - IST_US + start * MIN_US;
    const change = at + toShift2 * MIN_US;
    out.push({ date: d, shift: 1, startUs: at, endUs: change }, { date: d, shift: 2, startUs: change, endUs: at + DAY_US });
  }
  return out;
}

export interface Count extends Omit<CountRow, 'atUs' | 'savedUs' | 'shift'> {
  atUs: number;
  savedUs: number;
  /** The business day and shift it counts in: where it was TAKEN. `docDate` is what the sheet says. */
  day: string;
  shift: 1 | 2;
}

export interface Holding extends HoldingRow {
  bird: boolean;
  /** The count it starts from; null = never counted before: every movement since the first one is read. */
  base: Count | null;
  /** The count that ended each shift, null = none. */
  counted: (Count | null)[];
  /** The start, then the end of each shift: never falling. */
  cuts: number[];
}

const keyOf = (r: { itemId: string; godownId: string; lotId: string }): string => `${r.itemId}|${r.godownId}|${r.lotId}`;

/**
 * The counts with the day and shift they count in. A sheet saved without a shift gets it from its time, as a new one would.
 *
 * A sheet dated on another day than the one it was taken on (a desktop count of 24-12 typed in on 26-12) put the stock right
 * at its TIME: it counts there, or its cut would run over every shift between and hide their counts. The shift on it belongs
 * to the other day, so its time says which one, in step with that day's own sheets.
 */
export function countsOf(rows: readonly CountRow[], clock: Clock): Count[] {
  const all = rows.map((r) => {
    const atUs = Number(r.atUs);
    const day = businessDayOf(atUs, clock);
    const byTime = countShiftAt(new Date(atUs / 1000), clock.dayStart, clock.shift2Start);
    return { ...r, atUs, savedUs: Number(r.savedUs), day, shift: day === r.docDate && (r.shift === 1 || r.shift === 2) ? r.shift : byTime };
  });
  const own = all.filter((c) => !otherDay(c));
  return all.map((c) => {
    if (!otherDay(c)) return c;
    const sheets = own.filter((o) => o.day === c.day);
    if (sheets.some((o) => o.shift === 2 && o.atUs <= c.atUs)) return { ...c, shift: 2 };
    return sheets.some((o) => o.shift === 1 && o.atUs >= c.atUs) ? { ...c, shift: 1 } : c;
  });
}

const otherDay = (c: { docDate: string; day: string }): boolean => c.docDate !== c.day;

/**
 * Where each shift ends, holding by holding: at its own last count of the shift. Not counted: at the last count of its
 * godown, else of the branch, else at the set time, so that a cleaning's birds and meat stay in one line. A count that is not
 * later than the count of the shift before it (a wrong shift on the sheet) ends nothing.
 */
export function holdingsOf(rows: readonly HoldingRow[], birdItemId: string | readonly string[], counts: readonly Count[], slots: readonly Slot[]): Holding[] {
  const birds = typeof birdItemId === 'string' ? [birdItemId] : birdItemId;
  const place = new Map(slots.map((s, i) => [`${s.date}|${s.shift}`, i]));
  const mine = new Map<string, Count[]>();
  for (const c of counts) mine.set(keyOf(c), [...(mine.get(keyOf(c)) ?? []), c]);
  const out = rows.map((row): Holding => {
    const list = mine.get(keyOf(row)) ?? [];
    const last = (a: Count | null, b: Count): Count => (a && a.atUs > b.atUs ? a : b);
    const base = list.filter((c) => c.day < slots[0].date).reduce(last, null as Count | null);
    const counted: (Count | null)[] = slots.map(() => null);
    for (const c of list) {
      const i = place.get(`${c.day}|${c.shift}`);
      if (i !== undefined) counted[i] = last(counted[i], c);
    }
    let prev = base?.atUs ?? 0;
    counted.forEach((c, i) => {
      if (c && c.atUs <= prev) counted[i] = null;
      else if (c) prev = c.atUs;
    });
    return { ...row, bird: birds.includes(row.itemId), base, counted, cuts: [] };
  });
  const lastAt = (list: readonly Holding[], i: number): number | null => list.reduce<number | null>((m, h) => (h.counted[i] ? Math.max(m ?? 0, h.counted[i]!.atUs) : m), null);
  const branch = slots.map((_, i) => lastAt(out, i));
  const godowns = new Map([...new Set(out.map((h) => h.godownId))].map((id) => [id, slots.map((_, i) => lastAt(out.filter((h) => h.godownId === id), i))]));
  for (const h of out) {
    h.cuts = [h.base?.atUs ?? 0];
    slots.forEach((s, i) => {
      const next = h.counted.find((c, j) => j > i && c)?.atUs ?? Infinity;
      const end = h.counted[i]?.atUs ?? Math.min(godowns.get(h.godownId)![i] ?? branch[i] ?? s.endUs, next);
      h.cuts.push(Math.max(end, h.cuts[i]));
    });
  }
  return out;
}

export const savedOf = (h: Holding): number[] => h.counted.map((c) => c?.savedUs ?? NEVER_US);

/** Kg a bird on a day: the last receipt up to it, else the first one after, else the middle of the item card's limits. */
export function kgPerBird(arrivals: readonly ArrivalRow[], limits: { minKg: Dec | null; maxKg: Dec | null }): (day: string) => Dec | null {
  const middle = limits.minKg && limits.maxKg ? limits.minKg.plus(limits.maxKg).dividedBy(2) : (limits.minKg ?? limits.maxKg);
  return (day) => {
    let found: ArrivalRow | null = null;
    for (const a of arrivals) {
      if (a.docDate > day) break;
      found = a;
    }
    const kg = (found ?? arrivals[0])?.perCount ?? middle;
    return kg && kg.greaterThan(0) ? kg : null;
  };
}

type BirdColumn = 'bought' | 'sent' | 'soldAlive' | 'toCutting' | 'fromStore' | 'toStore' | 'fromCutting' | 'cleaned' | 'dead' | 'other';
type MeatColumn = 'cleaned' | 'billed' | 'challan' | 'spoiled' | 'other';
type Kind = Pick<MovementRow, 'txn' | 'internal' | 'fromBird'>;

export function birdColumn(m: Kind): BirdColumn {
  if (m.internal) return 'other';
  switch (m.txn) {
    case 'PURCHASE':
    case 'PURCHASE_RETURN':
      return 'bought';
    case 'TRANSFER_OUT':
    case 'TRANSFER_IN':
      return 'sent';
    case 'SALE':
    case 'SALE_RETURN':
    case 'DC_ISSUE':
    case 'DC_RETURN':
      return 'soldAlive';
    case 'REPACK_OUT':
      return 'cleaned';
    case 'DAMAGE':
      return 'dead';
    default:
      return 'other';
  }
}

export function meatColumn(m: Kind): MeatColumn {
  switch (m.txn) {
    case 'REPACK_IN':
      return m.fromBird ? 'cleaned' : 'other';
    case 'SALE':
    case 'SALE_RETURN':
      return 'billed';
    case 'DC_ISSUE':
    case 'DC_RETURN':
      return 'challan';
    case 'DAMAGE':
      return 'spoiled';
    default:
      return 'other';
  }
}

/** What "other" is, for the words panel. */
export function otherName(m: Kind): string {
  if (m.internal) return 'moved between godowns';
  switch (m.txn) {
    case 'PURCHASE':
      return 'bought';
    case 'PURCHASE_RETURN':
      return 'returned to the supplier';
    case 'TRANSFER_OUT':
      return 'sent to a branch';
    case 'TRANSFER_IN':
      return 'came from a branch';
    case 'ADJUST_PLUS':
    case 'ADJUST_MINUS':
      return 'stock adjustment';
    case 'OPENING':
      return 'opening stock';
    case 'BUCKET_IN':
    case 'BUCKET_OUT':
      return 'moved to or from damaged stock';
    case 'EXPIRY_WRITEOFF':
      return 'expired, written off';
    case 'SAMPLE_ISSUE':
      return 'given as sample';
    case 'GIFT_ISSUE':
      return 'given as gift';
    case 'REPACK_IN':
    case 'REPACK_OUT':
      return 'repacked';
    default:
      return m.txn.toLowerCase().replace(/_/g, ' ');
  }
}

/** In this column a movement out is written without its minus. */
const OUTWARD: ReadonlySet<string> = new Set(['sent', 'soldAlive', 'toCutting', 'toStore', 'cleanedBirds', 'dead', 'billed', 'challan', 'spoiled']);

/**
 * The birds of each movement of the bird (signed as its kg), in the rows' order. The paper's own number where it has one, else
 * its kg / kg a bird of the day, rounded per paper: one bird that weighs 2.4 kg is one bird. Sold or sent, a paper is at least
 * one. A paper in several pieces (godowns, lots) is shared out by kg so that the pieces add up to the paper.
 */
export function birdsOf(rows: readonly MovementRow[], own: readonly BirdCountRow[], perBird: (day: string) => Dec | null, clock: Clock): number[] {
  const counts = new Map(own.map((o) => [o.doc, o]));
  const papers = new Map<string, number[]>();
  rows.forEach((r, i) => papers.set(r.doc ?? `#${i}`, [...(papers.get(r.doc ?? `#${i}`) ?? []), i]));
  const out: number[] = rows.map(() => 0);
  for (const [doc, places] of papers) {
    const total = sum(places.map((i) => rows[i].kg));
    const count = counts.get(doc);
    const kgOfCount = count?.kg ?? total.abs();
    const aBird = perBird(businessDayOf(Number(rows[places[0]].atUs), clock));
    const exact = count && !kgOfCount.isZero() ? total.times(count.birds).dividedBy(kgOfCount) : aBird ? total.dividedBy(aBird) : D0;
    let birds = whole(exact);
    const leaves = ['sent', 'soldAlive'].includes(birdColumn(rows[places[0]]));
    if (leaves && birds === 0 && !exact.isZero()) birds = exact.isNegative() ? -1 : 1;
    let kg = D0;
    let given = 0;
    for (const i of places) {
      kg = kg.plus(rows[i].kg);
      // an inward cancelled in a later shift: both its items get their own number back, not one by kg
      const each = count?.inward && count.kg && !count.kg.isZero() ? count.kg.dividedBy(count.birds) : aBird;
      const upTo = whole(total.isZero() ? (each ? kg.dividedBy(each) : D0) : kg.times(birds).dividedBy(total));
      out[i] = upTo - given || 0;
      given = upTo;
    }
  }
  return out;
}

interface Side {
  cells: Record<string, Dec>;
  birds: Record<string, number>;
  had: Dec;
  hadBirds: number;
  should: Dec;
  shouldBirds: number;
  counted: Dec | null;
  countedBirds: number;
  /** Rupees of the counted holdings. */
  short: Dec;
  cleanedKg: Dec;
}

interface Step {
  h: Holding;
  slot: number;
  had: Dec;
  hadBirds: number;
  should: Dec;
  shouldBirds: number;
  count: Count | null;
  /** The next shift's "had". */
  left: Dec;
  leftBirds: number;
}

export interface Built {
  /** Slot by slot; the caller drops the ones before the period. */
  lines: { line: MeatDayLine; birds: Side; meat: Side }[];
  steps: Step[];
  moves: (MovementRow & { birds: number; holding: Holding; column: BirdColumn | MeatColumn; paper?: BirdCountRow })[];
}

/** Kg a bird of a bird on a day. */
type PerBird = (day: string, itemId: string) => Dec | null;

/** The birds a count found, on the books' basis: customers' birds still on the shelf are taken off. */
function countedBirds(c: Count, perBird: PerBird): number {
  const last = perBird(c.day, c.itemId);
  if (c.birds === null) return last ? whole(c.kg.dividedBy(last)) : 0;
  if (c.undeliveredKg.isZero()) return c.birds;
  const aBird = c.birds > 0 && c.shelfKg.greaterThan(0) ? c.shelfKg.dividedBy(c.birds) : last;
  return aBird ? c.birds - whole(c.undeliveredKg.dividedBy(aBird)) : c.birds;
}

export function buildLines(input: {
  slots: readonly Slot[];
  holdings: readonly Holding[];
  movements: readonly MovementRow[];
  birdCounts: readonly BirdCountRow[];
  perBird: PerBird;
  /** The birds made from the first one; none = the shop has one live item, and the answer has no word of a second. */
  cutting?: readonly string[];
  clock: Clock;
  nowUs: number;
}): Built {
  const { slots, holdings, perBird, clock } = input;
  const cutting = input.cutting ?? [];
  const numbers = new Map<MovementRow, number>();
  const papers = new Map<MovementRow, BirdCountRow>();
  for (const itemId of new Set(holdings.filter((h) => h.bird).map((h) => h.itemId))) {
    const mine = input.movements.filter((m) => holdings[m.h - 1].itemId === itemId);
    const own = input.birdCounts.filter((c) => (c.itemId ?? itemId) === itemId);
    const byDoc = new Map(own.map((c) => [c.doc, c]));
    birdsOf(mine, own, (day) => perBird(day, itemId), clock).forEach((n, i) => numbers.set(mine[i], n));
    for (const m of mine) if (m.doc && byDoc.has(m.doc)) papers.set(m, byDoc.get(m.doc)!);
  }
  const columnOf = (m: MovementRow): BirdColumn => {
    const paper = m.txn.startsWith('REPACK') ? papers.get(m) : undefined;
    if (!paper?.inward) return birdColumn(m);
    if (!cutting.length) return 'other';
    if (paper.outward) return m.txn === 'REPACK_OUT' ? 'toStore' : 'fromCutting';
    return m.txn === 'REPACK_OUT' ? 'toCutting' : 'fromStore';
  };
  const moves: Built['moves'] = input.movements.map((m) => {
    const holding = holdings[m.h - 1];
    return { ...m, holding, birds: numbers.get(m) ?? 0, column: holding.bird ? columnOf(m) : meatColumn(m), paper: papers.get(m) };
  });
  const byPlace = new Map<string, Built['moves']>();
  for (const m of moves) byPlace.set(`${m.h}|${m.n}`, [...(byPlace.get(`${m.h}|${m.n}`) ?? []), m]);

  const steps: Step[] = [];
  holdings.forEach((h, k) => {
    let left = h.base?.kg ?? D0;
    let leftBirds = h.base && h.bird ? countedBirds(h.base, perBird) : 0;
    slots.forEach((_, i) => {
      const here = byPlace.get(`${k + 1}|${i + 1}`) ?? [];
      const step = { h, slot: i, had: left, hadBirds: leftBirds, should: left.plus(sum(here.map((m) => m.kg))), shouldBirds: leftBirds + add(here.map((m) => m.birds)) };
      const count = h.counted[i];
      left = count?.kg ?? step.should;
      leftBirds = count && h.bird ? countedBirds(count, perBird) : step.shouldBirds;
      steps.push({ ...step, count, left, leftBirds });
    });
  });

  const lines = slots.map((slot, i) => {
    const here = steps.filter((s) => s.slot === i);
    const moved = moves.filter((m) => m.n === i + 1);
    const birds = sideOf(here.filter((s) => s.h.bird), moved.filter((m) => m.holding.bird));
    const meat = sideOf(here.filter((s) => !s.h.bird), moved.filter((m) => !m.holding.bird));
    const counts = here.flatMap((s) => (s.count ? [s.count] : []));
    const before = here.flatMap((s) => (i > 0 ? (s.h.counted[i - 1] ?? []) : (s.h.base ?? [])));
    const latest = (list: readonly Count[]): number => Math.max(...list.map((c) => c.atUs));
    const line: MeatDayLine = {
      date: slot.date,
      shift: slot.shift,
      startAt: istOf(before.length && i > 0 ? latest(before) : slot.startUs),
      endAt: istOf(counts.length ? latest(counts) : slot.endUs),
      startsAtCount: before.length > 0 && i > 0,
      open: !counts.length && slot.endUs > input.nowUs,
      counted: counts.length > 0,
      partCounted: counts.length > 0 && here.some((s) => !s.count && !s.should.isZero()),
      birds: birdCells(birds, cutting.length > 0),
      meat: meatCells(meat),
      shortValue: counts.length ? money(birds.short.plus(meat.short)) : null,
      lateEntries: new Set(moved.flatMap((m) => m.late ?? [])).size,
    };
    return { line, birds, meat };
  });
  return { lines, steps, moves };
}

function sideOf(steps: readonly Step[], moves: Built['moves']): Side {
  const cells: Record<string, Dec> = {};
  const birds: Record<string, number> = {};
  for (const m of moves) {
    const out = OUTWARD.has(m.holding.bird && m.column === 'cleaned' ? 'cleanedBirds' : m.column);
    cells[m.column] = (cells[m.column] ?? D0).plus(out ? m.kg.negated() : m.kg);
    birds[m.column] = (birds[m.column] ?? 0) + (out ? -m.birds : m.birds);
  }
  const counted = steps.filter((s) => s.count);
  return {
    cells,
    birds,
    had: sum(steps.map((s) => s.had)),
    hadBirds: add(steps.map((s) => s.hadBirds)),
    should: sum(steps.map((s) => s.should)),
    shouldBirds: add(steps.map((s) => s.shouldBirds)),
    counted: counted.length ? sum(steps.map((s) => s.left)) : null,
    countedBirds: add(steps.map((s) => s.leftBirds)),
    short: sum(counted.map((s) => s.should.minus(s.left).times(s.count!.rate))),
    cleanedKg: cells.cleaned ?? D0,
  };
}

function birdCells(s: Side, cutting: boolean): BirdCells {
  const n = (c: BirdColumn): number => s.birds[c] || 0;
  return {
    had: s.hadBirds,
    bought: n('bought'),
    sent: n('sent'),
    soldAlive: n('soldAlive'),
    ...(cutting ? { toCutting: n('toCutting') - n('fromCutting') } : {}),
    cleaned: n('cleaned'),
    dead: n('dead'),
    // between a count of the store and one of the cutting area an inward can fall into two shifts: then the two do not cancel here
    other: n('other') + n('fromStore') - n('toCutting') + n('fromCutting') - n('toStore'),
    shouldBe: s.shouldBirds,
    counted: s.counted ? s.countedBirds : null,
    short: s.counted ? s.shouldBirds - s.countedBirds : null,
    shouldBeKg: kg3(s.should),
    countedKg: s.counted ? kg3(s.counted) : null,
    shortKg: s.counted ? kg3(s.should.minus(s.counted)) : null,
    shortValue: s.counted ? money(s.short) : null,
  };
}

function meatCells(s: Side): MeatCells {
  const c = (name: MeatColumn): Dec => s.cells[name] ?? D0;
  const short = s.counted ? s.should.minus(s.counted) : null;
  const from = s.had.plus(c('cleaned'));
  return {
    had: kg3(s.had),
    cleaned: kg3(c('cleaned')),
    billed: kg3(c('billed')),
    challan: kg3(c('challan')),
    spoiled: kg3(c('spoiled')),
    other: kg3(c('other')),
    shouldBe: kg3(s.should),
    counted: s.counted ? kg3(s.counted) : null,
    short: short ? kg3(short) : null,
    shortPct: short && from.greaterThan(0) ? short.times(100).dividedBy(from).toDecimalPlaces(1, Prisma.Decimal.ROUND_HALF_UP).plus(0).toFixed(1) : null,
    shortValue: short ? money(s.short) : null,
  };
}

const yieldOf = (meatKg: Dec, birdKg: Dec): string | null => (birdKg.greaterThan(0) ? meatKg.times(100).dividedBy(birdKg).toFixed(1) : null);

/** The period added up. An excess takes away from the short. */
export function totalsOf(lines: Built['lines']): MeatDayTotals {
  const n = (c: 'bought' | 'sent' | 'soldAlive' | 'toCutting' | 'cleaned' | 'dead' | 'other'): number => add(lines.map((l) => l.line.birds[c] ?? 0));
  const kg = (c: MeatColumn): string => kg3(sum(lines.map((l) => l.meat.cells[c] ?? D0)));
  const birds = lines.filter((l) => l.birds.counted);
  const meat = lines.filter((l) => l.meat.counted);
  const counted = lines.filter((l) => l.line.counted);
  const short = (list: Built['lines'], side: 'birds' | 'meat'): string | null => (list.length ? kg3(sum(list.map((l) => l[side].should.minus(l[side].counted!)))) : null);
  return {
    days: new Set(lines.map((l) => l.line.date)).size,
    shifts: lines.length,
    shiftsCounted: counted.length,
    birds: {
      bought: n('bought'),
      sent: n('sent'),
      soldAlive: n('soldAlive'),
      ...(lines.some((l) => l.line.birds.toCutting !== undefined) ? { toCutting: n('toCutting') } : {}),
      cleaned: n('cleaned'),
      dead: n('dead'),
      other: n('other'),
      short: birds.length ? add(birds.map((l) => l.line.birds.short!)) : null,
      shortKg: short(birds, 'birds'),
    },
    meat: { cleaned: kg('cleaned'), billed: kg('billed'), challan: kg('challan'), spoiled: kg('spoiled'), other: kg('other'), short: short(meat, 'meat') },
    shortValue: counted.length ? money(sum(counted.map((l) => l.birds.short.plus(l.meat.short)))) : null,
    yieldKgPer100: yieldOf(sum(lines.map((l) => l.meat.cleanedKg)), sum(lines.map((l) => l.birds.cleanedKg))),
    lateEntries: add(lines.map((l) => l.line.lateEntries)),
  };
}

const OTHERS: ReadonlySet<string> = new Set(['other', 'toCutting', 'fromStore', 'toStore', 'fromCutting']);

/** The birds of a line, store and cutting apart: the first of `birds` is the store's. */
function placesOf(built: Built, slot: number, birds: readonly string[], names: ReadonlyMap<string, string>): MeatDayPlace[] {
  return birds.map((itemId, i) => {
    const s = sideOf(
      built.steps.filter((x) => x.slot === slot && x.h.itemId === itemId),
      built.moves.filter((m) => m.n === slot + 1 && m.holding.itemId === itemId),
    );
    const n = (c: BirdColumn): number => s.birds[c] || 0;
    return {
      itemId,
      item: names.get(itemId) ?? '',
      place: i === 0 ? 'STORE' : 'CUTTING',
      had: s.hadBirds,
      bought: n('bought'),
      sent: n('sent'),
      soldAlive: n('soldAlive'),
      toCutting: n('toCutting'),
      fromStore: n('fromStore'),
      back: n('fromCutting') - n('toStore'),
      cleaned: n('cleaned'),
      dead: n('dead'),
      other: n('other'),
      shouldBe: s.shouldBirds,
      counted: s.counted ? s.countedBirds : null,
      short: s.counted ? s.shouldBirds - s.countedBirds : null,
      shouldBeKg: kg3(s.should),
      countedKg: s.counted ? kg3(s.counted) : null,
      shortKg: s.counted ? kg3(s.should.minus(s.counted)) : null,
    };
  });
}

/** The Shop inwards of a line on the scale, against the birds' average on arrival; `back` = its outwards. null = nothing moved. */
function scaleOf(moves: Built['moves']): MeatDayScale | null {
  const out = moves.filter((m) => m.column === 'toCutting');
  const back = moves.filter((m) => m.column === 'toStore');
  return out.length || back.length ? { ...weighed(out), ...(back.length ? { back: weighed(back) } : {}) } : null;
}

function weighed(out: Built['moves']): Omit<MeatDayScale, 'back'> {
  const kg = sum(out.map((m) => m.kg.negated()));
  const averages = out.map((m) => (m.paper?.averageKg && m.paper.kg && !m.paper.kg.isZero() ? m.paper.averageKg.times(m.kg.negated()).dividedBy(m.paper.kg) : null));
  const average = averages.every((a): a is Dec => a !== null) ? sum(averages) : null;
  return { birds: -add(out.map((m) => m.birds)) || 0, kg: kg3(kg), averageKg: average ? kg3(average) : null, diffKg: average ? kg3(kg.minus(average)) : null };
}

/** The tests of the bird and its cutting item, one day or many, added by kg. null = none. */
export function testOf(rows: readonly TestDayRow[]): MeatDayTest | null {
  if (!rows.length) return null;
  const [live, meat, othersLive, othersMeat] = (['liveKg', 'meatKg', 'othersLiveKg', 'othersMeatKg'] as const).map((k) => sum(rows.map((r) => r[k])));
  const pct = yieldOf(meat, live);
  const othersPct = yieldOf(othersMeat, othersLive);
  return {
    date: rows[0].date,
    tests: add(rows.map((r) => r.tests)),
    birds: add(rows.map((r) => r.birds)),
    liveKg: kg3(live),
    meatKg: kg3(meat),
    pct,
    othersPct,
    // of the two figures shown, so that the three always agree
    diffPct: pct && othersPct ? D(othersPct).minus(pct).plus(0).toFixed(1) : null,
  };
}

/** One line with its hotels, its counts and what "other" is. `movements` were read paper by paper for this slot. */
export function detailOf(built: Built, slot: number, input: { slots: readonly Slot[]; counts: readonly Count[]; parties: ReadonlyMap<string, string>; names: ReadonlyMap<string, string>; birds?: readonly string[] }): MeatDayLineDetail {
  const { line, birds, meat } = built.lines[slot];
  const moves = built.moves.filter((m) => m.n === slot + 1);
  const steps = built.steps.filter((s) => s.slot === slot);
  const { date, shift } = input.slots[slot];
  const papers = new Map(input.counts.filter((c) => c.day === date && c.shift === shift).map((c) => [c.refno, c]));

  const hotels = new Map<string, Dec>();
  for (const m of moves.filter((x) => !x.holding.bird && x.column === 'challan')) {
    const party = (m.partyId && input.parties.get(m.partyId)) || 'No name';
    hotels.set(party, (hotels.get(party) ?? D0).minus(m.kg));
  }
  const others = (bird: boolean): MeatDayOther[] => {
    const by = new Map<string, { kg: Dec; birds: number }>();
    for (const m of moves.filter((x) => x.holding.bird === bird && OTHERS.has(x.column))) {
      const name = m.column === 'other' ? otherName(m) : 'moved between the store and cutting';
      const was = by.get(name) ?? { kg: D0, birds: 0 };
      by.set(name, { kg: was.kg.plus(m.kg), birds: was.birds + m.birds });
    }
    return [...by].filter(([, v]) => !v.kg.isZero()).map(([what, v]) => ({ what, birds: bird ? v.birds : null, kg: kg3(v.kg) }));
  };
  const waiting = (bird: boolean): string => kg3(sum(steps.filter((s) => s.h.bird === bird && s.count).map((s) => s.count!.undeliveredKg)));
  const late = new Map<string, { refno: string; savedAt: string }>();
  for (const m of moves) {
    if (m.doc && m.late?.length) late.set(m.doc, { refno: m.refno ?? '', savedAt: istOf(Number(m.postedUs)) });
  }
  const strangers = new Map(input.counts.filter((c) => otherDay(c) && (c.docDate === date || papers.has(c.refno))).map((c) => [c.refno, c]));
  return {
    ...line,
    challans: [...hotels].filter(([, v]) => !v.isZero()).sort(([a], [b]) => a.localeCompare(b)).map(([party, v]) => ({ party, kg: kg3(v) })),
    countedBy: [...new Set([...papers.values()].map((c) => c.by).filter((n): n is string => !!n))],
    countRefnos: [...papers.keys()],
    counts: papers.size,
    yieldKgPer100: yieldOf(meat.cleanedKg, birds.cleanedKg),
    birdsOther: others(true),
    meatOther: others(false),
    undelivered: { birdsKg: waiting(true), meatKg: waiting(false) },
    notCounted: line.counted
      ? steps
          .filter((s) => !s.count && !s.should.isZero())
          .map((s) => ({ itemId: s.h.itemId, item: input.names.get(s.h.itemId) ?? '', godown: s.h.godown, kg: kg3(s.should) }))
      : [],
    late: [...late.values()],
    ...((input.birds?.length ?? 0) > 1 ? { places: placesOf(built, slot, input.birds!, input.names), scale: scaleOf(moves) } : {}),
    otherDayCounts: [...strangers.values()].map((c) => ({ refno: c.refno, docDate: c.docDate, takenAt: istOf(c.atUs), date: c.day, shift: c.shift })),
  };
}
