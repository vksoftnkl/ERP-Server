"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BRANCH_HEADER = exports.COMPANY_HEADER = void 0;
exports.mayPickCompany = mayPickCompany;
exports.resolveHeaderScope = resolveHeaderScope;
const common_1 = require("@nestjs/common");
const user_administration_enum_1 = require("../../settings/userAdministration/types/user-administration.enum");
const auth_error_codes_1 = require("../types/auth-error-codes");
exports.COMPANY_HEADER = 'x-company-id';
exports.BRANCH_HEADER = 'x-branch-id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PICKING_ROLES = new Set([user_administration_enum_1.UserType.SUPER_ADMIN, user_administration_enum_1.UserType.ADMIN].map(roleKey));
function roleKey(role) {
    return role.trim().replace(/[\s_]+/g, ' ').toUpperCase();
}
function mayPickCompany(userType) {
    return typeof userType === 'string' && PICKING_ROLES.has(roleKey(userType));
}
async function resolveHeaderScope(client, token, headers) {
    if (token.company_id || !mayPickCompany(token.user_type)) {
        return null;
    }
    const companyId = headerValue(headers[exports.COMPANY_HEADER]);
    const branchId = headerValue(headers[exports.BRANCH_HEADER]);
    if (companyId === null && branchId === null) {
        return null;
    }
    const counterBranch = token.branch_id || null;
    if (companyId === null) {
        if (counterBranch) {
            return null;
        }
        refuseBranch('X-Branch-Id was sent without X-Company-Id: send the company the branch is of');
    }
    if (!UUID.test(companyId)) {
        refuseCompany('X-Company-Id is not a company id (a uuid)');
    }
    const pickBranch = branchId !== null && !counterBranch;
    if (pickBranch && !UUID.test(branchId)) {
        refuseBranch('X-Branch-Id is not a branch id (a uuid)');
    }
    const [company, branch, counter] = await Promise.all([
        client.company.findFirst({
            where: { compId: companyId, compIsActive: true, compIsDeleted: false },
            select: { compId: true },
        }),
        pickBranch
            ? client.branchMaster.findFirst({
                where: { brId: branchId, brCompId: companyId, brIsActive: true, brIsDeleted: false },
                select: { brId: true },
            })
            : Promise.resolve(null),
        counterBranch
            ? client.branchMaster.findFirst({
                where: { brId: counterBranch, brCompId: companyId },
                select: { brId: true },
            })
            : Promise.resolve(null),
    ]);
    if (!company) {
        refuseCompany(`You may not work in company ${companyId}: it is not an active company`);
    }
    if (counterBranch && !counter) {
        refuseCompany(`You may not work in company ${companyId} at this counter: its branch ${counterBranch} is of another company`);
    }
    if (pickBranch && !branch) {
        refuseBranch(`You may not work in branch ${branchId}: it is not an active branch of company ${companyId}`);
    }
    return { companyId: company.compId, branchId: branch?.brId ?? null };
}
function headerValue(value) {
    const text = (Array.isArray(value) ? value.join(',') : (value ?? '')).trim();
    return text.length > 0 ? text : null;
}
function refuseCompany(message) {
    throw new common_1.ForbiddenException((0, auth_error_codes_1.authErrorBody)(message, exports.COMPANY_HEADER, auth_error_codes_1.AuthErrorCode.COMPANY_NOT_ALLOWED));
}
function refuseBranch(message) {
    throw new common_1.ForbiddenException((0, auth_error_codes_1.authErrorBody)(message, exports.BRANCH_HEADER, auth_error_codes_1.AuthErrorCode.BRANCH_NOT_ALLOWED));
}
//# sourceMappingURL=header-scope.js.map