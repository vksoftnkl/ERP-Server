import type { PriceLevel, SellingPriceLevelValue } from './types/selling-price-bulk.types';
export declare function exclusiveOfTax(withTax: number, taxPerc: number): number;
export declare function recomputeLevel(level: PriceLevel, price: number, taxPerc: number, costRate: number): SellingPriceLevelValue;
export declare function roundToStep(value: number, step: number): number;
export declare function markupReproduces(costRate: number, markupPerc: number, step: number, price: number): boolean;
