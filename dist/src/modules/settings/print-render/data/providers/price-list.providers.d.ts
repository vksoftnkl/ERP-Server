import { PrismaService } from '../../../../../database/prisma/prisma.service';
import { PriceListService } from '../../../../reports/price-list/price-list.service';
import type { StoredRun } from '../../../../reports/price-list/price-list-run.store';
import type { PriceListRow, RowStock } from '../../../../reports/price-list/types/price-list.types';
import { PrintDataProvider, PrintRow, ProviderRequest } from '../print-data-provider.types';
export declare const PRICE_LIST_STAFF_PURPOSE = "PRICE_LIST_STAFF";
export declare function refusalText(error: unknown): string;
export declare class PriceListPrintSource {
    private readonly priceList;
    private readonly prisma;
    constructor(priceList: PriceListService, prisma: PrismaService);
    data(request: ProviderRequest, staff: boolean): Promise<{
        run: StoredRun;
        stock: Map<string, RowStock> | null;
    }>;
    assertStaffDesign(versionId: string | null | undefined): Promise<void>;
    printedBy(userId: string | null): Promise<string | null>;
}
export declare function printedRows(run: StoredRun): PriceListRow[];
export declare function headRow(run: StoredRun, printedBy: string | null, at: Date): PrintRow;
export declare function productRows(run: StoredRun): PrintRow[];
export declare function schemeRows(run: StoredRun): PrintRow[];
export declare function compactRows(run: StoredRun, linesFirst: number, linesPerHalf: number): PrintRow[];
export declare function staffRows(run: StoredRun, stock: Map<string, RowStock> | null): PrintRow[];
export declare class PriceListHeadProvider implements PrintDataProvider {
    private readonly source;
    readonly code = "reports.price_list.head";
    readonly label = "Price List \u2014 heading (company, customer, levels, texts)";
    readonly cardinality: "one";
    constructor(source: PriceListPrintSource);
    resolve(request: ProviderRequest): Promise<PrintRow>;
}
export declare class PriceListRowsProvider implements PrintDataProvider {
    private readonly source;
    readonly code = "reports.price_list.rows";
    readonly label = "Price List \u2014 one row per product (Standard paper)";
    readonly cardinality: "many";
    constructor(source: PriceListPrintSource);
    resolve(request: ProviderRequest): Promise<PrintRow[]>;
}
export declare class PriceListSchemesProvider implements PrintDataProvider {
    private readonly source;
    readonly code = "reports.price_list.schemes";
    readonly label = "Price List \u2014 the numbered schemes (empty when Schemes is off)";
    readonly cardinality: "many";
    constructor(source: PriceListPrintSource);
    resolve(request: ProviderRequest): Promise<PrintRow[]>;
}
export declare class PriceListCompactRowsProvider implements PrintDataProvider {
    private readonly source;
    readonly code = "reports.price_list.compact_rows";
    readonly label = "Price List \u2014 Compact A4, two halves per printed line (prompts lines_first, lines_per_half)";
    readonly cardinality: "many";
    constructor(source: PriceListPrintSource);
    resolve(request: ProviderRequest): Promise<PrintRow[]>;
}
export declare class PriceListStaffRowsProvider implements PrintDataProvider {
    private readonly source;
    readonly code = "reports.price_list.staff_rows";
    readonly label = "Price List \u2014 staff copy: the rows + In hand / Ordered / Available (PRICE_LIST_STAFF)";
    readonly cardinality: "many";
    constructor(source: PriceListPrintSource);
    resolve(request: ProviderRequest): Promise<PrintRow[]>;
}
export declare const PRICE_LIST_PRINT_PROVIDERS: readonly [typeof PriceListHeadProvider, typeof PriceListRowsProvider, typeof PriceListSchemesProvider, typeof PriceListCompactRowsProvider, typeof PriceListStaffRowsProvider];
