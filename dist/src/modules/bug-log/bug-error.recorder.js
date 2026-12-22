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
exports.BugErrorRecorder = void 0;
const common_1 = require("@nestjs/common");
const config_1 = require("@nestjs/config");
const server_error_sink_1 = require("../../common/bug-capture/server-error-sink");
const prisma_service_1 = require("../../database/prisma/prisma.service");
const bug_log_utils_1 = require("./bug-log.utils");
const MAX_QUEUED_KEYS = 200;
const WRITERS = 1;
const WRITE_FAIL_LOG_EVERY_MS = 60_000;
let BugErrorRecorder = class BugErrorRecorder {
    prisma;
    config;
    logger = new common_1.Logger('BugLog');
    source;
    inflight = new Set();
    waiting = new Map();
    workers = 0;
    dropped = 0;
    lastFailLogAt = 0;
    registered = false;
    constructor(prisma, config) {
        this.prisma = prisma;
        this.config = config;
        this.source = (0, bug_log_utils_1.resolveBugLogSource)(process.env, this.config.get('database.url'));
    }
    onModuleInit() {
        if (process.env.NODE_ENV === 'test') {
            return;
        }
        const role = (0, bug_log_utils_1.bugCaptureRoleOf)(this.config);
        if (role !== 'SITE') {
            this.logger.log(role === 'LIVE'
                ? 'SERVER_ROLE=LIVE: server errors are not written to the Bug Log here'
                : 'SERVER_ROLE=SITE is not set: bug capture is off (server errors are not written to the Bug Log)');
            return;
        }
        (0, server_error_sink_1.setServerErrorSink)(this);
        this.registered = true;
    }
    onModuleDestroy() {
        if (this.registered) {
            (0, server_error_sink_1.setServerErrorSink)(null);
            this.registered = false;
        }
    }
    record(report) {
        setImmediate(() => {
            try {
                this.enqueue((0, bug_log_utils_1.buildErrorRecord)({
                    source: this.source,
                    exception: report.exception,
                    request: (report.request ?? {}),
                    statusCode: report.statusCode,
                    code: report.code,
                }));
            }
            catch (error) {
                this.logFailure(`could not read the failed request: ${(0, bug_log_utils_1.errorText)(error)}`);
            }
        });
    }
    pendingCount() {
        return this.inflight.size + this.waiting.size;
    }
    enqueue(record) {
        const id = `${record.source}|${record.key}`;
        const waiting = this.waiting.get(id);
        if (waiting) {
            waiting.times += 1;
            return;
        }
        if (this.inflight.size + this.waiting.size >= MAX_QUEUED_KEYS) {
            this.drop();
            return;
        }
        this.waiting.set(id, { record, times: 1 });
        this.wake();
    }
    wake() {
        if (this.workers >= WRITERS) {
            return;
        }
        this.workers += 1;
        void this.drain().finally(() => {
            this.workers -= 1;
            if (this.nextWaiting()) {
                this.wake();
            }
        });
    }
    async drain() {
        for (;;) {
            const next = this.nextWaiting();
            if (!next) {
                return;
            }
            const [id, entry] = next;
            this.waiting.delete(id);
            this.inflight.add(id);
            try {
                await this.write(entry.record, entry.times);
            }
            catch (error) {
                this.logFailure(`${entry.record.route} ${entry.record.code}: ${(0, bug_log_utils_1.errorText)(error)}`);
            }
            finally {
                this.inflight.delete(id);
            }
        }
    }
    nextWaiting() {
        for (const entry of this.waiting) {
            if (!this.inflight.has(entry[0])) {
                return entry;
            }
        }
        return null;
    }
    async write(record, times) {
        return this.prisma.$transaction(async (tx) => {
            await tx.$queryRaw `SELECT count(pg_advisory_xact_lock(hashtextextended(${`bug_log|${record.source}|${record.key}`}::text, 0)))::int AS n`;
            const now = new Date();
            const open = await tx.bugLog.findFirst({
                where: { blSource: record.source, blKey: record.key, blClosedOn: null },
                orderBy: { blFirstSeenOn: 'asc' },
                select: { blId: true },
            });
            if (open) {
                await tx.bugLog.update({
                    where: { blId: open.blId },
                    data: { blTimesSeen: { increment: times }, blLastSeenOn: now, blModifiedOn: now },
                });
                return 'BUMPED';
            }
            await tx.bugLog.create({
                data: {
                    blSource: record.source,
                    blCompanyId: record.companyId,
                    blBranchId: record.branchId,
                    blKind: 'ERROR',
                    blSeverity: 'BUG',
                    blCode: record.code,
                    blKey: record.key,
                    blMessage: record.message,
                    blRoute: record.route,
                    blUserId: record.userId,
                    blDeviceId: record.deviceId,
                    blAppVersion: record.appVersion,
                    blDetails: record.details,
                    blFirstSeenOn: now,
                    blLastSeenOn: now,
                    blTimesSeen: times,
                },
            });
            return 'INSERTED';
        });
    }
    drop() {
        this.dropped += 1;
        this.logFailure(`too many errors waiting: ${this.dropped} dropped so far`);
    }
    logFailure(text) {
        const now = Date.now();
        if (now - this.lastFailLogAt < WRITE_FAIL_LOG_EVERY_MS) {
            return;
        }
        this.lastFailLogAt = now;
        this.logger.warn(`Bug Log write failed (best effort, the request was answered): ${text}`);
    }
};
exports.BugErrorRecorder = BugErrorRecorder;
exports.BugErrorRecorder = BugErrorRecorder = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        config_1.ConfigService])
], BugErrorRecorder);
//# sourceMappingURL=bug-error.recorder.js.map