import { RequestContextService } from "../../../common/request-context/request-context.service";
import { PrismaService } from "../../../database/prisma/prisma.service";
import { StockCleaningQueryDto } from './dto/save-stock-conversion.dto';
import { StockCleaningService, type CleaningDay, type CleaningSetup } from './stock-cleaning.service';
export declare class StockCleaningController {
    private readonly service;
    private readonly prisma;
    private readonly requestContext;
    constructor(service: StockCleaningService, prisma: PrismaService, requestContext: RequestContextService);
    setup(q: StockCleaningQueryDto): Promise<{
        success: true;
        message: string;
        data: CleaningSetup;
    }>;
    day(q: StockCleaningQueryDto): Promise<{
        success: true;
        message: string;
        data: CleaningDay;
    }>;
    private requireView;
}
