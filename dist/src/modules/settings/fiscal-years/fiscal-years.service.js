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
var FiscalYearsService_1;
Object.defineProperty(exports, "__esModule", { value: true });
exports.FiscalYearsService = exports.START_NEW_YEAR_MENU_ID = void 0;
const common_1 = require("@nestjs/common");
const rights_1 = require("../../../common/posting/rights");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const module_shared_utils_1 = require("../../../common/utils/module-shared.utils");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const auth_error_codes_1 = require("../../auth/types/auth-error-codes");
const clock_service_1 = require("../../clock/clock.service");
const till_dates_1 = require("../../till/till-dates");
const business_day_1 = require("../../txn-date/business-day");
const txn_date_errors_1 = require("../../txn-date/txn-date.errors");
const fiscal_years_errors_1 = require("./fiscal-years.errors");
const fy_id_1 = require("./fy-id");
exports.START_NEW_YEAR_MENU_ID = 312;
class NextYearExists extends Error {
    yearName;
    constructor(yearName) {
        super(`${yearName} already exists`);
        this.yearName = yearName;
    }
}
let FiscalYearsService = FiscalYearsService_1 = class FiscalYearsService {
    prisma;
    requestContext;
    clock;
    logger = new common_1.Logger(FiscalYearsService_1.name);
    constructor(prisma, requestContext, clock) {
        this.prisma = prisma;
        this.requestContext = requestContext;
        this.clock = clock;
    }
    async startNext(companyId) {
        if (this.clock.role() === 'LIVE') {
            (0, fiscal_years_errors_1.fyConflict)('Not on the online copy', {
                field: 'companyId',
                code: fiscal_years_errors_1.FY_ERR.ON_LIVE,
                message: 'Years are started at the shop’s own server, not on the online copy',
            });
        }
        const userId = this.requestContext.getUserId();
        const rights = userId
            ? await (0, rights_1.loadRights)(this.prisma, userId, exports.START_NEW_YEAR_MENU_ID)
            : { ...rights_1.NO_RIGHTS };
        if (!rights.create) {
            (0, fiscal_years_errors_1.fyForbidden)('Not allowed', {
                field: 'userId',
                code: fiscal_years_errors_1.FY_ERR.RIGHT,
                message: `This user may not start a new year (menu ${exports.START_NEW_YEAR_MENU_ID}: um_can_create is not granted)`,
            });
        }
        this.assertCompanyAllowed(companyId);
        const today = await (0, business_day_1.businessTodayFor)(this.prisma, {
            companyId,
            branchId: this.requestContext.getWorkBranchId(),
        });
        let attempted = null;
        let started;
        try {
            started = await this.prisma.$transaction(async (tx) => {
                const years = await tx.$queryRaw `
          SELECT fy_id, fy_year_name, to_char(fy_end_date, 'YYYY-MM-DD') AS fy_end
            FROM public.fiscal_years
           WHERE comp_id = ${companyId}::uuid AND is_deleted = false
           ORDER BY fy_end_date DESC
             FOR UPDATE`;
                const latest = years[0];
                if (!latest) {
                    const accYear = (0, till_dates_1.accYearOf)(today);
                    (0, fiscal_years_errors_1.fyUnprocessable)('No year to follow', {
                        field: 'companyId',
                        code: txn_date_errors_1.TXN_DATE_ERR.YEAR_NOT_SET_UP,
                        message: `This company has no year at all (${accYear} included); its first year is made with the company`,
                        params: { accYear },
                    });
                }
                const begin = (0, business_day_1.addDaysIso)(latest.fy_end, 1);
                const startYear = Number(begin.slice(0, 4));
                const name = `${startYear}-${startYear + 1}`;
                const end = (0, business_day_1.addDaysIso)(`${startYear + 1}${begin.slice(4)}`, -1);
                attempted = name;
                if (today < begin) {
                    (0, fiscal_years_errors_1.fyUnprocessable)('Too early', {
                        field: 'companyId',
                        code: fiscal_years_errors_1.FY_ERR.TOO_EARLY,
                        message: `${name} starts on ${begin}; today is ${today}`,
                        params: { accYear: name, beginDate: (0, business_day_1.ddmmyyyy)(begin) },
                    });
                }
                const [clash] = await tx.$queryRaw `
          SELECT count(*)::int AS n FROM public.fiscal_years
           WHERE comp_id = ${companyId}::uuid AND fy_year_name = ${name}::char(9) AND is_deleted = false`;
                if ((clash?.n ?? 0) > 0) {
                    throw new NextYearExists(name);
                }
                const fyId = (0, fy_id_1.fiscalYearId)(companyId, name);
                const actor = userId ?? module_shared_utils_1.DEFAULT_ACTOR;
                const revived = await tx.$executeRaw `
          UPDATE public.fiscal_years
             SET is_deleted            = false,
                 deleted_at            = NULL,
                 deleted_by            = NULL,
                 fy_year_name          = ${name}::char(9),
                 fy_begin_date         = ${begin}::date,
                 fy_end_date           = ${end}::date,
                 fy_books_begin_date   = ${begin}::date,
                 fy_status             = 'OPEN',
                 fy_is_current         = false,
                 fy_lock_date          = NULL,
                 fy_closed_at          = NULL,
                 fy_closed_by          = NULL,
                 fy_is_carried_forward = false,
                 fy_carried_forward_at = NULL,
                 fy_detached           = false,
                 fy_prev_fy_id         = ${latest.fy_id}::uuid,
                 fy_remarks            = 'Start New Year (revived a deleted row)',
                 updated_at            = now(),
                 updated_by            = ${actor}::uuid
           WHERE fy_id = ${fyId}::uuid
             AND comp_id = ${companyId}::uuid
             AND is_deleted = true`;
                if (revived === 0) {
                    await tx.$executeRaw `
            INSERT INTO public.fiscal_years
                   (fy_id, comp_id, fy_year_name, fy_begin_date, fy_end_date, fy_books_begin_date,
                    fy_status, fy_is_current, fy_prev_fy_id, fy_remarks, created_by)
            VALUES (${fyId}::uuid, ${companyId}::uuid, ${name}::char(9), ${begin}::date, ${end}::date,
                    ${begin}::date, 'OPEN', false, ${latest.fy_id}::uuid, 'Start New Year',
                    ${actor}::uuid)`;
                }
                return {
                    fyId,
                    fyYearName: name,
                    fyBeginDate: begin,
                    fyEndDate: end,
                    fyStatus: 'OPEN',
                    previousYear: latest.fy_year_name.trim(),
                    revived: revived > 0,
                };
            });
        }
        catch (error) {
            const name = error instanceof NextYearExists
                ? error.yearName
                : (0, module_shared_utils_1.isUniqueConstraintError)(error)
                    ? attempted
                    : null;
            if (name) {
                await this.ensurePartitions(name, 'after FY_NEXT_EXISTS');
                (0, fiscal_years_errors_1.fyConflict)('Already started', {
                    field: 'companyId',
                    code: fiscal_years_errors_1.FY_ERR.NEXT_EXISTS,
                    message: `${name} is already started for this company`,
                    params: { accYear: name },
                });
            }
            throw error;
        }
        const { revived, ...year } = started;
        this.logger.log(`Start New Year: ${year.fyYearName} ${revived ? 'revived (was soft-deleted)' : 'started'} for company ` +
            `${companyId} by ${userId ?? module_shared_utils_1.DEFAULT_ACTOR} (fy_id ${year.fyId}, after ${year.previousYear})`);
        await this.ensurePartitions(year.fyYearName, 'after the start');
        return year;
    }
    async ensurePartitions(name, when) {
        try {
            await this.prisma
                .$queryRaw `SELECT public.ensure_acc_year_partitions(${name}::char(9))::text AS done`;
        }
        catch (error) {
            this.logger.warn(`ensure_acc_year_partitions('${name}') failed ${when}: ${error instanceof Error ? error.message : String(error)}` +
                ' — press Start New Year again (409 FY_NEXT_EXISTS re-runs it) before saving in that year');
        }
    }
    assertCompanyAllowed(companyId) {
        const work = this.requestContext.getCompanyId();
        if (work && work.toLowerCase() === companyId.toLowerCase()) {
            return;
        }
        const message = work
            ? `Company ${companyId} is not the company this login works in (${work})`
            : 'This login works in no company (no home company, and none picked at login)';
        throw new common_1.ForbiddenException((0, module_shared_utils_1.buildErrorResponse)('Another company', [
            { field: 'companyId', code: auth_error_codes_1.AuthErrorCode.COMPANY_NOT_ALLOWED, message },
        ]));
    }
};
exports.FiscalYearsService = FiscalYearsService;
exports.FiscalYearsService = FiscalYearsService = FiscalYearsService_1 = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService,
        clock_service_1.ClockService])
], FiscalYearsService);
//# sourceMappingURL=fiscal-years.service.js.map