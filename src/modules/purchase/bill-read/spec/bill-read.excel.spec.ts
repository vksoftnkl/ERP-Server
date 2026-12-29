import * as ExcelJS from 'exceljs';
import * as JSZip from 'jszip';
import type { BadRequestException } from '@nestjs/common';
import { createHouseValidationPipe } from 'src/common/validation/house-validation';
import { BR_EXCEL_SAYS, billExcelName, billExcelSums, writeBillExcel } from '../bill-read.excel';
import { BillExcelDto, type BrExcelCell, type BrExcelLine } from '../bill-read.excel.dto';
import { parseBill } from '../bill-read.parser';

// Save as Excel — the request (VALIDATION_BILL_EXCEL) and the file, opened again with exceljs. Made-up supplier and items.
const ok = <V extends string | number>(value: V | null, state: BrExcelCell['state'] = 'OK') => ({ value, state });
const line = (name: string, hsn: string, qty: number, unit: string, rate: number, gst: number, amount: number): BrExcelLine =>
  ({ cells: { name: ok(name), hsn: ok(hsn), qty: ok(qty), unit: ok(unit), rate: ok(rate), gst: ok(gst), amount: ok(amount) }, note: null });
/** The bill of the approved picture. */
const bill = (over: Partial<BillExcelDto> = {}): BillExcelDto => {
  const lines = [line('ZT Basmati Rice 5 kg', '100630', 20, 'BAG', 412.5, 5, 8250), line('ZT Coconut Oil 1 L', '151319', 24, 'PCS', 210, 5, 5040),
    line('ZT Sandal Soap 125 g', '340111', 43, 'PCS', 32.5, 18, 1560), line('ZT Murukku 200 g', '210690', 30, 'PKT', 38, 5, 1140), line('ZT Biscuit 100 g', '190531', 144, 'PCS', 10, 18, 1440)];
  for (const k of ['qty', 'rate', 'amount'] as const) lines[2].cells[k]!.state = 'ERROR';
  lines[2].note = '43 x 32.50 is 1397.50, the bill says 1560.00.';
  lines[3].cells.name!.state = 'LOOK';
  return { companyId: '01a2aaaa-0000-7000-8000-0000000000c0', pageSource: 'OCR', supplier: { name: 'ZT Sample Traders', gstin: '33AAAAA0000A1Z5' },
    header: { billNo: ok('ZT/26-27/1184'), billDate: ok('2026-12-26'), total: ok(18810), tax: ok(1279.5), roundOff: ok(0.5) },
    lines, charges: [{ name: 'Freight charges', amount: ok(100), note: null }], ...over };
};
const open = async (b: BillExcelDto) => {
  const { bytes } = await writeBillExcel(b), book = new ExcelJS.Workbook();
  await book.xlsx.load(bytes as unknown as ArrayBuffer);
  const s = book.getWorksheet('Bill')!, titles = (s.getRow(8).values as string[]).slice(1);
  const col = (title: string) => titles.indexOf(title) + 1;
  const rowOf = (label: string) => { for (let r = 9; r <= s.rowCount; r++) if (s.getCell(r, 2).value === label) return r; return 0; };
  /** A formula and its saved result as they stand in the file: exceljs drops a result of 0 when it reads. */
  const xml = await (await JSZip.loadAsync(bytes)).file('xl/worksheets/sheet1.xml')!.async('string');
  const saved = (address: string) => { const m = new RegExp(`<c r="${address}"[^>]*><f>([^<]*)</f><v>([^<]*)</v>`).exec(xml); return { formula: m?.[1], v: m?.[2] }; };
  return { s, titles, saved, at: (r: number, title: string) => s.getCell(r, col(title)), sum: (label: string) => s.getCell(rowOf(label), col('Amount')), rowOf };
};
const fillOf = (c: ExcelJS.Cell) => (c.fill as ExcelJS.FillPattern | undefined)?.fgColor?.argb;
const RED = 'FFFECACA', AMBER = 'FFFEF3C7';

/** Amounts with the GST in them: 1,050 at 5 % and 2,360 at 18 % hold 50 + 360 = 410. A charge: [its amount, the GST in it]. */
const withGst = (charge?: [number, number]) => (b: BillExcelDto): void => {
  b.lines = [line('ZT Rice', '1006', 10, 'BAG', 105, 5, 1050), line('ZT Soap', '3401', 20, 'PCS', 118, 18, 2360)];
  b.charges = charge ? [{ name: 'Freight charges', amount: ok(charge[0]), note: null }] : [];
  b.header.tax = ok(410 + (charge?.[1] ?? 0));
  b.header.roundOff = ok<number>(null);
  b.header.total = ok(3410 + (charge?.[0] ?? 0));
};

const noGstBill = (b: BillExcelDto): void => { withGst()(b); b.header.tax = ok<number>(null); b.lines.forEach((l) => { l.cells.gst = null; }); };

describe('Save as Excel: the file', () => {
  it('is the approved picture: top part, headings, lines, charge, sums and check row', async () => {
    const { s, titles, at, sum, rowOf, saved } = await open(bill());
    expect(s.getCell('A1').value).toBe('Purchase bill read by NexERP 1');
    expect([2, 3, 4, 5, 6].map((r) => [s.getCell(r, 1).value, s.getCell(r, 3).value])).toEqual([['Supplier', 'ZT Sample Traders'], ['Supplier GSTIN', '33AAAAA0000A1Z5'],
      ['Bill no', 'ZT/26-27/1184'], ['Bill date', new Date('2026-12-26T00:00:00Z')], ['Bill total', 18810]]);
    expect(s.getCell('C5').numFmt).toBe('dd-mm-yyyy');
    expect(titles).toEqual(['Sl no', 'Item name', 'HSN', 'Qty', 'Unit', 'Rate', 'GST %', 'Amount', 'Please check']);
    expect((s.getRow(9).values as unknown[]).slice(1, 9)).toEqual([1, 'ZT Basmati Rice 5 kg', '100630', 20, 'BAG', 412.5, 5, 8250]);
    expect(s.views[0]).toMatchObject({ state: 'frozen', xSplit: 3, ySplit: 8 });
    expect([s.getCell('B14').value, s.getCell('H14').value, s.getCell('A14').value, s.getCell('D14').value]).toEqual(['Freight charges', 100, null, null]);
    expect(s.getRow(15).hasValues).toBe(false);
    expect(['Taxable value', 'Total GST', 'Round off', 'Total', 'Bill total', 'Difference'].map(rowOf)).toEqual([16, 17, 18, 19, 20, 21]);
    expect(sum('Taxable value').value).toEqual({ formula: 'SUM(H9:H15)', result: 17530 });
    expect(sum('Total GST').value).toBe(1279.5);
    expect(sum('Round off').value).toBe(0.5);
    expect(sum('Total').value).toEqual({ formula: 'SUM(H16:H18)-IF(IFERROR(AND(C6<>"",ROUND(ABS(SUM(H16,H18)-C6),2)<=0.02,ROUND(ABS(SUMPRODUCT(H9:H15,G9:G15/(100+G9:G15))-H17),4)<=0.15,'
      + 'NOT(ROUND(ABS(SUMPRODUCT(H9:H15,G9:G15)/100-H17),4)<=0.15)),FALSE),H17,0)', result: 18810 });
    expect(sum('Bill total').value).toEqual({ formula: 'IF(C6="","",C6)', result: 18810 });
    expect(saved('H21')).toEqual({ formula: 'ROUND(H19-N(H20),2)', v: '0' });
    expect(at(21, 'Please check').value).toMatchObject({ result: BR_EXCEL_SAYS.ok });
  });
  it('colours by state only, and says why beside it', async () => {
    const { at } = await open(bill());
    expect(['Item name', 'Qty', 'Rate', 'Amount', 'GST %'].map((t) => fillOf(at(11, t)))).toEqual([undefined, RED, RED, RED, undefined]);
    expect(at(11, 'Please check').value).toBe('43 x 32.50 is 1397.50, the bill says 1560.00.');
    expect(fillOf(at(12, 'Item name'))).toBe(AMBER);
    expect(at(12, 'Please check').value).toBe(BR_EXCEL_SAYS.lookName);
    expect(at(9, 'Please check').value).toBeNull();
    // a name on a PDF with real text: amber only says that the item is not in our list
    const pdf = await open(bill({ pageSource: 'PDF_TEXT' }));
    expect(fillOf(pdf.at(12, 'Item name'))).toBeUndefined();
    expect(pdf.at(12, 'Please check').value).toBeNull();
  });
  it('puts the reasons of the top part and of the sums in cell notes', async () => {
    const b = bill();
    b.header.billNo = { value: null, state: 'ERROR' };
    b.header.billDate = { value: '2026-12-26', state: 'LOOK', note: 'The bill date is in the future.' };
    b.supplier = { name: null, gstin: '33AAAAA0000A1Z0', gstinState: 'LOOK', gstinNote: 'Its check digit is wrong.' };
    b.header.tax.state = 'LOOK';
    const { s, sum } = await open(b);
    const note = (c: ExcelJS.Cell) => (typeof c.note === 'string' ? c.note : (c.note?.texts ?? []).map((t) => t.text).join(''));
    expect(['C2', 'C3', 'C4', 'C5', 'C6'].map((a) => fillOf(s.getCell(a)))).toEqual([RED, AMBER, RED, AMBER, undefined]);
    expect(['C2', 'C3', 'C4', 'C5'].map((a) => note(s.getCell(a)))).toEqual([BR_EXCEL_SAYS.unread, 'Its check digit is wrong.', BR_EXCEL_SAYS.unread, 'The bill date is in the future.']);
    expect([s.getCell('C2').value, s.getCell('C4').value]).toEqual([null, null]);
    expect([fillOf(sum('Total GST')), note(sum('Total GST'))]).toEqual([AMBER, BR_EXCEL_SAYS.lookThis]);
  });
  describe('the reason in D, beside a doubtful value of the top part', () => {
    const topCells = (s: ExcelJS.Worksheet, col: string) => [2, 3, 4, 5, 6].map((r) => s.getCell(`${col}${r}`).value);
    const none = [null, null, null, null, null];
    const noteOf = (c: ExcelJS.Cell) => (typeof c.note === 'string' ? c.note : (c.note?.texts ?? []).map((t) => t.text).join(''));
    it.each<[string, number, (b: BillExcelDto, state: 'LOOK' | 'ERROR', note: string | null) => void]>([
      ['GSTIN', 3, (b, gstinState, gstinNote) => { Object.assign(b.supplier, { gstinState, gstinNote }); }],
      ['bill no', 4, (b, state, note) => { Object.assign(b.header.billNo, { state, note }); }],
      ['bill date', 5, (b, state, note) => { Object.assign(b.header.billDate, { state, note }); }],
      ['bill total', 6, (b, state, note) => { Object.assign(b.header.total, { state, note }); }],
    ])('%s: D%i only, for LOOK and for ERROR, the words of the cell note', async (_name, row, change) => {
      for (const [state, note, want] of [['LOOK', 'ZT look here.', 'ZT look here.'], ['ERROR', 'ZT wrong.', 'ZT wrong.'], ['LOOK', null, BR_EXCEL_SAYS.lookThis]] as const) {
        const b = bill();
        change(b, state, note);
        const { s, saved } = await open(b);
        expect(topCells(s, 'D')).toEqual(none.map((_, i) => (i + 2 === row ? want : null)));
        expect([noteOf(s.getCell(row, 3)), fillOf(s.getCell(row, 3)), s.getCell(row, 4).numFmt, fillOf(s.getCell(row, 4))]).toEqual([want, state === 'LOOK' ? AMBER : RED, '@', undefined]);
        expect(['E', 'F', 'G', 'H', 'I'].map((c) => topCells(s, c))).toEqual(Array(5).fill(none));
        expect([s.getColumn(4).width, s.getCell('C6').value, saved('H21').v]).toEqual([10, 18810, '0']);
      }
    });
    it('is empty when all is sure, also with a note, and when only the supplier was not read', async () => {
      const b = bill();
      expect(topCells((await open(b)).s, 'D')).toEqual(none);
      b.supplier.name = null;
      b.header.billNo.note = 'Confirmed.';
      expect(topCells((await open(b)).s, 'D')).toEqual(none);
    });
    it('says that a value was not read', async () => {
      const b = bill();
      b.header.total = ok<number>(null, 'ERROR');
      expect(topCells((await open(b)).s, 'D')).toEqual([null, null, null, null, BR_EXCEL_SAYS.unread]);
    });
    it('is one line of at most 100 letters; the note keeps the whole reason', async () => {
      const b = bill(), long = `${'The bill number may be wrong. '.repeat(5)}End.`;
      Object.assign(b.header.billNo, { state: 'LOOK', note: long.replace('may', '\n may') });
      Object.assign(b.header.billDate, { state: 'LOOK', note: 'x'.repeat(200) });
      Object.assign(b.header.total, { state: 'LOOK', note: 'y'.repeat(100) });
      const { s } = await open(b);
      expect(s.getCell('D4').value).toBe('The bill number may be wrong. The bill number may be wrong. The bill number may be wrong. The...');
      expect(noteOf(s.getCell('C4'))).toBe(long);
      expect([s.getCell('D5').value, s.getCell('D6').value]).toEqual([`${'x'.repeat(97)}...`, 'y'.repeat(100)]);
      expect(s.getCell('D4').alignment?.wrapText).toBeFalsy();
    });
    it('keeps a reason like a formula a text', async () => {
      const b = bill();
      Object.assign(b.header.total, { state: 'LOOK', note: '=1+1' });
      const { s, saved } = await open(b);
      expect(s.getCell('D6').value).toBe("'=1+1");
      expect(saved('H21')).toEqual({ formula: 'ROUND(H19-N(H20),2)', v: '0' });
    });
  });
  it('gives a column to what the bill has, in its place, and keeps every type', async () => {
    const b = bill();
    Object.assign(b.lines[0].cells, { free: ok(2), disc: ok(2.5), mrp: ok(520), code: ok('007'), barcode: ok('0890123456789'), batch: ok('B-01'), expiry: ok('2027-02') });
    b.lines[1].cells.expiry = ok('2028-02-10');
    const { titles, at, sum } = await open(b);
    expect(titles).toEqual(['Sl no', 'Item name', 'HSN', 'Qty', 'Free', 'Unit', 'Rate', 'Disc %', 'GST %', 'Amount', 'MRP', 'Supplier item code', 'Barcode', 'Batch', 'Expiry', 'Please check']);
    expect(['Free', 'Disc %', 'MRP', 'Supplier item code', 'Barcode', 'Batch', 'Expiry'].map((t) => at(9, t).value)).toEqual([2, 2.5, 520, '007', '0890123456789', 'B-01', new Date('2027-02-28T00:00:00Z')]);
    expect(at(10, 'Expiry').value).toEqual(new Date('2028-02-10T00:00:00Z'));
    expect(['HSN', 'Supplier item code', 'Barcode', 'Batch'].map((t) => at(9, t).numFmt)).toEqual(['@', '@', '@', '@']);
    expect(sum('Taxable value').value).toEqual({ formula: 'SUM(J9:J15)', result: 17530 });
    // the column is on the bill, nothing in it on any line: no column
    b.lines.forEach((l) => { l.cells = { ...l.cells, free: ok<number>(null) }; });
    expect((await open(b)).titles).not.toContain('Free');
  });
  it.each(['=1+1', '+91 98', '-5 off', '@SUM(A1)', ' =HYPERLINK("x")', '\t=1'])('keeps %j a text', async (text) => {
    const b = bill();
    b.supplier.name = b.header.billNo.value = b.charges[0].name = b.lines[0].note = text;
    for (const k of ['name', 'hsn', 'unit', 'code', 'barcode', 'batch'] as const) b.lines[0].cells[k] = ok(text);
    const { s, at } = await open(b), want = `'${text.trim()}`;
    expect(['C2', 'C4', 'B14'].map((a) => s.getCell(a).value)).toEqual([want, want, want]);
    expect(['Item name', 'HSN', 'Unit', 'Supplier item code', 'Barcode', 'Batch', 'Please check'].map((t) => at(9, t).value)).toEqual(Array(7).fill(want));
  });
  it('takes control and broken characters out, keeps Tamil, cuts at 300 and 500', async () => {
    const b = bill();
    b.lines[0].cells.name = ok('ZT\u0000 அரிசி\u0007\n5 kg\ud800\uffff');
    b.lines[1].cells.name = ok('a'.repeat(299) + '\u{1F600}z');
    b.lines[0].note = 'n'.repeat(600);
    const { at } = await open(b);
    expect(at(9, 'Item name').value).toBe('ZT அரிசி 5 kg');
    expect(at(10, 'Item name').value).toBe('a'.repeat(299));
    expect(at(9, 'Please check').value).toBe('n'.repeat(500));
  });
  it('leaves an unread figure empty and red, and sums the rest', async () => {
    const b = bill();
    b.lines[2].cells.amount = ok<number>(null, 'ERROR');
    const { at, sum, saved } = await open(b);
    expect([at(11, 'Amount').value, fillOf(at(11, 'Amount'))]).toEqual([null, RED]);
    expect(sum('Taxable value').value).toMatchObject({ result: 15970 });
    expect(saved(sum('Difference').address).v).toBe('-1560');
  });
  it.each<[string, (b: BillExcelDto) => void, string, number, boolean]>([
    // the picture's bill has its GST on top: 17,530.50 is its taxable value, taken for the total
    ['the taxable value taken as the total', (b) => { b.header.total.value = 17530.5; }, BR_EXCEL_SAYS.maybeWithGst, 1279.5, false],
    ['the GST is in the amounts, proved by the GST %', withGst(), BR_EXCEL_SAYS.ok, 0, true],
    ['the GST is in the amounts, a charge without GST too', withGst([100, 0]), BR_EXCEL_SAYS.ok, 0, true],
    ['the GST is in the amounts and in the freight: not proved', withGst([118, 18]), BR_EXCEL_SAYS.maybeWithGst, 428, false],
    ['the GST is in the amounts, a line without GST %: not proved', (b) => { withGst()(b); b.lines[1].cells.gst = ok<number>(null); }, BR_EXCEL_SAYS.maybeWithGst, 410, false],
    ['no GST on the bill at all', (b) => { withGst()(b); b.header.tax = ok<number>(null); b.lines.forEach((l) => { l.cells.gst = null; }); }, BR_EXCEL_SAYS.ok, 0, true],
    ['no GST read, all lines at 0 %', (b) => { withGst()(b); b.header.tax = ok<number>(null); b.lines.forEach((l) => { l.cells.gst = ok(0); }); }, BR_EXCEL_SAYS.ok, 0, true],
    ['a GST printed but not read, no GST column', (b) => { noGstBill(b); b.header.tax = ok<number>(null, 'ERROR'); }, BR_EXCEL_SAYS.noGst, 0, false],
    ['a GST of null for a look, no GST column', (b) => { noGstBill(b); b.header.tax = ok<number>(null, 'LOOK'); }, BR_EXCEL_SAYS.noGst, 0, false],
    ['no GST figure, the GST % of the lines printed but not read', (b) => { noGstBill(b); b.lines.forEach((l) => { l.cells.gst = ok<number>(null, 'ERROR'); }); }, BR_EXCEL_SAYS.noGst, 0, false],
    ['no GST figure, the GST % of one line not read', (b) => { noGstBill(b); b.lines.forEach((l) => { l.cells.gst = ok(0); }); b.lines[1].cells.gst = ok<number>(null, 'ERROR'); }, BR_EXCEL_SAYS.noGst, 0, false],
    ['a GST of 0 for a look, a line at 18 %', (b) => { withGst()(b); b.header.tax = ok(0, 'LOOK'); }, BR_EXCEL_SAYS.maybeWithGst, 0, false],
    ['a sure GST of 0, a line at 18 %', (b) => { withGst()(b); b.header.tax = ok(0); }, BR_EXCEL_SAYS.maybeWithGst, 0, false],
    ['a GST of 0 for a look, no GST column', (b) => { noGstBill(b); b.header.tax = ok(0, 'LOOK'); }, BR_EXCEL_SAYS.maybeWithGst, 0, false],
    ['a sure GST of 0, no GST column', (b) => { noGstBill(b); b.header.tax = ok(0); }, BR_EXCEL_SAYS.ok, 0, true],
    ['the GST not read while lines have a GST %', (b) => { withGst()(b); b.header.tax = ok<number>(null); }, BR_EXCEL_SAYS.noGst, 0, false],
    ['a wrong total', (b) => { b.header.total.value = 19000; }, BR_EXCEL_SAYS.wrong, -190, false],
    ['no total', (b) => { b.header.total = ok<number>(null, 'ERROR'); }, BR_EXCEL_SAYS.noTotal, 18810, false],
    ['no GST read', (b) => { b.header.tax = ok<number>(null); }, BR_EXCEL_SAYS.noGst, -1279.5, false],
    ['a round off below 0', (b) => { b.header.roundOff.value = -0.5; b.header.total.value = 18809; }, BR_EXCEL_SAYS.ok, 0, false],
    ['no round off, 2 paise away', (b) => { b.header.roundOff.value = null; b.header.total.value = 18809.52; }, BR_EXCEL_SAYS.ok, -0.02, false],
    ['3 paise away', (b) => { b.header.total.value = 18810.03; }, BR_EXCEL_SAYS.wrong, -0.03, false],
  ])('checks the bill: %s', async (_name, change, says, difference, included) => {
    const b = bill();
    change(b);
    const { sum, rowOf, at, saved } = await open(b);
    expect(at(rowOf('Difference'), 'Please check').value).toMatchObject({ result: says });
    expect(saved(sum('Difference').address).v).toBe(String(difference));
    expect([rowOf('Sub total') > 0, rowOf('Taxable value') > 0, rowOf('Total GST') > 0]).toEqual([included, !included, !included]);
  });
  // the sheet decides again when C6 is typed; the formulas were worked out in LibreOffice (29-12), here they are kept as they were
  it('total not read: the check row can tell amounts with GST in them, once C6 is typed', async () => {
    const b = bill();
    b.header.total = ok<number>(null, 'ERROR');
    const { sum, at } = await open(b);
    expect((sum('Total').value as ExcelJS.CellFormulaValue).formula).toContain('ROUND(ABS(SUM(H16,H18)-C6),2)<=0.02');
    const T = BR_EXCEL_SAYS;
    expect(at(21, 'Please check').value).toEqual({ result: T.noTotal, formula: `IF(C6="","${T.noTotal}",IF(ROUND(ABS(SUM(H16,H18)-C6),2)<=0.02,`
      + `IF(H17="",IF(COUNTA(G9:G15)=COUNTIF(G9:G15,0),"${T.ok}","${T.noGst}"),IF(H17=0,IF(COUNTA(G9:G15)=COUNTIF(G9:G15,0),"${T.ok}","${T.maybeWithGst}"),`
      + `IF(ROUND(H19-SUM(H16:H18),2)<>0,"${T.okWithGst}","${T.maybeWithGst}"))),IF(ABS(H21)<=0.02,"${T.ok}",IF(H17="","${T.noGst}","${T.wrong}"))))` });
  });
  it('what the sheet cannot see is in its formula: an unread GST is never "no GST", typed or not', async () => {
    const formulaOf = async (change: (b: BillExcelDto) => void) => { const b = bill(); noGstBill(b); b.header.total = ok<number>(null, 'ERROR'); change(b); const { at, rowOf } = await open(b); return (at(rowOf('Difference'), 'Please check').value as ExcelJS.CellFormulaValue).formula; };
    expect(await formulaOf(() => undefined)).toContain('IF(H13="",IF(COUNTA(');
    expect(await formulaOf((b) => { b.header.tax = ok<number>(null, 'ERROR'); })).toContain(`IF(H13="","${BR_EXCEL_SAYS.noGst}",`);
    expect(await formulaOf((b) => { b.lines[0].cells.gst = ok<number>(null, 'ERROR'); })).toContain(`IF(H13="","${BR_EXCEL_SAYS.noGst}",`);
    expect(await formulaOf((b) => { b.header.tax = ok(0, 'LOOK'); })).toContain(`IF(H13=0,"${BR_EXCEL_SAYS.maybeWithGst}",`);
  });
  it('the reading of a bill that prints no GST says so (tax null, OK): the file is OK', () => {
    const word = (t: string, x: number, y: number) => ({ t, x, y, w: t.length * 6, h: 10, c: 100 });
    const row = (y: number, cells: [number, string][]) => cells.map(([x, t]) => word(t, x, y));
    const words = [...row(100, [[20, 'Sl'], [50, 'Description'], [250, 'HSN'], [320, 'Qty'], [380, 'Rate'], [500, 'Amount']]), ...row(120, [[20, '1'], [50, 'Button'], [250, '9606'], [320, '10'], [380, '60.00'], [500, '600.00']]),
      ...row(140, [[20, '2'], [50, 'Zip'], [250, '9607'], [320, '20'], [380, '20.00'], [500, '400.00']]), ...row(200, [[300, 'Total'], [500, '1000.00']])];
    const { header, lines } = parseBill([{ source: 'PDF_TEXT', width: 600, height: 800, words }]);
    expect(header.tax).toMatchObject({ value: null, state: 'OK' });
    expect(billExcelSums({ header: header as unknown as BillExcelDto['header'], lines: lines as unknown as BrExcelLine[], charges: [] })).toMatchObject({ included: true, says: BR_EXCEL_SAYS.ok });
  });
  it('adds exactly: 0.1 ten times is 1', () => {
    const lines = Array.from({ length: 10 }, () => ({ cells: { amount: ok(0.1) } }));
    expect(billExcelSums({ header: bill().header, lines, charges: [] }).lines.toNumber()).toBe(1);
  });
  it('names the file after supplier and bill no', () => {
    expect(billExcelName('ZT Sample Traders', 'ZT/26-27/1184')).toBe('ZT-Sample-Traders-ZT-26-27-1184.xlsx');
    expect(billExcelName('அரிசி கடை', '12"\r\nX: 1')).toBe('12-X-1.xlsx');
    expect(billExcelName('../..\\x', null)).toBe('x.xlsx');
    expect(billExcelName(null, null)).toBe('bill.xlsx');
  });
  it.each([['CON', null, 'bill-CON'], ['aux.', null, 'bill-aux'], [null, 'COM1', 'bill-COM1'], ['LPT9.A', '7', 'bill-LPT9.A-7'], ['CON', '7', 'CON-7'], ['Consul', null, 'Consul'], ['COM10', null, 'COM10']])(
    'keeps the file name of %s / %s one that Windows can save', (supplier, billNo, name) => {
    expect(billExcelName(supplier, billNo)).toBe(`${name}.xlsx`);
  });
});

describe('Save as Excel: the request', () => {
  const pipe = createHouseValidationPipe();
  const send = async (body: unknown) => {
    try { return { dto: (await pipe.transform(body, { type: 'body', metatype: BillExcelDto })) as BillExcelDto }; }
    catch (e) { return { error: ((e as BadRequestException).getResponse() as { errors: { field: string; code: string; message: string }[] }).errors[0] }; }
  };
  const raw = (change: (b: any) => void = () => undefined) => { const b = JSON.parse(JSON.stringify(bill())); change(b); return b; };

  it('takes the bill and leaves its values as sent', async () => expect((await send(raw())).dto).toEqual(raw()));
  it('takes 1,000 lines and writes them', async () => {
    const { dto } = await send(raw((b) => { b.lines = Array.from({ length: 1000 }, () => b.lines[0]); }));
    expect((await open(dto!)).at(1008, 'Sl no').value).toBe(1000);
  });
  it.each<[string, string, (b: any) => void]>([
    ['no lines', 'lines', (b) => { b.lines = []; }],
    ['lines missing', 'lines', (b) => { delete b.lines; }],
    ['1,001 lines', 'lines', (b) => { b.lines = Array.from({ length: 1001 }, () => b.lines[0]); }],
    ['an unknown line cell', 'lines', (b) => { b.lines[0].cells.colour = { value: 'x', state: 'OK' }; }],
    ['the raw of parse', 'lines', (b) => { b.lines[0].cells.qty.raw = '20'; }],
    ['an unknown state', 'lines', (b) => { b.lines[0].cells.qty.state = 'GREEN'; }],
    ['a figure as text', 'lines', (b) => { b.lines[0].cells.qty.value = '=1+1'; }],
    ['a barcode as a number', 'lines', (b) => { b.lines[0].cells.barcode = { value: 890, state: 'OK' }; }],
    ['a month 13', 'lines', (b) => { b.lines[0].cells.expiry = { value: '2027-13', state: 'OK' }; }],
    ['a note that is no text', 'lines', (b) => { b.lines[0].note = { formula: '1' }; }],
    ['31 February', 'header', (b) => { b.header.billDate.value = '2026-02-31'; }],
    ['no round off key', 'header', (b) => { delete b.header.roundOff; }],
    ['an unknown header key', 'header', (b) => { b.header.irn = b.header.billNo; }],
    ['a total that is too big', 'header', (b) => { b.header.total.value = 1e13; }],
    ['no supplier', 'supplier', (b) => { b.supplier = null; }],
    ['a charge without an amount', 'charges', (b) => { delete b.charges[0].amount; }],
    ['no charges list', 'charges', (b) => { delete b.charges; }],
  ])('refuses %s', async (_name, field, change) => expect((await send(raw(change))).error).toMatchObject({ field, code: 'VALIDATION_BILL_EXCEL' }));
  it('refuses an unknown key, another source and a company that is no id by their own codes', async () => {
    expect((await send(raw((b) => { b.branchId = 'x'; }))).error).toMatchObject({ field: 'branchId', code: 'VALIDATION_WHITELIST' });
    expect((await send(raw((b) => { b.pageSource = 'FAX'; }))).error).toMatchObject({ field: 'pageSource', code: 'VALIDATION_IS_IN' });
    expect((await send(raw((b) => { b.companyId = '1'; }))).error).toMatchObject({ field: 'companyId', code: 'VALIDATION_IS_UUID' });
  });
});
