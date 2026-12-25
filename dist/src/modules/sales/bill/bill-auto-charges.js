"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.round3 = exports.round2 = exports.AUTO_ROLES = exports.DEFAULT_CALC_TYPE = exports.CALC_TYPES = void 0;
exports.calcTypeOf = calcTypeOf;
exports.isAutoRole = isAutoRole;
exports.kgPerUnitOf = kgPerUnitOf;
exports.resolveKm = resolveKm;
exports.matchFreightBand = matchFreightBand;
exports.matchLoadRow = matchLoadRow;
exports.spreadByWeight = spreadByWeight;
exports.calcOfRole = calcOfRole;
exports.workOutCharges = workOutCharges;
const client_1 = require("@prisma/client");
const scoped_row_utils_1 = require("../../master-lookup/utils/scoped-row.utils");
const D = (v) => new client_1.Prisma.Decimal(v);
const ZERO = D(0);
const HALF_UP = client_1.Prisma.Decimal.ROUND_HALF_UP;
exports.CALC_TYPES = ['auto', 'item_basis', 'manual'];
exports.DEFAULT_CALC_TYPE = 'item_basis';
exports.AUTO_ROLES = ['FREIGHT', 'LOADING', 'UNLOADING'];
function calcTypeOf(value) {
    const v = (value ?? '').trim().toLowerCase();
    return exports.CALC_TYPES.includes(v) ? v : exports.DEFAULT_CALC_TYPE;
}
function isAutoRole(value) {
    return exports.AUTO_ROLES.includes((value ?? '').toUpperCase());
}
const round2 = (v) => v.toDecimalPlaces(2, HALF_UP);
exports.round2 = round2;
const round3 = (v) => v.toDecimalPlaces(3, HALF_UP);
exports.round3 = round3;
const UQC_KG = {
    KGS: '1',
    GMS: '0.001',
    QTL: '100',
    TON: '1000',
};
function uqcKg(uqc) {
    const kg = UQC_KG[(uqc ?? '').trim().toUpperCase()];
    return kg ? D(kg) : null;
}
function kgPerUnitOf(u) {
    if (!u) {
        return ZERO;
    }
    if (u.uomWeight && u.uomWeight.gt(0)) {
        return u.uomWeight.toDecimalPlaces(6, HALF_UP);
    }
    const own = uqcKg(u.unitUqc);
    if (own) {
        return own;
    }
    const base = uqcKg(u.baseUqc);
    if (base && u.toBaseFactor && u.toBaseFactor.gt(0)) {
        return base.mul(u.toBaseFactor).toDecimalPlaces(6, HALF_UP);
    }
    return ZERO;
}
function resolveKm(km) {
    if (km.ship !== null && km.ship > 0)
        return { km: km.ship, from: 'SHIP_TO' };
    if (km.cust !== null && km.cust > 0)
        return { km: km.cust, from: 'CUSTOMER' };
    if (km.area !== null && km.area > 0)
        return { km: km.area, from: 'AREA' };
    return null;
}
function pickBand(rows, companyId, branchId, band) {
    const mine = rows.filter((r) => (r.companyId === null || r.companyId === companyId) &&
        (r.branchId === null || r.branchId === branchId));
    return (0, scoped_row_utils_1.pickScopedRow)(mine, companyId, branchId, {
        companyId: (r) => r.companyId,
        branchId: (r) => r.branchId,
        band,
    });
}
function matchFreightBand(bands, km, companyId, branchId) {
    return pickBand(bands.filter((b) => b.fromKm <= km && km <= b.toKm), companyId, branchId, { from: (b) => b.fromKm, to: (b) => b.toKm });
}
function matchLoadRow(rows, kg, companyId, branchId) {
    return pickBand(rows.filter((r) => r.fromKg.lte(kg) && kg.lt(r.toKg)), companyId, branchId, { from: (r) => r.fromKg, to: (r) => r.toKg });
}
function spreadByWeight(total, weights) {
    const sum = weights.reduce((s, w) => s.plus(w), ZERO);
    const out = weights.map(() => ZERO);
    if (sum.lte(0) || total.isZero()) {
        return out;
    }
    let last = -1;
    weights.forEach((w, i) => {
        if (w.gt(0))
            last = i;
    });
    let given = ZERO;
    weights.forEach((w, i) => {
        if (!w.gt(0) || i === last)
            return;
        out[i] = (0, exports.round2)(total.mul(w).div(sum));
        given = given.plus(out[i]);
    });
    out[last] = total.minus(given);
    return out;
}
const ROLE_CALC = {
    FREIGHT: 'freight',
    LOADING: 'loading',
    UNLOADING: 'loading',
};
function calcOfRole(calc, role) {
    return calc[ROLE_CALC[role]];
}
function workOutCharges(input) {
    const stamped = input.stamped;
    const calcOf = (role) => (stamped ? calcOfRole(input.calc, role) : 'manual');
    const candidate = (role) => stamped && input.on[role] && calcOf(role) !== 'manual' && !input.skip.has(role);
    const active = (role) => candidate(role) && !input.postedZero.has(role);
    const kept = stamped ? input.kept : null;
    const plans = input.lines.map((line) => planLine(input, line, kept));
    const freightCalc = calcOf('FREIGHT');
    const freight = {
        calcType: freightCalc,
        on: input.on.FREIGHT,
        carried: input.carried.has('FREIGHT'),
        amount: ZERO,
        orderAmount: ZERO,
        km: null,
        kmFrom: null,
        ratePerKg: null,
        rateKept: false,
        band: null,
        kg: ZERO,
        note: null,
    };
    const lineKg = plans.map((p) => !p.order && p.hasFreight && p.line.qty.gt(0) ? p.line.qty.mul(p.kgPerUnit) : ZERO);
    freight.kg = (0, exports.round3)(lineKg.reduce((s, w) => s.plus(w), ZERO));
    let freightQty = plans.map(() => ZERO);
    let freightAmt = plans.map(() => ZERO);
    const keep = {
        km: null,
        ratePerKg: null,
        kg: calcOf('FREIGHT') !== 'manual' || calcOf('LOADING') !== 'manual',
    };
    if (active('FREIGHT') && freightCalc === 'auto') {
        const rate = freightRate(input, kept, freight);
        if (plans.length > 0 && plans.every((p) => p.order)) {
            freight.note = null;
        }
        if (rate) {
            keep.km = freight.km;
            keep.ratePerKg = rate;
            const exact = lineKg.reduce((s, w) => s.plus(w), ZERO);
            freight.amount = exact.gt(0) ? (0, exports.round2)(exact.mul(rate)) : ZERO;
            freightAmt = spreadByWeight(freight.amount, lineKg);
            freightQty = plans.map((p) => !p.order && p.hasFreight ? (0, exports.round3)(p.kgPerUnit.mul(rate)) : ZERO);
        }
    }
    else if (active('FREIGHT') && freightCalc === 'item_basis') {
        freightQty = plans.map((p) => {
            if (p.order || !p.hasFreight)
                return ZERO;
            if (p.stored && kept?.roleWorked.FREIGHT)
                return (0, exports.round3)(p.stored.freightQty);
            return (0, exports.round3)(input.prices.get(priceKey(p.line))?.freight ?? ZERO);
        });
        freightAmt = plans.map((p, i) => p.line.qty.gt(0) ? (0, exports.round2)(p.line.qty.mul(freightQty[i])) : ZERO);
        freight.amount = freightAmt.reduce((s, a) => s.plus(a), ZERO);
    }
    if (active('FREIGHT')) {
        plans.forEach((p, i) => {
            if (!p.order)
                return;
            freightQty[i] = p.order.freight;
            freightAmt[i] = p.line.qty.gt(0) ? (0, exports.round2)(p.line.qty.mul(p.order.freight)) : ZERO;
            freight.orderAmount = freight.orderAmount.plus(freightAmt[i]);
        });
        freight.amount = freight.amount.plus(freight.orderAmount);
    }
    const load = loadRole(input, plans, kept, 'LOADING', calcOf('LOADING'), active('LOADING'));
    const unload = loadRole(input, plans, kept, 'UNLOADING', calcOf('UNLOADING'), active('UNLOADING'));
    const freightNeedsKg = active('FREIGHT') && freightCalc === 'auto';
    const loadNeedsKg = (active('LOADING') && calcOf('LOADING') === 'auto') || active('UNLOADING');
    plans.forEach((p, i) => {
        const needsKg = (freightNeedsKg && p.hasFreight) || (loadNeedsKg && p.allowLoading);
        if (p.kgPerUnit.isZero() && needsKg && !p.order) {
            p.notes.unshift('NO_WEIGHT');
        }
        if (load.missing[i] || unload.missing[i]) {
            p.notes.push('NO_LOAD_BAND');
        }
    });
    return {
        chargesStamped: stamped,
        freight,
        loading: load.out,
        unloading: unload.out,
        items: plans.map((p, i) => ({
            key: p.line.key,
            sbiId: p.line.sbiId,
            kept: p.kgKept,
            fromOrder: p.order !== null,
            kgPerUnit: p.kgPerUnit,
            hasFreight: p.hasFreight,
            freightQty: freightQty[i],
            freightAmt: freightAmt[i],
            loadQty: load.qty[i],
            loadAmt: load.amt[i],
            unloadQty: unload.qty[i],
            unloadAmt: unload.amt[i],
            notes: [...new Set(p.notes)],
        })),
        keep,
    };
}
const priceKey = (l) => `${l.itemId}|${l.unitId}`;
function planLine(input, line, kept) {
    const found = line.sbiId ? kept?.lines.get(line.sbiId) : undefined;
    const stored = found && found.itemId === line.itemId && found.unitId === line.unitId ? found : null;
    const storedKg = stored?.kgPerUnit ?? null;
    const kgKept = storedKg !== null && (storedKg.gt(0) || !input.retryGaps);
    const item = input.items.get(line.itemId);
    const freightKept = stored !== null &&
        kept.roleWorked.FREIGHT &&
        (kgKept || calcOfRole(input.calc, 'FREIGHT') === 'item_basis');
    const order = orderRatesOf(input, line, stored, kept);
    return {
        line,
        stored,
        kgKept,
        kgPerUnit: kgKept ? storedKg : kgPerUnitOf(input.units.get(line.unitId)),
        hasFreight: order
            ? order.freight.gt(0)
            : freightKept
                ? stored.hasFreight
                : (item?.allowFreight ?? false),
        allowLoading: item?.allowLoading ?? false,
        order,
        notes: [],
    };
}
function orderRatesOf(input, line, stored, kept) {
    const o = line.order;
    if (!o || o.itemId !== line.itemId) {
        return null;
    }
    let k = D(1);
    if (o.unitId && o.unitId !== line.unitId) {
        const mine = input.units.get(line.unitId)?.toBaseFactor;
        if (mine?.gt(0) && o.toBaseFactor?.gt(0)) {
            k = mine.div(o.toBaseFactor);
        }
    }
    const load = (0, exports.round3)(o.load.mul(k));
    const was = (role) => (stored && kept?.roleWorked[role] ? stored : null);
    return {
        freight: (0, exports.round3)(was('FREIGHT')?.freightQty ?? o.freight.mul(k)),
        load: (0, exports.round3)(was('LOADING')?.loadQty ?? load),
        unload: (0, exports.round3)(was('UNLOADING')?.unloadQty ?? load),
    };
}
function keepsLoadRate(input, p, kept, role, calcType) {
    if (!p.stored || !kept?.roleWorked[role])
        return false;
    if (!input.retryGaps)
        return true;
    if (!p.kgKept) {
        return role === 'LOADING' && calcType === 'item_basis' && p.stored.loadQty.gt(0);
    }
    return !(p.allowLoading && p.stored.loadQty.isZero() && p.stored.unloadQty.isZero());
}
function freightRate(input, kept, out) {
    const sameParty = kept !== null && kept.custId === input.custId && kept.shipAddrId === input.shipAddrId;
    if (sameParty && kept.ratePerKg !== null && kept.roleWorked.FREIGHT) {
        out.km = kept.km;
        out.kmFrom = 'KEPT';
        out.ratePerKg = kept.ratePerKg;
        out.rateKept = true;
        return kept.ratePerKg;
    }
    if (sameParty && !input.retryGaps && kept.roleWorked.FREIGHT) {
        return null;
    }
    const km = resolveKm(input.km);
    if (!km) {
        out.note = 'NO_KM';
        return null;
    }
    out.km = km.km;
    out.kmFrom = km.from;
    const band = matchFreightBand(input.bands, km.km, input.companyId, input.branchId);
    if (!band) {
        out.note = 'NO_BAND';
        return null;
    }
    out.band = { frId: band.frId, fromKm: band.fromKm, toKm: band.toKm };
    out.ratePerKg = band.ratePerKg;
    return band.ratePerKg;
}
function loadRole(input, plans, kept, role, calcType, isActive) {
    const qty = plans.map(() => ZERO);
    const amt = plans.map(() => ZERO);
    const missing = plans.map(() => false);
    const out = {
        calcType,
        on: input.on[role],
        carried: input.carried.has(role),
        amount: ZERO,
        orderAmount: ZERO,
        bags: ZERO,
    };
    if (!isActive) {
        return { out, qty, amt, missing };
    }
    plans.forEach((p, i) => {
        let rate;
        if (p.order) {
            rate = role === 'LOADING' ? p.order.load : p.order.unload;
        }
        else if (keepsLoadRate(input, p, kept, role, calcType)) {
            rate = role === 'LOADING' ? p.stored.loadQty : p.stored.unloadQty;
        }
        else if (!p.allowLoading) {
            rate = ZERO;
        }
        else if (role === 'LOADING' && calcType === 'item_basis') {
            rate = input.prices.get(priceKey(p.line))?.loading ?? ZERO;
        }
        else if (p.kgPerUnit.gt(0)) {
            const row = matchLoadRow(input.loadRows, p.kgPerUnit, input.companyId, input.branchId);
            if (!row)
                missing[i] = true;
            rate = row ? (role === 'LOADING' ? row.load : row.unload) : ZERO;
        }
        else {
            rate = ZERO;
        }
        qty[i] = (0, exports.round3)(rate);
        amt[i] = p.line.qty.gt(0) ? (0, exports.round2)(p.line.qty.mul(qty[i])) : ZERO;
        if (qty[i].gt(0) && p.line.qty.gt(0)) {
            out.bags = out.bags.plus(p.line.qty);
        }
        if (p.order) {
            out.orderAmount = out.orderAmount.plus(amt[i]);
        }
    });
    out.amount = amt.reduce((s, a) => s.plus(a), ZERO);
    return { out, qty, amt, missing };
}
//# sourceMappingURL=bill-auto-charges.js.map