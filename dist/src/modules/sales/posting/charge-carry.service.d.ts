import { Prisma } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import type { ChargeCarryBasis, ChargeCarryProposal, ChargeCarryRow } from './types/charge-carry.types';
export declare function chargeRoleText(masterRole: string | null | undefined, rowRole: string | null | undefined): string;
export declare const LINE_RATED_ROLES: readonly string[];
export declare class ChargeCarryService {
    private readonly prisma;
    constructor(prisma: PrismaService);
    propose(tx: Prisma.TransactionClient, order: {
        orderId: string;
        accYear: string;
    }, billLines: {
        srcLineId: string;
        taxableAmt: number;
        qty: number;
    }[], opts?: {
        defaultBasis?: ChargeCarryBasis;
        own?: ReadonlyMap<string, Prisma.Decimal>;
        ownBillId?: string | null;
    }): Promise<ChargeCarryProposal[]>;
    consume(tx: Prisma.TransactionClient, rows: ChargeCarryRow[], opts?: {
        canOverride?: boolean;
        held?: ReadonlyMap<string, Prisma.Decimal>;
    }): Promise<number>;
    release(tx: Prisma.TransactionClient, rows: ChargeCarryRow[], billId: string): Promise<number>;
    overCarried(tx: Prisma.TransactionClient, rows: ChargeCarryRow[], opts?: {
        held?: ReadonlyMap<string, Prisma.Decimal>;
        postedBillId?: string;
    }): Promise<OverCarried[]>;
    private over;
    private lineRatedRows;
    private take;
}
export interface OverCarried {
    srcChargeId: string;
    after: Prisma.Decimal;
    whole: Prisma.Decimal;
}
export declare function overCarriedText(o: OverCarried): string;
