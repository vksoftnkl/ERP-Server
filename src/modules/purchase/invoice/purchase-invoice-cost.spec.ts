import { Prisma } from '@prisma/client';
import { calcGstPieces, calcPurchase, gstBreakup, type CalcIn } from '../common/purchase-calc';
import { cessShareOf, costInclOf, costWotUnitOf, gstBillState, piecesOf, rateFromCostIncl, solveTypedCostIncl, type TypedCostLine } from './purchase-invoice-cost';

/**
 * PI item card prices (plan pi-item-card-prices 2026-12-21 rev 2 §3.2, §3.4, §5.2, §5.5) — the GST Bill tick (PIP-G1 / G2 /
 * G5 / G6) and Cost incl. (PIP-10 / 11 / 13). Every expected figure is the plan's table, worked by hand.
 */
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const s = (v: Prisma.Decimal) => v.toFixed(2);

/** A line's Cost incl. as the answer shows it (landed a base unit × factor, its own tax, the cess a unit spread over the pieces). */
function inclOf(out: ReturnType<typeof calcPurchase>, li: CalcIn['lines'][0], at = 0) {
  const l = out.lines[at];
  const wot = costWotUnitOf(l.landedCostWot, li.toBaseFactor ?? 1);
  const cessOn = !l.cess.isZero();
  const share = cessShareOf(li.cessPerUnit ?? 0, li.billedQty, piecesOf(li.billedQty, li.receivedQty, li.damagedQty, li.freeQty));
  return { wot, incl: costInclOf(wot, l.gstPct, cessOn ? D(li.cessPct ?? 0) : 0, cessOn ? share : 0, l.itcClass) };
}
function lineCost(input: CalcIn) {
  const out = calcPurchase(input);
  return { out, ...inclOf(out, input.lines[0]) };
}

describe('purchase-invoice-cost', () => {
  describe('GST Bill tick (PIP-G1 / G5 / G6)', () => {
    it('a regular supplier: ticked on New (omitted), unticked when sent false; not locked', () => {
      expect(gstBillState('REGULAR', undefined, false)).toEqual({ gstBill: true, locked: null, refuse: false });
      expect(gstBillState('REGULAR', true, false)).toEqual({ gstBill: true, locked: null, refuse: false });
      expect(gstBillState('REGULAR', false, false)).toEqual({ gstBill: false, locked: null, refuse: false });
    });

    it('review S5 — an EDIT that does not send the tick (an older desktop) keeps the draft\'s stored tick; omitted = ticked only on New', () => {
      // edit of an unticked draft, tick not sent → stays unticked (no GST silently turned back on)
      expect(gstBillState('REGULAR', undefined, false, false)).toEqual({ gstBill: false, locked: null, refuse: false });
      expect(gstBillState('REGULAR', undefined, false, true)).toEqual({ gstBill: true, locked: null, refuse: false });
      // what is sent always wins over the stored tick
      expect(gstBillState('REGULAR', true, false, false)).toEqual({ gstBill: true, locked: null, refuse: false });
      expect(gstBillState('REGULAR', false, false, true)).toEqual({ gstBill: false, locked: null, refuse: false });
      // a new bill (nothing stored): omitted = ticked
      expect(gstBillState('REGULAR', undefined, false, null)).toEqual({ gstBill: true, locked: null, refuse: false });
      // the supplier / sister-sale locks are not loosened by a stored false
      expect(gstBillState('COMPOSITION', undefined, false, true)).toEqual({ gstBill: false, locked: 'SUPPLIER', refuse: false });
      expect(gstBillState('REGULAR', undefined, true, false)).toEqual({ gstBill: true, locked: 'SISTER_SALE', refuse: false });
    });

    it('composition / unregistered supplier: saved false whatever is sent, locked SUPPLIER', () => {
      expect(gstBillState('COMPOSITION', true, false)).toEqual({ gstBill: false, locked: 'SUPPLIER', refuse: false });
      expect(gstBillState('UNREGISTERED', undefined, false)).toEqual({ gstBill: false, locked: 'SUPPLIER', refuse: false });
      expect(gstBillState('COMPOSITION', false, true)).toEqual({ gstBill: false, locked: 'SUPPLIER', refuse: false });
    });

    it('a sister company sale: stays ticked (locked SISTER_SALE); sent false is refused (PUR_GST_BILL_LOCKED)', () => {
      expect(gstBillState('REGULAR', undefined, true)).toEqual({ gstBill: true, locked: 'SISTER_SALE', refuse: false });
      expect(gstBillState('REGULAR', false, true)).toEqual({ gstBill: true, locked: 'SISTER_SALE', refuse: true });
    });
  });

  describe('the calculation with GST Bill unticked (PIP-G2)', () => {
    const bill = (gstBill: boolean | null, supplierTaxMode: CalcIn['supplierTaxMode'] = 'REGULAR'): CalcIn => ({
      interState: false, supplierTaxMode, gstBill,
      lines: [{ key: 'a', billedQty: 10, rate: 100, gstPct: 5, cessPct: 1, cessPerUnit: 2, itcClass: 'ELIGIBLE' }],
      charges: [{ key: 'pack', type: 'ADD', method: 'FIXED', rate: 100, alloc: 'VALUE', beforeTax: false, onBill: true, landingCost: true, taxPct: 18 }],
    });

    it('every line and on-bill charge at 0 % GST and cess, no ITC; the line keeps its own ITC class; landed = what was paid', () => {
      const input = bill(false);
      const r = calcPurchase(input);
      const l = r.lines[0];
      expect([s(l.gstPct), s(l.cgst), s(l.sgst), s(l.igst), s(l.cess), s(l.total)]).toEqual(['0.00', '0.00', '0.00', '0.00', '0.00', '1000.00']);
      expect(l.itcClass).toBe('ELIGIBLE');
      expect([s(l.itcEligible), s(l.itcPending), s(l.itcIneligible)]).toEqual(['0.00', '0.00', '0.00']);
      expect([s(r.cgst), s(r.sgst), s(r.chargeTax), s(r.netPayable)]).toEqual(['0.00', '0.00', '0.00', '1100.00']);
      expect(l.landedCostWot.toFixed(6)).toBe('110.000000'); // (1,000 + the 100 charge) ÷ 10
      expect(gstBreakup(calcGstPieces(input, r)).every((row) => s(row.cgst) === '0.00' && s(row.sgst) === '0.00')).toBe(true);
    });

    it('ticked (or omitted) is today\'s bill: 5 % + cess 1 % + 2 a unit, the charge\'s own 18 %', () => {
      for (const flag of [true, null]) {
        const r = calcPurchase(bill(flag));
        expect([s(r.lines[0].cgst), s(r.lines[0].cess), s(r.chargeTax)]).toEqual(['25.00', '30.00', '18.00']);
      }
    });

    it('a composition supplier stays today\'s bill of supply (ITC class COMPOSITION), the flag changes nothing', () => {
      const today = calcPurchase(bill(null, 'COMPOSITION'));
      const flagged = calcPurchase(bill(false, 'COMPOSITION'));
      expect(today.lines[0].itcClass).toBe('COMPOSITION');
      expect(JSON.stringify(flagged)).toBe(JSON.stringify(today));
    });
  });

  describe('Cost incl. = Cost w/o × (1 + GST %), per the billed unit (plan §3.2)', () => {
    const one = (over: Partial<CalcIn['lines'][0]> = {}, extra: Partial<CalcIn> = {}) =>
      lineCost({ interState: false, lines: [{ key: 'a', billedQty: 10, rate: 100, gstPct: 5, ...over }], ...extra });

    it('plain: 100.00 → 105.00', () => {
      const r = one();
      expect([r.wot.toFixed(6), s(r.incl)]).toEqual(['100.000000', '105.00']);
    });

    it('free goods, 10 + 2 free @ 100: 83.333333 → 87.50', () => {
      const r = one({ freeQty: 2 });
      expect([r.wot.toFixed(6), s(r.incl)]).toEqual(['83.333333', '87.50']);
    });

    it('pack unit, 2 BOX @ 1,200: 1,200.00 → 1,260.00 a BOX', () => {
      const r = one({ billedQty: 2, rate: 1200, toBaseFactor: 12 });
      expect([r.wot.toFixed(4), s(r.incl)]).toEqual(['1200.0000', '1260.00']);
    });

    it('after-tax freight 30: 103.00 → 108.15', () => {
      const r = one({}, { charges: [{ key: 'f', type: 'ADD', method: 'FIXED', rate: 30, alloc: 'VALUE', beforeTax: false, onBill: true, landingCost: true }] });
      expect([r.wot.toFixed(6), s(r.incl)]).toEqual(['103.000000', '108.15']);
    });

    it('GST not claimable (ineligible / blocked): 105.00 → 105.00', () => {
      expect(s(one({ itcClass: 'INELIGIBLE' }).incl)).toBe('105.00');
      expect(s(one({ itcClass: 'BLOCKED_17_5' }).incl)).toBe('105.00');
    });

    it('GST Bill unticked: 100.00 → 100.00', () => {
      const r = one({}, { supplierTaxMode: 'REGULAR', gstBill: false });
      expect([r.wot.toFixed(6), s(r.incl)]).toEqual(['100.000000', '100.00']);
    });

    it('a pack unit keeps the decimals the per-base cost vouches for: 146.666667 × 12 = 1,760.0000 (as the price rows)', () => {
      expect(costWotUnitOf(D('146.666667'), 12).toFixed(6)).toBe('1760.000000');
      expect(costWotUnitOf(D('83.333333'), 1).toFixed(6)).toBe('83.333333');
      const r = one({ billedQty: 3, rate: 1760, toBaseFactor: 12 });
      expect([r.wot.toFixed(6), s(r.incl)]).toEqual(['1760.000000', '1848.00']);
    });

    it('cess: + cess % on the cost w/o, + the cess a unit', () => {
      const r = one({ cessPct: 1, cessPerUnit: 2 });
      expect(s(r.incl)).toBe('108.00'); // 100 × 1.06 + 2
    });

    it('§8 test 7: GST 18 % + cess 12 % + 4.50 a unit, 10 @ 200: 200 × 1.30 + 4.50 = 264.50', () => {
      const r = one({ rate: 200, gstPct: 18, cessPct: 12, cessPerUnit: 4.5 });
      expect([r.wot.toFixed(6), s(r.incl)]).toEqual(['200.000000', '264.50']);
      // ineligible: the GST and both cesses are in the landed cost, Cost incl. = Cost w/o
      const inel = one({ rate: 200, gstPct: 18, cessPct: 12, cessPerUnit: 4.5, itcClass: 'INELIGIBLE' });
      expect([inel.wot.toFixed(6), s(inel.incl)]).toEqual(['264.500000', '264.50']);
    });

    it('the cess a unit is spread over the pieces like the cost (the calc charges it on the billed qty): 10 + 2 free @ 100, cess 2 a unit → 87.50 + 1.67 = 89.17', () => {
      const r = one({ freeQty: 2, cessPerUnit: 2 });
      expect(r.out.lines[0].cess.toFixed(2)).toBe('20.00'); // 10 billed × 2: free goods carry no cess
      expect([r.wot.toFixed(6), s(r.incl)]).toEqual(['83.333333', '89.17']); // 83.333333 × 1.05 + 20 ÷ 12
      expect(cessShareOf(2, 10, 12).toFixed(6)).toBe('1.666667');
      expect(piecesOf(10, null, 1, 2).toFixed(0)).toBe('12'); // received = billed − damaged, + damaged + free
    });
  });

  describe('ENT-04 on the new meaning (PIP-11, §8 test 8)', () => {
    const base = { gstPct: 5, cessPct: 0, cessPerUnit: 0, billedQty: 10, receivedQty: null, damagedQty: 0, freeQty: 0,
                   discPct: 0, discPerQty: 0, schPct: 0, schPerQty: 0 };

    it('a typed Cost incl. gives back the rate whose Cost incl. it is — plain, free goods, discount + scheme', () => {
      expect(rateFromCostIncl({ ...base, costIncl: 105 })!.toFixed(4)).toBe('100.0000');
      expect(rateFromCostIncl({ ...base, costIncl: 87.5, freeQty: 2 })!.toFixed(4)).toBe('100.0000');
      expect(rateFromCostIncl({ ...base, costIncl: 89.775, discPct: 10, schPct: 5 })!.toFixed(4)).toBe('100.0000');
      // the calc takes a % first, else per qty, else the amount — the undo does the same
      expect(rateFromCostIncl({ ...base, costIncl: 94.5, discPct: 10, discPerQty: 3 })!.toFixed(4)).toBe('100.0000');
      expect(rateFromCostIncl({ ...base, costIncl: 98.7, discAmt: 40, schAmt: 10, extraDiscAmt: 10 })!.toFixed(4)).toBe('100.0000');
      // the cess a unit is undone as spread: 10 + 2 free, cess 2 a unit → 89.17 stands for 100
      expect(rateFromCostIncl({ ...base, costIncl: 89.1666667, freeQty: 2, cessPerUnit: 2 })!.toFixed(4)).toBe('100.0000');
      // and back through the calculation: the rate gives the typed Cost incl.
      const rate = rateFromCostIncl({ ...base, costIncl: 87.5, freeQty: 2 })!;
      const r = lineCost({ interState: false, lines: [{ key: 'a', billedQty: 10, freeQty: 2, rate, gstPct: 5 }] });
      expect(s(r.incl)).toBe('87.50');
    });

    it('a bill without GST / ineligible: the tax given is 0 or the line\'s (the caller passes it); nothing to solve on no qty', () => {
      expect(rateFromCostIncl({ ...base, gstPct: 0, costIncl: 100 })!.toFixed(4)).toBe('100.0000');
      expect(rateFromCostIncl({ ...base, costIncl: 105, billedQty: 0 })).toBeNull();
      expect(rateFromCostIncl({ ...base, costIncl: 105, discPct: 100 })).toBeNull();
    });

    /** A bill through solveTypedCostIncl as the save runs it: the lines' rates set in place, the last calc back. */
    const solve = (lines: Array<TypedCostLine & { gstPct?: number; cessPct?: number; cessPerUnit?: number; itcClass?: string }>,
                   extra: Partial<CalcIn> = {}, billTaxed = true) => {
      const linesIn = () => lines.map((l, i) => ({
        key: String(i + 1), billedQty: l.billedQty, receivedQty: l.receivedQty ?? null, damagedQty: l.damagedQty ?? 0, freeQty: l.freeQty ?? 0,
        rate: l.rate, discPct: l.discPct ?? 0, schPct: l.schPct ?? 0, gstPct: l.gstPct ?? 5, cessPct: l.cessPct ?? 0, cessPerUnit: l.cessPerUnit ?? 0,
        itcClass: (l.itcClass ?? 'ELIGIBLE') as CalcIn['lines'][0]['itcClass'],
      }));
      const calcIn: CalcIn = { interState: false, lines: linesIn(), ...extra };
      const out = solveTypedCostIncl(calcIn, lines, billTaxed, linesIn);
      return { out, incl: (at: number) => inclOf(out, calcIn.lines[at], at).incl };
    };
    const VALUE_CHARGE = (rate: number) => ({ key: 'f', type: 'ADD' as const, method: 'FIXED' as const, rate, alloc: 'VALUE' as const, beforeTax: false, onBill: true, landingCost: true });

    it('§8 test 8: Cost incl. 87.50 typed on 10 + 2 free (rate sent 90) → rate 100.00', () => {
      const lines = [{ costIncl: 87.5, rate: 90, billedQty: 10, freeQty: 2 }];
      const r = solve(lines);
      expect(lines[0].rate).toBe(100);
      expect(s(r.incl(0))).toBe('87.50');
    });

    it('§8 test 8: with a charge spread on value — the share as last worked; the answer within 0.01 and what shows', () => {
      // one line: the charge (60, after tax) is all on it at any rate → exact: (10 × rate + 60) ÷ 12 × 1.05 = 87.50 → rate 94.00
      const one = [{ costIncl: 87.5, rate: 90, billedQty: 10, freeQty: 2 }];
      const r1 = solve(one, { charges: [VALUE_CHARGE(60)] });
      expect(one[0].rate).toBe(94);
      expect(s(r1.incl(0))).toBe('87.50');
      // two lines: line 1's share moves with its own value → taken again from each calc, lands within 0.01
      const two = [{ costIncl: 87.5, rate: 90, billedQty: 10, freeQty: 2 }, { rate: 50, billedQty: 20 }];
      const r2 = solve(two, { charges: [VALUE_CHARGE(120)] });
      expect(Math.abs(Number(r2.incl(0)) - 87.5)).toBeLessThanOrEqual(0.01);
      expect(two[1].rate).toBe(50); // a line with no typed Cost incl. keeps its rate
      // a % discount and a % scheme on top
      const disc = [{ costIncl: 87.5, rate: 90, billedQty: 10, freeQty: 2, discPct: 10, schPct: 5 }, { rate: 50, billedQty: 20 }];
      const r3 = solve(disc, { charges: [VALUE_CHARGE(120)] });
      expect(Math.abs(Number(r3.incl(0)) - 87.5)).toBeLessThanOrEqual(0.01);
    });

    it('cess a unit and an ineligible line solve the same way; a bill without GST undoes no tax', () => {
      const cess = [{ costIncl: 89.17, rate: 90, billedQty: 10, freeQty: 2, cessPerUnit: 2 }];
      const r1 = solve(cess);
      expect(cess[0].rate).toBeCloseTo(100, 2);
      expect(s(r1.incl(0))).toBe('89.17');
      const inel = [{ costIncl: 105, rate: 90, billedQty: 10, itcClass: 'INELIGIBLE' }];
      solve(inel, { charges: [VALUE_CHARGE(30)] });
      expect(inel[0].rate).toBe(97.1429); // landed = 10 × rate × 1.05 + 30 = 1,050 → rate 97.142857
      const noGst = [{ costIncl: 100, rate: 90, billedQty: 10 }];
      const r3 = solve(noGst, { supplierTaxMode: 'REGULAR', gstBill: false }, false);
      expect(noGst[0].rate).toBe(100);
      expect(s(r3.incl(0))).toBe('100.00');
    });
  });
});
