import type { HeaderMatch, ImportColumnSpec } from './import-columns';
import type { ImportCounts, ImportProblem, ImportRowStatus, ImportSeverity } from './import-types';
export declare const MAX_SHOWN = 3;
export declare const STATUS_RANK: Record<ImportRowStatus, number>;
export declare function wordedProblem(input: {
    severity: ImportSeverity;
    code: string;
    field?: string | null;
    column?: string | null;
    params?: Record<string, string>;
    message?: string;
}): ImportProblem;
export declare function rowStatusOf(problems: readonly ImportProblem[], duplicate: ImportProblem | null): ImportRowStatus;
export declare function addedOnText(date: Date | null): string;
export interface CountedRow {
    status: ImportRowStatus;
    filled: Record<string, string>;
    looksSame: boolean;
}
export declare function countRows(rows: readonly CountedRow[], nameKey: string): ImportCounts;
export declare function fileNotes(match: Pick<HeaderMatch, 'hidden' | 'unknown'>, gone: readonly string[], codePrefix: string, headerOf: (key: string) => string): ImportProblem[];
export interface RefusableRow {
    status: ImportRowStatus;
    ticked: boolean;
    values: Record<string, string>;
    marks: Record<string, 'ERROR' | 'WARNING'>;
    problems: ImportProblem[];
    dto: Record<string, unknown> | null;
}
export declare function applyDtoRefusal(outcome: RefusableRow, details: readonly {
    field?: string | null;
}[], specs: readonly ImportColumnSpec[], valueInvalidCode: string): void;
