import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ExcelJS from 'exceljs';
import { BR_SHEET_LIMITS, readSheetFile, type BrSheetFile } from '../bill-read.sheet-file';
import { checkSheetTotal, readBillSheet, sheetHeading, takeGstOut, type BrSheetCell, type BrSheetLayout, type BrSheetParsed } from '../bill-read.sheet';
import type { BrLineKey } from '../bill-read.types';
import { day, E, F, file, grid, GSTIN, HEAD, OUR_GSTIN, refusal, sum, top, xlsx, type V } from './sheet-maker';

const SAMPLE = join(__dirname, 'fixtures-sheet', 'sample-supplier-bill.xlsx');
const codes = (p: BrSheetParsed) => p.checks.map((c) => `${c.code}/${c.level}`);
const val = (p: BrSheetParsed, i: number, k: BrLineKey) => p.lines[i].cells[k]?.value;
const st = (c: BrSheetCell | null | undefined) => [c?.value ?? null, c?.state];
/** A sheet with the usual top, the usual headings and these lines. */
const bill = (lines: V[][], opts: { head?: string[]; total?: V; type?: BrSheetFile['type'] } = {}) => readBillSheet(file([...top(opts.total ?? null), opts.head ?? HEAD, ...lines], {}, opts.type));

describe('the sample file: values above the table, formulas without a result, two sheets', () => {
  it('asks which sheet, and reads nothing before', async () => {
    const p = readBillSheet(await readSheetFile(readFileSync(SAMPLE)));
    expect(p).toMatchObject({ source: 'XLSX', needSheet: true, lines: [], checks: [], sheet: { name: null, names: [{ name: 'Bill', rows: 16 }, { name: 'Item list', rows: 9 }], cells: [] } });
  });
  it('reads 8 lines, the header, and proves the total with GST', async () => {
    const p = readBillSheet(await readSheetFile(readFileSync(SAMPLE)), { sheet: 'bill' });
    expect(p.lines).toHaveLength(8);
    expect(p.sheet).toMatchObject({ name: 'Bill', headRow: 7, firstLine: 8, lastLine: 15, leftOut: { noQty: 0, totals: 2 } });
    expect(p.sheet.columns.map((c) => [c.col, c.meaning])).toEqual([['A', 'sl'], ['B', 'name'], ['C', 'hsn'], ['D', 'qty'], ['E', null], ['F', 'unit'], ['G', 'rate'], ['H', 'gst'], ['I', 'amount']]);
    expect([p.header.billNo, p.header.billDate, p.header.total].map((c) => [c.value, c.at, c.state])).toEqual([['SMP/26-27/0418', 'C3', 'OK'], ['2026-12-26', 'C4', 'OK'], [22957, 'C5', 'OK']]);
    expect(p.supplierName?.name).toBe('SAMPLE TRADERS');
    expect(p.lines[3].cells.qty).toEqual({ value: 6, raw: '6', page: 1, box: null, conf: 100, state: 'OK', at: 'D11' });
    expect(p.lines[3].cells.amount).toMatchObject({ value: null, raw: '', state: 'OK', at: 'I11' });
    expect(p.sheet.notes.map((n) => n.code)).toEqual(['BR_AMOUNTS_NOT_SAVED']);
    expect(p.checks.filter((c) => c.code !== 'BR_GSTIN_CHECK')).toEqual([]);                    // the sample's GSTIN is made up: its check digit is wrong
    expect(p.sheet.cells[7][8]).toBe('=D8*G8');
  });
  it('the same file saved in Excel: the amounts are read and checked', async () => {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(readFileSync(SAMPLE) as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
    const ws = wb.getWorksheet('Bill')!;
    let whole = 0;
    for (let r = 8; r <= 15; r++) { const result = Number(ws.getCell(r, 4).value) * Number(ws.getCell(r, 7).value); whole += result; ws.getCell(r, 9).value = { formula: `D${r}*G${r}`, result }; }
    ws.getCell('I16').value = { formula: 'SUM(I8:I15)', result: whole };
    ws.getCell('I10').value = { formula: 'D10*G10', result: 1650 };
    const p = readBillSheet(await readSheetFile(Buffer.from(await wb.xlsx.writeBuffer())), { sheet: 'Bill' });
    expect(p.lines).toHaveLength(8);
    expect(st(p.lines[0].cells.amount)).toEqual([8250, 'OK']);
    expect(p.checks.find((c) => c.code === 'BR_LINE_AMOUNT')).toMatchObject({ level: 'ERROR', lineNo: 3 });
    expect(p.sheet.notes).toEqual([]);
  });
});

describe('which sheet', () => {
  const two = (a = {}, b = {}): BrSheetFile => ({ type: 'XLSX', date1904: false, sheets: [grid([...top(), HEAD, [1, 'Rice', '1006', 2, 5, 10]], a), grid([HEAD, [1, 'Oil', '1513', 3, 5, 15]], { name: 'Old', ...b })] });
  it('one with data, hidden ones left out, a taught name, a picked name', () => {
    expect(readBillSheet(two()).needSheet).toBe(true);
    const p = readBillSheet(two({}, { hidden: true }));
    expect([p.needSheet, p.sheet.name, p.sheet.names.length]).toEqual([false, 'Bill', 1]);
    expect(readBillSheet(two(), { sheet: ' old ' }).lines[0].cells.name?.value).toBe('Oil');
    expect(readBillSheet(two(), { layout: { kind: 'XLSX', sheet: 'Old', columns: [], header: {} } }).sheet.name).toBe('Old');
  });
  it('refusals', async () => {
    expect(await refusal(() => readBillSheet(two(), { sheet: 'March' }))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_NOT_FOUND' });
    expect(await refusal(() => readBillSheet(two({}, { hidden: true }), { sheet: 'Old' }))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_NOT_FOUND' });
    expect(await refusal(() => readBillSheet(file([])))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_EMPTY' });
    expect(await refusal(() => readBillSheet(two({ hidden: true }, { hidden: true })))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_EMPTY' });
  });
});

describe('headings', () => {
  it.each<[string, string | null]>([
    ['Price/ Unit', 'rate'], ['Rate per Pcs', 'rate'], ['Rate (Rs.)', 'rate'], ['Rate (excl. GST)', 'rate'], ['Rate without GST', 'rate'], ['Purchase Price', 'rate'],
    ['Rate (Incl. of Tax)', 'rateGst'], ['Rate with GST', 'rateGst'], ['Price incl GST', 'rateGst'], ['Rate with discount', 'rate'], ['Selling Price', null], ['Last Rate', null],
    ['Billed Qty', 'qty'], ['Total Qty', 'qty'], ['Item Qty', 'qty'], ['Qty (Pcs)', 'qty'], ['Stock Qty', null], ['Sch', null], ['Sch Qty', 'free'],
    ['Disc %', 'disc'], ['Discount Amt', 'other'], ['GST %', 'gst'], ['GST Amount', 'other'], ['Taxable Value', 'amount'], ['MRP Rate', 'mrp'], ['Item Barcode', 'barcode'],
    ['Item Code', 'code'], ['Item Name', 'name'], ['S.No.', 'sl'], ['#', 'sl'], ['Exp. Date', 'expiry'], ['Batch No', 'batch'], ['HSN Code', 'hsn'], ['No. of Boxes', null], ['', null],
  ])('%s → %s', (text, want) => { expect(sheetHeading(text).meaning).toBe(want); });
  it.each([1, 7, 30])('on row %i', (row) => {
    const p = readBillSheet(file([...Array.from({ length: row - 1 }, (_, i) => (i === 0 ? ['DEMO TRADERS'] : [])), HEAD, [1, 'Rice', '1006', 2, 5, 10]]));
    expect([p.sheet.headRow, p.lines.length, p.lines[0].cells.qty?.at]).toEqual([row, 1, `D${row + 1}`]);
  });
  it('over two rows, with a merged name over two columns', () => {
    const p = readBillSheet(file([['TAX INVOICE'], ['Item', 'Quantity', 'Rate', 'Discount', null, 'Amount'], [null, '(Pcs)', '(Rs)', '%', 'Amt', '(Rs)'], ['Rice', 2, 50, 10, 10, 90]],
      { merges: [{ r0: 0, c0: 0, r1: 0, c1: 5 }, { r0: 1, c0: 3, r1: 1, c1: 4 }] }));
    expect(p.sheet.columns.map((c) => [c.heading, c.meaning])).toEqual([['Item', 'name'], ['Quantity (Pcs)', 'qty'], ['Rate (Rs)', 'rate'], ['Discount %', 'disc'], ['Discount Amt', 'other'], ['Amount (Rs)', 'amount']]);
    expect([p.sheet.headRow, p.sheet.firstLine, val(p, 0, 'disc'), p.lines[0].cells.amount?.state]).toEqual([2, 4, 10, 'OK']);
  });
  describe('a name over several columns, told apart by the row under it (review 29-12)', () => {
    const under = (upper: V[], lower: V[], line: V[], c0 = 1) => readBillSheet(file([upper, lower, line], { merges: [{ r0: 0, c0, r1: 0, c1: c0 + 1 }] }));
    const means = (p: BrSheetParsed) => p.sheet.columns.map((c) => c.meaning);
    it('"Quantity" over "Billed" and "Free": the free quantity is read', () => {
      const p = under(['Item', 'Quantity', null, 'Rate'], ['Name', 'Billed', 'Free', 'Per unit'], ['Rice', 10, 2, 50]);
      expect(means(p)).toEqual(['name', 'qty', 'free', 'rate']);
      expect([val(p, 0, 'qty'), val(p, 0, 'free'), val(p, 0, 'rate')]).toEqual([10, 2, 50]);
      expect(p.sheet.notes).toEqual([]);
    });
    it.each([['Free', 'Amount'], ['Free', 'Value'], ['Free', 'Amt (Rs)'], ['Free', 'Rs'], ['Free', 'Rate'], ['Value', 'Free'], ['Amount', 'Free']])('"%s" over "%s" is money, no free quantity and no amount of the bill', (upper, lower) => {
      const p = readBillSheet(file([['Item', 'Qty', 'Rate', upper, 'Amount'], ['Name', '', '', lower, ''], ['Rice', 10, 50, 100, 500]]));
      const d = p.sheet.columns.find((c) => c.col === 'D');
      expect([null, 'other']).toContain(d?.meaning ?? null);                                                                    // 'other': "Amount" beside the real amount
      expect([val(p, 0, 'free') ?? null, val(p, 0, 'rate'), val(p, 0, 'amount')]).toEqual([null, 50, 500]);
      if (d?.meaning !== 'other') expect(p.sheet.notes.map((n) => n.code)).toContain('BR_COLUMN_NOT_READ');
      expect(d?.meaning === 'other').toBe(lower === 'Free');
    });
    it('"Free" over "Qty" and "Amt": the first is the free quantity', () => {
      const p = under(['Item', 'Qty', 'Rate', 'Free', null, 'Amount'], ['Name', '', '', 'Qty', 'Amt', ''], ['Rice', 10, 50, 1, 50, 500], 3);
      expect(means(p)).toEqual(['name', 'qty', 'rate', 'free', null, 'amount']);
      expect(val(p, 0, 'free')).toBe(1);
      const alone = readBillSheet(file([['Item', 'Qty', 'Rate', 'Free'], ['Name', '', '', '(Pcs)'], ['Rice', 10, 50, 2]]));
      expect(val(alone, alone.lines.length - 1, 'free')).toBe(2);
    });
    it('"Price" over "MRP" and "Rate"', () => expect(means(under(['Item', 'Qty', 'Price', null], ['Name', 'Pcs', 'MRP', 'Rate'], ['Rice', 10, 60, 50], 2))).toEqual(['name', 'qty', 'mrp', 'rate']));
    it('what the upper name says is not lost: a tax, a discount, a stock or a selling rate is none of the bill', () => {
      const amt = under(['Item', 'Qty', 'Rate', 'SGST', null, 'Amount'], ['Name', '', '', '%', 'Amt', ''], ['Rice', 10, 50, 9, 45, 500], 3);
      expect(amt.sheet.columns.filter((c) => c.meaning === 'amount').map((c) => c.col)).toEqual(['F']);
      for (const [upper, lower] of [['Stock', 'Qty'], ['Selling', 'Rate'], ['Last', 'Price'], ['Discount', 'Rate']]) {
        const p = under(['Item', 'Qty', 'Rate', upper, null], ['Name', '', '', lower, 'x'], ['Rice', 10, 50, 7, 1], 3);
        expect([val(p, 0, 'qty'), val(p, 0, 'rate')]).toEqual([10, 50]);
        expect(['qty', 'rate', 'amount']).not.toContain(p.sheet.columns.find((c) => c.col === 'D')?.meaning);
      }
    });
  });
  it('a column with figures that is not read, though its heading names a known word: a note', () => {
    const p = readBillSheet(file([['Item', 'Qty', 'Rate', 'Free or bonus pack', 'Shelf'], ['Rice', 10, 50, 2, 7], ['Oil', 1, 5, null, 8]]));
    expect(p.sheet.columns.map((c) => c.meaning)).toEqual(['name', 'qty', 'rate', null, null]);
    expect(p.sheet.notes).toEqual([{ code: 'BR_COLUMN_NOT_READ', message: 'Column D ("Free or bonus pack") has figures, but it was not read. If the bill needs it, choose what it means with Teach layout.' }]);
    expect(readBillSheet(file([['Item', 'Qty', 'Rate', 'Free or bonus pack'], ['Rice', 10, 50, null]])).sheet.notes).toEqual([]);
  });
  it('names split over two rows; a title or an empty row above is not joined', () => {
    const p = readBillSheet(file([['Demo'], ['Item', 'Billed', 'Unit', 'Net'], ['Name', 'Qty', 'Rate', 'Amount'], ['Rice', 2, 50, 100]]));
    expect([p.sheet.headRow, p.lines.length, val(p, 0, 'qty'), val(p, 0, 'rate')]).toEqual([3, 1, 2, 50]);
    const q = readBillSheet(file([['Item', 'Bill', 'Unit', 'Net'], ['Description', 'Quantity', 'Price', 'Value'], ['Rice', 2, 50, 100]]));
    expect([q.lines.length, val(q, 0, 'amount')]).toEqual([1, 100]);
  });
  it('a merged heading counts for its first column, or the one that holds the data', () => {
    const m = (c0: number) => ({ merges: [{ r0: 0, c0, r1: 0, c1: c0 + 1 }] });
    expect(val(readBillSheet(file([['Item', null, 'Qty', 'Rate'], ['Rice', 'x', 2, 5]], m(0))), 0, 'name')).toBe('Rice');
    expect(readBillSheet(file([['Item', null, 'Qty', 'Rate'], [null, 'Rice', 2, 5]], m(0))).lines[0].cells.name).toMatchObject({ value: 'Rice', at: 'B2' });
  });
  it('the same heading twice: the amount is the one the arithmetic fits', () => {
    const p = readBillSheet(file([['Item', 'Qty', 'Rate', 'Rate (Incl. of Tax)', 'Total', 'Amount'], ['Rice', 2, 100, 105, 210, 200], ['Oil', 1, 10, 10.5, 10.5, 10]]));
    expect(p.sheet.columns.map((c) => c.meaning)).toEqual(['name', 'qty', 'rate', 'other', 'other', 'amount']);
  });
  it('"GST" over money is not the GST %', () => {
    const p = readBillSheet(file([['Item', 'Qty', 'Rate', 'GST', 'Amount'], ['Rice', 2, 100, 10.35, 200], ['Oil', 1, 10, 1.85, 10]]));
    expect(p.lines[0].cells.gst).toBeNull();
  });
  it('none found: says so, and still gives the header and the sheet', () => {
    const p = readBillSheet(file([['Bill No', 'D/9'], ['a', 'b'], ['Rice', 2]]));
    expect(p.checks.find((c) => c.code === 'BR_NO_TABLE')?.message).toBe('No heading row was found. Press Teach layout and mark it.');
    expect([p.header.billNo.value, p.sheet.headRow, p.sheet.cells.length, p.lines.length]).toEqual(['D/9', null, 3, 0]);
  });
});

describe('rows that are no lines', () => {
  it('total, difference, empty, repeated heading, column numbers, a line of dashes', () => {
    const p = bill([[1, 2, 3, 4, 5, 6], [1, 'Rice', '1006', 2, 5, 10], [], ['---', '---', '---'], [null, 'Page total', null, 2, null, 10], HEAD, [2, 'Oil', '1513', 3, 5, 15], [null, 'Total', null, 5, null, 25], [null, 'Difference from the bill', null, null, null, 0]], { total: 25 });
    expect(p.lines.map((l) => [l.cells.name?.value, l.row, l.slPrinted])).toEqual([['Rice', 8, 1], ['Oil', 13, 2]]);
    expect(p.checks).toEqual([]);
  });
  it('an item whose name begins like a total is a line', () => {
    const p = bill([[1, 'Total Care Shampoo', '3305', 2, 5, 10], [2, 'Discount Soap', '3401', 1, 5, 5]], { total: 15 });
    expect(p.lines).toHaveLength(2);
  });
  it('a row of SUM formulas without a word', () => {
    const p = bill([[1, 'Rice', '1006', 2, 5, 10], [null, null, null, sum(2), null, sum(10)]], { total: 10 });
    expect([p.lines.length, p.sheet.leftOut.totals]).toEqual([1, 1]);
  });
  it('under a sub total the lines go on when the serial number or the arithmetic proves it; else the row is named', () => {
    const p = bill([[1, 'Rice', '1006', 2, 5, 10], [null, 'Sub Total', null, null, null, 10], [2, 'Oil', '1513', 3, 5, F('=D9*E9')], [null, 'Total', null, null, null, 25], [null, 'Old stock note', null, 7, 9, null]], { total: 25 });
    expect(p.lines.map((l) => l.cells.name?.value)).toEqual(['Rice', 'Oil']);
    expect(p.checks.find((c) => c.code === 'BR_LINE_MISSING')?.message).toContain('Row 11 ');
  });
  it('lines without a quantity are left out and counted; 0 is no quantity, a free one is a line', () => {
    const p = bill([['Rice', null, null, 5], ['Oil', 0, null, 5], ['Soap', '-', null, 5], ['Gram', 2, null, 5], ['Gift', null, 1, 5]], { head: ['Item', 'Qty', 'Free', 'Rate'] });
    expect(p.lines.map((l) => l.cells.name?.value)).toEqual(['Gram', 'Gift']);
    expect(p.sheet.leftOut.noQty).toBe(3);
    expect(p.sheet.notes).toEqual([{ code: 'BR_ROWS_WITHOUT_QTY', message: '3 lines without a quantity were left out.' }]);
  });
  it('formulas made ready in empty rows are nothing', () => {
    const p = bill([[1, 'Rice', '1006', 2, 5, 10], ...Array.from({ length: 30 }, (_, i): V[] => [i + 2, null, null, null, null, i % 2 ? F('=D9*E9') : sum(0, '=D9*E9')])], { total: 10 });
    expect([p.lines.length, p.sheet.leftOut, p.checks]).toEqual([1, { noQty: 0, totals: 0 }, []]);
  });
  it('lines after a long gap are read', () => { expect(bill([[1, 'Rice', '1006', 2, 5, 10], ...Array.from({ length: 200 }, () => []), [2, 'Oil', '1513', 3, 5, 15]], { total: 25 })).toMatchObject({ lines: [{ row: 7 }, { row: 208 }], checks: [] }); });
  it('charges and round off under the lines', () => {
    const p = bill([[1, 'Rice', '1006', 2, 50, 100], [null, 'Freight Charges', null, null, null, 30], [null, 'Round off', null, null, null, -0.4], [null, 'Net Amount', null, null, null, 129.6]]);
    expect(p.lines.map((l) => [l.cells.name?.value, l.cells.amount?.value, l.charge])).toEqual([['Rice', 100, undefined], ['Freight Charges', 30, true]]);
    expect([p.header.roundOff.value, p.header.total.value, p.header.total.at]).toEqual([-0.4, 129.6, 'F10']);
    expect(p.checks).toEqual([]);
  });
  it('1001 lines are refused', async () => {
    const rows = (n: number) => file([HEAD, ...Array.from({ length: n }, (_, i): V[] => [i + 1, `Item ${i}`, '1006', 2, 5, 10])]);
    expect(readBillSheet(rows(1000)).lines).toHaveLength(1000);
    expect(await refusal(() => readBillSheet(rows(1001)))).toEqual({ status: 422, code: 'PUR_BILL_SHEET_TOO_MANY_LINES' });
  });
});

describe('an item whose name ends like a total', () => {
  const names = (p: BrSheetParsed) => p.lines.map((l) => l.cells.name?.value);
  it('no rate, with a quantity and an amount: a line, and the lines after it too', () => {
    const p = bill([['Rice', 1, 50, 50], ['Colgate Total', 2, null, 200], ['Oil', 1, 50, 50], ['Soap', 1, 50, null]], { head: ['Item', 'Qty', 'Rate', 'Amount'], total: 350 });
    expect([names(p), p.header.total.state]).toEqual([['Rice', 'Colgate Total', 'Oil', 'Soap'], 'OK']);
    expect(p.checks.filter((c) => c.lineNo === 2)).not.toEqual([]);
    expect(p.lines[1].cells.name?.state).toBe('LOOK');
  });
  it('a serial number and no rate column', () => {
    const p = bill([[1, 'Rice', 1, 50], [2, 'Colgate Total', 2, 200], [3, 'Oil', 1, 50]], { head: ['Sl', 'Item', 'Qty', 'Amount'], total: 300 });
    expect([names(p), p.lines[1].cells.name?.state]).toEqual([['Rice', 'Colgate Total', 'Oil'], 'OK']);
  });
  it('as the first line, and a serial number without a quantity', () => {
    expect(names(bill([['Colgate Total', 2, null, 200], ['Oil', 1, 50, 50]], { head: ['Item', 'Qty', 'Rate', 'Amount'] }))).toEqual(['Colgate Total', 'Oil']);
    expect(names(bill([[1, 'Rice', '1006', 1, 50, 50], [2, 'Colgate Total', '3306', null, null, 200], [3, 'Oil', '1513', 1, 50, 50]]))).toEqual(['Rice', 'Colgate Total', 'Oil']);
  });
  it.each<[string, V[][]]>([
    ['the sum of quantity and amount', [['Group A total', 3, null, 100]]], ['with an average rate', [['Page total', 3, 33.33, 100]]], ['only the amount', [['Group A total', null, null, 100]]],
    ['only the quantity', [['Total Pcs', 3, null, null]]], ['a grand total with GST in it', [['Grand Total', 3, null, 105]]], ['a total under a page total', [['Page total', 3, null, 100], ['Bill total', 3, null, 100]]],
  ])('a real total row is none: %s', (_what, rows) => {
    const p = bill([['Rice', 1, 50, 50], ['Oil', 2, 25, 50], ...rows], { head: ['Item', 'Qty', 'Rate', 'Amount'] });
    expect([names(p), p.sheet.leftOut.totals, p.checks.filter((c) => c.code === 'BR_LINE_MISSING')]).toEqual([['Rice', 'Oil'], rows.length, []]);
  });
  it('page totals between the lines, each page and carried on', () => {
    const p = bill([['Rice', 1, 50, 50], ['Oil', 2, 25, 50], ['Page total', 3, null, 100], ['Soap', 1, 30, 30], ['Gram', 1, 20, 20], ['Page total', 2, null, 50], ['Total', 5, null, 150]], { head: ['Item', 'Qty', 'Rate', 'Amount'], total: 150 });
    expect([names(p), p.checks]).toEqual([['Rice', 'Oil', 'Soap', 'Gram'], []]);
    const q = bill([['Rice', 1, 50, 50], ['Page total', 1, null, 50], ['Oil', 2, 25, 50]], { head: ['Item', 'Qty', 'Rate', 'Amount'] });
    expect([names(q), q.header.total.value]).toEqual([['Rice', 'Oil'], null]);
  });
});

describe('no row with a quantity or an amount goes without a word', () => {
  const head = ['Item', 'Qty', 'Rate', 'Amount'];
  const missed = (rows: V[][], h = head) => bill([['Rice', 1, 50, 50], ['Oil', 2, 25, 50], ...rows], { head: h }).checks.filter((c) => c.code === 'BR_LINE_MISSING').map((c) => c.message.slice(0, 7).trim());
  it.each<[string, V[][], string[]]>([
    ['an amount under a name that ends like a total', [['Colgate Total', null, null, 77]], ['Row 9 h']], ['a minus amount without a quantity', [['Scheme', null, null, -20]], ['Row 9 h']], ['an amount without a name', [[null, null, null, 77]], ['Row 9 h']],
    ['under the total: a quantity and an amount', [['Total', null, null, 100], ['Old stock', 3, null, 40]], ['Row 10']], ['under the total: an amount', [['Total', null, null, 100], ['Received', null, null, 40]], ['Row 10']],
    ['under the total: no name', [['Total', null, null, 100], [null, 3, 10, 30]], ['Row 10']], ['the sums without a name', [[null, 3, null, 100]], []], ['tax and total rows', [['Total', 3, null, 100], ['CGST 2.5%', null, null, 2.5], ['SGST 2.5%', null, null, 2.5], ['Grand Total', null, null, 105]], []],
  ])('%s', (_what, rows, want) => { expect(missed(rows)).toEqual(want); });
  it('a quantity and an amount without a name is a line with a red name', () => {
    const p = bill([['Rice', 1, 50], [null, 2, 100]], { head: ['Item', 'Qty', 'Amount'] });
    expect([p.lines.length, p.lines[1].cells.name?.state]).toEqual([2, 'ERROR']);
  });
  it('more than 20 such rows: 20 are named and the rest counted', () => {
    expect(missed([['Total', null, null, 100], ...Array.from({ length: 30 }, (_, i): V[] => [`Paid ${i}`, null, null, 40 + i])])).toHaveLength(21);
  });
  it('a price list: a charge word without a quantity, with an MRP, is no charge', () => {
    const p = bill([['Rice', 60, 1, 50, 50], ['Packing Tape', 45, null, null, null]], { head: ['Item', 'MRP', 'Qty', 'Rate', 'Amount'] });
    expect([p.lines.length, p.sheet.leftOut.noQty]).toEqual([1, 1]);
  });
});

describe('formulas and errors', () => {
  it('a quantity or rate without a saved result is red, with its cell, once', () => {
    const p = bill([[1, 'Rice', '1006', F('=A1*2'), 5, 10], [2, 'Oil', '1513', 3, F('=B1'), F('=D8*E8')]], { total: 25 });
    expect(p.checks.filter((c) => c.code === 'BR_FORMULA_NO_RESULT').map((c) => [c.lineNo, c.cells, c.message.slice(0, 3)])).toEqual([[1, ['qty'], 'D7:'], [2, ['rate'], 'E8:']]);
    expect(codes(p).filter((c) => c.startsWith('BR_CELL_UNREAD'))).toEqual([]);
    expect([st(p.lines[0].cells.qty), st(p.lines[1].cells.rate)]).toEqual([[null, 'ERROR'], [null, 'ERROR']]);
  });
  it('#N/A is red', () => {
    const p = bill([[1, E(), '1006', 2, E('#REF!'), 10]]);
    expect([st(p.lines[0].cells.name), st(p.lines[0].cells.rate)]).toEqual([[null, 'ERROR'], [null, 'ERROR']]);
    expect(p.checks.find((c) => c.cells[0] === 'name')?.message).toBe('B7: the file says #N/A here. Type it from the bill.');
  });
  it('a bill total without a result counts as not printed; one the sheet adds up itself proves nothing', () => {
    expect(st(bill([[1, 'Rice', '1006', 2, 5, 10]], { total: F('=F9') }).header.total)).toEqual([null, 'LOOK']);
    expect(st(bill([[1, 'Rice', '1006', 2, 5, 10], [null, 'Total', null, null, null, sum(10)]]).header.total)).toEqual([10, 'LOOK']);
  });
});

describe('figures', () => {
  it.each<[V, number | null]>([['1,04,066.00', 104066], ['Rs 210', 210], ['Rs. 1,250.50', 1250.5], ['₹ 99', 99], ['12', 12], ["'12", 12], [2.1234567, 2.123457], ['210,50', null], ['2 or 3', null], ['1.5E+3', null]])(
    'rate %j → %j', (v, want) => {
      const p = bill([[1, 'Rice', '1006', 1, v]], { head: HEAD.slice(0, 5) });
      expect(st(p.lines[0].cells.rate)).toEqual([want, want === null ? 'ERROR' : 'OK']);
      expect(codes(p).filter((c) => c === 'BR_CELL_UNREAD/ERROR')).toHaveLength(want === null ? 1 : 0);
    });
  it.each<[V]>([['-2'], ['(2)'], ['(-)2'], [-2], ['2-']])('a negative quantity %j is read and red', (v) => { expect(st(bill([[1, 'Rice', '1006', v, 5, -10]]).lines[0].cells.qty)).toEqual([-2, 'ERROR']); });
  it('percents: 5, "5%", a cell with a % format, "GST 18%"', () => {
    const p = bill([['Rice', 2, 100, '5%', { k: 'N', t: '18%', n: 0.18, pct: true }, 190], ['Oil', 2, 100, 5, 'GST 5%', 190]], { head: ['Item', 'Qty', 'Rate', 'Disc', 'GST %', 'Amount'] });
    expect(p.lines.map((l) => [l.cells.disc?.value, l.cells.gst?.value, l.cells.amount?.state])).toEqual([[5, 18, 'OK'], [5, 5, 'OK']]);
  });
  it('rupees off under "Disc" become the percent they are; an unknown GST rate is for a look', () => {
    const p = bill([['Rice', 2, 100, 50, 17, 150], ['Oil', 1, 10, 1, 5, 9], ['Soap', 1, 10, 1, 18, 9]], { head: ['Item', 'Qty', 'Rate', 'Disc', 'GST %', 'Amount'] });
    expect([val(p, 0, 'disc'), val(p, 1, 'disc'), codes(p)[0]]).toEqual([25, 10, 'BR_GST_RATE/LOOK']);
  });
  it('"25 NOS" in the quantity column', () => {
    const p = bill([['Rice', '25 NOS', 2]], { head: ['Item', 'Qty', 'Rate'] });
    expect([val(p, 0, 'qty'), val(p, 0, 'unit')]).toEqual([25, 'NOS']);
  });
});

describe('dates', () => {
  const dated = (v: V, type?: BrSheetFile['type'], today?: string) => { const p = readBillSheet({ ...file([['Bill No', 'D/1'], ['Invoice Date', v], HEAD, [1, 'Rice', '1006', 2, 5, 10]], {}, type) }, { today }); return [...st(p.header.billDate), ...p.checks.filter((c) => c.code === 'BR_DATE_DOUBT').map(() => 'doubt')]; };
  it.each<[string, V, BrSheetFile['type'], unknown[]]>([
    ['a date cell', day('2026-12-26'), 'XLSX', ['2026-12-26', 'OK']], ['a serial number', 46382, 'XLSX', ['2026-12-26', 'LOOK', 'doubt']], ['a number that is no date', 26122026, 'XLSX', [null, 'ERROR']],
    ['text', '26-12-2026', 'XLSX', ['2026-12-26', 'OK']], ['text with a time', '26/12/2026 10:30 AM', 'XLSX', ['2026-12-26', 'OK']], ['text, day first', '12/02/2026', 'XLSX', ['2026-02-12', 'OK']],
    ['month first', '12/28/2026', 'XLSX', ['2026-12-28', 'LOOK', 'doubt']], ['.csv, both ways', '12/02/2026', 'CSV', ['2026-02-12', 'LOOK', 'doubt']], ['.csv, one way', '26-12-2026', 'CSV', ['2026-12-26', 'OK']], ['.csv, month first', '12/28/2026', 'CSV', ['2026-12-28', 'LOOK', 'doubt']],
    ['no date', 'soon', 'XLSX', [null, 'ERROR']],
  ])('%s', (_what, v, type, want) => { expect(dated(v, type)).toEqual(want); });
  it('after today, or old', () => { expect([dated(day('2026-12-29'), 'XLSX', '2026-12-28'), dated(day('2025-01-01'), 'XLSX', '2026-12-28')]).toEqual([['2026-12-29', 'LOOK', 'doubt'], ['2025-01-01', 'LOOK', 'doubt']]); });
  it('expiry: a day, a month only, .csv both ways', () => {
    const exp = (v: V, type?: BrSheetFile['type']) => st(bill([['Rice', 2, 5, v]], { head: ['Item', 'Qty', 'Rate', 'Expiry'], type }).lines[0].cells.expiry);
    expect([exp(day('2027-06-30')), exp({ k: 'D', t: '05-2028', iso: '2028-05', n: 1 }), exp('05/28'), exp('30-06-2027'), exp('06/05/2027', 'CSV'), exp('soon'), exp(null)])
      .toEqual([['2027-06-30', 'OK'], ['2028-05', 'OK'], ['2028-05', 'OK'], ['2027-06-30', 'OK'], ['2027-05-06', 'LOOK'], [null, 'LOOK'], [null, 'OK']]);
  });
});

describe('barcodes, codes and HSN', () => {
  const head = ['Barcode', 'Item code', 'Item', 'HSN', 'Qty', 'Rate'];
  const one = (barcode: V, code: V = null, hsn: V = null, type?: BrSheetFile['type']) => bill([[barcode, code, 'Rice', hsn, 2, 5]], { head, type });
  it('text with a 0 in front stays; a number says it is one', () => {
    expect(one('0890000000017').lines[0].cells.barcode).toMatchObject({ value: '0890000000017', state: 'OK' });
    expect(one('0890000000017').lines[0].cells.barcode?.num).toBeUndefined();
    expect(one(890000000017).lines[0].cells.barcode).toMatchObject({ value: '890000000017', state: 'OK', num: true });
  });
  it.each<[V]>([['8.9E+12'], ['8.90123E+12'], ['8.9e12'], [{ k: 'N', t: '8901234567890123000', n: 8901234567890123000 }]])('%j has lost digits: marked, never used', (v) => {
    const p = one(v);
    expect(st(p.lines[0].cells.barcode)).toEqual([null, 'ERROR']);
    expect(p.checks.filter((c) => c.code === 'BR_BARCODE_ROUNDED')).toHaveLength(1);
  });
  it('an item code: digits, "1E5" is a code, "1.2E+11" is not', () => { expect([one(null, 101), one(null, '1E5'), one(null, '1.2E+11')].map((p) => val(p, 0, 'code'))).toEqual(['101', '1E5', null]); });
  it('HSN: a lost 0 put back and said; text is left alone', () => {
    const p = one(null, null, 40120);
    expect(p.lines[0].cells.hsn).toMatchObject({ value: '040120', raw: '40120', state: 'LOOK' });
    expect(p.checks.find((c) => c.code === 'BR_ZERO_ADDED')?.message).toBe('D7: a 0 was put in front of 40120. Check it.');
    expect([st(one(null, null, '0401').lines[0].cells.hsn), st(one(null, null, '40120').lines[0].cells.hsn), st(one(null, null, '401', 'CSV').lines[0].cells.hsn)]).toEqual([['0401', 'OK'], ['40120', 'LOOK'], ['0401', 'LOOK']]);
  });
  it('a line known by its barcode needs no name; one known by nothing is red', () => {
    const p = bill([['0890000000017', null, null, null, 2, 5], [null, null, null, null, 2, 5]], { head });
    expect(p.lines.map((l) => l.cells.name?.state)).toEqual(['OK', 'ERROR']);
    expect(p.checks.filter((c) => c.cells[0] === 'name').map((c) => c.lineNo)).toEqual([2]);
  });
});

describe('the header', () => {
  const only = (rows: V[][], opts = {}) => readBillSheet(file([...rows, HEAD, [1, 'Rice', '1006', 2, 5, 10]]), opts);
  it('values beside, under, after a colon, and in the cell of their label', () => {
    expect(only([['Invoice No.', ':', 'A-12', 'Dated', day('2026-12-01')]]).header).toMatchObject({ billNo: { value: 'A-12', at: 'C1' }, billDate: { value: '2026-12-01', at: 'E1' } });
    expect(only([['Invoice No.', 'Dated'], ['A-13', day('2026-12-02')]]).header).toMatchObject({ billNo: { value: 'A-13', at: 'A2' }, billDate: { value: '2026-12-02', at: 'B2' } });
    expect(only([['Bill No: A-14'], ['Date : 03-12-2026']]).header).toMatchObject({ billNo: { value: 'A-14', at: 'A1' }, billDate: { value: '2026-12-03', at: 'A2' } });
    expect(only([['Bill No', 418]]).header.billNo).toMatchObject({ value: '418', num: true });
    expect(only([['Bill No', 'SMP 418/26']]).header.billNo.value).toBe('SMP 418/26');
  });
  it('the due date is not the bill date; the invoice date goes before a bare one; a date without a label is for a look', () => {
    expect(only([['Due Date', day('2027-01-30')], ['Date', day('2026-12-09')], ['Invoice Date', day('2026-12-08')]]).header.billDate.value).toBe('2026-12-08');
    expect(st(only([['Demo Traders', null, day('2026-12-05')]]).header.billDate)).toEqual(['2026-12-05', 'LOOK']);
  });
  it('GSTIN: the supplier\'s, never ours or the buyer\'s; the name beside its label or the first that is a name', () => {
    const p = only([['DEMO TRADERS'], ['GSTIN', GSTIN], ['Bill To'], ['Our Shop'], ['GSTIN: ' + OUR_GSTIN]]);
    expect(p.gstins.map((g) => [g.value, g.role, g.valid])).toEqual([[GSTIN, 'SUPPLIER', true], [OUR_GSTIN, 'BUYER', true]]);
    expect(p.supplierName?.name).toBe('DEMO TRADERS');
    expect(only([['GSTIN', OUR_GSTIN]], { buyerGstin: OUR_GSTIN }).gstins[0].role).toBe('BUYER');
    expect(only([['TAX INVOICE'], ['Vendor Name', 'Sample & Co']]).supplierName?.name).toBe('SAMPLE & CO');
  });
  const LINE: V[][] = [HEAD, [1, 'Rice', '1006', 2, 5, 10]];
  const both = (rows: V[][]) => { const p = readBillSheet(file([...rows, ...LINE])); return [p.header.billNo.value, p.header.billNo.state, p.header.billDate.value, p.header.billDate.state]; };
  it.each<[string, V[][]]>([
    ['e-way bill', [['E-Way Bill No', '331234567890'], ['E-Way Bill Date', day('2026-12-27')]]], ['Eway bill, one cell', [['Eway Bill No: 331234567890'], ['E-Way Bill Date: 27-12-2026']]],
    ['e-way bill, one label', [['E-Way Bill No / Date', '331234567890']]], ['ack', [['Ack No', '112233'], ['Ack Date', day('2026-12-27')]]], ['IRN', [['IRN No', 'ab12'], ['IRN Date', day('2026-12-27')]]],
    ['order', [['Order No', 'O-5'], ['Order Date', day('2026-12-01')]]], ['PO', [['P.O. No', '55'], ['PO Date', day('2026-12-01')]]], ['challan', [['Challan No', '77'], ['Challan Date', day('2026-12-01')]]],
    ['DC', [['DC No', '77'], ['DC Date', day('2026-12-01')]]], ['LR', [['LR No', '88'], ['LR Date', day('2026-12-29')]]], ['PO with its date beside it', [['PO No', '55', 'Date', day('2026-12-01')]]],
  ])('%s number and date are not the bill\'s, in front or alone', (_what, rows) => {
    expect(both([...rows, ['Invoice No', 'A1'], ['Invoice Date', day('2026-12-20')]])).toEqual(['A1', 'OK', '2026-12-20', 'OK']);
    expect(both([...rows, ['No', 'A1'], ['Date', day('2026-12-20')]])).toEqual([null, 'ERROR', '2026-12-20', 'OK']);
    expect(both(rows).slice(0, 2)).toEqual([null, 'ERROR']);
    expect(both(rows)[3]).not.toBe('OK');
  });
  it('the value of another label is not taken; "PO / Invoice No" is a bill number', () => {
    expect(both([['Invoice No', 'E-Way Bill No'], ['A1', '3312'], ['Invoice Date', day('2026-12-20')]]).slice(0, 2)).toEqual(['A1', 'OK']);
    expect(both([['Invoice No', 'Vehicle No'], ['A1', 'TN 01 AB 1234']]).slice(0, 2)).toEqual(['A1', 'OK']);
  });
  it('"Invoice No" before "Ref No", wherever it stands; two different ones are for a look', () => {
    expect(both([['Ref No', 'X9'], ['Invoice No', 'A1'], ['Date', day('2026-12-20')]])).toEqual(['A1', 'OK', '2026-12-20', 'OK']);
    expect(both([['Bill No', 'A1'], ['Invoice No', 'A2'], ['Bill Date', day('2026-12-20')], ['Invoice Date', day('2026-12-21')]])).toEqual(['A1', 'LOOK', '2026-12-20', 'LOOK']);
    expect(both([['Bill No', 'A1'], ['Invoice No', 'a1'], ['Bill Date', day('2026-12-20')], ['Invoice Date', '20-12-2026']])).toEqual(['A1', 'OK', '2026-12-20', 'OK']);
    const p = readBillSheet(file([['Bill No', 'A1'], ['Invoice No', 'A2'], ...LINE]));
    expect(p.checks.find((c) => c.code === 'BR_TWO_FOUND')).toMatchObject({ level: 'LOOK', cells: ['billNo'], message: 'The file has two bill numbers: A1 (B1) and A2 (B2). Check which one is right.' });
  });
  it.each<[string]>([['Total Weight'], ['Total MRP'], ['Total Discount'], ['Balance Due'], ['Total Qty'], ['Total Outstanding']])('"%s" is not the bill total when there is a better one', (label) => {
    const above = readBillSheet(file([[label, 999], ['Total', 10], ...LINE]));
    expect([above.header.total.value, above.header.total.state]).toEqual([10, 'OK']);
    const under = readBillSheet(file([...LINE, [null, 'Net Amount', null, null, null, 10], [null, label, null, null, null, 999]]));
    expect(under.header.total.value).toBe(10);
  });
  it('a balance due alone is for a look; a weight alone is no total', () => {
    expect(st(readBillSheet(file([['Balance Due', 10], ...LINE])).header.total)).toEqual([10, 'LOOK']);
    expect(st(readBillSheet(file([['Total Weight', 10], ...LINE])).header.total)).toEqual([null, 'LOOK']);
  });
  it('nothing found: red, and said', () => {
    const p = only([]);
    expect([p.header.billNo.state, p.header.billDate.state, p.header.total.state]).toEqual(['ERROR', 'ERROR', 'LOOK']);
    expect(p.checks.filter((c) => c.code === 'BR_CELL_UNREAD').map((c) => [c.cells[0], c.level])).toEqual([['billNo', 'ERROR'], ['billDate', 'ERROR'], ['total', 'LOOK']]);
  });
});

describe('the bill total against the lines', () => {
  const head = ['Item', 'Qty', 'Rate', 'GST %'];
  const lines = (g1: V, g2: V): V[][] => [['Rice', 10, 100, g1], ['Soap', 10, 50, g2]];
  const said = (total: V, g1: V = 5, g2: V = 18, h = head) => { const p = bill(lines(g1, g2), { head: h, total }); return [codes(p), p.header.total.state, p.lines[0].cells.rate?.state]; };
  it('with GST, to the paisa and in whole rupees', () => { expect([said(1640), said(1641)]).toEqual([[[], 'OK', 'OK'], [['BR_LINES_TOTAL/ERROR'], 'LOOK', 'OK']]); });
  it('the lines alone make the total although GST is due: every rate is for a look', () => { expect(said(1500)).toEqual([['BR_RATE_MAY_HAVE_GST/LOOK'], 'OK', 'LOOK']); });
  it('no GST on the lines', () => { expect(said(1500, 0, 0)).toEqual([[], 'OK', 'OK']); });
  it('the GST % not known: not proved, and asked again with the items\' GST %', () => {
    const p = bill(lines(null, null), { head, total: 1640 });
    expect(codes(p)).toEqual(['BR_LINES_TOTAL/LOOK']);
    p.header.total.state = 'OK';
    checkSheetTotal(p, { gstOf: (l) => (l.lineNo === 1 ? 5 : 18) });
    expect([codes(p), p.header.total.state]).toEqual([[], 'OK']);
    const q = bill(lines(null, null), { head, total: 1500 });
    expect(codes(q)).toEqual([]);
    checkSheetTotal(q, { gstOf: () => 5 });
    expect([codes(q), q.lines[1].cells.rate?.state]).toEqual([['BR_RATE_MAY_HAVE_GST/LOOK'], 'LOOK']);
    const r = bill(lines(null, null), { head, total: 1500 });
    checkSheetTotal(r, { gstOf: () => 5, gstDue: false });
    expect(codes(r)).toEqual([]);
  });
  it('taxable, tax and round off printed under the lines', () => {
    const rows = (taxable: number): V[][] => [[1, 'Rice', '1006', 2, 50, 100], [null, 'Taxable Value', null, null, null, taxable], [null, 'CGST @ 2.5%', null, null, null, 2.5], [null, 'SGST @ 2.5%', null, null, null, 2.5], [null, 'Grand Total', null, null, null, 105]];
    const p = bill(rows(100));
    expect([p.header.taxable.value, p.header.tax.value, p.header.total.value, p.taxKinds.cgstSgst, p.checks]).toEqual([100, 5, 105, true, []]);
    expect(codes(bill(rows(90)))).toEqual(expect.arrayContaining(['BR_TOTAL_SUM/ERROR', 'BR_LINES_TOTAL/ERROR']));
  });
  it('a line that is wrong itself gives no second message', () => { expect(codes(bill([['Rice', 'x', 100, 5]], { head, total: 105 }))).toEqual(['BR_CELL_UNREAD/ERROR']); });
});

describe('the second call with the GST % of the items', () => {
  const head = ['Item', 'Qty', 'Rate', 'GST %'];
  const make = (g: V, total: V) => bill([['Rice', 10, 100, g], ['Soap', 10, 50, g]], { head, total });
  const parts = (p: BrSheetParsed) => ({ checks: p.checks, header: p.header, lines: p.lines });
  it.each<[string, V, V]>([['proved', null, 1770], ['not proved', null, 1640], ['rates with GST', null, 1500], ['proved by the file already', 18, 1770], ['total missing', null, null], ['wrong', null, 9999]])('%s: any number of calls give what one gives', (_what, g, total) => {
    const once = make(18, total), twice = make(g, total);
    if (g === null) { for (const l of [...once.lines, ...twice.lines]) l.cells.gst = null; }
    checkSheetTotal(once, { gstOf: () => 18 });
    for (const rate of [5, null, 18, 18]) checkSheetTotal(twice, { gstOf: () => rate });
    expect(parts(twice)).toEqual(parts(once));
  });
  it('the total is green again when it is proved, and a state it had for another reason stays', () => {
    const p = make(null, 1770);
    expect(p.header.total.state).toBe('LOOK');
    checkSheetTotal(p, { gstOf: () => 18 });
    expect([p.header.total.state, p.checks]).toEqual(['OK', []]);
    const q = make(null, 1500);
    checkSheetTotal(q, { gstOf: () => 18 });
    expect(q.lines.map((l) => l.cells.rate?.state)).toEqual(['LOOK', 'LOOK']);
    checkSheetTotal(q, { gstOf: () => 0 });
    expect([q.lines.map((l) => l.cells.rate?.state), q.checks]).toEqual([['OK', 'OK'], []]);
    const own = bill([['Rice', 1, 10, null], ['Total', null, 10, null]], { head });                 // a sum of the sheet's own
    own.header.total.state = 'LOOK';
    checkSheetTotal(own, { gstOf: () => 0 }); checkSheetTotal(own, { gstOf: () => 0 });
    expect(own.header.total.state).toBe('LOOK');
  });
});

describe('CGST % and SGST % columns', () => {
  const gst = (head: string[], row: V[], total: V = null) => { const p = bill([row], { head, total }); return [p.lines[0].cells.gst?.value ?? null, p.lines[0].cells.gst?.state, p.header.total.state]; };
  const h = (...tax: string[]) => ['Sl', 'Item name', 'HSN', 'Qty', 'Rate', ...tax, 'Amount'];
  it('together they are the GST %', () => {
    expect(gst(h('CGST %', 'SGST %'), [1, 'Rice', '1006', 10, 100, 9, 9, 1000], 1180)).toEqual([18, 'OK', 'OK']);
    expect(gst(h('CGST %', 'SGST %'), [1, 'Rice', '1006', 10, 100, 2.5, 2.5, 1000], 1050)).toEqual([5, 'OK', 'OK']);
    expect(gst(h('CGST Rate', 'CGST Amt', 'SGST Rate', 'SGST Amt'), [1, 'Rice', '1006', 10, 100, '6%', 60, '6%', 60, 1000], 1120)).toEqual([12, 'OK', 'OK']);
    expect(gst(h('CGST%', 'SGST%', 'IGST%'), [1, 'Rice', '1006', 10, 100, 0, 0, 18, 1000], 1180)).toEqual([18, 'OK', 'OK']);
    expect(gst(h('IGST %'), [1, 'Rice', '1006', 10, 100, 18, 1000], 1180)).toEqual([18, 'OK', 'OK']);
  });
  it('one half missing is red; a GST % column goes first; money is no percent', () => {
    expect(gst(h('CGST %', 'SGST %'), [1, 'Rice', '1006', 10, 100, 9, null, 1000]).slice(0, 2)).toEqual([null, 'ERROR']);
    expect(gst(h('GST %', 'CGST %', 'SGST %'), [1, 'Rice', '1006', 10, 100, 18, 9, 9, 1000])[0]).toBe(18);
    expect(gst(h('CGST', 'SGST'), [1, 'Rice', '1006', 10, 100, 90, 90, 1000])[0]).toBeNull();
  });
  it('takes the GST out of a rate that has it, and a saved layout reads it the same way', () => {
    const f = file([...top(1180), ['Sl', 'Item name', 'HSN', 'Qty', 'Rate with GST', 'CGST %', 'SGST %', 'Amount'], [1, 'Rice', '1006', 10, 118, 9, 9, 1180]]);
    const a = readBillSheet(f), b = readBillSheet(f, { layout: a.detectedLayout });
    expect([a.lines[0].cells.rate?.value, a.header.total.state]).toEqual([100, 'OK']);
    expect([b.layoutUsed, b.lines]).toEqual(['GIVEN', a.lines]);
  });
});

describe('zeros in front, by the number format of the cell', () => {
  it('barcode, code, HSN and bill number keep them', async () => {
    const p = readBillSheet(await readSheetFile(await xlsx((wb) => {
      const ws = wb.addWorksheet('Bill');
      ws.addRows([['Bill No', 418], ['Item code', 'Barcode', 'Item name', 'HSN', 'Qty', 'Rate', 'Amount'], [123, 12345678905, 'Rice', 40120, 2, 50, 100]]);
      ws.getCell('B1').numFmt = '000000'; ws.getCell('A3').numFmt = '000000'; ws.getCell('B3').numFmt = '000000000000'; ws.getCell('D3').numFmt = '000000';
    })));
    const { code, barcode, hsn } = p.lines[0].cells;
    expect([code?.value, barcode?.value, hsn?.value, p.header.billNo.value]).toEqual(['000123', '012345678905', '040120', '000418']);
    expect([barcode?.state, barcode?.num, hsn?.state]).toEqual(['OK', undefined, 'OK']);
  });
});

describe('rate with GST', () => {
  const head = ['Item', 'Qty', 'Rate with GST', 'GST %', 'Amount'];
  it('is taken out to 6 places and marked; the bill total still proves', () => {
    const p = bill([['Rice', 10, 105, 5, 1050], ['Soap', 3, 100, 18, 300]], { head, total: 1350 });
    expect(p.lines.map((l) => [l.cells.rate?.value, l.cells.rate?.state, l.rateWithGst, l.cells.amount?.state])).toEqual([[100, 'LOOK', 105, 'OK'], [84.745763, 'LOOK', 100, 'OK']]);
    expect(codes(p)).toEqual(['BR_RATE_GST_TAKEN_OUT/LOOK', 'BR_RATE_GST_TAKEN_OUT/LOOK']);
    expect(p.checks[1].message).toBe('100 with GST is 84.745763 without GST.');
  });
  it('an amount without the GST fits too; one that fits neither is red', () => {
    expect(bill([['Rice', 10, 105, 5, 1000]], { head }).lines[0].cells.amount?.state).toBe('OK');
    const p = bill([['Rice', 10, 105, 5, 990]], { head });
    expect([p.lines[0].cells.rate?.state, codes(p)[0]]).toEqual(['ERROR', 'BR_LINE_AMOUNT/ERROR']);
  });
  it('no GST % known: said, not guessed; with the item\'s GST % it is worked out later', () => {
    const p = bill([['Rice', 10, 105, null, 1050]], { head, total: 1050 });
    expect([st(p.lines[0].cells.rate), codes(p)]).toEqual([[null, 'ERROR'], ['BR_RATE_GST_UNKNOWN/ERROR']]);
    takeGstOut(p.lines[0], 5, p.checks);
    checkSheetTotal(p, { gstOf: () => 5 });
    expect([st(p.lines[0].cells.rate), codes(p)]).toEqual([[100, 'LOOK'], ['BR_RATE_GST_TAKEN_OUT/LOOK']]);
  });
});

describe('a saved layout', () => {
  const layout: BrSheetLayout = { kind: 'XLSX', sheet: 'Bill', columns: [{ heading: 'particulars', col: 'A', meaning: 'name' }, { heading: 'nos', col: 'B', meaning: 'qty' }, { heading: 'sch', col: 'C', meaning: 'free' }, { heading: 'price', col: 'D', meaning: 'rate' }, { heading: '', col: 'E', meaning: 'mrp' }],
    header: { billNo: { label: 'ourref', cell: 'B1' }, billDate: null, total: { label: '', cell: 'D1' } } };
  const rows = (h: V[], l: V[]): BrSheetFile => file([['Our Ref', 'R/77', null, 10], h, l]);
  it('finds its columns by heading, also when they moved; an empty heading by its letter', () => {
    const p = readBillSheet(rows(['Sch', 'Particulars', 'Price', 'Nos', null], [1, 'Rice', 5, 2, 9]), { layout });
    expect(p.layoutUsed).toBe('GIVEN');
    expect(['name', 'qty', 'free', 'rate', 'mrp'].map((k) => val(p, 0, k as BrLineKey))).toEqual(['Rice', 2, 1, 5, 9]);
    expect([p.header.billNo.value, p.header.total.value, p.detectedLayout]).toEqual(['R/77', 10, null]);
  });
  it('a column the supplier added since is read by its name', () => { expect(val(readBillSheet(rows(['Particulars', 'Nos', 'Sch', 'Price', null, 'GST %'], ['Rice', 2, 1, 5, 9, 18]), { layout }), 0, 'gst')).toBe(18); });
  it('is not used when under 60 % of its headings are there', () => {
    const p = readBillSheet(file([...top(10), HEAD, [1, 'Rice', '1006', 2, 5, 10]]), { layout });
    expect([p.layoutUsed, p.lines.length, codes(p)]).toEqual(['GENERAL', 1, ['BR_LAYOUT_MISMATCH/LOOK']]);
  });
  it('what the general reading found reads the same file the same way', () => {
    const f = file([...top(10), HEAD, [1, 'Rice', '1006', 2, 5, 10]]);
    const a = readBillSheet(f), b = readBillSheet(f, { layout: a.detectedLayout });
    expect(b.layoutUsed).toBe('GIVEN');
    expect([b.lines, b.header]).toEqual([a.lines, a.header]);
    expect(a.detectedLayout?.header.total).toEqual({ label: 'billtotal', cell: 'B4' });
  });
});

describe('notes and speed', () => {
  it('hidden rows, and more than was looked at', () => {
    expect(readBillSheet(file([HEAD, [1, 'Rice', '1006', 2, 5, 10]], { hiddenParts: true, cut: true })).sheet.notes.map((n) => n.code)).toEqual(['BR_ROWS_HIDDEN', 'BR_SHEET_CUT']);
  });
  it('a sheet of long texts gives an answer of a bearable size, and says that it is not whole', () => {
    const p = readBillSheet(file([...top(10), HEAD, [1, 'Rice', '1006', 2, 5, 10], ...Array.from({ length: 900 }, (): V[] => [2, ...Array.from({ length: 59 }, () => 'long '.repeat(100).trim())])]));
    expect(JSON.stringify(p.sheet.cells).length).toBeLessThan(1_500_000);
    expect(p.sheet.cells[6].slice(0, 2)).toEqual(['1', 'Rice']);
    expect(p.sheet.notes.map((n) => n.code)).toContain('BR_CELLS_NOT_SHOWN');
  });
  it('1000 lines, 2000 lines and 5000 full rows without a heading', async () => {
    const make = (n: number) => xlsx((wb) => { const ws = wb.addWorksheet('Bill'); ws.addRow(HEAD); for (let i = 1; i <= n; i++) ws.addRow([i, `Demo item number ${i}`, '100630', 2, 5.25, 10.5]); });
    const [a, b] = [await make(1000), await make(2000)];
    let from = performance.now();
    expect(readBillSheet(await readSheetFile(a)).lines).toHaveLength(1000);
    expect(performance.now() - from).toBeLessThan(3000);
    from = performance.now();
    expect((await refusal(async () => readBillSheet(await readSheetFile(b)))).code).toBe('PUR_BILL_SHEET_TOO_MANY_LINES');
    expect(performance.now() - from).toBeLessThan(4000);
    from = performance.now();
    readBillSheet(file(Array.from({ length: BR_SHEET_LIMITS.rows }, (_, r) => Array.from({ length: 60 }, (_x, c) => `Item rate ${r} ${c}`))));
    expect(performance.now() - from).toBeLessThan(8000);
  }, 30000);
});

describe('a row that is a total only by its figures', () => {
  const H3 = ['Item', 'Qty', 'Amount'], H4 = ['Item', 'Qty', 'Rate', 'Amount'];
  const names = (p: BrSheetParsed) => p.lines.map((l) => l.cells.name?.value);
  const missed = (p: BrSheetParsed) => p.checks.filter((c) => c.code === 'BR_LINE_MISSING').map((c) => c.message);
  const two: V[][] = [['Rice', 1, 50], ['Oil', 1, 50]], two4: V[][] = [['Rice', 1, 50, 50], ['Oil', 1, 50, 50]];
  it('its figures are the sums: named, and never the bill total', () => {
    const p = bill([...two, ['Colgate Total', 2, 100]], { head: H3 });
    expect([names(p), p.header.total.value, p.header.total.state, missed(p).length, missed(p)[0]]).toEqual([['Rice', 'Oil'], null, 'LOOK', 1, expect.stringContaining('Row 9 ')]);
  });
  it('its amount is another: a line for a look', () => {
    for (const p of [bill([...two, ['Colgate Total', 2, 90]], { head: H3 }), bill([...two4, ['Colgate Total', 2, null, 140]], { head: H4 })])
      expect([names(p), p.lines[2].cells.name?.state, p.header.total.value, missed(p).length]).toEqual([['Rice', 'Oil', 'Colgate Total'], 'LOOK', null, 1]);
  });
  it('the sums with the GST of the lines, to a rupee', () => {
    const head = ['Item', 'Qty', 'Rate', 'GST %', 'Amount'], rows = (a: number): V[][] => [['Rice', 1, 50, 18, 50], ['Oil', 1, 50, 5, 50], ['Colgate Total', 2, null, null, a]];
    expect(names(bill(rows(111.5), { head }))).toEqual(['Rice', 'Oil']);
    expect(names(bill(rows(112), { head }))).toEqual(['Rice', 'Oil']);
    expect(names(bill(rows(118), { head }))).toEqual(['Rice', 'Oil', 'Colgate Total']);
  });
  it('only an amount: "Add On Pack" is named, "Less Discount" and "Round off" are sums', () => {
    const p = bill([...two4, ['Add On Pack', null, null, 50]], { head: H4 });
    expect([names(p), missed(p).length, p.header.total.value]).toEqual([['Rice', 'Oil'], 1, null]);
    expect(missed(bill([...two4, ['Less : Cash Discount', null, null, 5], ['Round off', null, null, 0.4], ['Total', null, null, 95.4]], { head: H4 }))).toEqual([]);
  });
});

describe('totals under other words', () => {
  const head = ['Item', 'Qty', 'Rate', 'Amount'];
  const words = ['Totals', 'Sum', 'Bill Value', 'Amount', 'Total Rs.', 'Total Value', 'TOTAL AMOUNT PAYABLE', 'Total Amount (INR)', 'Invoice Amount', 'Net Amount', 'Amount Payable', 'Total Invoice Value', 'Total Pcs', 'Total (Incl. Tax)', 'Total after discount', 'Net Payable', 'Total Tax Amount'];
  it.each(words)('%s', (word) => {
    for (const rows of [[['Rice', 1, 50, 50], ['Oil', 1, 50, 50], [word, 2, null, 100]], [['Rice', 1, 100, 100], [word, 1, null, 118]], [['Rice', 2, 150, 300], [word, 2, 300, 300]]] as V[][][])
      expect(bill(rows, { head }).lines).toHaveLength(rows.length - 1);
  });
  it('counts and sums of other things under the lines are no items and no bill total', () => {
    const p = bill([['Rice', 1, 50, 50], ['Oil', 1, 50, 50], ['Total Weight', 12, null, null], ['Total Discount', null, null, 4], ['Net Payable', null, null, 96]], { head });
    expect([p.lines.length, p.header.total.value, p.checks.filter((c) => c.code === 'BR_LINE_MISSING')]).toEqual([2, 96, []]);
  });
  it('the word stands in the serial number column', () => { expect(bill([[1, 'Rice', '1006', 1, 50, 50], [2, 'Oil', '1513', 1, 50, 50], ['Totals', null, null, 2, null, 100]]).lines).toHaveLength(2); });
  it('any other row without a rate that repeats the sums is for a look', () => {
    const p = bill([['Rice', 1, 50, 50], ['Oil', 1, 50, 50], ['Soap', 2, null, 100]], { head });
    expect([p.lines.length, p.lines[2].cells.name?.state, p.checks.filter((c) => c.code === 'BR_LINE_MISSING').map((c) => c.lineNo)]).toEqual([3, 'LOOK', [3]]);
    const q = bill([['Rice', 1, 50], ['Oil', 1, 50]], { head: ['Item', 'Qty', 'Amount'] });       // as the first line only: an item
    expect(q.lines[1].cells.name?.state).toBe('OK');
  });
});

describe('cess', () => {
  const line = (head: string[], row: V[], total: V = null) => { const p = bill([row], { head, total }); return { p, rate: st(p.lines[0].cells.rate), codes: codes(p) }; };
  it.each([[['CGST %', 'SGST %', 'Cess %'], [14, 14, 12]], [['GST %', 'Cess %'], [28, 12]], [['GST %', 'Cess'], [28, '12%']], [['GST %', 'Cess %', 'Cess Amt'], [28, 12, 120]]] as [string[], V[]][])('percent goes out of the rate too: %j', (tax, v) => {
    const { p, rate, codes: c } = line(['Item', 'Qty', 'Rate with GST', ...tax, 'Amount'], ['Cola', 10, 140, ...v, 1400], 1400);
    expect([rate, c, p.header.total.state]).toEqual([[100, 'LOOK'], ['BR_RATE_GST_TAKEN_OUT/LOOK'], 'OK']);
  });
  it('a rate without GST: the amount and the total with GST and cess are right', () => {
    for (const amount of [1000, 1280, 1400]) if (amount !== 1280) {
      const { p, rate, codes: c } = line(['Item', 'Qty', 'Rate', 'GST %', 'Cess %', 'Amount'], ['Cola', 10, 100, 28, 12, amount], 1400);
      expect([rate, c, p.header.total.state]).toEqual([[100, 'OK'], [], 'OK']);
    }
  });
  it.each([['Cess Amt', 50], ['Cess per piece', 5], ['Cess', 5], ['Cess %', 'x']] as [string, V][])('not a percent (%s): the rate is marked, not guessed', (heading, v) => {
    const { p, rate, codes: c } = line(['Item', 'Qty', 'Rate with GST', 'GST %', heading, 'Amount'], ['Cola', 10, 133, 28, v, 1330], 1330);
    expect([rate, c.includes('BR_RATE_GST_UNKNOWN/ERROR'), c.includes('BR_LINE_AMOUNT/ERROR')]).toEqual([[null, 'ERROR'], true, false]);
    takeGstOut(p.lines[0], 28, p.checks);
    expect(p.lines[0].cells.rate?.value).toBeNull();
  });
  it('not a percent, and a rate without GST: no red for the cess, red for a wrong amount', () => {
    const at = (amount: number) => line(['Item', 'Qty', 'Rate', 'GST %', 'Cess Amt', 'Amount'], ['Cola', 10, 100, 28, 50, amount]);
    expect([at(1000).rate, at(1280).rate]).toEqual([[100, 'OK'], [100, 'OK']]);
    expect([at(1330).rate, at(1330).codes.filter((c) => c.endsWith('ERROR'))]).toEqual([[100, 'LOOK'], []]);
    expect(at(900).codes).toContain('BR_LINE_AMOUNT/ERROR');
  });
  it('no cess on the line: as before; the item\'s GST % of the second call has the cess added', () => {
    expect(line(['Item', 'Qty', 'Rate with GST', 'GST %', 'Cess %', 'Amount'], ['Soap', 10, 118, 18, 0, 1180]).rate).toEqual([100, 'LOOK']);
    const { p } = line(['Item', 'Qty', 'Rate with GST', 'Cess %', 'Amount'], ['Cola', 10, 140, 12, 1400], 1400);
    takeGstOut(p.lines[0], 28, p.checks);
    checkSheetTotal(p, { gstOf: () => 28 });
    expect([p.lines[0].cells.rate?.value, p.header.total.state, codes(p)]).toEqual([100, 'OK', ['BR_RATE_GST_TAKEN_OUT/LOOK']]);
  });
});

describe('the header, second round', () => {
  const table: V[][] = [[], HEAD, [1, 'Rice', '1006', 1, 100, 100]];
  const head = (...rows: V[][]) => { const p = readBillSheet(file([...rows, ...table])); return { no: st(p.header.billNo), date: st(p.header.billDate), total: st(p.header.total), codes: codes(p) }; };
  it.each(['Ref No', 'Previous Bill No', 'Original Invoice No', 'Last Bill No', 'Old Invoice No'])('%s loses against the invoice number, above or below it', (label) => {
    expect(head(['Invoice No', 'A1'], [label, 'B7']).no).toEqual(['A1', 'OK']);
    expect(head([label, 'B7'], ['Invoice No', 'A1']).no).toEqual(['A1', 'OK']);
  });
  it.each(['Previous Bill Date', 'Original Invoice Date', 'Last Invoice Date', 'Payment Due on Bill Date'])('%s loses against the invoice date', (label) => {
    expect(head(['Invoice No', 'A1'], [label, day('2026-11-01')], ['Invoice Date', day('2026-12-20')]).date).toEqual(['2026-12-20', 'OK']);
    expect(head(['Invoice No', 'A1'], [label, day('2026-11-01')], ['Date', day('2026-12-20')]).date).toEqual(['2026-12-20', 'OK']);
  });
  it('a date beside another bill\'s number loses too; beside "Ref No" it may be the only one', () => {
    expect(head(['Invoice No.', 'A1', 'Dated', day('2026-12-26')], ['Original Invoice No.', 'B9', 'Dated', day('2026-10-26')]).date).toEqual(['2026-12-26', 'OK']);
    expect(head(['Original Invoice No.', 'B9', 'Dated', day('2026-10-26')], ['Invoice No.', 'A1', 'Dated', day('2026-12-26')]).date).toEqual(['2026-12-26', 'OK']);
    expect(head(['Original Invoice No: B9', null, 'Dated: 26-10-2026'], ['Invoice No.', 'A1', 'Dated', day('2026-12-26')]).date).toEqual(['2026-12-26', 'OK']);
    expect(head(['Ref No', 'A9', null, 'Date', day('2026-12-26')]).date).toEqual(['2026-12-26', 'OK']);
  });
  it('alone it is for a look', () => { expect(head(['Previous Bill No', 'B7'], ['Date', day('2026-12-20')]).no[1]).toBe('LOOK'); });
  it('two real numbers are still for a look', () => { expect(head(['Invoice No', 'A1'], ['Bill No', 'B7']).codes).toContain('BR_TWO_FOUND/LOOK'); });
  it.each<[string, V]>([['Phone No', '9876543210'], ['PAN No', 'ABCDE1234F'], ['Mobile No', '9876543210'], ['FSSAI No', '12345678901234'], ['A/c No', '1234567']])('a date in a row beside %s is the bill date', (label, v) => {
    expect(head(['Invoice No', 'A1'], [label, v, null, 'Date', '20-12-2026']).date).toEqual(['2026-12-20', 'OK']);
    expect(head(['Invoice No', 'A1'], [label, v, null, 'Dated', day('2026-12-20')]).date).toEqual(['2026-12-20', 'OK']);
  });
  it('a date beside an order number is still the date of the order', () => { expect(head(['Invoice No', 'A1'], ['PO No', '55', null, 'Phone No', '98765', null, 'Date', '20-12-2026']).date[0]).toBeNull(); });
  it.each(['Net Amount (After Discount)', 'Total Amount (Less Discount)', 'Total (Items: 3)', 'Grand Total (Qty 10)'])('%s is the bill total', (label) => {
    expect(head(['Bill No', 'A1'], [label, 100]).total).toEqual([100, 'OK']);
    expect(st(bill([[1, 'Rice', '1006', 1, 100, 100], [null, label, null, null, null, 100]]).header.total)).toEqual([100, 'OK']);
  });
  it.each(['Total (Qty)', 'Total Discount', 'Total Items'])('%s is not', (label) => { expect(head(['Bill No', 'A1'], [label, 100]).total[0]).toBeNull(); });
});

describe('a file that Read bill saved as Excel', () => {
  const H = ['Sl no', 'Item name', 'HSN', 'Qty', 'Unit', 'Rate', 'GST %', 'Amount', 'Please check'];
  const n = (label: string, v: V, note: V = null): V[] => [null, label, null, null, null, null, null, v, note];
  const saved = (o: { a1?: string; total?: V; name?: string; lines?: V[][]; charges?: V[][]; tax?: V; first?: string; head?: string[]; sum?: number } = {}): V[][] => {
    const lines = o.lines ?? [[1, 'Rice', '1006', 10, 'KG', 100, 5, 1000, null], [2, 'Soap', '3401', 10, 'PCS', 50, 18, 500, 'Read from a picture: compare the name with the bill.']], charges = o.charges ?? [n('LABOUR', 100)], tax = o.tax === undefined ? 158 : o.tax;
    return [[o.a1 ?? 'Purchase bill read by NexERP 1'], ['Supplier', null, o.name ?? 'Demo Traders'], ['Supplier GSTIN', null, GSTIN], ['Bill no', null, 'D/418'], ['Bill date', null, day('2026-12-26')], ['Bill total', null, o.total === undefined ? 1758 : o.total], [], o.head ?? H,
      ...lines, ...charges, [], n(o.first ?? 'Taxable value', sum(o.sum ?? 1600)), ...(o.first ? [] : [n('Total GST', tax)]), n('Round off', 0), n('Total', sum(1758, '=SUM(H14:H16)')), n('Bill total', sum(1758, '=IF(C6="","",C6)')), n('Difference', sum(0, '=ROUND(H17-N(H18),2)'), { ...sum(0, '=IF(1)'), k: 'T', t: 'OK, the lines add up to the bill total.' })];
  };
  const get = (o: Parameters<typeof saved>[0] = {}, opts: Parameters<typeof readBillSheet>[1] = {}) => readBillSheet(file(saved(o)), opts);
  it('the sample', async () => {
    const p = readBillSheet(await readSheetFile(readFileSync(join(__dirname, 'fixtures-sheet', 'sample-read-bill.xlsx'))));
    expect([p.savedBill, p.template, p.layoutUsed, p.detectedLayout, p.lines.length]).toEqual([true, false, 'GENERAL', null, 6]);
    expect(p.lines[5]).toMatchObject({ charge: true, row: 14, cells: { name: { value: 'Freight charges' }, amount: { value: 100 } } });
    expect([p.supplierName?.name, p.header.billNo.value, p.header.billDate.value, st(p.header.total), p.header.total.at, p.header.tax.value, p.header.roundOff.value]).toEqual(['ZT SAMPLE TRADERS', 'ZT/26-27/1184', '2026-12-26', [18810, 'OK'], 'C6', 1279.5, 0.5]);
    expect([p.lines[2].note, p.lines[3].note, p.lines[0].note]).toEqual(['43 x 32.50 is 1397.50, the bill says 1560.00.', 'Read from a picture: compare the name with the bill.', undefined]);
    expect(codes(p)).toEqual(['BR_LINE_AMOUNT/ERROR', 'BR_GSTIN_CHECK/LOOK']);
  });
  it('a name and an amount only is a charge; the total is proved by C6; the note stays a note', () => {
    const p = get();
    expect(p.lines.map((l) => [l.cells.name?.value, l.cells.amount?.value, l.charge, l.note])).toEqual([['Rice', 1000, undefined, undefined], ['Soap', 500, undefined, 'Read from a picture: compare the name with the bill.'], ['LABOUR', 100, true, undefined]]);
    expect([p.savedBill, st(p.header.total), p.checks, p.sheet.leftOut]).toEqual([true, [1758, 'OK'], [], { noQty: 0, totals: 0 }]);
  });
  it('C6 is empty: no total, for a look', () => { const p = get({ total: null }); expect([p.header.total.value, p.header.total.state, codes(p)]).toEqual([null, 'LOOK', ['BR_CELL_UNREAD/LOOK']]); });
  it('C6 is wrong: said, whatever Total and Difference say', () => { const p = get({ total: 1858 }); expect([st(p.header.total), codes(p), p.checks[0].message]).toEqual([[1858, 'LOOK'], ['BR_LINES_TOTAL/ERROR'], 'The lines add up to 1600.00 (1758.00 with GST), the bill says 1858.00: a line may be missing or misread.']); });
  it('the supplier\'s saved layout is not used', () => {
    const layout: BrSheetLayout = { kind: 'XLSX', sheet: 'Bill', columns: [{ heading: 'itemname', col: 'B', meaning: 'name' }, { heading: 'qty', col: 'D', meaning: 'qty' }, { heading: 'rate', col: 'F', meaning: 'rateGst' }], header: {} };
    const p = get({}, { layout });
    expect([p.layoutUsed, p.lines[0].rateWithGst, p.checks]).toEqual(['GENERAL', undefined, []]);
  });
  it('names like totals, charges without a name or an amount, a line typed under the charges', () => {
    const p = get({ name: 'Total Traders', lines: [[1, 'Total', '1006', 10, 'KG', 100, 5, 1000], [2, 'Freight Tape', '3401', null, null, null, 18, 500]], charges: [n('Taxable value', 60), [null, null, null, null, null, null, null, 40], n('Hamali', null), [null, 'Oil', null, 1, null, 10, 5, 10]] });
    expect(p.supplierName?.name).toBe('TOTAL TRADERS');
    expect(p.lines.map((l) => [l.cells.name?.value ?? null, l.cells.name?.state, l.cells.amount?.value ?? null, l.cells.amount?.state, !!l.charge])).toEqual([['Total', 'OK', 1000, 'OK', false], ['Freight Tape', 'OK', 500, 'OK', false], ['Taxable value', 'OK', 60, 'OK', true], [null, 'ERROR', 40, 'OK', true], ['Hamali', 'OK', null, 'ERROR', true], ['Oil', 'OK', 10, 'OK', false]]);
    expect(p.lines[1].cells.qty?.state).toBe('ERROR');
  });
  it('amounts with the GST in them; the optional columns', () => {
    const head = ['Sl no', 'Item name', 'HSN', 'Qty', 'Free', 'Unit', 'Rate', 'Disc %', 'GST %', 'Amount', 'MRP', 'Supplier item code', 'Barcode', 'Batch', 'Expiry', 'Please check'];
    const rows = saved({ first: 'Sub total', charges: [], sum: 1000, total: 1000, head, lines: [[1, "'=Rice", '0100', 10, 1, 'KG', 100, null, 0, 1000, 130, 'A7', '0890000000017', 'B1', day('2027-01-31'), 'Compare the coloured cells with the bill.']] });
    const p = readBillSheet(file(rows.map((r, i) => (i > 9 && r.length ? [null, r[1], null, null, null, null, null, null, null, r[7]] : r))));
    expect(Object.fromEntries(Object.entries(p.lines[0].cells).map(([k, c]) => [k, c?.value]))).toEqual({ name: '=Rice', hsn: '0100', qty: 10, free: 1, unit: 'KG', rate: 100, disc: null, gst: 0, amount: 1000, mrp: 130, code: 'A7', barcode: '0890000000017', batch: 'B1', expiry: '2027-01-31' });
    expect([p.lines[0].note, st(p.header.total), p.checks]).toEqual(['Compare the coloured cells with the bill.', [1000, 'OK'], []]);
  });
  it.each(['Purchase bill read by NexERP 2', 'Purchase bill read by NexERP'])('"%s" is read as any sheet, with a note', (a1) => {
    const p = get({ a1 });
    expect([p.savedBill, p.sheet.notes.map((x) => x.code), p.lines.length > 0]).toEqual([false, ['BR_SAVED_BY_OTHER_VERSION'], true]);
  });
  it('is picked among several sheets; any other file has no flag', () => {
    const f = { ...file(saved()) };
    f.sheets.push(grid([['x', 1]], { name: 'Mine' }));
    expect(readBillSheet(f)).toMatchObject({ needSheet: false, savedBill: true, sheet: { name: 'Bill' } });
    expect(bill([[1, 'Rice', '1006', 1, 1, 1]]).savedBill).toBe(false);
  });
  it('charges in any sheet: the GST of the lines is not held against the printed GST', () => {
    const p = bill([[1, 'Rice', '1006', 1, 100, 5, 100], [null, 'Freight Charges', null, null, null, null, 100], [null, 'IGST', null, null, null, null, 23], [null, 'Total', null, null, null, null, 223]], { head: ['Sl', 'Item name', 'HSN', 'Qty', 'Rate', 'GST %', 'Amount'] });
    expect([p.checks, p.header.total.state]).toEqual([[], 'OK']);
  });
});

describe('third round: the sums of a saved file', () => {
  const H = ['Sl no', 'Item name', 'HSN', 'Qty', 'Unit', 'Rate', 'GST %', 'Amount', 'Please check'];
  const n = (label: string, v: V): V[] => [null, label, null, null, null, null, null, v];
  const SUMS: V[][] = [n('Taxable value', sum(1600, '=SUM(H9:H12)')), n('Total GST', 158), n('Round off', 0), n('Total', sum(1758, '=SUM(H14:H16)')), n('Bill total', sum(1758, '=IF(C6="","",C6)')), n('Difference', sum(0, '=ROUND(H17-N(H18),2)'))];
  const get = (sums: V[][], o: { charges?: V[][]; d?: V[]; total?: V; gstin?: string } = {}) => {
    const d = o.d ?? [], row = (label: string, v: V, i: number): V[] => (d[i] === undefined ? [label, null, v] : [label, null, v, d[i]]);
    return readBillSheet(file([['Purchase bill read by NexERP 1'], ['Supplier', null, 'Demo Traders'], row('Supplier GSTIN', o.gstin ?? GSTIN, 0), row('Bill no', 'D/418', 1), row('Bill date', day('2026-12-26'), 2), row('Bill total', o.total === undefined ? 1758 : o.total, 3), [], H,
      [1, 'Rice', '1006', 10, 'KG', 100, 5, 1000], [2, 'Soap', '3401', 10, 'PCS', 50, 18, 500], ...(o.charges ?? [n('LABOUR', 100)]), [], ...sums]));
  };
  const charges = (p: BrSheetParsed) => p.lines.filter((l) => l.charge).map((l) => `${String(l.cells.name?.value)} ${String(l.cells.amount?.value)}`);
  const without = (...names: string[]) => SUMS.filter((r) => !names.includes(r[1] as string));
  const renamed = (from: string, to: string) => SUMS.map((r) => (r[1] === from ? [null, to, ...r.slice(2)] : r));
  it.each<[string, V[][]]>([
    ['Round off deleted', without('Round off')], ['Round off emptied', SUMS.map((r) => (r[1] === 'Round off' ? [] : r))], ['Round off without a value', renamed('Round off', 'Round off').map((r) => (r[1] === 'Round off' ? [null, 'Round off'] : r))], ['Round off renamed', renamed('Round off', 'Rounding')],
    ['Taxable value deleted', without('Taxable value')], ['Taxable value renamed', renamed('Taxable value', 'Goods')], ['Taxable value renamed, saved without formulas', renamed('Taxable value', 'Goods').map((r) => (r.length ? n(r[1] as string, (r[7] as { n?: number } | null)?.n ?? (r[7])) : r))],
    ['the last three deleted', without('Total', 'Bill total', 'Difference')], ['only the last two left', without('Taxable value', 'Total GST', 'Round off', 'Total')], ['only Total GST left', SUMS.slice(1, 2)], ['none left', []], ['all as written', SUMS],
  ])('%s: no sum becomes a charge', (_what, sums) => {
    const p = get(sums);
    expect([charges(p), p.lines.length, p.header.total.value, p.checks.filter((c) => c.code === 'BR_LINE_MISSING')]).toEqual([['LABOUR 100'], 3, 1758, []]);
    if (sums.some((r) => r[1] === 'Total GST')) expect([p.header.tax.value, p.header.total.state]).toEqual([158, 'OK']);
  });
  it.each(['Round off', 'Taxable value', 'Sub total', 'Total', 'Difference'])('a charge that is called "%s" stays a charge', (name) => {
    expect(charges(get(SUMS, { charges: [n('LABOUR', 60), n(name, 40)] }))).toEqual(['LABOUR 60', `${name} 40`]);
  });
  it('a charge that cannot be told from a sum is not lost without a word', () => {
    const p = get(without('Taxable value'), { charges: [n('LABOUR', 60), n('Sub total', 40)] });
    expect(charges(p).length === 2 || p.checks.some((c) => c.code === 'BR_LINE_MISSING' && c.message.startsWith('Row 12 '))).toBe(true);
    const q = get(without('Round off', 'Taxable value', 'Total GST'), { charges: [n('LABOUR', 60), n('Round off', 40)] });
    expect(q.header.roundOff.value === 40 || charges(q).length === 2).toBe(true);
  });
  const NAMES: [string, string][] = [['Total', 'Grand Total'], ['Total', 'Net'], ['Total', 'Total Rs'], ['Total', ''], ['Taxable value', 'Goods'], ['Total GST', 'My tax'], ['Round off', 'Paise'], ['Bill total', 'As printed'], ['Difference', 'Off by']];
  const flat = (rows: V[][]) => rows.map((r) => n(r[1] as string, typeof r[7] === 'object' ? (r[7] as { n?: number } | null)?.n ?? null : r[7]));
  it.each(NAMES)('only "%s" renamed to "%s": nothing becomes a charge, nothing is lost', (from, to) => {
    const saved = renamed(from, to), empty = saved.map((r) => (r[1] === 'Bill total' || r[1] === 'As printed' ? n(r[1], null) : r[1] === 'Difference' || r[1] === 'Off by' ? n(r[1], sum(1758, '=ROUND(H17-N(H18),2)')) : r));
    for (const [rows, total] of [[saved, 1758], [flat(saved), 1758], [empty, null], [flat(empty), null]] as [V[][], V][]) for (const list of [[n('LABOUR', 100)], [n('LABOUR', 60), n('Taxable value', 40)], [n('LABOUR', 60), n('Round off', 40)]]) {
      const p = get(rows, { total, charges: list });
      expect([charges(p), p.header.taxable.value, p.header.tax.value, p.header.roundOff.value]).toEqual([list.map((c) => `${c[1] as string} ${c[7] as number}`), 1600, 158, 0]);
      expect(codes(p)).toEqual(total === null ? ['BR_CELL_UNREAD/LOOK'] : []);
    }
  });
  it('a sum without a saved result is not yellow', () => { expect(get(SUMS.map((r) => (r[1] === 'Taxable value' ? n('Taxable value', F('=SUM(H9:H12)')) : r))).header.taxable).toMatchObject({ value: null, state: 'OK' }); });
  it('a line typed under the sums is named, and the sums stay sums', () => {
    const p = get([...SUMS, [3, 'Oil', '1513', 1, 'KG', 10, 5, 10]]);
    expect([charges(p), p.lines.length, p.checks.filter((c) => c.code === 'BR_LINE_MISSING').length]).toEqual([['LABOUR 100'], 3, 1]);
  });
  it('a text in D3 to D6 is a doubt', () => {
    const p = get(SUMS, { d: ['Compare the GSTIN', 'Compare the number', "'- 5 or 6", 'Compare the total'] });
    expect([p.header.billNo, p.header.billDate, p.header.total].map((c) => [c.value, c.state, c.note])).toEqual([['D/418', 'LOOK', 'Compare the number'], ['2026-12-26', 'LOOK', '- 5 or 6'], [1758, 'LOOK', 'Compare the total']]);
    expect(p.checks.map((c) => [c.code, c.level, c.cells[0], c.message])).toEqual([['BR_SAVED_DOUBT', 'LOOK', 'gstin', 'Compare the GSTIN'], ['BR_SAVED_DOUBT', 'LOOK', 'billNo', 'Compare the number'], ['BR_SAVED_DOUBT', 'LOOK', 'billDate', '- 5 or 6'], ['BR_SAVED_DOUBT', 'LOOK', 'total', 'Compare the total']]);
    checkSheetTotal(p); checkSheetTotal(p);
    expect([p.header.total.state, p.checks.length]).toEqual(['LOOK', 4]);
  });
  describe('the reason beside a value and our own check are not both said (29-12)', () => {
    const top = (v: { gstin?: V; no?: V; date?: V; total?: V }, d: { gstin?: string; no?: string; date?: string; total?: string }) => {
      const p = readBillSheet(file([['Purchase bill read by NexERP 1'], ['Supplier', null, 'DEMO TRADERS'], ['Supplier GSTIN', null, v.gstin ?? null, d.gstin ?? null], ['Bill no', null, v.no ?? null, d.no ?? null], ['Bill date', null, v.date ?? null, d.date ?? null], ['Bill total', null, v.total ?? null, d.total ?? null], [],
        ['Sl no', 'Item name', 'HSN', 'Qty', 'Rate', 'Amount'], [1, 'Rice', '1006', 1, 10, 10]]));
      checkSheetTotal(p); checkSheetTotal(p);
      return { said: p.checks.filter((c) => c.lineNo === null).map((c) => [c.code, c.level, c.cells[0], c.message]), states: [p.header.billNo.state, p.header.billDate.state, p.header.total.state] };
    };
    const good = { no: 'D/418', date: '26-12-2026', total: 10 }, bad = '33AAAAA0003A1Z9', digit = `The supplier GSTIN reads "${bad}": its check digit is wrong.`;
    const own = ['BR_GSTIN_CHECK', 'LOOK', 'gstin', `${digit} Pick the supplier by hand.`];
    it.each([[digit], ['Compare this with the bill.']])('a wrong check digit: %s', (gstin) => expect(top({ ...good, gstin: bad }, { gstin }).said).toEqual([own]));
    it('what the saved reason says besides stays', () => {
      const other = 'The supplier GSTIN is of another state, but the bill charges CGST + SGST.';
      expect(top({ ...good, gstin: bad }, { gstin: `${digit} ${other}` }).said).toEqual([['BR_SAVED_DOUBT', 'LOOK', 'gstin', other], own]);
      expect(top({ ...good, gstin: bad }, { gstin: other }).said).toEqual([['BR_SAVED_DOUBT', 'LOOK', 'gstin', other], own]);
      expect(top({ ...good, gstin: '33AAAAA0003A1Z6' }, { gstin: digit }).said).toEqual([['BR_SAVED_DOUBT', 'LOOK', 'gstin', digit]]);          // corrected in the file: still for a look
    });
    it('an empty bill no, date and total: the saved reason, as red as before', () => {
      const no = '"D/4?8" on the bill could not be read.', date = 'The bill date could not be read. Type it from the bill.', total = 'This could not be read. Type it from the bill.';
      const r = top({}, { no, date, total });
      expect(r.said).toEqual([['BR_SAVED_DOUBT', 'ERROR', 'billNo', no], ['BR_SAVED_DOUBT', 'ERROR', 'billDate', date], ['BR_SAVED_DOUBT', 'LOOK', 'total', total]]);
      expect(r.states).toEqual(['ERROR', 'ERROR', 'LOOK']);
    });
    it('a value taken out since: that it is missing is said; a reason of another kind stays beside it', () => {
      const r = top({}, { no: 'Compare this with the bill.', total: 'The e-invoice QR counts 5 items, 4 were read.' });
      expect(r.said.map((c) => [c[0], c[2]]).sort()).toEqual([['BR_CELL_UNREAD', 'billDate'], ['BR_CELL_UNREAD', 'billNo'], ['BR_CELL_UNREAD', 'total'], ['BR_SAVED_DOUBT', 'total']]);
      expect(r.states).toEqual(['ERROR', 'ERROR', 'LOOK']);
    });
    it('a value that cannot be read now, or no reason beside it: our own check stays', () => {
      expect(top({ ...good, date: 'soon' }, { date: 'The bill date could not be read. Type it from the bill.' }).said.map((c) => c[0])).toContain('BR_CELL_UNREAD');
      expect(top({}, {}).said.map((c) => c[0])).toEqual(['BR_CELL_UNREAD', 'BR_CELL_UNREAD', 'BR_CELL_UNREAD']);
    });
  });
  it('the value is only what stands in C; an empty D says nothing', () => {
    const p = get(SUMS, { total: null, d: [null, ' ', null, 5] });
    expect([p.header.total.value, p.header.total.state, p.header.total.note, p.header.billNo.state, p.header.billNo.note]).toEqual([null, 'LOOK', '5', 'OK', undefined]);
  });
  it('a column put in before the values moves both', () => {
    const f = file([['Purchase bill read by NexERP 1'], ['Bill no', null, null, 'D/418', 'look'], ['Bill total', null, null, 10], [], ['Sl no', 'Item name', 'My own', 'HSN', 'Qty', 'Rate', 'Amount'], [1, 'Rice', 'x', '1006', 1, 10, 10]]);
    const p = readBillSheet(f);
    expect([p.header.billNo.value, p.header.billNo.note, p.header.total.value, p.header.total.state]).toEqual(['D/418', 'look', 10, 'OK']);
  });
});

describe('third round: cess in money, or without a unit', () => {
  const line = (cess: string, v: V, q: number, rate: number, amount: V, o: { total?: V; r?: string; gst?: V } = {}) => bill([['Cola', q, rate, o.gst === undefined ? 28 : o.gst, v, amount]], { head: ['Item', 'Qty', o.r ?? 'Rate', 'GST %', cess, 'Amount'], total: o.total ?? null });
  const level = (p: BrSheetParsed) => p.checks.find((c) => c.code === 'BR_LINE_AMOUNT')?.level ?? null;
  it('explained by the cess of the line, or of each piece: for a look', () => {
    expect([level(line('Cess Amt', 20, 10, 100, 1300)), level(line('Cess per unit', 2, 10, 100, 1300)), level(line('Cess', 20, 10, 100, 1300))]).toEqual(['LOOK', 'LOOK', 'LOOK']);
    expect(level(line('Cess Amt', 20, 10, 128, 1300, { r: 'Rate with GST' }))).toBe('LOOK');
  });
  it('not explained: red', () => {
    expect([level(line('Cess Amt', 20, 1, 100, 1300)), level(line('Cess Amt', 20, 10, 100, 1350)), level(line('Cess Amt', 140, 100, 142, 1420, { r: 'Rate with GST' })), level(line('Cess Amt', 'x', 10, 100, 1500))]).toEqual(['ERROR', 'ERROR', 'ERROR', 'ERROR']);
  });
  it('a bare "Cess" that the amounts show to be a percent', () => {
    const p = line('Cess', 12, 10, 100, 1400, { total: 1400 });
    expect([p.lines[0].cess, p.checks, p.header.total.state]).toEqual([12, [], 'OK']);
    const q = bill([['Cola', 10, 140, 28, 12, 120, 1400]], { head: ['Item', 'Qty', 'Rate with GST', 'GST %', 'Cess', 'Cess Amt', 'Amount'], total: 1400 });
    expect([q.lines[0].cells.rate?.value, codes(q)]).toEqual([100, ['BR_RATE_GST_TAKEN_OUT/LOOK']]);
    // one line shows it, another says nothing
    const r = bill([['Cola', 10, 100, 28, 12, 1400], ['Soda', 10, 50, 28, 12, 500]], { head: ['Item', 'Qty', 'Rate', 'GST %', 'Cess', 'Amount'] });
    expect(r.lines.map((l) => l.cess)).toEqual([12, 12]);
  });
  it('not clear: as before, and the total says why', () => {
    expect(line('Cess', 12, 10, 140, 1400, { r: 'Rate with GST' }).lines[0].cells.rate?.value).toBeNull();
    expect(line('Cess', 100, 1, 100, 228).lines[0].cess).toBeNull();                              // 100 % and 100.00 are the same here
    const says = (p: BrSheetParsed) => p.checks.find((c) => c.code === 'BR_LINES_TOTAL')?.message ?? '';
    const p = line('Cess Amt', 20, 10, 100, 1000, { total: 1300 });
    expect([says(p).includes('cess'), says(p).includes('GST % of every line')]).toEqual([true, false]);
    const q = line('Cess Amt', 0, 10, 100, 1000, { total: 1300, gst: null });
    expect([says(q).includes('cess'), says(q).includes('GST % of every line')]).toEqual([false, true]);
  });
});

describe('third round: no needless words on a bill that adds up', () => {
  const head = ['Sl', 'Item name', 'HSN', 'Qty', 'Rate', 'GST %', 'Amount'];
  const rows = (total: number): V[][] => [[1, 'Rice', '1006', 1, 100, 18, 100], [2, 'Oil', '1512', 1, 100, 18, 100], [null, 'Sub Total', null, null, null, null, 200], [null, 'CGST @ 9%', null, null, null, null, 18], [null, 'SGST @ 9%', null, null, null, null, 18], [null, 'Grand Total', null, null, null, null, total], [],
    ['HSN', 'Taxable Value', 'CGST', null, 'SGST', null, 'Total Tax'], [null, null, 'Rate', 'Amount', 'Rate', 'Amount'], ['1006', 100, 9, 9, 9, 9, 18], ['1512', 100, 9, 9, 9, 9, 18], ['Total', 200, null, 18, null, 18, 36]];
  const missed = (p: BrSheetParsed) => p.checks.filter((c) => c.code === 'BR_LINE_MISSING').length;
  it('the HSN summary under the grand total', () => {
    const p = bill(rows(236), { head, total: 236 }), q = bill(rows(240), { head, total: 240 });
    expect([p.lines.length, p.checks, p.sheet.leftOut.totals]).toEqual([2, [], q.sheet.leftOut.totals]);
    expect(missed(q)).toBeGreaterThan(0);
  });
  it('another row under the total is still named: it may be an item typed there', () => {
    const p = bill([...rows(236).slice(0, 6), [null, 'Salt', '2501', 1, 10, 5, 12], [null, 'Sugar', null, 1, 20, 5, 25]], { head, total: 236 });
    expect(missed(p)).toBe(2);
  });
  it('named totals of the groups', () => {
    const g = (total: V) => bill([['Lux', 1, 50, 50], ['Dove', 1, 50, 50], ['Soap total', 2, null, 100], ['Dal', 2, 50, 100], ['Grain total', 2, null, 100]], { head: ['Item', 'Qty', 'Rate', 'Amount'], total });
    expect([g(200).checks, g(200).sheet.leftOut.totals]).toEqual([[], 2]);
    expect([missed(g(250)), missed(g(null))]).toEqual([2, 2]);
  });
  it('a total that the sheet itself works out proves nothing: they are named', () => {
    const p = bill([['Lux', 1, 50, 50], ['Dove', 1, 50, 50], ['Soap total', 2, null, 100], ['Total', 2, null, sum(100, '=SUM(D7:D8)')]], { head: ['Item', 'Qty', 'Rate', 'Amount'] });
    expect([p.header.total.state, missed(p)]).toEqual(['LOOK', 1]);
  });
  it('with the second call the words go and come with the verdict', () => {
    const make = () => bill([['Lux', 1, 50, null, 50], ['Dove', 1, 50, null, 50], ['Soap total', 2, null, null, 100]], { head: ['Item', 'Qty', 'Rate', 'GST %', 'Amount'], total: 118 });
    const p = make();
    expect(missed(p)).toBe(1);
    checkSheetTotal(p, { gstOf: () => 18 });
    expect([p.checks, p.header.total.state]).toEqual([[], 'OK']);
    checkSheetTotal(p, { gstOf: () => 5 }); checkSheetTotal(p, { gstOf: () => 5 });
    expect(missed(p)).toBe(1);
  });
  it('serial numbers with an unnumbered line or a charge between them', () => {
    const jump = (nos: V[]) => bill(nos.map((s, i): V[] => [s, `Item ${i}`, '1006', 1, 5, 5])).checks.filter((c) => c.message.startsWith('The serial')).map((c) => c.message.slice(0, 33));
    expect([jump([1, 2, null, 3, 4]), jump([1, 2, null, 4, 5])]).toEqual([[], []]);
    expect([jump([1, 2, 4, 5]), jump([1, 2, null, 6, 7]), jump([1, 2, null, 2, 3])]).toEqual([['The serial numbers go from 2 to 4'], ['The serial numbers go from 2 to 6'], ['The serial numbers go from 2 to 2']]);
    expect(bill([[1, 'A', '1006', 1, 5, 5], [null, 'Freight', null, null, null, 5], [2, 'B', '1006', 1, 5, 5], [3, 'C', '1006', 1, 5, 5]], { total: 20 }).checks).toEqual([]);
  });
});

describe('third round: an amount that is a formula without a saved result', () => {
  it('quantity and rate are there: one note, nothing yellow', () => {
    const p = bill([['Rice', 2, 50, F('=B7*C7')], ['Oil', 1, 50, F('=B8*C8')]], { head: ['Item', 'Qty', 'Rate', 'Amount'], total: 150 });
    expect([p.lines.map((l) => l.cells.amount?.state), p.checks, p.sheet.notes.map((x) => x.message)]).toEqual([['OK', 'OK'], [], ['The amount of 2 lines is a formula with no saved result. Quantity x rate was used to check the bill total.']]);
    const q = bill([['Rice', 2, 50, F('=B7*C7')]], { head: ['Item', 'Qty', 'Rate with GST', 'Amount'], total: 100 });      // the GST % is not known yet
    expect([q.lines[0].cells.amount?.state, q.sheet.notes.length]).toEqual(['OK', 1]);
  });
  it('it cannot be worked out: for a look, and said', () => {
    const p = bill([['Rice', 2, F('=9*9')], ['Oil', 1, 50]], { head: ['Item', 'Qty', 'Amount'], total: 150 });
    expect([st(p.lines[0].cells.amount), p.checks[0], p.sheet.notes, p.header.total.state]).toEqual([[null, 'LOOK'], expect.objectContaining({ code: 'BR_FORMULA_NO_RESULT', level: 'LOOK', lineNo: 1, cells: ['amount'] }), [], 'LOOK']);
    const q = bill([['Rice', 2, null, F('=9*9')], ['Oil', 1, 50, 50]], { head: ['Item', 'Qty', 'Rate', 'Amount'] });
    expect(q.lines.map((l) => l.cells.amount?.state)).toEqual(['LOOK', 'OK']);
  });
});
