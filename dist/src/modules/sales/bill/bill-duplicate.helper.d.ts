export declare const BILL_REFNO_INDEX = "ux_sb_bill_refno";
export interface BillNoAttempt {
    companyId: string;
    branchId: string;
    accYear: string;
    refno: string;
}
export declare function recordBillNoAttempt(error: unknown, attempt: BillNoAttempt): void;
export declare function billNoAttemptOf(error: unknown): BillNoAttempt | null;
export type BillDuplicateTargetKind = 'BILL_NO' | 'OTHER' | 'INDEX' | 'UNKNOWN';
export declare function billDuplicateTargetKind(target: string | null): BillDuplicateTargetKind;
export interface BillDuplicateLookups {
    parentIndexOf(name: string): Promise<string | null>;
    billNoIsLive(attempt: BillNoAttempt): Promise<boolean>;
}
export declare function isBillNoClash(error: unknown, lookups: BillDuplicateLookups): Promise<boolean>;
