"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.gstBillState = gstBillState;
exports.costWotUnitOf = costWotUnitOf;
exports.piecesOf = piecesOf;
exports.cessShareOf = cessShareOf;
exports.costInclRaw = costInclRaw;
exports.costInclOf = costInclOf;
exports.chargeShareOf = chargeShareOf;
exports.rateFromCostIncl = rateFromCostIncl;
exports.solveTypedCostIncl = solveTypedCostIncl;
const client_1 = require("@prisma/client");
const purchase_calc_1 = require("../common/purchase-calc");
const purchase_price_step_rules_1 = require("../../stocks/selling-price-bulk/purchase-price-step.rules");
const D = (v) => new client_1.Prisma.Decimal(v ?? 0);
const HUNDRED = D(100);
function gstBillState(taxMode, sent, fromSisterSale, stored = null) {
    if (taxMode !== 'REGULAR') {
        return { gstBill: false, locked: 'SUPPLIER', refuse: false };
    }
    if (fromSisterSale) {
        return { gstBill: true, locked: 'SISTER_SALE', refuse: sent === false };
    }
    return { gstBill: (sent ?? stored ?? true) !== false, locked: null, refuse: false };
}
function costWotUnitOf(landedPerBase, factor) {
    const f = D(factor);
    return landedPerBase.times(f).toDecimalPlaces((0, purchase_price_step_rules_1.reliableDecimals)(f), client_1.Prisma.Decimal.ROUND_HALF_UP);
}
function piecesOf(billedQty, receivedQty, damagedQty, freeQty) {
    const billed = D(billedQty), dmg = D(damagedQty);
    const recd = receivedQty === undefined || receivedQty === null ? client_1.Prisma.Decimal.max(billed.minus(dmg), 0) : D(receivedQty);
    return recd.plus(dmg).plus(D(freeQty));
}
function cessShareOf(cessPerUnit, billedQty, pieces) {
    const p = D(pieces);
    return p.greaterThan(0) ? D(cessPerUnit).times(D(billedQty)).dividedBy(p) : D(cessPerUnit);
}
function costInclRaw(wotUnit, gstPct, cessPct, cessShare, itcClass) {
    const gst = D(gstPct), cess = D(cessPct), perUnit = D(cessShare);
    if (itcClass === 'INELIGIBLE' || itcClass === 'BLOCKED_17_5' || (gst.isZero() && cess.isZero() && perUnit.isZero())) {
        return wotUnit;
    }
    return wotUnit.times(HUNDRED.plus(gst).plus(cess)).dividedBy(HUNDRED).plus(perUnit);
}
function costInclOf(wotUnit, gstPct, cessPct, cessShare, itcClass) {
    return costInclRaw(wotUnit, gstPct, cessPct, cessShare, itcClass).toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP);
}
function chargeShareOf(args) {
    const p = D(args.pieces);
    if (!p.greaterThan(0))
        return D(0);
    const own = D(args.netGross).dividedBy(p).times(HUNDRED.plus(D(args.gstPct)).plus(D(args.cessPct))).dividedBy(HUNDRED)
        .plus(cessShareOf(args.cessPerUnit, args.billedQty, p));
    return D(args.shown).minus(own);
}
function rateFromCostIncl(args) {
    const billed = D(args.billedQty);
    const pieces = piecesOf(billed, args.receivedQty, args.damagedQty, args.freeQty);
    if (!billed.greaterThan(0) || !pieces.greaterThan(0))
        return null;
    const div = HUNDRED.plus(D(args.gstPct)).plus(D(args.cessPct)).dividedBy(HUNDRED);
    const wot = D(args.costIncl).minus(D(args.chargeShare)).minus(cessShareOf(args.cessPerUnit, billed, pieces)).dividedBy(div);
    const afterSch = wot.times(pieces).plus(D(args.extraDiscAmt));
    let afterDisc;
    if (!D(args.schPct).isZero()) {
        const s = D(1).minus(D(args.schPct).dividedBy(HUNDRED));
        if (!s.greaterThan(0))
            return null;
        afterDisc = afterSch.dividedBy(s);
    }
    else {
        afterDisc = afterSch.plus(!D(args.schPerQty).isZero() ? billed.times(D(args.schPerQty)) : D(args.schAmt));
    }
    let gross;
    if (!D(args.discPct).isZero()) {
        const d = D(1).minus(D(args.discPct).dividedBy(HUNDRED));
        if (!d.greaterThan(0))
            return null;
        gross = afterDisc.dividedBy(d);
    }
    else {
        gross = afterDisc.plus(!D(args.discPerQty).isZero() ? billed.times(D(args.discPerQty)) : D(args.discAmt));
    }
    const rate = gross.dividedBy(billed).toDecimalPlaces(4, client_1.Prisma.Decimal.ROUND_HALF_UP);
    return rate.greaterThan(0) ? rate : null;
}
function solveTypedCostIncl(calcIn, lines, billTaxed, linesIn) {
    let calc = (0, purchase_calc_1.calcPurchase)(calcIn);
    const typedAt = lines.map((l, i) => (l.costIncl !== undefined && l.costIncl !== null && l.costIncl > 0 ? i : -1)).filter((i) => i >= 0);
    for (let pass = 0; typedAt.length && pass < 4; pass++) {
        let moved = false;
        for (const i of typedAt) {
            const l = lines[i], o = calc.lines[i], ci = calcIn.lines[i];
            const pieces = piecesOf(l.billedQty, l.receivedQty, l.damagedQty, l.freeQty);
            if (!pieces.greaterThan(0))
                continue;
            const taxed = billTaxed && !(o.itcClass === 'COMPOSITION' || o.itcClass === 'UNREGISTERED' || o.itcClass === 'RCM');
            const gstPct = taxed ? o.gstPct : D(0), cessPct = taxed ? D(ci.cessPct) : D(0), cessPerUnit = taxed ? D(ci.cessPerUnit) : D(0);
            const shown = costInclRaw(o.landedValue.dividedBy(pieces), gstPct, cessPct, cessShareOf(cessPerUnit, l.billedQty, pieces), o.itcClass);
            if (pass > 0 && shown.minus(D(l.costIncl)).abs().lessThan('0.005'))
                continue;
            const rate = rateFromCostIncl({
                costIncl: l.costIncl, gstPct, cessPct, cessPerUnit,
                billedQty: l.billedQty, receivedQty: l.receivedQty, damagedQty: l.damagedQty, freeQty: l.freeQty,
                discPct: l.discPct, discPerQty: l.discPerQty, discAmt: l.discAmt, schPct: l.schPct, schPerQty: l.schPerQty, schAmt: l.schAmt,
                extraDiscAmt: l.extraDiscAmt,
                chargeShare: chargeShareOf({ shown, netGross: o.netGross, gstPct, cessPct, cessPerUnit, billedQty: l.billedQty, pieces }),
            });
            if (rate !== null && !rate.equals(D(l.rate))) {
                l.rate = Number(rate);
                moved = true;
            }
        }
        if (!moved)
            break;
        calcIn.lines = linesIn();
        calc = (0, purchase_calc_1.calcPurchase)(calcIn);
    }
    return calc;
}
//# sourceMappingURL=purchase-invoice-cost.js.map