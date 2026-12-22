"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CLOCK_INTERNET_URL_CONFIG_KEY = exports.SERVER_ROLE_CONFIG_KEY = void 0;
exports.resolveServerRole = resolveServerRole;
exports.resetServerRoleWarningForTests = resetServerRoleWarningForTests;
exports.serverRoleOf = serverRoleOf;
const common_1 = require("@nestjs/common");
exports.SERVER_ROLE_CONFIG_KEY = 'server.role';
exports.CLOCK_INTERNET_URL_CONFIG_KEY = 'clock.internetUrl';
let warned = false;
function resolveServerRole(raw, log = defaultWarn) {
    const value = raw?.trim().toUpperCase() ?? '';
    if (value === 'SITE' || value === 'LIVE') {
        return value;
    }
    if (!warned) {
        warned = true;
        log(value
            ? `SERVER_ROLE "${raw}" is not SITE or LIVE: running as SITE (txn date rule P0; set it with P3)`
            : 'SERVER_ROLE not set: running as SITE (txn date rule P0; set it with P3)');
    }
    return 'SITE';
}
function resetServerRoleWarningForTests() {
    warned = false;
}
function defaultWarn(line) {
    new common_1.Logger('ServerRole').warn(line);
}
function serverRoleOf(config) {
    return config?.get(exports.SERVER_ROLE_CONFIG_KEY) === 'LIVE' ? 'LIVE' : 'SITE';
}
//# sourceMappingURL=server-role.js.map