declare class StickerScopeDto {
    companyId: string;
    branchId: string;
}
export declare class StickerFromItemsQueryDto extends StickerScopeDto {
    purposeCode: string;
    priceLevel: number;
    groupId?: string;
    brandId?: string;
    supplierId?: string;
    name?: string;
    stickerOnly?: boolean;
    labelsMode?: string;
    labelsEach?: number;
}
declare class StickerDocRefFields extends StickerScopeDto {
    docType: string;
    docId: string;
    accYear: string;
}
export declare class StickerFromDocQueryDto extends StickerDocRefFields {
    purposeCode: string;
    priceLevel: number;
    stickerOnly?: boolean;
}
export declare class StickerDocStateQueryDto extends StickerDocRefFields {
}
export declare class StickerResolveLineDto {
    key: string;
    code?: string;
    itemId?: string;
    unitId?: string;
    lotId?: string;
    templateId?: string;
    labels?: number;
}
export declare class StickerResolveDto extends StickerScopeDto {
    purposeCode: string;
    priceLevel: number;
    lines: StickerResolveLineDto[];
}
export declare class StickerLotsQueryDto extends StickerScopeDto {
    itemId: string;
    unitId: string;
}
export declare class StickerPreviewLineDto {
    itemId: string;
    unitId: string;
    lotId?: string;
}
export declare class StickerPreviewDto extends StickerScopeDto {
    templateId: string;
    priceLevel: number;
    line: StickerPreviewLineDto;
    printerDpi?: number;
}
export declare class StickerPrintLineDto {
    itemId: string;
    unitId: string;
    lotId?: string;
    labels: number;
    srcLineId?: string;
}
export declare class StickerSourceDto {
    docType: string;
    docId: string;
    accYear: string;
}
export declare class StickerPrintDto extends StickerScopeDto {
    purposeCode: string;
    templateId?: string;
    printerName?: string;
    printerDpi?: number;
    startAt?: number;
    priceLevel: number;
    source?: StickerSourceDto;
    lines: StickerPrintLineDto[];
    inspect?: boolean;
}
declare class StickerJobRefDto extends StickerScopeDto {
    accYear: string;
    jobId: string;
}
export declare class StickerJobStatusDto extends StickerJobRefDto {
    status: 'PRINTED' | 'FAILED';
    printerMessage?: string;
}
export declare class StickerReprintLineDto {
    lineId: string;
    labels: number;
}
export declare class StickerReprintDto extends StickerJobRefDto {
    reasonCode?: string;
    reasonNote?: string;
    printerName?: string;
    printerDpi?: number;
    startAt?: number;
    lines: StickerReprintLineDto[];
    inspect?: boolean;
}
export declare class StickerResendDto extends StickerJobRefDto {
    printerName?: string;
    printerDpi?: number;
    inspect?: boolean;
}
export declare class StickerJobGetQueryDto extends StickerScopeDto {
    accYear: string;
    id: string;
}
export declare class StickerTestPrintDto extends StickerScopeDto {
    templateId: string;
    printerName: string;
    printerDpi?: number;
    counterName?: string;
}
export {};
