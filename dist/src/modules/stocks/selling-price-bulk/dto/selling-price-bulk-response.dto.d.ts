import { type CostBasis } from '../types/selling-price-bulk.types';
export declare class SellingPriceErrorFieldDto {
    field: string;
    message: string;
}
export declare class SellingPriceErrorResponseDto {
    success: false;
    message: string;
    errors: SellingPriceErrorFieldDto[];
}
export declare class SellingPriceLevelDto {
    level: number;
    markupPerc: number;
    priceWot: number;
    price: number;
    marginPerc: number;
}
export declare class SellingPriceRowDto {
    lineNo: number;
    itemId: string;
    itemCode: string | null;
    barcode: string | null;
    itemName: string;
    uomId: string;
    unitName: string | null;
    stockQty: number;
    mrp: number | null;
    salePrice: number | null;
    maxPrice: number;
    priceSource: string;
    priceScope: string | null;
    bucketId: string | null;
    costRate: number;
    costWot: number;
    costBasis: 'MRP' | 'ITEM' | 'PRICE_ROW' | null;
    minPrice: number;
    roundOff: number;
    taxPerc: number;
    inclTax: boolean;
    hasCess: boolean;
    levels: SellingPriceLevelDto[];
}
export declare class SellingPriceListMetaDto {
    limit: number;
    offset: number;
    count: number;
}
export declare class SellingPriceListDataDto {
    items: SellingPriceRowDto[];
    meta: SellingPriceListMetaDto;
}
export declare class SellingPriceListSuccessDto {
    success: true;
    message: string;
    data: SellingPriceListDataDto;
}
export declare class OtherBranchesStockCostDto {
    low: number;
    high: number;
    lowBranch: string;
    highBranch: string;
    branches: number;
}
export declare class SellingPriceLineLevelDto extends SellingPriceLevelDto {
    storedMarkupPerc: number | null;
}
declare const SellingPriceLineRowDto_base: import("@nestjs/common").Type<Omit<SellingPriceRowDto, "levels">>;
export declare class SellingPriceLineRowDto extends SellingPriceLineRowDto_base {
    levels: SellingPriceLineLevelDto[];
    lineKind: string;
    lineCost: number | null;
    lineCostWot: number | null;
    stockCost: number | null;
    stockCostWot: number | null;
    stockCostBasis: 'MRP' | 'ITEM' | null;
    otherBranchesStockCost: OtherBranchesStockCostDto | null;
    profitType: string;
    companyId: string | null;
    companyName: string | null;
    branchId: string | null;
    branchName: string | null;
    unitFactor: number;
    unitSlNo: number;
    isDefaultUnit: boolean;
    itemGroupName: string | null;
    taxName: string | null;
    trackPresetName: string | null;
    trackMrp: boolean;
    trackSalePrice: boolean;
    itemCompanyId: string | null;
    itemStockQty: number;
    itemStockUnit: string | null;
}
export declare class SellingPriceGridLineRowDto extends SellingPriceLineRowDto {
    recipeCostWot: number | null;
    recipeCost: number | null;
    recipeText: string | null;
    recipeMissing: string | null;
}
export declare class SellingPriceLinesMetaDto {
    limit: number;
    offset: number;
    count: number;
    lines: number;
}
export declare class SellingPriceLinesDataDto {
    items: SellingPriceGridLineRowDto[];
    meta: SellingPriceLinesMetaDto;
}
export declare class SellingPriceLinesSuccessDto {
    success: true;
    message: string;
    data: SellingPriceLinesDataDto;
}
export declare class SellingPriceNowPricedByDto {
    lineKind: string;
    branchId: string | null;
    ipmId: string;
    prices: number[];
}
export declare class SellingPriceBackDataDto {
    removed: number;
    removedIds: string[];
    nowPricedBy: SellingPriceNowPricedByDto;
}
export declare class SellingPriceBackSuccessDto {
    success: true;
    message: string;
    data: SellingPriceBackDataDto;
}
export declare class SellingPriceBucketsSuccessDto {
    success: true;
    message: string;
    data: SellingPriceRowDto[];
}
export declare class SellingPriceProblemDto {
    lineNo: number;
    itemId: string;
    itemCode: string | null;
    itemName: string;
    uomId: string;
    bucketId: string | null;
    level: number | null;
    verdict: string;
    message: string;
    code?: string;
    rule?: string;
    cost?: number;
    lineCost?: number | null;
    stockCost?: number | null;
    branchId?: string | null;
    branchName?: string | null;
    params?: Record<string, string | number>;
    user?: {
        title: string;
        line: string;
        todo: string;
    };
}
export declare class SellingPriceNoStockRowDto {
    bucketId: string;
    itemId: string;
    itemCode: string | null;
    itemName: string;
    uomId: string;
    unitName: string | null;
    mrp: number | null;
    salePrice: number | null;
}
export declare class SellingPriceSavedRowDto {
    lineNo: number;
    bucketId: string;
    scheduled: boolean;
    effectiveFrom: string;
    effectiveTo: string;
    costRate: number;
    costWot: number;
    costBasis: CostBasis | null;
}
export declare class SellingPriceSaveDataDto {
    saved: number;
    effectiveFrom: string;
    rows: SellingPriceSavedRowDto[];
    masterRowsSaved: number;
    noStock: SellingPriceNoStockRowDto[];
    needsConfirm: boolean;
    problems: SellingPriceProblemDto[];
    belowCostPolicy: string;
}
export declare class SellingPriceSaveSuccessDto {
    success: true;
    message: string;
    data: SellingPriceSaveDataDto;
}
export declare class SellingPriceSchedulePreviousDto {
    bucketId: string | null;
    priceScope: string | null;
    levels: SellingPriceLevelDto[];
}
export declare class SellingPriceScheduleRowDto extends SellingPriceRowDto {
    effectiveFrom: string;
    effectiveTo: string;
    previous: SellingPriceSchedulePreviousDto | null;
}
export declare class SellingPriceScheduleSuccessDto {
    success: true;
    message: string;
    data: SellingPriceScheduleRowDto[];
}
export declare class SellingPriceScheduleCancelDataDto {
    bucketId: string;
    restoredId: string | null;
    restoredTo: string | null;
}
export declare class SellingPriceScheduleCancelSuccessDto {
    success: true;
    message: string;
    data: SellingPriceScheduleCancelDataDto;
}
export {};
