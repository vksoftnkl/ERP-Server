import { RequestContextService } from '../../../common/request-context/request-context.service';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { ClockService } from '../../clock/clock.service';
export declare const START_NEW_YEAR_MENU_ID = 312;
export interface StartedYear {
    fyId: string;
    fyYearName: string;
    fyBeginDate: string;
    fyEndDate: string;
    fyStatus: string;
    previousYear: string;
}
export declare class FiscalYearsService {
    private readonly prisma;
    private readonly requestContext;
    private readonly clock;
    private readonly logger;
    constructor(prisma: PrismaService, requestContext: RequestContextService, clock: ClockService);
    startNext(companyId: string): Promise<StartedYear>;
    private ensurePartitions;
    private assertCompanyAllowed;
}
