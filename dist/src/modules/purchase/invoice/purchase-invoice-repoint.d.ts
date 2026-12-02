import { Prisma } from '@prisma/client';
export interface RepointGrn {
    grnId: string;
    accYear: string;
    refno: string;
}
type Tx = Prisma.TransactionClient;
export declare function grnTakeable(grnSupplierId: string | null | undefined, billSupplierId: string, placeholderId: string | null | undefined): boolean;
export declare function repointGrnsOf(facts: Iterable<{
    grn_id: string;
    gri_acc_year: string;
    grn_refno: string;
    grn_supplier_id: string | null;
}>, placeholderId: string | null | undefined, billSupplierId: string): RepointGrn[];
export declare function lockGrnsOfLines(tx: Tx, griIds: readonly string[]): Promise<void>;
export declare function repointPlaceholderGrns(tx: Tx, a: {
    grns: readonly RepointGrn[];
    companyId: string;
    deviceId: string | null;
    placeholder: {
        id: string;
        name: string;
    };
    supplier: {
        id: string;
        name: string;
    };
    billRefno: string;
    actor: string;
}): Promise<void>;
export {};
