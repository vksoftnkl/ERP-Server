import { Prisma } from '@prisma/client';
import { belowCostActionOf, figureOf, markupOf, priceFindings, round2, shareOf, withTax, withoutTax, type PriceTax } from './item-import.prices';

const D = (v: string | number) => new Prisma.Decimal(v);
const tax = (gst: number, cessPerc = 0, cessQty = 0): PriceTax => ({ gst: D(gst), cessPerc: D(cessPerc), cessQty: D(cessQty) });

describe('Item Import prices (plan decisions 5–8, rev 3 R3-3 / R3-5)', () => {
  it('withTax / withoutTax are the card\'s ItemPriceRule formulas (5 rates, cess %, per-unit cess)', () => {
    // Golden numbers worked by ItemPriceRule (double) and rounded to 2 places.
    const cases: [PriceTax, string, string][] = [
      [tax(0), '100', '100.00'],
      [tax(5), '100', '105.00'],
      [tax(12), '84.75', '94.92'],
      [tax(18), '84.75', '100.01'],
      [tax(28, 12), '100', '140.00'],
      [tax(28, 0, 1.5), '100', '129.50'],
    ];
    for (const [t, wot, price] of cases) {
      expect(round2(withTax(D(wot), t)).toFixed(2)).toBe(price);
    }
    expect(round2(withoutTax(D('118'), tax(18))).toFixed(2)).toBe('100.00');
    expect(round2(withoutTax(D('129.50'), tax(28, 0, 1.5))).toFixed(2)).toBe('100.00');
    expect(round2(withoutTax(D('140'), tax(28, 12))).toFixed(2)).toBe('100.00');
  });

  it('R3-5: one figure through its switch; the twin worked out at the tax, 2 places', () => {
    // Typed with tax (the switch blank / Yes): the w/o tax figure is worked out.
    expect(figureOf(D('60'), true, tax(12))).toEqual({ kind: 'OK', price: D('60'), wot: D('53.57'), twinWorked: true });
    // Typed without tax (No): the figure with tax is worked out.
    expect(figureOf(D('72'), false, tax(12))).toEqual({ kind: 'OK', price: D('80.64'), wot: D('72'), twinWorked: true });
    const retail = figureOf(D('84.75'), false, tax(18));
    expect(retail.kind === 'OK' && retail.price.toFixed(2)).toBe('100.01');
    // No tax known: nothing is worked out (the row has its own tax problem).
    expect(figureOf(D('50'), true, null)).toEqual({ kind: 'OK', price: D('50'), wot: D(0), twinWorked: false });
    expect(figureOf(D('50'), false, null)).toEqual({ kind: 'OK', price: D(0), wot: D('50'), twinWorked: false });
  });

  it('R3-3 (owner 17-12): a named unit\'s blank cost = its share of the typed cost, to the paisa', () => {
    // test17: BOX 60 (holds 120) → DZ (holds 12) 6.00 ÷ 10, PCS (holds 1) 0.50 ÷ 120.
    expect(shareOf(D('60'), D(120), D(12))).toEqual({ value: D('6.00'), op: '÷', count: D(10) });
    const pcs = shareOf(D('60'), D(120), D(1));
    expect([pcs.value.toFixed(2), pcs.op, pcs.count.toString()]).toEqual(['0.50', '÷', '120']);
    // Going up multiplies: PCS 3.00 (holds 1) → BOX (holds 24) 72.00 × 24.
    const box = shareOf(D('3'), D(1), D(24));
    expect([box.value.toFixed(2), box.op, box.count.toString()]).toEqual(['72.00', '×', '24']);
    // From the typed figure, never a rounded middle unit: 100 ÷ 120 = 0.83; 7 ÷ 120 = 0.06.
    expect(shareOf(D('100'), D(120), D(1)).value.toFixed(2)).toBe('0.83');
    expect(shareOf(D('7'), D(120), D(1)).value.toFixed(2)).toBe('0.06');
  });

  it('review fix 1: a figure with tax below the per-unit cess works out below 0 w/o tax = BELOW_CESS', () => {
    const cess5 = tax(12, 0, 5);
    // The review's case: GST 12% + cess Rs 5 a unit, Cost 3.00 -> w/o tax -1.79.
    const low = figureOf(D('3'), true, cess5);
    expect(low.kind).toBe('BELOW_CESS');
    expect(low.kind === 'BELOW_CESS' && [low.wot.toFixed(2), low.cess.toFixed(2), low.price.toFixed(2)]).toEqual(['-1.79', '5.00', '3.00']);
    // One paisa below still refuses; the cess itself is 0 w/o tax and goes through.
    expect(figureOf(D('4.99'), true, cess5).kind).toBe('BELOW_CESS');
    expect(figureOf(D('5'), true, cess5)).toEqual({ kind: 'OK', price: D('5'), wot: D('0.00'), twinWorked: true });
    // A w/o tax figure worked into a price is never below the cess.
    expect(figureOf(D('0'), false, cess5)).toEqual({ kind: 'OK', price: D('5.00'), wot: D('0'), twinWorked: true });
    // No cess: a small price is fine.
    expect(figureOf(D('0.50'), true, tax(18)).kind).toBe('OK');
  });

  it('the card\'s price checks, below cost by inventory.below_cost_price', () => {
    const line = { cost: D(100), mrp: D(150), min: D(90), levels: [{ slot: 'a', price: D(95) }, { slot: 'b', price: D(160) }] };
    const codes = (belowCost: 'restrict' | 'warning' | 'allow') =>
      priceFindings(line, { skipMrp: false, belowCost }).map((f) => `${f.code}:${f.severity}`);
    expect(codes('warning')).toEqual(['PRICE_BELOW_COST:WARNING', 'PRICE_ABOVE_MRP:ERROR']);
    expect(codes('restrict')).toEqual(['PRICE_BELOW_COST:ERROR', 'PRICE_ABOVE_MRP:ERROR']);
    expect(codes('allow')).toEqual(['PRICE_ABOVE_MRP:ERROR']);
    expect(priceFindings(line, { skipMrp: true, belowCost: 'allow' })).toEqual([]);
    const bad = priceFindings({ cost: D(200), mrp: D(150), min: D(160), levels: [{ slot: 'a', price: D(155) }] }, { skipMrp: false, belowCost: 'allow' });
    expect(bad.map((f) => f.code)).toEqual(['MIN_ABOVE_MRP', 'MRP_BELOW_COST', 'PRICE_ABOVE_MRP', 'PRICE_BELOW_MIN']);
    expect(belowCostActionOf('RESTRICT')).toBe('restrict');
    expect(belowCostActionOf(null)).toBe('warning');
  });

  it('the markup the card sends: % on cost w/o tax, 0 for a level with no figure', () => {
    expect(markupOf(D(130), D('110.17'), D(100)).toString()).toBe('10.17');
    expect(markupOf(D(0), D(0), D(28800)).toString()).toBe('0');
    expect(markupOf(D(130), D('110.17'), D(0)).toString()).toBe('0');
  });
});
