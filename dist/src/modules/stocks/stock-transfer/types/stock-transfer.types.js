"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GODOWN_TRANSFER_SCOPE_SQL = exports.TRANSFER_LINK_SRC_DOC_TYPE = exports.TRANSFER_LINK_SRC_MODULE = void 0;
exports.transferKindOf = transferKindOf;
const client_1 = require("@prisma/client");
exports.TRANSFER_LINK_SRC_MODULE = 'STOCK';
exports.TRANSFER_LINK_SRC_DOC_TYPE = 'STOCK_VOUCHER';
function transferKindOf(toBranchId, branchId) {
    return toBranchId && toBranchId.toLowerCase() !== (branchId ?? '').toLowerCase()
        ? 'BRANCH'
        : 'GODOWN';
}
exports.GODOWN_TRANSFER_SCOPE_SQL = client_1.Prisma.sql `AND NOT (svh.svh_to_branch_id IS NOT NULL AND svh.svh_to_branch_id <> svh.svh_branch_id)`;
//# sourceMappingURL=stock-transfer.types.js.map