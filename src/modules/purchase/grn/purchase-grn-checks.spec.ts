import { Prisma } from '@prisma/client';
import { judgeGrnLines, lowestMrp, type GrnLineFact } from './purchase-grn-checks';

const D = (v: number) => new Prisma.Decimal(v);
const fact = (o: Partial<GrnLineFact>): GrnLineFact => ({
  index: 0, lineNo: 1, itemId: 'i1', itemName: 'Soap', challan: D(10), received: D(10), damaged: D(0), free: D(0), damageReasonId: null,
  excess: D(0), excessAction: null, rows: [{ bucket: 'SALEABLE', qty: D(10), mfgDate: null, expiryDate: null, serialNo: null }], ...o,
});

describe('GRN strip + Check column', () => {
  it('a clean line is OK', () => {
    const { issues, checks } = judgeGrnLines([fact({})], new Map(), 'WARN', new Set());
    expect(issues).toEqual([]);
    expect(checks.get(1)!.chips.map((c) => c.code)).toEqual(['OK']);
    expect(checks.get(1)!).not.toHaveProperty('labels');
  });
  it('short vs challan and damage with no reason are WARN', () => {
    const f = fact({ challan: D(8), received: D(6), damaged: D(1), rows: [{ bucket: 'SALEABLE', qty: D(6), mfgDate: null, expiryDate: null, serialNo: null }, { bucket: 'DAMAGED', qty: D(1), mfgDate: null, expiryDate: null, serialNo: null }] });
    const { issues, checks } = judgeGrnLines([f], new Map(), 'WARN', new Set());
    expect(issues.map((i) => [i.code, i.level])).toEqual([['PUR_SHORT_VS_CHALLAN', 'WARN'], ['PUR_GRN_DAMAGE_NO_REASON', 'WARN']]);
    expect(checks.get(1)!.chips.map((c) => c.text)).toEqual(['SHORT 1', '1 DAMAGED']);
  });
  it('shelf life below the minimum: WARN, or REFUSE that an override may pass', () => {
    const shelf = new Map([[1, { pct: 41, min: 60, expired: false }]]);
    expect(judgeGrnLines([fact({})], shelf, 'WARN', new Set()).issues[0]).toMatchObject({ code: 'PUR_SHELF_LIFE', level: 'WARN', needsRight: null });
    expect(judgeGrnLines([fact({})], shelf, 'REFUSE', new Set()).issues[0]).toMatchObject({ code: 'PUR_SHELF_LIFE', level: 'REFUSE', needsRight: 'OVERRIDE' });
    expect(judgeGrnLines([fact({})], shelf, 'OFF', new Set()).issues).toEqual([]);
    expect(judgeGrnLines([fact({})], shelf, 'OFF', new Set()).checks.get(1)!.shelfLifePct).toBe(41);
  });
  it('serial-tracked: have / need chip and a REFUSE (no override) when short', () => {
    const f = fact({ received: D(2), challan: D(2), rows: [{ bucket: 'SALEABLE', qty: D(1), mfgDate: null, expiryDate: null, serialNo: 'S1' }, { bucket: 'SALEABLE', qty: D(1), mfgDate: null, expiryDate: null, serialNo: null }] });
    const { issues, checks } = judgeGrnLines([f], new Map(), 'WARN', new Set(['i1']));
    expect(checks.get(1)!.serials).toEqual({ have: 1, need: '2' });
    expect(issues.map((i) => [i.code, i.level, i.needsRight])).toEqual([['PUR_SERIAL_COUNT', 'REFUSE', null]]);
  });
  it('serial-tracked with one serial per piece: no issue', () => {
    const f = fact({ received: D(2), challan: D(2), rows: [{ bucket: 'SALEABLE', qty: D(1), mfgDate: null, expiryDate: null, serialNo: 'S1' }, { bucket: 'SALEABLE', qty: D(1), mfgDate: null, expiryDate: null, serialNo: 'S2' }] });
    expect(judgeGrnLines([f], new Map(), 'WARN', new Set(['i1'])).issues).toEqual([]);
  });
});

// PO / GRN batch 2026-12-02, D7 (PN-D04): a rate above the MRP is a WARN in the strip (the Post popup), never a refusal
describe('GRN strip — rate above the MRP (D7)', () => {
  it('rate 160 against MRP 150: one WARN naming the line, the item and both figures; the line stays OK', () => {
    const { issues, checks } = judgeGrnLines([fact({ itemName: 'HAMAM Soap', rate: D(160), mrp: D(150) })], new Map(), 'WARN', new Set());
    expect(issues).toEqual([{ code: 'PUR_RATE_ABOVE_MRP', level: 'WARN', lineNo: 1, field: 'lines.0.rate', needsRight: null,
      message: 'Line 1 HAMAM Soap: rate 160.00 is above the MRP 150.00.' }]);
    expect(checks.get(1)!.chips.map((c) => c.code)).toEqual(['OK']);
  });
  it('equal, below, no MRP or MRP 0: nothing', () => {
    for (const o of [{ rate: D(150), mrp: D(150) }, { rate: D(140), mrp: D(150) }, { rate: D(160), mrp: null }, { rate: D(160), mrp: D(0) }, {}])
      expect(judgeGrnLines([fact(o)], new Map(), 'WARN', new Set()).issues).toEqual([]);
  });
  it('a rate just above keeps its places, so it never reads equal to the MRP', () => {
    expect(judgeGrnLines([fact({ rate: new Prisma.Decimal('12.341'), mrp: new Prisma.Decimal('12.34') })], new Map(), 'WARN', new Set()).issues[0].message)
      .toBe('Line 1 Soap: rate 12.341 is above the MRP 12.34.');
  });
  it('comes after shelf life and before serials, whatever the shelf-life mode', () => {
    const shelf = new Map([[1, { pct: 0, min: 60, expired: true }]]);
    const f = fact({ rate: D(30), mrp: D(25), rows: [{ bucket: 'SALEABLE', qty: D(10), mfgDate: null, expiryDate: new Date('2026-09-30T00:00:00Z'), serialNo: null }] });
    expect(judgeGrnLines([f], shelf, 'REFUSE', new Set(['i1'])).issues.map((i) => [i.code, i.level]))
      .toEqual([['PUR_SHELF_LIFE', 'REFUSE'], ['PUR_RATE_ABOVE_MRP', 'WARN'], ['PUR_SERIAL_COUNT', 'REFUSE']]);
  });
  it('lowestMrp: the lowest MRP above 0 of the line and its rows (a row without one takes the line\'s)', () => {
    expect(lowestMrp(150, [])!.toString()).toBe('150');
    expect(lowestMrp(150, [170, null, 140])!.toString()).toBe('140');
    expect(lowestMrp(null, [null, 0, 180])!.toString()).toBe('180');
    expect(lowestMrp(undefined, [])).toBeNull();
    expect(lowestMrp(0, [null])).toBeNull();
  });
});
