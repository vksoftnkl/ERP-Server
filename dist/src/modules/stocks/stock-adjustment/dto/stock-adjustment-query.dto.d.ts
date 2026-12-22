import { type StockBucket } from '../../stock-voucher/types/stock-voucher.types';
export declare const PICK_STOCK_MENU_IDS: readonly [264, 41, 192];
export type PickStockMenuId = (typeof PICK_STOCK_MENU_IDS)[number];
export declare class StockAdjustmentScopeQueryDto {
    companyId: string;
    branchId: string;
    accYear: string;
}
export declare class StockAdjustmentRefQueryDto extends StockAdjustmentScopeQueryDto {
    svhId: string;
}
export declare class StockAdjustmentRefDto {
    svhId: string;
    accYear: string;
    companyId: string;
    branchId: string;
    userId?: string;
}
export declare class CancelStockAdjustmentDto extends StockAdjustmentRefDto {
    reason: string;
}
export declare class PickStockQueryDto {
    companyId: string;
    branchId: string;
    godownId: string;
    itemId?: string;
    bucket?: StockBucket;
    search?: string;
    batchNo?: string;
    limit?: number;
    menuId?: PickStockMenuId;
}
