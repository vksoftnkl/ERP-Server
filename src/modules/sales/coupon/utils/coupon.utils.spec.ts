import { CouponErrorCode } from '../types/coupon-error-codes';
import {
  EffectiveCoupon,
  collectCouponErrors,
  couponCodeOf,
  couponStatusOf,
  randomTail,
  schemeCodeOf,
  workingDays,
} from './coupon.utils';

const coupon = (over: Partial<EffectiveCoupon> = {}): EffectiveCoupon => ({
  code: 'PONGAL27',
  name: 'Pongal coupon',
  days: 0,
  measureOn: 'BILL',
  paidBy: 'ANY',
  belowCost: 'REFUSE',
  giveBy: 'HAND',
  needCust: false,
  billAbove: 0,
  every: 0,
  maxPercOfBill: 0,
  from: '2027-01-10',
  upto: '2027-01-31',
  startsAfter: 0,
  giveFrom: null,
  giveUpto: null,
  benefit: 'DISC_AMT',
  chosenItems: false,
  rows: [{ min: 0, max: null }],
  ...over,
});
/** `field code` of every refusal, in order. */
const refusals = (over: Partial<EffectiveCoupon>) =>
  collectCouponErrors(coupon(over)).map((e) => `${e.field} ${e.code}`);

describe('coupon and number codes', () => {
  it('writes prefix, number and four letters', () => {
    expect(couponCodeOf('PG', 1001)).toMatch(/^PG1001-[A-HJKMNP-Z2-9]{4}$/);
    expect(couponCodeOf(null, 7)).toMatch(/^7-[A-HJKMNP-Z2-9]{4}$/);
  });

  it('never uses a letter that is misheard over a phone', () => {
    const tail = randomTail(5000);

    expect(tail).toHaveLength(5000);
    expect(tail).not.toMatch(/[01OIL]/);
    expect(tail).toMatch(/^[A-Z2-9]+$/);
  });

  it('keeps the scheme code apart from any coupon code typed by hand', () => {
    expect(schemeCodeOf('PONGAL27')).toBe('CPN-PONGAL27');
    expect(refusals({ code: schemeCodeOf('PONGAL27') })).toEqual([
      `lcb_code ${CouponErrorCode.CODE_SHAPE}`,
    ]);
  });

  it.each([
    ['DRAFT', 'DRAFT'],
    ['APPROVED', 'ACTIVE'],
    ['SUSPENDED', 'STOPPED'],
    ['EXPIRED', 'STOPPED'],
  ])('reads scheme status %s as %s', (scheme, status) => {
    expect(couponStatusOf(scheme)).toBe(status);
  });
});

describe('workingDays', () => {
  const c = { from: '2027-01-10', upto: '2027-01-31', days: 0, startsAfter: 0 };

  it.each([
    ['from the first date when given before it', '2027-01-01', {}, '2027-01-10', '2027-01-31'],
    ['from the giving day when later', '2027-01-15', {}, '2027-01-15', '2027-01-31'],
    ['from the day after', '2027-01-15', { startsAfter: 1 }, '2027-01-16', '2027-01-31'],
    ['for the valid days', '2027-01-15', { days: 5 }, '2027-01-15', '2027-01-20'],
    ['never past the last date', '2027-01-28', { days: 5 }, '2027-01-28', '2027-01-31'],
    ['on the last date only', '2027-01-31', { days: 5 }, '2027-01-31', '2027-01-31'],
    ['on one day', '2027-01-15', { days: 3, startsAfter: 3 }, '2027-01-18', '2027-01-18'],
  ])('works %s', (_name, given, over, from, upto) => {
    expect(workingDays(given, { ...c, ...over })).toEqual({ from, upto });
  });

  it('counts over a month and a year end', () => {
    expect(
      workingDays('2027-12-30', {
        from: '2027-01-01',
        upto: '2028-12-31',
        days: 5,
        startsAfter: 2,
      }),
    ).toEqual({ from: '2028-01-01', upto: '2028-01-04' });
  });

  it.each([
    ['given after the last date', '2027-02-01', {}],
    ['it starts after the last date', '2027-01-31', { startsAfter: 1 }],
    ['it starts after its own days', '2027-01-15', { days: 2, startsAfter: 3 }],
    ['its days end before the first date', '2027-01-01', { days: 5 }],
  ])('has no day when %s', (_name, given, over) => {
    expect(workingDays(given, { ...c, ...over })).toBeNull();
  });
});

describe('collectCouponErrors', () => {
  it('refuses a coupon that starts after its own days are over, and one without a name', () => {
    const codesOf = (over: object) =>
      collectCouponErrors(coupon(over)).map((e) => `${e.field} ${e.code}`);
    expect(codesOf({ days: 5, startsAfter: 10 })).toEqual([
      'lcb_starts_after_days COUPON_NO_DAY_LEFT',
    ]);
    expect(codesOf({ days: 10, startsAfter: 5 })).toEqual([]);
    expect(codesOf({ name: '' })).toEqual(['lcb_name COUPON_FIELD_REQUIRED']);
  });

  it('passes a plain coupon', () => {
    expect(collectCouponErrors(coupon())).toEqual([]);
  });

  it.each(['', '1ABC', '_ABC', 'AB-C', 'AB C', 'abc'])('refuses code %p', (code) => {
    expect(refusals({ code })).toEqual([`lcb_code ${CouponErrorCode.CODE_SHAPE}`]);
  });

  it.each<[Partial<EffectiveCoupon>, string]>([
    [{ measureOn: 'QTY' }, 'lcb_measure_on'],
    [{ paidBy: 'CHEQUE' }, 'lcb_paid_by'],
    [{ belowCost: 'MAYBE' }, 'lcb_below_cost'],
    [{ giveBy: 'POST', needCust: true }, 'lcb_give_by'],
    [{ maxPercOfBill: 100.01 }, 'lcb_max_perc_of_bill'],
  ])('refuses a value outside its list: %j', (over, field) => {
    expect(refusals(over)).toEqual([`${field} ${CouponErrorCode.VALUE_NOT_ALLOWED}`]);
  });

  it('allows 100 percent of the bill', () => {
    expect(refusals({ maxPercOfBill: 100 })).toEqual([]);
  });

  it('needs both dates', () => {
    expect(refusals({ from: null, upto: null })).toEqual([
      `lcb_valid_from ${CouponErrorCode.FIELD_REQUIRED}`,
      `lcb_valid_upto ${CouponErrorCode.FIELD_REQUIRED}`,
    ]);
  });

  it('refuses dates turned round, and allows one day', () => {
    expect(refusals({ upto: '2027-01-09' })).toEqual([
      `lcb_valid_upto ${CouponErrorCode.END_BEFORE_START}`,
    ]);
    expect(refusals({ upto: '2027-01-10' })).toEqual([]);
    expect(refusals({ giveFrom: '2027-01-02', giveUpto: '2027-01-01' })).toEqual([
      `lcb_give_upto ${CouponErrorCode.END_BEFORE_START}`,
    ]);
    expect(refusals({ giveUpto: '2027-01-01' })).toEqual([]);
  });

  it.each(['BIRTHDAY', 'WEDDING', 'QUICK'])('needs a customer when given by %s', (giveBy) => {
    expect(refusals({ giveBy })).toEqual([`lcb_give_need_cust ${CouponErrorCode.CUSTOMER_NEEDED}`]);
    expect(refusals({ giveBy, needCust: true })).toEqual([]);
  });

  it('needs an amount when the bill gives it', () => {
    expect(refusals({ giveBy: 'BILL', needCust: true })).toEqual([
      `lcb_give_every ${CouponErrorCode.GIVE_AMOUNT_REQUIRED}`,
    ]);
    expect(refusals({ giveBy: 'BILL', needCust: true, billAbove: 1 })).toEqual([]);
    expect(refusals({ giveBy: 'BILL', needCust: true, every: 1 })).toEqual([]);
  });

  it('gives a fixed price on chosen items only', () => {
    expect(refusals({ benefit: 'FIXED_PRICE' })).toEqual([
      `lcb_measure_on ${CouponErrorCode.FIXED_PRICE_NEEDS_ITEMS}`,
    ]);
    expect(refusals({ benefit: 'FIXED_PRICE', measureOn: 'ITEMS', chosenItems: true })).toEqual([]);
  });

  it('needs a list of items when measured on chosen items', () => {
    expect(refusals({ measureOn: 'ITEMS' })).toEqual([
      `prm_item_scope ${CouponErrorCode.ITEMS_NEEDED}`,
    ]);
    expect(refusals({ measureOn: 'ITEMS', chosenItems: true })).toEqual([]);
    expect(refusals({ measureOn: 'BILL', chosenItems: true })).toEqual([]);
  });

  it('needs a What it gives row', () => {
    expect(refusals({ rows: [] })).toEqual([`slabs ${CouponErrorCode.FIELD_REQUIRED}`]);
  });

  it.each([
    [
      'share one amount',
      [
        { min: 100, max: 500 },
        { min: 500, max: null },
      ],
    ],
    [
      'cross',
      [
        { min: 100, max: 600 },
        { min: 500, max: 900 },
      ],
    ],
    [
      'sit inside each other',
      [
        { min: 100, max: 900 },
        { min: 200, max: 300 },
      ],
    ],
    [
      'start alike',
      [
        { min: 100, max: 100 },
        { min: 100, max: 200 },
      ],
    ],
    [
      'follow an open row',
      [
        { min: 100, max: null },
        { min: 500, max: 900 },
      ],
    ],
    [
      'come in any order',
      [
        { min: 500, max: 900 },
        { min: 100, max: 500 },
      ],
    ],
  ])('refuses rows that %s', (_name, rows) => {
    expect(refusals({ rows })).toEqual([`slabs ${CouponErrorCode.ROWS_OVERLAP}`]);
  });

  it('says it once however many rows overlap', () => {
    const rows = [1, 2, 3].map((min) => ({ min, max: null }));

    expect(refusals({ rows })).toEqual([`slabs ${CouponErrorCode.ROWS_OVERLAP}`]);
  });

  it('allows rows that meet, in any order, and leaves them as they were', () => {
    const rows = [
      { min: 3000, max: null },
      { min: 1500, max: 2999.99 },
      { min: 0, max: 100 },
    ];
    const before = structuredClone(rows);

    expect(refusals({ rows })).toEqual([]);
    expect(rows).toEqual(before);
  });

  it('collects everything wrong at once', () => {
    expect(refusals({ code: '', from: null, rows: [], giveBy: 'BILL' })).toEqual([
      `lcb_code ${CouponErrorCode.CODE_SHAPE}`,
      `lcb_valid_from ${CouponErrorCode.FIELD_REQUIRED}`,
      `lcb_give_need_cust ${CouponErrorCode.CUSTOMER_NEEDED}`,
      `lcb_give_every ${CouponErrorCode.GIVE_AMOUNT_REQUIRED}`,
      `slabs ${CouponErrorCode.FIELD_REQUIRED}`,
    ]);
  });
});
