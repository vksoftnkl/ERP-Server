import { Prisma } from '@prisma/client';
export type GrnDocNoField = 'header.challanNo' | 'header.supplierInvNo';
export interface GrnChallanHolder {
    grnId: string;
    accYear: string;
    refno: string;
    docDate: string;
    status: string;
    number: string;
}
type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;
export declare function normalizeDocNo(v: string | null | undefined): string;
export declare function findChallanHolders(db: Db, a: {
    companyId: string;
    supplierId: string;
    field: GrnDocNoField;
    number: string;
    excludeGrnId?: string | null;
}): Promise<GrnChallanHolder[]>;
export declare function holdersText(holders: readonly GrnChallanHolder[]): string;
export declare function challanDuplicateRefusal(field: GrnDocNoField, number: string, holders: readonly GrnChallanHolder[]): {
    confirmable: true;
    holders: GrnChallanHolder[];
    user?: {
        line: string;
        title: string;
        todo: string;
    } | undefined;
    field: GrnDocNoField;
    code: "PUR_GRN_CHALLAN_DUPLICATE";
    message: string;
};
export declare function assertChallanFree(db: Db, a: {
    companyId: string;
    supplierId: string | null;
    challanNo?: string | null;
    supplierInvNo?: string | null;
    excludeGrnId?: string | null;
    confirmed?: boolean;
    fields?: readonly GrnDocNoField[];
}): Promise<void>;
export declare function challanFieldsToAsk(stored: {
    supplierId: string | null;
    challanNo: string | null;
    supplierInvNo: string | null;
    status: string;
} | null, next: {
    supplierId: string | null;
    challanNo?: string | null;
    supplierInvNo?: string | null;
    post: boolean;
}): GrnDocNoField[];
export {};
