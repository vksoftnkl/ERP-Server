import { Prisma } from '@prisma/client';
type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;
export interface PoLineUsed {
    paid: Prisma.Decimal;
    free: Prisma.Decimal;
    paidBefore: Prisma.Decimal;
}
export declare function poUsedRowsSql(poId: string | null): Prisma.Sql;
export declare function poLineUsage(db: Db, poId: string): Promise<Map<string, PoLineUsed>>;
export declare function keptFreeExcess(moved: Prisma.Decimal, freeSent: Prisma.Decimal.Value | null | undefined, storedExcess: Prisma.Decimal.Value | null | undefined, typedFree?: Prisma.Decimal.Value | null): Prisma.Decimal;
export interface PoLineQty {
    qty: Prisma.Decimal.Value;
    freeQty: Prisma.Decimal.Value | null | undefined;
    factor: Prisma.Decimal.Value;
    shortClosedQty: Prisma.Decimal.Value | null | undefined;
    shortCloseReason: string | null | undefined;
}
export interface PoLineDue {
    received: Prisma.Decimal;
    pending: Prisma.Decimal;
    receivedFree: Prisma.Decimal;
    pendingFree: Prisma.Decimal;
}
export declare function poLineDue(l: PoLineQty, used?: PoLineUsed | null): PoLineDue;
export {};
