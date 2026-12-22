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
var PrintLogService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrintLogService = void 0;
const common_1 = require("@nestjs/common");
const client_1 = require("@prisma/client");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const print_render_constants_1 = require("./print-render.constants");
const business_day_1 = require("../../txn-date/business-day");
const till_dates_1 = require("../../till/till-dates");
const PRINT_COUNTERS = {
    TILL_SESSION_Z: (docId, accYear) => client_1.Prisma.sql `
    UPDATE accounts.till_session SET tss_print_count = tss_print_count + 1
     WHERE tss_id = ${docId}::uuid AND tss_acc_year = ${accYear}::char(9)`,
    TILL_DAY_Z: (docId, accYear) => client_1.Prisma.sql `
    UPDATE accounts.till_business_day SET tbd_print_count = tbd_print_count + 1
     WHERE tbd_id = ${docId}::uuid AND tbd_acc_year = ${accYear}::char(9)`,
    TILL_MOVEMENT: (docId, accYear) => client_1.Prisma.sql `
    UPDATE accounts.till_cash_movement SET tcm_print_count = tcm_print_count + 1
     WHERE tcm_id = ${docId}::uuid AND tcm_acc_year = ${accYear}::char(9)`,
    TILL_REMIT: (docId, accYear) => client_1.Prisma.sql `
    UPDATE accounts.till_cash_movement SET tcm_print_count = tcm_print_count + 1
     WHERE tcm_id = ${docId}::uuid AND tcm_acc_year = ${accYear}::char(9)`,
    DELIVERY_NOTE: (docId, accYear) => client_1.Prisma.sql `
    UPDATE sales.sale_delivery_note SET sdn_print_count = sdn_print_count + 1
     WHERE sdn_id = ${docId}::uuid AND sdn_acc_year = ${accYear}::char(9)`,
    DELIVERY_CHALLAN: (docId, accYear) => client_1.Prisma.sql `
    UPDATE sales.sale_dc SET sdc_print_count = sdc_print_count + 1
     WHERE sdc_id = ${docId}::uuid AND sdc_acc_year = ${accYear}::char(9)`,
    DC_RETURN: (docId, accYear) => client_1.Prisma.sql `
    UPDATE sales.sale_dc_return SET sdr_print_count = sdr_print_count + 1
     WHERE sdr_id = ${docId}::uuid AND sdr_acc_year = ${accYear}::char(9)`,
};
let PrintLogService = PrintLogService_1 = class PrintLogService {
    prisma;
    logger = new common_1.Logger(PrintLogService_1.name);
    constructor(prisma) {
        this.prisma = prisma;
    }
    async currentAccYear(companyId, fallback) {
        let today = null;
        try {
            today = await (0, business_day_1.businessTodayFor)(this.prisma, { companyId });
            const current = await (0, business_day_1.yearHoldingDate)(this.prisma, companyId, today);
            if (current && print_render_constants_1.ACC_YEAR_PATTERN.test(current.fyYearName)) {
                return current.fyYearName;
            }
        }
        catch (error) {
            this.logger.warn(`Could not read the current fiscal year for company ${companyId}: ` +
                `${error instanceof Error ? error.message : String(error)}`);
        }
        if (fallback && print_render_constants_1.ACC_YEAR_PATTERN.test(fallback))
            return fallback;
        return (0, till_dates_1.accYearOf)(today ?? new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10));
    }
    async record(entries) {
        if (entries.length === 0)
            return [];
        try {
            const ids = await this.insert(entries);
            await this.bumpPrintCounters(entries);
            return ids;
        }
        catch (error) {
            if (this.isMissingPartition(error)) {
                const accYear = entries[0].accYear;
                this.logger.warn(`public.print_log has no partition for ${accYear} — creating it and retrying. ` +
                    'A new accounting year needs fn_create_printing_partitions before its first print.');
                try {
                    await this.createPartition(accYear);
                    const ids = await this.insert(entries);
                    await this.bumpPrintCounters(entries);
                    return ids;
                }
                catch (retryError) {
                    this.reportSwallowed(entries, retryError);
                    return [];
                }
            }
            this.reportSwallowed(entries, error);
            return [];
        }
    }
    async bumpPrintCounters(entries) {
        for (const entry of entries) {
            const counter = PRINT_COUNTERS[entry.srcDocType];
            if (!counter ||
                (entry.outputMode !== 'PRINT' && entry.outputMode !== 'REPRINT') ||
                entry.status !== 'SUCCESS' ||
                entry.copyNo !== 1 ||
                !entry.srcDocId ||
                !entry.srcAccYear) {
                continue;
            }
            try {
                await this.prisma.$executeRaw(counter(entry.srcDocId, entry.srcAccYear));
            }
            catch (error) {
                this.logger.error(`Could not bump the print count of ${entry.srcDocType} ${entry.srcDocId}: ` +
                    `${error instanceof Error ? error.message : String(error)}`);
            }
        }
    }
    async insert(entries) {
        const written = await this.prisma.$transaction(entries.map((entry) => this.prisma.printLog.create({
            data: {
                plgAccYear: entry.accYear,
                plgCompanyId: entry.companyId,
                plgBranchId: entry.branchId,
                plgDeviceId: entry.deviceId,
                plgSrcModule: entry.srcModule,
                plgSrcDocType: entry.srcDocType,
                plgSrcDocId: entry.srcDocId,
                plgSrcAccYear: entry.srcAccYear,
                plgPurposeId: entry.purposeId,
                plgTemplateId: entry.templateId,
                plgVersionId: entry.versionId,
                plgPrinterId: entry.printerId,
                plgOutputMode: entry.outputMode,
                plgCopyNo: entry.copyNo,
                plgCopyLabel: entry.copyLabel,
                plgLang: entry.lang,
                plgParams: (entry.params ?? client_1.Prisma.JsonNull),
                plgStatus: entry.status,
                plgError: entry.error,
                plgPageCount: entry.pageCount,
                plgByteCount: entry.byteCount,
                plgDurationMs: entry.durationMs,
                plgPrintedBy: entry.printedBy,
            },
            select: { plgId: true },
        })));
        return written.map((row) => row.plgId);
    }
    async createPartition(accYear) {
        if (!print_render_constants_1.ACC_YEAR_PATTERN.test(accYear)) {
            throw new Error(`'${accYear}' is not an accounting year, so no partition can be made for it`);
        }
        await this.prisma
            .$executeRaw `SELECT public.fn_create_printing_partitions(${accYear}::character(9))`;
    }
    isMissingPartition(error) {
        const message = error instanceof Error ? error.message : String(error);
        return /no partition of relation .*print_log.* found/i.test(message);
    }
    reportSwallowed(entries, error) {
        const first = entries[0];
        this.logger.error(`print_log could not be written for ${entries.length} copy/copies of ` +
            `${first.srcModule}/${first.srcDocType}/${first.srcDocId ?? '-'} ` +
            `(version ${first.versionId}, ${first.outputMode}): ` +
            `${error instanceof Error ? error.message : String(error)}. ` +
            'The render itself succeeded and the paper is out; this is a hole in the print history, ' +
            'not a failed print.', error instanceof Error ? error.stack : undefined);
    }
};
exports.PrintLogService = PrintLogService;
exports.PrintLogService = PrintLogService = PrintLogService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService])
], PrintLogService);
//# sourceMappingURL=print-log.service.js.map