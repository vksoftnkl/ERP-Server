import { Prisma } from '@prisma/client';
import { calcPurchase } from '../common/purchase-calc';
import { countView, judgeCountLine, LIVE_COUNT, type CountLineIn } from './purchase-invoice-count';

const D = (v: number | string) => new Prisma.Decimal(v);
const line = (over: Partial<CountLineIn> = {}): CountLineIn => ({
  billed: D('1908'), damaged: D('10.5'), short: D('48.4'), toBaseFactor: D(1),
  billedCount: 900, receivedCount: 895, damagedCount: 5, minKg: D('0.8'), maxKg: D(4), lossPct: D(3), ...over });
const codes = (l: CountLineIn, c: 'WARN' | 'REFUSE' = 'WARN') => judgeCountLine(l, c).issues.map((i) => `${i.level} ${i.code}`);

describe('live bird purchase: money (plan section 2)', () => {
  const birds = { key: '1', billedQty: 1908, receivedQty: '1849.1', damagedQty: '10.5', rate: 112, shortagePct: 3 };
  it('pays the farm kg and puts the road loss into the cost', () => {
    const r = calcPurchase({ interState: false, lines: [{ ...birds, countItem: true }] });
    expect(r.netPayable.toFixed(2)).toBe('213696.00');
    expect(r.lines[0].absorbedShortQty.toString()).toBe('48.4');
    expect(r.lines[0].pendingShortQty.isZero()).toBe(true);
    expect(r.lines[0].landedCostWot.toFixed(3)).toBe('114.915');
    expect(r.lines[0].landedCostWot.times('10.5').toFixed(2)).toBe('1206.61');
  });
  it('is never a supplier shortage, even above the %; another item still is', () => {
    const over = { ...birds, receivedQty: 1825 };
    expect(calcPurchase({ interState: false, lines: [{ ...over, countItem: true }] }).lines[0].pendingShortQty.isZero()).toBe(true);
    expect(calcPurchase({ interState: false, lines: [over] }).lines[0].pendingShortQty.toString()).toBe('72.5');
  });
});

describe('live bird purchase: counts', () => {
  it('is quiet on a normal load', () => {
    const r = judgeCountLine(line(), 'WARN');
    expect(r.issues).toEqual([]);
    expect(r.kgPerCount?.toFixed(3)).toBe('2.120');
    expect(r.roadLossPct.toFixed(1)).toBe('2.5');
  });
  it('gives the screen its figures', () => {
    expect(countView(line())).toEqual({ billed: 900, received: 895, damaged: 5, missing: 0, kgPerCount: '2.120', kgOutside: false, arrivedKgPerCount: '2.066',
      roadLossKg: '48.400', roadLossPct: '2.5', allowedPct: '3', lossAbove: false });
    expect(countView(line({ short: D('72.5') })).lossAbove).toBe(true);
    expect(countView(line({ billedCount: 90, receivedCount: 85 })).kgOutside).toBe(true);
    expect(countView(line({ billedCount: null, receivedCount: null, damagedCount: null }))).toMatchObject({ billed: null, received: null, kgPerCount: null, arrivedKgPerCount: null });
  });
  it('fills the alive count from billed less dead', () => expect(judgeCountLine(line({ receivedCount: null }), 'WARN').receivedCount).toBe(895));
  it('asks above the allowed road loss; exactly on it is quiet', () => {
    expect(codes(line({ short: D('72.5') }))).toEqual([`WARN ${LIVE_COUNT.ROAD_LOSS}`]);
    expect(codes(line({ short: D('57.24') }))).toEqual([]);
  });
  it('treats an empty % as 0', () => expect(codes(line({ lossPct: null }))).toEqual([`WARN ${LIVE_COUNT.ROAD_LOSS}`]));
  it('asks when birds are missing', () => {
    const r = judgeCountLine(line({ receivedCount: 893 }), 'WARN');
    expect(r.missingCount).toBe(2);
    expect(r.issues.map((i) => i.code)).toEqual([LIVE_COUNT.MISSING]);
  });
  it('warns or refuses kg a bird by the setting; an empty limit is no check', () => {
    const typo = line({ billedCount: 90, receivedCount: 85 });
    expect(codes(typo)).toEqual([`WARN ${LIVE_COUNT.KG_PER_COUNT}`]);
    expect(codes(typo, 'REFUSE')).toEqual([`REFUSE ${LIVE_COUNT.KG_PER_COUNT}`]);
    expect(codes({ ...typo, minKg: null, maxKg: null })).toEqual([]);
  });
  it('refuses dead or received birds without a billed number: a draft must not save them', () => {
    expect(codes(line({ billedCount: 0, receivedCount: null, damagedCount: 5 }))).toEqual([`REFUSE ${LIVE_COUNT.INVALID}`]);
    expect(codes(line({ billedCount: null, receivedCount: 895, damagedCount: 0 }))).toEqual([`REFUSE ${LIVE_COUNT.INVALID}`]);
  });
  it('refuses no count, too many birds, part birds, and dead kg without dead birds', () => {
    expect(codes(line({ billedCount: null, receivedCount: null, damagedCount: null }))).toEqual([`REFUSE ${LIVE_COUNT.REQUIRED}`]);
    expect(codes(line({ receivedCount: 899 }))).toEqual([`REFUSE ${LIVE_COUNT.INVALID}`]);
    expect(codes(line({ receivedCount: 894.5 }))).toEqual([`REFUSE ${LIVE_COUNT.INVALID}`]);
    expect(codes(line({ receivedCount: 900, damagedCount: 0 }))).toEqual([`REFUSE ${LIVE_COUNT.DEAD_MISMATCH}`]);
  });
});
