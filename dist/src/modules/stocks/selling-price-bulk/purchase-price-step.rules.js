"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.dp6 = dp6;
exports.cardTypeOf = cardTypeOf;
exports.cardTaxOf = cardTaxOf;
exports.cessFree = cessFree;
exports.withTax = withTax;
exports.withoutTax = withoutTax;
exports.roundToStep = roundToStep;
exports.cardPriceFor = cardPriceFor;
exports.cardKeptFigure = cardKeptFigure;
exports.weightedLandedWot = weightedLandedWot;
exports.billCost = billCost;
exports.reliableDecimals = reliableDecimals;
exports.chainCost = chainCost;
exports.chainKey = chainKey;
exports.sameKey = sameKey;
exports.keyPerBase = keyPerBase;
exports.proposeLevels = proposeLevels;
exports.proposeNewLine = proposeNewLine;
exports.purchaseTargetScope = purchaseTargetScope;
exports.purchasePriceModeOf = purchasePriceModeOf;
exports.strongestResult = strongestResult;
exports.money = money;
exports.qtyText = qtyText;
exports.ratioText = ratioText;
exports.displayDate = displayDate;
const client_1 = require("@prisma/client");
const D = (v) => new client_1.Prisma.Decimal(v);
const ZERO = D(0);
const HUNDRED = D(100);
const HALF_UP = client_1.Prisma.Decimal.ROUND_HALF_UP;
function dp6(value) {
    return value.toDecimalPlaces(6, HALF_UP);
}
function cardTypeOf(label) {
    const text = (label ?? '').trim();
    if (text === 'By %') {
        return 'BY_PERCENT';
    }
    if (text === 'By Rs') {
        return 'BY_RUPEES';
    }
    return 'BY_USER';
}
function cardTaxOf(tax) {
    return client_1.Prisma.Decimal.isDecimal(tax) ? { gstPerc: tax, cessPerc: ZERO, cessQty: ZERO } : tax;
}
function cessFree(tax) {
    const t = cardTaxOf(tax);
    return t.cessPerc.isZero() && t.cessQty.isZero();
}
function withTax(wot, tax) {
    const t = cardTaxOf(tax);
    return wot.plus(wot.times(t.gstPerc.plus(t.cessPerc)).dividedBy(HUNDRED)).plus(t.cessQty);
}
function withoutTax(value, tax) {
    const t = cardTaxOf(tax);
    const divisor = D(1).plus(t.gstPerc.plus(t.cessPerc).dividedBy(HUNDRED));
    return divisor.isZero() ? ZERO : value.minus(t.cessQty).dividedBy(divisor);
}
function roundToStep(value, step) {
    if (!step.greaterThan(0)) {
        return value;
    }
    const v = value.toDecimalPlaces(6, HALF_UP);
    const steps = v.dividedBy(step).toDecimalPlaces(6, HALF_UP);
    return steps.toDecimalPlaces(0, HALF_UP).times(step);
}
function cardPriceFor(type, cost, costWot, figure, step, gstPerc) {
    if (type === 'BY_RUPEES') {
        return roundToStep(cost.plus(figure), step);
    }
    return roundToStep(withTax(costWot.times(D(1).plus(figure.dividedBy(HUNDRED))), gstPerc), step);
}
function cardKeptFigure(args) {
    const { type, price, oldCost, gstPerc, step, storedMarkup } = args;
    if (oldCost === null || !oldCost.greaterThan(0) || price.isZero()) {
        return null;
    }
    const oldCostWot = withoutTax(oldCost, gstPerc);
    const priceWot = withoutTax(price, gstPerc);
    if (!oldCostWot.greaterThan(0) || priceWot.isZero()) {
        return null;
    }
    if (type === 'BY_RUPEES') {
        return { figure: price.minus(oldCost), typed: false };
    }
    if (type === 'BY_PERCENT' && storedMarkup !== null) {
        const again = cardPriceFor('BY_PERCENT', oldCost, oldCostWot, storedMarkup, step, gstPerc);
        if (again.minus(price).abs().lessThan(D('0.005'))) {
            return { figure: storedMarkup, typed: true };
        }
    }
    return { figure: priceWot.minus(oldCostWot).dividedBy(oldCostWot).times(HUNDRED), typed: false };
}
function weightedLandedWot(portions) {
    const qty = portions.reduce((sum, p) => sum.plus(p.baseQty), ZERO);
    if (!qty.greaterThan(0)) {
        const n = portions.length;
        return n ? portions.reduce((sum, p) => sum.plus(p.landedCostWot), ZERO).dividedBy(n) : ZERO;
    }
    return portions.reduce((sum, p) => sum.plus(p.landedCostWot.times(p.baseQty)), ZERO).dividedBy(qty);
}
function billCost(landedWotPerBase, factor, gstPerc) {
    const costWot = landedWotPerBase.times(factor).toDecimalPlaces(reliableDecimals(factor), HALF_UP);
    return { cost: dp6(withTax(costWot, gstPerc)), costWot: dp6(costWot) };
}
function reliableDecimals(factor) {
    if (!factor.greaterThan(1)) {
        return 6;
    }
    return Math.max(2, 6 - Math.ceil(Math.log10(factor.toNumber())));
}
function chainCost(bought, boughtFactor, unitFactor) {
    if (!boughtFactor.greaterThan(0)) {
        return { cost: bought.cost, costWot: bought.costWot };
    }
    const ratio = (value) => dp6(value.times(unitFactor).dividedBy(boughtFactor));
    return { cost: ratio(bought.cost), costWot: ratio(bought.costWot) };
}
function chainKey(key, boughtFactor, unitFactor) {
    return boughtFactor.greaterThan(0) ? dp6(key.times(unitFactor).dividedBy(boughtFactor)) : key;
}
function sameKey(a, b) {
    if (a === null || b === null) {
        return a === null && b === null;
    }
    return a.minus(b).abs().lessThan(D('0.005'));
}
function keyPerBase(key, factor) {
    if (key === null || !key.greaterThan(0)) {
        return null;
    }
    return factor.greaterThan(0) ? dp6(key.dividedBy(factor)) : key;
}
function proposeLevels(args) {
    const type = cardTypeOf(args.profitType);
    return args.levels.map((current) => {
        const typed = args.billPrices?.[current.level - 1] ?? null;
        if (typed !== null && typed.greaterThan(0)) {
            return { level: current.level, price: typed, from: 'BILL', keptPercent: null, why: null };
        }
        const keep = (why) => ({
            level: current.level,
            price: current.price,
            from: 'KEPT',
            keptPercent: null,
            why,
        });
        if (type === 'BY_USER') {
            return keep('By User keeps the price');
        }
        if (current.price.isZero()) {
            return keep('no price on this level');
        }
        if (args.lockedLevel !== null && args.lockedLevel !== undefined && args.lockedLevel === current.level) {
            return keep('a stock-bucket price is fixed');
        }
        const costWot = withoutTax(args.newCost, args.gstPerc);
        if (!costWot.greaterThan(0)) {
            return keep('no cost');
        }
        const kept = cardKeptFigure({
            type,
            price: current.price,
            oldCost: args.oldCost,
            gstPerc: args.gstPerc,
            step: args.roundOff,
            storedMarkup: current.storedMarkup,
        });
        if (!kept) {
            return keep('first cost: the profit is worked out, not the price');
        }
        return {
            level: current.level,
            price: cardPriceFor(type, args.newCost, costWot, kept.figure, args.roundOff, args.gstPerc),
            from: 'RULE',
            keptPercent: type === 'BY_PERCENT' ? kept.figure : null,
            why: null,
        };
    });
}
function proposeNewLine(args) {
    const empty = [1, 2, 3, 4].map((level) => ({
        level,
        price: ZERO,
        storedMarkup: null,
    }));
    return proposeLevels({
        levels: args.startFrom?.levels ?? empty,
        profitType: args.startFrom?.profitType ?? 'By User',
        roundOff: args.startFrom?.roundOff ?? ZERO,
        gstPerc: args.gstPerc,
        oldCost: args.startFrom?.lineCost ?? null,
        newCost: args.newCost,
        newCostWot: args.newCostWot,
        billPrices: args.billPrices,
    });
}
function purchaseTargetScope(isHq, target) {
    if (target === 'OWN') {
        return { scope: 'BRANCH', rowScope: 'BRANCH', laterScope: 'BRANCH', label: 'this branch' };
    }
    if (target === 'ALL') {
        return isHq
            ? { scope: 'CHAIN', rowScope: 'CHAIN', laterScope: 'COMPANY', label: 'all branches' }
            : { scope: 'BRANCH', rowScope: 'CHAIN', laterScope: 'BRANCH', label: '→ this branch' };
    }
    return isHq
        ? { scope: 'CHAIN', rowScope: null, laterScope: 'COMPANY', label: 'all branches' }
        : { scope: 'BRANCH', rowScope: null, laterScope: 'BRANCH', label: 'this branch' };
}
const MODES = ['NONE', 'COST_ONLY', 'UPDATE_PRICES', 'OPEN_CHANGE_SELLING'];
function purchasePriceModeOf(policy) {
    if (!policy || typeof policy !== 'object') {
        return 'NONE';
    }
    const p = policy;
    const token = typeof p.priceUpdate === 'string' ? p.priceUpdate.trim().toUpperCase() : '';
    if (p.allowPriceUpdate === false || token === 'OFF' || !MODES.includes(token)) {
        return 'NONE';
    }
    return token;
}
const RESULT_ORDER = [
    'UPDATED',
    'COST_ONLY',
    'TO_REVIEW',
    'NO_LINE',
    'LATER_BILL',
    'KEPT_NEWER',
    'NONE',
    'OFF',
];
function strongestResult(results) {
    if (!results.length) {
        return 'NONE';
    }
    return [...results].sort((a, b) => RESULT_ORDER.indexOf(a) - RESULT_ORDER.indexOf(b))[0];
}
function money(value) {
    const n = typeof value === 'number' ? value : value.toDecimalPlaces(2, HALF_UP).toNumber();
    return new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n);
}
function qtyText(value) {
    return value.toDecimalPlaces(3, HALF_UP).toString();
}
function ratioText(value) {
    return value.toDecimalPlaces(4, HALF_UP).toString();
}
function displayDate(day) {
    return day.slice(0, 10).split('-').reverse().join('-');
}
//# sourceMappingURL=purchase-price-step.rules.js.map