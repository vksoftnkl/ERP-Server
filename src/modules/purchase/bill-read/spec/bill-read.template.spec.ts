import * as ExcelJS from 'exceljs';
import { readBillSheet } from '../bill-read.sheet';
import { readSheetFile } from '../bill-read.sheet-file';
import { BR_TEMPLATE_COLUMNS, escapeFormula, templateVersion, unescapeFormula, writeBillTemplate, type BrTemplateItem } from '../bill-read.template';
import { GSTIN, refusal } from './sheet-maker';

const item = (name: string, rest: Partial<BrTemplateItem> = {}): BrTemplateItem => ({ code: 'D101', barcode: '0890000000017', name, hsn: '01012100', unit: 'PCS', gst: '5.00', mrp: 45, lastRate: '31.750000', lastBought: '2026-11-18', ...rest });
async function change(buffer: Buffer, edit: (ws: ExcelJS.Worksheet, wb: ExcelJS.Workbook) => void): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
  edit(wb.getWorksheet('Bill')!, wb);
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const set = (ws: ExcelJS.Worksheet, values: Record<string, ExcelJS.CellValue>) => Object.entries(values).forEach(([at, v]) => { ws.getCell(at).value = v; });
const parse = async (b: Buffer, name = 'x.xlsx') => readBillSheet(await readSheetFile(b, name));
const FILLED = { C4: 'SMP/425', C5: new Date(Date.UTC(2026, 11, 28)), C6: 210 };
/** The Bill sheet as Excel saves it as .csv. */
async function csv(buffer: Buffer, separator = ','): Promise<Buffer> {
  const { sheets } = await readSheetFile(buffer);
  return Buffer.from(sheets[0].rows.map((r) => Array.from({ length: 17 }, (_, c) => (r[c]?.t ?? '')).map((t) => (/[",;\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t)).join(separator)).join('\r\n'));
}

describe('the template', () => {
  it('empty: our marker, 15 headings on row 8, no Last columns, and it reads back as ours without a question', async () => {
    const buffer = await writeBillTemplate();
    const { sheets } = await readSheetFile(buffer);
    expect(sheets.map((s) => s.name)).toEqual(['Bill', 'How to fill']);
    expect(templateVersion(sheets[0].rows[0][0]?.t)).toBe(2);
    expect(sheets[0].rows[7].map((c) => c?.t)).toEqual(['Item code', 'Barcode', 'Item name', 'HSN Code', 'Unit', 'Qty *', 'Free', 'Rate without GST', 'Rate with GST', 'Disc %', 'Scheme Disc %', 'GST %', 'MRP', 'Batch', 'Expiry']);
    const p = await parse(buffer);
    expect(p).toMatchObject({ template: true, needSheet: false, layoutUsed: 'TEMPLATE', lines: [], detectedLayout: null });
    expect(p.sheet.names.map((n) => n.name)).toEqual(['Bill']);
  });
  it('with a supplier and his usual items: the lines without a quantity are left out and counted', async () => {
    const buffer = await writeBillTemplate({ supplier: { name: 'Sample Traders', gstin: GSTIN }, items: [item('Demo Rice'), item('Demo Oil', { code: null, barcode: null, lastBought: null }), item('Demo Soap')] });
    const p = await parse(await change(buffer, (ws) => set(ws, { ...FILLED, F10: 20, H10: 10, G10: 2, O10: new Date(Date.UTC(2027, 5, 30)), N10: 'B-26' })));
    expect(p.lines).toHaveLength(1);
    expect(Object.fromEntries(Object.entries(p.lines[0].cells).map(([k, c]) => [k, c?.value ?? null]))).toEqual({ name: 'Demo Oil', code: null, barcode: null, hsn: '01012100', qty: 20, free: 2, unit: 'PCS', mrp: 45, rate: 10, disc: null, gst: 5, batch: 'B-26', expiry: '2027-06-30', amount: null, sch: null });
    expect(p.sheet.leftOut).toEqual({ noQty: 2, totals: 0 });
    expect([p.header.billNo.value, p.header.billDate.value, p.header.total.value, p.supplierName?.name, p.gstins[0].value]).toEqual(['SMP/425', '2026-12-28', 210, 'SAMPLE TRADERS', GSTIN]);
    expect(p.checks).toEqual([]);
    expect(p.sheet.columns.filter((c) => c.meaning === 'other').map((c) => c.heading)).toEqual(['Last rate', 'Last bought']);
  });
  it.each([['Round Off Cutter'], ['Less Sugar Jam'], ['Packing Tape'], ['Courier Bag'], ['Colgate Total'], ['Total'], ['Freight Charges'], ['CGST Book']])('a usual item named "%s" without a quantity is only left out', async (name) => {
    const none = { code: null, barcode: null };
    const items = [item('Demo Rice', none), item(name, none), item('Demo Oil', none), item('Demo Soap', none)];
    const p = await parse(await change(await writeBillTemplate({ items }), (ws) => set(ws, { ...FILLED, C6: 42, F9: 1, H9: 10, F11: 2, H11: 10, F12: 1, H12: 10 })));
    expect(p.lines.map((l) => [l.cells.name?.value, l.charge])).toEqual([['Demo Rice', undefined], ['Demo Oil', undefined], ['Demo Soap', undefined]]);
    expect([p.sheet.leftOut, p.header.roundOff.value, p.header.taxable.value, p.header.tax.value, p.header.total.value, p.checks]).toEqual([{ noQty: 1, totals: 0 }, null, null, null, 42, []]);
    const q = await parse(await change(await writeBillTemplate({ items }), (ws) => set(ws, { ...FILLED, F9: 1, H9: 10, F10: 2, H10: 95 })));
    expect([q.lines.map((l) => l.cells.name?.value), q.checks]).toEqual([['Demo Rice', name], []]);
  });
  it('a bill total left empty is never taken from an item; a rate without a quantity is said; lines after a long gap are read', async () => {
    const p = await parse(await change(await writeBillTemplate({ items: [item('Colgate Total', { code: null, barcode: null }), item('Demo Oil')] }), (ws) => set(ws, { C4: 'B1', C5: FILLED.C5, H9: 95, F10: 1, H10: 10, C60: 'Demo Soap', F60: 1, H60: 5 })));
    expect([p.header.total.value, p.lines.map((l) => l.row)]).toEqual([null, [10, 60]]);
    expect(p.checks.filter((c) => c.code === 'BR_LINE_MISSING').map((c) => c.message)).toEqual(['Row 9 has a rate and no quantity. It was not read.']);
  });
  it('a quantity without a rate is red; the Last rate is never taken for it', async () => {
    const p = await parse(await change(await writeBillTemplate({ items: [item('Demo Rice')] }), (ws) => set(ws, { ...FILLED, F9: 5 })));
    expect(p.lines[0].cells.rate).toMatchObject({ value: null, state: 'ERROR', at: 'H9' });
    expect(p.checks.map((c) => [c.code, c.message])).toEqual([['BR_CELL_UNREAD', 'H9: no rate on this line. Type it from the bill.']]);
  });
  it('the columns may be moved, and optional ones deleted', async () => {
    const p = await parse(await change(await writeBillTemplate(), (ws) => {
      for (let c = 1; c <= 15; c++) ws.getCell(8, c).value = null;
      set(ws, { ...FILLED, A8: 'Qty *', B8: 'Rate without GST *', C8: 'Item name', A9: 21, B9: 10, C9: 'Demo Rice' });
    }));
    expect([p.template, p.lines[0].cells.qty?.value, p.lines[0].cells.rate?.value, p.lines[0].cells.name?.value]).toEqual([true, 21, 10, 'Demo Rice']);
  });
  it.each([[','], [';']])('saved as .csv with %j', async (separator) => {
    const buffer = await change(await writeBillTemplate({ supplier: { name: 'Sample, Traders', gstin: null }, items: [item('Demo Rice')] }), (ws) => set(ws, { ...FILLED, F9: 20, H9: 10 }));
    const p = await parse(await csv(buffer, separator), 'bill.csv');
    expect([p.template, p.lines.length, p.header.billDate.value, p.header.total.value, p.supplierName?.name]).toEqual([true, 1, '2026-12-28', 210, 'SAMPLE, TRADERS']);
    expect(p.lines[0].cells.barcode?.value).toBe('0890000000017');
  });
  it.each<[string, Record<string, ExcelJS.CellValue>]>([['a heading changed', { H8: 'My rate' }], ['both rate headings gone', { H8: null, I8: null }], ['a heading twice', { G8: 'Qty' }], ['a rate heading twice', { H8: 'Rate with GST' }], ['the scheme twice', { J8: 'Scheme Disc %' }], ['a newer template', { A1: 'NexERP purchase bill template 3' }]])('%s is refused', async (_what, edit) => {
    const buffer = await change(await writeBillTemplate(), (ws) => set(ws, edit));
    expect(await refusal(() => parse(buffer))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_TEMPLATE_CHANGED' });
  });
  it('text that starts like a formula is written as text with an apostrophe, and read back as it was', async () => {
    const names = ['=HYPERLINK("http://x","y")', '+91 Pickle', '-5 Star Bar', '@home Soap', ' =1+1'];
    const buffer = await writeBillTemplate({ supplier: { name: '=cmd|x', gstin: null }, items: names.map((n) => item(n, { code: '=1', barcode: '+1', unit: '@' })) });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    wb.eachSheet((ws) => ws.eachRow((row) => row.eachCell((c) => { expect(c.type).not.toBe(ExcelJS.ValueType.Formula); if (typeof c.value === 'string') expect(c.value).not.toMatch(/^\s*[=+\-@]/); })));
    const p = await parse(await change(buffer, (ws) => { for (let r = 9; r < 9 + names.length; r++) set(ws, { [`F${r}`]: 1, [`H${r}`]: 1 }); }));
    expect(p.lines.map((l) => l.cells.name?.value)).toEqual(names.map((n) => n.trim()));
    expect(p.supplierName?.name).toBe('=CMD|X');
  });
  it('escape and back', () => { for (const t of ['=a', '+1', '-', '@x', 'plain', "it's", '10% off']) expect(unescapeFormula(escapeFormula(t))).toBe(t); });
  it('500 usual items at most; every heading is one the reader knows', async () => {
    const { sheets } = await readSheetFile(await writeBillTemplate({ items: Array.from({ length: 510 }, (_, i) => item(`Demo ${i}`)) }));
    expect(sheets[0].used).toBe(1 + 5 + 1 + 500);
    expect(new Set(BR_TEMPLATE_COLUMNS.map((c) => c.meaning)).size).toBe(15);
  });
});
