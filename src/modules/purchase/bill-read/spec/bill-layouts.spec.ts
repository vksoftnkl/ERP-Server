import { HttpException } from '@nestjs/common';
import { PBL, PurchaseBillLayoutController, PurchaseBillLayoutService, SaveBillLayoutDto } from '../bill-layouts';
import { billLayoutId } from '../bill-read.learn';

// Supplier Bill Layouts (menu 318) — purchase/bill-layouts get / save / active (the list is grid 249)
const assertMenuRight = jest.fn();
jest.mock('src/common/posting/rights', () => ({ assertMenuRight: (...a: unknown[]) => assertMenuRight(...a) }));
const assertNotUnknownSupplier = jest.fn();
jest.mock('../../common/purchase-unknown-supplier', () => ({ assertNotUnknownSupplier: (...a: unknown[]) => assertNotUnknownSupplier(...a) }));

const CO = '01a2aaaa-0000-7000-8000-0000000000c0', OTHER = '01a2aaaa-0000-7000-8000-0000000000c9', SUP = '01a2aaaa-0000-7000-8000-00000000005a', USER = 'user-1';
const layout = { kind: 'PDF' as const, table: { x0: 0.05, y0: 0.1, x1: 0.95, y1: 0.4 }, headWords: ['Item'], columns: [{ meaning: 'name' as const, x0: 0.1, x1: 0.4 }], spots: {} };
const dto = (over: Partial<SaveBillLayoutDto> = {}): SaveBillLayoutDto => ({ companyId: CO, supplierId: SUP, kind: 'PDF', layout, ...over } as SaveBillLayoutDto);
const ID = billLayoutId(CO, SUP, 'PDF');
const stored = { pblId: ID, companyId: CO, supplierId: SUP, supplierName: 'Demo Agencies', kind: 'PDF', version: 2, layout, isActive: true, billsRead: 0 };

function build(o: { work?: string | null; supplierCompany?: string | null; noSupplier?: boolean; exists?: boolean; row?: object | null; updated?: number; refuse?: Error } = {}) {
  const writes: { sql: string; values: unknown[] }[] = [];
  const reads: { sql: string; values: unknown[] }[] = [];
  const $queryRaw = jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('?'); reads.push({ sql, values });
    if (sql.includes('FROM purchase.suppliers WHERE sup_id')) return o.noSupplier ? [] : [{ sup_id: SUP, sup_name: 'Demo Agencies', sup_company_id: o.supplierCompany ?? null }];
    if (sql.includes('count(*) AS n FROM purchase.pur_bill_layout')) return [{ n: BigInt(o.exists ? 1 : 0) }];
    if (sql.includes('FROM purchase.pur_bill_layout l JOIN purchase.suppliers')) return o.row === null ? [] : [o.row ?? stored];
    throw new Error(`unexpected read ${sql.slice(0, 80)}`);
  });
  const $executeRaw = jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => { if (o.refuse) throw o.refuse; writes.push({ sql: strings.join('?'), values }); return o.updated ?? 1; });
  const prisma = { $queryRaw, $executeRaw };
  const ctx = { getUserId: () => USER, getCompanyId: () => (o.work === undefined ? CO.toUpperCase() : o.work) };
  const service = new PurchaseBillLayoutService(prisma as never, ctx as never);
  return { service, controller: new PurchaseBillLayoutController(service, prisma as never, ctx as never), writes, reads, prisma };
}
const refusalOf = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { const h = e as HttpException; return { status: h.getStatus(), ...(h.getResponse() as { errors: { code: string; field: string }[] }).errors[0] }; } };
beforeEach(() => { assertMenuRight.mockReset(); assertNotUnknownSupplier.mockReset(); });

describe('save', () => {
  it('one statement: made at version 1, or saved again at version + 1, under the id of company + supplier + kind', async () => {
    const t = build();
    expect(await t.service.save(dto())).toEqual(stored);
    expect(t.writes).toHaveLength(1);
    const w = t.writes[0];
    expect(w.sql).toMatch(/INSERT INTO purchase\.pur_bill_layout/);
    expect(w.sql).toMatch(/VALUES \(\?::uuid, \?::uuid, \?::uuid, \?, 1, \?::jsonb, \?, \?\)/);
    expect(w.sql).toMatch(/ON CONFLICT \(pbl_id\) DO UPDATE SET\s+pbl_version = LEAST\(pur_bill_layout\.pbl_version \+ 1, 32767\)/);
    expect(w.sql).toContain('pbl_is_deleted = false, pbl_modified_on = now(), pbl_modified_by = ?');
    expect(w.values.slice(0, 7)).toEqual([ID, CO, SUP, 'PDF', JSON.stringify(layout), true, USER]);     // created_by filled; a new layout is on
    expect(w.values.slice(7)).toEqual([null, null, USER]);                                                // isActive not sent: one that exists stays as it is
  });
  it('the charges taught ride in the layout JSON, as sent (owner 26-12: no column of their own)', async () => {
    const t = build();
    const charges = [{ name: 'PACKING & FORWARDING CHARGES (GST)', chargeId: '385cc2f6-7517-47d1-8008-03e06315882b' }, { name: 'LABOUR', chargeId: null },
      { name: 'Freight Charges', chargeId: null, spot: { x: 0.5, y: 0.6, w: 0.4, h: 0.02 } },                     // a box drawn round a charge (28-12)
      { name: 'PACKING & FORWARDING', chargeId: null, item: true }];                                               // a row taught as an item (28-12)
    await t.service.save(dto({ layout: { ...layout, charges } }));
    expect(JSON.parse(t.writes[0].values[4] as string).charges).toEqual(charges);
  });
  describe('kind XLSX (a supplier\'s Excel file)', () => {
    const sheet = { kind: 'XLSX' as const, sheet: 'Bill', columns: [{ heading: 'Item Name', col: 'B', meaning: 'name' as const }, { heading: 'Qty.', col: 'D', meaning: 'qty' as const }], header: { billNo: { label: 'Bill No', cell: 'C3' }, total: null } };
    it('is kept under its own id, headings and labels as the reader compares them', async () => {
      const t = build();
      await t.service.save(dto({ kind: 'XLSX', layout: sheet as never }));
      expect(t.writes[0].values.slice(0, 4)).toEqual([billLayoutId(CO, SUP, 'XLSX'), CO, SUP, 'XLSX']);
      expect(JSON.parse(t.writes[0].values[4] as string)).toEqual({ kind: 'XLSX', sheet: 'Bill', columns: [{ heading: 'itemname', col: 'B', meaning: 'name' }, { heading: 'qty', col: 'D', meaning: 'qty' }], header: { billNo: { label: 'billno', cell: 'C3' } } });
    });
    it('kind and layout of different sorts are refused, both ways', async () => {
      expect(await refusalOf(build().service.save(dto({ kind: 'PDF', layout: sheet as never })))).toMatchObject({ status: 422, code: PBL.KIND_MISMATCH });
      expect(await refusalOf(build().service.save(dto({ kind: 'XLSX' })))).toMatchObject({ status: 422, code: PBL.KIND_MISMATCH });
    });
    it('a database without the change says so; any other error stays what it is', async () => {
      const check = Object.assign(new Error('Raw query failed. Code: `23514`. Message: `new row for relation "pur_bill_layout" violates check constraint "ck_pbl_kind"`'), { code: 'P2010' });
      expect(await refusalOf(build({ refuse: check }).service.save(dto({ kind: 'XLSX', layout: sheet as never })))).toMatchObject({ status: 422, code: 'PUR_BILL_EXCEL_NOT_READY' });
      await expect(build({ refuse: check }).service.save(dto())).rejects.toBe(check);
      const other = new Error('Code: `23514` ck_pbl_other');
      await expect(build({ refuse: other }).service.save(dto({ kind: 'XLSX', layout: sheet as never }))).rejects.toBe(other);
    });
  });
  it('isActive sent is what is stored, new or old', async () => {
    const t = build();
    await t.service.save(dto({ isActive: false }));
    expect(t.writes[0].values[5]).toBe(false);
    expect(t.writes[0].values.slice(7, 9)).toEqual([false, false]);
  });
  it('refuses a layout of the other kind, a company the login does not work in, a supplier that is not there or not this company\'s', async () => {
    expect(await refusalOf(build().service.save(dto({ kind: 'SCAN' })))).toMatchObject({ status: 422, code: PBL.KIND_MISMATCH, field: 'layout.kind' });
    expect(await refusalOf(build({ work: OTHER }).service.save(dto()))).toMatchObject({ status: 403, code: 'AUTH_COMPANY_NOT_ALLOWED', field: 'companyId' });
    expect(await refusalOf(build({ noSupplier: true }).service.save(dto()))).toMatchObject({ status: 404, code: 'PUR_SUPPLIER_NOT_FOUND' });
    const foreign = build({ supplierCompany: OTHER });
    expect(await refusalOf(foreign.service.save(dto()))).toMatchObject({ status: 422, code: 'PUR_SUPPLIER_OTHER_COMPANY', field: 'supplierId' });
    expect(foreign.writes).toEqual([]);
    expect(assertNotUnknownSupplier).toHaveBeenCalledWith(expect.anything(), [{ id: SUP, field: 'supplierId' }]);
  });
  it('the route asks Create for a new layout, Edit for one that exists (menu 318), after the company', async () => {
    const fresh = build({ exists: false });
    expect(await fresh.controller.save(dto())).toEqual({ success: true, message: 'Bill layout saved (version 2)', data: stored });
    expect(assertMenuRight).toHaveBeenLastCalledWith(fresh.prisma, expect.objectContaining({ userId: USER, menuId: 318, right: 'create', codePrefix: 'PBL' }));
    await build({ exists: true }).controller.save(dto());
    expect(assertMenuRight).toHaveBeenLastCalledWith(expect.anything(), expect.objectContaining({ menuId: 318, right: 'edit' }));
    assertMenuRight.mockClear();
    expect(await refusalOf(build({ work: OTHER }).controller.save(dto()))).toMatchObject({ code: 'AUTH_COMPANY_NOT_ALLOWED' });
    expect(assertMenuRight).not.toHaveBeenCalled();
    assertMenuRight.mockRejectedValue(new Error('PBL_RIGHT_CREATE'));
    const noRight = build();
    await expect(noRight.controller.save(dto())).rejects.toThrow('PBL_RIGHT_CREATE');
    expect(noRight.writes).toEqual([]);
  });
});

describe('get and active', () => {
  it('get: View on menu 318; only a layout of the company the login works in', async () => {
    const t = build();
    expect(await t.controller.get({ pblId: ID })).toEqual({ success: true, message: 'Bill layout', data: stored });
    expect(assertMenuRight).toHaveBeenCalledWith(t.prisma, expect.objectContaining({ menuId: 318, right: 'view', codePrefix: 'PBL' }));
    const q = t.reads[t.reads.length - 1];
    expect(q.sql).toMatch(/l\.pbl_id = \?::uuid AND NOT l\.pbl_is_deleted AND l\.pbl_company_id::text = \?/);
    expect(q.values).toEqual([ID, CO]);
    expect(await refusalOf(build({ row: null }).controller.get({ pblId: ID }))).toMatchObject({ status: 404, code: PBL.NOT_FOUND, field: 'pblId' });
  });
  it('active: Edit on menu 318; switches the row of this company, never deletes it', async () => {
    const t = build();
    expect((await t.controller.active({ pblId: ID, active: false })).message).toBe('Bill layout switched off');
    expect(assertMenuRight).toHaveBeenCalledWith(t.prisma, expect.objectContaining({ menuId: 318, right: 'edit' }));
    expect(t.writes[0].sql).toMatch(/UPDATE purchase\.pur_bill_layout SET pbl_is_active = \?, pbl_modified_on = now\(\), pbl_modified_by = \?\s+WHERE pbl_id = \?::uuid AND NOT pbl_is_deleted AND pbl_company_id::text = \?/);
    expect(t.writes[0].values).toEqual([false, USER, ID, CO]);
    expect(await refusalOf(build({ updated: 0 }).controller.active({ pblId: ID, active: true }))).toMatchObject({ status: 404, code: PBL.NOT_FOUND });
  });
  it('a login that works in no company finds no layout', async () => {
    const t = build({ work: null, row: null, updated: 0 });
    expect(await refusalOf(t.service.get(ID))).toMatchObject({ status: 404 });
    expect(t.reads[0].values).toEqual([ID, '']);
  });
});
