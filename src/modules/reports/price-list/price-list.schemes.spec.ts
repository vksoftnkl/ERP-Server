import { Prisma } from '@prisma/client';
import {
  LIST_LINE_QTY,
  buildIndexes,
  branchQualifies,
  conditionsText,
  coversText,
  customerQualifies,
  datesText,
  isBillLevel,
  itemRowFor,
  offerText,
  productInScheme,
  schemeIsLive,
  schemeIsLiveOnDate,
  schemeListed,
  slabFor,
  timeAllowed,
  weekdayAllowed,
  type PromoDocContext,
  type PromoItemRow,
  type PromoLine,
  type PromoPartyRow,
  type PromoScheme,
  type PromoSlab,
} from './price-list.schemes';

/**
 * The TS copy of NexERP/src/shared/promotions/promotion_rules.cpp (decision
 * 6): each case is a rule the C++ PromoMatch handles, read off that file.
 */

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const CO = 'c0000000-0000-0000-0000-000000000001';
const BR = 'b0000000-0000-0000-0000-000000000001';
const BR2 = 'b0000000-0000-0000-0000-000000000002';

function scheme(over: Partial<PromoScheme> = {}): PromoScheme {
  const s: PromoScheme = {
    id: 's1',
    code: 'S1',
    name: 'Diwali',
    compId: CO,
    branchId: '',
    status: 'APPROVED',
    applyOn: 'ITEM_QTY',
    benefit: 'DISC_PERC',
    priority: 1,
    stackMode: '',
    autoApply: true,
    calcOnAmountType: '',
    includeTax: false,
    billType: 'ALL',
    minBillAmount: D(0),
    minQty: D(0),
    branchScope: 'ALL',
    custScope: 'ALL',
    itemScope: 'ALL',
    priceLevelId: 0,
    maxBenefitPerBill: D(0),
    couponBatchId: '',
    startDate: '2026-12-01',
    endDate: '2026-12-31',
    validFrom: null,
    validTo: null,
    validWeekdays: '',
    isActive: true,
    branches: [],
    parties: [],
    items: [],
    slabs: [],
    itemIndex: new Map(),
    partyIndex: new Map(),
    branchIndex: new Map(),
    ...over,
  };
  return buildIndexes(s);
}

function ctx(over: Partial<PromoDocContext> = {}): PromoDocContext {
  return {
    compId: CO,
    branchId: BR,
    docDate: '2026-12-14',
    docTime: null,
    billType: 'CASH',
    custId: '',
    custGroupId: '',
    areaId: '',
    cityId: '',
    priceLevelId: 0,
    ...over,
  };
}

function item(over: Partial<PromoItemRow>): PromoItemRow {
  return {
    id: 'r',
    kind: 'ITEM',
    scopeId: 'i1',
    unitId: '',
    isExclude: false,
    discPerc: D(0),
    discQty: D(0),
    discAmt: D(0),
    minQty: D(0),
    matchPriority: 0,
    scopeName: null,
    unitName: null,
    ...over,
  };
}

function party(over: Partial<PromoPartyRow>): PromoPartyRow {
  return { id: 'p', kind: 'CUSTOMER', scopeId: 'cu1', isExclude: false, matchPriority: 0, scopeName: null, ...over };
}

function slab(over: Partial<PromoSlab>): PromoSlab {
  return {
    id: 'b',
    benefit: 'DISC_PERC',
    exceeds: D(0),
    upto: null,
    each: D(1),
    isRepeat: false,
    maxRepeats: 0,
    freeItemId: null,
    freeItemName: null,
    freeUnitName: null,
    freeQty: D(0),
    discPerc: D(0),
    discQty: D(0),
    discAmt: D(0),
    fixedPrice: null,
    maxBenefitAmt: D(0),
    ...over,
  };
}

const line = (over: Partial<PromoLine> = {}): PromoLine => ({
  itemId: 'i1',
  unitId: 'u-pc',
  groupId: 'g1',
  categoryId: 'c1',
  brandId: 'br1',
  sectionId: 'se1',
  netQty: D(1),
  ...over,
});

describe('PromoMatch — schemeIsLive', () => {
  it('needs APPROVED, active, auto-apply and no coupon', () => {
    expect(schemeIsLive(scheme(), ctx())).toBe(true);
    expect(schemeIsLive(scheme({ status: 'DRAFT' }), ctx())).toBe(false);
    expect(schemeIsLive(scheme({ isActive: false }), ctx())).toBe(false);
    expect(schemeIsLive(scheme({ autoApply: false }), ctx())).toBe(false);
    expect(schemeIsLive(scheme({ couponBatchId: 'cb' }), ctx())).toBe(false);
  });

  it('is the company\'s, and the header branch when both are set', () => {
    expect(schemeIsLive(scheme({ compId: 'other' }), ctx())).toBe(false);
    expect(schemeIsLive(scheme({ branchId: BR2 }), ctx())).toBe(false);
    expect(schemeIsLive(scheme({ branchId: BR }), ctx())).toBe(true);
    expect(schemeIsLive(scheme({ branchId: BR2 }), ctx({ branchId: '' }))).toBe(true);
  });

  it('holds the date range inclusive at both ends', () => {
    expect(schemeIsLive(scheme(), ctx({ docDate: '2026-12-01' }))).toBe(true);
    expect(schemeIsLive(scheme(), ctx({ docDate: '2026-12-31' }))).toBe(true);
    expect(schemeIsLive(scheme(), ctx({ docDate: '2026-11-30' }))).toBe(false);
    expect(schemeIsLive(scheme(), ctx({ docDate: '2027-01-01' }))).toBe(false);
    expect(schemeIsLive(scheme({ startDate: null, endDate: null }), ctx({ docDate: '2030-01-01' }))).toBe(true);
  });

  it('weekdays: empty = every day; Monday is MON (2026-12-14 is a Monday)', () => {
    expect(weekdayAllowed('', '2026-12-14')).toBe(true);
    expect(weekdayAllowed('MON', '2026-12-14')).toBe(true);
    expect(weekdayAllowed('tue,wed', '2026-12-14')).toBe(false);
    expect(weekdayAllowed('SUN', '2026-12-20')).toBe(true);
    expect(schemeIsLive(scheme({ validWeekdays: 'SAT,SUN' }), ctx())).toBe(false);
  });

  it('a time window; one across midnight; no time = allowed', () => {
    const day = { validFrom: '09:00:00', validTo: '18:00:00' };
    expect(timeAllowed(day, '12:00:00')).toBe(true);
    expect(timeAllowed(day, '18:00:00')).toBe(true);
    expect(timeAllowed(day, '18:00:01')).toBe(false);
    const night = { validFrom: '22:00:00', validTo: '04:00:00' };
    expect(timeAllowed(night, '23:30:00')).toBe(true);
    expect(timeAllowed(night, '03:59:59')).toBe(true);
    expect(timeAllowed(night, '12:00:00')).toBe(false);
    expect(timeAllowed(night, null)).toBe(true);
    expect(timeAllowed({ validFrom: '09:00:00', validTo: null }, '23:00:00')).toBe(true);
  });

  it('bill type ALL / empty fits any; a level-bound scheme fits its level or an unknown one', () => {
    expect(schemeIsLive(scheme({ billType: 'CREDIT' }), ctx())).toBe(false);
    expect(schemeIsLive(scheme({ billType: '' }), ctx())).toBe(true);
    expect(schemeIsLive(scheme({ priceLevelId: 2 }), ctx({ priceLevelId: 1 }))).toBe(false);
    expect(schemeIsLive(scheme({ priceLevelId: 2 }), ctx({ priceLevelId: 2 }))).toBe(true);
    expect(schemeIsLive(scheme({ priceLevelId: 2 }), ctx({ priceLevelId: 0 }))).toBe(true);
  });

  it('the list\'s date part ignores weekday and time', () => {
    const s = scheme({ validWeekdays: 'SUN', validFrom: '22:00:00', validTo: '23:00:00' });
    expect(schemeIsLiveOnDate(s, ctx())).toBe(true);
    expect(schemeIsLive(s, ctx({ docTime: '12:00:00' }))).toBe(false);
  });
});

describe('PromoMatch — branchQualifies', () => {
  it('ALL lets every branch in; a LIST only its included branches; exclude wins', () => {
    expect(branchQualifies(scheme(), ctx())).toBe(true);
    const list = scheme({
      branchScope: 'LIST',
      branches: [
        { id: 'x', branchId: BR, isExclude: false, branchName: 'CBE' },
        { id: 'y', branchId: BR2, isExclude: true, branchName: 'ERD' },
      ],
    });
    expect(branchQualifies(list, ctx())).toBe(true);
    expect(branchQualifies(list, ctx({ branchId: BR2 }))).toBe(false);
    expect(branchQualifies(list, ctx({ branchId: 'b-none' }))).toBe(false);
  });
});

describe('PromoMatch — customerQualifies', () => {
  const ids = { custId: 'cu1', custGroupId: 'cg1', areaId: 'ar1', cityId: 'ci1' };

  it('ALL consults nobody; a LIST no row reaches answers NO', () => {
    expect(customerQualifies(scheme(), ctx())).toBe(true);
    expect(customerQualifies(scheme({ custScope: 'LIST', parties: [party({ scopeId: 'other' })] }), ctx(ids))).toBe(false);
  });

  it('reaches the customer by CUSTOMER_GROUP, AREA or CITY', () => {
    for (const [kind, scopeId] of [
      ['CUSTOMER_GROUP', 'cg1'],
      ['AREA', 'ar1'],
      ['CITY', 'ci1'],
    ]) {
      const s = scheme({ custScope: 'LIST', parties: [party({ kind, scopeId })] });
      expect(customerQualifies(s, ctx(ids))).toBe(true);
      expect(customerQualifies(s, ctx({ ...ids, custGroupId: '', areaId: '', cityId: '' }))).toBe(false);
    }
  });

  it('the highest priority wins; at equal priority EXCLUDE beats INCLUDE', () => {
    const include = party({ id: 'a', kind: 'CITY', scopeId: 'ci1', matchPriority: 1 });
    const exclude = party({ id: 'b', kind: 'AREA', scopeId: 'ar1', isExclude: true, matchPriority: 1 });
    expect(customerQualifies(scheme({ custScope: 'LIST', parties: [include, exclude] }), ctx(ids))).toBe(false);
    const own = party({ id: 'c', kind: 'CUSTOMER', scopeId: 'cu1', matchPriority: 5 });
    expect(customerQualifies(scheme({ custScope: 'LIST', parties: [include, exclude, own] }), ctx(ids))).toBe(true);
  });
});

describe('PromoMatch — itemRowFor', () => {
  it('item scope ALL qualifies with no row', () => {
    expect(itemRowFor(scheme(), line())).toEqual({ row: null, qualifies: true });
  });

  it('any EXCLUDE row reached kills the line, whatever its priority', () => {
    const s = scheme({
      itemScope: 'LIST',
      items: [
        item({ id: 'g', kind: 'ITEM_GROUP', scopeId: 'g1', matchPriority: 9 }),
        item({ id: 'x', kind: 'ITEM_BRAND', scopeId: 'br1', isExclude: true, matchPriority: 0 }),
      ],
    });
    expect(itemRowFor(s, line()).qualifies).toBe(false);
  });

  it('an ITEM row must agree on the unit; a blank unit on either side matches', () => {
    const s = scheme({ itemScope: 'LIST', items: [item({ unitId: 'u-box' })] });
    expect(itemRowFor(s, line({ unitId: 'u-pc' })).qualifies).toBe(false);
    expect(itemRowFor(s, line({ unitId: 'u-box' })).qualifies).toBe(true);
    expect(itemRowFor(s, line({ unitId: '' })).qualifies).toBe(true);
  });

  it('the highest match priority wins; min_qty is the line\'s floor', () => {
    const s = scheme({
      itemScope: 'LIST',
      items: [
        item({ id: 'grp', kind: 'ITEM_GROUP', scopeId: 'g1', matchPriority: 1 }),
        item({ id: 'sec', kind: 'ITEM_SECTION', scopeId: 'se1', matchPriority: 3, minQty: D(10) }),
      ],
    });
    expect(itemRowFor(s, line({ netQty: D(12) })).row?.id).toBe('sec');
    expect(itemRowFor(s, line({ netQty: D(5) })).qualifies).toBe(false);
    expect(itemRowFor(s, line({ netQty: LIST_LINE_QTY })).qualifies).toBe(true);
  });

  it('a product in no row does not qualify', () => {
    const s = scheme({ itemScope: 'LIST', items: [item({ scopeId: 'i9' })] });
    expect(itemRowFor(s, line()).qualifies).toBe(false);
  });
});

describe('PromoMatch — slabFor', () => {
  it('the band with the highest exceeds that covers the measure; an open top', () => {
    const s = {
      slabs: [
        slab({ id: 'a', exceeds: D(0), upto: D(9.99) }),
        slab({ id: 'b', exceeds: D(10), upto: D(24) }),
        slab({ id: 'c', exceeds: D(25), upto: null }),
      ],
    };
    expect(slabFor(s, D(5))?.id).toBe('a');
    expect(slabFor(s, D(10))?.id).toBe('b');
    expect(slabFor(s, D(24))?.id).toBe('b');
    expect(slabFor(s, D(24.5))).toBeNull();
    expect(slabFor(s, D(1000))?.id).toBe('c');
  });

  it('overlapping bands: the higher bound wins, not the row order', () => {
    const s = { slabs: [slab({ id: 'hi', exceeds: D(5) }), slab({ id: 'lo', exceeds: D(0) })] };
    expect(slabFor(s, D(6))?.id).toBe('hi');
    expect(slabFor({ slabs: [...s.slabs].reverse() }, D(6))?.id).toBe('hi');
  });
});

describe('the list\'s use (decision 6, Q58)', () => {
  const list = { companyId: CO, branchId: BR, asOn: '2026-12-14', customer: null, listLevels: [1, 2] };

  it('a customer-LIST scheme is listed only with a customer it reaches', () => {
    const s = scheme({ custScope: 'LIST', parties: [party({ scopeId: 'cu1' })] });
    expect(schemeListed(s, list)).toBe(false);
    expect(schemeListed(s, { ...list, customer: { id: 'cu1', groupId: '', areaId: '', cityId: '' } })).toBe(true);
    expect(schemeListed(s, { ...list, customer: { id: 'cu2', groupId: '', areaId: '', cityId: '' } })).toBe(false);
  });

  it('a level-bound scheme is listed only for one of the list\'s levels', () => {
    expect(schemeListed(scheme({ priceLevelId: 2 }), list)).toBe(true);
    expect(schemeListed(scheme({ priceLevelId: 3 }), list)).toBe(false);
  });

  it('not on As on, or another branch\'s LIST: not listed', () => {
    expect(schemeListed(scheme({ startDate: '2026-12-15' }), list)).toBe(false);
    expect(
      schemeListed(
        scheme({ branchScope: 'LIST', branches: [{ id: 'x', branchId: BR2, isExclude: false, branchName: null }] }),
        list,
      ),
    ).toBe(false);
  });

  it('a product is in an item scheme by any listed unit; a bill scheme stars nothing', () => {
    const s = scheme({ itemScope: 'LIST', items: [item({ unitId: 'u-box', minQty: D(100) })] });
    const product = { itemId: 'i1', groupId: 'g1', categoryId: 'c1', brandId: 'br1', sectionId: 'se1' };
    expect(productInScheme(s, product, ['u-pc'])).toBe(false);
    expect(productInScheme(s, product, ['u-box', 'u-pc'])).toBe(true);
    const bill = scheme({ applyOn: 'BILL_AMOUNT' });
    expect(isBillLevel(bill)).toBe(true);
    expect(productInScheme(bill, product, ['u-pc'])).toBe(false);
  });
});

describe('Q60 — the words of a scheme entry', () => {
  it('dates, offer, conditions and coverage read as text', () => {
    const s = scheme({
      benefit: 'DISC_PERC',
      itemScope: 'LIST',
      custScope: 'LIST',
      items: [item({ kind: 'ITEM_GROUP', scopeId: 'g1', scopeName: 'Biscuits' })],
      parties: [party({ kind: 'AREA', scopeId: 'ar1', scopeName: 'Gandhipuram' })],
      slabs: [slab({ exceeds: D(10), discPerc: D(5) })],
      priceLevelId: 1,
    });
    expect(datesText(s)).toBe('01/12/2026 to 31/12/2026');
    expect(offerText(s)).toBe('Buy 10+: 5% off');
    expect(conditionsText(s, 'Whole Sale')).toBe('Whole Sale price only');
    expect(coversText(s)).toBe('Biscuits group · For Gandhipuram');
  });

  it('a free-item band names the free product', () => {
    const s = scheme({
      benefit: 'FREE_ITEM',
      slabs: [slab({ benefit: 'FREE_ITEM', exceeds: D(12), freeItemName: 'Glass', freeUnitName: 'Pc', freeQty: D(1) })],
    });
    expect(offerText(s)).toBe('Buy 12+: 1 Pc Glass free');
  });

  it('a bill amount band, weekdays, hours, bill type and the per-bill cap', () => {
    const s = scheme({
      applyOn: 'BILL_AMOUNT',
      benefit: 'DISC_AMT',
      billType: 'CASH',
      validWeekdays: 'SAT,SUN',
      validFrom: '18:00:00',
      validTo: '21:30:00',
      maxBenefitPerBill: D(500),
      slabs: [slab({ benefit: 'DISC_AMT', exceeds: D(1000), upto: D(4999.5), discAmt: D(50) })],
    });
    expect(offerText(s)).toBe('Bill ₹1000 to ₹4999.50: ₹50 off');
    expect(conditionsText(s, null)).toBe('Sat, Sun only · 6:00 PM to 9:30 PM · Cash bills only · Up to ₹500 per bill');
    expect(coversText(s)).toBe('Whole bill');
  });
});
