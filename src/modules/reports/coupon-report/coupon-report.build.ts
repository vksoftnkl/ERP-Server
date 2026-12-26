import { Prisma } from '@prisma/client';
import {
  type BillFigures,
  type BillRow,
  type BranchName,
  type BranchRow,
  type CouponName,
  type CouponRowCounts,
  type CustomerKind,
  type CustomerRow,
  type DetailPayload,
  type ExtraCost,
  type Figures,
  type MoneyFigures,
  type NumberCount,
  type SummaryPayload,
  type SummaryRow,
  type SummaryTotal,
  type UseGroup,
} from './types/coupon-report.types';

type Dec = Prisma.Decimal;
const D0 = new Prisma.Decimal(0);

const CUSTOMER_ROWS: Array<[CustomerKind, string]> = [
  ['FIRST', 'First bill with us'],
  ['BEFORE', 'Came before'],
  ['NO_NAME', 'No name on the bill'],
];

const money = (v: Dec): string => v.toFixed(2);

export function sumFigures(rows: readonly Figures[]): Figures {
  const sum = (key: keyof Figures): Dec => rows.reduce((t, r) => t.plus(r[key]), D0);
  return { sales: sum('sales'), discount: sum('discount'), cost: sum('cost'), gifts: sum('gifts') };
}

export function usedPerc(used: number, given: number): number | null {
  if (given === 0) return null;
  return new Prisma.Decimal(used).times(100).dividedBy(given).toDecimalPlaces(1).toNumber();
}

function moneyOf(f: Figures, printMessage: Dec): MoneyFigures {
  return {
    sales: money(f.sales),
    discount: money(f.discount),
    cost: money(f.cost),
    gifts: money(f.gifts),
    printMessage: money(printMessage),
    gain: money(f.sales.minus(f.cost).minus(f.gifts).minus(printMessage)),
  };
}

const average = (sales: Dec, bills: number): string => money(bills ? sales.dividedBy(bills) : D0);

/** The order of "By branch": most used first. */
function inBranchOrder<T extends { branchId: string; used: number }>(
  groups: readonly T[],
  names: ReadonlyMap<string, string>,
): T[] {
  const name = (g: T): string => names.get(g.branchId) ?? '';
  return [...groups].sort(
    (a, b) =>
      b.used - a.used || name(a).localeCompare(name(b)) || a.branchId.localeCompare(b.branchId),
  );
}

/** Divides an amount over the branches by Used; the last branch takes the rounding rest. `groups` in branch order. */
export function shareByUsed(
  amount: Dec,
  groups: ReadonlyArray<{ branchId: string; used: number }>,
): Map<string, Dec> {
  const used = groups.reduce((t, g) => t + g.used, 0);
  let left = amount;
  return new Map(
    groups.map((g, i) => {
      const part =
        i === groups.length - 1
          ? left
          : amount.times(g.used).dividedBy(used).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      left = left.minus(part);
      return [g.branchId, part];
    }),
  );
}

/**
 * One coupon, for the branches the user asked for. `groups` are its uses at EVERY branch: a branch's part of the
 * printing and message cost is the same here as in "By branch" of the whole company. A cost of a coupon that nobody
 * used yet belongs to no branch, so only the whole company shows it.
 */
function couponPart(
  groups: readonly UseGroup[],
  extra: Dec,
  branchIds: readonly string[] | null,
  names: ReadonlyMap<string, string>,
) {
  const ordered = inBranchOrder(groups, names);
  const shares = shareByUsed(extra, ordered);
  const shown = ordered.filter((g) => !branchIds || branchIds.includes(g.branchId));
  const printMessage = branchIds
    ? shown.reduce((t, g) => t.plus(shares.get(g.branchId) ?? D0), D0)
    : extra;
  return { shown, shares, printMessage };
}

export interface SummaryInput {
  groups: UseGroup[];
  counts: NumberCount[];
  extras: ExtraCost[];
  names: ReadonlyMap<string, CouponName>;
  branches: BranchName[];
  /** Null = the whole company. */
  branchIds: string[] | null;
}

/** One row per coupon that has something to show in the period. */
export function buildSummary(input: SummaryInput): SummaryPayload {
  const branchNames = new Map(input.branches.map((b) => [b.branchId, b.name]));
  const counts = new Map(input.counts.map((c) => [c.rowKey, c]));
  const extras = new Map(input.extras.map((e) => [e.rowKey, e.amount]));
  const keys = new Set([...input.groups, ...input.counts, ...input.extras].map((r) => r.rowKey));

  const parts = [...keys].flatMap((rowKey) => {
    const name = input.names.get(rowKey);
    if (!name) return [];
    const { shown, printMessage } = couponPart(
      input.groups.filter((g) => g.rowKey === rowKey),
      extras.get(rowKey) ?? D0,
      input.branchIds,
      branchNames,
    );
    const made = counts.get(rowKey)?.made ?? 0;
    const given = counts.get(rowKey)?.given ?? 0;
    const used = shown.reduce((t, g) => t + g.used, 0);
    if (made + given + used === 0 && printMessage.isZero()) return [];
    return [{ name, made, given, used, figures: sumFigures(shown), printMessage }];
  });
  parts.sort(
    (a, b) => b.used - a.used || b.given - a.given || a.name.name.localeCompare(b.name.name),
  );

  const countsOf = (p: { made: number; given: number; used: number }): CouponRowCounts => ({
    made: p.made,
    given: p.given,
    used: p.used,
    usedPerc: usedPerc(p.used, p.given),
  });
  const rows = parts.map(
    (p): SummaryRow => ({ ...p.name, ...countsOf(p), ...moneyOf(p.figures, p.printMessage) }),
  );
  const add = (key: 'made' | 'given' | 'used'): number => parts.reduce((t, p) => t + p[key], 0);
  const total: SummaryTotal = {
    ...countsOf({ made: add('made'), given: add('given'), used: add('used') }),
    ...moneyOf(
      sumFigures(parts.map((p) => p.figures)),
      parts.reduce((t, p) => t.plus(p.printMessage), D0),
    ),
  };
  return {
    tiles: {
      given: total.given,
      used: total.used,
      usedPerc: total.usedPerc,
      sales: total.sales,
      discount: total.discount,
      gifts: total.gifts,
      gain: total.gain,
    },
    rows,
    total,
  };
}

export interface DetailInput {
  coupon: CouponName;
  /** Newest first, every branch. */
  bills: BillFigures[];
  extra: Dec;
  branches: BranchName[];
  branchIds: string[] | null;
  /** Null = every bill. */
  maxBills: number | null;
}

/** The lower half of the screen. Every table is added up from the same bills, so they always agree. */
export function buildDetail(input: DetailInput): DetailPayload {
  const { coupon, extra, branchIds } = input;
  const names = new Map(input.branches.map((b) => [b.branchId, b.name]));
  const { shown, shares, printMessage } = couponPart(
    byBranch(coupon.rowKey, input.bills),
    extra,
    branchIds,
    names,
  );
  const bills = input.bills.filter((b) => !branchIds || branchIds.includes(b.branchId));
  const all = sumFigures(bills);

  const branches: BranchRow[] = shown.map((g) => ({
    branchId: g.branchId,
    name: names.get(g.branchId) ?? '',
    used: g.used,
    ...moneyOf(g, shares.get(g.branchId) ?? D0),
  }));
  if (shown.length === 0 && !printMessage.isZero()) {
    branches.push({
      branchId: null,
      name: 'Not used yet',
      used: 0,
      ...moneyOf(sumFigures([]), printMessage),
    });
  }

  const listed = input.maxBills === null ? bills : bills.slice(0, input.maxBills);
  return {
    ...coupon,
    gain: {
      bills: bills.length,
      averageBill: average(all.sales, bills.length),
      costPriceBills: bills.filter((b) => b.costFrom === 'PRICE').length,
      noCostBills: bills.filter((b) => b.costFrom === 'NONE').length,
      ...moneyOf(all, printMessage),
    },
    branches,
    customers: customerRows(bills),
    bills: listed.map((b) => billRow(b, names)),
    billCount: bills.length,
  };
}

function byBranch(rowKey: string, bills: readonly BillFigures[]): UseGroup[] {
  const groups = new Map<string, BillFigures[]>();
  for (const b of bills) {
    const own = groups.get(b.branchId);
    if (own) own.push(b);
    else groups.set(b.branchId, [b]);
  }
  return [...groups].map(([branchId, own]) => ({
    rowKey,
    branchId,
    used: own.reduce((t, b) => t + b.used, 0),
    ...sumFigures(own),
  }));
}

/** "No name on the bill" only when there is one. */
function customerRows(bills: readonly BillFigures[]): CustomerRow[] {
  return CUSTOMER_ROWS.flatMap(([kind, name]) => {
    const own = bills.filter((b) => b.customerKind === kind);
    if (kind === 'NO_NAME' && own.length === 0) return [];
    const { sales } = sumFigures(own);
    return [
      {
        kind,
        name,
        bills: own.length,
        sales: money(sales),
        averageBill: average(sales, own.length),
      },
    ];
  });
}

function billRow(b: BillFigures, names: ReadonlyMap<string, string>): BillRow {
  return {
    billId: b.billId,
    accYear: b.accYear,
    date: b.date,
    billNo: b.billNo,
    branchId: b.branchId,
    branch: names.get(b.branchId) ?? '',
    customer: b.customer,
    couponNo: b.couponNo,
    sales: money(b.sales),
    discount: money(b.discount),
    cost: money(b.cost),
    gifts: money(b.gifts),
    profit: money(b.sales.minus(b.cost).minus(b.gifts)),
    costFrom: b.costFrom,
  };
}
