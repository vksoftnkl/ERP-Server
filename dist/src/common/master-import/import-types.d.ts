export type ImportSeverity = 'ERROR' | 'WARNING' | 'DUPLICATE' | 'NOTE';
export type ImportRowStatus = 'READY' | 'WARNING' | 'DUPLICATE' | 'ERROR';
export type ImportColumnKind = 'TEXT' | 'DIGITS' | 'UPPER' | 'LOOKUP' | 'YESNO' | 'INT' | 'DECIMAL' | 'DATE';
export type ImportFilled = 'GSTIN' | 'DEFAULT' | 'CARD' | 'RULE' | 'RENAMED' | 'LOYALTY' | 'GROUP' | 'CATEGORY' | 'TAX';
export interface ImportProblem {
    severity: ImportSeverity;
    code: string;
    field?: string | null;
    column?: string | null;
    params?: Record<string, string>;
    title?: string;
    line?: string;
    todo?: string;
    message?: string;
}
export type RawCell = string | number | boolean | Date | null;
export interface ImportSheetRow {
    rowNo: number;
    cells: Map<number, RawCell>;
}
export type ImportFileType = 'XLSX' | 'CSV';
export interface ImportSheet {
    fileType: ImportFileType;
    sheets: string[];
    sheet: string;
    headers: string[];
    rows: ImportSheetRow[];
    headerRow?: 1 | 2;
}
export interface ImportUpload {
    buffer: Buffer;
    originalname?: string;
    size?: number;
}
export type ImportDefaultSource = 'BRANCH' | 'COMPANY' | 'CARD';
export interface ImportCheckColumn {
    key: string;
    header: string;
    required: boolean;
    inFile: boolean;
    frozen: boolean;
    kind: ImportColumnKind;
}
export interface ImportDefaultEntry {
    key: string;
    header: string;
    value: string | number | boolean | null;
    display: string;
    source: ImportDefaultSource | null;
}
export interface ImportCounts {
    all: number;
    ready: number;
    warning: number;
    duplicate: number;
    error: number;
    renamed: number;
    looksSame: number;
}
export interface ImportCheckRow {
    rowNo: number;
    status: ImportRowStatus;
    ticked: boolean;
    values: Record<string, string>;
    filled: Record<string, ImportFilled>;
    marks: Record<string, 'ERROR' | 'WARNING'>;
    problems: ImportProblem[];
    nameInFile?: string;
    tips?: Record<string, string>;
}
