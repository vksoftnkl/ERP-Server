"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.newSaleLines = newSaleLines;
exports.notForSaleRefusals = notForSaleRefusals;
exports.billLineNotForSaleRefusals = billLineNotForSaleRefusals;
exports.storedBillLines = storedBillLines;
exports.priorLinesOf = priorLinesOf;
exports.lotPricedLines = lotPricedLines;
const sale_line_price_1 = require("../../Inventory/items-price-master/sale-line-price");
const sale_bill_error_codes_1 = require("./types/sale-bill-error-codes");
const CARRIED_SOURCES = new Set(['SALES_ORDER', 'DELIVERY_CHALLAN']);
function newSaleLines(lines, prior) {
    const byId = new Map(prior.map((p) => [p.sbiId, p.itemId]));
    const priorItems = new Set(prior.map((p) => p.itemId));
    return lines.filter((line) => {
        if (line.srcItemId && line.srcDocType && CARRIED_SOURCES.has(line.srcDocType)) {
            return false;
        }
        if (line.isFree && line.schemeId) {
            return false;
        }
        if (line.sbiId && byId.has(line.sbiId)) {
            return byId.get(line.sbiId) !== line.itemId;
        }
        return !line.itemId || !priorItems.has(line.itemId);
    });
}
function notForSaleRefusals(lines, items) {
    const refusals = [];
    const seen = new Set();
    for (const line of lines) {
        const item = line.itemId ? items.get(line.itemId) : undefined;
        if (!item || item.itemAllowSales || seen.has(line.lineNo)) {
            continue;
        }
        seen.add(line.lineNo);
        refusals.push({
            code: sale_bill_error_codes_1.SaleBillErrorCode.ITEM_NOT_FOR_SALE,
            message: `Line ${line.lineNo}: ${item.itemNameEn} is not for sale.`,
            field: 'sbiItemId',
            line: line.lineNo,
            params: { item: item.itemNameEn },
        });
    }
    return refusals;
}
async function billLineNotForSaleRefusals(client, allLines, prior = []) {
    const lines = newSaleLines(allLines, prior);
    const ids = [...new Set(lines.map((l) => l.itemId).filter((i) => !!i))];
    if (ids.length === 0) {
        return [];
    }
    const rows = await client.itemMaster.findMany({
        where: { itemId: { in: ids }, itemAllowSales: false },
        select: { itemId: true, itemNameEn: true, itemAllowSales: true },
    });
    if (rows.length === 0) {
        return [];
    }
    return notForSaleRefusals(lines, new Map(rows.map((r) => [r.itemId, r])));
}
async function storedBillLines(client, sbId, accYear) {
    if (!sbId) {
        return [];
    }
    const rows = await client.saleBillItem.findMany({
        where: { sbiBillId: sbId, sbiAccYear: accYear, sbiIsDeleted: false },
        select: { sbiId: true, sbiItemId: true },
    });
    return rows.map((r) => ({ sbiId: r.sbiId, itemId: r.sbiItemId }));
}
function priorLinesOf(rows) {
    return rows.map((r) => ({ sbiId: r.sbiId, itemId: r.sbiItemId }));
}
async function lotPricedLines(client, header, lines) {
    const out = new Set();
    for (const line of lines) {
        const level = line.priceLevel ? line.priceLevel : (header.priceLevel ?? null);
        if (!line.lotId || !level) {
            continue;
        }
        const answer = await (0, sale_line_price_1.resolveSaleLinePrice)(client, {
            itemId: line.itemId,
            unitId: line.itemUnitId,
            companyId: header.companyId,
            branchId: header.branchId,
            customerId: header.custId,
            priceLevel: level,
            docDate: header.billDate,
            lotId: line.lotId,
        });
        if (answer.ok && answer.priceFromLot) {
            out.add(line);
        }
    }
    return out;
}
//# sourceMappingURL=bill-line-sale-item.rule.js.map