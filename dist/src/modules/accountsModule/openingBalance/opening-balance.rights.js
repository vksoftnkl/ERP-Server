"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.OPENING_BALANCE_MENU_ID = void 0;
exports.openingRowEffect = openingRowEffect;
exports.openingBillEffect = openingBillEffect;
exports.tallyEffect = tallyEffect;
exports.missingSaveRights = missingSaveRights;
exports.assertOpeningSaveRights = assertOpeningSaveRights;
const rights_1 = require("../../../common/posting/rights");
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const opening_balance_utils_1 = require("./opening-balance.utils");
exports.OPENING_BALANCE_MENU_ID = 55;
function textChanged(sent, stored) {
    return sent !== undefined && ((0, module_service_utils_1.normalizeNullableString)(sent) ?? null) !== (stored ?? null);
}
function openingRowEffect(row, existing, tenantId) {
    const amount = (0, opening_balance_utils_1.money)(row.opAmount);
    if (!existing) {
        return amount.isZero() ? 'NONE' : 'ADD';
    }
    if (amount.isZero()) {
        return 'REMOVE';
    }
    const changed = !(0, opening_balance_utils_1.money)(existing.opAmount).equals(amount) ||
        existing.opDrCr !== String(row.opDrCr) ||
        textChanged(row.opRemarks, existing.opRemarks) ||
        (tenantId !== undefined && tenantId !== null && tenantId !== existing.opTenantId);
    return changed ? 'CHANGE' : 'SAME';
}
function openingBillEffect(row, existing) {
    if (!row.ablId) {
        return 'ADD';
    }
    if (!existing) {
        return 'NONE';
    }
    const sentDue = row.ablDueDate ? row.ablDueDate : null;
    const storedDue = (0, opening_balance_utils_1.toDateString)(existing.ablDueDate);
    const fixedPartChanged = row.ablDocRefno.trim() !== existing.ablDocRefno ||
        row.ablDocDate !== (0, opening_balance_utils_1.toDateString)(existing.ablDocDate) ||
        String(row.ablDrCr) !== existing.ablDrCr ||
        !(0, opening_balance_utils_1.money)(row.ablBillAmount).equals((0, opening_balance_utils_1.money)(existing.ablBillAmount));
    if ((0, opening_balance_utils_1.isBillFrozen)(existing)) {
        const changed = fixedPartChanged ||
            (row.ablDueDate !== undefined && sentDue !== storedDue) ||
            (row.ablCreditDays !== undefined && row.ablCreditDays !== null && row.ablCreditDays !== existing.ablCreditDays) ||
            (row.ablGraceDays !== undefined && row.ablGraceDays !== null && row.ablGraceDays !== existing.ablGraceDays) ||
            textChanged(row.ablNarration, existing.ablNarration);
        return changed ? 'CHANGE' : 'SAME';
    }
    const changed = fixedPartChanged ||
        sentDue !== storedDue ||
        (row.ablCreditDays ?? 0) !== existing.ablCreditDays ||
        (row.ablGraceDays ?? 0) !== existing.ablGraceDays ||
        textChanged(row.ablNarration, existing.ablNarration);
    return changed ? 'CHANGE' : 'SAME';
}
function tallyEffect(effects, removedByAbsence) {
    let adds = 0;
    let changes = 0;
    let removes = removedByAbsence;
    for (const effect of effects) {
        if (effect === 'ADD')
            adds += 1;
        else if (effect === 'CHANGE')
            changes += 1;
        else if (effect === 'REMOVE')
            removes += 1;
    }
    return { adds, changes, removes };
}
function missingSaveRights(rights, effect) {
    const needed = [];
    if (effect.adds > 0)
        needed.push('create');
    if (effect.changes > 0)
        needed.push('edit');
    if (effect.removes > 0)
        needed.push('delete');
    if (needed.length === 0) {
        return rights.create || rights.edit ? [] : ['edit'];
    }
    return needed.filter((right) => !rights[right]);
}
const ACTION_VERB = { create: 'add', edit: 'change', delete: 'delete' };
async function assertOpeningSaveRights(client, userId, effect, what) {
    const rights = userId ? await (0, rights_1.loadRights)(client, userId, exports.OPENING_BALANCE_MENU_ID) : { ...rights_1.NO_RIGHTS };
    const missing = missingSaveRights(rights, effect);
    if (missing.length === 0) {
        return;
    }
    const noOp = effect.adds === 0 && effect.changes === 0 && effect.removes === 0;
    const errors = missing.map((right) => {
        const message = noOp
            ? `This user may not save ${what} (menu ${exports.OPENING_BALANCE_MENU_ID}: neither um_can_create nor um_can_edit is granted)`
            : `This user may not ${ACTION_VERB[right]} ${what} (menu ${exports.OPENING_BALANCE_MENU_ID}: ${rights_1.RIGHT_COLUMN[right]} is not granted)`;
        return { field: 'userId', message, code: `OPB_RIGHT_${right.toUpperCase()}` };
    });
    (0, module_service_utils_1.throwForbidden)(errors[0].message, errors);
}
//# sourceMappingURL=opening-balance.rights.js.map