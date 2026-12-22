export declare const AI_ALLOWED_FUNCTIONS: ReadonlySet<string>;
export interface AiSqlGuardPass {
    ok: true;
    views: string[];
    hasOwnWith: boolean;
    afterWithOffset: number;
}
export interface AiSqlGuardRefusal {
    ok: false;
    reason: string;
}
export type AiSqlGuardResult = AiSqlGuardPass | AiSqlGuardRefusal;
export declare function ensureSqlParser(): Promise<void>;
export interface AiSqlGuardOptions {
    recordFunctions?: ReadonlySet<string>;
}
export declare function guardAiSql(sql: string, opts?: AiSqlGuardOptions): Promise<AiSqlGuardResult>;
export declare function guardAiSqlSync(sql: string, opts?: AiSqlGuardOptions): AiSqlGuardResult;
export declare const RECORD_ARG_FUNCTIONS: ReadonlySet<string>;
