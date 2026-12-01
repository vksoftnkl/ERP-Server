"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.StickerRefusal = void 0;
exports.stickerStatusOf = stickerStatusOf;
exports.refuseSticker = refuseSticker;
exports.throwRefusal = throwRefusal;
const common_1 = require("@nestjs/common");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
const sticker_error_codes_1 = require("./types/sticker-error-codes");
const FORBIDDEN = new Set([
    sticker_error_codes_1.STICKER_ERROR.RIGHT_VIEW,
    sticker_error_codes_1.STICKER_ERROR.RIGHT_PRINT,
    sticker_error_codes_1.STICKER_ERROR.JOB_OTHER_COUNTER,
]);
const NOT_FOUND = new Set([
    sticker_error_codes_1.STOCK_DEVICE_NOT_FOUND,
    sticker_error_codes_1.STICKER_ERROR.DESIGN_NOT_FOUND,
    sticker_error_codes_1.STICKER_ERROR.ITEM_NOT_FOUND,
    sticker_error_codes_1.STICKER_ERROR.JOB_NOT_FOUND,
    sticker_error_codes_1.STICKER_ERROR.DOC_NOT_FOUND,
]);
const CONFLICT = new Set([sticker_error_codes_1.STICKER_ERROR.JOB_STATUS_SET, sticker_error_codes_1.STICKER_ERROR.ALREADY_RESENT]);
function stickerStatusOf(code) {
    if (FORBIDDEN.has(code))
        return 403;
    if (NOT_FOUND.has(code))
        return 404;
    if (CONFLICT.has(code))
        return 409;
    return 422;
}
class StickerRefusal {
    code;
    message;
    field;
    extra;
    constructor(code, message, field, extra = {}) {
        this.code = code;
        this.message = message;
        this.field = field;
        this.extra = extra;
    }
    toProblem() {
        return { code: this.code, message: this.message };
    }
}
exports.StickerRefusal = StickerRefusal;
function refuseSticker(code, message, field, extra = {}) {
    const detail = {
        field,
        code,
        message,
        ...(extra.rule ? { rule: extra.rule } : {}),
        ...(extra.line ? { line: extra.line } : {}),
        ...(extra.params ? { params: extra.params } : {}),
        ...(extra.meta ? { meta: extra.meta } : {}),
    };
    const body = (0, module_shared_utils_1.buildErrorResponse)(message, [detail]);
    switch (stickerStatusOf(code)) {
        case 403:
            throw new common_1.ForbiddenException(body);
        case 404:
            throw new common_1.NotFoundException(body);
        case 409:
            throw new common_1.ConflictException(body);
        default:
            throw new common_1.UnprocessableEntityException(body);
    }
}
function throwRefusal(refusal, extra = {}) {
    return refuseSticker(refusal.code, refusal.message, refusal.field, {
        ...refusal.extra,
        ...extra,
    });
}
//# sourceMappingURL=sticker.errors.js.map