declare class ScvHeaderResponseDto {
    scvId: string | null;
    accYear: string;
    companyId: string;
    branchId: string;
    deviceId: string;
    deviceCode: string | null;
    mode: string;
    title: string;
    slno: number | null;
    refno: string | null;
    docDate: string;
    docDatetime: string | null;
    toGodownId: string;
    toGodownName: string | null;
    fromGodownId: string | null;
    fromGodownName: string | null;
    packedByEmpId: string | null;
    packedByName: string | null;
    remarks: string | null;
    status: string | null;
    versionNo: number | null;
    postedOn: string | null;
    cancelledOn: string | null;
    cancelReason: string | null;
    outSvhId: string | null;
    inSvhId: string | null;
    accountsVoucherId: string | null;
}
declare class ScvTotalsResponseDto {
    lines: number;
    inputs: number;
    madeQty: number;
    madeValue: number;
    inputValue: number;
    packingValue: number;
    scrapValue: number;
    writtenOffValue: number;
    backValue: number;
    outValue: number;
    backScaled: boolean;
}
declare class ScvDocumentResponseDto {
    header: ScvHeaderResponseDto;
    items: object[];
    inputs: object[];
    scrap: object[];
    totals: ScvTotalsResponseDto;
    checks: object;
    problems?: object[];
    notes?: object[];
}
export declare class StockConversionDocumentResponseDto {
    success: boolean;
    message: string;
    data: ScvDocumentResponseDto;
}
export {};
