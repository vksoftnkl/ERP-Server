"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PURCHASE_PRICE_RESULTS = exports.PURCHASE_PRICE_MODES = exports.BELOW_COST_RULES = exports.PRICE_LINE_KINDS = exports.HQ_USER_TYPES = exports.CONFIRMABLE_VERDICTS = exports.PRICE_VERDICTS = exports.BELOW_COST_ACTIONS = exports.DEFAULT_BELOW_COST_POLICY = exports.BELOW_COST_POLICIES = exports.SKIP_MRP_SETTING_KEY = exports.BELOW_COST_PRICE_SETTING_KEY = exports.LEVEL_COLUMN_SUFFIX = exports.PRICE_LEVELS = exports.PRICE_SCOPES = exports.COST_BASES = exports.PRICE_SOURCES = void 0;
exports.isHqUserType = isHqUserType;
exports.PRICE_SOURCES = ['BUCKET', 'MASTER'];
exports.COST_BASES = ['MRP', 'ITEM', 'PRICE_ROW'];
exports.PRICE_SCOPES = ['BRANCH', 'CHAIN'];
exports.PRICE_LEVELS = [1, 2, 3, 4];
exports.LEVEL_COLUMN_SUFFIX = {
    1: 'a',
    2: 'b',
    3: 'c',
    4: 'd',
};
exports.BELOW_COST_PRICE_SETTING_KEY = 'inventory.below_cost_price';
exports.SKIP_MRP_SETTING_KEY = 'inventory.skip_mrp';
exports.BELOW_COST_POLICIES = ['restrict', 'warning', 'allow'];
exports.DEFAULT_BELOW_COST_POLICY = 'warning';
exports.BELOW_COST_ACTIONS = ['ABORT', 'CONFIRM', 'PROCEED'];
exports.PRICE_VERDICTS = ['ABOVE_MRP', 'BELOW_MIN', 'BELOW_COST'];
exports.CONFIRMABLE_VERDICTS = ['BELOW_COST'];
exports.HQ_USER_TYPES = ['HQ', 'ADMIN', 'SUPERADMIN'];
function isHqUserType(userType) {
    if (!userType) {
        return false;
    }
    const normalized = userType.trim().replace(/\s+/g, '').toUpperCase();
    return exports.HQ_USER_TYPES.some((allowed) => allowed.replace(/\s+/g, '').toUpperCase() === normalized);
}
exports.PRICE_LINE_KINDS = ['HEADLINE', 'MRP', 'SOLD_AT', 'NO_PRICE'];
exports.BELOW_COST_RULES = ['LINE_COST', 'STOCK_COST', 'BRANCHES'];
exports.PURCHASE_PRICE_MODES = ['NONE', 'COST_ONLY', 'UPDATE_PRICES', 'OPEN_CHANGE_SELLING'];
exports.PURCHASE_PRICE_RESULTS = [
    'UPDATED',
    'COST_ONLY',
    'LATER_BILL',
    'KEPT_NEWER',
    'NO_LINE',
    'TO_REVIEW',
    'NONE',
    'OFF',
];
//# sourceMappingURL=selling-price-bulk.types.js.map