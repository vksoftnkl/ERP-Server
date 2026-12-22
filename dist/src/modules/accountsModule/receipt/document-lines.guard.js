"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.documentMovesMoney = documentMovesMoney;
exports.assertDocumentHasLines = assertDocumentHasLines;
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const acc_error_codes_1 = require("./types/acc-error-codes");
function documentMovesMoney(vouchers) {
    return vouchers.some((voucher) => !voucher.totalDebit.isZero() || !voucher.totalCredit.isZero());
}
function assertDocumentHasLines(document, refno, vouchers) {
    if (documentMovesMoney(vouchers)) {
        return;
    }
    const name = refno ?? `this ${document}`;
    (0, module_service_utils_1.throwAccountsBadRequest)(`The ${document} has no ledger lines`, [
        {
            field: 'avhVoucherId',
            code: acc_error_codes_1.ACC.NO_LINES,
            message: `${name} moves no money: none of its ${vouchers.length} voucher(s) has a ledger line ` +
                `(debit 0.00, credit 0.00). A ${document} with nothing to post is refused.`,
        },
    ]);
}
//# sourceMappingURL=document-lines.guard.js.map