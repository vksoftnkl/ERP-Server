import { Prisma } from '@prisma/client';
import {
  knownProfitType,
  knownRoundOff,
  priceRowsOf,
  reworkPriceRow,
  rowCostPair,
  sameRowCost,
  type PriceRow,
} from './purchase-price-rows.rules';
import { cessFree, withoutTax, withTax, type CardTax } from './purchase-price-step.rules';

/**
 * PI item card prices (plan pi-item-card-prices 2026-12-21 rev 2) — the price row's pure rules. The figures are the
 * plan's worked examples (§3.1 picture 2, §3.4 picture 4), worked by hand from the card's rules
 * (pi_item_card_prices_rule.py `Row.cost_move`), not read back from the functions.
 */
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const GST5 = D(5);
const BOTH = [1, 2];

const level = (lv: number, price: number, kept: number | null, typed = false) => ({ level: lv, price, wot: null, markupPerc: null, kept, typed });
const row = (over: Partial<PriceRow> = {}): PriceRow => ({
  kind: 'BOUGHT', uomId: 'box', unitName: 'BOX', ratio: null, ipmId: null, target: 'OWN', profitType: 'By %', roundOff: 1,
  costWot: 1714.285714, cost: 1800, edited: false, levels: [level(1, 1890, 5), level(2, 1980, 10)], maxPrice: 2220, minPrice: 1850, ...over,
});
const move = (costWot: Prisma.Decimal.Value, over: { activeLevels?: number[]; lockedLevel?: number | null } = {}) => ({
  ...rowCostPair(D(costWot), GST5), tax: GST5, activeLevels: over.activeLevels ?? BOTH, lockedLevel: over.lockedLevel ?? null,
});

describe('purchase-price-rows.rules', () => {
  it('picture 2, line 1: BOX By % R.Off 1.00, cost w/o 1,714.29 → 1,760.00 — WS 1,890 → 1,940, RET 1,980 → 2,033', () => {
    const out = reworkPriceRow(row(), move(1760));
    expect([out.costWot, out.cost]).toEqual([1760, 1848]);
    expect(out.levels.map((l) => l.price)).toEqual([1940, 2033]);
    // what the card saves: what the price earns on the cost w/o tax (the kept % was not typed)
    expect(out.levels.map((l) => l.markupPerc)).toEqual([4.978, 10.011]);
    expect(out.levels.map((l) => l.wot)).toEqual([1847.619048, 1936.190476]);
    // the kept figure and its typed flag stay as they were; MRP / MIN ride through
    expect(out.levels.map((l) => [l.kept, l.typed])).toEqual([[5, false], [10, false]]);
    expect([out.maxPrice, out.minPrice]).toEqual([2220, 1850]);
  });

  it('picture 2, the strip: PCS follows BOX ÷ 12, By % R.Off 0.50 — 146.666667 (incl. 154.00): WS 160 → 164.50, RET 168 → 172.50', () => {
    const pcs = row({ kind: 'CHAIN', uomId: 'pcs', unitName: 'PCS', ratio: '÷ 12', roundOff: 0.5, costWot: 142.857143, cost: 150,
                      levels: [level(1, 160, 6.666667), level(2, 168, 12)] });
    const out = reworkPriceRow(pcs, move('146.666667'));
    expect([out.costWot, out.cost]).toEqual([146.666667, 154]);
    expect(out.levels.map((l) => l.price)).toEqual([164.5, 172.5]);
  });

  it('picture 4 (a bill without GST): paid 1,800 a BOX → the row\'s cost carries the item\'s SALES GST (1,890); WS 1,985, RET 2,079', () => {
    const out = reworkPriceRow(row(), move(1800));
    expect([out.costWot, out.cost]).toEqual([1800, 1890]);
    expect(out.levels.map((l) => l.price)).toEqual([1985, 2079]);
  });

  it('By Rs keeps the ₹ on the cost with tax; a typed % is saved as typed (By %), what the price earns otherwise', () => {
    const rs = reworkPriceRow(row({ profitType: 'By Rs', levels: [level(1, 1890, 90), level(2, 1980, 180)] }), move(1760));
    expect(rs.levels.map((l) => l.price)).toEqual([1938, 2028]); // 1,848 + 90 / + 180
    const typed = reworkPriceRow(row({ levels: [level(1, 1890, 5, true), level(2, 1980, 10)] }), move(1760));
    expect(typed.levels.map((l) => l.markupPerc)).toEqual([5, 10.011]);
  });

  it('nothing moves: By User, a price of 0, no kept figure, a locked level, a level the company does not use, no cost', () => {
    expect(reworkPriceRow(row({ profitType: 'By User' }), move(1760)).levels.map((l) => l.price)).toEqual([1890, 1980]);
    expect(reworkPriceRow(row({ levels: [level(1, 0, null), level(2, 1980, null)] }), move(1760)).levels.map((l) => l.price)).toEqual([0, 1980]);
    expect(reworkPriceRow(row(), move(1760, { lockedLevel: 1 })).levels.map((l) => l.price)).toEqual([1890, 2033]);
    expect(reworkPriceRow(row(), move(1760, { activeLevels: [2] })).levels.map((l) => l.price)).toEqual([1890, 2033]);
    const free = reworkPriceRow(row(), move(0));
    expect([free.cost, free.costWot, free.levels.map((l) => l.price), free.levels.map((l) => l.markupPerc)]).toEqual([0, 0, [1890, 1980], [null, null]]);
  });

  it('review N2 — the kept figure as the card\'s applyCostMove leaves it (item_price_grid_controller.cpp)', () => {
    // a re-priced level keeps its kept figure and its typed flag: it was re-priced from it
    const repriced = reworkPriceRow(row({ levels: [level(1, 1890, 5, true), level(2, 1980, 10)] }), move(1760));
    expect(repriced.levels.map((l) => [l.price, l.kept, l.typed])).toEqual([[1940, 5, true], [2033, 10, false]]);
    // By User: the price stays; the typed figure no longer describes it → kept, not typed; the markup is what the price earns
    const user = reworkPriceRow(row({ profitType: 'By User', levels: [level(1, 1890, 5, true), level(2, 1980, 10, true)] }), move(1760));
    expect(user.levels.map((l) => [l.price, l.kept, l.typed, l.markupPerc])).toEqual([[1890, 5, false, 2.273], [1980, 10, false, 7.143]]);
    // a stock bucket's locked level: the same; the other level is re-priced from its typed 10 %
    const locked = reworkPriceRow(row({ levels: [level(1, 1890, 5, true), level(2, 1980, 10, true)] }), move(1760, { lockedLevel: 1 }));
    expect(locked.levels.map((l) => [l.price, l.typed])).toEqual([[1890, false], [2033, true]]);
    // a level the company does not use: the card skips it — nothing changes
    const unused = reworkPriceRow(row({ levels: [level(1, 1890, 5, true), level(2, 1980, 10)] }), move(1760, { activeLevels: [2] }));
    expect(unused.levels[0]).toMatchObject({ price: 1890, kept: 5, typed: true });
    // a first cost (no kept figure): the price stays and what it earns becomes the kept figure (keepShownFigure), never typed
    const first = reworkPriceRow(row({ levels: [level(1, 1890, null), level(2, 1980, null, true)] }), move(1760));
    expect(first.levels.map((l) => [l.price, l.kept, l.typed])).toEqual([[1890, 2.272727, false], [1980, 7.142857, false]]);
    // By Rs first cost: the ₹ on the cost with tax, 1,890 − 1,848 = 42; a price of 0 has none
    const rsFirst = reworkPriceRow(row({ profitType: 'By Rs', levels: [level(1, 1890, null), level(2, 0, null)] }), move(1760));
    expect(rsFirst.levels.map((l) => l.kept)).toEqual([42, null]);
    // no cost: no kept figure (the next cost is a first cost again)
    expect(reworkPriceRow(row({ levels: [level(1, 1890, 5, true), level(2, 1980, 10)] }), move(0)).levels.map((l) => [l.kept, l.typed])).toEqual([[null, false], [null, false]]);
  });

  it('decision 7 / §8 test 7: the card\'s tax with cess — GST 18 % + cess 1 % + 2 a unit (pi_item_card_prices_rule.py Row.cost_move)', () => {
    const tax: CardTax = { gstPerc: D(18), cessPerc: D(1), cessQty: D(2) };
    // ItemPriceRule::withTax / withoutTax: wot + wot × (GST + cess) % + cess a unit, and back
    expect(withTax(D(1100), tax).toFixed(6)).toBe('1311.000000');
    expect(withoutTax(D(1430), tax).toFixed(6)).toBe('1200.000000');
    expect(cessFree(tax)).toBe(false);
    // By % R.Off 1, kept 20 / 30.084034 %, cost w/o 1,000 → 1,100: cost 1,311.00, WS 1,573, RET 1,705
    const pct = reworkPriceRow(
      row({ costWot: 1000, cost: 1192, levels: [level(1, 1430, 20), level(2, 1550, 30.084033613445378)] }),
      { ...rowCostPair(D(1100), tax), tax, activeLevels: BOTH, lockedLevel: null },
    );
    expect([pct.cost, pct.costWot]).toEqual([1311, 1100]);
    expect(pct.levels.map((l) => [l.price, l.wot, l.markupPerc])).toEqual([[1573, 1320.168067, 20.015], [1705, 1431.092437, 30.099]]);
    // By Rs R.Off 0.50, kept ₹ 238 / 358 on the cost with tax: 1,311 + 238 = 1,549, + 358 = 1,669
    const rs = reworkPriceRow(
      row({ profitType: 'By Rs', roundOff: 0.5, costWot: 1000, cost: 1192, levels: [level(1, 1430, 238), level(2, 1550, 358)] }),
      { ...rowCostPair(D(1100), tax), tax, activeLevels: BOTH, lockedLevel: null },
    );
    expect(rs.levels.map((l) => [l.price, l.wot, l.markupPerc])).toEqual([[1549, 1300, 18.182], [1669, 1400.840336, 27.349]]);
    // a bare GST % is the same tax with no cess: menu 30 and the price step's own proposals are unchanged
    const none: CardTax = { gstPerc: GST5, cessPerc: D(0), cessQty: D(0) };
    expect(withTax(D('1296.361905'), GST5).equals(withTax(D('1296.361905'), none))).toBe(true);
    expect(withoutTax(D(1565), GST5).equals(withoutTax(D(1565), none))).toBe(true);
    expect([cessFree(GST5), cessFree(none)]).toEqual([true, true]);
  });

  it('the checks: the card\'s Profit Type list and R.Off steps (0 = a row stored with no rounding)', () => {
    expect(['By %', 'By Rs', 'By User', ' By % '].map(knownProfitType)).toEqual([true, true, true, true]);
    expect(['', 'By Margin', 'by %', null].map((v) => knownProfitType(v))).toEqual([false, false, false, false]);
    expect([0, 0.01, 0.05, 0.1, 0.5, 1, 5].map(knownRoundOff)).toEqual([true, true, true, true, true, true, true]);
    expect([0.02, 2, 10, -1, Number.NaN, null].map((v) => knownRoundOff(v))).toEqual([false, false, false, false, false, false]);
  });

  it('decision 13: the same cost to 6 places is kept as sent; pii_price_rows read back (anything else is none)', () => {
    expect(sameRowCost({ costWot: 1760.0000001 }, D('1760'))).toBe(true);
    expect(sameRowCost({ costWot: 1760.000001 }, D('1760'))).toBe(false);
    expect(priceRowsOf(null)).toBeNull();
    expect(priceRowsOf([])).toBeNull();
    expect(priceRowsOf({ kind: 'BOUGHT' })).toBeNull();
    expect(priceRowsOf([row(), 'x', { kind: 'CHAIN' }])).toEqual([row()]);
  });
});
