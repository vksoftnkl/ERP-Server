import type { SalesErrorDetail } from 'src/common/types/module-api.types';

/** fixed.menu_master 333 "Salesman Commission" (Sales Reports): VIEW, PRINT, EXPORT, POST = approve, OVERRIDE = cost and profit,
 *  CREATE = post to accounts, CANCEL = cancel an entry in accounts. */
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
  // Step 4, accounts. `name` is a salesman, `voucher` a voucher number, `month` "December 2026".
  /** params month */
  NOT_APPROVED = 'SMC_NOT_APPROVED',
  /** params month */
  NOTHING_TO_PAY = 'SMC_NOTHING_TO_PAY',
  /** params month */
  ALREADY_POSTED = 'SMC_ALREADY_POSTED',
  /** params month, voucher: approved on two servers, and the approval that does not count is in accounts. */
  OTHER_APPROVAL_POSTED = 'SMC_OTHER_APPROVAL_POSTED',
  EXPENSE_LEDGER = 'SMC_EXPENSE_LEDGER',
  /** params name */
  SALESMAN_LEDGER = 'SMC_SALESMAN_LEDGER',
  /** params ledger, name */
  LEDGER_NOT_FIT = 'SMC_LEDGER_NOT_FIT',
  /** params ledger */
  LEDGER_NOT_BILLWISE = 'SMC_LEDGER_NOT_BILLWISE',
  /** params name */
  TDS_NOT_DECIDED = 'SMC_TDS_NOT_DECIDED',
  /** params name: the TDS part (4b) is not built. */
  TDS_NOT_READY = 'SMC_TDS_NOT_READY',
  /** params date */
  DATE_BEFORE_MONTH_END = 'SMC_DATE_BEFORE_MONTH_END',
  /** params name, month */
  NOT_POSTED = 'SMC_NOT_POSTED',
  /** params name, voucher, amount */
  /** {name}: the open bills of {ledger} come to {bills}, but its balance in {year} is {balance}. */
  BOOKS_DIFFER = 'SMC_BOOKS_DIFFER',
  PAID_ALREADY = 'SMC_PAID_ALREADY',
  /** {name}: this is carried forward to {year} as an opening balance. */
  CARRIED_FORWARD = 'SMC_CARRIED_FORWARD',
  REASON_REQUIRED = 'SMC_REASON_REQUIRED',
}

/** The posting roles of the entry (accounts.acc_ledger_role). Both start unmapped. */
export enum CommissionLedgerRole {
  /** DR: the expense. */
  EXPENSE = 'SALESMAN_COMMISSION',
  /** CR, only for a salesman without a ledger on his card. */
  PAYABLE = 'SALESMAN_COMM_PAYABLE',
}

export interface SalesmanCommissionErrorDetail extends SalesErrorDetail {
  /** Fills the {name} places of the message (common/error-wording). */
  params?: Record<string, string | number>;
  /** Picks the words for a code that another screen, or another button of this one, has too. */
  screen?: 'STATEMENT' | 'ACCOUNTS';
  /** Picks the words for a code with several causes. */
  rule?: string;
  /** The salesman it is about, where one answer names several. */
  empId?: string;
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
  // Only of an approved month: of the salesmen shown that are in accounts.
  tds?: string;
  owed?: string;
  paid?: string;
  balance?: string;
  entries?: number;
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
  // Only of an approved month; null = he has no entry in accounts.
  tds?: string | null;
  owed?: string | null;
  paid?: string | null;
  balance?: string | null;
  voucherNo?: string | null;
  partyLedgerId?: string | null;
  partyLedgerName?: string | null;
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

// ─── accounts (step 4) ────────────────────────────────────────────────────────

/** READY = can be posted, NOTHING = nothing to pay, MISSING = something of `problems` stops it, POSTED = in accounts. */
export type AccountsState = 'READY' | 'NOTHING' | 'MISSING' | 'POSTED';

export interface AccountsRow {
  cmeId: string;
  empId: string;
  name: string;
  /** The shop that bears the expense. */
  branchName: string | null;
  toPay: string;
  tds: string;
  /** Why no TDS, or what is missing for it. */
  tdsReason: string | null;
  /** To pay less TDS: what the entry is, or will be. */
  owed: string;
  ledgerId: string | null;
  ledgerName: string | null;
  state: AccountsState;
  // Null when he has no entry.
  voucherId: string | null;
  accYear: string | null;
  voucherNo: string | null;
  voucherDate: string | null;
  paid: string | null;
  balance: string | null;
  postedOn: string | null;
  postedBy: string | null;
}

export interface Allowed {
  allowed: boolean;
  code: string | null;
  reason: string | null;
}

export interface AccountsPayload {
  month: string;
  /** The date asked for, else the end of the month or the first day after it that is open. */
  entryDate: string;
  /** Null when no day is open to this user. */
  minDate: string | null;
  maxDate: string | null;
  expenseLedger: { ledgerId: string; name: string } | null;
  post: Allowed;
  cancel: Allowed;
  /** `todo` is the next step, in the words of `errors[].user` for the same code; '' when there are none. */
  problems: { code: string; empId: string | null; message: string; todo: string }[];
  rows: AccountsRow[];
  totals: {
    toPay: string;
    tds: string;
    owed: string;
    paid: string;
    balance: string;
    entries: number;
  };
}
