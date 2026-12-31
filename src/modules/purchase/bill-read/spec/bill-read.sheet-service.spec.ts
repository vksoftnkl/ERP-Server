import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Prisma } from '@prisma/client';
import { readSheetFile } from '../bill-read.sheet-file';
import type { BrSheetLayout } from '../bill-read.sheet';
import { PurchaseBillReadService } from '../bill-read.service';
import { PurchaseBillSheetService } from '../bill-read.sheet.service';
import type { ParseBillSheetDto } from '../bill-read.sheet.dto';
import { writeBillTemplate } from '../bill-read.template';
import { GSTIN, OUR_GSTIN, refusal, xlsx, zip } from './sheet-maker';

// Read bill from Excel — POST purchase/bill-read/parse-sheet and GET template: the steps and the books (prisma stubbed by the table a query reads)
jest.mock('../../common/purchase-unknown-supplier', () => ({ assertNotUnknownSupplier: jest.fn() }));
jest.mock('../../common/purchase-settings', () => ({ loadPurchaseSettings: jest.fn(async () => ({ duplicateBillMode: 'BLOCK' })) }));
jest.mock('../../../txn-date/business-day', () => ({ businessTodayFor: jest.fn(async () => '2026-12-29'), yearHoldingDate: jest.fn(async () => ({ fyYearName: '2026-2027' })) }));

const CO = '01a2aaaa-0000-7000-8000-0000000000c0', BRANCH = '01a2aaaa-0000-7000-8000-0000000000b0', SUP = '01a2aaaa-0000-7000-8000-00000000005a';
const D = (v: number) => new Prisma.Decimal(v);
const ITEMS = [
  { id: 'rice', code: 'I-1', barcode: '0890100000001', name: 'ZT Rice 5 kg', pct: 5 }, { id: 'oil', code: 'I-2', barcode: '8901000000024', name: 'ZT Oil 1 l', pct: 18 },
  { id: 'soap', code: 'S1', barcode: '8901000000031', name: 'ZT Soap', pct: 18 }];
interface World { gstType?: string; layout?: BrSheetLayout; learned?: { nameNorm: string; itemId: string; uomId: null }[]; picks?: unknown[]; charges?: { id: string; name: string }[]; dup?: boolean; usual?: object[] }
function build(w: World = {}) {
  const seen: string[] = [], supplier = { sup_id: SUP, sup_name: 'Demo Traders', sup_gst_no: GSTIN, sup_gst_type: w.gstType ?? 'REGULAR', sup_company_id: null };
  const $queryRaw = jest.fn(async (strings: TemplateStringsArray, ...values: unknown[]) => {
    const sql = strings.join('?'); seen.push(sql);
    const keys = values[0] as string[];
    if (sql.includes('FROM public.branch_master b JOIN public.companys')) return [{ gstin: OUR_GSTIN }];
    if (sql.includes('FROM purchase.suppliers WHERE sup_id')) return values[0] === SUP ? [supplier] : [];
    if (sql.includes("'SUPPLIER' AS kind")) return values[0] === GSTIN ? [{ id: SUP, name: supplier.sup_name, kind: 'SUPPLIER', company_id: null }] : [];
    if (sql.includes('FROM accounts.acc_ship_addrs')) return [];
    if (sql.includes('FROM purchase.suppliers s') && sql.includes('NOT EXISTS')) return [{ id: SUP, name: supplier.sup_name }, { id: 'other', name: 'Other Agencies' }, { id: 'near', name: 'Demo Traders Madurai' }];
    if (sql.includes('upper(trim(pi.pi_supplier_inv_no))')) return w.dup ? [{ pi_id: 'pi-1', pi_acc_year: '2026-2027', pi_refno: 'PI/0042', br: null }] : [];
    if (sql.includes('im.item_default_barcode) AS code')) return ITEMS.filter((i) => keys.includes(i.barcode)).map((i) => ({ code: i.barcode, item_id: i.id }));
    if (sql.includes('psi.psi_supplier_item_code)) AS code')) return (values[1] as string[]).includes('S1') ? [{ code: 'S1', item_id: 'oil' }] : [];                // his S1 is our oil; OUR code S1 is the soap
    if (sql.includes('lower(im.item_code) = lower(k.code)')) return ITEMS.filter((i) => keys.includes(i.code)).map((i) => ({ code: i.code, item_id: i.id }));
    if (sql.includes('lower(im.item_name_en) = lower(k.name)')) return ITEMS.filter((i) => keys.includes(i.name.toLowerCase())).map((i) => ({ name: i.name.toLowerCase(), item_id: i.id }));
    if (sql.includes('WITH sold AS')) return ITEMS.map((i) => ({ item_id: i.id, item_name: i.name, hsn: '1006', pct: D(i.pct), mrp: null }));
    if (sql.includes('im.item_purchase_uom_id AS purchase_uom_id')) return ITEMS.filter((i) => keys.includes(i.id)).map((i) => ({ item_id: i.id, item_name: i.name, hsn: '100630', tax_id: `tax-${i.pct}`, tax_pct: D(i.pct), purchase_uom_id: `${i.id}-nos` }));
    if (sql.includes('FROM inventory.item_unit_conversion iuc') && !sql.includes('bought AS')) return ITEMS.map((i) => ({ iuc_id: `${i.id}-nos`, item_id: i.id, unit_name: 'Numbers', unit_alias: 'Nos', unit_code: 'NOS', unit_uqc: 'NOS', is_base: true, is_default: true }));
    if (sql.includes('psi_buy_uom_id AS uom') && !sql.includes('bought AS')) return [];
    if (sql.includes('FROM public.charge_master c')) return w.charges ?? [];
    if (sql.includes('bought AS')) return w.usual ?? [];
    if (sql.includes('FROM inventory.tax_rate_master')) return [{ tax_id: 'tax-5', pct: D(5) }, { tax_id: 'tax-18', pct: D(18) }];
    throw new Error(`unexpected query: ${sql.slice(0, 160)}`);
  });
  const activeSheetLayout = jest.fn(async (_c: string, s: string) => (w.layout && s === SUP ? { id: 'lay-1', kind: 'XLSX', version: 4, layout: w.layout } : null));
  const learned = { activeSheetLayout, activeLayout: jest.fn(), layoutCharges: jest.fn(async () => w.picks ?? []), learnedNames: jest.fn(async (_c: string, _s: string, names: string[]) => (w.learned ?? []).filter((l) => names.includes(l.nameNorm))) };
  const books = new PurchaseBillReadService({ $queryRaw } as never, learned as never, { grnLines: async () => [] } as never);
  return { service: new PurchaseBillSheetService({ $queryRaw } as never, learned as never, books), seen, learned };
}
const dto = (over: Partial<ParseBillSheetDto> = {}): ParseBillSheetDto => ({ companyId: CO, branchId: BRANCH, accYear: '2026-2027', ...over });
type V = string | number | null;
const HEAD = ['Item name', 'Qty', 'Rate', 'GST %', 'Amount'];
const topRows = (total: V, gstin = GSTIN): V[][] => [['Demo Traders'], ['GSTIN', gstin], ['Bill No', 'D/418'], ['Bill Date', '26-12-2026'], ['Bill Total', total], []];
const book = async (sheets: Record<string, V[][]>) => ({ buffer: await xlsx((wb) => { for (const [n, rows] of Object.entries(sheets)) wb.addWorksheet(n).addRows(rows); }), originalname: 'bill.xlsx' });
const one = (rows: V[][], o: { head?: string[]; total?: V; gstin?: string } = {}) => book({ Bill: [...topRows(o.total ?? null, o.gstin), o.head ?? HEAD, ...rows] });
const codes = (r: { checks: { code: string }[] }) => r.checks.map((c) => c.code);

describe('a supplier\'s file', () => {
  it('has every key of a PDF answer and the new ones; the items of the books are filled in', async () => {
    const t = build();
    const r = await t.service.parse(dto(), await one([['ZT Rice 5 kg', 2, 100, 5, 200], ['Unknown thing', 1, 100, 18, 100]], { total: 328 }));
    expect(Object.keys(r).sort()).toEqual(['chargePicks', 'charges', 'checks', 'detectedLayout', 'duplicate', 'einvoice', 'header', 'layoutUsed', 'lines', 'needSheet', 'savedBill', 'sheet', 'source', 'supplier', 'template', 'waitingGrns']);
    expect(r).toMatchObject({ source: 'XLSX', needSheet: false, template: false, savedBill: false, supplier: { id: SUP, how: 'GSTIN', gstinRead: GSTIN }, layoutUsed: 'GENERAL', einvoice: null, detectedLayout: { kind: 'XLSX', sheet: 'Bill' } });
    expect(r.header.billNo).toMatchObject({ value: 'D/418', at: 'B3', box: null });
    expect(r.lines[0]).toMatchObject({ lineNo: 1, page: 1, row: 8, match: { itemId: 'rice', itemName: 'ZT Rice 5 kg', how: 'NAME', uomId: 'rice-nos', taxId: 'tax-5' }, cells: { name: { state: 'LOOK' } } });
    expect(r.lines[1]).toMatchObject({ match: { itemId: null, how: 'NONE' }, cells: { name: { state: 'LOOK' }, batch: { value: null, state: 'OK' } } });
    expect(codes(r)).toEqual(['BR_ITEM_SAME_NAME']);
    expect(Object.keys(r.lines[0].cells)).toHaveLength(14);
  });
  it('one query for each kind of key, however many lines', async () => {
    const count = async (n: number) => { const t = build(); await t.service.parse(dto(), await one(Array.from({ length: n }, (_, i) => [i % 2 ? 'ZT Oil 1 l' : 'ZT Rice 5 kg', 1, 10 + i, 5, 10 + i]))); return t.seen.length; };
    expect(await count(40)).toBe(await count(2));
  });
  it('his code is not our code: S1 is his oil', async () => {
    const r = await build().service.parse(dto(), await one([['S1', 'Refined', 1, 100]], { head: ['Item Code', 'Item name', 'Qty', 'Rate'] }));
    expect(r.lines[0].match).toMatchObject({ itemId: 'oil', how: 'CODE' });
  });
  it('a barcode kept as a number has lost its zero: found again, for a look', async () => {
    const r = await build().service.parse(dto(), await one([[890100000001, 'Rice', 1, 100]], { head: ['Barcode', 'Item name', 'Qty', 'Rate'] }));
    expect(r.lines[0]).toMatchObject({ match: { itemId: 'rice', how: 'BARCODE' }, cells: { barcode: { value: '0890100000001', state: 'LOOK' } } });
    expect(codes(r)).toContain('BR_ZERO_ADDED');
  });
  it('without a rate column: the rate is asked for; the item\'s GST % proves the total when the file has none', async () => {
    const layout: BrSheetLayout = { kind: 'XLSX', sheet: 'Bill', columns: [{ heading: 'Item name', col: 'A', meaning: 'name' }, { heading: 'Qty', col: 'B', meaning: 'qty' }], header: {} };
    const r = await build().service.parse(dto({ layout }), await one([['ZT Rice 5 kg', 2]], { head: ['Item name', 'Qty'] }));
    expect(r.lines[0].cells.rate).toMatchObject({ value: null, state: 'LOOK' });
    const total = await build().service.parse(dto(), await one([['ZT Rice 5 kg', 2, 100]], { head: ['Item name', 'Qty', 'Rate'], total: 210 }));
    expect(codes(total)).not.toContain('BR_TOTAL_DIFF');
    expect(total.header.total.state).toBe('OK');
  });
  it('a duplicate bill, and a supplier the books do not have', async () => {
    const r = await build({ dup: true }).service.parse(dto(), await one([['ZT Rice 5 kg', 1, 1, 5, 1]]));
    expect(r).toMatchObject({ duplicate: { refno: 'PI/0042' } });
    expect(codes(r)).toContain('BR_DUPLICATE_BILL');
    const none = await build().service.parse(dto(), await book({ Bill: [['Supplier', 'Nobody Stores'], ['Bill No', 'X1'], [], HEAD, ['ZT Rice 5 kg', 1, 1, 5, 1]] }));
    expect(none.supplier).toMatchObject({ id: null, how: 'NONE' });
    expect(none.checks.find((c) => c.code === 'BR_SUPPLIER_NOT_FOUND')?.message).toContain('the file has no GSTIN');
  });
});

describe('Rate with GST', () => {
  const head = ['Item name', 'Qty', 'Rate with GST'];
  it('the GST of the item is taken out when the file has none', async () => {
    const r = await build().service.parse(dto(), await one([['ZT Oil 1 l', 1, 118]], { head, total: 118 }));
    expect(r.lines[0]).toMatchObject({ rateWithGst: 118, cells: { rate: { value: 100 } } });
    expect(codes(r)).toContain('BR_RATE_GST_TAKEN_OUT');
    expect(codes(r)).not.toContain('BR_RATE_GST_UNKNOWN');
  });
  it.each<[string, World, Partial<ParseBillSheetDto>]>([['the GST Bill tick off', {}, { gstBill: 'false' }], ['a composition supplier', { gstType: 'COMPOSITION' }, {}]])('%s: the whole rate stays, the total is without GST', async (_n, w, over) => {
    const r = await build(w).service.parse(dto(over), await one([['ZT Oil 1 l', 1, 118]], { head, total: 118 }));
    expect(r.lines[0].cells.rate.value).toBe(118);
    expect(codes(r).filter((c) => c.startsWith('BR_RATE_GST') || c === 'BR_TOTAL_DIFF')).toEqual([]);
  });
});

describe('Rate with GST: the amount check follows the rate (review 29-12)', () => {
  const head = ['Item name', 'Qty', 'Rate with GST', 'Amount'], line = (r: { lines: { cells: Record<string, { value: unknown; state: string }> }[] }) => ['qty', 'rate', 'amount'].map((k) => [r.lines[0].cells[k].value, r.lines[0].cells[k].state]);
  it('the item\'s GST makes the amount fit: no more red', async () => {
    const r = await build().service.parse(dto(), await one([['ZT Oil 1 l', 2, 118, 200]], { head, total: 236 }));
    expect(line(r)).toEqual([[2, 'OK'], [100, 'LOOK'], [200, 'OK']]);
    expect(codes(r)).not.toContain('BR_LINE_AMOUNT');
    expect(r.checks.filter((c) => c.code === 'BR_RATE_GST_TAKEN_OUT')).toHaveLength(1);
    expect(r.header.total.state).toBe('OK');
  });
  it('an amount with GST in it fits too; a wrong one stays red, said once', async () => {
    expect(codes(await build().service.parse(dto(), await one([['ZT Oil 1 l', 2, 118, 236]], { head })))).not.toContain('BR_LINE_AMOUNT');
    const r = await build().service.parse(dto(), await one([['ZT Oil 1 l', 2, 118, 500]], { head }));
    expect(line(r).map((x) => x[1])).toEqual(['ERROR', 'ERROR', 'ERROR']);
    expect(codes(r).filter((c) => c === 'BR_LINE_AMOUNT')).toHaveLength(1);
  });
  it('an item without a name in the file, known by its barcode, keeps its green name', async () => {
    const r = await build().service.parse(dto(), await one([['8901000000024', null, 2, 118, 200]], { head: ['Barcode', ...head] }));
    expect(r.lines[0]).toMatchObject({ match: { itemId: 'oil' }, cells: { name: { state: 'OK' }, rate: { value: 100 } } });
  });
  it('a bill without GST: the whole rate, red when the amount does not fit it', async () => {
    const h = ['Item name', 'Qty', 'Rate with GST', 'GST %', 'Amount'];
    const bad = await build().service.parse(dto({ gstBill: 'false' }), await one([['ZT Oil 1 l', 2, 118, 18, 500]], { head: h }));
    expect(line(bad)).toEqual([[2, 'ERROR'], [118, 'ERROR'], [500, 'ERROR']]);
    expect(bad.checks.filter((c) => c.code === 'BR_LINE_AMOUNT').map((c) => c.message)).toEqual(['Line 1: 2 x 118.00 is 236.00, the bill says 500.00.']);
    const good = await build().service.parse(dto({ gstBill: 'false' }), await one([['ZT Oil 1 l', 2, 118, 18, 236]], { head: h }));
    expect(line(good)).toEqual([[2, 'OK'], [118, 'OK'], [236, 'OK']]);
  });
});

describe('sheets and layouts', () => {
  const layout: BrSheetLayout = { kind: 'XLSX', sheet: 'Stock', columns: [{ heading: 'itemname', col: 'A', meaning: 'name' }, { heading: 'qty', col: 'B', meaning: 'qty' }, { heading: 'rate', col: 'C', meaning: 'rate' }], header: {} };
  const line: V[] = ['ZT Rice 5 kg', 1, 10, 5, 10];
  const two = () => book({ Bill: [...topRows(null), HEAD, line], Stock: [...topRows(null), HEAD, ['ZT Oil 1 l', 3, 10, 18, 30]] });
  it('two sheets: asked, then read; an unknown one is refused', async () => {
    const r = await build().service.parse(dto(), await two());
    expect(r).toMatchObject({ needSheet: true, lines: [], charges: [], checks: [], sheet: { name: null, names: [{ name: 'Bill' }, { name: 'Stock' }], cells: [] }, supplier: { how: 'NONE' } });
    expect((await build().service.parse(dto({ sheet: 'Stock' }), await two())).lines[0].match.itemId).toBe('oil');
    const file = await two();
    expect(await refusal(() => build().service.parse(dto({ sheet: 'March' }), file))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_NOT_FOUND' });
  });
  it('his saved layout names the sheet: read without asking, whether he is given or found in the file', async () => {
    for (const over of [{}, { supplierId: SUP }]) {
      const r = await build({ layout }).service.parse(dto(over), await two());
      expect(r).toMatchObject({ needSheet: false, sheet: { name: 'Stock' }, layoutUsed: { id: 'lay-1', kind: 'XLSX', version: 4 } });
      expect(r.lines[0].match.itemId).toBe('oil');
    }
  });
  it('a layout that does not fit is said, and the sheet is read the general way; one to try is GIVEN', async () => {
    const other: BrSheetLayout = { ...layout, sheet: 'Bill', columns: [{ heading: 'goods', col: 'A', meaning: 'name' }, { heading: 'nos', col: 'B', meaning: 'qty' }] };
    const r = await build({ layout: other }).service.parse(dto(), await one([line]));
    expect(r.layoutUsed).toBe('GENERAL');
    expect(codes(r)).toContain('BR_LAYOUT_MISMATCH');
    const t = build({ layout: other });
    expect((await t.service.parse(dto({ layout: { ...layout, sheet: 'Bill' }, supplierId: SUP }), await one([line]))).layoutUsed).toBe('GIVEN');
    expect(t.learned.activeSheetLayout).not.toHaveBeenCalled();
  });
});

describe('our template and a saved bill', () => {
  const filled = async (over: Record<string, V>) => {
    const wb = await import('exceljs').then((m) => new m.Workbook());
    await wb.xlsx.load(await writeBillTemplate({ supplier: { name: 'Demo Traders', gstin: null }, items: [{ code: 'S1', barcode: null, name: 'ZT Soap', hsn: '100630', unit: 'Numbers', gst: '18', mrp: null, lastRate: '10', lastBought: '2026-12-01' }] }) as never);
    for (const [at, v] of Object.entries(over)) wb.worksheets[0].getCell(at).value = v;
    return { buffer: Buffer.from(await wb.xlsx.writeBuffer()), originalname: 't.xlsx' };
  };
  it('reads OUR code, no layout is used, the supplier by exactly his name is sure', async () => {
    const empty = await readSheetFile((await filled({})).buffer), rows = empty.sheets[0].rows;
    const headRow = rows.findIndex((r) => r.some((c) => c?.t === 'Item name' || c?.t === 'Item name *')), col = (word: RegExp) => String.fromCharCode(65 + rows[headRow].findIndex((c) => !!c && word.test(c.t)));
    const t = build({ layout: { kind: 'XLSX', sheet: 'x', columns: [], header: {} } });
    const r = await t.service.parse(dto({ supplierId: SUP }), await filled({ [`${col(/^Qty/i)}${headRow + 2}`]: 3, [`${col(/^Rate/i)}${headRow + 2}`]: 10 }));
    expect(r).toMatchObject({ template: true, layoutUsed: 'TEMPLATE', detectedLayout: null });
    expect(r.lines[0]).toMatchObject({ match: { itemId: 'soap', how: 'ITEM_CODE' }, cells: { name: { state: 'OK' } } });
    const free = await build().service.parse(dto(), await filled({ [`${col(/^Qty/i)}${headRow + 2}`]: 3 }));
    expect(free.supplier).toMatchObject({ id: SUP, how: 'NAME' });
    expect(codes(free)).not.toContain('BR_SUPPLIER_BY_NAME');
    // his master's GSTIN has a wrong check digit: the name still tells him, also beside a longer name
    const wrong = await build().service.parse(dto(), await filled({ [`${col(/^Qty/i)}${headRow + 2}`]: 3, C3: `${GSTIN.slice(0, 14)}${GSTIN.endsWith('A') ? 'B' : 'A'}` }));
    expect(wrong.checks.find((c) => c.code === 'BR_GSTIN_CHECK')?.message).toBe(`The GSTIN in the file (${wrong.supplier.gstinRead}) has a wrong check digit. The supplier is Demo Traders. Compare it with the GSTIN in the Supplier master.`);
    expect(wrong.supplier).toMatchObject({ id: SUP, how: 'NAME', gstinRead: expect.stringMatching(/^33ABCDE1234F1Z/) });
  });
  describe('template 2: scheme and the two rates', () => {
    // row 9 is the usual item (soap, our S1, 18 %); its GST % is taken out of the file, so that the item says it
    const keys = ['name', 'code', 'barcode', 'hsn', 'qty', 'free', 'unit', 'mrp', 'rate', 'disc', 'gst', 'batch', 'expiry', 'amount'];
    it('cells.sch stands beside the 14 cells of a PDF line, shaped like disc; another sheet has none', async () => {
      const r = await build().service.parse(dto({ supplierId: SUP }), await filled({ C6: 560.5, F9: 5, H9: 100, K9: 5, L9: null }));
      expect(Object.keys(r.lines[0].cells)).toEqual([...keys, 'sch']);
      expect(r.lines[0].cells.sch).toEqual({ value: 5, raw: '5', page: 1, box: null, conf: 100, state: 'OK', at: 'K9' });
      expect([r.header.total.state, r.lines[0].cells.hsn, r.checks.filter((c) => c.lineNo)]).toEqual(['OK', { value: '100630', raw: '100630', page: 1, box: null, conf: 100, state: 'OK', at: 'D9' }, []]);
      expect(Object.keys((await build().service.parse(dto(), await one([['ZT Oil 1 l', 1, 10, 18, 10]]))).lines[0].cells)).toEqual(keys);
    });
    it("only the rate with GST: the item's GST % is taken out, the scheme counts", async () => {
      const r = await build().service.parse(dto({ supplierId: SUP }), await filled({ C6: 560.5, F9: 5, I9: 118, K9: 5, L9: null }));
      expect(r.lines[0]).toMatchObject({ rateWithGst: 118, cells: { rate: { value: 100, state: 'LOOK', at: 'I9' } } });
      expect([r.header.total.state, codes(r).filter((c) => c.startsWith('BR_RATE'))]).toEqual(['OK', ['BR_RATE_GST_TAKEN_OUT']]);
    });
    it("both rates are compared with the item's GST %; on a bill without GST they must be the same", async () => {
      const at = async (h: number, i: number, over = {}, w: World = {}) => { const r = await build(w).service.parse(dto({ supplierId: SUP, ...over }), await filled({ C6: 500, F9: 5, H9: h, I9: i, L9: null })); return [r.lines[0].cells.rate.value, r.lines[0].cells.rate.state, r.lines[0].rateWithGst, codes(r).includes('BR_RATES_DIFFER')]; };
      expect(await at(100, 118)).toEqual([100, 'LOOK', undefined, false]);                    // the total of 500 has no GST: BR_RATE_MAY_HAVE_GST
      expect(await at(100, 120)).toEqual([100, 'LOOK', undefined, true]);
      expect(await at(100, 118, { gstBill: 'false' })).toEqual([100, 'LOOK', undefined, true]);
      expect(await at(100, 100, { gstBill: 'false' })).toEqual([100, 'OK', undefined, false]);
      expect(await at(100, 100, {}, { gstType: 'COMPOSITION' })).toEqual([100, 'OK', undefined, false]);
    });
    it('copied rows with the headings of the template: our own item code', async () => {
      const r = await build().service.parse(dto({ supplierId: SUP, pasted: 'Item code\tItem name\tQty *\tRate without GST\tScheme Disc %\nS1\t\t2\t100\t5' }));
      expect(r).toMatchObject({ template: true, layoutUsed: 'TEMPLATE', header: { total: { state: 'OK' } } });
      expect(r.lines[0]).toMatchObject({ match: { itemId: 'soap', how: 'ITEM_CODE' }, cells: { sch: { value: 5, at: 'E2' } } });
    });
  });
  it('a saved bill: no layout asked for, no picks, and the top is to be compared', async () => {
    const t = build({ picks: [{ name: 'X', chargeId: null }] });
    const r = await t.service.parse(dto(), { buffer: readFileSync(join(__dirname, 'fixtures-sheet', 'sample-read-bill.xlsx')), originalname: 's.xlsx' });
    expect(r).toMatchObject({ savedBill: true, template: false, detectedLayout: null, chargePicks: [] });
    expect(r.sheet.notes[0].code).toBe('BR_SAVED_COMPARE_TOP');
    expect(t.learned.activeSheetLayout).not.toHaveBeenCalled();
    expect(t.learned.layoutCharges).not.toHaveBeenCalled();
  });
});

describe('copied rows and refusals', () => {
  it('rows with headings; nothing is said of a missing bill no, date and total', async () => {
    const r = await build().service.parse(dto({ supplierId: SUP, pasted: 'Item name\tQty\tRate\nZT Rice 5 kg, fine; "x"\t2\t1,250.50\nZT Oil 1 l\t1\t10' }));
    expect(r.lines.map((l) => [l.cells.name.value, l.cells.qty.value, l.cells.rate.value])).toEqual([['ZT Rice 5 kg, fine; "x"', 2, 1250.5], ['ZT Oil 1 l', 1, 10]]);
    expect(r.checks.filter((c) => c.lineNo === null)).toEqual([]);
    expect(r.header.billNo).toMatchObject({ value: null, state: 'OK' });
  });
  it('a file wins over copied rows', async () => expect((await build().service.parse(dto({ pasted: '' }), await one([['ZT Oil 1 l', 1, 10, 18, 10]]))).lines).toHaveLength(1));
  it.each([['  \n '], ['']])('nothing copied (%j)', async (pasted) => expect(await refusal(() => build().service.parse(dto({ pasted })))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_PASTE_EMPTY' }));
  it('rows without headings', async () => expect(await refusal(() => build().service.parse(dto({ pasted: 'Rice\t2\t10\nOil\t1\t20' })))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_PASTE_EMPTY' }));
  describe('rows without headings, of a supplier whose Excel layout was taught', () => {
    // his sheet: B name, C qty, D "Sch" (no meaning, not in the layout), E rate
    const layout: BrSheetLayout = { kind: 'XLSX', sheet: 'Bill', columns: [{ heading: 'rate', col: 'E', meaning: 'rate' }, { heading: 'particulars', col: 'B', meaning: 'name' }, { heading: 'qty', col: 'C', meaning: 'qty' }], header: {} };
    const paste = (pasted: string, w: World = { layout }) => build(w).service.parse(dto({ supplierId: SUP, pasted }));
    const values = (r: Awaited<ReturnType<typeof paste>>) => r.lines.map((l) => [l.cells.name.value, l.cells.qty.value, l.cells.rate.value]);
    it('the same stretch of the sheet as was taught', async () => {
      const r = await paste('ZT Rice 5 kg\t2\t9\t10\nZT Oil 1 l\t1\t\t20');
      expect(values(r)).toEqual([['ZT Rice 5 kg', 2, 10], ['ZT Oil 1 l', 1, 20]]);
      expect(r).toMatchObject({ layoutUsed: { id: 'lay-1' }, sheet: { notes: [] }, supplier: { id: SUP, how: 'GIVEN', nameRead: null } });
      expect(codes(r)).not.toContain('BR_LAYOUT_MISMATCH');
    });
    const col = (meaning: BrSheetLayout['columns'][number]['meaning'], c: string) => ({ heading: meaning, col: c, meaning });
    const taught = (...columns: BrSheetLayout['columns']): World => ({ layout: { ...layout, columns } });
    it('position proves nothing: every figure is for a look, said once (review 29-12)', async () => {
      const w = taught(col('name', 'A'), col('qty', 'B'), col('free', 'C'), col('mrp', 'D'), col('rate', 'E'), col('disc', 'F'), col('amount', 'G'));
      const r = await paste('ZT Rice 5 kg\t2\t1\t15\t10\t10\t18\nZT Oil 1 l\t1\t\t30\t20\t\t20\nZT Soap\t2\t\t30\t20\t\t99', w);
      for (const l of r.lines.slice(0, 2)) for (const k of ['qty', 'free', 'mrp', 'rate', 'disc'] as const) if (l.cells[k].value !== null) expect([k, l.cells[k].state]).toEqual([k, 'LOOK']);
      expect([r.lines[2].cells.qty.state, r.lines[2].cells.rate.state]).toEqual(['ERROR', 'ERROR']);                              // red stays red
      expect(r.checks.filter((c) => c.code === 'BR_PASTED_BY_LAYOUT')).toEqual([{ code: 'BR_PASTED_BY_LAYOUT', level: 'LOOK', lineNo: null, cells: [],
        message: "The copied rows have no headings. Their columns were taken by their place in the supplier's saved layout. Compare the quantities and rates with the bill." }]);
    });
    it('taught B, D, F: three neighbouring columns are not them', async () => {
      const w = taught(col('name', 'B'), col('qty', 'D'), col('rate', 'F'));
      expect(await refusal(() => paste('ZT Rice 5 kg\t1006\t2', w))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_PASTE_EMPTY' });
      expect(values(await paste('ZT Rice 5 kg\t1006\t2\tNos\t10', w))).toEqual([['ZT Rice 5 kg', 2, 10]]);
    });
    it('a quantity that is the HSN of the item is wrong', async () => {
      const r = await paste('ZT Rice 5 kg\t100630\t9\t2\nZT Oil 1 l\t1006\t9\t2');
      expect(r.lines.map((l) => l.cells.qty.state)).toEqual(['ERROR', 'LOOK']);
      expect(r.checks.filter((c) => c.code === 'BR_QTY_IS_HSN')).toEqual([{ code: 'BR_QTY_IS_HSN', level: 'ERROR', lineNo: 1, cells: ['qty'], message: 'Line 1: the quantity 100630 is the HSN of the item. The columns were not copied as they stand in the saved layout.' }]);
    });
    it('with headings nothing of this is said', async () => {
      const r = await paste('Item name\tQty\tRate\nZT Rice 5 kg\t2\t10', {});
      expect([r.lines[0].cells.qty.state, r.lines[0].cells.rate.state]).toEqual(['OK', 'OK']);
      expect(codes(r)).not.toContain('BR_PASTED_BY_LAYOUT');
    });
    it('all columns from A on, the first of them not taught', async () => expect(values(await paste('1\tZT Rice 5 kg\t2\t9\t10\n2\tZT Oil 1 l\t1\t\t20'))).toEqual([['ZT Rice 5 kg', 2, 10], ['ZT Oil 1 l', 1, 20]]));
    it.each([['other columns', 'a\t1\t2\t3\t4\t5'], ['the taught ones alone, which are no neighbours', 'ZT Rice 5 kg\t2\t10'], ['the order does not fit', '1\tZT Rice 5 kg\t10\n2\tZT Oil 1 l\t20']])('%s: refused as before', async (_n, text) =>
      expect(await refusal(() => paste(text))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_PASTE_EMPTY' }));
    it('no taught layout: refused', async () => expect(await refusal(() => paste('ZT Rice 5 kg\t2\t10', {}))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_PASTE_EMPTY' }));
  });
  it('nothing or too much is refused before the queue', async () => {
    const t = build(), run = jest.spyOn((t.service as unknown as { queue: { run: () => unknown } }).queue, 'run');
    for (const over of [{}, { pasted: ' ' }, { pasted: 'a\t'.repeat(600000) }]) await refusal(() => t.service.parse(dto(over)));
    expect(run).not.toHaveBeenCalled();
  });
  it('more than 1 MB', async () => expect(await refusal(() => build().service.parse(dto({ pasted: 'a\t'.repeat(600000) })))).toEqual({ status: 413, code: 'PUR_BILL_SHEET_FILE_TOO_BIG' }));
  it('no file at all; a file that is none', async () => {
    expect(await refusal(() => build().service.parse(dto()))).toEqual({ status: 400, code: 'PUR_BILL_SHEET_FILE_MISSING' });
    expect(await refusal(() => build().service.parse(dto(), { buffer: zip({ 'a.txt': 'x' }) }))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_UNREADABLE' });
  });
});

describe('charges', () => {
  it('a line the sheet names a charge: named by the pick of his PDF, never marked', async () => {
    const id = '385cc2f6-7517-47d1-8008-03e06315882b';
    const r = await build({ picks: [{ name: 'Freight', chargeId: id }], charges: [{ id, name: 'Lorry freight' }] }).service.parse(dto(), await one([['ZT Rice 5 kg', 2, 100, 5, 200], ['Freight', null, null, null, 50]]));
    if (r.charges.length) expect(r.charges[0]).toMatchObject({ chargeId: id, how: 'TAUGHT', marked: false, drawn: false });
    expect(r.lines).toHaveLength(1);
    expect(r.charges).toHaveLength(1);
  });
});

describe('template', () => {
  it('empty without a supplier; with his name and usual items otherwise', async () => {
    const t = build({ usual: [{ code: 'I-1', barcode: '0890100000001', name: 'ZT Rice 5 kg', hsn: '0100630', unit: 'Numbers', gst: D(5), mrp: D(120), last_rate: D(99.5), last_bought: '2026-12-01' }] });
    expect((await t.service.template(CO)).fileName).toBe('purchase-bill-template.xlsx');
    expect(t.seen).toEqual([]);
    const f = await t.service.template(CO, SUP);
    expect(f.fileName).toBe('purchase-bill-template-Demo-Traders.xlsx');
    const all = (await readSheetFile(f.bytes)).sheets[0].rows.flat().map((c) => c?.t);
    expect(all).toEqual(expect.arrayContaining(['Demo Traders', 'I-1', '0890100000001', '0100630', '99.5', '01-12-2026']));
    expect(await refusal(() => t.service.template(CO, '01a2aaaa-0000-7000-8000-0000000000ff'))).toMatchObject({ status: 404 });
  });
});
