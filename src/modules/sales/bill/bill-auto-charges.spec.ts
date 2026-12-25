import { Prisma } from '@prisma/client';
import {
  kgPerUnitOf,
  matchFreightBand,
  matchLoadRow,
  resolveKm,
  spreadByWeight,
  workOutCharges,
  type FreightBand,
  type Kept,
  type KeptLine,
  type LoadRow,
  type OrderLineRate,
  type WorkOutInput,
  type WorkOutResult,
} from './bill-auto-charges';

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const CO = 'co';
const BR = 'br';

const load = (from: number, to: number, l: string, u: string, scope: Partial<LoadRow> = {}) => ({
  ilcId: `${from}-${to}`,
  companyId: null,
  branchId: null,
  fromKg: D(from),
  toKg: D(to),
  load: D(l),
  unload: D(u),
  ...scope,
});
const band = (from: number, to: number, rate: string, scope: Partial<FreightBand> = {}) => ({
  frId: `${from}-${to}`,
  companyId: CO,
  branchId: null,
  fromKm: from,
  toKm: to,
  ratePerKg: D(rate),
  ...scope,
});
const unit = (kg: string | null) => ({
  uomWeight: kg === null ? null : D(kg),
  unitUqc: null,
  baseUqc: null,
  toBaseFactor: null,
});
const line = (
  key: string,
  item: string,
  qty: Prisma.Decimal.Value,
  sbiId: string | null = null,
) => ({
  key,
  sbiId,
  itemId: item,
  unitId: `u-${item}`,
  qty: D(qty),
});

/** 4 × 25 kg, 2 × 50 kg, 1 × 2.4 kg loose, 3 shirts without a weight: 202.4 kg, 46 km. */
const input = (over: Partial<WorkOutInput> = {}): WorkOutInput => ({
  companyId: CO,
  branchId: BR,
  stamped: true,
  calc: { freight: 'auto', loading: 'auto' },
  on: { FREIGHT: true, LOADING: true, UNLOADING: true },
  skip: new Set(),
  carried: new Set(),
  postedZero: new Set(),
  custId: 'cust',
  shipAddrId: null,
  km: { ship: null, cust: null, area: 46 },
  lines: [
    line('r1', 'rice', 4),
    line('r2', 'cement', 2),
    line('r3', 'dal', 1),
    line('r4', 'shirt', 3),
  ],
  items: new Map([
    ['rice', { allowFreight: true, allowLoading: true }],
    ['cement', { allowFreight: true, allowLoading: true }],
    ['dal', { allowFreight: true, allowLoading: false }],
    ['shirt', { allowFreight: true, allowLoading: false }],
  ]),
  units: new Map([
    ['u-rice', unit('25')],
    ['u-cement', unit('50')],
    ['u-dal', unit('2.4')],
    ['u-shirt', unit(null)],
  ]),
  prices: new Map(),
  bands: [band(21, 40, '0.40'), band(41, 60, '0.50')],
  loadRows: [load(20, 40, '5', '3'), load(40, 60, '6', '4')],
  kept: null,
  retryGaps: true,
  ...over,
});

const kept = (lines: Record<string, Partial<KeptLine>>, over: Partial<Kept> = {}): Kept => ({
  custId: 'cust',
  shipAddrId: null,
  km: 46,
  ratePerKg: D('0.45'),
  lines: new Map(
    Object.entries(lines).map(([id, l]) => [
      id,
      {
        itemId: 'rice',
        unitId: 'u-rice',
        kgPerUnit: D(24),
        hasFreight: true,
        freightQty: D('10.8'),
        loadQty: D('4.5'),
        unloadQty: D('2.5'),
        ...l,
      },
    ]),
  ),
  roleWorked: { FREIGHT: true, LOADING: true, UNLOADING: true },
  ...over,
});

const amounts = (r: WorkOutResult) =>
  [r.freight, r.loading, r.unloading].map((x) => x.amount.toFixed(2));

describe('the work-out of a new bill', () => {
  it('gives the plan’s worked bill to the paisa: 101.20 / 32.00 / 20.00', () => {
    const r = workOutCharges(input());

    expect(amounts(r)).toEqual(['101.20', '32.00', '20.00']);
    expect(r.freight).toMatchObject({ km: 46, kmFrom: 'AREA', rateKept: false, note: null });
    expect(r.freight.kg.toFixed(3)).toBe('202.400');
    expect(r.freight.band).toEqual({ frId: '41-60', fromKm: 41, toKm: 60 });
    expect(r.items.map((l) => l.freightAmt.toFixed(2))).toEqual(['50.00', '50.00', '1.20', '0.00']);
    expect(r.items[0]).toMatchObject({ freightQty: D('12.5'), loadAmt: D(20), unloadAmt: D(12) });
    expect(r.items.map((l) => l.notes)).toEqual([[], [], [], ['NO_WEIGHT']]);
    expect([r.loading.bags.toString(), r.unloading.bags.toString()]).toEqual(['6', '6']);
    expect(r.keep).toMatchObject({ km: 46, ratePerKg: D('0.5'), kg: true });
  });

  it('has no minimum freight, and none at Σ kg 0', () => {
    const one = workOutCharges(input({ lines: [line('r3', 'dal', 1)] }));
    expect(one.freight.amount.toFixed(2)).toBe('1.20');
    const none = workOutCharges(input({ lines: [line('r4', 'shirt', 3)] }));
    expect(none.freight.amount.isZero()).toBe(true);
    expect(none.freight.ratePerKg?.toString()).toBe('0.5');
  });

  it('says why there is no freight: no km, no band', () => {
    const noKm = workOutCharges(input({ km: { ship: 0, cust: null, area: 0 } }));
    expect(noKm.freight).toMatchObject({ note: 'NO_KM', km: null, amount: D(0) });
    const noBand = workOutCharges(input({ km: { ship: 200, cust: 46, area: 46 } }));
    expect(noBand.freight).toMatchObject({ note: 'NO_BAND', km: 200, kmFrom: 'SHIP_TO' });
    expect(noBand.keep).toMatchObject({ km: null, ratePerKg: null });
  });

  it('works nothing out for a role that is off, carried, manual, or on a bill before R3', () => {
    const off = workOutCharges(input({ on: { FREIGHT: false, LOADING: true, UNLOADING: false } }));
    expect(amounts(off)).toEqual(['0.00', '32.00', '0.00']);

    const carried = workOutCharges(
      input({ skip: new Set(['FREIGHT']), carried: new Set(['FREIGHT']) }),
    );
    expect(carried.freight).toMatchObject({ carried: true, amount: D(0) });
    expect(carried.items.every((l) => l.freightAmt.isZero() && l.freightQty.isZero())).toBe(true);
    expect(amounts(carried).slice(1)).toEqual(['32.00', '20.00']);

    const manual = workOutCharges(input({ calc: { freight: 'manual', loading: 'manual' } }));
    expect(amounts(manual)).toEqual(['0.00', '0.00', '0.00']);
    expect(manual.keep.kg).toBe(false);

    const old = workOutCharges(input({ stamped: false }));
    expect(old.chargesStamped).toBe(false);
    expect(amounts(old)).toEqual(['0.00', '0.00', '0.00']);
    expect(old.freight.calcType).toBe('manual');
  });

  it('item_basis: freight and loading a unit from the price row, unloading from the table', () => {
    const r = workOutCharges(
      input({
        calc: { freight: 'item_basis', loading: 'item_basis' },
        lines: [line('r1', 'rice', 4), line('r3', 'dal', 2)],
        prices: new Map([
          ['rice|u-rice', { freight: D('2.5'), loading: D('1.25') }],
          ['dal|u-dal', { freight: D(1), loading: D(9) }],
        ]),
      }),
    );
    // dal is not "allow loading": its price row's loading is not taken.
    expect(amounts(r)).toEqual(['12.00', '5.00', '12.00']);
    expect(r.keep).toMatchObject({ km: null, ratePerKg: null, kg: true });
  });

  it('takes every ₹ a bag to 3 places before it multiplies (A2-29)', () => {
    const r = workOutCharges(
      input({ lines: [line('r1', 'rice', 1000)], loadRows: [load(20, 40, '1.2345', '0.0004')] }),
    );
    expect(r.items[0].loadQty.toString()).toBe('1.235');
    expect(amounts(r).slice(1)).toEqual(['1235.00', '0.00']);
  });

  it('notes a weight no row covers', () => {
    const r = workOutCharges(input({ lines: [line('r1', 'rice', 1)], loadRows: [] }));
    expect(r.items[0].notes).toEqual(['NO_LOAD_BAND']);
  });
});

describe('small rules', () => {
  it('kg a unit: the card, else its UQC, else the base UQC × factor, else 0', () => {
    const u = { uomWeight: null, unitUqc: null, baseUqc: null, toBaseFactor: null };
    expect(kgPerUnitOf({ ...u, uomWeight: D(25), unitUqc: 'KGS' }).toString()).toBe('25');
    expect(kgPerUnitOf({ ...u, uomWeight: D(0), unitUqc: 'QTL' }).toString()).toBe('100');
    expect(kgPerUnitOf({ ...u, unitUqc: 'GMS' }).toString()).toBe('0.001');
    expect(
      kgPerUnitOf({ ...u, unitUqc: 'BAG', baseUqc: 'kgs', toBaseFactor: D(26) }).toString(),
    ).toBe('26');
    expect(kgPerUnitOf({ ...u, unitUqc: 'PCS', baseUqc: 'PCS' }).toString()).toBe('0');
    expect(kgPerUnitOf(undefined).toString()).toBe('0');
  });

  it('km: ship-to, customer, area; 0 is not set', () => {
    expect(resolveKm({ ship: 5, cust: 6, area: 7 })).toEqual({ km: 5, from: 'SHIP_TO' });
    expect(resolveKm({ ship: 0, cust: 6, area: 7 })).toEqual({ km: 6, from: 'CUSTOMER' });
    expect(resolveKm({ ship: null, cust: null, area: 0 })).toBeNull();
  });

  it('weight rows: from ≤ kg < to', () => {
    const rows = [load(20, 40, '1', '1'), load(40, 60, '2', '2')];
    const at = (kg: number) => matchLoadRow(rows, D(kg), CO, BR)?.ilcId ?? null;
    expect([at(20), at(40), at(60), at(100)]).toEqual(['20-40', '40-60', null, null]);
  });

  it('km bands: both ends belong; the closest scope wins; a tie takes the narrower, then the lower', () => {
    expect(matchFreightBand([band(0, 20, '1'), band(21, 40, '2')], 20, CO, BR)?.frId).toBe('0-20');
    const all = band(0, 100, '1', { frId: 'all', companyId: null });
    const branch = band(0, 100, '2', { frId: 'branch', companyId: null, branchId: BR });
    const company = band(0, 100, '3', { frId: 'company' });
    const both = band(0, 100, '4', { frId: 'both', branchId: BR });
    const other = band(0, 100, '5', { frId: 'other', branchId: 'else' });
    const pick = (...b: FreightBand[]) => matchFreightBand(b, 50, CO, BR)?.frId ?? null;
    expect(pick(all, branch, company, both, other)).toBe('both');
    expect(pick(all, branch, company)).toBe('company');
    expect(pick(all, branch)).toBe('branch');
    expect(pick(other)).toBeNull();
    expect(pick(band(0, 100, '1'), band(40, 60, '1'), band(45, 65, '1'))).toBe('40-60');
  });

  it('the last line with weight takes the paisa left over', () => {
    const shares = spreadByWeight(D(10), [D(1), D(1), D(1), D(0)]).map((s) => s.toFixed(2));
    expect(shares).toEqual(['3.33', '3.33', '3.34', '0.00']);
    expect(spreadByWeight(D(10), [D(0)]).map((s) => s.toFixed(2))).toEqual(['0.00']);
  });
});

describe('an edited bill keeps its rates (A2-26 / A2-27)', () => {
  const edit = (over: Partial<WorkOutInput> = {}) =>
    workOutCharges(
      input({ lines: [line('r1', 'rice', 10, 's1')], kept: kept({ s1: {} }), ...over }),
    );

  it('a new quantity × the kept kg and rates', () => {
    const r = edit();
    // 10 × 24 kg × 0.45; 10 × 4.50; 10 × 2.50
    expect(amounts(r)).toEqual(['108.00', '45.00', '25.00']);
    expect(r.freight).toMatchObject({ km: 46, kmFrom: 'KEPT', rateKept: true, band: null });
    expect(r.items[0].kept).toBe(true);
  });

  it('a new line: today’s weight and tables, at the bill’s kept ₹ a kg', () => {
    const r = edit({ lines: [line('r1', 'rice', 10, 's1'), line('r2', 'cement', 2)] });
    expect(r.items[1]).toMatchObject({ kept: false, kgPerUnit: D(50), loadQty: D(6) });
    expect(r.items[1].freightAmt.toFixed(2)).toBe('45.00');
  });

  it('a changed unit is a new line', () => {
    const r = edit({ kept: kept({ s1: { unitId: 'u-other' } }) });
    expect(r.items[0]).toMatchObject({ kept: false, kgPerUnit: D(25), loadQty: D(5) });
  });

  it('another customer or ship-to: today’s band; the line’s own rates stay', () => {
    for (const over of [{ custId: 'cust2' }, { shipAddrId: 'ship2' }]) {
      const r = edit(over);
      expect(r.freight).toMatchObject({ rateKept: false, kmFrom: 'AREA', ratePerKg: D('0.5') });
      expect(r.items[0]).toMatchObject({ kept: true, loadQty: D('4.5') });
    }
  });

  it('retries each gap from today’s data, but not on a bare post', () => {
    const noRate = kept({ s1: {} }, { km: null, ratePerKg: null });
    expect(edit({ kept: noRate }).freight).toMatchObject({ rateKept: false, ratePerKg: D('0.5') });
    expect(edit({ kept: noRate, retryGaps: false }).freight.amount.isZero()).toBe(true);

    const gap = { kgPerUnit: D(0), loadQty: D(0), unloadQty: D(0) };
    expect(amounts(edit({ kept: kept({ s1: gap }) }))).toEqual(['112.50', '50.00', '30.00']);
    expect(amounts(edit({ kept: kept({ s1: gap }), retryGaps: false }))).toEqual([
      '0.00',
      '0.00',
      '0.00',
    ]);

    const noRow = { loadQty: D(0), unloadQty: D(0) };
    expect(amounts(edit({ kept: kept({ s1: noRow }) }))).toEqual(['108.00', '50.00', '30.00']);
  });

  it('a tick that was off at the last save kept no rate: today’s apply', () => {
    const r = edit({
      kept: kept(
        { s1: { hasFreight: false, freightQty: D(0), loadQty: D(0) } },
        {
          ratePerKg: null,
          km: null,
          roleWorked: { FREIGHT: false, LOADING: false, UNLOADING: true },
        },
      ),
    });
    expect(amounts(r)).toEqual(['120.00', '50.00', '25.00']);
  });

  it('item_basis: a line without weight still keeps its price-row rates', () => {
    const r = edit({
      calc: { freight: 'item_basis', loading: 'item_basis' },
      kept: kept({ s1: { kgPerUnit: D(0), freightQty: D(2), loadQty: D(1), unloadQty: D(0) } }),
      prices: new Map([['rice|u-rice', { freight: D(7), loading: D(7) }]]),
    });
    expect(amounts(r)).toEqual(['20.00', '10.00', '30.00']);
  });
});

/** Owner 23-12-2026 (as 3.0's loadSalesOrder): a line from a Sales Order line takes ITS rates. */
describe('lines that come from a Sales Order line', () => {
  const rate = (freight: string, loadRate = '0', over: Partial<OrderLineRate> = {}) => ({
    itemId: 'rice',
    unitId: 'u-rice',
    toBaseFactor: D(1),
    freight: D(freight),
    load: D(loadRate),
    ...over,
  });
  const ofOrder = (
    qty: Prisma.Decimal.Value,
    order: OrderLineRate,
    sbiId: string | null = null,
  ) => ({
    ...line(`o${String(qty)}`, 'rice', qty, sbiId),
    order,
  });
  const run = (over: Partial<WorkOutInput>) => workOutCharges(input(over));

  it('order 10 at 50: a bill of 4 is 200, a bill of 6 is 300, both are the 500', () => {
    const four = run({ lines: [ofOrder(4, rate('50'))] });
    const six = run({ lines: [ofOrder(6, rate('50'))] });
    expect(four.freight.amount.toFixed(2)).toBe('200.00');
    expect(six.freight.amount.toFixed(2)).toBe('300.00');
    expect(four.freight.orderAmount.toFixed(2)).toBe('200.00');
    expect(four.items[0]).toMatchObject({ fromOrder: true, hasFreight: true });
    expect(four.items[0].freightQty.toFixed(3)).toBe('50.000');
    expect(four.items[0].freightAmt.toFixed(2)).toBe('200.00');
    // Not by the km: no band is asked of the bill, and none is said to be missing.
    const noKm = run({
      lines: [ofOrder(4, rate('50'))],
      km: { ship: null, cust: null, area: null },
    });
    expect(noKm.freight.amount.toFixed(2)).toBe('200.00');
    expect(noKm.freight.note).toBeNull();
    expect(four.freight.kg.toFixed(3)).toBe('0.000');
  });

  it('takes the rate as the order saved it: no band, 177 row, price row, weight or item tick', () => {
    const r = run({
      lines: [ofOrder(4, rate('50', '7'))],
      items: new Map([['rice', { allowFreight: false, allowLoading: false }]]),
      units: new Map([['u-rice', unit(null)]]),
      bands: [],
      loadRows: [],
    });
    expect(amounts(r)).toEqual(['200.00', '28.00', '28.00']);
    expect(r.items[0].notes).toEqual([]);
    expect(r.loading.bags.toFixed(3)).toBe('4.000');
    // The same in item_basis: the price row is not looked at.
    const basis = run({
      calc: { freight: 'item_basis', loading: 'item_basis' },
      lines: [ofOrder(4, rate('50', '7'))],
      prices: new Map([['rice|u-rice', { freight: D(9), loading: D(9) }]]),
    });
    expect(amounts(basis)).toEqual(['200.00', '28.00', '28.00']);
  });

  it('unloading is the loading rate, under its own tick', () => {
    const r = run({
      lines: [ofOrder(4, rate('0', '7'))],
      on: { FREIGHT: true, LOADING: false, UNLOADING: true },
    });
    expect(amounts(r)).toEqual(['0.00', '0.00', '28.00']);
    expect(r.items[0].loadQty.toFixed(3)).toBe('0.000');
    expect(r.items[0].unloadQty.toFixed(3)).toBe('7.000');
  });

  it('a tick that is off gives 0, whatever the order line says', () => {
    const r = run({
      lines: [ofOrder(4, rate('50', '7'))],
      on: { FREIGHT: false, LOADING: false, UNLOADING: false },
    });
    expect(amounts(r)).toEqual(['0.00', '0.00', '0.00']);
    expect(r.items[0].freightAmt.isZero() && r.items[0].loadAmt.isZero()).toBe(true);
  });

  it('an order line rate of 0 is 0 on that line, ticked or not: never a gap filled from the tables', () => {
    const r = run({ lines: [ofOrder(4, rate('0', '0'))] });
    expect(amounts(r)).toEqual(['0.00', '0.00', '0.00']);
    expect(r.items[0]).toMatchObject({ fromOrder: true, hasFreight: false, notes: [] });
    // A draft saved like that stays at 0 on its next edit, though the tables now have rates.
    const again = run({
      lines: [ofOrder(4, rate('0', '0'), 's1')],
      kept: kept({ s1: { freightQty: D(0), loadQty: D(0), unloadQty: D(0) } }, { ratePerKg: null }),
    });
    expect(amounts(again)).toEqual(['0.00', '0.00', '0.00']);
  });

  it('manual mode fills nothing: the order line’s rate is not brought over', () => {
    const r = run({
      calc: { freight: 'manual', loading: 'manual' },
      lines: [ofOrder(4, rate('50', '7'))],
    });
    expect(amounts(r)).toEqual(['0.00', '0.00', '0.00']);
    expect(r.items[0].freightQty.isZero() && r.items[0].loadQty.isZero()).toBe(true);
    // One charge manual, the other not: each by its own mode.
    const half = run({
      calc: { freight: 'manual', loading: 'auto' },
      lines: [ofOrder(4, rate('50', '7'))],
    });
    expect(amounts(half)).toEqual(['0.00', '28.00', '28.00']);
  });

  it('order lines and direct lines on one bill: each its own way, the bill is the sum', () => {
    // Direct: 4 rice of 25 kg at 0.50 a kg = 50.00, loading 4 x 5, unloading 4 x 3.
    const r = run({ lines: [ofOrder(6, rate('50', '7')), line('d1', 'rice', 4)] });
    expect(amounts(r)).toEqual(['350.00', '62.00', '54.00']);
    expect(r.freight.orderAmount.toFixed(2)).toBe('300.00');
    expect(r.loading.orderAmount.toFixed(2)).toBe('42.00');
    expect(r.freight.kg.toFixed(3)).toBe('100.000');
    expect(r.items.map((l) => l.fromOrder)).toEqual([true, false]);
    expect(r.items.map((l) => l.freightAmt.toFixed(2))).toEqual(['300.00', '50.00']);
    expect(r.items.map((l) => l.freightQty.toFixed(3))).toEqual(['50.000', '12.500']);
    // The band is still the direct lines': it is kept for the bill.
    expect(r.keep).toMatchObject({ km: 46, kg: true });
    // No km: the direct line has no freight and says why; the order line keeps its own.
    const noKm = run({
      lines: [ofOrder(6, rate('50')), line('d1', 'rice', 4)],
      km: { ship: null, cust: null, area: null },
    });
    expect(noKm.freight.amount.toFixed(2)).toBe('300.00');
    expect(noKm.freight.note).toBe('NO_KM');
  });

  it('two orders on one bill: each line at its own order line’s rate', () => {
    const r = run({ lines: [ofOrder(4, rate('50', '2')), ofOrder(3, rate('20.5', '1'))] });
    expect(amounts(r)).toEqual(['261.50', '11.00', '11.00']);
    expect(r.items.map((l) => l.freightAmt.toFixed(2))).toEqual(['200.00', '61.50']);
  });

  it('another unit of the item on the bill line: the rate goes over by the base factors', () => {
    // Ordered by the bag of 50 (factor 50) at 50 a bag; billed by the kg (factor 1): 1.000 a kg.
    const perBag = rate('50', '5', { unitId: 'u-bag', toBaseFactor: D(50) });
    const units = new Map([['u-rice', { ...unit('1'), toBaseFactor: D(1) }]]);
    const r = run({ lines: [ofOrder(120, perBag)], units });
    expect(r.items[0].freightQty.toFixed(3)).toBe('1.000');
    expect(amounts(r)).toEqual(['120.00', '12.00', '12.00']);
    // A factor missing: the rate as the order saved it.
    const bare = run({
      lines: [ofOrder(2, rate('50', '5', { unitId: 'u-bag', toBaseFactor: null }))],
    });
    expect(bare.items[0].freightQty.toFixed(3)).toBe('50.000');
  });

  it('another ITEM on the bill line than on the order line: not an order line, the mode applies', () => {
    const r = run({ lines: [ofOrder(4, rate('50', '7', { itemId: 'cement' }))] });
    expect(r.items[0].fromOrder).toBe(false);
    expect(amounts(r)).toEqual(['50.00', '20.00', '12.00']);
  });

  it('a saved bill keeps the rates it took from the order, also after the order changed (Q4 b)', () => {
    const was = kept(
      { s1: { freightQty: D(50), loadQty: D(7), unloadQty: D(7) } },
      { ratePerKg: null },
    );
    // The order line now says 60 / 9: the stored line stays at 50 / 7, on a new quantity.
    const r = run({ lines: [ofOrder(6, rate('60', '9'), 's1')], kept: was, retryGaps: false });
    expect(amounts(r)).toEqual(['300.00', '42.00', '42.00']);
    // A line ADDED to the saved bill takes today's order rate.
    const more = run({
      lines: [ofOrder(6, rate('60', '9'), 's1'), ofOrder(1, rate('60', '9'))],
      kept: was,
      retryGaps: false,
    });
    expect(amounts(more)).toEqual(['360.00', '51.00', '51.00']);
  });

  it('a charge the bill was posted without stays 0 on its amend, order lines too', () => {
    const r = run({ lines: [ofOrder(4, rate('50', '7'))], postedZero: new Set(['FREIGHT']) });
    expect(amounts(r)).toEqual(['0.00', '28.00', '28.00']);
  });

  it('a typed charge is not worked out: the order lines carry 0 for it', () => {
    const r = run({ lines: [ofOrder(4, rate('50', '7'))], skip: new Set(['FREIGHT']) });
    expect(amounts(r)).toEqual(['0.00', '28.00', '28.00']);
    expect(r.items[0].freightAmt.isZero()).toBe(true);
  });
});
