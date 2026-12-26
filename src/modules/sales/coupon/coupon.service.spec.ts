import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { getMetadataStorage } from 'class-validator';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { createHouseValidationPipe } from 'src/common/validation/house-validation';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { PromotionSchemeService } from '../promotion-scheme/promotion-scheme.service';
import { CouponService } from './coupon.service';
import { SaveCouponDto } from './dto/save-coupon.dto';
import { CouponErrorCode } from './types/coupon-error-codes';

const LCB_ID = '019c6f6c-be87-7a11-8905-36092c46e501';
const COMPANY_ID = '019c6f6c-be87-7a11-8905-36092c46e502';
const BRANCH_ID = '019c6f6c-be87-7a11-8905-36092c46e503';
const OTHER_BRANCH_ID = '019c6f6c-be87-7a11-8905-36092c46e504';
const USER_ID = '019c6f6c-be87-7a11-8905-36092c46e505';
const PRM_ID = '019c6f6c-be87-7a11-8905-36092c46e506';
const CUST_ID = '019c6f6c-be87-7a11-8905-36092c46e507';
const OTHER_COMPANY_ID = '019c6f6c-be87-7a11-8905-36092c46e508';
const TODAY = '2027-01-15';
const SAVED_ON = '2027-01-01T04:30:00.000Z';
const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);
const dec = (value: number) => new Prisma.Decimal(value);

type Row = Record<string, unknown>;

/** What Prisma does with a write: a key whose value is undefined is left out. */
const written = (data: Row): Row =>
  Object.fromEntries(Object.entries(data).filter(([, value]) => value !== undefined));

const batchRow = (over: Row = {}): Row => ({
  lcbId: LCB_ID,
  lcbCompId: COMPANY_ID,
  lcbCode: 'PONGAL27',
  lcbName: 'PONGAL 2027',
  lcbSource: 'CAMPAIGN',
  lcbValueType: 'SCHEME',
  lcbSeason: 'PONGAL',
  lcbPrintingCost: dec(250),
  lcbRemarks: 'old note',
  lcbMeasureOn: 'ITEMS',
  lcbAmountWithGst: false,
  lcbMaxPerBill: 2,
  lcbMaxPerCustDay: 3,
  lcbMaxPercOfBill: dec(10),
  lcbPaidBy: 'CASH',
  lcbBelowCost: 'WARN',
  lcbValidFrom: day('2027-01-10'),
  lcbValidUpto: day('2027-01-31'),
  lcbValidityDays: 10,
  lcbStartsAfterDays: 1,
  lcbGiveBy: 'BILL',
  lcbGiveBillAbove: dec(500),
  lcbGiveEvery: dec(2000),
  lcbGiveMaxPerBill: 4,
  lcbGiveMaxPerCust: 0,
  lcbGiveNeedCust: true,
  lcbGiveFrom: day('2027-01-05'),
  lcbGiveUpto: day('2027-01-25'),
  lcbPrefix: 'PG',
  lcbIsActive: true,
  lcbIsDeleted: false,
  lcbCreatedOn: new Date(SAVED_ON),
  lcbCreatedBy: 'admin',
  lcbModifiedOn: null,
  lcbModifiedBy: null,
  ...over,
});

const numberRow = (serial: number, status = 'MADE', over: Row = {}): Row => ({
  lcpId: `number-${serial}`,
  lcpBranchId: BRANCH_ID,
  lcpSerialNo: serial,
  lcpStatus: status,
  ...over,
});

const totals = (over: Row = {}): Row => ({
  made: 0,
  not_given: 0,
  given: 0,
  used: 0,
  blocked: 0,
  open: 0,
  next_no: 1001,
  ...over,
});

const newCoupon = (over: Row = {}): SaveCouponDto =>
  ({
    lcb_code: 'pongal27',
    lcb_name: 'PONGAL 2027',
    lcb_valid_from: '2027-01-10',
    lcb_valid_upto: '2027-01-31',
    rules: { prm_benefit: 'DISC_AMT', slabs: [{ prs_exceeds: 1500, prs_disc_amt: 100 }] },
    ...over,
  }) as SaveCouponDto;

const pipe = createHouseValidationPipe();
/**
 * The body as the service gets it on the server. The build targets ES2022, where every declared
 * field of the DTO is an own property and one not sent holds undefined; jest compiles to an older
 * target, so those keys are put in here.
 */
async function received(body: Row): Promise<SaveCouponDto> {
  const dto = (await pipe.transform(body, { type: 'body', metatype: SaveCouponDto })) as object;
  const fields = getMetadataStorage()
    .getTargetValidationMetadatas(SaveCouponDto, '', false, false)
    .map((m) => m.propertyName);
  for (const field of fields) {
    if (!Object.hasOwn(dto, field))
      Object.defineProperty(dto, field, {
        value: undefined,
        writable: true,
        enumerable: true,
        configurable: true,
      });
  }
  return dto as SaveCouponDto;
}

/** Status and `field code` of every error of the refusal a call ended in. */
async function refusalOf(call: Promise<unknown>): Promise<{ status: number; errors: string[] }> {
  const error = await call.then(
    () => {
      throw new Error('expected the call to be refused');
    },
    (caught: unknown) => caught,
  );
  if (!(error instanceof HttpException)) throw error;
  const body = error.getResponse() as { errors: { field: string; code: string }[] };
  return { status: error.getStatus(), errors: body.errors.map((e) => `${e.field} ${e.code}`) };
}

describe('CouponService', () => {
  let stored: Row | null;
  let scheme: { prmId: string; prmStatus: string } | null;
  let rules: Row;
  let counts: Row;
  /** The totals once numbers were written; the same as before unless a test says so. */
  let countsAfter: Row | null;
  let numbers: Row[];
  let codeClash: Row | null;
  let customer: Row | null;
  let customerHas: number;
  let taken: string[][];
  let changedCount: number | null;
  let companyId: string | null;
  let branchId: string | null;
  let tx: {
    loyaltyCouponBatch: Record<'findFirst' | 'create' | 'update' | 'groupBy', jest.Mock>;
    loyaltyCoupon: Record<'findMany' | 'createMany' | 'updateMany' | 'count', jest.Mock>;
    promotionScheme: { findFirst: jest.Mock };
    customer: { findFirst: jest.Mock };
    company: { findUnique: jest.Mock };
    $queryRaw: jest.Mock;
  };
  let transaction: jest.Mock;
  let schemes: Record<'saveScheme' | 'getSchemeById' | 'softDeleteScheme', jest.Mock>;
  let audit: { logEntityChange: jest.Mock };
  let service: CouponService;

  beforeEach(() => {
    stored = batchRow();
    scheme = { prmId: PRM_ID, prmStatus: 'APPROVED' };
    rules = {
      prm_id: PRM_ID,
      prm_status: 'APPROVED',
      prm_benefit: 'DISC_AMT',
      prm_item_scope: 'LIST',
      prm_price_level_id: 2,
      prm_modified_on: SAVED_ON,
      slabs: [{ prs_exceeds: 1500, prs_upto: null, prs_disc_amt: 100 }],
    };
    counts = totals();
    countsAfter = null;
    numbers = [];
    codeClash = null;
    customer = { cusId: CUST_ID };
    customerHas = 0;
    taken = [];
    changedCount = null;
    companyId = COMPANY_ID;
    branchId = BRANCH_ID;
    tx = {
      loyaltyCouponBatch: {
        // The code probe selects; the read of the coupon does not.
        findFirst: jest.fn(async (args: { select?: object }) => (args.select ? codeClash : stored)),
        create: jest.fn(async ({ data }: { data: Row }) => {
          stored = batchRow({ ...written(data) });
          return stored;
        }),
        update: jest.fn(async ({ data }: { data: Row }) => {
          stored = { ...stored, ...written(data) };
          return stored;
        }),
        groupBy: jest.fn(),
      },
      loyaltyCoupon: {
        findMany: jest.fn(async () => numbers),
        createMany: jest.fn(async ({ data }: { data: Row[] }) => ({ count: data.length })),
        updateMany: jest.fn(async () => ({ count: changedCount ?? numbers.length })),
        count: jest.fn(async () => customerHas),
      },
      promotionScheme: { findFirst: jest.fn(async () => scheme) },
      customer: { findFirst: jest.fn(async () => customer) },
      company: { findUnique: jest.fn(async () => ({ compName: 'Acme Foods' })) },
      $queryRaw: jest.fn(async (sql: TemplateStringsArray) => {
        const text = sql.join('?');
        if (text.includes('FOR UPDATE')) return [];
        if (text.includes('AS made')) {
          const wrote =
            tx.loyaltyCoupon.createMany.mock.calls.length +
            tx.loyaltyCoupon.updateMany.mock.calls.length;
          return [wrote > 0 && countsAfter ? countsAfter : counts];
        }
        if (text.includes('= ANY(')) return (taken.shift() ?? []).map((code) => ({ code }));
        if (text.includes('fn_app_settings_effective')) return [];
        if (text.includes("'Asia/Kolkata'")) return [{ d: TODAY }];
        throw new Error(`unexpected SQL: ${text}`);
      }),
    };
    transaction = jest.fn(async (run: (client: typeof tx) => Promise<unknown>) => run(tx));
    schemes = {
      saveScheme: jest.fn().mockResolvedValue({}),
      getSchemeById: jest.fn(async () => rules),
      softDeleteScheme: jest.fn().mockResolvedValue({ deleted: true }),
    };
    audit = {
      // As AuditLogService: an update needs both records, an insert one of them.
      logEntityChange: jest.fn(
        async (input: { action: string; originalRecord: unknown; modifiedRecord: unknown }) => {
          const original = input.originalRecord ?? null;
          const modified = input.modifiedRecord ?? null;
          if (input.action === 'update' && (original === null || modified === null))
            throw new Error('originalRecord and modifiedRecord are required for update audit log');
          if (input.action === 'insert' && original === null && modified === null)
            throw new Error('originalRecord or modifiedRecord is required for insert audit log');
        },
      ),
    };
    service = new CouponService(
      { ...tx, $transaction: transaction } as unknown as PrismaService,
      schemes as unknown as PromotionSchemeService,
      audit as unknown as AuditLogService,
      {
        getUserId: () => USER_ID,
        getCompanyId: () => companyId,
        getWorkBranchId: () => branchId,
      } as unknown as RequestContextService,
    );
  });

  const schemeSent = (): Row => schemes.saveScheme.mock.calls[0][0] as Row;
  const updateSent = (): Row =>
    written((tx.loyaltyCouponBatch.update.mock.calls[0][0] as { data: Row }).data);
  const expectNothingWritten = () => {
    expect(tx.loyaltyCouponBatch.create).not.toHaveBeenCalled();
    expect(tx.loyaltyCouponBatch.update).not.toHaveBeenCalled();
    expect(tx.loyaltyCoupon.createMany).not.toHaveBeenCalled();
    expect(tx.loyaltyCoupon.updateMany).not.toHaveBeenCalled();
    expect(schemes.saveScheme).not.toHaveBeenCalled();
    expect(schemes.softDeleteScheme).not.toHaveBeenCalled();
    expect(audit.logEntityChange).not.toHaveBeenCalled();
  };
  const expectRefused = async (
    call: Promise<unknown>,
    status: number,
    field: string,
    code: CouponErrorCode,
  ) => {
    expect(await refusalOf(call)).toEqual({ status, errors: [`${field} ${code}`] });
    expectNothingWritten();
  };

  /** One history row: the totals before and after, the notes ending with the range. */
  const expectHistory = (notes: string) => {
    expect(audit.logEntityChange).toHaveBeenCalledTimes(1);
    expect(audit.logEntityChange).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'update',
        pk: LCB_ID,
        originalRecord: counts,
        modifiedRecord: countsAfter,
        userId: USER_ID,
        notes,
      }),
      tx,
    );
  };

  // ─── company ────────────────────────────────────────────────────────────────

  describe('company', () => {
    it.each<[string, () => Promise<unknown>]>([
      ['save', () => service.save(newCoupon())],
      ['get', () => service.get(LCB_ID)],
      ['seasons', () => service.seasons()],
      ['remove', () => service.remove(LCB_ID)],
      ['makeNumbers', () => service.makeNumbers({ lcb_id: LCB_ID, from_no: 1, to_no: 1 })],
      ['giveNumbers', () => service.giveNumbers({ lcb_id: LCB_ID, from_no: 1, to_no: 1 })],
      [
        'blockNumbers',
        () => service.blockNumbers({ lcb_id: LCB_ID, from_no: 1, to_no: 1, reason: 'x' }),
      ],
    ])('%s needs a company at login', async (_name, call) => {
      companyId = null;

      await expectRefused(call(), 400, 'company', CouponErrorCode.COMPANY_REQUIRED);
    });

    it('comes from the login, never from the body', async () => {
      await service.save(
        newCoupon({
          lcb_comp_id: OTHER_COMPANY_ID,
          rules: {
            prm_comp_id: OTHER_COMPANY_ID,
            prm_benefit: 'DISC_AMT',
            slabs: [{ prs_exceeds: 1, prs_disc_amt: 1 }],
          },
        }),
      );

      expect(tx.loyaltyCouponBatch.create.mock.calls[0][0].data.lcbCompId).toBe(COMPANY_ID);
      expect(schemeSent().prm_comp_id).toBe(COMPANY_ID);
      expect(tx.loyaltyCouponBatch.findFirst.mock.calls[0][0].where.lcbCompId).toBe(COMPANY_ID);
    });

    it('opens only a live coupon of the login company', async () => {
      await service.get(LCB_ID);

      expect(tx.loyaltyCouponBatch.findFirst).toHaveBeenCalledWith({
        where: {
          lcbId: LCB_ID,
          lcbCompId: COMPANY_ID,
          lcbIsDeleted: false,
          lcbValueType: 'SCHEME',
        },
      });
    });
  });

  // ─── reading ────────────────────────────────────────────────────────────────

  describe('get and seasons', () => {
    it('answers the coupon, its rules and its numbers', async () => {
      counts = totals({ made: 500, not_given: 500, next_no: 1501 });

      await expect(service.get(LCB_ID)).resolves.toMatchObject({
        lcb_id: LCB_ID,
        lcb_comp_name: 'Acme Foods',
        lcb_status: 'ACTIVE',
        lcb_printing_cost: 250,
        lcb_valid_from: '2027-01-10',
        lcb_give_upto: '2027-01-25',
        rules,
        numbers: { made: 500, next_no: 1501 },
      });
    });

    it('says not found without the coupon', async () => {
      stored = null;

      await expectRefused(service.get(LCB_ID), 404, 'lcb_id', CouponErrorCode.NOT_FOUND);
    });

    it('says not found without the scheme behind it', async () => {
      scheme = null;

      await expectRefused(service.get(LCB_ID), 404, 'lcb_id', CouponErrorCode.NOT_FOUND);
    });

    it('lists the season names of the company', async () => {
      tx.loyaltyCouponBatch.groupBy.mockResolvedValue([
        { lcbSeason: 'PONGAL' },
        { lcbSeason: 'DIWALI' },
      ]);

      await expect(service.seasons()).resolves.toEqual(['PONGAL', 'DIWALI']);
      expect(tx.loyaltyCouponBatch.groupBy.mock.calls[0][0].where).toEqual({
        lcbCompId: COMPANY_ID,
        lcbIsDeleted: false,
        lcbSeason: { not: null },
      });
    });
  });

  // ─── a new coupon ───────────────────────────────────────────────────────────

  describe('save: new', () => {
    it('writes the coupon and the scheme behind it in one transaction', async () => {
      await service.save(newCoupon({ lcb_status: 'active', lcb_prefix: 'pg' }));

      expect(transaction).toHaveBeenCalledTimes(1);
      expect(tx.loyaltyCouponBatch.create.mock.calls[0][0].data).toMatchObject({
        lcbCompId: COMPANY_ID,
        lcbCode: 'PONGAL27',
        lcbName: 'PONGAL 2027',
        lcbPrefix: 'PG',
        lcbSource: 'CAMPAIGN',
        lcbValueType: 'SCHEME',
        lcbMeasureOn: 'BILL',
        lcbPaidBy: 'ANY',
        lcbBelowCost: 'REFUSE',
        lcbGiveBy: 'HAND',
        lcbGiveNeedCust: false,
        lcbValidFrom: day('2027-01-10'),
        lcbValidUpto: day('2027-01-31'),
        lcbCreatedBy: USER_ID,
      });
      expect(schemes.saveScheme).toHaveBeenCalledWith(expect.anything(), tx);
      expect(schemeSent()).toMatchObject({
        prm_comp_id: COMPANY_ID,
        prm_code: 'CPN-PONGAL27',
        prm_name: 'PONGAL 2027',
        prm_status: 'APPROVED',
        prm_approved_by: USER_ID,
        prm_apply_on: 'BILL_AMOUNT',
        prm_auto_apply: false,
        prm_start_date: '2027-01-10',
        prm_end_date: '2027-01-31',
        prm_coupon_batch_id: LCB_ID,
        slabs: [{ prs_exceeds: 1500, prs_disc_amt: 100 }],
      });
      expect(schemeSent()).not.toHaveProperty('prm_id');
      expect(audit.logEntityChange).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'insert', pk: LCB_ID, originalRecord: null }),
        tx,
      );
    });

    it('is a draft nobody approved unless told otherwise', async () => {
      await service.save(newCoupon());

      expect(schemeSent().prm_status).toBe('DRAFT');
      expect(schemeSent()).not.toHaveProperty('prm_approved_by');
    });

    it('keeps 0 valid days as none', async () => {
      await service.save(newCoupon({ lcb_validity_days: 0 }));

      expect(tx.loyaltyCouponBatch.create.mock.calls[0][0].data.lcbValidityDays).toBeNull();
    });

    it.each<[string, Row, string, CouponErrorCode]>([
      ['a bad code', { lcb_code: '1-A' }, 'lcb_code', CouponErrorCode.CODE_SHAPE],
      ['no first date', { lcb_valid_from: null }, 'lcb_valid_from', CouponErrorCode.FIELD_REQUIRED],
      ['no row', { rules: {} }, 'slabs', CouponErrorCode.FIELD_REQUIRED],
      [
        'an unknown status',
        { lcb_status: 'LIVE' },
        'lcb_status',
        CouponErrorCode.VALUE_NOT_ALLOWED,
      ],
      ['an unknown choice', { lcb_paid_by: 'X' }, 'lcb_paid_by', CouponErrorCode.VALUE_NOT_ALLOWED],
      [
        'dates turned round',
        { lcb_valid_upto: '2027-01-09' },
        'lcb_valid_upto',
        CouponErrorCode.END_BEFORE_START,
      ],
      [
        'rows that overlap',
        {
          rules: {
            slabs: [
              { prs_exceeds: 100, prs_upto: 500 },
              { prs_exceeds: 500, prs_upto: null },
            ],
          },
        },
        'slabs',
        CouponErrorCode.ROWS_OVERLAP,
      ],
      [
        'a fixed price on the whole bill',
        { rules: { prm_benefit: 'FIXED_PRICE', slabs: [{ prs_exceeds: 1, prs_fixed_price: 9 }] } },
        'lcb_measure_on',
        CouponErrorCode.FIXED_PRICE_NEEDS_ITEMS,
      ],
      [
        'chosen items without a list',
        { lcb_measure_on: 'ITEMS' },
        'prm_item_scope',
        CouponErrorCode.ITEMS_NEEDED,
      ],
      [
        'given by the bill to nobody',
        { lcb_give_by: 'BILL', lcb_give_every: 2000 },
        'lcb_give_need_cust',
        CouponErrorCode.CUSTOMER_NEEDED,
      ],
      [
        'given by the bill without an amount',
        { lcb_give_by: 'BILL', lcb_give_need_cust: true },
        'lcb_give_every',
        CouponErrorCode.GIVE_AMOUNT_REQUIRED,
      ],
    ])('refuses %s', async (_name, over, field, code) => {
      await expectRefused(service.save(newCoupon(over)), 400, field, code);
    });

    // COUPON_FIELD_REQUIRED is documented for "code, name, dates, a What it gives row".
    it('refuses a blank name', async () => {
      const dto = await received({ ...newCoupon(), lcb_name: '   ' });

      await expectRefused(service.save(dto), 400, 'lcb_name', CouponErrorCode.FIELD_REQUIRED);
    });

    it('refuses a code another live coupon of the company has', async () => {
      codeClash = { lcbId: 'other' };

      await expectRefused(service.save(newCoupon()), 409, 'lcb_code', CouponErrorCode.CODE_EXISTS);
      expect(tx.loyaltyCouponBatch.findFirst.mock.calls[0][0].where).toEqual({
        lcbCompId: COMPANY_ID,
        lcbIsDeleted: false,
        lcbCode: 'PONGAL27',
      });
    });

    it('words the unique index the same when two counters save one code at once', async () => {
      tx.loyaltyCouponBatch.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('unique', { code: 'P2002', clientVersion: 'x' }),
      );

      expect(await refusalOf(service.save(newCoupon()))).toEqual({
        status: 409,
        errors: [`lcb_code ${CouponErrorCode.CODE_EXISTS}`],
      });
    });

    it('lets a refusal of the scheme through', async () => {
      const refusal = new HttpException({ errors: [] }, 400);
      schemes.saveScheme.mockRejectedValue(refusal);

      await expect(service.save(newCoupon())).rejects.toBe(refusal);
    });
  });

  // ─── an update ──────────────────────────────────────────────────────────────

  describe('save: update', () => {
    it('keeps every field that was not sent', async () => {
      const before = { ...stored };

      const after = await service.save(await received({ lcb_id: LCB_ID, lcb_remarks: 'new note' }));

      expect(after.lcb_remarks).toBe('new note');
      expect(stored).toEqual({
        ...before,
        lcbRemarks: 'new note',
        lcbModifiedOn: expect.any(Date),
        lcbModifiedBy: USER_ID,
      });
      // No rule was sent, so none reaches the scheme.
      for (const key of ['slabs', 'items', 'parties', 'branches', 'prm_price_level_id'])
        expect(schemeSent()).not.toHaveProperty(key);
      expect(schemeSent()).toMatchObject({ prm_id: PRM_ID, prm_status: 'APPROVED' });
      expect(schemeSent()).not.toHaveProperty('prm_approved_by');
    });

    it('hands on only the rules that were sent', async () => {
      await service.save(await received({ lcb_id: LCB_ID, rules: { prm_budget_amount: 5000 } }));

      expect(schemeSent().prm_budget_amount).toBe(5000);
      for (const key of ['slabs', 'items', 'prm_price_level_id', 'prm_valid_from_time'])
        expect(schemeSent()).not.toHaveProperty(key);
    });

    it('clears a field sent as null', async () => {
      await service.save(
        await received({
          lcb_id: LCB_ID,
          lcb_season: null,
          lcb_give_from: null,
          lcb_give_upto: null,
          lcb_validity_days: 0,
          rules: { prm_valid_weekdays: null },
        }),
      );

      expect(updateSent()).toMatchObject({
        lcbSeason: null,
        lcbGiveFrom: null,
        lcbGiveUpto: null,
        lcbValidityDays: null,
      });
      expect(schemeSent()).toHaveProperty('prm_valid_weekdays', null);
    });

    // The desktop sends null for "All" price levels and for "any time". PromotionSchemeService clears
    // a column when its key is there, so the key has to arrive.
    it.each(['prm_price_level_id', 'prm_valid_from_time', 'prm_valid_to_time'])(
      'clears rules.%s sent as null',
      async (key) => {
        await service.save(await received({ lcb_id: LCB_ID, rules: { [key]: null } }));

        expect(Object.keys(schemeSent())).toContain(key);
        expect(schemeSent()[key] ?? null).toBeNull();
      },
    );

    // The desktop leaves lcb_code and lcb_prefix out once numbers are made.
    it('saves a coupon with numbers when code and prefix are not sent', async () => {
      counts = totals({ made: 500 });

      await service.save(await received({ lcb_id: LCB_ID, lcb_remarks: 'new note' }));

      expect(stored).toMatchObject({ lcbRemarks: 'new note', lcbPrefix: 'PG' });
    });

    it.each([{ lcb_code: 'NEWCODE' }, { lcb_prefix: 'XX' }, { lcb_prefix: null }])(
      'refuses %j once numbers are made',
      async (change) => {
        counts = totals({ made: 1 });

        await expectRefused(
          service.save({ lcb_id: LCB_ID, ...change }),
          409,
          'lcb_code',
          CouponErrorCode.LOCKED_BY_NUMBERS,
        );
      },
    );

    it('allows the same code and prefix once numbers are made', async () => {
      counts = totals({ made: 1 });

      await expect(
        service.save({ lcb_id: LCB_ID, lcb_code: 'pongal27', lcb_prefix: 'pg' }),
      ).resolves.toMatchObject({ lcb_code: 'PONGAL27' });
    });

    it('changes code and prefix while no number is made', async () => {
      await service.save({ lcb_id: LCB_ID, lcb_code: 'NEWCODE', lcb_prefix: 'nw' });

      expect(updateSent()).toMatchObject({ lcbCode: 'NEWCODE', lcbPrefix: 'NW' });
      expect(schemeSent().prm_code).toBe('CPN-NEWCODE');
      // Its own row is no clash.
      expect(tx.loyaltyCouponBatch.findFirst.mock.calls[1][0].where.lcbId).toEqual({ not: LCB_ID });
    });

    it('checks the change against what is stored', async () => {
      await expectRefused(
        service.save({ lcb_id: LCB_ID, lcb_valid_upto: '2027-01-01' }),
        400,
        'lcb_valid_upto',
        CouponErrorCode.END_BEFORE_START,
      );
    });

    it('refuses all items on a coupon measured on chosen items', async () => {
      await expectRefused(
        service.save({ lcb_id: LCB_ID, rules: { prm_item_scope: 'ALL' } }),
        400,
        'prm_item_scope',
        CouponErrorCode.ITEMS_NEEDED,
      );
    });

    it('moves the last date of the numbers not given yet, and of no other', async () => {
      await service.save({ lcb_id: LCB_ID, lcb_valid_upto: '2027-02-10' });

      expect(tx.loyaltyCoupon.updateMany).toHaveBeenCalledTimes(1);
      expect(tx.loyaltyCoupon.updateMany).toHaveBeenCalledWith({
        where: { lcpLcbId: LCB_ID, lcpStatus: 'MADE', lcpIsDeleted: false },
        data: expect.objectContaining({ lcpValidUpto: day('2027-02-10') }),
      });
    });

    it('leaves the numbers alone when the last date stays', async () => {
      await service.save({ lcb_id: LCB_ID, lcb_valid_upto: '2027-01-31', lcb_remarks: 'x' });

      expect(tx.loyaltyCoupon.updateMany).not.toHaveBeenCalled();
    });

    it('refuses when someone else saved meanwhile', async () => {
      for (const expected_modified_on of ['2026-12-31T00:00:00.000Z', null]) {
        await expectRefused(
          service.save({ lcb_id: LCB_ID, expected_modified_on }),
          409,
          'expected_modified_on',
          CouponErrorCode.CHANGED_BY_OTHER,
        );
      }
    });

    it('saves when nobody did', async () => {
      await expect(
        service.save({ lcb_id: LCB_ID, expected_modified_on: SAVED_ON }),
      ).resolves.toBeDefined();
    });

    it('locks the coupon first, and refuses one that is not there', async () => {
      stored = null;

      await expectRefused(
        service.save({ lcb_id: LCB_ID }),
        404,
        'lcb_id',
        CouponErrorCode.NOT_FOUND,
      );
      expect(tx.$queryRaw.mock.calls[0][0].join('?')).toContain('FOR UPDATE');
    });

    it('stops the scheme with the coupon and names who starts it again', async () => {
      await service.save({ lcb_id: LCB_ID, lcb_status: 'STOPPED' });
      expect(schemeSent().prm_status).toBe('SUSPENDED');
      expect(updateSent().lcbIsActive).toBe(false);

      schemes.saveScheme.mockClear();
      rules = { ...rules, prm_status: 'SUSPENDED' };
      await service.save({ lcb_id: LCB_ID, lcb_status: 'ACTIVE' });
      expect(schemeSent()).toMatchObject({ prm_status: 'APPROVED', prm_approved_by: USER_ID });
    });
  });

  // ─── delete ─────────────────────────────────────────────────────────────────

  describe('remove', () => {
    it('marks the coupon, its numbers and its scheme deleted', async () => {
      await expect(service.remove(LCB_ID)).resolves.toEqual({ lcb_id: LCB_ID, deleted: true });

      expect(tx.loyaltyCoupon.updateMany).toHaveBeenCalledWith({
        where: { lcpLcbId: LCB_ID, lcpIsDeleted: false },
        data: expect.objectContaining({ lcpIsDeleted: true, lcpIsActive: false }),
      });
      expect(updateSent()).toMatchObject({ lcbIsDeleted: true, lcbIsActive: false });
      expect(schemes.softDeleteScheme).toHaveBeenCalledWith(PRM_ID, undefined, tx);
      expect(audit.logEntityChange).toHaveBeenCalledWith(
        expect.objectContaining({ action: 'cancel', modifiedRecord: null }),
        tx,
      );
    });

    it('refuses once a number is given', async () => {
      counts = totals({ made: 5, given: 1 });

      await expectRefused(service.remove(LCB_ID), 409, 'lcb_id', CouponErrorCode.DELETE_HAS_GIVEN);
    });

    it('refuses a coupon that is not there', async () => {
      stored = null;

      await expectRefused(service.remove(LCB_ID), 404, 'lcb_id', CouponErrorCode.NOT_FOUND);
    });
  });

  // ─── numbers ────────────────────────────────────────────────────────────────

  describe('a range of numbers', () => {
    const calls: [string, (from: number, to: number) => Promise<unknown>][] = [
      ['make', (from_no, to_no) => service.makeNumbers({ lcb_id: LCB_ID, from_no, to_no })],
      ['give', (from_no, to_no) => service.giveNumbers({ lcb_id: LCB_ID, from_no, to_no })],
      [
        'block',
        (from_no, to_no) => service.blockNumbers({ lcb_id: LCB_ID, from_no, to_no, reason: 'x' }),
      ],
    ];

    it.each(calls)('%s refuses a range turned round', async (_name, call) => {
      await expectRefused(call(20, 10), 400, 'to_no', CouponErrorCode.RANGE_INVALID);
    });

    it.each(calls)('%s refuses 10,001 at once', async (_name, call) => {
      await expectRefused(call(1, 10001), 400, 'to_no', CouponErrorCode.RANGE_TOO_BIG);
    });

    it.each(calls)('%s refuses a coupon that is not there', async (_name, call) => {
      stored = null;

      await expectRefused(call(1, 1), 404, 'lcb_id', CouponErrorCode.NOT_FOUND);
    });
  });

  describe('makeNumbers', () => {
    const made = (): Row[] =>
      tx.loyaltyCoupon.createMany.mock.calls.flatMap(([args]) => (args as { data: Row[] }).data);

    it('makes each number once, not yet given', async () => {
      countsAfter = totals({ made: 3, not_given: 3, next_no: 1004 });

      await expect(
        service.makeNumbers({ lcb_id: LCB_ID, from_no: 1001, to_no: 1003 }),
      ).resolves.toEqual({
        lcb_id: LCB_ID,
        from_no: 1001,
        to_no: 1003,
        count: 3,
        numbers: countsAfter,
      });
      expectHistory('Coupon numbers made (1001 - 1003)');

      expect(made().map((r) => r.lcpSerialNo)).toEqual([1001, 1002, 1003]);
      expect(made()[0]).toMatchObject({
        lcpCompId: COMPANY_ID,
        lcpBranchId: BRANCH_ID,
        lcpAccYear: '2026-2027',
        lcpLcbId: LCB_ID,
        lcpStatus: 'MADE',
        lcpValidUpto: day('2027-01-31'),
        lcpCode: expect.stringMatching(/^PG1001-[A-HJKMNP-Z2-9]{4}$/),
      });
      expect(made()[0]).not.toHaveProperty('lcpGivenOn');
    });

    it('takes 10,000 at once', async () => {
      await service.makeNumbers({ lcb_id: LCB_ID, from_no: 1, to_no: 10000 });

      expect(made()).toHaveLength(10000);
      expect(new Set(made().map((r) => r.lcpSerialNo)).size).toBe(10000);
    });

    it('gives new letters to a code another coupon already has', async () => {
      let first: string[] = [];
      const answer = tx.$queryRaw.getMockImplementation()!;
      tx.$queryRaw.mockImplementation(async (sql: TemplateStringsArray, ...values: unknown[]) => {
        if (sql.join('?').includes('= ANY(') && first.length === 0) {
          first = [...(values[1] as string[])];
          return [{ code: first[0] }];
        }
        return answer(sql);
      });

      await service.makeNumbers({ lcb_id: LCB_ID, from_no: 1001, to_no: 1002 });

      expect(made()[0].lcpCode).not.toBe(first[0]);
      expect(made()[0].lcpCode).toMatch(/^PG1001-/);
      expect(made()[1].lcpCode).toBe(first[1]);
    });

    it('refuses a number already made', async () => {
      numbers = [numberRow(1002)];

      await expectRefused(
        service.makeNumbers({ lcb_id: LCB_ID, from_no: 1001, to_no: 1003 }),
        409,
        'from_no',
        CouponErrorCode.NUMBERS_EXIST,
      );
    });
  });

  describe('giveNumbers', () => {
    const give = (over: Row = {}) =>
      service.giveNumbers({
        lcb_id: LCB_ID,
        from_no: 1001,
        to_no: 1002,
        cust_id: CUST_ID,
        ...over,
      });

    beforeEach(() => {
      numbers = [numberRow(1001), numberRow(1002)];
    });

    it('gives them from tomorrow for ten days', async () => {
      counts = totals({ made: 2, not_given: 2 });
      countsAfter = totals({ made: 2, given: 2, open: 2 });

      await expect(give()).resolves.toMatchObject({ count: 2, numbers: countsAfter });
      expectHistory(`Coupons given to ${CUST_ID} (1001 - 1002)`);

      expect(tx.loyaltyCoupon.updateMany).toHaveBeenCalledWith({
        where: { lcpId: { in: ['number-1001', 'number-1002'] }, lcpStatus: 'MADE' },
        data: expect.objectContaining({
          lcpStatus: 'ISSUED',
          lcpCustId: CUST_ID,
          lcpGivenOn: day(TODAY),
          lcpGivenBy: USER_ID,
          lcpValidFrom: day('2027-01-16'),
          lcpValidUpto: day('2027-01-25'),
        }),
      });
    });

    it('goes by hand to nobody named when no customer is needed', async () => {
      stored = batchRow({ lcbGiveNeedCust: false });
      countsAfter = totals({ given: 2 });

      await give({ cust_id: undefined });

      expect(tx.loyaltyCoupon.updateMany.mock.calls[0][0].data.lcpCustId).toBeNull();
      expect(tx.customer.findFirst).not.toHaveBeenCalled();
      expectHistory('Coupons given by hand (1001 - 1002)');
    });

    it("takes this branch's own number when two branches made it", async () => {
      numbers = [
        numberRow(1001, 'MADE', { lcpId: 'mine-1' }),
        numberRow(1001, 'ISSUED', { lcpId: 'theirs-1', lcpBranchId: OTHER_BRANCH_ID }),
        numberRow(1002, 'ISSUED', { lcpId: 'theirs-2', lcpBranchId: OTHER_BRANCH_ID }),
        numberRow(1002, 'MADE', { lcpId: 'mine-2' }),
      ];
      changedCount = 2;

      await give();

      expect(tx.loyaltyCoupon.updateMany.mock.calls[0][0].where.lcpId).toEqual({
        in: ['mine-1', 'mine-2'],
      });
    });

    it('takes the number of the one branch that made it', async () => {
      numbers = [1001, 1002].map((no) => numberRow(no, 'MADE', { lcpBranchId: OTHER_BRANCH_ID }));

      await expect(give()).resolves.toMatchObject({ count: 2 });
    });

    it('refuses a number two other branches hold', async () => {
      branchId = 'a-third-branch';
      numbers = [
        numberRow(1001),
        numberRow(1002),
        numberRow(1002, 'MADE', { lcpId: 'theirs', lcpBranchId: OTHER_BRANCH_ID }),
      ];

      await expectRefused(give(), 409, 'from_no', CouponErrorCode.NUMBERS_TWO_BRANCHES);
    });

    it.each(['DRAFT', 'SUSPENDED'])('refuses while the scheme is %s', async (prmStatus) => {
      scheme = { prmId: PRM_ID, prmStatus };

      await expectRefused(give(), 409, 'lcb_id', CouponErrorCode.NOT_ACTIVE);
    });

    it.each([
      ['before Given from', { lcbGiveFrom: day('2027-01-16') }],
      ['after Given up to', { lcbGiveUpto: day('2027-01-14') }],
    ])('refuses %s', async (_name, over) => {
      stored = batchRow(over);

      await expectRefused(give(), 409, 'lcb_give_from', CouponErrorCode.GIVE_DATE_CLOSED);
    });

    it('gives on the first and the last giving day', async () => {
      stored = batchRow({ lcbGiveFrom: day(TODAY), lcbGiveUpto: day(TODAY) });

      await expect(give()).resolves.toBeDefined();
    });

    it('refuses when no day is left to use it', async () => {
      stored = batchRow({ lcbValidUpto: day(TODAY) });

      await expectRefused(give(), 409, 'lcb_valid_upto', CouponErrorCode.NO_DAY_LEFT);
    });

    it('refuses without the customer it needs', async () => {
      await expectRefused(give({ cust_id: null }), 400, 'cust_id', CouponErrorCode.CUSTOMER_NEEDED);
    });

    it('refuses a number never made', async () => {
      numbers = [numberRow(1001)];

      await expectRefused(give(), 409, 'from_no', CouponErrorCode.NUMBERS_MISSING);
    });

    it.each(['ISSUED', 'REDEEMED', 'PARTIAL', 'BLOCKED'])(
      'refuses a number that is %s',
      async (status) => {
        numbers = [numberRow(1001), numberRow(1002, status)];

        await expectRefused(give(), 409, 'from_no', CouponErrorCode.NUMBERS_NOT_FREE);
      },
    );

    it('refuses when a number was given between the read and the write', async () => {
      changedCount = 1;

      expect(await refusalOf(give())).toEqual({
        status: 409,
        errors: [`from_no ${CouponErrorCode.NUMBERS_NOT_FREE}`],
      });
      expect(audit.logEntityChange).not.toHaveBeenCalled();
    });

    it('refuses a customer that is not there or of another company', async () => {
      customer = null;

      await expectRefused(give(), 404, 'cust_id', CouponErrorCode.CUSTOMER_NOT_FOUND);
      expect(tx.customer.findFirst.mock.calls[0][0].where).toEqual({
        cusId: CUST_ID,
        cusIsDeleted: false,
        OR: [{ cusCompanyId: COMPANY_ID }, { cusCompanyId: null }],
      });
    });

    it('stops at the most one customer may have', async () => {
      stored = batchRow({ lcbGiveMaxPerCust: 3 });
      customerHas = 2;
      await expectRefused(give(), 409, 'cust_id', CouponErrorCode.CUSTOMER_LIMIT);

      customerHas = 1;
      await expect(give()).resolves.toBeDefined();
    });
  });

  describe('a coupon NexERP made for one customer', () => {
    const range = { lcb_id: LCB_ID, from_no: 1001, to_no: 1001 };
    const calls: [string, () => Promise<unknown>][] = [
      ['save', () => service.save({ lcb_id: LCB_ID, lcb_name: 'RENAMED' } as SaveCouponDto)],
      ['remove', () => service.remove(LCB_ID)],
      ['makeNumbers', () => service.makeNumbers(range)],
      ['giveNumbers', () => service.giveNumbers({ ...range, cust_id: CUST_ID })],
    ];
    for (const kind of ['QUICK', 'BIRTHDAY', 'WEDDING']) {
      it.each(calls)(`${kind}: %s is refused`, async (_, call) => {
        stored = batchRow({ lcbGiveBy: kind, lcbIsTransferable: false });
        await expectRefused(call(), 409, 'lcb_id', CouponErrorCode.MADE_BY_NEXERP);
      });
    }

    it('one a person made on the Coupons screen stays open, whatever it is given by', async () => {
      stored = batchRow({ lcbGiveBy: 'QUICK', lcbIsTransferable: true });
      await expect(service.makeNumbers(range)).resolves.toMatchObject({ count: 1 });
    });
  });

  describe('blockNumbers', () => {
    const block = () =>
      service.blockNumbers({ lcb_id: LCB_ID, from_no: 1001, to_no: 1002, reason: 'Bundle lost' });

    it('blocks a given and a not given number with the reason', async () => {
      numbers = [numberRow(1001, 'ISSUED'), numberRow(1002)];
      counts = totals({ made: 2, not_given: 1, given: 1, open: 1 });
      countsAfter = totals({ made: 2, given: 1, blocked: 2 });

      await expect(block()).resolves.toMatchObject({ count: 2, numbers: countsAfter });
      expectHistory('Coupons blocked: Bundle lost (1001 - 1002)');

      expect(tx.loyaltyCoupon.updateMany.mock.calls[0][0].data).toMatchObject({
        lcpStatus: 'BLOCKED',
        lcpCancelledOn: day(TODAY),
        lcpCancelledBy: USER_ID,
        lcpCancelReason: 'Bundle lost',
      });
    });

    it('locks the numbers by id before it reads them, as a bill does', async () => {
      numbers = [numberRow(1001), numberRow(1002)];
      await block();
      const locks = tx.$queryRaw.mock.calls.findIndex((c) =>
        /lcp_serial_no BETWEEN[\s\S]*ORDER BY lcp_id FOR UPDATE/.test(c[0].join('?')),
      );
      expect(locks).toBeGreaterThan(0);
      expect(tx.$queryRaw.mock.invocationCallOrder[locks]).toBeLessThan(
        tx.loyaltyCoupon.findMany.mock.invocationCallOrder[0],
      );
    });

    it('blocks a coupon NexERP made for one customer too', async () => {
      stored = batchRow({ lcbGiveBy: 'QUICK', lcbIsTransferable: false });
      numbers = [numberRow(1001, 'ISSUED'), numberRow(1002, 'ISSUED')];
      await expect(block()).resolves.toMatchObject({ count: 2 });
    });

    it('blocks the number in every branch that holds it', async () => {
      numbers = [
        numberRow(1001),
        numberRow(1002),
        numberRow(1002, 'ISSUED', { lcpId: 'theirs', lcpBranchId: OTHER_BRANCH_ID }),
      ];

      await expect(block()).resolves.toMatchObject({ from_no: 1001, to_no: 1002, count: 3 });
      expect(tx.loyaltyCoupon.updateMany.mock.calls[0][0].where.lcpId).toEqual({
        in: ['number-1001', 'number-1002', 'theirs'],
      });
    });

    it('refuses a number never made', async () => {
      numbers = [numberRow(1002)];

      await expectRefused(block(), 409, 'from_no', CouponErrorCode.NUMBERS_MISSING);
    });

    it.each(['REDEEMED', 'PARTIAL', 'BLOCKED', 'EXPIRED'])(
      'refuses a number that is %s',
      async (status) => {
        numbers = [numberRow(1001), numberRow(1002, status)];

        await expectRefused(block(), 409, 'from_no', CouponErrorCode.NUMBERS_NOT_BLOCKABLE);
      },
    );

    it('refuses when a bill used one between the read and the write', async () => {
      numbers = [numberRow(1001), numberRow(1002)];
      changedCount = 1;

      expect(await refusalOf(block())).toEqual({
        status: 409,
        errors: [`from_no ${CouponErrorCode.NUMBERS_NOT_BLOCKABLE}`],
      });
    });
  });
});
