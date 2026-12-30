import { Prisma } from '@prisma/client';
import { matchHeaders } from 'src/common/master-import/import-columns';
import type { ImportSheetRow, RawCell } from 'src/common/master-import/import-types';
import { setErrorWording } from 'src/common/error-wording/error-wording';
import { itemColumns } from './item-import.columns';
import { resolveItemDefaults } from './item-import.defaults';
import type { ItemImportHolders, ItemImportMasters } from './item-import.lookups';
import { numberLimit } from './item-import.limits';
import { matchMaster, matchTax } from './item-import.lookups';
import { NEW_MASTER_ID } from './item-import.new-masters';
import { checkItemRow, newRowMemory, tipText, type ItemRowContext } from './item-import.rows';

const D = (v: number) => new Prisma.Decimal(v);
const COMPANY = '00000000-0000-4000-8000-000000000001';
const BRANCH = '00000000-0000-4000-8000-000000000002';

const masters: ItemImportMasters = {
  units: [
    { id: 'u-pcs', name: 'PCS', others: ['pcs', 'PCS'], decimals: 0 },
    { id: 'u-box1', name: 'Box', others: ['Box', 'BOX'], decimals: 0 },
    { id: 'u-box2', name: 'BOX', others: [null, 'BAG'], decimals: 1 },
    { id: 'u-case', name: 'CASE', others: [null, 'CS'], decimals: 0 },
    { id: 'u-dz', name: 'DZ', others: [null, 'DOZ'], decimals: 0 },
  ],
  groups: [{ id: 'g-masala', name: 'Masala Items', others: [null, 'MAS'], taxId: 't-5', hsn: '0910', unitId: null, presetId: null }],
  brands: [{ id: 'b-25', name: '25', others: [] }],
  categories: [],
  sections: [],
  taxes: [
    { id: 't-0', name: 'GST 0%', others: ['GST0'], rate: D(0), cessPerc: D(0), cessQty: D(0) },
    { id: 't-nil', name: 'Nil Rated', others: ['NIL'], rate: D(0), cessPerc: D(0), cessQty: D(0) },
    { id: 't-5', name: 'GST 5%', others: ['GST5'], rate: D(5), cessPerc: D(0), cessQty: D(0) },
    { id: 't-12', name: 'GST 12%', others: ['GST12'], rate: D(12), cessPerc: D(0), cessQty: D(0) },
    { id: 't-18', name: 'GST 18%', others: ['GST18'], rate: D(18), cessPerc: D(0), cessQty: D(0) },
  ],
  presets: [{ id: 'p-plain', name: 'Plain stock', others: ['NONE'], code: 'NONE' }],
  suppliers: [],
  godowns: [
    { id: 'gd-main', name: 'Main Godown', others: [] },
    { id: 'gd-wh', name: 'Warehouse', others: [] },
  ],
  designs: [
    { id: 'd-1', name: 'Item 50 x 25', others: [] },
    { id: 'd-2', name: 'Twin', others: [] },
    { id: 'd-3', name: 'Twin', others: [] },
  ],
};

const levels = [
  { slot: 'a', id: 1, name: 'Whole Sale', short: 'WS', on: true },
  { slot: 'b', id: 2, name: 'Retail', short: 'RET', on: true },
  { slot: 'c', id: 3, name: 'Bulk Whole Sale', short: 'BWH', on: false },
  { slot: 'd', id: 4, name: 'Hotel', short: 'HOT', on: false },
];
const specs = itemColumns({ formFields: [], levels, skipMrp: false });

/** The live columns on 29-12. */
const limits = new Map([
  ...['iuc_unit_factor', 'iuc_to_base_factor', 'iuc_uom_weight', 'ipm_max_price', 'ipm_cost_price', 'ipm_cost_wot'].map(
    (name) => [name, numberLimit(18, 6)] as const,
  ),
  ...['a', 'b'].map((slot) => [`ipm_price_${slot}_markup_perc`, numberLimit(9, 3)] as const),
  ...['ir_min_level', 'ir_max_level', 'ir_reorder_level', 'ir_reorder_qty'].map((name) => [name, numberLimit(15, 4)] as const),
  ['item_packing_charge', numberLimit(18, 4)] as const,
]);

const noHolders = (): ItemImportHolders => ({ names: new Map(), codes: new Map(), skus: new Map(), barcodes: new Map() });

function context(headers: string[], over: Partial<ItemRowContext> = {}, template: Record<string, unknown> | null = null): ItemRowContext {
  const match = matchHeaders(headers, specs);
  const cellIndex = new Map<string, number>();
  for (const [index, spec] of match.byIndex) cellIndex.set(spec.key, index);
  return {
    companyId: COMPANY,
    branchId: BRANCH,
    specs,
    cellIndex,
    masters,
    defaults: resolveItemDefaults({ json: template, source: 'BRANCH', masters }),
    limits,
    switchedOff: { GROUP: new Set(['old group']), BRAND: new Set(['old brand']) },
    holders: noHolders(),
    levels: levels.filter((l) => l.on),
    skipMrp: false,
    belowCost: 'warning',
    hsn: { mode: 'WARN', minDigits: 0, inList: new Set(['0910', '19053100']) },
    ...over,
  };
}
const rowOf = (rowNo: number, cells: RawCell[]): ImportSheetRow => ({
  rowNo,
  cells: new Map(cells.map((cell, index) => [index, cell] as const).filter(([, cell]) => cell !== null && cell !== '')),
});

/** The rev 3 file: Item block, then Unit 1 / 2 / 3 (biggest first), then a few MORE columns (R3-9). */
const HEADERS = [
  'Item name *', 'Item group', 'Brand', 'Tax', 'HSN code', 'Prices with tax?',
  'Unit 1', 'Unit 1 kg', 'Unit 1 barcode', 'Unit 1 cost', 'Unit 1 Whole Sale', 'Unit 1 Retail', 'Unit 1 MRP',
  'Unit 2', 'Unit 2 in one Unit 1', 'Unit 2 barcode', 'Unit 2 cost', 'Unit 2 Retail',
  'Unit 3', 'Unit 3 in one Unit 2', 'Unit 3 cost',
  'Cost with tax?', 'Default unit', 'Min qty', 'Reorder godown', 'Max qty',
];
/** One row's cells by header (the rest blank). */
const cellsOf = (values: Record<string, RawCell>): RawCell[] => {
  for (const key of Object.keys(values)) if (!HEADERS.includes(key)) throw new Error(`no header ${key}`);
  return HEADERS.map((header) => values[header] ?? null);
};
const item = (name: string, over: Record<string, RawCell> = {}): RawCell[] =>
  cellsOf({ 'Item name *': name, 'Item group': 'Masala Items', Brand: '25', Tax: 'GST 12%', 'HSN code': '19053100', 'Unit 1': 'PCS', ...over });
const test17 = (over: Record<string, RawCell> = {}) =>
  item('ZT-II test17', { 'Unit 1': 'BOX', 'Unit 1 kg': 50, 'Unit 2': 'DZ', 'Unit 2 in one Unit 1': 10, 'Unit 3': 'PCS', 'Unit 3 in one Unit 2': 12, 'Unit 1 cost': 60, 'Unit 1 Whole Sale': 70, 'Unit 1 Retail': 80, 'Unit 1 MRP': 120, ...over });
const check = (rowNo: number, cells: RawCell[], over: Partial<ItemRowContext> = {}, template: Record<string, unknown> | null = null) =>
  checkItemRow(rowOf(rowNo, cells), context(HEADERS, over, template), newRowMemory());
const pricesOf = (dto: Record<string, unknown> | null) => (dto?.prices ?? []) as Record<string, unknown>[];

describe('Item Import row check rev 3 (addendum 1: units biggest first, one price switch, Q42)', () => {
  beforeAll(() => setErrorWording([], null));

  it('matches a master by exact name, then case / spaces ignored, then alias; two hits = MANY', () => {
    expect(matchMaster('BOX', masters.units)).toMatchObject({ kind: 'OK', entry: { id: 'u-box2' } });
    expect(matchMaster('Box', masters.units)).toMatchObject({ kind: 'OK', entry: { id: 'u-box1' } });
    expect(matchMaster('box', masters.units)).toEqual({ kind: 'MANY', names: ['Box', 'BOX'] });
    expect(matchMaster('cs', masters.units)).toMatchObject({ kind: 'OK', entry: { id: 'u-case' } });
    expect(matchTax('18', masters.taxes)).toMatchObject({ kind: 'OK', entry: { id: 't-18' } });
    expect(matchTax('0%', masters.taxes)).toEqual({ kind: 'RATE_MANY', names: ['GST 0%', 'Nil Rated'] });
    expect(matchTax('12', masters.taxes)).toMatchObject({ kind: 'OK', entry: { id: 't-12' } });
    expect(matchTax('28', masters.taxes)).toEqual({ kind: 'NONE' });
  });

  it('test17 (acceptance): BOX 50 kg / DZ 10 / PCS 12, cost 60 → PCS the base, 120 / 12 / 1, DZ 6.00, PCS 0.50, no DZ / PCS selling prices', () => {
    const out = check(2, test17());
    expect(out.status).toBe('READY');
    expect(out.problems).toEqual([]);
    // Weights split down from Unit 1 (R3-2); costs worked out from the typed Unit 1 cost (Q42).
    expect([out.values.u2_weight, out.values.u3_weight]).toEqual(['5', '0.416667']);
    expect([out.values.u2_cost, out.values.u3_cost]).toEqual(['6.00', '0.50']);
    expect(out.filled).toMatchObject({ u2_weight: 'RULE', u3_weight: 'RULE', u2_cost: 'RULE', u3_cost: 'RULE', default_unit: 'CARD', price_with_tax: 'RULE', cost_with_tax: 'RULE' });
    expect([out.values.default_unit, out.values.price_with_tax, out.values.cost_with_tax]).toEqual(['PCS', 'Yes', 'Yes']);
    // Q42: a blank selling price, MRP or Min of DZ / PCS stays blank — nothing filled.
    for (const key of ['u2_price_a', 'u2_price_b', 'u2_mrp', 'u3_price_a', 'u3_price_b', 'u3_mrp', 'u2_min', 'u3_min']) {
      expect([key, out.values[key], out.filled[key]]).toEqual([key, undefined, undefined]);
    }
    // R3-14 tips: the worked cost says where it came from; each figure its other figure at the tax.
    expect(out.tips).toEqual({
      u1_cost: 'Without tax 53.57 at GST 12%.',
      u1_price_a: 'Without tax 62.50 at GST 12%.',
      u1_price_b: 'Without tax 71.43 at GST 12%.',
      u2_cost: 'Blank in the file: worked out from Unit 1 cost 60.00 ÷ 10.\nWithout tax 5.36 at GST 12%.',
      u3_cost: 'Blank in the file: worked out from Unit 1 cost 60.00 ÷ 120.\nWithout tax 0.45 at GST 12%.',
    });
    const dto = out.dto!;
    expect(dto).toMatchObject({ item_base_unit_id: 'u-pcs', item_default_tax_id: 't-12', item_stock_policy: 'NORMAL', item_default_barcode: null });
    expect(
      (dto.unit_conversions as Record<string, unknown>[]).map((r) => [r.iuc_unit_id, r.iuc_unit_slno, r.iuc_unit_factor, r.iuc_to_base_factor, r.iuc_uom_weight, r.iuc_is_base_unit, r.iuc_is_default_unit]),
    ).toEqual([
      ['u-box2', 1, 1, 120, 50, false, false],
      ['u-dz', 2, 10, 12, 5, false, false],
      ['u-pcs', 3, 12, 1, 0.416667, true, true],
    ]);
    const prices = pricesOf(dto);
    expect(prices.map((p) => [p.ipm_uc_unit_id, p.ipm_sl_no, p.ipm_cost_price, p.ipm_cost_wot, p.ipm_sales_price_a, p.ipm_price_a_wot, p.ipm_sales_price_b, p.ipm_price_b_wot, p.ipm_max_price, p.ipm_min_price])).toEqual([
      ['u-box2', 1, 60, 53.57, 70, 62.5, 80, 71.43, 120, 0],
      ['u-dz', 2, 6, 5.36, 0, 0, 0, 0, 0, 0],
      ['u-pcs', 3, 0.5, 0.45, 0, 0, 0, 0, 0, 0],
    ]);
    expect(prices[0]).toMatchObject({ ipm_price_a_markup_perc: 16.67, ipm_price_b_markup_perc: 33.34, ipm_profit_type: 'By User' });
    expect(dto.ean_codes).toEqual([]);
  });

  it('Q42: a typed cost wins; a blank one takes the nearest unit above with a typed cost, else below (×)', () => {
    // DZ typed 7: PCS is worked from DZ (the nearest above), BOX keeps its 60.
    const typedDz = check(3, test17({ 'Unit 2 in one Unit 1': 10, 'Unit 1 cost': 60, 'Unit 1 Whole Sale': null, 'Unit 1 Retail': null, 'Unit 1 MRP': null }).map((cell, index) => (HEADERS[index] === 'Unit 3 cost' ? null : HEADERS[index] === 'Unit 2 cost' ? 7 : cell)));
    expect([typedDz.values.u2_cost, typedDz.values.u3_cost, typedDz.filled.u2_cost, typedDz.filled.u3_cost]).toEqual(['7', '0.58', undefined, 'RULE']);
    expect(typedDz.tips.u3_cost).toBe('Blank in the file: worked out from Unit 2 cost 7.00 ÷ 12.\nWithout tax 0.52 at GST 12%.');
    // Prices with tax? No: the PCS cost 3.00 typed without tax; BOX worked UP (× 24), its tax figure worked out.
    const up = check(
      4,
      item('ZT-II Up', { 'Prices with tax?': 'No', 'Unit 1': 'BOX', 'Unit 2': 'PCS', 'Unit 2 in one Unit 1': 24, 'Unit 2 cost': 3, 'Unit 2 Retail': 4 }),
    );
    expect(up.status).toBe('READY');
    expect([up.values.u1_cost, up.filled.u1_cost, up.values.cost_with_tax, up.filled.cost_with_tax, up.filled.price_with_tax]).toEqual(['72.00', 'RULE', 'No', 'RULE', undefined]);
    expect(up.tips).toEqual({
      u1_cost: 'Blank in the file: worked out from Unit 2 cost 3.00 × 24.\nWith tax 80.64 at GST 12%.',
      u2_cost: 'With tax 3.36 at GST 12%.',
      u2_price_b: 'With tax 4.48 at GST 12%.',
    });
    expect(pricesOf(up.dto).map((p) => [p.ipm_uc_unit_id, p.ipm_cost_price, p.ipm_cost_wot, p.ipm_sales_price_b, p.ipm_price_b_wot])).toEqual([
      ['u-box2', 80.64, 72, 0, 0],
      ['u-pcs', 3.36, 3, 4.48, 4],
    ]);
    // Cost with tax? No under Prices with tax? Yes: the cost is w/o tax, the prices with tax.
    const mixed = check(5, item('ZT-II Mixed', { 'Cost with tax?': 'No', 'Unit 1 cost': 100, 'Unit 1 Retail': 140 }));
    expect(pricesOf(mixed.dto).map((p) => [p.ipm_cost_price, p.ipm_cost_wot, p.ipm_sales_price_b, p.ipm_price_b_wot])).toEqual([[112, 100, 140, 125]]);
    // A unit with no cost anywhere and no price: no price line for it.
    const bare = check(6, item('ZT-II No cost', { 'Unit 1': 'BOX', 'Unit 2': 'PCS', 'Unit 2 in one Unit 1': 24, 'Unit 1 Retail': 500 }));
    expect(pricesOf(bare.dto).map((p) => [p.ipm_uc_unit_id, p.ipm_cost_price, p.ipm_sales_price_b])).toEqual([['u-box2', 0, 500]]);
    expect(bare.values.u2_cost).toBeUndefined();
    // A bad switch is YES_NO and read as Yes.
    const badSwitch = check(7, item('ZT-II Switch', { 'Prices with tax?': 'Maybe', 'Unit 1 cost': 112 }));
    expect(badSwitch.problems.map((p) => `${p.code}:${p.field}`)).toEqual(['ITEM_IMPORT_YES_NO:price_with_tax']);
  });

  it('R3-6: one barcode cell per unit (commas); the main = the base unit\'s first code', () => {
    const out = check(8, item('ZT-II Codes', { 'Unit 1': 'BOX', 'Unit 1 barcode': 'B1, B2', 'Unit 2': 'PCS', 'Unit 2 in one Unit 1': 24, 'Unit 2 barcode': 'P1;P2' }));
    expect(out.status).toBe('READY');
    expect(out.dto).toMatchObject({ item_default_barcode: 'P1' });
    expect((out.dto!.ean_codes as Record<string, unknown>[]).map((e) => [e.ean_code, e.ean_unit_id, e.ean_is_default, e.ean_sl_no])).toEqual([
      ['P1', 'u-pcs', true, 1],
      ['B1', 'u-box2', false, 2],
      ['B2', 'u-box2', false, 3],
      ['P2', 'u-pcs', false, 4],
    ]);
    // No base code: the next unit up's first code is the main.
    const upOnly = check(9, item('ZT-II Box code', { 'Unit 1': 'BOX', 'Unit 1 barcode': 'B9', 'Unit 2': 'PCS', 'Unit 2 in one Unit 1': 24 }));
    expect(upOnly.dto).toMatchObject({ item_default_barcode: 'B9' });
    // The same code twice in a row is an error.
    const twice = check(10, item('ZT-II Twice', { 'Unit 1': 'BOX', 'Unit 1 barcode': '8901', 'Unit 2': 'PCS', 'Unit 2 in one Unit 1': 24, 'Unit 2 barcode': '8901' }));
    expect(twice.problems.map((p) => `${p.code}:${p.field}`)).toEqual(['ITEM_IMPORT_BARCODE_TWICE:u2_barcode']);
  });

  it('blanks take the template, then the group; a required blank without one is NO_DEFAULT', () => {
    const template = {
      item_group_id: 'g-masala',
      item_brand_id: 'b-25',
      item_stock_policy: 'MAKE_WHEN_SHORT',
      unit_conversions: [{ iuc_unit_id: 'u-pcs', iuc_is_base_unit: true, iuc_unit_factor: 1, iuc_to_base_factor: 1, iuc_unit_name: 'PCS' }],
    };
    const out = checkItemRow(rowOf(3, ['ZT-II Blank']), context(['Item name'], {}, template), newRowMemory());
    expect(out.status).toBe('READY');
    expect(out.filled).toMatchObject({ item_group_id: 'DEFAULT', item_default_tax_id: 'GROUP', item_hsn_code: 'GROUP', u1_unit: 'DEFAULT' });
    // Owner 29-12: a blank Brand is no brand, never the template's.
    expect([out.filled.item_brand_id, out.values.item_brand_id, out.dto!.item_brand_id]).toEqual([undefined, undefined, null]);
    // R3-8: no Stock policy column; always Normal.
    expect(out.filled.item_stock_policy).toBeUndefined();
    expect(out.dto).toMatchObject({ item_default_tax_id: 't-5', item_hsn_code: '0910', item_stock_policy: 'NORMAL' });
    expect(out.dto!.unit_conversions).toEqual([
      expect.objectContaining({ iuc_unit_id: 'u-pcs', iuc_is_base_unit: true, iuc_is_default_unit: true, iuc_unit_factor: 1, iuc_to_base_factor: 1, iuc_base_unit_id: 'u-pcs' }),
    ]);

    // A template with more units: its rows as stored (the name dropped), the base from its flag.
    const twoUnits = {
      ...template,
      unit_conversions: [
        { iuc_unit_id: 'u-box2', iuc_unit_slno: 1, iuc_unit_factor: 1, iuc_to_base_factor: 12, iuc_is_base_unit: false, iuc_unit_name: 'BOX' },
        { iuc_unit_id: 'u-pcs', iuc_unit_slno: 2, iuc_unit_factor: 12, iuc_to_base_factor: 1, iuc_is_base_unit: true, iuc_is_default_unit: true },
      ],
    };
    const multi = checkItemRow(rowOf(5, ['ZT-II Two']), context(['Item name'], {}, twoUnits), newRowMemory());
    expect(multi.values.u1_unit).toBe('BOX · PCS (base)');
    expect(multi.dto).toMatchObject({ item_base_unit_id: 'u-pcs' });
    expect(multi.dto!.unit_conversions).toEqual([
      { iuc_unit_id: 'u-box2', iuc_unit_slno: 1, iuc_unit_factor: 1, iuc_to_base_factor: 12, iuc_is_base_unit: false, iuc_base_unit_id: 'u-pcs' },
      { iuc_unit_id: 'u-pcs', iuc_unit_slno: 2, iuc_unit_factor: 12, iuc_to_base_factor: 1, iuc_is_base_unit: true, iuc_is_default_unit: true, iuc_base_unit_id: 'u-pcs' },
    ]);

    const bare = checkItemRow(rowOf(4, ['ZT-II Bare']), context(['Item name']), newRowMemory());
    expect(bare.status).toBe('ERROR');
    expect(bare.problems.map((p) => `${p.code}:${p.field}`)).toEqual([
      'ITEM_IMPORT_NO_DEFAULT:item_group_id',
      'ITEM_IMPORT_NO_DEFAULT:item_default_tax_id',
      'ITEM_IMPORT_NO_DEFAULT:item_hsn_code',
      'ITEM_IMPORT_NO_DEFAULT:u1_unit',
    ]);
    expect(bare.dto).toBeNull();
  });

  describe('a number its DB column cannot hold is the row\'s own ERROR (29-12: one bad row undoes the file)', () => {
    const item0 = (name: string, over: Record<string, RawCell>) => ({ 'Item name': name, 'Item group': 'Masala Items', Tax: 'GST 5%', 'HSN code': '0910', 'Unit 1': 'PCS', ...over });
    const wide = (cells: Record<string, RawCell>) => checkItemRow(rowOf(7, Object.values(cells)), context(Object.keys(cells)), newRowMemory());
    const errorsOf = (over: Record<string, RawCell>) =>
      wide(item0('ZT-II Big', over)).problems
        .filter((p) => p.severity === 'ERROR')
        .map((p) => [p.code.replace('ITEM_IMPORT_', ''), p.field, p.params?.max, p.params?.value]);
    const units = { 'Unit 1': 'BOX', 'Unit 2': 'DZ', 'Unit 2 in one Unit 1': 10 };

    it.each<[string, Record<string, RawCell>, string, string, string]>([
      ['packing charge', { 'Packing charge': '1' + '0'.repeat(25) }, 'item_packing_charge', '99999999999999.9', '1' + '0'.repeat(25)],
      ['a whole number', { 'Display order': 3e9 }, 'item_sort_order', '2147483647', '3000000000'],
      ['cost', { 'Unit 1 cost': 1e12 }, 'u1_cost', '999999999999.99', '1000000000000'],
      ['level price', { 'Unit 1 Retail': 1e12 }, 'u1_price_b', '999999999999.99', '1000000000000'],
      ['MRP', { 'Unit 1 MRP': 1e12 }, 'u1_mrp', '999999999999.99', '1000000000000'],
      ['Min price', { 'Unit 1 min price': 1e12 }, 'u1_min', '999999999999.99', '1000000000000'],
      ['weight', { 'Unit 1 kg': 1e12 }, 'u1_weight', '999999999999.999', '1000000000000'],
      ['count', { ...units, 'Unit 2 in one Unit 1': 1e12 }, 'u2_count', '999999999999.999', '1000000000000'],
      ['counts multiplied', { ...units, 'Unit 2 in one Unit 1': 1e6, 'Unit 3': 'PCS', 'Unit 3 in one Unit 2': 1e6 }, 'u3_count', '999999', '1000000'],
      ['weight worked up', { ...units, 'Unit 2 kg': 2e11 }, 'u1_weight', '999999999999.999', '2000000000000'],
      ['cost worked up', { ...units, 'Unit 2 cost': 2e11 }, 'u1_cost', '999999999999.99', '2000000000000.00'],
      ['cost without tax: its with-tax figure', { 'Prices with tax?': 'No', 'Unit 1 cost': 98e10 }, 'u1_cost', '952380952380.94', '980000000000'],
    ])('%s', (_what, over, field, max, value) => {
      expect(errorsOf(over)).toEqual([['NUMBER_RANGE', field, max, value]]);
    });

    it('the reorder figures, and a Min with no Max (saved as 0, which the save refuses)', () => {
      const ro = { 'Reorder godown': 'Main Godown' };
      expect(errorsOf({ ...ro, 'Min qty': 1, 'Max qty': 1e11 })).toEqual([['NUMBER_RANGE', 'ro_max', '99999999999.999', '100000000000']]);
      expect(errorsOf({ ...ro, 'Reorder qty': 1e11 })).toEqual([['NUMBER_RANGE', 'ro_qty', '99999999999.999', '100000000000']]);
      expect(errorsOf({ ...ro, 'Min qty': 5 })).toEqual([['REORDER_MIN_MAX', 'ro_min', '0', undefined]]);
    });

    it('a price over 999999 % above its cost: the markup does not fit', () => {
      const out = wide(item0('ZT-II Markup', { 'Unit 1 cost': 0.01, 'Unit 1 Retail': 150 }));
      expect(out.problems.map((p) => `${p.severity} ${p.field} ${p.line}`)).toEqual([
        'ERROR u1_price_b Unit 1 Retail 150 is more than 999999 % above the cost 0.01.',
      ]);
    });

    it('the biggest figures that fit are READY and saved as typed', () => {
      const out = wide(item0('ZT-II Fits', { 'Unit 1 cost': 999999999999.99, 'Packing charge': 99999999999999.9 }));
      expect([out.status, out.problems]).toEqual(['READY', []]);
      expect(out.dto).toMatchObject({ item_packing_charge: 99999999999999.9, prices: [{ ipm_cost_price: 999999999999.99 }] });
    });
  });

  describe('a new group or brand (owner 29-12)', () => {
    const problemsOf = (over: Record<string, RawCell>) => {
      const out = check(7, item('ZT-II New', over));
      return { out, lines: out.problems.map((p) => `${p.severity} ${p.code} ${p.line}`) };
    };

    it('is a warning in the owner\'s words, and the row keeps a placeholder id', () => {
      const { out, lines } = problemsOf({ Brand: '  Aachi   Foods ' });
      expect(lines).toEqual([
        "WARNING ITEM_IMPORT_NEW_BRAND Brand 'Aachi Foods' does not exist. It will be created after approval.",
      ]);
      expect([out.status, out.ticked, out.marks.item_brand_id]).toEqual(['WARNING', true, 'WARNING']);
      expect(out.newMasters).toEqual([{ kind: 'BRAND', key: 'aachi foods', name: 'Aachi Foods' }]);
      expect(out.dto).toMatchObject({ item_brand_id: NEW_MASTER_ID, item_group_id: 'g-masala' });
    });

    it('a new group gives no tax or HSN: a blank one is the usual error', () => {
      expect(problemsOf({ 'Item group': 'Snacks' }).lines).toEqual([
        "WARNING ITEM_IMPORT_NEW_GROUP Group 'Snacks' does not exist. It will be created after approval.",
      ]);
      const { out } = problemsOf({ 'Item group': 'Snacks', Tax: null, 'HSN code': null });
      expect(out.problems.map((p) => p.code)).toEqual(['ITEM_IMPORT_NEW_GROUP', 'ITEM_IMPORT_NO_DEFAULT', 'ITEM_IMPORT_NO_DEFAULT']);
      expect(out.status).toBe('ERROR');
    });

    it('other case, extra spaces or the short name is the master itself, with no warning', () => {
      for (const group of ['MASALA  items', ' masala items ', 'mas']) {
        const { out } = problemsOf({ 'Item group': group });
        expect([out.status, out.newMasters, out.dto!.item_group_id]).toEqual(['READY', [], 'g-masala']);
      }
    });

    it('a switched-off name and a name over 150 letters are errors, never offered', () => {
      const off = problemsOf({ Brand: 'OLD  Brand' });
      expect(off.lines).toEqual(["ERROR ITEM_IMPORT_SWITCHED_OFF Brand 'OLD Brand' is switched off."]);
      expect([off.out.newMasters, off.out.dto]).toEqual([[], null]);
      const long = problemsOf({ 'Item group': 'x'.repeat(151) });
      expect(long.out.problems.map((p) => p.code)).toEqual(['ITEM_IMPORT_TOO_LONG']);
      expect(long.out.newMasters).toEqual([]);
    });
  });

  describe('Design (owner 30-12)', () => {
    const run = (cell: RawCell, template: Record<string, unknown> | null = null, withColumn = true) => {
      const headers = withColumn ? [...HEADERS, 'Design'] : HEADERS;
      const cells = withColumn ? [...item('ZT-II Design'), cell] : item('ZT-II Design');
      return checkItemRow(rowOf(7, cells), context(headers, {}, template), newRowMemory());
    };
    it('by name in any case; unknown and two of one name are errors; Sticker is not touched', () => {
      const ok = run(' item  50 X 25 ');
      expect([ok.status, ok.dto!.item_barcode_sticker_id, ok.dto!.item_barcode_sticker]).toEqual(['READY', 'd-1', false]);
      const bad = (cell: string) => run(cell).problems.map((p) => `${p.severity} ${p.code} ${p.field}`);
      expect(bad('Nope')).toEqual(['ERROR ITEM_IMPORT_NOT_FOUND item_barcode_sticker_id']);
      expect(bad('twin')).toEqual(['ERROR ITEM_IMPORT_NAME_AMBIGUOUS item_barcode_sticker_id']);
    });
    it('blank = the default template\'s live design, else none; a file without the column as before', () => {
      const own = run(null, { item_barcode_sticker_id: 'd-1' });
      expect([own.dto!.item_barcode_sticker_id, own.values.item_barcode_sticker_id, own.filled.item_barcode_sticker_id]).toEqual(['d-1', 'Item 50 x 25', 'DEFAULT']);
      const gone = run(null, { item_barcode_sticker_id: 'd-gone' });
      expect([gone.status, gone.dto!.item_barcode_sticker_id]).toEqual(['READY', undefined]);
      expect(run(null, { item_barcode_sticker_id: 'd-1' }, false).dto).not.toHaveProperty('item_barcode_sticker_id');
    });
  });

  it('R3-12: on the template\'s units, Unit 1 kg and the Unit 1 prices / barcode go on its first (biggest) row', () => {
    const template = {
      item_group_id: 'g-masala',
      item_brand_id: 'b-25',
      unit_conversions: [
        { iuc_unit_id: 'u-box2', iuc_unit_slno: 1, iuc_unit_factor: 1, iuc_to_base_factor: 12, iuc_is_base_unit: false, iuc_uom_weight: 5 },
        { iuc_unit_id: 'u-pcs', iuc_unit_slno: 2, iuc_unit_factor: 12, iuc_to_base_factor: 1, iuc_is_base_unit: true, iuc_is_default_unit: true, iuc_uom_weight: 0.4 },
      ],
    };
    const ctx = context(['Item name', 'Unit 1 kg', 'Unit 1 cost', 'Unit 1 barcode'], {}, template);
    const weighed = checkItemRow(rowOf(12, ['ZT-II Weighed', 0.9, 60, '8901']), ctx, newRowMemory());
    // Fix batch B (owner 17-12): the figures stay on BOX, and the row says so (a WARNING on Unit 1).
    expect(weighed.status).toBe('WARNING');
    expect(weighed.problems.map((p) => [p.code, p.severity, p.field, p.params])).toEqual([
      ['ITEM_IMPORT_UNIT1_FROM_TEMPLATE', 'WARNING', 'u1_unit', { column: 'Unit 1', unit: 'BOX' }],
    ]);
    expect(weighed.problems[0]).toMatchObject({
      title: 'Unit 1 from the template',
      line: 'Unit 1 is blank, so these figures go on BOX (from the default item template).',
      todo: 'Type Unit 1 yourself if they are for another unit.',
    });
    expect(weighed.marks).toEqual({ u1_unit: 'WARNING' });
    expect(weighed.values.u1_unit).toBe('BOX · PCS (base)');
    expect(weighed.dto!.unit_conversions).toEqual([
      expect.objectContaining({ iuc_unit_id: 'u-box2', iuc_uom_weight: 0.9, iuc_to_base_factor: 12 }),
      expect.objectContaining({ iuc_unit_id: 'u-pcs', iuc_uom_weight: 0.075, iuc_is_base_unit: true }),
    ]);
    // The cost is on BOX only (no unit named in the file: nothing worked out for PCS); GST 5% from the group.
    expect(pricesOf(weighed.dto).map((p) => [p.ipm_uc_unit_id, p.ipm_cost_price, p.ipm_cost_wot])).toEqual([['u-box2', 60, 57.14]]);
    expect(weighed.dto!.ean_codes).toEqual([{ ean_unit_id: 'u-box2', ean_code: '8901', ean_is_default: true, ean_is_active: true, ean_sl_no: 1 }]);
    // No weight typed: the template's rows keep their own weights; nothing typed for Unit 1, no warning.
    const plain = checkItemRow(rowOf(13, ['ZT-II Unweighed']), ctx, newRowMemory());
    expect((plain.dto!.unit_conversions as { iuc_uom_weight: number }[]).map((r) => r.iuc_uom_weight)).toEqual([5, 0.4]);
    expect([plain.status, plain.problems]).toEqual(['READY', []]);
    // A reorder figure alone warns too (it is read in Unit 1 = BOX); the reorder row is on BOX.
    const roCtx = context(['Item name', 'Min qty', 'Reorder godown', 'Max qty'], {}, template);
    const reorder = checkItemRow(rowOf(14, ['ZT-II Reorder', 5, 'Main Godown', 50]), roCtx, newRowMemory());
    expect(reorder.problems.map((p) => p.code)).toEqual(['ITEM_IMPORT_UNIT1_FROM_TEMPLATE']);
    expect(reorder.dto!.reorders).toEqual([expect.objectContaining({ ir_unit_id: 'u-box2', ir_min_level: 5 })]);
    // A one-row template: Unit 1 IS that unit — no warning.
    const one = { ...template, unit_conversions: [template.unit_conversions[1]] };
    const single = checkItemRow(rowOf(15, ['ZT-II Single', 0.9, 60, '8902']), context(['Item name', 'Unit 1 kg', 'Unit 1 cost', 'Unit 1 barcode'], {}, one), newRowMemory());
    expect([single.status, single.problems]).toEqual(['READY', []]);
  });

  it('duplicates: a name already an item, twice in the file, the main barcode on another item, another code taken', () => {
    const holders = noHolders();
    holders.names.set('zt-ii old', { name: 'ZT-II Old', createdOn: new Date('2026-12-01T06:00:00Z') });
    holders.barcodes.set('890111', 'Other item');
    holders.barcodes.set('B77', 'Box holder');
    const ctx = context(HEADERS, { holders });
    const memory = newRowMemory();
    const old = checkItemRow(rowOf(2, item('ZT-II  old')), ctx, memory);
    expect(old.status).toBe('DUPLICATE');
    expect(old.problems[0]).toMatchObject({ code: 'ITEM_IMPORT_ALREADY_ITEM', params: { addedOn: '01/12/2026' } });
    const first = checkItemRow(rowOf(3, item('ZT-II New', { 'Unit 1 barcode': '555' })), ctx, memory);
    expect(first.status).toBe('READY');
    const twice = checkItemRow(rowOf(4, item('ZT-II new')), ctx, memory);
    expect(twice.problems[0]).toMatchObject({ code: 'ITEM_IMPORT_SAME_NAME_IN_FILE', params: { row: '3' } });
    const looks = checkItemRow(rowOf(5, item('ZT-II Other', { 'Unit 1 barcode': '890111' })), ctx, memory);
    expect(looks.status).toBe('DUPLICATE');
    expect(looks.looksSame).toBe(true);
    const again = checkItemRow(rowOf(6, item('ZT-II Again', { 'Unit 1 barcode': '555' })), ctx, memory);
    expect(again.problems.map((p) => p.code)).toEqual(['ITEM_IMPORT_BARCODE_TWICE_IN_FILE']);
    // A code that is not the main one, held by another item: an error on its cell.
    const taken = checkItemRow(rowOf(7, item('ZT-II Taken', { 'Unit 1': 'BOX', 'Unit 1 barcode': 'b77', 'Unit 2': 'PCS', 'Unit 2 in one Unit 1': 24, 'Unit 2 barcode': '7001' })), ctx, memory);
    expect(taken.problems.map((p) => [p.code, p.field, p.params?.holder])).toEqual([['ITEM_IMPORT_BARCODE_TAKEN', 'u1_barcode', 'Box holder']]);
  });

  it('unit problems: counts, a unit\'s columns with no unit, a unit twice, a count not whole', () => {
    const ctx = context(HEADERS, { belowCost: 'restrict' });
    const out = checkItemRow(
      rowOf(7, item('ZT-II Bad', { Tax: '0', 'HSN code': '12ab', 'Unit 1': 'box', 'Unit 2': 'PCS', 'Unit 3': 'CASE', 'Unit 3 in one Unit 2': 0.5, 'Min qty': 5 })),
      ctx,
      newRowMemory(),
    );
    expect(out.problems.map((p) => `${p.code}:${p.field}`)).toEqual(
      expect.arrayContaining([
        'ITEM_IMPORT_TAX_RATE_AMBIGUOUS:item_default_tax_id',
        'ITEM_IMPORT_HSN_INVALID:item_hsn_code',
        'ITEM_IMPORT_NAME_AMBIGUOUS:u1_unit',
        'ITEM_IMPORT_HOLDS_MISSING:u2_count',
        'ITEM_IMPORT_HOLDS_TOO_SMALL:u3_count',
        'ITEM_IMPORT_REORDER_GODOWN:ro_godown',
      ]),
    );
    expect(out.problems.find((p) => p.code === 'ITEM_IMPORT_HOLDS_MISSING')!.params).toEqual({
      column: 'Unit 2 in one Unit 1',
      unitColumn: 'Unit 2',
      unit: 'PCS',
      above: 'box',
    });
    expect(out.problems.find((p) => p.code === 'ITEM_IMPORT_HOLDS_TOO_SMALL')!.params).toEqual({ column: 'Unit 3 in one Unit 2', unit: 'CASE', above: 'PCS' });
    expect(out.status).toBe('ERROR');
    expect(out.dto).toBeNull();

    // A Unit 2 column filled with Unit 2 blank; a Unit 3 with no Unit 2; a Unit 2 with no Unit 1.
    const blank = check(8, item('ZT-II No unit 2', { 'Unit 2 cost': 5, 'Unit 2 in one Unit 1': 10 }));
    expect(blank.problems.map((p) => [p.code, p.field, p.params?.unitColumn])).toEqual([
      ['ITEM_IMPORT_UNIT_BLANK', 'u2_count', 'Unit 2'],
      ['ITEM_IMPORT_UNIT_BLANK', 'u2_cost', 'Unit 2'],
    ]);
    const noU2 = check(9, item('ZT-II No u2', { 'Unit 3': 'DZ', 'Unit 3 in one Unit 2': 12 }));
    expect(noU2.problems.map((p) => `${p.code}:${p.field}`)).toEqual(['ITEM_IMPORT_UNIT_BLANK:u3_unit']);
    const noU1 = check(10, item('ZT-II No u1', { 'Unit 1': null, 'Unit 2': 'DZ', 'Unit 2 in one Unit 1': 12 }));
    expect(noU1.problems.map((p) => [p.code, p.field, p.params?.unitColumn])).toEqual([['ITEM_IMPORT_UNIT_BLANK', 'u2_unit', 'Unit 1']]);
    expect(noU1.dto).toBeNull();

    const twiceUnit = check(11, item('ZT-II Twice unit', { 'Unit 2': 'PCS', 'Unit 2 in one Unit 1': 10 }));
    expect(twiceUnit.problems.map((p) => [p.code, p.field, p.params?.unit])).toEqual([['ITEM_IMPORT_UNIT_TWICE', 'u2_unit', 'PCS']]);

    const notWhole = check(12, item('ZT-II Not whole', { 'Unit 1': 'BOX', 'Unit 2': 'PCS', 'Unit 2 in one Unit 1': 4.5 }));
    expect(notWhole.status).toBe('WARNING');
    expect(notWhole.problems.map((p) => [p.code, p.severity, p.params])).toEqual([
      ['ITEM_IMPORT_UNIT_NOT_WHOLE', 'WARNING', { column: 'Unit 2 in one Unit 1', u3name: 'BOX', ratio: '4.5', u2name: 'PCS' }],
    ]);
    expect((notWhole.dto!.unit_conversions as Record<string, unknown>[]).map((r) => [r.iuc_unit_factor, r.iuc_to_base_factor])).toEqual([
      [1, 4.5],
      [4.5, 1],
    ]);
  });

  it('price checks run on the final figures of each unit', () => {
    const ctx = { belowCost: 'restrict' as const };
    const priced = check(8, item('ZT-II Priced', { 'Unit 1 cost': 118, 'Unit 1 Retail': 100, 'Unit 1 MRP': 90 }), ctx);
    expect(priced.problems.map((p) => `${p.code}:${p.severity}:${p.field}`).sort()).toEqual([
      'ITEM_IMPORT_MRP_BELOW_COST:WARNING:u1_mrp',
      'ITEM_IMPORT_PRICE_ABOVE_MRP:ERROR:u1_price_b',
      'ITEM_IMPORT_PRICE_BELOW_COST:ERROR:u1_price_b',
    ]);
    // The worked DZ cost is judged too: DZ Retail 5 below the DZ cost 6.00 (60 ÷ 10).
    const unit2 = check(9, item('ZT-II U2 below', { 'Unit 1': 'BOX', 'Unit 2': 'DZ', 'Unit 2 in one Unit 1': 10, 'Unit 1 cost': 60, 'Unit 2 Retail': 5 }), ctx);
    expect(unit2.problems.map((p) => `${p.code}:${p.field}:${p.params?.cost}`)).toEqual(['ITEM_IMPORT_PRICE_BELOW_COST:u2_price_b:6.00']);
  });

  it('review fix 1: a figure below the per-unit cess is an ERROR on its cell, typed or worked out', () => {
    const cessTax = { id: 't-cess', name: 'GST 12% + Cess 5', others: [], rate: D(12), cessPerc: D(0), cessQty: D(5) };
    const over = { masters: { ...masters, taxes: [...masters.taxes, cessTax] } };
    const low = check(11, item('ZT-II Cess low', { Tax: 'GST 12% + Cess 5', 'Unit 1 cost': 3, 'Unit 1 Retail': 4.5 }), over);
    expect(low.status).toBe('ERROR');
    expect(low.problems.map((p) => [p.code, p.severity, p.field, p.params])).toEqual([
      ['ITEM_IMPORT_PRICE_BELOW_CESS', 'ERROR', 'u1_cost', { column: 'Unit 1 cost', value: '3.00', cess: '5.00' }],
      ['ITEM_IMPORT_PRICE_BELOW_CESS', 'ERROR', 'u1_price_b', { column: 'Unit 1 Retail', value: '4.50', cess: '5.00' }],
    ]);
    expect(low.marks).toMatchObject({ u1_cost: 'ERROR', u1_price_b: 'ERROR' });
    expect(low.dto).toBeNull();
    // At the cess or above: READY, w/o tax worked out from (price − cess) / 1.12.
    const ok = check(12, item('ZT-II Cess ok', { Tax: 'GST 12% + Cess 5', 'Unit 1 cost': 5, 'Unit 1 Retail': 10 }), over);
    expect(ok.status).toBe('READY');
    expect([ok.tips.u1_cost, ok.tips.u1_price_b]).toEqual(['Without tax 0.00 at GST 12% + Cess 5.', 'Without tax 4.46 at GST 12% + Cess 5.']);
    // Fix batch A (owner 17-12): a worked cost is split WITHOUT tax (the cess is per unit, not per
    // box): BOX 60 with tax → w/o 49.11 → PCS w/o 2.05 (÷ 24) → PCS with tax 2.05 × 1.12 + 5 = 7.30.
    const worked = check(13, item('ZT-II Cess worked', { Tax: 'GST 12% + Cess 5', 'Unit 1': 'BOX', 'Unit 2': 'PCS', 'Unit 2 in one Unit 1': 24, 'Unit 1 cost': 60 }), over);
    expect([worked.status, worked.problems]).toEqual(['READY', []]);
    expect([worked.values.u2_cost, worked.filled.u2_cost]).toEqual(['7.30', 'RULE']);
    expect(worked.tips.u2_cost).toBe('Blank in the file: worked out from Unit 1 cost without tax 49.11 ÷ 24.\nWithout tax 2.05 at GST 12% + Cess 5.');
    expect(pricesOf(worked.dto).map((p) => [p.ipm_uc_unit_id, p.ipm_cost_price, p.ipm_cost_wot])).toEqual([
      ['u-box2', 60, 49.11],
      ['u-pcs', 7.3, 2.05],
    ]);
  });

  it('fix batch A: the owner\'s example — BOX 120 with tax at GST 12% + Rs 5 a unit, DZ 10, PCS 12', () => {
    const cessTax = { id: 't-cess', name: 'GST 12% + Cess 5', others: [], rate: D(12), cessPerc: D(0), cessQty: D(5) };
    const over = { masters: { ...masters, taxes: [...masters.taxes, cessTax] } };
    const out = check(
      14,
      item('ZT-II Owner cess', { Tax: 'GST 12% + Cess 5', 'Unit 1': 'BOX', 'Unit 2': 'DZ', 'Unit 2 in one Unit 1': 10, 'Unit 3': 'PCS', 'Unit 3 in one Unit 2': 12, 'Unit 1 cost': 120 }),
      over,
    );
    expect([out.status, out.problems]).toEqual(['READY', []]);
    // w/o: BOX 102.68 → DZ 10.27 → PCS 0.86; with tax by the line formula: 16.50 / 5.96.
    expect(pricesOf(out.dto).map((p) => [p.ipm_uc_unit_id, p.ipm_cost_price, p.ipm_cost_wot])).toEqual([
      ['u-box2', 120, 102.68],
      ['u-dz', 16.5, 10.27],
      ['u-pcs', 5.96, 0.86],
    ]);
    expect([out.values.u2_cost, out.values.u3_cost]).toEqual(['16.50', '5.96']);
    expect(out.tips).toMatchObject({
      u1_cost: 'Without tax 102.68 at GST 12% + Cess 5.',
      u2_cost: 'Blank in the file: worked out from Unit 1 cost without tax 102.68 ÷ 10.\nWithout tax 10.27 at GST 12% + Cess 5.',
      u3_cost: 'Blank in the file: worked out from Unit 1 cost without tax 102.68 ÷ 120.\nWithout tax 0.86 at GST 12% + Cess 5.',
    });
    // Cost with tax? No under the same tax: the typed figure IS without tax; split as typed.
    const wot = check(
      15,
      item('ZT-II Owner cess wot', { Tax: 'GST 12% + Cess 5', 'Cost with tax?': 'No', 'Unit 1': 'BOX', 'Unit 2': 'DZ', 'Unit 2 in one Unit 1': 10, 'Unit 1 cost': 102.68 }),
      over,
    );
    expect(pricesOf(wot.dto).map((p) => [p.ipm_uc_unit_id, p.ipm_cost_price, p.ipm_cost_wot])).toEqual([
      ['u-box2', 120, 102.68],
      ['u-dz', 16.5, 10.27],
    ]);
    expect(wot.tips.u2_cost).toBe('Blank in the file: worked out from Unit 1 cost 102.68 ÷ 10.\nWith tax 16.50 at GST 12% + Cess 5.');
    // Going UP (follow-up 17-12): from the UNROUNDED w/o figure, rounded once per unit. PCS 6.00 with
    // tax → w/o 0.892857… (saved 0.89) → DZ × 12 = 10.71, BOX × 120 = 107.14 (never 0.89 × 120 = 106.80);
    // with tax by the line formula 17.00 / 125.00. Each tip names a figure that adds up to its cell.
    const up = check(
      17,
      item('ZT-II Cess up', { Tax: 'GST 12% + Cess 5', 'Unit 1': 'BOX', 'Unit 2': 'DZ', 'Unit 2 in one Unit 1': 10, 'Unit 3': 'PCS', 'Unit 3 in one Unit 2': 12, 'Unit 3 cost': 6 }),
      over,
    );
    expect([up.status, up.problems]).toEqual(['READY', []]);
    expect(pricesOf(up.dto).map((p) => [p.ipm_uc_unit_id, p.ipm_cost_price, p.ipm_cost_wot])).toEqual([
      ['u-box2', 125, 107.14],
      ['u-dz', 17, 10.71],
      ['u-pcs', 6, 0.89],
    ]);
    expect([up.values.u1_cost, up.values.u2_cost, up.filled.u1_cost, up.filled.u2_cost]).toEqual(['125.00', '17.00', 'RULE', 'RULE']);
    expect(up.tips).toMatchObject({
      u1_cost: 'Blank in the file: worked out from Unit 3 cost without tax 0.892857 × 120.\nWithout tax 107.14 at GST 12% + Cess 5.',
      u2_cost: 'Blank in the file: worked out from Unit 3 cost without tax 0.8929 × 12.\nWithout tax 10.71 at GST 12% + Cess 5.',
      u3_cost: 'Without tax 0.89 at GST 12% + Cess 5.',
    });
    // A typed 0 under a per-unit cess is "not set": no PRICE_BELOW_CESS, no price line.
    const nothing = check(16, item('ZT-II Cess zero', { Tax: 'GST 12% + Cess 5', 'Unit 1 cost': 0, 'Unit 1 Retail': 0 }), over);
    expect([nothing.status, nothing.problems, pricesOf(nothing.dto)]).toEqual(['READY', [], []]);
  });

  it('fix batch A: the tip\'s side=without words come from the catalogue only when it has that variant', () => {
    const params = { column: 'Unit 1 cost', value: '102.68', op: '÷', count: '10' };
    const plainRow = { code: 'ITEM_IMPORT_TIP_FROM_UNIT', variant: '', lang: 'en', title: 'Worked out', line: 'PLAIN {column} {value}', todo: '' };
    try {
      setErrorWording([plainRow], 'old');
      expect(tipText('ITEM_IMPORT_TIP_FROM_UNIT', params)).toBe('PLAIN Unit 1 cost 102.68');
      expect(tipText('ITEM_IMPORT_TIP_FROM_UNIT', params, 'without')).toBe('Blank in the file: worked out from Unit 1 cost without tax 102.68 ÷ 10.');
      setErrorWording([plainRow, { ...plainRow, variant: 'side=without', line: 'WOT {column} {value}' }], 'new');
      expect(tipText('ITEM_IMPORT_TIP_FROM_UNIT', params, 'without')).toBe('WOT Unit 1 cost 102.68');
    } finally {
      setErrorWording([], null);
    }
  });

  it('fix batch 2: units that failed — Default / Big unit are not judged nor filled', () => {
    const noCount = check(20, item('ZT-II No count', { 'Unit 1': 'BOX', 'Unit 2': 'PCS', 'Default unit': 'PCS' }));
    expect(noCount.problems.map((p) => `${p.code}:${p.field}`)).toEqual(['ITEM_IMPORT_HOLDS_MISSING:u2_count']);
    const blankDefault = check(21, item('ZT-II No count 2', { 'Unit 1': 'BOX', 'Unit 2': 'PCS' }));
    expect([blankDefault.values.default_unit, blankDefault.filled.default_unit]).toEqual([undefined, undefined]);
    // Units fine: a Default unit not of the row is still UNIT_NOT_OF_ITEM.
    const bad = check(22, item('ZT-II Bad default', { 'Unit 1': 'BOX', 'Unit 2': 'PCS', 'Unit 2 in one Unit 1': 24, 'Default unit': 'DZ' }));
    expect(bad.problems.map((p) => `${p.code}:${p.field}`)).toEqual(['ITEM_IMPORT_UNIT_NOT_OF_ITEM:default_unit']);
  });

  it('fix batch 3: a typed 0 is "not set" — no cost source, no price line of zeros', () => {
    const zero = check(23, test17({ 'Unit 1 cost': 0, 'Unit 1 Whole Sale': null, 'Unit 1 Retail': null, 'Unit 1 MRP': 0 }));
    expect(zero.status).toBe('READY');
    expect([zero.values.u2_cost, zero.values.u3_cost, zero.tips]).toEqual([undefined, undefined, {}]);
    expect(pricesOf(zero.dto)).toEqual([]);
    // Min 0 / MRP 0 alone make no line either; a real figure on another unit still does.
    const minZero = check(24, item('ZT-II Min zero', { 'Unit 1': 'BOX', 'Unit 1 MRP': 0, 'Unit 2': 'PCS', 'Unit 2 in one Unit 1': 24, 'Unit 2 Retail': 4 }));
    expect(pricesOf(minZero.dto).map((p) => [p.ipm_uc_unit_id, p.ipm_sales_price_b])).toEqual([['u-pcs', 4]]);
    // Owner 17-12 ~14:10: a typed 0 COST is a blank cell. DZ 0 between: DZ is worked from BOX 60
    // (6.00, RULE, the usual tip), PCS 0.50 as before; the 0 is no source.
    const between = check(25, test17({ 'Unit 2 cost': 0, 'Unit 1 Whole Sale': null, 'Unit 1 Retail': null, 'Unit 1 MRP': null }));
    expect([between.status, between.problems]).toEqual(['READY', []]);
    expect([between.values.u2_cost, between.filled.u2_cost, between.values.u3_cost, between.filled.u3_cost]).toEqual(['6.00', 'RULE', '0.50', 'RULE']);
    expect(between.tips.u2_cost).toBe('Blank in the file: worked out from Unit 1 cost 60.00 ÷ 10.\nWithout tax 5.36 at GST 12%.');
    expect(pricesOf(between.dto).map((p) => [p.ipm_uc_unit_id, p.ipm_cost_price])).toEqual([
      ['u-box2', 60],
      ['u-dz', 6],
      ['u-pcs', 0.5],
    ]);
  });

  it('owner 17-12 ~14:10: a typed 0 cost is worked out like a blank cell — up too, and under a per-unit cess', () => {
    // Unit 1 cost 0, PCS 0.50 typed: BOX and DZ are worked UP from PCS (× 120, × 12).
    const up = check(28, test17({ 'Unit 1 cost': 0, 'Unit 3 cost': 0.5, 'Unit 1 Whole Sale': null, 'Unit 1 Retail': null, 'Unit 1 MRP': null }));
    expect([up.status, up.problems]).toEqual(['READY', []]);
    expect([up.values.u1_cost, up.filled.u1_cost, up.values.u2_cost, up.filled.u2_cost]).toEqual(['60.00', 'RULE', '6.00', 'RULE']);
    expect(up.tips.u1_cost).toBe('Blank in the file: worked out from Unit 3 cost 0.50 × 120.\nWithout tax 53.57 at GST 12%.');
    expect(pricesOf(up.dto).map((p) => [p.ipm_uc_unit_id, p.ipm_cost_price])).toEqual([
      ['u-box2', 60],
      ['u-dz', 6],
      ['u-pcs', 0.5],
    ]);
    // Under a per-unit cess: BOX 120 with tax, DZ 0, PCS blank → split w/o tax as for blanks.
    const cessTax = { id: 't-cess', name: 'GST 12% + Cess 5', others: [], rate: D(12), cessPerc: D(0), cessQty: D(5) };
    const cess = { masters: { ...masters, taxes: [...masters.taxes, cessTax] } };
    const cessed = check(29, item('ZT-II Cess zero DZ', { Tax: 'GST 12% + Cess 5', 'Unit 1': 'BOX', 'Unit 2': 'DZ', 'Unit 2 in one Unit 1': 10, 'Unit 3': 'PCS', 'Unit 3 in one Unit 2': 12, 'Unit 1 cost': 120, 'Unit 2 cost': 0 }), cess);
    expect([cessed.status, cessed.problems]).toEqual(['READY', []]);
    expect(pricesOf(cessed.dto).map((p) => [p.ipm_uc_unit_id, p.ipm_cost_price, p.ipm_cost_wot])).toEqual([
      ['u-box2', 120, 102.68],
      ['u-dz', 16.5, 10.27],
      ['u-pcs', 5.96, 0.86],
    ]);
    expect([cessed.values.u2_cost, cessed.filled.u2_cost]).toEqual(['16.50', 'RULE']);
    // Unchanged: a 0 cost with no other cost to work from is no cost; 0 selling prices / MRP / Min
    // are never worked out and make no line.
    const alone = check(30, test17({ 'Unit 1 cost': 0, 'Unit 2 cost': 0, 'Unit 1 Whole Sale': 0, 'Unit 1 Retail': null, 'Unit 1 MRP': 0, 'Unit 2 Retail': 0 }));
    expect([alone.status, alone.problems, alone.tips, pricesOf(alone.dto)]).toEqual(['READY', [], {}, []]);
    expect([alone.values.u1_cost, alone.values.u2_cost, alone.filled.u2_cost]).toEqual(['0', '0', undefined]);
  });

  it('fix batch C (owner 17-12): reorder figures are in Unit 1 — the row is saved on Unit 1\'s unit', () => {
    const out = check(26, test17({ 'Min qty': 5, 'Max qty': 50, 'Reorder godown': 'Main Godown' }));
    expect(out.status).toBe('READY');
    expect(out.dto!.reorders).toEqual([
      expect.objectContaining({ ir_unit_id: 'u-box2', ir_godown_id: 'gd-main', ir_min_level: 5, ir_reorder_type: 'Purchase' }),
    ]);
    // A one-unit item: Unit 1 is the base.
    const one = check(27, item('ZT-II One unit', { 'Min qty': 2, 'Max qty': 20, 'Reorder godown': 'Main Godown' }));
    expect(one.dto!.reorders).toEqual([expect.objectContaining({ ir_unit_id: 'u-pcs', ir_min_level: 2 })]);
  });

  it('review fix 7: reorder figures on a branch with no godown = REORDER_NO_GODOWN (no "0 godowns")', () => {
    const cells = item('ZT-II No godown', { 'Min qty': 5, 'Max qty': 50 });
    const none = check(16, cells, { masters: { ...masters, godowns: [] } });
    expect(none.problems.map((p) => `${p.code}:${p.field}`)).toEqual(['ITEM_IMPORT_REORDER_NO_GODOWN:ro_godown']);
    expect(none.status).toBe('ERROR');
    const two = check(17, cells);
    expect(two.problems.map((p) => [p.code, p.params?.count])).toEqual([['ITEM_IMPORT_REORDER_GODOWN', '2']]);
  });

  it('review fix 6: the indexed master match answers exactly as the old scan of every entry', () => {
    // The scan as it was before the index (plan decision 15).
    const scan = <T extends { id: string; name: string; others: (string | null)[] }>(value: string, entries: readonly T[]) => {
      const typed = value.trim();
      const key = (v: string) => v.replace(/\s+/g, ' ').trim().toLowerCase();
      const steps: ((entry: T) => boolean)[] = [
        (entry) => entry.name.trim() === typed,
        (entry) => key(entry.name) === key(typed),
        (entry) => entry.others.some((other) => other !== null && other.trim() !== '' && key(other) === key(typed)),
      ];
      for (const step of steps) {
        const hits = new Map<string, T>();
        for (const entry of entries) if (step(entry)) hits.set(entry.id, entry);
        if (hits.size === 1) return { kind: 'OK', entry: [...hits.values()][0] };
        if (hits.size > 1) return { kind: 'MANY', names: [...hits.values()].map((entry) => entry.name) };
      }
      return { kind: 'NONE' };
    };
    const entries = [
      ...masters.units,
      { id: 'u-pkt', name: ' Packet ', others: ['Pkt', 'PAC'], decimals: 0 },
      { id: 'u-packs', name: 'packs', others: ['pad', 'PAC'], decimals: 0 },
      { id: 'u-kg', name: 'Kilo  Gram', others: ['KG', null, '  '], decimals: 3 },
      { id: 'u-kg2', name: 'kilo gram', others: ['kgs', 'KG'], decimals: 3 },
      { id: 'u-pcs', name: 'PCS', others: ['Piece'], decimals: 0 },
    ];
    const probes = [
      'BOX', 'Box', 'box', ' BOX ', 'bag', 'BAG', 'cs', 'CS', 'PCS', 'pcs', 'Packet', 'packet', ' Packet ', 'PAC', 'pac', 'pad',
      'Kilo  Gram', 'kilo gram', 'KILO GRAM', 'kg', 'KG', 'kgs', 'Piece', 'nothing', '  ', 'CASE', 'case', 'Pkt',
    ];
    for (const probe of probes) {
      expect([probe, matchMaster(probe, entries)]).toEqual([probe, scan(probe, entries)]);
    }
    for (const probe of ['GST 5%', 'gst5', 'nil rated', 'NIL', 'GST0', 'gst 18%']) {
      expect([probe, matchMaster(probe, masters.taxes)]).toEqual([probe, scan(probe, masters.taxes)]);
    }
    // A list that grows is indexed again.
    const growing = [{ id: 'a', name: 'Alpha', others: [] as (string | null)[] }];
    expect(matchMaster('beta', growing).kind).toBe('NONE');
    growing.push({ id: 'b', name: 'Beta', others: [] });
    expect(matchMaster('beta', growing)).toEqual({ kind: 'OK', entry: growing[1] });
  });

  it('the HSN check: WARN = a warning the import confirms after Yes; BLOCK = an error', () => {
    const row = item('ZT-II Hsn', { 'HSN code': '9999' });
    const warn = check(10, row);
    expect(warn.status).toBe('WARNING');
    expect(warn.hsnWarning).toBe(true);
    expect(warn.problems[0]).toMatchObject({ code: 'ITEM_HSN_NOT_IN_LIST', severity: 'WARNING', field: 'item_hsn_code' });
    const block = check(10, row, { hsn: { mode: 'BLOCK', minDigits: 0, inList: new Set() } });
    expect(block.status).toBe('ERROR');
  });
});
