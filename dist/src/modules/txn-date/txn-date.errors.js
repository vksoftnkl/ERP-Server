"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.TXN_DATE_RULE = exports.TXN_DATE_ERR = void 0;
exports.throwTxnDate = throwTxnDate;
exports.throwYearNotSetUp = throwYearNotSetUp;
const common_1 = require("@nestjs/common");
const module_shared_utils_1 = require("../../common/utils/module-shared.utils");
exports.TXN_DATE_ERR = {
    OUTSIDE_YEAR: 'TXN_DATE_OUTSIDE_YEAR',
    FUTURE: 'TXN_DATE_FUTURE',
    NO_RIGHT: 'TXN_DATE_NO_RIGHT',
    BEYOND_USER_DAYS: 'TXN_DATE_BEYOND_USER_DAYS',
    BOOKS_LOCKED: 'TXN_DATE_BOOKS_LOCKED',
    YEAR_NOT_SET_UP: 'TXN_YEAR_NOT_SET_UP',
    YEAR_CLOSED: 'VCH_YEAR_CLOSED',
    DAY_CLOSED: 'SALES_DAY_CLOSED',
    PARTY_DATE_AFTER_DOC: 'TXN_PARTY_DATE_AFTER_DOC',
    PARTY_DATE_FUTURE: 'TXN_PARTY_DATE_FUTURE',
    PLAN_DATE_BEFORE_DOC: 'TXN_PLAN_DATE_BEFORE_DOC',
    CLOCK_BEHIND: 'TXN_CLOCK_BEHIND_LAST_ENTRY',
    BEFORE_SOURCE: 'TXN_DATE_BEFORE_SOURCE',
    MOBILE_DATE_TOO_OLD: 'TXN_MOBILE_DATE_TOO_OLD',
    EINV_DATE_TOO_OLD: 'SALES_EINV_DATE_TOO_OLD',
};
exports.TXN_DATE_RULE = {
    CHANGE: 'CHANGE',
    BOOKS_BEGIN: 'BOOKS_BEGIN',
};
function throwTxnDate(refusals) {
    const errors = refusals.map((r) => ({
        field: r.field,
        code: r.code,
        message: r.message,
        params: r.params,
        ...(r.rule ? { rule: r.rule } : {}),
        ...(r.source ? { source: r.source } : {}),
    }));
    throw new common_1.UnprocessableEntityException((0, module_shared_utils_1.buildErrorResponse)(errors[0]?.message ?? 'The date cannot be used', errors));
}
function throwYearNotSetUp(accYear) {
    return throwTxnDate([
        {
            code: exports.TXN_DATE_ERR.YEAR_NOT_SET_UP,
            field: 'accYear',
            message: `${accYear} is not started for this company`,
            params: { accYear },
        },
    ]);
}
//# sourceMappingURL=txn-date.errors.js.map