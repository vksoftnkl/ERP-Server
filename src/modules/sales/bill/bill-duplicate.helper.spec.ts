import { Prisma } from '@prisma/client';
import {
  BILL_REFNO_INDEX,
  billDuplicateTargetKind,
  billNoAttemptOf,
  isBillNoClash,
  recordBillNoAttempt,
  type BillDuplicateLookups,
} from './bill-duplicate.helper';

/**
 * Sales Bill rework R2, C1 (addendum §5.2 S6): a clash on ux_sb_bill_refno is
 * told apart from any other unique clash, in every shape the error can take.
 * The child name is the one db-schema's SAVEPOINT test saw on 19-12.
 */
const CHILD = 'sale_bill_2026_2027_sb_company_id_sb_branch_id_sb_acc_year__idx';
const UUID_CHILD = 'sale_bill_2026_2027_sb_company_id_sb_client_uuid_sb_acc_yea_idx';

const p2002 = (target: unknown) =>
  new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
    code: 'P2002',
    clientVersion: '6.19.2',
    meta: target === undefined ? {} : { target },
  });
const p2010 = (message: string) =>
  new Prisma.PrismaClientKnownRequestError('Raw query failed', {
    code: 'P2010',
    clientVersion: '6.19.2',
    meta: { code: '23505', message },
  });

const ATTEMPT = {
  companyId: '019c8ea6-19e9-78a8-b15f-749e1cde7292',
  branchId: '019c8ea7-0000-7000-8000-000000000001',
  accYear: '2026-2027',
  refno: 'bil05666',
};

const lookups = (parents: Record<string, string> = {}, live = false) => {
  const l: BillDuplicateLookups & { calls: string[] } = {
    calls: [],
    parentIndexOf: jest.fn(async (name: string) => {
      l.calls.push(`parent:${name}`);
      return parents[name] ?? null;
    }),
    billNoIsLive: jest.fn(async () => {
      l.calls.push('reread');
      return live;
    }),
  };
  return l;
};

describe('billDuplicateTargetKind', () => {
  it.each([
    ['sb_company_id,sb_branch_id,sb_acc_year,sb_bill_refno', 'BILL_NO'],
    [BILL_REFNO_INDEX, 'BILL_NO'],
    ['sbBillRefno', 'BILL_NO'],
    ['sb_id,sb_acc_year', 'OTHER'],
    ['sb_company_id,sb_client_uuid,sb_acc_year', 'OTHER'],
    [CHILD, 'INDEX'],
    ['', 'UNKNOWN'],
    [null, 'UNKNOWN'],
  ])('%p → %s', (target, kind) => {
    expect(billDuplicateTargetKind(target)).toBe(kind);
  });
});

describe('isBillNoClash', () => {
  it('reads the COLUMNS shape Prisma 6.19 gives on a partitioned table', async () => {
    const l = lookups();
    const err = p2002(['sb_company_id', 'sb_branch_id', 'sb_acc_year', 'sb_bill_refno']);
    await expect(isBillNoClash(err, l)).resolves.toBe(true);
    expect(l.calls).toEqual([]);
  });

  it('reads the parent index name', async () => {
    await expect(isBillNoClash(p2002(BILL_REFNO_INDEX), lookups())).resolves.toBe(true);
  });

  it('maps a child index name to ux_sb_bill_refno through pg_inherits', async () => {
    const l = lookups({ [CHILD]: BILL_REFNO_INDEX });
    await expect(isBillNoClash(p2002(CHILD), l)).resolves.toBe(true);
    expect(l.calls).toEqual([`parent:${CHILD}`]);
  });

  it('a child of another index is not a bill-number clash', async () => {
    const l = lookups({ [UUID_CHILD]: 'ux_sb_client_uuid' });
    await expect(isBillNoClash(p2002(UUID_CHILD), l)).resolves.toBe(false);
  });

  it('falls back to the child-name pattern when pg_inherits gives no answer', async () => {
    await expect(isBillNoClash(p2002(CHILD), lookups())).resolves.toBe(true);
  });

  it('the primary key / client uuid columns stay a plain duplicate (no re-read)', async () => {
    const l = lookups({}, true);
    await expect(isBillNoClash(p2002(['sb_id', 'sb_acc_year']), l)).resolves.toBe(false);
    await expect(
      isBillNoClash(p2002(['sb_company_id', 'sb_client_uuid', 'sb_acc_year']), l),
    ).resolves.toBe(false);
    expect(l.calls).toEqual([]);
  });

  it('reads a raw write (P2010) by its Key (...) detail', async () => {
    const err = p2010(
      'Key (sb_company_id, sb_branch_id, sb_acc_year, sb_bill_refno)=(a, b, 2026-2027, bil05666) already exists.',
    );
    await expect(isBillNoClash(err, lookups())).resolves.toBe(true);
  });

  describe('no readable target: re-read sale_bill after the rollback', () => {
    it('a live bill holds the number tried → clash', async () => {
      const err = p2002(undefined);
      recordBillNoAttempt(err, ATTEMPT);
      const l = lookups({}, true);
      await expect(isBillNoClash(err, l)).resolves.toBe(true);
      expect(l.billNoIsLive).toHaveBeenCalledWith(ATTEMPT);
    });

    it('no live bill holds it → not a bill-number clash', async () => {
      const err = p2002(undefined);
      recordBillNoAttempt(err, ATTEMPT);
      await expect(isBillNoClash(err, lookups({}, false))).resolves.toBe(false);
    });

    it('no attempt recorded (an update) → not a bill-number clash, no read', async () => {
      const l = lookups({}, true);
      await expect(isBillNoClash(p2002(undefined), l)).resolves.toBe(false);
      expect(l.calls).toEqual([]);
    });
  });

  it('is false for an error that is no unique clash', async () => {
    const fk = new Prisma.PrismaClientKnownRequestError('fk', { code: 'P2003', clientVersion: '6.19.2' });
    await expect(isBillNoClash(fk, lookups({}, true))).resolves.toBe(false);
    await expect(isBillNoClash(new Error('x'), lookups({}, true))).resolves.toBe(false);
  });
});

describe('recordBillNoAttempt', () => {
  it('keeps the attempt for a unique clash only', () => {
    const clash = p2002(undefined);
    recordBillNoAttempt(clash, ATTEMPT);
    expect(billNoAttemptOf(clash)).toEqual(ATTEMPT);
    const other = new Error('boom');
    recordBillNoAttempt(other, ATTEMPT);
    expect(billNoAttemptOf(other)).toBeNull();
    expect(billNoAttemptOf(null)).toBeNull();
  });
});
