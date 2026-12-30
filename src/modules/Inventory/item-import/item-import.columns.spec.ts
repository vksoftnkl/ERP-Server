import { matchHeaders } from 'src/common/master-import/import-columns';
import { gridLead, itemColumnBlocks, itemColumns, mrpOffKeys, oldTemplateMarker, PRICE_KEYS } from './item-import.columns';
import { defaultsList, type ItemImportDefaults } from './item-import.defaults';

const levels = [
  { slot: 'a', id: 1, name: 'Whole Sale', short: 'WS', on: true },
  { slot: 'b', id: 2, name: 'Retail', short: 'RET', on: true },
];
const MRP = [1, 2, 3].map((n) => PRICE_KEYS.mrp(n));
const MIN = [1, 2, 3].map((n) => PRICE_KEYS.min(n));

describe('itemColumns under inventory.skip_mrp (II-J08, 14-12)', () => {
  it('skip_mrp off: the MRP and Min price columns are visible', () => {
    const specs = itemColumns({ formFields: [], levels, skipMrp: false });
    for (const key of [...MRP, ...MIN]) {
      expect(specs.find((spec) => spec.key === key)?.hidden).toBe(false);
    }
    expect(mrpOffKeys(false).size).toBe(0);
  });

  it('skip_mrp on: the MRP columns are hidden (not left out); Min price stays visible', () => {
    const specs = itemColumns({ formFields: [], levels, skipMrp: true });
    for (const key of MRP) {
      expect(specs.find((spec) => spec.key === key)?.hidden).toBe(true);
    }
    for (const key of MIN) {
      expect(specs.find((spec) => spec.key === key)?.hidden).toBe(false);
    }
    expect([...mrpOffKeys(true)].sort()).toEqual([...MRP].sort());
  });

  it('skip_mrp on: a file\'s MRP column is matched as hidden (the MRP_OFF note), not unknown', () => {
    const specs = itemColumns({ formFields: [], levels, skipMrp: true });
    const match = matchHeaders(['Item name *', 'Unit 1 MRP', 'Unit 2 MRP', 'Min price'], specs);
    expect(match.hidden).toEqual(['Unit 1 MRP', 'Unit 2 MRP']);
    expect(match.unknown).toEqual([]);
    // Only Min price is read (byIndex); the MRP columns are recognised, never read.
    const read = [...match.byIndex.values()].map((spec) => spec.key);
    expect(read).toContain(PRICE_KEYS.min(1));
    expect(read).not.toContain(PRICE_KEYS.mrp(1));
    expect(read).not.toContain(PRICE_KEYS.mrp(2));
  });
});

describe('itemColumns rev 3 (R3-9: blocks, biggest unit first, MORE behind [+])', () => {
  const specs = itemColumns({ formFields: [], levels, skipMrp: false });
  const blocks = itemColumnBlocks(levels);
  const headersOf = (block: string) => specs.filter((spec) => !spec.hidden && blocks.get(spec.key) === block).map((spec) => spec.header);

  it('27 columns in view at 2 price levels: 6 item + 7 per unit, in the mockup order', () => {
    expect(headersOf('ITEM')).toEqual(['Item name *', 'Item group *', 'Brand', 'Tax *', 'HSN code *', 'Prices with tax?']);
    expect(headersOf('U1')).toEqual(['Unit 1 *', 'Unit 1 kg', 'Unit 1 barcode', 'Unit 1 cost', 'Unit 1 Whole Sale', 'Unit 1 Retail', 'Unit 1 MRP']);
    expect(headersOf('U2')).toEqual(['Unit 2', 'Unit 2 in one Unit 1', 'Unit 2 barcode', 'Unit 2 cost', 'Unit 2 Whole Sale', 'Unit 2 Retail', 'Unit 2 MRP']);
    expect(headersOf('U3')).toEqual(['Unit 3', 'Unit 3 in one Unit 2', 'Unit 3 barcode', 'Unit 3 cost', 'Unit 3 Whole Sale', 'Unit 3 Retail', 'Unit 3 MRP']);
    const more = headersOf('MORE');
    expect(more.slice(0, 8)).toEqual(['Default unit', 'Big unit', 'Unit 2 kg', 'Unit 3 kg', 'Cost with tax?', 'Unit 1 min price', 'Unit 2 min price', 'Unit 3 min price']);
    // R3-8: no Stock policy column; no w/o tax twins (R3-5).
    const all = specs.map((spec) => spec.header);
    expect(all.some((header) => /stock policy|w\/o tax/i.test(header))).toBe(false);
    // The blocks run in file order: ITEM, U1, U2, U3, then MORE.
    const order = specs.filter((spec) => !spec.hidden).map((spec) => blocks.get(spec.key));
    expect([...new Set(order)]).toEqual(['ITEM', 'U1', 'U2', 'U3', 'MORE']);
  });

  it('Design sits straight after Sticker, hidden with the card\'s own field (30-12)', () => {
    const at = specs.findIndex((spec) => spec.key === 'item_barcode_sticker');
    expect(specs[at + 1]).toMatchObject({ key: 'item_barcode_sticker_id', header: 'Design', kind: 'LOOKUP', hidden: false });
    const field = { fieldName: 'item_barcode_sticker_id', guiName: 'Sticker design', secondaryText: null, sectionVisible: true, fieldVisible: false };
    const hidden = itemColumns({ formFields: [field], levels, skipMrp: false }).find((spec) => spec.key === field.fieldName);
    expect(hidden).toMatchObject({ hidden: true });
  });

  it('defaults[] leaves the template\'s Design out for a file without that column only (30-12)', () => {
    const own = { value: 'd-1', display: 'Item 50 x 25', source: 'BRANCH' };
    const defaults = { source: 'BRANCH', byKey: new Map([['item_barcode_sticker_id', own]]), units: null, gone: [], policyNotNormal: null } as unknown as ItemImportDefaults;
    const list = (inFile?: Set<string>) => defaultsList(defaults, specs, inFile);
    const without = list(new Set(['item_name_en']));
    expect(without.some((entry) => entry.key === 'item_barcode_sticker_id')).toBe(false);
    for (const all of [list(new Set(['item_barcode_sticker_id'])), list()]) {
      expect(all.find((entry) => entry.key === 'item_barcode_sticker_id')).toMatchObject({ header: 'Design', display: 'Item 50 x 25' });
      expect(all.length).toBe(without.length + 1);
    }
  });

  it('old and short headers are still read (aliases): Barcode, Cost, MRP, Min price, Unit, Unit 2 count', () => {
    const match = matchHeaders(['Item name', 'Unit', 'Barcode', 'Cost', 'Retail price', 'MRP', 'Min price', 'Unit 2 count', 'Unit 2 barcodes'], specs);
    expect([...match.byIndex.values()].map((spec) => spec.key)).toEqual([
      'item_name_en', 'u1_unit', 'u1_barcode', 'u1_cost', 'u1_price_b', 'u1_mrp', 'u1_min', 'u2_count', 'u2_barcode',
    ]);
    expect(match.unknown).toEqual([]);
    // R3-8: a Stock policy column is no longer read (the COLUMN_UNKNOWN note).
    expect(matchHeaders(['Item name', 'Stock policy'], specs).unknown).toEqual(['Stock policy']);
  });

  it('R3-10: a 14-12 header marks an old file; the new template has none', () => {
    expect(oldTemplateMarker(['Item name *', 'Base unit *', 'Unit 2'])).toBe('Base unit *');
    expect(oldTemplateMarker(['Item name', 'Unit 2 holds'])).toBe('Unit 2 holds');
    expect(oldTemplateMarker(['Item name', 'Base weight kg'])).toBe('Base weight kg');
    expect(oldTemplateMarker(['Item name', 'More barcodes'])).toBe('More barcodes');
    expect(oldTemplateMarker(['Item name', 'Cost w/o tax'])).toBe('Cost w/o tax');
    expect(oldTemplateMarker(['Problem', 'Row', 'Item name *', 'Unit 2 Retail w/o tax'])).toBe('Unit 2 Retail w/o tax');
    expect(oldTemplateMarker(specs.map((spec) => spec.header))).toBeNull();
  });

  it('R3-13: the grid lead = name, group, tax, HSN, the units and counts, then each unit\'s prices', () => {
    expect(gridLead(['a', 'b'])).toEqual([
      'item_name_en', 'item_group_id', 'item_default_tax_id', 'item_hsn_code',
      'u1_unit', 'u2_unit', 'u2_count', 'u3_unit', 'u3_count',
      'u1_cost', 'u1_price_a', 'u1_price_b', 'u1_mrp',
      'u2_cost', 'u2_price_a', 'u2_price_b', 'u2_mrp',
      'u3_cost', 'u3_price_a', 'u3_price_b', 'u3_mrp',
    ]);
  });
});
