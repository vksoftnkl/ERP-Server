import { Prisma } from '@prisma/client';
import { matchHeaders } from 'src/common/master-import/import-columns';
import type { ImportSheetRow, RawCell } from 'src/common/master-import/import-types';
import { setErrorWording } from 'src/common/error-wording/error-wording';
import { itemColumns } from './item-import.columns';
import { resolveItemDefaults } from './item-import.defaults';
import type { ItemImportHolders, ItemImportMasters } from './item-import.lookups';
import { matchMaster, matchTax } from './item-import.lookups';
import { checkItemRow, newRowMemory, type ItemRowContext } from './item-import.rows';

const D = (v: number) => new Prisma.Decimal(v);
const COMPANY = '00000000-0000-4000-8000-000000000001';
const BRANCH = '00000000-0000-4000-8000-000000000002';

const masters: ItemImportMasters = {
  units: [
    { id: 'u-pcs', name: 'PCS', others: ['pcs', 'PCS'], decimals: 0 },
    { id: 'u-box1', name: 'Box', others: ['Box', 'BOX'], decimals: 0 },
    { id: 'u-box2', name: 'BOX', others: [null, 'BAG'], decimals: 1 },
    { id: 'u-case', name: 'CASE', others: [null, 'CS'], decimals: 0 },
  ],
  groups: [{ id: 'g-masala', name: 'Masala Items', others: [null, 'MAS'], taxId: 't-5', hsn: '0910', unitId: null, presetId: null }],
  brands: [{ id: 'b-25', name: '25', others: [] }],
  categories: [],
  sections: [],
  taxes: [
    { id: 't-0', name: 'GST 0%', others: ['GST0'], rate: D(0), cessPerc: D(0), cessQty: D(0) },
    { id: 't-nil', name: 'Nil Rated', others: ['NIL'], rate: D(0), cessPerc: D(0), cessQty: D(0) },
    { id: 't-5', name: 'GST 5%', others: ['GST5'], rate: D(5), cessPerc: D(0), cessQty: D(0) },
    { id: 't-18', name: 'GST 18%', others: ['GST18'], rate: D(18), cessPerc: D(0), cessQty: D(0) },
  ],
  presets: [{ id: 'p-plain', name: 'Plain stock', others: ['NONE'], code: 'NONE' }],
  suppliers: [],
  godowns: [
    { id: 'gd-main', name: 'Main Godown', others: [] },
    { id: 'gd-wh', name: 'Warehouse', others: [] },
  ],
};

const levels = [
  { slot: 'a', id: 1, name: 'Whole Sale', short: 'WS', on: true },
  { slot: 'b', id: 2, name: 'Retail', short: 'RET', on: true },
  { slot: 'c', id: 3, name: 'Bulk Whole Sale', short: 'BWH', on: false },
  { slot: 'd', id: 4, name: 'Hotel', short: 'HOT', on: false },
];
const specs = itemColumns({ formFields: [], levels, skipMrp: false });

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

const HEADERS = ['Item name *', 'Tax', 'HSN code', 'Item group', 'Brand', 'Base unit', 'Unit 2', 'Unit 2 holds', 'Unit 3', 'Unit 3 holds', 'Barcode', 'Cost', 'Retail price', 'Retail w/o tax', 'MRP', 'Unit 2 cost', 'Min qty', 'Reorder godown'];

describe('Item Import row check (plan rev 1 §5.2 / §5.3)', () => {
  beforeAll(() => setErrorWording([], null));

  it('matches a master by exact name, then case / spaces ignored, then alias; two hits = MANY', () => {
    expect(matchMaster('BOX', masters.units)).toMatchObject({ kind: 'OK', entry: { id: 'u-box2' } });
    expect(matchMaster('Box', masters.units)).toMatchObject({ kind: 'OK', entry: { id: 'u-box1' } });
    expect(matchMaster('box', masters.units)).toEqual({ kind: 'MANY', names: ['Box', 'BOX'] });
    expect(matchMaster('cs', masters.units)).toMatchObject({ kind: 'OK', entry: { id: 'u-case' } });
    expect(matchTax('18', masters.taxes)).toMatchObject({ kind: 'OK', entry: { id: 't-18' } });
    expect(matchTax('0%', masters.taxes)).toEqual({ kind: 'RATE_MANY', names: ['GST 0%', 'Nil Rated'] });
    expect(matchTax('12', masters.taxes)).toEqual({ kind: 'NONE' });
  });

  it('a full row: units chain, worked-out twin, unit cost × holds, the save object', () => {
    const ctx = context(HEADERS);
    const out = checkItemRow(
      rowOf(2, ['ZT-II Masala 100g', 'GST 18%', '0910', 'Masala Items', '25', 'PCS', 'BOX', 24, 'CASE', 288, '8901234567890', 118, 130, null, 150, null, null, null]),
      ctx,
      newRowMemory(),
    );
    expect(out.status).toBe('READY');
    expect(out.problems.map((p) => p.code)).toEqual(['ITEM_IMPORT_MORE_UNITS']);
    expect(out.values.u1_price_b_wot).toBe('110.17');
    expect(out.filled.u1_price_b_wot).toBe('TAX');
    expect(out.values.u1_cost_wot).toBe('100.00');
    expect(out.filled.u2_cost).toBe('RULE');
    expect(out.values.u2_cost).toBe('2832.00');
    expect(out.filled.item_track_preset_id).toBe('RULE');
    const dto = out.dto!;
    expect(dto).toMatchObject({
      item_company_id: COMPANY,
      item_branch_id: null,
      item_group_id: 'g-masala',
      item_brand_id: 'b-25',
      item_default_tax_id: 't-18',
      item_hsn_code: '0910',
      item_track_preset_id: 'p-plain',
      item_base_unit_id: 'u-pcs',
      item_default_barcode: '8901234567890',
      item_stock_policy: 'NORMAL',
      item_is_active: true,
      item_incl_tax: true,
    });
    expect((dto.unit_conversions as { iuc_unit_id: string; iuc_unit_factor: number }[]).map((r) => [r.iuc_unit_id, r.iuc_unit_factor])).toEqual([
      ['u-case', 1],
      ['u-box2', 12],
      ['u-pcs', 24],
    ]);
    const prices = dto.prices as Record<string, unknown>[];
    expect(prices).toHaveLength(3);
    expect(prices[0]).toMatchObject({ ipm_uc_unit_id: 'u-pcs', ipm_cost_price: 118, ipm_cost_wot: 100, ipm_sales_price_b: 130, ipm_price_b_wot: 110.17, ipm_price_b_markup_perc: 10.17, ipm_price_a_markup_perc: 0, ipm_max_price: 150, ipm_profit_type: 'By User' });
    expect(prices[1]).toMatchObject({ ipm_uc_unit_id: 'u-box2', ipm_cost_price: 2832, ipm_cost_wot: 2400 });
    expect(dto.ean_codes).toEqual([{ ean_unit_id: 'u-pcs', ean_code: '8901234567890', ean_sl_no: 1, ean_is_default: true, ean_is_active: true }]);
    expect(dto.reorders).toEqual([]);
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
    expect(out.filled).toMatchObject({ item_group_id: 'DEFAULT', item_brand_id: 'DEFAULT', item_default_tax_id: 'GROUP', item_hsn_code: 'GROUP', u1_unit: 'DEFAULT', item_stock_policy: 'RULE' });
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
      'ITEM_IMPORT_NO_DEFAULT:item_brand_id',
      'ITEM_IMPORT_NO_DEFAULT:item_default_tax_id',
      'ITEM_IMPORT_NO_DEFAULT:item_hsn_code',
      'ITEM_IMPORT_NO_DEFAULT:u1_unit',
    ]);
    expect(bare.dto).toBeNull();
  });

  it('duplicates: a name already an item, twice in the file, the main barcode on another item', () => {
    const holders = noHolders();
    holders.names.set('zt-ii old', { name: 'ZT-II Old', createdOn: new Date('2026-12-01T06:00:00Z') });
    holders.barcodes.set('890111', 'Other item');
    const ctx = context(HEADERS, { holders });
    const memory = newRowMemory();
    const base = (name: string, barcode: string | null) =>
      [name, 'GST 5%', '0910', 'Masala Items', '25', 'PCS', null, null, null, null, barcode] as RawCell[];
    const old = checkItemRow(rowOf(2, base('ZT-II  old', null)), ctx, memory);
    expect(old.status).toBe('DUPLICATE');
    expect(old.problems[0]).toMatchObject({ code: 'ITEM_IMPORT_ALREADY_ITEM', params: { addedOn: '01/12/2026' } });
    const first = checkItemRow(rowOf(3, base('ZT-II New', '555')), ctx, memory);
    expect(first.status).toBe('READY');
    const twice = checkItemRow(rowOf(4, base('ZT-II new', null)), ctx, memory);
    expect(twice.problems[0]).toMatchObject({ code: 'ITEM_IMPORT_SAME_NAME_IN_FILE', params: { row: '3' } });
    const looks = checkItemRow(rowOf(5, base('ZT-II Other', '890111')), ctx, memory);
    expect(looks.status).toBe('DUPLICATE');
    expect(looks.looksSame).toBe(true);
    const again = checkItemRow(rowOf(6, base('ZT-II Again', '555')), ctx, memory);
    expect(again.problems.map((p) => p.code)).toEqual(['ITEM_IMPORT_BARCODE_TWICE_IN_FILE']);
  });

  it('unit, price and reorder problems', () => {
    const ctx = context(HEADERS, { belowCost: 'restrict' });
    const out = checkItemRow(
      rowOf(7, ['ZT-II Bad', '0', '12ab', 'Masala Items', '25', 'box', 'PCS', null, 'CASE', 0.5, null, 118, 100, 99, 90, 50, 5, null]),
      ctx,
      newRowMemory(),
    );
    const codes = out.problems.map((p) => `${p.code}:${p.field}`);
    expect(codes).toEqual(
      expect.arrayContaining([
        'ITEM_IMPORT_TAX_RATE_AMBIGUOUS:item_default_tax_id',
        'ITEM_IMPORT_HSN_INVALID:item_hsn_code',
        'ITEM_IMPORT_NAME_AMBIGUOUS:u1_unit',
        'ITEM_IMPORT_HOLDS_MISSING:u2_holds',
        'ITEM_IMPORT_HOLDS_TOO_SMALL:u3_holds',
        'ITEM_IMPORT_REORDER_GODOWN:ro_godown',
      ]),
    );
    expect(out.status).toBe('ERROR');

    const priced = checkItemRow(
      rowOf(8, ['ZT-II Priced', 'GST 18%', '0910', 'Masala Items', '25', 'PCS', null, null, null, null, null, 118, 100, 99, 90]),
      ctx,
      newRowMemory(),
    );
    expect(priced.problems.map((p) => `${p.code}:${p.severity}`)).toEqual([
      'ITEM_IMPORT_PRICE_PAIR_DIFFER:ERROR',
      'ITEM_IMPORT_MRP_BELOW_COST:WARNING',
    ]);
    const below = checkItemRow(
      rowOf(9, ['ZT-II Below', 'GST 18%', '0910', 'Masala Items', '25', 'PCS', null, null, null, null, null, 118, 100, null, 150]),
      ctx,
      newRowMemory(),
    );
    expect(below.problems.map((p) => `${p.code}:${p.severity}`)).toEqual(['ITEM_IMPORT_PRICE_BELOW_COST:ERROR']);
  });

  it('review fix 1: a price below the per-unit cess is an ERROR on its cell at check time', () => {
    const cessTax = { id: 't-cess', name: 'GST 12% + Cess 5', others: [], rate: D(12), cessPerc: D(0), cessQty: D(5) };
    const ctx = context(HEADERS, { masters: { ...masters, taxes: [...masters.taxes, cessTax] } });
    const cells = (name: string, cost: number, retail: number): RawCell[] =>
      [name, 'GST 12% + Cess 5', '0910', 'Masala Items', '25', 'PCS', null, null, null, null, null, cost, retail];
    const low = checkItemRow(rowOf(11, cells('ZT-II Cess low', 3, 4.5)), ctx, newRowMemory());
    expect(low.status).toBe('ERROR');
    expect(low.problems.map((p) => [p.code, p.severity, p.field, p.params])).toEqual([
      ['ITEM_IMPORT_PRICE_BELOW_CESS', 'ERROR', 'u1_cost', { column: 'Cost', value: '3.00', cess: '5.00' }],
      ['ITEM_IMPORT_PRICE_BELOW_CESS', 'ERROR', 'u1_price_b', { column: 'Retail price', value: '4.50', cess: '5.00' }],
    ]);
    expect(low.marks).toMatchObject({ u1_cost: 'ERROR', u1_price_b: 'ERROR' });
    expect(low.values.u1_cost_wot).toBeUndefined();
    expect(low.dto).toBeNull();
    // At the cess or above: READY, w/o tax worked out from (price − cess) / 1.12.
    const ok = checkItemRow(rowOf(12, cells('ZT-II Cess ok', 5, 10)), ctx, newRowMemory());
    expect(ok.status).toBe('READY');
    expect([ok.values.u1_cost_wot, ok.values.u1_price_b_wot]).toEqual(['0.00', '4.46']);
  });

  it('review fix 3: a typed Base weight goes on the template\'s base row and re-works its other rows', () => {
    const template = {
      item_group_id: 'g-masala',
      item_brand_id: 'b-25',
      unit_conversions: [
        { iuc_unit_id: 'u-box2', iuc_unit_slno: 1, iuc_unit_factor: 1, iuc_to_base_factor: 12, iuc_is_base_unit: false, iuc_uom_weight: 5 },
        { iuc_unit_id: 'u-pcs', iuc_unit_slno: 2, iuc_unit_factor: 12, iuc_to_base_factor: 1, iuc_is_base_unit: true, iuc_is_default_unit: true, iuc_uom_weight: 0.4 },
      ],
    };
    const ctx = context(['Item name', 'Base weight kg'], {}, template);
    const weighed = checkItemRow(rowOf(12, ['ZT-II Weighed', 0.075]), ctx, newRowMemory());
    expect(weighed.status).toBe('READY');
    expect(weighed.values.u1_unit).toBe('BOX · PCS (base)');
    expect(weighed.dto!.unit_conversions).toEqual([
      expect.objectContaining({ iuc_unit_id: 'u-box2', iuc_uom_weight: 0.9, iuc_to_base_factor: 12 }),
      expect.objectContaining({ iuc_unit_id: 'u-pcs', iuc_uom_weight: 0.075, iuc_is_base_unit: true }),
    ]);
    // No weight typed: the template's rows keep their own weights.
    const plain = checkItemRow(rowOf(13, ['ZT-II Unweighed']), ctx, newRowMemory());
    expect((plain.dto!.unit_conversions as { iuc_uom_weight: number }[]).map((r) => r.iuc_uom_weight)).toEqual([5, 0.4]);
  });

  it('review fix 4: a comma or semicolon in the main Barcode is an ERROR, not one long EAN', () => {
    const ctx = context(HEADERS);
    for (const typed of ['8901, 8902', '8901;8902', '8901,']) {
      const out = checkItemRow(
        rowOf(14, ['ZT-II Codes', 'GST 5%', '0910', 'Masala Items', '25', 'PCS', null, null, null, null, typed]),
        ctx,
        newRowMemory(),
      );
      expect(out.status).toBe('ERROR');
      expect(out.problems).toEqual([
        expect.objectContaining({
          code: 'ITEM_IMPORT_BARCODE_ONE_ONLY',
          severity: 'ERROR',
          field: 'u1_barcode',
          params: { column: 'Barcode', value: typed, more: 'More barcodes' },
        }),
      ]);
      expect(out.marks.u1_barcode).toBe('ERROR');
      expect(out.dto).toBeNull();
    }
    const one = checkItemRow(
      rowOf(15, ['ZT-II One code', 'GST 5%', '0910', 'Masala Items', '25', 'PCS', null, null, null, null, '8901']),
      ctx,
      newRowMemory(),
    );
    expect(one.status).toBe('READY');
    expect(one.dto).toMatchObject({ item_default_barcode: '8901' });
  });

  it('review fix 7: reorder figures on a branch with no godown = REORDER_NO_GODOWN (no "0 godowns")', () => {
    const cells: RawCell[] = ['ZT-II No godown', 'GST 5%', '0910', 'Masala Items', '25', 'PCS', null, null, null, null, null, null, null, null, null, null, 5];
    const none = checkItemRow(rowOf(16, cells), context(HEADERS, { masters: { ...masters, godowns: [] } }), newRowMemory());
    expect(none.problems.map((p) => `${p.code}:${p.field}`)).toEqual(['ITEM_IMPORT_REORDER_NO_GODOWN:ro_godown']);
    expect(none.status).toBe('ERROR');
    const two = checkItemRow(rowOf(17, cells), context(HEADERS), newRowMemory());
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
    const row = rowOf(10, ['ZT-II Hsn', 'GST 5%', '9999', 'Masala Items', '25', 'PCS']);
    const warn = checkItemRow(row, context(HEADERS), newRowMemory());
    expect(warn.status).toBe('WARNING');
    expect(warn.hsnWarning).toBe(true);
    expect(warn.problems[0]).toMatchObject({ code: 'ITEM_HSN_NOT_IN_LIST', severity: 'WARNING', field: 'item_hsn_code' });
    const block = checkItemRow(row, context(HEADERS, { hsn: { mode: 'BLOCK', minDigits: 0, inList: new Set() } }), newRowMemory());
    expect(block.status).toBe('ERROR');
  });
});
