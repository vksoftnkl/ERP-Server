import { Prisma } from '@prisma/client';
import { type PurErrorDetail } from './purchase.errors';
export declare const GRN_UNKNOWN_SUPPLIER_KEY = "purchase.grn_unknown_supplier_id";
type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;
export declare function placeholderIdOf(value: string | null | undefined): string | null;
export declare const sameId: (a: string | null | undefined, b: string | null | undefined) => boolean;
export declare function unknownSupplierId(db: Db, companyId: string, branchId: string | null): Promise<string | null>;
export declare function unknownSupplier(db: Db, companyId: string, branchId: string | null): Promise<{
    id: string;
    name: string;
} | null>;
export declare function unknownSupplierLedgers(db: Db, ids: readonly (string | null | undefined)[]): Promise<Set<string>>;
export declare function isUnknownSupplierLedger(db: Db, ledId: string | null | undefined): Promise<boolean>;
export declare function unknownSupplierNotHere(field: string): PurErrorDetail;
export declare function assertNotUnknownSupplier(db: Db, parties: readonly {
    id: string | null | undefined;
    field: string;
}[]): Promise<void>;
export {};
