import { nameKey, nearIn, supplierByName } from '../bill-read.supplier';

// OCR Read bill — the supplier by the name printed on the bill (made-up names)
const S = (id: string, name: string) => ({ id, name });
const ours = [S('a', 'Navkar Computers'), S('b', 'Memory World'), S('c', 'Sri Balaji Agencies'), S('d', 'Raja'), S('e', 'Kumar Traders Pvt Ltd')];

describe('the supplier by its printed name', () => {
  it('keys a name without its form words, case, marks and bracketed years', () => {
    expect(nameKey('M/s. Navkar Computers (P) Ltd')).toBe('NAVKARCOMPUTERSP');
    expect(nameKey('MEMORY WORLD INC [2025-2026]')).toBe('MEMORYWORLD');
    expect(nameKey('Kumar & Sons Pvt. Ltd.')).toBe('KUMARSONS');
  });
  it('finds a name within a row, also with a slip of the reading, and over two rows', () => {
    expect(supplierByName(['NAVKAR COMPUTERS'], ours, 'NAVKAR COMPUTERS')).toEqual({ kind: 'ONE', supplier: ours[0] });
    expect(supplierByName(['NAVKAR COMPUTRS'], ours, null)).toEqual({ kind: 'ONE', supplier: ours[0] });          // one letter lost
    expect(supplierByName(['MEMORY WORLD INC', '99-103, 7TH STREET'], ours, 'MEMORY WORLD INC')).toEqual({ kind: 'ONE', supplier: ours[1] });
    expect(supplierByName(['NAVKAR', 'COMPUTERS', 'ANNA SALAI'], ours, 'NAVKAR')).toEqual({ kind: 'ONE', supplier: ours[0] });
    expect(supplierByName(['KUMAR TRADERS'], ours, 'KUMAR TRADERS')).toEqual({ kind: 'ONE', supplier: ours[4] });
  });
  it('finds the master\'s longer name by the printed one; a whole name on the bill comes first', () => {
    const more = [S('x', 'Navkar Computers Chennai')];
    expect(supplierByName(['NAVKAR COMPUTERS'], more, 'NAVKAR COMPUTERS')).toEqual({ kind: 'ONE', supplier: more[0] });
    expect(supplierByName(['NAVKAR COMPUTERS'], [...more, ours[0]], 'NAVKAR COMPUTERS')).toEqual({ kind: 'ONE', supplier: ours[0] });
  });
  it('never a short name, never two as good, nothing for a stranger', () => {
    expect(supplierByName(['RAJA STORES'], ours, 'RAJA STORES')).toEqual({ kind: 'NONE' });                  // "Raja": under 5 letters
    expect(supplierByName(['SRI BALAJI AGENCIES'], [...ours, S('f', 'Sri Balaji Agencies')], null)).toEqual({ kind: 'MANY', suppliers: [ours[2], S('f', 'Sri Balaji Agencies')] });
    expect(supplierByName(['AARYA INFOTECH'], ours, 'AARYA INFOTECH')).toEqual({ kind: 'NONE' });
    expect(supplierByName([], ours, null)).toEqual({ kind: 'NONE' });
  });
  it('searches with slips', () => {
    expect([nearIn('NAVKAR', 'XXNAVKARYY', 0), nearIn('NAVKAR', 'XXNAVKRYY', 1), nearIn('NAVKAR', 'XXNAVKRYY', 0), nearIn('MEMORY', 'MEMQRV', 1)]).toEqual([true, true, false, false]);
  });
});
