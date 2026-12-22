"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.BugCheckScheduler = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const bug_check_runner_1 = require("./bug-check.runner");
const bug_log_constants_1 = require("./bug-log.constants");
const bug_log_errors_1 = require("./bug-log.errors");
const bug_log_utils_1 = require("./bug-log.utils");
let BugCheckScheduler = class BugCheckScheduler {
    prisma;
    runner;
    logger = new common_1.Logger('BugCheck');
    timer = null;
    bootTimer = null;
    ticking = false;
    hour;
    enabled;
    constructor(prisma, runner, config) {
        this.prisma = prisma;
        this.runner = runner;
        this.hour = (0, bug_log_utils_1.nightlyHourOf)(process.env.BUG_CHECK_HOUR, bug_log_constants_1.BUG_DEFAULT_NIGHTLY_HOUR);
        this.enabled =
            (0, bug_log_utils_1.bugChecksEnabled)(process.env.BUG_CHECK_ENABLED) &&
                process.env.NODE_ENV !== 'test' &&
                (0, bug_log_utils_1.bugCaptureOn)(config);
    }
    onApplicationBootstrap() {
        if (!this.enabled) {
            this.logger.log('Bug checks are not scheduled on this server (SERVER_ROLE is not SITE, NODE_ENV=test or BUG_CHECK_ENABLED=false)');
            return;
        }
        this.bootTimer = setTimeout(() => void this.tick(true), bug_log_constants_1.BUG_SCHEDULER_STARTUP_DELAY_MS);
        this.bootTimer.unref();
        this.timer = setInterval(() => void this.tick(false), bug_log_constants_1.BUG_SCHEDULER_TICK_MS);
        this.timer.unref();
    }
    onModuleDestroy() {
        if (this.bootTimer) {
            clearTimeout(this.bootTimer);
            this.bootTimer = null;
        }
        if (this.timer) {
            clearInterval(this.timer);
            this.timer = null;
        }
    }
    nextNightly(now = new Date()) {
        return this.enabled ? (0, bug_log_utils_1.nextNightlyAt)(now, this.hour) : null;
    }
    async tick(atStartup, now = new Date()) {
        if (this.ticking) {
            return null;
        }
        this.ticking = true;
        try {
            const last = await this.prisma.bugCheckRun.findFirst({
                orderBy: { bcrStartedOn: 'desc' },
                select: { bcrStartedOn: true },
            });
            const trigger = (0, bug_log_utils_1.dueTrigger)({
                now,
                lastStartedOn: last?.bcrStartedOn ?? null,
                hour: this.hour,
                atStartup,
            });
            if (!trigger) {
                return null;
            }
            const run = await this.runner.start(trigger, null, { now });
            this.logger.log(`${trigger} check run ${run.bcrId} started`);
            return trigger;
        }
        catch (error) {
            if (isBusy(error)) {
                return null;
            }
            this.logger.warn(`Scheduled check run not started: ${(0, bug_log_utils_1.errorText)(error)}`);
            return null;
        }
        finally {
            this.ticking = false;
        }
    }
};
exports.BugCheckScheduler = BugCheckScheduler;
exports.BugCheckScheduler = BugCheckScheduler = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        bug_check_runner_1.BugCheckRunner,
        config_1.ConfigService])
], BugCheckScheduler);
function isBusy(error) {
    if (!(error instanceof common_1.HttpException)) {
        return false;
    }
    const body = error.getResponse();
    return Array.isArray(body?.errors) && body.errors.some((e) => e?.code === bug_log_errors_1.BUG_ERR.RUN_BUSY);
}
//# sourceMappingURL=bug-check.scheduler.js.map