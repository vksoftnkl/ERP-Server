import { Prisma } from '@prisma/client';
import { type TaxIn } from './purchase-price-step.rules';
type Dec = Prisma.Decimal;
export declare const PRICE_ROW_PROFIT_TYPES: readonly string[];
export declare const PRICE_ROW_ROUND_OFFS: readonly string[];
export interface PriceRowLevel {
    level: number;
    price: number;
    wot: number | null;
    markupPerc: number | null;
    kept: number | null;
    typed: boolean;
}
export interface PriceRow {
    kind: 'BOUGHT' | 'CHAIN';
    uomId: string;
    unitName: string | null;
    ratio: string | null;
    ipmId: string | null;
    target: 'OWN' | 'ALL' | 'NONE' | null;
    profitType: string;
    roundOff: number;
    costWot: number;
    cost: number;
    edited: boolean;
    levels: PriceRowLevel[];
    maxPrice: number | null;
    minPrice: number | null;
}
export declare function priceRowsOf(value: unknown): PriceRow[] | null;
export declare function knownProfitType(value: string | null | undefined): boolean;
export declare function knownRoundOff(value: number | null | undefined): boolean;
export declare function reworkPriceRow(row: PriceRow, move: {
    cost: Dec;
    costWot: Dec;
    tax: TaxIn;
    activeLevels: readonly number[];
    lockedLevel: number | null;
}): PriceRow;
export declare function rowCostPair(costWot: Dec, tax: TaxIn): {
    cost: Dec;
    costWot: Dec;
};
export declare function sameRowCost(row: Pick<PriceRow, 'costWot'>, costWot: Dec): boolean;
export {};
