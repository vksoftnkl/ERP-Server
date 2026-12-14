import { matchHeaders } from 'src/common/master-import/import-columns';
import { itemColumns, mrpOffKeys, PRICE_KEYS } from './item-import.columns';

const levels = [
  { slot: 'a', id: 1, name: 'Whole Sale', short: 'WS', on: true },
  { slot: 'b', id: 2, name: 'Retail', short: 'RET', on: true },
];
const MRP = [1, 2, 3].map((n) => PRICE_KEYS.mrp(n));
const MIN = [1, 2, 3].map((n) => PRICE_KEYS.min(n));

describe('itemColumns under inventory.skip_mrp (II-J08, 14-12)', () => {
  it('skip_mrp off: the MRP and Min price columns are visible', () => {
    const specs = itemColumns({ formFields: [], levels, skipMrp: false });
    for (const key of [...MRP, ...MIN]) {
      expect(specs.find((spec) => spec.key === key)?.hidden).toBe(false);
    }
    expect(mrpOffKeys(false).size).toBe(0);
  });

  it('skip_mrp on: the MRP columns are hidden (not left out); Min price stays visible', () => {
    const specs = itemColumns({ formFields: [], levels, skipMrp: true });
    for (const key of MRP) {
      expect(specs.find((spec) => spec.key === key)?.hidden).toBe(true);
    }
    for (const key of MIN) {
      expect(specs.find((spec) => spec.key === key)?.hidden).toBe(false);
    }
    expect([...mrpOffKeys(true)].sort()).toEqual([...MRP].sort());
  });

  it('skip_mrp on: a file\'s MRP column is matched as hidden (the MRP_OFF note), not unknown', () => {
    const specs = itemColumns({ formFields: [], levels, skipMrp: true });
    const match = matchHeaders(['Item name *', 'MRP', 'Unit 2 MRP', 'Min price'], specs);
    expect(match.hidden).toEqual(['MRP', 'Unit 2 MRP']);
    expect(match.unknown).toEqual([]);
    // Only Min price is read (byIndex); the MRP columns are recognised, never read.
    const read = [...match.byIndex.values()].map((spec) => spec.key);
    expect(read).toContain(PRICE_KEYS.min(1));
    expect(read).not.toContain(PRICE_KEYS.mrp(1));
    expect(read).not.toContain(PRICE_KEYS.mrp(2));
  });
});
