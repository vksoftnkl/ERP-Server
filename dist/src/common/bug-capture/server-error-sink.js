"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.setServerErrorSink = setServerErrorSink;
exports.reportServerError = reportServerError;
exports.houseErrorCodeOf = houseErrorCodeOf;
let sink = null;
function setServerErrorSink(next) {
    sink = next;
}
function reportServerError(report) {
    if (sink === null || !(report.statusCode >= 500)) {
        return;
    }
    try {
        sink.record(report);
    }
    catch {
    }
}
function houseErrorCodeOf(body) {
    if (typeof body !== 'object' || body === null) {
        return null;
    }
    const errors = body.errors;
    if (!Array.isArray(errors) || errors.length === 0) {
        return null;
    }
    const first = errors[0];
    return first && typeof first.code === 'string' && first.code.length > 0 ? first.code : null;
}
//# sourceMappingURL=server-error-sink.js.map