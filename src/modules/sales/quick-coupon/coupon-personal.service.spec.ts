import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { AppSettingValueService } from '../../settings/appSettings/app-setting-value.service';
import { PromotionSchemeService } from '../promotion-scheme/promotion-scheme.service';
import type { OfferBlock } from '../../whatsapp/wa-offer.rule';
import type { WaOfferService } from '../../whatsapp/wa-offer.service';
import { CouponPersonalService } from './coupon-personal.service';
import { MakeQuickCouponDto } from './quick-coupon.dto';
import { QuickCouponErrorCode } from './quick-coupon.types';

const id = (n: number) => `019c6f6c-be87-7a11-8905-36092c46e5${n}`;
const COUPON = id(10);
const COMPANY = id(11);
const BRANCH = id(12);
const USER = id(13);
const CUST = id(14);
const BATCH = id(15);
const TODAY = '2027-01-14';
const dec = (v: number | string) => new Prisma.Decimal(v);
type Row = Record<string, unknown>;

const body = (over: Partial<MakeQuickCouponDto> = {}): MakeQuickCouponDto => ({
  couponId: COUPON,
  custId: CUST,
  amount: 100,
  minBill: 500,
  days: 15,
  reason: 'THANKS',
  messageKey: 'GENERAL',
  ...over,
});

/** What the coupon query answers once the coupon is there. */
const couponRow = (over: Row = {}): Row => ({
  coupon_id: COUPON,
  lcb_id: BATCH,
  serial_no: 1031,
  code: 'QC1031-4TWM7K',
  status: 'ISSUED',
  valid_from: TODAY,
  valid_upto: '2027-01-29',
  remarks: 'Thanks',
  give_by: 'QUICK',
  amount: dec(100),
  min_bill: dec(500),
  cust_id: CUST,
  cust_name: 'LAKSHMI',
  mobile: '9843033445',
  company_name: 'Amazon Retail',
  branch_name: 'Coimbatore Branch',
  ...over,
});

describe('CouponPersonalService', () => {
  let coupon: Row | null;
  let batch: Row | null;
  let limit: Prisma.Decimal | null;
  let customer: Row | null;
  let branchId: string | null;
  let offline: boolean;
  let deviceId: string | null;
  let walkIn: string | null;
  let locks: string[];
  let batchSql: unknown[];
  let tx: {
    $queryRaw: jest.Mock;
    userMaster: { findUnique: jest.Mock };
    loyaltyCoupon: { create: jest.Mock; count: jest.Mock };
    loyaltyCouponBatch: { create: jest.Mock };
  };
  let saveScheme: jest.Mock;
  let audit: jest.Mock;
  let service: CouponPersonalService;
  let offerBlock: OfferBlock | null;
  let missing: string | null;
  const sendOne = jest.fn();

  beforeEach(() => {
    coupon = null;
    batch = { lcbId: BATCH, name: 'Quick Coupon ₹100', validFrom: TODAY, validUpto: '2028-03-31' };
    limit = dec(200);
    customer = {
      custId: CUST,
      name: 'LAKSHMI',
      mobile: '9843033445',
      waOffers: true,
      waStopped: false,
    };
    branchId = BRANCH;
    offline = false;
    offerBlock = null;
    missing = null;
    deviceId = id(20);
    walkIn = id(30);
    locks = [];
    batchSql = [];
    tx = {
      $queryRaw: jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
        const text = strings.join('?');
        if (text.includes('pg_advisory_xact_lock')) {
          locks.push(values[0] as string);
          return [{ locked: 1 }];
        }
        if (text.includes('FOR UPDATE')) return [];
        if (text.includes('AS next')) return [{ next: 1031 }];
        if (text.includes('starts_with')) {
          batchSql = values;
          return batch ? [batch] : [];
        }
        if (text.includes('AS "waOffers"')) return customer ? [customer] : [];
        if (text.includes('AS coupon_id')) return coupon ? [coupon] : [];
        if (text.includes('AS "companyName"'))
          return [{ companyName: 'Amazon Retail', branchName: 'Coimbatore Branch' }];
        if (text.includes('fn_app_settings_effective')) return [];
        if (text.includes("'Asia/Kolkata'")) return [{ d: TODAY }];
        throw new Error(`unexpected SQL: ${text}`);
      }),
      userMaster: { findUnique: jest.fn(async () => ({ usrMaxCouponAmt: limit })) },
      loyaltyCoupon: {
        create: jest.fn(async () => {
          coupon = couponRow();
        }),
        count: jest.fn(async () => (coupon ? 1 : 0)),
      },
      loyaltyCouponBatch: {
        create: jest.fn(async ({ data }: { data: Row }) => ({
          lcbId: BATCH,
          lcbAmountWithGst: true,
          ...data,
        })),
      },
    };
    saveScheme = jest.fn().mockResolvedValue({});
    audit = jest.fn().mockResolvedValue(undefined);
    service = new CouponPersonalService(
      {
        ...tx,
        $transaction: (run: (c: typeof tx) => unknown) => run(tx),
      } as unknown as PrismaService,
      { saveScheme } as unknown as PromotionSchemeService,
      {
        resolveEffective: async () => [
          { asdKey: 'coupon.quick_days', value: '20' },
          { asdKey: 'sales.default_customer_id', value: walkIn },
        ],
      } as unknown as AppSettingValueService,
      { logEntityChange: audit } as unknown as AuditLogService,
      {
        getUserId: () => USER,
        getCompanyId: () => COMPANY,
        getWorkBranchId: () => branchId,
        getDeviceId: () => deviceId,
      } as unknown as RequestContextService,
      { get: () => offline } as unknown as ConfigService,
      {
        site: async () => ({}),
        blockFor: async () => offerBlock,
        missingRight: async () => missing,
        views: async () => new Map([[COUPON, { last: null, block: offerBlock }]]),
        sendOne,
      } as unknown as WaOfferService,
    );
  });

  const refusal = async (call: Promise<unknown>) => {
    const error = await call.then(
      () => {
        throw new Error('expected a refusal');
      },
      (caught: unknown) => caught,
    );
    if (!(error instanceof HttpException)) throw error;
    const { errors } = error.getResponse() as {
      errors: { field: string; code: string; params?: object }[];
    };
    expect(tx.loyaltyCoupon.create).not.toHaveBeenCalled();
    expect(tx.loyaltyCouponBatch.create).not.toHaveBeenCalled();
    return { status: error.getStatus(), codes: errors.map((e) => e.code), errors };
  };

  it('gives one number of the batch to the customer, from the business day', async () => {
    const answer = await service.makeQuick(body());

    expect(tx.loyaltyCoupon.create.mock.calls[0][0].data).toMatchObject({
      lcpId: COUPON,
      lcpCompId: COMPANY,
      lcpBranchId: BRANCH,
      lcpAccYear: '2026-2027',
      lcpLcbId: BATCH,
      lcpSerialNo: 1031,
      lcpCode: expect.stringMatching(/^QC1031-[A-HJKMNP-Z2-9]{6}$/),
      lcpStatus: 'ISSUED',
      lcpCustId: CUST,
      lcpGivenBy: USER,
      lcpGivenOn: new Date(`${TODAY}T00:00:00Z`),
      lcpValidFrom: new Date(`${TODAY}T00:00:00Z`),
      lcpValidUpto: new Date('2027-01-29T00:00:00Z'),
      lcpRemarks: 'Thanks',
    });
    expect(tx.loyaltyCouponBatch.create).not.toHaveBeenCalled();
    expect(answer).toMatchObject({
      couponId: COUPON,
      amount: 100,
      minBill: 500,
      days: 15,
      reason: 'THANKS',
      usedAt: 'our Coimbatore shop',
      waStatus: null,
    });
    expect(answer.message.en).toContain('Code: QC1031-4TWM7K. Use on or before 29/01/2027');
    expect(audit).toHaveBeenCalledTimes(1);
    expect(audit.mock.calls[0][0]).toMatchObject({
      action: 'update',
      screenName: 'Coupons',
      originalRecord: { coupon: null, customer: null },
      modifiedRecord: { customer: 'LAKSHMI', valid_upto: '2027-01-29' },
    });
  });

  it('makes the batch and its scheme once: this branch, only the customer it is given to', async () => {
    batch = null;
    await service.makeQuick(body());

    expect(tx.loyaltyCouponBatch.create.mock.calls[0][0].data).toMatchObject({
      lcbCode: expect.stringMatching(/^QC_2627M_[A-Z2-9]{6}$/),
      lcbBranchId: BRANCH,
      lcbPrefix: 'QC',
      lcbGiveBy: 'QUICK',
      lcbIsTransferable: false,
      lcbGiveNeedCust: true,
      lcbBranchScope: 'LIST',
      lcbValidUpto: new Date('2028-03-31T00:00:00Z'),
    });
    expect(saveScheme.mock.calls[0]).toEqual([
      expect.objectContaining({
        prm_status: 'APPROVED',
        prm_approved_by: USER,
        prm_auto_apply: false,
        prm_stack_mode: 'EXCLUSIVE',
        prm_coupon_batch_id: BATCH,
        branches: [{ prb_slno: 1, prb_branch_id: BRANCH }],
        slabs: [expect.objectContaining({ prs_exceeds: 500, prs_disc_amt: 100 })],
      }),
      tx,
    ]);
    expect(audit).toHaveBeenCalledTimes(2);
  });

  it('works at every branch when the login has none', async () => {
    batch = null;
    branchId = null;
    await service.makeQuick(body());
    expect(tx.loyaltyCouponBatch.create.mock.calls[0][0].data).toMatchObject({
      lcbBranchId: null,
      lcbBranchScope: 'ALL',
    });
    expect(saveScheme.mock.calls[0][0]).not.toHaveProperty('branches');
  });

  describe("at a shop's own server", () => {
    beforeEach(() => {
      offline = true;
    });
    const familyUsed = async (device: string): Promise<string> => {
      deviceId = device;
      coupon = null;
      await service.makeQuick(body());
      return batchSql.find((v) => String(v).startsWith('QC_')) as string;
    };

    it.each([
      ['with a branch', BRANCH],
      ['without a branch', null],
    ])('each PC has its own batch, %s', async (_, branch) => {
      branchId = branch;
      const one = await familyUsed(id(20));
      const two = await familyUsed(id(21));
      expect(one).toMatch(/^QC_2627S[0-9A-Z]{7}_$/);
      expect(two).toMatch(/^QC_2627S[0-9A-Z]{7}_$/);
      expect(two).not.toBe(one);
      expect(await familyUsed(id(20).toUpperCase())).toBe(one);
    });

    it('a new batch code fits its column', async () => {
      batch = null;
      await service.makeQuick(body());
      expect(tx.loyaltyCouponBatch.create.mock.calls[0][0].data.lcbCode).toMatch(
        /^QC_2627S[0-9A-Z]{7}_[A-Z2-9]{4}$/,
      );
    });

    it('is refused without a registered PC', async () => {
      deviceId = null;
      expect(await refusal(service.makeQuick(body()))).toMatchObject({
        status: 400,
        codes: ['QCPN_DEVICE_NEEDED'],
      });
    });
  });

  it('needs no PC on the main server', async () => {
    deviceId = null;
    await expect(service.makeQuick(body())).resolves.toBeDefined();
  });

  it('refuses the walk-in customer, and says so in the defaults', async () => {
    expect((await service.defaults(CUST, { create: true, print: true })).customer?.isWalkIn).toBe(
      false,
    );
    walkIn = CUST;
    expect((await service.defaults(CUST, { create: true, print: true })).customer?.isWalkIn).toBe(
      true,
    );
    expect(await refusal(service.makeQuick(body()))).toMatchObject({
      status: 400,
      codes: ['QCPN_WALKIN'],
    });
  });

  it('locks the coupon id first, then the terms of the batch', async () => {
    await service.makeQuick(body());
    expect(locks).toEqual([
      `quick_coupon|${COUPON}`,
      `coupon_batch|${COMPANY}|QC_2627M_|100.00|500.00|${BRANCH}`,
    ]);
  });

  describe('the same couponId again', () => {
    beforeEach(() => {
      coupon = couponRow();
    });

    it('answers the coupon, also when the limit was lowered meanwhile', async () => {
      limit = null;
      await expect(service.makeQuick(body())).resolves.toMatchObject({ code: 'QC1031-4TWM7K' });
      expect(tx.loyaltyCoupon.create).not.toHaveBeenCalled();
    });

    it.each<[string, Partial<MakeQuickCouponDto>]>([
      ['amount', { amount: 50 }],
      ['min bill', { minBill: 600 }],
      ['days', { days: 16 }],
      ['reason', { reason: 'SORRY' }],
      ['customer', { custId: id(99) }],
    ])('is refused with another %s', async (_, over) => {
      const { status, codes } = await refusal(service.makeQuick(body(over)));
      expect([status, codes]).toEqual([409, [QuickCouponErrorCode.ALREADY_MADE]]);
    });

    it('is refused when the id is taken by a coupon of another kind or company', async () => {
      coupon = null;
      tx.loyaltyCoupon.count.mockResolvedValue(1);
      expect((await refusal(service.makeQuick(body()))).codes).toEqual([
        QuickCouponErrorCode.ALREADY_MADE,
      ]);
    });
  });

  it.each<[string, Partial<MakeQuickCouponDto>, string[]]>([
    ['no amount', { amount: null }, ['QCPN_AMOUNT_NEEDED']],
    ['amount 0', { amount: 0 }, ['QCPN_AMOUNT_NEEDED']],
    ['less than a paisa', { amount: 0.001 }, ['QCPN_AMOUNT_NEEDED']],
    ['min bill below the amount', { minBill: 99.99 }, ['QCPN_MIN_BILL_LOW']],
    ['0 days', { days: 0 }, ['QCPN_DAYS_WRONG']],
    ['366 days', { days: 366 }, ['QCPN_DAYS_WRONG']],
    ['half a day', { days: 1.5 }, ['QCPN_DAYS_WRONG']],
    ['two at once', { amount: 0, days: 0 }, ['QCPN_AMOUNT_NEEDED', 'QCPN_DAYS_WRONG']],
  ])('refuses %s', async (_, over, codes) => {
    expect(await refusal(service.makeQuick(body(over)))).toMatchObject({ status: 400, codes });
  });

  it('refuses a user without a limit, and an amount above it', async () => {
    limit = null;
    expect(await refusal(service.makeQuick(body()))).toMatchObject({
      status: 403,
      codes: ['QCPN_LIMIT_NOT_SET'],
    });
    limit = dec('99.99');
    expect(await refusal(service.makeQuick(body()))).toMatchObject({
      status: 403,
      errors: [{ code: 'QCPN_OVER_LIMIT', params: { max: '99.99' } }],
    });
  });

  it('gives exactly the limit', async () => {
    limit = dec(100);
    await expect(service.makeQuick(body())).resolves.toBeDefined();
  });

  it('refuses a customer that is not there', async () => {
    customer = null;
    expect(await refusal(service.makeQuick(body()))).toMatchObject({
      status: 404,
      codes: ['COUPON_CUSTOMER_NOT_FOUND'],
    });
  });

  it('get: the wording asked for, else the one that fits the reason', async () => {
    coupon = couponRow({ remarks: 'Birthday' });
    expect((await service.get(COUPON)).messageKey).toBe('BIRTHDAY');
    expect((await service.get(COUPON, 'GENERAL')).message.en).toMatch(/^Hello LAKSHMI/);
    coupon = null;
    expect((await refusal(service.get(COUPON))).codes).toEqual(['COUPON_NOT_FOUND']);
  });

  it('defaults: settings, limit and who may give', async () => {
    expect(await service.defaults(CUST, { create: true, print: true })).toMatchObject({
      today: TODAY,
      minBill: 500,
      days: 20,
      amounts: [50, 100, 200, 500],
      maxAmount: 200,
      mayGive: true,
      customer: { custId: CUST, waOffers: true },
      canSend: true,
      cannotSendReason: null,
    });
    expect((await service.defaults(null, { create: false, print: true })).mayGive).toBe(false);
    limit = null;
    expect(await service.defaults(null, { create: true, print: true })).toMatchObject({
      maxAmount: null,
      mayGive: false,
      customer: null,
    });
  });

  it('canSend goes by the offer rules, the Print right and the right of the coupon; send uses the wording on the screen', async () => {
    coupon = couponRow();
    missing = 'OCC_RIGHT_CREATE';
    expect(await service.get(COUPON, 'GENERAL', true)).toMatchObject({
      canSend: false,
      cannotSendReason: 'OCC_RIGHT_CREATE',
    });
    missing = null;
    expect(await service.get(COUPON, 'GENERAL', true)).toMatchObject({
      wmlId: null,
      waStatus: null,
      waReason: null,
      canSend: true,
      cannotSendReason: null,
    });
    expect(await service.get(COUPON)).toMatchObject({
      canSend: false,
      cannotSendReason: 'WA_RIGHT_PRINT',
    });
    await service.send(COUPON, 'WEDDING');
    expect(sendOne).toHaveBeenCalledWith(COMPANY, { couponId: COUPON, messageKey: 'WEDDING' });
    offerBlock = { code: 'WA_OFFER_NOT_AGREED', text: 'not agreed' };
    expect(await service.defaults(CUST, { create: true, print: true })).toMatchObject({
      canSend: false,
      cannotSendReason: 'not agreed',
    });
    walkIn = CUST;
    expect((await service.defaults(CUST, { create: true, print: true })).cannotSendReason).toBe(
      'QCPN_WALKIN',
    );
  });

  it('birthday coupons: one number each in one go, where the caller says, one line of history', async () => {
    const createMany = jest.fn(async ({ data }: { data: Row[] }) => ({ count: data.length }));
    Object.assign(tx.loyaltyCoupon, { createMany });
    batch = null;
    const terms = {
      kind: 'BIRTHDAY' as const,
      amount: dec(100),
      minBill: dec(1000),
      branchId: null,
    };
    const gift = { branchId: BRANCH, occasionOn: '2027-01-21', validUpto: '2027-01-28' };
    // the first code drawn is taken: only that customer gets another one
    let drawn: string[] = [];
    let batches = 0;
    const plain = tx.$queryRaw.getMockImplementation() as (...a: unknown[]) => Promise<unknown>;
    const order: string[] = [];
    tx.$queryRaw.mockImplementation(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('?');
      if (text.includes('AS taken')) {
        if (drawn.length > 0) return [];
        drawn = values[1] as string[];
        return [{ taken: drawn[0] }];
      }
      if (text.includes('ANY(') && text.includes('FOR UPDATE')) {
        order.push(`all ${(values[0] as string[]).length}, ${/ORDER BY lcb_id/.exec(text)?.[0]}`);
        return [];
      }
      if (text.includes('AS next')) order.push('number');
      return plain(strings, ...values);
    });
    const create = tx.loyaltyCouponBatch.create.getMockImplementation() as (
      a: unknown,
    ) => Promise<object>;
    tx.loyaltyCouponBatch.create.mockImplementation(async (a: unknown) => ({
      ...(await create(a)),
      lcbId: id(200 + ++batches),
    }));

    await service.giveOccasion(tx as unknown as Prisma.TransactionClient, COMPANY, TODAY, [
      {
        terms,
        gifts: [
          { ...gift, custId: CUST },
          { ...gift, custId: id(16) },
        ],
      },
      { terms: { ...terms, kind: 'WEDDING' }, gifts: [{ ...gift, custId: CUST }] },
    ]);
    // every batch is locked before the first number is taken, by id, as a bill does it
    expect(order).toEqual(['all 2, ORDER BY lcb_id', 'number', 'number']);
    const codes = createMany.mock.calls[0][0].data.map((d) => d.lcpCode);
    expect(codes[0]).not.toBe(drawn[0]);
    expect(codes[0]).toMatch(/^BD1031-/);
    expect(codes[1]).toBe(drawn[1]);
    expect(createMany.mock.calls[0][0]).not.toHaveProperty('skipDuplicates');
    expect(createMany.mock.calls[1][0].data).toMatchObject([{ lcpOccasion: 'WEDDING' }]);
    // every branch, although the login works at one
    expect(tx.loyaltyCouponBatch.create.mock.calls[0][0].data).toMatchObject({
      lcbCode: expect.stringMatching(/^BD_2627M_[A-Z2-9]{6}$/),
      lcbBranchId: null,
      lcbBranchScope: 'ALL',
      lcbIsTransferable: false,
    });
    const { data } = createMany.mock.calls[0][0];
    expect(data.map((d) => d.lcpSerialNo)).toEqual([1031, 1032]);
    expect(data[1]).toMatchObject({
      lcpCode: expect.stringMatching(/^BD1032-[A-HJKMNP-Z2-9]{4}$/),
      lcpCustId: id(16),
      lcpBranchId: BRANCH,
      lcpStatus: 'ISSUED',
      lcpOccasion: 'BIRTHDAY',
      lcpOccasionOn: new Date('2027-01-21T00:00:00Z'),
      lcpOccasionYear: 2027,
      lcpValidUpto: new Date('2027-01-28T00:00:00Z'),
      lcpRemarks: 'Birthday',
    });
    const notes = audit.mock.calls.map(([a]) => (a as { notes: string }).notes);
    expect(notes).toContain('Birthday Coupon ₹100 given to 2 customers');
    expect(notes).toContain('Wedding Coupon ₹100 given to 1 customer');
  });

  it('every refusal has its wording', () => {
    const { rows } = JSON.parse(
      readFileSync(resolve(__dirname, '../../../../prisma/seed/Error_Messages.json'), 'utf8'),
    ) as { rows: { code: string; lang: string }[] };
    for (const code of [
      ...Object.values(QuickCouponErrorCode),
      'QCPN_RIGHT_VIEW',
      'QCPN_RIGHT_CREATE',
    ]) {
      expect(rows.filter((r) => r.code === code && r.lang === 'en')).toHaveLength(1);
    }
  });
});
