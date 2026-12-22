import { SnappedBars } from './bar-snap';
export declare const STEP_MIN_MODULE_MM = 0.25;
export declare const STEP_MIN_MODULE_DOTS = 2;
export declare const BARCODE_FIT_TOLERANCE_MM = 0.05;
export declare function minimumModuleDots(dpi: number): number;
export interface DotBarcodeFitInput {
    readonly sbs: readonly number[];
    readonly moduleDots: number;
    readonly dpi: number;
    readonly xMm: number;
    readonly boxWidthMm: number;
    readonly labelWidthMm: number;
}
export interface DotBarcodeFit {
    readonly fits: boolean;
    readonly designDots: number;
    readonly moduleDots: number;
    readonly floorDots: number;
    readonly bars: SnappedBars;
    readonly neededMm: number;
    readonly availableMm: number;
}
export declare function fitDotBarcode(input: DotBarcodeFitInput): DotBarcodeFit;
