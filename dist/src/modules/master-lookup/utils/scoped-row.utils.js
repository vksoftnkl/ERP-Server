"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.pickScopedRow = pickScopedRow;
const client_1 = require("@prisma/client");
function pickScopedRow(rows, companyId, branchId, shape) {
    let best = null;
    let bestScore = -1;
    for (const row of rows) {
        const score = (shape.companyId(row) === companyId ? 2 : 0) + (shape.branchId(row) === branchId ? 1 : 0);
        if (best === null ||
            score > bestScore ||
            (score === bestScore && shape.band && isTighter(row, best, shape.band))) {
            best = row;
            bestScore = score;
        }
    }
    return best;
}
function isTighter(row, best, band) {
    const from = (r) => new client_1.Prisma.Decimal(band.from(r));
    const width = (r) => new client_1.Prisma.Decimal(band.to(r)).minus(from(r));
    const byWidth = width(row).cmp(width(best));
    return byWidth !== 0 ? byWidth < 0 : from(row).lt(from(best));
}
//# sourceMappingURL=scoped-row.utils.js.map