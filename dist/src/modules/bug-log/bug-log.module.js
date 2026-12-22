"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BugLogModule = void 0;
const common_1 = require("@nestjs/common");
const bug_check_runner_1 = require("./bug-check.runner");
const bug_check_scheduler_1 = require("./bug-check.scheduler");
const bug_error_recorder_1 = require("./bug-error.recorder");
const bug_log_exception_filter_1 = require("./bug-log-exception.filter");
const bug_log_controller_1 = require("./bug-log.controller");
const bug_log_service_1 = require("./bug-log.service");
let BugLogModule = class BugLogModule {
};
exports.BugLogModule = BugLogModule;
exports.BugLogModule = BugLogModule = __decorate([
    (0, common_1.Module)({
        controllers: [bug_log_controller_1.BugLogController],
        providers: [bug_error_recorder_1.BugErrorRecorder, bug_check_runner_1.BugCheckRunner, bug_check_scheduler_1.BugCheckScheduler, bug_log_service_1.BugLogService, bug_log_exception_filter_1.BugLogExceptionFilter],
    })
], BugLogModule);
//# sourceMappingURL=bug-log.module.js.map