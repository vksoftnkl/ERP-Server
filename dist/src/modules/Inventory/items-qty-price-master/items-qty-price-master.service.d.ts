import { Prisma } from '@prisma/client';
import { ConfiguredGridListResult, ConfiguredGridSqlService } from "../../../common/configured-grid-sql/configured-grid-sql.service";
import { GetItemQtyPriceQueryDto } from './dto/get-item-qty-price-query.dto';
import { SaveItemQtyPriceDto } from './dto/save-item-qty-price.dto';
import { ItemQtyPriceDeleteResult, ItemQtyPriceErrorDetail, ItemQtyPriceListItem, ItemQtyPriceListMeta, ItemQtyPricePayload } from './types/item-qty-price-api.types';
import { PrismaService } from "../../../database/prisma/prisma.service";
import { AuditLogService } from "../../audit-log/audit-log.service";
import { type MenuRight, type MenuRights } from '../../../common/posting/rights';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { PriceMasterWriter } from '../item-price-log/price-master-writer.service';
export declare const QTY_PRICE_MENU_ID = 244;
export declare const QTY_PRICE_RIGHT_PREFIX = "ITEM_QTY_PRICE";
export interface SlabSaveOptions {
    fieldPrefix?: string;
}
export interface StoredSlabScope {
    iqpId: string;
    itemId: string;
    companyId: string | null;
    companyName: string | null;
    branchId: string | null;
    branchCompanyId: string | null;
    branchCompanyName: string | null;
    priceLevel: number | null;
    isDeleted: boolean;
}
export declare const OTHER_COMPANY_SLAB_RULE = "OTHER_COMPANY_SLAB";
export declare function slabOwnerCompany(scope: Pick<StoredSlabScope, 'companyId' | 'companyName' | 'branchCompanyId' | 'branchCompanyName'>): {
    id: string;
    name: string | null;
} | null;
export interface OtherCompanySlabErrorDetail extends ItemQtyPriceErrorDetail {
    rule: typeof OTHER_COMPANY_SLAB_RULE;
    iqpId: string | null;
    companyId: string;
    params: {
        company: string;
    };
}
export declare const SLAB_BRANCH_OF_COMPANY_RULE = "SLAB_BRANCH_OF_COMPANY";
export interface SlabBranchErrorDetail extends ItemQtyPriceErrorDetail {
    rule: typeof SLAB_BRANCH_OF_COMPANY_RULE;
    iqpId: string | null;
    branchId: string;
    branchCompanyId: string | null;
    companyId: string | null;
    params: {
        branch: string;
        company: string;
    };
}
export interface ItemNotVisibleErrorDetail extends ItemQtyPriceErrorDetail {
    itemId: string;
}
export declare function slabValueErrors(row: Pick<SaveItemQtyPriceDto, 'iqp_disc_pct' | 'iqp_flat_off' | 'iqp_price'>, at?: string): ItemQtyPriceErrorDetail[];
export declare class ItemsQtyPriceMasterService {
    private readonly prisma;
    private readonly auditLogService;
    private readonly configuredGridSqlService;
    private readonly requestContextService;
    private readonly priceWriter;
    constructor(prisma: PrismaService, auditLogService: AuditLogService, configuredGridSqlService: ConfiguredGridSqlService, requestContextService: RequestContextService, priceWriter: PriceMasterWriter);
    save(saveItemQtyPriceDto: SaveItemQtyPriceDto, tx?: Prisma.TransactionClient, opts?: SlabSaveOptions): Promise<ItemQtyPricePayload>;
    save(saveItemQtyPriceDto: SaveItemQtyPriceDto[], tx?: Prisma.TransactionClient, opts?: SlabSaveOptions): Promise<ItemQtyPricePayload[]>;
    save(saveItemQtyPriceDto: SaveItemQtyPriceDto | SaveItemQtyPriceDto[], tx?: Prisma.TransactionClient, opts?: SlabSaveOptions): Promise<ItemQtyPricePayload | ItemQtyPricePayload[]>;
    private atRow;
    list(queryDto: GetItemQtyPriceQueryDto): Promise<ConfiguredGridListResult<ItemQtyPriceListItem, ItemQtyPriceListMeta>>;
    getById(iqpId: string): Promise<ItemQtyPricePayload>;
    softDelete(iqpId: string, tx?: Prisma.TransactionClient): Promise<ItemQtyPriceDeleteResult>;
    softDelete(iqpId: string[], tx?: Prisma.TransactionClient): Promise<ItemQtyPriceDeleteResult[]>;
    softDelete(iqpId: string | string[], tx?: Prisma.TransactionClient): Promise<ItemQtyPriceDeleteResult | ItemQtyPriceDeleteResult[]>;
    restore(iqpId: string, tx?: Prisma.TransactionClient): Promise<ItemQtyPriceDeleteResult>;
    restore(iqpId: string[], tx?: Prisma.TransactionClient): Promise<ItemQtyPriceDeleteResult[]>;
    restore(iqpId: string | string[], tx?: Prisma.TransactionClient): Promise<ItemQtyPriceDeleteResult | ItemQtyPriceDeleteResult[]>;
    private setDeleted;
    assertRight(right: MenuRight, action: string): Promise<MenuRights>;
    assertSaveRights(rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id'>[]): Promise<void>;
    assertSaveRightsOfBody(body: unknown): Promise<void>;
    private ownBranchId;
    private throwOtherBranch;
    assertOwnBranchSlabs(client: Pick<Prisma.TransactionClient, 'itemQtyPrice'>, rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_branch_id'>[], fieldPrefix?: string, stored?: ReadonlyMap<string, StoredSlabScope>): Promise<void>;
    assertOwnBranchSlabIds(client: Pick<Prisma.TransactionClient, 'itemQtyPrice'>, ids: readonly string[], fieldOf: (index: number) => string, stored?: ReadonlyMap<string, StoredSlabScope>): Promise<void>;
    assertOwnBranchSlabsOf(rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_branch_id'>[]): Promise<void>;
    assertOwnBranchSlabIdsOf(ids: string | readonly string[]): Promise<void>;
    readStoredSlabs(client: Pick<Prisma.TransactionClient, 'itemQtyPrice'>, ids: readonly string[]): Promise<Map<string, StoredSlabScope>>;
    assertOwnCompanySlabs(client: Pick<Prisma.TransactionClient, 'itemQtyPrice' | 'company'>, rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_company_id'>[], companyId: string | null, fieldPrefix?: string, stored?: ReadonlyMap<string, StoredSlabScope>): Promise<void>;
    assertOwnCompanySlabIds(client: Pick<Prisma.TransactionClient, 'itemQtyPrice'>, ids: readonly string[], companyId: string | null, fieldOf: (index: number) => string, stored?: ReadonlyMap<string, StoredSlabScope>): Promise<void>;
    assertOwnCompanySlabsOf(rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_company_id'>[]): Promise<void>;
    assertOwnCompanySlabIdsOf(ids: string | readonly string[]): Promise<void>;
    private companyNames;
    private throwOtherCompany;
    assertSlabBranchesOfCompany(client: Pick<Prisma.TransactionClient, 'itemQtyPrice' | 'company' | 'branchMaster'>, rows: readonly SaveItemQtyPriceDto[], companyId: string | null, fieldPrefix?: string, stored?: ReadonlyMap<string, StoredSlabScope>): Promise<void>;
    assertSlabBranchesOfCompanyOf(rows: readonly SaveItemQtyPriceDto[]): Promise<void>;
    branchesById(client: Pick<Prisma.TransactionClient, 'branchMaster'>, ids: ReadonlyArray<string | null | undefined>): Promise<Map<string, {
        brId: string;
        brCompId: string;
        brName: string;
    }>>;
    assertItemsVisible(client: Pick<Prisma.TransactionClient, '$queryRaw'>, entries: ReadonlyArray<{
        itemId: string;
        field: string;
    }>, companyId: string | null, branchId: string | null): Promise<void>;
    assertItemsVisibleOf(rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_item_id'>[]): Promise<void>;
    assertSlabItemsVisibleOf(ids: string | readonly string[]): Promise<void>;
    assertSellingLevels(client: Pick<Prisma.TransactionClient, '$queryRaw' | 'itemQtyPrice'>, rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_price_level'>[], fieldPrefix?: string, stored?: ReadonlyMap<string, StoredSlabScope>): Promise<void>;
    assertChainSlabsAllowed(client: Pick<Prisma.TransactionClient, 'itemQtyPrice'>, rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_branch_id'>[], fieldPrefix?: string, stored?: ReadonlyMap<string, StoredSlabScope>): Promise<void>;
    assertSlabValues(rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_disc_pct' | 'iqp_flat_off' | 'iqp_price'>[], fieldPrefix?: string): void;
    assertSellingLevelsOf(rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_price_level'>[]): Promise<void>;
    assertChainSlabsAllowedOf(rows: readonly Pick<SaveItemQtyPriceDto, 'iqp_id' | 'iqp_branch_id'>[]): Promise<void>;
    activeSellingLevels(client: Pick<Prisma.TransactionClient, '$queryRaw'>): Promise<number[]>;
    listForItem(itemId: string, client?: Pick<Prisma.TransactionClient, 'itemQtyPrice'>): Promise<ItemQtyPricePayload[]>;
    private saveItemQtyPrice;
    private setDeletedItemQtyPrice;
    private createItemQtyPrice;
    private updateItemQtyPrice;
    private applyOptionalFields;
    private validateValueRanges;
    private validatePriceValue;
    private assertUnitOfItem;
    private assertNoOverlaps;
    private validateDateRange;
    private validateQtyRange;
    private parseRequiredDate;
    private parseOptionalDate;
    private toPayload;
    private buildDisplayName;
    private handleWriteError;
    private throwNotFound;
}
