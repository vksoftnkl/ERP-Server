import { Prisma } from '@prisma/client';
export declare const STICKER_MENU_ID = 32;
export declare const PRINT_ASSIGNMENTS_MENU_ID = 248;
export declare const STICKER_MAX_LINES = 500;
export declare const STICKER_MAX_LABELS_PER_LINE = 9999;
export declare const STICKER_MAX_LABELS_PER_JOB = 5000;
export declare const STICKER_BARCODE_MAX = 50;
export declare const STICKER_BATCH_MAX = 60;
export declare const STICKER_CODE_MAX = 12;
export declare const STICKER_DEFAULT_PRICE_LEVEL = 2;
export declare const LABEL_COST_CODE_SETTING = "inventory.label_cost_code";
export declare const LABEL_PURPOSES: readonly ["ITEM_LABEL", "PACK_LABEL", "SHELF_LABEL"];
export type LabelPurposeCode = (typeof LABEL_PURPOSES)[number];
export declare function asLabelPurpose(code: string | null | undefined): LabelPurposeCode | null;
export declare const LABELS_MODES: readonly ["ONE", "TYPED", "STOCK"];
export type LabelsMode = (typeof LABELS_MODES)[number];
export type DesignSource = 'JOB' | 'ITEM' | 'PURPOSE' | 'NONE';
export type BarcodeSource = 'LOT' | 'UNIT' | 'ITEM';
export declare const REPRINT_REASONS: {
    readonly JAMMED: "Labels jammed / spoiled";
    readonly ROLL_OUT: "Roll ran out in the middle";
    readonly TORN: "Label torn / fell off";
    readonly OTHER: "Other";
};
export type ReprintReason = keyof typeof REPRINT_REASONS;
export declare function asReprintReason(code: string | null | undefined): ReprintReason | null;
export declare function reasonText(code: string | null | undefined, note: string | null | undefined): string | null;
export declare function cipherCode(amount: Prisma.Decimal | number | string | null | undefined, letters: string | null | undefined): string | null;
export declare function labelsFromStock(stockInUnit: Prisma.Decimal | number | null | undefined, unitHasDecimals: boolean): number;
export interface LotChoice {
    readonly lotId: string;
    readonly mrp: Prisma.Decimal | null;
}
export declare function pickLot(lots: readonly LotChoice[]): {
    lotId: string | null;
    lotRequired: boolean;
};
export declare function sizeKey(widthMm: number, heightMm: number, across: number): string;
export declare function sizeText(widthMm: number, heightMm: number, across: number): string;
export declare function jobRefno(deviceCode: string, slno: number | bigint): string;
export declare function istDateTimeText(value: Date | null | undefined): string | null;
export declare function isoDay(value: Date | string | null | undefined): string | null;
export declare function dmyText(value: Date | string | null | undefined): string | null;
export declare function dayToDate(day: string | null): Date | null;
export declare function money(value: Prisma.Decimal | null | undefined): number | null;
export declare function money2(value: Prisma.Decimal | null | undefined): Prisma.Decimal | null;
export declare function savingOf(mrp: Prisma.Decimal | null | undefined, price: Prisma.Decimal | null | undefined): Prisma.Decimal | null;
export declare function bodyHasBarcode(body: string | null | undefined): boolean;
