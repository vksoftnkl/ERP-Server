export declare const FIXED_PREFIX: string;
export declare const FIXED_PREFIX_SHA256: string;
export declare function fixedPrefixExampleSql(): string[];
export interface FollowUpStep {
    question: string;
    sql: string;
}
export interface VolatileTurnInput {
    todayIso: string;
    financialYear: string | null;
    branchNames: readonly string[];
    loginBranchName: string | null;
    followUps?: readonly FollowUpStep[];
    question: string;
}
export declare function buildVolatileTurn(input: VolatileTurnInput): string;
export declare function buildRetryTurn(volatileTurn: string, failedSql: string, reason: string): string;
export declare function estimateTokens(text: string): number;
