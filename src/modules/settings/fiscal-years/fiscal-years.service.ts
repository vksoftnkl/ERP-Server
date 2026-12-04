import { ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { loadRights, NO_RIGHTS } from '../../../common/posting/rights';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import {
  buildErrorResponse,
  DEFAULT_ACTOR,
  isUniqueConstraintError,
} from '../../../common/utils/module-shared.utils';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuthErrorCode } from '../../auth/types/auth-error-codes';
import { ClockService } from '../../clock/clock.service';
import { accYearOf } from '../../till/till-dates';
import { addDaysIso, businessTodayFor, ddmmyyyy } from '../../txn-date/business-day';
import { TXN_DATE_ERR } from '../../txn-date/txn-date.errors';
import { FY_ERR, fyConflict, fyForbidden, fyUnprocessable } from './fiscal-years.errors';
import { fiscalYearId } from './fy-id';

/** fixed.menu_master 312 "Start New Year" (decision 30): its own right, VIEW / CREATE. */
export const START_NEW_YEAR_MENU_ID = 312;

export interface StartedYear {
  fyId: string;
  fyYearName: string;
  fyBeginDate: string;
  fyEndDate: string;
  fyStatus: string;
  previousYear: string;
}

/** Thrown inside the transaction so it rolls back before the partitions are ensured. */
class NextYearExists extends Error {
  constructor(readonly yearName: string) {
    super(`${yearName} already exists`);
  }
}

/**
 * Txn date rule plan rev 2.1 §4.3 "Start new year" (TD-12, decisions 6, 20, 25, 30, 38, 72).
 *
 * 0. A LIVE-role server refuses before any read (409 FY_START_ON_LIVE).
 * 1. The right: `um_can_create` on menu 312 (403 FY_START_RIGHT); Company edit is not enough.
 * 2. The company must be the request's own (403 AUTH_COMPANY_NOT_ALLOWED).
 * 3. In one transaction: lock the company's year rows; the next year begins the day after the
 *    latest `fy_end_date`; refused before that day's business day (422 FY_START_TOO_EARLY);
 *    the name is re-checked after the lock (409 FY_NEXT_EXISTS); the row is inserted OPEN with
 *    `fy_id` = UUID v5 of (company, name), books beginning on its first day, following the
 *    latest; a unique clash on insert (a race) = 409 FY_NEXT_EXISTS. `fy_is_current` is NEVER
 *    moved (decision 38): the new row is written false, no other row is touched.
 *    A SOFT-DELETED row with that same v5 `fy_id` (the primary key is not partial, so an insert
 *    would clash) is revived instead, in the same transaction: undeleted and reset exactly as
 *    the insert would write it (dates, OPEN, books begin, the chain, `fy_is_current` false, the
 *    close / carry-forward / lock stamps cleared), `updated_by` = the starter.
 * 4. AFTER the commit, `ensure_acc_year_partitions(name)` in its own statement (~78
 *    `CREATE TABLE … PARTITION OF` on busy parents must not run under the 5 s transaction
 *    timeout, holding the year lock). It is idempotent; a failure is a logged warning and the
 *    started year is still answered 201 — pressing Start New Year again (409 below) re-runs it.
 * 5. Either FY_NEXT_EXISTS path: the transaction is rolled back first, then the partitions are
 *    ensured in their own statement (a year that arrived by the MASTER pull gets them), then 409.
 */
@Injectable()
export class FiscalYearsService {
  private readonly logger = new Logger(FiscalYearsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly clock: ClockService,
  ) {}

  async startNext(companyId: string): Promise<StartedYear> {
    if (this.clock.role() === 'LIVE') {
      fyConflict('Not on the online copy', {
        field: 'companyId',
        code: FY_ERR.ON_LIVE,
        message: 'Years are started at the shop’s own server, not on the online copy',
      });
    }
    const userId = this.requestContext.getUserId();
    const rights = userId
      ? await loadRights(this.prisma, userId, START_NEW_YEAR_MENU_ID)
      : { ...NO_RIGHTS };
    if (!rights.create) {
      fyForbidden('Not allowed', {
        field: 'userId',
        code: FY_ERR.RIGHT,
        message: `This user may not start a new year (menu ${START_NEW_YEAR_MENU_ID}: um_can_create is not granted)`,
      });
    }
    this.assertCompanyAllowed(companyId);
    const today = await businessTodayFor(this.prisma, {
      companyId,
      branchId: this.requestContext.getWorkBranchId(),
    });

    let attempted: string | null = null;
    let started: StartedYear & { revived: boolean };
    try {
      started = await this.prisma.$transaction(async (tx) => {
        const years = await tx.$queryRaw<{ fy_id: string; fy_year_name: string; fy_end: string }[]>`
          SELECT fy_id, fy_year_name, to_char(fy_end_date, 'YYYY-MM-DD') AS fy_end
            FROM public.fiscal_years
           WHERE comp_id = ${companyId}::uuid AND is_deleted = false
           ORDER BY fy_end_date DESC
             FOR UPDATE`;
        const latest = years[0];
        if (!latest) {
          // A company is created with its first year (company-master notes 72 A1): none at all is
          // a broken row, not something Start New Year can repair. The year named is the
          // April–March one holding the business day, so the words read "2026-2027 is not
          // started for this company".
          const accYear = accYearOf(today);
          fyUnprocessable('No year to follow', {
            field: 'companyId',
            code: TXN_DATE_ERR.YEAR_NOT_SET_UP,
            message: `This company has no year at all (${accYear} included); its first year is made with the company`,
            params: { accYear },
          });
        }
        const begin = addDaysIso(latest.fy_end, 1);
        const startYear = Number(begin.slice(0, 4));
        const name = `${startYear}-${startYear + 1}`;
        const end = addDaysIso(`${startYear + 1}${begin.slice(4)}`, -1);
        attempted = name;
        if (today < begin) {
          fyUnprocessable('Too early', {
            field: 'companyId',
            code: FY_ERR.TOO_EARLY,
            message: `${name} starts on ${begin}; today is ${today}`,
            params: { accYear: name, beginDate: ddmmyyyy(begin) },
          });
        }
        const [clash] = await tx.$queryRaw<{ n: number }[]>`
          SELECT count(*)::int AS n FROM public.fiscal_years
           WHERE comp_id = ${companyId}::uuid AND fy_year_name = ${name}::char(9) AND is_deleted = false`;
        if ((clash?.n ?? 0) > 0) {
          throw new NextYearExists(name);
        }
        const fyId = fiscalYearId(companyId, name);
        const actor = userId ?? DEFAULT_ACTOR;
        // A soft-deleted row with this v5 id (the clash check above skips it, the primary key
        // does not): revive it as a fresh start rather than 409 a year the list does not show.
        const revived = await tx.$executeRaw`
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
          await tx.$executeRaw`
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
    } catch (error: unknown) {
      const name =
        error instanceof NextYearExists
          ? error.yearName
          : isUniqueConstraintError(error)
            ? attempted
            : null;
      if (name) {
        await this.ensurePartitions(name, 'after FY_NEXT_EXISTS');
        fyConflict('Already started', {
          field: 'companyId',
          code: FY_ERR.NEXT_EXISTS,
          message: `${name} is already started for this company`,
          params: { accYear: name },
        });
      }
      throw error;
    }
    const { revived, ...year } = started;
    this.logger.log(
      `Start New Year: ${year.fyYearName} ${revived ? 'revived (was soft-deleted)' : 'started'} for company ` +
        `${companyId} by ${userId ?? DEFAULT_ACTOR} (fy_id ${year.fyId}, after ${year.previousYear})`,
    );
    // After the commit, in its own statement (see step 4): the year is started whatever happens here.
    await this.ensurePartitions(year.fyYearName, 'after the start');
    return year;
  }

  /**
   * `ensure_acc_year_partitions(name)` outside any transaction, in its own statement: idempotent.
   * A failure is a logged warning, never a 500: the 201 / 409 still goes out, and the next press of
   * Start New Year (its 409 path) runs it again.
   */
  private async ensurePartitions(name: string, when: string): Promise<void> {
    try {
      await this.prisma
        .$queryRaw`SELECT public.ensure_acc_year_partitions(${name}::char(9))::text AS done`;
    } catch (error: unknown) {
      this.logger.warn(
        `ensure_acc_year_partitions('${name}') failed ${when}: ${error instanceof Error ? error.message : String(error)}` +
          ' — press Start New Year again (409 FY_NEXT_EXISTS re-runs it) before saving in that year',
      );
    }
  }

  /** The company must be the one this login works in (the token's, else the picked X-Company-Id). */
  private assertCompanyAllowed(companyId: string): void {
    const work = this.requestContext.getCompanyId();
    if (work && work.toLowerCase() === companyId.toLowerCase()) {
      return;
    }
    const message = work
      ? `Company ${companyId} is not the company this login works in (${work})`
      : 'This login works in no company (no home company, and none picked at login)';
    throw new ForbiddenException(
      buildErrorResponse('Another company', [
        { field: 'companyId', code: AuthErrorCode.COMPANY_NOT_ALLOWED, message },
      ]),
    );
  }
}
