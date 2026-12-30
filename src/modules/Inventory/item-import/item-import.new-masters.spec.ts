import { setErrorWording } from 'src/common/error-wording/error-wording';
import { collectNewMasters, findMastersByKey, itemProblem, needsYes, parseApprovedKeys } from './item-import.new-masters';

const brand = (name: string) => ({ kind: 'BRAND' as const, key: name.toLowerCase(), name });
const group = (name: string) => ({ kind: 'GROUP' as const, key: name.toLowerCase(), name });

describe('Item Import: new groups and brands (plan 2026-12-29)', () => {
  beforeAll(() => setErrorWording([], null));

  it('lists each once, groups first, then by first row; only the rows that can be imported count', () => {
    const rows = [
      { rowNo: 3, status: 'ERROR', newMasters: [brand('Zed')] },
      { rowNo: 4, status: 'WARNING', newMasters: [brand('Aachi')] },
      { rowNo: 5, status: 'WARNING', newMasters: [group('Snacks'), brand('AACHI')] },
      { rowNo: 6, status: 'DUPLICATE', newMasters: [] },
    ];
    expect(collectNewMasters(rows, { GROUP: false, BRAND: true })).toEqual([
      { kind: 'GROUP', key: 'snacks', name: 'Snacks', itemCount: 1, rowNos: [5], canApprove: false },
      { kind: 'BRAND', key: 'aachi', name: 'Aachi', itemCount: 2, rowNos: [4, 5], canApprove: true },
    ]);
  });

  it('needsYes: only a warning other than a new group / brand', () => {
    const warning = (code: string) => ({ severity: 'WARNING' as const, code });
    expect(needsYes({ status: 'WARNING', problems: [warning('ITEM_IMPORT_NEW_BRAND')] })).toBe(false);
    expect(needsYes({ status: 'WARNING', problems: [warning('ITEM_IMPORT_NEW_GROUP'), warning('ITEM_IMPORT_PRICE_BELOW_COST')] })).toBe(true);
    expect(needsYes({ status: 'READY', problems: [{ severity: 'NOTE', code: 'X' }] })).toBe(false);
  });

  it('approved keys: a JSON list in any case and spacing; none = nothing; anything else is a 400', () => {
    expect([...parseApprovedKeys('approvedBrands', '["Aachi  Foods", "", "aachi foods"]', 10)]).toEqual(['aachi foods']);
    expect(parseApprovedKeys('approvedBrands', undefined, 10).size).toBe(0);
    for (const bad of ['aachi', '{"a":1}', '[1]', '["a","b","c"]', 'null']) {
      expect(() => parseApprovedKeys('approvedGroups', bad, 2)).toThrow(
        expect.objectContaining({ status: 400, response: expect.objectContaining({ errors: [expect.objectContaining({ code: 'ITEM_IMPORT_APPROVALS_INVALID', field: 'approvedGroups' })] }) }),
      );
    }
  });

  it('two stored names of one key: the active one is linked', async () => {
    const client = { $queryRaw: jest.fn().mockResolvedValue([
      { id: '1', name: 'Aachi  Foods', active: false },
      { id: '2', name: 'AACHI Foods', active: true },
      { id: '3', name: 'Other', active: true },
    ]) };
    expect([...(await findMastersByKey(client, 'BRAND', ['aachi foods']))]).toEqual([['aachi foods', { id: '2', active: true }]]);
  });

  it('the loaded catalogue\'s words win over the built-in ones', () => {
    const input = { severity: 'ERROR' as const, code: 'ITEM_IMPORT_ROLLED_BACK', params: { row: '7' } };
    expect(itemProblem(input).line).toBe('Nothing was saved, because row 7 could not be saved.');
    setErrorWording([{ code: 'ITEM_IMPORT_ROLLED_BACK', variant: '', lang: 'en', title: 't', line: 'Row {row}!', todo: 'd' }], 'v');
    expect(itemProblem(input).line).toBe('Row 7!');
    setErrorWording([], null);
  });
});
