import type { BrCell, BrEInvoiceQr, BrGstin, BrLayoutSpot, BrState } from './bill-read.types';
import { type BrPageRows, type BrRow, type BrTok } from './bill-read.rows';
import { type BrNumberRead } from './bill-read.text';
export declare const BR_CONF_OK = 85;
export declare const BR_CONF_OK_DIGITS = 90;
export interface BrSrc {
    ocr: boolean;
    poor: boolean;
}
export declare const srcOf: (pr: {
    source: string;
    poor: boolean;
} | undefined) => BrSrc;
export declare function cellOf(toks: BrTok[], value: BrCell['value'], page: number, src: BrSrc, state?: BrState): BrCell;
export declare const emptyCell: (page: number, state?: BrState) => BrCell;
export declare function findBillNo(rows: BrRow[], src: BrSrc, page: number): BrCell;
export declare function findBillDate(rows: BrRow[], src: BrSrc, page: number, near?: BrRow | null): BrCell;
export declare function findBillNoAndDate(rows: BrRow[], src: BrSrc, page: number): {
    billNo: BrCell;
    billDate: BrCell;
};
export declare function readSpot(spot: BrLayoutSpot | null | undefined, pr: BrPageRows): {
    toks: BrTok[];
    byLabel: boolean;
} | null;
export declare function buyerHeadings(rows: BrRow[]): {
    x: number;
    y: number;
    row: BrRow;
}[];
export declare function findGstins(rows: BrRow[], ocr: boolean, buyerGstin: string | null): BrGstin[];
export declare function findSupplierName(rows: BrRow[], ocr: boolean): {
    name: string;
    rows: string[];
} | null;
export declare function findIrn(rows: BrRow[], src: BrSrc, page: number): BrCell;
export declare function findAckNo(rows: BrRow[], src: BrSrc, page: number): BrCell;
type TotalKind = 'taxable' | 'cgst' | 'sgst' | 'igst' | 'cess' | 'taxTotal' | 'roundOff' | 'total' | 'totalWeak' | 'totalDue';
export declare function amountInWords(rows: BrRow[]): {
    value: number;
    toks: BrTok[];
} | null;
export interface BrTotalRead {
    toks: BrTok[];
    read: BrNumberRead;
}
export interface BrTotals {
    taxable: BrTotalRead | null;
    taxParts: {
        kind: TotalKind;
        r: BrTotalRead;
    }[];
    taxTotal: BrTotalRead | null;
    roundOff: BrTotalRead | null;
    total: BrTotalRead | null;
    totalDoubt: boolean;
    igst: boolean;
    cgstSgst: boolean;
}
export declare function readTotals(rows: BrRow[], ocr: boolean, charW: number): BrTotals;
export declare function decodeEInvoiceQr(text: string): BrEInvoiceQr | null;
export {};
