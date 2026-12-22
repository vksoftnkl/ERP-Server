import { PgService } from "../../database/pg/pg.service";
import type { AskAnswerColumn } from './ai-answer.schema';
import { AiSqlAccess } from './ai-sql-access';
import { type AiSqlGuardPass } from './ai-sql-guard';
export type AiCell = string | null;
export type AiFieldKind = 'number' | 'integer' | 'date' | 'datetime' | 'boolean' | 'text';
export interface AiField {
    name: string;
    dataTypeId: number;
    kind: AiFieldKind;
}
export interface AiRunScope {
    companyId: string;
    branchIds: readonly string[];
    todayIso: string;
}
export interface AiRunOptions {
    timeoutMs: number;
    rowCap: number;
}
export interface AiRunResult {
    fields: AiField[];
    rows: Array<Record<string, AiCell>>;
    rowCount: number;
    truncated: boolean;
    dbMs: number;
    views: string[];
}
export declare function expandAiSql(sql: string, pass: AiSqlGuardPass): string;
export declare function maskQuoted(text: string, sql: string): string;
export declare function pgErrorReason(e: unknown, sql: string): string;
export declare function mapRunError(e: unknown, sql: string): unknown;
export declare function fieldKind(dataTypeId: number): AiFieldKind;
export declare function istDateTime(d: Date): string;
export declare function cellText(v: unknown): AiCell;
export declare function buildColumns(aiColumns: readonly AskAnswerColumn[], fields: readonly AiField[]): AskAnswerColumn[];
export declare function sumTotals(columns: readonly AskAnswerColumn[], rows: ReadonlyArray<Record<string, AiCell>>): Record<string, string>;
export declare function assertResultSize(rows: ReadonlyArray<Record<string, AiCell>>, maxCell?: number, maxTotal?: number): void;
export declare class AiQueryRunner {
    private readonly pg;
    private readonly access;
    constructor(pg: PgService, access: AiSqlAccess);
    run(sql: string, scope: AiRunScope, opts: AiRunOptions): Promise<AiRunResult>;
    private loginError;
    private fields;
}
