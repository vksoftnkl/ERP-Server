import { SellingPriceBulkService } from './selling-price-bulk.service';
import { ListSellingPriceQueryDto } from './dto/list-selling-price-query.dto';
import { PriceBucketsQueryDto } from './dto/price-buckets-query.dto';
import { PriceScheduleQueryDto } from './dto/price-schedule-query.dto';
import { CancelPriceScheduleDto } from './dto/cancel-price-schedule.dto';
import { SaveSellingPriceBulkDto } from './dto/save-selling-price-bulk.dto';
import { BackToAllBranchesDto } from './dto/back-to-all-branches.dto';
import { PurchaseLinesQueryDto } from './dto/purchase-lines-query.dto';
import { PurchasePriceStepService } from './purchase-price-step.service';
import type { PurchaseViewResult, SellingPriceBackResult, SellingPriceLinePageMeta, SellingPriceGridLineRow, SellingPriceRow, SellingPriceSaveResult, SellingPriceScheduleCancelResult, SellingPriceScheduleRow } from './types/selling-price-bulk.types';
declare class PriceBucketsParamDto {
    itemId: string;
}
interface SellingPriceSuccessResponse<TData> {
    success: true;
    message: string;
    data: TData;
}
export declare class SellingPriceBulkController {
    private readonly sellingPriceBulkService;
    private readonly purchasePriceStep;
    constructor(sellingPriceBulkService: SellingPriceBulkService, purchasePriceStep: PurchasePriceStepService);
    listPrices(queryDto: ListSellingPriceQueryDto): Promise<SellingPriceSuccessResponse<{
        items: SellingPriceGridLineRow[];
        meta: SellingPriceLinePageMeta;
    }>>;
    purchaseLines(queryDto: PurchaseLinesQueryDto): Promise<SellingPriceSuccessResponse<PurchaseViewResult>>;
    listBuckets(params: PriceBucketsParamDto, queryDto: PriceBucketsQueryDto): Promise<SellingPriceSuccessResponse<SellingPriceRow[]>>;
    saveBulk(dto: SaveSellingPriceBulkDto): Promise<SellingPriceSuccessResponse<SellingPriceSaveResult>>;
    backToAllBranches(dto: BackToAllBranchesDto): Promise<SellingPriceSuccessResponse<SellingPriceBackResult>>;
    listSchedule(queryDto: PriceScheduleQueryDto): Promise<SellingPriceSuccessResponse<SellingPriceScheduleRow[]>>;
    cancelSchedule(dto: CancelPriceScheduleDto): Promise<SellingPriceSuccessResponse<SellingPriceScheduleCancelResult>>;
}
export {};
