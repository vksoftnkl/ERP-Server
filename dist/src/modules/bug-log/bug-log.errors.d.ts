import { type ModuleErrorDetail } from "../../common/utils/module-shared.utils";
export declare const BUG_ERR: {
    readonly RUN_BUSY: "BUG_RUN_BUSY";
    readonly CLOSE_NOT_ERROR: "BUG_CLOSE_NOT_ERROR";
    readonly NOT_FOUND: "BUG_NOT_FOUND";
    readonly LIVE_READ_ONLY: "BUG_LIVE_READ_ONLY";
};
export interface BugErrorDetail extends ModuleErrorDetail {
    params?: Record<string, string>;
    role?: string;
}
export declare function throwBugRunBusy(runId: string, startedOn: Date): never;
export declare function throwBugNotFound(field: string, what: string): never;
export declare function throwBugCloseNotError(id: string, kind: string): never;
export declare function throwBugLiveReadOnly(action: string, role?: 'LIVE' | 'NONE'): never;
