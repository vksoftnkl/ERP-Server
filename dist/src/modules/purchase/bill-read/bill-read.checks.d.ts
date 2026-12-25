import type { BrCheck, BrEInvoiceQr, BrGstin, BrHeader, BrLine, BrLineKey } from './bill-read.types';
import { type BrNumberRead } from './bill-read.text';
export declare const BR: {
    readonly LINE_AMOUNT: "BR_LINE_AMOUNT";
    readonly DECIMAL_POINT: "BR_DECIMAL_POINT";
    readonly DIGIT_DOUBT: "BR_DIGIT_DOUBT";
    readonly CELL_FROM_OTHERS: "BR_CELL_FROM_OTHERS";
    readonly CELL_UNREAD: "BR_CELL_UNREAD";
    readonly TOTAL_SUM: "BR_TOTAL_SUM";
    readonly LINES_TOTAL: "BR_LINES_TOTAL";
    readonly TAX_SUM: "BR_TAX_SUM";
    readonly LINE_MISSING: "BR_LINE_MISSING";
    readonly GST_RATE: "BR_GST_RATE";
    readonly GSTIN_CHECK: "BR_GSTIN_CHECK";
    readonly GSTIN_REPAIRED: "BR_GSTIN_REPAIRED";
    readonly GSTIN_STATE_TAX: "BR_GSTIN_STATE_TAX";
    readonly QR_DIFFERS: "BR_QR_DIFFERS";
    readonly QR_LINE_COUNT: "BR_QR_LINE_COUNT";
    readonly DATE_DOUBT: "BR_DATE_DOUBT";
    readonly NO_TABLE: "BR_NO_TABLE";
    readonly LAYOUT_MISMATCH: "BR_LAYOUT_MISMATCH";
    readonly TOTAL_FROM_WORDS: "BR_TOTAL_FROM_WORDS";
};
export interface BrWorkLine {
    line: BrLine;
    nums: Partial<Record<BrLineKey, BrNumberRead>>;
    ocr: boolean;
    discPct?: boolean;
}
export declare function settleDiscount(w: BrWorkLine): {
    pct: number | null;
    sure: boolean;
};
export declare function checkLineArithmetic(work: BrWorkLine[], checks: BrCheck[]): void;
export interface BrTotalsWork {
    reads: Partial<Record<'taxable' | 'tax' | 'roundOff' | 'total', BrNumberRead>>;
    ocr: boolean;
    taxParts: number;
}
export declare function checkTotals(header: BrHeader, tw: BrTotalsWork, work: BrWorkLine[], checks: BrCheck[]): void;
export declare function closeTotals(header: BrHeader, checks: BrCheck[]): void;
export declare function checkSerials(lines: BrLine[], checks: BrCheck[]): void;
export declare function checkGstin(gstins: BrGstin[], buyerGstin: string | null, taxKinds: {
    igst: boolean;
    cgstSgst: boolean;
}, checks: BrCheck[]): void;
export declare function applyQr(header: BrHeader, gstins: BrGstin[], qr: BrEInvoiceQr | null, lineCount: number, checks: BrCheck[]): void;
