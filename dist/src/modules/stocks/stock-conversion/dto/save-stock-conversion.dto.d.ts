import { type ScvMode } from '../stock-conversion.constants';
export declare class ScvChoiceDto {
    recipeLineNo: number;
    inputItemId: string;
}
export declare class ScvItemDto {
    lineNo: number;
    itemId: string;
    qty: number;
    batchNo?: string | null;
    expiryDate?: string | null;
    packingRate?: number | null;
    newMrp?: number | null;
    newPrice?: number | null;
    stickers?: number | null;
    choices?: ScvChoiceDto[];
    lotId?: string | null;
}
export declare class ScvInputDto {
    inputItemId: string;
    fromGodownId?: string | null;
    actualUsed?: number | null;
    count?: number | null;
}
export declare class ScvScrapDto {
    lineNo: number;
    itemId: string;
    fromInputItemId?: string | null;
    qty: number;
    rate?: number | null;
    intoGodownId?: string | null;
    suggested?: boolean;
}
export declare class ScvBackDto {
    inputItemId: string;
    lotId: string;
    back: number;
}
export declare class ScvHeaderDto {
    scvId?: string;
    newScvId?: string;
    accYear: string;
    companyId: string;
    branchId: string;
    deviceId: string;
    mode: ScvMode;
    docDate: string;
    toGodownId: string;
    fromGodownId?: string | null;
    packedByEmpId?: string | null;
    remarks?: string | null;
    post?: boolean;
    confirmAboveLoss?: boolean;
    confirmBelowCost?: boolean;
    confirmKgPerCount?: boolean;
}
export declare class SaveStockConversionDto {
    header: ScvHeaderDto;
    items: ScvItemDto[];
    inputs?: ScvInputDto[];
    scrap?: ScvScrapDto[];
    back?: ScvBackDto[];
}
export declare class PostStockConversionDto {
    scvId: string;
    accYear: string;
    companyId: string;
    branchId: string;
    confirmAboveLoss?: boolean;
    confirmBelowCost?: boolean;
    confirmKgPerCount?: boolean;
}
export declare class CancelStockConversionDto {
    scvId: string;
    accYear: string;
    companyId: string;
    branchId: string;
    reason?: string | null;
}
export declare class GetStockConversionQueryDto {
    companyId: string;
    branchId: string;
    accYear: string;
    scvId: string;
}
export declare class StockCleaningQueryDto {
    companyId: string;
    branchId: string;
    accYear: string;
    docDate: string;
}
