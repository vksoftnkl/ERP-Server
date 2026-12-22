import { ConfiguredGridSqlService } from "../../../common/configured-grid-sql/configured-grid-sql.service";
import { PrismaService } from '../../../database/prisma/prisma.service';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import type { PriceListSendCustomersQueryDto, PriceListSentGetDto, PriceListSentQueryDto, PriceListSentRecordDto } from './dto/price-list-sent.dto';
import { type GridPage } from './price-list-grids';
import { PriceListService } from './price-list.service';
export declare class PriceListSentService {
    private readonly prisma;
    private readonly requestContext;
    private readonly grids;
    private readonly priceList;
    constructor(prisma: PrismaService, requestContext: RequestContextService, grids: ConfiguredGridSqlService, priceList: PriceListService);
    customers(q: PriceListSendCustomersQueryDto): Promise<GridPage>;
    list(q: PriceListSentQueryDto): Promise<GridPage>;
    get(q: PriceListSentGetDto): Promise<{
        sentId: string;
        customerId: string | null;
        asOn: string;
        choices: Record<string, unknown>;
    }>;
    record(dto: PriceListSentRecordDto): Promise<{
        sentId: string;
        sentOnText: string;
    }>;
    private assertView;
}
