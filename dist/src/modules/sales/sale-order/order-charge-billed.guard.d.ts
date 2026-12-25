import { Prisma } from '@prisma/client';
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;
export interface OrderChargeChange {
    cdId?: string;
    cdChgId?: string | null;
    cdRole?: string | null;
    cdType?: string | null;
    cdMethod?: string | null;
    cdRate?: Prisma.Decimal.Value | null;
    cdAmount?: Prisma.Decimal.Value | null;
    cdIsActive?: boolean | null;
}
export declare function assertOrderChargesNotBilled(tx: Client, orderId: string, after: readonly OrderChargeChange[], only?: string): Promise<void>;
export {};
