"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.AuthModule = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const app_version_module_1 = require("../app-version/app-version.module");
const audit_log_module_1 = require("../audit-log/audit-log.module");
const clock_module_1 = require("../clock/clock.module");
const users_module_1 = require("../users/users.module");
const auth_service_1 = require("./auth.service");
const auth_controller_1 = require("./auth.controller");
const token_service_1 = require("./token.service");
const auth_session_service_1 = require("./auth-session.service");
let AuthModule = class AuthModule {
};
exports.AuthModule = AuthModule;
exports.AuthModule = AuthModule = __decorate([
    (0, common_1.Module)({
        imports: [users_module_1.UsersModule, config_1.ConfigModule, app_version_module_1.AppVersionModule, audit_log_module_1.AuditLogModule, clock_module_1.ClockModule],
        controllers: [auth_controller_1.AuthController],
        providers: [auth_service_1.AuthService, token_service_1.TokenService, auth_session_service_1.AuthSessionService],
        exports: [token_service_1.TokenService, auth_session_service_1.AuthSessionService],
    })
], AuthModule);
//# sourceMappingURL=auth.module.js.map