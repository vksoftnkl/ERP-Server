import { Prisma } from '@prisma/client';
import { type Dec } from './stock-conversion.rules';
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;
export interface ScvItemFact {
    itemId: string;
    itemName: string;
    itemCode: string | null;
    companyId: string | null;
    isService: boolean;
    isActive: boolean;
    isDeleted: boolean;
    stockPolicy: string;
    isPackOfInput: boolean;
    packingCharge: Dec;
    isScrap: boolean;
    scrapRate: Dec | null;
    scrapOfItemId: string | null;
    expiryDays: number | null;
    sticker: boolean;
    baseUomId: string | null;
    baseUnitName: string | null;
    bigFactor: Dec | null;
    recipeRowCount: number;
    countWithWeight: boolean;
    countMinKg: Dec | null;
    countMaxKg: Dec | null;
}
export interface ScvArrival {
    perCount: Dec;
    refno: string;
    docDate: string;
}
export interface ScvPolicy {
    issueStrategy: string;
    valuation: string;
    allowNegative: string;
    tracksAny: boolean;
}
export interface ScvHolding {
    lotId: string;
    batchNo: string | null;
    expiryDate: string | null;
    available: Dec;
    onHand: Dec;
    lotRateWot: Dec | null;
    avgRateWot: Dec | null;
}
export interface ScvLotFact {
    lotId: string;
    itemId: string;
    batchNo: string | null;
    expiryDate: string | null;
    mfgDate: string | null;
    mrp: Dec | null;
    salePrice: Dec | null;
    serialNo: string | null;
    supplierId: string | null;
}
export interface ScvPriceLine {
    itemId: string;
    ipmId: string;
    uomId: string;
    branchId: string | null;
    mrp: Dec | null;
    bucketMrp: Dec | null;
    maxPrice: Dec | null;
    prices: [Dec, Dec, Dec, Dec];
    pricesWot: [Dec, Dec, Dec, Dec];
    markups: [Dec, Dec, Dec, Dec];
    cost: Dec;
    costWot: Dec;
    minPrice: Dec | null;
    roundOff: Dec | null;
    profitType: string | null;
}
export interface ScvLedgerSplit {
    lineNo: number;
    splitNo: number;
    lotId: string | null;
    batchNo: string | null;
    expiryDate: string | null;
    qty: Dec;
    rateWot: Dec;
    valueWot: Dec;
}
export interface ScvSourceMake {
    scvId: string;
    accYear: string;
    refno: string;
    docDate: string;
    outSvhId: string | null;
    lineId: string;
    lineNo: number;
    qty: Dec;
    costRate: Dec;
}
export interface ScvSourceUse {
    inputItemId: string;
    per1: Dec;
    outLineNo: number | null;
    recipeLineNo: number;
}
export declare class StockConversionGateway {
    items(client: Client, ids: readonly string[]): Promise<Map<string, ScvItemFact>>;
    lastArrivals(client: Client, s: {
        companyId: string;
        branchId: string;
        accYear: string;
        onDate: string;
    }, ids: readonly string[]): Promise<Map<string, ScvArrival>>;
    policies(client: Client, scope: {
        companyId: string;
        branchId: string;
        onDate: string;
    }, ids: readonly string[]): Promise<Map<string, ScvPolicy>>;
    holdings(client: Client, scope: {
        companyId: string;
        branchId: string;
        godownId: string;
        itemId: string;
        strategy: string;
    }): Promise<ScvHolding[]>;
    avgRates(client: Client, scope: {
        companyId: string;
        branchId: string;
    }, ids: readonly string[]): Promise<Map<string, Dec>>;
    lotRate(client: Client, scope: {
        companyId: string;
        branchId: string;
        itemId: string;
        lotId: string;
    }): Promise<Dec | null>;
    onHand(client: Client, scope: {
        companyId: string;
        branchId: string;
        usableOn?: string;
    }, itemIds: readonly string[]): Promise<(itemId: string, godownId: string | null) => Dec>;
    lotOnHand(client: Client, scope: {
        companyId: string;
        branchId: string;
        godownId: string;
        itemId: string;
        lotId: string;
        bucket: string;
    }): Promise<Dec>;
    lots(client: Client, ids: readonly string[]): Promise<Map<string, ScvLotFact>>;
    priceLines(client: Client, scope: {
        companyId: string;
        branchId: string;
    }, ids: readonly string[]): Promise<Map<string, ScvPriceLine>>;
    ledgerSplits(client: Client, svhId: string, accYear: string): Promise<ScvLedgerSplit[]>;
    voucherLineLots(client: Client, svhId: string, accYear: string): Promise<Map<number, string | null>>;
    sourceMake(client: Client, scope: {
        companyId: string;
        branchId: string;
        itemId: string;
        lotId: string;
    }): Promise<ScvSourceMake | null>;
    sourceUses(client: Client, scvId: string, accYear: string, itemLineNo: number): Promise<ScvSourceUse[]>;
    names(client: Client, ids: {
        godowns?: readonly string[];
        employees?: readonly string[];
        devices?: readonly string[];
    }): Promise<{
        godown: Map<string, {
            name: string;
            branchId: string;
            live: boolean;
        }>;
        employee: Map<string, string>;
        device: Map<string, string>;
    }>;
    employee(client: Client, empId: string): Promise<{
        name: string;
        companyId: string | null;
    } | null>;
    voucherTypeId(client: Client, code: string): Promise<number | null>;
    branchOfCompany(client: Client, companyId: string, branchId: string): Promise<boolean>;
}
export {};
