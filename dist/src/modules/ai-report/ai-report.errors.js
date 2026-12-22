"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.AIR_OUTSIDE_FAILURES = exports.AiReportError = exports.AIR_HTTP_STATUS = exports.AIR_ERR = void 0;
exports.isAiReportError = isAiReportError;
exports.toAirHttpException = toAirHttpException;
exports.isAirCode = isAirCode;
exports.publicAirError = publicAirError;
exports.isAirOutsideFailure = isAirOutsideFailure;
const common_1 = require("@nestjs/common");
const module_shared_utils_1 = require("../../common/utils/module-shared.utils");
exports.AIR_ERR = {
    OFF: 'AIR_OFF',
    NOT_SET_UP: 'AIR_NOT_SET_UP',
    KEY_INVALID: 'AIR_KEY_INVALID',
    ACCOUNT_LIMIT: 'AIR_ACCOUNT_LIMIT',
    OFFLINE: 'AIR_OFFLINE',
    AI_BUSY: 'AIR_AI_BUSY',
    DAILY_LIMIT: 'AIR_DAILY_LIMIT',
    ASK_RUNNING: 'AIR_ASK_RUNNING',
    QUESTION_EMPTY: 'AIR_QUESTION_EMPTY',
    QUESTION_TOO_LONG: 'AIR_QUESTION_TOO_LONG',
    ASK_NOT_FOUND: 'AIR_ASK_NOT_FOUND',
    FOLLOWUP_NOT_FOUND: 'AIR_FOLLOWUP_NOT_FOUND',
    STOPPED: 'AIR_STOPPED',
    AI_DECLINED: 'AIR_AI_DECLINED',
    AI_ANSWER_BAD: 'AIR_AI_ANSWER_BAD',
    QUERY_REFUSED: 'AIR_QUERY_REFUSED',
    QUERY_FAILED: 'AIR_QUERY_FAILED',
    QUERY_TOO_SLOW: 'AIR_QUERY_TOO_SLOW',
    NOT_AN_ANSWER: 'AIR_NOT_AN_ANSWER',
    REPORT_NOT_FOUND: 'AIR_REPORT_NOT_FOUND',
    REPORT_NAME_EMPTY: 'AIR_REPORT_NAME_EMPTY',
    REPORT_NAME_TOO_LONG: 'AIR_REPORT_NAME_TOO_LONG',
    REPORT_NAME_TAKEN: 'AIR_REPORT_NAME_TAKEN',
    REPORT_NEEDS_UPDATE: 'AIR_REPORT_NEEDS_UPDATE',
};
exports.AIR_HTTP_STATUS = {
    AIR_OFF: 422,
    AIR_NOT_SET_UP: 503,
    AIR_KEY_INVALID: 503,
    AIR_ACCOUNT_LIMIT: 503,
    AIR_OFFLINE: 503,
    AIR_AI_BUSY: 503,
    AIR_DAILY_LIMIT: 429,
    AIR_ASK_RUNNING: 409,
    AIR_QUESTION_EMPTY: 400,
    AIR_QUESTION_TOO_LONG: 400,
    AIR_ASK_NOT_FOUND: 404,
    AIR_FOLLOWUP_NOT_FOUND: 404,
    AIR_STOPPED: 409,
    AIR_AI_DECLINED: 422,
    AIR_AI_ANSWER_BAD: 502,
    AIR_QUERY_REFUSED: 422,
    AIR_QUERY_FAILED: 422,
    AIR_QUERY_TOO_SLOW: 422,
    AIR_NOT_AN_ANSWER: 422,
    AIR_REPORT_NOT_FOUND: 404,
    AIR_REPORT_NAME_EMPTY: 400,
    AIR_REPORT_NAME_TOO_LONG: 400,
    AIR_REPORT_NAME_TAKEN: 409,
    AIR_REPORT_NEEDS_UPDATE: 422,
};
class AiReportError extends Error {
    code;
    field;
    params;
    spend;
    extra;
    data;
    bugReport;
    constructor(code, message, opts = {}) {
        super(message, opts.cause === undefined ? undefined : { cause: opts.cause });
        this.name = 'AiReportError';
        this.code = code;
        this.field = opts.field ?? 'ask';
        this.params = opts.params;
        this.spend = opts.spend;
        this.extra = opts.extra;
        this.data = opts.data;
        this.bugReport = opts.bugReport;
    }
    get httpStatus() {
        return exports.AIR_HTTP_STATUS[this.code] ?? 503;
    }
}
exports.AiReportError = AiReportError;
function isAiReportError(e) {
    return e instanceof AiReportError;
}
function toAirHttpException(err) {
    const detail = {
        ...(err.extra ?? {}),
        field: err.field,
        code: err.code,
        message: err.message,
    };
    if (err.params)
        detail.params = err.params;
    const body = (0, module_shared_utils_1.buildErrorResponse)(err.message, [detail]);
    if (err.data)
        body.data = err.data;
    return new common_1.HttpException(body, exports.AIR_HTTP_STATUS[err.code] ?? 503);
}
function isAirCode(code) {
    return typeof code === 'string' && Object.prototype.hasOwnProperty.call(exports.AIR_HTTP_STATUS, code);
}
const PUBLIC_PARAMS = new Set([exports.AIR_ERR.REPORT_NAME_TAKEN]);
const PUBLIC_MESSAGE = {
    AIR_QUERY_REFUSED: 'The query was refused by the SQL guard.',
    AIR_QUERY_FAILED: 'The query failed.',
    AIR_QUERY_TOO_SLOW: 'The query ran past its time limit.',
    AIR_REPORT_NEEDS_UPDATE: 'This report uses a report view this server does not have yet.',
    AIR_NOT_SET_UP: 'Ask NexERP is not set up on this server.',
    AIR_AI_BUSY: 'Ask NexERP is busy right now.',
};
function publicAirError(err, data) {
    const keep = PUBLIC_PARAMS.has(err.code);
    const message = keep || !err.params ? err.message : (PUBLIC_MESSAGE[err.code] ?? err.message);
    return new AiReportError(err.code, message, {
        field: err.field,
        params: keep ? err.params : undefined,
        extra: err.extra,
        data: data ?? err.data,
    });
}
exports.AIR_OUTSIDE_FAILURES = new Set([
    exports.AIR_ERR.OFFLINE,
    exports.AIR_ERR.AI_BUSY,
    exports.AIR_ERR.KEY_INVALID,
    exports.AIR_ERR.ACCOUNT_LIMIT,
    exports.AIR_ERR.NOT_SET_UP,
    exports.AIR_ERR.AI_ANSWER_BAD,
    exports.AIR_ERR.AI_DECLINED,
]);
function isAirOutsideFailure(code) {
    return isAirCode(code) && exports.AIR_OUTSIDE_FAILURES.has(code);
}
//# sourceMappingURL=ai-report.errors.js.map