/**
 * Response shapes of reports/ledger-statement (plan §5). Amounts are STRINGS with
 * two decimals — never a float — and sides are 'DR' / 'CR'.
 *
 * Redesign 2026-12-15 (plan-ledger-statement-2026-12-15 §5.3): every key added
 * then is ADDITIVE — the keys before it keep their names and meaning, so the
 * print datasets and the old Qt screen read the same answer as before.
 */

import type { Side, SidedAmount } from '../../common/voucher-books.sql';

export type { Side, SidedAmount };

export type RowKind = 'NORMAL' | 'CANCELLED' | 'REVERSAL';

/** §9 — the refusals only the service can make. */
export const LEDGER_STATEMENT_ERROR = {
  LEDGER_NOT_IN_COMPANY: 'LEDGER_NOT_IN_COMPANY',
  LEDGER_NOT_FOUND: 'LEDGER_NOT_FOUND',
  BRANCH_NOT_IN_COMPANY: 'BRANCH_NOT_IN_COMPANY',
  YEAR_UNKNOWN: 'YEAR_UNKNOWN',
  RANGE_OUTSIDE_YEAR: 'RANGE_OUTSIDE_YEAR',
  RANGE_REVERSED: 'RANGE_REVERSED',
  RANGE_TOO_LARGE: 'RANGE_TOO_LARGE',
  VOUCHER_NOT_FOUND: 'VOUCHER_NOT_FOUND',
  NO_MENU_RIGHT: 'NO_MENU_RIGHT',
  /** 2026-12-15 §5.2 — a voucherTypeIds id that accounts.acc_voucher_types does not have (422). */
  VOUCHER_TYPE_UNKNOWN: 'VOUCHER_TYPE_UNKNOWN',
} as const;

export interface LedgerPickItem {
  ledgerId: string;
  name: string;
  groupId: string | null;
  groupName: string | null;
  isBillByBill: boolean;
  /** led_company_id IS NULL — shared by every company. */
  isShared: boolean;
  /** Party rules D1-7: a deleted ledger (listed only with includeDeleted=true). */
  isDeleted: boolean;
  /** 2026-12-15 — sales.customers.cus_code; null for a ledger that is not a customer. */
  code: string | null;
  /** 2026-12-15 — sales.area_master.arm_name through cus_area_id; null for a non-customer. */
  area: string | null;
  /** 2026-12-15 — led_phone1, else led_whatsapp_no. */
  mobile: string | null;
  /**
   * 2026-12-15 — only with withBalance=true: the year's opening set (every
   * branch) plus the counted legs dated up to min(today IST, year end).
   */
  balance?: SidedAmount;
}

export interface LedgerNeighbour {
  ledgerId: string;
  name: string;
}

export interface LedgerPickPayload {
  items: LedgerPickItem[];
  /** 2026-12-15 (walk) — only with `around`: the ledger before / after it in its group; null at an end. */
  neighbours?: { prev: LedgerNeighbour | null; next: LedgerNeighbour | null };
}

export interface LedgerFacts {
  ledgerId: string;
  name: string;
  /** The ledger is deleted (its party too); the statement is history, read-only. */
  isDeleted: boolean;
  groupName: string | null;
  /** acc_group_master.acc_group_nature */
  nature: string | null;
  isBillByBill: boolean;
  gstin: string | null;
  mobile: string | null;
  creditDays: number | null;
  /** sales.customers.cus_credit_amt_limit when the ledger is a customer, else null. */
  creditLimit: string | null;
  /** 2026-12-15 — sales.customers.cus_code; null for a non-customer. */
  code: string | null;
  /** 2026-12-15 — the customer's area (sales.area_master.arm_name); null for a non-customer. */
  area: string | null;
  /** 2026-12-15 — the parent of the ledger's group (acc_group_parent_id). */
  groupParentName: string | null;
  /** 2026-12-15 — led_whatsapp_no, else led_phone1, as stored (trimmed). */
  whatsappNo: string | null;
  /** 2026-12-15 — led_wa_lang, else the company's whatsapp.default_language, else 'en'. */
  waLang: 'en' | 'ta';
  /** The party (led_wa_all_off_on), or whatsappNo itself, asked for no WhatsApp messages. */
  waOff: boolean;
}

export interface PeriodSummary {
  fromDate: string;
  toDate: string;
  opening: SidedAmount;
  debit: { amount: string; vouchers: number };
  credit: { amount: string; vouchers: number };
  closing: SidedAmount;
  /** Cancelled pairs with BOTH halves inside the period. */
  cancelledPairs: number;
  /** 'COMPANY_LEVEL_ONLY' — a branch view of a ledger opened only at company level (§4.2). */
  openingNote: string | null;
}

/** The two top panels — `/header` and `/export` both carry them. */
export interface LedgerHeaderCore {
  ledger: LedgerFacts;
  period: PeriodSummary;
}

export type OutstandingSideName = 'RECEIVABLE' | 'PAYABLE';

/**
 * 2026-12-15 LS-04 — the PENDING BILLS tile, as on the To date, from Party
 * Outstanding's own SQL (billsWith), so the two screens cannot disagree.
 */
export interface PendingBillsTile {
  /** = toDate. */
  asOn: string;
  side: OutstandingSideName;
  /** Owed bills pending on asOn. */
  pendingCount: number;
  pendingAmount: string;
  overdueCount: number;
  overdueAmount: string;
  /** The largest overdue days among the owed bills; null when none is overdue. */
  oldestOverdueDays: number | null;
  /**
   * The closing signed to the owed side, minus pendingAmount: on-account
   * amounts and an opening that is not bill-wise show here. Signed ("-1728.00").
   */
  differenceFromClosing: string;
}

/** 2026-12-15 LS-05 — one voucher type with a row in the period (the F8 list). */
export interface TypeInPeriod {
  voucherTypeId: number;
  name: string | null;
  short: string | null;
  count: number;
}

export interface LedgerHeaderPayload extends LedgerHeaderCore {
  /**
   * 2026-12-15 — closing ÷ creditLimit × 100, half up, no decimals. Null unless
   * creditLimit > 0 and the closing is not on the credit side.
   */
  closingPctOfLimit: string | null;
  /** 2026-12-15 — null unless the ledger is bill by bill. */
  bills: PendingBillsTile | null;
  /** 2026-12-15 — every type with a row in the period (any rowKind), count desc. */
  typesInPeriod: TypeInPeriod[];
}

export interface VoucherLeg {
  rowNo: number;
  side: Side;
  ledgerId: string;
  ledgerName: string | null;
  amount: string;
  role: string | null;
  isThisLedger: boolean;
  remarks: string | null;
}

export interface SrcRef {
  module: string | null;
  docType: string | null;
  docId: string | null;
}

/**
 * 2026-12-15 LS-08 — what Enter opens. The row's own voucher, or for a
 * REVERSAL row the voucher it reverses. base* describe the root of the type's
 * vchr_parent_id chain (a child type such as ZT-Retail → Bil).
 */
export interface OpenTarget {
  voucherId: string;
  accYear: string;
  branchId: string | null;
  baseTypeCode: string | null;
  baseMenuId: number | null;
  baseInRegister: boolean;
  src: SrcRef;
}

export interface VoucherRow {
  voucherId: string;
  accYear: string;
  branchId: string | null;
  branchName: string | null;
  date: string;
  voucherTypeId: number;
  voucherTypeName: string | null;
  voucherTypeShort: string | null;
  voucherNo: string | null;
  status: string;
  rowKind: RowKind;
  /** A CANCELLED / REVERSAL row whose other half falls outside the period. */
  pairOutsideRange: boolean;
  particulars: string | null;
  asPerDetails: boolean;
  legCount: number;
  narration: string | null;
  billRefs: string[];
  debit: string;
  credit: string;
  balance: SidedAmount;
  createdBy: string | null;
  src: SrcRef;
  /** Only with withLegs=true (L4). */
  legs?: VoucherLeg[];
  /**
   * 2026-12-15 LS-07 — the other ledger with the largest total on the side
   * opposite this ledger's net (ties: lowest av_row_no); null when none.
   */
  mainLedger: { ledgerId: string; name: string | null } | null;
  /** 2026-12-15 — distinct other ledgers − 1, never below 0 ("Sales Account +2"). */
  moreLedgers: number;
  /** 2026-12-15 LS-08. */
  open: OpenTarget;
  /**
   * 2026-12-16 SF-1 — the type this row is filtered (voucherTypeIds), counted
   * (hiddenRows / shownTotals) and grouped (typesInPeriod) under: for a
   * REVERSAL row the type of the voucher it reverses, else voucherTypeId.
   */
  filterTypeId: number;
}

/** 2026-12-15 LS-06 — the shown rows' gross debit / credit over every page. */
export interface ShownTotals {
  debit: string;
  credit: string;
}

export interface VouchersPayload {
  broughtForward: SidedAmount;
  rows: VoucherRow[];
  carriedForward: SidedAmount;
  page: { page: number; pageSize: number; totalRows: number };
  /** 2026-12-15 — rows of the types not picked (voucherTypeIds); 0 without the filter. */
  hiddenRows: number;
  shownTotals: ShownTotals;
}

/** 2026-12-15 LS-09 — the Details pane head. */
export interface VoucherHead {
  typeName: string | null;
  typeShort: string | null;
  status: string;
  branchName: string | null;
  createdBy: string | null;
  /** IST, dd/MM/yyyy hh:mm AM/PM. */
  createdAt: string | null;
  /** avh_remarks, else avh_usr_refno. */
  narration: string | null;
  /** The due date of the bill this voucher raises (this ledger's first), else null. */
  dueDate: string | null;
}

export interface VoucherItemLine {
  lineNo: number;
  itemName: string | null;
  /** Three decimals. */
  qty: string;
  unit: string | null;
  /** null when the payload's ratesHidden is true (2026-12-16). */
  rate: string | null;
  /** null when the payload's ratesHidden is true (2026-12-16). */
  amount: string | null;
}

/** 2026-12-16 — why /voucher-legs left the item rates out. */
export type RatesHiddenReason = 'NO_PURCHASE_VIEW';

export interface BillSettlement {
  date: string;
  voucherNo: string | null;
  typeShort: string | null;
  amount: string;
}

export interface RaisedBill {
  billNo: string | null;
  billAmount: string;
  /** As of today (abl_pending_amount). */
  pending: string;
  dueDate: string | null;
  /** The last settlement's date when pending = 0, else null. */
  settledOn: string | null;
  settledBy: BillSettlement[];
}

export interface SettledBill {
  billNo: string | null;
  billDate: string | null;
  amount: string;
}

export interface VoucherLegsPayload {
  voucherId: string;
  accYear: string;
  voucherNo: string | null;
  date: string;
  status: string;
  legs: VoucherLeg[];
  /** 2026-12-15 LS-09. */
  head: VoucherHead;
  /** 2026-12-15 — the document's item lines by avh_src_doc_type; [] for any other voucher. */
  items: VoucherItemLine[];
  /**
   * 2026-12-16 (owner) — true when this is a purchase-side document and the
   * caller lacks View on menu 24 (Purchase Entry): every item's rate and
   * amount are then null. Item name, qty and unit stay; the legs never change.
   */
  ratesHidden: boolean;
  /** 'NO_PURCHASE_VIEW' when ratesHidden, else null. */
  ratesHiddenReason: RatesHiddenReason | null;
  /** 2026-12-15 — the bill this voucher raises for THIS ledger, as of today; null when none. */
  bill: RaisedBill | null;
  /** 2026-12-15 — the bills this voucher adjusts for this ledger, net of retracted rows. */
  settles: SettledBill[];
}

export interface DailyRow {
  date: string;
  debit: string;
  credit: string;
  vouchers: number;
  closing: SidedAmount;
}

export interface DailyPayload {
  opening: SidedAmount;
  days: DailyRow[];
  closing: SidedAmount;
}

export interface MonthlyRow {
  /** YYYY-MM */
  month: string;
  debit: string;
  credit: string;
  closing: SidedAmount;
  isFuture: boolean;
}

export interface MonthlyPayload {
  opening: SidedAmount;
  months: MonthlyRow[];
  closing: SidedAmount;
}

export interface ExportPayload extends LedgerHeaderCore {
  broughtForward: SidedAmount;
  rows: VoucherRow[];
  carriedForward: SidedAmount;
  totalRows: number;
  /** 2026-12-15 — as on /vouchers. */
  hiddenRows: number;
  shownTotals: ShownTotals;
}
