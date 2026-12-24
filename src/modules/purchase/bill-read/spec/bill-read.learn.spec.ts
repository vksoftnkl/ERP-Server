import { ValidationPipe } from '@nestjs/common';
import { HOUSE_VALIDATION_OPTIONS } from 'src/common/validation/house-validation';
import { supplierItemId } from '../../supplier-item/purchase-supplier-item';
import { PostPurchaseInvoiceDto } from '../../invoice/dto/save-purchase-invoice.dto';
import { BillReadPostDto, billLayoutId, correctionsProblem, namesToLearn, recordBillRead, recordBillReadLater, supplierItemNameId } from '../bill-read.learn';

// OCR Read bill — contract D: what a posted read bill leaves behind (learned names + one log row), and that it can never hurt the bill
const loadFeatureRight = jest.fn();
jest.mock('src/common/posting/rights', () => ({ loadFeatureRight: (...a: unknown[]) => loadFeatureRight(...a) }));

const CO = '01A2AAAA-0000-7000-8000-0000000000C0', BR = '01a2aaaa-0000-7000-8000-0000000000b0', SUP = '01a2aaaa-0000-7000-8000-00000000005a';
const PI = '01a2aaaa-0000-7000-8000-0000000000f1', USER = '01a2aaaa-0000-7000-8000-0000000000e1', LAYOUT = '01a2aaaa-0000-7000-8000-0000000000aa';
const SHA = 'ab'.repeat(32);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('ids', () => {
  it('pbl_id: uuid v5 over company|supplier|kind, the same whoever makes it', () => {
    const id = billLayoutId(CO, SUP, 'PDF');
    expect(id).toMatch(UUID);
    expect(billLayoutId(CO.toLowerCase(), SUP.toUpperCase(), 'PDF')).toBe(id);
    expect(billLayoutId(CO, SUP, 'SCAN')).not.toBe(id);
    expect(billLayoutId(SUP, CO, 'PDF')).not.toBe(id);
  });
  it('psn_id: uuid v5 over company|supplier|name_norm', () => {
    const id = supplierItemNameId(CO, SUP, 'GREEN TEA 500 G');
    expect(id).toMatch(UUID);
    expect(supplierItemNameId(CO.toLowerCase(), SUP, 'GREEN TEA 500 G')).toBe(id);
    expect(supplierItemNameId(CO, SUP, 'GREEN TEA 250 G')).not.toBe(id);
  });
  it('each has its own namespace: none can meet another table\'s id', () => {
    expect(new Set([billLayoutId(CO, SUP, 'PDF'), supplierItemNameId(CO, SUP, 'PDF'), supplierItemId(CO, SUP, 'PDF')]).size).toBe(3);
  });
});

describe('namesToLearn: only from the item the posted line carries', () => {
  const lines = new Map([[1, { itemId: 'tea', uomId: 'tea-nos' }], [2, { itemId: 'bread', uomId: null }], [3, { itemId: 'tea2', uomId: 'u' }]]);
  it('a printed name → the item and unit of its line, under the normalised name', () => {
    expect(namesToLearn([{ lineNo: 1, namePrinted: ' Green  Tea 500g ' }, { lineNo: 2, namePrinted: 'Brown Bread' }], lines)).toEqual([
      { nameNorm: 'GREEN TEA 500 G', namePrinted: 'Green Tea 500g', itemId: 'tea', uomId: 'tea-nos' },
      { nameNorm: 'BROWN BREAD', namePrinted: 'Brown Bread', itemId: 'bread', uomId: null }]);
  });
  it('a line that is not on the posted bill, or a blank name, teaches nothing', () => {
    expect(namesToLearn([{ lineNo: 9, namePrinted: 'Ghost' }, { lineNo: 1, namePrinted: '   ' }], lines)).toEqual([]);
  });
  it('the same name on two lines: once for one item, not at all for two different items', () => {
    expect(namesToLearn([{ lineNo: 1, namePrinted: 'Green Tea' }, { lineNo: 1, namePrinted: 'GREEN TEA' }], lines)).toHaveLength(1);
    expect(namesToLearn([{ lineNo: 1, namePrinted: 'Green Tea' }, { lineNo: 3, namePrinted: 'green tea' }, { lineNo: 2, namePrinted: 'Bread' }], lines).map((n) => n.nameNorm)).toEqual(['BREAD']);
  });
});

describe('recordBillRead', () => {
  const billRead = (over: Partial<BillReadPostDto> = {}): BillReadPostDto => ({ fileSha256: SHA, source: 'MIXED', pages: 2, layoutId: LAYOUT, fieldsFilled: 40,
    corrections: [{ lineNo: 1, cell: 'rate', from: '434 97', to: 434.97 }, { lineNo: null, cell: 'billNo', from: 'DA-71', to: 'DA-77' }],
    names: [{ lineNo: 1, namePrinted: 'Green Tea 500g' }, { lineNo: 2, namePrinted: 'Brown Bread' }, { lineNo: 7, namePrinted: 'Not on the bill' }], ...over } as BillReadPostDto);
  function build(o: { status?: string; setting?: string | null; failOn?: RegExp; noBill?: boolean } = {}) {
    const writes: { sql: string; values: unknown[] }[] = [];
    const reads: string[] = [];
    const $queryRaw = jest.fn(async (strings: TemplateStringsArray, ..._v: unknown[]) => {
      const sql = strings.join('?'); reads.push(sql);
      if (sql.includes('FROM purchase.pur_invoice pi')) return o.noBill ? [] : [{ company_id: CO.toLowerCase(), branch_id: BR, supplier_id: SUP, status: o.status ?? 'POSTED' }];
      if (sql.includes('FROM purchase.pur_invoice_item')) return [{ line_no: 1, item_id: 'tea', uom_id: 'tea-nos' }, { line_no: 2, item_id: 'bread', uom_id: null }];
      if (sql.includes('fn_app_settings_effective')) return o.setting === null ? [] : [{ value: o.setting ?? 'true' }];
      throw new Error(`unexpected read ${sql.slice(0, 80)}`);
    });
    const $executeRaw = jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
      const sql = strings.join('?');
      if (o.failOn?.test(sql)) throw new Error('current transaction is aborted');
      writes.push({ sql, values }); return 1;
    });
    return { db: { $queryRaw, $executeRaw } as never, writes, reads, $executeRaw };
  }
  beforeEach(() => loadFeatureRight.mockReset().mockResolvedValue(true));

  it('learns each printed name for the item and unit of its POSTED line, and writes one log row', async () => {
    const t = build();
    expect(await recordBillRead(t.db, { piId: PI, accYear: '2026-2027' }, billRead(), USER)).toEqual({ learned: 2, logged: true });
    const names = t.writes.filter((w) => w.sql.includes('pur_supplier_item_name'));
    expect(names).toHaveLength(1);                                                             // one statement for all of them …
    expect(names[0].values.slice(0, 3)).toEqual([CO.toLowerCase(), SUP, USER]);
    const rows = JSON.parse(names[0].values[3] as string) as { id: string }[];
    expect(rows).toEqual([
      { id: supplierItemNameId(CO, SUP, 'GREEN TEA 500 G'), norm: 'GREEN TEA 500 G', printed: 'Green Tea 500g', item: 'tea', uom: 'tea-nos' },
      { id: supplierItemNameId(CO, SUP, 'BROWN BREAD'), norm: 'BROWN BREAD', printed: 'Brown Bread', item: 'bread', uom: null }].sort((a, b) => (a.id < b.id ? -1 : 1)));
    expect(names[0].sql).toMatch(/ORDER BY n\.id\s+ON CONFLICT/);                               // … in id order: two posts never lock each other out
    expect(names[0].sql).toMatch(/ON CONFLICT \(psn_id\) DO UPDATE SET/);
    expect(names[0].sql).toContain('psn_times_used + 1');
    expect(names[0].sql).toContain('psn_created_by');
    expect(names[0].values[names[0].values.length - 1]).toBe(USER);
    const log = t.writes.filter((w) => w.sql.includes('pur_bill_read_log'));
    expect(log).toHaveLength(1);
    expect(log[0].values).toEqual([CO.toLowerCase(), BR, SUP, SHA, 'MIXED', 2, LAYOUT, CO.toLowerCase(), PI, '2026-2027', 40, 2,
      JSON.stringify(billRead().corrections), USER, USER]);
    expect(log[0].sql).toMatch(/pbl_id = \?::uuid AND l\.pbl_company_id = \?::uuid/);          // a layout of another company is logged as none
    expect(log[0].sql).toContain('pbr_pi_id, pbr_pi_acc_year');                                // both, always
  });
  it('no file fingerprint, no corrections, no names: still one log row, sha null, an empty array', async () => {
    const t = build();
    expect(await recordBillRead(t.db, { piId: PI, accYear: '2026-2027' }, { source: 'PDF_TEXT', pages: 1, fieldsFilled: 0 } as BillReadPostDto, USER)).toEqual({ learned: 0, logged: true });
    expect(t.writes).toHaveLength(1);
    expect(t.writes[0].values.slice(3, 7)).toEqual([null, 'PDF_TEXT', 1, null]);
    expect(t.writes[0].values.slice(10, 13)).toEqual([0, 0, '[]']);
  });
  it.each([['a draft', { status: 'DRAFT' }], ['a bill that is not there', { noBill: true }], ['the switch off', { setting: 'false' }], ['the setting not defined', { setting: null }]])(
    'writes nothing for %s', async (_what, o) => {
      const t = build(o);
      expect(await recordBillRead(t.db, { piId: PI, accYear: '2026-2027' }, billRead(), USER)).toEqual({ learned: 0, logged: false });
      expect(t.$executeRaw).not.toHaveBeenCalled();
    });
  it('writes nothing for a user without the Read bill right on menu 24', async () => {
    loadFeatureRight.mockResolvedValue(false);
    const t = build();
    expect(await recordBillRead(t.db, { piId: PI, accYear: '2026-2027' }, billRead(), USER)).toEqual({ learned: 0, logged: false });
    expect(loadFeatureRight).toHaveBeenCalledWith(expect.anything(), USER, 24, 'readBill');
    expect(t.writes).toEqual([]);
  });
  it.each([[/pur_supplier_item_name/, { learned: 0, logged: true }, /pur_bill_read_log/], [/pur_bill_read_log/, { learned: 2, logged: false }, /pur_supplier_item_name/]])(
    'a failing write (%s) never throws and does not lose the other one', async (failOn, want, kept) => {
      const t = build({ failOn });
      await expect(recordBillRead(t.db, { piId: PI, accYear: '2026-2027' }, billRead(), USER)).resolves.toEqual(want);
      expect(t.writes).toHaveLength(1);
      expect(t.writes[0].sql).toMatch(kept);
    });
  it('control characters in a name or a correction are dropped, not sent to the database', async () => {
    const t = build();
    await recordBillRead(t.db, { piId: PI, accYear: '2026-2027' }, billRead({ names: [{ lineNo: 1, namePrinted: 'Green\u0000 Tea' }], corrections: [{ lineNo: 1, cell: 'name', from: 'a\u0000b', to: 'x\ud800' }] }), USER);
    expect(t.writes).toHaveLength(2);
    expect(JSON.stringify(t.writes.map((w) => w.values))).not.toMatch(/u0000|ud800/);
    expect(JSON.stringify(t.writes.map((w) => w.values))).toContain('Green Tea');
  });
  it('the post does not wait for it, and a rejection is caught', async () => {
    let open: (v: unknown[]) => void = () => undefined;
    const slow = { $queryRaw: jest.fn(() => new Promise((r) => { open = r; })), $executeRaw: jest.fn() };
    expect(recordBillReadLater(slow as never, { piId: PI, accYear: '2026-2027' }, billRead(), USER)).toBeUndefined();   // back while the first read still hangs
    expect(slow.$queryRaw).toHaveBeenCalledTimes(1);
    open([]);
    const unhandled = jest.fn();
    process.on('unhandledRejection', unhandled);
    recordBillReadLater({ $queryRaw: jest.fn(async () => { throw new Error('gone'); }) } as never, { piId: PI, accYear: '2026-2027' }, billRead(), USER);
    await new Promise((r) => setTimeout(r, 20));
    process.off('unhandledRejection', unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
  it('a failing read never throws either', async () => {
    const db = { $queryRaw: jest.fn(async () => { throw new Error('connection lost'); }), $executeRaw: jest.fn() } as never;
    await expect(recordBillRead(db, { piId: PI, accYear: '2026-2027' }, billRead(), USER)).resolves.toEqual({ learned: 0, logged: false });
  });
});

describe('billRead on the request', () => {
  const pipe = new ValidationPipe(HOUSE_VALIDATION_OPTIONS);
  const post = (billRead: unknown) => pipe.transform({ piId: PI, accYear: '2026-2027', ...(billRead === undefined ? {} : { billRead }) }, { type: 'body', metatype: PostPurchaseInvoiceDto });
  const refused = async (b: unknown) => { try { await post(b); return 'passed'; } catch (e) { return JSON.stringify((e as { getResponse(): unknown }).getResponse()); } };
  const ok = { fileSha256: SHA, source: 'OCR', pages: 1, layoutId: null, fieldsFilled: 12, corrections: [{ lineNo: 1, cell: 'qty', from: '6', to: 8 }], names: [{ lineNo: 1, namePrinted: 'Green Tea' }] };

  it('a post without billRead is the post it always was', async () => expect(await post(undefined)).toEqual({ piId: PI, accYear: '2026-2027' }));
  it('keeps billRead as sent', async () => {
    const dto = await post(ok) as PostPurchaseInvoiceDto;
    expect(dto.billRead).toMatchObject({ fileSha256: SHA, source: 'OCR', layoutId: null, corrections: [{ lineNo: 1, cell: 'qty', from: '6', to: 8 }], names: [{ lineNo: 1, namePrinted: 'Green Tea' }] });
  });
  it('refuses what the tables would refuse', async () => {
    expect(await refused({ ...ok, source: 'FAX' })).toMatch(/source/);
    expect(await refused({ ...ok, fileSha256: 'AB'.repeat(32) })).toMatch(/lower-case hex/);
    expect(await refused({ ...ok, corrections: { a: 1 } })).toMatch(/corrections must be an array/);
    expect(await refused({ ...ok, corrections: [{ cell: 'qty', hack: 1 }] })).toMatch(/hack is not a known key/);
    expect(await refused({ ...ok, names: [{ lineNo: 0, namePrinted: 'x' }] })).toMatch(/lineNo/);
    expect(await refused({ ...ok, piId: 'x' })).toMatch(/piId/);
    expect(await refused({ ...ok, pages: -1 })).toMatch(/pages/);
  });
  it('correctionsProblem bounds the list', () => {
    expect(correctionsProblem([])).toBeNull();
    expect(correctionsProblem(Array.from({ length: 2001 }, () => ({ cell: 'qty' })))).toMatch(/at most 2000/);
    expect(correctionsProblem([{ cell: 'qty', to: 'x'.repeat(301) }])).toMatch(/at most 300/);
    expect(correctionsProblem([{ cell: '' }])).toMatch(/cell/);
  });
});
