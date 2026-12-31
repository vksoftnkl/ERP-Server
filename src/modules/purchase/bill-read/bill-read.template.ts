import * as ExcelJS from 'exceljs';
import { brKey, stripControlChars } from './bill-read.text';
import type { BrTemplateMeaning } from './bill-read.types';

/**
 * Our own purchase bill template (plan-purchase-excel-2026-12-28, 8.7): for a supplier who sends no Excel.
 * This file writes it and says what it looks like; bill-read.sheet.ts reads it back. No DB.
 * The marker in A1 carries the version: change the columns' meaning → a new number, and the reader keeps the old one.
 * 2 (owner 30-12-2026): HSN Code, Rate with GST and Scheme Disc %; of the two rates one is filled.
 */
export const BR_TEMPLATE_VERSION = 2;
export const BR_TEMPLATE_TITLE = `NexERP purchase bill template ${BR_TEMPLATE_VERSION}`;
export const BR_TEMPLATE_SHEET = 'Bill';
export const BR_TEMPLATE_HOW_SHEET = 'How to fill';
export const BR_TEMPLATE_HEAD_ROW = 8;
/** At most this many usual items (A1); the caller sends the most often bought first. */
export const BR_TEMPLATE_ITEMS = 500;

/** The template's version from the text of A1; null = not our template. */
/** The line in A1 of a file that Read bill saved as Excel ("Purchase bill read by NexERP 1", bill-read.excel.ts). */
export const BR_SAVED_BILL_VERSION = 1;
/** Of such a file its version, 0 = none that is known; null = another file. */
export function savedBillVersion(a1: string | null | undefined): number | null {
  const m = /^purchase bill read by nexerp(?:\s+(\d{1,4}))?\b/i.exec((a1 ?? '').trim());
  return m ? Number(m[1] ?? 0) : null;
}

export function templateVersion(a1: string | null | undefined): number | null {
  const m = /^NexERP purchase bill template (\d{1,4})$/i.exec((a1 ?? '').trim());
  return m ? Number(m[1]) : null;
}

type Fill = 'code' | 'barcode' | 'name' | 'hsn' | 'unit' | 'gst' | 'mrp' | 'lastRate' | 'lastBought';
/** `since` = the first version with this column (absent = 1); `figure` = only numbers of 0 or more may be typed. */
interface TemplateColumn { title: string; meaning: BrTemplateMeaning; width: number; format: string; must?: true; fill?: Fill; since?: number; figure?: true }
export const BR_TEMPLATE_COLUMNS: TemplateColumn[] = [
  { title: 'Item code', meaning: 'code', width: 12, format: '@', fill: 'code' },
  { title: 'Barcode', meaning: 'barcode', width: 17, format: '@', fill: 'barcode' },
  { title: 'Item name', meaning: 'name', width: 32, format: '@', fill: 'name' },
  { title: 'HSN Code', meaning: 'hsn', width: 12, format: '@', fill: 'hsn', since: 2 },
  { title: 'Unit', meaning: 'unit', width: 8, format: '@', fill: 'unit' },
  { title: 'Qty', meaning: 'qty', width: 9, format: '0.######', must: true, figure: true },
  { title: 'Free', meaning: 'free', width: 8, format: '0.######', figure: true },
  { title: 'Rate without GST', meaning: 'rate', width: 18, format: '0.00####', figure: true },
  { title: 'Rate with GST', meaning: 'rateGst', width: 15, format: '0.00####', since: 2, figure: true },
  { title: 'Disc %', meaning: 'disc', width: 9, format: '0.00##', figure: true },
  { title: 'Scheme Disc %', meaning: 'sch', width: 15, format: '0.00##', since: 2, figure: true },
  { title: 'GST %', meaning: 'gst', width: 8, format: '0.##', fill: 'gst', figure: true },
  { title: 'MRP', meaning: 'mrp', width: 10, format: '0.00', fill: 'mrp', figure: true },
  { title: 'Batch', meaning: 'batch', width: 12, format: '@' },
  { title: 'Expiry', meaning: 'expiry', width: 13, format: 'dd-mm-yyyy' },
];
/** Only in a template with the supplier's usual items; never read. */
export const BR_TEMPLATE_LAST: TemplateColumn[] = [
  { title: 'Last rate', meaning: 'other', width: 11, format: '0.00####', fill: 'lastRate' },
  { title: 'Last bought', meaning: 'other', width: 13, format: 'dd-mm-yyyy', fill: 'lastBought' },
];
/** The column with this heading in a template of that version. */
export const templateColumnOf = (heading: string, version: number = BR_TEMPLATE_VERSION): TemplateColumn | null => {
  const key = brKey(heading);
  return [...BR_TEMPLATE_COLUMNS, ...BR_TEMPLATE_LAST].find((c) => (c.since ?? 1) <= version && brKey(c.title) === key) ?? null;
};
/** The labels of rows 2 to 6 (column A; the value stands in C). */
export const BR_TEMPLATE_TOP = { supplier: 'Supplier', gstin: 'Supplier GSTIN', billNo: 'Bill no', billDate: 'Bill date', total: 'Bill total' } as const;

/**
 * Text that a spreadsheet could take for a formula (=, +, -, @ in front, also after a tab) gets an apostrophe in front
 * (formula injection: an item name comes from outside, and the file may be saved as .csv). unescapeFormula takes it off.
 */
export const escapeFormula = (text: string): string => (/^\s*[=+\-@]/.test(text) ? `'${text}` : text);
/** The apostrophe of escapeFormula, or the one a user types to make a number a text. */
export const unescapeFormula = (text: string): string => text.replace(/^['’](?=\s*[=+\-@\d.])/, '');

export interface BrTemplateItem {
  code: string | null; barcode: string | null; name: string; hsn: string | null; unit: string | null;
  gst: number | string | null; mrp: number | string | null; lastRate: number | string | null;
  /** yyyy-mm-dd */
  lastBought: string | null;
}
export interface BrTemplateInput { supplier?: { name: string; gstin: string | null } | null; items?: BrTemplateItem[] }

const HOW: [string, string][] = [
  ['Top part', 'Supplier or GSTIN, bill no, bill date and bill total. Type the values in column C.'],
  ['Item code / Barcode / Item name', 'Fill at least one of the three. Your own item code, or the barcode, or the name as on your item card.'],
  ['HSN Code', 'HSN of the goods, as on the bill. It may stay empty.'],
  ['Unit', "The unit you are billed in, as on your item card (PCS, BOX). Empty = the item's usual buying unit."],
  ['Qty *', 'Quantity billed. A line without a quantity is left out.'],
  ['Free', 'Free quantity, in the same unit.'],
  ['Rate without GST', 'Rate of one unit, before discount and without GST. Fill one of the two rates.'],
  ['Rate with GST', 'Rate of one unit, before discount and with the GST in it. Fill one of the two rates; the program takes the GST out.'],
  ['Disc %', 'Discount on the line, in percent.'],
  ['Scheme Disc %', 'Scheme discount, in percent of the amount after Disc %. From 0 to 100.'],
  ['GST %', 'Empty = the GST of your item card.'],
  ['MRP', 'With GST, as printed on the pack.'],
  ['Batch', 'For batch items.'],
  ['Expiry', 'A date, day first: 30-06-2027.'],
  ['Last rate / Last bought', 'Only for you to compare. The program does not read them.'],
  ['Do not change', 'Row 1 and the heading row. More rows may be added below.'],
  ['Then', 'Purchase Entry, Read bill (Ctrl+Shift+B), pick this file. Nothing is saved until you save the bill.'],
];
const solid = (argb: string): ExcelJS.Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } });
const LINE: Partial<ExcelJS.Border> = { style: 'thin', color: { argb: 'FFD1D5DB' } };
const BORDER: Partial<ExcelJS.Borders> = { top: LINE, left: LINE, bottom: LINE, right: LINE };
const GREEN = 'FFDFEEE5', ROSE = 'FFF3E4E6', GREY = 'FFE5E7EB', PALE = 'FFF3F4F6';

function cellValue(value: string | number | null, format: string): ExcelJS.CellValue {
  if (value === null || value === '') return null;
  if (format === '@') return escapeFormula(stripControlChars(String(value)));
  if (format === 'dd-mm-yyyy') { const d = new Date(`${String(value).slice(0, 10)}T00:00:00Z`); return Number.isNaN(d.getTime()) ? null : d; }
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

/** The template as .xlsx: empty, with the supplier filled in, or with his usual items too (then the two "Last" columns are there). */
export async function writeBillTemplate(input: BrTemplateInput = {}): Promise<Buffer> {
  const items = (input.items ?? []).slice(0, BR_TEMPLATE_ITEMS);
  const columns = items.length ? [...BR_TEMPLATE_COLUMNS, ...BR_TEMPLATE_LAST] : BR_TEMPLATE_COLUMNS;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'NexERP';
  const ws = workbook.addWorksheet(BR_TEMPLATE_SHEET, { views: [{ state: 'frozen', xSplit: 3, ySplit: BR_TEMPLATE_HEAD_ROW }] });
  columns.forEach((c, i) => { ws.getColumn(i + 1).width = c.width; ws.getCell(1, i + 1).fill = solid(GREEN); });
  ws.getCell('A1').value = BR_TEMPLATE_TITLE;
  ws.getCell('A1').font = { bold: true, size: 13 };
  const top: [string, string, string | null][] = [
    [BR_TEMPLATE_TOP.supplier, '@', input.supplier?.name ?? null], [BR_TEMPLATE_TOP.gstin, '@', input.supplier?.gstin ?? null],
    [`${BR_TEMPLATE_TOP.billNo} *`, '@', null], [`${BR_TEMPLATE_TOP.billDate} *`, 'dd-mm-yyyy', null], [BR_TEMPLATE_TOP.total, '#,##0.00', null]];
  top.forEach(([label, format, value], i) => {
    const row = i + 2;
    ws.getCell(row, 1).value = label;
    ws.getCell(row, 1).font = { bold: true };
    ws.getCell(row, 1).fill = solid(ROSE); ws.getCell(row, 2).fill = solid(ROSE);
    const cell = ws.getCell(row, 3);
    cell.numFmt = format; cell.border = BORDER; cell.alignment = { horizontal: 'left' };
    cell.value = cellValue(value, format);
  });
  const lastRow = BR_TEMPLATE_HEAD_ROW + Math.max(300, items.length + 100);
  columns.forEach((c, i) => {
    const grey = i >= BR_TEMPLATE_COLUMNS.length;
    const head = ws.getCell(BR_TEMPLATE_HEAD_ROW, i + 1);
    head.value = c.must ? `${c.title} *` : c.title;
    head.font = { bold: true, color: { argb: grey ? 'FF6B7280' : 'FF5C0A10' } };
    head.fill = solid(grey ? GREY : ROSE); head.border = BORDER;
    for (let r = BR_TEMPLATE_HEAD_ROW + 1; r <= lastRow; r++) {
      const cell = ws.getCell(r, i + 1);
      cell.numFmt = c.format; cell.border = BORDER;
      if (grey) cell.fill = solid(PALE);
      const item = items[r - BR_TEMPLATE_HEAD_ROW - 1];
      if (item && c.fill) cell.value = cellValue(item[c.fill] ?? null, c.format);
    }
  });
  // the number check: one range for each run of figure columns that stand side by side
  const { dataValidations } = ws as unknown as { dataValidations: { add(range: string, v: ExcelJS.DataValidation): void } };
  for (let from = 0, to; from < columns.length; from = to + 1) {
    for (to = from; columns[to]?.figure; to++);
    if (to > from) dataValidations.add(`${ws.getColumn(from + 1).letter}${BR_TEMPLATE_HEAD_ROW + 1}:${ws.getColumn(to).letter}${lastRow}`, {
      type: 'decimal', operator: 'greaterThanOrEqual', formulae: [0], allowBlank: true, showErrorMessage: true, errorTitle: 'Number', error: 'Type a number, 0 or more.' });
  }
  const how = workbook.addWorksheet(BR_TEMPLATE_HOW_SHEET);
  how.getColumn(1).width = 34; how.getColumn(2).width = 100;
  HOW.forEach(([a, b], i) => { how.getCell(i + 1, 1).value = a; how.getCell(i + 1, 1).font = { bold: true }; how.getCell(i + 1, 2).value = b; });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
