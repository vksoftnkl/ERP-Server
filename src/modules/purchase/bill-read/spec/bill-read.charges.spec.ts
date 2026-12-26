import { BR_CHARGE_WORDS, chargeByName, chargeWords, isChargeLine } from '../bill-read.charges';
import type { BrCell, BrLine, BrLineKey } from '../bill-read.types';

// Charges printed as lines of the item table (owner 26-12-2026): the bill's Charges, with the printed amount
const cell = (value: string | number | null): BrCell => ({ value, raw: String(value ?? ''), page: 1, box: null, conf: 90, state: 'OK' });
const line = (cells: Partial<Record<BrLineKey, string | number | null>>): BrLine =>
  ({ lineNo: 5, page: 1, slPrinted: 5, cells: Object.fromEntries(Object.entries(cells).map(([k, v]) => [k, cell(v ?? null)])) as BrLine['cells'] });

describe('a charge printed as a line', () => {
  it('is a name with a charge word and an amount, no quantity and no rate', () => {
    expect(isChargeLine(line({ name: 'Freight Charges GST', hsn: '996511', amount: 80 }))).toBe(true);
    expect(isChargeLine(line({ name: 'PACKING & FORWARDING CHARGES (GST)', amount: 50 }))).toBe(true);
    expect(isChargeLine(line({ name: 'FREIGHT RECOVERY', amount: 80 }))).toBe(true);
  });
  it('an item line is not: a quantity or a rate is read, or the name has no charge word, or there is no amount', () => {
    expect(isChargeLine(line({ name: 'Freight Charges', qty: 1, amount: 80 }))).toBe(false);
    expect(isChargeLine(line({ name: 'Freight Charges', rate: 80, amount: 80 }))).toBe(false);
    expect(isChargeLine(line({ name: 'SANDISK 500GB SATA', amount: 8400 }))).toBe(false);
    expect(isChargeLine(line({ name: 'Mobile Charger 2A', amount: 150 }))).toBe(false);   // "charger" is no charge word
    expect(isChargeLine(line({ name: 'Freight Charges', amount: null }))).toBe(false);
    expect(isChargeLine(line({ name: 'Freight Charges', amount: 0 }))).toBe(false);
    expect(BR_CHARGE_WORDS).toContain('freight');
  });
});

describe('the charge of the master its words name', () => {
  const master = [{ id: 'c-frt', name: 'Freight' }, { id: 'c-pf', name: 'Packing and Forwarding' }, { id: 'c-ins', name: 'Transit Insurance' }];
  it('the telling words only: charges, GST and the like say nothing', () => {
    expect(chargeWords('Freight Charges GST')).toEqual(['freight']);
    expect(chargeWords('PACKING & FORWARDING CHARGES (GST)')).toEqual(['packing', 'forwarding']);
    expect(chargeWords('Charges')).toEqual([]);
  });
  it('one charge whose words are among the printed ones, or the printed ones among its words', () => {
    expect(chargeByName('Freight Charges GST', master)?.id).toBe('c-frt');
    expect(chargeByName('FREIGHT RECOVERY', master)?.id).toBe('c-frt');
    expect(chargeByName('PACKING & FORWARDING CHARGES (GST)', master)?.id).toBe('c-pf');
    expect(chargeByName('Insurance', master)?.id).toBe('c-ins');
  });
  it('a charge whose whole name is on the bill comes before one that only holds the printed words', () => {
    const both = [{ id: 'c-frt', name: 'Freight' }, { id: 'c-zt', name: 'ZT Freight (supplier)' }];
    expect(chargeByName('Freight Charges GST', both)?.id).toBe('c-frt');
    expect(chargeByName('Freight Charges GST', [both[1]])?.id).toBe('c-zt');
    expect(chargeByName('Freight Charges GST', [both[1], { id: 'c-own', name: 'Own lorry freight' }])).toBeNull();
  });
  it('none, two, or only words that say nothing: no charge (the user picks)', () => {
    expect(chargeByName('Courier Charges', master)).toBeNull();
    expect(chargeByName('Charges', master)).toBeNull();
    expect(chargeByName('Freight', [...master, { id: 'c-frt2', name: 'Freight Charges' }])).toBeNull();   // two whole names fit
    expect(chargeByName('Freight Charges', [])).toBeNull();
  });
});
