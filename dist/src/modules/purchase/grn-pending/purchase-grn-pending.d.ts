import { Prisma } from '@prisma/client';
import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import { ConfiguredGridSqlService } from "../../../common/configured-grid-sql/configured-grid-sql.service";
import { PgService } from "../../../database/pg/pg.service";
export declare const GRN_PENDING_MENU_ID = 310;
export declare const GRN_PENDING_LINES_GRID_ID = 232;
export declare class GrnPendingBooksQueryDto {
    companyId: string;
    branchId: string;
    asOn?: string;
}
export interface GrnPendingTotals {
    grnCount: number;
    lineCount: number;
    openValue: Prisma.Decimal;
}
export declare function books232Params(a: {
    companyId: string;
    branchId: string;
    asOn: string;
    placeholderId: string | null;
}): Record<string, string>;
export type ReadOnlyRunner = (text: string, params: unknown[]) => Promise<Record<string, unknown>[]>;
export declare function sumGrid232(run: ReadOnlyRunner, boundSql: string, params: unknown[]): Promise<GrnPendingTotals>;
export declare function grniAgreement(signedBooks: Prisma.Decimal.Value, list: Prisma.Decimal): {
    booksAmount: string;
    booksSide: "CR" | "DR";
    listAmount: string;
    difference: string;
    agrees: boolean;
};
export declare class PurchaseGrnPendingService {
    private readonly prisma;
    private readonly grids;
    private readonly pg;
    constructor(prisma: PrismaService, grids: ConfiguredGridSqlService, pg: PgService);
    private grid232Sql;
    books(q: GrnPendingBooksQueryDto): Promise<{
        grnCount: number;
        lineCount: number;
        booksAmount: string;
        booksSide: "CR" | "DR";
        listAmount: string;
        difference: string;
        agrees: boolean;
        asOn: string;
        ledgerId: string;
        ledgerName: string;
    }>;
}
export declare class PurchaseGrnPendingController {
    private readonly service;
    private readonly prisma;
    private readonly ctx;
    constructor(service: PurchaseGrnPendingService, prisma: PrismaService, ctx: RequestContextService);
    books(q: GrnPendingBooksQueryDto): Promise<{
        success: boolean;
        message: string;
        data: {
            grnCount: number;
            lineCount: number;
            booksAmount: string;
            booksSide: "CR" | "DR";
            listAmount: string;
            difference: string;
            agrees: boolean;
            asOn: string;
            ledgerId: string;
            ledgerName: string;
        };
    }>;
}
