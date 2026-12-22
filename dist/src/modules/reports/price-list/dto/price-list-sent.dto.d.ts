export declare class PriceListSendCustomersQueryDto {
    companyId: string;
    branchId?: string;
    customerId?: string;
    groupId?: string;
    areaId?: string;
    search?: string;
    page?: number;
    limit?: number;
}
export declare class PriceListSentRecordDto {
    runId: string;
    customerId?: string | null;
    number: string;
    lang?: string;
    sameList?: boolean;
    pageCount?: number | null;
    fileName?: string | null;
    greeting?: string | null;
    message?: string | null;
    text?: string | null;
    templateId?: string | null;
    templateName?: string | null;
    deviceId?: string | null;
}
export declare class PriceListSentQueryDto {
    companyId: string;
    branchId?: string;
    from?: string;
    to?: string;
    customerId?: string;
    way?: string;
    page?: number;
    limit?: number;
}
export declare class PriceListSentGetDto {
    sentId: string;
}
