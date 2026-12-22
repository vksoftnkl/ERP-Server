"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AI_VIEWS = exports.AI_CATALOGUE_VERSION = void 0;
exports.aiViewByName = aiViewByName;
exports.isAiViewName = isAiViewName;
const money_by_mode_view_1 = require("./money-by-mode.view");
const party_view_1 = require("./party.view");
const pending_bill_view_1 = require("./pending-bill.view");
const purchase_line_view_1 = require("./purchase-line.view");
const receipt_payment_view_1 = require("./receipt-payment.view");
const sales_bill_view_1 = require("./sales-bill.view");
const sales_line_view_1 = require("./sales-line.view");
const stock_now_view_1 = require("./stock-now.view");
exports.AI_CATALOGUE_VERSION = 'ai-cat-2';
exports.AI_VIEWS = Object.freeze([
    sales_bill_view_1.SALES_BILL_VIEW,
    sales_line_view_1.SALES_LINE_VIEW,
    purchase_line_view_1.PURCHASE_LINE_VIEW,
    stock_now_view_1.STOCK_NOW_VIEW,
    pending_bill_view_1.PENDING_BILL_VIEW,
    receipt_payment_view_1.RECEIPT_PAYMENT_VIEW,
    money_by_mode_view_1.MONEY_BY_MODE_VIEW,
    party_view_1.PARTY_VIEW,
]);
const BY_NAME = new Map(exports.AI_VIEWS.map((v) => [v.name, v]));
function aiViewByName(name) {
    return BY_NAME.get(name.toLowerCase());
}
function isAiViewName(name) {
    return BY_NAME.has(name.toLowerCase());
}
//# sourceMappingURL=catalogue.js.map