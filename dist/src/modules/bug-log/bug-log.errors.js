"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.BUG_ERR = void 0;
exports.throwBugRunBusy = throwBugRunBusy;
exports.throwBugNotFound = throwBugNotFound;
exports.throwBugCloseNotError = throwBugCloseNotError;
exports.throwBugLiveReadOnly = throwBugLiveReadOnly;
const common_1 = require("@nestjs/common");
const module_shared_utils_1 = require("../../common/utils/module-shared.utils");
exports.BUG_ERR = {
    RUN_BUSY: 'BUG_RUN_BUSY',
    CLOSE_NOT_ERROR: 'BUG_CLOSE_NOT_ERROR',
    NOT_FOUND: 'BUG_NOT_FOUND',
    LIVE_READ_ONLY: 'BUG_LIVE_READ_ONLY',
};
function throwBugRunBusy(runId, startedOn) {
    const message = `A check run is already going on (run ${runId}, started ${startedOn.toISOString()})`;
    throw new common_1.ConflictException((0, module_shared_utils_1.buildErrorResponse)(message, [
        {
            field: 'run',
            code: exports.BUG_ERR.RUN_BUSY,
            message,
            params: { runId, startedOn: startedOn.toISOString() },
        },
    ]));
}
function throwBugNotFound(field, what) {
    const message = `${what} not found`;
    throw new common_1.NotFoundException((0, module_shared_utils_1.buildErrorResponse)(message, [{ field, code: exports.BUG_ERR.NOT_FOUND, message }]));
}
function throwBugCloseNotError(id, kind) {
    const message = `Bug Log row ${id} is a ${kind} row: check rows close by themselves when the next run no longer ` +
        'finds them. Only ERROR rows are marked fixed by hand.';
    throw new common_1.UnprocessableEntityException((0, module_shared_utils_1.buildErrorResponse)(message, [
        { field: 'id', code: exports.BUG_ERR.CLOSE_NOT_ERROR, message, params: { kind } },
    ]));
}
function throwBugLiveReadOnly(action, role = 'LIVE') {
    const message = role === 'LIVE'
        ? `This server is the LIVE copy (SERVER_ROLE=LIVE): the Bug Log is written on the shop's own ` +
            `server only, so ${action} is not done here.`
        : `Bug capture is off on this server: SERVER_ROLE=SITE is not set (the shop's own server sets it), ` +
            `so ${action} is not done here.`;
    throw new common_1.UnprocessableEntityException((0, module_shared_utils_1.buildErrorResponse)(message, [
        { field: 'request', code: exports.BUG_ERR.LIVE_READ_ONLY, message, role, params: { role } },
    ]));
}
//# sourceMappingURL=bug-log.errors.js.map