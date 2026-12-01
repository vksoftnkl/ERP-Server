import { Prisma } from '@prisma/client';
import { PrismaService } from "../../../database/prisma/prisma.service";
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { AppSettingValueService } from "../../settings/appSettings/app-setting-value.service";
import { PriceMasterWriter } from '../item-price-log/price-master-writer.service';
import { ItemRecipeGateway, type RecipeItemRecord, type RecipeUserRecord } from './item-recipe.gateway';
import { ItemRecipeErrorCode } from './item-recipe-error-codes';
import { type RecipeCostResult } from './recipe-cost.rules';
import type { CompositeItemBulkGodownDto, CompositeItemRecipeInputDto } from './dto/save-item-recipe.dto';
import { type RecipeFactsQueryDto } from './dto/recipe-facts-query.dto';
import type { ItemBulkGodownPayload, ItemRecipeInputPayload, LineCostSource, RecipeCostLineKeys, RecipeFacts } from './types/item-recipe.types';
type Client = Prisma.TransactionClient | PrismaService;
export declare const ITEM_BULK_GODOWN_ID_NAMESPACE = "3b7e2f90-5c14-4d6a-9e2b-7a1c0d4f8e63";
export declare function bulkGodownId(itemId: string, branchId: string): string;
interface InputCost {
    costWot: Prisma.Decimal | null;
    source: LineCostSource;
}
export interface CardRecipeSaveArgs {
    itemId: string;
    before: {
        itemStockPolicy: string;
        itemDefaultTaxId?: string | null;
    } | null;
    taxId?: string | null;
    recipeInputs: CompositeItemRecipeInputDto[] | undefined;
    bulkGodowns: CompositeItemBulkGodownDto[] | undefined;
    gstConfirmed: boolean;
}
export interface CardRecipeRows {
    recipe_inputs: ItemRecipeInputPayload[];
    bulk_godowns: ItemBulkGodownPayload[];
}
export declare class ItemRecipeService {
    private readonly prisma;
    private readonly gateway;
    private readonly requestContext;
    private readonly appSettings;
    private readonly priceWriter;
    constructor(prisma: PrismaService, gateway: ItemRecipeGateway, requestContext: RequestContextService, appSettings: AppSettingValueService, priceWriter: PriceMasterWriter);
    inputCosts(client: Client, scope: {
        companyId: string | null;
        branchId: string | null;
    }, inputIds: readonly string[], known?: Map<string, RecipeItemRecord>): Promise<{
        costs: Map<string, InputCost>;
        items: Map<string, RecipeItemRecord>;
    }>;
    recipeCosts(client: Client, scope: {
        companyId: string | null;
        branchId: string | null;
    }, madeItemIds: readonly string[]): Promise<Map<string, RecipeCostResult>>;
    lineKeys<T extends {
        itemId: string;
        unitFactor: number | null;
        unitName: string | null;
        taxPerc: number;
    }>(client: Client, scope: {
        companyId: string;
        branchId: string;
    }, lines: readonly T[]): Promise<Array<T & RecipeCostLineKeys>>;
    facts(query: RecipeFactsQueryDto): Promise<RecipeFacts>;
    private assertFactsScope;
    private bulkGodownOf;
    readCard(client: Client, itemId: string): Promise<CardRecipeRows>;
    syncCardRecipe(tx: Prisma.TransactionClient, args: CardRecipeSaveArgs): Promise<CardRecipeRows>;
    fillEmptyLineCosts(tx: Prisma.TransactionClient, itemId: string): Promise<number>;
    retireForItem(tx: Prisma.TransactionClient, itemId: string): Promise<{
        recipeRows: number;
        bulkRows: number;
    }>;
    reviveForItem(tx: Prisma.TransactionClient, itemId: string, deletedOn: Date): Promise<{
        recipeRows: number;
        bulkRows: number;
    }>;
    assertScrapFields(next: {
        itemId: string | null;
        itemName?: string | null;
        isScrap: boolean;
        scrapRate: unknown;
        scrapOfItemId: string | null | undefined;
    }): void;
    private refuse;
}
export interface LevelBreak {
    code: ItemRecipeErrorCode;
    message: string;
    params: Record<string, string>;
}
export declare function inputLevelBreak(item: Pick<RecipeItemRecord, 'itemName' | 'isPackOfInput' | 'recipeRowCount'>, input: Pick<RecipeItemRecord, 'itemName' | 'isPackOfInput' | 'recipeRowCount'> | undefined): LevelBreak | null;
export declare function usersLevelBreak(item: Pick<RecipeItemRecord, 'itemName' | 'isPackOfInput'>, users: readonly RecipeUserRecord[]): LevelBreak | null;
export {};
