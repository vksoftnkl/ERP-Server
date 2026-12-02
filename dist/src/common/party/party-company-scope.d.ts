export type OtherCompanyRefusal = (field: string, message: string) => never;
export declare function partyScopeCompany(tokenCompanyId: string | null | undefined, requestedCompanyId: string | null | undefined, refuse: OtherCompanyRefusal): string | null;
export declare function inPartyScope(rowCompanyId: string | null | undefined, scope: string | null): boolean;
export declare function assertInPartyScope(rowCompanyId: string | null | undefined, scope: string | null, refuse: OtherCompanyRefusal, field: string, what: string): void;
