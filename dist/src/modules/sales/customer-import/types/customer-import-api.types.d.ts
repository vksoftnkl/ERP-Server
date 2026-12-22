import type { ImportColumnKind, ImportFilled, ImportProblem, ImportRowStatus } from "../../../../common/master-import/import-types";
export declare const NAME_TAKEN_CHOICES: readonly ["SKIP", "AREA", "MOBILE"];
export type NameTakenChoice = (typeof NAME_TAKEN_CHOICES)[number];
export type CustomerImportDefaultSource = 'BRANCH' | 'COMPANY' | 'CARD';
export interface CustomerImportColumn {
    key: string;
    header: string;
    required: boolean;
    inFile: boolean;
    frozen: boolean;
    kind: ImportColumnKind;
}
export interface CustomerImportDefault {
    key: string;
    header: string;
    value: string | number | boolean | null;
    display: string;
    source: CustomerImportDefaultSource | null;
}
export interface CustomerImportCounts {
    all: number;
    ready: number;
    warning: number;
    duplicate: number;
    error: number;
    renamed: number;
    looksSame: number;
}
export interface CustomerImportLoyalty {
    points: string | null;
    expiresOn: string | null;
    cardNo: string | null;
    schemeId: string | null;
    schemeName: string | null;
}
export interface CustomerImportRow {
    rowNo: number;
    status: ImportRowStatus;
    ticked: boolean;
    values: Record<string, string>;
    filled: Record<string, ImportFilled>;
    marks: Record<string, 'ERROR' | 'WARNING'>;
    problems: ImportProblem[];
    nameInFile?: string;
    loyalty: CustomerImportLoyalty | null;
}
export interface CustomerImportCheckPayload {
    fileName: string;
    fileHash: string;
    sheet: string;
    sheets: string[];
    nameTaken: NameTakenChoice;
    columns: CustomerImportColumn[];
    notes: ImportProblem[];
    defaults: CustomerImportDefault[];
    counts: CustomerImportCounts;
    loyaltyPoints: string;
    rows: CustomerImportRow[];
}
export interface CustomerImportResult {
    rowNo: number;
    status: 'ADDED' | 'NOT_ADDED';
    cusId?: string;
    cusName?: string;
    nameInFile?: string;
    loyalty?: {
        memberId: string;
        points: string | null;
        expiresOn: string | null;
        cardNo: string | null;
    };
    problems?: ImportProblem[];
}
export interface CustomerImportRunPayload {
    fileName: string;
    counts: {
        sent: number;
        added: number;
        notAdded: number;
    };
    results: CustomerImportResult[];
}
