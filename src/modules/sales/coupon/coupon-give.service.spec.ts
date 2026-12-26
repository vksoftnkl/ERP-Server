import { ConflictException, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import { CouponGiveService, GivingBill } from './coupon-give.service';
import { CouponService } from './coupon.service';

const COMPANY = '019c6f6c-be87-7a11-8905-36092c46e502';
const BRANCH = '019c6f6c-be87-7a11-8905-36092c46e503';
const OTHER_BRANCH = '019c6f6c-be87-7a11-8905-36092c46e504';
const USER = '019c6f6c-be87-7a11-8905-36092c46e505';
const TODAY = '2027-01-12';
const dec = (value: number) => new Prisma.Decimal(value);

type Row = Record<string, unknown>;
type Statement = { sql: string; values: unknown[] };

const coupon = (over: Row = {}): Row => ({
  lcbId: 'c1',
  lcbName: 'PONGAL 2027',
  every: dec(2000),
  billAbove: dec(0),
  maxPerBill: 3,
  maxPerCust: 0,
  giveFrom: null,
  giveUpto: null,
  validFrom: '2027-01-10',
  validUpto: '2027-01-31',
  validityDays: 0,
  startsAfter: 1,
  open: true,
  custFits: true,
  custKnown: true,
  ...over,
});
const held = (serialNo: number, over: Row = {}): Row => ({
  lcpId: `n${serialNo}`,
  lcpCode: `PG${serialNo}`,
  lcbId: 'c1',
  lcbName: 'PONGAL 2027',
  custId: 'ravi',
  serialNo,
  status: 'ISSUED',
  givenOn: TODAY,
  ...over,
});
const bill = (over: Partial<GivingBill> = {}): GivingBill => ({
  billId: 'bill-1',
  companyId: COMPANY,
  branchId: BRANCH,
  accYear: '2026-2027',
  billRefno: 'D3/01042',
  billDate: TODAY,
  before: { custId: 'ravi', paid: dec(7000) },
  custId: 'ravi',
  isWalkIn: false,
  billAmt: dec(7000),
  tcsAmt: dec(0),
  ...over,
});

/** The database as this service sees it: each statement is known by words only it has. */
function setup(
  db: {
    coupons?: Row[];
    held?: Row[];
    free?: number;
    custHas?: number;
    freeNumbers?: Array<{ free: number; next_no: number }>;
    usedAt?: Row[];
    failOn?: string;
    isFull?: boolean;
  } = {},
  offline = false,
) {
  const run: Statement[] = [];
  const query = (parts: TemplateStringsArray, ...values: unknown[]) => {
    const { sql, values: flat } = Prisma.sql(parts, ...(values as never[]));
    run.push({ sql, values: flat });
    if (db.failOn && sql.includes(db.failOn)) return Promise.reject(new Error('boom'));
    const answer = (): unknown => {
      if (sql.includes('fn_app_settings_effective')) return [{ v: '04:00' }];
      if (sql.includes('SKIP LOCKED')) {
        const wanted = flat.find((v) => typeof v === 'number') as number;
        return Array.from({ length: Math.min(wanted, db.free ?? 100) }, (_, i) => ({
          lcp_code: `NEW${i + 1}`,
        }));
      }
      if (sql.includes('AS is_full')) return [{ is_full: db.isFull ?? false }];
      if (sql.includes('AS "custKnown"')) return db.coupons ?? [coupon()];
      if (sql.includes('AS "givenOn"')) return db.held ?? [];
      if (sql.includes('AS "validFrom"')) return [{ lcpCode: 'NEW1' }];
      if (sql.includes('AS next_no'))
        return [db.freeNumbers?.shift() ?? { free: 0, next_no: 1601 }];
      if (sql.includes('AS has')) return db.custHas ? [{ lcb_id: 'c1', has: db.custHas }] : [];
      if (sql.includes('AS needed')) return [{ needed: true }];
      if (sql.includes('AS used_bill')) return db.usedAt ?? [];
      if (sql.includes('pg_advisory_xact_lock')) return [{ locked: 1 }];
      return [{ d: TODAY, today: TODAY, day: TODAY }];
    };
    return Promise.resolve(answer());
  };
  const client = { $queryRaw: jest.fn(query), $executeRaw: jest.fn(query) };
  const makeNumbers = jest.fn().mockResolvedValue({});
  const logEntityChange = jest.fn().mockResolvedValue(undefined);
  const ctx = new RequestContextService();
  const service = new CouponGiveService(
    client as unknown as PrismaService,
    { makeNumbers } as unknown as CouponService,
    { logEntityChange } as unknown as AuditLogService,
    ctx,
    { get: () => offline } as unknown as ConfigService,
  );
  const as = <T>(call: () => Promise<T>, companyId = COMPANY): Promise<T> =>
    ctx.run(
      {
        ipAddress: null,
        userId: USER,
        userType: null,
        companyId,
        branchId: OTHER_BRANCH,
        deviceId: null,
      },
      call,
    );
  const tx = client as unknown as Prisma.TransactionClient;
  const ran = (words: string) => run.filter((s) => s.sql.includes(words));
  return { service, tx, as, run, ran, makeNumbers, logEntityChange, ctx };
}

const TAKE = 'SKIP LOCKED';
const CANCEL = "SET lcp_status        = 'CANCELLED'";
const codes = (notes: Array<{ code: string }>) => notes.map((n) => n.code);

jest.mock('../../txn-date/business-day', () => ({
  businessTodayFor: jest.fn(() => Promise.resolve('2027-01-12')),
}));

describe('CouponGiveService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => jest.restoreAllMocks());

  describe('settle', () => {
    it('gives 3 for 7,000 with the working days, the customer and the bill on each number', async () => {
      const t = setup();
      const result = await t.as(() => t.service.settle(t.tx, bill()));
      const [take] = t.ran(TAKE);

      expect(take.values).toEqual(
        expect.arrayContaining([
          3,
          'ravi',
          TODAY,
          '2027-01-13',
          '2027-01-31',
          'bill-1',
          '2026-2027',
          'D3/01042',
          USER,
        ]),
      );
      expect(result.notes).toEqual([]);
    });

    it('writes one history entry with the state before and after', async () => {
      const t = setup();
      await t.as(() => t.service.settle(t.tx, bill()));

      expect(t.logEntityChange).toHaveBeenCalledTimes(1);
      expect(t.logEntityChange).toHaveBeenCalledWith(
        expect.objectContaining({
          action: 'update',
          pk: 'c1',
          originalRecord: { NEW1: 'MADE', NEW2: 'MADE', NEW3: 'MADE' },
          modifiedRecord: { NEW1: 'ISSUED', NEW2: 'ISSUED', NEW3: 'ISSUED' },
        }),
        t.tx,
      );
    });

    it('a repeated post takes and cancels nothing', async () => {
      const t = setup({ held: [held(1), held(2), held(3)] });
      await t.as(() => t.service.settle(t.tx, bill()));

      expect(t.ran(TAKE)).toHaveLength(0);
      expect(t.ran(CANCEL)).toHaveLength(0);
      expect(t.logEntityChange).not.toHaveBeenCalled();
    });

    it('an amend to a smaller bill cancels the last given', async () => {
      const t = setup({ held: [held(1), held(2), held(3)] });
      await t.as(() => t.service.settle(t.tx, bill({ billAmt: dec(4500) })));

      expect(t.ran(CANCEL)[0].values).toContainEqual(['n3']);
      expect(t.ran(TAKE)).toHaveLength(0);
    });

    it('an amend to another customer cancels the unused and gives new ones', async () => {
      const t = setup({ held: [held(1), held(2, { status: 'REDEEMED' })] });
      await t.as(() => t.service.settle(t.tx, bill({ custId: 'mani' })));

      expect(t.ran(CANCEL)[0].values).toContainEqual(['n1']);
      expect(t.ran(TAKE)[0].values).toEqual(expect.arrayContaining([3, 'mani']));
    });

    it.each([
      ['stopped', { open: false }],
      ['outside its giving dates', { giveUpto: '2027-01-11' }],
      ['not for this customer', { custFits: false }],
      ['without a working day left', { validUpto: '2027-01-12' }],
    ])('a coupon %s gives nothing more but still loses a surplus', async (_why, over) => {
      const more = setup({ coupons: [coupon(over)], held: [held(1)] });
      await more.as(() => more.service.settle(more.tx, bill()));
      const less = setup({ coupons: [coupon(over)], held: [held(1), held(2)] });
      await less.as(() => less.service.settle(less.tx, bill({ billAmt: dec(2000) })));

      expect(more.ran(TAKE)).toHaveLength(0);
      expect(more.ran(CANCEL)).toHaveLength(0);
      expect(less.ran(CANCEL)[0].values).toContainEqual(['n2']);
    });

    it('names what an amend took back', async () => {
      const t = setup({ held: [held(1), held(2), held(3)] });
      const { notes } = await t.as(() => t.service.settle(t.tx, bill({ billAmt: dec(2000) })));

      expect(notes).toEqual([
        {
          code: 'SALES_COUPON_GIVEN_CANCELLED',
          message: 'The bill changed. Cancelled: PG3, PG2.',
          params: { codes: 'PG3, PG2', n: 2 },
        },
      ]);
    });

    it('a remark-only amend after the coupon was changed cancels nothing and tells nothing', async () => {
      const over = { every: dec(5000), maxPerBill: 1, maxPerCust: 1 };
      const t = setup({ coupons: [coupon(over)], held: [held(1), held(2), held(3)], custHas: 5 });
      const { notes } = await t.as(() => t.service.settle(t.tx, bill()));

      expect(t.ran(CANCEL)).toHaveLength(0);
      expect(t.ran(TAKE)).toHaveLength(0);
      expect(notes).toEqual([]);
    });

    describe('the date of the bill decides', () => {
      const window = { giveFrom: '2027-01-05', giveUpto: '2027-01-10' };
      const settle = async (over: Row, b: Partial<GivingBill>) => {
        const t = setup({ coupons: [coupon({ ...window, ...over })] });
        const { notes } = await t.as(() => t.service.settle(t.tx, bill(b)));
        return { take: t.ran(TAKE), notes };
      };

      it('a bill dated before the window gives nothing, though today is inside', async () => {
        const r = await settle({ giveUpto: null }, { billDate: '2027-01-04' });
        expect(r).toEqual({ take: [], notes: [] });
      });

      it('a bill dated inside gives after the window closed, working from the day it is given', async () => {
        const r = await settle({ validityDays: 5 }, { billDate: '2027-01-08' });
        expect(r.take[0].values).toEqual(
          expect.arrayContaining([TODAY, '2027-01-13', '2027-01-17']),
        );
        expect(r.notes).toEqual([]);
      });

      it('no working day left: none, and a note; nothing is said when it had ended by the bill date', async () => {
        const late = await settle({ validUpto: TODAY }, { billDate: '2027-01-08' });
        expect(late.take).toEqual([]);
        expect(late.notes).toEqual([
          expect.objectContaining({
            code: 'SALES_COUPON_GIVE_NO_DAYS',
            params: { coupon: 'PONGAL 2027' },
          }),
        ]);
        const ended = await settle({ validUpto: '2027-01-08' }, { billDate: '2027-01-08' });
        expect(ended).toEqual({ take: [], notes: [] });
      });
    });

    it('locks the customer before counting what he has', async () => {
      const t = setup({ coupons: [coupon({ maxPerCust: 4 })], custHas: 2 });
      await t.as(() => t.service.settle(t.tx, bill()));
      const at = (words: string) => t.run.findIndex((s) => s.sql.includes(words));

      expect(at('pg_advisory_xact_lock')).toBeGreaterThan(-1);
      expect(at('pg_advisory_xact_lock')).toBeLessThan(at('AS has'));
      expect(t.ran(TAKE)[0].values).toContain(2);
    });

    it('a walk-in bill gives none and says so once, only when it would have earned one', async () => {
      const walkIn = { isWalkIn: true };
      const t = setup({
        coupons: [coupon({ custKnown: false }), coupon({ lcbId: 'c2', custKnown: false })],
      });
      const small = setup({ coupons: [coupon({ custKnown: false })] });

      const earned = await t.as(() => t.service.settle(t.tx, bill(walkIn)));
      const none = await small.as(() =>
        small.service.settle(small.tx, bill({ ...walkIn, billAmt: dec(1999) })),
      );

      expect(codes(earned.notes)).toEqual(['SALES_COUPON_GIVE_CUST_NEEDED']);
      expect(none.notes).toEqual([]);
      expect(t.ran(TAKE)).toHaveLength(0);
    });

    it('gives what is there when the numbers run out', async () => {
      const t = setup({ free: 1 });
      const { notes } = await t.as(() => t.service.settle(t.tx, bill()));

      expect(notes).toEqual([
        {
          code: 'SALES_COUPON_GIVE_NO_NUMBERS',
          message: '2 coupon(s) could not be given. No numbers left.',
          params: { n: 2 },
        },
      ]);
    });

    it('an offline branch gives none and says why', async () => {
      const t = setup({}, true);
      const { notes } = await t.as(() => t.service.settle(t.tx, bill()));

      expect(codes(notes)).toEqual(['SALES_COUPON_GIVE_OFFLINE']);
      expect(t.ran(TAKE)).toHaveLength(0);
    });

    it('a failure is rolled back to the savepoint and the bill goes on', async () => {
      const t = setup({ failOn: TAKE });
      const result = await t.as(() => t.service.settle(t.tx, bill()));

      expect(t.run[0].sql).toBe('SAVEPOINT coupon_give');
      expect(t.run[t.run.length - 1].sql).toBe('ROLLBACK TO SAVEPOINT coupon_give');
      expect(codes(result.notes)).toEqual(['SALES_COUPON_GIVE_FAILED']);
    });
  });

  describe('cancel and return', () => {
    const given = [held(1), held(2, { status: 'REDEEMED' })];

    it('a cancelled bill takes the unused back and tells where the other was used', async () => {
      const t = setup({
        held: given,
        usedAt: [{ lcp_id: 'n2', used_bill: 'D1/00077' }],
      });
      const result = await t.as(() => t.service.cancel(t.tx, bill(), 'wrong bill'));

      expect(t.ran(CANCEL)[0].values).toEqual(
        expect.arrayContaining([['n1'], 'Bill cancelled: wrong bill', USER, TODAY]),
      );
      expect(result).toEqual({
        cancelled: 1,
        notes: [
          expect.objectContaining({
            code: 'SALES_COUPON_GIVEN_USED',
            params: { code: 'PG2', bill: 'D1/00077' },
          }),
        ],
      });
    });

    it('takes the unused back when all that can be returned is back, else nothing', async () => {
      const full = setup({ held: given, isFull: true });
      const part = setup({ held: given, isFull: false });

      expect(await full.as(() => full.service.returned(full.tx, bill()))).toBe(1);
      expect(await part.as(() => part.service.returned(part.tx, bill()))).toBe(0);
      expect(part.ran(CANCEL)).toHaveLength(0);
      const [look] = full.ran('AS is_full');
      expect(look.sql).toContain('WHERE NOT li.sbi_is_free AND im.item_allow_sales_return');
      expect(look.sql).toContain("g.sb_return_status = 'FULL', false)");
    });

    it('a bill that gave nothing is not asked how much is back', async () => {
      const t = setup({ isFull: true });
      expect(await t.as(() => t.service.returned(t.tx, bill()))).toBe(0);
      expect(t.ran('AS is_full')).toHaveLength(0);
    });
  });

  describe('dropFreed — a used coupon comes back', () => {
    const keys = bill();

    it('is cancelled when the bill that gave it is cancelled or fully returned', async () => {
      const { service, tx, as, run, ran, logEntityChange } = setup({ held: [held(1501)] });
      expect(await as(() => service.dropFreed(tx, keys, ['n1501', 'other']))).toBe(1);
      const look = ran('JOIN sales.sale_bill g')[0];
      expect(look.sql).toContain("g.sb_status = 'CANCELLED' OR (");
      expect(look.sql).toContain('WHERE NOT li.sbi_is_free AND im.item_allow_sales_return');
      expect(look.sql).toContain("n.lcp_status = 'ISSUED'");
      expect(look.sql).toContain("n.lcp_src_doc_type = 'SALE_BILL'");
      // The giving bill is only read: its header comes before the numbers in the lock order.
      expect(run.some((s) => s.sql.includes('FOR UPDATE'))).toBe(false);
      expect(ran(CANCEL)[0].values).toContainEqual(['n1501']);
      expect(logEntityChange).toHaveBeenCalledTimes(1);
    });

    it('stays free when nothing of that kind is found: by hand, quick, or a bill that stands', async () => {
      const { service, tx, as, ran } = setup({ held: [] });
      expect(await as(() => service.dropFreed(tx, keys, ['n1']))).toBe(0);
      expect(ran(CANCEL)).toHaveLength(0);
    });

    it('asks nothing when the bill used no coupon', async () => {
      const { service, tx, run } = setup();
      expect(await service.dropFreed(tx, keys, [])).toBe(0);
      expect(run).toHaveLength(0);
    });
  });

  describe('prepare — the one look of a bill', () => {
    const at = {
      companyId: COMPANY,
      branchId: BRANCH,
      billId: null,
      accYear: '2026-2027',
      billDate: null,
    };
    const may = async () => true;
    const look = (runs: boolean, gave: boolean) => {
      const s = setup();
      const topUp = jest.spyOn(s.service, 'topUp').mockResolvedValue();
      (s.tx.$queryRaw as jest.Mock).mockResolvedValue([{ runs, gave, billDate: '2027-01-02' }]);
      return { ...s, topUp };
    };

    it('a company without such a coupon: one query and nothing else', async () => {
      const { service, tx, topUp } = look(false, false);
      expect(await service.prepare(at, may)).toBe(false);
      expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(topUp).not.toHaveBeenCalled();
    });

    it('a coupon runs: its numbers are made', async () => {
      const { service, topUp } = look(true, false);
      expect(await service.prepare(at, may)).toBe(true);
      expect(topUp).toHaveBeenCalledWith({ ...at, billDate: '2027-01-02' });
    });

    it('the date the save sends goes before the stored one', async () => {
      const { service, topUp } = look(true, false);
      await service.prepare({ ...at, billDate: '2027-01-09T00:00:00.000Z' }, may);
      expect(topUp).toHaveBeenCalledWith({ ...at, billDate: '2027-01-09' });
    });

    it('makes no numbers for a user who may not save the bill, and asks that only when a coupon runs', async () => {
      const mayNot = jest.fn(async () => false);
      const { service, topUp } = look(true, false);
      expect(await service.prepare(at, mayNot)).toBe(true);
      expect(topUp).not.toHaveBeenCalled();
      mayNot.mockClear();
      await look(false, false).service.prepare(at, mayNot);
      expect(mayNot).not.toHaveBeenCalled();
    });

    it('stopped since, but this bill gave some: the amend still settles, none are made', async () => {
      const { service, topUp } = look(false, true);
      expect(await service.prepare({ ...at, billId: 'bill-1' }, may)).toBe(true);
      expect(topUp).not.toHaveBeenCalled();
    });
  });

  describe('topUp', () => {
    const at = { companyId: COMPANY, branchId: BRANCH, billDate: null };
    const numbersExist = () =>
      new ConflictException({ errors: [{ code: 'COUPON_NUMBERS_EXIST' }] });

    it('makes the next 100 in the branch of the bill', async () => {
      const t = setup({ freeNumbers: [{ free: 19, next_no: 1501 }] });
      let branch: string | null = null;
      t.makeNumbers.mockImplementation(() => {
        branch = t.ctx.getWorkBranchId();
        return Promise.resolve({});
      });
      await t.as(() => t.service.topUp(at));

      expect(t.makeNumbers).toHaveBeenCalledWith({ lcb_id: 'c1', from_no: 1501, to_no: 1600 });
      expect(branch).toBe(BRANCH);
    });

    it('makes none while 20 are free', async () => {
      const t = setup({ freeNumbers: [{ free: 20, next_no: 1501 }] });
      await t.as(() => t.service.topUp(at));

      expect(t.makeNumbers).not.toHaveBeenCalled();
    });

    it('two counters at once: the second sees the numbers of the first and makes none', async () => {
      const t = setup({
        freeNumbers: [
          { free: 5, next_no: 1501 },
          { free: 105, next_no: 1601 },
        ],
      });
      t.makeNumbers.mockRejectedValueOnce(numbersExist());
      await t.as(() => t.service.topUp(at));

      expect(t.makeNumbers).toHaveBeenCalledTimes(1);
    });

    it('one coupon that fails does not stop the ones after it', async () => {
      const t = setup({
        coupons: [coupon(), coupon({ lcbId: 'c2' })],
        freeNumbers: [
          { free: 0, next_no: 1501 },
          { free: 0, next_no: 2001 },
        ],
      });
      t.makeNumbers.mockRejectedValueOnce(new Error('no number left'));
      await t.as(() => t.service.topUp(at));

      expect(t.makeNumbers).toHaveBeenCalledTimes(2);
      expect(t.makeNumbers).toHaveBeenLastCalledWith({ lcb_id: 'c2', from_no: 2001, to_no: 2100 });
    });

    it('never throws', async () => {
      const t = setup();
      t.makeNumbers.mockRejectedValue(new Error('no connection'));

      await expect(t.as(() => t.service.topUp(at))).resolves.toBeUndefined();
    });

    it('does nothing at an offline branch', async () => {
      const t = setup({}, true);
      await t.as(() => t.service.topUp(at));

      expect(t.run).toHaveLength(0);
    });

    it('a login of another company makes them in the company of the bill', async () => {
      const t = setup();
      let company: string | null = null;
      t.makeNumbers.mockImplementation(async () => (company = t.ctx.getCompanyId()));
      await t.as(() => t.service.topUp(at), 'other');

      expect(company).toBe(COMPANY);
    });

    it('goes by the date of the bill, and makes none when no working day is left', async () => {
      const closed = coupon({ giveUpto: '2027-01-11' });
      const made = async (over: Row, billDate: string | null) => {
        const t = setup({ coupons: [{ ...closed, ...over }] });
        await t.as(() => t.service.topUp({ ...at, billDate }));
        return t.makeNumbers.mock.calls.length;
      };
      expect(await made({}, null)).toBe(0);
      expect(await made({}, '2027-01-11')).toBe(1);
      expect(await made({ validUpto: TODAY }, '2027-01-11')).toBe(0);
    });
  });
});
