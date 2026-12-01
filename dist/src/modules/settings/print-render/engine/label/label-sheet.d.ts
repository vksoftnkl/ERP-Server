import { PageInDots } from './bar-snap';
export type LabelRotate = 0 | 90 | 180 | 270;
export declare const LABEL_ROTATES: readonly LabelRotate[];
export declare const LABEL_PAPER_CODES: readonly ["LABEL", "A4"];
export interface LabelSheetSpec {
    readonly labelWidthMm: number;
    readonly labelHeightMm: number;
    readonly across: number;
    readonly down: number;
    readonly gapXMm: number;
    readonly gapYMm: number;
    readonly rotate: LabelRotate;
    readonly paperCode: string;
    readonly marginLeftMm: number;
    readonly marginTopMm: number;
    readonly marginRightMm: number;
    readonly marginBottomMm: number;
    readonly dpi: number;
}
export declare function cellSize(spec: Pick<LabelSheetSpec, 'labelWidthMm' | 'labelHeightMm' | 'rotate'>): {
    widthMm: number;
    heightMm: number;
};
export declare function isSheet(spec: Pick<LabelSheetSpec, 'down'>): boolean;
export declare function cellsPerPage(spec: Pick<LabelSheetSpec, 'across' | 'down'>): number;
export declare function workedOutPage(spec: LabelSheetSpec): {
    widthMm: number;
    heightMm: number;
};
export declare function cellOrigin(spec: LabelSheetSpec, cellIndex: number, dpi: number): {
    xMm: number;
    yMm: number;
};
export declare function cellTransform(spec: Pick<LabelSheetSpec, 'labelWidthMm' | 'labelHeightMm' | 'rotate'>, origin: {
    xMm: number;
    yMm: number;
}, dpi: number): {
    translateXMm: number;
    translateYMm: number;
    rotate: LabelRotate;
};
export interface PlacedLabel {
    readonly rowIndex: number;
    readonly copyIndex: number;
    readonly cellIndex: number;
    readonly xMm: number;
    readonly yMm: number;
}
export interface ImposedRun {
    readonly page: PageInDots;
    readonly pages: readonly (readonly PlacedLabel[])[];
    readonly labelCount: number;
    readonly startAt: number;
}
export declare function effectiveStartAt(spec: LabelSheetSpec, startAt: number | null | undefined): number;
export declare function impose(spec: LabelSheetSpec, counts: readonly number[], options: {
    startAt?: number | null;
    dpi: number;
}): ImposedRun;
