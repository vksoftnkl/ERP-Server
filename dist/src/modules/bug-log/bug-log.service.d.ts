import { ConfigService } from '@nestjs/config';
import { ConfiguredGridSqlService } from "../../common/configured-grid-sql/configured-grid-sql.service";
import { RequestContextService } from "../../common/request-context/request-context.service";
import { PgService } from "../../database/pg/pg.service";
import { PrismaService } from "../../database/prisma/prisma.service";
import { BugCheckRunner } from './bug-check.runner';
import { BugCheckScheduler } from './bug-check.scheduler';
import type { BugCheckLastRunDto, BugCheckRunDto, BugLogCloseDto, BugLogCountsDto, BugLogExportColumnDto, BugLogListQueryDto, BugLogRowDto } from './dto/bug-log.dto';
interface BugLogDbRow {
    bl_id: string;
    bl_source: string;
    bl_company_id: string | null;
    bl_branch_id: string | null;
    bl_kind: string;
    bl_severity: string;
    bl_code: string;
    bl_message: string;
    bl_menu_id: number | null;
    bl_route: string | null;
    bl_doc_type: string | null;
    bl_doc_id: string | null;
    bl_doc_acc_year: string | null;
    bl_doc_no: string | null;
    bl_user_id: string | null;
    bl_device_id: string | null;
    bl_app_version: string | null;
    bl_details: unknown;
    bl_first_seen_on: Date;
    bl_last_seen_on: Date;
    bl_times_seen: number;
    bl_closed_on: Date | null;
    bl_closed_by: string | null;
    bl_close_note: string | null;
    branch_name: string | null;
    user_name: string | null;
    closed_by_name: string | null;
}
interface BugRunDbRow {
    bcr_id: string;
    bcr_trigger: string;
    bcr_user_id: string | null;
    user_name: string | null;
    bcr_since: Date | null;
    bcr_started_on: Date;
    bcr_ended_on: Date | null;
    bcr_status: string;
    bcr_rules_total: number;
    bcr_rules_done: number;
    bcr_rules_broken: number;
    bcr_hits_new: number;
    bcr_hits_closed: number;
    bcr_error: string | null;
}
export declare class BugLogService {
    private readonly prisma;
    private readonly pg;
    private readonly grids;
    private readonly requestContext;
    private readonly runner;
    private readonly scheduler;
    private readonly config;
    constructor(prisma: PrismaService, pg: PgService, grids: ConfiguredGridSqlService, requestContext: RequestContextService, runner: BugCheckRunner, scheduler: BugCheckScheduler, config: ConfigService);
    list(q: BugLogListQueryDto): Promise<{
        items: Record<string, unknown>[];
        meta: {
            page: number;
            limit: number;
            total: number;
        };
        counts: BugLogCountsDto;
    }>;
    export(q: BugLogListQueryDto): Promise<{
        columns: BugLogExportColumnDto[];
        items: Record<string, unknown>[];
        totalRows: number;
        truncated: boolean;
        counts: BugLogCountsDto;
    }>;
    private boundGrid;
    private counts;
    get(id: string): Promise<BugLogRowDto>;
    close(id: string, dto: BugLogCloseDto): Promise<BugLogRowDto>;
    private loadVisibleRow;
    startRun(): Promise<BugCheckRunDto>;
    lastRun(): Promise<BugCheckLastRunDto>;
    getRun(id: string, checkRight?: boolean): Promise<BugCheckRunDto>;
    private answeredRun;
    private assertCaptureOn;
    private runRows;
    private assertRight;
    private workCompanyOrRefuse;
    private assertScope;
}
export declare function grid235Params(q: BugLogListQueryDto): Record<string, string>;
export declare function toRowDto(row: BugLogDbRow): BugLogRowDto;
export declare function toRunDto(row: BugRunDbRow): BugCheckRunDto;
export {};
