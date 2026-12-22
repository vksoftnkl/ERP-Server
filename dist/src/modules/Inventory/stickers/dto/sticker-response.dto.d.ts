export declare class StickerProblemDto {
    code: string;
    message: string;
}
export declare class StickerLineDto {
    key: string;
    itemId: string | null;
    itemName: string | null;
    itemNameTa: string | null;
    itemCode: string | null;
    unitId: string | null;
    unitName: string | null;
    isDefaultUnit: boolean;
    barcode: string | null;
    barcodeSource: string | null;
    lotId: string | null;
    batchNo: string | null;
    mfgDate: string | null;
    expiryDate: string | null;
    lotRequired: boolean;
    lotCount: number;
    mrp: number | null;
    price: number | null;
    priceLevel: number;
    costCode: string | null;
    priceCode: string | null;
    templateId: string | null;
    templateName: string | null;
    designSource: string;
    designHasBarcode: boolean;
    labelWidthMm: number | null;
    labelHeightMm: number | null;
    labelsAcross: number | null;
    labelsDown: number | null;
    paperCode: string | null;
    labels: number;
    stockQty: number | null;
    lastPrintedOn: string | null;
    lastPrintedLabels: number | null;
    problem: StickerProblemDto | null;
}
export declare class StickerAssignmentDto {
    purposeId: string;
    purposeCode: string;
    purposeName: string;
    ptaId: string | null;
    scope: string | null;
    templateId: string | null;
    templateName: string | null;
    printerName: string | null;
    printerSource: string | null;
    lastPriceLevel: number;
}
declare class StickerSkippedDto {
    noStock: number;
}
export declare class StickerFromItemsDataDto {
    lines: StickerLineDto[];
    skipped: StickerSkippedDto;
    assignment: StickerAssignmentDto;
}
export declare class StickerResolveDataDto {
    lines: StickerLineDto[];
    assignment: StickerAssignmentDto;
}
export declare class StickerLotDto {
    lotId: string;
    batchNo: string | null;
    mrp: number | null;
    salePrice: number | null;
    mfgDate: string | null;
    expiryDate: string | null;
    onHandQty: number;
    firstInwardDate: string | null;
}
export declare class StickerLotsDataDto {
    lots: StickerLotDto[];
}
declare class StickerInspectLineDto {
    lineId: string;
    lineNo: number;
    itemId: string;
    unitId: string;
    lotId: string | null;
    barcode: string | null;
    mrp: number | null;
    price: number | null;
    batchNo: string | null;
    mfgDate: string | null;
    expiryDate: string | null;
    costCode: string | null;
    priceCode: string | null;
    labels: number;
    srcLineId: string | null;
}
export declare class StickerJobSourceDto {
    docType: string;
    docId: string;
    accYear: string;
    refno: string;
}
export declare class StickerJobInspectDto {
    jobId: string;
    jobNo: string;
    accYear: string;
    labels: number;
    pages: number;
    source: StickerJobSourceDto | null;
    lines: StickerInspectLineDto[];
    warnings: string[];
}
export declare class StickerJobStatusDataDto {
    jobId: string;
    jobNo: string;
    status: string;
    statusOn: string | null;
}
export declare class StickerJobGetDataDto {
    job: Record<string, unknown>;
    lines: Array<Record<string, unknown>>;
    reprints: Array<Record<string, unknown>>;
}
export declare class StickerFromGrnDto {
    grnId: string;
    accYear: string;
    refno: string | null;
}
export declare class StickerDocHeadDto {
    docType: string;
    rule: string | null;
    docId: string;
    accYear: string;
    refno: string;
    docDate: string | null;
    status: string;
    supplierId: string | null;
    supplierName: string | null;
    sourceKind: string | null;
    fromGrns: StickerFromGrnDto[];
    linesAll: number;
    linesTicked: number;
}
export declare class StickerDocLineDto extends StickerLineDto {
    srcDocType: string;
    srcDocId: string;
    srcAccYear: string;
    srcRefno: string;
    srcLineId: string;
    srcLineNo: number;
    srcLineNos: number[];
    srcGrnRefno: string | null;
    needed: number;
    printed: number;
    carried: number;
    left: number;
    reprinted: number;
}
declare class StickerDocSkippedDto {
    notTicked: Array<{
        lineNo: number;
        itemName: string | null;
    }>;
}
export declare class StickerFromDocDataDto {
    doc: StickerDocHeadDto;
    lines: StickerDocLineDto[];
    skipped: StickerDocSkippedDto;
    assignment: StickerAssignmentDto;
}
declare class StickerDocJobDto {
    jobId: string;
    jobNo: string;
    accYear: string;
    labels: number;
    kind: string;
    reprint: boolean;
    status: string;
    printedOn: string | null;
}
declare class StickerCarriedFromDto {
    docId: string;
    accYear: string;
    refno: string | null;
    labels: number;
}
export declare class StickerDocStateDataDto {
    docType: string;
    rule: string | null;
    docId: string;
    accYear: string;
    refno: string;
    status: string;
    sourceKind: string | null;
    fromGrns: StickerFromGrnDto[];
    linesAll: number;
    linesTicked: number;
    needed: number;
    printed: number;
    carried: number;
    left: number;
    state: string;
    jobs: StickerDocJobDto[];
    carriedFrom: StickerCarriedFromDto[];
    afterPost: string;
}
export {};
