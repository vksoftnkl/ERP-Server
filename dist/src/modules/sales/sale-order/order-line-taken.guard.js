"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.keepTakenOrderLines = keepTakenOrderLines;
const client_1 = require("@prisma/client");
const bill_api_types_1 = require("../bill/types/bill-api.types");
const sales_errors_1 = require("../posting/sales.errors");
const posting_types_1 = require("../posting/types/posting.types");
const order_challan_draws_1 = require("./order-challan-draws");
const order_line_match_1 = require("./order-line-match");
const order_line_source_1 = require("./order-line-source");
const sale_order_api_types_1 = require("./types/sale-order-api.types");
const ZERO = new client_1.Prisma.Decimal(0);
const qtyOf = (v) => new client_1.Prisma.Decimal(v ?? 0).toDecimalPlaces(3);
const sentQty = (v) => v === undefined || v === null || v === '' ? null : qtyOf(v);
async function keepTakenOrderLines(tx, order, items) {
    if (!items) {
        return;
    }
    refuseSameLineTwice(items);
    const all = await tx.saleOrderItem.findMany({
        where: { soiOrderId: order.soId, soiAccYear: order.soAccYear },
        orderBy: [{ soiLineNo: 'asc' }, { soiModifiedOn: 'asc' }],
    });
    const lines = all.filter((l) => !l.soiIsDeleted);
    const sentById = new Map(items.filter((i) => i.soiId).map((i) => [i.soiId, i]));
    const doubtful = lines.filter((l) => {
        const sent = sentById.get(l.soiId);
        return !sent || changesLine(sent, l) || lowers(sent, l);
    });
    if (doubtful.length === 0) {
        return;
    }
    const taken = await takenOf(tx, order, all, lines);
    const locked = lines.filter((l) => taken.get(l.soiId).greaterThan(0));
    const refused = (sent, line) => changesLine(sent, line) ||
        isBelow({ ...sent, soiNetQty: netToKeep(sent, line) }, line, taken.get(line.soiId));
    const waiting = new Set(locked.filter((l) => !sentById.has(l.soiId)));
    for (const first of waiting) {
        const group = lines.filter((l) => !sentById.has(l.soiId) && isSameLine(first, l));
        const rows = items
            .map((row, i) => ({ row, lineNo: row.soiLineNo ?? i + 1 }))
            .filter(({ row }) => !row.soiId && isSameLine(row, first));
        const pairs = (0, order_line_match_1.matchOrderLines)(group.map((line) => ({ line, taken: taken.get(line.soiId).greaterThan(0) })), rows, refused);
        for (const line of group) {
            const row = pairs.get(line.soiId);
            if (row && waiting.has(line)) {
                row.soiId = line.soiId;
                sentById.set(line.soiId, row);
            }
            waiting.delete(line);
        }
    }
    for (const line of locked) {
        const qty = taken.get(line.soiId);
        const sent = sentById.get(line.soiId);
        if (sent) {
            sent.soiNetQty = netToKeep(sent, line);
        }
        if (!sent || refused(sent, line)) {
            (0, sales_errors_1.throwSalesLocked)(`Line ${line.soiLineNo} has ${qty.toNumber()} delivered and cannot be removed, re-itemed or reduced below that`, posting_types_1.SALES_ERROR_CODES.ORDER_LINE_DELIVERED, `items.${line.soiLineNo}`);
        }
    }
}
function refuseSameLineTwice(items) {
    const seen = new Set();
    items.forEach(({ soiId }, i) => {
        if (soiId && seen.has(soiId)) {
            (0, sales_errors_1.throwSalesLocked)(`Two rows of this save name the same order line ${soiId}`, posting_types_1.SALES_ERROR_CODES.LINE_NO_DUPLICATE, `items.${i}.soiId`);
        }
        if (soiId) {
            seen.add(soiId);
        }
    });
}
function netToKeep(sent, line) {
    const more = sentQty(sent.soiNetQty)?.lt(qtyOf(line.soiNetQty));
    return more && isSentAsOrdered(sent, line) ? qtyOf(line.soiNetQty).toFixed(3) : sent.soiNetQty;
}
function changesLine(sent, line) {
    return ((sent.soiItemId !== undefined && sent.soiItemId !== line.soiItemId) ||
        (sent.soiItemUnitId !== undefined && sent.soiItemUnitId !== line.soiItemUnitId));
}
function lowers(sent, line) {
    const order = sentQty(sent.soiOrderQty);
    const net = sentQty(sent.soiNetQty);
    return !!order?.lt(qtyOf(line.soiOrderQty)) || !!net?.lt(qtyOf(line.soiNetQty));
}
function isBelow(sent, line, taken) {
    const order = sentQty(sent.soiOrderQty);
    const net = sentQty(sent.soiNetQty);
    const storedOrder = qtyOf(line.soiOrderQty);
    const storedNet = qtyOf(line.soiNetQty);
    if (net && net.lt(taken) && net.lt(storedNet)) {
        return true;
    }
    const sameTerms = storedNet.eq(storedOrder) || net === null;
    return !!order && sameTerms && order.lt(taken) && order.lt(storedOrder);
}
function isSameLine(sent, line) {
    return (sent.soiItemId === line.soiItemId &&
        sent.soiItemUnitId === line.soiItemUnitId &&
        (sent.soiIsFree ?? false) === (line.soiIsFree ?? false));
}
function isSentAsOrdered(sent, line) {
    const kept = (now, was) => now === undefined || qtyOf(now === '' ? 0 : now).eq(qtyOf(was));
    return (sent.soiOrderQty !== undefined &&
        kept(sent.soiOrderQty, line.soiOrderQty) &&
        kept(sent.soiCaseQty, line.soiCaseQty) &&
        kept(sent.soiLengthQty, line.soiLengthQty));
}
async function takenOf(tx, order, all, lines) {
    const bills = await tx.saleBillItem.findMany({
        where: {
            sbiSrcDocType: sale_order_api_types_1.SALE_ORDER_SRC_DOC_TYPE,
            sbiSrcDocId: { in: [order.soId, ...all.map((l) => l.soiId)] },
            sbiSrcDocYear: order.soAccYear,
            sbiIsDeleted: false,
            bill: { sbStatus: bill_api_types_1.BILL_STATUS_POSTED, sbIsDeleted: false },
        },
        select: {
            sbiSrcItemId: true,
            sbiSrcDocId: true,
            sbiSrcDocLineNo: true,
            sbiNetQty: true,
            sbiNetAmt: true,
        },
    });
    const billed = (0, order_line_source_1.billedByOrderLine)(bills, all);
    const challans = await (0, order_challan_draws_1.challanDrawsOf)(tx, order.soAccYear, lines);
    return new Map(lines.map((l) => {
        const read = (billed.get(l.soiId)?.qty ?? ZERO).plus(challans.get(l.soiLineNo)?.qty ?? ZERO);
        return [l.soiId, client_1.Prisma.Decimal.max(qtyOf(read), qtyOf(l.soiDeliveredQty))];
    }));
}
//# sourceMappingURL=order-line-taken.guard.js.map