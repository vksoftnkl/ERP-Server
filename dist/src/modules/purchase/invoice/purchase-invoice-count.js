"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.LIVE_COUNT = void 0;
exports.judgeCountLine = judgeCountLine;
exports.countView = countView;
exports.countIssueMessage = countIssueMessage;
const client_1 = require("@prisma/client");
exports.LIVE_COUNT = {
    REQUIRED: 'PUR_COUNT_REQUIRED',
    INVALID: 'PUR_COUNT_INVALID',
    DEAD_MISMATCH: 'PUR_COUNT_DEAD_MISMATCH',
    KG_PER_COUNT: 'PUR_COUNT_KG_OUTSIDE',
    ROAD_LOSS: 'PUR_COUNT_ROAD_LOSS',
    MISSING: 'PUR_COUNT_MISSING',
    SENT_KG: 'PUR_COUNT_SENT_KG',
    REASON_MISSING: 'PUR_COUNT_REASON_MISSING',
};
const whole = (n) => Number.isInteger(n) && n >= 0;
function judgeCountLine(l, kgCheck) {
    const issues = [];
    const billedCount = l.billedCount ?? null;
    const damagedCount = l.damagedCount ?? 0;
    const roadLossPct = l.billed.isZero() ? new client_1.Prisma.Decimal(0) : l.short.times(100).dividedBy(l.billed);
    const out = (receivedCount, missingCount, kgPerCount) => ({ billedCount, receivedCount, damagedCount: billedCount === null ? null : damagedCount, missingCount, kgPerCount, roadLossPct, issues });
    if (!billedCount && !(damagedCount || l.receivedCount)) {
        issues.push({ code: exports.LIVE_COUNT.REQUIRED, level: 'REFUSE', field: 'billedCount', params: {} });
        return out(null, 0, null);
    }
    const receivedCount = l.receivedCount ?? (billedCount ?? 0) - damagedCount;
    if (!billedCount || !whole(billedCount) || !whole(damagedCount) || !whole(receivedCount) || receivedCount + damagedCount > billedCount) {
        issues.push({ code: exports.LIVE_COUNT.INVALID, level: 'REFUSE', field: 'receivedCount',
            params: { billed: String(billedCount ?? 0), received: String(Math.max(receivedCount, 0)), dead: String(damagedCount) } });
        return out(receivedCount, 0, null);
    }
    if (damagedCount > 0 !== l.damaged.greaterThan(0)) {
        issues.push({ code: exports.LIVE_COUNT.DEAD_MISMATCH, level: 'REFUSE', field: damagedCount > 0 ? 'damagedQty' : 'damagedCount', params: {} });
    }
    const kgPerCount = l.billed.times(l.toBaseFactor).dividedBy(billedCount);
    if ((l.minKg && kgPerCount.lessThan(l.minKg)) || (l.maxKg && kgPerCount.greaterThan(l.maxKg))) {
        issues.push({ code: exports.LIVE_COUNT.KG_PER_COUNT, level: kgCheck, field: 'billedCount',
            params: { kg: kgPerCount.toFixed(3), limits: l.minKg && l.maxKg ? `${l.minKg.toFixed(3)} to ${l.maxKg.toFixed(3)}` : l.minKg ? `${l.minKg.toFixed(3)} or more` : `${l.maxKg.toFixed(3)} or less` } });
    }
    if (roadLossPct.greaterThan(l.lossPct ?? 0)) {
        issues.push({ code: exports.LIVE_COUNT.ROAD_LOSS, level: 'WARN', field: 'receivedQty',
            params: { kg: l.short.times(l.toBaseFactor).toFixed(3), pct: roadLossPct.toFixed(1), allowed: (l.lossPct ?? new client_1.Prisma.Decimal(0)).toString() } });
    }
    const missing = billedCount - receivedCount - damagedCount;
    if (missing > 0)
        issues.push({ code: exports.LIVE_COUNT.MISSING, level: 'WARN', field: 'receivedCount', params: { count: missing === 1 ? '1 bird' : `${missing} birds` } });
    return out(receivedCount, missing, kgPerCount);
}
function countView(l) {
    const r = judgeCountLine(l, 'WARN'), has = (code) => r.issues.some((i) => i.code === code);
    return { billed: r.billedCount, received: r.receivedCount, damaged: r.damagedCount, missing: r.missingCount,
        kgPerCount: r.kgPerCount?.toFixed(3) ?? null, kgOutside: has(exports.LIVE_COUNT.KG_PER_COUNT),
        arrivedKgPerCount: r.receivedCount ? l.billed.minus(l.damaged).minus(l.short).times(l.toBaseFactor).dividedBy(r.receivedCount).toFixed(3) : null,
        roadLossKg: l.short.times(l.toBaseFactor).toFixed(3), roadLossPct: r.roadLossPct.toFixed(1),
        allowedPct: (l.lossPct ?? new client_1.Prisma.Decimal(0)).toString(), lossAbove: has(exports.LIVE_COUNT.ROAD_LOSS) };
}
function countIssueMessage(lineNo, item, i) {
    const p = i.params, at = `Line ${lineNo}, ${item}`;
    switch (i.code) {
        case exports.LIVE_COUNT.REQUIRED: return `${at}: enter the number of birds.`;
        case exports.LIVE_COUNT.INVALID: return `${at}: ${p.received} birds received + ${p.dead} dead is more than the ${p.billed} birds sent.`;
        case exports.LIVE_COUNT.DEAD_MISMATCH:
            return i.field === 'damagedQty' ? `${at}: dead birds are entered but no kg in Dmg. Enter the dead kg.` : `${at}: kg is entered in Dmg but no dead birds. Enter the number of dead birds.`;
        case exports.LIVE_COUNT.KG_PER_COUNT:
            return `${at}: ${p.kg} kg a bird. The item allows ${p.limits}. Check the birds and the kg.`;
        case exports.LIVE_COUNT.ROAD_LOSS: return `${at}: road loss ${p.kg} kg is ${p.pct} %, more than the ${p.allowed} % allowed.`;
        default: return `${at}: ${p.count} missing (neither received nor dead).`;
    }
}
//# sourceMappingURL=purchase-invoice-count.js.map