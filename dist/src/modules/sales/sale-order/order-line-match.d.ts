import { SaleOrderItem } from '@prisma/client';
import type { SaveSaleOrderItemDto } from './dto/save-sale-order-item.dto';
export interface StoredLine {
    line: SaleOrderItem;
    taken: boolean;
}
export interface SentRow {
    row: SaveSaleOrderItemDto;
    lineNo: number;
}
export declare function matchOrderLines(stored: readonly StoredLine[], sent: readonly SentRow[], refused: (row: SaveSaleOrderItemDto, line: SaleOrderItem) => boolean): Map<string, SaveSaleOrderItemDto>;
