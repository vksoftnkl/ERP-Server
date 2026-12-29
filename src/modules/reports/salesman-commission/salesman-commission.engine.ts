import { Prisma } from '@prisma/client';
import type {
  CommType,
  DocKind,
  DocType,
  LeftOutKind,
  RuleKind,
  TargetType,
} from './types/salesman-commission.types';

/**
 * How a month's commission is worked out (plan section 4). No database here: the reader hands over documents, schemes and
 * what was kept at earlier approvals, and gets every salesman, rule and bill back.
 *
 * Figures stay exact while they are added up. A total is rounded to 4 decimals before it is held against a slab, so three
 * thirds of 1,00,000 reach the slab of 1,00,000.
 */
type Dec = Prisma.Decimal;
const dec = (v: Prisma.Decimal.Value): Dec => new Prisma.Decimal(v);
const ZERO = dec(0);
const lesser = (a: Dec, b: Dec): Dec => (a.lt(b) ? a : b);
const greater = (a: Dec, b: Dec): Dec => (a.gt(b) ? a : b);
export const r2 = (v: Dec): Dec => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
export const r4 = (v: Dec): Dec => v.toDecimalPlaces(4, Prisma.Decimal.ROUND_HALF_UP);

/** One line of the paper: item, unit, base units in it ("0" = not known), qty, amount, stock cost. */
export type SoldGoods = [
  item: string,
  unit: string,
  size: string,
  qty: string,
  amount: string,
  cost: string,
];

/**
 * An item of a kept row, as the approval found it. A later change or return of the paper goes by this, not by the item, its
 * units and its cost of that day. Kept as JSON, so the numbers are text.
 */
export interface KeptItem {
  id: string;
  /** The unit its rule counts in, and the base units in it; none = base units. */
  unit?: string;
  size?: string;
  /** Base units in each unit it was sold in. */
  sold: Record<string, string>;
  /** Base units on the whole paper, and those of them that were free; missing = the size of a unit is not known. */
  qty?: string;
  free?: string;
  /** What they were sold for, and the part of it on lines without a cost, with the base units of those lines. */
  amount?: string;
  bare?: string;
  bareQty?: string;
  /** Their stock cost. Null = sold without a cost; missing = not known. */
  cost?: string | null;
  /** With `cost` missing: amount less `bare` less the cost that is known. */
  profit?: string;
  /**
   * A return of a paid bill, only where it is not what the paper says: the qty (base units, not free) and the profit it took
   * back. See `Ledger`.
   */
  tookQty?: string;
  tookProfit?: string;
}

export interface SourceLine {
  lineId: string;
  itemId: string;
  /** Several lines added up, read for an approval: what they were. No scheme of today tells them apart. */
  goods?: SoldGoods[];
  /** Null = several units, already in base units. */
  unitId: string | null;
  /** Base units in one sold unit; null = not known. */
  factor: Dec | null;
  /** As on the paper, never minus. */
  qty: Dec;
  /** Before GST, after discount, without freight and charges. */
  amount: Dec;
  cost: Dec;
  isFree: boolean;
  isService: boolean;
  /** A return line: the bill line it takes back has a stock cost. Then cost 0 means no goods came back. */
  soldWithCost?: boolean;
}

export interface SourceDoc {
  docType: DocType;
  docId: string;
  accYear: string;
  refno: string | null;
  date: string;
  branchId: string;
  revision: number;
  kind: DocKind;
  /** Posted and not deleted. */
  live: boolean;
  salesmen: string[];
  /** The day the schemes are looked up for: a return counts under the rule of its bill. */
  ruleDate: string;
  /** The bill a return takes goods back from. */
  billId: string | null;
  /** That bill is cancelled. */
  isBillGone?: boolean;
  /** A kept paper: item, unit, qty, amount and free of every line are those of the revision that was kept. */
  sameLines?: boolean;
  lines: SourceLine[];
}

export interface SchemeSource {
  schemeId: string;
  name: string;
  /** False: stopped or deleted since. It is read only for the papers it was kept with. */
  isActive: boolean;
  from: string;
  to: string;
  /** Sortable: the later one wins a clash. */
  createdOn: string;
  basedOn: 'ITEM' | 'BRAND' | 'SECTION' | 'GROUP' | 'ALL';
  empIds: string[];
  /** Empty in a normal scheme. */
  groups: { groupId: string; name: string; targetQty: Dec; commission: Dec }[];
  rows: {
    groupId: string | null;
    /** Null for All Items. */
    targetId: string | null;
    targetName: string | null;
    unitId: string | null;
    unitName: string | null;
    unitFactor: Dec | null;
    from: Dec;
    to: Dec | null;
    targetType: TargetType | null;
    commType: CommType | null;
    commission: Dec;
  }[];
}

export interface EmployeeSource {
  empId: string;
  name: string;
  branchId: string | null;
  hasCommission: boolean;
  commType: CommType | null;
  commValue: Dec | null;
}

export interface ItemSource {
  name: string;
  brandId: string | null;
  sectionId: string | null;
  groupId: string | null;
}

/** What a salesman was paid for a rule in an approved month. */
export interface PaidRate {
  monthId: string;
  empId: string;
  schemeId: string | null;
  schemeName: string;
  ruleKind: RuleKind;
  targetId: string | null;
  targetName: string | null;
  targetType: TargetType | null;
  unitName: string | null;
  commType: CommType | null;
  rate: Dec;
}

/** One bill or return under one rule, as an approval kept it. The first approval comes first. */
export interface KeptRow extends PaidRate {
  docId: string;
  refno: string | null;
  branchId: string;
  kind: DocKind;
  /** When that month was approved. */
  paidOn: string;
  salesmenCount: number;
  value: Dec;
  qty: Dec;
  amount: Dec;
  profit: Dec;
  noCost: Dec;
  commission: Dec;
  /** The items it was made of: they stay under this rule, whatever became of the item card and the schemes. */
  items: KeptItem[];
}

/** A bill that something was returned from: is all of it back? */
export interface ReturnedBill {
  billId: string;
  salesmen: string[];
  date: string;
  lines: SourceLine[];
  /** Taken back by every posted return up to the end of the month, by bill line: in its own unit, and in others (base units). */
  returned: Map<string, { own: Dec; other: Dec }>;
  /** What earlier approvals took back of its goods, by the returns that still stand. */
  taken: { docId: string; items: KeptItem[] }[];
  /** Card part of what was kept for returns of this bill, by salesman. */
  keptCardQty: Map<string, Dec>;
}

export interface CalcSource {
  docs: SourceDoc[];
  schemes: SchemeSource[];
  employees: Map<string, EmployeeSource>;
  items: Map<string, ItemSource>;
  /** What was kept for the changed and cancelled documents, and for the bills of the returns. */
  kept: KeptRow[];
  /** The rates of the months those were approved in. */
  paidRates: PaidRate[];
  returnedBills: Map<string, ReturnedBill>;
  /** The minus of the month before, by salesman. */
  broughtFwd: Map<string, Dec>;
}

interface Figures {
  value: Dec;
  qty: Dec;
  amount: Dec;
  profit: Dec;
  /** The part of the amount that has no cost: neither cost nor profit. */
  noCost: Dec;
}

export interface DocResult extends Figures {
  docType: DocType;
  docId: string;
  accYear: string;
  refno: string | null;
  date: string;
  branchId: string;
  revision: number;
  kind: DocKind;
  salesmenCount: number;
  commission: Dec;
  /** Written at approval, not read back with an approved month. See KeptRow. */
  items?: KeptItem[];
}

export interface RuleResult {
  empId: string;
  schemeId: string | null;
  schemeName: string;
  ruleKind: RuleKind;
  targetId: string | null;
  targetName: string | null;
  targetType: TargetType | null;
  unitName: string | null;
  qty: Dec;
  amount: Dec;
  profit: Dec;
  noCost: Dec;
  /** Null = below the first slab, or the card. For a manual group its target qty, reached or not. */
  slabFrom: Dec | null;
  slabTo: Dec | null;
  commType: CommType | null;
  rate: Dec;
  /**
   * Changed and cancelled papers of approved months, and returns of their bills, at the rate that was paid. They touch no
   * slab of this month.
   */
  isCorrection: boolean;
  commission: Dec;
  docs: DocResult[];
}

export interface EmpResult {
  empId: string;
  name: string;
  branchId: string | null;
  billCount: number;
  sales: Dec;
  returns: Dec;
  earlier: Dec;
  commission: Dec;
  broughtFwd: Dec;
  payable: Dec;
  carry: Dec;
  rules: RuleResult[];
}

export interface LeftOut {
  kind: LeftOutKind;
  docType: DocType;
  docId: string;
  accYear: string;
  date: string;
  refno: string | null;
  branchId: string;
  item: string | null;
  /** Empty = the document has no salesman. */
  empIds: string[];
  value: Dec;
}

export interface CalcResult {
  salesmen: EmpResult[];
  leftOut: LeftOut[];
  /** Scheme names that cover the same salesman, goods and day. */
  clashes: string[];
  /** Bills kept without their items: what comes back of them or changes is worked out by the item card of today. */
  withoutItems: WithoutItems[];
}
export type WithoutItems = Pick<LeftOut, 'branchId' | 'empIds'> & { refno: string };

// ─── rules ────────────────────────────────────────────────────────────────────

interface Slab {
  from: Dec;
  to: Dec | null;
  rate: Dec;
}

interface Rule {
  key: string;
  schemeId: string | null;
  schemeName: string;
  ruleKind: RuleKind;
  targetId: string | null;
  targetName: string | null;
  targetType: TargetType | null;
  unitName: string | null;
  commType: CommType | null;
  slabs: Slab[];
  /** For corrections only: the rate that was paid. */
  paidRate?: Dec;
}

interface Match {
  scheme: SchemeSource;
  rule: Rule;
  /** The unit an item row counts in. */
  unitId: string | null;
  unitFactor: Dec | null;
  /** False: only for papers kept under this scheme. */
  isOpen?: boolean;
}

/** The rule a line falls under, and the unit it counts in. */
type Way = Pick<Match, 'rule' | 'unitId' | 'unitFactor'>;

/** D6 and D10: the first level with a scheme takes the goods. */
const LEVELS = ['ITEM', 'BRAND', 'SECTION', 'GROUP', 'ALL'] as const;
type Level = (typeof LEVELS)[number];
const ANY = '*';
const NONE: ReadonlySet<string> = new Set();

const common = (names: (string | null)[]): string | null =>
  new Set(names).size === 1 ? names[0] : null;

class RuleBook {
  readonly clashes = new Set<string>();
  /** salesman | level | target → schemes, the winner first. */
  private readonly matches = new Map<string, Match[]>();
  private readonly paidRates = new Map<string, PaidRate>();
  private readonly cards = new Map<string, Rule>();

  constructor(
    schemes: readonly SchemeSource[],
    private readonly employees: ReadonlyMap<string, EmployeeSource>,
    kept: readonly KeptRow[],
    paidRates: readonly PaidRate[],
  ) {
    for (const p of paidRates) this.paidRates.set(`${p.monthId}|${p.empId}|${nameOf(p)}`, p);
    /** A salesman taken out of a scheme since: his kept papers still find it. */
    const keptEmps = new Map<string, string[]>();
    for (const k of kept) if (k.schemeId) push(keptEmps, k.schemeId, k.empId);
    const newestFirst = [...schemes].sort(
      (a, b) => cmp(b.from, a.from) || cmp(b.createdOn, a.createdOn) || cmp(a.schemeId, b.schemeId),
    );
    for (const s of newestFirst) this.addScheme(s, keptEmps.get(s.schemeId) ?? []);
  }

  private addScheme(s: SchemeSource, keptEmps: readonly string[]): void {
    const rules = new Map<string, Match>();
    const add = (target: string, m: Match) => {
      if (rules.has(target)) return;
      rules.set(target, m);
    };
    const base = { schemeId: s.schemeId, schemeName: s.name };
    for (const g of s.groups) {
      const rows = s.rows.filter((r) => r.groupId === g.groupId);
      const rule: Rule = {
        ...base,
        key: `${s.schemeId}|MANUAL|${g.groupId}`,
        ruleKind: 'MANUAL',
        targetId: g.groupId,
        targetName: g.name,
        targetType: 'QTY',
        unitName: common(rows.map((r) => r.unitName)),
        commType: 'AMOUNT',
        slabs: [{ from: g.targetQty, to: null, rate: g.commission }],
      };
      for (const r of rows) {
        add(r.targetId ?? ANY, { scheme: s, rule, unitId: r.unitId, unitFactor: r.unitFactor });
      }
    }
    if (s.groups.length === 0) {
      const byTarget = new Map<string, SchemeSource['rows']>();
      for (const r of s.rows) push(byTarget, r.targetId ?? ANY, r);
      for (const [target, rows] of byTarget) {
        const [first] = rows;
        const rule: Rule = {
          ...base,
          key: `${s.schemeId}|${s.basedOn}|${target}`,
          ruleKind: s.basedOn,
          targetId: first.targetId,
          targetName: first.targetName,
          targetType: first.targetType,
          unitName: first.unitName,
          commType: first.commType,
          slabs: rows
            .map((r) => ({ from: r.from, to: r.to, rate: r.commission }))
            .sort((a, b) => a.from.comparedTo(b.from)),
        };
        add(target, { scheme: s, rule, unitId: first.unitId, unitFactor: first.unitFactor });
      }
    }
    const own = new Set(s.empIds);
    for (const empId of new Set([...own, ...keptEmps])) {
      for (const [target, m] of rules) {
        const isOpen = s.isActive && own.has(empId);
        push(this.matches, `${empId}|${s.basedOn}|${target}`, { ...m, isOpen });
      }
    }
  }

  /**
   * The rule of a line. An item that was on the paid paper stays under the rule it was paid by, also when it has another
   * brand now or the scheme was changed; only an item that is new on it is looked up.
   */
  wayOf(
    empId: string,
    itemId: string,
    item: ItemSource | undefined,
    date: string,
    paid: Paid,
  ): Way {
    for (const k of paid.rows) {
      const was = k.empId === empId && k.items.find((i) => i.id === itemId);
      if (!was) continue;
      const unitFactor = was.size ? dec(was.size) : null;
      return { rule: keptRule(k, paid.rows), unitId: was.unit ?? null, unitFactor };
    }
    const match = this.find(empId, itemId, item, date, paid.schemes, paid.paidOn);
    let rule = match?.rule ?? this.card(empId);
    if (match?.unitId && rule.ruleKind === 'ITEM') {
      // The unit can have another name since: its rate is found by the name of that day.
      const old = paid.rows.find(
        (k) =>
          k.ruleKind === 'ITEM' && k.items.some((i) => i.id === itemId && i.unit === match.unitId),
      );
      if (old) rule = { ...rule, unitName: old.unitName };
    }
    return {
      rule: this.ruleFor(rule, empId, paid),
      unitId: match?.unitId ?? null,
      unitFactor:
        paid.goods.get(itemId)?.sizes.get(match?.unitId ?? '') ?? match?.unitFactor ?? null,
    };
  }

  /**
   * The scheme rule that takes this item for this salesman on this day; null = the employee card. A corrected paper: the
   * schemes it was `kept` under still take it when they were stopped or given other dates since, and a scheme made after
   * its approval does not.
   */
  find(
    empId: string,
    itemId: string,
    item: ItemSource | undefined,
    date: string,
    kept: ReadonlySet<string> = NONE,
    madeBefore: string | null = null,
  ): Match | null {
    const target: Record<Level, string | null> = {
      ITEM: itemId,
      BRAND: item?.brandId ?? null,
      SECTION: item?.sectionId ?? null,
      GROUP: item?.groupId ?? null,
      ALL: ANY,
    };
    for (const level of LEVELS) {
      if (!target[level]) continue;
      const all = this.matches.get(`${empId}|${level}|${target[level]}`) ?? [];
      const old = all.find((m) => kept.has(m.scheme.schemeId));
      if (old) return old;
      const on = all.filter(
        (m) =>
          m.isOpen &&
          m.scheme.from <= date &&
          date <= m.scheme.to &&
          (!madeBefore || m.scheme.createdOn <= madeBefore),
      );
      if (on.length > 1) this.clashes.add(`${on[0].scheme.name} and ${on[1].scheme.name}`);
      if (on.length > 0) return on[0];
    }
    return null;
  }

  /** The commission on the employee card; without one the sales are still shown and kept, at 0. */
  card(empId: string): Rule {
    let rule = this.cards.get(empId);
    if (!rule) {
      const e = this.employees.get(empId);
      const rate = e?.hasCommission && e.commType && e.commValue?.gt(0) ? e.commValue : null;
      rule = {
        key: 'CARD',
        schemeId: null,
        schemeName: 'Employee card',
        ruleKind: 'CARD',
        targetId: null,
        targetName: null,
        targetType: null,
        unitName: null,
        commType: rate ? (e?.commType ?? null) : null,
        slabs: [{ from: ZERO, to: null, rate: rate ?? ZERO }],
      };
      this.cards.set(empId, rule);
    }
    return rule;
  }

  /**
   * The rule and its price. For a paper kept at an approval, and for a return of a kept bill, this is the ONE place that
   * chooses the price: the rate the salesman was paid for that rule, on the paper or in the month that approved it. Without
   * one the part is new to him: it counts and is priced as a late bill.
   */
  ruleFor(rule: Rule, empId: string, { rows, monthId }: Paid): Rule {
    if (rows.length === 0) return rule;
    const name = nameOf(rule);
    const paid =
      rows.find((k) => k.empId === empId && nameOf(k) === name) ??
      this.paidRates.get(`${monthId}|${empId}|${name}`);
    return paid ? paidRule(paid) : rule;
  }
}

/** A saved scheme gets new group ids, so a manual group goes by its name. */
const paidRule = (k: PaidRate): Rule => ({
  key: `PAID|${nameOf(k)}|${k.targetType}|${k.commType}|${k.rate.toString()}`,
  schemeId: k.schemeId,
  schemeName: k.schemeName,
  ruleKind: k.ruleKind,
  targetId: k.targetId,
  targetName: k.targetName,
  targetType: k.targetType,
  unitName: k.unitName,
  commType: k.commType,
  slabs: [],
  paidRate: k.rate,
});

const cmp = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
export const push = <K, V>(map: Map<K, V[]>, key: K, value: V): void => {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
};
/** What a rule is called over the years. Qty in another unit is another rule. */
const nameOf = (
  r: Pick<Rule, 'schemeId' | 'ruleKind' | 'targetId' | 'targetName' | 'unitName'>,
): string =>
  [
    r.schemeId,
    r.ruleKind,
    r.ruleKind === 'MANUAL' ? r.targetName?.trim().toLowerCase() : r.targetId,
    r.ruleKind === 'ITEM' ? r.unitName : '',
  ].join('|');

// ─── one document ─────────────────────────────────────────────────────────────

/** A KeptItem while the lines are added up. */
interface Noted {
  unitId: string | null;
  unitFactor: Dec | null;
  sold: Map<string, Dec>;
  /** Null = the size of a unit is not known. */
  qty: Dec | null;
  free: Dec;
  amount: Dec;
  bare: Dec;
  bareQty: Dec;
  cost: Dec;
  profit: Dec;
  /** Goods that came back without their cost say nothing about it. */
  isCostOpen: boolean;
  took?: { qty: Dec | null; profit: Dec };
}

interface Part extends Figures {
  rule: Rule;
  salesmenCount: number;
  items: Map<string, Noted>;
  /** Its items are not as the last approval kept them: noted also when the figures are the same. */
  hasNewItem?: boolean;
  /** Not looked at again: the items as they were kept. */
  keptItems?: KeptItem[];
  /** What earlier approvals kept of it; it is already off the figures. */
  taken?: Pick<KeptRow, 'qty' | 'amount' | 'profit' | 'commission'>;
}
/** salesman → rule key → figures */
type Parts = Map<string, Map<string, Part>>;

const partOf = (parts: Parts, empId: string, rule: Rule, salesmenCount: number): Part => {
  let rules = parts.get(empId);
  if (!rules) parts.set(empId, (rules = new Map()));
  let part = rules.get(rule.key);
  if (!part) {
    part = {
      rule,
      salesmenCount,
      items: new Map(),
      value: ZERO,
      qty: ZERO,
      amount: ZERO,
      profit: ZERO,
      noCost: ZERO,
    };
    rules.set(rule.key, part);
  }
  return part;
};

/** Qty in the unit the rule counts; null = the unit's size is not known. */
function qtyFor(line: SourceLine, match: Way): Dec | null {
  if (match.unitId && match.unitId === line.unitId) return line.qty;
  if (!line.factor?.gt(0)) return null;
  const base = line.qty.times(line.factor);
  if (!match.unitId) return base;
  return match.unitFactor?.gt(0) ? base.dividedBy(match.unitFactor) : null;
}

/** A return of goods that did not go back into the stock: they were sold with a cost, and none came back. */
const isLost = (line: SourceLine): boolean => Boolean(line.soldWithCost) && line.cost.isZero();

/** What a line earns on: its amount is cost + profit + the part without a cost (`bare`). */
interface Priced {
  cost: Dec;
  profit: Dec;
  bare: Dec;
  /** The part of its qty without a cost: 0 to 1. */
  bareShare: Dec;
}
const ONE = dec(1);

/** The line of a bill, or the bill line a return line takes back, has no cost today. */
const isBareNow = (line: SourceLine): boolean =>
  !line.isService && !line.amount.isZero() && !line.soldWithCost && line.cost.isZero();
/** A return line can have a cost of its own; what counts is its bill line. */
const isSoldBare = (line: SourceLine): boolean =>
  isBareNow({ ...line, cost: line.soldWithCost === undefined ? line.cost : ZERO });

/**
 * The items of a paid bill that were sold on lines with and without a cost, where the bill still shows which line is which:
 * those without one add up to what was kept.
 */
function splitItems(
  billLines: readonly SourceLine[],
  goods: ReadonlyMap<string, PaidGoods>,
): Set<string> {
  const bare = new Map<string, Dec>();
  for (const l of billLines) {
    if (isBareNow(l)) bare.set(l.itemId, (bare.get(l.itemId) ?? ZERO).plus(l.amount));
  }
  return new Set(
    [...bare].flatMap(([id, sum]) => {
      const was = goods.get(id);
      return was?.cost && was.bareQty && sum.equals(was.bare) ? [id] : [];
    }),
  );
}

/**
 * A stock line without cost is `bare`: else the whole price would look like profit. Goods of a paid paper have the cost they
 * were paid with, also when the paper was saved again at the stock cost of a later day. Of an item that was sold partly
 * without a cost, each line is what it was while the bill still tells them apart (`isSplit`); after that each has its share of
 * both parts. Either way all its lines together are exactly what was paid.
 */
function priceOf(line: SourceLine, was?: PaidGoods, isSplit = false): Priced {
  const { amount } = line;
  if (was?.cost !== undefined && !isLost(line)) {
    const allBare = { cost: ZERO, profit: ZERO, bare: amount, bareShare: ONE };
    if (was.cost === null) return allBare;
    const costed = was.qty?.minus(was.bareQty ?? ZERO);
    if (isSplit && line.factor?.gt(0) && costed?.gt(0)) {
      if (isSoldBare(line)) return allBare;
      const cost = was.cost.times(line.qty.times(line.factor)).dividedBy(costed);
      return { cost, profit: amount.minus(cost), bare: ZERO, bareShare: ZERO };
    }
    const all = was.amount?.isZero() ? undefined : was.amount;
    const cost =
      line.factor?.gt(0) && was.qty?.gt(0)
        ? was.cost.times(line.qty.times(line.factor)).dividedBy(was.qty)
        : all && was.cost.times(amount).dividedBy(all);
    if (cost) {
      const bare = all ? amount.times(was.bare).dividedBy(all) : ZERO;
      const bareShare = was.qty?.gt(0) && was.bareQty ? was.bareQty.dividedBy(was.qty) : ZERO;
      return { cost, profit: amount.minus(cost).minus(bare), bare, bareShare };
    }
  }
  if (isBareNow(line)) return { cost: ZERO, profit: ZERO, bare: amount, bareShare: ONE };
  return { cost: line.cost, profit: amount.minus(line.cost), bare: ZERO, bareShare: ZERO };
}

const knownSalesmen = (ids: readonly string[], employees: CalcSource['employees']): string[] =>
  ids.filter((id) => employees.has(id));

const blank = ({ unitId, unitFactor }: Omit<Way, 'rule'>): Noted => ({
  unitId,
  unitFactor,
  sold: new Map(),
  qty: ZERO,
  free: ZERO,
  amount: ZERO,
  bare: ZERO,
  bareQty: ZERO,
  cost: ZERO,
  profit: ZERO,
  isCostOpen: false,
});

/** Notes for the approval what a line was: its item, the sizes of the units, and what it was counted with. */
function note(items: Part['items'], line: SourceLine, way: Omit<Way, 'rule'>, p: Priced): void {
  const { amount } = line;
  const own = {
    id: line.itemId,
    unit: line.unitId,
    size: line.factor,
    qty: line.qty,
    amount,
    ...p,
  };
  const goods = line.goods?.map(([id, unit, size, qty, sold, cost]): typeof own => {
    const bare = p.bare.isZero() ? ZERO : dec(sold);
    const profit = dec(sold).minus(cost).minus(bare);
    return {
      id,
      unit,
      size: dec(size),
      qty: dec(qty),
      amount: dec(sold),
      cost: dec(cost),
      bare,
      profit,
      bareShare: p.bareShare,
    };
  });
  for (const g of goods ?? [own]) {
    let n = items.get(g.id);
    if (!n) items.set(g.id, (n = blank(way)));
    const size = g.size?.gt(0) ? g.size : null;
    if (g.unit && size) n.sold.set(g.unit, size);
    n.qty = size && n.qty ? n.qty.plus(g.qty.times(size)) : null;
    if (size && line.isFree) n.free = n.free.plus(g.qty.times(size));
    if (size) n.bareQty = n.bareQty.plus(g.qty.times(size).times(g.bareShare));
    for (const key of ['amount', 'bare', 'cost', 'profit'] as const) n[key] = n[key].plus(g[key]);
    if (isLost(line)) n.isCostOpen = true;
  }
}

function keptItem([id, n]: [string, Noted]): KeptItem {
  const text = (v: Dec): string => v.toDecimalPlaces(6).toString();
  // All of it without a cost. Free goods beside it that have none either count with the costed ones.
  const isBare =
    !n.isCostOpen &&
    !n.bare.isZero() &&
    n.cost.isZero() &&
    n.bare.equals(n.amount) &&
    (!n.qty || n.bareQty.toDecimalPlaces(6).equals(n.qty.toDecimalPlaces(6)));
  return {
    id,
    ...(n.unitId ? { unit: n.unitId } : {}),
    ...(n.unitId && n.unitFactor?.gt(0) ? { size: text(n.unitFactor) } : {}),
    sold: Object.fromEntries([...n.sold].map(([unit, size]) => [unit, text(size)])),
    ...(n.qty ? { qty: text(n.qty) } : {}),
    ...(n.qty && !n.free.isZero() ? { free: text(n.free) } : {}),
    amount: text(n.amount),
    ...(n.bare.isZero() || isBare ? {} : { bare: text(n.bare) }),
    ...(n.bareQty.isZero() || isBare || !n.qty ? {} : { bareQty: text(n.bareQty) }),
    ...(n.isCostOpen ? {} : { cost: isBare ? null : text(n.cost) }),
    ...(n.isCostOpen ? { profit: text(n.profit) } : {}),
    ...(n.took?.qty ? { tookQty: text(n.took.qty) } : {}),
    ...(n.took ? { tookProfit: text(n.took.profit) } : {}),
  };
}

/** What papers say of an item: base units that were not free (null = not known), amount less the part without a cost, cost. */
interface Stated {
  qty: Dec | null;
  margin: Dec;
  cost: Dec;
}
const plus = (a: Stated, b: Stated, by = 1): Stated => ({
  qty: a.qty && b.qty ? a.qty.plus(b.qty.times(by)) : null,
  margin: a.margin.plus(b.margin.times(by)),
  cost: a.cost.plus(b.cost.times(by)),
});
const NOTHING: Stated = { qty: ZERO, margin: ZERO, cost: ZERO };
const profitOf = (x: Stated): Dec => x.margin.minus(x.cost);

/**
 * An item of a paid bill and all that came back of it. All returns together never take back more qty or profit than were paid
 * on. NexERP can let more pieces come back than were sold: when a BOX has another size since.
 *
 * What a return takes is what all of them together should have taken by now, less what they did take. So it does not matter in
 * which order they come, in which month each was approved, or that one was changed or cancelled later.
 */
interface Ledger {
  sold: Stated;
  /** The cost of a base unit it was paid with. */
  unitCost: Dec | null;
  back: Stated;
  took: { qty: Dec; profit: Dec };
}

/** What all that came back should have taken. */
function shouldTake({ sold, back }: Ledger): { qty: Dec | null; profit: Dec } {
  const all = profitOf(sold);
  const profit = back.margin.minus(lesser(back.cost, sold.cost));
  return {
    qty: sold.qty && back.qty ? lesser(back.qty, sold.qty) : null,
    profit: greater(lesser(all, ZERO), lesser(profit, greater(all, ZERO))),
  };
}

function statedOf(i: KeptItem): Stated {
  const margin = dec(i.amount ?? 0).minus(i.cost === null ? (i.amount ?? 0) : (i.bare ?? 0));
  const cost = i.profit === undefined ? dec(i.cost ?? 0) : margin.minus(i.profit);
  return { qty: i.qty ? dec(i.qty).minus(i.free ?? 0) : null, margin, cost };
}
/**
 * The same at the cost the bill was paid with: a return approved together with its bill was kept at a cost of its own, and two
 * lines of an item can differ in it.
 */
function statedAt(i: KeptItem, { unitCost }: Ledger): Stated {
  const x = statedOf(i);
  if (!unitCost || !i.qty || !i.cost) return x;
  return { ...x, cost: unitCost.times(dec(i.qty).minus(i.bareQty ?? 0)) };
}
const tookOf = (i: KeptItem): { qty: Dec; profit: Dec } => {
  const x = statedOf(i);
  return {
    qty: i.tookQty ? dec(i.tookQty) : (x.qty ?? ZERO),
    profit: i.tookProfit ? dec(i.tookProfit) : profitOf(x),
  };
};

/** The goods of a paid bill, and what the returns of it took back as they were last approved. */
function ledgersOf(
  sold: ReadonlyMap<string, PaidGoods>,
  taken: readonly KeptItem[],
): Map<string, Ledger> {
  const ledgers = new Map<string, Ledger>();
  for (const [id, g] of sold) {
    if (g.cost === undefined || !g.amount) continue;
    const costed = g.qty?.minus(g.bareQty ?? ZERO);
    ledgers.set(id, {
      unitCost: g.cost && costed?.gt(0) ? g.cost.dividedBy(costed) : null,
      sold: {
        qty: g.qty?.minus(g.free) ?? null,
        margin: g.amount.minus(g.bare),
        cost: g.cost ?? ZERO,
      },
      back: NOTHING,
      took: { qty: ZERO, profit: ZERO },
    });
  }
  for (const t of taken) {
    const l = ledgers.get(t.id);
    if (!l) continue;
    const was = tookOf(t);
    l.back = plus(l.back, statedAt(t, l));
    l.took = { qty: l.took.qty.plus(was.qty), profit: l.took.profit.plus(was.profit) };
  }
  return ledgers;
}

/** The returns of a paid bill, and what the last approval kept of the return that is worked out. */
interface Returns {
  ledgers: ReadonlyMap<string, Ledger>;
  own: ReadonlyMap<string, KeptItem>;
}
/** What a return takes back more (or less) of an item than its lines say. */
interface Adjusted {
  itemId: string;
  more: { qty: Dec; profit: Dec };
  took: { qty: Dec | null; profit: Dec };
}

/** Enters a return in the ledgers of its bill, for its earlier version, and says where it takes something else than it states. */
function enter({ ledgers, own }: Returns, stated: ReadonlyMap<string, Stated>): Adjusted[] {
  const out: Adjusted[] = [];
  const r6 = (v: Dec): Dec => v.toDecimalPlaces(6);
  for (const itemId of new Set([...own.keys(), ...stated.keys()])) {
    const l = ledgers.get(itemId);
    if (!l) continue;
    const old = own.get(itemId);
    const now = stated.get(itemId) ?? NOTHING;
    if (old) {
      const was = tookOf(old);
      l.back = plus(l.back, statedAt(old, l), -1);
      l.took = { qty: l.took.qty.minus(was.qty), profit: l.took.profit.minus(was.profit) };
    }
    l.back = plus(l.back, now);
    const should = shouldTake(l);
    const profit = r6(should.profit.minus(l.took.profit));
    const qty = should.qty && now.qty ? r6(should.qty.minus(l.took.qty)) : null;
    l.took = {
      qty: l.took.qty.plus(qty ?? now.qty ?? ZERO),
      profit: l.took.profit.plus(profit),
    };
    const more = {
      qty: qty && now.qty ? r6(qty.minus(now.qty)) : ZERO,
      profit: r6(profit.minus(profitOf(now))),
    };
    if (!more.qty.isZero() || !more.profit.isZero())
      out.push({ itemId, more, took: { qty, profit } });
  }
  return out;
}

/** The document as it stands today: each salesman's equal share under each rule. */
function partsOf(
  doc: SourceDoc,
  book: RuleBook,
  source: CalcSource,
  leftOut: LeftOut[],
  paid: Paid,
  returns?: Returns,
): Parts {
  const parts: Parts = new Map();
  if (!doc.live && !returns) return parts;
  const n = doc.salesmen.length;
  const stated = new Map<string, Stated>();
  const known = knownSalesmen(doc.salesmen, source.employees);
  const sign = doc.docType === 'RETURN' ? -1 : 1;
  const leave = (kind: LeftOutKind, empIds: string[], value: Dec, item: string | null) => {
    const { docType, docId, accYear, date, refno, branchId } = doc;
    leftOut.push({ kind, docType, docId, accYear, date, refno, branchId, item, empIds, value });
  };
  if (doc.live && known.length < n) {
    // Not a person of employee_master: his share cannot be paid to anyone.
    const all = doc.lines.reduce((sum, l) => sum.plus(l.amount), ZERO);
    leave(
      'NO_SALESMAN',
      [],
      r2(
        all
          .times(sign)
          .times(n - known.length)
          .dividedBy(n),
      ),
      null,
    );
  }

  const billLines = doc.billId ? source.returnedBills.get(doc.billId)?.lines : doc.lines;
  const split = splitItems(billLines ?? [], paid.goods);
  const noRate = new Map<string, Dec>();
  for (const now of doc.live ? doc.lines : []) {
    const item = source.items.get(now.itemId);
    const was = paid.goods.get(now.itemId);
    const line = atSize(now, was);
    const priced = priceOf(line, was, split.has(now.itemId));
    const size = line.factor?.gt(0) ? line.factor : null;
    const x: Stated = {
      qty: line.isFree ? ZERO : size && line.qty.times(size),
      margin: line.amount.minus(priced.bare),
      cost: priced.cost,
    };
    stated.set(now.itemId, plus(stated.get(now.itemId) ?? NOTHING, x));
    const isBare = !priced.bare.isZero();
    const noCost: string[] = [];
    const noFactor: string[] = [];
    for (const empId of known) {
      const way = book.wayOf(empId, line.itemId, item, doc.ruleDate, paid);
      const { rule } = way;
      const isCard = rule.ruleKind === 'CARD';
      const part = partOf(parts, empId, rule, n);
      note(part.items, line, way, priced);
      part.value = part.value.plus(line.amount);
      part.profit = part.profit.plus(priced.profit);
      part.noCost = part.noCost.plus(priced.bare);
      if (!isCard && !line.isFree) {
        const qty = qtyFor(line, way);
        if (qty) part.qty = part.qty.plus(qty);
        else if (rule.targetType === 'QTY') noFactor.push(empId);
      }
      if (isCard && !line.isFree) {
        // The card counts bills, not goods. A return is settled bill by bill in `settleReturnedBills`.
        if (doc.docType === 'BILL') part.qty = dec(1);
        if (source.employees.get(empId)?.hasCommission && !rule.commType && !rule.paidRate) {
          noRate.set(empId, (noRate.get(empId) ?? ZERO).plus(line.amount));
        }
      }
      if (rule.targetType === 'PROFIT' && isBare) noCost.push(empId);
    }
    const value = line.amount.times(sign);
    if (noCost.length) leave('NO_COST', noCost, r2(priced.bare.times(sign)), item?.name ?? null);
    if (noFactor.length) leave('NO_FACTOR', noFactor, value, item?.name ?? null);
  }
  for (const [empId, value] of noRate) leave('NO_RATE', [empId], value.times(sign), null);
  for (const { itemId, more, took } of returns ? enter(returns, stated) : []) {
    for (const empId of known) {
      const way = book.wayOf(empId, itemId, source.items.get(itemId), doc.ruleDate, paid);
      const part = partOf(parts, empId, way.rule, n);
      let noted = part.items.get(itemId);
      if (!noted) part.items.set(itemId, (noted = blank(way)));
      noted.took = took;
      part.profit = part.profit.plus(more.profit);
      if (way.rule.ruleKind === 'CARD') continue;
      part.qty = part.qty.plus(
        way.unitFactor?.gt(0) ? more.qty.dividedBy(way.unitFactor) : more.qty,
      );
    }
  }

  for (const rules of parts.values()) {
    for (const p of rules.values()) {
      p.value = p.value.times(sign);
      p.amount = p.value.dividedBy(n);
      p.qty = p.qty.times(sign).dividedBy(n);
      p.profit = p.profit.times(sign).dividedBy(n);
      p.noCost = p.noCost.times(sign).dividedBy(n);
    }
  }
  return parts;
}

/** Takes what was kept off the new figures, and notes it. What did not change is left with 0. */
function takeOffKept(parts: Parts, kept: readonly KeptRow[]): void {
  for (const rules of parts.values()) {
    for (const p of rules.values()) {
      p.amount = r4(p.amount);
      p.qty = r4(p.qty);
      p.profit = r4(p.profit);
      p.noCost = r4(p.noCost);
    }
  }
  for (const [empId, rules] of parts) {
    for (const p of rules.values()) p.hasNewItem = !isSameItems(p, lastItems(kept, empId, p.rule));
  }
  for (const k of kept) {
    const p = partOf(parts, k.empId, keptRule(k, kept), k.salesmenCount);
    const t = p.taken ?? { qty: ZERO, amount: ZERO, profit: ZERO, commission: ZERO };
    p.taken = {
      qty: t.qty.plus(k.qty),
      amount: t.amount.plus(k.amount),
      profit: t.profit.plus(k.profit),
      commission: t.commission.plus(k.commission),
    };
    p.value = p.value.minus(k.value);
    p.amount = p.amount.minus(k.amount);
    p.qty = p.qty.minus(k.qty);
    p.profit = p.profit.minus(k.profit);
    p.noCost = p.noCost.minus(k.noCost);
  }
  // A rule he is out of now: what was kept under it is gone.
  for (const [empId, rules] of parts) {
    for (const p of rules.values()) {
      if (p.items.size === 0) p.hasNewItem = lastItems(kept, empId, p.rule).length > 0;
    }
  }
}

/** The items of a paper under this rule, as the last approval kept them. */
const lastItems = (kept: readonly KeptRow[], empId: string, rule: Rule): KeptItem[] =>
  kept.filter((k) => k.empId === empId && nameOf(k) === nameOf(rule)).at(-1)?.items ?? [];

function isSameItems(p: Part, was: readonly KeptItem[]): boolean {
  if (p.items.size !== was.length) return false;
  const now = new Map([...p.items].map((i) => [i[0], keptItem(i)]));
  return was.every((k) => {
    const i = now.get(k.id);
    // An item kept without its amount says nothing more.
    if (!i || k.amount === undefined) return Boolean(i);
    const keys = ['qty', 'free', 'amount', 'bare', 'bareQty', 'cost', 'profit', 'tookQty', 'tookProfit'] as const; // prettier-ignore
    return keys.every((key) => i[key] === k[key]);
  });
}

/** All that was kept of a paper for one rule and salesman goes by the first rate. */
const keptRule = (k: KeptRow, kept: readonly KeptRow[]): Rule =>
  paidRule(kept.find((x) => x.empId === k.empId && nameOf(x) === nameOf(k)) ?? k);

const netOf = (kept: readonly KeptRow[], key: 'value' | 'amount' | 'qty' | 'profit'): Dec =>
  kept.reduce((sum, k) => sum.plus(k[key]), ZERO);

/** The schemes a paper is still kept under: not those an earlier correction has taken it out of. */
function schemesOf(kept: readonly KeptRow[]): Set<string> {
  const byScheme = new Map<string, KeptRow[]>();
  for (const k of kept) if (k.schemeId) push(byScheme, k.schemeId, k);
  const isLeft = (rows: KeptRow[]): boolean =>
    (['value', 'amount', 'qty', 'profit'] as const).some((key) => !netOf(rows, key).isZero());
  return new Set([...byScheme].filter(([, rows]) => isLeft(rows)).map(([id]) => id));
}

/** What a paper was paid by: its own kept rows, and for a return those of its bill, whose schemes and month it goes by. */
interface Paid {
  rows: readonly KeptRow[];
  /** The month that approved it first, and when that was. */
  monthId: string | null;
  paidOn: string | null;
  schemes: ReadonlySet<string>;
  goods: ReadonlyMap<string, PaidGoods>;
}
/** What an item was at the approval, for all salesmen alike. */
interface PaidGoods {
  /** unit → base units in it */
  sizes: Map<string, Dec>;
  qty?: Dec;
  free: Dec;
  amount?: Dec;
  bare: Dec;
  bareQty?: Dec;
  cost?: Dec | null;
}
/** The line in the unit sizes of the approval. */
const atSize = (line: SourceLine, was?: PaidGoods): SourceLine => ({
  ...line,
  factor: was?.sizes.get(line.unitId ?? '') ?? line.factor,
});
/** The first one of an item counts. */
function goodsOf(items: readonly KeptItem[]): Map<string, PaidGoods> {
  const goods = new Map<string, PaidGoods>();
  for (const i of items) {
    const { id, unit, size, sold, qty, amount, cost } = i;
    let g = goods.get(id);
    if (!g) {
      const all = amount ? dec(amount) : undefined;
      const bare = cost === null ? (all ?? ZERO) : dec(i.bare ?? 0);
      g = { sizes: new Map(), free: dec(i.free ?? 0), amount: all, bare };
      if (cost !== undefined) g.cost = cost === null ? null : dec(cost);
      if (qty) g.qty = dec(qty);
      if (i.bareQty) g.bareQty = dec(i.bareQty);
      goods.set(id, g);
    }
    const sizes = [...Object.entries(sold), ...(unit && size ? [[unit, size]] : [])];
    for (const [u, s] of sizes) if (!g.sizes.has(u)) g.sizes.set(u, dec(s));
  }
  return goods;
}
const latest = (rows: readonly KeptRow[]): KeptItem[] =>
  [...rows].reverse().flatMap((r) => r.items);
function paidBy(own: readonly KeptRow[], ofBill: readonly KeptRow[]): Paid {
  const first = ofBill.at(0) ?? own.at(0);
  return {
    rows: [...own, ...ofBill],
    monthId: first?.monthId ?? null,
    paidOn: first?.paidOn ?? null,
    schemes: new Set([...schemesOf(own), ...schemesOf(ofBill)]),
    // The goods as the last approval of the bill found them.
    goods: goodsOf([...latest(ofBill), ...latest(own)]),
  };
}

/**
 * Saved again with nothing that counts changed: the same lines, the same salesmen, and what was kept is the whole of it. Such
 * a paper keeps its rules, whatever became of the schemes, and adds nothing. A new cost price alone is no change.
 */
function isAsKept(doc: SourceDoc, kept: readonly KeptRow[], source: CalcSource): boolean {
  if (doc.kind !== 'CHANGE' || !doc.live || !doc.sameLines) return false;
  const known = new Set(knownSalesmen(doc.salesmen, source.employees));
  const all = doc.lines.reduce((sum, l) => sum.plus(l.amount), ZERO);
  const value = doc.docType === 'RETURN' ? all.negated() : all;
  const byEmp = new Map<string, KeptRow[]>();
  for (const k of kept) push(byEmp, k.empId, k);
  // Each kept row was rounded to 2 decimals.
  const isWhole = (rows: KeptRow[]): boolean =>
    netOf(rows, 'value').minus(value).abs().lte(dec(0.01).times(rows.length)) &&
    rows[rows.length - 1].salesmenCount === doc.salesmen.length;
  return (
    [...known].every((id) => byEmp.has(id)) &&
    [...byEmp].every(([id, rows]) =>
      known.has(id)
        ? isWhole(rows)
        : netOf(rows, 'value').isZero() && netOf(rows, 'profit').isZero(),
    )
  );
}

/** The rules a paper was kept under, without a figure. */
function emptyParts(kept: readonly KeptRow[]): Parts {
  const parts: Parts = new Map();
  for (const k of kept) {
    const rule = keptRule(k, kept);
    partOf(parts, k.empId, rule, k.salesmenCount).keptItems = lastItems(kept, k.empId, rule);
  }
  return parts;
}

const isZero = (f: Figures): boolean =>
  f.value.isZero() && f.qty.isZero() && f.amount.isZero() && f.profit.isZero();
/** A paper of an approved month that is looked at again: only the difference counts. */
const isDiffKind = (kind: DocKind): boolean => kind === 'CHANGE' || kind === 'CANCEL';

interface Worked {
  doc: SourceDoc;
  parts: Parts;
  asKept: boolean;
  isOfEarlierBill: boolean;
  /** A return of a paid bill that was cancelled: the bill takes everything back, so nothing is left for the return. */
  isVoid: boolean;
}

/**
 * The fixed rupees of a bill on the card go back once, with the return that brings its last card goods back. Worked out as
 * "what should be back by now" less "what was kept as given back", so a late, changed or cancelled return puts it right too.
 */
function settleReturnedBills(
  returns: readonly Worked[],
  book: RuleBook,
  source: CalcSource,
  keptOf: ReadonlyMap<string, KeptRow[]>,
): void {
  const byBill = new Map<string, Worked[]>();
  for (const r of returns) if (r.doc.billId) push(byBill, r.doc.billId, r);
  for (const [billId, list] of byBill) {
    const bill = source.returnedBills.get(billId);
    if (!bill || list.every((r) => r.asKept)) continue;
    const n = bill.salesmen.length;
    const known = knownSalesmen(bill.salesmen, source.employees);
    const paid = paidBy([], keptOf.get(billId) ?? []);
    for (const empId of new Set([...known, ...bill.keptCardQty.keys()])) {
      const lines = bill.lines.filter(
        (l) =>
          !l.isFree &&
          book.wayOf(empId, l.itemId, source.items.get(l.itemId), bill.date, paid).rule.ruleKind ===
            'CARD',
      );
      const isBack =
        !list[0].isVoid &&
        known.includes(empId) &&
        lines.length > 0 &&
        lines.every((l) => {
          const back = bill.returned.get(l.lineId);
          const size = paid.goods.get(l.itemId)?.sizes.get(l.unitId ?? '') ?? l.factor;
          const one = size?.gt(0) ? size : 1;
          return back?.own.times(one).plus(back.other).gte(l.qty.times(one));
        });
      const should = isBack ? dec(-1).dividedBy(n) : ZERO;
      const kept = bill.keptCardQty.get(empId) ?? ZERO;
      const cardPart = (r: { parts: Parts }): Part | undefined =>
        [...(r.parts.get(empId)?.values() ?? [])].find((p) => p.rule.ruleKind === 'CARD');
      for (const r of list) {
        const part = cardPart(r);
        if (part) part.qty = ZERO;
      }
      const now = kept.isZero() ? should : r4(should).minus(kept);
      if (now.isZero()) continue;
      const last = list.filter(cardPart).at(-1) ?? list[list.length - 1];
      const part =
        cardPart(last) ??
        partOf(last.parts, empId, book.ruleFor(book.card(empId), empId, paid), Math.max(n, 1));
      part.qty = now;
    }
  }
}

// ─── one rule of one salesman ─────────────────────────────────────────────────

/** The highest slab whose Start is not above the total; null = below the first. */
const reached = (slabs: readonly Slab[], total: Dec): Slab | null =>
  slabs.filter((s) => s.from.lte(total)).at(-1) ?? null;
const pct = (rate: Dec): Dec => rate.dividedBy(100);

/**
 * May this paper count for a fixed amount: for its target, and for a share of it? Only a paper of the month itself. A late,
 * changed or cancelled paper of an approved month, and a return of a paid or late bill, does not, so no fixed amount is paid
 * twice, and none completes a target that was missed or loses one that was reached (owner, 28-12).
 */
const countsForFixed = (d: Pick<Unpriced, 'kind' | 'isOfEarlierBill'>): boolean =>
  d.kind === 'SALE' || (d.kind === 'RETURN' && !d.isOfEarlierBill);

/** One amount for the month, not rupees a unit. */
export const isFixedRule = (r: Pick<Rule, 'ruleKind' | 'commType' | 'targetType'>): boolean =>
  r.ruleKind !== 'CARD' &&
  r.commType === 'AMOUNT' &&
  (r.ruleKind === 'MANUAL' || r.targetType !== 'QTY');
const measureOf = (r: Rule): 'qty' | 'amount' | 'profit' =>
  r.targetType === 'QTY' ? 'qty' : r.targetType === 'PROFIT' ? 'profit' : 'amount';
/** What the rate is multiplied with; for a fixed amount, what it is spread by. */
function baseOf(r: Rule): 'qty' | 'amount' | 'profit' {
  if (r.commType === 'AMOUNT') return r.ruleKind === 'CARD' ? 'qty' : measureOf(r);
  return r.targetType === 'PROFIT' ? 'profit' : 'amount';
}
const times = (rule: Rule, part: Dec, rate: Dec): Dec =>
  r2(part.times(rule.commType === 'PERCENT' ? pct(rate) : rate));

/**
 * The commission of a corrected paper, or a return of a paid bill, under a rule he was paid for: when all of it is gone,
 * exactly the rupees paid for it; else the difference at the rate that was paid. A fixed amount once paid stays paid (owner, 28-12).
 */
function correction(p: Part): Dec {
  const { rule, taken } = p;
  if (!rule.commType || !rule.paidRate || isFixedRule(rule)) return ZERO;
  const base = baseOf(rule);
  if (taken && p[base].plus(taken[base]).isZero()) return ZERO.minus(taken.commission);
  return times(rule, p[base], rule.paidRate);
}

type Unpriced = Omit<DocResult, 'commission'> & {
  /** Set for corrections only. */
  commission: Dec | null;
  isOfEarlierBill: boolean;
  hasNewItem: boolean;
};

/** Slab, rate and commission of a month total, and what of it each bill gave (plan 4.4). */
function priceRule(empId: string, rule: Rule, docs: Unpriced[]): RuleResult {
  type Key = 'qty' | 'amount' | 'profit' | 'noCost';
  const sum = (key: Key, of = docs): Dec => r4(of.reduce((total, d) => total.plus(d[key]), ZERO));
  const total = {
    qty: sum('qty'),
    amount: sum('amount'),
    profit: sum('profit'),
    noCost: sum('noCost'),
  };
  const isCard = rule.ruleKind === 'CARD';
  const isFixed = isFixedRule(rule);
  const earning = isFixed ? docs.filter((d) => countsForFixed(d)) : docs;
  const counted = sum(measureOf(rule), earning);

  let slab: Slab | null;
  if (rule.paidRate) {
    slab = null;
  } else if (isFixed) {
    // Nothing sold is no target reached, also where the first slab starts at 0.
    slab = counted.gt(0) ? reached(rule.slabs, counted) : null;
  } else if (counted.lt(0)) {
    slab = rule.slabs.at(0) ?? null;
  } else {
    slab = reached(rule.slabs, counted);
  }
  const rate = rule.paidRate ?? (rule.commType && slab ? slab.rate : ZERO);

  const base = baseOf(rule);
  const whole = sum(base, earning);
  const earned = (part: Dec): Dec => {
    if (rate.isZero()) return ZERO;
    if (isFixed) return r2(rate.times(part).dividedBy(whole));
    return times(rule, part, rate);
  };
  let run = ZERO;
  let before = ZERO;
  const priced = docs.map(({ isOfEarlierBill, hasNewItem: _, ...d }): DocResult => {
    if (d.commission) return { ...d, commission: d.commission };
    if (isFixed && !countsForFixed({ ...d, isOfEarlierBill })) return { ...d, commission: ZERO };
    run = run.plus(d[base]);
    const upTo = earned(d.docId === earning.at(-1)?.docId ? whole : run);
    const own = upTo.minus(before);
    before = upTo;
    return { ...d, commission: own };
  });
  const commission = priced.reduce((all, d) => all.plus(d.commission), ZERO);
  const { schemeId, schemeName, ruleKind, targetId, targetName, targetType, unitName } = rule;
  const isManual = ruleKind === 'MANUAL';
  return {
    empId,
    schemeId,
    schemeName,
    ruleKind,
    targetId,
    targetName,
    targetType,
    unitName,
    ...total,
    // A manual group shows its target and its amount, reached or not: the commission tells.
    slabFrom: isCard || rule.paidRate ? null : isManual ? rule.slabs[0].from : (slab?.from ?? null),
    slabTo: isCard ? null : (slab?.to ?? null),
    commType: rule.commType,
    rate: isManual ? (rule.paidRate ?? rule.slabs[0].rate) : rate,
    isCorrection: Boolean(rule.paidRate),
    commission,
    docs: priced,
  };
}

// ─── the month ────────────────────────────────────────────────────────────────

const KIND_ORDER: RuleKind[] = ['ITEM', 'BRAND', 'SECTION', 'GROUP', 'MANUAL', 'ALL', 'CARD'];
const byRule = (a: RuleResult, b: RuleResult): number =>
  Number(a.ruleKind === 'CARD') - Number(b.ruleKind === 'CARD') ||
  cmp(a.schemeName, b.schemeName) ||
  KIND_ORDER.indexOf(a.ruleKind) - KIND_ORDER.indexOf(b.ruleKind) ||
  cmp(a.targetName ?? '', b.targetName ?? '') ||
  Number(a.isCorrection) - Number(b.isCorrection) ||
  cmp(a.schemeId ?? '', b.schemeId ?? '');
export const byDoc = (
  a: Pick<DocResult, 'date' | 'refno' | 'docId'>,
  b: Pick<DocResult, 'date' | 'refno' | 'docId'>,
): number => cmp(a.date, b.date) || cmp(a.refno ?? '', b.refno ?? '') || cmp(a.docId, b.docId);

export function calculate(source: CalcSource): CalcResult {
  const book = new RuleBook(source.schemes, source.employees, source.kept, source.paidRates);
  const leftOut: LeftOut[] = [];
  const keptOf = new Map<string, KeptRow[]>();
  for (const k of source.kept) push(keptOf, k.docId, k);

  const lateBills = new Set(
    source.docs.filter((d) => d.kind === 'LATE' && d.docType === 'BILL').map((d) => d.docId),
  );

  const ownKept = (doc: SourceDoc): KeptRow[] =>
    isDiffKind(doc.kind) ? (keptOf.get(doc.docId) ?? []) : [];
  const asKept = new Set(
    source.docs.filter((d) => isAsKept(d, ownKept(d), source)).map((d) => d.docId),
  );
  const recounted = new Set(
    source.docs.filter((d) => isDiffKind(d.kind) && !asKept.has(d.docId)).map((d) => d.docId),
  );
  /** For each paid bill, while its returns are worked out one after the other. */
  const ledgers = new Map<string, Map<string, Ledger>>();
  /** What a return was at its last approval, by return. */
  const lastTaken = new Map<string, Map<string, KeptItem>>();
  const ledgersOfBill = (billId: string, ofBill: readonly KeptRow[]): Map<string, Ledger> => {
    const have = ledgers.get(billId);
    if (have) return have;
    let sold = paidBy([], ofBill).goods;
    const bill = recounted.has(billId) && source.docs.find((d) => d.docId === billId && d.live);
    if (bill) {
      // Changed since: what it is now.
      const items: Part['items'] = new Map();
      const split = splitItems(bill.lines, sold);
      for (const now of bill.lines) {
        const was = sold.get(now.itemId);
        const line = atSize(now, was);
        const priced = priceOf(line, was, split.has(now.itemId));
        note(items, line, { unitId: null, unitFactor: null }, priced);
      }
      sold = goodsOf([...items].map(keptItem));
    }
    // A return approved again later: its last version.
    const taken: KeptItem[] = [];
    for (const t of source.returnedBills.get(billId)?.taken ?? []) {
      let items = lastTaken.get(t.docId);
      if (!items) lastTaken.set(t.docId, (items = new Map()));
      for (const i of t.items) items.set(i.id, i);
    }
    for (const t of new Set(source.returnedBills.get(billId)?.taken.map((x) => x.docId))) {
      taken.push(...(lastTaken.get(t)?.values() ?? []));
    }
    const all = ledgersOf(sold, taken);
    ledgers.set(billId, all);
    return all;
  };
  const withoutItems = new Map<string, WithoutItems>();

  const worked = [...source.docs].sort(byDoc).map((doc): Worked => {
    const kept = ownKept(doc);
    const ofBill = (doc.billId && keptOf.get(doc.billId)) || [];
    const isOfEarlierBill = ofBill.length > 0 || lateBills.has(doc.billId ?? '');
    const isVoid = ofBill.length > 0 && Boolean(doc.isBillGone);
    if (!isVoid && asKept.has(doc.docId)) {
      return { doc, parts: emptyParts(kept), asKept: true, isOfEarlierBill, isVoid };
    }
    if (doc.live && !isVoid) {
      for (const k of [...kept, ...ofBill]) {
        const isSale = k.kind === 'SALE' || k.kind === 'LATE';
        if (!isSale || k.items.length > 0) continue;
        const w = withoutItems.get(k.docId) ?? {
          refno: k.refno ?? k.docId,
          branchId: k.branchId,
          empIds: [],
        };
        w.empIds.push(k.empId);
        withoutItems.set(k.docId, w);
      }
    }
    let returns: Returns | undefined;
    if (doc.docType === 'RETURN' && doc.billId && ofBill.length > 0 && !isVoid) {
      const all = ledgersOfBill(doc.billId, ofBill);
      returns = { ledgers: all, own: lastTaken.get(doc.docId) ?? new Map<string, KeptItem>() };
    }
    const parts: Parts = isVoid
      ? new Map()
      : partsOf(doc, book, source, leftOut, paidBy(kept, ofBill), returns);
    if (isDiffKind(doc.kind)) takeOffKept(parts, kept);
    return { doc, parts, asKept: false, isOfEarlierBill, isVoid };
  });
  settleReturnedBills(
    worked.filter((w) => w.doc.docType === 'RETURN'),
    book,
    source,
    keptOf,
  );

  const rules = new Map<string, Map<string, { rule: Rule; docs: Unpriced[] }>>();
  for (const { doc, parts, isOfEarlierBill } of worked) {
    const all = [...parts].flatMap(([empId, own]) => [...own.values()].map((p) => ({ empId, p })));
    const changed = isDiffKind(doc.kind) ? all.filter(({ p }) => !isZero(p) || p.hasNewItem) : all;
    // One row stays also when nothing changed: it holds the new revision number. Without it (see quietDocs) the paper is
    // looked at again every month.
    for (const { empId, p } of changed.length ? changed : all.slice(0, 1)) {
      let own = rules.get(empId);
      if (!own) rules.set(empId, (own = new Map()));
      let entry = own.get(p.rule.key);
      if (!entry) own.set(p.rule.key, (entry = { rule: p.rule, docs: [] }));
      const { docType, docId, accYear, refno, date, branchId, revision, kind } = doc;
      const { salesmenCount, value, qty, amount, profit, noCost } = p;
      entry.docs.push({
        docType,
        docId,
        accYear,
        refno,
        date,
        branchId,
        revision,
        kind, // the paper
        salesmenCount,
        value,
        qty,
        amount,
        profit,
        noCost, // his part of it
        commission: p.rule.paidRate ? correction(p) : null,
        items: p.keptItems ?? [...p.items].map(keptItem),
        isOfEarlierBill,
        hasNewItem: Boolean(p.hasNewItem),
      });
    }
  }

  // Nothing but corrections without a figure or a new item, and no minus from last month: he is not in this month. What such
  // a paper left out was listed with its own month.
  const quietDocs = new Set<string>();
  for (const [empId, own] of rules) {
    const docs = [...own.values()].flatMap((e) => e.docs);
    if (
      source.broughtFwd.has(empId) ||
      !docs.every((d) => isDiffKind(d.kind) && isZero(d) && !d.hasNewItem)
    ) {
      continue;
    }
    rules.delete(empId);
    for (const d of docs) quietDocs.add(d.docId);
  }

  const empIds = new Set([...rules.keys(), ...source.broughtFwd.keys()]);
  const salesmen = [...empIds].map((empId): EmpResult => {
    const priced = [...(rules.get(empId)?.values() ?? [])]
      .map((e) => priceRule(empId, e.rule, e.docs))
      .sort(byRule);
    const broughtFwd = source.broughtFwd.get(empId) ?? ZERO;
    const e = source.employees.get(empId);
    return {
      empId,
      name: e?.name ?? '',
      branchId: e?.branchId ?? null,
      ...sumOf(priced, broughtFwd),
      rules: priced,
    };
  });
  salesmen.sort((a, b) => cmp(a.name, b.name) || cmp(a.empId, b.empId));
  return {
    salesmen,
    leftOut: leftOut.filter((l) => !quietDocs.has(l.docId)),
    clashes: [...book.clashes].sort(),
    withoutItems: [...withoutItems.values()].sort(
      (a, b) => cmp(a.refno, b.refno) || cmp(a.branchId, b.branchId),
    ),
  };
}

function sumOf(rules: readonly RuleResult[], broughtFwd: Dec) {
  const docs = rules.flatMap((r) => r.docs);
  const amountOf = (isIn: (kind: DocKind) => boolean): Dec =>
    r2(docs.filter((d) => isIn(d.kind)).reduce((sum, d) => sum.plus(d.amount), ZERO));
  const commission = rules.reduce((sum, r) => sum.plus(r.commission), ZERO);
  const due = commission.plus(broughtFwd);
  const bills = docs.filter(
    (d) => d.docType === 'BILL' && (d.kind === 'SALE' || d.kind === 'LATE'),
  );
  return {
    billCount: new Set(bills.map((d) => d.docId)).size,
    sales: amountOf((k) => k === 'SALE'),
    returns: amountOf((k) => k === 'RETURN'),
    earlier: amountOf((k) => k !== 'SALE' && k !== 'RETURN'),
    commission,
    broughtFwd,
    payable: Prisma.Decimal.max(due, ZERO),
    carry: Prisma.Decimal.min(due, ZERO),
  };
}
