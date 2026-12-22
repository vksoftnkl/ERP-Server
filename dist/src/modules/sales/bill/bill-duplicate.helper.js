"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BILL_REFNO_INDEX = void 0;
exports.recordBillNoAttempt = recordBillNoAttempt;
exports.billNoAttemptOf = billNoAttemptOf;
exports.billDuplicateTargetKind = billDuplicateTargetKind;
exports.isBillNoClash = isBillNoClash;
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
exports.BILL_REFNO_INDEX = 'ux_sb_bill_refno';
const BILL_REFNO_CHILD_INDEX = /^sale_bill_\d{4}_\d{4}_sb_company_id_sb_branch_id_sb_acc_year_/;
const ATTEMPTS = new WeakMap();
function recordBillNoAttempt(error, attempt) {
    if (typeof error === 'object' && error !== null && (0, module_shared_utils_1.isUniqueConstraintError)(error)) {
        ATTEMPTS.set(error, attempt);
    }
}
function billNoAttemptOf(error) {
    return typeof error === 'object' && error !== null ? (ATTEMPTS.get(error) ?? null) : null;
}
function billDuplicateTargetKind(target) {
    const text = (target ?? '').trim();
    if (!text) {
        return 'UNKNOWN';
    }
    const lower = text.toLowerCase();
    if (lower === exports.BILL_REFNO_INDEX || lower.includes('sb_bill_refno') || lower.includes('sbbillrefno')) {
        return 'BILL_NO';
    }
    return text.includes(',') ? 'OTHER' : 'INDEX';
}
async function isBillNoClash(error, lookups) {
    if (!(0, module_shared_utils_1.isUniqueConstraintError)(error)) {
        return false;
    }
    const target = (0, module_shared_utils_1.violatedConstraintOf)(error);
    const kind = billDuplicateTargetKind(target);
    if (kind === 'BILL_NO') {
        return true;
    }
    if (kind === 'OTHER') {
        return false;
    }
    if (kind === 'INDEX' && target) {
        const name = target.trim();
        const parent = await lookups.parentIndexOf(name);
        if (parent !== null) {
            return parent === exports.BILL_REFNO_INDEX;
        }
        if (BILL_REFNO_CHILD_INDEX.test(name)) {
            return true;
        }
    }
    const attempt = billNoAttemptOf(error);
    return attempt !== null && (await lookups.billNoIsLive(attempt));
}
//# sourceMappingURL=bill-duplicate.helper.js.map