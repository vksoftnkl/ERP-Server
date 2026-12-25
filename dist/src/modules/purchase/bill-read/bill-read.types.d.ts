import type { BrPageRows } from './bill-read.rows';
export type BrSource = 'PDF_TEXT' | 'OCR';
export interface BrWord {
    t: string;
    x: number;
    y: number;
    w: number;
    h: number;
    c: number;
}
export interface BrPage {
    source: BrSource;
    width: number;
    height: number;
    words: BrWord[];
    qr?: string[];
}
export interface BrBox {
    x: number;
    y: number;
    w: number;
    h: number;
}
export type BrState = 'OK' | 'LOOK' | 'ERROR';
export type BrValue = string | number | null;
export interface BrCell {
    value: BrValue;
    raw: string;
    page: number;
    box: BrBox | null;
    conf: number;
    state: BrState;
}
export declare const BR_LINE_KEYS: readonly ["name", "code", "barcode", "hsn", "qty", "free", "unit", "mrp", "rate", "disc", "gst", "batch", "expiry", "amount"];
export type BrLineKey = (typeof BR_LINE_KEYS)[number];
export type BrMeaning = BrLineKey | 'sl' | 'other';
export declare const BR_HEADER_KEYS: readonly ["billNo", "billDate", "total", "taxable", "tax", "roundOff", "irn", "ackNo"];
export type BrHeaderKey = (typeof BR_HEADER_KEYS)[number];
export interface BrLayoutColumn {
    meaning: BrMeaning;
    x0: number;
    x1: number;
}
export interface BrLayoutSpot {
    label: string;
    x: number;
    y: number;
    w: number;
    h: number;
}
export interface BrLayout {
    kind: 'PDF' | 'SCAN';
    table: {
        x0: number;
        y0: number;
        x1: number;
        y1: number;
    };
    headWords: string[];
    columns: BrLayoutColumn[];
    spots: {
        billNo?: BrLayoutSpot | null;
        billDate?: BrLayoutSpot | null;
        total?: BrLayoutSpot | null;
    };
}
export type BrLineCells = Record<BrLineKey, BrCell | null>;
export interface BrLine {
    lineNo: number;
    page: number;
    slPrinted: number | null;
    cells: BrLineCells;
}
export interface BrSuggest {
    cell: string;
    value: BrValue;
}
export interface BrCheck {
    code: string;
    level: 'ERROR' | 'LOOK';
    lineNo: number | null;
    cells: string[];
    message: string;
    suggest?: BrSuggest;
}
export interface BrGstin {
    value: string;
    raw: string;
    valid: boolean;
    repaired: boolean;
    role: 'SUPPLIER' | 'BUYER';
    page: number;
    box: BrBox | null;
    conf: number;
}
export interface BrEInvoiceQr {
    sellerGstin: string | null;
    buyerGstin: string | null;
    docNo: string | null;
    docType: string | null;
    docDate: string | null;
    totalValue: number | null;
    itemCount: number | null;
    mainHsn: string | null;
    irn: string | null;
    irnDate: string | null;
    signatureVerified: false;
}
export type BrHeader = Record<BrHeaderKey, BrCell>;
export interface BrParsed {
    header: BrHeader;
    gstins: BrGstin[];
    taxKinds: {
        igst: boolean;
        cgstSgst: boolean;
    };
    lines: BrLine[];
    checks: BrCheck[];
    einvoice: BrEInvoiceQr | null;
    supplierName: {
        name: string;
        rows: string[];
    } | null;
    layoutUsed: 'GENERAL' | 'GIVEN';
    detectedLayout: BrLayout | null;
}
export interface BrParseOptions {
    rows?: BrPageRows[];
    layout?: BrLayout | null;
    buyerGstin?: string | null;
    today?: string | null;
}
