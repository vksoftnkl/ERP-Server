import type { SalesErrorDetail } from 'src/common/types/module-api.types';

/** fixed.menu_master 333 "Salesman Commission" (Sales Reports): VIEW, PRINT, EXPORT, POST = approve, OVERRIDE = cost and profit. */
export const SALESMAN_COMMISSION_MENU_ID = 333;

/**
 * Every refusal of the statement carries one of these as `errors[].code`, worded in prisma/seed/Error_Messages.json. The
 * rights codes are SMC_RIGHT_<RIGHT>; a branch the user may not see is AUTH_BRANCH_NOT_ALLOWED.
 */
export enum SalesmanCommissionErrorCode {
  /** No company sent, or not the login's company. */
  COMPANY_REQUIRED = 'SMC_COMPANY_REQUIRED',
  /** params month */
  MONTH_OPEN = 'SMC_MONTH_OPEN',
  /** params month: the one to approve first. */
  MONTH_ORDER = 'SMC_MONTH_ORDER',
  /** params month: no paper and nothing brought forward. */
  NO_BILLS = 'SMC_NO_BILLS',
  /** params month */
  ALREADY_APPROVED = 'SMC_ALREADY_APPROVED',
  SHOPS_UNCHECKED = 'SMC_SHOPS_UNCHECKED',
  FIGURES_CHANGED = 'SMC_FIGURES_CHANGED',
  HEAD_OFFICE_ONLY = 'SMC_HEAD_OFFICE_ONLY',
  OFFLINE = 'SMC_OFFLINE',
}

export interface SalesmanCommissionErrorDetail extends SalesErrorDetail {
  /** Fills the {name} places of the message (common/error-wording). */
  params?: Record<string, string | number>;
  /** Picks the statement's words for a code the scheme screen has too. */
  screen?: 'STATEMENT';
}

export type RuleKind = 'ITEM' | 'BRAND' | 'SECTION' | 'GROUP' | 'ALL' | 'MANUAL' | 'CARD';
export type TargetType = 'QTY' | 'AMOUNT' | 'PROFIT';
export type CommType = 'PERCENT' | 'AMOUNT';
export type DocType = 'BILL' | 'RETURN';
export type DocKind = 'SALE' | 'RETURN' | 'LATE' | 'CHANGE' | 'CANCEL';
export const LEFT_OUT_KINDS = ['NO_SALESMAN', 'NO_COST', 'NO_FACTOR', 'NO_RATE'] as const;
export type LeftOutKind = (typeof LEFT_OUT_KINDS)[number];
/** RUNNING = the month is not over yet, OPEN = over and not approved. */
export type MonthStatus = 'RUNNING' | 'OPEN' | 'APPROVED';
/** What `schemeId` of a request and of `schemes[]` says for the employee card. */
export const CARD_SCHEME = 'CARD';

// ─── answers ──────────────────────────────────────────────────────────────────
// Money and qty are text. Keys marked `?` with "cost right" are left out without the Override right.

export interface MonthOption {
  /** The 1st of the month, YYYY-MM-DD. */
  month: string;
  label: string;
  status: MonthStatus;
}

export interface FilterPayload {
  months: MonthOption[];
  /** The month the screen opens with: the one to approve next. */
  defaultMonth: string;
  branches: { branchId: string; name: string }[];
  salesmen: {
    empId: string;
    name: string;
    code: string | null;
    branchId: string | null;
    branchName: string | null;
  }[];
  canApprove: boolean;
  canSeeCost: boolean;
  canPrint: boolean;
  canExport: boolean;
}

export interface Totals {
  salesmen: number;
  sales: string;
  returns: string;
  earlier: string;
  net: string;
  commission: string;
  broughtForward: string;
  payable: string;
  carry: string;
}

export interface SalesmanRow {
  empId: string;
  name: string;
  branchId: string | null;
  branchName: string | null;
  billCount: number;
  sales: string;
  returns: string;
  earlier: string;
  net: string;
  commission: string;
  broughtForward: string;
  payable: string;
  carry: string;
}

export interface RuleRow {
  empId: string;
  /** Null for the employee card. */
  schemeId: string | null;
  schemeName: string;
  ruleKind: RuleKind;
  targetName: string | null;
  /** "Brand ZT-GOLD OIL" */
  ruleText: string;
  targetType: TargetType | null;
  commissionType: CommType | null;
  netSales: string;
  /** What the slab looks at. With the four below left out for a Profit rule without the cost right. */
  counted?: string;
  /** '' for rupees. */
  countedUnit?: string;
  slabText?: string;
  rate?: string;
  rateText?: string;
  /** Changed and cancelled papers of approved months, and returns of their bills, at the rate that was paid. */
  isCorrection: boolean;
  commission: string;
  /** cost right */
  cost?: string;
  /** cost right */
  profit?: string;
}

export interface LeftOutTotal {
  kind: LeftOutKind;
  count: number;
  value: string;
  text: string;
}

export interface StatementNote {
  code: 'EARLIER_MONTH_OPEN' | 'SCHEMES_CLASH' | 'APPROVED_TWICE' | 'ITEMS_NOT_KEPT';
  text: string;
}

export interface SummaryPayload {
  companyId: string;
  month: string;
  label: string;
  status: MonthStatus;
  approvedOn: string | null;
  approvedBy: string | null;
  /** Send it back with `approve`. Null for an approved month. */
  figuresKey: string | null;
  /** May this user approve this month now, and if not why (the tip of the button). */
  approve: { allowed: boolean; code: string | null; reason: string | null };
  canSeeCost: boolean;
  totals: Totals;
  salesmen: SalesmanRow[];
  rules: RuleRow[];
  leftOut: LeftOutTotal[];
  warnings: StatementNote[];
}

export interface BillRow {
  empId: string;
  docType: DocType;
  docId: string;
  accYear: string;
  date: string;
  refno: string | null;
  branchName: string | null;
  customer: string | null;
  kind: DocKind;
  /** The What column: "Sale, 2 salesmen", "Return of D1/00455", "Bill of 30/11, came late". */
  what: string;
  /** A return's bill number. */
  ofBill: string | null;
  schemeId: string | null;
  schemeName: string;
  ruleText: string;
  /** The same as on its rule line. */
  isCorrection: boolean;
  value: string;
  salesmenCount: number;
  otherSalesmen: string[];
  share: string;
  /** Null when the rule does not count qty. */
  qtyShare: string | null;
  qtyUnit: string | null;
  commission: string;
  /** cost right */
  cost?: string;
  /** cost right */
  profit?: string;
}

export interface DetailPayload {
  month: string;
  label: string;
  status: MonthStatus;
  /** Null when he has nothing in this month, or may not be seen by this user. */
  salesman: { empId: string; name: string; branchName: string | null } | null;
  schemes: { schemeId: string; name: string }[];
  rows: BillRow[];
  totals: { rows: number; share: string; commission: string; cost?: string; profit?: string };
}

export interface LeftOutRow {
  kind: LeftOutKind;
  reason: string;
  docType: DocType;
  docId: string;
  accYear: string;
  date: string;
  refno: string | null;
  branchName: string | null;
  customer: string | null;
  /** Null when the whole bill is left out. */
  item: string | null;
  salesman: string | null;
  value: string;
}

export interface LeftOutPayload {
  month: string;
  label: string;
  rows: LeftOutRow[];
  totals: LeftOutTotal[];
  rowCount: number;
  /** True: only the first rows are here, `export` has them all. */
  truncated: boolean;
  /** Set for an approved month: the list is made today. */
  note: string | null;
}

export interface ShopRow {
  branchId: string;
  name: string;
  /** The last posted bill up to the end of the month; null = none in this and the last accounting year. */
  lastBillDate: string | null;
  /** When the newest bill of the month reached this server, ISO with +05:30; null = not known. */
  lastReceived: string | null;
  billCount: number;
  /** Days from the last bill to the end of the month; null without a bill. */
  quietDays: number | null;
}

export interface ShopsPayload {
  month: string;
  label: string;
  shops: ShopRow[];
}

export interface ApprovePayload {
  monthId: string;
  approvedOn: string;
  totals: Totals;
}

/** Everything Excel or the paper shows. */
export interface ExportPayload extends SummaryPayload {
  companyName: string;
  branchName: string | null;
  /** cost right: of all rows of `bills`, before each was rounded. */
  billTotals?: { cost: string; profit: string };
  bills: (BillRow & { salesman: string })[];
  leftOutRows: LeftOutRow[];
  leftOutNote: string | null;
}
