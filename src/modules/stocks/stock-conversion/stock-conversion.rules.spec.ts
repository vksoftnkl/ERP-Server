import {
  D,
  addDays,
  assignTakes,
  breakWork,
  canMake,
  conversionLegs,
  dateInAccYear,
  defaultActual,
  defaultBack,
  emptyBags,
  expiredOn,
  expiryCapOf,
  inputCost,
  ledgerValue,
  lossCheck,
  madeLineValue,
  pickLots,
  spreadByWeights,
  suggestedExpiry,
  sum,
  usedQtys,
  type MakeInputIn,
} from './stock-conversion.rules';

/**
 * Golden figures: plan §4.4 B (picture 4, the Repack), C (picture 5, the hampers) and D (the
 * Break), to the paisa.
 */
const s = (v: { toFixed(dp?: number): string }, dp = 2) => v.toFixed(dp);

describe('stock-conversion.rules', () => {
  describe('spreadByWeights (decision 14)', () => {
    it('adds up exactly, the largest weight takes the remainder', () => {
      const shares = spreadByWeights(D('2104.96'), [D(30), D(15), D(7)], 2);
      expect(shares.map((x) => s(x))).toEqual(['1214.40', '607.20', '283.36']);
      expect(s(sum(shares))).toBe('2104.96');
      const odd = spreadByWeights(D('10.00'), [D(1), D(1), D(1)], 2);
      expect(odd.map((x) => s(x))).toEqual(['3.34', '3.33', '3.33']);
    });
    it('no weight puts all on the first', () => {
      expect(spreadByWeights(D(5), [D(0), D(0)], 2).map((x) => s(x))).toEqual(['5.00', '0.00']);
    });
    it('NIT 3 (fix batch 2): never a share below 0 — 0.03 over 2, 1, 1, 1, 1 rounds to five 0.01s; the excess comes off the largest, then the next', () => {
      const weights = [2, 1, 1, 1, 1].map((w) => D(w));
      const shares = spreadByWeights(D('0.03'), weights, 2);
      expect(shares.map((x) => s(x))).toEqual(['0.00', '0.00', '0.01', '0.01', '0.01']);
      expect(shares.every((x) => !x.isNegative())).toBe(true);
      expect(s(sum(shares))).toBe('0.03');
      // a negative total mirrors it: never a share above 0
      const neg = spreadByWeights(D('-0.03'), weights, 2);
      expect(neg.map((x) => s(x))).toEqual(['0.00', '0.00', '-0.01', '-0.01', '-0.01']);
      expect(s(sum(neg))).toBe('-0.03');
      // nothing else moves: a remainder the largest can carry stays on it (the golden figures)
      expect(spreadByWeights(D('-10.00'), [D(1), D(1), D(1)], 2).map((x) => s(x))).toEqual(['-3.34', '-3.33', '-3.33']);
      expect(spreadByWeights(D('0.05'), [D(4), D(1), D(1)], 2).map((x) => s(x))).toEqual(['0.03', '0.01', '0.01']);
      // a long tail: 0.07 over 3, 1 × 10 → every share 0.00 or 0.01, the sum exact
      const tail = spreadByWeights(D('0.07'), [D(3), ...Array.from({ length: 10 }, () => D(1))], 2);
      expect(tail.every((x) => !x.isNegative())).toBe(true);
      expect(s(sum(tail))).toBe('0.07');
    });
  });

  describe('picture 4 — SUGAR and TOOR DAL packs (plan §4.4 B)', () => {
    const sugar: MakeInputIn = {
      inputItemId: 'SUGAR',
      actual: D('52.400'),
      sameScrap: D(0),
      uses: [
        { lineNo: 1, needed: D('30.000'), lossPct: D(1) },
        { lineNo: 2, needed: D('15.000'), lossPct: D(1) },
        { lineNo: 3, needed: D('7.000'), lossPct: D(1) },
      ],
    };
    const toor: MakeInputIn = {
      inputItemId: 'TOOR',
      actual: D('26.000'),
      sameScrap: D('0.600'),
      uses: [{ lineNo: 4, needed: D('25.000'), lossPct: D(2) }],
    };

    it('splits the actual used over the uses', () => {
      // plan §4.4 B: 30.230769 / 15.115385 / 7.053846
      expect(usedQtys(sugar).map((x) => s(x, 6))).toEqual(['30.230769', '15.115385', '7.053846']);
      expect(s(sum(usedQtys(sugar)), 3)).toBe('52.400');
    });

    it('checks the loss against the allowed', () => {
      const c = lossCheck(sugar);
      expect([s(c.lossQty, 3), s(c.lossPct), s(c.allowedQty, 3), s(c.allowedPct)]).toEqual(['0.400', '0.77', '0.520', '1.00']);
      expect(c.above).toBe(false);
      const d = lossCheck(toor);
      expect([s(d.lossQty, 3), s(d.lossPct), s(d.allowedQty, 3), s(d.allowedPct)]).toEqual(['0.400', '1.60', '0.500', '2.00']);
      expect(d.above).toBe(false);
    });

    it('costs each input, never pooled, and makes 41.28 / 20.84 / 10.52 / 65.12', () => {
      const out = sum(usedQtys(sugar).map((q) => ledgerValue(D('40.40'), q)));
      expect(s(out)).toBe('2116.96');
      const sc = inputCost({ actual: D('52.4'), outValue: out, writtenOffQty: D(0), scrapValue: D('12.00'), usesNeeded: sugar.uses.map((u) => u.needed) });
      expect([s(sc.intoItems), ...sc.useValues.map((x) => s(x)), s(sc.perUnitMade)]).toEqual(['2104.96', '1214.40', '607.20', '283.36', '40.48']);
      const tc = inputCost({ actual: D(26), outValue: D('3250.00'), writtenOffQty: D(0), scrapValue: D('24.00'), usesNeeded: [D(25)] });
      expect([s(tc.intoItems), s(tc.perUnitMade)]).toEqual(['3226.00', '129.04']);

      const l1 = madeLineValue(sc.useValues[0], D('0.80'), D(30));
      const l2 = madeLineValue(sc.useValues[1], D('0.60'), D(30));
      const l3 = madeLineValue(sc.useValues[2], D('0.40'), D(28));
      const l4 = madeLineValue(tc.useValues[0], D('0.60'), D(50));
      expect([l1, l2, l3, l4].map((l) => [s(l.costRate), s(l.value)])).toEqual([
        ['41.28', '1238.40'],
        ['20.84', '625.20'],
        ['10.52', '294.56'],
        ['65.12', '3256.00'],
      ]);
      const made = sum([l1, l2, l3, l4].map((l) => l.value));
      const packing = sum([l1, l2, l3, l4].map((l) => l.packingValue));
      expect([s(made), s(packing)]).toEqual(['5414.16', '83.20']);
      // REPACK_OUT 5,366.96; REPACK_IN made 5,414.16 + scrap 36.00 = 5,450.16; + 83.20 = packing.
      const outTotal = out.plus(D('3250.00'));
      expect(s(outTotal)).toBe('5366.96');
      expect(s(made.plus(D('36.00')).minus(outTotal))).toBe('83.20');
      expect(conversionLegs(packing, D(0)).map((l) => [l.role, l.drCr, s(l.amount)])).toEqual([
        ['INVENTORY', 'DR', '83.20'],
        ['PACKING_CHARGES', 'CR', '83.20'],
      ]);
    });

    it('above the allowed loss: 0.680 kg × 40.40 = 27.47 written off (Post anyway)', () => {
      const above = { ...sugar, actual: D('53.200') };
      const c = lossCheck(above);
      expect([s(c.lossQty, 3), s(c.lossPct), s(c.excessQty, 3), c.above]).toEqual(['1.200', '2.31', '0.680', true]);
      const out = sum(usedQtys(above).map((q) => ledgerValue(D('40.40'), q)));
      expect(s(out)).toBe('2149.28');
      const cost = inputCost({ actual: D('53.2'), outValue: out, writtenOffQty: c.excessQty, scrapValue: D('12.00'), usesNeeded: above.uses.map((u) => u.needed) });
      expect([s(cost.writtenOffValue), s(cost.intoItems)]).toEqual(['27.47', '2109.81']);
      expect(conversionLegs(D('83.20'), D('27.47')).map((l) => [l.role, l.drCr, s(l.amount)])).toEqual([
        ['INVENTORY', 'DR', '55.73'],
        ['PACKING_LOSS', 'DR', '27.47'],
        ['PACKING_CHARGES', 'CR', '83.20'],
      ]);
    });

    it('caps the expiry at the input lot: dal 10-07-2027, sugar 180 days', () => {
      expect(addDays('2026-11-24', 180)).toBe('2027-05-23');
      expect(suggestedExpiry('2026-11-24', 180, null)).toBe('2027-05-23');
      expect(suggestedExpiry('2026-11-24', 270, '2027-07-10')).toBe('2027-07-10');
      const takes = pickLots(
        [{ lotId: 'TDB1102', batchNo: 'TDB1102', expiryDate: '2027-07-10', available: D(40), rateWot: D(125) }],
        D(26),
      );
      expect(expiryCapOf(takes)?.lotId).toBe('TDB1102');
    });

    it('empty bags: SUGAR 52.400 ÷ 50 = 1, TOOR DAL 26 ÷ 30 = 0, no Big unit = 0', () => {
      expect(emptyBags(D('52.4'), D(50))).toBe(1);
      expect(emptyBags(D(26), D(30))).toBe(0);
      expect(emptyBags(D(26), null)).toBe(0);
    });
  });

  describe('picture 5 — hampers and the Break (plan §4.4 C / D)', () => {
    it('makes 50 hampers at 620.40 (31,020.00) and posts packing 1,250.00', () => {
      const inputs = ['88.00', '41.28', '65.12', '131.00', '190.00', '80.00'];
      const values = inputs.map((r) => ledgerValue(D(r), D(50)));
      expect(s(sum(values))).toBe('29770.00');
      const line = madeLineValue(sum(values), D('25.00'), D(50));
      expect([s(line.costRate), s(line.value), s(line.packingValue)]).toEqual(['620.40', '31020.00', '1250.00']);
    });

    it('Make what fits: chocolate 45 in stock → 45 hampers', () => {
      const uses = [
        { inputItemId: 'RICE', per1: D(1), needed: D(50) },
        { inputItemId: 'CHOC', per1: D(1), needed: D(50) },
      ];
      const have: Record<string, number> = { RICE: 140, CHOC: 45 };
      expect(s(canMake({ uses }, (id) => D(have[id]), (id) => uses.find((u) => u.inputItemId === id)!.needed), 0)).toBe('45');
    });

    it('breaks 12 hampers: 7,064.80 back, 10.00 scrap, 370.00 written off', () => {
      const back = [
        ['12', '88.00'],
        ['12', '41.28'],
        ['12', '65.12'],
        ['12', '131.00'],
        ['12', '190.00'],
        ['11', '80.00'],
      ].map(([q, r]) => ({ back: D(q), rateWot: D(r) }));
      const work = breakWork(D('7444.80'), D('10.00'), back);
      expect([s(work.backValue), s(work.writtenOff), work.scaled]).toEqual(['7064.80', '370.00', false]);
      expect(conversionLegs(D(0), work.writtenOff).map((l) => [l.role, l.drCr, s(l.amount)])).toEqual([
        ['PACKING_LOSS', 'DR', '370.00'],
        ['INVENTORY', 'CR', '370.00'],
      ]);
    });

    it('a back worth more than what was broken is scaled down to it', () => {
      const work = breakWork(D('100.00'), D('0'), [
        { back: D(3), rateWot: D('40.00') },
        { back: D(1), rateWot: D('7.77') },
      ]);
      expect(work.scaled).toBe(true);
      expect(work.backValue.lessThanOrEqualTo(D(100))).toBe(true);
      expect(s(work.writtenOff)).toBe(s(D(100).minus(work.backValue)));
    });

    it('the default back comes from the last lot first', () => {
      const rows = defaultBack(D(1), D(12), [
        { lotId: 'A', qty: D(40), rateWot: D(80) },
        { lotId: 'B', qty: D(10), rateWot: D(82) },
      ]);
      expect(rows.map((r) => [r.lotId, s(r.qty, 3)])).toEqual([
        ['B', '10.000'],
        ['A', '2.000'],
      ]);
    });
  });

  describe('fix batch 11-30', () => {
    it('P2: a blank Actual used = needed + the same-material scrap back — no loss, not below needed', () => {
      const toor: MakeInputIn = { inputItemId: 'TOOR', actual: null, sameScrap: D('0.600'), uses: [{ lineNo: 1, needed: D(25), lossPct: D(2) }] };
      expect(s(defaultActual(toor), 3)).toBe('25.600');
      const check = lossCheck(toor);
      expect([s(check.actual, 3), s(check.lossQty, 3), check.belowNeeded, check.above]).toEqual(['25.600', '0.000', false, false]);
      expect(usedQtys(toor).map((q) => s(q, 3))).toEqual(['25.600']);
    });

    it('S2: packing 0, from inputs 1,000.00, qty 30,000 → packing −0.01 and two balanced legs', () => {
      const made = madeLineValue(D('1000.00'), D(0), D(30000));
      expect([s(made.costRate, 6), s(made.value), s(made.packingValue)]).toEqual(['0.033333', '999.99', '-0.01']);
      const legs = conversionLegs(made.packingValue, D(0));
      expect(legs.map((l) => [l.role, l.drCr, s(l.amount)])).toEqual([
        ['PACKING_CHARGES', 'DR', '0.01'],
        ['INVENTORY', 'CR', '0.01'],
      ]);
      const side = (dc: 'DR' | 'CR') => s(sum(legs.filter((l) => l.drCr === dc).map((l) => l.amount)));
      expect(side('DR')).toBe(side('CR'));
      // with a write-off on top the legs still balance
      const both = conversionLegs(D('-0.01'), D('27.47'));
      expect(both.map((l) => [l.role, l.drCr, s(l.amount)])).toEqual([
        ['PACKING_LOSS', 'DR', '27.47'],
        ['PACKING_CHARGES', 'DR', '0.01'],
        ['INVENTORY', 'CR', '27.48'],
      ]);
    });
  });

  describe('lots and dates', () => {
    it('picks in order, the last lot taking the rest', () => {
      const takes = pickLots(
        [
          { lotId: 'A', batchNo: 'A', expiryDate: '2027-01-01', available: D(10), rateWot: D(1) },
          { lotId: 'B', batchNo: 'B', expiryDate: '2027-02-01', available: D(5), rateWot: D(1) },
        ],
        D(20),
      );
      expect(takes.map((t) => [t.lotId, s(t.qty, 0)])).toEqual([
        ['A', '10'],
        ['B', '10'],
      ]);
      const per = assignTakes(takes, [D(12), D(8)]);
      expect(per.map((u) => u.map((t) => `${t.lotId}:${s(t.qty, 0)}`))).toEqual([['A:10', 'B:2'], ['B:8']]);
    });

    it('U1: never suggests an expiry before packed on; a lot expiring ON the entry day is not expired', () => {
      expect(suggestedExpiry('2026-11-24', 180, '2026-11-20')).toBe('2026-11-24');
      expect(suggestedExpiry('2026-11-24', null, '2026-11-01')).toBe('2026-11-24');
      expect(suggestedExpiry('2026-11-24', 60, '2026-11-25')).toBe('2026-11-25');
      expect(suggestedExpiry('2026-11-24', null, null)).toBeNull();
      expect(expiredOn('2026-11-23', '2026-11-24')).toBe(true);
      expect(expiredOn('2026-11-24', '2026-11-24')).toBe(false);
      expect(expiredOn(null, '2026-11-24')).toBe(false);
    });

    it('knows the accounting year', () => {
      expect(dateInAccYear('2026-11-24', '2026-2027')).toBe(true);
      expect(dateInAccYear('2027-03-31', '2026-2027')).toBe(true);
      expect(dateInAccYear('2027-04-01', '2026-2027')).toBe(false);
      expect(dateInAccYear('2026-03-31', '2026-2027')).toBe(false);
    });
  });
});
