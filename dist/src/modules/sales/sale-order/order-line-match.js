"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.matchOrderLines = matchOrderLines;
const client_1 = require("@prisma/client");
const same = (now, was, places) => now === undefined ||
    new client_1.Prisma.Decimal(now || 0)
        .toDecimalPlaces(places)
        .eq(new client_1.Prisma.Decimal(was ?? 0).toDecimalPlaces(places));
const sameText = (now, was) => now === undefined || (now ?? '').trim() === (was ?? '').trim();
const milli = (v) => BigInt(new client_1.Prisma.Decimal(v || 0).times(1000).toDecimalPlaces(0).toFixed(0));
const FIELDS = 5;
function alikeness(r, l) {
    return [
        same(r.soiOrderQty, l.soiOrderQty, 3) &&
            same(r.soiCaseQty, l.soiCaseQty, 3) &&
            same(r.soiLengthQty, l.soiLengthQty, 3),
        same(r.soiRate, l.soiRate, 4),
        same(r.soiItemDiscPerc, l.soiItemDiscPerc, 4) &&
            same(r.soiItemDiscQty, l.soiItemDiscQty, 3) &&
            same(r.soiSplDiscPerc, l.soiSplDiscPerc, 4) &&
            same(r.soiSplDiscQty, l.soiSplDiscQty, 3),
        same(r.soiItemDiscAmt, l.soiItemDiscAmt, 2) && same(r.soiSplDiscAmt, l.soiSplDiscAmt, 2),
        sameText(r.soiGodownId, l.soiGodownId) &&
            sameText(r.soiSize, l.soiSize) &&
            sameText(r.soiRemarks, l.soiRemarks),
    ].filter(Boolean).length;
}
function matchOrderLines(stored, sent, refused) {
    const size = Math.max(stored.length, sent.length);
    if (stored.length === 0 || sent.length === 0) {
        return new Map();
    }
    const n = BigInt(size);
    const gaps = stored.map(({ line }) => sent.map(({ row }) => {
        const gap = milli(row.soiOrderQty ?? line.soiOrderQty) - milli(line.soiOrderQty);
        return gap < 0n ? -gap : gap;
    }));
    const widest = gaps.flat().reduce((a, b) => (b > a ? b : a), 0n);
    const number = n * n * n + 1n;
    const gap = number * (n + 1n);
    const unlike = gap * (n * widest + 1n);
    const changed = unlike * (n * BigInt(FIELDS) + 1n);
    const refusal = changed * (n + 1n);
    const cost = Array.from({ length: size }, (_, i) => Array.from({ length: size }, (__, j) => {
        const s = stored[i];
        const r = sent[j];
        if (!s) {
            return 0n;
        }
        if (!r) {
            return (s.taken ? refusal : 0n) + changed + unlike * BigInt(FIELDS);
        }
        const alike = alikeness(r.row, s.line);
        return ((s.taken && refused(r.row, s.line) ? refusal : 0n) +
            (alike === FIELDS ? 0n : changed) +
            unlike * BigInt(FIELDS - alike) +
            gap * gaps[i][j] +
            (r.lineNo === s.line.soiLineNo ? 0n : number) +
            BigInt((i - j) * (i - j)));
    }));
    const out = new Map();
    cheapestPairs(cost).forEach((j, i) => {
        if (stored[i] && sent[j]) {
            out.set(stored[i].line.soiId, sent[j].row);
        }
    });
    return out;
}
function cheapestPairs(cost) {
    const n = cost.length;
    const rowPrice = new Array(n + 1).fill(0n);
    const colPrice = new Array(n + 1).fill(0n);
    const rowOf = new Array(n + 1).fill(0);
    for (let i = 1; i <= n; i++) {
        const least = new Array(n + 1).fill(null);
        const from = new Array(n + 1).fill(0);
        const done = new Array(n + 1).fill(false);
        let at = 0;
        rowOf[0] = i;
        do {
            done[at] = true;
            const row = rowOf[at];
            let step = null;
            let next = 0;
            for (let j = 1; j <= n; j++) {
                if (done[j]) {
                    continue;
                }
                const extra = cost[row - 1][j - 1] - rowPrice[row] - colPrice[j];
                const known = least[j];
                if (known === null || extra < known) {
                    least[j] = extra;
                    from[j] = at;
                }
                const best = least[j];
                if (step === null || best < step) {
                    step = best;
                    next = j;
                }
            }
            const by = step ?? 0n;
            for (let j = 0; j <= n; j++) {
                if (done[j]) {
                    rowPrice[rowOf[j]] += by;
                    colPrice[j] -= by;
                }
                else if (least[j] !== null) {
                    least[j] = least[j] - by;
                }
            }
            at = next;
        } while (rowOf[at] !== 0);
        do {
            const back = from[at];
            rowOf[at] = rowOf[back];
            at = back;
        } while (at !== 0);
    }
    const out = new Array(n).fill(0);
    for (let j = 1; j <= n; j++) {
        out[rowOf[j] - 1] = j - 1;
    }
    return out;
}
//# sourceMappingURL=order-line-match.js.map