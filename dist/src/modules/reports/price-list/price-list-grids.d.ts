import { Prisma } from '@prisma/client';
import { ConfiguredGridSqlService } from "../../../common/configured-grid-sql/configured-grid-sql.service";
export declare const PRICE_LIST_GRID: {
    readonly SENT: 238;
    readonly TEMPLATES: 239;
    readonly SEND_CUSTOMERS: 240;
};
export interface GridPage {
    items: Record<string, unknown>[];
    meta: {
        page: number;
        limit: number;
        total: number;
    };
}
export declare function runPriceListGrid(grids: ConfiguredGridSqlService, gridId: number, tokens: Record<string, string>, q: {
    page?: number;
    limit?: number;
    search?: string;
    sortBy: string;
    sortDir: 'asc' | 'desc';
    defaultLimit: number;
}): Promise<GridPage>;
export declare function assertGridScope(prisma: Pick<Prisma.TransactionClient, '$queryRaw'>, companyId: string, branchId: string | null): Promise<void>;
