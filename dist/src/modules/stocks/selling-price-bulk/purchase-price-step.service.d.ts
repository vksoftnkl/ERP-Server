import { Prisma } from '@prisma/client';
import { PrismaService } from "../../../database/prisma/prisma.service";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { AuditLogService } from "../../audit-log/audit-log.service";
import { PriceMasterWriter } from '../../Inventory/item-price-log/price-master-writer.service';
import { PriceBucketGateway } from './price-bucket.gateway';
import { SellingPriceBulkService } from './selling-price-bulk.service';
import type { SaveSellingPriceBulkDto } from './dto/save-selling-price-bulk.dto';
import { PurchasePriceStepGateway, type LaterLine, type NewerChange } from './purchase-price-step.gateway';
import { type PriceRow } from './purchase-price-rows.rules';
import { type CardTax } from './purchase-price-step.rules';
import { type AfterPurchaseState, type PurchaseOldPriceEntry, type PurchasePriceMode, type PurchasePriceResult, type PurchaseViewResult, type SellingPriceSaveResult } from './types/selling-price-bulk.types';
type Dec = Prisma.Decimal;
type Tx = Prisma.TransactionClient;
export interface ItemPriceRowAnswer extends Omit<PriceRow, 'target'> {
    target: 'OWN' | 'ALL' | 'NONE';
    unitFactor: number;
    scopeLabel: string;
    mrp: number | null;
    salePrice: number | null;
    locked: {
        mrp: boolean;
        levels: number[];
        reason: string | null;
    };
    laterBill: {
        piId: string;
        accYear: string;
        refno: string;
        docDate: string;
        branchName: string | null;
        cost: number;
    } | null;
}
export interface PurchasePriceNote {
    code: string;
    field: string;
    message: string;
    lineNo: number | null;
    params?: Record<string, string | number>;
    rule?: string;
}
export interface AfterPurchaseOutcome {
    lines: Map<string, {
        result: PurchasePriceResult;
        oldPrices: PurchaseOldPriceEntry[];
    }>;
    notes: PurchasePriceNote[];
}
export declare class PurchasePriceStepService {
    private readonly prisma;
    private readonly requestContext;
    private readonly auditLogService;
    private readonly bulk;
    private readonly priceGateway;
    private readonly gateway;
    private readonly writer;
    constructor(prisma: PrismaService, requestContext: RequestContextService, auditLogService: AuditLogService, bulk: SellingPriceBulkService, priceGateway: PriceBucketGateway, gateway: PurchasePriceStepGateway, writer: PriceMasterWriter);
    private resolveTargets;
    private applyLater;
    private currentLevels;
    private propose;
    private priceRowOf;
    private proposeFromRow;
    itemPriceRows(client: Tx, q: {
        companyId: string;
        branchId: string;
        itemId: string;
        itemName: string;
        uomId: string;
        unitName: string | null;
        factor: Dec;
        mrp: Dec | null;
        salePrice: Dec | null;
        piId: string | null;
        docDate: string;
        docDatetime: Date;
        isHq: boolean;
    }): Promise<{
        gstPerc: Dec;
        tax: CardTax;
        settings: {
            belowCost: 'restrict' | 'warning' | 'allow';
            skipMrp: boolean;
            defaultLevel: number;
        };
        levels: Array<{
            level: number;
            code: string;
            name: string;
            active: boolean;
        }>;
        rows: ItemPriceRowAnswer[];
    }>;
    private cardCess;
    private rowCostOf;
    private itemPriceRowOf;
    holdPriceRows(client: Tx, q: {
        companyId: string;
        branchId: string;
        isHq: boolean;
        lines: Array<{
            lineNo: number;
            itemId: string;
            itemName: string;
            uomId: string;
            unitName: string | null;
            factor: Dec;
            billedQty: Dec;
            freeQty: Dec;
            rate: Dec;
            landedCostWot: Dec;
            mrp: Dec | null;
            sells: [Dec | null, Dec | null, Dec | null, Dec | null];
            portions: Array<{
                mrp: Dec | null;
                salePrice: Dec | null;
                baseQty: Dec;
            }>;
            priceRows: PriceRow[] | null;
        }>;
    }): Promise<Map<number, {
        rows: PriceRow[];
        from: number | null;
    }>>;
    purchaseLines(q: {
        companyId: string;
        branchId: string;
        accYear: string;
        piId: string;
    }): Promise<PurchaseViewResult>;
    private changesSince;
    private postedBill;
    private billLineCost;
    private fromBillOf;
    saveFromPurchase(dto: SaveSellingPriceBulkDto): Promise<SellingPriceSaveResult>;
    private assertLatest;
    afterPurchase(tx: Tx, args: {
        piId: string;
        accYear: string;
        mode: PurchasePriceMode;
        actor: string;
        isHq: boolean;
        businessTime: Date;
        canReview: boolean;
    }): Promise<AfterPurchaseOutcome>;
    private levelsToWrite;
    private sameAsLine;
    private heldFigures;
    private noLineNote;
    private notWrittenNotes;
    private keptNewerNote;
    private keptChainNote;
    private moveScheduledRow;
    private moveScheduledOfSave;
    private belowNewCostNote;
    private finishOutcome;
    undo(tx: Tx, args: {
        piId: string;
        accYear: string;
        refno: string;
        actor: string;
    }): Promise<PurchasePriceNote[]>;
    afterPurchaseState(piId: string, accYear: string): Promise<AfterPurchaseState>;
    afterPurchaseView(piId: string, accYear: string): Promise<{
        state: AfterPurchaseState;
        lineLaterBills: Map<string, NonNullable<AfterPurchaseState['laterBill']>>;
    }>;
}
export declare function newestLater(later: ReadonlyArray<LaterLine | null>): LaterLine | null;
export declare function sourceWords(source: string): string;
export declare function laterMatch(later: readonly LaterLine[], probe: {
    itemId: string;
    trackMrp: boolean;
    trackSalePrice: boolean;
    mrp: Dec | null;
    salePrice: Dec | null;
    factor: Dec;
    branchId: string | null;
}): LaterLine | null;
export declare function changeOf(newer: readonly NewerChange[], target: {
    group: {
        itemId: string;
    };
    row: {
        uomId: string;
    };
    mrp: Dec | null;
    salePrice: Dec | null;
}, companyLess: boolean): NewerChange | null;
export declare function istIso(at: Date): string;
export declare function businessTimeOf(docDate: string, posted: {
    on: string;
    at?: Date;
} | null): Date;
export declare function whenText(at: Date, withYear: boolean): string;
export declare function insertOrYield<T>(tx: Tx, write: () => Promise<T>): Promise<T | null>;
export {};
