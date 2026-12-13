import { transferKindOf } from './stock-transfer.types';

// BO-I07 — the kind a transfer's rights and walk follow; review NIT 4: a uuid
// may arrive in either case, and Postgres compares the values, not the text.
describe('transferKindOf', () => {
  const HOME = '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab';
  const OTHER = '019efa00-c227-7672-a55b-161842adf59c';

  it.each([
    [undefined, HOME, 'GODOWN'],
    [null, HOME, 'GODOWN'],
    ['', HOME, 'GODOWN'],
    [HOME, HOME, 'GODOWN'],
    [HOME.toUpperCase(), HOME, 'GODOWN'],
    [HOME, HOME.toUpperCase(), 'GODOWN'],
    [OTHER, HOME, 'BRANCH'],
    [OTHER.toUpperCase(), HOME, 'BRANCH'],
  ] as const)('toBranchId %p from branch %p → %s', (toBranchId, branchId, kind) => {
    expect(transferKindOf(toBranchId, branchId)).toBe(kind);
  });
});
