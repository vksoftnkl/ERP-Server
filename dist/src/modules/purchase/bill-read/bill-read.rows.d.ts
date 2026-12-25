import type { BrBox, BrPage } from './bill-read.types';
export interface BrTok {
    t: string;
    c: number;
    page: number;
    box: BrBox;
    x0: number;
    x1: number;
    cy: number;
    h: number;
}
export interface BrRow {
    page: number;
    y: number;
    h: number;
    toks: BrTok[];
}
export interface BrStraighten {
    slope: number;
    slopeChange: number;
    lean: number;
    fan: number;
}
export interface BrPageRows {
    page: number;
    source: BrPage['source'];
    width: number;
    height: number;
    medH: number;
    charW: number;
    rows: BrRow[];
    straighten: BrStraighten;
    poor: boolean;
}
export declare const BR_SLOPE_WORDS = 450;
export declare const BR_ROW_WORDS = 250;
export declare const BR_BAND_WORDS = 40;
export declare const BR_POOR_SHARE = 0.08;
export declare function pageRows(page: BrPage, pageNo: number): BrPageRows;
export declare function unionBox(toks: BrTok[]): BrBox | null;
export declare const rowText: (row: BrRow) => string;
