import { Prisma } from '@prisma/client';
import type { PriceRow } from 'src/modules/stocks/selling-price-bulk/purchase-price-rows.rules';
import { judgeLines, priceLevelFacts, type LineFact, type PriceLevelNames, type RateRef } from './purchase-invoice-checks';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const fact = (over: Partial<LineFact> = {}): LineFact => ({
  index: 0, lineNo: 1, itemId: 'item-1', itemName: 'Surf', factor: D(1), billed: D(10), taxable: D(1000), costInclUnit: D(118),
  pieces: D(10), srcType: null, srcItemId: null, serials: [], mrps: [], sellA: null,
  pendingShort: D(0), shortValue: D(0), gstOnShort: D(0), priceUpdateResult: null, ...over,
});
const none = { tracked: new Set<string>(), onHand: new Set<string>() };

describe('purchase invoice checks (S4 / S7)', () => {
  it('rate over the PO beyond tolerance: WARN that needs OVERRIDE, Check shows the % and the PO', () => {
    const refs = new Map<number, RateRef>([[1, { basis: 'PO', refno: 'PO/1', refBase: D(96.9) }]]);
    const { issues, checks } = judgeLines([fact()], refs, 2, none, new Map());
    expect(issues.map((i) => [i.code, i.level, i.needsRight])).toEqual([['PUR_RATE_ABOVE_PO', 'WARN', 'OVERRIDE']]);
    expect(checks.get(1)!.rate).toMatchObject({ basis: 'PO', refno: 'PO/1', billRate: '100.00', diffPct: '3.20', over: true });
  });

  it('within tolerance: no entry, Check still carries the comparison', () => {
    const refs = new Map<number, RateRef>([[1, { basis: 'LAST', refno: 'PUR/9', refBase: D(99) }]]);
    const { issues, checks } = judgeLines([fact()], refs, 2, none, new Map());
    expect(issues).toEqual([]);
    expect(checks.get(1)!.rate!.over).toBe(false);
  });

  it('over the last purchase: information only (no right, no hold)', () => {
    const refs = new Map<number, RateRef>([[1, { basis: 'LAST', refno: 'PUR/9', refBase: D(90) }]]);
    const { issues } = judgeLines([fact()], refs, 2, none, new Map());
    expect(issues.map((i) => [i.code, i.needsRight])).toEqual([['PUR_RATE_ABOVE_LAST', null]]);
  });

  it('short qty parked: WARN with value and GST', () => {
    const { issues } = judgeLines([fact({ pendingShort: D(2), shortValue: D(900), gstOnShort: D(45) })], new Map(), 2, none, new Map());
    expect(issues[0]).toMatchObject({ code: 'PUR_SHORT_QTY', level: 'WARN', lineNo: 1 });
    expect(issues[0].message).toContain('900.00 + GST 45.00');
  });

  it('serial-tracked line: count must equal pieces; duplicates (case-folded, or on hand) refuse', () => {
    const tracked = { tracked: new Set(['item-1']), onHand: new Set(['item-1|SN9']) };
    const { issues, checks } = judgeLines([fact({ pieces: D(3), serials: ['sn1', 'SN1', 'sn9'] })], new Map(), 2, tracked, new Map());
    expect(issues.map((i) => i.code).sort()).toEqual(['PUR_SERIAL_DUPLICATE', 'PUR_SERIAL_DUPLICATE']);
    expect(checks.get(1)!.serials).toEqual({ have: 3, need: '3' });
    const short = judgeLines([fact({ pieces: D(5), serials: ['a', 'b', 'c', 'd'] })], new Map(), 2, tracked, new Map());
    expect(short.issues).toEqual([expect.objectContaining({ code: 'PUR_SERIAL_COUNT', level: 'REFUSE' })]);
  });

  it('a GRN line is not serial-counted here (its serials came on the GRN)', () => {
    const { issues } = judgeLines([fact({ srcType: 'GRN', pieces: D(3) })], new Map(), 2, { tracked: new Set(['item-1']), onHand: new Set() }, new Map());
    expect(issues).toEqual([]);
  });

  it('NEW MRP when the line MRP is not among the MRPs on hand; PRICE KEPT from the stored result', () => {
    const { checks } = judgeLines([fact({ mrps: [D(16)], priceUpdateResult: 'KEPT_NEWER' })], new Map(), 2, none, new Map([['item-1', [D(14)]]]));
    expect(checks.get(1)!.newMrp).toEqual({ mrp: '16.00', stockMrps: ['14.00'] });
    expect(checks.get(1)!.priceKept).toBe(true);
    const same = judgeLines([fact({ mrps: [D(14)] })], new Map(), 2, none, new Map([['item-1', [D(14)]]]));
    expect(same.checks.get(1)!.newMrp).toBeNull();
  });

  it('Sell A below cost / above MRP warn', () => {
    const { issues } = judgeLines([fact({ sellA: D(200), mrps: [D(150)], costInclUnit: D(118) }), fact({ index: 1, lineNo: 2, sellA: D(100) })], new Map(), 2, none, new Map());
    expect(issues.map((i) => [i.lineNo, i.code])).toEqual([[1, 'PUR_PRICE_ABOVE_MRP'], [2, 'PUR_PRICE_BELOW_COST']]);
  });

  it('P9 — a sell below the line\'s MSP warns (Post writes neither); none without an MSP or with every sell at / above it', () => {
    const sells = [{ level: 'A' as const, price: D(130) }, { level: 'B' as const, price: D(119.5) }, { level: 'C' as const, price: D(110) }];
    const { issues } = judgeLines([fact({ sells, minPrice: D(120) })], new Map(), 2, none, new Map());
    expect(issues).toEqual([expect.objectContaining({ code: 'PUR_PRICE_BELOW_MSP', level: 'WARN', lineNo: 1, field: 'lines.0.minPrice', needsRight: null })]);
    expect(issues[0].message).toBe('Line 1 Surf: Sell B 119.50, Sell C 110.00 are below the MSP 120.00 — Post will not update this item\'s prices or MSP. Raise the price or lower the MSP.');
    expect(judgeLines([fact({ sells, minPrice: null })], new Map(), 2, none, new Map()).issues).toEqual([]);
    expect(judgeLines([fact({ sells, minPrice: D(0) })], new Map(), 2, none, new Map()).issues).toEqual([]);
    expect(judgeLines([fact({ sells, minPrice: D(110) })], new Map(), 2, none, new Map()).issues).toEqual([]);
  });

  // PI item card prices (plan 2026-12-21 §5.2, PIP-09) — every level of every row the line holds, named; WARN as before
  describe('price rows: level-wise warnings (rule=LEVEL)', () => {
    const names: PriceLevelNames = new Map([[1, { code: 'WS', active: true }], [2, { code: 'RET', active: true }], [3, { code: 'BWH', active: false }]]);
    const lvl = (row: number, unit: string, level: number, price: number, extra: { cost?: number; mrps?: number[]; min?: number } = {}) => ({
      row, unit, level, price: D(price), cost: extra.cost === undefined ? null : D(extra.cost), mrps: (extra.mrps ?? []).map(D), min: extra.min === undefined ? null : D(extra.min),
    });

    it('below cost / above MRP / below minimum: one WARN per level per row (incl. the units that follow), with the wording params', () => {
      const f = fact({
        itemName: 'GOLD WINNER OIL 1L', sellA: D(1), mrps: [D(0.5)],
        priceLevels: [
          lvl(0, 'BOX', 1, 1940, { cost: 1960, mrps: [2220], min: 1850 }),
          lvl(0, 'BOX', 2, 2250, { cost: 1960, mrps: [2220], min: 1850 }),
          lvl(1, 'PCS', 1, 150, { cost: 154, mrps: [185], min: 160 }),
          lvl(1, 'PCS', 3, 100, { cost: 154 }),   // a level the company does not use: not judged
          lvl(1, 'PCS', 2, 0, { cost: 154 }),     // no price: not judged
        ],
      });
      const { issues } = judgeLines([f], new Map(), 2, none, new Map(), names);
      expect(issues.map((i) => [i.code, i.rule, i.level, i.field, i.params])).toEqual([
        ['PUR_PRICE_BELOW_COST', 'LEVEL', 'WARN', 'lines.0.priceRows.0.levels.1', { n: 1, item: 'GOLD WINNER OIL 1L', unit: 'BOX', level: 'WS', price: '1,940.00', cost: '1,960.00' }],
        ['PUR_PRICE_ABOVE_MRP', 'LEVEL', 'WARN', 'lines.0.priceRows.0.levels.2', { n: 1, item: 'GOLD WINNER OIL 1L', unit: 'BOX', level: 'RET', price: '2,250.00', mrp: '2,220.00' }],
        ['PUR_PRICE_BELOW_COST', 'LEVEL', 'WARN', 'lines.0.priceRows.1.levels.1', { n: 1, item: 'GOLD WINNER OIL 1L', unit: 'PCS', level: 'WS', price: '150.00', cost: '154.00' }],
        ['PUR_PRICE_BELOW_MSP', 'LEVEL', 'WARN', 'lines.0.priceRows.1.levels.1', { n: 1, item: 'GOLD WINNER OIL 1L', unit: 'PCS', level: 'WS', price: '150.00', min: '160.00' }],
      ]);
      expect(issues[0].message).toBe('Line 1: WS price 1,940.00 of GOLD WINNER OIL 1L BOX is below its cost 1,960.00.');
      expect(issues[1].message).toBe('Line 1: RET price 2,250.00 of GOLD WINNER OIL 1L BOX is above the MRP 2,220.00.');
      expect(issues[3].message).toBe('Line 1: WS price 150.00 of GOLD WINNER OIL 1L PCS is below its minimum 160.00.');
      // the line's Sell A checks are left out when it holds rows (its Sell A 1 is below the cost 118 and above the MRP 0.50)
      expect(issues.some((i) => !i.rule)).toBe(false);
    });

    it('the bought row is judged by what Post writes: the line\'s typed MSP, else the row\'s MIN, else the MSP the line shows; MRP: the line\'s, else the row\'s', () => {
      type Row = PriceRow;
      const row = (over: Partial<Row> = {}): Row => ({
        kind: 'BOUGHT', uomId: 'box', unitName: 'BOX', ratio: null, ipmId: null, target: 'ALL', profitType: 'By %', roundOff: 1,
        costWot: 1800, cost: 1890, edited: true, levels: [{ level: 1, price: 1950, wot: null, markupPerc: null, kept: null, typed: true }],
        maxPrice: null, minPrice: null, ...over,
      });
      type Line = Parameters<typeof priceLevelFacts>[1];
      const line = (over: Partial<Line> = {}): Line => ({
        uomId: 'box', unitName: 'BOX', costInclUnit: D(1890), mrps: [], typedMin: null, shownMin: null, ...over,
      });
      const codes = (rows: Row[], l = line()) =>
        judgeLines([fact({ itemName: 'ZT OIL', priceLevels: priceLevelFacts(rows, l) })], new Map(), 2, none, new Map(), names).issues
          .map((i) => [i.code, i.params?.min ?? i.params?.mrp ?? null]);
      // the api-tester case: MIN 2000 on the row only, WS 1,950 above the cost 1,890 → below the minimum the Post writes
      expect(codes([row({ minPrice: 2000 })])).toEqual([['PUR_PRICE_BELOW_MSP', '2,000.00']]);
      // the item's minimum today (shown, not typed) gives way to the row's MIN, which Post writes
      expect(codes([row({ minPrice: 2000 })], line({ shownMin: D(1500) }))).toEqual([['PUR_PRICE_BELOW_MSP', '2,000.00']]);
      expect(codes([row({ minPrice: 0 })], line({ shownMin: D(2000) }))).toEqual([]);   // MIN 0 clears it: nothing to judge
      expect(codes([row()], line({ shownMin: D(2000) }))).toEqual([['PUR_PRICE_BELOW_MSP', '2,000.00']]);   // no row MIN: today's
      // a typed MSP on the line is what Post writes first
      expect(codes([row({ minPrice: 2000 })], line({ typedMin: D(1900) }))).toEqual([]);
      expect(codes([row({ minPrice: 1900 })], line({ typedMin: D(2000) }))).toEqual([['PUR_PRICE_BELOW_MSP', '2,000.00']]);
      // MRP: the line's when it has one, else the row's MAX (a plain item's MAX, as Post writes it)
      expect(codes([row({ maxPrice: 1900 })])).toEqual([['PUR_PRICE_ABOVE_MRP', '1,900.00']]);
      expect(codes([row({ maxPrice: 1900 })], line({ mrps: [D(2000)] }))).toEqual([]);
      expect(codes([row({ maxPrice: 2000 })], line({ mrps: [D(1900)] }))).toEqual([['PUR_PRICE_ABOVE_MRP', '1,900.00']]);
      // a following unit: its own row's MIN / MAX
      expect(codes([row({ kind: 'CHAIN', uomId: 'pcs', unitName: 'PCS', cost: 157.5, minPrice: 2000, maxPrice: 1900 })], line({ typedMin: D(1000) })))
        .toEqual([['PUR_PRICE_ABOVE_MRP', '1,900.00'], ['PUR_PRICE_BELOW_MSP', '2,000.00']]);
    });

    it('a line without rows keeps today\'s Sell A wording', () => {
      const { issues } = judgeLines([fact({ sellA: D(100) })], new Map(), 2, none, new Map(), names);
      expect(issues.map((i) => [i.code, i.rule])).toEqual([['PUR_PRICE_BELOW_COST', undefined]]);
    });
  });
});
