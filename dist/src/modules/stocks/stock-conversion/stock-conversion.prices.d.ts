import { Prisma } from '@prisma/client';
import { AuditLogService } from "../../audit-log/audit-log.service";
import { PriceMasterWriter } from "../../Inventory/item-price-log/price-master-writer.service";
import { PriceBucketGateway } from '../selling-price-bulk/price-bucket.gateway';
import { PurchasePriceStepGateway, type RowFigures } from '../selling-price-bulk/purchase-price-step.gateway';
import { SellingPriceBulkService } from '../selling-price-bulk/selling-price-bulk.service';
import { StockConversionGateway } from './stock-conversion.gateway';
import { type Work } from './stock-conversion.worker';
export interface ScvOldPriceEntry {
    ipmId: string;
    action: 'UPDATE' | 'CREATE';
    before: RowFigures | null;
    afterToken: string;
    itemName: string;
    unitName: string | null;
    newMrp: number | null;
    newPrice: number | null;
}
export declare function keptNewerNote(lineNo: number, item: string, unit: string, changed: {
    at: Date;
    who: string | null;
    source: string;
} | null): ScvPriceNote;
export interface ScvPriceNote {
    code: string;
    field: string;
    lineNo: number | null;
    message: string;
    params: Record<string, string | number>;
    rule?: string;
}
export declare class StockConversionPrices {
    private readonly bulk;
    private readonly priceGateway;
    private readonly stepGateway;
    private readonly writer;
    private readonly audit;
    private readonly gateway;
    private readonly logger;
    constructor(bulk: SellingPriceBulkService, priceGateway: PriceBucketGateway, stepGateway: PurchasePriceStepGateway, writer: PriceMasterWriter, audit: AuditLogService, gateway: StockConversionGateway);
    apply(tx: Prisma.TransactionClient, work: Work, args: {
        refno: string;
        actor: string;
        today: string;
    }): Promise<{
        oldPrices: Map<number, ScvOldPriceEntry[]>;
        notes: ScvPriceNote[];
    }>;
    undo(tx: Prisma.TransactionClient, lines: ReadonlyArray<{
        lineNo: number;
        oldPrices: unknown;
    }>, args: {
        refno: string;
        actor: string;
    }): Promise<ScvPriceNote[]>;
}
