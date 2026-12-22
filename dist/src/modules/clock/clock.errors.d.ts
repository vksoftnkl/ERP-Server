import { type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import { AuthErrorCode } from '../auth/types/auth-error-codes';
export declare const CLOCK_ERR: {
    readonly SKEW: AuthErrorCode.CLOCK_SKEW;
    readonly BEHIND_LAST_ENTRY: "TXN_CLOCK_BEHIND_LAST_ENTRY";
    readonly RESET_NOT_SUPER_ADMIN: "CLOCK_RESET_NOT_SUPER_ADMIN";
    readonly RESET_REASON_REQUIRED: "CLOCK_RESET_REASON_REQUIRED";
};
export interface ClockErrorDetail extends ModuleErrorDetail {
    source?: string;
    params?: Record<string, string>;
}
export declare function clockForbidden(message: string, detail: ClockErrorDetail): never;
export declare function clockUnprocessable(message: string, detail: ClockErrorDetail): never;
