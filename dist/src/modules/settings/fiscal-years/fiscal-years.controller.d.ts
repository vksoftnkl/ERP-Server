import { StartNextYearDto } from './dto/start-next-year.dto';
import { FiscalYearsService, type StartedYear } from './fiscal-years.service';
export declare class FiscalYearsController {
    private readonly service;
    constructor(service: FiscalYearsService);
    startNext(dto: StartNextYearDto): Promise<{
        success: true;
        message: string;
        data: StartedYear;
    }>;
}
