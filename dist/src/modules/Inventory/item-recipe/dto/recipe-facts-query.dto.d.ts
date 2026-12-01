export declare const MAX_FACT_INPUTS = 100;
export declare const MAX_FACT_SCOPES = 50;
export declare const ALL_BRANCHES_SCOPE = "ALL";
export declare class RecipeFactsQueryDto {
    companyId: string;
    branchId: string;
    itemId?: string;
    inputIds?: string[];
    scopes?: string[];
}
