import { Prisma } from '@prisma/client';
type RawClient = Pick<Prisma.TransactionClient, '$queryRaw'>;
export interface MasterEntry {
    id: string;
    name: string;
    others: (string | null)[];
}
export interface UnitEntry extends MasterEntry {
    decimals: number;
}
export interface GroupEntry extends MasterEntry {
    taxId: string | null;
    hsn: string | null;
    unitId: string | null;
    presetId: string | null;
}
export interface CategoryEntry extends MasterEntry {
    taxId: string | null;
    hsn: string | null;
    unitId: string | null;
}
export interface TaxEntry extends MasterEntry {
    rate: Prisma.Decimal;
    cessPerc: Prisma.Decimal;
    cessQty: Prisma.Decimal;
}
export interface PresetEntry extends MasterEntry {
    code: string | null;
}
export interface ItemImportMasters {
    units: UnitEntry[];
    groups: GroupEntry[];
    brands: MasterEntry[];
    categories: CategoryEntry[];
    sections: MasterEntry[];
    taxes: TaxEntry[];
    presets: PresetEntry[];
    suppliers: MasterEntry[];
    godowns: MasterEntry[];
}
export interface PriceLevelRow {
    id: number;
    name: string;
    short: string | null;
    active: boolean;
}
export declare function loadItemImportMasters(client: RawClient, scope: {
    companyId: string;
    branchId: string;
}): Promise<ItemImportMasters>;
export declare function loadPriceLevels(client: RawClient): Promise<PriceLevelRow[]>;
export type MasterMatch<T> = {
    kind: 'OK';
    entry: T;
} | {
    kind: 'NONE';
} | {
    kind: 'MANY';
    names: string[];
};
export declare function matchMaster<T extends MasterEntry>(value: string, entries: readonly T[]): MasterMatch<T>;
export declare function rateOf(value: string): Prisma.Decimal | null;
export declare function matchTax(value: string, taxes: readonly TaxEntry[]): MasterMatch<TaxEntry> | {
    kind: 'RATE_MANY';
    names: string[];
};
export interface ItemImportHolders {
    names: Map<string, {
        name: string;
        createdOn: Date | null;
    }>;
    codes: Map<string, string>;
    skus: Map<string, string>;
    barcodes: Map<string, string>;
}
export declare function loadItemHolders(client: RawClient, input: {
    companyId: string;
    names: string[];
    codes: string[];
    skus: string[];
    barcodes: string[];
}): Promise<ItemImportHolders>;
export {};
