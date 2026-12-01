import { Prisma } from '@prisma/client';
export declare function stockCostWithGst(stockCostWot: Prisma.Decimal.Value | null | undefined, taxPerc: Prisma.Decimal.Value): number | null;
export declare function stockFirstCostRate(cost: {
    costRate: number;
    costWot: number;
    costBasis: 'MRP' | 'ITEM' | 'PRICE_ROW' | null;
}, taxPerc: Prisma.Decimal.Value): number;
export declare function mrpLotCostLateral(a: {
    companyId: Prisma.Sql;
    branchId: Prisma.Sql;
    itemId: Prisma.Sql;
    mrp: Prisma.Sql;
}): Prisma.Sql;
export declare function stockCostColumns(a: {
    mc: string;
    sic: string;
    factor: string;
    mrpKey: string;
    none?: string;
}): {
    wot: Prisma.Sql;
    basis: Prisma.Sql;
};
export interface StockCostProbe {
    itemId: string;
    uomId: string;
    mrp: number | null;
    salePrice: number | null;
    taxPerc: number;
}
export interface BranchStockCost {
    branchId: string;
    branchName: string;
    stockQty: number;
    stockCost: number;
    stockCostWot: number;
    basis: 'MRP' | 'ITEM';
}
export declare const StockCostReader: {
    otherBranches(client: Pick<Prisma.TransactionClient, "$queryRaw">, args: {
        companyId: string;
        excludeBranchId: string;
        onDate?: string;
        probes: readonly StockCostProbe[];
    }): Promise<BranchStockCost[][]>;
};
