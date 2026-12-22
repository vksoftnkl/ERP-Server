import { Prisma } from '@prisma/client';
import { PrismaService } from "../../../database/prisma/prisma.service";
import type { ScopeResolution } from './selling-price-scope.helper';
import { type BranchStockCost, type StockCostProbe } from './stock-cost.reader';
import { type CostBasis, type ItemTaxRate, type PagedResult, type PriceLevel, type PriceLineKind, type PriceScope, type PriceSource, type SellingPriceNoStockRow, type SellingPriceProblem } from './types/selling-price-bulk.types';
export interface ListSellingPricesArgs {
    companyId: string;
    branchId: string;
    itemGroupId?: string;
    itemBrandId?: string;
    itemSectionId?: string;
    supplierId?: string;
    itemId?: string;
    search?: string;
    itemCategoryId?: string;
    trackPresetId?: string;
    taxId?: string;
    madeFromItemId?: string;
    activeOnly: boolean;
    limit: number;
    offset: number;
    unpricedOnly?: boolean;
    itemIds?: readonly string[];
}
export interface PriceLineRecord extends PriceGridRecord {
    lineKind: PriceLineKind;
    lineCost: number | null;
    lineCostWot: number | null;
    stockCostWot: number | null;
    stockCostBasis: 'MRP' | 'ITEM' | null;
    profitType: string;
    companyId: string | null;
    companyName: string | null;
    branchId: string | null;
    branchName: string | null;
    unitFactor: number;
    unitSlNo: number;
    isDefaultUnit: boolean;
    itemGroupName: string | null;
    trackPresetName: string | null;
    trackMrp: boolean;
    trackSalePrice: boolean;
    itemCompanyId: string | null;
    itemStockQty: number;
    itemStockUnit: string | null;
    storedMarkups: [number | null, number | null, number | null, number | null];
}
export interface LockedOwnLine {
    ipmId: string;
    companyId: string | null;
    branchId: string | null;
    itemId: string;
    uomId: string;
    keyMrp: number;
    keySp: number;
    isDeleted: boolean;
    itemName: string;
    unitName: string | null;
}
export interface OpeningSeedBucket {
    mrp: number;
    salePrice: number;
}
export interface OpeningSeedBucketArgs {
    companyId: string | null;
    branchId: string | null;
    itemId: string;
    uomId: string;
    onDate: string;
}
export interface PriceGridRecord {
    itemId: string;
    itemCode: string | null;
    barcode: string | null;
    itemName: string;
    uomId: string;
    unitName: string | null;
    stockQty: number;
    mrp: number | null;
    salePrice: number | null;
    maxPrice: number;
    priceSource: PriceSource;
    priceScope: PriceScope | null;
    bucketId: string | null;
    costRate: number;
    costWot: number;
    costBasis: CostBasis | null;
    minPrice: number;
    roundOff: number;
    prices: [number, number, number, number];
}
export interface PriceScheduleRecord extends PriceGridRecord {
    effectiveFrom: string;
    effectiveTo: string;
    previous: {
        bucketId: string;
        priceScope: PriceScope;
        prices: [number, number, number, number];
    } | null;
}
export interface LockedPriceRow {
    ipmId: string;
    effectiveFrom: string;
    effectiveTo: string;
}
export interface PriceKeyProbe {
    companyId: string;
    branchId: string | null;
    itemId: string;
    uomId: string;
    mrp: number | null;
    salePrice: number | null;
}
export interface FoundPriceRow {
    index: number;
    ipmId: string;
    effectiveFrom: string;
    future: boolean;
}
export declare function priceKeyLockId(probe: PriceKeyProbe): string;
export interface RowCost {
    itemCode: string | null;
    itemName: string;
    uomBelongs: boolean;
    trackMrp: boolean;
    trackSalePrice: boolean;
    costRate: number;
    costWot: number;
    costBasis: CostBasis | null;
    minPrice: number;
    prices?: [number, number, number, number];
    unitName?: string | null;
    unitFactor?: number;
    lineCost?: number | null;
    lineCostWot?: number | null;
    lineRoundOff?: number | null;
    stockCostWot?: number | null;
    stockCostBasis?: 'MRP' | 'ITEM' | null;
    storedMaxPrice?: number | null;
    exactLine?: boolean;
    headlineMaxPrice?: number | null;
}
export interface BucketLevelWrite {
    level: PriceLevel;
    price: number;
    priceWot: number;
    markupPerc: number;
}
export interface BucketPriceCandidate {
    lineNo: number;
    companyId: string;
    itemId: string;
    uomId: string;
    itemCode: string | null;
    itemName: string;
    bucketId: string | null;
    mrp: number | null;
    salePrice: number | null;
    levels: BucketLevelWrite[];
    minPrice: number | null;
    roundOff: number | null;
    costRate: number;
    costWot: number;
    actor: string;
    judgeCost?: number;
    ownCost?: number | null;
    stockCost?: number | null;
    ownCostOnly?: boolean;
    unitName?: string | null;
}
export declare function daySql(day: string | null | undefined): Prisma.Sql;
export declare class PriceBucketGateway {
    private readonly prisma;
    constructor(prisma: PrismaService);
    findOpeningSeedBucket(args: OpeningSeedBucketArgs): Promise<OpeningSeedBucket | null>;
    listPrices(args: ListSellingPricesArgs): Promise<PagedResult<PriceGridRecord>>;
    private popupFilter;
    listBuckets(itemId: string, companyId: string, branchId: string): Promise<PriceGridRecord[]>;
    loadRowCosts(tx: Prisma.TransactionClient, rows: ReadonlyArray<{
        itemId: string;
        uomId: string;
        mrp: number | null;
        salePrice: number | null;
    }>, companyId: string, branchId: string, onDate?: string, taxRates?: ReadonlyMap<string, Pick<ItemTaxRate, 'taxPerc'>>): Promise<RowCost[]>;
    validateRows(candidates: readonly BucketPriceCandidate[], storedMinPrices: readonly number[], opts?: {
        activeLevels?: readonly number[];
        levelNames?: ReadonlyMap<number, string>;
    }): SellingPriceProblem[];
    branchProblems(candidates: readonly BucketPriceCandidate[], branches: readonly (readonly BranchStockCost[])[], opts?: {
        activeLevels?: readonly number[];
        levelNames?: ReadonlyMap<number, string>;
    }): SellingPriceProblem[];
    otherBranchStockCosts(client: Pick<Prisma.TransactionClient, '$queryRaw'>, args: {
        companyId: string;
        excludeBranchId: string;
        onDate?: string;
        probes: readonly StockCostProbe[];
    }): Promise<BranchStockCost[][]>;
    priceLevels(client: Pick<Prisma.TransactionClient, '$queryRaw'>): Promise<Array<{
        level: number;
        name: string;
        active: boolean;
    }>>;
    branchLabels(client: Pick<Prisma.TransactionClient, '$queryRaw'>, ids: readonly string[]): Promise<Map<string, string>>;
    branchOfCompany(client: Pick<Prisma.TransactionClient, '$queryRaw'>, companyId: string, branchId: string): Promise<boolean>;
    taxNames(client: Pick<Prisma.TransactionClient, '$queryRaw'>, ids: readonly string[]): Promise<Map<string, string>>;
    userBranchId(client: Pick<Prisma.TransactionClient, '$queryRaw'>, userId: string): Promise<string | null>;
    findBucketRowForUpdate(tx: Prisma.TransactionClient, candidate: BucketPriceCandidate, scope: ScopeResolution, onDate?: string): Promise<LockedPriceRow | null>;
    findPriceRows(client: Pick<Prisma.TransactionClient, '$queryRaw'>, probes: readonly PriceKeyProbe[], onDate: string | undefined, opts?: {
        inForce?: boolean;
        future?: boolean;
    }): Promise<FoundPriceRow[]>;
    lockPriceRows(client: Pick<Prisma.TransactionClient, '$queryRaw'>, ipmIds: readonly string[]): Promise<void>;
    lockPriceKeys(client: Pick<Prisma.TransactionClient, '$queryRaw'>, keys: readonly string[]): Promise<void>;
    calendar(client: Pick<Prisma.TransactionClient, '$queryRaw'>): Promise<{
        today: string;
        latest: string;
    }>;
    scheduledRowOwner(client: Pick<Prisma.TransactionClient, '$queryRaw'>, ipmId: string): Promise<{
        companyId: string | null;
        branchId: string | null;
        isDeleted: boolean;
    } | null>;
    lockScheduledRow(tx: Prisma.TransactionClient, ipmId: string): Promise<{
        ipmId: string;
        companyId: string | null;
        branchId: string | null;
        isDeleted: boolean;
        started: boolean;
        effectiveFrom: string;
        effectiveTo: string;
    } | null>;
    findRowBeforeForUpdate(tx: Prisma.TransactionClient, ipmId: string): Promise<{
        ipmId: string;
    } | null>;
    listScheduled(companyId: string, branchId: string, itemId?: string): Promise<PriceScheduleRecord[]>;
    snapshotRows(tx: Prisma.TransactionClient, ipmIds: readonly string[]): Promise<Map<string, Prisma.JsonObject>>;
    listNoStock(tx: Prisma.TransactionClient, ipmIds: readonly string[], companyId: string, branchId: string): Promise<SellingPriceNoStockRow[]>;
    listPriceLines(args: ListSellingPricesArgs, client?: Pick<Prisma.TransactionClient, '$queryRaw'>): Promise<{
        items: PriceLineRecord[];
        meta: {
            limit: number;
            offset: number;
            count: number;
            lines: number;
        };
    }>;
    lockPriceRow(tx: Prisma.TransactionClient, ipmId: string): Promise<LockedOwnLine | null>;
    liveOwnRowsOfKey(tx: Prisma.TransactionClient, line: Pick<LockedOwnLine, 'companyId' | 'branchId' | 'itemId' | 'uomId' | 'keyMrp' | 'keySp'>): Promise<Array<{
        ipmId: string;
        effectiveFrom: string;
    }>>;
    priceAfterRemoval(tx: Prisma.TransactionClient, args: {
        companyId: string;
        branchId: string;
        itemId: string;
        uomId: string;
        keyMrp: number;
        keySp: number;
        excludeIds: readonly string[];
    }): Promise<{
        ipmId: string;
        branchId: string | null;
        keyMrp: number;
        keySp: number;
        prices: [number, number, number, number];
    } | null>;
    private gridStatement;
    private toGridRecord;
}
