import { Prisma } from '@prisma/client';
import type { SaveSaleOrderItemDto } from './dto/save-sale-order-item.dto';
export declare function keepTakenOrderLines(tx: Prisma.TransactionClient, order: {
    soId: string;
    soAccYear: string;
}, items: SaveSaleOrderItemDto[] | undefined | null): Promise<void>;
