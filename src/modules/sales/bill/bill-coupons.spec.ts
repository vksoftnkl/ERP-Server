import { couponInputOf, couponPartsWrong } from './bill-coupons';
import { fillCouponParts, readDraftCoupons, toDraftCouponsJson } from './bill-draft-coupons';
import { snapshotFromDto } from './bill-snapshot';
import type { SaveBillDto } from './dto/save-bill.dto';

const line = (over: object = {}) => ({
  sbiLineNo: 1,
  sbiItemId: 'soap',
  sbiItemUnitId: 'pcs',
  sbiBillQty: 1,
  sbiNetQty: 1,
  sbiNetGross: 1900,
  sbiTaxableAmt: 1910,
  sbiChrgBeforeTax: 10,
  sbiBillSchAmt: 100,
  sbiCouponAmt: 100,
  sbiTaxPerc: 18,
  sbiCgstPerc: 9,
  sbiSgstPerc: 9,
  ...over,
});
const snapOf = (over: object = {}) =>
  snapshotFromDto(
    {
      sbCompanyId: 'comp',
      sbBranchId: 'main',
      sbAccYear: '2026-2027',
      sbCustId: 'ravi',
      sbBillType: 'CASH',
      sbPriceLevel: 1,
      sbBillAmt: 2254,
      sbCoupons: [{ lcpCode: 'PG1', amount: 118 }],
      items: [line()],
      ...over,
    } as unknown as SaveBillDto,
    new Map(),
  );
const inputOf = (over: object = {}, o: object = {}) =>
  couponInputOf(snapOf(over), {
    day: '2026-12-26',
    defaultCustomerId: 'walkin',
    roundOffStep: 1,
    dryRun: true,
    ...o,
  });

describe('the coupons of a draft', () => {
  it('goes into the column and comes back', () => {
    const json = toDraftCouponsJson([{ lcpCode: 'PG1', amount: '118' }, { lcpCode: 'PG2' }]);
    expect(readDraftCoupons(json as never)).toEqual([
      { lcpCode: 'PG1', amount: 118 },
      { lcpCode: 'PG2', amount: null },
    ]);
  });

  it('a save that names coupons takes a missing line part as 0; one that does not leaves it out', () => {
    const named = { sbCoupons: [], items: [{}, { sbiCouponAmt: 5 }] };
    const silent = { items: [{}] };
    [named, silent].forEach(fillCouponParts);
    expect(named.items).toEqual([{ sbiCouponAmt: 0 }, { sbiCouponAmt: 5 }]);
    expect(silent.items).toEqual([{}]);
  });

  it('reads NULL and a bad value as none', () => {
    expect(readDraftCoupons(null)).toEqual([]);
    expect(readDraftCoupons([1, { amount: 5 }] as never)).toEqual([]);
  });
});

describe('couponPartsWrong', () => {
  it('a coupon part needs a coupon, and fits in the bill offer of its line', () => {
    expect(couponPartsWrong(snapOf())).toBe(false);
    expect(couponPartsWrong(snapOf({ sbCoupons: [] }))).toBe(true);
    expect(couponPartsWrong(snapOf({ items: [line({ sbiBillSchAmt: 90 })] }))).toBe(true);
    expect(couponPartsWrong(snapOf({ sbCoupons: [], items: [line({ sbiCouponAmt: 0 })] }))).toBe(
      false,
    );
  });
});

describe('the lines of a bill with a coupon', () => {
  const wrong = (item: object, over: object = {}) =>
    couponPartsWrong(snapOf({ items: [line(item)], ...over }));

  it('the net quantity is the billed one: cases, and quantity by length', () => {
    expect(wrong({ sbiNetQty: 0 })).toBe(true);
    expect(wrong({ sbiNetQty: undefined })).toBe(true);
    expect(wrong({ sbiBillQty: 50 })).toBe(true);
    expect(wrong({ sbiBillQty: 2, sbiLengthQty: 1.5, sbiNetQty: 3 })).toBe(false);
    expect(wrong({ sbiCaseQty: 2, sbiToBaseFactor: 12, sbiBillQty: 1, sbiNetQty: 25 })).toBe(false);
  });

  it('the net value and the charge make the taxable amount', () => {
    expect(wrong({ sbiNetGross: 5000 })).toBe(true);
    expect(wrong({ sbiNetGross: 1899.9951 })).toBe(false);
    expect(wrong({ sbiNetGross: undefined })).toBe(false);
  });

  it('a bill without a coupon is not asked', () => {
    const none = { sbiCouponAmt: 0, sbiNetQty: undefined, sbiNetGross: 5000 };
    expect(wrong(none, { sbCoupons: undefined })).toBe(false);
  });

  it('the figures take the billed quantity, whatever net quantity is sent', () => {
    const at = (item: object) => inputOf({ items: [line(item)] }).lines[0].netQty;
    expect(at({ sbiNetQty: 0 })).toBe(1);
    expect(at({ sbiNetQty: undefined, sbiBillQty: 3 })).toBe(3);
  });
});

describe('couponInputOf', () => {
  it('reads the walk-in customer as no customer', () => {
    expect(inputOf().isWalkIn).toBe(false);
    expect(inputOf({ sbCustId: 'walkin' }).isWalkIn).toBe(true);
  });

  it('falls back to the taxable value less its charge when no net gross is sent', () => {
    expect(inputOf({ items: [line({ sbiNetGross: undefined })] }).lines[0].netGross).toBe(1900);
  });

  it('takes no GST on a line whose bill has none', () => {
    expect(inputOf().lines[0].gstPerc).toBe(18);
    expect(inputOf({ items: [line({ sbiCgstPerc: 0, sbiSgstPerc: 0 })] }).lines[0].gstPerc).toBe(0);
  });

  it('knows no payment while billing, but an unpaid bill at the save is on account', () => {
    expect(inputOf().paid).toBeNull();
    expect(inputOf({}, { dryRun: false }).paid).toEqual({ tenderTypes: [], other: true });
  });
});
