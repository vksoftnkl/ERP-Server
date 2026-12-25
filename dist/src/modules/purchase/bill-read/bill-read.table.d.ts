import type { BrLayout, BrMeaning } from './bill-read.types';
import type { BrPageRows, BrRow, BrTok } from './bill-read.rows';
export interface BrHeadCol {
    meaning: BrMeaning | null;
    text: string;
    x0: number;
    x1: number;
    pct: boolean;
}
export declare function readHeadRow(row: BrRow, fuzzy: boolean): BrHeadCol[];
export declare const BR_TABLE_COLUMNS = 80;
export declare function findHead(pr: BrPageRows, fromRow?: number): {
    index: number;
    cols: BrHeadCol[];
} | null;
export type BrStop = 'TOTALS' | 'CONTINUED';
export declare function stopKind(row: BrRow, fuzzy: boolean): BrStop | null;
export interface BrCol {
    meaning: BrMeaning;
    x0: number;
    x1: number;
    head: string | null;
    pct: boolean;
    byHead: boolean;
}
export interface BrBodyRow {
    row: BrRow;
    cells: BrTok[][];
}
export declare const UNIT_WORDS: Set<string>;
export declare const isGstRate: (n: number) => boolean;
export declare function buildColumns(heads: BrHeadCol[], body: BrRow[], pr: BrPageRows): BrCol[] | null;
export declare function fillRows(cols: BrCol[], body: BrRow[]): BrBodyRow[];
export declare function lineAdds(qty: number, rate: number, amount: number, discPct: number | null, gstPct: number | null): boolean;
export declare function nameColumns(cols: BrCol[], rows: BrBodyRow[]): Generator<void, void>;
export interface BrRawLine {
    page: number;
    rows: BrRow[];
    toks: Partial<Record<BrMeaning, BrTok[]>>;
}
export declare function splitTagged(cell: BrTok[]): {
    name: BrTok[];
    tagged: [BrMeaning, BrTok[]][];
};
export declare function assembleLines(cols: BrCol[], rows: BrBodyRow[], pr: BrPageRows, opts?: {
    headless?: boolean;
}): BrRawLine[];
export declare function unitWord(text: string): string | null;
export declare function splitQtyUnit(line: BrRawLine): boolean;
export interface BrPageTable {
    page: number;
    headIndex: number;
    cols: BrCol[];
    lines: BrRawLine[];
    stop: BrStop | null;
    stopIndex: number;
    bodyRows: BrRow[];
    headRow: BrRow | null;
}
export declare function headMore(pr: BrPageRows, head: {
    index: number;
    cols: BrHeadCol[];
}): {
    next: number;
    cols: BrHeadCol[];
};
export declare function readPageTable(pr: BrPageRows, carry: BrCol[] | null): Generator<void, BrPageTable | null>;
export declare function readPageTableByLayout(pr: BrPageRows, layout: BrLayout): Generator<void, BrPageTable | null>;
