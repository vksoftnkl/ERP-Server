import { Prisma } from '@prisma/client';
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;
export interface RecipeRowRecord {
    iriId: string;
    itemId: string;
    lineNo: number;
    choiceNo: number;
    inputItemId: string;
    qty: Prisma.Decimal;
    lossPct: Prisma.Decimal;
    inputName: string;
    inputBaseUnitId: string | null;
    inputBaseUnitName: string | null;
    inputBaseUnitUqc: string | null;
}
export interface RecipeItemRecord {
    itemId: string;
    itemName: string;
    itemCompanyId: string | null;
    isService: boolean;
    isActive: boolean;
    isDeleted: boolean;
    stockPolicy: string;
    isPackOfInput: boolean;
    packingCharge: Prisma.Decimal;
    baseUnitId: string | null;
    baseUnitName: string | null;
    baseUnitUqc: string | null;
    recipeLineCount: number;
    recipeRowCount: number;
}
export interface BaseLineCostRecord {
    itemId: string;
    ipmId: string;
    costWot: Prisma.Decimal | null;
    mrp: Prisma.Decimal | null;
    branchId: string | null;
}
export interface RecipeUserRecord {
    inputItemId: string;
    itemId: string;
    itemName: string;
    lineNo: number;
    choiceNo: number;
    isFirstChoice: boolean;
    qtyPer1: Prisma.Decimal;
    isPackOfInput: boolean;
    stockPolicy: string;
    isActive: boolean;
    baseUnitId: string | null;
    baseUnitName: string | null;
}
export interface BulkGodownRecord {
    ibgId: string;
    itemId: string;
    branchId: string;
    branchName: string | null;
    godownId: string;
    godownName: string | null;
    godownOk: boolean;
}
export interface GodownRecord {
    godownId: string;
    godownName: string;
    branchId: string;
    branchName: string | null;
    isLive: boolean;
}
export interface BranchRecord {
    branchId: string;
    branchName: string;
    companyId: string | null;
    defaultGodownId: string | null;
    defaultGodownName: string | null;
}
export declare class ItemRecipeGateway {
    recipeRows(client: Client, itemIds: readonly string[]): Promise<RecipeRowRecord[]>;
    items(client: Client, itemIds: readonly string[]): Promise<Map<string, RecipeItemRecord>>;
    baseLineCosts(client: Client, scope: {
        companyId: string | null;
        branchId: string | null;
    }, itemIds: readonly string[]): Promise<Map<string, BaseLineCostRecord>>;
    saleableStock(client: Client, scope: {
        companyId: string;
        branchId: string;
    }, itemIds: readonly string[]): Promise<{
        at(itemId: string, godownId: string | null): Prisma.Decimal;
        total(itemId: string): Prisma.Decimal;
    }>;
    stockAnywhere(client: Client, itemId: string): Promise<{
        branchId: string;
        branchName: string;
        qty: Prisma.Decimal;
    } | null>;
    usersOf(client: Client, inputIds: readonly string[]): Promise<RecipeUserRecord[]>;
    bulkGodowns(client: Client, itemIds: readonly string[], branchId?: string | null): Promise<BulkGodownRecord[]>;
    godowns(client: Client, godownIds: readonly string[]): Promise<Map<string, GodownRecord>>;
    branches(client: Client, branchIds: readonly string[]): Promise<Map<string, BranchRecord>>;
    userBranchId(client: Client, userId: string): Promise<string | null>;
    companyBranches(client: Client, companyId: string): Promise<BranchRecord[]>;
    shelfLevels(client: Client, scope: {
        branchId: string;
        godownId: string | null;
    }, itemIds: readonly string[]): Promise<Map<string, {
        minLevel: Prisma.Decimal | null;
        maxLevel: Prisma.Decimal | null;
    }>>;
    priceLinesOfItem(client: Client, itemId: string): Promise<Array<{
        ipmId: string;
        companyId: string | null;
        branchId: string | null;
        costWot: Prisma.Decimal | null;
        unitFactor: Prisma.Decimal | null;
    }>>;
}
export {};
