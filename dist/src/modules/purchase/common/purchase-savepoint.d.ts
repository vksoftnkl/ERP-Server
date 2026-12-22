import { Prisma } from '@prisma/client';
export declare function withUniqueFallback<T>(tx: Pick<Prisma.TransactionClient, '$executeRaw'>, name: string, attempt: () => Promise<T>, onUnique: () => Promise<T>): Promise<T>;
export declare function freeVoucherParty(db: Pick<Prisma.TransactionClient, '$queryRaw'>, a: {
    companyId: string;
    partyId: string | null;
    voucherTypeId: number;
    accYear: string;
    docRefno: string | null;
    exceptVoucherId?: string | null;
}): Promise<string | null>;
