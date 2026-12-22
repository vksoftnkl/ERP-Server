"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.round2 = round2;
exports.withTax = withTax;
exports.withoutTax = withoutTax;
exports.figureOf = figureOf;
exports.shareOf = shareOf;
exports.priceFindings = priceFindings;
exports.belowCostActionOf = belowCostActionOf;
exports.markupOf = markupOf;
exports.money = money;
const client_1 = require("@prisma/client");
const HUNDRED = new client_1.Prisma.Decimal(100);
const ZERO = new client_1.Prisma.Decimal(0);
function round2(value) {
    return value.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP);
}
function withTax(wot, tax) {
    return wot.plus(wot.times(tax.gst.plus(tax.cessPerc)).div(HUNDRED)).plus(tax.cessQty);
}
function withoutTax(value, tax) {
    const divisor = new client_1.Prisma.Decimal(1).plus(tax.gst.plus(tax.cessPerc).div(HUNDRED));
    return divisor.isZero() ? ZERO : value.minus(tax.cessQty).div(divisor);
}
function figureOf(value, typedWithTax, tax) {
    if (!tax) {
        return typedWithTax
            ? { kind: 'OK', price: value, wot: ZERO, twinWorked: false }
            : { kind: 'OK', price: ZERO, wot: value, twinWorked: false };
    }
    const out = typedWithTax
        ? { price: value, wot: round2(withoutTax(value, tax)) }
        : { price: round2(withTax(value, tax)), wot: value };
    if (out.wot.lessThan(0)) {
        return { kind: 'BELOW_CESS', ...out, cess: tax.cessQty };
    }
    return { kind: 'OK', ...out, twinWorked: true };
}
function shareOf(value, fromHolds, toHolds) {
    const down = fromHolds.greaterThan(toHolds);
    return {
        value: round2(value.times(toHolds).div(fromHolds)),
        op: down ? '÷' : '×',
        count: down ? fromHolds.div(toHolds) : toHolds.div(fromHolds),
    };
}
function priceFindings(line, rules) {
    const out = [];
    const { cost, mrp, min } = line;
    if (min.greaterThan(0) && mrp.greaterThan(0) && min.greaterThan(mrp)) {
        out.push({ code: 'MIN_ABOVE_MRP', severity: 'ERROR', min, mrp });
    }
    if (mrp.greaterThan(0) && cost.greaterThan(0) && cost.greaterThan(mrp)) {
        out.push({ code: 'MRP_BELOW_COST', severity: 'WARNING', mrp, cost });
    }
    for (const { slot, price } of line.levels) {
        if (!price.greaterThan(0)) {
            continue;
        }
        if (!rules.skipMrp && mrp.greaterThan(0) && price.greaterThan(mrp)) {
            out.push({ code: 'PRICE_ABOVE_MRP', severity: 'ERROR', slot, value: price, mrp });
        }
        if (rules.belowCost !== 'allow' && cost.greaterThan(0) && price.lessThan(cost)) {
            out.push({
                code: 'PRICE_BELOW_COST',
                severity: rules.belowCost === 'restrict' ? 'ERROR' : 'WARNING',
                slot,
                value: price,
                cost,
            });
        }
        if (min.greaterThan(0) && price.lessThan(min)) {
            out.push({ code: 'PRICE_BELOW_MIN', severity: 'ERROR', slot, value: price, min });
        }
    }
    return out;
}
function belowCostActionOf(value) {
    const word = (value ?? '').trim().toLowerCase();
    return word === 'restrict' || word === 'allow' ? word : 'warning';
}
function markupOf(price, wot, costWot) {
    if (!costWot.greaterThan(0) || price.isZero() || wot.isZero()) {
        return ZERO;
    }
    return wot.minus(costWot).div(costWot).times(HUNDRED).toDecimalPlaces(3, client_1.Prisma.Decimal.ROUND_HALF_UP);
}
function money(value) {
    return value.toFixed(2);
}
//# sourceMappingURL=item-import.prices.js.map