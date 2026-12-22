import { type BugKind, type BugStatus } from '../bug-log.constants';
export declare class BugLogListQueryDto {
    companyId: string;
    branchId?: string;
    fromDate?: string;
    toDate?: string;
    kind?: BugKind;
    status?: BugStatus;
    search?: string;
    page?: number;
    limit?: number;
}
export declare class BugLogIdParamDto {
    id: string;
}
export declare class BugLogCloseDto {
    note?: string;
}
export declare class BugLogCountsDto {
    rows: number;
    open: number;
    fixed: number;
    errors: number;
    checks: number;
    broken: number;
}
export declare class BugLogListMetaDto {
    page: number;
    limit: number;
    total: number;
}
export declare class BugLogListDataDto {
    items: Record<string, unknown>[];
    meta: BugLogListMetaDto;
    counts: BugLogCountsDto;
}
export declare class BugLogListSuccessDto {
    success: true;
    message: string;
    data: BugLogListDataDto;
}
export declare class BugLogExportColumnDto {
    field: string;
    header: string;
    width: number;
    align: string;
    dataType: string;
}
export declare class BugLogExportDataDto {
    columns: BugLogExportColumnDto[];
    items: Record<string, unknown>[];
    totalRows: number;
    truncated: boolean;
    counts: BugLogCountsDto;
}
export declare class BugLogExportSuccessDto {
    success: true;
    message: string;
    data: BugLogExportDataDto;
}
export declare class BugLogRowDto {
    blId: string;
    kind: string;
    severity: string;
    code: string;
    message: string;
    status: string;
    menuId: number | null;
    route: string | null;
    docType: string | null;
    docId: string | null;
    docAccYear: string | null;
    docNo: string | null;
    companyId: string | null;
    branchId: string | null;
    branchName: string | null;
    userId: string | null;
    userName: string | null;
    deviceId: string | null;
    appVersion: string | null;
    source: string;
    details: unknown;
    timesSeen: number;
    firstSeenOn: string;
    firstSeenOnText: string;
    lastSeenOn: string;
    lastSeenOnText: string;
    closedOn: string | null;
    closedOnText: string | null;
    closedBy: string | null;
    closedByName: string | null;
    closeNote: string | null;
}
export declare class BugLogRowSuccessDto {
    success: true;
    message: string;
    data: BugLogRowDto;
}
export declare class BugCheckRunDto {
    runId: string;
    trigger: string;
    status: string;
    userId: string | null;
    userName: string | null;
    since: string | null;
    startedOn: string;
    startedOnText: string;
    endedOn: string | null;
    endedOnText: string | null;
    durationMs: number | null;
    rulesTotal: number;
    rulesDone: number;
    rulesBroken: number;
    hitsNew: number;
    hitsClosed: number;
    error: string | null;
}
export declare class BugCheckRunSuccessDto {
    success: true;
    message: string;
    data: BugCheckRunDto;
}
export declare class BugCheckLastRunDto {
    run: BugCheckRunDto | null;
    running: boolean;
    scheduled: boolean;
    nextRunOn: string | null;
    nextRunOnText: string | null;
    serverRole: string;
    captureOn: boolean;
}
export declare class BugCheckLastRunSuccessDto {
    success: true;
    message: string;
    data: BugCheckLastRunDto;
}
