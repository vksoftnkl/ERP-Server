import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { blankSupplierIssue, blankSupplierOutcome, grnSupplierRules, resolveBlankSupplier } from './purchase-grn-unknown-supplier';
import { PurchaseGrnService, type SaveGrnDto } from './purchase-grn';

// Pending GRNs plan v3 §4.3 S-C — a GRN under the placeholder supplier ("SUPPLIER NOT KNOWN"), and PH-03 for every GRN
const PH = '01a2aaaa-0000-7000-8000-000000000001';
const SUP = '01a2aaaa-0000-7000-8000-000000000002';
const OTHER = '01a2aaaa-0000-7000-8000-000000000003';
const CO = '01a2aaaa-0000-7000-8000-0000000000c0';
const BR = '01a2aaaa-0000-7000-8000-0000000000b0';
const BR2 = '01a2aaaa-0000-7000-8000-0000000000b2';
const ITEM = '01a2aaaa-0000-7000-8000-0000000000f1';
const ITEM2 = '01a2aaaa-0000-7000-8000-0000000000f2';
const POI = '01a2aaaa-0000-7000-8000-0000000000e1';
const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));

/** $queryRaw routed by its SQL: the setting, the tracked-items read, the PO lines. */
function db(o: { placeholder?: string | null; tracked?: string[]; po?: { supplier: string; branch: string } | null; anyCompanyPh?: string[] }) {
  return jest.fn((a: unknown) => {
    const t = sqlText(a);
    if (t.includes('fn_app_settings_effective')) return Promise.resolve(o.placeholder ? [{ value: o.placeholder }] : []);
    if (t.includes('FROM public.app_setting_value')) return Promise.resolve((o.anyCompanyPh ?? []).map((id) => ({ id })));
    if (t.includes('stp_track_supplier')) return Promise.resolve((o.tracked ?? []).map((item_id) => ({ item_id })));
    if (t.includes('FROM purchase.pur_order_item poi')) {
      return Promise.resolve(o.po ? [{ poi_id: POI, po_refno: 'PO/2026-2027/D14/00009', po_supplier_id: o.po.supplier, po_company_id: CO, po_branch_id: o.po.branch }] : []);
    }
    return Promise.resolve([]);
  });
}
const lines = (poItemId: string | null = null) => [
  { index: 0, lineNo: 1, itemId: ITEM, poItemId },
  { index: 1, lineNo: 2, itemId: ITEM2, poItemId: null },
];

describe('grnSupplierRules — under the placeholder (PH-02)', () => {
  it('a PO line → PUR_GRN_MISMATCH on lines.{i}.poItemId; a supplier-wise item → PUR_UNKNOWN_SUPPLIER_TRACKED with params.line', async () => {
    const r = await grnSupplierRules({ $queryRaw: db({ placeholder: PH, tracked: [ITEM2] }) } as never,
      { companyId: CO, branchId: BR, docDate: '2026-12-02', supplierId: PH.toUpperCase(), lines: lines(POI) });
    expect(r.underPlaceholder).toBe(true);
    expect(r.problems).toEqual([
      expect.objectContaining({ field: 'lines.0.poItemId', code: 'PUR_GRN_MISMATCH', rule: 'PLACEHOLDER_PO' }),
      expect.objectContaining({ field: 'lines.1.itemId', code: 'PUR_UNKNOWN_SUPPLIER_TRACKED', params: { line: 2 } }),
    ]);
  });
  it('plain items, no PO lines: nothing refused (the caller skips the duplicate challan check)', async () => {
    const r = await grnSupplierRules({ $queryRaw: db({ placeholder: PH }) } as never,
      { companyId: CO, branchId: BR, docDate: '2026-12-02', supplierId: PH, lines: lines() });
    expect(r).toEqual({ placeholderId: PH, underPlaceholder: true, problems: [] });
  });
  it('no placeholder set: every rule is off (a real supplier with its own PO passes)', async () => {
    const r = await grnSupplierRules({ $queryRaw: db({ placeholder: null, po: { supplier: SUP, branch: BR } }) } as never,
      { companyId: CO, branchId: BR, docDate: '2026-12-02', supplierId: SUP, lines: lines(POI) });
    expect(r).toEqual({ placeholderId: null, underPlaceholder: false, problems: [] });
  });
  it('a draft with no supplier yet: judged at its post', async () => {
    const q = db({ placeholder: PH });
    const r = await grnSupplierRules({ $queryRaw: q } as never, { companyId: CO, branchId: BR, docDate: '2026-12-02', supplierId: null, lines: lines(POI) });
    expect(r.problems).toEqual([]);
  });
});

describe('grnSupplierRules — another company\'s placeholder (review S2)', () => {
  it('named by another company\'s setting, not this one\'s → PUR_UNKNOWN_SUPPLIER_NOT_HERE on header.supplierId', async () => {
    const r = await grnSupplierRules({ $queryRaw: db({ placeholder: null, anyCompanyPh: [OTHER] }) } as never,
      { companyId: CO, branchId: BR, docDate: '2026-12-02', supplierId: OTHER, lines: lines() });
    expect(r.underPlaceholder).toBe(false);
    expect(r.problems).toEqual([expect.objectContaining({ field: 'header.supplierId', code: 'PUR_UNKNOWN_SUPPLIER_NOT_HERE' })]);
  });
});

describe('grnSupplierRules — PH-03 every GRN: its PO lines are its supplier\'s, of its branch', () => {
  it.each([
    ['another supplier\'s PO', { supplier: OTHER, branch: BR }, 'another supplier\'s PO'],
    ['another branch\'s PO', { supplier: SUP, branch: BR2 }, 'another branch\'s PO'],
  ])('%s → PUR_GRN_MISMATCH', async (_n, po, words) => {
    const r = await grnSupplierRules({ $queryRaw: db({ placeholder: PH, po }) } as never,
      { companyId: CO, branchId: BR, docDate: '2026-12-02', supplierId: SUP, lines: lines(POI) });
    expect(r.problems).toEqual([expect.objectContaining({ field: 'lines.0.poItemId', code: 'PUR_GRN_MISMATCH', message: expect.stringContaining(words) })]);
  });
  it('a caller that has the placeholder already does not read it again', async () => {
    const q = db({ po: { supplier: SUP, branch: BR } });
    await grnSupplierRules({ $queryRaw: q } as never, { companyId: CO, branchId: BR, docDate: '2026-12-02', supplierId: SUP, lines: lines(POI), placeholderId: null });
    expect(q.mock.calls.filter((c) => sqlText(c[0]).includes('fn_app_settings_effective'))).toHaveLength(0);
  });
});

describe('PurchaseGrnService — the placeholder in save / validate / post', () => {
  const unitRow = { iuc_id: 'u', iuc_item_id: ITEM, iuc_to_base_factor: new Prisma.Decimal(1), base_iuc_id: 'u', item_default_tax_id: null, item_hsn_code: null, item_name: 'Soap' };
  const WRITE_REACHED = new Error('WRITE_REACHED');
  function serviceDb(o: { placeholder: string | null; tracked?: string[]; dupRows?: unknown[]; required?: boolean }) {
    return jest.fn((a: unknown) => {
      const t = sqlText(a);
      // purchase.grn_supplier_required: these placeholder flows run with the switch OFF unless a test says otherwise
      if (t.includes("LIKE 'purchase.%'")) return Promise.resolve([{ key: 'purchase.grn_supplier_required', value: String(o.required ?? false) }]);
      if (t.includes('fn_app_settings_effective')) return Promise.resolve(o.placeholder ? [{ value: o.placeholder }] : []);
      if (t.includes('stp_track_supplier')) return Promise.resolve((o.tracked ?? []).map((item_id) => ({ item_id })));
      if (t.includes('FROM purchase.suppliers')) return Promise.resolve([{ sup_id: PH, sup_name: 'ZT SUPPLIER NOT KNOWN', sup_state_code: '33', sup_gst_type: 'UNREGISTERED', sup_gst_no: null, sup_credit_days: 0, sup_company_id: null }]);
      if (t.includes('FROM inventory.item_unit_conversion iuc')) return Promise.resolve([unitRow]);
      if (t.includes('FROM purchase.pur_grn g') && t.includes('regexp_replace')) return Promise.resolve(o.dupRows ?? []);
      if (t.includes('COALESCE(MAX(')) return Promise.resolve([{ n: BigInt(1) }]);
      return Promise.resolve([]);
    });
  }
  function svc(queryRaw: jest.Mock, tx: Record<string, unknown>) {
    const prisma = { $queryRaw: queryRaw, $transaction: jest.fn((fn: (t: unknown) => unknown) => fn({ $queryRaw: queryRaw, ...tx })) };
    return new PurchaseGrnService(prisma as never, { getUserId: () => 'u1' } as never, {} as never, {} as never, {} as never, { read: jest.fn() } as never, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-04', calendarToday: '2026-12-04' }) } as never);
  }
  const dto = (h: Partial<SaveGrnDto['header']> = {}, poItemId?: string): SaveGrnDto => ({
    header: { companyId: CO, branchId: BR, accYear: '2026-2027', deviceId: 'd', godownId: 'g', docDate: '2026-12-02', supplierId: PH, challanNo: 'ZT-CH-1', ...h },
    lines: [{ lineNo: 1, itemId: ITEM, uomId: 'u', challanQty: 1, receivedQty: 1, rate: 500, ...(poItemId ? { poItemId } : {}) }],
  });

  it('switch ON (default): SUPPLIER NOT KNOWN picked by hand → 422 PUR_GRN_REAL_SUPPLIER_REQUIRED on a draft save, before any write', async () => {
    const create = jest.fn();
    const e = await svc(serviceDb({ placeholder: PH, required: true }), { purGrn: { create } }).save(dto()).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string; field: string }[] }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'PUR_GRN_REAL_SUPPLIER_REQUIRED', field: 'header.supplierId' })]));
    expect(create).not.toHaveBeenCalled();
  });

  it('switch OFF: save + post with NO supplier → 409 ASK; with header.unknownSupplierConfirmed the GRN is written under the placeholder', async () => {
    const e = await svc(serviceDb({ placeholder: PH }), {}).save(dto({ supplierId: undefined, post: true })).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(409);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_GRN_UNKNOWN_SUPPLIER_ASK');
    const create = jest.fn().mockRejectedValue(WRITE_REACHED);
    const tx = { $executeRaw: jest.fn().mockResolvedValue(1), deviceMaster: { findFirst: jest.fn().mockResolvedValue({ devCode: 'D14', devIsActive: true, devIsBlocked: false }) }, purGrn: { create } };
    const d = dto({ supplierId: undefined, post: true, unknownSupplierConfirmed: true });
    expect(await svc(serviceDb({ placeholder: PH }), tx).save(d).catch((x: unknown) => x)).toBe(WRITE_REACHED);
    expect(create.mock.calls[0][0].data.grnSupplierId).toBe(PH);
  });

  it('validate lists PUR_UNKNOWN_SUPPLIER_TRACKED in refusals[]', async () => {
    const out = await svc(serviceDb({ placeholder: PH, tracked: [ITEM] }), {}).validate(dto()) as unknown as { refusals: { code: string; field: string }[] };
    expect(out.refusals).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'PUR_UNKNOWN_SUPPLIER_TRACKED', field: 'lines.0.itemId' })]));
  });

  it('save under the placeholder with a PO line: 422 PUR_GRN_MISMATCH before any write', async () => {
    const create = jest.fn();
    const e = await svc(serviceDb({ placeholder: PH }), { purGrn: { create } }).save(dto({}, POI)).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string; field: string }[] }).errors).toEqual(
      expect.arrayContaining([expect.objectContaining({ code: 'PUR_GRN_MISMATCH', field: 'lines.0.poItemId' })]));
    expect(create).not.toHaveBeenCalled();
  });

  it('save under the placeholder: the duplicate challan (D6) is not asked — two GRNs may carry one challan no', async () => {
    const q = serviceDb({ placeholder: PH, dupRows: [{ grn_id: 'g7', acc_year: '2026-2027', refno: 'GRN/1', doc_date: '2026-12-01', status: 'POSTED', num: 'ZT-CH-1' }] });
    const tx = { $executeRaw: jest.fn().mockResolvedValue(1), deviceMaster: { findFirst: jest.fn().mockResolvedValue({ devCode: 'D14', devIsActive: true, devIsBlocked: false }) },
                 purGrn: { create: jest.fn().mockRejectedValue(WRITE_REACHED) } };
    expect(await svc(q, tx).save(dto()).catch((x: unknown) => x)).toBe(WRITE_REACHED);
    expect(q.mock.calls.filter((c) => sqlText(c[0]).includes('regexp_replace'))).toHaveLength(0);
  });

  it('the same GRN for a real supplier IS asked (409 PUR_GRN_CHALLAN_DUPLICATE)', async () => {
    const q = serviceDb({ placeholder: PH, dupRows: [{ grn_id: 'g7', acc_year: '2026-2027', refno: 'GRN/1', doc_date: '2026-12-01', status: 'POSTED', num: 'ZT-CH-1' }] });
    const e = await svc(q, { $executeRaw: jest.fn() }).save(dto({ supplierId: SUP })).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(409);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_GRN_CHALLAN_DUPLICATE');
  });

  it('/grns/post of a stored placeholder draft with a PO line: 422 before the stock post, and no duplicate check', async () => {
    const q = serviceDb({ placeholder: PH, dupRows: [{ grn_id: 'g7', acc_year: '2026-2027', refno: 'GRN/1', doc_date: '2026-12-01', status: 'POSTED', num: 'ZT-CH-1' }] });
    const allocs = jest.fn().mockResolvedValue([]);
    const tx = {
      purGrn: { findFirst: jest.fn().mockResolvedValue({ grnId: 'g1', grnAccYear: '2026-2027', grnRefno: 'GRN/2', grnStatus: 'DRAFT', grnSupplierId: PH, grnCompanyId: CO, grnBranchId: BR,
                                                         grnDocDate: new Date('2026-12-02T00:00:00Z'), grnChallanNo: 'ZT-CH-1', grnSupplierInvNo: null,
                                                         grnProvisionalValue: new Prisma.Decimal(100), grnOffbillCharges: new Prisma.Decimal(0) }) },
      purGrnItem: { findMany: jest.fn().mockResolvedValue([{ griId: 'l1', griLineNo: 1, griItemId: ITEM, griSrcDocType: 'PURCHASE_ORDER', griSrcItemId: POI,
                                                           griReceivedQty: new Prisma.Decimal(1), griDamagedQty: new Prisma.Decimal(0), griProvisionalRate: new Prisma.Decimal(100) }]) },
      purItemAlloc: { findMany: allocs },
    };
    const e = await svc(q, tx).post('g1', '2026-2027', { override: false, reason: null }, false).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_GRN_MISMATCH');
    expect(q.mock.calls.filter((c) => sqlText(c[0]).includes('regexp_replace'))).toHaveLength(0);
  });
});

describe('purchase.grn_supplier_required — a GRN with no supplier, and SUPPLIER NOT KNOWN picked by hand', () => {
  /** $queryRaw: the purchase.* settings (switch), the placeholder setting, its name. */
  const sdb = (o: { required?: boolean | null; placeholder?: string | null }) => jest.fn((a: unknown) => {
    const t = sqlText(a);
    if (t.includes("LIKE 'purchase.%'")) return Promise.resolve(o.required == null ? [] : [{ key: 'purchase.grn_supplier_required', value: String(o.required) }]);
    if (t.includes('fn_app_settings_effective')) return Promise.resolve(o.placeholder ? [{ value: o.placeholder }] : []);
    if (t.includes('FROM purchase.suppliers WHERE sup_id')) return Promise.resolve([{ sup_name: 'ZT SUPPLIER NOT KNOWN' }]);
    return Promise.resolve([]);
  });
  const err = async (p: Promise<unknown>) => (await p.catch((x: unknown) => x)) as HttpException;

  it('no value yet (the default) or ON → REQUIRED: 422 PUR_SUPPLIER_REQUIRED on a post', async () => {
    for (const required of [null, true]) {
      expect(await blankSupplierOutcome({ $queryRaw: sdb({ required, placeholder: PH }) } as never, CO, BR)).toEqual({ kind: 'REQUIRED' });
      const e = await err(resolveBlankSupplier({ $queryRaw: sdb({ required, placeholder: PH }) } as never, { companyId: CO, branchId: BR, confirmed: true }));
      expect(e.getStatus()).toBe(422);
      expect((e.getResponse() as { errors: { code: string; field: string }[] }).errors[0]).toMatchObject({ code: 'PUR_SUPPLIER_REQUIRED', field: 'header.supplierId' });
    }
  });
  it('OFF + a placeholder: 409 PUR_GRN_UNKNOWN_SUPPLIER_ASK (confirmable, params.name); with the ack → the placeholder\'s id', async () => {
    const e = await err(resolveBlankSupplier({ $queryRaw: sdb({ required: false, placeholder: PH }) } as never, { companyId: CO, branchId: BR, confirmed: false }));
    expect(e.getStatus()).toBe(409);
    expect((e.getResponse() as { errors: unknown[] }).errors[0]).toMatchObject({ code: 'PUR_GRN_UNKNOWN_SUPPLIER_ASK', field: 'header.supplierId', confirmable: true, params: { name: 'ZT SUPPLIER NOT KNOWN' } });
    expect(await resolveBlankSupplier({ $queryRaw: sdb({ required: false, placeholder: PH }) } as never, { companyId: CO, branchId: BR, confirmed: true })).toBe(PH);
    expect(blankSupplierIssue({ kind: 'ASK', placeholder: { id: PH, name: 'ZT SUPPLIER NOT KNOWN' } })).toMatchObject({ code: 'PUR_GRN_UNKNOWN_SUPPLIER_ASK', level: 'WARN' });
  });
  it('OFF + no placeholder set: 422 PUR_UNKNOWN_SUPPLIER_NOT_SET (the ack does not help)', async () => {
    const e = await err(resolveBlankSupplier({ $queryRaw: sdb({ required: false, placeholder: null }) } as never, { companyId: CO, branchId: BR, confirmed: true }));
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_UNKNOWN_SUPPLIER_NOT_SET');
    expect(blankSupplierIssue({ kind: 'NOT_SET' })).toMatchObject({ code: 'PUR_UNKNOWN_SUPPLIER_NOT_SET', level: 'REFUSE' });
  });
});
