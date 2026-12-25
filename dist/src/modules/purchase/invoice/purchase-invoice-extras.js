"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PI_AUDIT = void 0;
exports.sellCellsShown = sellCellsShown;
exports.approxProfit = approxProfit;
exports.billNoValueIssue = billNoValueIssue;
exports.poSourceOf = poSourceOf;
exports.receivedByIssue = receivedByIssue;
const client_1 = require("@prisma/client");
const purchase_errors_1 = require("../common/purchase.errors");
const D = (v) => new client_1.Prisma.Decimal(v ?? 0);
const ZERO = D(0);
const r2 = (v) => v.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP);
exports.PI_AUDIT = { screenName: 'purchase invoice', tableName: 'pur_invoice' };
function sellCellsShown(priceUpdate) {
    return priceUpdate === 'UPDATE_PRICES' || priceUpdate === 'OPEN_CHANGE_SELLING';
}
function approxProfit(lines, netPayable, offbill) {
    let sale = ZERO, without = 0, all = ZERO, counted = ZERO;
    for (const l of lines) {
        const a = D(l.sellA);
        all = all.plus(D(l.total));
        if (!a.greaterThan(0)) {
            without++;
            continue;
        }
        counted = counted.plus(D(l.total));
        sale = sale.plus(D(l.billed).plus(D(l.free)).times(a));
    }
    const billCost = D(netPayable).plus(D(offbill));
    const share = without === lines.length ? ZERO : without === 0 || all.isZero() ? new client_1.Prisma.Decimal(1) : counted.dividedBy(all);
    const saleValue = r2(sale), cost = r2(billCost.times(share));
    const amount = saleValue.minus(cost);
    return {
        saleValue: saleValue.toFixed(2), cost: cost.toFixed(2), amount: amount.toFixed(2),
        pct: cost.isZero() ? null : r2(amount.dividedBy(cost).times(100)).toFixed(2), linesWithoutSellA: without,
    };
}
function billNoValueIssue(netPayable, offbill) {
    if (!r2(D(netPayable)).isZero() || !r2(D(offbill)).isZero())
        return null;
    return { code: purchase_errors_1.PUR.BILL_NO_VALUE, level: 'REFUSE', lineNo: null, field: 'lines', needsRight: null,
        message: 'This bill comes to 0.00, so there is nothing to post. Enter a rate, or put the free goods on the bill they came with.' };
}
function poSourceOf(po, factor) {
    const f = D(factor).isZero() ? D(1) : D(factor), pf = D(po.poi_to_base_factor).isZero() ? D(1) : D(po.poi_to_base_factor);
    const base = client_1.Prisma.Decimal.max(D(po.poi_qty).minus(D(po.poi_short_closed_qty)).times(pf).minus(D(po.used_base)), ZERO);
    return { qty: base.dividedBy(f).toDecimalPlaces(6), rate: D(po.poi_rate).dividedBy(pf).times(f).toDecimalPlaces(6) };
}
async function receivedByIssue(db, employeeId, storedId) {
    if (!employeeId || employeeId === storedId)
        return null;
    const [e] = await db.$queryRaw `SELECT count(*) AS n FROM public.employee_master WHERE emp_id = ${employeeId}::uuid AND NOT emp_is_deleted`;
    if (Number(e?.n))
        return null;
    return { code: purchase_errors_1.PUR.RECEIVED_BY_NOT_FOUND, level: 'REFUSE', lineNo: null, field: 'header.receivedById', needsRight: null,
        message: 'That person is not in the employee list. Pick Received by again.' };
}
//# sourceMappingURL=purchase-invoice-extras.js.map