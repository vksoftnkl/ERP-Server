import { PRICE_SCOPES } from '../types/selling-price-bulk.types';
export declare const MAX_SAVE_ROWS = 1000;
export declare const SELLING_PROFIT_TYPES: readonly ["By %", "By Rs", "By User"];
export declare class SaveSellingPriceLevelDto {
    level: number;
    price?: number | null;
    priceWot?: number;
    markupPerc?: number;
}
declare const SaveSellingPriceLevelStrictDto_base: import("@nestjs/common").Type<Omit<SaveSellingPriceLevelDto, "price">>;
export declare class SaveSellingPriceLevelStrictDto extends SaveSellingPriceLevelStrictDto_base {
    price: number;
}
export declare class SaveSellingPriceRowDto {
    lineNo?: number;
    itemId: string;
    uomId: string;
    bucketId?: string | null;
    priceScope?: (typeof PRICE_SCOPES)[number] | null;
    mrp?: number | null;
    salePrice?: number | null;
    levels: SaveSellingPriceLevelDto[];
    costPrice?: number | null;
    minPrice?: number | null;
    roundOff?: number | null;
    profitType?: (typeof SELLING_PROFIT_TYPES)[number] | null;
    scope?: (typeof PRICE_SCOPES)[number] | null;
    isNew?: boolean;
    maxPrice?: number | null;
}
export declare class SaveFromPurchaseDto {
    piId: string;
    accYear: string;
}
export declare class SaveSellingPriceBulkDto {
    companyId: string;
    branchId: string;
    scope?: (typeof PRICE_SCOPES)[number];
    confirmed?: boolean;
    effectiveFrom?: string;
    rows: SaveSellingPriceRowDto[];
    userId?: string;
    originMenuId?: number;
    fromPurchase?: SaveFromPurchaseDto;
}
export {};
