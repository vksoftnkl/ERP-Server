"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.chainOf = chainOf;
exports.unitWeights = unitWeights;
exports.templateHolds = templateHolds;
exports.templateWeights = templateWeights;
exports.unitChain = unitChain;
exports.ratioText = ratioText;
exports.isWhole = isWhole;
const client_1 = require("@prisma/client");
const ONE = new client_1.Prisma.Decimal(1);
function factor(value) {
    return Number(value.toDecimalPlaces(9, client_1.Prisma.Decimal.ROUND_HALF_UP).toFixed(9));
}
function chainOf(units) {
    const holds = units.map(() => ONE);
    for (let index = units.length - 2; index >= 0; index -= 1) {
        holds[index] = holds[index + 1].times(units[index + 1].count ?? ONE);
    }
    return units.map((unit, index) => ({
        unitId: unit.unitId,
        name: unit.name,
        count: index === 0 ? ONE : (unit.count ?? ONE),
        holds: holds[index],
        weight: unit.weight,
    }));
}
function unitWeights(units) {
    const typed = [...units].sort((a, b) => b.holds.comparedTo(a.holds)).find((u) => u.weight !== null && u.weight.greaterThan(0));
    const perBase = typed ? typed.weight.div(typed.holds) : null;
    const weights = [];
    const worked = [];
    for (const unit of units) {
        if (unit.weight !== null) {
            weights.push(unit.weight);
            worked.push(false);
        }
        else if (perBase) {
            weights.push(perBase.times(unit.holds).toDecimalPlaces(6, client_1.Prisma.Decimal.ROUND_HALF_UP));
            worked.push(true);
        }
        else {
            weights.push(new client_1.Prisma.Decimal(0));
            worked.push(false);
        }
    }
    return { weights, worked };
}
function positive(value) {
    if (typeof value !== 'number' && typeof value !== 'string') {
        return null;
    }
    try {
        const out = new client_1.Prisma.Decimal(value);
        return out.isFinite() && out.greaterThan(0) ? out : null;
    }
    catch {
        return null;
    }
}
function templateHolds(rows) {
    const baseIndex = rows.findIndex((r) => r.isBase);
    return rows.map((r, index) => {
        if (r.isBase) {
            return new client_1.Prisma.Decimal(1);
        }
        const stored = positive(r.row.iuc_to_base_factor);
        if (stored) {
            return stored;
        }
        if (baseIndex < 0 || index > baseIndex) {
            return null;
        }
        let holds = new client_1.Prisma.Decimal(1);
        for (let below = index + 1; below <= baseIndex; below++) {
            const step = positive(rows[below].row.iuc_unit_factor);
            if (!step) {
                return null;
            }
            holds = holds.times(step);
        }
        return holds;
    });
}
function templateWeights(rows, firstWeight) {
    const holds = templateHolds(rows);
    const out = rows.map(() => null);
    const firstHolds = holds[0];
    if (!firstHolds) {
        return out;
    }
    const perBase = firstWeight.div(firstHolds);
    rows.forEach((_row, index) => {
        const h = holds[index];
        if (index === 0) {
            out[index] = firstWeight;
        }
        else if (h) {
            out[index] = perBase.times(h).toDecimalPlaces(6, client_1.Prisma.Decimal.ROUND_HALF_UP);
        }
    });
    return out;
}
function unitChain(units, options) {
    const base = units[units.length - 1];
    const { weights } = unitWeights(units);
    const defaultId = options.defaultUnitId ?? base.unitId;
    return units.map((unit, index) => ({
        iuc_unit_id: unit.unitId,
        iuc_base_unit_id: base.unitId,
        iuc_unit_slno: index + 1,
        iuc_unit_factor: index === 0 ? 1 : factor(unit.count),
        iuc_to_base_factor: factor(unit.holds),
        iuc_is_base_unit: unit.unitId === base.unitId,
        iuc_is_default_unit: unit.unitId === defaultId,
        iuc_is_big_unit: options.bigUnitId !== null && unit.unitId === options.bigUnitId,
        iuc_uom_weight: Number(weights[index].toFixed(6)),
        iuc_uom_remarks: '',
    }));
}
function ratioText(value) {
    return value.toDecimalPlaces(4, client_1.Prisma.Decimal.ROUND_HALF_UP).toString();
}
function isWhole(value) {
    return value.isInteger();
}
//# sourceMappingURL=item-import.units.js.map