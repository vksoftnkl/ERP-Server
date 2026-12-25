import { Prisma, SaleOrder } from '@prisma/client';
import type { SaveSaleOrderDto } from './dto/save-sale-order.dto';
export declare function assertOrderNotChanged(stored: Pick<SaleOrder, 'soModifiedOn'>, dto: Pick<SaveSaleOrderDto, 'soBaseModifiedOn'>): void;
export declare function assertPriceLevelsExist(tx: Pick<Prisma.TransactionClient, 'itemPriceLevel'>, dto: Pick<SaveSaleOrderDto, 'soPriceLevel' | 'items'>): Promise<void>;
