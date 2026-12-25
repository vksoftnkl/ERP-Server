import type { StockVoucherTypeRules } from '../stock-voucher/types/stock-voucher.types';
import { TxnStatusDocType } from "../../../common/txn-status-log/txn-status-log.helper";
export declare const STOCK_CONVERSION_MENU_ID = 43;
export declare const SCV_RIGHT_PREFIX = "SCV";
export declare const SCV_DOC_TYPE = "STOCK_CONVERSION";
export declare const SCV_STATUS_DOC_TYPE = TxnStatusDocType.STOCK_CONVERSION;
export declare const SCV_SRC_MODULE = "STOCK";
export declare const SCV_VOUCHER_TYPE_CODE = "SCV";
export declare const SCV_AUDIT: {
    readonly screenName: "Stock Conversion";
    readonly tableName: "stock_conversion";
};
export declare const SCV_REFNO_PREFIX = "SCV";
export declare const EMPTY_BAG_SETTING_KEY = "inventory.empty_bag_item";
export declare const SCV_LEDGER_ROLES: {
    readonly INVENTORY: "INVENTORY";
    readonly PACKING_CHARGES: "PACKING_CHARGES";
    readonly PACKING_LOSS: "PACKING_LOSS";
};
export declare const SCV_MODES: readonly ["MAKE", "BREAK"];
export type ScvMode = (typeof SCV_MODES)[number];
export type ScvStatus = 'DRAFT' | 'POSTED' | 'CANCELLED';
export type ScvTitle = 'REPACK' | 'MAKE' | 'BREAK';
export declare const RATE_DP = 6;
export declare const MONEY_DP = 2;
export declare const QTY_DP = 6;
export declare const REPACK_OUT_RULES: StockVoucherTypeRules;
export declare const REPACK_IN_RULES: StockVoucherTypeRules;
export declare enum ScvErrorCode {
    NOT_FOUND = "SCV_NOT_FOUND",
    NOT_DRAFT = "SCV_NOT_DRAFT",
    MODE_LOCKED = "SCV_MODE_LOCKED",
    NO_LINES = "SCV_NO_LINES",
    ITEM_TWICE = "SCV_ITEM_TWICE",
    ITEM_NO_RECIPE = "SCV_ITEM_NO_RECIPE",
    ITEM_NO_STOCK = "SCV_ITEM_NO_STOCK",
    ITEM_IS_INPUT = "SCV_ITEM_IS_INPUT",
    CHOICE_NOT_LISTED = "SCV_CHOICE_NOT_LISTED",
    RECIPE_BROKEN = "SCV_RECIPE_BROKEN",
    INPUT_NO_STOCK = "SCV_INPUT_NO_STOCK",
    INPUT_SHORT = "SCV_INPUT_SHORT",
    ACTUAL_BELOW_NEEDED = "SCV_ACTUAL_BELOW_NEEDED",
    LOSS_ABOVE_ALLOWED = "SCV_LOSS_ABOVE_ALLOWED",
    EXPIRY_AFTER_INPUT = "SCV_EXPIRY_AFTER_INPUT",
    EXPIRY_BEFORE_PACKED = "SCV_EXPIRY_BEFORE_PACKED",
    SCRAP_NOT_SCRAP_ITEM = "SCV_SCRAP_NOT_SCRAP_ITEM",
    SCRAP_FROM_INVALID = "SCV_SCRAP_FROM_INVALID",
    PRICE_ABOVE_MRP = "SCV_PRICE_ABOVE_MRP",
    PRICE_BELOW_COST = "SCV_PRICE_BELOW_COST",
    GODOWN_NOT_IN_BRANCH = "SCV_GODOWN_NOT_IN_BRANCH",
    DATE_OUTSIDE_YEAR = "SCV_DATE_OUTSIDE_YEAR",
    BREAK_LOT_REQUIRED = "SCV_BREAK_LOT_REQUIRED",
    BREAK_NOT_MADE_HERE = "SCV_BREAK_NOT_MADE_HERE",
    BREAK_ABOVE_STOCK = "SCV_BREAK_ABOVE_STOCK",
    BREAK_BACK_ABOVE = "SCV_BREAK_BACK_ABOVE",
    CANCEL_REASON_REQUIRED = "SCV_CANCEL_REASON_REQUIRED",
    CANCEL_OUTPUT_USED = "SCV_CANCEL_OUTPUT_USED",
    NUMBER_TAKEN = "SCV_NUMBER_TAKEN",
    INPUT_ONLY_EXPIRED = "SCV_INPUT_ONLY_EXPIRED",
    ITEM_INACTIVE = "SCV_ITEM_INACTIVE",
    SCRAP_ABOVE_INPUT = "SCV_SCRAP_ABOVE_INPUT",
    COMPANY_MISMATCH = "SCV_COMPANY_MISMATCH",
    COUNT_REQUIRED = "SCV_COUNT_REQUIRED",
    COUNT_KG_REQUIRED = "SCV_COUNT_KG_REQUIRED",
    COUNT_KG_OUTSIDE = "SCV_COUNT_KG_OUTSIDE",
    CLEANED_BY_REQUIRED = "SCV_CLEANED_BY_REQUIRED",
    INPUT_NOT_COUNTED = "SCV_INPUT_NOT_COUNTED"
}
export declare const APP_SETTING_EMPTY_BAG_ITEM_INVALID = "APP_SETTING_EMPTY_BAG_ITEM_INVALID";
