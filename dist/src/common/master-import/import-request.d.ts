import { HttpException, type Type } from '@nestjs/common';
import { type HeaderMatch, type ImportColumnSpec } from './import-columns';
import type { ImportProblem, ImportSheet } from './import-types';
export declare function rowList(text: string | null | undefined): number[];
export declare function parseProblemRows(text: string | null | undefined, maxRows?: number): {
    rowNo: number;
    text: string;
}[] | null;
export declare function parseProblemsOrRefuse(text: string | null | undefined, codePrefix: string, maxRows?: number): {
    rowNo: number;
    text: string;
}[];
export declare function problemsOfRefusal(error: HttpException, specs: readonly ImportColumnSpec[], codes: {
    rowFailedCode: string;
    nameExistsCode: string;
}): ImportProblem[];
export declare function assertBatch(wanted: readonly number[], codePrefix: string, max: number): void;
export declare function assertSameFile(hash: string, sent: string, sheet: ImportSheet, rowNos: readonly number[], codePrefix: string): void;
export declare function hasNameColumn(specs: readonly ImportColumnSpec[], nameKey: string): (headers: readonly string[]) => boolean;
export declare function matchOrRefuse(sheet: ImportSheet, specs: readonly ImportColumnSpec[], name: {
    codePrefix: string;
    key: string;
    header: string;
}): HeaderMatch;
export declare function assertHasRows(sheet: ImportSheet, codePrefix: string): void;
export declare function validateImportDto<T extends object>(dto: Record<string, unknown>, cls: Type<T>): Promise<{
    dto: T;
} | {
    details: {
        field?: string | null;
    }[];
}>;
