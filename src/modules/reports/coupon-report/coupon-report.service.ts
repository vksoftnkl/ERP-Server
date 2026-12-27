import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { assertMenuRight, type MenuRight } from '../../../common/posting/rights';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import {
  throwBadRequest,
  throwForbidden,
  throwNotFound,
} from '../../../common/utils/module-service.utils';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuthErrorCode } from '../../auth/types/auth-error-codes';
import { CouponErrorCode } from '../../sales/coupon/types/coupon-error-codes';
import { isHqUserType } from '../../stocks/selling-price-bulk/types/selling-price-bulk.types';
import { buildDetail, buildSummary } from './coupon-report.build';
import {
  billFigures,
  companyBranches,
  couponNames,
  extraCosts,
  numberCounts,
  type ReportClient,
  type ReportFilter,
  seasonNames,
  useGroups,
  userBranch,
  walkInCustomers,
} from './coupon-report.sql';
import type { CouponReportDetailDto, CouponReportSummaryDto } from './dto/coupon-report.dto';
import {
  type BranchName,
  COUPON_REPORT_ERROR,
  COUPON_REPORT_MENU_ID,
  type CouponName,
  type DetailPayload,
  type FilterPayload,
  HIDDEN_ROWS,
  type HiddenRowKey,
  type SummaryPayload,
} from './types/coupon-report.types';

const BILLS_ON_SCREEN = 500;

interface Scope {
  companyId: string;
  /** Every branch of the company, for the names. */
  branches: BranchName[];
  /** The branches to show; null = the whole company. */
  branchIds: string[] | null;
}

/** Coupon Report (menu 331): made, given, used, and what was gained. Writes nothing. */
@Injectable()
export class CouponReportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly ctx: RequestContextService,
  ) {}

  /** What the filter row offers: the seasons, and the branches this user may see. */
  async filters(): Promise<FilterPayload> {
    await this.assertRight('view');
    const companyId = this.companyId();
    const own = await this.ownBranch();
    const branches = await companyBranches(this.prisma, companyId);
    return {
      seasons: await seasonNames(this.prisma, companyId),
      branches: branches
        .filter((b) => b.live && (!own || b.branchId === own))
        .map(({ branchId, name }) => ({ branchId, name })),
    };
  }

  async summary(q: CouponReportSummaryDto): Promise<SummaryPayload> {
    await this.assertRight('view');
    this.assertDates(q);
    const scope = await this.scope(q.branchId);
    const f = this.filterOf(q, scope);
    return this.read(async (db) => {
      const groups = await useGroups(db, f);
      const counts = await numberCounts(db, f, scope.branchIds);
      const extras = await extraCosts(db, f);
      const keys = [...groups, ...counts, ...extras].map((r) => r.rowKey);
      const names = await this.names(db, scope.companyId, keys);
      return buildSummary({ groups, counts, extras, names, ...scope });
    });
  }

  async detail(q: CouponReportDetailDto): Promise<DetailPayload> {
    await this.assertRight('view');
    if (q.allBills) await this.assertRight('export');
    this.assertDates(q);
    const scope = await this.scope(q.branchId);
    const rowKey = isHidden(q.rowKey.toUpperCase())
      ? q.rowKey.toUpperCase()
      : q.rowKey.toLowerCase();
    const f = { ...this.filterOf(q, scope), rowKey };
    return this.read(async (db) => {
      const coupon = (await this.names(db, scope.companyId, [rowKey])).get(rowKey);
      if (!coupon) {
        throwNotFound(
          'Coupon not found',
          'rowKey',
          `no coupon ${rowKey} in this company`,
          CouponErrorCode.NOT_FOUND,
        );
      }
      const bills = await billFigures(db, f, await walkInCustomers(db, scope.companyId));
      const [extra] = await extraCosts(db, f);
      return buildDetail({
        coupon,
        bills,
        extra: extra?.amount ?? new Prisma.Decimal(0),
        maxBills: q.allBills ? null : BILLS_ON_SCREEN,
        ...scope,
      });
    });
  }

  // ─── reading ────────────────────────────────────────────────────────────────

  /**
   * One snapshot for all tables of an answer. A plan for any dates is far slower than one for these dates, and compiling
   * the plan (jit) takes longer than running it.
   */
  private read<T>(work: (db: ReportClient) => Promise<T>): Promise<T> {
    return this.prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL plan_cache_mode = force_custom_plan`;
        await tx.$executeRaw`SET LOCAL jit = off`;
        return work(tx);
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead, timeout: 60_000 },
    );
  }

  private async names(
    db: ReportClient,
    companyId: string,
    keys: string[],
  ): Promise<Map<string, CouponName>> {
    const all = [...new Set(keys)];
    const hidden = all
      .filter(isHidden)
      .map((rowKey): CouponName => ({ rowKey, name: HIDDEN_ROWS[rowKey], season: null }));
    const own = await couponNames(
      db,
      companyId,
      all.filter((k) => !isHidden(k)),
    );
    return new Map([...own, ...hidden].map((c) => [c.rowKey, c]));
  }

  private filterOf(q: CouponReportSummaryDto, scope: Scope): ReportFilter {
    return {
      companyId: scope.companyId,
      from: q.from,
      to: q.to,
      season: q.season ?? null,
      rowKey: null,
    };
  }

  // ─── who may see what ───────────────────────────────────────────────────────

  private async assertRight(right: MenuRight): Promise<void> {
    await assertMenuRight(this.prisma, {
      userId: this.ctx.getUserId(),
      menuId: COUPON_REPORT_MENU_ID,
      right,
      codePrefix: 'CPNREP',
      action: right === 'export' ? 'export the Coupon Report' : 'open the Coupon Report',
    });
  }

  private companyId(): string {
    const id = this.ctx.getCompanyId();
    if (!id) {
      throwBadRequest('No company', [
        {
          field: 'company',
          message: 'pick a company at login',
          code: CouponErrorCode.COMPANY_REQUIRED,
        },
      ]);
    }
    return id;
  }

  /**
   * The one branch this user is held to, or null for none: head office sees all, anyone else the branch of the counter
   * or of the user (the rule of Change Selling Price, menu 30). A user with no branch at all is not held to one.
   */
  private async ownBranch(): Promise<string | null> {
    if (isHqUserType(this.ctx.getUserType())) return null;
    const userId = this.ctx.getUserId();
    return this.ctx.getBranchId() ?? (userId ? await userBranch(this.prisma, userId) : null);
  }

  private async scope(asked: string | undefined): Promise<Scope> {
    const companyId = this.companyId();
    const own = await this.ownBranch();
    const branches = await companyBranches(this.prisma, companyId);
    if (
      asked &&
      ((own && asked !== own) || !branches.some((b) => b.live && b.branchId === asked))
    ) {
      throwForbidden('Branch not allowed', [
        {
          field: 'branchId',
          message: `Branch ${asked} is not one this user may see`,
          code: AuthErrorCode.BRANCH_NOT_ALLOWED,
        },
      ]);
    }
    const only = asked ?? own;
    // The only branch of a shop is the whole company: numbers made for no branch belong to it too.
    const isAll = !only || (branches.length === 1 && branches[0].branchId === only);
    return { companyId, branches, branchIds: isAll ? null : [only] };
  }

  private assertDates(q: CouponReportSummaryDto): void {
    const bad = !isDay(q.from) ? 'from' : !isDay(q.to) || q.to < q.from ? 'to' : null;
    if (bad) {
      throwBadRequest('Dates are not right', [
        {
          field: bad,
          message: `from ${q.from} to ${q.to} is not a period`,
          code: COUPON_REPORT_ERROR.DATES,
        },
      ]);
    }
  }
}

function isHidden(key: string): key is HiddenRowKey {
  return Object.hasOwn(HIDDEN_ROWS, key);
}

/** A day of the calendar: 2027-02-30 has the right shape and is none. */
function isDay(text: string): boolean {
  const d = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === text;
}
