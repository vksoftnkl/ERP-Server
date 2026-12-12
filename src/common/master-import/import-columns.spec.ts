import { gridColumnsOf, headerKey, matchHeaders, type ImportColumnSpec } from './import-columns';

const spec = (key: string, header: string, aliases: string[] = [], hidden = false): ImportColumnSpec => ({
  key,
  header,
  aliases,
  kind: 'TEXT',
  always: false,
  mustType: false,
  required: false,
  hidden,
});

const SPECS = [
  spec('cusName', 'Customer name', ['Customer name']),
  spec('cusGstNo', 'GSTIN', ['GST No']),
  spec('cusPin', 'PIN', ['Pincode']),
  spec('cusCreditDays', 'Credit days', [], true),
];

describe('import columns (Customer Import plan rev 3 §5.1)', () => {
  it('compares headers ignoring case, spaces, a trailing * and any (…)', () => {
    expect(headerKey('Customer name *')).toBe('customer name');
    expect(headerKey('  CUSTOMER   NAME')).toBe('customer name');
    expect(headerKey('GSTIN (optional)')).toBe('gstin');
    expect(headerKey('Distance (km)')).toBe('distance');
  });

  it('matches by header, alias or DTO key, in any order', () => {
    const match = matchHeaders(['Pincode', 'customer name*', 'cusGstNo'], SPECS);
    expect([...match.byIndex.entries()].map(([i, s]) => [i, s.key])).toEqual([
      [0, 'cusPin'],
      [1, 'cusName'],
      [2, 'cusGstNo'],
    ]);
    expect(match.twice).toBeNull();
    expect(match.unknown).toEqual([]);
  });

  it('reports a column twice, unknown headers and hidden columns; ignores Problem / Row', () => {
    const match = matchHeaders(
      ['Problem', 'Row', 'Customer name', 'GSTIN', 'GST No', 'Favourite colour', 'Credit days', ''],
      SPECS,
    );
    expect(match.twice).toBe('GST No');
    expect(match.unknown).toEqual(['Favourite colour']);
    expect(match.hidden).toEqual(['Credit days']);
    expect([...match.byIndex.values()].map((s) => s.key)).toEqual(['cusName', 'cusGstNo']);
    expect(match.found.has('cusCreditDays')).toBe(true);
  });

  it('review N6: the full header first, so columns told apart by a bracket stay apart', () => {
    const specs = [
      spec('cusName', 'Customer name'),
      spec('cusPhone', 'Phone (Office)', ['Telephone']),
      spec('cusMobile', 'Phone (Mobile)', ['Mobile']),
      spec('cusGstNo', 'GSTIN'),
    ];
    const match = matchHeaders(['Customer name', 'phone (mobile)', 'Phone(Office) *', 'GSTIN (optional)'], specs);
    expect(match.twice).toBeNull();
    expect([...match.byIndex.entries()].map(([i, s]) => [i, s.key])).toEqual([
      [0, 'cusName'],
      [1, 'cusMobile'],
      [2, 'cusPhone'],
      [3, 'cusGstNo'], // no full match: the form without the bracket
    ]);
    // "Phone" alone could be either: not guessed.
    expect(matchHeaders(['Customer name', 'Phone'], specs).unknown).toEqual(['Phone']);
  });
});

describe('gridColumnsOf (Supplier Import plan rev 1 §5.0)', () => {
  const col = (key: string, over: Partial<ImportColumnSpec> = {}): ImportColumnSpec => ({
    key,
    header: key.toUpperCase(),
    aliases: [],
    kind: 'TEXT' as const,
    always: false,
    mustType: false,
    required: false,
    hidden: false,
    ...over,
  });

  it('puts the lead columns first, then the rest in template order; hidden ones left out', () => {
    const specs = [
      col('supAddr1'),
      col('supName', { required: true, mustType: true }),
      col('supWebsite', { hidden: true }),
      col('supPhone', { kind: 'DIGITS' }),
      col('supCity'),
    ];
    expect(gridColumnsOf(specs, new Set(['supName', 'supCity']), ['supName', 'supPhone', 'supGstNo'], 'supName')).toEqual([
      { key: 'supName', header: 'SUPNAME', required: true, inFile: true, frozen: true, kind: 'TEXT' },
      { key: 'supPhone', header: 'SUPPHONE', required: false, inFile: false, frozen: false, kind: 'DIGITS' },
      { key: 'supAddr1', header: 'SUPADDR1', required: false, inFile: false, frozen: false, kind: 'TEXT' },
      { key: 'supCity', header: 'SUPCITY', required: false, inFile: true, frozen: false, kind: 'TEXT' },
    ]);
  });
});
