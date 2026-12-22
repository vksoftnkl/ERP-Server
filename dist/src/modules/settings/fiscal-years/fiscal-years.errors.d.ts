import { type ModuleErrorDetail } from '../../../common/utils/module-shared.utils';
export declare const FY_ERR: {
    readonly RIGHT: "FY_START_RIGHT";
    readonly TOO_EARLY: "FY_START_TOO_EARLY";
    readonly NEXT_EXISTS: "FY_NEXT_EXISTS";
    readonly ON_LIVE: "FY_START_ON_LIVE";
};
export interface FiscalYearErrorDetail extends ModuleErrorDetail {
    params?: Record<string, string>;
}
export declare function fyForbidden(message: string, detail: FiscalYearErrorDetail): never;
export declare function fyUnprocessable(message: string, detail: FiscalYearErrorDetail): never;
export declare function fyConflict(message: string, detail: FiscalYearErrorDetail): never;
