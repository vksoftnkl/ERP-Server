import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import { StockVoucherService } from '../stock-voucher/stock-voucher.service';
import type { OpeningReconcileRow, PagedResult, StockVoucherCancelResult, StockVoucherImportResult, StockVoucherLineProblem, StockVoucherPayload, StockVoucherSaveResult, StockVoucherPostResult, StockVoucherSuccessResponse } from '../stock-voucher/types/stock-voucher.types';
import { OpeningStockLookupService } from './opening-stock-lookup.service';
import type { OpeningStockItemLookup } from './types/opening-stock-lookup.types';
import { SaveOpeningStockVoucherDto } from './dto/save-opening-stock-voucher.dto';
import { GetOpeningStockVoucherQueryDto, OpeningStockItemLookupQueryDto, OpeningStockReportQueryDto, OpeningStockVoucherRefQueryDto } from './dto/list-opening-stock-voucher-query.dto';
import { CancelOpeningStockVoucherDto, PostOpeningStockVoucherDto } from './dto/post-opening-stock-voucher.dto';
import { ImportOpeningStockVoucherDto } from './dto/import-opening-stock-voucher.dto';
export declare const OPENING_STOCK_MENU_ID = 44;
type UploadedCsvFile = {
    buffer: Buffer;
    originalname?: string;
    size?: number;
};
export declare class OpeningStockVoucherController {
    private readonly stockVoucherService;
    private readonly lookupService;
    private readonly prisma;
    private readonly ctx;
    constructor(stockVoucherService: StockVoucherService, lookupService: OpeningStockLookupService, prisma: PrismaService, ctx: RequestContextService);
    private right;
    lookupItem(query: OpeningStockItemLookupQueryDto): Promise<StockVoucherSuccessResponse<OpeningStockItemLookup>>;
    save(dto: SaveOpeningStockVoucherDto): Promise<StockVoucherSuccessResponse<StockVoucherSaveResult>>;
    load(query: GetOpeningStockVoucherQueryDto): Promise<StockVoucherSuccessResponse<StockVoucherPayload>>;
    validate(query: OpeningStockVoucherRefQueryDto, req: {
        query?: unknown;
        headers?: Record<string, unknown>;
    }): Promise<StockVoucherSuccessResponse<StockVoucherLineProblem[]> & {
        dateRefusals: unknown[];
    }>;
    post(dto: PostOpeningStockVoucherDto): Promise<StockVoucherSuccessResponse<StockVoucherPostResult>>;
    cancel(dto: CancelOpeningStockVoucherDto): Promise<StockVoucherSuccessResponse<StockVoucherCancelResult>>;
    import(dto: ImportOpeningStockVoucherDto, file?: UploadedCsvFile): Promise<StockVoucherSuccessResponse<StockVoucherImportResult>>;
    reconcile(query: OpeningStockReportQueryDto): Promise<StockVoucherSuccessResponse<PagedResult<OpeningReconcileRow>>>;
    private readCsv;
}
export {};
