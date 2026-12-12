import { gstinHoldersText, loadGstinHolders, loadStates, matchNameFirst, matchOne, matchState } from './import-lookups';

const STATES = [
  { code: '09', name: 'Uttar Pradesh', active: true },
  { code: '33', name: 'Tamil Nadu', active: true },
];

describe('master import lookups (Supplier Import plan rev 1 §5.0)', () => {
  it('matches one entry by any key, case and spaces ignored', () => {
    const groups = [
      { id: 'a', name: 'Suppliers', short: 'SUP' },
      { id: 'b', name: 'Local', short: 'sup' },
      { id: 'c', name: 'Mills', short: null },
    ];
    const keys = (g: (typeof groups)[number]) => [g.name, g.short];
    expect(matchOne('  mills ', groups, keys, (g) => g.id)).toEqual({ kind: 'OK', entry: groups[2] });
    expect(matchOne('Sup', groups, keys, (g) => g.id)).toEqual({ kind: 'MANY' });
    expect(matchOne('none', groups, keys, (g) => g.id)).toEqual({ kind: 'NONE' });
  });

  it('name first: an exact name wins over another entry\'s short name / alias (review 12-12)', () => {
    const groups = [
      { id: 'a', name: 'Oil Mills', short: null, alias: null },
      { id: 'b', name: 'Oil Mills Pvt', short: 'OIL MILLS', alias: null },
      { id: 'c', name: 'Traders', short: 'TRD', alias: 'Dealers' },
      { id: 'd', name: 'Agents', short: null, alias: null },
      { id: 'e', name: 'agents', short: null, alias: null },
      { id: 'f', name: 'Brokers', short: 'XY', alias: null },
      { id: 'g', name: 'Others', short: 'xy', alias: null },
    ];
    type G = (typeof groups)[number];
    const name = (g: G) => g.name;
    const others = (g: G) => [g.short, g.alias];
    const id = (g: G) => g.id;
    expect(matchNameFirst(' oil mills ', groups, name, others, id)).toEqual({ kind: 'OK', entry: groups[0] });
    expect(matchNameFirst('trd', groups, name, others, id)).toEqual({ kind: 'OK', entry: groups[2] });
    expect(matchNameFirst('DEALERS', groups, name, others, id)).toEqual({ kind: 'OK', entry: groups[2] });
    expect(matchNameFirst('Agents', groups, name, others, id)).toEqual({ kind: 'MANY' });
    expect(matchNameFirst('XY', groups, name, others, id)).toEqual({ kind: 'MANY' });
    expect(matchNameFirst('none', groups, name, others, id)).toEqual({ kind: 'NONE' });
  });

  it('matches a State cell by code or by name', () => {
    expect(matchState('33', STATES)).toEqual({ kind: 'OK', entry: STATES[1] });
    expect(matchState('9', STATES)).toEqual({ kind: 'OK', entry: STATES[0] });
    expect(matchState('33 · Tamil Nadu', STATES)).toEqual({ kind: 'OK', entry: STATES[1] });
    expect(matchState('tamil  nadu', STATES)).toEqual({ kind: 'OK', entry: STATES[1] });
    expect(matchState('99', STATES)).toEqual({ kind: 'NONE' });
  });

  it('names up to three GSTIN holders, then "and N more"', () => {
    const h = (kind: 'SUPPLIER' | 'CUSTOMER' | 'LEDGER', name: string) => ({ gstin: 'G', id: name, name, kind });
    expect(gstinHoldersText([h('SUPPLIER', 'A'), h('CUSTOMER', 'B')])).toBe('supplier "A", customer "B"');
    expect(gstinHoldersText([h('SUPPLIER', 'A'), h('CUSTOMER', 'B'), h('LEDGER', 'C'), h('LEDGER', 'D')])).toBe(
      'supplier "A", customer "B", ledger "C" and 1 more',
    );
  });

  it('reads the GSTIN holders in one query, one entry per id', async () => {
    const client = {
      $queryRaw: jest.fn().mockResolvedValue([
        { gstin: '33AAAAA0000A1Z5', id: 's1', name: 'Velan', kind: 'SUPPLIER' },
        { gstin: '33AAAAA0000A1Z5', id: 's1', name: 'Velan', kind: 'LEDGER' },
        { gstin: '33AAAAA0000A1Z5', id: 'c1', name: null, kind: 'CUSTOMER' },
      ]),
    };
    const out = await loadGstinHolders(client, 'co', [' 33aaaaa0000a1z5 ', '', '33AAAAA0000A1Z5']);
    expect(client.$queryRaw).toHaveBeenCalledTimes(1);
    expect(client.$queryRaw.mock.calls[0]).toContainEqual(['33AAAAA0000A1Z5']);
    expect(out.get('33AAAAA0000A1Z5')).toEqual([
      { gstin: '33AAAAA0000A1Z5', id: 's1', name: 'Velan', kind: 'SUPPLIER' },
      { gstin: '33AAAAA0000A1Z5', id: 'c1', name: '', kind: 'CUSTOMER' },
    ]);
    const none = { $queryRaw: jest.fn() };
    await expect(loadGstinHolders(none, 'co', [' '])).resolves.toEqual(new Map());
    expect(none.$queryRaw).not.toHaveBeenCalled();
  });

  it('reads the states', async () => {
    const client = { $queryRaw: jest.fn().mockResolvedValue(STATES) };
    await expect(loadStates(client)).resolves.toEqual(STATES);
    expect((client.$queryRaw.mock.calls[0][0] as TemplateStringsArray).join('?')).toContain('fixed.state_codes');
  });
});
