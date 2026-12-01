import { Prisma } from '@prisma/client';
export type Dec = Prisma.Decimal;
export declare const D: (v: Prisma.Decimal.Value | null | undefined) => Dec;
export declare const ZERO: Prisma.Decimal;
export declare const money: (v: Dec) => Dec;
export declare const rate6: (v: Dec) => Dec;
export declare const qty6: (v: Dec) => Dec;
export declare const sum: (values: readonly Dec[]) => Dec;
export declare function spreadByWeights(total: Dec, weights: readonly Dec[], dp: number): Dec[];
export declare function ledgerValue(rate: Dec, qty: Dec): Dec;
export interface PickableLot {
    lotId: string;
    batchNo: string | null;
    expiryDate: string | null;
    available: Dec;
    rateWot: Dec;
}
export interface LotTake {
    lotId: string;
    batchNo: string | null;
    expiryDate: string | null;
    qty: Dec;
    rateWot: Dec;
}
export declare function pickLots(lots: readonly PickableLot[], need: Dec): LotTake[];
export declare function assignTakes(takes: readonly LotTake[], usedQtys: readonly Dec[]): LotTake[][];
export declare function expiryCapOf(takes: readonly LotTake[]): LotTake | null;
export declare function addDays(isoDay: string, days: number): string;
export declare function suggestedExpiry(packedOn: string, shelfDays: number | null, cap: string | null): string | null;
export declare function expiredOn(expiryDate: string | null | undefined, onDay: string): boolean;
export interface MakeUseIn {
    lineNo: number;
    needed: Dec;
    lossPct: Dec;
}
export interface MakeInputIn {
    inputItemId: string;
    actual: Dec | null;
    sameScrap: Dec;
    uses: MakeUseIn[];
}
export interface LossCheck {
    needed: Dec;
    actual: Dec;
    lossQty: Dec;
    lossPct: Dec;
    allowedQty: Dec;
    allowedPct: Dec;
    belowNeeded: boolean;
    above: boolean;
    excessQty: Dec;
}
export declare function defaultActual(input: Pick<MakeInputIn, 'sameScrap' | 'uses'>): Dec;
export declare function lossCheck(input: MakeInputIn): LossCheck;
export declare function usedQtys(input: MakeInputIn): Dec[];
export interface InputCostIn {
    actual: Dec;
    outValue: Dec;
    writtenOffQty: Dec;
    scrapValue: Dec;
    usesNeeded: Dec[];
}
export interface InputCost {
    writtenOffValue: Dec;
    scrapValue: Dec;
    intoItems: Dec;
    useValues: Dec[];
    useScrap: Dec[];
    useWrittenOff: Dec[];
    perUnitMade: Dec;
    costRate: Dec;
}
export declare function inputCost(c: InputCostIn): InputCost;
export interface MadeLineValue {
    fromInputs: Dec;
    packingValue: Dec;
    value: Dec;
    costRate: Dec;
}
export declare function madeLineValue(fromInputs: Dec, packingRate: Dec, qty: Dec): MadeLineValue;
export declare function emptyBags(actual: Dec, bigFactor: Dec | null): number;
export declare function canMake(line: {
    uses: Array<{
        inputItemId: string;
        per1: Dec;
        needed: Dec;
    }>;
}, haveOf: (inputItemId: string) => Dec, totalNeedOf: (inputItemId: string) => Dec): Dec;
export interface SourceTake {
    lotId: string;
    qty: Dec;
    rateWot: Dec;
}
export declare function defaultBack(per1: Dec, broken: Dec, takes: readonly SourceTake[]): Array<SourceTake>;
export interface BackRowIn {
    back: Dec;
    rateWot: Dec;
}
export interface BreakWork {
    rows: Array<{
        rateWot: Dec;
        value: Dec;
    }>;
    backValue: Dec;
    writtenOff: Dec;
    scaled: boolean;
}
export declare function breakWork(outValue: Dec, scrapValue: Dec, rows: readonly BackRowIn[]): BreakWork;
export interface ScvLeg {
    role: string;
    drCr: 'DR' | 'CR';
    amount: Dec;
}
export declare function conversionLegs(packing: Dec, writtenOff: Dec): ScvLeg[];
export declare function dateInAccYear(isoDay: string, accYear: string): boolean;
export declare function qtyText(v: Dec): string;
