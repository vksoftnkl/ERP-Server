import { Prisma } from '@prisma/client';
export declare const RECIPE_COST_DP = 6;
type DecimalValue = Prisma.Decimal.Value;
export interface RecipeCostLine {
    lineNo: number;
    choiceNo: number;
    inputItemId: string;
    inputName?: string | null;
    inputUnitName?: string | null;
    qtyPer1: DecimalValue;
    lossPct: DecimalValue;
    inputLineCostWot: DecimalValue | null;
}
export interface RecipeCostLineResult {
    lineNo: number;
    choiceNo: number;
    inputItemId: string;
    inputName: string | null;
    inputUnitName: string | null;
    qtyPer1: Prisma.Decimal;
    lossPct: Prisma.Decimal;
    inputLineCostWot: Prisma.Decimal | null;
    costPer1Wot: Prisma.Decimal | null;
}
export interface RecipeCostResult {
    costWot: Prisma.Decimal | null;
    lines: RecipeCostLineResult[];
    missing: RecipeCostLineResult | null;
    packingCharge: Prisma.Decimal;
}
export declare function firstChoices<T extends {
    lineNo: number;
    choiceNo: number;
}>(rows: readonly T[]): T[];
export declare function recipeLineCostWot(inputLineCostWot: DecimalValue | null | undefined, qtyPer1: DecimalValue, lossPct: DecimalValue): Prisma.Decimal | null;
export declare function recipeCostWot(rows: readonly RecipeCostLine[], packingCharge: DecimalValue | null | undefined): RecipeCostResult;
export interface CanMakeLine {
    lineNo: number;
    choiceNo: number;
    qtyPer1: DecimalValue;
    stockQty: DecimalValue | null;
}
export interface CanMakeResult {
    lines: Array<{
        lineNo: number;
        bestChoiceNo: number;
        canMake: Prisma.Decimal;
    }>;
    canMake: Prisma.Decimal | null;
    limitingLineNo: number | null;
}
export declare function canMake(rows: readonly CanMakeLine[]): CanMakeResult;
export declare function recipeText(result: RecipeCostResult, per?: {
    unitFactor: DecimalValue;
    unitName: string | null;
} | null): string | null;
export {};
