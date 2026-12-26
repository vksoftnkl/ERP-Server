import { Prisma } from '@prisma/client';
import { buildDetail, buildSummary, shareByUsed, usedPerc } from './coupon-report.build';
import type { BillFigures } from './types/coupon-report.types';

const d = (v: number | string) => new Prisma.Decimal(v);
const branches = ['b1', 'b2', 'b3'].map((branchId) => ({ branchId, name: `ZT ${branchId}` }));
const coupon = { rowKey: 'c1', name: 'ZT COUPON', season: null };

const bill = (n: number, p: Partial<BillFigures> = {}): BillFigures => ({
  billId: `bill${n}`,
  accYear: '2026-2027',
  date: '2027-01-12',
  billNo: `ZT${n}`,
  branchId: 'b1',
  customer: 'ZT',
  customerKind: 'FIRST',
  couponNo: `ZT-${n}`,
  used: 1,
  sales: d(10),
  discount: d(1),
  cost: d(6),
  gifts: d(1),
  costFrom: null,
  ...p,
});

describe('coupon report figures', () => {
  it('Used %: one decimal, can pass 100, none given = null', () => {
    expect([usedPerc(85, 320), usedPerc(3, 2), usedPerc(5, 0)]).toEqual([26.6, 150, null]);
  });

  it('the last branch takes the rounding rest', () => {
    const groups = branches.map((b) => ({ ...b, used: 1 }));
    const parts = [...shareByUsed(d(100), groups).values()].map(String);
    expect(parts).toEqual(['33.33', '33.33', '33.34']);
  });

  it('an empty report', () => {
    const s = buildSummary({
      groups: [],
      counts: [],
      extras: [],
      names: new Map(),
      branches,
      branchIds: null,
    });
    expect(s.rows).toEqual([]);
    expect(s.tiles).toEqual({
      given: 0,
      used: 0,
      usedPerc: null,
      sales: '0.00',
      discount: '0.00',
      gifts: '0.00',
      gain: '0.00',
    });
  });

  it('a cost of a coupon nobody used is shown for the whole company, not for one branch', () => {
    const input = {
      groups: [],
      counts: [],
      extras: [{ rowKey: 'c1', amount: d(250) }],
      names: new Map([['c1', coupon]]),
      branches,
    };
    expect(buildSummary({ ...input, branchIds: null }).total.gain).toBe('-250.00');
    expect(buildSummary({ ...input, branchIds: ['b1'] }).rows).toEqual([]);
  });

  it('a long list is cut, its count and totals are not', () => {
    const bills = Array.from({ length: 7 }, (_, i) => bill(i, i ? {} : { branchId: 'b2' }));
    const input = { coupon, bills, extra: d(0), branches, branchIds: null };
    const cut = buildDetail({ ...input, maxBills: 5 });
    expect([cut.bills.length, cut.billCount, cut.gain.sales]).toEqual([5, 7, '70.00']);
    expect(cut.bills[0].profit).toBe('3.00');
    expect(buildDetail({ ...input, maxBills: null }).bills).toHaveLength(7);
    expect(cut.branches.map((b) => b.used)).toEqual([6, 1]);
  });
});
