import { Prisma } from '@prisma/client';
import * as ExcelJS from 'exceljs';
import { BR_EXCEL_KIND, type BillExcelDto, type BrExcelCell } from './bill-read.excel.dto';
import { stripControlChars } from './bill-read.text';
import type { BrLineKey, BrState } from './bill-read.types';

/**
 * Save as Excel (plan-save-as-excel-2026-12-29 §4): a read bill → one sheet "Bill". No DB.
 * It is the bill, not the entry: everything comes from the request, nothing is looked up. The sums are formulas saved with their
 * results, so a program that does not work formulas out shows them too.
 */
export const BR_EXCEL_TITLE = 'Purchase bill read by NexERP 1';
export const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
/** Letters kept of a cell, of a reason, and of a reason that stands beside a value of the top part. */
export const BR_EXCEL_TEXT = { cell: 300, note: 500, beside: 100 } as const;

export const BR_EXCEL_SAYS = {
  ok: 'OK, the lines add up to the bill total.',
  okWithGst: 'OK, the amounts include the GST and add up to the bill total.',
  maybeWithGst: 'Adds up only if the amounts include the GST. Check the bill total and Total GST.',
  wrong: 'Does not add up. Look at the coloured cells, or for a missing line.',
  noTotal: 'The bill total was not read. Type it in C6.',
  noGst: 'The GST was not read. Type it beside Total GST.',
  lookName: 'Read from a picture: compare the name with the bill.',
  lookCells: 'Compare the coloured cells with the bill.',
  lookThis: 'Compare this with the bill.',
  unread: 'This could not be read. Type it from the bill.',
} as const;

const FILL = { ERROR: 'FFFECACA', LOOK: 'FFFEF3C7', title: 'FFDFEEE5', head: 'FFF3E4E6', ok: 'FFDCFCE7' } as const;
const HEAD_ROW = 8, TOTAL_CELL = 'C6';
const DATE = 'dd-mm-yyyy', MONEY = '#,##0.00', TEXT = '@';
/** Up to so much the sums may differ from the bill total (paise of rounding). */
const TOLERANCE = '0.02';

interface Column { title: string; key: BrLineKey | 'sl' | 'note'; width: number; format: string; optional?: true }
const COLUMNS: Column[] = [
  { key: 'sl', title: 'Sl no', width: 7, format: '0' },
  { key: 'name', title: 'Item name', width: 34, format: TEXT },
  { key: 'hsn', title: 'HSN', width: 20, format: TEXT },
  { key: 'qty', title: 'Qty', width: 10, format: 'General' },
  { key: 'free', title: 'Free', width: 9, format: 'General', optional: true },
  { key: 'unit', title: 'Unit', width: 9, format: TEXT },
  { key: 'rate', title: 'Rate', width: 12, format: '0.00####' },
  { key: 'disc', title: 'Disc %', width: 9, format: 'General', optional: true },
  { key: 'gst', title: 'GST %', width: 8, format: 'General' },
  { key: 'amount', title: 'Amount', width: 15, format: MONEY },
  { key: 'mrp', title: 'MRP', width: 12, format: '0.00####', optional: true },
  { key: 'code', title: 'Supplier item code', width: 20, format: TEXT, optional: true },
  { key: 'barcode', title: 'Barcode', width: 18, format: TEXT, optional: true },
  { key: 'batch', title: 'Batch', width: 14, format: TEXT, optional: true },
  { key: 'expiry', title: 'Expiry', width: 12, format: DATE, optional: true },
  { key: 'note', title: 'Please check', width: 62, format: TEXT },
];

const solid = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const EDGE: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FFD1D5DB' } };
const BORDER: Partial<ExcelJS.Borders> = { top: EDGE, left: EDGE, bottom: EDGE, right: EDGE };
/** With its name: a font without one is shown as another letter type in LibreOffice. */
const bold = (more: Partial<ExcelJS.Font> = {}): Partial<ExcelJS.Font> => ({ name: 'Calibri', family: 2, size: 11, bold: true, ...more });
const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);

/** One line of plain text, at most `most` letters. */
function plain(text: string | null | undefined, most: number): string {
  // U+FFFE / U+FFFF: no XML file may hold them, Excel would call the file broken
  const s = stripControlChars((text ?? '').replace(/\s+/g, ' ')).replace(/[\ufffe\uffff]/g, '').trim();
  return s.length > most ? stripControlChars(s.slice(0, most)) : s;                                // the cut may leave half a character
}
/** Cut after a whole word, with "..." behind it. */
function shortened(text: string, most: number): string {
  if (text.length <= most) return text;
  const cut = text.slice(0, most - 3), space = cut.lastIndexOf(' ');
  return `${stripControlChars(space > most / 2 ? cut.slice(0, space) : cut).replace(/[\s,;:.]+$/, '')}...`;
}
/** Text a spreadsheet could take for a formula gets an apostrophe in front; the import of the template takes it off again. */
const safe = (s: string): string => (/^[=+\-@]/.test(s) ? `'${s}` : s);
const day = (iso: string): Date => new Date(`${iso}T00:00:00Z`);
/** yyyy-mm → its last day, as the screen shows a month-only expiry. */
const expiryDay = (v: string): Date => (v.length === 7 ? new Date(Date.UTC(Number(v.slice(0, 4)), Number(v.slice(5, 7)), 0)) : day(v));

/** Names Windows keeps for its devices, with any ending: CON.xlsx cannot be saved. */
const DEVICE = /^(con|prn|aux|nul|com\d|lpt\d)(\.|$)/i;
/** `<supplier>-<bill no>.xlsx`, in letters every disk and header takes. */
export function billExcelName(supplier: string | null, billNo: string | null): string {
  const part = (s: string | null, most: number) => (s ?? '').replace(/[^A-Za-z0-9._-]+/g, '-').replace(/-{2,}/g, '-').slice(0, most).replace(/^[-.]+|[-.]+$/g, '');
  const name = [part(supplier, 70), part(billNo, 40)].filter(Boolean).join('-') || 'bill';
  return `${DEVICE.test(name) ? 'bill-' : ''}${name}.xlsx`;
}

/** What a GST figure may be off the one worked out from the lines: each line is rounded on its own (as in checkTotals). */
const paiseOf = (lines: number): Prisma.Decimal => D('0.05').plus(D('0.02').times(lines));
/**
 * The sums, exact, and what the check row says. When lines + charges + round off is the bill total without the GST, that alone
 * proves nothing: the taxable value taken for the bill total fits it too. It is `included` (no GST to add) only when
 * - the GST read is the one within the amounts by their GST %, and not the one on top of them; or
 * - the bill has no GST (`noGst`): no figure was found or a sure 0, no line has a GST %, and none of these was printed but not read.
 * The formulas of the sheet decide by the same rule; what they cannot see (a doubtful reading) is put into them.
 */
export function billExcelSums(bill: Pick<BillExcelDto, 'header' | 'lines' | 'charges'>) {
  const { total, tax, roundOff } = bill.header;
  const num = (c: BrExcelCell | null | undefined) => D(c?.value ?? 0);
  const near = (x: Prisma.Decimal, y: Prisma.Decimal.Value, by: Prisma.Decimal.Value, places = 2) => x.minus(y).toDecimalPlaces(places).abs().lessThanOrEqualTo(by);
  const lines = [...bill.lines.map((l) => num(l.cells.amount)), ...bill.charges.map((c) => num(c.amount))].reduce((s, v) => s.plus(v), D(0));
  const round = num(roundOff), plainSum = lines.plus(round);
  const rates = bill.lines.map((l) => l.cells.gst);
  const noRates = rates.every((c) => num(c).isZero());
  const taxSure = tax.state === 'OK';
  const ratesSure = rates.every((c) => !c || (c.state !== 'ERROR' && (c.value !== null || c.state === 'OK')));
  const noGst = noRates && taxSure && (tax.value === null ? ratesSure : tax.value === 0);
  const fitsPlain = total.value !== null && near(plainSum, total.value, TOLERANCE);
  let within = false;
  if (tax.value && fitsPlain) {
    const paise = paiseOf(bill.lines.length), share = (of: (g: Prisma.Decimal) => Prisma.Decimal) => bill.lines.reduce((s, l) => { const g = num(l.cells.gst); return s.plus(num(l.cells.amount).times(g).div(of(g))); }, D(0));
    within = near(share((g) => g.plus(100)), tax.value, paise, 4) && !near(share(() => D(100)), tax.value, paise, 4);
  }
  const included = fitsPlain && (within || noGst);
  const all = plainSum.plus(included ? 0 : (tax.value ?? 0));
  const difference = all.minus(total.value ?? 0).toDecimalPlaces(2);
  const says = total.value === null ? BR_EXCEL_SAYS.noTotal
    : included || (!fitsPlain && near(difference, 0, TOLERANCE)) ? BR_EXCEL_SAYS.ok
    : tax.value === null ? BR_EXCEL_SAYS.noGst : fitsPlain ? BR_EXCEL_SAYS.maybeWithGst : BR_EXCEL_SAYS.wrong;
  /** May an empty / a 0 Total GST stand for "no GST on the bill" once C6 or a GST % is typed in the sheet? */
  const emptyIsNone = tax.value !== null || (taxSure && ratesSure), zeroIsNone = tax.value !== 0 || taxSure;
  return { lines, round, included, all, difference, says, emptyIsNone, zeroIsNone };
}

export async function writeBillExcel(bill: BillExcelDto): Promise<{ fileName: string; bytes: Buffer }> {
  const { supplier, header } = bill;
  const used = (key: Column['key']) => bill.lines.some((l) => { const c = l.cells[key as BrLineKey]; return !!c && ((c.value !== null && c.value !== '') || c.state !== 'OK'); });
  const columns = COLUMNS.filter((c) => !c.optional || used(c.key));
  const at = (key: Column['key']) => columns.findIndex((c) => c.key === key) + 1;
  const nameAt = at('name'), amountAt = at('amount'), noteAt = columns.length;

  const book = new ExcelJS.Workbook();
  book.creator = 'NexERP';
  book.created = new Date();
  const sheet = book.addWorksheet('Bill', { views: [{ state: 'frozen', xSplit: 3, ySplit: HEAD_ROW }] });
  columns.forEach((c, i) => { sheet.getColumn(i + 1).width = c.width; });
  const A = sheet.getColumn(amountAt).letter;

  const tint = (cell: ExcelJS.Cell, state: BrState) => { if (state !== 'OK') cell.fill = solid(FILL[state]); };
  const put = (cell: ExcelJS.Cell, value: string | number | Date | null, format: string) => {
    if (typeof value === 'string') { if (value) cell.value = safe(value); } else if (value !== null) cell.value = value;
    cell.numFmt = format;
    cell.border = BORDER;
  };
  /** Outside the lines the reason is a cell note: no text there that an import could take for a line. Returns the note, '' = none. */
  const doubt = (cell: ExcelJS.Cell, state: BrState, unread: boolean, note?: string | null): string => {
    tint(cell, state);
    const why = plain(note, BR_EXCEL_TEXT.note) || (state === 'OK' ? '' : unread ? BR_EXCEL_SAYS.unread : BR_EXCEL_SAYS.lookThis);
    if (why) cell.note = why;
    return why;
  };

  // rows 1 to 6: the bill itself
  for (let c = 1; c <= columns.length; c++) sheet.getCell(1, c).fill = solid(FILL.title);
  sheet.getCell('A1').value = BR_EXCEL_TITLE;
  sheet.getCell('A1').font = bold({ size: 13 });
  const top: [string, string | number | Date | null, string, BrState, string | null | undefined][] = [
    ['Supplier', plain(supplier.name, BR_EXCEL_TEXT.cell), TEXT, plain(supplier.name, BR_EXCEL_TEXT.cell) ? 'OK' : 'ERROR', null],
    ['Supplier GSTIN', plain(supplier.gstin, BR_EXCEL_TEXT.cell), TEXT, supplier.gstinState ?? 'OK', supplier.gstinNote],
    ['Bill no', plain(header.billNo.value, BR_EXCEL_TEXT.cell), TEXT, header.billNo.state, header.billNo.note],
    ['Bill date', header.billDate.value === null ? null : day(header.billDate.value), DATE, header.billDate.state, header.billDate.note],
    ['Bill total', header.total.value, MONEY, header.total.state, header.total.note],
  ];
  top.forEach(([label, value, format, state, note], i) => {
    const row = sheet.getRow(i + 2), cell = row.getCell(3);
    row.getCell(1).value = label;
    row.getCell(1).font = bold();
    row.getCell(1).fill = row.getCell(2).fill = solid(FILL.head);
    put(cell, value, format);
    cell.alignment = { horizontal: 'left' };
    const why = doubt(cell, state, value === null || value === '', note);
    // GSTIN, bill no, date, total (rows 3 to 6): the reason in D as text too, over the empty cells on its right. The import reads it there.
    if (i > 0 && state !== 'OK') { row.getCell(4).value = safe(shortened(why, BR_EXCEL_TEXT.beside)); row.getCell(4).numFmt = TEXT; }
  });

  columns.forEach((c, i) => {
    const cell = sheet.getCell(HEAD_ROW, i + 1);
    put(cell, c.title, 'General');
    cell.font = bold({ color: { argb: 'FF5C0A10' } });
    cell.fill = solid(FILL.head);
  });

  // the lines, then the charges right under them
  let r = HEAD_ROW + 1;
  bill.lines.forEach((line, i) => {
    const doubtful: string[] = [];
    columns.forEach((c, k) => {
      const cell = sheet.getCell(r, k + 1);
      if (c.key === 'note') return;
      if (c.key === 'sl') { put(cell, i + 1, c.format); cell.alignment = { horizontal: 'left' }; return; }
      const got = line.cells[c.key] as BrExcelCell | null | undefined, v = got?.value ?? null;
      const kind = BR_EXCEL_KIND[c.key];
      put(cell, v === null ? null : kind === 'text' ? plain(v as string, BR_EXCEL_TEXT.cell) : kind === 'expiry' ? expiryDay(v as string) : v, c.format);
      // on a PDF with real text a name to look at only says that the item is not in our list: no reading doubt
      const state: BrState = !got || (c.key === 'name' && got.state === 'LOOK' && bill.pageSource === 'PDF_TEXT') ? 'OK' : got.state;
      tint(cell, state);
      if (state !== 'OK') doubtful.push(c.key);
    });
    const why = doubtful.length === 0 ? '' : doubtful.length === 1 && doubtful[0] === 'name' && line.cells.name?.value ? BR_EXCEL_SAYS.lookName : BR_EXCEL_SAYS.lookCells;
    put(sheet.getCell(r, noteAt), plain(line.note, BR_EXCEL_TEXT.note) || why, TEXT);
    r++;
  });
  for (const charge of bill.charges) {
    for (let k = 1; k <= columns.length; k++) sheet.getCell(r, k).border = BORDER;
    const name = plain(charge.name, BR_EXCEL_TEXT.cell);
    put(sheet.getCell(r, nameAt), name, TEXT);
    if (!name) tint(sheet.getCell(r, nameAt), 'ERROR');
    put(sheet.getCell(r, amountAt), charge.amount.value, MONEY);
    tint(sheet.getCell(r, amountAt), charge.amount.state);
    put(sheet.getCell(r, noteAt), plain(charge.note, BR_EXCEL_TEXT.note) || (!name || charge.amount.state !== 'OK' ? BR_EXCEL_SAYS.lookCells : ''), TEXT);
    r++;
  }
  // the empty row under them counts in the sums too: a missing line is typed there
  const last = r;
  r++;

  // the sums and the check row
  const sums = billExcelSums(bill);
  const sumRow = (label: string, value: ExcelJS.CellValue): ExcelJS.Cell => {
    const name = sheet.getCell(r, nameAt), cell = sheet.getCell(r, amountAt);
    name.value = label;
    name.font = bold();
    cell.value = value;
    cell.numFmt = MONEY;
    cell.border = BORDER;
    cell.font = bold();
    r++;
    return cell;
  };
  const first = sumRow(sums.included ? 'Sub total' : 'Taxable value', { formula: `SUM(${A}${HEAD_ROW + 1}:${A}${last})`, result: sums.lines.toNumber() });
  let gst: ExcelJS.Cell | null = null;
  if (!sums.included) {
    gst = sumRow('Total GST', header.tax.value);
    doubt(gst, header.tax.value === null ? 'ERROR' : header.tax.state, header.tax.value === null, header.tax.note);
  }
  const round = sumRow('Round off', sums.round.toNumber());
  doubt(round, header.roundOff.state, header.roundOff.value === null, header.roundOff.note);
  // the rule of billExcelSums again, live: C6, a GST or an amount may be typed or corrected in the sheet
  const text = (t: string) => `"${t}"`;
  const fitsPlain = `ROUND(ABS(SUM(${first.address},${round.address})-${TOTAL_CELL}),2)<=${TOLERANCE}`;
  const sum = `SUM(${first.address}:${round.address})`;
  const G = sheet.getColumn(at('gst')).letter, from = HEAD_ROW + 1;
  const amounts = `${A}${from}:${A}${last}`, rates = `${G}${from}:${G}${last}`, paise = paiseOf(bill.lines.length).toString();
  const isShare = (share: string) => `ROUND(ABS(${share}-${gst?.address}),4)<=${paise}`;
  const within = `IFERROR(AND(${TOTAL_CELL}<>"",${fitsPlain},${isShare(`SUMPRODUCT(${amounts},${rates}/(100+${rates}))`)},NOT(${isShare(`SUMPRODUCT(${amounts},${rates})/100`)})),FALSE)`;
  const all = sumRow('Total', { formula: gst ? `${sum}-IF(${within},${gst.address},0)` : sum, result: sums.all.toNumber() });
  const billTotal = sumRow('Bill total', { formula: `IF(${TOTAL_CELL}="","",${TOTAL_CELL})`, result: header.total.value ?? '' });
  const diff = sumRow('Difference', { formula: `ROUND(${all.address}-N(${billTotal.address}),2)`, result: sums.difference.toNumber() });
  const fits = `ABS(${diff.address})<=${TOLERANCE}`;
  let verdict = `IF(${fits},${text(BR_EXCEL_SAYS.ok)},${text(BR_EXCEL_SAYS.wrong)})`;
  if (gst) {
    const noRates = `COUNTA(${rates})=COUNTIF(${rates},0)`;
    const none = (allowed: boolean, otherwise: string) => (allowed ? `IF(${noRates},${text(BR_EXCEL_SAYS.ok)},${text(otherwise)})` : text(otherwise));
    verdict = `IF(${fitsPlain},IF(${gst.address}="",${none(sums.emptyIsNone, BR_EXCEL_SAYS.noGst)},IF(${gst.address}=0,${none(sums.zeroIsNone, BR_EXCEL_SAYS.maybeWithGst)},`
      + `IF(ROUND(${all.address}-${sum},2)<>0,${text(BR_EXCEL_SAYS.okWithGst)},${text(BR_EXCEL_SAYS.maybeWithGst)}))),`
      + `IF(${fits},${text(BR_EXCEL_SAYS.ok)},IF(${gst.address}="",${text(BR_EXCEL_SAYS.noGst)},${text(BR_EXCEL_SAYS.wrong)})))`;
  }
  const says = sheet.getCell(diff.row, noteAt);
  says.value = { formula: `IF(${TOTAL_CELL}="",${text(BR_EXCEL_SAYS.noTotal)},${verdict})`, result: sums.says };
  says.font = bold();
  const rule = (priority: number, formula: string, argb: string): ExcelJS.ConditionalFormattingRule =>
    ({ type: 'expression', priority, formulae: [formula], style: { fill: { type: 'pattern', pattern: 'solid', bgColor: { argb } } } });
  // green only beside an OK: a difference of 0 while the GST is not read proves nothing
  const isOk = `LEFT(${says.address},2)="OK"`;
  sheet.addConditionalFormatting({ ref: diff.address, rules: [rule(1, isOk, FILL.ok), rule(2, `NOT(${isOk})`, FILL.ERROR)] });

  return { fileName: billExcelName(plain(supplier.name, BR_EXCEL_TEXT.cell), plain(header.billNo.value, BR_EXCEL_TEXT.cell)), bytes: Buffer.from((await book.xlsx.writeBuffer()) as unknown as ArrayBuffer) };
}
