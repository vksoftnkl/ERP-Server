import type { ImportCheckColumn, ImportCheckRow, ImportCounts, ImportDefaultEntry, ImportProblem } from "../../../../common/master-import/import-types";
export interface ItemImportPriceLevel {
    slot: string;
    id: number;
    name: string;
    short: string | null;
}
export interface ItemImportCheckPayload {
    fileName: string;
    fileHash: string;
    sheet: string;
    sheets: string[];
    columns: ImportCheckColumn[];
    notes: ImportProblem[];
    defaults: ImportDefaultEntry[];
    priceLevels: ItemImportPriceLevel[];
    counts: ImportCounts;
    rows: ImportCheckRow[];
}
export interface ItemImportResult {
    rowNo: number;
    status: 'ADDED' | 'NOT_ADDED';
    itemId?: string;
    itemName?: string;
    problems?: ImportProblem[];
}
export interface ItemImportRunPayload {
    fileName: string;
    counts: {
        sent: number;
        added: number;
        notAdded: number;
    };
    results: ItemImportResult[];
}
