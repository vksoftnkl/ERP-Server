import type { BrSheetCell, BrSheetLine } from '../bill-read.sheet';
import { itemOfSheetLine, withZeros, type BrSheetItems } from '../bill-read.sheet-match';
import type { BrCheck } from '../bill-read.types';

// Read bill from Excel — which item a line is, by barcode, code and exact name (plan 8.5)
const cell = (value: string, num?: true): BrSheetCell => ({ value, raw: value, page: 1, box: null, conf: 100, state: 'OK', at: 'B8', ...(num ? { num } : {}) });
const line = (o: Partial<Record<'barcode' | 'code' | 'name', string>>, num?: true): BrSheetLine =>
  ({ lineNo: 1, page: 1, y: 8, row: 8, charge: false, cells: Object.fromEntries(Object.entries(o).map(([k, v]) => [k, cell(v, k === 'name' ? undefined : num)])) } as unknown as BrSheetLine);
const has = (o: Partial<Record<keyof BrSheetItems, Record<string, string[]>>>): BrSheetItems =>
  ({ barcode: new Map(), code: new Map(), name: new Map(), ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, new Map(Object.entries(v).map(([t, ids]) => [t, new Set(ids)]))])) });
const run = (l: BrSheetLine, items: BrSheetItems, o: { learnt?: string; template?: boolean; csv?: boolean } = {}) => {
  const checks: BrCheck[] = [];
  return { got: itemOfSheetLine(l, items, o.learnt ?? null, { template: !!o.template, csv: !!o.csv }, checks), codes: checks.map((c) => c.code), checks };
};

describe('a supplier\'s file', () => {
  it('barcode, then his code, then the remembered name: green', () => {
    expect(run(line({ barcode: '111', code: 'a1', name: 'Rice' }), has({ barcode: { 111: ['x'] }, code: { A1: ['x'] } }))).toMatchObject({ got: { itemId: 'x', how: 'BARCODE', look: false }, codes: [] });
    expect(run(line({ code: 'a1', name: 'Rice' }), has({ code: { A1: ['x'] } }))).toMatchObject({ got: { itemId: 'x', how: 'CODE', look: false }, codes: [] });
    expect(run(line({ name: 'Rice' }), has({ name: { rice: ['y'] } }), { learnt: 'x' })).toMatchObject({ got: { itemId: 'x', how: 'LEARNED', look: false }, codes: [] });
  });
  it('exactly the name of one of our items: please look; of two: none', () => {
    expect(run(line({ name: 'Rice' }), has({ name: { rice: ['y'] } }))).toMatchObject({ got: { itemId: 'y', how: 'NAME', look: true }, codes: ['BR_ITEM_SAME_NAME'] });
    expect(run(line({ name: 'Rice' }), has({ name: { rice: ['y', 'z'] } }))).toMatchObject({ got: null, codes: ['BR_ITEM_AMBIGUOUS'] });
  });
  it('keys of different items: please look, taken by the first; a remembered name is no doubt', () => {
    const t = run(line({ barcode: '111', code: 'A1' }), has({ barcode: { 111: ['x'] }, code: { A1: ['y'] } }));
    expect(t).toMatchObject({ got: { itemId: 'x', how: 'BARCODE', look: true }, codes: ['BR_ITEM_KEYS_DIFFER'] });
    expect(t.checks[0].message).toBe('Line 1: the barcode and the item code are not the same item. It is taken by its barcode. Check the item.');
    expect(run(line({ barcode: '111', name: 'Rice' }), has({ barcode: { 111: ['x'] }, name: { rice: ['y'] } })).codes).toEqual(['BR_ITEM_KEYS_DIFFER']);
    expect(run(line({ barcode: '111', name: 'Rice' }), has({ barcode: { 111: ['x'] }, name: { rice: ['y'] } }), { learnt: 'x' }).codes).toEqual([]);
  });
  it('a code or barcode nobody has is no doubt in his own file', () => {
    expect(run(line({ barcode: '999', code: 'A1' }), has({ code: { A1: ['x'] } }))).toMatchObject({ got: { itemId: 'x', look: false }, codes: [] });
  });
});

describe('our template', () => {
  it('our item code first, then barcode, then exactly the name: all green', () => {
    expect(run(line({ barcode: '111', code: 'i7' }), has({ barcode: { 111: ['x'] }, code: { I7: ['x'] } }), { template: true })).toMatchObject({ got: { itemId: 'x', how: 'ITEM_CODE', look: false }, codes: [] });
    expect(run(line({ barcode: '111' }), has({ barcode: { 111: ['x'] } }), { template: true })).toMatchObject({ got: { how: 'BARCODE', look: false } });
    expect(run(line({ name: 'RICE' }), has({ name: { rice: ['x'] } }), { template: true })).toMatchObject({ got: { how: 'NAME', look: false }, codes: [] });
  });
  it('a code that none of our items has, though the name fits: please look', () => {
    const t = run(line({ code: 'i8', name: 'Rice' }), has({ name: { rice: ['x'] } }), { template: true });
    expect(t).toMatchObject({ got: { itemId: 'x', how: 'NAME', look: true }, codes: ['BR_ITEM_KEYS_DIFFER'] });
    expect(t.checks[0].message).toContain('none of our items has the item code i8');
  });
});

describe('review 29-12: a doubt is never hidden', () => {
  it('our template: a remembered name does not hide a code or barcode that none of our items has', () => {
    const t = run(line({ code: 'ZZ9', barcode: '111', name: 'old words' }), has({}), { template: true, learnt: 'L' });
    expect(t).toMatchObject({ got: { itemId: 'L', how: 'LEARNED', look: true }, codes: ['BR_ITEM_KEYS_DIFFER'] });
    expect(t.checks[0].message).toBe('Line 1: none of our items has the item code ZZ9 or the barcode 111. It is taken by its remembered name. Check the item.');
    expect(run(line({ name: 'old words' }), has({}), { template: true, learnt: 'L' })).toMatchObject({ got: { how: 'LEARNED', look: false }, codes: [] });
    expect(run(line({ code: 'ZZ9', name: 'old words' }), has({}), { learnt: 'L' }).codes).toEqual([]);                              // his own code in his own file
  });
  it('a barcode found only with zeros in front, of another item than the code', () => {
    const items = has({ code: { A1: ['A'] }, barcode: { '0890100000001': ['B'] } }), l = () => line({ code: 'A1', barcode: '890100000001' }, true);
    for (const template of [true, false]) expect(run(l(), items, { template }).codes).toContain('BR_ITEM_KEYS_DIFFER');
    expect(run(l(), items, { template: true }).got).toEqual({ itemId: 'A', how: 'ITEM_CODE', look: true });
    expect(run(l(), items).codes).toEqual(['BR_ZERO_ADDED', 'BR_ITEM_KEYS_DIFFER']);
    expect(run(l(), has({ code: { A1: ['A'] }, barcode: { '0890100000001': ['A'] } }), { template: true })).toMatchObject({ got: { look: false }, codes: [] });
  });
});

describe('zeros in front that Excel dropped', () => {
  it('only for a number cell, or in a .csv; up to 13 digits', () => {
    expect(withZeros(line({ barcode: '8901234567' }, true), 'barcode', false)).toEqual(['08901234567', '008901234567', '0008901234567']);
    expect(withZeros(line({ barcode: '8901234567' }), 'barcode', false)).toEqual([]);
    expect(withZeros(line({ barcode: '8901234567' }), 'barcode', true)).toHaveLength(3);
    expect(withZeros(line({ barcode: 'AB12' }), 'barcode', true)).toEqual([]);
  });
  it('the exact digits win; else the longer ones are taken for a look, and said', () => {
    expect(run(line({ barcode: '123' }, true), has({ barcode: { 123: ['x'], '0123': ['y'] } }))).toMatchObject({ got: { itemId: 'x', look: false }, codes: [] });
    const l = line({ barcode: '123' }, true), t = run(l, has({ barcode: { '00123': ['y'] } }));
    expect(t).toMatchObject({ got: { itemId: 'y', how: 'BARCODE', look: true }, codes: ['BR_ZERO_ADDED'] });
    expect(l.cells.barcode).toMatchObject({ value: '00123', raw: '123', state: 'LOOK' });
    expect(run(line({ barcode: '123' }, true), has({ barcode: { '0123': ['x'], '00123': ['y'] } }))).toMatchObject({ got: null, codes: ['BR_ITEM_AMBIGUOUS'] });
  });
});
