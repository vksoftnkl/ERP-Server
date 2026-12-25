import { RequestContextService } from '../../common/request-context/request-context.service';
import { PrismaService } from '../../database/prisma/prisma.service';
import { StockCleaningService, type CleaningDay, type CleaningSetup } from '../../modules/stocks/stock-conversion/stock-cleaning.service';
import { StockConversionService } from '../../modules/stocks/stock-conversion/stock-conversion.service';
import type { MobileCleaningSaveDto } from './dto/mobile-cleaning.dto';
interface Named {
    id: string;
    name: string;
}
export interface MobileCleaningPickBranch {
    branch: null;
    branches: Named[];
}
export interface MobileCleaningOpen {
    company: Named;
    branch: Named;
    branches: Named[];
    today: string;
    accYear: string;
    canSave: boolean;
    setup: CleaningSetup;
    day: CleaningDay;
}
export interface MobileCleaningSaved {
    clientUuid: string;
    refno: string;
    status: string;
    birds: number | null;
    liveKg: number | null;
    cleanedKg: number;
    madePct: number | null;
}
export declare class MobileCleaningService {
    private readonly prisma;
    private readonly requestContext;
    private readonly cleaning;
    private readonly conversion;
    constructor(prisma: PrismaService, requestContext: RequestContextService, cleaning: StockCleaningService, conversion: StockConversionService);
    open(sent: {
        deviceUid: string;
        branchId?: string;
    }): Promise<MobileCleaningOpen | MobileCleaningPickBranch>;
    save(dto: MobileCleaningSaveDto): Promise<MobileCleaningSaved>;
    private requireBird;
    private requireRight;
}
export {};
