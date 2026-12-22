import type { Prisma } from '@prisma/client';
import { type GstinHolderEntry, type ImportStateEntry } from "../../../common/master-import/import-lookups";
import { type NameHolder } from "../../../common/party/party-name-offer";
type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
export interface SupplierGroupEntry {
    id: string;
    name: string;
    short: string | null;
    alias: string | null;
}
export interface SupplierImportMasters {
    groups: SupplierGroupEntry[];
    states: ImportStateEntry[];
}
export interface PhoneHolderEntry {
    mobile: string;
    id: string;
    name: string;
}
export interface SupplierImportHolders {
    names: NameHolder[];
    gstins: Map<string, GstinHolderEntry[]>;
    phones: Map<string, PhoneHolderEntry[]>;
}
export declare function loadImportMasters(client: RawClient): Promise<SupplierImportMasters>;
export declare function loadTemplateBranch(client: RawClient, companyId: string, branchId: string | null): Promise<{
    id: string;
    name: string;
} | null>;
export declare function loadPhoneHolders(client: RawClient, companyId: string, phones: readonly string[]): Promise<Map<string, PhoneHolderEntry[]>>;
export declare function loadImportHolders(client: RawClient, input: {
    companyId: string;
    names: string[];
    gstins: string[];
    phones: string[];
}): Promise<SupplierImportHolders>;
export {};
