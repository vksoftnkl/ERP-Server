import { Prisma } from '@prisma/client';
import { type Tx } from '../common/purchase-doc.helpers';
import type { PriceRow } from "../../stocks/selling-price-bulk/purchase-price-rows.rules";
export type IssueLevel = 'WARN' | 'REFUSE';
export interface PurIssue {
    code: string;
    level: IssueLevel;
    lineNo: number | null;
    field: string;
    message: string;
    needsRight: 'OVERRIDE' | null;
    params?: Record<string, string | number>;
    rule?: string;
}
export declare const PUR_CHECK: {
    readonly RATE_ABOVE_PO: "PUR_RATE_ABOVE_PO";
    readonly RATE_ABOVE_LAST: "PUR_RATE_ABOVE_LAST";
    readonly SHORT_QTY: "PUR_SHORT_QTY";
    readonly SERIAL_COUNT: "PUR_SERIAL_COUNT";
    readonly SERIAL_DUPLICATE: "PUR_SERIAL_DUPLICATE";
    readonly PRICE_BELOW_COST: "PUR_PRICE_BELOW_COST";
    readonly PRICE_ABOVE_MRP: "PUR_PRICE_ABOVE_MRP";
    readonly PRICE_BELOW_MSP: "PUR_PRICE_BELOW_MSP";
    readonly RCM_NOT_SUPPORTED: "PUR_RCM_NOT_SUPPORTED";
};
export interface LineFact {
    index: number;
    lineNo: number;
    itemId: string;
    itemName: string | null;
    factor: Prisma.Decimal;
    billed: Prisma.Decimal;
    taxable: Prisma.Decimal;
    costInclUnit: Prisma.Decimal | null;
    pieces: Prisma.Decimal;
    srcType: string | null;
    srcItemId: string | null;
    serials: string[];
    mrps: Prisma.Decimal[];
    sellA: Prisma.Decimal | null;
    sells?: {
        level: 'A' | 'B' | 'C' | 'D';
        price: Prisma.Decimal;
    }[];
    minPrice?: Prisma.Decimal | null;
    pendingShort: Prisma.Decimal;
    shortValue: Prisma.Decimal;
    gstOnShort: Prisma.Decimal;
    priceUpdateResult: string | null;
    priceLevels?: PriceLevelFact[];
}
export interface PriceLevelFact {
    row: number;
    unit: string;
    level: number;
    price: Prisma.Decimal;
    cost: Prisma.Decimal | null;
    mrps: Prisma.Decimal[];
    min: Prisma.Decimal | null;
}
export type PriceLevelNames = Map<number, {
    code: string;
    active: boolean;
}>;
export interface RateRef {
    basis: 'PO' | 'LAST';
    refno: string;
    refBase: Prisma.Decimal;
}
export interface LineCheck {
    rate: {
        basis: 'PO' | 'LAST';
        refno: string;
        refRate: string;
        billRate: string;
        diffPct: string;
        tolerancePct: string;
        over: boolean;
    } | null;
    newMrp: {
        mrp: string;
        stockMrps: string[];
    } | null;
    priceKept: boolean;
    serials: {
        have: number;
        need: string;
    } | null;
    shortQty: string;
}
export declare function rateRefs(tx: Tx, companyId: string, exceptPiId: string | null, facts: LineFact[]): Promise<Map<number, RateRef>>;
export declare function serialFacts(tx: Tx, companyId: string, branchId: string, docDate: string, facts: LineFact[]): Promise<{
    tracked: Set<string>;
    onHand: Set<string>;
}>;
export declare function stockMrps(tx: Tx, companyId: string, branchId: string, itemIds: string[]): Promise<Map<string, Prisma.Decimal[]>>;
export declare function judgeLines(facts: LineFact[], refs: Map<number, RateRef>, tolerancePct: Prisma.Decimal.Value, serial: {
    tracked: Set<string>;
    onHand: Set<string>;
}, mrps: Map<string, Prisma.Decimal[]>, levelNames?: PriceLevelNames): {
    issues: PurIssue[];
    checks: Map<number, LineCheck>;
};
export declare function levelIssues(f: LineFact, levelNames: PriceLevelNames): PurIssue[];
export declare function priceLevelFacts(rows: PriceRow[] | null, line: {
    uomId: string;
    unitName: string | null;
    costInclUnit: Prisma.Decimal | null;
    mrps: Prisma.Decimal[];
    typedMin: Prisma.Decimal | null;
    shownMin: Prisma.Decimal | null;
}): PriceLevelFact[] | undefined;
export declare function priceLevelNames(tx: Tx): Promise<PriceLevelNames>;
export declare function checkLines(tx: Tx, scope: {
    companyId: string;
    branchId: string;
    docDate: string;
    piId: string | null;
    tolerancePct: number;
}, facts: LineFact[]): Promise<{
    issues: PurIssue[];
    checks: Map<number, LineCheck>;
}>;
