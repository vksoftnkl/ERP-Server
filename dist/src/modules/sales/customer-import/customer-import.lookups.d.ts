import type { Prisma } from '@prisma/client';
import { loadGstinHolders, type GstinHolderEntry, type ImportStateEntry } from "../../../common/master-import/import-lookups";
import { isLiveBranchOf } from "../../../common/master-import/import-scope";
import { type NameHolder } from "../../../common/party/party-name-offer";
export { isLiveBranchOf, loadGstinHolders, type GstinHolderEntry };
type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
export interface AreaEntry {
    id: string;
    name: string;
}
export interface GroupEntry {
    id: string;
    name: string;
}
export interface PriceLevelEntry {
    id: number;
    name: string;
    short: string | null;
}
export type StateEntry = ImportStateEntry;
export interface CustomerImportMasters {
    areas: AreaEntry[];
    groups: GroupEntry[];
    priceLevels: PriceLevelEntry[];
    states: StateEntry[];
}
export interface MobileHolderEntry {
    mobile: string;
    id: string;
    name: string;
}
export interface CustomerImportHolders {
    names: NameHolder[];
    gstins: Map<string, GstinHolderEntry[]>;
    mobiles: Map<string, MobileHolderEntry[]>;
}
export declare function loadImportMasters(client: RawClient, companyId: string): Promise<CustomerImportMasters>;
export declare function loadMobileHolders(client: RawClient, companyId: string, mobiles: readonly string[]): Promise<Map<string, MobileHolderEntry[]>>;
export declare function loadImportHolders(client: RawClient, input: {
    companyId: string;
    names: string[];
    gstins: string[];
    mobiles: string[];
}): Promise<CustomerImportHolders>;
export interface LiveLoyaltyProgram {
    id: string;
    name: string;
    expiryBasis: string;
    validDays: number | null;
    endDate: string | null;
    custScope: 'ALL' | 'LIST';
    typesIn: string[];
    typesOut: string[];
}
export declare function loadLivePrograms(client: RawClient, scope: {
    companyId: string;
    branchId: string;
    day: string;
}): Promise<LiveLoyaltyProgram[]>;
export declare function loadCardHolders(client: RawClient, companyId: string, cards: readonly string[]): Promise<Map<string, string>>;
