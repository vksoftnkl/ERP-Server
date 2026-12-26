import type { Prisma } from '@prisma/client';

export const COUPON_REPORT_MENU_ID = 331;

/** Refusals of this report. CPNREP_RIGHT_VIEW and CPNREP_RIGHT_EXPORT come from assertMenuRight. */
export const COUPON_REPORT_ERROR = {
  DATES: 'CPNREP_DATES',
} as const;

/** Coupons NexERP makes by itself: many hidden batches, one row in the report. */
export const HIDDEN_ROWS = {
  QUICK: 'Quick Coupon',
  BIRTHDAY: 'Birthday Coupon',
  WEDDING: 'Wedding Coupon',
} as const;

export type HiddenRowKey = keyof typeof HIDDEN_ROWS;

/** FIRST = first bill with us, BEFORE = came before, NO_NAME = walk-in customer. */
export type CustomerKind = 'FIRST' | 'BEFORE' | 'NO_NAME';

/**
 * Where a bill's cost comes from when a line was sold without stock cost. PRICE = the cost price on the bill line was
 * used; NONE = a line has no cost price either, so its cost is 0 and the gain too high; null = all from the stock.
 */
export type CostFrom = 'PRICE' | 'NONE' | null;

type Dec = Prisma.Decimal;

// ─── what the database answers ────────────────────────────────────────────────

/** The money of some uses: `cost` leaves the free gifts out. */
export interface Figures {
  sales: Dec;
  discount: Dec;
  cost: Dec;
  gifts: Dec;
}

/** The uses of one coupon at one branch. */
export interface UseGroup extends Figures {
  rowKey: string;
  branchId: string;
  used: number;
}

export interface NumberCount {
  rowKey: string;
  made: number;
  given: number;
}

/** Printing and messages of one coupon, all branches together. */
export interface ExtraCost {
  rowKey: string;
  amount: Dec;
}

export interface CouponName {
  rowKey: string;
  name: string;
  season: string | null;
}

export interface BillFigures extends Figures {
  billId: string;
  accYear: string;
  /** YYYY-MM-DD */
  date: string;
  billNo: string | null;
  branchId: string;
  customer: string;
  customerKind: CustomerKind;
  /** More than one number of this row on the bill: joined with ", ". */
  couponNo: string;
  used: number;
  costFrom: CostFrom;
}

export interface BranchName {
  branchId: string;
  name: string;
}

// ─── what the screen gets: money as text with 2 decimals, counts as numbers ───

export interface FilterPayload {
  seasons: string[];
  branches: BranchName[];
}

export interface CouponRowCounts {
  made: number;
  given: number;
  used: number;
  /** One decimal. Null when none was given: shown as "-". */
  usedPerc: number | null;
}

export interface MoneyFigures {
  sales: string;
  discount: string;
  cost: string;
  gifts: string;
  printMessage: string;
  gain: string;
}

export type SummaryTotal = CouponRowCounts & MoneyFigures;
export type SummaryRow = CouponName & SummaryTotal;

export interface SummaryPayload {
  tiles: Pick<
    SummaryTotal,
    'given' | 'used' | 'usedPerc' | 'sales' | 'discount' | 'gifts' | 'gain'
  >;
  rows: SummaryRow[];
  total: SummaryTotal;
}

/** `branchId` null = the line "Not used yet", which carries the printing and message cost. */
export type BranchRow = MoneyFigures & { branchId: string | null; name: string; used: number };

export interface CustomerRow {
  kind: CustomerKind;
  name: string;
  bills: number;
  sales: string;
  averageBill: string;
}

export interface BillRow {
  billId: string;
  accYear: string;
  date: string;
  billNo: string | null;
  branchId: string;
  branch: string;
  customer: string;
  couponNo: string;
  sales: string;
  discount: string;
  cost: string;
  gifts: string;
  profit: string;
  costFrom: CostFrom;
}

export interface DetailPayload extends CouponName {
  /** Bills by costFrom: PRICE and NONE. */
  gain: MoneyFigures & {
    bills: number;
    averageBill: string;
    costPriceBills: number;
    noCostBills: number;
  };
  branches: BranchRow[];
  customers: CustomerRow[];
  bills: BillRow[];
  billCount: number;
}
