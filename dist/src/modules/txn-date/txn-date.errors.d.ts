import { type ModuleErrorDetail } from '../../common/utils/module-shared.utils';
import type { TxnDateRefusal } from './txn-date.types';
export declare const TXN_DATE_ERR: {
    readonly OUTSIDE_YEAR: "TXN_DATE_OUTSIDE_YEAR";
    readonly FUTURE: "TXN_DATE_FUTURE";
    readonly NO_RIGHT: "TXN_DATE_NO_RIGHT";
    readonly BEYOND_USER_DAYS: "TXN_DATE_BEYOND_USER_DAYS";
    readonly BOOKS_LOCKED: "TXN_DATE_BOOKS_LOCKED";
    readonly YEAR_NOT_SET_UP: "TXN_YEAR_NOT_SET_UP";
    readonly YEAR_CLOSED: "VCH_YEAR_CLOSED";
    readonly DAY_CLOSED: "SALES_DAY_CLOSED";
    readonly PARTY_DATE_AFTER_DOC: "TXN_PARTY_DATE_AFTER_DOC";
    readonly PARTY_DATE_FUTURE: "TXN_PARTY_DATE_FUTURE";
    readonly PLAN_DATE_BEFORE_DOC: "TXN_PLAN_DATE_BEFORE_DOC";
    readonly CLOCK_BEHIND: "TXN_CLOCK_BEHIND_LAST_ENTRY";
    readonly BEFORE_SOURCE: "TXN_DATE_BEFORE_SOURCE";
    readonly MOBILE_DATE_TOO_OLD: "TXN_MOBILE_DATE_TOO_OLD";
    readonly EINV_DATE_TOO_OLD: "SALES_EINV_DATE_TOO_OLD";
};
export declare const TXN_DATE_RULE: {
    readonly CHANGE: "CHANGE";
    readonly BOOKS_BEGIN: "BOOKS_BEGIN";
};
export interface TxnDateErrorDetail extends ModuleErrorDetail {
    params: Record<string, string>;
    rule?: string;
    source?: string;
}
export declare function throwTxnDate(refusals: readonly TxnDateRefusal[]): never;
export declare function throwYearNotSetUp(accYear: string): never;
