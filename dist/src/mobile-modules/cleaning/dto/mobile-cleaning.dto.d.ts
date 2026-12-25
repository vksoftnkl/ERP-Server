export declare class MobileCleaningOpenQueryDto {
    deviceUid: string;
    branchId?: string;
}
export declare class MobileCleaningSaveDto {
    deviceUid: string;
    clientUuid: string;
    companyId: string;
    branchId: string;
    docDate: string;
    itemId: string;
    inputItemId: string;
    empId: string;
    birds: number;
    cleanedKg: number;
    liveKg?: number | null;
    fromGodownId: string;
    toGodownId: string;
    confirmKgPerBird?: boolean;
    confirmAboveLoss?: boolean;
    confirmBelowCost?: boolean;
}
