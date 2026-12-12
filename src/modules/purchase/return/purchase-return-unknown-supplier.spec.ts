import { HttpException } from '@nestjs/common';
import { assertReturnSupplierKnown, PurchaseReturnService } from './purchase-return';

// Pending GRNs plan v3 §4.3 S-F / S-H — nothing goes back to the placeholder supplier ("SUPPLIER NOT KNOWN")
const PH = '01a2aaaa-0000-7000-8000-000000000001';
const X = '01a2aaaa-0000-7000-8000-000000000002';
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));
const settingRows = (hit: boolean) => jest.fn((a: unknown) => Promise.resolve(sqlText(a).includes('FROM public.app_setting_value') && hit ? [{ id: PH }] : []));
const errOf = async (p: Promise<unknown>) => (await p.catch((x: unknown) => x)) as HttpException;

describe('assertReturnSupplierKnown', () => {
  it('against a GRN still under the placeholder: 409 PUR_RETURN_UNKNOWN_SUPPLIER on header.srcDocId, params.grn', async () => {
    const e = await errOf(assertReturnSupplierKnown({ $queryRaw: settingRows(true) } as never, { docType: 'GRN', supplierId: PH, refno: 'GRN/2026-2027/D14/00012' }));
    expect(e.getStatus()).toBe(409);
    expect((e.getResponse() as { errors: unknown[] }).errors[0]).toMatchObject({ code: 'PUR_RETURN_UNKNOWN_SUPPLIER', field: 'header.srcDocId', params: { grn: 'GRN/2026-2027/D14/00012' } });
  });
  it('against a bill of the placeholder (made before the setting named it): 422 PUR_UNKNOWN_SUPPLIER_NOT_HERE', async () => {
    const e = await errOf(assertReturnSupplierKnown({ $queryRaw: settingRows(true) } as never, { docType: 'PURCHASE_BILL', supplierId: PH, refno: 'PUR/1' }));
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_UNKNOWN_SUPPLIER_NOT_HERE');
  });
  it('a real supplier (a placeholder GRN once its bill re-pointed it): allowed', async () => {
    await expect(assertReturnSupplierKnown({ $queryRaw: settingRows(false) } as never, { docType: 'GRN', supplierId: X, refno: 'GRN/1' })).resolves.toBeUndefined();
  });
});

describe('PurchaseReturnService — save / post against a placeholder GRN', () => {
  function svc(queryRaw: jest.Mock, tx: Record<string, unknown>) {
    const prisma = { $queryRaw: queryRaw, purGrn: tx.purGrn, $transaction: jest.fn((fn: (t: unknown) => unknown) => fn({ $queryRaw: queryRaw, ...tx })) };
    return new PurchaseReturnService(prisma as never, { getUserId: () => 'u1' } as never, {} as never, {} as never, {} as never, {} as never, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-12', calendarToday: '2026-12-12' }), businessToday: async () => '2026-12-12', yearHolding: async () => null } as never);
  }
  const grn = { grnId: 'g1', grnAccYear: '2026-2027', grnRefno: 'GRN/2026-2027/D14/00012', grnSupplierId: PH, grnStatus: 'POSTED', grnChallanNo: null, grnBranchId: 'b', grnCompanyId: 'c',
                grnDocDate: new Date('2026-12-01T00:00:00Z'), grnProvisionalValue: 100 };
  const dto = { header: { companyId: 'c', branchId: 'b', accYear: '2026-2027', deviceId: 'd', kind: 'AGAINST_GRN', srcDocId: 'g1', srcAccYear: '2026-2027', docDate: '2026-12-02' },
                lines: [{ lineNo: 1, srcItemId: 'l1', outcome: 'RETURN', qty: 1 }] };

  it('save: 409 before anything is written', async () => {
    const create = jest.fn();
    const e = await errOf(svc(settingRows(true), { purGrn: { findFirst: jest.fn().mockResolvedValue(grn) }, purReturn: { create } }).save(dto as never));
    expect(e.getStatus()).toBe(409);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_RETURN_UNKNOWN_SUPPLIER');
    expect(create).not.toHaveBeenCalled();
  });
  it('post of a draft saved against it: 409 before the stock moves', async () => {
    const q = jest.fn((a: unknown) => {
      const t = sqlText(a);
      if (t.includes('FROM public.app_setting_value')) return Promise.resolve([{ id: PH }]);
      if (t.includes('FROM purchase.pur_grn WHERE grn_id')) return Promise.resolve([{ sup: PH, refno: 'GRN/2026-2027/D14/00012' }]);
      return Promise.resolve([]);
    });
    const items = jest.fn();
    const tx = { purReturn: { findFirst: jest.fn().mockResolvedValue({ prId: 'r1', prRefno: 'PRN/1', prStatus: 'DRAFT', prKind: 'AGAINST_GRN', prSrcDocId: 'g1', prSrcAccYear: '2026-2027',
                                                                        prSupplierId: PH, prOurRef: 'GRN/2026-2027/D14/00012' }) },
                 purReturnItem: { findMany: items } };
    const e = await errOf(svc(q, tx).post('r1', '2026-2027'));
    expect(e.getStatus()).toBe(409);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_RETURN_UNKNOWN_SUPPLIER');
    expect(items).not.toHaveBeenCalled();
  });
});
