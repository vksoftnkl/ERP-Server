import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import {
  DEFAULT_AUDIT_ACTOR,
  throwSalesBadRequest,
  throwSalesConflict,
  throwSalesNotFound,
} from 'src/common/utils/module-service.utils';
import { throwForbidden } from '../../../common/utils/module-shared.utils';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { isOfflineSite } from '../../../config/offline-site';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { AppSettingValueService } from '../../settings/appSettings/app-setting-value.service';
import { businessTodayFor } from '../../txn-date/business-day';
import { isStopped } from '../../whatsapp/wa-consent';
import { type OfferBlock, phoneOf, reasonText } from '../../whatsapp/wa-offer.rule';
import { WaOfferService } from '../../whatsapp/wa-offer.service';
import { rupees } from '../coupon/coupon-use.rule';
import { CouponErrorCode } from '../coupon/types/coupon-error-codes';
import {
  NEXERP_GIVE_BY,
  SCHEME_STATUS_OF,
  randomTail,
  schemeCodeOf,
  workingDays,
} from '../coupon/utils/coupon.utils';
import { accYearOf, addDays } from '../posting/sales-doc.utils';
import { readSalesSettings } from '../posting/sales.settings';
import { SavePromotionSchemeDto } from '../promotion-scheme/dto/save-promotion-scheme.dto';
import { PromotionSchemeService } from '../promotion-scheme/promotion-scheme.service';
import { type CouponRow, messageKeyOf, messageOf, readCoupon, reasonOf } from './coupon-facts';
import { MESSAGE_KEYS, couponMessage, usedAtText, type MessageKey } from './coupon-message';
import { MakeQuickCouponDto } from './quick-coupon.dto';
import {
  QuickCouponCustomer,
  QuickCouponDefaults,
  QuickCouponErrorCode,
  QuickCouponErrorDetail,
  QuickCouponErrorResponse,
  QuickCouponPayload,
  REASON_WORDS,
} from './quick-coupon.types';

type Tx = Prisma.TransactionClient;
type Decimal = Prisma.Decimal;
export type PersonalKind = (typeof NEXERP_GIVE_BY)[number];
type CouponPart = Omit<
  QuickCouponPayload,
  'wmlId' | 'waStatus' | 'waReason' | 'canSend' | 'cannotSendReason'
>;
type OccasionKind = Exclude<PersonalKind, 'QUICK'>;

/** Letters after the number: a quick coupon is made offline in many shops that all start at 1001 (plan D10). */
const KINDS: Record<PersonalKind, { prefix: string; name: string; letters: number }> = {
  QUICK: { prefix: 'QC', name: 'Quick Coupon', letters: 6 },
  BIRTHDAY: { prefix: 'BD', name: 'Birthday Coupon', letters: 4 },
  WEDDING: { prefix: 'WD', name: 'Wedding Coupon', letters: 4 },
};
const AMOUNTS = [50, 100, 200, 500];
const TX_OPTIONS = { maxWait: 10_000, timeout: 30_000 };
/** 7 letters and digits that stand for one PC in a batch code, which has no room for its uuid. */
function deviceMark(deviceId: string): string {
  const hash = createHash('sha256').update(deviceId.toLowerCase()).digest('hex').slice(0, 12);
  return (parseInt(hash, 16) % 36 ** 7).toString(36).toUpperCase().padStart(7, '0');
}
const dateOf = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
const money = (v: number | null | undefined): Decimal =>
  new Prisma.Decimal(v ?? 0).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);

interface Terms {
  kind: PersonalKind;
  amount: Decimal;
  minBill: Decimal;
  /** Where the coupon works; null = every branch. */
  branchId: string | null;
}
/** A customer with a birthday or wedding day, and the coupon for it. */
export interface OccasionGift {
  custId: string;
  /** The customer's own branch: the coupon counts for it. */
  branchId: string | null;
  /** The birthday or wedding day the coupon is for. */
  occasionOn: string;
  validUpto: string;
}
/** Customers whose coupons have the same terms: one batch. */
export interface OccasionGroup {
  terms: Terms & { kind: OccasionKind };
  gifts: OccasionGift[];
}
interface Batch {
  lcbId: string;
  name: string;
  validFrom: string;
  validUpto: string;
}

/**
 * A coupon for one named customer: quick, birthday or wedding day. It is a normal coupon number under a batch that
 * NexERP makes itself (plan D8, D9): one per kind + amount + min bill + branch + accounting year, only for the customer
 * it was given to. So the bill uses it like any other coupon.
 */
@Injectable()
export class CouponPersonalService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly schemes: PromotionSchemeService,
    private readonly settings: AppSettingValueService,
    private readonly auditLog: AuditLogService,
    private readonly ctx: RequestContextService,
    private readonly config: ConfigService,
    private readonly offers: WaOfferService,
  ) {}

  // ─── the Quick Coupon window ────────────────────────────────────────────────

  async defaults(
    custId: string | null,
    may: { create: boolean; print: boolean },
  ): Promise<QuickCouponDefaults> {
    const companyId = this.companyId();
    const branchId = this.ctx.getWorkBranchId();
    const [today, limit, effective, shop] = await Promise.all([
      businessTodayFor(this.prisma, { companyId, branchId }),
      this.limit(this.prisma),
      this.effective(companyId),
      this.shop(companyId, branchId),
    ]);
    const walkInId = readSalesSettings(effective).defaultCustomerId;
    const customer = custId ? await this.customer(this.prisma, companyId, custId, walkInId) : null;
    const noSend = customer?.isWalkIn
      ? reasonText(QuickCouponErrorCode.WALKIN)
      : this.cannotSend(
          await this.offers.blockFor(await this.offers.site(companyId), custId),
          may.print,
        );
    const setting = (key: string, fallback: number): number => {
      const value = Number.parseFloat(effective.find((s) => s.asdKey === key)?.value ?? '');
      return Number.isFinite(value) ? value : fallback;
    };
    return {
      today,
      minBill: setting('coupon.quick_min_bill', 500),
      days: setting('coupon.quick_days', 15),
      amounts: AMOUNTS,
      maxAmount: limit?.toNumber() ?? null,
      mayGive: may.create && limit !== null && limit.gt(0),
      branchId,
      branchName: shop.branchName,
      companyName: shop.companyName,
      customer,
      canSend: noSend === null,
      cannotSendReason: noSend,
      messageTemplates: Object.fromEntries(
        MESSAGE_KEYS.map((key) => [key, couponMessage(key, shop.companyName, shop.branchName)]),
      ) as QuickCouponDefaults['messageTemplates'],
    };
  }

  async get(
    couponId: string,
    messageKey?: MessageKey,
    mayPrint = false,
  ): Promise<QuickCouponPayload> {
    return this.withSending(await this.coupon(couponId, messageKey), mayPrint);
  }

  /** Sends the coupon to its customer on WhatsApp. It stays given whatever becomes of the message. */
  async send(couponId: string, messageKey: MessageKey): Promise<QuickCouponPayload> {
    await this.offers.sendOne(this.companyId(), { couponId, messageKey });
    return this.get(couponId, messageKey, true);
  }

  private async withSending(part: CouponPart, mayPrint: boolean): Promise<QuickCouponPayload> {
    const { couponId, messageKey } = part;
    const site = await this.offers.site(this.companyId());
    const view = (await this.offers.views(site, [{ couponId, messageKey }])).get(couponId);
    const missing = await this.offers.missingRight(this.companyId(), couponId);
    const noSend = this.cannotSend(view?.block ?? null, mayPrint, missing);
    const last = view?.last ?? null;
    return {
      ...part,
      wmlId: last?.wmlId ?? null,
      waStatus: last?.status ?? null,
      waReason: last?.errorCode ? reasonText(last.errorCode) : null,
      canSend: noSend === null,
      cannotSendReason: noSend,
    };
  }

  /** `missing`: a right the coupon itself needs. */
  private cannotSend(
    block: OfferBlock | null,
    mayPrint: boolean,
    missing: string | null = null,
  ): string | null {
    if (block) return reasonText(block.code, block.text);
    const right = mayPrint ? missing : 'WA_RIGHT_PRINT';
    return right && reasonText(right);
  }

  private async coupon(couponId: string, messageKey?: MessageKey): Promise<CouponPart> {
    const row = await readCoupon(this.prisma, this.companyId(), couponId);
    if (!row) {
      throwSalesNotFound<QuickCouponErrorDetail, QuickCouponErrorResponse>(
        'Coupon not found',
        'couponId',
        `couponId ${couponId} was not found`,
        CouponErrorCode.NOT_FOUND,
      );
    }
    return this.payload(row, messageKey);
  }

  /** Makes and gives one quick coupon. The same couponId again answers the coupon it made the first time. */
  async makeQuick(dto: MakeQuickCouponDto, mayPrint = false): Promise<QuickCouponPayload> {
    return this.withSending(await this.makeOne(dto), mayPrint);
  }

  private async makeOne(dto: MakeQuickCouponDto): Promise<CouponPart> {
    const companyId = this.companyId();
    const terms: Terms = {
      kind: 'QUICK',
      amount: money(dto.amount),
      minBill: money(dto.minBill),
      branchId: this.ctx.getWorkBranchId(),
    };
    const days = dto.days ?? 0;
    this.assertTyped(terms, days);
    const walkInId = readSalesSettings(await this.effective(companyId)).defaultCustomerId;

    return this.prisma.$transaction(async (tx) => {
      // The second press waits here for the first one.
      await this.lockKey(tx, `quick_coupon|${dto.couponId}`);
      const old = await readCoupon(tx, companyId, dto.couponId);
      if (old || (await this.isTaken(tx, dto.couponId))) {
        if (!old || !this.isSame(old, dto, terms, days)) {
          throwSalesConflict<QuickCouponErrorDetail, QuickCouponErrorResponse>(
            'Coupon already made',
            [
              {
                field: 'couponId',
                message: 'this coupon is already made with other details',
                code: QuickCouponErrorCode.ALREADY_MADE,
              },
            ],
          );
        }
        return this.payload(old, dto.messageKey);
      }

      this.assertLimit(await this.limit(tx), terms.amount);
      const customer = await this.customer(tx, companyId, dto.custId, walkInId);
      if (customer.isWalkIn) {
        throwSalesBadRequest<QuickCouponErrorDetail, QuickCouponErrorResponse>('Walk-in customer', [
          {
            field: 'custId',
            message: 'the walk-in customer cannot use a coupon given to him',
            code: QuickCouponErrorCode.WALKIN,
          },
        ]);
      }
      const today = await businessTodayFor(tx, {
        companyId,
        branchId: this.ctx.getWorkBranchId(),
      });
      const batch = await this.batchFor(tx, companyId, terms, today);
      await this.giveOne(tx, companyId, batch, {
        couponId: dto.couponId,
        kind: terms.kind,
        customer,
        today,
        days,
        remarks: REASON_WORDS[dto.reason],
      });
      const made = await readCoupon(tx, companyId, dto.couponId);
      return this.payload(made as CouponRow, dto.messageKey);
    }, TX_OPTIONS);
  }

  // ─── birthday and wedding day ───────────────────────────────────────────────

  /**
   * Gives every customer of every group one coupon, in the caller's transaction: all of them, or it throws. The caller
   * has checked the right, that this is the main server, and that nobody has a coupon for that day and year yet; if one
   * got it meanwhile, the unique index stops the whole call.
   */
  async giveOccasion(
    tx: Tx,
    companyId: string,
    today: string,
    groups: OccasionGroup[],
  ): Promise<void> {
    const work: Array<OccasionGroup & { batch: Batch }> = [];
    for (const group of groups) {
      work.push({ ...group, batch: await this.batchFor(tx, companyId, group.terms, today) });
    }
    // All at once and by id, as a bill locks them (CouponUseReader.lock): a bill with a birthday and a wedding coupon
    // and this call never wait for each other.
    await tx.$queryRaw`
      SELECT lcb_id
        FROM sales.loyalty_coupon_batch
       WHERE lcb_id = ANY(${work.map((w) => w.batch.lcbId)}::uuid[])
       ORDER BY lcb_id
         FOR UPDATE`;
    for (const { terms, gifts, batch } of work) {
      await this.giveGroup(tx, companyId, today, terms.kind, batch, gifts);
    }
  }

  private async giveGroup(
    tx: Tx,
    companyId: string,
    today: string,
    kind: OccasionKind,
    batch: Batch,
    gifts: OccasionGift[],
  ): Promise<void> {
    const first = await this.nextSerial(tx, batch.lcbId);
    const codes = await this.freeCodes(tx, companyId, kind, first, gifts.length);
    const actor = this.actor();
    await tx.loyaltyCoupon.createMany({
      data: gifts.map((g, i) => ({
        lcpCompId: companyId,
        lcpBranchId: g.branchId,
        lcpAccYear: accYearOf(today),
        lcpLcbId: batch.lcbId,
        lcpSerialNo: first + i,
        lcpCode: codes[i],
        lcpFaceValue: 0,
        lcpStatus: 'ISSUED',
        lcpCustId: g.custId,
        lcpIssuedOn: dateOf(today),
        lcpGivenOn: dateOf(today),
        lcpGivenBy: actor,
        lcpValidFrom: dateOf(today),
        lcpValidUpto: dateOf(g.validUpto),
        lcpOccasion: kind,
        lcpOccasionOn: dateOf(g.occasionOn),
        lcpOccasionYear: Number(g.occasionOn.slice(0, 4)),
        lcpRemarks: REASON_WORDS[kind],
        lcpCreatedBy: actor,
      })),
    });
    const reason = REASON_WORDS[kind];
    const customer = gifts.length === 1 ? '1 customer' : `${gifts.length} customers`;
    await this.history(
      tx,
      'update',
      batch.lcbId,
      batch.name,
      { customer: null, reason: null },
      { customer, reason },
      `${batch.name} given to ${customer}`,
    );
  }

  /**
   * One code per number. The same number exists in other batches too, so with few letters a code can be taken: that one
   * gets other letters. Should it still clash after that, ux_lcp_code stops the whole call.
   */
  private async freeCodes(
    tx: Tx,
    companyId: string,
    kind: OccasionKind,
    first: number,
    count: number,
  ): Promise<string[]> {
    const { prefix, letters } = KINDS[kind];
    const codeAt = (i: number) => `${prefix}${first + i}-${randomTail(letters)}`;
    let codes = Array.from({ length: count }, (_, i) => codeAt(i));
    for (let tries = 0; tries < 5; tries += 1) {
      const rows = await tx.$queryRaw<{ taken: string }[]>`
        SELECT upper(lcp_code) AS taken
          FROM sales.loyalty_coupon
         WHERE lcp_comp_id = ${companyId}::uuid AND upper(lcp_code) = ANY(${codes}::text[])
           AND lcp_is_deleted = false`;
      if (rows.length === 0) break;
      const taken = new Set(rows.map((r) => r.taken));
      codes = codes.map((code, i) => (taken.has(code) ? codeAt(i) : code));
    }
    return codes;
  }

  // ─── what may be given ──────────────────────────────────────────────────────

  private assertTyped({ amount, minBill }: Terms, days: number): void {
    const errors: QuickCouponErrorDetail[] = [];
    if (amount.lte(0)) {
      errors.push({
        field: 'amount',
        message: 'amount must be more than 0',
        code: QuickCouponErrorCode.AMOUNT_NEEDED,
      });
    } else if (minBill.lt(amount)) {
      errors.push({
        field: 'minBill',
        message: 'minBill is below amount',
        code: QuickCouponErrorCode.MIN_BILL_LOW,
      });
    }
    if (!Number.isInteger(days) || days < 1 || days > 365) {
      errors.push({
        field: 'days',
        message: 'days must be 1 to 365',
        code: QuickCouponErrorCode.DAYS_WRONG,
      });
    }
    if (errors.length > 0) {
      throwSalesBadRequest<QuickCouponErrorDetail, QuickCouponErrorResponse>(
        'Validation failed',
        errors,
      );
    }
  }

  /** Read from the table each time: the value in the login may be old. null = none set. */
  private async limit(client: Tx | PrismaService): Promise<Decimal | null> {
    const usrId = this.ctx.getUserId();
    if (!usrId) return null;
    const user = await client.userMaster.findUnique({
      where: { usrId },
      select: { usrMaxCouponAmt: true },
    });
    return user?.usrMaxCouponAmt ?? null;
  }

  private assertLimit(limit: Decimal | null, amount: Decimal): void {
    if (limit === null) {
      throwForbidden<QuickCouponErrorDetail>('No highest coupon amount is set for this user', [
        {
          field: 'amount',
          message: 'usr_max_coupon_amt is empty',
          code: QuickCouponErrorCode.LIMIT_NOT_SET,
        },
      ]);
    }
    if (amount.gt(limit)) {
      const max = rupees(limit);
      throwForbidden<QuickCouponErrorDetail>('The amount is above the limit of this user', [
        {
          field: 'amount',
          message: `amount is above ${max}`,
          code: QuickCouponErrorCode.OVER_LIMIT,
          params: { max },
        },
      ]);
    }
  }

  private async customer(
    client: Tx | PrismaService,
    companyId: string,
    custId: string,
    walkInId: string | null,
  ): Promise<QuickCouponCustomer> {
    const [row] = await client.$queryRaw<
      (Omit<QuickCouponCustomer, 'isWalkIn'> & {
        whatsapp: string | null;
        phone1: string | null;
        phone2: string | null;
      })[]
    >`
      SELECT c.cus_id AS "custId", COALESCE(c.cus_name, '') AS name,
             COALESCE(NULLIF(btrim(c.cus_whatsapp_no), ''), NULLIF(btrim(c.cus_phone1), ''),
                      NULLIF(btrim(c.cus_phone2), '')) AS mobile,
             c.cus_wa_offers AS "waOffers", (l.led_wa_all_off_on IS NOT NULL) AS "waStopped",
             l.led_whatsapp_no AS whatsapp, l.led_phone1 AS phone1, l.led_phone2 AS phone2
        FROM sales.customers c
        JOIN accounts.acc_ledger_master l ON l.led_id = c.cus_id
       WHERE c.cus_id = ${custId}::uuid
         AND c.cus_is_deleted = false
         AND (c.cus_company_id = ${companyId}::uuid OR c.cus_company_id IS NULL)`;
    if (!row) {
      throwSalesNotFound<QuickCouponErrorDetail, QuickCouponErrorResponse>(
        'Customer not found',
        'custId',
        `custId ${custId} was not found`,
        CouponErrorCode.CUSTOMER_NOT_FOUND,
      );
    }
    // The number the coupon would go to may have typed STOP while another customer had it.
    const { whatsapp, phone1, phone2, ...shown } = row;
    const choice = phoneOf({ whatsapp, phone1, phone2 });
    const waStopped =
      row.waStopped || (choice.ok && (await isStopped(client, companyId, choice.phone, null)));
    return { ...shown, waStopped, isWalkIn: row.custId === walkInId };
  }

  /** The settings a bill of this login goes by, so both mean the same walk-in customer. */
  private effective(companyId: string) {
    return this.settings.resolveEffective({
      companyId,
      branchId: this.ctx.getWorkBranchId(),
      deviceId: this.ctx.getDeviceId(),
      userId: this.ctx.getUserId(),
    });
  }

  // ─── the hidden batch and its number ────────────────────────────────────────

  /**
   * The first part of a batch code: kind, accounting year and who hands out its numbers. No two servers share a batch:
   * both would give the next number, and one of the two coupons would not sync (ux_lcp_serial). The main server (M) is
   * one; a shop's server (S) has no name of its own, so there each PC, as in the numbering of bills, has its batch.
   */
  private familyOf(kind: PersonalKind, year: string): string {
    const start = `${KINDS[kind].prefix}_${year.slice(2, 4)}${year.slice(7, 9)}`;
    if (!isOfflineSite(this.config)) return `${start}M_`;
    const deviceId = this.ctx.getDeviceId();
    if (!deviceId) {
      throwSalesBadRequest<QuickCouponErrorDetail, QuickCouponErrorResponse>('No registered PC', [
        {
          field: 'device',
          message: 'this login has no registered device',
          code: QuickCouponErrorCode.DEVICE_NEEDED,
        },
      ]);
    }
    return `${start}S${deviceMark(deviceId)}_`;
  }

  /** The batch of these terms, made when there is none. */
  private async batchFor(tx: Tx, companyId: string, terms: Terms, today: string): Promise<Batch> {
    const { kind, amount, minBill, branchId } = terms;
    const family = this.familyOf(kind, accYearOf(today));
    await this.lockKey(
      tx,
      ['coupon_batch', companyId, family, amount.toFixed(2), minBill.toFixed(2), branchId].join(
        '|',
      ),
    );
    const [found] = await tx.$queryRaw<Batch[]>`
      SELECT b.lcb_id AS "lcbId", b.lcb_name AS name,
             to_char(b.lcb_valid_from, 'YYYY-MM-DD') AS "validFrom",
             to_char(b.lcb_valid_upto, 'YYYY-MM-DD') AS "validUpto"
        FROM sales.loyalty_coupon_batch b
        JOIN sales.promotion_scheme p ON p.prm_coupon_batch_id = b.lcb_id AND p.prm_is_deleted = false
        JOIN sales.promotion_scheme_slab s ON s.prs_prm_id = p.prm_id AND s.prs_is_deleted = false
       WHERE b.lcb_comp_id = ${companyId}::uuid
         AND b.lcb_branch_id IS NOT DISTINCT FROM ${branchId}::uuid
         AND b.lcb_give_by = ${kind}
         AND starts_with(b.lcb_code, ${family})
         AND b.lcb_is_transferable = false AND b.lcb_is_active AND b.lcb_is_deleted = false
         AND p.prm_status = ${SCHEME_STATUS_OF.ACTIVE} AND p.prm_is_active
         AND s.prs_disc_amt = ${amount}::numeric AND s.prs_exceeds = ${minBill}::numeric
       ORDER BY b.lcb_id
       LIMIT 1`;
    return found ?? this.newBatch(tx, companyId, terms, today, family);
  }

  private async newBatch(
    tx: Tx,
    companyId: string,
    { kind, amount, minBill, branchId }: Terms,
    today: string,
    family: string,
  ): Promise<Batch> {
    const scope = branchId ? 'LIST' : 'ALL';
    const validUpto = `${Number(accYearOf(today).slice(0, 4)) + 2}-03-31`;
    const row = await tx.loyaltyCouponBatch.create({
      data: {
        lcbCompId: companyId,
        lcbBranchId: branchId,
        lcbCode: `${family}${randomTail(Math.min(6, 20 - family.length))}`,
        lcbName: `${KINDS[kind].name} ₹${rupees(amount)}`,
        lcbSource: 'CAMPAIGN',
        lcbValueType: 'SCHEME',
        lcbPrefix: KINDS[kind].prefix,
        lcbMaxPerBill: 1,
        lcbIsTransferable: false,
        lcbValidFrom: dateOf(today),
        lcbValidUpto: dateOf(validUpto),
        lcbGiveBy: kind,
        lcbGiveNeedCust: true,
        lcbBranchScope: scope,
        lcbCreatedBy: this.actor(),
      },
    });
    const scheme: Partial<SavePromotionSchemeDto> = {
      prm_comp_id: companyId,
      prm_code: schemeCodeOf(row.lcbCode),
      prm_name: row.lcbName,
      prm_status: SCHEME_STATUS_OF.ACTIVE,
      prm_approved_by: this.ctx.getUserId(),
      prm_approved_on: new Date().toISOString(),
      prm_apply_on: 'BILL_AMOUNT',
      prm_benefit: 'DISC_AMT',
      prm_stack_mode: 'EXCLUSIVE',
      prm_auto_apply: false,
      prm_calc_on_amount_type: 'NET_AMOUNT',
      prm_include_tax: row.lcbAmountWithGst,
      prm_start_date: today,
      prm_end_date: validUpto,
      prm_coupon_batch_id: row.lcbId,
      prm_is_active: true,
      prm_branch_scope: scope,
      ...(branchId ? { branches: [{ prb_slno: 1, prb_branch_id: branchId }] } : {}),
      slabs: [
        {
          prs_slno: 1,
          prs_benefit: 'DISC_AMT',
          prs_exceeds: minBill.toNumber(),
          prs_disc_amt: amount.toNumber(),
        },
      ],
    };
    await this.schemes.saveScheme(scheme as SavePromotionSchemeDto, tx);
    await this.history(
      tx,
      'insert',
      row.lcbId,
      row.lcbName,
      null,
      {
        lcb_code: row.lcbCode,
        lcb_name: row.lcbName,
        lcb_give_by: kind,
        lcb_branch_scope: scope,
        lcb_valid_from: today,
        lcb_valid_upto: validUpto,
        amount: amount.toFixed(2),
        min_bill: minBill.toFixed(2),
      },
      'Made by NexERP',
    );
    return { lcbId: row.lcbId, name: row.lcbName, validFrom: today, validUpto };
  }

  /** Locks the batch: the Coupons screen locks the same row before it blocks a number. */
  private async nextSerial(tx: Tx, lcbId: string): Promise<number> {
    await tx.$queryRaw`SELECT 1 FROM sales.loyalty_coupon_batch WHERE lcb_id = ${lcbId}::uuid FOR UPDATE`;
    const [{ next }] = await tx.$queryRaw<{ next: number }[]>`
      SELECT COALESCE(max(lcp_serial_no), 1000)::int + 1 AS next
        FROM sales.loyalty_coupon
       WHERE lcp_lcb_id = ${lcbId}::uuid AND lcp_is_deleted = false`;
    return next;
  }

  private async giveOne(
    tx: Tx,
    companyId: string,
    batch: Batch,
    c: {
      couponId: string;
      kind: PersonalKind;
      customer: QuickCouponCustomer;
      today: string;
      days: number;
      remarks: string;
    },
  ): Promise<void> {
    const next = await this.nextSerial(tx, batch.lcbId);
    const span = workingDays(c.today, {
      from: batch.validFrom,
      upto: batch.validUpto,
      days: c.days,
      startsAfter: 0,
    }) ?? { from: c.today, upto: addDays(c.today, c.days) };
    const { prefix, letters } = KINDS[c.kind];
    const code = `${prefix}${next}-${randomTail(letters)}`;
    const actor = this.actor();
    await tx.loyaltyCoupon.create({
      data: {
        lcpId: c.couponId,
        lcpCompId: companyId,
        lcpBranchId: this.ctx.getWorkBranchId(),
        lcpAccYear: accYearOf(c.today),
        lcpLcbId: batch.lcbId,
        lcpSerialNo: next,
        lcpCode: code,
        lcpFaceValue: 0,
        lcpStatus: 'ISSUED',
        lcpCustId: c.customer.custId,
        lcpIssuedOn: dateOf(c.today),
        lcpGivenOn: dateOf(c.today),
        lcpGivenBy: actor,
        lcpValidFrom: dateOf(span.from),
        lcpValidUpto: dateOf(span.upto),
        lcpRemarks: c.remarks,
        lcpCreatedBy: actor,
      },
    });
    const none = { coupon: null, customer: null, reason: null, valid_from: null, valid_upto: null };
    await this.history(
      tx,
      'update',
      batch.lcbId,
      batch.name,
      none,
      {
        coupon: code,
        customer: c.customer.name,
        reason: c.remarks,
        valid_from: span.from,
        valid_upto: span.upto,
      },
      `Coupon ${code} given to ${c.customer.name}`,
    );
  }

  // ─── reading ────────────────────────────────────────────────────────────────

  private async isTaken(tx: Tx, couponId: string): Promise<boolean> {
    return (await tx.loyaltyCoupon.count({ where: { lcpId: couponId } })) > 0;
  }

  private isSame(row: CouponRow, dto: MakeQuickCouponDto, terms: Terms, days: number): boolean {
    return (
      row.give_by === terms.kind &&
      row.cust_id === dto.custId.toLowerCase() &&
      terms.amount.eq(row.amount) &&
      terms.minBill.eq(row.min_bill) &&
      addDays(row.valid_from, days) === row.valid_upto &&
      row.remarks === REASON_WORDS[dto.reason]
    );
  }

  private payload(row: CouponRow, messageKey?: MessageKey): CouponPart {
    const key = messageKeyOf(row, messageKey);
    return {
      couponId: row.coupon_id,
      lcbId: row.lcb_id,
      serialNo: row.serial_no,
      code: row.code,
      custId: row.cust_id,
      custName: row.cust_name,
      mobile: row.mobile,
      amount: row.amount.toNumber(),
      minBill: row.min_bill.toNumber(),
      days: Math.round((Date.parse(row.valid_upto) - Date.parse(row.valid_from)) / 86_400_000),
      reason: reasonOf(row),
      messageKey: key,
      validFrom: row.valid_from,
      validUpto: row.valid_upto,
      usedAt: usedAtText(row.branch_name).en,
      status: row.status,
      message: messageOf(row, key),
    };
  }

  private async shop(
    companyId: string,
    branchId: string | null,
  ): Promise<{ companyName: string; branchName: string | null }> {
    const [row] = await this.prisma.$queryRaw<{ companyName: string; branchName: string | null }[]>`
      SELECT c.comp_name AS "companyName", b.br_name AS "branchName"
        FROM public.companys c
        -- LEFT: a login may have no branch
        LEFT JOIN public.branch_master b ON b.br_id = ${branchId}::uuid
       WHERE c.comp_id = ${companyId}::uuid`;
    return row ?? { companyName: '', branchName: null };
  }

  // ─── small things ───────────────────────────────────────────────────────────

  private companyId(): string {
    const id = this.ctx.getCompanyId();
    if (!id) {
      throwSalesBadRequest<QuickCouponErrorDetail, QuickCouponErrorResponse>('No company', [
        {
          field: 'company',
          message: 'pick a company at login',
          code: CouponErrorCode.COMPANY_REQUIRED,
        },
      ]);
    }
    return id;
  }

  private actor(): string {
    return this.ctx.getUserId() ?? DEFAULT_AUDIT_ACTOR;
  }

  /** Held to the end of the transaction. */
  async lockKey(tx: Tx, key: string): Promise<void> {
    await tx.$queryRaw`
      SELECT count(pg_advisory_xact_lock(hashtextextended(${key}::text, 0)))::int AS locked`;
  }

  private async history(
    tx: Tx,
    action: 'insert' | 'update',
    lcbId: string,
    name: string,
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
        pk: lcbId,
        displayName: name,
        originalRecord,
        modifiedRecord,
        userId: this.actor(),
        notes,
      },
      tx,
    );
  }
}
