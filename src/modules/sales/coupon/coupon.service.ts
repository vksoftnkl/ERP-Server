import { Injectable } from '@nestjs/common';
import { LoyaltyCouponBatch, Prisma } from '@prisma/client';
import {
  DEFAULT_AUDIT_ACTOR,
  hasOwnProperty,
  isPresentField,
  isUniqueConstraintError,
  throwSalesBadRequest,
  throwSalesConflict,
  throwSalesNotFound,
  toNumber,
} from 'src/common/utils/module-service.utils';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { businessTodayFor } from '../../txn-date/business-day';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import type { AuditAction } from '../../audit-log/types/audit-log.types';
import { accYearOf, isoDate } from '../posting/sales-doc.utils';
import { SavePromotionSchemeDto } from '../promotion-scheme/dto/save-promotion-scheme.dto';
import { PromotionSchemeService } from '../promotion-scheme/promotion-scheme.service';
import { PromotionSchemePayload } from '../promotion-scheme/types/promotion-scheme-api.types';
import { resolveActorUuid } from '../promotion-scheme/utils/promotion-scheme.utils';
import { BlockCouponsDto, CouponRangeDto, GiveCouponsDto } from './dto/coupon-numbers.dto';
import { SaveCouponDto } from './dto/save-coupon.dto';
import {
  CouponErrorDetail,
  CouponErrorResponse,
  CouponNumbersResult,
  CouponNumberTotals,
  CouponPayload,
} from './types/coupon-api.types';
import { CouponErrorCode } from './types/coupon-error-codes';
import {
  EffectiveCoupon,
  LCB_STATUSES,
  MAX_RANGE,
  SCHEME_STATUS_OF,
  collectCouponErrors,
  couponCodeOf,
  couponStatusOf,
  isMadeByNexErp,
  schemeCodeOf,
  workingDays,
} from './utils/coupon.utils';

type Tx = Prisma.TransactionClient;
type NumberRow = {
  lcpId: string;
  lcpBranchId: string | null;
  lcpSerialNo: number | null;
  lcpStatus: string;
};

/** Rules a client clears by sending null. */
const CLEARABLE_RULES = ['prm_price_level_id', 'prm_valid_from_time', 'prm_valid_to_time'] as const;
const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
const dateOf = (iso: string | null | undefined): Date | null =>
  iso ? new Date(`${iso.slice(0, 10)}T00:00:00Z`) : null;

/**
 * A coupon is two records saved together: `sales.loyalty_coupon_batch` (its own limits and how it is given) and one
 * `sales.promotion_scheme` pointing at it (Min bill - Max bill rows, items, customers, branches, times). The scheme is
 * written by PromotionSchemeService, so a coupon obeys the same rules as an offer. No till applies it by itself:
 * every reader skips a scheme that has a prm_coupon_batch_id.
 */
@Injectable()
export class CouponService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schemes: PromotionSchemeService,
    private readonly auditLog: AuditLogService,
    private readonly ctx: RequestContextService,
  ) {}

  // ─── the coupon ─────────────────────────────────────────────────────────────

  async get(lcbId: string): Promise<CouponPayload> {
    return this.payload(this.prisma, await this.require(this.prisma, lcbId));
  }

  async seasons(): Promise<string[]> {
    const rows = await this.prisma.loyaltyCouponBatch.groupBy({
      by: ['lcbSeason'],
      where: { lcbCompId: this.companyId(), lcbIsDeleted: false, lcbSeason: { not: null } },
      _max: { lcbCreatedOn: true },
      orderBy: { _max: { lcbCreatedOn: 'desc' } },
      take: 50,
    });
    return rows.flatMap((r) => (r.lcbSeason ? [r.lcbSeason] : []));
  }

  async save(dto: SaveCouponDto): Promise<CouponPayload> {
    const compId = this.companyId();
    return this.prisma
      .$transaction(async (tx) => {
        const old = dto.lcb_id ? await this.lockOwn(tx, dto.lcb_id) : null;
        const before = old ? await this.payload(tx, old) : null;
        this.assertNotChanged(dto, before);

        const status = this.statusOf(dto, before);
        const effective = this.effective(dto, before);
        const errors = collectCouponErrors(effective);
        if (errors.length > 0) this.badRequest('Validation failed', errors);

        const prefix = isPresentField(dto, 'lcb_prefix')
          ? (dto.lcb_prefix?.toUpperCase() ?? null)
          : (before?.lcb_prefix ?? null);
        if (
          before &&
          before.numbers.made > 0 &&
          (effective.code !== before.lcb_code || prefix !== before.lcb_prefix)
        ) {
          this.conflict(
            'lcb_code',
            'numbers are already made with this code and prefix',
            CouponErrorCode.LOCKED_BY_NUMBERS,
          );
        }
        await this.assertCodeFree(tx, compId, effective.code, dto.lcb_id ?? null);

        const data = this.batchData(dto, effective, prefix, status);
        const actor = this.actor();
        const row = old
          ? await tx.loyaltyCouponBatch.update({
              where: { lcbId: old.lcbId },
              data: { ...data, lcbModifiedOn: new Date(), lcbModifiedBy: actor },
            })
          : await tx.loyaltyCouponBatch.create({
              data: {
                ...data,
                lcbCompId: compId,
                lcbCode: effective.code,
                lcbName: dto.lcb_name as string,
                lcbSource: 'CAMPAIGN',
                lcbValueType: 'SCHEME',
                lcbCreatedBy: actor,
              },
            });

        // Numbers not given yet end with the coupon; a given one keeps the dates its customer was told.
        if (old && isoDate(old.lcbValidUpto) !== isoDate(row.lcbValidUpto)) {
          await tx.loyaltyCoupon.updateMany({
            where: { lcpLcbId: row.lcbId, lcpStatus: 'MADE', lcpIsDeleted: false },
            data: {
              lcpValidUpto: row.lcbValidUpto,
              lcpModifiedOn: new Date(),
              lcpModifiedBy: actor,
            },
          });
        }

        await this.schemes.saveScheme(this.schemeDto(dto, row, effective, status, before), tx);
        const after = await this.payload(tx, row);
        await this.audit(tx, before ? 'update' : 'insert', after, before, after, 'Coupon saved');
        return after;
      }, TX_OPTIONS)
      .catch((error: unknown) => {
        // two counters saving the same new code at once: ux_lcb_code
        if (isUniqueConstraintError(error)) this.codeExists(dto.lcb_code ?? '');
        throw error;
      });
  }

  async remove(lcbId: string): Promise<{ lcb_id: string; deleted: true }> {
    return this.prisma.$transaction(async (tx) => {
      const row = await this.lockOwn(tx, lcbId);
      const before = await this.payload(tx, row);
      if (before.numbers.given > 0) {
        this.conflict(
          'lcb_id',
          `${before.numbers.given} coupons are given already`,
          CouponErrorCode.DELETE_HAS_GIVEN,
        );
      }
      const stamp = { on: new Date(), by: this.actor() };
      await tx.loyaltyCoupon.updateMany({
        where: { lcpLcbId: lcbId, lcpIsDeleted: false },
        data: {
          lcpIsDeleted: true,
          lcpIsActive: false,
          lcpModifiedOn: stamp.on,
          lcpModifiedBy: stamp.by,
        },
      });
      await tx.loyaltyCouponBatch.update({
        where: { lcbId },
        data: {
          lcbIsDeleted: true,
          lcbIsActive: false,
          lcbModifiedOn: stamp.on,
          lcbModifiedBy: stamp.by,
        },
      });
      await this.schemes.softDeleteScheme(before.rules.prm_id, undefined, tx);
      await this.audit(tx, 'cancel', before, before, null, 'Coupon deleted');
      return { lcb_id: lcbId, deleted: true as const };
    }, TX_OPTIONS);
  }

  // ─── its numbers ────────────────────────────────────────────────────────────

  async makeNumbers(dto: CouponRangeDto): Promise<CouponNumbersResult> {
    this.assertRange(dto);
    return this.prisma.$transaction(async (tx) => {
      const c = await this.lockOwn(tx, dto.lcb_id);
      const there = await tx.loyaltyCoupon.findMany({
        where: this.rangeWhere(dto),
        select: { lcpSerialNo: true },
        orderBy: { lcpSerialNo: 'asc' },
        take: 1,
      });
      if (there.length > 0) {
        this.conflict(
          'from_no',
          `number ${there[0].lcpSerialNo} is already made`,
          CouponErrorCode.NUMBERS_EXIST,
        );
      }

      const before = await this.totals(tx, c.lcbId);
      const today = await this.today(tx, c.lcbCompId);
      const common = {
        lcpCompId: c.lcbCompId,
        lcpBranchId: this.ctx.getWorkBranchId(),
        lcpAccYear: accYearOf(today),
        lcpLcbId: c.lcbId,
        lcpIssuedOn: dateOf(today) as Date,
        lcpValidUpto: c.lcbValidUpto,
        lcpFaceValue: 0,
        lcpStatus: 'MADE',
        lcpCreatedBy: this.actor(),
      };
      const rows: Prisma.LoyaltyCouponCreateManyInput[] = [];
      for (let no = dto.from_no; no <= dto.to_no; no += 1) {
        rows.push({ ...common, lcpSerialNo: no, lcpCode: couponCodeOf(c.lcbPrefix, no) });
      }
      // Another coupon of the company may share the prefix: give a clashing number new letters.
      for (let round = 0; round < 5; round += 1) {
        const taken = await this.takenCodes(tx, c.lcbCompId, rows);
        if (taken.size === 0) break;
        for (const row of rows) {
          if (taken.has(row.lcpCode))
            row.lcpCode = couponCodeOf(c.lcbPrefix, row.lcpSerialNo as number);
        }
      }
      for (let i = 0; i < rows.length; i += 1000) {
        await tx.loyaltyCoupon.createMany({ data: rows.slice(i, i + 1000) });
      }
      return this.numbersDone(tx, c, dto, before, rows.length, 'Coupon numbers made');
    }, TX_OPTIONS);
  }

  async giveNumbers(dto: GiveCouponsDto): Promise<CouponNumbersResult> {
    this.assertRange(dto);
    return this.prisma.$transaction(async (tx) => {
      const c = await this.lockOwn(tx, dto.lcb_id);
      const scheme = await this.schemeOf(tx, c.lcbId);
      if (couponStatusOf(scheme.prmStatus) !== 'ACTIVE') {
        this.conflict('lcb_id', 'only an active coupon can be given', CouponErrorCode.NOT_ACTIVE);
      }
      const today = await this.today(tx, c.lcbCompId);
      const giveFrom = isoDate(c.lcbGiveFrom);
      const giveUpto = isoDate(c.lcbGiveUpto);
      if ((giveFrom && today < giveFrom) || (giveUpto && today > giveUpto)) {
        this.conflict(
          'lcb_give_from',
          'today is outside the giving dates',
          CouponErrorCode.GIVE_DATE_CLOSED,
        );
      }
      const days = workingDays(today, {
        from: isoDate(c.lcbValidFrom) ?? today,
        upto: isoDate(c.lcbValidUpto) ?? today,
        days: c.lcbValidityDays ?? 0,
        startsAfter: c.lcbStartsAfterDays,
      });
      if (!days)
        this.conflict(
          'lcb_valid_upto',
          'a coupon given today has no day left',
          CouponErrorCode.NO_DAY_LEFT,
        );

      const custId = dto.cust_id ?? null;
      if (!custId && c.lcbGiveNeedCust) {
        this.badRequest('Validation failed', [
          {
            field: 'cust_id',
            message: 'this coupon needs a customer',
            code: CouponErrorCode.CUSTOMER_NEEDED,
          },
        ]);
      }
      const before = await this.totals(tx, c.lcbId);
      const rows = this.oneBranch(await this.rowsOf(tx, dto));
      this.assertAll(rows, ['MADE'], CouponErrorCode.NUMBERS_NOT_FREE);
      if (custId) await this.assertCustomer(tx, c, custId, rows.length);

      const done = await tx.loyaltyCoupon.updateMany({
        where: { lcpId: { in: rows.map((r) => r.lcpId) }, lcpStatus: 'MADE' },
        data: {
          lcpStatus: 'ISSUED',
          lcpCustId: custId,
          lcpGivenOn: dateOf(today),
          lcpGivenBy: this.actor(),
          lcpIssuedOn: dateOf(today) as Date,
          lcpAccYear: accYearOf(today),
          lcpValidFrom: dateOf(days.from),
          lcpValidUpto: dateOf(days.upto),
          lcpModifiedOn: new Date(),
          lcpModifiedBy: this.actor(),
        },
      });
      this.assertDone(done.count, rows.length, CouponErrorCode.NUMBERS_NOT_FREE);
      return this.numbersDone(
        tx,
        c,
        dto,
        before,
        rows.length,
        custId ? `Coupons given to ${custId}` : 'Coupons given by hand',
      );
    }, TX_OPTIONS);
  }

  async blockNumbers(dto: BlockCouponsDto): Promise<CouponNumbersResult> {
    this.assertRange(dto);
    return this.prisma.$transaction(async (tx) => {
      const c = await this.lock(tx, dto.lcb_id);
      // By id, the order in which a bill locks its numbers: the two wait for each other and never in a ring.
      await tx.$queryRaw`
        SELECT lcp_id FROM sales.loyalty_coupon
         WHERE lcp_lcb_id = ${dto.lcb_id}::uuid AND lcp_is_deleted = false
           AND lcp_serial_no BETWEEN ${dto.from_no}::int AND ${dto.to_no}::int
         ORDER BY lcp_id FOR UPDATE`;
      const before = await this.totals(tx, c.lcbId);
      const rows = await this.rowsOf(tx, dto);
      this.assertAll(rows, ['MADE', 'ISSUED'], CouponErrorCode.NUMBERS_NOT_BLOCKABLE);
      const today = await this.today(tx, c.lcbCompId);
      const done = await tx.loyaltyCoupon.updateMany({
        where: { lcpId: { in: rows.map((r) => r.lcpId) }, lcpStatus: { in: ['MADE', 'ISSUED'] } },
        data: {
          lcpStatus: 'BLOCKED',
          lcpCancelledOn: dateOf(today),
          lcpCancelledBy: resolveActorUuid(this.ctx.getUserId()),
          lcpCancelReason: dto.reason,
          lcpModifiedOn: new Date(),
          lcpModifiedBy: this.actor(),
        },
      });
      this.assertDone(done.count, rows.length, CouponErrorCode.NUMBERS_NOT_BLOCKABLE);
      return this.numbersDone(tx, c, dto, before, rows.length, `Coupons blocked: ${dto.reason}`);
    }, TX_OPTIONS);
  }

  // ─── save, piece by piece ───────────────────────────────────────────────────

  private statusOf(dto: SaveCouponDto, before: CouponPayload | null): string {
    const status = dto.lcb_status?.toUpperCase() ?? before?.lcb_status ?? 'DRAFT';
    if (!(LCB_STATUSES as readonly string[]).includes(status)) {
      this.badRequest('Validation failed', [
        {
          field: 'lcb_status',
          message: `lcb_status must be one of ${LCB_STATUSES.join(', ')}`,
          code: CouponErrorCode.VALUE_NOT_ALLOWED,
        },
      ]);
    }
    return status;
  }

  private effective(dto: SaveCouponDto, before: CouponPayload | null): EffectiveCoupon {
    const pick = <K extends keyof SaveCouponDto & keyof CouponPayload>(
      key: K,
      fallback: CouponPayload[K],
    ): CouponPayload[K] =>
      (dto[key] !== undefined ? dto[key] : (before?.[key] ?? fallback)) as CouponPayload[K];
    const slabs = dto.rules?.slabs ?? before?.rules.slabs ?? [];
    return {
      code: pick('lcb_code', '').toUpperCase(),
      name: (pick('lcb_name', '') ?? '').trim(),
      measureOn: pick('lcb_measure_on', 'BILL').toUpperCase(),
      paidBy: pick('lcb_paid_by', 'ANY').toUpperCase(),
      belowCost: pick('lcb_below_cost', 'REFUSE').toUpperCase(),
      giveBy: pick('lcb_give_by', 'HAND').toUpperCase(),
      needCust: pick('lcb_give_need_cust', false),
      billAbove: pick('lcb_give_bill_above', 0),
      every: pick('lcb_give_every', 0),
      maxPercOfBill: pick('lcb_max_perc_of_bill', 0),
      from: isoDate(pick('lcb_valid_from', null)),
      upto: isoDate(pick('lcb_valid_upto', null)),
      days: pick('lcb_validity_days', 0) ?? 0,
      startsAfter: pick('lcb_starts_after_days', 0),
      giveFrom: isoDate(pick('lcb_give_from', null)),
      giveUpto: isoDate(pick('lcb_give_upto', null)),
      benefit: (dto.rules?.prm_benefit ?? before?.rules.prm_benefit ?? 'DISC_AMT').toUpperCase(),
      chosenItems:
        (dto.rules?.prm_item_scope ?? before?.rules.prm_item_scope ?? 'ALL').toUpperCase() ===
        'LIST',
      rows: slabs.map((s) => ({ min: s.prs_exceeds ?? 0, max: s.prs_upto ?? null })),
    };
  }

  private batchData(
    dto: SaveCouponDto,
    e: EffectiveCoupon,
    prefix: string | null,
    status: string,
  ): Prisma.LoyaltyCouponBatchUncheckedUpdateInput &
    Partial<Prisma.LoyaltyCouponBatchUncheckedCreateInput> {
    // Prisma leaves out a key whose value is undefined, so a key not sent keeps its column.
    return {
      lcbCode: e.code,
      lcbName: dto.lcb_name,
      lcbIsActive: status !== 'STOPPED',
      lcbSeason: dto.lcb_season,
      lcbPrintingCost: dto.lcb_printing_cost,
      lcbRemarks: dto.lcb_remarks,
      lcbMeasureOn: e.measureOn,
      lcbAmountWithGst: dto.lcb_amount_with_gst,
      lcbMaxPerBill: dto.lcb_max_per_bill,
      lcbMaxPerCustDay: dto.lcb_max_per_cust_day,
      lcbMaxPercOfBill: dto.lcb_max_perc_of_bill,
      lcbPaidBy: e.paidBy,
      lcbBelowCost: e.belowCost,
      lcbValidFrom: dateOf(e.from),
      lcbValidUpto: dateOf(e.upto),
      // ck_lcb_validity_days: none is NULL, not 0
      lcbValidityDays:
        dto.lcb_validity_days === undefined ? undefined : dto.lcb_validity_days || null,
      lcbStartsAfterDays: dto.lcb_starts_after_days,
      lcbGiveBy: e.giveBy,
      lcbGiveNeedCust: e.needCust,
      lcbGiveBillAbove: dto.lcb_give_bill_above,
      lcbGiveEvery: dto.lcb_give_every,
      lcbGiveMaxPerBill: dto.lcb_give_max_per_bill,
      lcbGiveMaxPerCust: dto.lcb_give_max_per_cust,
      lcbGiveFrom: dateOf(e.giveFrom),
      lcbGiveUpto: dateOf(e.giveUpto),
      lcbPrefix: prefix,
      lcbBranchScope: dto.rules?.prm_branch_scope?.toUpperCase(),
    };
  }

  /** The scheme behind the coupon: what the screen sent, plus the fields that follow from the coupon itself. */
  private schemeDto(
    dto: SaveCouponDto,
    row: LoyaltyCouponBatch,
    e: EffectiveCoupon,
    status: string,
    before: CouponPayload | null,
  ): SavePromotionSchemeDto {
    const rules = Object.fromEntries(
      Object.entries(dto.rules ?? {}).filter(([, value]) => value !== undefined),
    ) as Partial<SavePromotionSchemeDto>;
    // The DTO turns a null that was sent into undefined. For these it means "clear it", and the scheme service
    // clears a column whose key it sees.
    const cleared = Object.fromEntries(
      CLEARABLE_RULES.filter(
        (key) => dto.rules && hasOwnProperty(dto.rules, key) && dto.rules[key] === undefined,
      ).map((key) => [key, null]),
    );
    const schemeStatus = SCHEME_STATUS_OF[status];
    const newlyActive = status === 'ACTIVE' && before?.lcb_status !== 'ACTIVE';
    return {
      ...rules,
      ...cleared,
      ...(before ? { prm_id: before.rules.prm_id } : { prm_comp_id: row.lcbCompId }),
      prm_code: schemeCodeOf(row.lcbCode),
      prm_name: row.lcbName,
      prm_status: schemeStatus,
      ...(newlyActive
        ? { prm_approved_by: this.ctx.getUserId(), prm_approved_on: new Date().toISOString() }
        : {}),
      prm_apply_on: e.measureOn === 'ITEMS' ? 'ITEM_AMOUNT' : 'BILL_AMOUNT',
      prm_benefit: e.benefit,
      prm_auto_apply: false,
      prm_calc_on_amount_type: 'NET_AMOUNT',
      prm_include_tax: row.lcbAmountWithGst,
      prm_start_date: e.from as string,
      prm_end_date: e.upto as string,
      prm_coupon_batch_id: row.lcbId,
      prm_is_active: true,
    } as SavePromotionSchemeDto;
  }

  private assertNotChanged(dto: SaveCouponDto, before: CouponPayload | null): void {
    if (!before || dto.expected_modified_on === undefined) return;
    // The scheme's stamp, not the coupon's: using a coupon on a bill moves the coupon's own.
    if ((dto.expected_modified_on ?? null) !== (before.rules.prm_modified_on ?? null)) {
      this.conflict(
        'expected_modified_on',
        'someone else saved this coupon',
        CouponErrorCode.CHANGED_BY_OTHER,
      );
    }
  }

  private async assertCodeFree(tx: Tx, compId: string, code: string, ownId: string | null) {
    const clash = await tx.loyaltyCouponBatch.findFirst({
      where: {
        lcbCompId: compId,
        lcbIsDeleted: false,
        lcbCode: code,
        ...(ownId ? { lcbId: { not: ownId } } : {}),
      },
      select: { lcbId: true },
    });
    if (clash) this.codeExists(code);
  }

  // ─── numbers, piece by piece ────────────────────────────────────────────────

  private assertRange(dto: CouponRangeDto): void {
    if (dto.to_no < dto.from_no) {
      this.badRequest('Validation failed', [
        { field: 'to_no', message: 'to_no is below from_no', code: CouponErrorCode.RANGE_INVALID },
      ]);
    }
    if (dto.to_no - dto.from_no + 1 > MAX_RANGE) {
      this.badRequest('Validation failed', [
        {
          field: 'to_no',
          message: `at most ${MAX_RANGE} numbers in one go`,
          code: CouponErrorCode.RANGE_TOO_BIG,
        },
      ]);
    }
  }

  private rangeWhere(dto: CouponRangeDto): Prisma.LoyaltyCouponWhereInput {
    return {
      lcpLcbId: dto.lcb_id,
      lcpIsDeleted: false,
      lcpSerialNo: { gte: dto.from_no, lte: dto.to_no },
    };
  }

  /** Every coupon numbered from - to. Two branches that worked offline may both hold a number: both come back. */
  private async rowsOf(tx: Tx, dto: CouponRangeDto): Promise<NumberRow[]> {
    const found = await tx.loyaltyCoupon.findMany({
      where: this.rangeWhere(dto),
      select: { lcpId: true, lcpBranchId: true, lcpSerialNo: true, lcpStatus: true },
      orderBy: { lcpSerialNo: 'asc' },
    });
    const made = new Set(found.map((row) => row.lcpSerialNo));
    for (let no = dto.from_no; no <= dto.to_no; no += 1) {
      if (!made.has(no)) {
        this.conflict('from_no', `number ${no} is not made`, CouponErrorCode.NUMBERS_MISSING);
      }
    }
    return found;
  }

  /** One coupon per number, for giving: this branch's own where two branches hold it. Neither its own = refused. */
  private oneBranch(rows: NumberRow[]): NumberRow[] {
    const branchId = this.ctx.getWorkBranchId();
    const byNo = new Map<number | null, NumberRow[]>();
    for (const row of rows) byNo.set(row.lcpSerialNo, [...(byNo.get(row.lcpSerialNo) ?? []), row]);
    return [...byNo.values()].map((same) => {
      const own = same.length === 1 ? same[0] : same.find((r) => r.lcpBranchId === branchId);
      if (!own) {
        this.conflict(
          'from_no',
          `number ${same[0].lcpSerialNo} is held by ${same.length} other branches`,
          CouponErrorCode.NUMBERS_TWO_BRANCHES,
        );
      }
      return own;
    });
  }

  private assertAll(rows: NumberRow[], allowed: string[], code: CouponErrorCode): void {
    const bad = rows.filter((r) => !allowed.includes(r.lcpStatus));
    if (bad.length > 0) {
      this.conflict(
        'from_no',
        `${bad.length} of these numbers, from ${bad[0].lcpSerialNo}, are ${bad[0].lcpStatus}`,
        code,
      );
    }
  }

  /** A bill used one of them between our read and our write. */
  private assertDone(count: number, wanted: number, code: CouponErrorCode): void {
    if (count !== wanted)
      this.conflict('from_no', `${wanted - count} numbers changed meanwhile`, code);
  }

  private async assertCustomer(tx: Tx, c: LoyaltyCouponBatch, custId: string, adding: number) {
    const customer = await tx.customer.findFirst({
      where: {
        cusId: custId,
        cusIsDeleted: false,
        OR: [{ cusCompanyId: c.lcbCompId }, { cusCompanyId: null }],
      },
      select: { cusId: true },
    });
    if (!customer) {
      throwSalesNotFound<CouponErrorDetail, CouponErrorResponse>(
        'Customer not found',
        'cust_id',
        `cust_id ${custId} was not found`,
        CouponErrorCode.CUSTOMER_NOT_FOUND,
      );
    }
    if (c.lcbGiveMaxPerCust === 0) return;
    const has = await tx.loyaltyCoupon.count({
      where: {
        lcpLcbId: c.lcbId,
        lcpCustId: custId,
        lcpIsDeleted: false,
        lcpStatus: { notIn: ['BLOCKED', 'CANCELLED'] },
      },
    });
    if (has + adding > c.lcbGiveMaxPerCust) {
      this.conflict(
        'cust_id',
        `the customer has ${has} of at most ${c.lcbGiveMaxPerCust}`,
        CouponErrorCode.CUSTOMER_LIMIT,
      );
    }
  }

  private async takenCodes(
    tx: Tx,
    compId: string,
    rows: Prisma.LoyaltyCouponCreateManyInput[],
  ): Promise<Set<string>> {
    const found = await tx.$queryRaw<{ code: string }[]>`
      SELECT upper(lcp_code) AS code
        FROM sales.loyalty_coupon
       WHERE lcp_comp_id = ${compId}::uuid
         AND upper(lcp_code) = ANY(${rows.map((r) => r.lcpCode)}::text[])
         AND lcp_is_deleted = false`;
    return new Set(found.map((r) => r.code));
  }

  private async numbersDone(
    tx: Tx,
    c: LoyaltyCouponBatch,
    dto: CouponRangeDto,
    before: CouponNumberTotals,
    count: number,
    notes: string,
  ): Promise<CouponNumbersResult> {
    const range = { from_no: dto.from_no, to_no: dto.to_no, count };
    const numbers = await this.totals(tx, c.lcbId);
    await this.audit(
      tx,
      'update',
      { lcb_id: c.lcbId, lcb_name: c.lcbName },
      before,
      numbers,
      `${notes} (${dto.from_no} - ${dto.to_no})`,
    );
    return { lcb_id: c.lcbId, ...range, numbers };
  }

  private async totals(client: Tx | PrismaService, lcbId: string): Promise<CouponNumberTotals> {
    const rows = await client.$queryRaw<CouponNumberTotals[]>`
      SELECT count(*)::int                                                       AS made,
             count(*) FILTER (WHERE lcp_status = 'MADE')::int                    AS not_given,
             count(*) FILTER (WHERE lcp_given_on IS NOT NULL)::int               AS given,
             count(*) FILTER (WHERE lcp_status IN ('REDEEMED', 'PARTIAL'))::int  AS used,
             count(*) FILTER (WHERE lcp_status = 'BLOCKED')::int                 AS blocked,
             count(*) FILTER (WHERE lcp_status = 'ISSUED'
                                AND lcp_valid_upto >= CURRENT_DATE)::int          AS open,
             COALESCE(max(lcp_serial_no), 1000)::int + 1                         AS next_no
        FROM sales.loyalty_coupon
       WHERE lcp_lcb_id = ${lcbId}::uuid
         AND lcp_is_deleted = false`;
    return rows[0];
  }

  // ─── reading ────────────────────────────────────────────────────────────────

  private companyId(): string {
    const id = this.ctx.getCompanyId();
    if (!id) {
      this.badRequest('No company', [
        {
          field: 'company',
          message: 'pick a company at login',
          code: CouponErrorCode.COMPANY_REQUIRED,
        },
      ]);
    }
    return id;
  }

  private today(client: Tx, companyId: string): Promise<string> {
    return businessTodayFor(client, { companyId, branchId: this.ctx.getWorkBranchId() });
  }

  private async require(client: Tx | PrismaService, lcbId: string): Promise<LoyaltyCouponBatch> {
    const row = await client.loyaltyCouponBatch.findFirst({
      where: { lcbId, lcbCompId: this.companyId(), lcbIsDeleted: false, lcbValueType: 'SCHEME' },
    });
    if (!row) this.notFound(lcbId);
    return row;
  }

  /** Every write of a coupon or its numbers goes one after the other. */
  private async lock(tx: Tx, lcbId: string): Promise<LoyaltyCouponBatch> {
    await tx.$queryRaw`SELECT 1 FROM sales.loyalty_coupon_batch WHERE lcb_id = ${lcbId}::uuid FOR UPDATE`;
    return this.require(tx, lcbId);
  }

  /**
   * `lock`, for everything but Block: a batch NexERP made itself is not changed here. Its last date and amount are
   * promised to the customers who hold its coupons.
   */
  private async lockOwn(tx: Tx, lcbId: string): Promise<LoyaltyCouponBatch> {
    const row = await this.lock(tx, lcbId);
    if (isMadeByNexErp(row)) {
      this.conflict('lcb_id', 'NexERP made this coupon', CouponErrorCode.MADE_BY_NEXERP);
    }
    return row;
  }

  private async schemeOf(client: Tx | PrismaService, lcbId: string) {
    const scheme = await client.promotionScheme.findFirst({
      where: { prmCouponBatchId: lcbId, prmIsDeleted: false },
      select: { prmId: true, prmStatus: true },
    });
    if (!scheme) this.notFound(lcbId);
    return scheme;
  }

  private async payload(client: Tx | PrismaService, c: LoyaltyCouponBatch): Promise<CouponPayload> {
    const { prmId } = await this.schemeOf(client, c.lcbId);
    const rules: PromotionSchemePayload = await this.schemes.getSchemeById(prmId, client);
    const company = await client.company.findUnique({
      where: { compId: c.lcbCompId },
      select: { compName: true },
    });
    return {
      lcb_id: c.lcbId,
      lcb_comp_id: c.lcbCompId,
      lcb_comp_name: company?.compName ?? null,
      lcb_code: c.lcbCode,
      lcb_name: c.lcbName,
      lcb_status: couponStatusOf(rules.prm_status),
      lcb_season: c.lcbSeason,
      lcb_printing_cost: toNumber(c.lcbPrintingCost),
      lcb_remarks: c.lcbRemarks,
      lcb_measure_on: c.lcbMeasureOn,
      lcb_amount_with_gst: c.lcbAmountWithGst,
      lcb_max_per_bill: c.lcbMaxPerBill,
      lcb_max_per_cust_day: c.lcbMaxPerCustDay,
      lcb_max_perc_of_bill: toNumber(c.lcbMaxPercOfBill),
      lcb_paid_by: c.lcbPaidBy,
      lcb_below_cost: c.lcbBelowCost,
      lcb_valid_from: isoDate(c.lcbValidFrom),
      lcb_valid_upto: isoDate(c.lcbValidUpto),
      lcb_validity_days: c.lcbValidityDays ?? 0,
      lcb_starts_after_days: c.lcbStartsAfterDays,
      lcb_give_by: c.lcbGiveBy,
      lcb_give_bill_above: toNumber(c.lcbGiveBillAbove),
      lcb_give_every: toNumber(c.lcbGiveEvery),
      lcb_give_max_per_bill: c.lcbGiveMaxPerBill,
      lcb_give_max_per_cust: c.lcbGiveMaxPerCust,
      lcb_give_need_cust: c.lcbGiveNeedCust,
      lcb_give_from: isoDate(c.lcbGiveFrom),
      lcb_give_upto: isoDate(c.lcbGiveUpto),
      lcb_prefix: c.lcbPrefix,
      lcb_created_on: c.lcbCreatedOn.toISOString(),
      lcb_created_by: c.lcbCreatedBy,
      lcb_modified_on: c.lcbModifiedOn?.toISOString() ?? null,
      lcb_modified_by: c.lcbModifiedBy,
      rules,
      numbers: await this.totals(client, c.lcbId),
    };
  }

  // ─── small things ───────────────────────────────────────────────────────────

  private actor(): string {
    return this.ctx.getUserId() ?? DEFAULT_AUDIT_ACTOR;
  }

  private async audit(
    tx: Tx,
    action: Extract<AuditAction, 'insert' | 'update' | 'cancel'>,
    c: { lcb_id: string; lcb_name: string },
    originalRecord: unknown,
    modifiedRecord: unknown,
    notes: string,
  ): Promise<void> {
    await this.auditLog.logEntityChange(
      {
        action,
        tableName: 'loyalty coupon batch',
        screenName: 'Coupons',
        screenType: 'master',
        pk: c.lcb_id,
        displayName: c.lcb_name,
        originalRecord,
        modifiedRecord,
        userId: this.actor(),
        notes,
      },
      tx,
    );
  }

  private badRequest(message: string, errors: CouponErrorDetail[]): never {
    throwSalesBadRequest<CouponErrorDetail, CouponErrorResponse>(message, errors);
  }

  private conflict(field: string, message: string, code: CouponErrorCode): never {
    throwSalesConflict<CouponErrorDetail, CouponErrorResponse>(message, [{ field, message, code }]);
  }

  private codeExists(code: string): never {
    this.conflict('lcb_code', `coupon code ${code} is already used`, CouponErrorCode.CODE_EXISTS);
  }

  private notFound(lcbId: string): never {
    throwSalesNotFound<CouponErrorDetail, CouponErrorResponse>(
      'Coupon not found',
      'lcb_id',
      `lcb_id ${lcbId} was not found`,
      CouponErrorCode.NOT_FOUND,
    );
  }
}
