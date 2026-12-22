"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.GRIDS_SERVED_ELSEWHERE = exports.GridRunErrorCode = void 0;
var GridRunErrorCode;
(function (GridRunErrorCode) {
    GridRunErrorCode["PARAM_NOT_JSON"] = "GRID_RUN_PARAM_NOT_JSON";
    GridRunErrorCode["PARAM_NOT_OBJECT"] = "GRID_RUN_PARAM_NOT_OBJECT";
    GridRunErrorCode["PARAM_NAME_INVALID"] = "GRID_RUN_PARAM_NAME_INVALID";
    GridRunErrorCode["PARAM_VALUE_UNSUPPORTED"] = "GRID_RUN_PARAM_VALUE_UNSUPPORTED";
    GridRunErrorCode["PARAM_VALUE_NOT_FINITE"] = "GRID_RUN_PARAM_VALUE_NOT_FINITE";
    GridRunErrorCode["PARAM_MISSING"] = "GRID_RUN_PARAM_MISSING";
    GridRunErrorCode["GRID_NOT_FOUND"] = "GRID_RUN_GRID_NOT_FOUND";
    GridRunErrorCode["SQL_MISSING"] = "GRID_RUN_SQL_MISSING";
    GridRunErrorCode["SQL_INVALID"] = "GRID_RUN_SQL_INVALID";
    GridRunErrorCode["SQL_FAILED"] = "GRID_RUN_SQL_FAILED";
})(GridRunErrorCode || (exports.GridRunErrorCode = GridRunErrorCode = {}));
exports.GRIDS_SERVED_ELSEWHERE = new Map([
    [235n, 'Grid 235 (Bug Log) is served by GET /bug-log with menu 311 rights, not by this route'],
    [238n, 'Grid 238 (Price List sent) is served by GET /price-list/sent with menu 317 rights, not by this route'],
    [239n, 'Grid 239 (Price List templates) is served by GET /price-list/templates with menu 317 rights, not by this route'],
    [240n, 'Grid 240 (Price List send customers) is served by GET /price-list/send/customers with menu 317 rights, not by this route'],
]);
//# sourceMappingURL=grid-run-error-codes.js.map