import { Prisma } from '@prisma/client';
import { belowCostActionOf, markupOf, pairOf, priceFindings, round2, withTax, withoutTax, type PriceTax } from './item-import.prices';

const D = (v: string | number) => new Prisma.Decimal(v);
const tax = (gst: number, cessPerc = 0, cessQty = 0): PriceTax => ({ gst: D(gst), cessPerc: D(cessPerc), cessQty: D(cessQty) });

describe('Item Import prices (plan decisions 5–8)', () => {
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

  it('a pair: either twin fills the other, both must agree within a paisa (the mockup C7 rows)', () => {
    expect(pairOf(D('118'), null, tax(18))).toEqual({ kind: 'OK', price: D('118'), wot: D('100.00'), worked: 'WOT' });
    expect(pairOf(null, D('100'), tax(18))).toEqual({ kind: 'OK', price: D('118.00'), wot: D('100'), worked: 'PRICE' });
    const retail = pairOf(null, D('84.75'), tax(18));
    expect(retail.kind === 'OK' && retail.price.toFixed(2)).toBe('100.01');
    expect(pairOf(D('118'), D('99'), tax(18)).kind).toBe('DIFFER');
    expect(pairOf(D('100.01'), D('84.75'), tax(18)).kind).toBe('OK');
    expect(pairOf(D('100'), D('84.75'), tax(18)).kind).toBe('OK');
    expect(pairOf(null, null, tax(18))).toEqual({ kind: 'BLANK' });
    expect(pairOf(D('50'), null, null)).toEqual({ kind: 'OK', price: D('50'), wot: D(0), worked: null });
  });

  it('review fix 1: a price with tax below the per-unit cess works out below 0 w/o tax = BELOW_CESS', () => {
    const cess5 = tax(12, 0, 5);
    // The review's case: GST 12% + cess Rs 5 a unit, Cost 3.00 -> w/o tax -1.79.
    const low = pairOf(D('3'), null, cess5);
    expect(low.kind).toBe('BELOW_CESS');
    expect(low.kind === 'BELOW_CESS' && [low.wot.toFixed(2), low.cess.toFixed(2), low.price.toFixed(2)]).toEqual(['-1.79', '5.00', '3.00']);
    // One paisa below still refuses; the cess itself is 0 w/o tax and goes through.
    expect(pairOf(D('4.99'), null, cess5).kind).toBe('BELOW_CESS');
    expect(pairOf(D('5'), null, cess5)).toEqual({ kind: 'OK', price: D('5'), wot: D('0.00'), worked: 'WOT' });
    // A w/o tax figure worked into a price is never below the cess.
    expect(pairOf(null, D('0'), cess5)).toEqual({ kind: 'OK', price: D('5.00'), wot: D('0'), worked: 'PRICE' });
    // Both typed and agreeing within a paisa: the typed w/o tax (0 or more) is kept.
    expect(pairOf(D('4.99'), D('0'), cess5).kind).toBe('OK');
    // No cess: a small price is fine.
    expect(pairOf(D('0.50'), null, tax(18)).kind).toBe('OK');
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
