import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
export interface ReservationLine {
    lineId: string;
    lineNo: number;
    itemId: string;
    itemUnitId: string;
    godownId: string | null;
    bucket?: string | null;
    qty: number;
    expiresOn?: Date | null;
}
export interface OrderLineQty {
    docId: string;
    lineNo: number;
    baseQty: Prisma.Decimal;
    droppedItemId?: string;
}
export declare function netOrderLineMoves(entries: OrderLineQty[]): OrderLineQty[];
export interface ReservationShort {
    code: 'SALES_RESERVE_SHORT';
    line: number;
    short: number;
    message: string;
}
export declare class StockReservationService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    reserve(tx: Prisma.TransactionClient, doc: {
        docType: 'SALES_ORDER';
        docId: string;
        accYear: string;
        companyId: string;
        branchId: string;
        tenantId?: string | null;
        refno: string | null;
    }, lines: ReservationLine[], actor: string, now: Date): Promise<{
        reserved: Map<string, number>;
        warnings: ReservationShort[];
    }>;
    release(tx: Prisma.TransactionClient, doc: {
        docType: string;
        docId: string;
        lineNo?: number;
    }, reason: string, actor: string, now: Date): Promise<number>;
    consume(tx: Prisma.TransactionClient, order: {
        docId: string;
        lineNo: number;
        droppedItemId?: string;
    }, baseQty: number | Prisma.Decimal, actor: string, now: Date): Promise<GivenBack[]>;
    rehold(tx: Prisma.TransactionClient, givenBack: readonly GivenBack[], actor: string, now: Date): Promise<void>;
    renumberLines(tx: Prisma.TransactionClient, soId: string, moves: readonly {
        from: number;
        to: number;
        itemId: string;
    }[], actor: string, now: Date): Promise<void>;
    rederiveOrderLines(tx: Prisma.TransactionClient, soId: string, lineNos: readonly number[], actor: string, now: Date): Promise<GivenBack[]>;
    private writeConsumed;
    private releaseGiveBack;
    private holdMore;
}
export interface GivenBack {
    docId: string;
    lineNo: number;
    srvId: string;
    accYear: string;
    qty: Prisma.Decimal;
}
