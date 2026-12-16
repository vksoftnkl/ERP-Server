import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PurchaseGrnService, type SaveGrnDto } from './purchase-grn';

// Review NIT 8 (2026-12-02): the GRN side of S1 (D5) and how save() decides which numbers S2 (D6) asks about
const AMAZON = '019a0000-0000-7000-8000-00000000000b';
const HAP = '019a0000-0000-7000-8000-00000000000a';
const unitRow = { iuc_id: 'u', iuc_item_id: 'i', iuc_to_base_factor: new Prisma.Decimal(1), base_iuc_id: 'u', item_default_tax_id: null, item_hsn_code: null, item_name: 'Soap' };
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));
const WRITE_REACHED = new Error('WRITE_REACHED');

/** $queryRaw routed by its SQL; supplier rows of `supCompany`; the duplicate query answers `dupRows`. */
function db(o: { supCompany: string | null; dupRows?: unknown[] }) {
  return jest.fn((a: unknown) => {
    const t = sqlText(a);
    if (t.includes('FROM purchase.suppliers')) return Promise.resolve([{ sup_id: 's1', sup_name: 'GOOGLE INDIA PRIVATE LIMITED', sup_state_code: '29', sup_gst_type: 'REGULAR', sup_gst_no: null, sup_credit_days: 0, sup_company_id: o.supCompany }]);
    if (t.includes('FROM inventory.item_unit_conversion iuc')) return Promise.resolve([unitRow]);
    if (t.includes('FROM purchase.pur_grn g') && t.includes('regexp_replace')) return Promise.resolve(o.dupRows ?? []);
    return Promise.resolve([]);
  });
}
function svc(queryRaw: jest.Mock, tx: Record<string, unknown>) {
  const prisma = { $queryRaw: queryRaw, $transaction: jest.fn((fn: (t: unknown) => unknown) => fn({ $queryRaw: queryRaw, ...tx })) };
  return new PurchaseGrnService(prisma as never, { getUserId: () => 'u1' } as never, {} as never, {} as never, {} as never, { read: jest.fn() } as never, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-04', calendarToday: '2026-12-04' }) } as never);
}
const dto = (h: Partial<SaveGrnDto['header']> = {}): SaveGrnDto => ({
  header: { companyId: AMAZON, branchId: 'b', accYear: '2026-2027', deviceId: 'd', godownId: 'g', docDate: '2026-12-02', supplierId: 's1', ...h },
  lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', challanQty: 1, receivedQty: 1, rate: 500 }],
});
const errOf = async (p: Promise<unknown>) => (await p.catch((x: unknown) => x)) as HttpException;

describe('GRN S1 (D5) — another company\'s supplier', () => {
  it('prepare: /validate lists PUR_SUPPLIER_OTHER_COMPANY in refusals[]; the figures still come', async () => {
    const out = await svc(db({ supCompany: HAP }), {}).validate(dto()) as unknown as { refusals: { code: string; field: string; level: string }[]; totals: unknown };
    expect(out.refusals).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'PUR_SUPPLIER_OTHER_COMPANY', field: 'header.supplierId', level: 'REFUSE' })]));
    expect(out.totals).not.toBeNull();
  });
  it('prepare: a draft save (new GRN) is refused 422 before any write; this company\'s / a shared supplier is not', async () => {
    const create = jest.fn();
    const e = await errOf(svc(db({ supCompany: HAP }), { purGrn: { create } }).save(dto()));
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string; field: string }[] }).errors).toEqual([expect.objectContaining({ code: 'PUR_SUPPLIER_OTHER_COMPANY', field: 'header.supplierId' })]);
    expect(create).not.toHaveBeenCalled();
    for (const supCompany of [AMAZON, null]) {
      const out = await svc(db({ supCompany }), {}).validate(dto()) as unknown as { refusals: { code: string }[] };
      expect(out.refusals.map((r) => r.code)).not.toContain('PUR_SUPPLIER_OTHER_COMPANY');
    }
  });
  it('postInTx: /grns/post of a stored draft of another company\'s supplier → 422 before anything posts (no batch rows read)', async () => {
    // since the zero-rate review (N6) the stored lines are read first, for the value check that must come before any question
    const lines = jest.fn().mockResolvedValue([{ griId: 'l1', griLineNo: 1, griReceivedQty: new Prisma.Decimal(1), griDamagedQty: new Prisma.Decimal(0), griProvisionalRate: new Prisma.Decimal(500) }]);
    const allocs = jest.fn();
    const tx = { purGrn: { findFirst: jest.fn().mockResolvedValue({ grnId: 'g1', grnAccYear: '2026-2027', grnRefno: 'GRN/1', grnStatus: 'DRAFT', grnSupplierId: 's1', grnCompanyId: AMAZON,
                                                                     grnProvisionalValue: new Prisma.Decimal(500), grnOffbillCharges: new Prisma.Decimal(0) }) },
                 purGrnItem: { findMany: lines }, purItemAlloc: { findMany: allocs } };
    const e = await errOf(svc(db({ supCompany: HAP }), tx).post('g1', '2026-2027'));
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_SUPPLIER_OTHER_COMPANY');
    expect(allocs).not.toHaveBeenCalled();
  });
});

describe('GRN save — which challan numbers S2 (D6) asks about, from the stored draft', () => {
  const holder = { grn_id: 'g7', acc_year: '2026-2027', refno: 'GRN/2026-2027/D14/00647', doc_date: '2026-11-25', status: 'POSTED', num: 'ZT-1' };
  const stored = { grnId: 'g1', grnAccYear: '2026-2027', grnRefno: 'GRN/2026-2027/D14/00700', grnStatus: 'DRAFT', grnSupplierId: 's1', grnChallanNo: 'ZT-1', grnSupplierInvNo: null,
                   grnCompanyId: AMAZON, grnBranchId: 'b', grnSlno: BigInt(700), grnReceivedAt: new Date(), grnDeviceId: 'd' };
  /** A re-save of `stored`; the first write throws WRITE_REACHED (= the duplicate check let it through). */
  function resave(h: Partial<SaveGrnDto['header']>) {
    const queryRaw = db({ supCompany: AMAZON, dupRows: [holder] });
    const tx = { $executeRaw: jest.fn().mockResolvedValue(1), purGrn: { findFirst: jest.fn().mockResolvedValue(stored) },
                 purItemAlloc: { deleteMany: jest.fn().mockRejectedValue(WRITE_REACHED) } };
    const dupAsked = () => queryRaw.mock.calls.filter((c) => sqlText(c[0]).includes('regexp_replace')).length;
    return { run: svc(queryRaw, tx).save(dto({ grnId: 'g1', ...h })).catch((x: unknown) => x), dupAsked };
  }
  it('the same number again (any case / spaces), same supplier, a draft: not asked', async () => {
    const r = resave({ challanNo: ' zt-1 ' });
    expect(await r.run).toBe(WRITE_REACHED);
    expect(r.dupAsked()).toBe(0);
  });
  it.each([['a changed number', { challanNo: 'ZT-2' }], ['a changed supplier', { challanNo: 'ZT-1', supplierId: 's2' }], ['a post of the draft', { challanNo: 'ZT-1', post: true }]])(
    '%s: asked → 409 PUR_GRN_CHALLAN_DUPLICATE (confirmable)', async (_n, h) => {
      const r = resave(h as Partial<SaveGrnDto['header']>);
      const e = await r.run as HttpException;
      expect(e).toBeInstanceOf(HttpException);
      expect(e.getStatus()).toBe(409);
      expect((e.getResponse() as { errors: Record<string, unknown>[] }).errors[0]).toMatchObject({ code: 'PUR_GRN_CHALLAN_DUPLICATE', field: 'header.challanNo', confirmable: true });
      expect(r.dupAsked()).toBeGreaterThan(0);
    });
  it('the flag lets a changed number through', async () => {
    const r = resave({ challanNo: 'ZT-2', challanDupConfirmed: true });
    expect(await r.run).toBe(WRITE_REACHED);
    expect(r.dupAsked()).toBe(0);
  });
});
