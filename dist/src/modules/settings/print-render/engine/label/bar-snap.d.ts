export declare const MM_PER_INCH = 25.4;
export declare const LABEL_DPIS: readonly [203, 300, 600];
export declare const MODULE_DOTS_MIN = 1;
export declare const MODULE_DOTS_MAX = 10;
export declare function isUsableDpi(dpi: number | null | undefined): dpi is number;
export declare function mmToDots(mm: number, dpi: number): number;
export declare function dotsToMm(dots: number, dpi: number): number;
export declare function dotsToPoints(dots: number, dpi: number): number;
export declare function snapMmToDot(mm: number, dpi: number): number;
export declare function moduleWidthMm(moduleDots: number, dpi: number): number;
export interface PageInDots {
    readonly widthDots: number;
    readonly heightDots: number;
    readonly widthMm: number;
    readonly heightMm: number;
    readonly widthPt: number;
    readonly heightPt: number;
}
export declare function pageInWholeDots(widthMm: number, heightMm: number, dpi: number): PageInDots;
export interface SnappedBar {
    readonly xMm: number;
    readonly widthMm: number;
    readonly xDots: number;
    readonly widthDots: number;
}
export interface SnappedBars {
    readonly leftMm: number;
    readonly leftDots: number;
    readonly bars: readonly SnappedBar[];
    readonly widthMm: number;
    readonly widthDots: number;
}
export declare function layoutBars(sbs: readonly number[], moduleDots: number, dpi: number, leftMm: number): SnappedBars;
