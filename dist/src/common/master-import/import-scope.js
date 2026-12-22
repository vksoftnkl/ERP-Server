"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.isLiveBranchOf = isLiveBranchOf;
exports.assertImportAllowed = assertImportAllowed;
const rights_1 = require("../posting/rights");
const module_shared_utils_1 = require("../utils/module-shared.utils");
const auth_error_codes_1 = require("../../modules/auth/types/auth-error-codes");
async function isLiveBranchOf(client, companyId, branchId) {
    const [row] = await client.$queryRaw `
    SELECT EXISTS (
             SELECT 1 FROM public.branch_master
              WHERE br_id = ${branchId}::uuid AND br_comp_id = ${companyId}::uuid
                AND br_is_deleted = false
           ) AS "ok"`;
    return row?.ok === true;
}
async function assertImportAllowed(client, input) {
    await (0, rights_1.assertMenuRight)(client, {
        userId: input.userId,
        menuId: input.menuId,
        right: input.right,
        codePrefix: input.codePrefix,
        action: input.action,
    });
    const work = input.workCompanyId;
    if (!work || work.toLowerCase() !== input.companyId.toLowerCase()) {
        (0, module_shared_utils_1.throwForbidden)('Another company', [
            {
                field: 'companyId',
                code: auth_error_codes_1.AuthErrorCode.COMPANY_NOT_ALLOWED,
                message: work
                    ? `Company ${input.companyId} is not the company this login works in (${work})`
                    : 'This login works in no company (no home company, and none picked at login)',
            },
        ]);
    }
    if (!(await isLiveBranchOf(client, input.companyId, input.branchId))) {
        (0, module_shared_utils_1.throwForbidden)("Another company's branch", [
            {
                field: 'branchId',
                code: auth_error_codes_1.AuthErrorCode.BRANCH_NOT_ALLOWED,
                message: `Branch ${input.branchId} is not a live branch of company ${input.companyId}`,
            },
        ]);
    }
}
//# sourceMappingURL=import-scope.js.map