"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CLOCK_ERR = void 0;
exports.clockForbidden = clockForbidden;
exports.clockUnprocessable = clockUnprocessable;
const common_1 = require("@nestjs/common");
const module_shared_utils_1 = require("../../common/utils/module-shared.utils");
const auth_error_codes_1 = require("../auth/types/auth-error-codes");
exports.CLOCK_ERR = {
    SKEW: auth_error_codes_1.AuthErrorCode.CLOCK_SKEW,
    BEHIND_LAST_ENTRY: 'TXN_CLOCK_BEHIND_LAST_ENTRY',
    RESET_NOT_SUPER_ADMIN: 'CLOCK_RESET_NOT_SUPER_ADMIN',
    RESET_REASON_REQUIRED: 'CLOCK_RESET_REASON_REQUIRED',
};
function clockForbidden(message, detail) {
    throw new common_1.ForbiddenException((0, module_shared_utils_1.buildErrorResponse)(message, [detail]));
}
function clockUnprocessable(message, detail) {
    throw new common_1.UnprocessableEntityException((0, module_shared_utils_1.buildErrorResponse)(message, [detail]));
}
//# sourceMappingURL=clock.errors.js.map