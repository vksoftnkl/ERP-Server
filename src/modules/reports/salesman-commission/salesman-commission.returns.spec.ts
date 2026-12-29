import { Prisma } from '@prisma/client';
import {
  type CalcSource,
  calculate,
  type KeptItem,
  type KeptRow,
  type SchemeSource,
  type SourceDoc,
  type SourceLine,
} from './salesman-commission.engine';

/**
 * Returns of one paid bill, made at random (with a fixed seed) and spread over the months in every way, each month approved.
 * Whatever the order: once everything is back, exactly what was paid is taken back; and at any moment it is what the same
 * papers would take back in one month. Rounding of the single papers aside.
 */
type Dec = Prisma.Decimal;
const D = (v: Prisma.Decimal.Value): Dec => new Prisma.Decimal(v);
const ZERO = D(0);

/** mulberry32 */
function random(seed: number) {
  let a = seed;
  const next = (): number => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const int = (from: number, to: number): number => from + Math.floor(next() * (to - from + 1));
  return { int, may: (share: number) => next() < share, of: <T>(x: readonly T[]) => x[int(0, x.length - 1)] };
} // prettier-ignore
type Random = ReturnType<typeof random>;

interface BillLine {
  id: string;
  item: string;
  unit: 'PCS' | 'BOX';
  qty: number;
  amount: Dec;
  cost: Dec;
  isFree: boolean;
  isService: boolean;
}
/** Goods that came back: of bill line n, so many pieces of it (or of pieces where a BOX is another size). */
interface Pick {
  line: number;
  qty: number;
  isLost: boolean;
}
interface Paper {
  id: string;
  /** The month of each version; null = cancelled then. */
  versions: { month: number; picks: Pick[] | null; isSame?: boolean }[];
}

const BRAND: Record<string, string> = { SOAP: 'X', OIL: 'X', PEN: 'Y', ZINC: 'Y' };
const row = (targetId: string, r: Partial<SchemeSource['rows'][number]>) => ({
  groupId: null,
  targetId,
  targetName: targetId,
  unitId: null,
  unitName: null,
  unitFactor: null,
  from: ZERO,
  to: null,
  targetType: 'PROFIT' as const,
  commType: 'PERCENT' as const,
  commission: D(10),
  ...r,
});
const scheme = (s: Partial<SchemeSource>): SchemeSource => ({
  schemeId: 'S',
  name: 'S',
  isActive: true,
  from: '2026-01-01',
  to: '2027-12-31',
  createdOn: '2026-01-01',
  basedOn: 'BRAND',
  empIds: ['ARUN', 'BALA', 'DEVI'],
  groups: [],
  rows: [],
  ...s,
});
const PROFIT = [scheme({ rows: [row('X', {}), row('Y', { commission: D(25) })] })];
const PIECES = (box: number) => [
  scheme({
    basedOn: 'ITEM',
    rows: Object.keys(BRAND).map((id) =>
      row(id, { targetType: 'QTY', commType: 'AMOUNT', unitId: 'BOX', unitName: 'BOX', unitFactor: D(box), commission: D(5) }),
    ),
  }),
]; // prettier-ignore

class Shop {
  readonly store: KeptRow[] = [];
  private months = 0;
  constructor(
    private readonly salesmen: string[],
    private readonly schemes: SchemeSource[],
    private readonly carries: boolean,
  ) {}

  /** What the reader finds: the last row of each paper, salesman and rule. */
  private taken(): { docId: string; items: KeptItem[] }[] {
    const last = new Map<string, KeptRow>();
    for (const k of this.store) {
      if (k.docId === 'B') continue;
      last.set([k.docId, k.empId, k.schemeId, k.ruleKind, k.targetId, k.unitName].join('|'), k);
    }
    return this.store
      .filter((k) => [...last.values()].includes(k))
      .map(({ docId, items }) => ({ docId, items }));
  }

  approve(docs: SourceDoc[], billLines: SourceLine[]): void {
    const own = new Set(
      docs.filter((d) => ['CHANGE', 'CANCEL'].includes(d.kind)).map((d) => d.docId),
    );
    if (docs.some((d) => d.billId)) own.add('B');
    const source: CalcSource = {
      docs,
      schemes: this.schemes,
      employees: new Map(
        this.salesmen.map((empId) => [
          empId,
          { empId, name: empId, branchId: 'B1', hasCommission: false, commType: null, commValue: null },
        ]),
      ),
      items: new Map(
        Object.entries(BRAND).map(([id, brandId]) => [
          id,
          { name: id, brandId, sectionId: null, groupId: null },
        ]),
      ),
      kept: this.store.filter((k) => own.has(k.docId)),
      paidRates: [],
      returnedBills: new Map([
        [
          'B',
          {
            billId: 'B',
            salesmen: this.salesmen,
            date: '2026-01-05',
            lines: billLines,
            returned: new Map(),
            taken: this.taken(),
            keptCardQty: new Map(),
          },
        ],
      ]),
      broughtFwd: new Map(this.carries ? [[this.salesmen[0], D(-1)]] : []),
    }; // prettier-ignore
    const r = calculate(source);
    const monthId = `M${String(++this.months)}`;
    const [bills, returns]: KeptRow[][] = [[], []];
    for (const e of r.salesmen) {
      for (const x of e.rules) {
        for (const d of x.docs) {
          (d.docType === 'BILL' ? bills : returns).push({
            ...x, ...d, items: JSON.parse(JSON.stringify(d.items ?? [])) as KeptItem[], monthId, paidOn: monthId,
          }); // prettier-ignore
        }
      }
    }
    this.store.push(...bills, ...returns);
  }

  sum(key: 'profit' | 'qty' | 'commission' | 'amount', of: (docId: string) => boolean): Dec {
    return this.store.filter((k) => of(k.docId)).reduce((s, k) => s.plus(k[key]), ZERO);
  }
}

interface World {
  salesmen: string[];
  isPieces: boolean;
  carries: boolean;
  bill: BillLine[];
  /** The bill saved again at the stock cost of a later day, before anything came back. */
  costs: Dec[] | null;
  /** Everything comes back in the end. */
  isAll: boolean;
  /** A BOX is 12 PCS after the approval, and everything comes back in pieces: more of them than were sold. */
  boxNow: number;
  papers: Paper[];
}

function makeWorld(r: Random): World {
  const isPieces = r.may(0.3);
  const bill: BillLine[] = Array.from({ length: r.int(1, 4) }, (_, n) => {
    const isFree = r.may(0.25);
    const isService = !isPieces && r.may(0.1);
    const qty = r.int(1, 12);
    const amount = isFree ? ZERO : D(r.int(10, 3000));
    const cost =
      isService || r.may(0.25) ? ZERO : isFree ? D(r.int(1, 200)) : amount.times(r.int(20, 170)).dividedBy(100);
    const unit = isPieces && r.may(0.5) ? 'BOX' : 'PCS';
    return { id: `L${n}`, item: r.of(Object.keys(BRAND)), unit, qty, amount, cost, isFree, isService };
  }); // prettier-ignore
  // A service stays one on every line of the bill.
  for (const l of bill) l.isService = bill.some((x) => x.item === l.item && x.isService);
  const boxNow = isPieces && r.may(0.6) ? 12 : 10;
  const pieces = bill.map((l) => (l.unit === 'BOX' ? l.qty * boxNow : l.qty));
  const costs =
    !isPieces && r.may(0.35)
      ? bill.map((l) => (l.isService ? ZERO : D(r.int(0, 5) ? r.int(1, 1500) : 0)))
      : null;

  // The end first: how the pieces of each line are spread over the papers.
  const isAll = r.may(0.6);
  const count = r.int(1, 4);
  const last: Pick[][] = Array.from({ length: count }, () => []);
  pieces.forEach((all, line) => {
    let left = isAll ? all : r.int(0, all);
    while (left > 0) {
      const qty = r.int(1, left);
      last[r.int(0, count - 1)].push({ line, qty, isLost: r.may(0.1) });
      left -= qty;
    }
  });
  const some = (picks: Pick[]): Pick[] => {
    const now = picks.flatMap((p) => (r.may(0.6) ? [{ ...p, qty: r.int(1, p.qty) }] : []));
    return now.length ? now : [{ line: 0, qty: 1, isLost: false }];
  };
  const papers = last.flatMap((picks, n): Paper[] => {
    if (picks.length === 0) return [];
    const versions: Paper['versions'] = [];
    let month = r.int(1, 4);
    if (r.may(0.4)) {
      // It was another one before, or the same and only saved again.
      versions.push({ month, picks: r.may(0.3) ? picks : some(picks) });
      if (r.may(0.3)) versions.push({ month: ++month, picks: some(picks) });
      month++;
    }
    const before = versions.at(-1)?.picks;
    versions.push({ month, picks, isSame: before === picks });
    return [{ id: `R${n}`, versions }];
  });
  if (r.may(0.3)) {
    const month = r.int(1, 3);
    const picks = some(bill.map((_, line) => ({ line, qty: pieces[line], isLost: false })));
    papers.push({ id: 'GONE', versions: [{ month, picks }, { month: r.int(month + 1, 5), picks: null }] });
  } // prettier-ignore
  const salesmen = ['ARUN', 'BALA', 'DEVI'].slice(0, r.int(1, 3));
  return { salesmen, isPieces, carries: r.may(0.3), bill, costs, isAll, boxNow, papers };
}

const lineOf = (l: BillLine, cost: Dec, box: number): SourceLine => ({
  lineId: l.id,
  itemId: l.item,
  unitId: l.unit,
  factor: D(l.unit === 'BOX' ? box : 1),
  qty: D(l.qty),
  amount: l.amount,
  cost,
  isFree: l.isFree,
  isService: l.isService,
});
const doc = (d: Partial<SourceDoc>): SourceDoc => ({
  docType: 'RETURN',
  docId: 'B',
  accYear: '2026-2027',
  refno: 'B',
  date: '2026-01-05',
  branchId: 'B1',
  revision: 1,
  kind: 'RETURN',
  live: true,
  salesmen: [],
  ruleDate: '2026-01-05',
  billId: null,
  lines: [],
  ...d,
});

/** Approves the bill and then its returns: in their months, or all as they are at the end in one month. */
function play(w: World, spread: boolean, order: (id: string) => number = () => 0): Shop {
  const { salesmen, bill } = w;
  const shop = new Shop(salesmen, w.isPieces ? PIECES(10) : PROFIT, w.carries);
  const first = bill.map((l) => lineOf(l, l.cost, 10));
  const now = bill.map((l, n) => lineOf(l, w.costs?.[n] ?? l.cost, w.boxNow));
  const linesOf = (picks: Pick[]): SourceLine[] =>
    picks.map((p, n) => {
      const l = bill[p.line];
      const of = now[p.line];
      const all = l.unit === 'BOX' ? l.qty * w.boxNow : l.qty;
      const part = (v: Dec) => v.times(p.qty).dividedBy(all);
      return {
        ...of,
        lineId: `${String(n)}`,
        unitId: 'PCS',
        factor: D(1),
        qty: D(p.qty),
        amount: part(of.amount),
        cost: p.isLost ? ZERO : part(of.cost),
        soldWithCost: !of.cost.isZero(),
      };
    });
  const paper = (p: Paper, n: number): SourceDoc => {
    const { picks, isSame } = p.versions[n];
    return doc({
      docId: p.id,
      refno: p.id,
      date: `2026-02-${String(10 + order(p.id))}`,
      billId: 'B',
      salesmen,
      live: picks !== null,
      kind: picks === null ? 'CANCEL' : n > 0 ? 'CHANGE' : 'RETURN',
      revision: n + 1,
      sameLines: isSame,
      lines: linesOf(picks ?? []),
    });
  };
  const early = spread ? w.papers.filter((p) => p.versions[0].month === 0) : [];
  const sold = doc({ docType: 'BILL', kind: 'SALE', salesmen, lines: first });
  shop.approve([sold, ...early.map((p) => paper(p, 0))], first);
  if (w.costs) {
    const changed = doc({ docType: 'BILL', kind: 'CHANGE', revision: 2, salesmen, lines: now });
    shop.approve([changed], []);
  }
  if (!spread) {
    const live = w.papers.filter((p) => p.versions.at(-1)?.picks);
    const docs = live.map((p) => ({ ...paper(p, p.versions.length - 1), kind: 'RETURN' as const }));
    if (docs.length) shop.approve(docs, now);
    return shop;
  }
  for (let month = 1; month <= 7; month++) {
    const docs = w.papers.flatMap((p) =>
      p.versions.flatMap((v, n) => (v.month === month ? [paper(p, n)] : [])),
    );
    if (docs.length) shop.approve(docs, now);
  }
  return shop;
}

/**
 * Goods sold at a loss came back but not into the stock. Their cost is lost, so the minus the salesman had for them stays: then
 * not everything is back.
 */
function hasLostLoss(w: World): boolean {
  const paid = new Map<string, Dec>();
  for (const l of w.bill) {
    const isBare = !l.isService && !l.amount.isZero() && l.cost.isZero();
    if (!isBare) paid.set(l.item, (paid.get(l.item) ?? ZERO).plus(l.amount).minus(l.cost));
  }
  const picks = w.papers.flatMap((p) => p.versions.at(-1)?.picks ?? []);
  return picks.some((p) => p.isLost && paid.get(w.bill[p.line].item)?.lt(0));
}

describe('returns of a paid bill over the months', () => {
  const isReturn = (id: string) => id !== 'B';
  const isAny = () => true;
  const near = (a: Dec, b: Dec, by: number) => a.minus(b).abs().lte(by);

  it('goods and then a free one with a cost, in two months', () => {
    const l = { item: 'SOAP', unit: 'PCS' as const, isService: false };
    const bill = [
      { ...l, id: 'L0', qty: 10, amount: D(1000), cost: D(600), isFree: false },
      { ...l, id: 'L1', qty: 1, amount: ZERO, cost: D(60), isFree: true },
    ];
    const back = (id: string, month: number, line: number, qty: number): Paper => ({
      id,
      versions: [{ month, picks: [{ line, qty, isLost: false }] }],
    });
    const base = { salesmen: ['ARUN'], isPieces: false, carries: false, bill, costs: null };
    const w = { ...base, isAll: true, boxNow: 10 };
    const rupees = (papers: Paper[]) =>
      play({ ...w, papers }, true).store.map((k) => k.commission.toFixed(2));
    expect(rupees([back('R1', 1, 0, 10), back('R2', 2, 1, 1)])).toEqual([
      '34.00',
      '-34.00',
      '0.00',
    ]);
    expect(rupees([back('R1', 1, 1, 1), back('R2', 2, 0, 10)])).toEqual([
      '34.00',
      '0.00',
      '-34.00',
    ]);
  });

  it('everything back is exactly what was paid, and the order never matters', () => {
    const wrong: string[] = [];
    let papers = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      const r = random(seed);
      const w = makeWorld(r);
      const turn = r.int(1, 5);
      const apart = play(w, true, (id) => (id.charCodeAt(1) * turn) % 7);
      const together = play(w, false);
      papers += w.papers.length;
      const isLoss = hasLostLoss(w);
      const rows = apart.store.length + together.store.length;
      const say = (what: string, a: Dec, b: Dec) =>
        wrong.push(`seed ${seed} ${what}: ${a.toString()}, not ${b.toString()}`);
      for (const key of w.isPieces ? (['qty', 'amount'] as const) : (['profit', 'amount'] as const)) {
        const [a, b] = [apart.sum(key, isReturn), together.sum(key, isReturn)];
        if (!near(a, b, 0.0002 * rows)) say(`${key}, spread`, a, b);
        const left = apart.sum(key, isAny);
        const isDone = isLoss && key === 'profit' ? left.lte(0.0002 * rows) : near(left, ZERO, 0.0002 * rows);
        if (w.isAll && !isDone) say(`${key} left`, left, ZERO);
      }
      const money = apart.sum('commission', isAny);
      if (w.isAll && !isLoss && !near(money, ZERO, 0.02 * rows)) say('rupees left', money, ZERO);
    } // prettier-ignore
    expect(papers).toBeGreaterThan(5000);
    expect({ wrong: wrong.length, first: wrong.slice(0, 8) }).toEqual({ wrong: 0, first: [] });
  });

  it('a return in the month of the bill itself: put right with the next one of that item', () => {
    const wrong: string[] = [];
    let seen = 0;
    for (let seed = 1; seed <= 3000; seed++) {
      const w = { ...makeWorld(random(seed)), costs: null, boxNow: 10 };
      if (w.isPieces || !w.isAll) continue;
      const first = Math.min(...w.papers.map((p) => p.versions[0].month));
      for (const p of w.papers) for (const v of p.versions) v.month -= first;
      // A paper that was only saved again is not looked at; goods that were lost have no cost to go by.
      const later = w.papers.filter(({ versions: v }) => v.at(-1)!.month > 0 && !v.at(-1)!.isSame);
      if (w.papers.some((p) => p.versions.some((v) => v.picks?.some((x) => x.isLost)))) continue;
      const items = new Set(later.flatMap((p) => p.versions.at(-1)?.picks ?? []).map((p) => w.bill[p.line].item)); // prettier-ignore
      if (!w.bill.every((l) => items.has(l.item)) || hasLostLoss(w)) continue;
      seen++;
      const shop = play(w, true);
      const left = shop.sum('profit', isAny);
      if (!near(left, ZERO, 0.0002 * shop.store.length))
        wrong.push(`seed ${seed}: ${left.toString()}`);
    }
    expect(seen).toBeGreaterThan(300);
    expect({ wrong: wrong.length, first: wrong.slice(0, 8) }).toEqual({ wrong: 0, first: [] });
  });

  it('one item less and another more under one rule: no figure changes, but the items are kept anew', () => {
    const shop = new Shop(
      ['ARUN'],
      [
        scheme({
          rows: [
            row('X', { targetType: 'QTY', commType: 'AMOUNT', commission: D(5) }),
            row('Y', {}),
          ],
        }),
      ],
      false,
    );
    const l = (item: string, qty: number, amount = qty * 100): SourceLine => ({
      lineId: item,
      itemId: item,
      unitId: 'PCS',
      factor: D(1),
      qty: D(qty),
      amount: D(amount),
      cost: D(amount).times(0.6),
      isFree: false,
      isService: false,
    });
    const own = { docType: 'BILL' as const, salesmen: ['ARUN'] };
    // The other rule changes, so the bill is kept with its new revision and not looked at again.
    const now = [l('SOAP', 1), l('OIL', 5), l('PEN', 2)];
    shop.approve(
      [doc({ ...own, kind: 'SALE', lines: [l('SOAP', 5), l('OIL', 1), l('PEN', 1)] })],
      [],
    );
    shop.approve([doc({ ...own, kind: 'CHANGE', revision: 2, lines: now })], []);
    const back = {
      billId: 'B',
      salesmen: ['ARUN'],
      lines: [{ ...l('OIL', 5), soldWithCost: true }],
    };
    shop.approve([doc({ ...back, docId: 'R1' })], now);
    expect(shop.sum('commission', (id) => id === 'R1').toFixed(2)).toBe('-25.00');
  });
});
