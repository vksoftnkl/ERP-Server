import type { ImportColumnSpec } from './import-columns';
import type { ImportSheet, RawCell } from './import-types';
export declare const TEMPLATE_DATA_ROWS = 2000;
export interface WorkbookColumn {
    header: string;
    shaded: boolean;
    textFormat: boolean;
    listName?: string | null;
    width?: number;
    fill?: string;
}
export interface WorkbookList {
    name: string;
    values: string[];
}
export interface WorkbookBand {
    title: string;
    from: number;
    to: number;
    fill: string;
    color?: string;
}
export interface WorkbookSpec {
    sheetName: string;
    columns: WorkbookColumn[];
    howTo?: {
        sheetName: string;
        headers: string[];
        rows: string[][];
        intro?: string[];
    };
    bands?: WorkbookBand[];
    collapsed?: {
        from: number;
        to: number;
        note?: string;
    };
    freezeColumns?: number;
    lists?: {
        sheetName: string;
        lists: WorkbookList[];
    };
    lead?: string[];
    rows?: RawCell[][];
    dataRows?: number;
}
export declare function writeImportWorkbook(spec: WorkbookSpec): Promise<Buffer>;
export declare const PROBLEM_FILE_LEAD: string[];
export declare function problemFileRows(problems: readonly {
    rowNo: number;
    text: string;
}[], sheet: ImportSheet, byIndex: ReadonlyMap<number, ImportColumnSpec>, columns: readonly ImportColumnSpec[]): RawCell[][];
