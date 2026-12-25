import { type AutoRole } from '../bill-auto-charges';
export declare class BillAutoChargeLineDto {
    key?: string | null;
    sbiId?: string | null;
    sbiItemId: string;
    sbiItemUnitId: string;
    sbiBillQty: string | number;
    sbiSrcDocType?: string | null;
    sbiSrcDocId?: string | null;
    sbiSrcItemId?: string | null;
}
export declare class BillAutoChargesDto {
    sbCompanyId: string;
    sbBranchId: string;
    sbId?: string | null;
    sbAccYear?: string | null;
    sbCustId?: string | null;
    sbShipAddrId?: string | null;
    sbPriceLevel?: number | null;
    sbHasFreight?: boolean;
    sbHasLoad?: boolean;
    sbHasUnload?: boolean;
    carriedRoles?: AutoRole[];
    sbSrcDocType?: string | null;
    sbSrcDocId?: string | null;
    items: BillAutoChargeLineDto[];
}
