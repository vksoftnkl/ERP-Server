import { Prisma } from '@prisma/client';
export type PackRecipe = {
    kind: 'ONE';
    qtyPer1: Prisma.Decimal;
    uqc: string | null;
    unitName: string | null;
} | {
    kind: 'MANY';
};
export interface PackItemFacts {
    foodType: string | null;
    labelNote: string | null;
    expiryDays: number | null;
    recipe: PackRecipe | null;
}
export interface PackLaw {
    ddmmyyMaxDays: number | null;
    unitPriceSmallMax: number | null;
}
export interface PackLabelValues {
    net_qty: string | null;
    unit_price: string | null;
    food_mark: string | null;
    label_note: string | null;
    packed_on_text: string | null;
    use_by_text: string | null;
}
export declare const BLANK_PACK_VALUES: PackLabelValues;
type Measure = {
    kind: 'MASS' | 'VOLUME';
    small: Prisma.Decimal;
};
export declare function qtyText(value: Prisma.Decimal): string;
export declare function netMeasure(recipe: PackRecipe | null, unitFactor: Prisma.Decimal): Measure | null;
export declare function netQtyText(recipe: PackRecipe | null, unitFactor: Prisma.Decimal, labelUnitName: string | null): string | null;
export declare function unitPriceText(mrp: Prisma.Decimal | null, recipe: PackRecipe | null, unitFactor: Prisma.Decimal, smallMax: number | null): string | null;
export declare function shelfLifeDays(expiryDays: number | null, packedOn: string | null, useBy: string | null): number | null;
export declare function fssaiDateText(day: string | null, shelfDays: number | null, ddmmyyMaxDays: number | null): string | null;
export declare function foodMark(foodType: string | null): string | null;
export declare function packLabelValues(input: {
    facts: PackItemFacts | undefined;
    recipe?: PackRecipe | null;
    unitFactor: Prisma.Decimal | null;
    unitName: string | null;
    mrp: Prisma.Decimal | null;
    packedOn: string | null;
    useBy: string | null;
}, law: PackLaw): PackLabelValues;
export declare function istDay(at?: Date): string;
type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;
export declare function loadPackLaw(db: Db, companyId: string, onDate: string): Promise<PackLaw>;
export declare function recipeOf(lines: number, qty: Prisma.Decimal | string | null, uqc: string | null, unitName: string | null): PackRecipe | null;
export declare function loadPackItems(db: Db, itemIds: readonly string[]): Promise<Map<string, PackItemFacts>>;
export {};
