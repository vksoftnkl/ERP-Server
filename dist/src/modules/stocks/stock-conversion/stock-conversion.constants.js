"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.APP_SETTING_EMPTY_BAG_ITEM_INVALID = exports.ScvErrorCode = exports.REPACK_IN_RULES = exports.REPACK_OUT_RULES = exports.QTY_DP = exports.MONEY_DP = exports.RATE_DP = exports.SCV_MODES = exports.SCV_LEDGER_ROLES = exports.EMPTY_BAG_SETTING_KEY = exports.SCV_REFNO_PREFIX = exports.SCV_AUDIT = exports.SCV_VOUCHER_TYPE_CODE = exports.SCV_SRC_MODULE = exports.SCV_STATUS_DOC_TYPE = exports.SCV_DOC_TYPE = exports.SCV_RIGHT_PREFIX = exports.STOCK_CONVERSION_MENU_ID = void 0;
const txn_status_log_helper_1 = require("../../../common/txn-status-log/txn-status-log.helper");
exports.STOCK_CONVERSION_MENU_ID = 43;
exports.SCV_RIGHT_PREFIX = 'SCV';
exports.SCV_DOC_TYPE = 'STOCK_CONVERSION';
exports.SCV_STATUS_DOC_TYPE = txn_status_log_helper_1.TxnStatusDocType.STOCK_CONVERSION;
exports.SCV_SRC_MODULE = 'STOCK';
exports.SCV_VOUCHER_TYPE_CODE = 'SCV';
exports.SCV_AUDIT = { screenName: 'Stock Conversion', tableName: 'stock_conversion' };
exports.SCV_REFNO_PREFIX = 'SCV';
exports.EMPTY_BAG_SETTING_KEY = 'inventory.empty_bag_item';
exports.SCV_LEDGER_ROLES = {
    INVENTORY: 'INVENTORY',
    PACKING_CHARGES: 'PACKING_CHARGES',
    PACKING_LOSS: 'PACKING_LOSS',
};
exports.SCV_MODES = ['MAKE', 'BREAK'];
exports.RATE_DP = 6;
exports.MONEY_DP = 2;
exports.QTY_DP = 6;
exports.REPACK_OUT_RULES = {
    voucherType: 'REPACK_OUT',
    typeCode: 'SCV',
    displayName: 'Stock Conversion',
    requiresToGodown: false,
    requiresFromGodown: true,
    isInward: false,
    ledgerTxnTypes: ['REPACK_OUT'],
    quantityMode: 'QTY',
    defaultRateSource: 'AVG_COST',
    allowsCount: false,
    allowsToBranch: false,
    allowsLot: true,
    postShape: 'SIMPLE',
    auditScreenName: exports.SCV_AUDIT.screenName,
    statusDocType: exports.SCV_STATUS_DOC_TYPE,
};
exports.REPACK_IN_RULES = {
    voucherType: 'REPACK_IN',
    typeCode: 'SCV',
    displayName: 'Stock Conversion',
    requiresToGodown: true,
    requiresFromGodown: false,
    isInward: true,
    ledgerTxnTypes: ['REPACK_IN'],
    quantityMode: 'QTY',
    defaultRateSource: 'MANUAL',
    allowsCount: false,
    allowsToBranch: false,
    allowsLot: true,
    postShape: 'SIMPLE',
    auditScreenName: exports.SCV_AUDIT.screenName,
    statusDocType: exports.SCV_STATUS_DOC_TYPE,
};
var ScvErrorCode;
(function (ScvErrorCode) {
    ScvErrorCode["NOT_FOUND"] = "SCV_NOT_FOUND";
    ScvErrorCode["NOT_DRAFT"] = "SCV_NOT_DRAFT";
    ScvErrorCode["MODE_LOCKED"] = "SCV_MODE_LOCKED";
    ScvErrorCode["NO_LINES"] = "SCV_NO_LINES";
    ScvErrorCode["ITEM_TWICE"] = "SCV_ITEM_TWICE";
    ScvErrorCode["ITEM_NO_RECIPE"] = "SCV_ITEM_NO_RECIPE";
    ScvErrorCode["ITEM_NO_STOCK"] = "SCV_ITEM_NO_STOCK";
    ScvErrorCode["ITEM_IS_INPUT"] = "SCV_ITEM_IS_INPUT";
    ScvErrorCode["CHOICE_NOT_LISTED"] = "SCV_CHOICE_NOT_LISTED";
    ScvErrorCode["RECIPE_BROKEN"] = "SCV_RECIPE_BROKEN";
    ScvErrorCode["INPUT_NO_STOCK"] = "SCV_INPUT_NO_STOCK";
    ScvErrorCode["INPUT_SHORT"] = "SCV_INPUT_SHORT";
    ScvErrorCode["ACTUAL_BELOW_NEEDED"] = "SCV_ACTUAL_BELOW_NEEDED";
    ScvErrorCode["LOSS_ABOVE_ALLOWED"] = "SCV_LOSS_ABOVE_ALLOWED";
    ScvErrorCode["EXPIRY_AFTER_INPUT"] = "SCV_EXPIRY_AFTER_INPUT";
    ScvErrorCode["EXPIRY_BEFORE_PACKED"] = "SCV_EXPIRY_BEFORE_PACKED";
    ScvErrorCode["SCRAP_NOT_SCRAP_ITEM"] = "SCV_SCRAP_NOT_SCRAP_ITEM";
    ScvErrorCode["SCRAP_FROM_INVALID"] = "SCV_SCRAP_FROM_INVALID";
    ScvErrorCode["PRICE_ABOVE_MRP"] = "SCV_PRICE_ABOVE_MRP";
    ScvErrorCode["PRICE_BELOW_COST"] = "SCV_PRICE_BELOW_COST";
    ScvErrorCode["GODOWN_NOT_IN_BRANCH"] = "SCV_GODOWN_NOT_IN_BRANCH";
    ScvErrorCode["DATE_OUTSIDE_YEAR"] = "SCV_DATE_OUTSIDE_YEAR";
    ScvErrorCode["BREAK_LOT_REQUIRED"] = "SCV_BREAK_LOT_REQUIRED";
    ScvErrorCode["BREAK_NOT_MADE_HERE"] = "SCV_BREAK_NOT_MADE_HERE";
    ScvErrorCode["BREAK_ABOVE_STOCK"] = "SCV_BREAK_ABOVE_STOCK";
    ScvErrorCode["BREAK_BACK_ABOVE"] = "SCV_BREAK_BACK_ABOVE";
    ScvErrorCode["CANCEL_REASON_REQUIRED"] = "SCV_CANCEL_REASON_REQUIRED";
    ScvErrorCode["CANCEL_OUTPUT_USED"] = "SCV_CANCEL_OUTPUT_USED";
    ScvErrorCode["NUMBER_TAKEN"] = "SCV_NUMBER_TAKEN";
    ScvErrorCode["INPUT_ONLY_EXPIRED"] = "SCV_INPUT_ONLY_EXPIRED";
    ScvErrorCode["ITEM_INACTIVE"] = "SCV_ITEM_INACTIVE";
    ScvErrorCode["SCRAP_ABOVE_INPUT"] = "SCV_SCRAP_ABOVE_INPUT";
    ScvErrorCode["COMPANY_MISMATCH"] = "SCV_COMPANY_MISMATCH";
    ScvErrorCode["COUNT_REQUIRED"] = "SCV_COUNT_REQUIRED";
    ScvErrorCode["COUNT_KG_REQUIRED"] = "SCV_COUNT_KG_REQUIRED";
    ScvErrorCode["COUNT_KG_OUTSIDE"] = "SCV_COUNT_KG_OUTSIDE";
    ScvErrorCode["CLEANED_BY_REQUIRED"] = "SCV_CLEANED_BY_REQUIRED";
    ScvErrorCode["INPUT_NOT_COUNTED"] = "SCV_INPUT_NOT_COUNTED";
})(ScvErrorCode || (exports.ScvErrorCode = ScvErrorCode = {}));
exports.APP_SETTING_EMPTY_BAG_ITEM_INVALID = 'APP_SETTING_EMPTY_BAG_ITEM_INVALID';
//# sourceMappingURL=stock-conversion.constants.js.map