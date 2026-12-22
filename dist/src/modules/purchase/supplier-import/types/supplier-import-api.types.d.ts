import type { ImportCheckColumn, ImportCheckRow, ImportCounts, ImportDefaultEntry, ImportDefaultSource, ImportProblem } from "../../../../common/master-import/import-types";
export declare const SUPPLIER_NAME_TAKEN_CHOICES: readonly ["SKIP", "CITY", "MOBILE"];
export type SupplierNameTakenChoice = (typeof SUPPLIER_NAME_TAKEN_CHOICES)[number];
export type SupplierImportDefaultSource = ImportDefaultSource;
export type SupplierImportColumn = ImportCheckColumn;
export type SupplierImportDefault = ImportDefaultEntry;
export type SupplierImportCounts = ImportCounts;
export type SupplierImportRow = ImportCheckRow;
export interface SupplierImportCheckPayload {
    fileName: string;
    fileHash: string;
    sheet: string;
    sheets: string[];
    nameTaken: SupplierNameTakenChoice;
    columns: SupplierImportColumn[];
    notes: ImportProblem[];
    defaults: SupplierImportDefault[];
    counts: SupplierImportCounts;
    rows: SupplierImportRow[];
}
export interface SupplierImportResult {
    rowNo: number;
    status: 'ADDED' | 'NOT_ADDED';
    supId?: string;
    supName?: string;
    nameInFile?: string;
    problems?: ImportProblem[];
}
export interface SupplierImportRunPayload {
    fileName: string;
    counts: {
        sent: number;
        added: number;
        notAdded: number;
    };
    results: SupplierImportResult[];
}
