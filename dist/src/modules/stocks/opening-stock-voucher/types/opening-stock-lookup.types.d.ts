export interface OpeningStockItemLookup {
    itemId: string;
    itemCode: string | null;
    itemName: string;
    barcode: string | null;
    uomId: string;
    unitName: string;
    unitDecimalCount: number | null;
    toBaseFactor: number;
    baseUomId: string;
    taxPerc: number;
    cessPerc: number;
    cessUnit: number;
    trackSignature: string;
    countWithWeight: boolean;
    mrp: number;
    salePrice: number;
    loadRate: number;
    unloadRate: number;
    alreadyOpened: boolean;
}
export interface OpeningStockItemLookupArgs {
    companyId?: string | null;
    branchId?: string | null;
    itemId: string;
    uomId?: string;
    onDate: string;
    godownId?: string;
    bucket?: string;
}
