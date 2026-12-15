import { Prisma } from '@prisma/client';
import { buildRun, type BuildInput, type PriceDbRow, type ProductRow, type UnitRow } from './price-list.build';
import {
  aheadOf,
  chipsOf,
  checkTemplateChoices,
  compareRows,
  custRateOf,
  custRateHiddenReason,
  customerLevelOf,
  filterRows,
  levelPrice,
  pageOf,
  pairCompact,
  paperMrp,
  pickUnits,
  priceForLevelDec,
  qtyOffersOf,
  qtyWithUnit,
  printStarText,
  rateLine,
  unitsTextOf,
  validUntilDaysOf,
  validUntilText,
  withoutCost,
  withoutCustRate,
  type CompactLine,
  type PriceRowIn,
  type UnitIn,
} from './price-list.rules';
import type { PriceLevel, PriceListRow, RunChoices, UnitCell } from './types/price-list.types';
import type { QtySlab } from '../../Inventory/items-qty-price-master/qty-slab.rules';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const CO = 'c0000000-0000-0000-0000-000000000001';
const BR = 'b0000000-0000-0000-0000-000000000001';
const SCOPE = { companyId: CO, branchId: BR };

const unit = (over: Partial<UnitIn>): UnitIn => ({
  iucId: 'u',
  unitName: 'Pc',
  factor: D(1),
  slno: 1,
  isDefault: false,
  isBase: false,
  isBig: false,
  ...over,
});

const pc = unit({ iucId: 'pc', unitName: 'Pc', factor: D(1), slno: 1, isBase: true });
const box = unit({ iucId: 'box', unitName: 'Box', factor: D(24), slno: 2, isBig: true });
const kg = unit({ iucId: 'kg', unitName: 'Kg', factor: D(0.5), slno: 3 });

function priceRow(over: Partial<PriceRowIn> = {}): PriceRowIn {
  return {
    ipmId: 'p1',
    itemId: 'i1',
    iucId: 'pc',
    ipmCompanyId: null,
    ipmBranchId: null,
    ipmKeyMrp: -1,
    ipmKeySp: -1,
    ipmEffectiveFrom: '2026-01-01',
    ipmEffectiveTo: '9999-12-31',
    ipmIsDeleted: false,
    a: D(118),
    b: D(129.8),
    c: D(0),
    d: D(0),
    aWot: D(100),
    bWot: D(0),
    cWot: D(0),
    dWot: D(0),
    max: D(150),
    min: D(110),
    cost: D(90),
    costWot: D(76.27),
    ...over,
  };
}

const INCL18 = { withGst: true, inclTax: true, taxPerc: D(18) };
const EXCL18 = { withGst: false, inclTax: true, taxPerc: D(18) };
const LEVELS: PriceLevel[] = [
  { id: 1, name: 'Whole Sale', short: 'WS', letter: 'A' },
  { id: 2, name: 'Retail', short: 'RET', letter: 'B' },
];

function cell(over: Partial<UnitCell>): UnitCell {
  return {
    iucId: 'pc',
    unitName: 'Pc',
    factor: '1',
    role: 'BASE',
    mrp: null,
    levels: { '1': null, '2': null },
    cust: null,
    custOwn: false,
    changed: {},
    aheadLevels: [],
    ...over,
  };
}

describe('units (Q27, Q52, Q53)', () => {
  it('TWO: the Def unit and the base, bigger first', () => {
    const def = { ...box, isDefault: true };
    const picked = pickUnits([pc, def, kg], 'TWO');
    expect(picked.map((p) => [p.unit.unitName, p.role])).toEqual([
      ['Box', 'FIRST'],
      ['Pc', 'BASE'],
    ]);
    expect(unitsTextOf(picked)).toBe('Box 24 · Pc');
  });

  it('TWO when Def is the base: the is-Big unit, else the biggest', () => {
    const base = { ...pc, isDefault: true };
    expect(pickUnits([base, box, kg], 'TWO').map((p) => p.unit.unitName)).toEqual(['Box', 'Pc']);
    const notBig = { ...box, isBig: false };
    const crate = unit({ iucId: 'cr', unitName: 'Crate', factor: D(48), slno: 4 });
    expect(pickUnits([base, notBig, crate], 'TWO').map((p) => [p.unit.unitName, p.role])).toEqual([
      ['Crate', 'OTHER'],
      ['Pc', 'BASE'],
    ]);
  });

  it('one unit only; FIRST (no Def = base); BASE; EVERY', () => {
    expect(pickUnits([pc], 'TWO').map((p) => p.unit.unitName)).toEqual(['Pc']);
    expect(pickUnits([pc, box], 'FIRST').map((p) => p.unit.unitName)).toEqual(['Pc']);
    expect(pickUnits([pc, { ...box, isDefault: true }], 'FIRST').map((p) => p.unit.unitName)).toEqual(['Box']);
    expect(pickUnits([pc, box], 'BASE').map((p) => p.unit.unitName)).toEqual(['Pc']);
    expect(pickUnits([kg, pc, box], 'EVERY').map((p) => p.unit.unitName)).toEqual(['Box', 'Pc', 'Kg']);
    expect(pickUnits([], 'TWO')).toEqual([]);
  });

  it('no unit ticked base: the factor-1 unit is the base', () => {
    const p = { ...pc, isBase: false };
    expect(pickUnits([box, p], 'BASE')[0].unit.unitName).toBe('Pc');
  });
});

describe('prices (decision 5)', () => {
  it('the legacy level CASE 1–7', () => {
    const r = priceRow({ c: D(3), d: D(4) });
    expect([1, 2, 3, 4, 5, 6, 7, 99].map((l) => priceForLevelDec(r, l).toString())).toEqual([
      '118', '129.8', '3', '4', '150', '110', '90', '118',
    ]);
  });

  it('with GST: the stored incl price; without: the _wot column, else derived', () => {
    const r = priceRow();
    expect(levelPrice(r, 1, INCL18)?.toFixed(2)).toBe('118.00');
    expect(levelPrice(r, 1, EXCL18)?.toFixed(2)).toBe('100.00');
    expect(levelPrice(r, 2, EXCL18)?.toFixed(2)).toBe('110.00'); // 129.8 / 1.18
    expect(levelPrice(r, 3, INCL18)).toBeNull();
    const excl = { withGst: true, inclTax: false, taxPerc: D(5) };
    expect(levelPrice(priceRow({ a: D(100) }), 1, excl)?.toFixed(2)).toBe('105.00');
  });

  it('the customer rate: level less own discount, then a slab below it at qty 1', () => {
    const r = priceRow();
    const none = custRateOf({ row: r, level: 1, discQty: null, rankedSlabs: [], applyQtyPrices: true, footing: INCL18 });
    expect(none.price?.toFixed(2)).toBe('118.00');
    expect(none.own).toBe(false);
    const own = custRateOf({ row: r, level: 2, discQty: D(4.8), rankedSlabs: [], applyQtyPrices: true, footing: INCL18 });
    expect(own.price?.toFixed(2)).toBe('125.00');
    expect(own.own).toBe(true);
    const lvl5 = custRateOf({ row: r, level: 5, discQty: D(10), rankedSlabs: [], applyQtyPrices: true, footing: INCL18 });
    expect(lvl5.price?.toFixed(2)).toBe('150.00'); // the discount is only off 1–4
    const slab: QtySlab = {
      iqpId: 's', companyId: null, branchId: null, partyId: 'cu1', priceLevel: null,
      fromQty: D(1), toQty: null, priceMode: 'P', discPct: D(10), flatOff: null, price: null,
      isTaxIncl: true, effectiveFrom: '2026-01-01', effectiveTo: null, isActive: true,
    };
    const party = custRateOf({ row: r, level: 1, discQty: null, rankedSlabs: [slab], applyQtyPrices: true, footing: INCL18 });
    expect(party.price?.toFixed(2)).toBe('106.20');
    expect(party.own).toBe(true);
    const off = custRateOf({ row: r, level: 1, discQty: null, rankedSlabs: [slab], applyQtyPrices: false, footing: INCL18 });
    expect(off.price?.toFixed(2)).toBe('118.00');
  });

  it('review N6: no discount and no slab = the level column to the paisa (stored _wot without GST)', () => {
    // 154 incl 18% derives 130.51; the stored wot says 130.50 — the level column prints the stored one.
    const r = priceRow({ a: D(154), aWot: D(130.5) });
    const level = levelPrice(r, 1, EXCL18);
    expect(level?.toFixed(2)).toBe('130.50');
    const plain = custRateOf({ row: r, level: 1, discQty: null, rankedSlabs: [], applyQtyPrices: true, footing: EXCL18 });
    expect(plain.price?.toFixed(2)).toBe(level?.toFixed(2));
    expect(plain.own).toBe(false);
    const zeroDisc = custRateOf({ row: r, level: 1, discQty: D(0), rankedSlabs: [], applyQtyPrices: true, footing: EXCL18 });
    expect(zeroDisc.price?.toFixed(2)).toBe('130.50');
    // with GST the stored incl price, as before
    expect(custRateOf({ row: r, level: 1, discQty: null, rankedSlabs: [], applyQtyPrices: true, footing: INCL18 }).price?.toFixed(2)).toBe('154.00');
    // a discount still works from the stored incl price (154 - 4 = 150 → 127.12 without GST)
    const own = custRateOf({ row: r, level: 1, discQty: D(4), rankedSlabs: [], applyQtyPrices: true, footing: EXCL18 });
    expect(own.price?.toFixed(2)).toBe('127.12');
    expect(own.own).toBe(true);
    // no price at the level: null, not own
    expect(custRateOf({ row: r, level: 3, discQty: null, rankedSlabs: [], applyQtyPrices: true, footing: EXCL18 })).toEqual({
      price: null,
      own: false,
      slab: null,
    });
  });

  it('qty offers: the slabs past qty 1 that lower the price', () => {
    const s = (from: number, to: number | null, pct: number): QtySlab => ({
      iqpId: `s${from}`, companyId: null, branchId: null, partyId: null, priceLevel: 1,
      fromQty: D(from), toQty: to === null ? null : D(to), priceMode: 'P', discPct: D(pct), flatOff: null,
      price: null, isTaxIncl: true, effectiveFrom: '2026-01-01', effectiveTo: null, isActive: true,
    });
    expect(qtyOffersOf(D(100), [s(12, 24, 5), s(24, null, 10), s(1, 12, 0)], 'Pc', INCL18)).toEqual([
      'Pc 12 – 24: 95.00',
      'Pc 24+: 90.00',
    ]);
  });

  it('ahead: a later headline row that changes a level', () => {
    const now = priceRow({ ipmEffectiveTo: '2026-12-19' }); // a schedule closes the row before it
    const later = priceRow({ ipmId: 'p2', ipmEffectiveFrom: '2026-12-20', a: D(120) });
    expect(aheadOf([now, later], '2026-12-14', SCOPE, [1, 2], INCL18)).toEqual([
      { levelId: 1, from: '2026-12-20', price: '120.00' },
    ]);
    expect(aheadOf([priceRow()], '2026-12-14', SCOPE, [1, 2], INCL18)).toEqual([]);
    const same = priceRow({ ipmId: 'p3', ipmEffectiveFrom: '2026-12-20' });
    expect(aheadOf([now, same], '2026-12-14', SCOPE, [1, 2], INCL18)).toEqual([]);
  });
});

describe('chips and paper lines (Q9, Q29, Q52, Q55)', () => {
  it('NO PRICE when the list\'s rate has none; else NO <level> / NO <unit> PRICE', () => {
    expect(chipsOf([cell({})], LEVELS, [1, 2])).toEqual({ chips: ['NO PRICE'], noPrice: true });
    const units = [
      cell({ iucId: 'box', unitName: 'Box', role: 'FIRST', levels: { '1': null, '2': null } }),
      cell({ levels: { '1': '16.50', '2': null } }),
    ];
    expect(chipsOf(units, LEVELS, [1, 2])).toEqual({ chips: ['NO RET PRICE', 'NO BOX PRICE'], noPrice: false });
    expect(chipsOf(units, LEVELS, ['cust']).noPrice).toBe(true);
  });

  it('one line per rate: "(Box) 396.00, (Pc) 16.50"; one unit = the bare price', () => {
    const units = [
      cell({ iucId: 'box', unitName: 'Box', role: 'FIRST', levels: { '1': '396.00' }, mrp: '480.00' }),
      cell({ levels: { '1': '16.50' }, mrp: '20.00' }),
    ];
    expect(rateLine(units, 1, 'LEAVE_OUT')).toBe('(Box) 396.00, (Pc) 16.50');
    expect(rateLine([units[1]], 1, 'LEAVE_OUT')).toBe('16.50');
    expect(rateLine([cell({ unitName: 'Box' }), units[1]], 1, 'LEAVE_OUT')).toBe('(Pc) 16.50');
    expect(rateLine([cell({})], 1, 'ASK_US')).toBe('Ask us');
    expect(rateLine([cell({})], 1, 'LEAVE_OUT')).toBe('');
    expect(paperMrp(units)).toBe('20.00');
  });

  it('staff quantities print a true minus', () => {
    expect(qtyWithUnit('-12', 'Pc')).toBe('-12 Pc'); // print-safe: no U+2212 in the engine's fonts
    expect(printStarText([1, 3])).toBe('*1 *3');
    expect(printStarText([])).toBe('');
    expect(qtyWithUnit('4.5', null)).toBe('4.5');
  });
});

describe('Compact two halves (Q64)', () => {
  const items = (n: number, group = 'G'): CompactLine[] => [
    { kind: 'GROUP', name: group, star: '', rate: '', mrp: '' },
    ...Array.from({ length: n }, (_, i) => ({ kind: 'ITEM' as const, name: `${group}${i + 1}`, star: '', rate: '1.00', mrp: '' })),
  ];

  it('down the left half, then the right; the last page evened', () => {
    const rows = pairCompact(items(9), 54, 62);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({ page_no: 1, line_no: 1, left_kind: 'GROUP', right_name: 'G5' });
    expect(rows[4]).toMatchObject({ left_name: 'G4', right_name: 'G9' });
  });

  it('a heading never sits alone at the foot of a half', () => {
    const lines = [...items(3, 'A'), ...items(3, 'B')]; // 8 lines, cap 4 → left would end on heading B
    const rows = pairCompact(lines, 4, 4);
    const left = rows.filter((r) => r.page_no === 1).map((r) => r.left_name);
    expect(left[left.length - 1]).not.toBe('B');
    expect(rows.flatMap((r) => [r.left_name, r.right_name]).filter(Boolean)).toHaveLength(8);
  });

  it('page 1 holds lines_first a half, later pages lines_per_half', () => {
    const rows = pairCompact(items(29), 5, 10); // 30 lines: page 1 = 10, page 2 = 20
    expect(rows.filter((r) => r.page_no === 1)).toHaveLength(5);
    expect(rows.filter((r) => r.page_no === 2)).toHaveLength(10);
    expect(Math.max(...rows.map((r) => r.page_no))).toBe(2);
  });
});

describe('templates (Q49) and valid until', () => {
  it('keeps the run\'s choices, drops company / branch / As on / a Changed-since date', () => {
    const r = checkTemplateChoices({
      companyId: CO,
      branchId: BR,
      asOn: '2026-12-14',
      customerId: null,
      units: 'TWO',
      stock: true,
      groupIds: ['019c8ea6-19e9-78a8-b15f-749e1cde7292'],
      changedSince: { mode: 'DATE', date: '2026-12-01' },
      validUntilDays: 7,
      print: { tamil: null, schemes: true },
    });
    expect(r).toEqual({
      ok: true,
      choices: {
        v: 1,
        customerId: null,
        units: 'TWO',
        stock: true,
        groupIds: ['019c8ea6-19e9-78a8-b15f-749e1cde7292'],
        changedSince: { mode: 'DATE' },
        validUntilDays: 7,
        print: { tamil: null, schemes: true },
      },
    });
  });

  it('an unknown key or a wrong value is not readable', () => {
    expect(checkTemplateChoices({ colour: 'red' })).toMatchObject({ ok: false, field: 'choices.colour' });
    expect(checkTemplateChoices({ units: 'ALL' })).toMatchObject({ ok: false, field: 'choices.units' });
    expect(checkTemplateChoices({ columns: { cost: true } })).toMatchObject({ ok: false, field: 'choices.columns.cost' });
    expect(checkTemplateChoices({ groupIds: ['x'] })).toMatchObject({ ok: false });
    expect(checkTemplateChoices([1])).toMatchObject({ ok: false, field: 'choices' });
  });

  it('valid until as days after As on, and its line', () => {
    expect(validUntilDaysOf('2026-12-14', '2026-12-31')).toBe(17);
    expect(validUntilDaysOf('2026-12-14', null)).toBeNull();
    expect(validUntilText('2026-12-31')).toBe('Valid until 31/12/2026');
    expect(validUntilText(null)).toBe('Rates may change without notice');
  });
});

describe('order, tiles, paging, rights', () => {
  const row = (over: Partial<PriceListRow>): PriceListRow => ({
    rowKey: 'r', itemId: 'r', code: null, name: 'x', nameTa: null, groupKey: 'g', groupName: 'G',
    unitsText: 'Pc', units: [cell({ cost: '9.00', min: '10.00' })], gstPerc: '18', offerChip: null,
    offers: [], schemeNos: [], chips: [], noPrice: false, changed: false, ahead: false, stock: null,
    ...over,
  });

  it('group sort, then item sort order, then name; (No group) last', () => {
    const g = (key: string, sort: number | null, name = key) => ({ key, name, sort });
    const a = { group: g('a', 2), sortOrder: 1, name: 'Zeta' };
    const b = { group: g('b', 1), sortOrder: 9, name: 'Alpha' };
    const none = { group: g('NONE', null, '(No group)'), sortOrder: 0, name: 'Aaa' };
    expect([a, none, b].sort((x, y) => compareRows(x, y, 'GROUP')).map((r) => r.name)).toEqual(['Alpha', 'Zeta', 'Aaa']);
    expect([a, none, b].sort((x, y) => compareRows(x, y, 'NONE')).map((r) => r.name)).toEqual(['Aaa', 'Alpha', 'Zeta']);
  });

  it('tiles filter and Find over code, name and Tamil name', () => {
    const rows = [
      row({ itemId: '1', name: 'Sugar', noPrice: true }),
      row({ itemId: '2', name: 'Salt', code: 'SL1', schemeNos: [1] }),
      row({ itemId: '3', name: 'Oil', nameTa: 'எண்ணெய்', stock: { inHand: '1', ordered: '3', available: '-2', unit: 'Pc' } }),
    ];
    expect(filterRows(rows, 'NO_PRICE', '').map((r) => r.itemId)).toEqual(['1']);
    expect(filterRows(rows, 'SCHEMES', '').map((r) => r.itemId)).toEqual(['2']);
    expect(filterRows(rows, 'SHORT', '').map((r) => r.itemId)).toEqual(['3']);
    expect(filterRows(rows, 'ALL', 'sl1').map((r) => r.itemId)).toEqual(['2']);
    expect(filterRows(rows, 'ALL', 'எண்').map((r) => r.itemId)).toEqual(['3']);
  });

  it('paging caps the limit at 500', () => {
    const list = Array.from({ length: 1200 }, (_, i) => i);
    expect(pageOf(list, 3, 1000)).toMatchObject({ page: 3, limit: 500, total: 1200 });
    expect(pageOf(list, 3, 1000).slice).toHaveLength(200);
  });

  it('without OVERRIDE, cost and min leave the row', () => {
    const out = withoutCost(row({}));
    expect(out.units[0]).not.toHaveProperty('cost');
    expect(out.units[0]).not.toHaveProperty('min');
  });
});

describe('buildRun (steps 4–10)', () => {
  const product = (id: string, name: string, over: Partial<ProductRow> = {}): ProductRow => ({
    item_id: id, item_code: null, item_name_en: name, item_name_ta: null, item_group_id: 'g1',
    item_brand_id: null, item_category_id: null, item_section_id: null, item_sort_order: null,
    item_is_service: false, item_incl_tax: true, itg_name: 'Grocery', itg_sort: 1, brand_name: null,
    brand_sort: null, category_name: null, category_sort: null, ...over,
  });
  const urow = (item: string, iuc: string, name: string, factor: number, base: boolean, def = false): UnitRow => ({
    iuc_id: iuc, iuc_item_id: item, iuc_to_base_factor: factor, iuc_unit_slno: base ? 1 : 2,
    iuc_is_default_unit: def, iuc_is_base_unit: base, iuc_is_big_unit: !base, unit_name: name,
  });
  const prow = (item: string, iuc: string, a: number, b: number): PriceDbRow => ({
    ipm_id: `p-${iuc}`, ipm_item_id: item, ipm_uc_unit_id: iuc, ipm_company_id: null, ipm_branch_id: null,
    ipm_key_mrp: -1, ipm_key_sp: -1, ipm_effective_from: '2026-01-01', ipm_effective_to: '9999-12-31',
    ipm_is_deleted: false, ipm_sales_price_a: a, ipm_sales_price_b: b, ipm_sales_price_c: 0, ipm_sales_price_d: 0,
    ipm_price_a_wot: 0, ipm_price_b_wot: 0, ipm_price_c_wot: 0, ipm_price_d_wot: 0, ipm_max_price: b + 5,
    ipm_min_price: 0, ipm_cost_price: a - 5, ipm_cost_wot: 0,
  });
  const choices: RunChoices = {
    companyId: CO, branchId: BR, asOn: '2026-12-14', customerId: null, units: 'TWO', paper: 'STANDARD',
    stock: true, groupIds: [], brandIds: [], categoryIds: [], groupBy: 'GROUP', priceListOnly: true,
    godownId: null, withGst: true, noPrice: 'LEAVE_OUT', changedSince: { mode: 'NONE', date: null },
    onlyChanged: false, columns: { mrp: true, gst: false, offers: true, costMin: false }, paperLevelIds: null,
    compactLevelId: null, print: { qtyOffers: true, schemes: true, itemCode: false, newPagePerGroup: false, tamil: null },
    greeting: null, message: null, validUntil: null, templateId: null,
  };
  const input = (over: Partial<BuildInput> = {}): BuildInput => ({
    choices,
    onLevels: LEVELS,
    levelNames: new Map([[1, 'Whole Sale'], [2, 'Retail']]),
    products: [product('i2', 'Tea'), product('i1', 'Biscuit')],
    units: [urow('i1', 'i1pc', 'Pc', 1, true), urow('i1', 'i1box', 'Box', 24, false, true), urow('i2', 'i2pc', 'Pc', 1, true)],
    prices: [prow('i1', 'i1pc', 16.5, 18), prow('i1', 'i1box', 396, 420)],
    taxPerc: new Map([['i1', D(18)], ['i2', D(5)]]),
    customer: null,
    custDisc: new Map(),
    slabs: [],
    applyQtyPrices: true,
    changes: null,
    inHand: new Map([['i1', D(10)]]),
    ordered: new Map([['i1', D(25)]]),
    schemes: [],
    ...over,
  });

  it('one row per product, A–Z in the group, units bigger first, chips and stock', () => {
    const built = buildRun(input());
    expect(built.rows.map((r) => r.name)).toEqual(['Biscuit', 'Tea']);
    const biscuit = built.rows[0];
    expect(biscuit.unitsText).toBe('Box 24 · Pc');
    expect(biscuit.units.map((u) => [u.unitName, u.role, u.levels['1'], u.levels['2'], u.mrp])).toEqual([
      ['Box', 'FIRST', '396.00', '420.00', '425.00'],
      ['Pc', 'BASE', '16.50', '18.00', '23.00'],
    ]);
    expect(biscuit.stock).toEqual({ inHand: '10', ordered: '25', available: '-15', unit: 'Pc' });
    expect(built.rows[1]).toMatchObject({ noPrice: true, chips: ['NO PRICE'] });
    expect(built.groups).toEqual([{ key: 'g1', name: 'Grocery', count: 2 }]);
  });

  it('a customer: their level\'s rate, own when cust_item_rates discounts it', () => {
    const built = buildRun(
      input({
        choices: { ...choices, customerId: 'cu1' },
        customer: { id: 'cu1', level: 2, groupId: '', areaId: '', cityId: '' },
        custDisc: new Map([['p-i1pc', D(1)]]),
      }),
    );
    const pcCell = built.rows[0].units[1];
    expect(pcCell).toMatchObject({ cust: '17.00', custOwn: true });
    expect(built.rows[0].units[0]).toMatchObject({ cust: '420.00', custOwn: false });
  });

  it('only changed: the changed products stay, UP / DOWN per level', () => {
    const built = buildRun(
      input({
        choices: { ...choices, onlyChanged: true, changedSince: { mode: 'DATE', date: '2026-12-01' } },
        changes: [{ ipcl_item_id: 'i1', ipcl_unit_id: 'i1pc', ipcl_before: { ipm_sales_price_a: 15, ipm_sales_price_b: 18 } }],
      }),
    );
    expect(built.rows.map((r) => r.name)).toEqual(['Biscuit']);
    expect(built.rows[0].units[1].changed).toEqual({ '1': 'UP' });
  });
});

describe('review N5 ("dont show cost price"): a Cost / Min customer rate', () => {
  it('level 7 = COST_LEVEL, 6 = MIN_LEVEL, every other level shows', () => {
    expect(custRateHiddenReason(7)).toBe('COST_LEVEL');
    expect(custRateHiddenReason(6)).toBe('MIN_LEVEL');
    expect([1, 2, 3, 4, 5, null, undefined].map((l) => custRateHiddenReason(l))).toEqual([null, null, null, null, null, null, null]);
  });

  it('the customer level: own, else sales.default_price_level (6 / 7 too), else the first level', () => {
    expect(customerLevelOf(2, 7, 1)).toBe(2);
    expect(customerLevelOf(null, 7, 1)).toBe(7);
    expect(custRateHiddenReason(customerLevelOf(null, 7, 1))).toBe('COST_LEVEL');
    expect(custRateHiddenReason(customerLevelOf(undefined, 6, 1))).toBe('MIN_LEVEL');
    expect(customerLevelOf(null, null, 2)).toBe(2);
    // 0 = not set (the bill reads it so): the default level
    expect(customerLevelOf(0, 7, 1)).toBe(7);
    expect(customerLevelOf(0, null, 2)).toBe(2);
  });

  it('withoutCustRate: cust null + custHidden on every unit, the qty offers dropped, the levels kept', () => {
    const row: PriceListRow = {
      rowKey: 'i1', itemId: 'i1', code: null, name: 'P', nameTa: null, groupKey: 'g', groupName: 'G', unitsText: 'Pc',
      units: [
        { iucId: 'pc', unitName: 'Pc', factor: '1', role: 'BASE', mrp: '20.00', levels: { '1': '16.50' }, cust: '12.00', custOwn: true, cost: '12.00', min: '15.00', changed: {}, aheadLevels: [] },
      ],
      gstPerc: '18', offerChip: 'QTY', offers: [{ levelId: 7, text: 'Pc 12+: 11.40' }], schemeNos: [], chips: [], noPrice: false, changed: false, ahead: false, stock: null,
    };
    const out = withoutCustRate(withoutCost(row));
    expect(out.units[0]).toMatchObject({ cust: null, custHidden: true, custOwn: true, levels: { '1': '16.50' } });
    expect(out.units[0]).not.toHaveProperty('cost');
    expect(out.offers).toEqual([]);
    expect(out.offerChip).toBeNull();
    expect(JSON.stringify(out)).not.toContain('12.00');
    expect(row.units[0].cust).toBe('12.00'); // the stored run is not touched
  });
});
