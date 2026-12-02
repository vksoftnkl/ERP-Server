import { SaveBillDto } from "../../../modules/sales/bill/dto/save-bill.dto";
import { SaveBillItemDto } from "../../../modules/sales/bill/dto/save-bill-item.dto";
export declare const MOBILE_BILL_TYPE = "CREDIT";
declare const MobileBillLineDto_base: import("@nestjs/common").Type<Omit<SaveBillItemDto, "sbiId" | "sbiBillId" | "sbiCompanyId" | "sbiBranchId" | "sbiTenantId" | "sbiAccYear" | "sbiCogsAmt" | "sbiSrcDocType" | "sbiSrcDocId" | "sbiSrcDocYear" | "sbiSrcDocRefno" | "sbiSrcDocLineNo" | "sbiSrcItemQty" | "sbiSrcFreeQty" | "sbiSrcItemId" | "sbiCreatedBy" | "sbiModifiedBy">>;
export declare class MobileBillLineDto extends MobileBillLineDto_base {
}
declare const CreateMobileBillDto_base: import("@nestjs/common").Type<Omit<SaveBillDto, "charges" | "items" | "post" | "sbId" | "sbBillRefno" | "sbAccYear" | "sbDeliveryStatus" | "adjustments" | "tenders" | "sbBranchId" | "sbTenantId" | "sbSessionId" | "sbCounterId" | "sbDeviceType" | "sbDeviceId" | "sbBillSlno" | "sbBillMode" | "sbStatus" | "sbPostedVoucherId" | "sbDocRegisterId" | "sbApprovedOn" | "sbApprovedBy" | "sbCancelReason" | "sbVersionNo" | "sbPrintCount" | "sbRevisionNo" | "sbCogsAmt" | "sbLoyaltyEarned" | "sbLoyaltyRedeemed" | "sbReturnedAmt" | "sbReturnStatus" | "sbHasDc" | "sbSrcDocType" | "sbSrcDocId" | "sbSrcDocRefno" | "sbSrcDocDate" | "sbSrcDocYear" | "sbCreatedBy" | "sbModifiedBy" | "sbUserId" | "sbBillType">>;
export declare class CreateMobileBillDto extends CreateMobileBillDto_base {
    sbClientUuid: string;
    deviceUid: string;
    sbBillType?: string;
    items: MobileBillLineDto[];
}
export declare class MobileBillOptionsQueryDto {
    companyId: string;
    deviceUid: string;
}
export {};
