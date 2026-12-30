import { HttpException } from '@nestjs/common';
import { PurchaseBillReadController } from '../bill-read.controller';
import type { ParseBillDto } from '../bill-read.dto';
import type { BillExcelDto } from '../bill-read.excel.dto';

// OCR Read bill — POST purchase/bill-read/parse: company, Create, Read bill, the switch — then the house envelope
const assertMenuRight = jest.fn();
const assertMenuFeatureRight = jest.fn();
jest.mock('src/common/posting/rights', () => ({
  assertMenuRight: (...a: unknown[]) => assertMenuRight(...a),
  assertMenuFeatureRight: (...a: unknown[]) => assertMenuFeatureRight(...a),
}));

describe('PurchaseBillReadController', () => {
  const CO = '01a2aaaa-0000-7000-8000-0000000000c0';
  const dto = { companyId: CO, branchId: 'b', accYear: '2026-2027', pages: [] } as unknown as ParseBillDto;
  const prisma = { marker: 1 };
  const build = (data: unknown, o: { work?: string | null; enabled?: boolean | null } = {}) => {
    const parse = jest.fn(async () => data);
    const sheets = { parse: jest.fn(async () => data), template: jest.fn(async () => ({ fileName: 'purchase-bill-template.xlsx', bytes: Buffer.from('PK') })) };
    const readBillEnabled = jest.fn(async () => (o.enabled === undefined ? true : o.enabled));
    const ctx = { getUserId: () => 'user-1', getCompanyId: () => (o.work === undefined ? CO.toUpperCase() : o.work) };
    return { parse, sheets, readBillEnabled, controller: new PurchaseBillReadController({ parse } as never, prisma as never, ctx as never, { readBillEnabled } as never, sheets as never) };
  };
  const refusalOf = async (p: Promise<unknown>) => { try { await p; return null; } catch (e) { const h = e as HttpException; return { status: h.getStatus(), ...(h.getResponse() as { errors: { code: string; field: string }[] }).errors[0] }; } };
  beforeEach(() => { assertMenuRight.mockReset(); assertMenuFeatureRight.mockReset(); });

  it('refuses a company the login does not work in, before any right is read', async () => {
    const other = build({}, { work: '01a2aaaa-0000-7000-8000-0000000000c9' });
    expect(await refusalOf(other.controller.parse(dto))).toMatchObject({ status: 403, code: 'AUTH_COMPANY_NOT_ALLOWED', field: 'companyId' });
    expect(await refusalOf(build({}, { work: null }).controller.parse(dto))).toMatchObject({ status: 403, code: 'AUTH_COMPANY_NOT_ALLOWED', field: 'usrCompanyId' });
    expect(assertMenuRight).not.toHaveBeenCalled();
    expect(other.parse).not.toHaveBeenCalled();
  });
  it('asks for Create on Purchase Entry (menu 24) before anything is read', async () => {
    assertMenuRight.mockRejectedValue(new Error('PUR_RIGHT_CREATE'));
    const { controller, parse } = build({});
    await expect(controller.parse(dto)).rejects.toThrow('PUR_RIGHT_CREATE');
    expect(assertMenuRight).toHaveBeenCalledWith(prisma, expect.objectContaining({ userId: 'user-1', menuId: 24, right: 'create', codePrefix: 'PUR' }));
    expect(assertMenuFeatureRight).not.toHaveBeenCalled();
    expect(parse).not.toHaveBeenCalled();
  });
  it('asks for the Read bill right on menu 24 as well: Create alone is not enough', async () => {
    assertMenuFeatureRight.mockRejectedValue(new Error('PUR_RIGHT_READ_BILL'));
    const { controller, parse, readBillEnabled } = build({});
    await expect(controller.parse(dto)).rejects.toThrow('PUR_RIGHT_READ_BILL');
    expect(assertMenuFeatureRight).toHaveBeenCalledWith(prisma, expect.objectContaining({ userId: 'user-1', menuId: 24, right: 'readBill', codePrefix: 'PUR' }));
    expect(readBillEnabled).not.toHaveBeenCalled();
    expect(parse).not.toHaveBeenCalled();
  });
  it.each([[false], [null]])('refuses while purchase.read_bill is %s (off, or not defined)', async (enabled) => {
    const { controller, parse, readBillEnabled } = build({}, { enabled });
    expect(await refusalOf(controller.parse(dto))).toMatchObject({ status: 422, code: 'PUR_READ_BILL_OFF', field: 'companyId' });
    expect(readBillEnabled).toHaveBeenCalledWith(CO);
    expect(parse).not.toHaveBeenCalled();
  });
  it('answers { success, message, data } and counts what needs the user', async () => {
    const data = { lines: [{}, {}], checks: [{ level: 'ERROR' }, { level: 'LOOK' }, { level: 'LOOK' }] };
    const { controller, parse } = build(data);
    expect(await controller.parse(dto)).toEqual({ success: true, message: 'Bill read: 2 lines, 1 to correct, 2 to look at', data });
    expect(parse).toHaveBeenCalledWith(dto);
    expect((await build({ lines: [{}], checks: [] }).controller.parse(dto)).message).toBe('Bill read: 1 line');
  });
  describe('parse-sheet and template (bill from Excel)', () => {
    const ask = { companyId: CO, branchId: 'b', accYear: '2026-2027' } as never;
    it.each([['parse-sheet'], ['template']])('%s asks what parse asks, before anything is read', async (route) => {
      const call = (b: ReturnType<typeof build>) => (route === 'template' ? b.controller.template({ companyId: CO }, {} as never) : b.controller.parseSheet(ask, undefined));
      const other = build({}, { work: '01a2aaaa-0000-7000-8000-0000000000c9' });
      expect(await refusalOf(call(other))).toMatchObject({ status: 403, code: 'AUTH_COMPANY_NOT_ALLOWED' });
      const off = build({}, { enabled: false });
      expect(await refusalOf(call(off))).toMatchObject({ status: 422, code: 'PUR_READ_BILL_OFF' });
      assertMenuFeatureRight.mockRejectedValue(new Error('PUR_RIGHT_READ_BILL'));
      const noRight = build({});
      await expect(call(noRight)).rejects.toThrow('PUR_RIGHT_READ_BILL');
      assertMenuRight.mockRejectedValue(new Error('PUR_RIGHT_CREATE'));
      await expect(call(noRight)).rejects.toThrow('PUR_RIGHT_CREATE');
      for (const b of [other, off, noRight]) { expect(b.sheets.parse).not.toHaveBeenCalled(); expect(b.sheets.template).not.toHaveBeenCalled(); }
    });
    it('parse-sheet passes the file on and says what came, or that a sheet must be picked', async () => {
      const b = build({ needSheet: false, lines: [{}, {}], checks: [{ level: 'LOOK' }] }), file = { buffer: Buffer.from('x'), originalname: 'a.csv' };
      expect((await b.controller.parseSheet(ask, file)).message).toBe('Bill read: 2 lines, 1 to look at');
      expect(b.sheets.parse).toHaveBeenCalledWith(ask, file);
      expect((await build({ needSheet: true, lines: [], checks: [] }).controller.parseSheet(ask)).message).toBe('Pick the sheet that holds the bill');
    });
    it('template sends the workbook, never cached', async () => {
      const headers: Record<string, string> = {}, res = { setHeader: (k: string, v: string) => { headers[k] = v; }, end: jest.fn() }, b = build({});
      await b.controller.template({ companyId: CO, supplierId: 's' }, res as never);
      expect(b.sheets.template).toHaveBeenCalledWith(CO, 's');
      expect(headers).toMatchObject({ 'Cache-Control': 'no-store', 'Content-Disposition': 'attachment; filename="purchase-bill-template.xlsx"', 'Content-Length': '2' });
      expect(res.end).toHaveBeenCalled();
    });
  });
  describe('excel (Save as Excel)', () => {
    const cell = { value: null, state: 'OK' as const };
    const bill = { companyId: CO, pageSource: 'OCR', supplier: { name: 'ZT Sample', gstin: null }, header: { billNo: { value: 'A/1', state: 'OK' }, billDate: cell, total: cell, tax: cell, roundOff: cell },
      lines: [{ cells: { name: { value: 'ZT Rice', state: 'OK' } } }], charges: [] } as BillExcelDto;
    const answer = () => { const headers: Record<string, string> = {}; return { headers, setHeader: jest.fn((k: string, v: string) => { headers[k] = v; }), end: jest.fn() }; };
    it('answers the bytes of the file, never cached', async () => {
      const res = answer();
      await build({}).controller.excel(bill, res as never);
      const bytes = res.end.mock.calls[0][0] as Buffer;
      expect(bytes.subarray(0, 2).toString()).toBe('PK');
      expect(res.headers).toEqual({ 'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'Content-Length': String(bytes.length),
        'Content-Disposition': 'attachment; filename="ZT-Sample-A-1.xlsx"', 'Cache-Control': 'no-store' });
    });
    it('asks for all that parse asks for, and then sends nothing', async () => {
      const res = answer(), excel = (o = {}) => build({}, o).controller.excel(bill, res as never);
      expect(await refusalOf(excel({ work: '01a2aaaa-0000-7000-8000-0000000000c9' }))).toMatchObject({ status: 403, code: 'AUTH_COMPANY_NOT_ALLOWED' });
      expect(await refusalOf(excel({ enabled: false }))).toMatchObject({ status: 422, code: 'PUR_READ_BILL_OFF' });
      assertMenuFeatureRight.mockRejectedValue(new Error('PUR_RIGHT_READ_BILL'));
      await expect(excel()).rejects.toThrow('PUR_RIGHT_READ_BILL');
      assertMenuRight.mockRejectedValue(new Error('PUR_RIGHT_CREATE'));
      await expect(excel()).rejects.toThrow('PUR_RIGHT_CREATE');
      expect(res.end).not.toHaveBeenCalled();
    });
  });
});
