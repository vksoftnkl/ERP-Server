import { Prisma } from '@prisma/client';
import { type PurErrorDetail } from '../common/purchase.errors';
export interface GrnSupplierLine {
    index: number;
    lineNo: number;
    itemId: string;
    poItemId: string | null | undefined;
}
type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;
export declare function grnSupplierRules(db: Db, a: {
    companyId: string;
    branchId: string;
    docDate: string;
    supplierId: string | null | undefined;
    lines: readonly GrnSupplierLine[];
    placeholderId?: string | null;
}): Promise<{
    placeholderId: string | null;
    underPlaceholder: boolean;
    problems: PurErrorDetail[];
}>;
export declare function trackedBySupplier(db: Db, companyId: string, branchId: string, docDate: string, itemIds: readonly string[]): Promise<Set<string>>;
export declare const SUPPLIER_REQUIRED: {
    readonly field: "header.supplierId";
    readonly code: "PUR_SUPPLIER_REQUIRED";
    readonly message: "Pick the supplier — a GRN posts against its supplier.";
};
export declare function realSupplierRequired(): PurErrorDetail;
export type BlankSupplierOutcome = {
    kind: 'REQUIRED';
} | {
    kind: 'NOT_SET';
} | {
    kind: 'ASK';
    placeholder: {
        id: string;
        name: string;
    };
};
export declare function blankSupplierOutcome(db: Prisma.TransactionClient, companyId: string, branchId: string): Promise<BlankSupplierOutcome>;
export declare function blankSupplierIssue(o: BlankSupplierOutcome): PurErrorDetail & {
    level: 'REFUSE' | 'WARN';
};
export declare function resolveBlankSupplier(db: Prisma.TransactionClient, a: {
    companyId: string;
    branchId: string;
    confirmed: boolean;
}): Promise<string>;
export {};
