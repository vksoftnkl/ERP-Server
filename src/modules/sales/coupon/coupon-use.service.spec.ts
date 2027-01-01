import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { type PromoScheme, buildIndexes } from '../../reports/price-list/price-list.schemes';
import { CouponClient, CouponUseReader, CouponUseRow } from './coupon-use.reader';
import type { CouponKind, CouponNumber } from './coupon-use.rule';
import {
  CouponBillInput,
  CouponLineInput,
  CouponTxnRow,
  CouponTxnWriter,
  CouponUseService,
  CouponUseStamp,
} from './coupon-use.service';

const d = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const TX = {} as CouponClient;

const kind = (over: Partial<CouponKind> = {}): CouponKind => ({
  lcbId: 'lcb-1',
  name: 'PONGAL 2027',
  isActive: true,
  validFrom: null,
  validUpto: '2027-01-31',
  measureOn: 'BILL',
  withGst: true,
  maxPercOfBill: d(0),
  maxPerBill: 1,
  maxPerCust: 0,
  maxPerCustDay: 0,
  maxUses: 0,
  budget: d(0),
  paidBy: 'ANY',
  belowCost: 'WARN',
  isTransferable: true,
  allowTypedDisc: false,
  freeItems: new Map(),
  scheme: buildIndexes({
    id: 'prm-1',
    benefit: 'DISC_AMT',
    applyOn: 'BILL_AMOUNT',
    status: 'APPROVED',
    stackMode: 'EXCLUSIVE',
    branchId: '',
    billType: 'ALL',
    minBillAmount: d(0),
    minQty: d(0),
    maxBenefitPerBill: d(0),
    priceLevelId: 0,
    validWeekdays: '',
    isActive: true,
    branches: [],
    parties: [],
    items: [],
    slabs: [
      {
        id: 's1',
        benefit: 'DISC_AMT',
        exceeds: d(0),
        upto: null,
        discAmt: d(100),
        maxBenefitAmt: d(0),
      },
    ],
  } as unknown as PromoScheme),
  ...over,
});
const number = (over: Partial<CouponNumber> = {}): CouponNumber => ({
  lcpId: 'lcp-1',
  code: 'PG1002-7K4X',
  status: 'ISSUED',
  custId: null,
  custName: null,
  givenOn: null,
  validFrom: null,
  validUpto: null,
  kind: kind(),
  usedOn: null,
  givenHere: false,
  uses: { total: 0, amount: d(0), byCust: 0, byCustToday: 0 },
  own: null,
  ...over,
});
const useRow = (over: Partial<CouponUseRow> = {}): CouponUseRow => ({
  lctId: 'lct-1',
  accYear: '2026-2027',
  day: '2027-03-30',
  lcpId: 'lcp-1',
  lcbId: 'lcb-1',
  lcpCode: 'PG1002-7K4X',
  lcbName: 'PONGAL 2027',
  paidBy: 'ANY',
  custId: 'ravi',
  amount: d(100),
  percent: d(0),
  billAmt: d(2260),
  ...over,
});
const line = (over: Partial<CouponLineInput> = {}): CouponLineInput => ({
  lineNo: 1,
  itemId: 'soap',
  itemUnitId: 'pcs',
  priceLevel: 1,
  isFree: false,
  schemeId: null,
  netQty: 1,
  stockQty: 1,
  toBaseFactor: null,
  netGross: 2000,
  couponAmt: 0,
  typedDisc: 0,
  schDisc: 0,
  billSchAmt: 0,
  chargeBefore: 0,
  chargeAfter: 0,
  gstPerc: 18,
  cessPerc: 0,
  cessPerUnit: 0,
  localGst: null,
  cost: null,
  ...over,
});
const input = (over: Partial<CouponBillInput> = {}): CouponBillInput => ({
  companyId: 'comp',
  branchId: 'main',
  accYear: '2026-2027',
  billId: 'bill-1',
  custId: 'ravi',
  isWalkIn: false,
  billType: 'CASH',
  priceLevel: 1,
  day: '2027-01-12',
  roundOffStep: 1,
  extra: 0,
  extraOdd: 0,
  paid: null,
  roundOff: 0,
  billAmt: 2360,
  lines: [line()],
  coupons: [{ lcpCode: 'pg1002-7k4x' }],
  ...over,
});
/** The bill as the screen sends it once the coupon is on: the coupon is out of the value and in the bill offer. */
const withCoupon = (over: Partial<CouponBillInput> = {}) =>
  input({
    billAmt: 2260,
    lines: [line({ netGross: 1915.25, couponAmt: 84.75, billSchAmt: 84.75 })],
    coupons: [{ lcpCode: 'PG1002-7K4X', amount: 100 }],
    ...over,
  });
const stamp: CouponUseStamp = {
  day: '2027-04-02',
  billRefno: 'D3/01042',
  custId: 'ravi',
  billAmt: 2260,
  userId: 'u',
  sessionId: 's',
  deviceId: 'dev',
  actor: 'u',
};

function setup(
  o: {
    n?: CouponNumber | null;
    uses?: CouponUseRow[];
    offline?: boolean;
    unitFactor?: number;
  } = {},
) {
  const calls: string[] = [];
  const written: CouponTxnRow[] = [];
  const n = o.n === undefined ? number() : o.n;
  const reader = {
    clock: async () => '10:00:00',
    items: async () => new Map(),
    unitFactors: async () => new Map(o.unitFactor ? [['pcs', d(o.unitFactor)]] : []),
    customer: async () => ({ id: 'ravi', name: 'RAVI', groupId: '', areaId: '', cityId: '' }),
    find: async (_c: unknown, _co: string, typed: string[]) => {
      calls.push('find');
      return typed.map((t) => ({ typed: t, lcpId: n?.lcpId ?? null, many: false }));
    },
    lock: async (_c: unknown, _co: string, used: string[], given: string[]) => {
      calls.push(`lock ${used.join()}|${given.join()}`);
    },
    numbers: async () => {
      calls.push('numbers');
      return new Map(n ? [[n.lcpId, n]] : []);
    },
    usesOf: async () => o.uses ?? [],
    lastRowNos: async () => new Map([['lcp-1', 2]]),
    customerCoupons: async () => [
      { lcpId: 'x', lcpCode: 'PG9-AAAA', lcbId: 'lcb-1', validUpto: '2027-01-31' },
    ],
    kinds: async () => ({ kinds: new Map([['lcb-1', kind()]]), years: [] }),
  } as unknown as CouponUseReader;
  const writer: CouponTxnWriter = {
    writeCouponTxnRows: async (_tx, rows) => {
      calls.push('write');
      written.push(...rows);
      return rows.length;
    },
  };
  const config = { get: () => o.offline ?? false } as unknown as ConfigService;
  return { service: new CouponUseService(reader, writer, config), calls, written };
}

describe('preview', () => {
  it('answers the keys of plan 2.1 and locks nothing', async () => {
    const { service, calls } = setup();
    const answer = await service.preview(TX, input());
    expect(answer).toEqual({
      coupons: [
        {
          lcpId: 'lcp-1',
          lcpCode: 'PG1002-7K4X',
          lcbId: 'lcb-1',
          lcbName: 'PONGAL 2027',
          ok: true,
          amount: 100,
          amountText: '₹100 off',
          validUpto: '2027-01-31',
          conditions: [],
          custName: null,
          givenOn: null,
          reason: null,
          warning: null,
        },
      ],
      lines: [{ lineNo: 1, couponAmt: 84.75 }],
      freeLines: [],
      totals: { couponDisc: 84.75, couponWithGst: 100, roundOff: 0, billAmt: 2260 },
      customerCoupons: [
        {
          lcpCode: 'PG9-AAAA',
          lcbName: 'PONGAL 2027',
          validUpto: '2027-01-31',
          gives: '₹100 off',
        },
      ],
    });
    expect(calls.join()).not.toMatch(/lock|write/);
  });

  it('gives the same answer when the coupon is already in the lines', async () => {
    const first = await setup().service.preview(TX, input());
    expect(await setup().service.preview(TX, withCoupon())).toEqual(first);
  });

  it('judges a number typed twice once', async () => {
    const twice = [{ lcpCode: 'PG1002-7K4X' }, { lcpCode: 'pg10027k4x' }];
    const answer = await setup().service.preview(TX, input({ coupons: twice }));
    expect(answer.coupons.map((c) => c.ok)).toEqual([true]);
  });

  it('a bad coupon answers its reason and leaves the bill as it was', async () => {
    const answer = await setup({ n: null }).service.preview(TX, withCoupon());
    expect(answer.coupons[0]).toMatchObject({
      ok: false,
      reason: { code: 'SALES_COUPON_NOT_FOUND' },
    });
    expect(answer.totals.billAmt).toBe(2360);
    expect(answer.lines).toEqual([{ lineNo: 1, couponAmt: 0 }]);
  });

  it('a walk-in bill has no customer', async () => {
    const { service } = setup({
      n: number({ kind: kind({ isTransferable: false }), custId: 'ravi' }),
    });
    const answer = await service.preview(TX, input({ isWalkIn: true }));
    expect(answer.coupons[0].reason?.code).toBe('SALES_COUPON_CUST_NEEDED');
    expect(answer.customerCoupons).toEqual([]);
  });

  it('offline: no coupon is looked up', async () => {
    const { service, calls } = setup({ offline: true });
    const answer = await service.preview(TX, withCoupon());
    expect(answer.coupons[0].reason?.code).toBe('SALES_COUPON_OFFLINE');
    expect(answer.totals.billAmt).toBe(2360);
    expect(calls).toEqual([]);
  });
});

describe('judge', () => {
  it('reads the coupon and takes no lock: the bill holds it since its start', async () => {
    const { service, calls } = setup();
    const r = await service.judge(TX, withCoupon());
    expect(calls).toEqual(['find', 'numbers']);
    expect(r.refusals).toEqual([]);
    expect(r.schemeIds).toEqual(['prm-1']);
    expect(r.uses).toEqual([
      { lcpId: 'lcp-1', lcbId: 'lcb-1', amount: d(100), percent: d(0), day: null },
    ]);
  });

  it('a number the bill already had keeps the day it was first used', async () => {
    const own = { amount: d(100), custId: 'ravi', day: '2027-01-02' };
    const r = await setup({ n: number({ own }) }).service.judge(TX, withCoupon());
    expect(r.uses.map((u) => u.day)).toEqual(['2027-01-02']);
  });

  it('free goods: as many base units leave the stock as the coupon gives', async () => {
    const free = kind();
    const n = number({
      kind: {
        ...free,
        scheme: {
          ...free.scheme,
          benefit: 'FREE_ITEM',
          slabs: [{ ...free.scheme.slabs[0], benefit: 'FREE_ITEM', freeQty: d(2) }],
        },
        freeItems: new Map([['s1', { itemId: 'tea', unitId: 'pcs', taxPerc: d(5), worth: d(50) }]]),
      },
    });
    const codes = async (stockQty: number, toBaseFactor: number | null) => {
      const gift = { itemId: 'tea', isFree: true, schemeId: 'prm-1', netGross: 0, netQty: 2 };
      const lines = [line(), line({ ...gift, lineNo: 2, stockQty, toBaseFactor })];
      const bill = input({ lines, coupons: [{ lcpCode: 'PG1002-7K4X', amount: 50 }] });
      const r = await setup({ n, unitFactor: 12 }).service.judge(TX, bill);
      return r.refusals.map((x) => x.code);
    };
    expect(await codes(2, 12)).toEqual([]);
    expect(await codes(2, null)).toEqual([]);
    expect(await codes(50, 12)).toEqual(['SALES_COUPON_CHANGED']);
    expect(await codes(2, 600)).toEqual(['SALES_COUPON_CHANGED']);
  });

  it('refuses figures that are not the ones worked out now', async () => {
    const r = await setup().service.judge(TX, withCoupon({ billAmt: 2250 }));
    expect(r.refusals.map((x) => x.code)).toEqual(['SALES_COUPON_CHANGED']);
    expect(r.uses).toEqual([]);
  });

  it('says why the coupon does not work, not that the bill changed', async () => {
    const n = number({ status: 'REDEEMED', usedOn: { day: '2027-01-12', bill: 'D3/1' } });
    const r = await setup({ n }).service.judge(TX, withCoupon());
    expect(r.refusals.map((x) => x.code)).toEqual(['SALES_COUPON_USED']);
  });

  it('offline: refused with a coupon, silent without', async () => {
    const { service } = setup({ offline: true });
    expect((await service.judge(TX, withCoupon())).refusals[0].code).toBe('SALES_COUPON_OFFLINE');
    expect((await service.judge(TX, input({ coupons: [] }))).refusals).toEqual([]);
  });
});

describe('lock', () => {
  const bill = { companyId: 'comp', branchId: 'main', accYear: '2026-2027', billId: 'bill-1' };

  it('takes the numbers asked for, the old ones and the given ones in one call', async () => {
    const { service, calls } = setup({ uses: [useRow({ lcpId: 'old' })] });
    expect(await service.lock(TX, bill, ['PG1002-7K4X'], '2027-01-12', ['given-1'])).toBe(true);
    expect(calls).toEqual(['find', 'lock lcp-1,old|given-1']);
  });

  it('is false for a bill without coupons', async () => {
    expect(await setup({ n: null }).service.lock(TX, bill, [], '2027-01-12')).toBe(false);
  });
});

describe('paymentReason', () => {
  const bill = { companyId: 'comp', branchId: 'main', accYear: '2026-2027', billId: 'bill-1' };

  it('asks how the bill is paid only when a coupon minds', async () => {
    const paid = jest.fn(async () => ({ tenderTypes: [2], other: false }));
    const any = setup({ uses: [useRow()] }).service;
    expect(await any.paymentReason(TX, bill, '2027-01-12', paid)).toBeNull();
    expect(paid).not.toHaveBeenCalled();
    const cash = setup({ uses: [useRow({ paidBy: 'CASH' })] }).service;
    expect((await cash.paymentReason(TX, bill, '2027-01-12', paid))?.code).toBe(
      'SALES_COUPON_PAID_BY',
    );
  });
});

describe('record and reverse', () => {
  const bill = { companyId: 'comp', branchId: 'main', accYear: '2026-2027', billId: 'bill-1' };

  it('writes one use per coupon, in the year of the business day', async () => {
    const { service, written } = setup();
    await service.record(
      TX,
      bill,
      [{ lcpId: 'lcp-1', lcbId: 'lcb-1', amount: d(100), percent: d(0), day: null }],
      stamp,
    );
    expect(written).toEqual([
      {
        compId: 'comp',
        branchId: 'main',
        accYear: '2027-2028',
        txnType: 'DISCOUNT',
        txnDate: '2027-04-02',
        srcModule: 'SALES',
        srcDocType: 'SALE_BILL',
        srcDocId: 'bill-1',
        srcAccYear: '2026-2027',
        srcDocRefno: 'D3/01042',
        userId: 'u',
        sessionId: 's',
        deviceId: 'dev',
        createdBy: 'u',
        lcpId: 'lcp-1',
        lcbId: 'lcb-1',
        custId: 'ravi',
        rowNo: 3,
        amount: d(100),
        billAmount: d(2260),
        percentApplied: d(0),
        reversalOfId: null,
        reversalOfAccYear: null,
        reversalReason: null,
      },
    ]);
  });

  it('keeps the day of a use from before an amend, in its own year', async () => {
    const { service, written } = setup();
    const use = { lcpId: 'lcp-1', lcbId: 'lcb-1', amount: d(100), percent: d(0) };
    await service.record(TX, bill, [{ ...use, day: '2027-03-30' }], stamp);
    expect(written[0]).toMatchObject({ txnDate: '2027-03-30', accYear: '2026-2027' });
  });

  it('takes a use back with a linked minus row', async () => {
    const { service, written, calls } = setup({ uses: [useRow()] });
    expect(await service.reverse(TX, bill, stamp, 'Bill cancelled')).toEqual(['lcp-1']);
    expect(calls).toEqual(['write']);
    expect(written[0]).toMatchObject({
      reversalOfId: 'lct-1',
      reversalOfAccYear: '2026-2027',
      accYear: '2027-2028',
      rowNo: 3,
      reversalReason: 'Bill cancelled',
    });
    expect(written[0].amount.toNumber()).toBe(-100);
  });

  it('writes nothing for a bill without coupons', async () => {
    const { service, written } = setup();
    expect(await service.reverse(TX, bill, stamp, 'x')).toEqual([]);
    expect(await service.record(TX, bill, [], stamp)).toBe(0);
    expect(written).toEqual([]);
  });

  it('ofBill lists the coupons of the bill', async () => {
    const { service } = setup({ uses: [useRow()] });
    expect(await service.ofBill(TX, bill, '2027-04-02')).toEqual([
      { lcpId: 'lcp-1', lcpCode: 'PG1002-7K4X', lcbName: 'PONGAL 2027', amount: 100 },
    ]);
  });
});
