import { HttpException } from '@nestjs/common';
import { setErrorWording } from 'src/common/error-wording/error-wording';
import { assertChallanFree, challanDuplicateRefusal, challanFieldsToAsk, holdersText, normalizeDocNo, type GrnChallanHolder } from './purchase-grn-challan';

// PO / GRN batch 2026-12-02, D6 (PN-B09): a challan / invoice no already on another live GRN of the supplier — 409 confirmable
const holder = (n: number, o: Partial<GrnChallanHolder> = {}): GrnChallanHolder => ({
  grnId: `g${n}`, accYear: '2026-2027', refno: `GRN/2026-2027/D14/0064${n}`, docDate: '2026-11-25', status: 'POSTED', number: 'ZT-PO-DC-C', ...o,
});

describe('GRN challan duplicate (D6)', () => {
  afterEach(() => setErrorWording([], null));

  it('numbers compare without case or spaces', () => {
    expect(normalizeDocNo(' zt-po-dc-c ')).toBe('ZT-PO-DC-C');
    expect(normalizeDocNo('DC 12\t3')).toBe('DC123');
    expect(normalizeDocNo(null)).toBe('');
  });

  it('names at most three GRNs with their dates (dd/MM/yyyy)', () => {
    expect(holdersText([holder(7)])).toBe('GRN/2026-2027/D14/00647 (25/11/2026)');
    expect(holdersText([holder(7), holder(8, { docDate: '2026-11-26' })])).toBe('GRN/2026-2027/D14/00647 (25/11/2026) and GRN/2026-2027/D14/00648 (26/11/2026)');
    expect(holdersText([1, 2, 3, 4, 5].map((n) => holder(n)))).toBe(
      'GRN/2026-2027/D14/00641 (25/11/2026), GRN/2026-2027/D14/00642 (25/11/2026), GRN/2026-2027/D14/00643 (25/11/2026) and 2 more');
  });

  it('the refusal is PARTY_GSTIN_IN_USE\'s shape: confirmable, holders[], the catalogue words with the GRN named', () => {
    setErrorWording([{ code: 'PUR_GRN_CHALLAN_DUPLICATE', variant: '', lang: 'en', title: 'Challan no already used', line: 'x', todo: 'Check the challan no. Save anyway only if it is right.' }], 't');
    expect(challanDuplicateRefusal('header.challanNo', 'ZT-PO-DC-C', [holder(7)])).toEqual({
      field: 'header.challanNo', code: 'PUR_GRN_CHALLAN_DUPLICATE',
      message: 'Challan ZT-PO-DC-C of this supplier is already on GRN/2026-2027/D14/00647 (25/11/2026). Send challanDupConfirmed: true to save anyway.',
      user: { title: 'Challan no already used', line: 'This challan no is already on GRN/2026-2027/D14/00647 (25/11/2026).', todo: 'Check the challan no. Save anyway only if it is right.' },
      confirmable: true, holders: [holder(7)],
    });
  });

  it('no catalogue row: no user block (the filter words it later)', () => {
    expect(challanDuplicateRefusal('header.supplierInvNo', 'INV-1', [holder(7)])).not.toHaveProperty('user');
  });

  it('assertChallanFree: 409 with one error per number that clashes; the query excludes this GRN', async () => {
    const queryRaw = jest.fn().mockResolvedValueOnce([{ grn_id: 'g7', acc_year: '2026-2027', refno: 'GRN/2026-2027/D14/00647', doc_date: '2026-11-25', status: 'POSTED', num: 'ZT-PO-DC-C' }]);
    const e = await assertChallanFree({ $queryRaw: queryRaw } as never, { companyId: 'c1', supplierId: 's1', challanNo: 'zt-po-dc-c', excludeGrnId: 'me' })
      .catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(409);
    const body = e.getResponse() as { success: boolean; errors: Record<string, unknown>[] };
    expect(body.success).toBe(false);
    expect(body.errors).toHaveLength(1);
    expect(body.errors[0]).toMatchObject({ field: 'header.challanNo', code: 'PUR_GRN_CHALLAN_DUPLICATE', confirmable: true,
      holders: [{ grnId: 'g7', accYear: '2026-2027', refno: 'GRN/2026-2027/D14/00647', docDate: '2026-11-25', status: 'POSTED', number: 'ZT-PO-DC-C' }] });
    expect(queryRaw).toHaveBeenCalledTimes(1);   // supplierInvNo blank: not asked
    const sql = queryRaw.mock.calls[0][0] as { values: unknown[] };
    expect(sql.values).toEqual(expect.arrayContaining(['c1', 's1', 'ZT-PO-DC-C', 'me']));
  });

  it('assertChallanFree: confirmed, no supplier, blank numbers, or no other GRN → passes', async () => {
    const queryRaw = jest.fn().mockResolvedValue([]);
    const db = { $queryRaw: queryRaw } as never;
    await expect(assertChallanFree(db, { companyId: 'c', supplierId: 's', challanNo: 'A', confirmed: true })).resolves.toBeUndefined();
    await expect(assertChallanFree(db, { companyId: 'c', supplierId: null, challanNo: 'A' })).resolves.toBeUndefined();
    await expect(assertChallanFree(db, { companyId: 'c', supplierId: 's', challanNo: '  ', supplierInvNo: null })).resolves.toBeUndefined();
    expect(queryRaw).not.toHaveBeenCalled();
    await expect(assertChallanFree(db, { companyId: 'c', supplierId: 's', challanNo: 'A', supplierInvNo: 'B' })).resolves.toBeUndefined();
    expect(queryRaw).toHaveBeenCalledTimes(2);
  });

  it('which numbers a save asks about: all on a new GRN and on a post of a draft; else only what changed', () => {
    const all = ['header.challanNo', 'header.supplierInvNo'];
    const stored = { supplierId: 's1', challanNo: 'ZT-1', supplierInvNo: 'INV-1', status: 'DRAFT' };
    expect(challanFieldsToAsk(null, { supplierId: 's1', challanNo: 'ZT-1', post: false })).toEqual(all);
    expect(challanFieldsToAsk(stored, { supplierId: 's1', challanNo: 'ZT-1', supplierInvNo: 'INV-1', post: true })).toEqual(all);
    expect(challanFieldsToAsk(stored, { supplierId: 's1', challanNo: ' zt-1', supplierInvNo: 'INV-1', post: false })).toEqual([]);
    expect(challanFieldsToAsk(stored, { supplierId: 's1', challanNo: 'ZT-2', supplierInvNo: 'INV-1', post: false })).toEqual(['header.challanNo']);
    expect(challanFieldsToAsk(stored, { supplierId: 's2', challanNo: 'ZT-1', supplierInvNo: 'INV-1', post: false })).toEqual(all);
    // an amend (POSTED, post = true): only a changed number
    expect(challanFieldsToAsk({ ...stored, status: 'POSTED' }, { supplierId: 's1', challanNo: 'ZT-1', supplierInvNo: 'INV-9', post: true })).toEqual(['header.supplierInvNo']);
  });
});
