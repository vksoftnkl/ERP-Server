import { Prisma } from '@prisma/client';
import { type PartyRefusal } from './party-balance.service';
export declare const PARTY_GSTIN_IN_USE = "PARTY_GSTIN_IN_USE";
export type GstinHolderKind = 'SUPPLIER' | 'CUSTOMER' | 'LEDGER';
export interface GstinHolder {
    id: string;
    name: string;
    kind: GstinHolderKind;
    companyId: string | null;
}
type GstinClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
export declare function normalizeGstinForCompare(gstin: string | null | undefined): string;
export declare function findGstinHolders(client: GstinClient, input: {
    gstin: string;
    companyId: string | null;
    excludeId?: string | null;
}): Promise<GstinHolder[]>;
export declare function gstinInUseRefusal(field: string, gstin: string, holders: readonly GstinHolder[]): PartyRefusal & {
    confirmable: true;
    holders: GstinHolder[];
};
export declare function assertGstinFree(client: GstinClient, input: {
    gstin: string | null | undefined;
    companyId: string | null;
    excludeId?: string | null;
    field: string;
    confirmed?: boolean;
}): Promise<void>;
export declare function gstinCheckNeeded(isCreate: boolean, next: {
    gstin: string | null | undefined;
    companyId: string | null;
}, stored: {
    gstin: string | null | undefined;
    companyId: string | null;
} | null): boolean;
export {};
