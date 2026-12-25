import type { BrParsed } from '../bill-read.types';
export interface BrTruth {
    file: string;
    gstin: string;
    bill_no: string;
    date_printed: string;
    taxable: string;
    tax: string;
    round_off: string;
    total: string;
    columns: string[];
    lines: Record<string, string | number>[];
}
export interface BrTally {
    right: number;
    rightLook: number;
    offered: number;
    missing: number;
    wrongFlagged: number;
    wrongOk: number;
    wrongOffer: number;
}
export interface BrScore {
    cells: BrTally;
    header: BrTally;
    linesRead: number;
    linesTruth: number;
    detail: string[];
}
export declare function scoreBill(parsed: BrParsed, truth: BrTruth): BrScore;
export declare const fmtScore: (name: string, s: BrScore) => string;
