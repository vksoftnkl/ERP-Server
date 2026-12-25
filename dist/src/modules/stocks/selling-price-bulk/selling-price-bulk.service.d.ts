import { ItemRecipeService } from '../../Inventory/item-recipe/item-recipe.service';
import { Prisma } from '@prisma/client';
import { PrismaService } from "../../../database/prisma/prisma.service";
import { AuditLogService } from "../../audit-log/audit-log.service";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { AppSettingValueService } from "../../settings/appSettings/app-setting-value.service";
import { ListSellingPriceQueryDto } from './dto/list-selling-price-query.dto';
import { PriceBucketsQueryDto } from './dto/price-buckets-query.dto';
import { PriceScheduleQueryDto } from './dto/price-schedule-query.dto';
import { SaveSellingPriceBulkDto, SaveSellingPriceRowDto } from './dto/save-selling-price-bulk.dto';
import { type ScopeResolution } from './selling-price-scope.helper';
import { PriceBucketGateway, type BucketPriceCandidate, type FoundPriceRow, type RowCost } from './price-bucket.gateway';
import type { BackToAllBranchesDto } from './dto/back-to-all-branches.dto';
import { type BelowCostPolicy, type ItemTaxRate, type PagedResult, type PriceScope, type SellingPriceBackResult, type SellingPriceLinePageMeta, type SellingPriceGridLineRow, type SellingPriceLineRow, type SellingPriceProblem, type SellingPriceRow, type SellingPriceSaveResult, type SellingPriceScheduleCancelResult, type SellingPriceScheduleRow } from './types/selling-price-bulk.types';
import { PriceMasterWriter, type PriceCandidateWrite } from '../../Inventory/item-price-log/price-master-writer.service';
import { type PriceWriteOrigin } from '../../Inventory/item-price-log/types/price-change-log.types';
export interface AppliedBucketPrice {
    ipmId: string;
    before: Prisma.JsonObject | null;
    lineNo: number;
    itemName: string;
    closed?: {
        ipmId: string;
        before: Prisma.JsonObject | null;
    };
}
export interface PreparedBulkSave {
    dto: SaveSellingPriceBulkDto;
    actor: string;
    from: string;
    scheduledFrom: string | undefined;
    costs: RowCost[];
    taxRates?: ReadonlyMap<string, ItemTaxRate>;
    candidates: PriceCandidateWrite[];
    resolutions: ScopeResolution[];
    problems: SellingPriceProblem[];
    belowCost: SellingPriceProblem[];
    locked?: boolean;
    futureRows?: FoundPriceRow[];
}
export interface PrepareBulkContext {
    actor: string;
    policy: BelowCostPolicy;
    activeLevels?: readonly number[];
    keepCost?: (index: number, row: SaveSellingPriceRowDto, key: {
        mrp: number | null;
        salePrice: number | null;
    }) => {
        costRate: number;
        costWot: number;
    } | null;
    keepLineCost?: boolean;
    ownCostOnly?: (index: number, row: SaveSellingPriceRowDto, key: {
        mrp: number | null;
        salePrice: number | null;
    }, cost: RowCost) => boolean;
    menu30Rules?: {
        skipMrp: boolean;
    };
}
export interface PurchaseSaveHooks {
    beforePrepare?: (tx: Prisma.TransactionClient) => Promise<void>;
    lockFuture?: boolean;
    ownCostOnly?: PrepareBulkContext['ownCostOnly'];
    afterPrepare: (tx: Prisma.TransactionClient, prepared: PreparedBulkSave) => Promise<void>;
    reason: string;
    afterWrite: (tx: Prisma.TransactionClient, result: SellingPriceSaveResult, prepared: PreparedBulkSave) => Promise<void>;
    fromPurchase: {
        piId: string;
        accYear: string;
        refno: string;
    };
}
export declare class SellingPriceBulkService {
    private readonly prisma;
    private readonly auditLogService;
    private readonly requestContext;
    private readonly appSettingValueService;
    private readonly gateway;
    private readonly writer;
    private readonly itemRecipe?;
    constructor(prisma: PrismaService, auditLogService: AuditLogService, requestContext: RequestContextService, appSettingValueService: AppSettingValueService, gateway: PriceBucketGateway, writer: PriceMasterWriter, itemRecipe?: ItemRecipeService | undefined);
    listPrices(queryDto: ListSellingPriceQueryDto): Promise<PagedResult<SellingPriceRow>>;
    listPriceLines(queryDto: ListSellingPriceQueryDto): Promise<{
        items: SellingPriceGridLineRow[];
        meta: SellingPriceLinePageMeta;
    }>;
    linesOfItems(client: Prisma.TransactionClient, args: {
        companyId: string;
        branchId: string;
        itemIds: readonly string[];
        withSpread?: boolean;
    }): Promise<SellingPriceLineRow[]>;
    private decorateLines;
    listBuckets(itemId: string, queryDto: PriceBucketsQueryDto): Promise<SellingPriceRow[]>;
    saveBulk(dto: SaveSellingPriceBulkDto, purchase?: PurchaseSaveHooks): Promise<SellingPriceSaveResult>;
    lockTargets(tx: Prisma.TransactionClient, prepared: PreparedBulkSave, opts?: {
        future?: boolean;
    }): Promise<void>;
    prepareBulk(tx: Prisma.TransactionClient, dto: SaveSellingPriceBulkDto, ctx: PrepareBulkContext): Promise<PreparedBulkSave>;
    confirmResult(prepared: PreparedBulkSave, policy: BelowCostPolicy): SellingPriceSaveResult;
    writeBulkInTx(tx: Prisma.TransactionClient, prepared: PreparedBulkSave, opts: {
        confirmed: boolean;
        via: string | null;
        policy: BelowCostPolicy;
        reason?: string | null;
    }): Promise<SellingPriceSaveResult>;
    currentMinPrices(tx: Prisma.TransactionClient, companyId: string, branchId: string, rows: ReadonlyArray<{
        itemId: string;
        uomId: string;
        mrp: number | null;
    }>): Promise<(Prisma.Decimal | null)[]>;
    currentSellA(tx: Prisma.TransactionClient, companyId: string, branchId: string, rows: ReadonlyArray<{
        itemId: string;
        uomId: string;
        mrp: number | null;
    }>): Promise<(Prisma.Decimal | null)[]>;
    buildSaveMessage(result: SellingPriceSaveResult): string;
    applyBucketPrice(tx: Prisma.TransactionClient, candidate: BucketPriceCandidate, scope: ScopeResolution, scheduledFrom?: string, origin?: PriceWriteOrigin): Promise<AppliedBucketPrice>;
    listSchedule(queryDto: PriceScheduleQueryDto): Promise<SellingPriceScheduleRow[]>;
    cancelSchedule(ipmId: string): Promise<SellingPriceScheduleCancelResult>;
    auditWrites(tx: Prisma.TransactionClient, applied: readonly AppliedBucketPrice[], context: {
        actor: string;
        confirmedBelowCost: readonly SellingPriceProblem[];
        scheduledFrom?: string;
        scopes: readonly PriceScope[];
        writer?: string;
        scopeLabels?: readonly string[];
    }): Promise<Map<string, Prisma.JsonObject>>;
    private describeBucket;
    private describeRow;
    private resolveStartDay;
    private toSavedRow;
    private assertScopeAllowed;
    assertRowScopesAllowed(rows: ReadonlyArray<Pick<SaveSellingPriceRowDto, 'scope' | 'lineNo'>>, fieldOf?: (lineNo: number, index: number) => string): void;
    assertBranchAllowed(branchId: string, field?: string): Promise<void>;
    assertCompanyAllowed(companyId: string | null, field?: string): void;
    assertBranchOfCompany(companyId: string, branchId: string | null | undefined, field?: string): Promise<void>;
    private assertLevelsPriced;
    private aboveLineMrp;
    private ownBranchId;
    private assertNewLines;
    backToAllBranches(dto: BackToAllBranchesDto): Promise<SellingPriceBackResult>;
    assertCanEditPrices(): Promise<void>;
    describeOriginMenu(menuId: number): Promise<string>;
    private resolveSavePolicy;
    private rowScopeOf;
    private assertUnitsBelong;
    private assertOneRowPerBucket;
    toCandidate(row: SaveSellingPriceRowDto, index: number, companyId: string, actor: string, taxRates: ReadonlyMap<string, ItemTaxRate>, cost: RowCost, ctx?: Pick<PrepareBulkContext, 'keepCost' | 'keepLineCost' | 'ownCostOnly'>): PriceCandidateWrite;
    private toLineRow;
    private toGridRows;
    private toGridRow;
    private throwProblems;
    resolveItemTaxRates(tx: Pick<Prisma.TransactionClient, 'itemMaster' | 'itemTaxHistory' | 'taxRateMaster'>, itemIds: readonly string[], asOf?: Date): Promise<Map<string, ItemTaxRate>>;
}
