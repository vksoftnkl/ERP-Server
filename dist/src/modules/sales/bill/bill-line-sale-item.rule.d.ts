import type { Prisma } from '@prisma/client';
import { type SaleLinePriceClient } from '../../Inventory/items-price-master/sale-line-price';
import type { SalesRefusal } from '../posting/types/posting.types';
export interface BillSaleItemLine {
    lineNo: number;
    itemId: string | null | undefined;
    sbiId?: string | null;
    srcDocType?: string | null;
    srcItemId?: string | null;
    isFree?: boolean | null;
    schemeId?: string | null;
}
export interface PriorBillLine {
    sbiId: string;
    itemId: string;
}
export declare function newSaleLines<T extends BillSaleItemLine>(lines: readonly T[], prior: readonly PriorBillLine[]): T[];
export interface BillSaleItemFact {
    itemId: string;
    itemNameEn: string;
    itemAllowSales: boolean;
}
export declare function notForSaleRefusals(lines: readonly BillSaleItemLine[], items: ReadonlyMap<string, BillSaleItemFact>): SalesRefusal[];
export type BillSaleItemReader = Pick<Prisma.TransactionClient, 'itemMaster'>;
export declare function billLineNotForSaleRefusals(client: BillSaleItemReader, allLines: readonly BillSaleItemLine[], prior?: readonly PriorBillLine[]): Promise<SalesRefusal[]>;
export declare function storedBillLines(client: Pick<Prisma.TransactionClient, 'saleBillItem'>, sbId: string | null, accYear: string): Promise<PriorBillLine[]>;
export declare function priorLinesOf(rows: readonly {
    sbiId: string;
    sbiItemId: string;
}[]): PriorBillLine[];
export interface BillMinPriceLine {
    lineNo: number;
    itemId: string;
    itemUnitId: string;
    lotId: string | null;
    priceLevel?: number | null;
}
export interface BillMinPriceHeader {
    companyId: string;
    branchId: string;
    custId: string | null;
    billDate: string;
    priceLevel?: number | null;
}
export declare function lotPricedLines<T extends BillMinPriceLine>(client: SaleLinePriceClient, header: BillMinPriceHeader, lines: readonly T[]): Promise<Set<T>>;
