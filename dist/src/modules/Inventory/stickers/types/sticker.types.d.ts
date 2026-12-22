import { Prisma } from '@prisma/client';
import type { StickerRefusal } from '../sticker.errors';
import type { BarcodeSource, DesignSource } from '../sticker.rules';
export interface StickerLine {
    key: string;
    itemId: string | null;
    itemName: string | null;
    itemNameTa: string | null;
    itemCode: string | null;
    unitId: string | null;
    unitName: string | null;
    isDefaultUnit: boolean;
    barcode: string | null;
    barcodeSource: BarcodeSource | null;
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
    designSource: DesignSource;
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
    problem: {
        code: string;
        message: string;
    } | null;
}
export interface StickerAssignment {
    purposeId: string;
    purposeCode: string;
    purposeName: string;
    ptaId: string | null;
    scope: 'COUNTER' | 'BRANCH' | 'COMPANY' | 'GLOBAL' | null;
    templateId: string | null;
    templateName: string | null;
    printerName: string | null;
    printerSource: 'PROFILE' | 'NAME' | 'DEFAULT' | null;
    lastPriceLevel: number;
}
export interface StickerLineFacts {
    mrp: Prisma.Decimal | null;
    price: Prisma.Decimal | null;
    cost: Prisma.Decimal | null;
    versionId: string | null;
    brand: string | null;
    groupName: string | null;
    size: string | null;
    colour: string | null;
    model: string | null;
    priceLevelShort: string | null;
    unitHasDecimals: boolean;
    supplierCode?: string | null;
    unitFactor?: Prisma.Decimal | null;
}
export interface BuiltStickerLine {
    line: StickerLine;
    facts: StickerLineFacts;
    refusal?: StickerRefusal;
}
export interface StickerLotPayload {
    lotId: string;
    batchNo: string | null;
    mrp: number | null;
    salePrice: number | null;
    mfgDate: string | null;
    expiryDate: string | null;
    onHandQty: number;
    firstInwardDate: string | null;
}
export interface FrozenStickerLine {
    lineNo: number;
    itemId: string;
    unitId: string;
    lotId: string | null;
    barcode: string | null;
    mrp: Prisma.Decimal | null;
    price: Prisma.Decimal | null;
    batchNo: string | null;
    mfgDate: string | null;
    expiryDate: string | null;
    costCode: string | null;
    priceCode: string | null;
    labels: number;
    reprintOfLineId: string | null;
    srcLineId?: string | null;
}
export interface StickerJobSource {
    docType: string;
    docId: string;
    accYear: string;
    refno: string;
}
export interface StickerJobInspect {
    jobId: string;
    jobNo: string;
    accYear: string;
    labels: number;
    pages: number;
    source: StickerJobSource | null;
    lines: Array<{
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
    }>;
    warnings: string[];
}
