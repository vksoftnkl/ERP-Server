import { Prisma } from '@prisma/client';
export interface OrderLineRow {
    soiId: string;
    soiLineNo: number;
    soiItemId: string;
    soiItemUnitId: string;
    soiIsDeleted: boolean;
}
export interface OrderLineAddress {
    soiId?: string | null;
    docId?: string | null;
    lineNo?: number | null;
}
export declare function orderLineOf<T extends OrderLineRow>(lines: readonly T[], at: OrderLineAddress): T | null;
export interface BilledOrderLine {
    sbiSrcItemId?: string | null;
    sbiSrcDocId: string | null;
    sbiSrcDocLineNo: number | null;
    sbiNetQty: Prisma.Decimal | null;
    sbiNetAmt: Prisma.Decimal | null;
}
export declare function billedByOrderLine(billed: readonly BilledOrderLine[], lines: readonly OrderLineRow[]): Map<string, {
    qty: Prisma.Decimal;
    amt: Prisma.Decimal;
}>;
export interface OrderLineStanding {
    soiId: string;
    soId: string;
    lineNo: number;
    itemId: string;
    dropped: boolean;
}
export declare function orderLineStandings(tx: Pick<Prisma.TransactionClient, '$queryRaw'>, soiIds: readonly (string | null | undefined)[]): Promise<Map<string, OrderLineStanding>>;
