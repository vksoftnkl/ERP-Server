"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.exclusiveOfTax = exclusiveOfTax;
exports.recomputeLevel = recomputeLevel;
exports.roundToStep = roundToStep;
exports.markupReproduces = markupReproduces;
const SCALE = 6;
function round(value) {
    if (!Number.isFinite(value)) {
        return 0;
    }
    const factor = 10 ** SCALE;
    return Math.round(value * factor) / factor;
}
function exclusiveOfTax(withTax, taxPerc) {
    const divisor = 1 + taxPerc / 100;
    return divisor <= 0 ? round(withTax) : round(withTax / divisor);
}
function recomputeLevel(level, price, taxPerc, costRate) {
    const priceWithTax = round(price);
    const priceWot = exclusiveOfTax(priceWithTax, taxPerc);
    const costWot = exclusiveOfTax(costRate, taxPerc);
    return {
        level,
        price: priceWithTax,
        priceWot,
        markupPerc: costRate > 0 ? round(((priceWithTax - costRate) / costRate) * 100) : 0,
        marginPerc: costRate > 0 && priceWot > 0 ? round(((priceWot - costWot) / priceWot) * 100) : 0,
    };
}
function roundToStep(value, step) {
    if (!(step > 0)) {
        return value;
    }
    const v = Math.round(value * 1e6) / 1e6;
    const steps = Math.round((v / step) * 1e6) / 1e6;
    return Math.round(steps) * step;
}
function markupReproduces(costRate, markupPerc, step, price) {
    if (!(costRate > 0) || !Number.isFinite(markupPerc)) {
        return false;
    }
    return Math.abs(roundToStep(costRate * (1 + markupPerc / 100), step) - price) < 0.005;
}
//# sourceMappingURL=selling-price-math.helper.js.map