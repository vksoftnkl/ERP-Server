"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.RECIPE_COST_DP = void 0;
exports.firstChoices = firstChoices;
exports.recipeLineCostWot = recipeLineCostWot;
exports.recipeCostWot = recipeCostWot;
exports.canMake = canMake;
exports.recipeText = recipeText;
const client_1 = require("@prisma/client");
exports.RECIPE_COST_DP = 6;
const toDecimal = (value) => new client_1.Prisma.Decimal(value);
function firstChoices(rows) {
    const byLine = new Map();
    for (const row of rows) {
        const kept = byLine.get(row.lineNo);
        if (!kept || row.choiceNo < kept.choiceNo) {
            byLine.set(row.lineNo, row);
        }
    }
    return [...byLine.values()].sort((a, b) => a.lineNo - b.lineNo);
}
function recipeLineCostWot(inputLineCostWot, qtyPer1, lossPct) {
    if (inputLineCostWot === null || inputLineCostWot === undefined) {
        return null;
    }
    return toDecimal(inputLineCostWot)
        .times(qtyPer1)
        .times(toDecimal(1).plus(toDecimal(lossPct).dividedBy(100)))
        .toDecimalPlaces(exports.RECIPE_COST_DP, client_1.Prisma.Decimal.ROUND_HALF_UP);
}
function recipeCostWot(rows, packingCharge) {
    const packing = toDecimal(packingCharge ?? 0);
    const lines = firstChoices(rows).map((row) => ({
        lineNo: row.lineNo,
        choiceNo: row.choiceNo,
        inputItemId: row.inputItemId,
        inputName: row.inputName ?? null,
        inputUnitName: row.inputUnitName ?? null,
        qtyPer1: toDecimal(row.qtyPer1),
        lossPct: toDecimal(row.lossPct),
        inputLineCostWot: row.inputLineCostWot === null ? null : toDecimal(row.inputLineCostWot),
        costPer1Wot: recipeLineCostWot(row.inputLineCostWot, row.qtyPer1, row.lossPct),
    }));
    if (!lines.length) {
        return { costWot: null, lines, missing: null, packingCharge: packing };
    }
    const missing = lines.find((line) => line.costPer1Wot === null) ?? null;
    if (missing) {
        return { costWot: null, lines, missing, packingCharge: packing };
    }
    const costWot = lines
        .reduce((sum, line) => sum.plus(line.costPer1Wot), toDecimal(0))
        .plus(packing)
        .toDecimalPlaces(exports.RECIPE_COST_DP, client_1.Prisma.Decimal.ROUND_HALF_UP);
    return { costWot, lines, missing: null, packingCharge: packing };
}
function canMake(rows) {
    const byLine = new Map();
    for (const row of rows) {
        const qty = toDecimal(row.qtyPer1);
        const stock = toDecimal(row.stockQty ?? 0);
        const n = qty.greaterThan(0) && stock.greaterThan(0)
            ? stock.dividedBy(qty).toDecimalPlaces(0, client_1.Prisma.Decimal.ROUND_FLOOR)
            : toDecimal(0);
        const kept = byLine.get(row.lineNo);
        if (!kept ||
            n.greaterThan(kept.canMake) ||
            (n.equals(kept.canMake) && row.choiceNo < kept.bestChoiceNo)) {
            byLine.set(row.lineNo, { bestChoiceNo: row.choiceNo, canMake: n });
        }
    }
    const lines = [...byLine.entries()]
        .sort(([a], [b]) => a - b)
        .map(([lineNo, v]) => ({ lineNo, ...v }));
    if (!lines.length) {
        return { lines, canMake: null, limitingLineNo: null };
    }
    const limiting = lines.reduce((low, line) => (line.canMake.lessThan(low.canMake) ? line : low));
    return { lines, canMake: limiting.canMake, limitingLineNo: limiting.lineNo };
}
function money(value) {
    let text = value.toDecimalPlaces(4, client_1.Prisma.Decimal.ROUND_HALF_UP).toFixed(4);
    while (text.endsWith('0') && text.length - text.indexOf('.') > 3) {
        text = text.slice(0, -1);
    }
    return text;
}
function percent(value) {
    return value
        .toFixed()
        .replace(/(\.\d*?)0+$/, '$1')
        .replace(/\.$/, '');
}
function recipeText(result, per) {
    if (!result.lines.length) {
        return null;
    }
    const parts = result.lines.map((line) => {
        const name = line.inputName ?? line.inputItemId;
        const unit = line.inputUnitName ? ` ${line.inputUnitName}` : '';
        const cost = line.inputLineCostWot === null ? 'no line cost' : money(line.inputLineCostWot);
        const loss = line.lossPct.greaterThan(0) ? ` + ${percent(line.lossPct)} %` : '';
        return `${name} ${line.qtyPer1.toFixed(3)}${unit} × ${cost}${loss}`;
    });
    let text = parts.join(' + ');
    if (result.packingCharge.greaterThan(0)) {
        text += ` + packing ${money(result.packingCharge)}`;
    }
    if (per) {
        const factor = toDecimal(per.unitFactor);
        if (!factor.equals(1)) {
            text += ` (× ${percent(factor)}${per.unitName ? ` per ${per.unitName}` : ''})`;
        }
    }
    return text;
}
//# sourceMappingURL=recipe-cost.rules.js.map