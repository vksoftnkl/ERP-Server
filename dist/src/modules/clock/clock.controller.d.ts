import { RequestContextService } from '../../common/request-context/request-context.service';
import { ClockService, type ClockResetResult } from './clock.service';
import { ClockResetDto } from './dto/clock.dto';
export declare class ClockController {
    private readonly clock;
    private readonly requestContext;
    constructor(clock: ClockService, requestContext: RequestContextService);
    time(): {
        success: true;
        message: string;
        data: {
            serverTime: string;
            epochMs: number;
        };
    };
    reset(dto: ClockResetDto): Promise<{
        success: true;
        message: string;
        data: ClockResetResult;
    }>;
}
