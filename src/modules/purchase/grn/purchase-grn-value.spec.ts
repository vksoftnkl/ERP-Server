import { HttpException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { grnNoValueIssue, grnRateIssues, grnSentValueIssues, grnValueIssues } from './purchase-grn-value';
import { PurchaseGrnService, type SaveGrnDto } from './purchase-grn';

// owner 2026-12-02 "refuse zero rate" — a GRN line with something charged needs a rate; a GRN with nothing to post is refused
const D = (v: number | string) => new Prisma.Decimal(v);
const line = (o: Partial<{ index: number; lineNo: number; received: number; damaged: number; rate: number }> = {}) =>
  ({ index: 0, lineNo: 1, received: 1, damaged: 0, rate: 0, ...o });

describe('grnRateIssues', () => {
  it('received or damaged > 0 with rate 0 → PUR_GRN_RATE_REQUIRED on lines.{i}.rate, params.line, REFUSE', () => {
    expect(grnRateIssues([line({ index: 2, lineNo: 3 })])).toEqual([expect.objectContaining({
      code: 'PUR_GRN_RATE_REQUIRED', level: 'REFUSE', field: 'lines.2.rate', lineNo: 3, params: { line: 3 }, needsRight: null })]);
    expect(grnRateIssues([line({ received: 0, damaged: 2 })])).toHaveLength(1);         // damaged is charged too
    expect(grnRateIssues([line({ rate: -1 })])).toHaveLength(1);
  });
  it('review N4: the line VALUE decides — qty 1 at 0.004 is 0.00 → refused; 2 at 0.004 = 0.01 passes', () => {
    expect(grnRateIssues([line({ rate: 0.004 })]).map((x) => x.code)).toEqual(['PUR_GRN_RATE_REQUIRED']);
    expect(grnRateIssues([line({ received: 2, rate: 0.004 })])).toEqual([]);
    expect(grnRateIssues([line({ received: 0, damaged: 0 })])).toEqual([]);             // only free qty: no value, no rate needed
    expect(grnRateIssues([line({ rate: 0.01 })])).toEqual([]);
  });
  it('review N5: one plain message — nothing about a PO rate it has not read', () => {
    expect(grnRateIssues([line({ lineNo: 2 })])[0].message).toBe('Line 2 has no rate. Type the rate (the bill can change it later).');
  });
});

describe('grnNoValueIssue / grnValueIssues', () => {
  it('nothing to post (0.00 value, no own charges) → PUR_GRN_NO_VALUE on lines; own charges alone are a value', () => {
    expect(grnNoValueIssue(D(0), D(0))).toMatchObject({ code: 'PUR_GRN_NO_VALUE', field: 'lines', level: 'REFUSE' });
    expect(grnNoValueIssue(D('0.004'), null)).toMatchObject({ code: 'PUR_GRN_NO_VALUE' });   // rounds to 0.00: no voucher leg
    expect(grnNoValueIssue(D(0), D(-50))).toBeNull();
    expect(grnNoValueIssue(D('0.01'), D(0))).toBeNull();
  });
  it('a missing rate is the reason: no second PUR_GRN_NO_VALUE beside it', () => {
    expect(grnValueIssues([line()], D(0), D(0)).map((x) => x.code)).toEqual(['PUR_GRN_RATE_REQUIRED']);
    expect(grnValueIssues([line({ received: 0 })], D(0), D(0)).map((x) => x.code)).toEqual(['PUR_GRN_NO_VALUE']);
    expect(grnValueIssues([line({ rate: 5 })], D(5), D(0))).toEqual([]);
  });
});

describe('grnSentValueIssues (review N6: before a post asks anything)', () => {
  const sent = (lines: { lineNo: number; receivedQty: number; damagedQty?: number; rate: number; excessAction?: string }[], h: { receivedBy?: string[] } = {}, charges?: unknown[]) =>
    grnSentValueIssues({ header: h, lines, charges });
  it('a charged line worth 0.00 → PUR_GRN_RATE_REQUIRED; a KEEP_FREE line is left to prepare', () => {
    expect(sent([{ lineNo: 1, receivedQty: 1, rate: 0 }]).map((x) => x.code)).toEqual(['PUR_GRN_RATE_REQUIRED']);
    expect(sent([{ lineNo: 1, receivedQty: 1, rate: 0, excessAction: 'KEEP_FREE' }])).toEqual([]);
  });
  it('nothing charged and no charge / coolie can come → PUR_GRN_NO_VALUE; with receivedBy or charges → left to prepare', () => {
    expect(sent([{ lineNo: 1, receivedQty: 0, rate: 0 }]).map((x) => x.code)).toEqual(['PUR_GRN_NO_VALUE']);
    expect(sent([{ lineNo: 1, receivedQty: 0, rate: 0 }], { receivedBy: ['e1'] })).toEqual([]);
    expect(sent([{ lineNo: 1, receivedQty: 0, rate: 0 }], {}, [{ chgId: 'c' }])).toEqual([]);
  });
});

describe('PurchaseGrnService — the rules on validate / save / post', () => {
  const sqlText = (a: unknown) => ((a as { sql?: string }).sql ?? (a as string[]).join('?'));
  const unit = { iuc_id: 'u', iuc_item_id: 'i', iuc_to_base_factor: D(1), base_iuc_id: 'u', item_default_tax_id: null, item_hsn_code: null, item_name: 'Soap' };
  const WRITE = new Error('WRITE_REACHED');
  const q = jest.fn((a: unknown) => {
    const t = sqlText(a);
    if (t.includes('FROM purchase.suppliers')) return Promise.resolve([{ sup_id: 's1', sup_name: 'ZT-PUR Supplier', sup_state_code: '33', sup_gst_type: 'REGULAR', sup_gst_no: null, sup_credit_days: 0, sup_company_id: null }]);
    if (t.includes('FROM inventory.item_unit_conversion iuc')) return Promise.resolve([unit]);
    if (t.includes('COALESCE(MAX(')) return Promise.resolve([{ n: BigInt(1) }]);
    return Promise.resolve([]);
  });
  function svc(tx: Record<string, unknown> = {}) {
    const prisma = { $queryRaw: q, $transaction: jest.fn((fn: (t: unknown) => unknown) => fn({ $queryRaw: q, $executeRaw: jest.fn().mockResolvedValue(1), ...tx })) };
    return new PurchaseGrnService(prisma as never, { getUserId: () => 'u1' } as never, {} as never, {} as never, {} as never, { read: jest.fn() } as never, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-04', calendarToday: '2026-12-04' }) } as never);
  }
  const dto = (h: Partial<SaveGrnDto['header']> = {}, rate = 0): SaveGrnDto => ({
    header: { companyId: 'c', branchId: 'b', accYear: '2026-2027', deviceId: 'd', godownId: 'g', docDate: '2026-12-02', supplierId: 's1', ...h },
    lines: [{ lineNo: 1, itemId: 'i', uomId: 'u', receivedQty: 2, rate }],
  });

  it('validate lists PUR_GRN_RATE_REQUIRED in refusals[] (field, params)', async () => {
    const out = await svc().validate(dto()) as unknown as { refusals: { code: string; field: string; params?: unknown }[] };
    expect(out.refusals).toEqual(expect.arrayContaining([expect.objectContaining({ code: 'PUR_GRN_RATE_REQUIRED', field: 'lines.0.rate', params: { line: 1 } })]));
  });
  it('save + post with rate 0 → 422 PUR_GRN_RATE_REQUIRED, lines.0.rate, params.line — nothing written', async () => {
    const create = jest.fn();
    const e = await svc({ purGrn: { create } }).save(dto({ post: true })).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: unknown[] }).errors[0]).toEqual(expect.objectContaining({ code: 'PUR_GRN_RATE_REQUIRED', field: 'lines.0.rate', params: { line: 1 } }));
    expect(create).not.toHaveBeenCalled();
  });
  it('a DRAFT with rate 0 still saves (reaches the write)', async () => {
    const tx = { deviceMaster: { findFirst: jest.fn().mockResolvedValue({ devCode: 'D14', devIsActive: true, devIsBlocked: false }) }, purGrn: { create: jest.fn().mockRejectedValue(WRITE) } };
    expect(await svc(tx).save(dto()).catch((x: unknown) => x)).toBe(WRITE);
  });
  it('/grns/post of a stored draft with rate 0 → 422 before any stock moves; a stored draft with only free qty → PUR_GRN_NO_VALUE', async () => {
    const g = { grnId: 'g1', grnAccYear: '2026-2027', grnRefno: 'GRN/1', grnStatus: 'DRAFT', grnSupplierId: 's1', grnCompanyId: 'c', grnBranchId: 'b',
                grnDocDate: new Date('2026-12-02T00:00:00Z'), grnChallanNo: null, grnSupplierInvNo: null, grnProvisionalValue: D(0), grnOffbillCharges: D(0) };
    const stored = (rec: number) => ({ griId: 'l1', griLineNo: 1, griItemId: 'i', griSrcDocType: 'PURCHASE_ORDER', griSrcItemId: null,
                                       griReceivedQty: D(rec), griDamagedQty: D(0), griFreeQty: D(rec ? 0 : 3), griProvisionalRate: D(0) });
    const allocs = jest.fn().mockResolvedValue([]);
    for (const [rec, code, field] of [[2, 'PUR_GRN_RATE_REQUIRED', 'lines.0.rate'], [0, 'PUR_GRN_NO_VALUE', 'lines']] as const) {
      const tx = { purGrn: { findFirst: jest.fn().mockResolvedValue(g) }, purGrnItem: { findMany: jest.fn().mockResolvedValue([stored(rec)]) }, purItemAlloc: { findMany: allocs } };
      const e = await svc(tx).post('g1', '2026-2027').catch((x: unknown) => x) as HttpException;
      expect(e.getStatus()).toBe(422);
      expect((e.getResponse() as { errors: { code: string; field: string; message: string }[] }).errors[0]).toMatchObject({ code, field });
    }
  });
  it('review N6: /grns/post of a zero-rate draft whose challan no is a duplicate → the 422 first, the duplicate question never asked', async () => {
    const dupQ = jest.fn((a: unknown) => {
      const t = sqlText(a);
      if (t.includes('regexp_replace')) return Promise.resolve([{ grn_id: 'g9', acc_year: '2026-2027', refno: 'GRN/9', doc_date: '2026-12-01', status: 'POSTED', num: 'ZT-1' }]);
      return q(a);
    });
    const g = { grnId: 'g1', grnAccYear: '2026-2027', grnRefno: 'GRN/1', grnStatus: 'DRAFT', grnSupplierId: 's1', grnCompanyId: 'c', grnBranchId: 'b',
                grnDocDate: new Date('2026-12-02T00:00:00Z'), grnChallanNo: 'ZT-1', grnSupplierInvNo: null, grnProvisionalValue: D(0), grnOffbillCharges: D(0) };
    const tx = { $queryRaw: dupQ, purGrn: { findFirst: jest.fn().mockResolvedValue(g) },
                 purGrnItem: { findMany: jest.fn().mockResolvedValue([{ griId: 'l1', griLineNo: 1, griItemId: 'i', griSrcDocType: null, griSrcItemId: null,
                                                                       griReceivedQty: D(1), griDamagedQty: D(0), griFreeQty: D(0), griProvisionalRate: D(0) }]) },
                 purItemAlloc: { findMany: jest.fn().mockResolvedValue([]) } };
    const prisma = { $queryRaw: dupQ, $transaction: jest.fn((fn: (t: unknown) => unknown) => fn(tx)) };
    const s = new PurchaseGrnService(prisma as never, { getUserId: () => 'u1' } as never, {} as never, {} as never, {} as never, { read: jest.fn() } as never, { checkDocDate: async () => [], checkPartyDate: () => [], partyDateDays: async () => ({ today: '2026-12-04', calendarToday: '2026-12-04' }) } as never);
    const e = await s.post('g1', '2026-2027').catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_GRN_RATE_REQUIRED');
    expect(dupQ.mock.calls.some((c) => sqlText(c[0]).includes('regexp_replace'))).toBe(false);
  });
  it('review N6: save + post with NO supplier and a zero rate → the 422, not the SUPPLIER NOT KNOWN question', async () => {
    q.mockClear();
    const e = await svc().save(dto({ supplierId: undefined, post: true })).catch((x: unknown) => x) as HttpException;
    expect(e.getStatus()).toBe(422);
    expect((e.getResponse() as { errors: { code: string }[] }).errors[0].code).toBe('PUR_GRN_RATE_REQUIRED');
    expect(q.mock.calls.some((c) => sqlText(c[0]).includes("LIKE 'purchase.%'"))).toBe(false);   // the switch / placeholder were never read
  });
});
