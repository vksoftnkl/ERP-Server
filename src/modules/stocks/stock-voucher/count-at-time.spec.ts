import { Prisma } from '@prisma/client';
import { bookAtSql, laterCountsOf } from './count-at-time';

/** What the text must keep. The figures of a real database cannot be shown here. */
describe('bookAtSql', () => {
  const at = new Date('2026-12-24T08:12:00Z');
  const q = bookAtSql('sbl', Prisma.sql`${at}`);
  const sql = q.sql.replace(/\s+/g, ' ');

  it('stock now less the later movements, except those of a document that had this holding in a replaced version by then', () => {
    expect(sql).toContain('sml.sml_doc_datetime > ?::timestamptz AND NOT EXISTS (');
    expect(sql).toContain("old.svh_status = 'CANCELLED'");
    expect(sql).toContain('was.sml_doc_datetime <= ?::timestamptz');
    expect(q.values).toEqual([at, at]);
  });

  it('the earlier version is looked for on the same holding, whole', () => {
    for (const c of ['company_id', 'branch_id', 'godown_id', 'item_id', 'lot_id', 'bucket']) {
      expect(sql).toContain(`was.sml_${c} = sml.sml_${c}`);
      expect(sql).toMatch(new RegExp(`sml\\.sml_${c} = sbl\\.sbl_${c}`));
    }
  });
});

describe('laterCountsOf', () => {
  const scope = { companyId: 'c', branchId: 'b', godownId: 'g', at: new Date() };
  it('one answer per lot; no lots, no read', async () => {
    const at = new Date();
    const $queryRaw = jest.fn(async () => [{ lotId: 'x', refno: 'PHY1', at }]);
    await expect(laterCountsOf({ $queryRaw } as never, { ...scope, lotIds: ['x', 'y'] })).resolves.toEqual(new Map([['x', { refno: 'PHY1', at }]]));
    await expect(laterCountsOf({ $queryRaw } as never, { ...scope, lotIds: [] })).resolves.toEqual(new Map());
    expect($queryRaw).toHaveBeenCalledTimes(1);
  });
});
