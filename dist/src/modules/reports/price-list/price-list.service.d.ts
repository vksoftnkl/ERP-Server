import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import type { MenuRights } from '../../../common/posting/rights';
import type { PriceListExportDto, PriceListItemDto, PriceListOptionsDto, PriceListRowsDto, PriceListRunDto } from './dto/price-list-run.dto';
import { PriceListRunStore, type StoredRun } from './price-list-run.store';
import type { ItemPanePayload, OptionsPayload, PriceLevel, RowStock, RowsPage, RunChoices, RunPayload } from './types/price-list.types';
interface LevelRow {
    id: number;
    name: string;
    short: string;
    active: boolean;
    admin: boolean;
}
export interface PriceListPrintData {
    run: StoredRun;
    rights: MenuRights;
    stock: Map<string, RowStock> | null;
}
export declare function choicesOf(dto: Partial<PriceListRunDto> & {
    companyId: string;
    branchId: string;
}, today: string): RunChoices;
export declare function onLevelsOf(rows: readonly LevelRow[]): PriceLevel[];
export declare function headFor(head: StoredRun['head'], rights: Pick<MenuRights, 'override'>): StoredRun['head'];
export declare function levelsTextOf(run: Pick<StoredRun, 'choices' | 'levels' | 'head'>): string;
export declare class PriceListService {
    private readonly prisma;
    private readonly requestContext;
    private readonly runs;
    private readonly printRuns;
    constructor(prisma: PrismaService, requestContext: RequestContextService, runs: PriceListRunStore);
    options(q: PriceListOptionsDto): Promise<OptionsPayload>;
    run(dto: PriceListRunDto): Promise<RunPayload>;
    rows(q: PriceListRowsDto): Promise<RowsPage>;
    item(q: PriceListItemDto): Promise<ItemPanePayload>;
    export(q: PriceListExportDto): Promise<{
        fileName: string;
        bytes: Buffer;
    }>;
    printData(input: {
        runId: string | null;
        companyId: string;
        staff: boolean;
    }): Promise<PriceListPrintData>;
    liveRun(runId: string): StoredRun;
    private compute;
    private runPayload;
    private forRights;
    private defaultPrintRun;
    private sampleBranchOf;
    private stockOfRun;
    private userId;
    assertView(): Promise<MenuRights>;
    private runOf;
    private snapshot;
    private moment;
    private lookup;
    private refuseScope;
    private settings;
}
export declare function priceListWorkbook(run: StoredRun, seeCost: boolean): Promise<Buffer>;
export {};
