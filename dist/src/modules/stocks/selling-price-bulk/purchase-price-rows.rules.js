"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PRICE_ROW_ROUND_OFFS = exports.PRICE_ROW_PROFIT_TYPES = void 0;
exports.priceRowsOf = priceRowsOf;
exports.knownProfitType = knownProfitType;
exports.knownRoundOff = knownRoundOff;
exports.reworkPriceRow = reworkPriceRow;
exports.rowCostPair = rowCostPair;
exports.sameRowCost = sameRowCost;
const client_1 = require("@prisma/client");
const purchase_price_step_rules_1 = require("./purchase-price-step.rules");
const D = (v) => new client_1.Prisma.Decimal(v);
const HALF_UP = client_1.Prisma.Decimal.ROUND_HALF_UP;
exports.PRICE_ROW_PROFIT_TYPES = ['By %', 'By Rs', 'By User'];
exports.PRICE_ROW_ROUND_OFFS = ['0', '0.01', '0.05', '0.1', '0.5', '1', '5'];
function priceRowsOf(value) {
    if (!Array.isArray(value) || !value.length) {
        return null;
    }
    const rows = value.filter((r) => !!r && typeof r === 'object' && typeof r.uomId === 'string');
    return rows.length ? rows : null;
}
function knownProfitType(value) {
    return exports.PRICE_ROW_PROFIT_TYPES.includes((value ?? '').trim());
}
function knownRoundOff(value) {
    if (value === null || value === undefined || !Number.isFinite(value)) {
        return false;
    }
    const v = D(value);
    return exports.PRICE_ROW_ROUND_OFFS.some((step) => D(step).equals(v));
}
const n6 = (v) => Number((0, purchase_price_step_rules_1.dp6)(v).toFixed(6));
const n3 = (v) => Number(v.toDecimalPlaces(3, HALF_UP).toFixed(3));
function percentOn(wot, costWot) {
    return costWot.greaterThan(0) ? wot.minus(costWot).dividedBy(costWot).times(100) : null;
}
function reworkPriceRow(row, move) {
    const type = (0, purchase_price_step_rules_1.cardTypeOf)(row.profitType);
    const costWot = (0, purchase_price_step_rules_1.dp6)(move.costWot);
    const cost = (0, purchase_price_step_rules_1.dp6)(move.cost);
    const step = D(row.roundOff ?? 0);
    const levels = row.levels.map((level) => {
        let price = D(level.price ?? 0);
        let kept = level.kept === null || level.kept === undefined || !Number.isFinite(level.kept) ? null : D(level.kept);
        let typed = level.typed === true && kept !== null;
        const active = move.activeLevels.includes(level.level);
        const moves = active &&
            type !== 'BY_USER' &&
            !price.isZero() &&
            kept !== null &&
            costWot.greaterThan(0) &&
            level.level !== move.lockedLevel;
        if (moves) {
            price = (0, purchase_price_step_rules_1.dp6)((0, purchase_price_step_rules_1.cardPriceFor)(type, cost, costWot, kept, step, move.tax));
        }
        else if (active && typed) {
            typed = false;
        }
        const wot = price.isZero() ? D(0) : (0, purchase_price_step_rules_1.dp6)((0, purchase_price_step_rules_1.withoutTax)(price, move.tax));
        const earns = percentOn(wot, costWot);
        let keptOut = kept === null ? null : level.kept;
        if (!costWot.greaterThan(0) || kept === null) {
            kept = costWot.greaterThan(0) && !price.isZero() && !wot.isZero() ? (type === 'BY_RUPEES' ? price.minus(cost) : earns) : null;
            keptOut = kept === null ? null : n6(kept);
            typed = false;
        }
        const markup = type !== 'BY_RUPEES' && typed && kept !== null ? kept : earns;
        return {
            ...level,
            price: n6(price),
            wot: n6(wot),
            markupPerc: markup === null || price.isZero() ? null : n3(markup),
            kept: keptOut,
            typed,
        };
    });
    return { ...row, cost: n6(cost), costWot: n6(costWot), levels };
}
function rowCostPair(costWot, tax) {
    return { cost: (0, purchase_price_step_rules_1.dp6)((0, purchase_price_step_rules_1.withTax)((0, purchase_price_step_rules_1.dp6)(costWot), tax)), costWot: (0, purchase_price_step_rules_1.dp6)(costWot) };
}
function sameRowCost(row, costWot) {
    return Number.isFinite(row.costWot) && (0, purchase_price_step_rules_1.dp6)(D(row.costWot)).equals((0, purchase_price_step_rules_1.dp6)(costWot));
}
//# sourceMappingURL=purchase-price-rows.rules.js.map