import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { throwSalesBadRequest, throwSalesConflict } from 'src/common/utils/module-service.utils';
import { isUniqueConstraintError, throwForbidden } from '../../../common/utils/module-shared.utils';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { isOfflineSite } from '../../../config/offline-site';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuthErrorCode } from '../../auth/types/auth-error-codes';
import { walkInCustomers } from '../../reports/coupon-report/coupon-report.sql';
import { AppSettingValueService } from '../../settings/appSettings/app-setting-value.service';
import {
  AppSettingEffectiveItem,
  AppSettingScope,
} from '../../settings/appSettings/types/app-settings-api.types';
import { businessTodayFor } from '../../txn-date/business-day';
import { reasonText } from '../../whatsapp/wa-offer.rule';
import { WaOfferService } from '../../whatsapp/wa-offer.service';
import { waRefuse } from '../../whatsapp/wa-errors';
import { WA_CODES } from '../../whatsapp/wa.constants';
import { CouponErrorCode } from '../coupon/types/coupon-error-codes';
import { addDays } from '../posting/sales-doc.utils';
import { CouponPersonalService, type OccasionGroup } from '../quick-coupon/coupon-personal.service';
import type { OccasionTermsDto, SaveOccasionSettingsDto } from './occasion-coupon.dto';
import {
  type DuePerson,
  dueRows,
  giveToken,
  markSamePerson,
  toGive,
  undecided,
} from './occasion-coupon.rule';
import {
  type DayWindow,
  dueCoupons,
  dueCustomers,
  isBranchOf,
  lastBills,
  monthCounts,
  occasionsOf,
  type OccasionClient,
} from './occasion-coupon.sql';
import {
  type Occasion,
  type OccasionCouponErrorDetail,
  OccasionCouponErrorCode,
  type OccasionCouponErrorResponse,
  type OccasionDue,
  type OccasionSettings,
  type OccasionTerms,
  OCCASIONS,
  MOST_AT_ONCE,
  type PrepareResult,
  type SendResult,
  type ToGiveTerms,
} from './occasion-coupon.types';

const TX_OPTIONS = { maxWait: 10_000, timeout: 60_000 };

/** The part of the settings of an occasion, as the screen names it. */
const PART = { BIRTHDAY: 'birthday', WEDDING: 'wedding' } as const;
/** The setting behind each field, after `coupon.birthday_` / `coupon.wedding_`. */
const FIELD_KEYS = {
  amount: 'amount',
  minBill: 'min_bill',
  daysBefore: 'days_before',
  daysAfter: 'days_after',
} as const;
type Field = keyof typeof FIELD_KEYS;
const FIELDS = Object.keys(FIELD_KEYS) as Field[];
const keyOf = (occasion: Occasion, field: Field): string =>
  `coupon.${PART[occasion]}_${FIELD_KEYS[field]}`;
const USED_AT_KEY = 'coupon.occasion_used_at';

const cents = (v: number): number =>
  new Prisma.Decimal(v).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).toNumber();

/** As Quick Coupon (QCPN_MIN_BILL_LOW): the bill must be at least the amount off, so 0 is too low as well. */
const minBillTooLow = (t: { amount: number; minBill: number }): boolean => t.minBill < t.amount;
const minBillError = (part: string): OccasionCouponErrorDetail => ({
  field: `${part}.minBill`,
  message: 'minBill is below amount',
  code: OccasionCouponErrorCode.SETTING_WRONG,
});

/**
 * Birthday and Wedding Coupons (menu 329). Works on the main server only, so nobody can get two (plan D11).
 *
 * `prepare` gives every coupon at once, so its code can be told at the counter whatever becomes of a message. `send` only
 * sends the message of a coupon already given. Nothing is sent by itself: coupon.occasion_send_mode = AUTO is not built.
 */
@Injectable()
export class OccasionCouponService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly personal: CouponPersonalService,
    private readonly appSettings: AppSettingValueService,
    private readonly ctx: RequestContextService,
    private readonly config: ConfigService,
    private readonly offers: WaOfferService,
  ) {}

  // ─── "Set once" ─────────────────────────────────────────────────────────────

  async settings(): Promise<OccasionSettings> {
    this.assertMainServer();
    return this.read(await this.effective(this.companyId()));
  }

  /** Writes only what changed, in one transaction, for the whole company. Each change is in the App Settings history. */
  async saveSettings(dto: SaveOccasionSettingsDto): Promise<OccasionSettings> {
    this.assertMainServer();
    const companyId = this.companyId();
    const items = await this.effective(companyId);
    const wanted = this.checked(dto, items);
    const changed = [...wanted].filter(([key, value]) => {
      const now = items.get(key)?.value ?? null;
      return typeof value === 'number' ? now === null || Number(now) !== value : now !== value;
    });
    if (changed.length > 0) {
      await this.appSettings.save(
        changed.map(([asvSettingKey, value]) => ({
          asvSettingKey,
          asvScope: AppSettingScope.COMPANY,
          asvCompanyId: companyId,
          asvValue: String(value),
        })),
      );
    }
    return this.read(await this.effective(companyId));
  }

  /** The values to keep by setting key; the limits of the days come from the settings catalog. */
  private checked(
    dto: SaveOccasionSettingsDto,
    items: Map<string, AppSettingEffectiveItem>,
  ): Map<string, number | string> {
    const errors: OccasionCouponErrorDetail[] = [];
    const wrong = (field: string, message: string) =>
      errors.push({ field, message, code: OccasionCouponErrorCode.SETTING_WRONG });
    const values = new Map<string, number | string>();
    for (const occasion of OCCASIONS) {
      const part = PART[occasion];
      const terms: OccasionTermsDto = dto[part];
      for (const field of FIELDS) {
        const key = keyOf(occasion, field);
        const isDays = field === 'daysBefore' || field === 'daysAfter';
        const min = items.get(key)?.asdMinValue ?? 0;
        const max = items.get(key)?.asdMaxValue ?? Infinity;
        const value = terms[field];
        if (value === null || value === undefined) wrong(`${part}.${field}`, 'is empty');
        else if (value < min || value > max || (isDays && !Number.isInteger(value))) {
          wrong(`${part}.${field}`, `${value} is not allowed`);
        } else values.set(key, isDays ? value : cents(value));
      }
      const amount = values.get(keyOf(occasion, 'amount'));
      const minBill = values.get(keyOf(occasion, 'minBill'));
      if (typeof amount === 'number' && typeof minBill === 'number') {
        if (minBillTooLow({ amount, minBill })) errors.push(minBillError(part));
      }
    }
    if (dto.usedAt === 'ALL' || dto.usedAt === 'BRANCH') values.set(USED_AT_KEY, dto.usedAt);
    else wrong('usedAt', 'must be ALL or BRANCH');
    if (errors.length > 0) this.settingWrong(errors);
    return values;
  }

  private settingWrong(errors: OccasionCouponErrorDetail[]): never {
    throwSalesBadRequest<OccasionCouponErrorDetail, OccasionCouponErrorResponse>(
      'Validation failed',
      errors,
    );
  }

  private read(items: Map<string, AppSettingEffectiveItem>): OccasionSettings {
    // An emptied setting goes by its start value.
    const text = (key: string): string => {
      const item = items.get(key);
      return item?.value ?? item?.asdDefaultValue ?? '';
    };
    const number = (key: string): number => Number(text(key)) || 0;
    const terms = (occasion: Occasion): OccasionTerms => ({
      amount: cents(number(keyOf(occasion, 'amount'))),
      minBill: cents(number(keyOf(occasion, 'minBill'))),
      daysBefore: number(keyOf(occasion, 'daysBefore')),
      daysAfter: number(keyOf(occasion, 'daysAfter')),
    });
    return {
      birthday: terms('BIRTHDAY'),
      wedding: terms('WEDDING'),
      usedAt: text(USED_AT_KEY) === 'BRANCH' ? 'BRANCH' : 'ALL',
      sendMode: text('coupon.occasion_send_mode'),
      autoSendTime: text('coupon.auto_send_time'),
      autoDailyLimit: number('coupon.auto_daily_limit'),
      autoMonthBudget: number('coupon.auto_month_budget'),
    };
  }

  // ─── the coupons ────────────────────────────────────────────────────────────

  /**
   * Makes and gives the missing coupons: from "days before" up to the day itself, for the whole company. `token` stands
   * for what the user confirmed on the list; it is worked out again under the lock, and unless it is the same nothing is
   * given. So a second screen, or a second press, gives nobody anything twice. A coupon once given keeps its amount
   * when the settings change.
   */
  async prepare(token: string): Promise<PrepareResult> {
    this.assertMainServer();
    const companyId = this.companyId();
    return this.prisma
      .$transaction(async (tx) => {
        await this.personal.lockKey(tx, `occasion_coupon|${companyId}`);
        const settings = this.read(await this.effective(companyId, tx));
        this.assertGivable(settings);
        const today = await this.today(tx, companyId);
        const walkIns = await walkInCustomers(tx, companyId);
        const people = await this.people(
          tx,
          { companyId, today, walkIns, branchId: null },
          settings,
        );
        const give = toGive(people, today);
        if (giveToken(companyId, today, settings, give) !== token) this.changed();
        await this.personal.giveOccasion(tx, companyId, today, this.groups(give, settings));
        const birthday = give.filter((c) => c.occasion === 'BIRTHDAY').length;
        return { today, made: give.length, birthday, wedding: give.length - birthday };
      }, TX_OPTIONS)
      .catch((error: unknown) => {
        // A coupon or code that came in beside the lock: everything is undone, the next press starts afresh.
        if (isUniqueConstraintError(error)) this.changed();
        throw error;
      });
  }

  /** The messages of these coupons, one transaction each; they go out behind the answer. */
  async send(requestId: string, couponIds: string[]): Promise<SendResult> {
    this.assertMainServer();
    const companyId = this.companyId();
    const ids = [...new Set(couponIds.map((id) => id.toLowerCase()))];
    if (ids.length === 0) waRefuse(WA_CODES.BATCH_EMPTY, 'couponIds is empty', 'couponIds');
    if (ids.length > MOST_AT_ONCE) {
      throwSalesBadRequest<OccasionCouponErrorDetail, OccasionCouponErrorResponse>('Too many', [
        {
          field: 'couponIds',
          message: `${ids.length} coupons in one request, at most ${MOST_AT_ONCE}`,
          code: OccasionCouponErrorCode.TOO_MANY,
        },
      ]);
    }
    const occasions = await occasionsOf(this.prisma, companyId, ids);
    const { repeated, results } = await this.offers.sendMany({
      companyId,
      batchId: requestId.toLowerCase(),
      // One that is no birthday or wedding coupon of this company is refused there: not found.
      items: ids.map((couponId) => ({ couponId, messageKey: occasions.get(couponId) ?? null })),
      trigger: 'BULK',
    });
    const started = results.filter((r) => r.started).length;
    return { requestId, repeated, started, notSent: results.length - started, results };
  }

  /** The tiles, the list and what `prepare` would give. Writes nothing. */
  async due(branchId: string | null, mayCreate = false): Promise<OccasionDue> {
    this.assertMainServer();
    const companyId = this.companyId();
    if (branchId && !(await isBranchOf(this.prisma, companyId, branchId))) {
      throwForbidden('Branch not allowed', [
        {
          field: 'branchId',
          message: `Branch ${branchId} is not a branch of this company`,
          code: AuthErrorCode.BRANCH_NOT_ALLOWED,
        },
      ]);
    }
    const settings = this.read(await this.effective(companyId));
    const [today, walkIns] = await Promise.all([
      this.today(this.prisma, companyId),
      walkInCustomers(this.prisma, companyId),
    ]);
    const q = { companyId, today, walkIns, branchId };
    const [coupons, people, month, site] = await Promise.all([
      dueCoupons(this.prisma, { ...q, windows: this.windows(settings) }),
      this.people(this.prisma, q, settings),
      monthCounts(this.prisma, q),
      this.offers.site(companyId),
    ]);
    const offers = await this.offers.views(
      site,
      coupons.map((c) => ({ couponId: c.couponId, messageKey: c.occasion })),
    );
    const rows = dueRows(coupons, people, today, offers, mayCreate);
    const noSend = site.block?.code ?? (mayCreate ? null : 'OCC_RIGHT_CREATE');
    const { ratePerOffer, rateGstPercent } = site.settings;
    const give = toGive(people, today);
    const terms = (occasion: Occasion): ToGiveTerms => {
      const { amount, minBill, daysAfter } = settings[PART[occasion]];
      const count = give.filter((c) => c.occasion === occasion).length;
      return { count, amount, minBill, daysAfter };
    };
    return {
      today,
      tiles: {
        toSend: rows.filter((r) => r.canSend).length,
        noPermission: rows.filter((r) => r.status === 'GIVEN' && !r.agreed).length,
        sentThisMonth: month.sent,
        usedThisMonth: month.used,
        noDate: month.noDate,
      },
      send: {
        canSend: noSend === null,
        cannotSendReason: noSend && reasonText(noSend, site.block?.text),
        costPerMessage: ratePerOffer
          .times(rateGstPercent.div(100).plus(1))
          .toDecimalPlaces(4)
          .toNumber(),
      },
      toGive: {
        token: giveToken(companyId, today, settings, give),
        count: give.length,
        birthday: terms('BIRTHDAY'),
        wedding: terms('WEDDING'),
        usedAt: settings.usedAt,
      },
      rows,
    };
  }

  /** The customers with their day in the window; a person entered twice is marked. `due` and `prepare` both use this. */
  private async people(
    db: OccasionClient,
    q: { companyId: string; today: string; walkIns: string[]; branchId: string | null },
    settings: OccasionSettings,
  ): Promise<DuePerson[]> {
    // An occasion switched off with amount 0 gives nothing; the coupons already given for it stay listed.
    const windows = this.windows(settings).filter((w) => settings[PART[w.occasion]].amount > 0);
    const customers = await dueCustomers(db, { ...q, windows });
    return markSamePerson(customers, await lastBills(db, q.companyId, undecided(customers)));
  }

  private windows(settings: OccasionSettings): DayWindow[] {
    return OCCASIONS.map((occasion) => {
      const { daysBefore, daysAfter } = settings[PART[occasion]];
      return { occasion, before: daysBefore, after: daysAfter };
    });
  }

  /** One group per occasion and per branch the coupon works at; null = every branch. */
  private groups(give: DuePerson[], settings: OccasionSettings): OccasionGroup[] {
    const groups = new Map<string, OccasionGroup>();
    for (const c of give) {
      const { amount, minBill, daysAfter } = settings[PART[c.occasion]];
      const branchId = settings.usedAt === 'BRANCH' ? c.branchId : null;
      const key = `${c.occasion}|${branchId}`;
      const group = groups.get(key) ?? {
        terms: {
          kind: c.occasion,
          amount: new Prisma.Decimal(amount),
          minBill: new Prisma.Decimal(minBill),
          branchId,
        },
        gifts: [],
      };
      groups.set(key, group);
      group.gifts.push({
        custId: c.custId,
        branchId: c.branchId,
        occasionOn: c.occasionOn,
        validUpto: addDays(c.occasionOn, daysAfter),
      });
    }
    return [...groups.values()];
  }

  /** App Settings can hold an amount above its min bill; this screen refuses to save one. */
  private assertGivable(settings: OccasionSettings): void {
    const errors = OCCASIONS.filter((o) => minBillTooLow(settings[PART[o]])).map((o) =>
      minBillError(PART[o]),
    );
    if (errors.length > 0) this.settingWrong(errors);
  }

  private changed(): never {
    throwSalesConflict<OccasionCouponErrorDetail, OccasionCouponErrorResponse>('The list changed', [
      {
        field: 'token',
        message: 'what would be given now is not what was confirmed',
        code: OccasionCouponErrorCode.CHANGED,
      },
    ]);
  }

  // ─── small things ───────────────────────────────────────────────────────────

  private today(client: Prisma.TransactionClient, companyId: string): Promise<string> {
    return businessTodayFor(client, { companyId, branchId: this.ctx.getWorkBranchId() });
  }

  private async effective(
    companyId: string,
    client?: OccasionClient,
  ): Promise<Map<string, AppSettingEffectiveItem>> {
    const items = await this.appSettings.resolveEffective({ companyId }, client);
    return new Map(items.map((i) => [i.asdKey, i]));
  }

  private companyId(): string {
    const id = this.ctx.getCompanyId();
    if (!id) {
      throwSalesBadRequest<OccasionCouponErrorDetail, OccasionCouponErrorResponse>('No company', [
        {
          field: 'company',
          message: 'pick a company at login',
          code: CouponErrorCode.COMPANY_REQUIRED,
        },
      ]);
    }
    return id;
  }

  private assertMainServer(): void {
    if (isOfflineSite(this.config)) {
      throwForbidden<OccasionCouponErrorDetail>('Birthday coupons are made on the main server', [
        {
          field: 'request',
          message: 'this install is an offline site (CLOUD_SYNC_ENABLED)',
          code: OccasionCouponErrorCode.MAIN_ONLY,
        },
      ]);
    }
  }
}
