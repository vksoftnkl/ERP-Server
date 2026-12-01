"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.sum = exports.qty6 = exports.rate6 = exports.money = exports.ZERO = exports.D = void 0;
exports.spreadByWeights = spreadByWeights;
exports.ledgerValue = ledgerValue;
exports.pickLots = pickLots;
exports.assignTakes = assignTakes;
exports.expiryCapOf = expiryCapOf;
exports.addDays = addDays;
exports.suggestedExpiry = suggestedExpiry;
exports.expiredOn = expiredOn;
exports.defaultActual = defaultActual;
exports.lossCheck = lossCheck;
exports.usedQtys = usedQtys;
exports.inputCost = inputCost;
exports.madeLineValue = madeLineValue;
exports.emptyBags = emptyBags;
exports.canMake = canMake;
exports.defaultBack = defaultBack;
exports.breakWork = breakWork;
exports.conversionLegs = conversionLegs;
exports.dateInAccYear = dateInAccYear;
exports.qtyText = qtyText;
const client_1 = require("@prisma/client");
const stock_conversion_constants_1 = require("./stock-conversion.constants");
const D = (v) => new client_1.Prisma.Decimal(v ?? 0);
exports.D = D;
exports.ZERO = (0, exports.D)(0);
const HALF_UP = client_1.Prisma.Decimal.ROUND_HALF_UP;
const money = (v) => v.toDecimalPlaces(stock_conversion_constants_1.MONEY_DP, HALF_UP);
exports.money = money;
const rate6 = (v) => v.toDecimalPlaces(stock_conversion_constants_1.RATE_DP, HALF_UP);
exports.rate6 = rate6;
const qty6 = (v) => v.toDecimalPlaces(stock_conversion_constants_1.QTY_DP, HALF_UP);
exports.qty6 = qty6;
const sum = (values) => values.reduce((s, v) => s.plus(v), exports.ZERO);
exports.sum = sum;
function spreadByWeights(total, weights, dp) {
    if (weights.length === 0) {
        return [];
    }
    if (total.isNegative()) {
        return spreadByWeights(total.negated(), weights, dp).map((v) => (v.isZero() ? exports.ZERO : v.negated()));
    }
    const whole = (0, exports.sum)(weights);
    if (!whole.greaterThan(0)) {
        return weights.map((_, i) => (i === 0 ? total : exports.ZERO));
    }
    const shares = weights.map((w) => total.times(w).dividedBy(whole).toDecimalPlaces(dp, HALF_UP));
    const order = weights.map((w, i) => ({ w, i })).sort((a, b) => b.w.comparedTo(a.w) || a.i - b.i).map((x) => x.i);
    const largest = order[0];
    shares[largest] = shares[largest].plus(total.minus((0, exports.sum)(shares)));
    let owed = shares[largest].isNegative() ? shares[largest].negated() : exports.ZERO;
    if (owed.greaterThan(0)) {
        shares[largest] = exports.ZERO;
        for (const i of order.slice(1)) {
            if (!owed.greaterThan(0))
                break;
            const take = client_1.Prisma.Decimal.min(owed, shares[i]);
            shares[i] = shares[i].minus(take);
            owed = owed.minus(take);
        }
    }
    return shares;
}
function ledgerValue(rate, qty) {
    return (0, exports.money)(rate.times(qty));
}
function pickLots(lots, need) {
    const takes = [];
    let left = need;
    lots.forEach((lot, i) => {
        if (!left.greaterThan(0))
            return;
        const last = i === lots.length - 1;
        const take = last ? left : client_1.Prisma.Decimal.min(left, lot.available.greaterThan(0) ? lot.available : exports.ZERO);
        if (!take.greaterThan(0))
            return;
        takes.push({ lotId: lot.lotId, batchNo: lot.batchNo, expiryDate: lot.expiryDate, qty: take, rateWot: lot.rateWot });
        left = left.minus(take);
    });
    return takes;
}
function assignTakes(takes, usedQtys) {
    const pool = takes.map((t) => ({ ...t }));
    let at = 0;
    return usedQtys.map((need) => {
        const splits = [];
        let left = need;
        while (left.greaterThan(0) && at < pool.length) {
            const t = pool[at];
            const take = client_1.Prisma.Decimal.min(left, t.qty);
            if (take.greaterThan(0)) {
                splits.push({ ...t, qty: take });
                t.qty = t.qty.minus(take);
                left = left.minus(take);
            }
            if (!t.qty.greaterThan(0))
                at += 1;
        }
        return splits;
    });
}
function expiryCapOf(takes) {
    let cap = null;
    for (const t of takes) {
        if (t.expiryDate && (!cap || t.expiryDate < cap.expiryDate))
            cap = t;
    }
    return cap;
}
function addDays(isoDay, days) {
    const d = new Date(`${isoDay}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}
function suggestedExpiry(packedOn, shelfDays, cap) {
    const own = shelfDays && shelfDays > 0 ? addDays(packedOn, shelfDays) : null;
    const day = own && cap ? (own < cap ? own : cap) : (own ?? cap);
    return day !== null && day < packedOn ? packedOn : day;
}
function expiredOn(expiryDate, onDay) {
    return !!expiryDate && expiryDate < onDay;
}
function defaultActual(input) {
    return (0, exports.sum)(input.uses.map((u) => u.needed)).plus(input.sameScrap);
}
function lossCheck(input) {
    const needed = (0, exports.sum)(input.uses.map((u) => u.needed));
    const actual = input.actual ?? defaultActual(input);
    const raw = actual.minus(needed).minus(input.sameScrap);
    const belowNeeded = raw.lessThan(0);
    const lossQty = belowNeeded ? exports.ZERO : (0, exports.qty6)(raw);
    const allowedQty = (0, exports.qty6)((0, exports.sum)(input.uses.map((u) => u.needed.times(u.lossPct).dividedBy(100))));
    const pct = (q) => (needed.greaterThan(0) ? q.times(100).dividedBy(needed).toDecimalPlaces(2, HALF_UP) : exports.ZERO);
    const above = lossQty.greaterThan(allowedQty);
    return {
        needed,
        actual,
        lossQty,
        lossPct: pct(lossQty),
        allowedQty,
        allowedPct: pct(allowedQty),
        belowNeeded,
        above,
        excessQty: above ? lossQty.minus(allowedQty) : exports.ZERO,
    };
}
function usedQtys(input) {
    const needed = input.uses.map((u) => u.needed);
    return spreadByWeights(input.actual ?? defaultActual(input), needed, stock_conversion_constants_1.QTY_DP);
}
function inputCost(c) {
    const writtenOffValue = c.writtenOffQty.greaterThan(0) && c.actual.greaterThan(0)
        ? (0, exports.money)(c.writtenOffQty.times(c.outValue).dividedBy(c.actual))
        : exports.ZERO;
    const intoItems = c.outValue.minus(writtenOffValue).minus(c.scrapValue);
    const needed = (0, exports.sum)(c.usesNeeded);
    return {
        writtenOffValue,
        scrapValue: c.scrapValue,
        intoItems,
        useValues: spreadByWeights(intoItems, c.usesNeeded, stock_conversion_constants_1.MONEY_DP),
        useScrap: spreadByWeights(c.scrapValue, c.usesNeeded, stock_conversion_constants_1.MONEY_DP),
        useWrittenOff: spreadByWeights(writtenOffValue, c.usesNeeded, stock_conversion_constants_1.MONEY_DP),
        perUnitMade: needed.greaterThan(0) ? (0, exports.rate6)(intoItems.dividedBy(needed)) : exports.ZERO,
        costRate: c.actual.greaterThan(0) ? (0, exports.rate6)(c.outValue.dividedBy(c.actual)) : exports.ZERO,
    };
}
function madeLineValue(fromInputs, packingRate, qty) {
    const packing = (0, exports.money)(packingRate.times(qty));
    const wanted = fromInputs.plus(packing);
    const costRate = qty.greaterThan(0) ? (0, exports.rate6)(wanted.dividedBy(qty)) : exports.ZERO;
    const value = ledgerValue(costRate, qty);
    return { fromInputs, packingValue: value.minus(fromInputs), value, costRate };
}
function emptyBags(actual, bigFactor) {
    if (!bigFactor || !bigFactor.greaterThan(1))
        return 0;
    return actual.dividedBy(bigFactor).floor().toNumber();
}
function canMake(line, haveOf, totalNeedOf) {
    let best = null;
    for (const u of line.uses) {
        if (!u.per1.greaterThan(0))
            continue;
        const room = haveOf(u.inputItemId).minus(totalNeedOf(u.inputItemId).minus(u.needed));
        const n = room.lessThan(0) ? exports.ZERO : room.dividedBy(u.per1).floor();
        best = best === null || n.lessThan(best) ? n : best;
    }
    return best ?? exports.ZERO;
}
function defaultBack(per1, broken, takes) {
    let left = (0, exports.qty6)(per1.times(broken));
    const out = [];
    for (let i = takes.length - 1; i >= 0 && left.greaterThan(0); i -= 1) {
        const t = takes[i];
        const q = i === 0 ? left : client_1.Prisma.Decimal.min(left, t.qty);
        if (q.greaterThan(0))
            out.push({ lotId: t.lotId, qty: q, rateWot: t.rateWot });
        left = left.minus(q);
    }
    return out;
}
function breakWork(outValue, scrapValue, rows) {
    let work = rows.map((r) => ({ rateWot: r.rateWot, value: ledgerValue(r.rateWot, r.back) }));
    let backValue = (0, exports.sum)(work.map((w) => w.value));
    const room = client_1.Prisma.Decimal.max(outValue.minus(scrapValue), exports.ZERO);
    let scaled = false;
    if (backValue.greaterThan(room) && backValue.greaterThan(0)) {
        scaled = true;
        const factor = room.dividedBy(backValue);
        work = rows.map((r) => {
            const rate = r.rateWot.times(factor).toDecimalPlaces(stock_conversion_constants_1.RATE_DP, client_1.Prisma.Decimal.ROUND_DOWN);
            return { rateWot: rate, value: ledgerValue(rate, r.back) };
        });
        backValue = (0, exports.sum)(work.map((w) => w.value));
        for (let guard = 0; guard < 5 && backValue.greaterThan(room); guard += 1) {
            let k = 0;
            work.forEach((w, i) => {
                if (w.value.greaterThan(work[k].value))
                    k = i;
            });
            const r = rows[k];
            if (!r.back.greaterThan(0))
                break;
            const target = work[k].value.minus(backValue.minus(room));
            const rate = client_1.Prisma.Decimal.max(target, exports.ZERO).dividedBy(r.back).toDecimalPlaces(stock_conversion_constants_1.RATE_DP, client_1.Prisma.Decimal.ROUND_DOWN);
            work[k] = { rateWot: rate, value: ledgerValue(rate, r.back) };
            backValue = (0, exports.sum)(work.map((w) => w.value));
        }
    }
    return { rows: work, backValue, writtenOff: client_1.Prisma.Decimal.max(outValue.minus(backValue).minus(scrapValue), exports.ZERO), scaled };
}
function conversionLegs(packing, writtenOff) {
    const signed = [
        [stock_conversion_constants_1.SCV_LEDGER_ROLES.INVENTORY, packing.minus(writtenOff)],
        [stock_conversion_constants_1.SCV_LEDGER_ROLES.PACKING_LOSS, writtenOff],
        [stock_conversion_constants_1.SCV_LEDGER_ROLES.PACKING_CHARGES, packing.negated()],
    ];
    const dr = signed.filter(([, v]) => v.greaterThan(0)).map(([role, v]) => ({ role, drCr: 'DR', amount: v }));
    const cr = signed.filter(([, v]) => v.lessThan(0)).map(([role, v]) => ({ role, drCr: 'CR', amount: v.negated() }));
    return [...dr, ...cr];
}
function dateInAccYear(isoDay, accYear) {
    const m = /^(\d{4})-(\d{4})$/.exec(accYear.trim());
    if (!m)
        return false;
    return isoDay >= `${m[1]}-04-01` && isoDay <= `${m[2]}-03-31`;
}
function qtyText(v) {
    return v.toDecimalPlaces(3, HALF_UP).toFixed();
}
//# sourceMappingURL=stock-conversion.rules.js.map