import { BugLogService } from './bug-log.service';
import { BugLogCloseDto, BugLogIdParamDto, BugLogListQueryDto } from './dto/bug-log.dto';
export declare class BugLogController {
    private readonly service;
    constructor(service: BugLogService);
    list(q: BugLogListQueryDto): Promise<{
        success: true;
        message: string;
        data: {
            items: Record<string, unknown>[];
            meta: {
                page: number;
                limit: number;
                total: number;
            };
            counts: import("./dto/bug-log.dto").BugLogCountsDto;
        };
    }>;
    export(q: BugLogListQueryDto): Promise<{
        success: true;
        message: string;
        data: {
            columns: import("./dto/bug-log.dto").BugLogExportColumnDto[];
            items: Record<string, unknown>[];
            totalRows: number;
            truncated: boolean;
            counts: import("./dto/bug-log.dto").BugLogCountsDto;
        };
    }>;
    lastRun(): Promise<{
        success: true;
        message: string;
        data: import("./dto/bug-log.dto").BugCheckLastRunDto;
    }>;
    run(p: BugLogIdParamDto): Promise<{
        success: true;
        message: string;
        data: import("./dto/bug-log.dto").BugCheckRunDto;
    }>;
    startRun(): Promise<{
        success: true;
        message: string;
        data: import("./dto/bug-log.dto").BugCheckRunDto;
    }>;
    get(p: BugLogIdParamDto): Promise<{
        success: true;
        message: string;
        data: import("./dto/bug-log.dto").BugLogRowDto;
    }>;
    close(p: BugLogIdParamDto, dto: BugLogCloseDto): Promise<{
        success: true;
        message: string;
        data: import("./dto/bug-log.dto").BugLogRowDto;
    }>;
}
