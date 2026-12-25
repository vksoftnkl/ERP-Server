"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.resolveLoadingWeight = resolveLoadingWeight;
exports.selectLoadingSlab = selectLoadingSlab;
const client_1 = require("@prisma/client");
const scoped_row_utils_1 = require("./scoped-row.utils");
function resolveLoadingWeight(uomWeight) {
    const weight = new client_1.Prisma.Decimal(uomWeight);
    return weight.gt(0) ? weight : null;
}
function selectLoadingSlab(slabs, companyId, branchId) {
    return (0, scoped_row_utils_1.pickScopedRow)(slabs, companyId, branchId, {
        companyId: (slab) => slab.ilcCompId,
        branchId: (slab) => slab.ilcBranchId,
    });
}
//# sourceMappingURL=loading-charge.utils.js.map