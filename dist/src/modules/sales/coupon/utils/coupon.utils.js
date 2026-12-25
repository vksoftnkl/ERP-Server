"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.SCHEME_STATUS_OF = exports.MAX_RANGE = exports.LCB_GIVE_BY = exports.LCB_BELOW_COST = exports.LCB_PAID_BY = exports.LCB_MEASURE_ON = exports.LCB_STATUSES = void 0;
exports.couponStatusOf = couponStatusOf;
exports.schemeCodeOf = schemeCodeOf;
exports.randomTail = randomTail;
exports.couponCodeOf = couponCodeOf;
exports.workingDays = workingDays;
exports.collectCouponErrors = collectCouponErrors;
const node_crypto_1 = require("node:crypto");
const sales_doc_utils_1 = require("../../posting/sales-doc.utils");
const coupon_error_codes_1 = require("../types/coupon-error-codes");
exports.LCB_STATUSES = ['DRAFT', 'ACTIVE', 'STOPPED'];
exports.LCB_MEASURE_ON = ['BILL', 'ITEMS'];
exports.LCB_PAID_BY = ['ANY', 'CASH', 'CARD', 'UPI'];
exports.LCB_BELOW_COST = ['REFUSE', 'WARN', 'ALLOW'];
exports.LCB_GIVE_BY = ['HAND', 'BILL', 'BIRTHDAY', 'WEDDING', 'QUICK'];
exports.MAX_RANGE = 10000;
exports.SCHEME_STATUS_OF = {
    DRAFT: 'DRAFT',
    ACTIVE: 'APPROVED',
    STOPPED: 'SUSPENDED',
};
function couponStatusOf(prmStatus) {
    return Object.keys(exports.SCHEME_STATUS_OF).find((k) => exports.SCHEME_STATUS_OF[k] === prmStatus) ?? 'STOPPED';
}
function schemeCodeOf(lcbCode) {
    return `CPN-${lcbCode}`;
}
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
function randomTail(length = 4) {
    let out = '';
    for (let i = 0; i < length; i += 1)
        out += LETTERS[(0, node_crypto_1.randomInt)(LETTERS.length)];
    return out;
}
function couponCodeOf(prefix, serial) {
    return `${prefix ?? ''}${serial}-${randomTail()}`;
}
function workingDays(givenOn, c) {
    const start = (0, sales_doc_utils_1.addDays)(givenOn, c.startsAfter);
    const from = start > c.from ? start : c.from;
    const byDays = c.days > 0 ? (0, sales_doc_utils_1.addDays)(givenOn, c.days) : c.upto;
    const upto = byDays < c.upto ? byDays : c.upto;
    return from <= upto ? { from, upto } : null;
}
function collectCouponErrors(c) {
    const errors = [];
    const add = (field, message, code) => errors.push({ field, message, code });
    const oneOf = (field, value, list) => {
        if (!list.includes(value))
            add(field, `${field} must be one of ${list.join(', ')}`, coupon_error_codes_1.CouponErrorCode.VALUE_NOT_ALLOWED);
    };
    if (!/^[A-Z][A-Z0-9_]*$/.test(c.code))
        add('lcb_code', 'lcb_code: letters, digits and _, starting with a letter', coupon_error_codes_1.CouponErrorCode.CODE_SHAPE);
    oneOf('lcb_measure_on', c.measureOn, exports.LCB_MEASURE_ON);
    oneOf('lcb_paid_by', c.paidBy, exports.LCB_PAID_BY);
    oneOf('lcb_below_cost', c.belowCost, exports.LCB_BELOW_COST);
    oneOf('lcb_give_by', c.giveBy, exports.LCB_GIVE_BY);
    if (c.maxPercOfBill > 100)
        add('lcb_max_perc_of_bill', 'lcb_max_perc_of_bill is 0 to 100', coupon_error_codes_1.CouponErrorCode.VALUE_NOT_ALLOWED);
    if (!c.name)
        add('lcb_name', 'lcb_name is required', coupon_error_codes_1.CouponErrorCode.FIELD_REQUIRED);
    if (!c.from)
        add('lcb_valid_from', 'lcb_valid_from is required', coupon_error_codes_1.CouponErrorCode.FIELD_REQUIRED);
    if (!c.upto)
        add('lcb_valid_upto', 'lcb_valid_upto is required', coupon_error_codes_1.CouponErrorCode.FIELD_REQUIRED);
    if (c.from && c.upto && c.upto < c.from)
        add('lcb_valid_upto', 'lcb_valid_upto is before lcb_valid_from', coupon_error_codes_1.CouponErrorCode.END_BEFORE_START);
    if (c.from &&
        c.upto &&
        c.upto >= c.from &&
        !workingDays(c.from, { from: c.from, upto: c.upto, days: c.days, startsAfter: c.startsAfter }))
        add('lcb_starts_after_days', 'a coupon given on the first day has no day left', coupon_error_codes_1.CouponErrorCode.NO_DAY_LEFT);
    if (c.giveFrom && c.giveUpto && c.giveUpto < c.giveFrom)
        add('lcb_give_upto', 'lcb_give_upto is before lcb_give_from', coupon_error_codes_1.CouponErrorCode.END_BEFORE_START);
    if (c.giveBy !== 'HAND' && !c.needCust)
        add('lcb_give_need_cust', 'a customer is needed unless given by hand', coupon_error_codes_1.CouponErrorCode.CUSTOMER_NEEDED);
    if (c.giveBy === 'BILL' && c.billAbove <= 0 && c.every <= 0)
        add('lcb_give_every', 'given by the bill needs Bill above or One for every', coupon_error_codes_1.CouponErrorCode.GIVE_AMOUNT_REQUIRED);
    if (c.benefit === 'FIXED_PRICE' && c.measureOn !== 'ITEMS')
        add('lcb_measure_on', 'a fixed price needs chosen items', coupon_error_codes_1.CouponErrorCode.FIXED_PRICE_NEEDS_ITEMS);
    if (c.measureOn === 'ITEMS' && !c.chosenItems)
        add('prm_item_scope', 'chosen items need a list', coupon_error_codes_1.CouponErrorCode.ITEMS_NEEDED);
    if (c.rows.length === 0) {
        add('slabs', 'at least one What it gives row', coupon_error_codes_1.CouponErrorCode.FIELD_REQUIRED);
    }
    else {
        const rows = [...c.rows].sort((a, b) => a.min - b.min);
        for (let i = 1; i < rows.length; i += 1) {
            const before = rows[i - 1].max;
            if (before === null || before >= rows[i].min) {
                add('slabs', `two rows cover a bill of ${rows[i].min}`, coupon_error_codes_1.CouponErrorCode.ROWS_OVERLAP);
                break;
            }
        }
    }
    return errors;
}
//# sourceMappingURL=coupon.utils.js.map