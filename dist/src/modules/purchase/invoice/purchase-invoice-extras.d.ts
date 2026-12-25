import { Prisma } from '@prisma/client';
import type { PurIssue } from './purchase-invoice-checks';
export declare const PI_AUDIT: {
    readonly screenName: "purchase invoice";
    readonly tableName: "pur_invoice";
};
export declare function sellCellsShown(priceUpdate: string | null | undefined): boolean;
export interface ApproxProfit {
    saleValue: string;
    cost: string;
    amount: string;
    pct: string | null;
    linesWithoutSellA: number;
}
export declare function approxProfit(lines: ReadonlyArray<{
    billed: Prisma.Decimal.Value;
    free: Prisma.Decimal.Value | null | undefined;
    sellA: Prisma.Decimal.Value | null | undefined;
    total: Prisma.Decimal.Value | null | undefined;
}>, netPayable: Prisma.Decimal.Value, offbill: Prisma.Decimal.Value | null | undefined): ApproxProfit;
export declare function billNoValueIssue(netPayable: Prisma.Decimal.Value, offbill: Prisma.Decimal.Value | null | undefined): PurIssue | null;
export declare function poSourceOf(po: {
    poi_qty: Prisma.Decimal;
    poi_short_closed_qty: Prisma.Decimal;
    poi_to_base_factor: Prisma.Decimal;
    poi_rate: Prisma.Decimal;
    used_base: Prisma.Decimal;
}, factor: Prisma.Decimal.Value): {
    qty: Prisma.Decimal;
    rate: Prisma.Decimal;
};
export declare function receivedByIssue(db: Pick<Prisma.TransactionClient, '$queryRaw'>, employeeId: string | null | undefined, storedId?: string | null): Promise<PurIssue | null>;
