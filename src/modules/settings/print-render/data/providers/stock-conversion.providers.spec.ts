import { scvPrintRows } from './stock-conversion.providers';
import type { ScvDocument } from '../../../../stocks/stock-conversion/stock-conversion.present';

/**
 * Kit phase 1 B1 — the print rows of a Make (review N4, fix batch 11-30): the COST panel matches a
 * made line to its input by the input's ID (two inputs may share a name), and its packing is the
 * lines' stored packing value (the rounding paisa included), not rate × qty again. A blank Actual
 * used prints the server's default (P2).
 */

const item = (over: Record<string, unknown>) => ({
  lineId: null,
  lineNo: 1,
  itemId: 'p',
  itemName: 'Pack',
  itemCode: null,
  unitId: null,
  unitName: 'Packet',
  isPack: true,
  inputText: 'SUGAR',
  inputItemId: 'sugar-a',
  inputPer1: 1,
  qty: 30000,
  inputNeeded: 30000,
  inputUnitName: 'Kilogram',
  batchNo: null,
  packedOn: '2026-11-24',
  expiryDate: null,
  expirySuggested: null,
  expiryCap: null,
  expiryCapFrom: null,
  packingRate: 0,
  packingValue: -0.01,
  costRate: 0.033333,
  costRateWithGst: null,
  value: 999.99,
  taxPerc: 0,
  mrp: null,
  price: null,
  newMrp: null,
  newPrice: null,
  onShelf: null,
  shelfMin: null,
  stickers: 0,
  lotId: null,
  inStock: null,
  choices: [],
  srcConversion: null,
  problem: null,
  ...over,
});
const input = (over: Record<string, unknown>) => ({
  rowNo: 1,
  inputItemId: 'sugar-a',
  inputName: 'SUGAR',
  unitName: 'Kilogram',
  forText: '',
  fromGodownId: 'g',
  fromGodownName: 'Main',
  fromRule: 'STORED',
  inStock: null,
  allowsNegative: true,
  needed: 30000,
  actualUsed: null,
  actualUsedDefault: 30000.6,
  sameMaterialScrap: 0.6,
  lossQty: 0,
  lossPct: 0,
  allowedPct: 0,
  allowedQty: 0,
  check: 'WITHIN',
  shortBy: 0,
  canMake: null,
  lots: [],
  costRate: 0.033333,
  value: 1000,
  scrapValue: 0,
  writtenOffQty: 0,
  writtenOffValue: 0,
  intoItems: 1000,
  perUnitMade: 0.033333,
  bucket: 'SALEABLE',
  per1: null,
  back: null,
  backDefault: null,
  problem: null,
  ...over,
});

describe('scvPrintRows — the COST panel (review N4) and a blank Actual used (P2)', () => {
  const doc = {
    header: { mode: 'MAKE', title: 'REPACK', refno: 'SCV/1', docDate: '2026-11-24', status: 'POSTED' },
    items: [
      item({}),
      item({ lineNo: 2, itemId: 'q', inputItemId: 'sugar-b', packingRate: 0.8, packingValue: 24.01, qty: 30, value: 1238.41 }),
    ],
    inputs: [input({}), input({ rowNo: 2, inputItemId: 'sugar-b', actualUsed: 30, actualUsedDefault: 30, needed: 30, value: 1214.4, intoItems: 1214.4 })],
    scrap: [],
    totals: { lines: 2, inputs: 2, madeQty: 30030, madeValue: 2238.4, inputValue: 2214.4, packingValue: 24, scrapValue: 0, writtenOffValue: 0, backValue: 0, outValue: 2214.4, backScaled: false },
    checks: { aboveLoss: [], belowCost: [], short: [], canMake: [] },
  } as unknown as ScvDocument;
  const rows = scvPrintRows(doc, { companyName: '', companyAddress: '', companyGstin: '', branchName: '', preparedBy: '', printedBy: '', at: new Date() });

  it('two inputs of one name: each row takes only its own lines, by id; packing = the stored packing value', () => {
    expect(rows.cost.map((r) => [r.input_name, r.packing, r.into_items])).toEqual([
      ['SUGAR', -0.01, 999.99],
      ['SUGAR', 24.01, 1238.41],
    ]);
  });

  it('a blank Actual used prints the server\'s default (needed + same-material scrap)', () => {
    expect([rows.inputs[0].actual_used, rows.inputs[0].actual_used_text, rows.cost[0].used_text]).toEqual([30000.6, '30,000.6', '30,000.6 Kilogram']);
    expect(rows.inputs[1].actual_used).toBe(30);
  });
});
