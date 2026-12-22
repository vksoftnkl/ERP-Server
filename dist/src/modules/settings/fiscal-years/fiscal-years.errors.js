"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.FY_ERR = void 0;
exports.fyForbidden = fyForbidden;
exports.fyUnprocessable = fyUnprocessable;
exports.fyConflict = fyConflict;
const common_1 = require("@nestjs/common");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
exports.FY_ERR = {
    RIGHT: 'FY_START_RIGHT',
    TOO_EARLY: 'FY_START_TOO_EARLY',
    NEXT_EXISTS: 'FY_NEXT_EXISTS',
    ON_LIVE: 'FY_START_ON_LIVE',
};
function fyForbidden(message, detail) {
    throw new common_1.ForbiddenException((0, module_shared_utils_1.buildErrorResponse)(message, [detail]));
}
function fyUnprocessable(message, detail) {
    throw new common_1.UnprocessableEntityException((0, module_shared_utils_1.buildErrorResponse)(message, [detail]));
}
function fyConflict(message, detail) {
    throw new common_1.ConflictException((0, module_shared_utils_1.buildErrorResponse)(message, [detail]));
}
//# sourceMappingURL=fiscal-years.errors.js.map