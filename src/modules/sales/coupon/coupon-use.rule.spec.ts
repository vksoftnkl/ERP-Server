import { Prisma } from '@prisma/client';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type ErrorWordingRow,
  setErrorWording,
  wordingFor,
} from 'src/common/error-wording/error-wording';
import {
  type PromoScheme,
  type PromoSlab,
  buildIndexes,
} from '../../reports/price-list/price-list.schemes';
import {
  COUPON_REASONS,
  type AskedCoupon,
  type CouponBill,
  type CouponKind,
  type CouponLine,
  type CouponNumber,
  type CouponReason,
  codeCandidates,
  conditionLines,
  figuresChanged,
  judgeCoupons,
  paidByReason,
  roundToStep,
  shareOut,
} from './coupon-use.rule';

const d = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const DAY = '2027-01-12'; // a Tuesday

const slab = (over: Partial<PromoSlab> = {}): PromoSlab => ({
  id: 'slab-1',
  benefit: 'DISC_AMT',
  exceeds: d(0),
  upto: null,
  each: d(1),
  isRepeat: false,
  maxRepeats: 0,
  freeItemId: null,
  freeItemName: null,
  freeUnitName: null,
  freeQty: d(0),
  discPerc: d(0),
  discQty: d(0),
  discAmt: d(100),
  fixedPrice: null,
  maxBenefitAmt: d(0),
  ...over,
});
const scheme = (over: Partial<PromoScheme> = {}): PromoScheme =>
  buildIndexes({
    id: 'prm-1',
    code: 'CPN-PONGAL',
    name: 'PONGAL',
    compId: 'comp',
    branchId: '',
    status: 'APPROVED',
    applyOn: 'BILL_AMOUNT',
    benefit: 'DISC_AMT',
    priority: 1,
    stackMode: 'EXCLUSIVE',
    autoApply: false,
    calcOnAmountType: 'NET_AMOUNT',
    includeTax: true,
    billType: 'ALL',
    minBillAmount: d(0),
    minQty: d(0),
    branchScope: 'ALL',
    custScope: 'ALL',
    itemScope: 'ALL',
    priceLevelId: 0,
    maxBenefitPerBill: d(0),
    couponBatchId: 'lcb-1',
    startDate: '2027-01-01',
    endDate: '2027-01-31',
    validFrom: null,
    validTo: null,
    validWeekdays: '',
    isActive: true,
    branches: [],
    parties: [],
    items: [],
    slabs: [slab()],
    itemIndex: new Map(),
    partyIndex: new Map(),
    branchIndex: new Map(),
    ...over,
  });
const kind = (over: Partial<CouponKind> = {}): CouponKind => ({
  lcbId: 'lcb-1',
  name: 'PONGAL 2027',
  isActive: true,
  validFrom: '2027-01-01',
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
  belowCost: 'REFUSE',
  isTransferable: true,
  allowTypedDisc: false,
  scheme: scheme(),
  freeItems: new Map(),
  ...over,
});
const number = (over: Partial<CouponNumber> = {}): CouponNumber => ({
  lcpId: 'lcp-1',
  code: 'PG1002-7K4X',
  status: 'ISSUED',
  custId: null,
  custName: null,
  givenOn: '2027-01-05',
  validFrom: '2027-01-02',
  validUpto: '2027-01-31',
  kind: kind(),
  usedOn: null,
  givenHere: false,
  uses: { total: 0, amount: d(0), byCust: 0, byCustToday: 0 },
  own: null,
  ...over,
});
/** A coupon whose settings differ from the usual one. */
const withKind = (k: Partial<CouponKind>, n: Partial<CouponNumber> = {}): CouponNumber =>
  number({ kind: kind(k), ...n });
const withScheme = (s: Partial<PromoScheme>, k: Partial<CouponKind> = {}): CouponNumber =>
  withKind({ scheme: scheme(s), ...k });

const line = (
  value: Prisma.Decimal.Value,
  gst: number,
  over: Partial<CouponLine> = {},
): CouponLine => ({
  lineNo: 1,
  itemId: 'soap',
  unitId: 'pcs',
  itemName: 'SOAP',
  groupId: 'g1',
  categoryId: '',
  brandId: '',
  sectionId: '',
  priceLevel: 1,
  isFree: false,
  schemeId: null,
  netQty: d(1),
  value: d(value),
  chargeBefore: d(0),
  chargeAfter: d(0),
  gstPerc: d(gst),
  cessPerc: d(0),
  cessPerUnit: d(0),
  localGst: null,
  hasOffer: false,
  hasTypedDisc: false,
  cost: null,
  ...over,
  // As the bill: what leaves the stock is what is billed, unless a test says otherwise.
  stockQty: over.stockQty ?? over.netQty ?? d(1),
});
const RAVI = { id: 'ravi', name: 'RAVI', groupId: 'cg1', areaId: '', cityId: '' };
const bill = (lines: CouponLine[], over: Partial<CouponBill> = {}): CouponBill => ({
  branchId: 'main',
  cust: RAVI,
  billType: 'CASH',
  day: DAY,
  time: '10:00:00',
  roundOffStep: d(1),
  extra: d(0),
  extraOdd: d(0),
  paid: null,
  lines: lines.map((l, i) => ({ ...l, lineNo: i + 1 })),
  ...over,
});
const ask = (...numbers: CouponNumber[]): AskedCoupon[] =>
  numbers.map((n) => ({ typed: n.code, number: n }));
const reasonOf = (n: CouponNumber, b: CouponBill): CouponReason | null =>
  judgeCoupons(ask(n), b).coupons[0].reason;

const taxableOf = (b: CouponBill, r: ReturnType<typeof judgeCoupons>) =>
  b.lines.map((l) =>
    l.value
      .minus(r.lineAmt.get(l.lineNo) ?? 0)
      .plus(l.chargeBefore)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
  );
const gstOf = (b: CouponBill, r: ReturnType<typeof judgeCoupons>) =>
  taxableOf(b, r).map((t, i) =>
    t
      .times(b.lines[i].gstPerc)
      .div(100)
      .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
      .toFixed(2),
  );

describe('worked figures of plan 1.5', () => {
  const perc10 = scheme({
    benefit: 'DISC_PERC',
    slabs: [slab({ benefit: 'DISC_PERC', discPerc: d(10), maxBenefitAmt: d(200) })],
  });
  const fixed99 = scheme({
    benefit: 'FIXED_PRICE',
    applyOn: 'ITEM_AMOUNT',
    slabs: [slab({ benefit: 'FIXED_PRICE', fixedPrice: d(99) })],
  });
  const off200 = scheme({ slabs: [slab({ discAmt: d(200) })] });

  /**
   * GST is the Sales Bill's own way: worked out once on the taxable amount, then split. The plan's table rounded CGST
   * and SGST each, so its GST differs by a paisa in some rows; coupon parts, taxable and bill do not.
   */
  it.each([
    // [case, coupon, lines, before, parts, taxable, GST, round off, bill, less]
    ['A', kind(), [line(2000, 18)], 2360, ['84.75'], ['1915.25'], ['344.75'], '0.00', 2260, 100],
    [
      'B',
      kind(),
      [line(2000, 18, { netQty: d(2) })],
      2360,
      ['84.75'],
      ['1915.25'],
      ['344.75'],
      '0.00',
      2260,
      100,
    ],
    [
      'B2',
      kind(),
      [line('846.610169', 18)],
      999,
      ['84.75'],
      ['761.86'],
      ['137.13'],
      '0.01',
      899,
      100,
    ],
    [
      'C',
      kind(),
      [line(1000, 5), line(1000, 18)],
      2230,
      ['44.85', '44.84'],
      ['955.15', '955.16'],
      ['47.76', '171.93'],
      '0.00',
      2130,
      100,
    ],
    [
      'D',
      kind(),
      [line(2000, 18), line(450, 18, { hasOffer: true })],
      2891,
      ['84.75', '0.00'],
      ['1915.25', '450.00'],
      ['344.75', '81.00'],
      '0.00',
      2791,
      100,
    ],
    [
      'E',
      kind({ scheme: perc10 }),
      [line(2000, 18), line(1000, 5)],
      3410,
      ['117.30', '58.65'],
      ['1882.70', '941.35'],
      ['338.89', '47.07'],
      '-0.01',
      3210,
      200,
    ],
    [
      'F',
      kind({ scheme: fixed99, measureOn: 'ITEMS' }),
      [line(300, 18, { netQty: d(3) })],
      354,
      ['48.31'],
      ['251.69'],
      ['45.30'],
      '0.01',
      297,
      57,
    ],
    [
      'H',
      kind({ withGst: false }),
      [line(2000, 18)],
      2360,
      ['100.00'],
      ['1900.00'],
      ['342.00'],
      '0.00',
      2242,
      118,
    ],
    [
      'I',
      kind({ scheme: off200, maxPercOfBill: d(5) }),
      [line(2000, 18)],
      2360,
      ['100.00'],
      ['1900.00'],
      ['342.00'],
      '0.00',
      2242,
      118,
    ],
    [
      'J',
      kind(),
      [line(2000, 18, { chargeBefore: d(200) })],
      2596,
      ['84.75'],
      ['2115.25'],
      ['380.75'],
      '0.00',
      2496,
      100,
    ],
    [
      'K',
      kind(),
      [line('333.33', 5), line('333.33', 12), line('333.34', 18)],
      1117,
      ['29.85', '29.85', '29.85'],
      ['303.48', '303.48', '303.49'],
      ['15.17', '36.42', '54.63'],
      '0.33',
      1017,
      100,
    ],
  ] as Array<
    [string, CouponKind, CouponLine[], number, string[], string[], string[], string, number, number]
  >)('case %s', (_name, k, lines, before, parts, taxable, gst, roundOff, after, less) => {
    const b = bill(lines);
    const without = judgeCoupons([], b);
    const r = judgeCoupons(ask(number({ kind: k })), b);
    expect(r.coupons[0].reason).toBeNull();
    expect(without.totals.billAmt.toNumber()).toBe(before);
    expect(b.lines.map((l) => (r.lineAmt.get(l.lineNo) ?? d(0)).toFixed(2))).toEqual(parts);
    expect(taxableOf(b, r).map((t) => t.toFixed(2))).toEqual(taxable);
    expect(gstOf(b, r)).toEqual(gst);
    expect(r.totals.roundOff.toFixed(2)).toBe(roundOff);
    expect(r.totals.billAmt.toNumber()).toBe(after);
    expect(r.totals.couponWithGst.toNumber()).toBe(less);
    expect(r.totals.couponDisc.toFixed(2)).toBe(parts.reduce((a, p) => a.plus(p), d(0)).toFixed(2));
  });

  it('case G: a free item leaves the bill as it is', () => {
    const s = scheme({
      benefit: 'FREE_ITEM',
      slabs: [slab({ benefit: 'FREE_ITEM', discAmt: d(0), freeQty: d(1), freeItemId: 'tea' })],
    });
    const freeItems = new Map([
      ['slab-1', { itemId: 'tea', unitId: 'pcs', taxPerc: d(5), worth: d(50) }],
    ]);
    const r = judgeCoupons(ask(withKind({ scheme: s, freeItems })), bill([line(2000, 18)]));
    expect(r.coupons[0].reason).toBeNull();
    expect(r.coupons[0].amount.toNumber()).toBe(0);
    expect(r.coupons[0].free?.worth.toNumber()).toBe(50);
    expect(r.totals.billAmt.toNumber()).toBe(2360);
    expect(r.totals.couponWithGst.toNumber()).toBe(0);
  });
});

describe('the figures always add up', () => {
  // A fixed seed: a failing bill comes back on every run.
  let seed = 20261226;
  const random = (): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed / 2147483648;
  };
  const upTo = (n: number): number => Math.floor(random() * n);
  const RATES = [0, 0.25, 3, 5, 12, 18, 28, 40];
  const randomBill = (): CouponBill =>
    bill(
      Array.from({ length: 1 + upTo(12) }, () => {
        const rate = RATES[upTo(RATES.length)];
        const paise = 1 + upTo(300000);
        // Half the lines are priced with GST, so their value has more than two places.
        const value =
          upTo(2) === 0
            ? d(paise).div(100)
            : d(paise)
                .div(100 + rate)
                .toDecimalPlaces(6);
        return line(value, rate, { netQty: d(1 + upTo(5)), chargeBefore: d(upTo(500)).div(100) });
      }),
    );

  it('with GST the customer pays exactly the coupon less', () => {
    for (let i = 0; i < 2000; i += 1) {
      const b = randomBill();
      const before = judgeCoupons([], b).totals.billAmt;
      const most = b.lines.reduce(
        (a, l) => a.plus(l.value.times(l.gstPerc.div(100).plus(1))),
        d(0),
      );
      const off = 1 + upTo(400);
      if (most.lt(off)) continue;
      const s = scheme({ slabs: [slab({ discAmt: d(off) })] });
      const r = judgeCoupons(ask(withKind({ scheme: s })), b);
      expect(before.minus(r.totals.billAmt).toNumber()).toBe(off);
    }
  });

  it('the parts are whole paise, add up, and no line goes below 0', () => {
    for (let i = 0; i < 2000; i += 1) {
      const b = randomBill();
      const withGst = upTo(2) === 0;
      // Often more than the bill is worth.
      const s = scheme({ slabs: [slab({ discAmt: d(1 + upTo(200000)).div(100) })] });
      const r = judgeCoupons(ask(withKind({ scheme: s, withGst })), b);
      const { amount, reason } = r.coupons[0];
      expect(reason).toBeNull();
      const parts = b.lines.map((l) => r.lineAmt.get(l.lineNo) as Prisma.Decimal);
      expect(parts.every((p) => p.gte(0) && p.decimalPlaces() <= 2)).toBe(true);
      expect(taxableOf(b, r).every((t) => t.gte(0))).toBe(true);
      const total = parts.reduce((a, p) => a.plus(p), d(0));
      expect(total.equals(r.totals.couponDisc)).toBe(true);
      if (!withGst) {
        // A coupon of the whole bill can leave part of a paisa per line that no line can carry.
        const room = b.lines.reduce((a, l) => a.plus(l.value), d(0));
        const tight = room.minus(amount).lt(d(b.lines.length).div(100));
        if (!tight) expect(total.equals(amount)).toBe(true);
        expect(total.minus(amount).abs().lte(d(b.lines.length).div(100))).toBe(true);
      }
      expect(r.totals.billAmt.gte(0)).toBe(true);
    }
  });

  it('gives the left over paisa to the first line on a tie', () => {
    const third = d(100).div(3);
    expect(shareOut([third, third, third], [d(99), d(99), d(99)]).map((p) => p.toFixed(2))).toEqual(
      ['33.34', '33.33', '33.33'],
    );
  });

  it('rounds a half up to the bill step', () => {
    expect(roundToStep(d('99.50'), d(1)).toNumber()).toBe(100);
    expect(roundToStep(d('99.49'), d(1)).toNumber()).toBe(99);
    expect(roundToStep(d('99.49'), d(0)).toNumber()).toBe(99.49);
  });
});

describe('the reasons', () => {
  const b2360 = bill([line(2000, 18)]);
  const listOf = (over: Partial<PromoScheme['items'][number]> = {}) => ({
    itemScope: 'LIST',
    items: [
      {
        id: 'i1',
        kind: 'ITEM',
        scopeId: 'soap',
        unitId: '',
        isExclude: false,
        discPerc: d(0),
        discQty: d(0),
        discAmt: d(0),
        minQty: d(0),
        matchPriority: 1,
        scopeName: null,
        unitName: null,
        ...over,
      },
    ],
  });
  const above = (min: number, upto: number | null = null) =>
    scheme({ slabs: [slab({ exceeds: d(min), upto: upto === null ? null : d(upto) })] });
  const used = { total: 1, amount: d(100), byCust: 1, byCustToday: 1 };

  it('a good coupon has none', () => expect(reasonOf(number(), b2360)).toBeNull());

  it.each([
    ['NOT_GIVEN', number({ status: 'MADE' }), b2360, {}],
    [
      'USED',
      number({ status: 'REDEEMED', usedOn: { day: '2027-01-09', bill: 'D3/01042' } }),
      b2360,
      { params: { date: '09/01/2027', bill: 'D3/01042' } },
    ],
    ['BLOCKED', number({ status: 'BLOCKED' }), b2360, { status: undefined }],
    ['BLOCKED', number({ status: 'CANCELLED' }), b2360, { status: 'CANCELLED' }],
    ['NOT_STARTED', number({ validFrom: '2027-01-13' }), b2360, { params: { date: '13/01/2027' } }],
    ['ENDED', number({ validUpto: '2027-01-11' }), b2360, { params: { date: '11/01/2027' } }],
    ['ENDED', withScheme({ endDate: '2027-01-10' }), b2360, { params: { date: '10/01/2027' } }],
    ['ENDED', number({ status: 'EXPIRED' }), b2360, {}],
    ['STOPPED', withScheme({ status: 'SUSPENDED' }), b2360, { params: { coupon: 'PONGAL 2027' } }],
    ['STOPPED', withKind({ isActive: false }), b2360, {}],
    [
      'MIN_BILL',
      withKind({ scheme: above(2500) }),
      b2360,
      { params: { more: '140', min: '2,500' } },
    ],
    ['MAX_BILL', withKind({ scheme: above(0, 2000) }), b2360, { params: { max: '2,000' } }],
    ['BRANCH', withScheme({ branchId: 'other' }), b2360, {}],
    ['BRANCH', withScheme({ branchScope: 'LIST' }), b2360, {}],
    [
      'CUSTOMER',
      withKind({ isTransferable: false }, { custId: 'mani', custName: 'MANI' }),
      b2360,
      { rule: 'GIVEN', params: { name: 'MANI' } },
    ],
    ['CUSTOMER', withScheme({ custScope: 'LIST' }), b2360, { rule: undefined }],
    ['CUST_NEEDED', withKind({ maxPerCust: 1 }), bill([line(2000, 18)], { cust: null }), {}],
    ['CUST_NEEDED', withKind({ maxPerCustDay: 1 }), bill([line(2000, 18)], { cust: null }), {}],
    ['ITEMS', withScheme(listOf({ scopeId: 'tea' })), b2360, { rule: undefined }],
    ['ITEMS', withScheme(listOf({ minQty: d(3) })), b2360, { rule: 'QTY', params: { qty: '2' } }],
    ['ITEMS', withScheme({ minQty: d(5) }), b2360, { rule: 'QTY', params: { qty: '4' } }],
    ['ITEMS', withScheme({ priceLevelId: 2 }), b2360, { rule: undefined }],
    ['HAS_OFFER', number(), bill([line(2000, 18, { hasOffer: true })]), {}],
    ['TYPED_DISC', number(), bill([line(2000, 18, { hasTypedDisc: true })]), {}],
    [
      'BILL_TYPE',
      withScheme({ billType: 'CREDIT' }),
      b2360,
      { params: { type: 'credit', billType: 'cash' } },
    ],
    [
      'PAID_BY',
      withKind({ paidBy: 'CASH' }),
      bill([line(2000, 18)], { paid: { tenderTypes: [1, 3], other: false } }),
      { params: { paidBy: 'cash' } },
    ],
    [
      'PAID_BY',
      withKind({ paidBy: 'UPI' }),
      bill([line(2000, 18)], { paid: { tenderTypes: [3], other: true } }),
      { params: { paidBy: 'UPI' } },
    ],
    [
      'DAY_TIME',
      withScheme({ validWeekdays: 'SAT,SUN' }),
      b2360,
      { params: { days: 'Sat, Sun', from: '12:00 AM', to: '11:59 PM' } },
    ],
    [
      'DAY_TIME',
      withScheme({ validFrom: '16:00:00', validTo: '20:00:00' }),
      b2360,
      { params: { days: 'all days', from: '4:00 PM', to: '8:00 PM' } },
    ],
    [
      'CUST_LIMIT',
      withKind({ maxPerCust: 1 }, { uses: used }),
      b2360,
      { rule: undefined, params: { name: 'RAVI', n: 1 } },
    ],
    [
      'CUST_LIMIT',
      withKind({ maxPerCustDay: 1 }, { uses: used }),
      b2360,
      { rule: 'DAY', params: { name: 'RAVI', n: 1 } },
    ],
    ['TOTAL_LIMIT', withKind({ maxUses: 1 }, { uses: used }), b2360, { params: { n: 1 } }],
    ['BUDGET', withKind({ budget: d(199) }, { uses: used }), b2360, {}],
    [
      'BELOW_COST',
      number(),
      bill([line(2000, 18, { cost: d(1950) })]),
      { params: { item: 'SOAP' } },
    ],
  ] as Array<[string, CouponNumber, CouponBill, Partial<CouponReason>]>)(
    '%s (row %#)',
    (code, n, b, more) => {
      const r = judgeCoupons(ask(n), b);
      const reason = r.coupons[0].reason;
      expect(reason?.code).toBe(`SALES_COUPON_${code}`);
      for (const [key, value] of Object.entries(more)) {
        expect(reason?.[key as keyof CouponReason]).toEqual(value);
      }
      expect(r.totals.couponDisc.toNumber()).toBe(0);
    },
  );

  it('NOT_FOUND, and the same code when two coupons fit', () => {
    const [none, many] = judgeCoupons(
      [
        { typed: 'PG1', number: null },
        { typed: 'PG2', number: null, many: true },
      ],
      b2360,
    ).coupons;
    expect(none.reason).toMatchObject({ code: 'SALES_COUPON_NOT_FOUND', params: { code: 'PG1' } });
    expect(many.reason).toMatchObject({ code: 'SALES_COUPON_NOT_FOUND', params: { code: 'PG2' } });
    expect(many.reason?.rule).toBe('MANY');
  });

  it('PER_BILL counts the ones already on this bill, and so do the total and the budget', () => {
    const two = (k: Partial<CouponKind>) =>
      judgeCoupons(ask(withKind(k), withKind(k, { lcpId: 'lcp-2' })), b2360).coupons.map(
        (v) => v.reason?.code ?? 'ok',
      );
    expect(two({})).toEqual(['ok', 'SALES_COUPON_PER_BILL']);
    expect(two({ maxPerBill: 2 })).toEqual(['ok', 'ok']);
    expect(two({ maxPerBill: 2, maxUses: 1 })).toEqual(['ok', 'SALES_COUPON_TOTAL_LIMIT']);
    expect(two({ maxPerBill: 2, budget: d(150) })).toEqual(['ok', 'SALES_COUPON_BUDGET']);
    expect(two({ maxPerBill: 2, maxPerCust: 1 })).toEqual(['ok', 'SALES_COUPON_CUST_LIMIT']);
  });

  it('two different coupons join only when both allow other offers', () => {
    const other = (stackMode: string) =>
      number({ lcpId: 'lcp-2', kind: kind({ lcbId: 'lcb-2', scheme: scheme({ stackMode }) }) });
    const joins = withScheme({ stackMode: 'STACKABLE' });
    const codes = (...n: CouponNumber[]) =>
      judgeCoupons(ask(...n), b2360).coupons.map((v) => v.reason?.code ?? 'ok');
    expect(codes(joins, other('STACKABLE'))).toEqual(['ok', 'ok']);
    expect(codes(joins, other('EXCLUSIVE'))).toEqual(['ok', 'SALES_COUPON_HAS_OFFER']);
    expect(codes(number(), other('STACKABLE'))).toEqual(['ok', 'SALES_COUPON_HAS_OFFER']);
  });

  it('shows the first reason of the table when several fail', () => {
    const everything = (over: Partial<CouponNumber> = {}, k: Partial<CouponKind> = {}) =>
      number({
        status: 'BLOCKED',
        validFrom: '2027-01-20',
        ...over,
        kind: kind({
          isActive: false,
          isTransferable: false,
          paidBy: 'CARD',
          budget: d(1),
          scheme: scheme({
            branchId: 'other',
            billType: 'CREDIT',
            validWeekdays: 'SUN',
            slabs: [slab({ exceeds: d(5000) })],
          }),
          ...k,
        }),
        custId: 'mani',
        custName: 'MANI',
      });
    const b = bill([line(2000, 18, { cost: d(5000) })], {
      paid: { tenderTypes: [1], other: false },
    });
    const base = { status: 'ISSUED', validFrom: null };
    const s = (over: Partial<PromoScheme>) => ({
      isActive: true,
      scheme: scheme({ branchId: 'other', billType: 'CREDIT', validWeekdays: 'SUN', ...over }),
    });
    const cases: Array<[string, CouponNumber]> = [
      ['USED', everything({ usedOn: { day: DAY, bill: '1' } })],
      ['BLOCKED', everything()],
      ['NOT_STARTED', everything({ status: 'ISSUED' })],
      ['STOPPED', everything(base)],
      ['MIN_BILL', everything(base, s({ slabs: [slab({ exceeds: d(5000) })] }))],
      ['BRANCH', everything(base, s({}))],
      ['CUSTOMER', everything(base, s({ branchId: '' }))],
      ['BILL_TYPE', everything(base, { ...s({ branchId: '' }), isTransferable: true })],
      [
        'PAID_BY',
        everything(base, { ...s({ branchId: '', billType: 'ALL' }), isTransferable: true }),
      ],
      [
        'DAY_TIME',
        everything(base, {
          ...s({ branchId: '', billType: 'ALL' }),
          isTransferable: true,
          paidBy: 'ANY',
        }),
      ],
      [
        'BUDGET',
        everything(base, {
          ...s({ branchId: '', billType: 'ALL', validWeekdays: '' }),
          isTransferable: true,
          paidBy: 'ANY',
        }),
      ],
      [
        'BELOW_COST',
        everything(base, {
          ...s({ branchId: '', billType: 'ALL', validWeekdays: '' }),
          isTransferable: true,
          paidBy: 'ANY',
          budget: d(0),
        }),
      ],
    ];
    expect(cases.map(([, n]) => reasonOf(n, b)?.code)).toEqual(
      cases.map(([code]) => `SALES_COUPON_${code}`),
    );
  });

  it('above 1,500 passes at 1,500.00', () => {
    const n = withKind({ scheme: above(1500) });
    expect(reasonOf(n, bill([line('1271.186441', 18)]))).toBeNull();
    expect(reasonOf(n, bill([line(1270, 18)]))?.code).toBe('SALES_COUPON_MIN_BILL');
  });

  it('measured on chosen items: only they count for the minimum', () => {
    const n = withKind({
      measureOn: 'ITEMS',
      scheme: scheme({ ...listOf(), slabs: [slab({ exceeds: d(500) })] }),
    });
    const tea = line(5000, 18, { itemId: 'tea' });
    expect(reasonOf(n, bill([line(100, 18), tea]))?.params).toEqual({ more: '382', min: '500' });
    expect(reasonOf(n, bill([line(1000, 18), tea]))).toBeNull();
    expect(reasonOf(n, bill([tea]))?.code).toBe('SALES_COUPON_ITEMS');
  });

  it('below cost: warns, or says nothing, as the coupon is set', () => {
    const b = bill([line(2000, 18, { cost: d(1950) })]);
    const [warn] = judgeCoupons(ask(withKind({ belowCost: 'WARN' })), b).coupons;
    expect([warn.reason, warn.warning?.code]).toEqual([null, 'SALES_COUPON_BELOW_COST']);
    const [allow] = judgeCoupons(ask(withKind({ belowCost: 'ALLOW' })), b).coupons;
    expect([allow.reason, allow.warning]).toEqual([null, null]);
  });

  it('a zero bill needs no payment', () => {
    expect(paidByReason('CASH', { tenderTypes: [], other: false })).toBeNull();
    expect(paidByReason('CASH', null)).toBeNull();
  });
});

describe('a personal coupon and a shop coupon', () => {
  const personal = (custId: string | null) =>
    withKind({ isTransferable: false }, { custId, custName: custId ? 'RAVI' : null });
  const noCust = bill([line(2000, 18)], { cust: null });
  const mani = bill([line(2000, 18)], { cust: { ...RAVI, id: 'mani', name: 'MANI' } });

  it('personal: only its customer, and the customer must be chosen', () => {
    expect(reasonOf(personal('ravi'), bill([line(2000, 18)]))).toBeNull();
    expect(reasonOf(personal('ravi'), mani)).toMatchObject({
      code: 'SALES_COUPON_CUSTOMER',
      rule: 'GIVEN',
      params: { name: 'RAVI' },
    });
    expect(reasonOf(personal('ravi'), noCust)).toMatchObject({
      code: 'SALES_COUPON_CUST_NEEDED',
      rule: 'PERSONAL',
    });
    expect(reasonOf(personal(null), mani)?.code).toBe('SALES_COUPON_CUSTOMER');
  });

  it('shop: anyone who holds it, with or without a customer', () => {
    const shop = number({ custId: 'ravi', custName: 'RAVI' });
    expect(reasonOf(shop, mani)).toBeNull();
    expect(reasonOf(shop, noCust)).toBeNull();
  });
});

describe('an amended bill and its own coupon', () => {
  const own = { amount: d(100), custId: 'ravi', day: DAY };
  const b = bill([line(2000, 18)]);

  it('is not judged again on state, dates, stop, branch, hours and its own use', () => {
    const n = withKind(
      {
        isActive: false,
        maxPerCust: 1,
        maxUses: 1,
        scheme: scheme({ status: 'SUSPENDED', branchId: 'other', validWeekdays: 'SUN' }),
      },
      {
        status: 'REDEEMED',
        validUpto: '2027-01-02',
        own,
        uses: { total: 1, amount: d(500), byCust: 1, byCustToday: 1 },
      },
    );
    expect(reasonOf(n, b)).toBeNull();
  });
  it('is judged on the minimum, the items, the customer and a larger budget', () => {
    const min = scheme({ slabs: [slab({ exceeds: d(5000) })] });
    expect(reasonOf(withKind({ scheme: min }, { own }), b)?.code).toBe('SALES_COUPON_MIN_BILL');
    const offer = bill([line(2000, 18, { hasOffer: true })]);
    expect(reasonOf(number({ own }), offer)?.code).toBe('SALES_COUPON_HAS_OFFER');
    const uses = { total: 1, amount: d(950), byCust: 1, byCustToday: 1 };
    const mani = bill([line(2000, 18)], { cust: { ...RAVI, id: 'mani' } });
    expect(reasonOf(withKind({ maxPerCust: 1 }, { own, uses }), mani)?.code).toBe(
      'SALES_COUPON_CUST_LIMIT',
    );
    const budget = { budget: d(1000) };
    expect(reasonOf(withKind(budget, { own, uses }), b)).toBeNull();
    expect(reasonOf(withKind(budget, { own: { ...own, amount: d(50) }, uses }), b)?.code).toBe(
      'SALES_COUPON_BUDGET',
    );
  });
});

describe('a coupon on the bill that gave it', () => {
  const b = bill([line(2000, 18)]);
  const code = (over: Partial<CouponNumber>) => reasonOf(number(over), b)?.code;

  it('is refused, also when it works only from tomorrow or is on the bill already', () => {
    const own = { amount: d(100), custId: 'ravi', day: DAY };
    expect(reasonOf(number({ givenHere: true }), b)).toMatchObject({
      code: 'SALES_COUPON_OWN_BILL',
      message: 'This bill gave this coupon. Use it on another bill.',
    });
    expect(code({ givenHere: true, validFrom: '2027-01-20' })).toBe('SALES_COUPON_OWN_BILL');
    expect(code({ givenHere: true, status: 'REDEEMED', own })).toBe('SALES_COUPON_OWN_BILL');
  });

  it('a used or cancelled one says that first', () => {
    const usedOn = { day: DAY, bill: 'D3/2' };
    expect(code({ givenHere: true, usedOn })).toBe('SALES_COUPON_USED');
    expect(code({ givenHere: true, status: 'CANCELLED' })).toBe('SALES_COUPON_BLOCKED');
  });
});

describe('the figures the screen sent', () => {
  const b = bill([line(2000, 18)]);
  const r = judgeCoupons(ask(number()), b);
  const sent = (over = {}) => ({
    coupons: new Map([['lcp-1', d(100)]]),
    lineAmt: new Map([[1, d('84.75')]]),
    roundOff: d(0),
    billAmt: d(2260),
    ...over,
  });

  it('a paisa is let through, more is not', () => {
    expect(figuresChanged(r, sent(), b)).toBe(false);
    expect(figuresChanged(r, sent({ lineAmt: new Map([[1, d('84.76')]]) }), b)).toBe(false);
    expect(figuresChanged(r, sent({ lineAmt: new Map([[1, d('84.77')]]) }), b)).toBe(true);
    expect(figuresChanged(r, sent({ billAmt: d(2261) }), b)).toBe(true);
    expect(figuresChanged(r, sent({ roundOff: d('0.02') }), b)).toBe(true);
    expect(figuresChanged(r, sent({ coupons: new Map([['lcp-1', d(99)]]) }), b)).toBe(true);
    expect(figuresChanged(r, sent({ coupons: new Map() }), b)).toBe(true);
  });

  it('the free goods must be on the bill, no more and no less', () => {
    const s = scheme({
      benefit: 'FREE_ITEM',
      slabs: [slab({ benefit: 'FREE_ITEM', freeQty: d(1) })],
    });
    const freeItems = new Map([
      ['slab-1', { itemId: 'tea', unitId: 'pcs', taxPerc: d(5), worth: d(50) }],
    ]);
    const free = (qty: number, stockQty = qty) =>
      line(0, 5, {
        itemId: 'tea',
        isFree: true,
        schemeId: 'prm-1',
        netQty: d(qty),
        stockQty: d(stockQty),
      });
    const changed = (...lines: CouponLine[]) => {
      const freeBill = bill([line(2000, 18), ...lines]);
      const result = judgeCoupons(ask(withKind({ scheme: s, freeItems })), freeBill);
      expect(result.coupons[0].reason).toBeNull();
      return figuresChanged(
        result,
        {
          coupons: new Map([['lcp-1', d(0)]]),
          lineAmt: new Map(),
          roundOff: d(0),
          billAmt: d(2360),
        },
        freeBill,
      );
    };
    expect(changed(free(1))).toBe(false);
    expect(changed()).toBe(true);
    expect(changed(free(2))).toBe(true);
    expect(changed(free(1, 50))).toBe(true);
  });
});

describe('the conditions on the green card', () => {
  const words = (s: Partial<PromoScheme>, k: Partial<CouponKind> = {}) =>
    conditionLines(kind({ scheme: scheme(s), ...k }));
  const item = { kind: 'ITEM', scopeId: 'soap', isExclude: false, minQty: d(0) };
  const chosen = { itemScope: 'LIST', items: [item] } as unknown as Partial<PromoScheme>;

  it('a coupon without limits says nothing', () => expect(words({})).toEqual([]));

  it('the approved picture: a cash bill, from ₹1,500', () => {
    const slabs = [slab({ exceeds: d(1500) })];
    expect(words({ billType: 'CASH', slabs })).toEqual(['cash bill', 'from ₹1,500']);
  });

  it('the smallest amount of several rows, and the larger of the two minimums', () => {
    const slabs = [slab({ exceeds: d(5000) }), slab({ exceeds: d(2000), upto: d(4999) })];
    expect(words({ slabs })).toEqual(['from ₹2,000']);
    expect(words({ slabs, minBillAmount: d('2500.5') })).toEqual(['from ₹2,500.50']);
  });

  it('a largest bill only when every row ends', () => {
    expect(words({ slabs: [slab({ upto: d(5000) })] })).toEqual(['bill up to ₹5,000']);
  });

  it('chosen items, and an amount measured on them', () => {
    expect(words(chosen)).toEqual(['chosen items only']);
    const from = { ...chosen, slabs: [slab({ exceeds: d(500) })] };
    expect(words(from)).toEqual(['from ₹500', 'chosen items only']);
    expect(words(from, { measureOn: 'ITEMS' })).toEqual(['chosen items from ₹500']);
    const out = { ...chosen, items: [{ ...item, isExclude: true }] } as never;
    expect(words(out)).toEqual(['not on some items']);
  });

  it('payment, days, hours, most % of the bill, personal', () => {
    expect(
      words(
        { validWeekdays: 'SAT,SUN', validFrom: '16:00:00', validTo: '20:30:00', minQty: d(3) },
        { paidBy: 'UPI', maxPercOfBill: d(5), isTransferable: false },
      ),
    ).toEqual([
      'quantity from 3',
      'paid by UPI',
      'Sat, Sun only',
      '4:00 PM to 8:30 PM',
      'most 5 % of the bill',
      'only for the customer it was given to',
    ]);
  });
});

describe('the number as typed', () => {
  it('finds the hyphen again, in any letter case and with spaces', () => {
    for (const typed of ['pg1002-7k4x', ' PG10027K4X ', 'PG 1002 7K4X', 'pg-1002-7k4x']) {
      expect(codeCandidates(typed, ['PG'])).toContain('PG1002-7K4X');
    }
    expect(codeCandidates('10027K4X', [])).toContain('1002-7K4X');
  });
  it('keeps the hyphen or space of a prefix', () => {
    expect(codeCandidates('PG10027K4X', ['P-G', 'PG'])).toEqual([
      'PG10027K4X',
      'P-G1002-7K4X',
      'PG1002-7K4X',
    ]);
  });
  it('knows the 6 letters of a quick coupon', () => {
    for (const typed of ['QC1031-4TWM7K', 'qc10314twm7k', 'QC 1031 4TWM7K']) {
      expect(codeCandidates(typed, ['QC'])).toContain('QC1031-4TWM7K');
    }
    // letters that are all digits: both readings, the search decides
    expect(codeCandidates('QC1031234567', ['QC'])).toEqual([
      'QC1031234567',
      'QC103123-4567',
      'QC1031-234567',
    ]);
  });
  it('does not make up a serial', () => {
    expect(codeCandidates('HELLO', ['PG'])).toEqual(['HELLO']);
    expect(codeCandidates('  ', ['PG'])).toEqual([]);
  });
});

describe('the words in Error_Messages.json', () => {
  const file = JSON.parse(
    readFileSync(join(__dirname, '../../../../prisma/seed/Error_Messages.json'), 'utf8'),
  ) as Record<string, unknown>;
  const rows = Object.values(file).find(Array.isArray) as ErrorWordingRow[];
  beforeAll(() => setErrorWording(rows, 'test'));
  afterAll(() => setErrorWording([], null));

  const R = COUPON_REASONS;
  it.each([
    [R.notFound('PG1'), 'No coupon with number PG1.'],
    [R.many('PG1'), 'Two coupons fit this number.'],
    [R.notGiven(), 'This coupon was not given to anyone yet.'],
    [R.used(DAY, 'D3/1'), 'Already used on 12/01/2027, bill D3/1.'],
    [R.blocked(), 'This coupon is blocked.'],
    [R.cancelled(), 'This coupon is cancelled.'],
    [R.givenHere(), 'This bill gave this coupon.'],
    [R.notStarted(DAY), 'This coupon works from 12/01/2027.'],
    [R.ended(DAY), 'This coupon ended on 12/01/2027.'],
    [R.stopped('PONGAL'), 'PONGAL is stopped.'],
    [
      R.minBill(d('139.5'), d(150000)),
      'Add ₹139.50 more. This coupon needs a bill above ₹1,50,000.',
    ],
    [R.maxBill(d(2000)), 'This coupon is for bills up to ₹2,000.'],
    [R.branch(), 'This coupon does not work at this branch.'],
    [R.givenTo('RAVI'), 'This coupon was given to RAVI.'],
    [R.notForCustomer(), 'This coupon is not for this customer.'],
    [R.custNeeded(), 'This coupon has a limit for each customer.'],
    [R.noItem(), 'No item on this bill is covered by this coupon.'],
    [R.moreItems(d(2)), "Add 2 more of the coupon's items."],
    [
      R.hasOffer(),
      'The items on this bill already have an offer. This coupon does not join other offers.',
    ],
    [R.typedDisc(), 'The items on this bill have a typed discount. This coupon does not join it.'],
    [R.billType('cash', 'credit'), 'Only for cash bills. This bill is credit.'],
    [R.paidBy('UPI'), 'Only for bills paid by UPI.'],
    [
      R.dayTime(scheme({ validWeekdays: 'SAT', validFrom: '16:00:00', validTo: '20:30:00' })),
      'This coupon works on Sat, 4:00 PM to 8:30 PM.',
    ],
    [R.perBill(1), 'Only 1 of this coupon on one bill.'],
    [R.custLimit('RAVI', 2), 'RAVI has used this coupon 2 times. That is the limit.'],
    [
      R.custDayLimit('RAVI', 2),
      'RAVI has used this coupon 2 times today. That is the limit for a day.',
    ],
    [R.totalLimit(9), 'All 9 uses of this coupon are over.'],
    [R.budget(), 'The amount kept for this coupon is over.'],
    [R.belowCost('SOAP'), 'SOAP would sell below cost with this coupon.'],
    [R.changed(), 'The bill changed after the coupon was checked.'],
    [R.offline(), 'Coupons need the internet.'],
    [R.notOffer(), 'A coupon works only with its number.'],
  ])('%#', (reason, words) => expect(wordingFor({ ...reason })?.line).toBe(words));
});
