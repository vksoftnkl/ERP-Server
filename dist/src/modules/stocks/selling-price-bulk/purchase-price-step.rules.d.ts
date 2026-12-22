import { Prisma } from '@prisma/client';
import type { FromBillLevelSource, PriceLevel, PriceScope, PurchasePriceMode, PurchasePriceResult } from './types/selling-price-bulk.types';
type Dec = Prisma.Decimal;
export declare function dp6(value: Dec): Dec;
export type CardType = 'BY_PERCENT' | 'BY_RUPEES' | 'BY_USER';
export declare function cardTypeOf(label: string | null | undefined): CardType;
export interface CardTax {
    gstPerc: Dec;
    cessPerc: Dec;
    cessQty: Dec;
}
export type TaxIn = Dec | CardTax;
export declare function cardTaxOf(tax: TaxIn): CardTax;
export declare function cessFree(tax: TaxIn): boolean;
export declare function withTax(wot: Dec, tax: TaxIn): Dec;
export declare function withoutTax(value: Dec, tax: TaxIn): Dec;
export declare function roundToStep(value: Dec, step: Dec): Dec;
export declare function cardPriceFor(type: CardType, cost: Dec, costWot: Dec, figure: Dec, step: Dec, gstPerc: TaxIn): Dec;
export declare function cardKeptFigure(args: {
    type: CardType;
    price: Dec;
    oldCost: Dec | null;
    gstPerc: TaxIn;
    step: Dec;
    storedMarkup: Dec | null;
}): {
    figure: Dec;
    typed: boolean;
} | null;
export declare function weightedLandedWot(portions: ReadonlyArray<{
    landedCostWot: Dec;
    baseQty: Dec;
}>): Dec;
export declare function billCost(landedWotPerBase: Dec, factor: Dec, gstPerc: Dec): {
    cost: Dec;
    costWot: Dec;
};
export declare function reliableDecimals(factor: Dec): number;
export declare function chainCost(bought: {
    cost: Dec;
    costWot: Dec;
}, boughtFactor: Dec, unitFactor: Dec): {
    cost: Dec;
    costWot: Dec;
};
export declare function chainKey(key: Dec, boughtFactor: Dec, unitFactor: Dec): Dec;
export declare function sameKey(a: Dec | null, b: Dec | null): boolean;
export declare function keyPerBase(key: Dec | null, factor: Dec): Dec | null;
export interface CurrentLevel {
    level: PriceLevel;
    price: Dec;
    storedMarkup: Dec | null;
}
export interface ProposedLevel {
    level: PriceLevel;
    price: Dec;
    from: FromBillLevelSource;
    keptPercent: Dec | null;
    why: string | null;
}
export declare function proposeLevels(args: {
    levels: readonly CurrentLevel[];
    profitType: string | null | undefined;
    roundOff: Dec;
    gstPerc: Dec;
    oldCost: Dec | null;
    newCost: Dec;
    newCostWot: Dec;
    billPrices?: ReadonlyArray<Dec | null>;
    lockedLevel?: number | null;
}): ProposedLevel[];
export declare function proposeNewLine(args: {
    startFrom: {
        levels: readonly CurrentLevel[];
        profitType: string | null | undefined;
        roundOff: Dec;
        lineCost: Dec | null;
    } | null;
    billPrices: ReadonlyArray<Dec | null>;
    gstPerc: Dec;
    newCost: Dec;
    newCostWot: Dec;
}): ProposedLevel[];
export type PurchaseTarget = 'OWN' | 'ALL' | 'NONE';
export interface PurchaseTargetScope {
    scope: PriceScope;
    rowScope: PriceScope | null;
    laterScope: 'COMPANY' | 'BRANCH';
    label: 'all branches' | 'this branch' | '→ this branch';
}
export declare function purchaseTargetScope(isHq: boolean, target: PurchaseTarget): PurchaseTargetScope;
export declare function purchasePriceModeOf(policy: unknown): PurchasePriceMode;
export declare function strongestResult(results: readonly PurchasePriceResult[]): PurchasePriceResult;
export declare function money(value: Dec | number): string;
export declare function qtyText(value: Dec): string;
export declare function ratioText(value: Dec): string;
export declare function displayDate(day: string): string;
export {};
