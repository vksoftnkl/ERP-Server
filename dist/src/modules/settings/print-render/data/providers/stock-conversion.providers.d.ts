import { PrismaService } from '../../../../../database/prisma/prisma.service';
import { StockConversionService } from '../../../../stocks/stock-conversion/stock-conversion.service';
import type { ScvDocument } from '../../../../stocks/stock-conversion/stock-conversion.present';
import { PrintDataProvider, PrintRow, ProviderRequest } from '../print-data-provider.types';
export interface ScvPrintData {
    head: PrintRow;
    items: PrintRow[];
    inputs: PrintRow[];
    scrap: PrintRow[];
    cost: PrintRow[];
}
export declare class ScvPrintSource {
    private readonly prisma;
    private readonly conversions;
    private readonly memo;
    constructor(prisma: PrismaService, conversions: StockConversionService);
    data(request: ProviderRequest, code: string): Promise<ScvPrintData>;
}
export declare function scvPrintRows(doc: ScvDocument, ctx: {
    companyName: string;
    companyAddress: string;
    companyGstin: string;
    branchName: string;
    preparedBy: string;
    printedBy: string;
    at: Date;
}): ScvPrintData;
export declare class ScvHeaderProvider implements PrintDataProvider {
    private readonly source;
    constructor(source: ScvPrintSource);
    readonly code = "stock.conversion.header";
    readonly label = "Stock Conversion \u2014 the entry: title (Repack / Make / Break), number, date, godowns, packed by, totals";
    readonly cardinality: "one";
    resolve(request: ProviderRequest): Promise<PrintRow>;
}
export declare class ScvItemsProvider implements PrintDataProvider {
    private readonly source;
    constructor(source: ScvPrintSource);
    readonly code = "stock.conversion.items";
    readonly label = "Stock Conversion \u2014 items made (Make) / broken (Break): qty, batch, packed on, expiry, packing, cost, value";
    readonly cardinality: "many";
    resolve(request: ProviderRequest): Promise<PrintRow[]>;
}
export declare class ScvInputsProvider implements PrintDataProvider {
    private readonly source;
    constructor(source: ScvPrintSource);
    readonly code = "stock.conversion.inputs";
    readonly label = "Stock Conversion \u2014 what goes in (Make: needed, actual, loss, lots) / what comes back (Break: back, bucket, cost)";
    readonly cardinality: "many";
    resolve(request: ProviderRequest): Promise<PrintRow[]>;
}
export declare class ScvScrapProvider implements PrintDataProvider {
    private readonly source;
    constructor(source: ScvPrintSource);
    readonly code = "stock.conversion.scrap";
    readonly label = "Stock Conversion \u2014 scrap / by-product: item, from input, same material, qty, rate, value";
    readonly cardinality: "many";
    resolve(request: ProviderRequest): Promise<PrintRow[]>;
}
export declare class ScvCostProvider implements PrintDataProvider {
    private readonly source;
    constructor(source: ScvPrintSource);
    readonly code = "stock.conversion.cost";
    readonly label = "Stock Conversion \u2014 the cost per input, never pooled (used \u00D7 cost, + packing, \u2212 scrap, = into its items, per unit made)";
    readonly cardinality: "many";
    resolve(request: ProviderRequest): Promise<PrintRow[]>;
}
export declare const SCV_PRINT_PROVIDERS: readonly [typeof ScvHeaderProvider, typeof ScvItemsProvider, typeof ScvInputsProvider, typeof ScvScrapProvider, typeof ScvCostProvider];
