import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import * as ExcelJS from 'exceljs';
import { layoutProblem } from '../bill-read.dto';
import { checkSheetTotal, checkTwoRates, readBillSheet, readRateAgain, type BrSheetParsed } from '../bill-read.sheet';
import { sheetLayoutProblem } from '../bill-read.sheet.dto';
import { readSheetFile } from '../bill-read.sheet-file';
import { BR_TEMPLATE_COLUMNS, writeBillTemplate, type BrTemplateItem } from '../bill-read.template';
import { BR_LINE_KEYS } from '../bill-read.types';

// Template 2 (plan-template-2-columns-2026-12-30): HSN Code, Rate with GST, Scheme Disc %
//   A code  B barcode  C name  D HSN  E unit  F qty  G free  H rate without  I rate with  J disc  K scheme  L GST  M MRP  N batch  O expiry
type Values = Record<string, ExcelJS.CellValue>;
async function fill(values: Values, items: BrTemplateItem[] = []): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load((await writeBillTemplate({ items })) as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
  for (const [at, v] of Object.entries({ C4: 'T2/1', C5: new Date(Date.UTC(2026, 11, 30)), ...values })) wb.getWorksheet('Bill')!.getCell(at).value = v;
  return Buffer.from(await wb.xlsx.writeBuffer());
}
const read = async (values: Values, items?: BrTemplateItem[]) => readBillSheet(await readSheetFile(await fill(values, items), 'x.xlsx'));
/** One line of 10 pieces with GST 18 %. */
const line = (values: Values, total: number | null = null) => read({ C6: total, C9: 'Demo Rice', F9: 10, L9: 18, ...values });
const said = (p: BrSheetParsed, about?: string) => p.checks.filter((c) => !about || c.cells.includes(about)).map((c) => `${c.code}/${c.level}`);
const cell = (p: BrSheetParsed, k: 'rate' | 'sch' | 'disc' | 'hsn', i = 0) => [p.lines[i].cells[k]?.value, p.lines[i].cells[k]?.state, p.lines[i].cells[k]?.at];
/** The Bill sheet as text: as .csv, or as rows copied in Excel. */
const asText = async (buffer: Buffer, separator: string, from = 0) => (await readSheetFile(buffer)).sheets[0].rows.slice(from).map((r) => Array.from({ length: 15 }, (_, c) => r[c]?.t ?? '').join(separator)).join('\r\n');
const paste = async (text: string) => readBillSheet(await readSheetFile(Buffer.from(`sep=\t\n${text}`), 'Copied rows'), { pasted: true });

describe('template 1 stays as it was', () => {
  const FX = join(__dirname, 'fixtures-sheet'), old = JSON.parse(readFileSync(join(FX, 'template-1-filled.json'), 'utf8')) as Record<string, unknown>;
  it.each([['xlsx'], ['csv']])('a filled one (.%s) gives, letter for letter, what the reader before template 2 gave', async (type) => {
    const p = readBillSheet(await readSheetFile(readFileSync(join(FX, `template-1-filled.${type}`)), `t1-filled.${type}`), { today: '2026-12-30' });
    expect(JSON.stringify(p)).toBe(JSON.stringify(old[type]));
    expect(p.lines.some((l) => 'sch' in l.cells)).toBe(false);
  });
});

describe('the new template', () => {
  it('its columns, in the order of the owner', () => expect(BR_TEMPLATE_COLUMNS.map((c) => c.meaning)).toEqual(['code', 'barcode', 'name', 'hsn', 'unit', 'qty', 'free', 'rate', 'rateGst', 'disc', 'sch', 'gst', 'mrp', 'batch', 'expiry']));
  it('the number check covers exactly the figure columns, also with usual items; "How to fill" names every column', async () => {
    const item: BrTemplateItem = { code: 'D1', barcode: '1', name: 'Demo Rice', hsn: '0101', unit: 'PCS', gst: 5, mrp: 45, lastRate: 9, lastBought: '2026-12-01' };
    for (const items of [[], [item]]) {
      const wb = new ExcelJS.Workbook();
      await wb.xlsx.load((await writeBillTemplate({ items })) as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
      const ws = wb.getWorksheet('Bill')!, has = (at: string) => !!(ws.getCell(at).dataValidation as ExcelJS.DataValidation | undefined)?.type;
      expect([...'ABCDEFGHIJKLMNOPQ'].filter((c) => has(`${c}9`)).join('')).toBe('FGHIJKLM');
      expect([has('F8'), has('F309'), ws.getCell('D9').numFmt]).toEqual([false, false, '@']);
      const how = wb.getWorksheet('How to fill')!.getColumn(1).values.map(String).join(' / ');
      for (const c of BR_TEMPLATE_COLUMNS) expect(how).toContain(c.title);
    }
  });
  it('the HSN of a usual item is text, with the 0 in front, and is read so', async () => {
    const p = await read({ F9: 1, H9: 10 }, [{ code: 'D1', barcode: null, name: 'Demo Rice', hsn: '01012100', unit: 'PCS', gst: 5, mrp: null, lastRate: null, lastBought: null }]);
    expect(cell(p, 'hsn')).toEqual(['01012100', 'OK', 'D9']);
    expect(said(p, 'hsn')).toEqual([]);
  });
  it('an HSN typed as a number that lost its 0 gets it back, for a look', async () => {
    const p = await line({ D9: 1012100, H9: 10 });
    expect([cell(p, 'hsn'), said(p, 'hsn')]).toEqual([['01012100', 'LOOK', 'D9'], ['BR_ZERO_ADDED/LOOK']]);
  });
  it('columns moved, and those not needed deleted: also with only the rate with GST', async () => {
    const none = Object.fromEntries([...'ABCDEFGHIJKLMNO'].map((c) => [`${c}8`, null]));
    const p = await read({ ...none, C6: 1121, A8: 'Scheme Disc %', B8: 'Rate with GST', C8: 'Item name', D8: 'GST %', E8: 'Qty *', A9: 5, B9: 118, C9: 'Demo Rice', D9: 18, E9: 10 });
    expect([p.template, cell(p, 'rate'), cell(p, 'sch'), p.lines[0].rateWithGst, p.header.total.state]).toEqual([true, [100, 'LOOK', 'B9'], [5, 'OK', 'A9'], 118, 'OK']);
  });
  it('a deleted scheme column: no sch on the lines', async () => {
    const p = await line({ K8: null, H9: 100 }, 1180);
    expect([p.template, 'sch' in p.lines[0].cells, p.checks]).toEqual([true, false, []]);
  });
  it.each([[','], [';']])('saved as .csv with %j', async (separator) => {
    const values = { C6: 1100.17, C9: 'Demo Rice', D9: '01012100', F9: 10, I9: 118, J9: 5, K9: 2, L9: 18, C10: 'Demo Oil', F10: 1, H10: 0.1, L10: 0 };
    const p = readBillSheet(await readSheetFile(Buffer.from(await asText(await fill(values), separator)), 'b.csv'));
    expect([p.template, p.lines.length, cell(p, 'hsn'), cell(p, 'rate'), cell(p, 'sch'), cell(p, 'rate', 1), cell(p, 'sch', 1)])
      .toEqual([true, 2, ['01012100', 'OK', 'D9'], [100, 'LOOK', 'I9'], [2, 'OK', 'K9'], [0.1, 'OK', 'H10'], [null, 'OK', 'K10']]);
  });
});

describe('the two rates of a line', () => {
  it('only without GST: as in template 1', async () => {
    const p = await line({ H9: 100 }, 1180);
    expect([cell(p, 'rate'), p.lines[0].rateWithGst, p.lines[0].otherRate, p.checks, p.header.total.state]).toEqual([[100, 'OK', 'H9'], undefined, undefined, [], 'OK']);
  });
  it('only with GST: the GST is taken out, for a look, and the bill total agrees', async () => {
    const p = await line({ I9: 118 }, 1180);
    expect([cell(p, 'rate'), p.lines[0].rateWithGst, said(p), p.header.total.state]).toEqual([[100, 'LOOK', 'I9'], 118, ['BR_RATE_GST_TAKEN_OUT/LOOK'], 'OK']);
  });
  it('only with GST and no GST %: red, until the item says it', async () => {
    const p = await line({ I9: 118, L9: null }, 1180);
    expect([cell(p, 'rate'), said(p, 'rate')]).toEqual([[null, 'ERROR', 'I9'], ['BR_RATE_GST_UNKNOWN/ERROR']]);
    readRateAgain(p.lines[0], 18, true, p.checks); checkSheetTotal(p, { gstOf: () => 18 });
    expect([cell(p, 'rate'), said(p), p.header.total.state]).toEqual([[100, 'LOOK', 'I9'], ['BR_RATE_GST_TAKEN_OUT/LOOK'], 'OK']);
  });
  it('each line for itself: one with, one without', async () => {
    const p = await read({ C6: 1180 + 590, C9: 'Demo Rice', F9: 10, H9: 100, L9: 18, C10: 'Demo Oil', F10: 5, I10: 118, L10: 18 });
    expect([cell(p, 'rate'), cell(p, 'rate', 1), p.lines.map((l) => l.rateWithGst), p.header.total.state]).toEqual([[100, 'OK', 'H9'], [100, 'LOOK', 'I10'], [undefined, 118], 'OK']);
  });
  it.each([[100, 118, 18], [47.62, 50, 5], [84.74, 99.99, 18], [78.52, 100.5, 28], [100, 100, 0], [1.234567, 1.46, 18]])('both, and they agree to the paisa: %d and %d at %d %%', async (h, i, gst) => {
    const p = await line({ H9: h, I9: i, L9: gst }, null);
    expect([cell(p, 'rate'), p.lines[0].rateWithGst, said(p, 'rate')]).toEqual([[h, 'OK', 'H9'], undefined, []]);
  });
  it('both, and they do not agree: the one without GST, for a look, with a message', async () => {
    const p = await line({ H9: 100, I9: 120 }, 1180);
    expect([cell(p, 'rate'), p.lines[0].rateWithGst, p.header.total.state]).toEqual([[100, 'LOOK', 'H9'], undefined, 'OK']);
    expect(p.checks).toEqual([{ code: 'BR_RATES_DIFFER', level: 'LOOK', lineNo: 1, cells: ['rate'], message: 'Line 1: the two rates do not agree: 100 is 118.00 with GST 18 %, the file says 120. The rate without GST, 100, is taken. Check it.' }]);
  });
  it('a paisa more is no agreement', async () => expect(said(await line({ H9: 100, I9: 118.02 }, 1180))).toEqual(['BR_RATES_DIFFER/LOOK']));
  it('both without a GST %: for a look, and again when the item tells it; any number of calls gives what the last one gives', async () => {
    const p = await line({ H9: 100, I9: 118, L9: null }, 1180), [l] = p.lines;
    expect([cell(p, 'rate')[1], said(p, 'rate')]).toEqual(['LOOK', ['BR_RATES_DIFFER/LOOK']]);
    const again = (gst: number | null, due = true) => { checkTwoRates(l, gst, due, p.checks); checkSheetTotal(p, { gstOf: () => gst, gstDue: due }); return [cell(p, 'rate')[1], said(p, 'rate')]; };
    expect(again(18)).toEqual(['OK', []]);
    expect(again(5)).toEqual(['LOOK', ['BR_RATES_DIFFER/LOOK']]);
    expect(again(null)).toEqual(['LOOK', ['BR_RATES_DIFFER/LOOK']]);
    expect(again(null, false)).toEqual(['LOOK', ['BR_RATES_DIFFER/LOOK']]);
    expect(again(18)).toEqual(['OK', []]);
  });
  it('a rate that is no number: without GST red, with GST for a look', async () => {
    const p = await line({ H9: 'x', I9: 118 }), q = await line({ H9: 100, I9: 'x' }, 1180);
    expect([cell(p, 'rate'), said(p, 'rate')]).toEqual([[null, 'ERROR', 'H9'], ['BR_CELL_UNREAD/ERROR']]);
    expect([cell(q, 'rate'), said(q)]).toEqual([[100, 'LOOK', 'H9'], ['BR_RATES_DIFFER/LOOK']]);
  });
  it('neither: red', async () => {
    const p = await line({});
    expect([cell(p, 'rate'), p.checks.filter((c) => c.lineNo).map((c) => c.message)]).toEqual([[null, 'ERROR', 'H9'], ['H9: no rate on this line. Type it from the bill.']]);
  });
  it('"-" in a rate cell is nothing; a rate with GST without a quantity is said', async () => {
    expect(cell(await line({ H9: '-', I9: 118 }), 'rate')).toEqual([100, 'LOOK', 'I9']);
    expect((await line({ F9: null, I9: 118 })).checks.map((c) => c.message)).toContain('Row 9 has a rate and no quantity. It was not read.');
  });
});

describe('Scheme Disc %', () => {
  it('counts after the discount in the bill total: 10 x 100, less 10 %, less 5 %, and GST 18 %', async () => {
    const right = await line({ H9: 100, J9: 10, K9: 5 }, 1008.9), added = await line({ H9: 100, J9: 10, K9: 5 }, 1003);
    expect([cell(right, 'sch'), cell(right, 'disc'), right.checks, right.header.total.state]).toEqual([[5, 'OK', 'K9'], [10, 'OK', 'J9'], [], 'OK']);
    expect(added.checks.map((c) => c.message)).toEqual(['The lines add up to 855.00 (1008.90 with GST), the bill says 1003.00: a line may be missing or misread.']);
  });
  it('without a discount, and with a rate that has GST in it', async () => {
    const p = await line({ H9: 100, K9: 5 }, 1121), q = await line({ I9: 118, K9: 5 }, 1121);
    expect([p.checks, p.header.total.state, cell(p, 'disc')[0]]).toEqual([[], 'OK', null]);
    expect([said(q), q.header.total.state]).toEqual([['BR_RATE_GST_TAKEN_OUT/LOOK'], 'OK']);
  });
  it.each<[string, ExcelJS.CellValue, unknown[], string[]]>([['0', 0, [0, 'OK', 'K9'], []], ['blank', null, [null, 'OK', 'K9'], []], ['a % text', '5%', [5, 'OK', 'K9'], []], ['100', 100, [100, 'OK', 'K9'], []],
    ['above 100', 120, [null, 'LOOK', 'K9'], ['BR_CELL_UNREAD/LOOK']], ['below 0', -1, [null, 'LOOK', 'K9'], ['BR_CELL_UNREAD/LOOK']], ['a word', 'free', [null, 'ERROR', 'K9'], ['BR_CELL_UNREAD/ERROR']]])('%s', async (_what, value, want, checks) => {
    const p = await line({ H9: 100, K9: value });
    expect([cell(p, 'sch'), said(p, 'sch')]).toEqual([want, checks]);
  });
  it('is a meaning of our template only: no line key, and no layout takes it', () => {
    expect(BR_LINE_KEYS as readonly string[]).not.toContain('sch');
    const columns = [{ heading: 'item', col: 'A', meaning: 'name' }, { heading: 'qty', col: 'B', meaning: 'qty' }, { heading: 'sch', col: 'C', meaning: 'sch' }];
    expect(sheetLayoutProblem({ kind: 'XLSX', sheet: 'Bill', columns })).toMatch(/^layout\.columns\.2\.meaning must be one of/);
    expect(layoutProblem({ kind: 'PDF', table: { x0: 0, y0: 0, x1: 1, y1: 1 }, headWords: [], columns: [{ meaning: 'sch', x0: 0, x1: 1 }] })).toMatch(/^layout\.columns\.0\.meaning must be one of/);
  });
});

describe('copied rows with the headings of our template', () => {
  const values = { C9: 'Demo Rice', D9: '01012100', F9: 10, H9: 100, J9: 10, K9: 5, L9: 18, C10: 'Demo Oil', F10: 1, I10: 118, L10: 18, C11: 'Round Off Cutter' };
  it('all of them: read like the file', async () => {
    const p = await paste(await asText(await fill(values), '\t', 7));
    expect([p.template, p.layoutUsed, p.detectedLayout, p.sheet.headRow, p.sheet.leftOut.noQty]).toEqual([true, 'TEMPLATE', null, 1, 1]);
    expect([cell(p, 'sch'), cell(p, 'hsn'), cell(p, 'rate'), cell(p, 'rate', 1), p.lines[1].rateWithGst]).toEqual([[5, 'OK', 'K2'], ['01012100', 'OK', 'D2'], [100, 'OK', 'H2'], [100, 'LOOK', 'I3'], 118]);
  });
  it('some of them, with the scheme', async () => {
    const p = await paste('Item name\tQty *\tRate without GST\tScheme Disc %\nDemo Rice\t10\t100\t5');
    expect([p.template, cell(p, 'sch'), cell(p, 'rate')]).toEqual([true, [5, 'OK', 'D2'], [100, 'OK', 'C2']]);
  });
  it("without the scheme or the second rate, or beside a heading that is not ours: read like a supplier's rows, as before", async () => {
    const p = await paste('Item name\tQty\tRate without GST\tDisc %\nDemo Rice\t10\t100\t5'), q = await paste('Item name\tQty\tRate without GST\tScheme Disc %\tAmount\nDemo Rice\t10\t100\t5\t950');
    expect([p.template, q.template, 'sch' in p.lines[0].cells, 'sch' in q.lines[0].cells]).toEqual([false, false, false, false]);
  });
  it("a supplier's own file with such headings is read as before", async () => {
    const p = readBillSheet(await readSheetFile(Buffer.from('Item name,Qty,Rate without GST,Rate with GST,Scheme Disc %\nDemo Rice,10,100,120,5'), 'b.csv'));
    expect([p.template, 'sch' in p.lines[0].cells, p.lines[0].rateWithGst, p.lines[0].cells.rate?.value, said(p, 'rate')]).toEqual([false, false, undefined, 100, []]);
  });
});
