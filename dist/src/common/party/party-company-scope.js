"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.partyScopeCompany = partyScopeCompany;
exports.inPartyScope = inPartyScope;
exports.assertInPartyScope = assertInPartyScope;
function partyScopeCompany(tokenCompanyId, requestedCompanyId, refuse) {
    const token = tokenCompanyId?.trim().toLowerCase() || null;
    const requested = requestedCompanyId?.trim().toLowerCase() || null;
    if (token && requested && token !== requested) {
        refuse('companyId', `companyId ${requested} is not the login company ${token}`);
    }
    return token ?? requested;
}
function inPartyScope(rowCompanyId, scope) {
    if (!scope || !rowCompanyId) {
        return true;
    }
    return rowCompanyId.toLowerCase() === scope;
}
function assertInPartyScope(rowCompanyId, scope, refuse, field, what) {
    if (!inPartyScope(rowCompanyId, scope)) {
        refuse(field, `${what} belongs to company ${String(rowCompanyId)}, not ${String(scope)}`);
    }
}
//# sourceMappingURL=party-company-scope.js.map