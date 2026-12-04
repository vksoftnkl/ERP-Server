import { Prisma } from '@prisma/client';
import { freeVoucherParty, withUniqueFallback } from '../common/purchase-savepoint';
import { PurchaseGrnService } from './purchase-grn';

// Pending GRNs review D1 / N-a / N-e — a GRN voucher's party is a LABEL: null under the placeholder, null when another live
// voucher already holds (company, supplier, type, year, doc_refno), and a 23505 meanwhile falls back to null — never a 500.
jest.mock('../common/purchase-doc.helpers', () => {
  const actual = jest.requireActual('../common/purchase-doc.helpers');
  return { ...actual, postShadowStock: jest.fn().mockResolvedValue({ svhId: null, perRow: [] }), voucherTypeId: jest.fn().mockResolvedValue(7),
           statusLog: jest.fn().mockResolvedValue(undefined), raiseBillRow: jest.fn().mockResolvedValue(undefined), assertSupplierOfCompany: jest.fn().mockResolvedValue(undefined) };
});

const PH = '01a2aaaa-0000-7000-8000-000000000001';
const X = '01a2aaaa-0000-7000-8000-000000000002';
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));
const dup = () => Object.assign(new Error('duplicate key value violates unique constraint "ux_avh_doc_refno"'), { code: 'P2010', meta: { code: '23505' } });

describe('withUniqueFallback (N-a)', () => {
  it('ok: SAVEPOINT … RELEASE, the attempt\'s answer', async () => {
    const ex = jest.fn().mockResolvedValue(0);
    expect(await withUniqueFallback({ $executeRaw: ex } as never, 'sp_a', async () => 'A', async () => 'B')).toBe('A');
    expect(ex.mock.calls.map((c) => sqlText(c[0]))).toEqual(['SAVEPOINT ?', 'RELEASE SAVEPOINT ?']);
  });
  it('23505 (raw P2010 or P2002): ROLLBACK TO the savepoint, then the fallback', async () => {
    const ex = jest.fn().mockResolvedValue(0);
    expect(await withUniqueFallback({ $executeRaw: ex } as never, 'sp_b', async () => { throw dup(); }, async () => 'B')).toBe('B');
    expect(ex.mock.calls.map((c) => sqlText(c[0]))).toEqual(['SAVEPOINT ?', 'ROLLBACK TO SAVEPOINT ?', 'RELEASE SAVEPOINT ?']);
    expect(await withUniqueFallback({ $executeRaw: ex } as never, 'sp_c', async () => { throw Object.assign(new Error('p2002'), { code: 'P2002' }); }, async () => 'C')).toBe('C');
  });
  it('any other error is thrown as it is; a name that is not an identifier is refused', async () => {
    const ex = jest.fn().mockResolvedValue(0);
    await expect(withUniqueFallback({ $executeRaw: ex } as never, 'sp_d', async () => { throw new Error('boom'); }, async () => 'D')).rejects.toThrow('boom');
    await expect(withUniqueFallback({ $executeRaw: ex } as never, 'x; drop', async () => 1, async () => 2)).rejects.toThrow(/identifier/);
  });
});

describe('freeVoucherParty (D1)', () => {
  const a = { companyId: 'c', partyId: X, voucherTypeId: 7, accYear: '2026-2027', docRefno: 'GRN/2026-2027/D14/00001' };
  it('no party / no refno → as given, no read', async () => {
    const q = jest.fn();
    expect(await freeVoucherParty({ $queryRaw: q } as never, { ...a, partyId: null })).toBeNull();
    expect(await freeVoucherParty({ $queryRaw: q } as never, { ...a, docRefno: null })).toBe(X);
    expect(q).not.toHaveBeenCalled();
  });
  it('held by another live voucher → null; free → the party; an amend\'s own voucher is left out', async () => {
    expect(await freeVoucherParty({ $queryRaw: jest.fn().mockResolvedValue([{ n: BigInt(1) }]) } as never, a)).toBeNull();
    const q = jest.fn().mockResolvedValue([{ n: BigInt(0) }]);
    expect(await freeVoucherParty({ $queryRaw: q } as never, { ...a, exceptVoucherId: 'v-own' })).toBe(X);
    const t = sqlText(q.mock.calls[0][0]);
    expect(t).toMatch(/avh_voucher_status <> 'CANCELLED'/);
    expect(t).toMatch(/avh_voucher_id <> \?::uuid/);
    expect(q.mock.calls[0]).toContain('v-own');
  });
});

describe('PurchaseGrnService post / amend — the voucher party (D1, S3)', () => {
  /** A stored GRN (one line, no allocs) whose post reaches postLegs; `held` = what freeVoucherParty's count answers. */
  function setup(o: { supplier: string; placeholder?: string | null; held?: number; status?: 'DRAFT' | 'POSTED'; postLegs?: jest.Mock }) {
    const q = jest.fn((a: unknown) => {
      const t = sqlText(a);
      if (t.includes("LIKE 'purchase.%'")) return Promise.resolve([{ key: 'purchase.grn_supplier_required', value: 'false' }]);
      if (t.includes('fn_app_settings_effective')) return Promise.resolve(o.placeholder ? [{ value: o.placeholder }] : []);
      if (t.includes('FROM accounts.acc_voucher_header o')) return Promise.resolve([{ n: BigInt(o.held ?? 0) }]);
      return Promise.resolve([]);
    });
    const postLegs = o.postLegs ?? jest.fn().mockResolvedValue({ voucherId: 'v-new' });
    const tx = {
      $queryRaw: q, $executeRaw: jest.fn().mockResolvedValue(0),
      purGrn: { findFirst: jest.fn().mockResolvedValue({ grnId: 'g1', grnAccYear: '2026-2027', grnRefno: 'GRN/2026-2027/D14/00001', grnStatus: o.status ?? 'DRAFT', grnSupplierId: o.supplier,
                                                         grnCompanyId: 'c', grnBranchId: 'b', grnDeviceId: 'd', grnSessionId: null, grnDocDate: new Date('2026-12-02T00:00:00Z'),
                                                         grnChallanNo: null, grnSupplierInvNo: null, grnProvisionalValue: new Prisma.Decimal(100), grnRemarks: null, grnSlno: BigInt(1), grnRevisionNo: 0 }),
                update: jest.fn().mockResolvedValue({}) },
      purGrnItem: { findMany: jest.fn().mockResolvedValue([]) },
      purItemAlloc: { findMany: jest.fn().mockResolvedValue([]), update: jest.fn() },
      purShortage: { create: jest.fn() },
    };
    const svc = new PurchaseGrnService({ $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(tx)) } as never, { getUserId: () => 'u1' } as never,
                                       { postLegs } as never, {} as never, {} as never, {} as never, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-04', calendarToday: '2026-12-04' }) } as never);
    const run = (amend = false) => (svc as unknown as { postInTx: (...a: unknown[]) => Promise<unknown> }).postInTx(tx, 'g1', '2026-2027', 'u1', { override: false, reason: null },
      amend ? { restateVoucherId: 'v-own', keepBatches: new Set(), prevPrices: new Map(), reason: null } : null, null, {});
    return { run, postLegs, q, tx };
  }
  const partyOf = (m: jest.Mock, call = 0) => (m.mock.calls[call][1] as { header: { partyId: string | null } }).header.partyId;

  it('a placeholder GRN posts with NO party, and nothing is asked about the key', async () => {
    const s = setup({ supplier: PH, placeholder: PH });
    await s.run();
    expect(partyOf(s.postLegs)).toBeNull();
    expect(s.q.mock.calls.some((c) => sqlText(c[0]).includes('FROM accounts.acc_voucher_header o'))).toBe(false);
  });
  it('a placeholder GRN amended: the restate passes partyId null too', async () => {
    const s = setup({ supplier: PH, placeholder: PH, status: 'POSTED' });
    await s.run(true);
    expect(partyOf(s.postLegs)).toBeNull();
    expect((s.postLegs.mock.calls[0][1] as { header: { restateVoucherId: string } }).header.restateVoucherId).toBe('v-own');
  });
  it('a real supplier, key free → its party; key already held → null party, posted, no throw', async () => {
    const free = setup({ supplier: X, held: 0 });
    await free.run();
    expect(partyOf(free.postLegs)).toBe(X);
    const held = setup({ supplier: X, held: 1 });
    await expect(held.run()).resolves.toBeDefined();
    expect(partyOf(held.postLegs)).toBeNull();
  });
  it('the D1 amend case: X already holds the key elsewhere (a re-point skipped its label) → the restate posts with null party, no throw', async () => {
    const s = setup({ supplier: X, held: 1, status: 'POSTED' });
    await expect(s.run(true)).resolves.toBeDefined();
    expect(partyOf(s.postLegs)).toBeNull();
    expect(s.q.mock.calls.find((c) => sqlText(c[0]).includes('FROM accounts.acc_voucher_header o'))).toEqual(expect.arrayContaining(['v-own']));
  });
  it('the key taken between the check and the write (23505) → rolled back to the savepoint, posted again with null party', async () => {
    const postLegs = jest.fn().mockRejectedValueOnce(dup()).mockResolvedValue({ voucherId: 'v-new' });
    const s = setup({ supplier: X, held: 0, postLegs });
    await expect(s.run()).resolves.toBeDefined();
    expect(postLegs).toHaveBeenCalledTimes(2);
    expect(partyOf(postLegs, 0)).toBe(X);
    expect(partyOf(postLegs, 1)).toBeNull();
    expect(s.tx.$executeRaw.mock.calls.map((c) => sqlText(c[0]))).toEqual(expect.arrayContaining(['SAVEPOINT ?', 'ROLLBACK TO SAVEPOINT ?']));
  });
});
