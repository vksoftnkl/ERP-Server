import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { ddmmyyyy } from '../../txn-date/business-day';
import {
  isFixedRule,
  type DocResult,
  type EmpResult,
  type LeftOut,
  type RuleResult,
  type WithoutItems,
} from './salesman-commission.engine';
import type { PaperNames } from './salesman-commission.sql';
import {
  LEFT_OUT_KINDS,
  type BillRow,
  type LeftOutKind,
  type LeftOutTotal,
  type RuleRow,
  type SalesmanRow,
  type StatementNote,
  type Totals,
} from './types/salesman-commission.types';

/** From figures to what the screen, the paper and Excel show. */
type Dec = Prisma.Decimal;
const ZERO = new Prisma.Decimal(0);
/** "0.00", never "-0.00". */
export const money = (v: Dec): string => {
  const text = v.toFixed(2);
  return text === '-0.00' ? '0.00' : text;
};
const plain = (v: Dec): string => v.toDecimalPlaces(3, Prisma.Decimal.ROUND_HALF_UP).toString();
/** 108500 → "1,08,500" */
const indian = (v: Dec): string =>
  new Intl.NumberFormat('en-IN', { maximumFractionDigits: 3 }).format(v.toNumber());

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
/** 2026-12-01 → "December 2026" */
export const monthLabel = (month: string): string =>
  `${MONTHS[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;

const RULE_WORD: Record<RuleResult['ruleKind'], string> = {
  ITEM: 'Item',
  BRAND: 'Brand',
  SECTION: 'Section',
  GROUP: 'Item group',
  MANUAL: 'Group',
  ALL: 'All Items',
  CARD: 'Employee card',
};

const ruleText = (r: RuleResult): string =>
  r.ruleKind === 'ALL' || r.ruleKind === 'CARD'
    ? RULE_WORD[r.ruleKind]
    : `${RULE_WORD[r.ruleKind]} ${r.targetName ?? ''}`.trim();

const countsQty = (r: RuleResult): boolean => r.targetType === 'QTY';
const qtyUnit = (r: RuleResult): string => r.unitName ?? 'units';
const cardByBill = (r: RuleResult): boolean => r.ruleKind === 'CARD' && r.commType === 'AMOUNT';

function slabText(r: RuleResult): string {
  if (r.isCorrection) {
    if (r.rate.isZero()) return 'earlier month, nothing was paid';
    return isFixedRule(r)
      ? 'earlier month, what was paid stays'
      : 'earlier month, at the rate paid';
  }
  if (r.ruleKind === 'CARD') return '';
  if (r.ruleKind === 'MANUAL') {
    if (!r.slabFrom) return 'target not reached';
    return `target ${indian(r.slabFrom)} ${r.commission.isZero() ? 'not reached' : 'reached'}`;
  }
  if (!r.slabFrom) return 'target not reached';
  return r.slabTo
    ? `${indian(r.slabFrom)} to ${indian(r.slabTo)}`
    : `${indian(r.slabFrom)} and above`;
}

/** "2.00 %", "₹ 1.50 each", "₹ 500.00 once", "₹ 10.00 a bill" */
function rateText(r: RuleResult): string {
  if (!r.commType) return 'no commission';
  const rate = r.rate.toFixed(Math.max(2, r.rate.decimalPlaces()));
  if (r.commType === 'PERCENT') return `${rate} %`;
  if (cardByBill(r)) return `₹ ${rate} a bill`;
  return r.targetType === 'QTY' && r.ruleKind !== 'MANUAL' ? `₹ ${rate} each` : `₹ ${rate} once`;
}

/** What was sold without a cost shows cost 0 and profit 0. */
export const costOf = (f: { amount: Dec; profit: Dec; noCost: Dec }) => ({
  cost: money(f.amount.minus(f.noCost).minus(f.profit)),
  profit: money(f.profit),
});

export function ruleRow(r: RuleResult, canSeeCost: boolean): RuleRow {
  const counted =
    countsQty(r) || cardByBill(r) ? r.qty : r.targetType === 'PROFIT' ? r.profit : r.amount;
  const isMoney = !countsQty(r) && !cardByBill(r);
  // A Profit rule says the profit with its rate, its slab and what it counted.
  const isHidden = r.targetType === 'PROFIT' && !canSeeCost;
  return {
    empId: r.empId,
    schemeId: r.schemeId,
    schemeName: r.schemeName,
    ruleKind: r.ruleKind,
    targetName: r.targetName,
    ruleText: ruleText(r),
    targetType: r.targetType,
    commissionType: r.commType,
    netSales: money(r.amount),
    ...(isHidden
      ? {}
      : {
          counted: isMoney ? money(counted) : plain(counted),
          countedUnit: isMoney ? '' : cardByBill(r) ? 'bills' : qtyUnit(r),
          slabText: slabText(r),
          rate: r.rate.toString(),
          rateText: rateText(r),
        }),
    isCorrection: r.isCorrection,
    commission: money(r.commission),
    ...(canSeeCost ? costOf(r) : {}),
  };
}

const netOf = (e: EmpResult): Dec => e.sales.plus(e.returns).plus(e.earlier);

export const salesmanRow = (
  e: EmpResult,
  branchNames: ReadonlyMap<string, string>,
): SalesmanRow => ({
  empId: e.empId,
  name: e.name,
  branchId: e.branchId,
  branchName: branchNames.get(e.branchId ?? '') ?? null,
  billCount: e.billCount,
  sales: money(e.sales),
  returns: money(e.returns),
  earlier: money(e.earlier),
  net: money(netOf(e)),
  commission: money(e.commission),
  broughtForward: money(e.broughtFwd),
  payable: money(e.payable),
  carry: money(e.carry),
});

export function totalsOf(emps: readonly EmpResult[]): Totals {
  const sum = (of: (e: EmpResult) => Dec): string =>
    money(emps.reduce((total, e) => total.plus(of(e)), ZERO));
  return {
    salesmen: emps.length,
    sales: sum((e) => e.sales),
    returns: sum((e) => e.returns),
    earlier: sum((e) => e.earlier),
    net: sum(netOf),
    commission: sum((e) => e.commission),
    broughtForward: sum((e) => e.broughtFwd),
    payable: sum((e) => e.payable),
    carry: sum((e) => e.carry),
  };
}

// ─── bills ────────────────────────────────────────────────────────────────────

function whatText(d: DocResult, ofBill: string | null): string {
  const paper = `${d.docType === 'BILL' ? 'Bill' : 'Return'} of ${ddmmyyyy(d.date).slice(0, 5)}`;
  switch (d.kind) {
    case 'SALE':
      return d.salesmenCount > 1 ? `Sale, ${d.salesmenCount} salesmen` : 'Sale';
    case 'RETURN':
      return ofBill ? `Return of ${ofBill}` : 'Return without a bill';
    case 'LATE':
      return `${paper}, came late`;
    case 'CHANGE':
      return `${paper}, changed`;
    case 'CANCEL':
      return `${paper}, cancelled`;
  }
}

/** A changed paper with the same figures: kept for its revision, nothing to show. */
export const isQuiet = (d: DocResult): boolean =>
  d.kind === 'CHANGE' &&
  d.value.isZero() &&
  d.amount.isZero() &&
  d.qty.isZero() &&
  d.commission.isZero();

/** A rule row that holds nothing but such papers. */
export const isQuietRule = (r: RuleResult): boolean =>
  r.isCorrection &&
  r.commission.isZero() &&
  r.amount.isZero() &&
  r.qty.isZero() &&
  r.profit.isZero();

export function billRow(
  r: RuleResult,
  d: DocResult,
  names: {
    papers: ReadonlyMap<string, PaperNames>;
    employees: ReadonlyMap<string, { name: string }>;
    branches: ReadonlyMap<string, string>;
  },
  canSeeCost: boolean,
): BillRow {
  const paper = names.papers.get(d.docId);
  return {
    empId: r.empId,
    docType: d.docType,
    docId: d.docId,
    accYear: d.accYear,
    date: d.date,
    refno: d.refno,
    branchName: names.branches.get(d.branchId) ?? null,
    customer: paper?.customer ?? null,
    kind: d.kind,
    what: whatText(d, paper?.ofBill ?? null),
    ofBill: paper?.ofBill ?? null,
    schemeId: r.schemeId,
    schemeName: r.schemeName,
    ruleText: ruleText(r),
    isCorrection: r.isCorrection,
    value: money(d.value),
    salesmenCount: d.salesmenCount,
    otherSalesmen: [...new Set(paper?.salesmen ?? [])].flatMap((id) =>
      id === r.empId ? [] : (names.employees.get(id)?.name ?? []),
    ),
    share: money(d.amount),
    qtyShare: countsQty(r) ? plain(d.qty) : null,
    qtyUnit: countsQty(r) ? qtyUnit(r) : null,
    commission: money(d.commission),
    ...(canSeeCost ? costOf(d) : {}),
  };
}

// ─── left out ─────────────────────────────────────────────────────────────────

export const LEFT_OUT_REASON: Record<LeftOutKind, string> = {
  NO_SALESMAN: 'No salesman on the bill',
  NO_COST: 'No cost, so no commission on profit',
  NO_FACTOR: 'Size of the unit not known, so the qty is not counted',
  NO_RATE: 'Has Commission is ticked on the employee card, type or value is empty',
};

const many = (n: number, one: string): string => `${n} ${n === 1 ? one : `${one}s`}`;
const leftOutText = (kind: LeftOutKind, n: number, value: Dec): string => {
  const amount = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value.toNumber());
  const [have, is, earn] = n === 1 ? ['has', 'it', 'earns'] : ['have', 'they', 'earn'];
  switch (kind) {
    case 'NO_SALESMAN':
      return `${many(n, 'posted bill')} ${have} no salesman: ${amount} is not in this statement.`;
    case 'NO_COST':
      return `${many(n, 'line')} ${have} no cost, so ${is} ${earn} nothing on profit.`;
    case 'NO_FACTOR':
      return `${many(n, 'line')} ${have} a unit without a size, so the qty is not counted.`;
    case 'NO_RATE':
      return `${many(n, 'bill')} fell to an employee card without a commission type or value: ${amount} ${earn === 'earn' ? 'earns' : earn} nothing.`;
  }
};

/** What an approval keeps of the left out list: enough to show it by branch and by salesman. */
export interface LeftOutSum {
  kind: LeftOutKind;
  /** The shop of the paper. */
  branchId: string;
  empIds: string[];
  count: number;
  value: string;
}

export function sumLeftOut(list: readonly LeftOut[]): LeftOutSum[] {
  const sums = new Map<string, Omit<LeftOutSum, 'value'> & { value: Dec }>();
  for (const l of list) {
    const empIds = [...l.empIds].sort();
    const key = [l.kind, l.branchId, ...empIds].join('|');
    const sum = sums.get(key) ?? {
      kind: l.kind,
      branchId: l.branchId,
      empIds,
      count: 0,
      value: ZERO,
    };
    sums.set(key, { ...sum, count: sum.count + 1, value: sum.value.plus(l.value) });
  }
  return [...sums.entries()]
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(([, s]) => ({ ...s, value: money(s.value) }));
}

/** Who sees what: a paper without a salesman belongs to its shop, the rest to the salesmen named on it. */
export interface Seen {
  /** Null = every branch. */
  branchId: string | null;
  isSeen: (empId: string) => boolean;
}

export const seesLeftOut = (l: Pick<LeftOut, 'branchId' | 'empIds'>, seen: Seen): boolean =>
  l.empIds.length === 0
    ? !seen.branchId || l.branchId === seen.branchId
    : l.empIds.some(seen.isSeen);

export function leftOutTotals(sums: readonly LeftOutSum[], seen: Seen): LeftOutTotal[] {
  return LEFT_OUT_KINDS.flatMap((kind) => {
    const own = sums.filter((s) => s.kind === kind && seesLeftOut(s, seen));
    const count = own.reduce((n, s) => n + s.count, 0);
    if (count === 0) return [];
    const value = own.reduce((sum, s) => sum.plus(s.value), ZERO);
    return [{ kind, count, value: money(value), text: leftOutText(kind, count, value) }];
  });
}

/** Bills kept without their items, of the salesmen shown. Two shops can have the same bill number. */
export function withoutItemsNote(
  all: readonly WithoutItems[],
  seen: Seen,
  branches: ReadonlyMap<string, string>,
): StatementNote[] {
  const own = all.filter((w) => seesLeftOut(w, seen));
  if (own.length === 0) return [];
  const nameOf = (w: WithoutItems): string => {
    const shop = branches.get(w.branchId);
    return shop ? `${w.refno} (${shop})` : w.refno;
  };
  const names = `${own.slice(0, 5).map(nameOf).join(', ')}${own.length > 5 ? ` and ${own.length - 5} more` : ''}`;
  const text = `The items of ${names} were not kept with the approved month. Returns and changes are worked out by the item card and the schemes of today: please check them.`;
  return [{ code: 'ITEMS_NOT_KEPT', text }];
}

/** A fingerprint of the whole company's figures. Approve works them out again and compares. */
export function figuresKey(
  month: string,
  emps: readonly EmpResult[],
  leftOut: readonly LeftOutSum[],
): string {
  const figures = emps
    .map((e) => [
      e.empId,
      e.billCount,
      ...[e.sales, e.returns, e.earlier, e.commission, e.broughtFwd].map(String),
      e.rules
        .map((r) =>
          [
            r.schemeId,
            r.ruleKind,
            r.targetId,
            r.qty,
            r.amount,
            r.profit,
            r.slabFrom,
            r.isCorrection,
            r.rate,
            r.commission,
            r.docs.length,
          ]
            .map(String)
            .join('|'),
        )
        .sort(),
    ])
    .sort((a, b) => (String(a[0]) < String(b[0]) ? -1 : 1));
  return createHash('sha256')
    .update(JSON.stringify([month, figures, leftOut]))
    .digest('hex');
}
