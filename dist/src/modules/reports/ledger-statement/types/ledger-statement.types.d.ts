import type { Side, SidedAmount } from '../../common/voucher-books.sql';
export type { Side, SidedAmount };
export type RowKind = 'NORMAL' | 'CANCELLED' | 'REVERSAL';
export declare const LEDGER_STATEMENT_ERROR: {
    readonly LEDGER_NOT_IN_COMPANY: "LEDGER_NOT_IN_COMPANY";
    readonly LEDGER_NOT_FOUND: "LEDGER_NOT_FOUND";
    readonly BRANCH_NOT_IN_COMPANY: "BRANCH_NOT_IN_COMPANY";
    readonly YEAR_UNKNOWN: "YEAR_UNKNOWN";
    readonly RANGE_OUTSIDE_YEAR: "RANGE_OUTSIDE_YEAR";
    readonly RANGE_REVERSED: "RANGE_REVERSED";
    readonly RANGE_TOO_LARGE: "RANGE_TOO_LARGE";
    readonly VOUCHER_NOT_FOUND: "VOUCHER_NOT_FOUND";
    readonly NO_MENU_RIGHT: "NO_MENU_RIGHT";
    readonly VOUCHER_TYPE_UNKNOWN: "VOUCHER_TYPE_UNKNOWN";
};
export interface LedgerPickItem {
    ledgerId: string;
    name: string;
    groupId: string | null;
    groupName: string | null;
    isBillByBill: boolean;
    isShared: boolean;
    isDeleted: boolean;
    code: string | null;
    area: string | null;
    mobile: string | null;
    balance?: SidedAmount;
}
export interface LedgerNeighbour {
    ledgerId: string;
    name: string;
}
export interface LedgerPickPayload {
    items: LedgerPickItem[];
    neighbours?: {
        prev: LedgerNeighbour | null;
        next: LedgerNeighbour | null;
    };
}
export interface LedgerFacts {
    ledgerId: string;
    name: string;
    isDeleted: boolean;
    groupName: string | null;
    nature: string | null;
    isBillByBill: boolean;
    gstin: string | null;
    mobile: string | null;
    creditDays: number | null;
    creditLimit: string | null;
    code: string | null;
    area: string | null;
    groupParentName: string | null;
    whatsappNo: string | null;
    waLang: 'en' | 'ta';
    waOff: boolean;
}
export interface PeriodSummary {
    fromDate: string;
    toDate: string;
    opening: SidedAmount;
    debit: {
        amount: string;
        vouchers: number;
    };
    credit: {
        amount: string;
        vouchers: number;
    };
    closing: SidedAmount;
    cancelledPairs: number;
    openingNote: string | null;
}
export interface LedgerHeaderCore {
    ledger: LedgerFacts;
    period: PeriodSummary;
}
export type OutstandingSideName = 'RECEIVABLE' | 'PAYABLE';
export interface PendingBillsTile {
    asOn: string;
    side: OutstandingSideName;
    pendingCount: number;
    pendingAmount: string;
    overdueCount: number;
    overdueAmount: string;
    oldestOverdueDays: number | null;
    differenceFromClosing: string;
}
export interface TypeInPeriod {
    voucherTypeId: number;
    name: string | null;
    short: string | null;
    count: number;
}
export interface LedgerHeaderPayload extends LedgerHeaderCore {
    closingPctOfLimit: string | null;
    bills: PendingBillsTile | null;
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
    legs?: VoucherLeg[];
    mainLedger: {
        ledgerId: string;
        name: string | null;
    } | null;
    moreLedgers: number;
    open: OpenTarget;
    filterTypeId: number;
}
export interface ShownTotals {
    debit: string;
    credit: string;
}
export interface VouchersPayload {
    broughtForward: SidedAmount;
    rows: VoucherRow[];
    carriedForward: SidedAmount;
    page: {
        page: number;
        pageSize: number;
        totalRows: number;
    };
    hiddenRows: number;
    shownTotals: ShownTotals;
}
export interface VoucherHead {
    typeName: string | null;
    typeShort: string | null;
    status: string;
    branchName: string | null;
    createdBy: string | null;
    createdAt: string | null;
    narration: string | null;
    dueDate: string | null;
}
export interface VoucherItemLine {
    lineNo: number;
    itemName: string | null;
    qty: string;
    unit: string | null;
    rate: string | null;
    amount: string | null;
}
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
    pending: string;
    dueDate: string | null;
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
    head: VoucherHead;
    items: VoucherItemLine[];
    ratesHidden: boolean;
    ratesHiddenReason: RatesHiddenReason | null;
    bill: RaisedBill | null;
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
    hiddenRows: number;
    shownTotals: ShownTotals;
}
