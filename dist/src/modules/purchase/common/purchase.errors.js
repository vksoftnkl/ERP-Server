"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PUR = void 0;
exports.purRefuse = purRefuse;
exports.purRefuseWith = purRefuseWith;
exports.purRefuseMany = purRefuseMany;
exports.purNotFound = purNotFound;
exports.purConflict = purConflict;
exports.purConflictMany = purConflictMany;
const common_1 = require("@nestjs/common");
exports.PUR = {
    NOT_FOUND: 'PUR_NOT_FOUND',
    SUPPLIER_NOT_FOUND: 'PUR_SUPPLIER_NOT_FOUND',
    ITEM_NOT_FOUND: 'PUR_ITEM_NOT_FOUND',
    UNIT_NOT_FOUND: 'PUR_UNIT_NOT_FOUND',
    CHARGE_NOT_FOUND: 'PUR_CHARGE_NOT_FOUND',
    NO_LINES: 'PUR_NO_LINES',
    QTY_INVALID: 'PUR_QTY_INVALID',
    ALLOC_SUM_MISMATCH: 'PUR_ALLOC_SUM_MISMATCH',
    DUPLICATE_SUPPLIER_INVOICE: 'PUR_DUPLICATE_SUPPLIER_INVOICE',
    INVOICE_AMOUNT_MISMATCH: 'PUR_INVOICE_AMOUNT_MISMATCH',
    NOT_DRAFT: 'PUR_NOT_DRAFT',
    NOT_POSTED: 'PUR_NOT_POSTED',
    EDIT_LOCKED_PAID: 'PUR_EDIT_LOCKED_PAID',
    OFFBILL_NO_PAYEE: 'PUR_OFFBILL_NO_PAYEE',
    OFFBILL_GTA_REFUSED: 'PUR_OFFBILL_GTA_REFUSED',
    MODE_NOT_SUPPORTED: 'PUR_MODE_NOT_SUPPORTED',
    VOUCHER_TYPE_MISSING: 'PUR_VOUCHER_TYPE_MISSING',
    STOCK_QTY_MISMATCH: 'PUR_STOCK_QTY_MISMATCH',
    SERIAL_COUNT: 'PUR_SERIAL_COUNT',
    GRN_MISMATCH: 'PUR_GRN_MISMATCH',
    GRN_LINE_BILLED: 'PUR_GRN_LINE_BILLED',
    GRN_NOT_BUILT: 'PUR_GRN_NOT_BUILT',
    GRN_OFFBILL_REFUSED: 'PUR_GRN_OFFBILL_REFUSED',
    PO_LINE_NO_QTY: 'PUR_PO_LINE_NO_QTY',
    PO_DISC_OVER_100: 'PUR_PO_DISC_OVER_100',
    PO_EXPECTED_BEFORE_DATE: 'PUR_PO_EXPECTED_BEFORE_DATE',
    PO_CREDIT_DAYS_MAX: 'PUR_PO_CREDIT_DAYS_MAX',
    SUPPLIER_OTHER_COMPANY: 'PUR_SUPPLIER_OTHER_COMPANY',
    GRN_CHALLAN_DUPLICATE: 'PUR_GRN_CHALLAN_DUPLICATE',
    RATE_ABOVE_MRP: 'PUR_RATE_ABOVE_MRP',
    GRN_DELETE_NOT_DRAFT: 'PUR_GRN_DELETE_NOT_DRAFT',
    AREA_NOT_FOUND: 'PUR_AREA_NOT_FOUND',
    RECEIVED_BY_NOT_FOUND: 'PUR_RECEIVED_BY_NOT_FOUND',
    BILL_NO_VALUE: 'PUR_BILL_NO_VALUE',
    UNKNOWN_SUPPLIER_NOT_HERE: 'PUR_UNKNOWN_SUPPLIER_NOT_HERE',
    UNKNOWN_SUPPLIER_TRACKED: 'PUR_UNKNOWN_SUPPLIER_TRACKED',
    RETURN_UNKNOWN_SUPPLIER: 'PUR_RETURN_UNKNOWN_SUPPLIER',
    GRNI_LEDGER_MISSING: 'PUR_GRNI_LEDGER_MISSING',
    GRNI_BOOKS_TODAY_ONLY: 'PUR_GRNI_BOOKS_TODAY_ONLY',
    GRN_REAL_SUPPLIER_REQUIRED: 'PUR_GRN_REAL_SUPPLIER_REQUIRED',
    GRN_UNKNOWN_SUPPLIER_ASK: 'PUR_GRN_UNKNOWN_SUPPLIER_ASK',
    UNKNOWN_SUPPLIER_NOT_SET: 'PUR_UNKNOWN_SUPPLIER_NOT_SET',
    GRN_RATE_REQUIRED: 'PUR_GRN_RATE_REQUIRED',
    GRN_NO_VALUE: 'PUR_GRN_NO_VALUE',
    GRN_LIVE_BIRDS: 'PUR_GRN_LIVE_BIRDS',
    NUMBER_TAKEN: 'SEQUENCE_NUMBER_TAKEN',
    DOC_OTHER_BRANCH: 'PUR_DOC_OTHER_BRANCH',
    PRICE_ROW_BAD: 'PUR_PRICE_ROW_BAD',
    GST_BILL_LOCKED: 'PUR_GST_BILL_LOCKED',
};
function body(message, errors) {
    return { success: false, message, errors };
}
function purRefuse(message, code, field = 'request', status = common_1.HttpStatus.UNPROCESSABLE_ENTITY) {
    throw new common_1.HttpException(body(message, [{ field, code, message }]), status);
}
function purRefuseWith(message, code, field, params, status = common_1.HttpStatus.UNPROCESSABLE_ENTITY) {
    throw new common_1.HttpException(body(message, [{ field, code, message, params }]), status);
}
function purRefuseMany(message, errors, status = common_1.HttpStatus.UNPROCESSABLE_ENTITY) {
    throw new common_1.HttpException(body(message, errors), status);
}
function purNotFound(message, code = exports.PUR.NOT_FOUND, field = 'id') {
    throw new common_1.HttpException(body(message, [{ field, code, message }]), common_1.HttpStatus.NOT_FOUND);
}
function purConflict(message, code, field = 'request') {
    throw new common_1.HttpException(body(message, [{ field, code, message }]), common_1.HttpStatus.CONFLICT);
}
function purConflictMany(message, errors) {
    throw new common_1.HttpException(body(message, errors), common_1.HttpStatus.CONFLICT);
}
//# sourceMappingURL=purchase.errors.js.map