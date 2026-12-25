"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.assertWorkCompany = assertWorkCompany;
const common_1 = require("@nestjs/common");
const auth_error_codes_1 = require("../../auth/types/auth-error-codes");
const purchase_errors_1 = require("../common/purchase.errors");
function assertWorkCompany(ctx, companyId, field = 'companyId') {
    const work = ctx.getCompanyId();
    if (work && work.toLowerCase() === companyId.toLowerCase())
        return;
    (0, purchase_errors_1.purRefuse)(work ? `Company ${companyId} is not the company this login works in (${work}).`
        : 'This login works in no company (no home company, and none picked at login).', auth_error_codes_1.AuthErrorCode.COMPANY_NOT_ALLOWED, work ? field : 'usrCompanyId', common_1.HttpStatus.FORBIDDEN);
}
//# sourceMappingURL=bill-read.company.js.map