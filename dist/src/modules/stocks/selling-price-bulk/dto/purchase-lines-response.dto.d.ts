import { SellingPriceLineRowDto } from './selling-price-bulk-response.dto';
export declare class FromBillLevelDto {
    level: number;
    price: number;
    from: string;
}
export declare class FromBillProposalDto {
    cost: number;
    costWot: number;
    levels: FromBillLevelDto[];
    minPrice: number | null;
    maxPrice: number | null;
}
export declare class FromBillChainDto {
    uomId: string;
    unitName: string | null;
    factor: number;
    way: string;
}
export declare class FromBillLaterBillDto {
    piId: string;
    accYear: string;
    refno: string;
    docDate: string;
    branchName: string | null;
    cost: number;
}
export declare class FromBillChangeDto {
    at: string;
    who: string | null;
    source: string;
}
export declare class FromBillDto {
    kind: string;
    billLines: number[];
    qty: number;
    freeQty: number;
    unitName: string | null;
    rate: number;
    landedCostWot: number;
    landedCost: number;
    landedCostTax: 'ADDED' | 'NONE' | 'IN_COST';
    chainFrom: FromBillChainDto | null;
    laterBill: FromBillLaterBillDto | null;
    proposed: FromBillProposalDto | null;
    sameAsNow: boolean;
    words: string;
    changedSince: FromBillChangeDto | null;
    profitType: string | null;
    roundOff: number | null;
}
export declare class PurchaseViewRowDto extends SellingPriceLineRowDto {
    fromBill: FromBillDto;
}
export declare class PurchaseViewBillDto {
    piId: string;
    accYear: string;
    refno: string;
    docDate: string;
    supplierInvNo: string | null;
    supplierName: string | null;
    branchId: string;
    branchName: string | null;
    postedOn: string | null;
    postedBy: string | null;
    afterPurchase: string;
    reviewedOn: string | null;
    reviewedBy: string | null;
}
export declare class PurchaseViewMetaDto {
    items: number;
    lines: number;
    bought: number;
    chain: number;
    laterBill: number;
    noPrice: number;
    toChange: number;
    latestLines: number;
}
export declare class PurchaseViewDataDto {
    bill: PurchaseViewBillDto;
    items: PurchaseViewRowDto[];
    meta: PurchaseViewMetaDto;
}
export declare class PurchaseViewSuccessDto {
    success: true;
    message: string;
    data: PurchaseViewDataDto;
}
