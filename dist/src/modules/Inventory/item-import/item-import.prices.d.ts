import { Prisma } from '@prisma/client';
export interface PriceTax {
    gst: Prisma.Decimal;
    cessPerc: Prisma.Decimal;
    cessQty: Prisma.Decimal;
}
export declare function round2(value: Prisma.Decimal): Prisma.Decimal;
export declare function withTax(wot: Prisma.Decimal, tax: PriceTax): Prisma.Decimal;
export declare function withoutTax(value: Prisma.Decimal, tax: PriceTax): Prisma.Decimal;
export type FigureOutcome = {
    kind: 'OK';
    price: Prisma.Decimal;
    wot: Prisma.Decimal;
    twinWorked: boolean;
} | {
    kind: 'BELOW_CESS';
    price: Prisma.Decimal;
    wot: Prisma.Decimal;
    cess: Prisma.Decimal;
};
export declare function figureOf(value: Prisma.Decimal, typedWithTax: boolean, tax: PriceTax | null): FigureOutcome;
export declare function shareOf(value: Prisma.Decimal, fromHolds: Prisma.Decimal, toHolds: Prisma.Decimal): {
    value: Prisma.Decimal;
    op: '÷' | '×';
    count: Prisma.Decimal;
};
export interface PriceLineFigures {
    cost: Prisma.Decimal;
    mrp: Prisma.Decimal;
    min: Prisma.Decimal;
    levels: {
        slot: string;
        price: Prisma.Decimal;
    }[];
}
export type BelowCostAction = 'restrict' | 'warning' | 'allow';
export type PriceFinding = {
    code: 'MIN_ABOVE_MRP';
    severity: 'ERROR';
    min: Prisma.Decimal;
    mrp: Prisma.Decimal;
} | {
    code: 'MRP_BELOW_COST';
    severity: 'WARNING';
    mrp: Prisma.Decimal;
    cost: Prisma.Decimal;
} | {
    code: 'PRICE_ABOVE_MRP';
    severity: 'ERROR';
    slot: string;
    value: Prisma.Decimal;
    mrp: Prisma.Decimal;
} | {
    code: 'PRICE_BELOW_COST';
    severity: 'ERROR' | 'WARNING';
    slot: string;
    value: Prisma.Decimal;
    cost: Prisma.Decimal;
} | {
    code: 'PRICE_BELOW_MIN';
    severity: 'ERROR';
    slot: string;
    value: Prisma.Decimal;
    min: Prisma.Decimal;
};
export declare function priceFindings(line: PriceLineFigures, rules: {
    skipMrp: boolean;
    belowCost: BelowCostAction;
}): PriceFinding[];
export declare function belowCostActionOf(value: string | null | undefined): BelowCostAction;
export declare function markupOf(price: Prisma.Decimal, wot: Prisma.Decimal, costWot: Prisma.Decimal): Prisma.Decimal;
export declare function money(value: Prisma.Decimal): string;
