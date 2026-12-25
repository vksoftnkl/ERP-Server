"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.grnRateIssues = grnRateIssues;
exports.grnNoValueIssue = grnNoValueIssue;
exports.grnValueIssues = grnValueIssues;
exports.grnSentValueIssues = grnSentValueIssues;
const client_1 = require("@prisma/client");
const purchase_errors_1 = require("../common/purchase.errors");
const D = (v) => new client_1.Prisma.Decimal(v ?? 0);
const r2 = (v) => v.toDecimalPlaces(2, client_1.Prisma.Decimal.ROUND_HALF_UP);
function grnRateIssues(lines) {
    return lines.filter((l) => {
        const charged = l.charged != null ? D(l.charged) : D(l.received).plus(D(l.damaged));
        return charged.greaterThan(0) && !r2(charged.times(D(l.rate))).greaterThan(0);
    }).map((l) => ({
        code: purchase_errors_1.PUR.GRN_RATE_REQUIRED, level: 'REFUSE', lineNo: l.lineNo, field: `lines.${l.index}.rate`, needsRight: null, params: { line: l.lineNo },
        message: `Line ${l.lineNo} has no rate. Type the rate (the bill can change it later).`,
    }));
}
function grnNoValueIssue(provisional, offbill) {
    if (r2(D(provisional)).plus(r2(D(offbill).abs())).greaterThan(0))
        return null;
    return { code: purchase_errors_1.PUR.GRN_NO_VALUE, level: 'REFUSE', lineNo: null, field: 'lines', needsRight: null,
        message: 'This GRN has nothing to post: no line has a value (received or damaged × rate) and there are no charges. Type the rates, or leave it as a draft.' };
}
function grnValueIssues(lines, provisional, offbill) {
    const rate = grnRateIssues(lines);
    if (rate.length)
        return rate;
    const none = grnNoValueIssue(provisional, offbill);
    return none ? [none] : [];
}
function grnSentValueIssues(dto) {
    const judged = dto.lines.map((l, i) => ({ l, i })).filter(({ l }) => l.excessAction !== 'KEEP_FREE');
    const rate = grnRateIssues(judged.map(({ l, i }) => ({ index: i, lineNo: l.lineNo, received: l.receivedQty, damaged: l.damagedQty, rate: l.rate })));
    if (rate.length)
        return rate;
    const charged = dto.lines.some((l) => D(l.receivedQty).plus(D(l.damagedQty)).greaterThan(0));
    if (charged || dto.charges?.length || dto.header.receivedBy?.length)
        return [];
    const none = grnNoValueIssue(0, 0);
    return none ? [none] : [];
}
//# sourceMappingURL=purchase-grn-value.js.map