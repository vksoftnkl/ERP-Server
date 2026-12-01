import { BarcodeSymbology } from '../../definition/template-definition.schema';
export declare function resolveAutoSymbology(value: string): 'ean13' | 'code128';
export declare function isValidEan13(value: string): boolean;
export interface RawBars {
    readonly symbology: BarcodeSymbology;
    readonly sbs: readonly number[];
    readonly modules: number;
}
export interface GeneratedImage {
    readonly png: Buffer;
    readonly widthPx: number;
    readonly heightPx: number;
}
export declare class BarcodeFactory {
    private readonly logger;
    private readonly cache;
    private readonly rawCache;
    private readonly warnings;
    drainWarnings(): string[];
    barcode(symbology: BarcodeSymbology, value: string, widthMm: number, heightMm: number, showText: boolean): Promise<GeneratedImage | null>;
    rawBars(symbology: BarcodeSymbology, value: string): RawBars | null;
    qrcode(value: string, sizeMm: number, errorCorrection: 'L' | 'M' | 'Q' | 'H'): Promise<GeneratedImage | null>;
    private validate;
    private store;
}
