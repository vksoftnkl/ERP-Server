import { Prisma } from '@prisma/client';
import { purRefuse, purRefuseWith } from '../common/purchase.errors';
import { isChargeLine } from './bill-read.charges';
import { BR, checkGstin, checkLineArithmetic, checkSerials, checkTotals, settleDiscount, type BrWorkLine } from './bill-read.checks';
import { buyerHeadings, findBillDate, findBillNo, findIrn, findSupplierName, readTotals } from './bill-read.header';
import { BR_MOST_LINES, worse } from './bill-read.parser';
import type { BrRow } from './bill-read.rows';
import { BR_SHEET_LIMITS, cellAt, columnLetters, PBS, plainNumber, serialToIso, type BrGrid, type BrGridCell, type BrGridMerge, type BrSheetFile } from './bill-read.sheet-file';
import { HEADINGS, isGstRate, lineAdds, readHeadRow, stopKind, unitWord } from './bill-read.table';
import { BR_SAVED_BILL_VERSION, BR_TEMPLATE_HOW_SHEET, BR_TEMPLATE_VERSION, savedBillVersion, templateColumnOf, templateVersion, unescapeFormula } from './bill-read.template';
import { BR_GSTIN_SHAPE, brKey, editDistance, isValidGstin, parseBillDate, parseExpiry, parseNumber } from './bill-read.text';
import { BR_LINE_KEYS, type BrCell, type BrCheck, type BrGstin, type BrHeader, type BrHeaderKey, type BrLine, type BrLineCells, type BrLineKey, type BrMeaning, type BrParsed, type BrState } from './bill-read.types';

/**
 * Read bill from Excel (plan-purchase-excel-2026-12-28): sheets of cells → header, item lines, checks, in the shapes of the
 * PDF reading (BrParsed). Pure: no DB, no clock, no file names; the supplier and the items are the service's.
 *
 * A cell already has its column, so nothing here goes through the word and table finders of a page. What a word MEANS is
 * asked of the PDF reading, so there is one list: headings (HEADINGS, readHeadRow), the words that end the lines (stopKind),
 * and the labels of the bill no, date, totals and buyer (findBillNo, findBillDate, readTotals, buyerHeadings) are given the
 * text of ONE cell, as a row of its words (wordsRow).
 */

export const BRS = {
  FORMULA_NO_RESULT: 'BR_FORMULA_NO_RESULT',
  BARCODE_ROUNDED: 'BR_BARCODE_ROUNDED',
  ZERO_ADDED: 'BR_ZERO_ADDED',
  RATE_MAY_HAVE_GST: 'BR_RATE_MAY_HAVE_GST',
  RATE_GST_TAKEN_OUT: 'BR_RATE_GST_TAKEN_OUT',
  /** The column is "Rate with GST" and the GST % of the line is not known: nothing is taken out, the rate stays empty. */
  RATE_GST_UNKNOWN: 'BR_RATE_GST_UNKNOWN',
  /** Our template has both rates on a line and they do not agree, or could not be compared: the one without GST is taken. */
  RATES_DIFFER: 'BR_RATES_DIFFER',
  /** Two different values under labels that are equally good. */
  TWO_FOUND: 'BR_TWO_FOUND',
  /** The only bill number (or date) found is that of another bill: "Previous Bill No". */
  OTHER_BILL: 'BR_OTHER_BILL',
  /** The doubt that stands beside a header value (GSTIN, bill no, date, total) in a file that Read bill saved as Excel. */
  SAVED_DOUBT: 'BR_SAVED_DOUBT',
  // notes (sheet.notes)
  ROWS_HIDDEN: 'BR_ROWS_HIDDEN',
  ROWS_WITHOUT_QTY: 'BR_ROWS_WITHOUT_QTY',
  AMOUNTS_NOT_SAVED: 'BR_AMOUNTS_NOT_SAVED',
  SHEET_CUT: 'BR_SHEET_CUT',
  /** sheet.cells is not whole: the sheet holds too much text for one answer. */
  /** A column with figures and a heading that names a quantity, rate, MRP, discount, GST or free quantity, but means nothing to us. */
  COLUMN_NOT_READ: 'BR_COLUMN_NOT_READ',
  /** A check: copied rows without headings, read by the place of their columns in the supplier's taught layout. */
  PASTED_BY_LAYOUT: 'BR_PASTED_BY_LAYOUT',
  /** In such rows: the figure read as the quantity is the HSN of the line's item. */
  QTY_IS_HSN: 'BR_QTY_IS_HSN',
  CELLS_NOT_SHOWN: 'BR_CELLS_NOT_SHOWN',
  /** Made by "Save as Excel" of a NexERP with another file version: read like any sheet. */
  SAVED_BY_OTHER_VERSION: 'BR_SAVED_BY_OTHER_VERSION',
} as const;

/** What a sheet's column can mean: as on a PDF, and a rate that has the GST in it (owner 28-12, question 2). */
export type BrSheetMeaning = BrMeaning | 'rateGst';
/** What a column of the sheet that was read means: also the Scheme Disc % of our own template, which no layout can say. */
export type BrColumnMeaning = BrSheetMeaning | 'sch';
/** The keys a line's cells are read under. */
type CellKey = BrLineKey | 'sch';
/** One read value of a sheet: a BrCell with its address; never a box. */
export interface BrSheetCell extends BrCell {
  box: null;
  /** "F11". Absent = nothing was read from a cell. */
  at?: string;
  /** The file holds a number there, not text: a barcode or code may have lost its front zeros. */
  num?: true;
  /** A header cell of a file that Read bill saved as Excel: the doubt written beside it (also in `checks`, BR_SAVED_DOUBT). */
  note?: string;
}
export type BrSheetCells = Record<BrLineKey, BrSheetCell | null> & {
  /** Scheme discount: percent of the amount after `disc`. Only on the lines of a sheet with our template's column for it. */
  sch?: BrSheetCell;
};
export interface BrSheetLine extends BrLine {
  cells: BrSheetCells;
  /** The row of the sheet, from 1. */
  row: number;
  /** Column "Rate with GST": the rate as the file has it. cells.rate is without GST (or empty while the GST % is unknown). */
  rateWithGst?: number;
  /** Our template with both rates filled on this line: the one with GST (null = no clean number); cells.rate is the one without. Not in the answer. */
  otherRate?: number | null;
  /** The cess % of the line; it comes on top of the GST %. null = there is a cess that is no percent. Absent = none. */
  cess?: number | null;
  /** The "Please check" text of a file that Read bill saved as Excel. */
  note?: string;
}
/** A supplier's saved layout for .xlsx and .csv (kind XLSX). heading / label are brKey of the text as printed. */
export interface BrSheetLayoutColumn { heading: string; col: string; meaning: BrSheetMeaning }
export interface BrSheetLayoutSpot { label: string; cell: string }
export interface BrSheetLayout {
  kind: 'XLSX';
  sheet: string;
  columns: BrSheetLayoutColumn[];
  header: { billNo?: BrSheetLayoutSpot | null; billDate?: BrSheetLayoutSpot | null; total?: BrSheetLayoutSpot | null };
}
export interface BrSheetNote { code: string; message: string }
export interface BrSheetInfo {
  /** null while a sheet must be picked. */
  name: string | null;
  names: { name: string; rows: number }[];
  /** Rows from 1; null = none found. headRow is the first row of a heading of two rows. */
  headRow: number | null; firstLine: number | null; lastLine: number | null;
  columns: { col: string; heading: string; meaning: BrColumnMeaning | null }[];
  /** The sheet as shown, row by row from row 1; empty cells at a row's end left out. 100 letters of a cell, 1,000,000 in all. */
  cells: string[][];
  leftOut: { noQty: number; totals: number };
  notes: BrSheetNote[];
}
export interface BrSheetParsed extends Omit<BrParsed, 'header' | 'lines' | 'layoutUsed' | 'detectedLayout'> {
  source: 'XLSX';
  /** Two or more sheets with data, and none asked for or taught: no header and no lines were read. */
  needSheet: boolean;
  template: boolean;
  /** Made by "Save as Excel" of Read bill: do not use the supplier's saved layout, nor save this one. */
  savedBill: boolean;
  layoutUsed: 'GENERAL' | 'GIVEN' | 'TEMPLATE';
  sheet: BrSheetInfo;
  header: Record<BrHeaderKey, BrSheetCell>;
  lines: BrSheetLine[];
  /** How the general reading understood the sheet, for the Teach window. null: read by a layout, by the template, or not at all. */
  detectedLayout: BrSheetLayout | null;
}
export interface BrSheetOptions {
  /** The sheet the user picked. */
  sheet?: string | null;
  layout?: BrSheetLayout | null;
  /** Our own GSTIN: never the supplier's. */
  buyerGstin?: string | null;
  /** yyyy-mm-dd, for the date check; omit = no such check. */
  today?: string | null;
  /** Rows copied in Excel: they come without the top part, so our template is known by its heading row (pastedHead). */
  pasted?: boolean;
}

const D = (v: Prisma.Decimal.Value) => new Prisma.Decimal(v);
const money = (v: Prisma.Decimal.Value) => D(v).toFixed(2);
const round6 = (n: number): number => D(n).toDecimalPlaces(6).toNumber();

// ── the words of one cell, for the word lists of the PDF reading ─────────
/** Texts as a row of words: a letter is 1 wide, words stand 0.5 apart, two cells 10 apart. */
function wordsRow(texts: string[], y = 0): BrRow {
  let x = 0;
  const toks = texts.flatMap((text) => {
    const row = text.split(' ').filter((w) => w).map((t) => { const tok = { t, c: 100, page: 1, box: { x, y, w: t.length, h: 1 }, x0: x, x1: x + t.length, cy: y, h: 1 }; x += t.length + 0.5; return tok; });
    x += 10;
    return row;
  });
  return { page: 1, y, h: 1, toks };
}
const TEXT = { ocr: false, poor: false };

// ── headings ─────────────────────────────────────────────────────────────
const HEADING_OF = new Map<string, BrMeaning>(HEADINGS.flatMap(([m, words]) => words.map((w) => [w, m] as [string, BrMeaning])));
const WITH_GST = /\bincl\w*|\bwith\s+(gst|tax)/i;
/** "Rate (excl. of tax)", "Amount after disc": what follows says how, not what. */
const SAYS_HOW = /[\s([,-]*\b(without|with|incl\w*|excl\w*|before|after)\b.*$/i;
const NOT_THE_PURCHASE_RATE = /\b(sale|sales|selling|retail|wholesale|last|old|previous)\b/i;
/** "Free Value", "Free (Rs)": what the free goods are worth, no quantity. */
const MONEY = /\b(amount|amt|value|val|rs|inr|rupees)\b|₹/i;
const NOT_THE_BILLED_QTY = /\b(stock|balance|closing|opening)\b/i;

/** What the heading in one cell means; null = not known. `exact` = the whole heading is in the list. */
export function sheetHeading(text: string): { meaning: BrSheetMeaning | null; exact: boolean } {
  const none = { meaning: null, exact: false };
  if (!text || text.length > 60) return none;
  if (!brKey(text)) return { meaning: text.includes('#') ? 'sl' : null, exact: false };
  const base = text.replace(SAYS_HOW, '').trim() || text;
  let meaning: BrMeaning | null = HEADING_OF.get(brKey(text)) ?? HEADING_OF.get(brKey(base)) ?? HEADING_OF.get(brKey(base.replace(/[([].*$/, ''))) ?? null;
  const exact = meaning !== null;
  if (!meaning) meaning = headingWords(base);
  if (meaning === 'rate' && NOT_THE_PURCHASE_RATE.test(text)) return none;
  if (meaning === 'qty' && NOT_THE_BILLED_QTY.test(text)) return none;
  if (meaning === 'free' && MONEY.test(text)) return none;
  if (meaning === 'rate' && WITH_GST.test(text)) return { meaning: 'rateGst', exact };
  return { meaning, exact };
}
/** A heading of several words, one cell: "Price/ Unit" is a rate, "Item Qty" a quantity, "Discount Amt" no percent. */
function headingWords(text: string): BrMeaning | null {
  if (/^no\.?\s+of\b/i.test(text)) return null;
  const words = text.replace(/[/&,+]/g, ' $& ').replace(/\s+/g, ' ').trim();
  let found = [...new Set(readHeadRow(wordsRow([words]), false).map((c) => c.meaning).filter((m): m is BrMeaning => m !== null))];
  if (found.length > 1 && found[0] === 'amount' && /^total\b/i.test(text)) found = found.slice(1);
  if (found.length === 1) return found[0];
  if (found.length !== 2) return null;
  if (found.includes('amount') && (found.includes('disc') || found.includes('gst'))) return 'other';
  if (found[0] === 'rate' && found[1] === 'unit') return 'rate';                       // the rate of one unit
  if (found[0] === 'mrp' && found[1] === 'rate') return 'mrp';
  if (found[0] === 'name' && !/[/&,+]|\band\b/i.test(text)) return found[1];           // "Item Barcode", "Product MRP"
  return null;
}

const FIGURE_NAMES: (BrMeaning | undefined)[] = ['free', 'disc', 'gst', 'rate', 'qty', 'mrp'];
/** One of the words of the heading is a known name of a figure. */
const namesKnown = (heading: string): boolean => heading.split(/[^A-Za-z]+/).some((w) => FIGURE_NAMES.includes(HEADING_OF.get(w.toLowerCase())));

interface Column { c: number; heading: string; meaning: BrColumnMeaning | null; exact: boolean; /** last column of its merged heading */ c1: number }
interface Head { row: number; rows: 1 | 2; columns: Column[]; /** CGST % + SGST % (and IGST %) columns that make the GST % together */ halves?: Halves }

const IDS: BrSheetMeaning[] = ['name', 'code', 'barcode'];
const RATES: BrSheetMeaning[] = ['rate', 'rateGst'];

const mergesByRow = new WeakMap<BrGrid, Map<number, BrGridMerge[]>>();
/** The merged ranges over several columns that touch a row (a heading is not higher than 10 rows). */
function mergesOn(grid: BrGrid, r: number): BrGridMerge[] {
  let rows = mergesByRow.get(grid);
  if (!rows) {
    rows = new Map<number, BrGridMerge[]>();
    mergesByRow.set(grid, rows);
    for (const m of grid.merges) {
      if (m.c1 <= m.c0 || m.r1 - m.r0 > 10) continue;
      for (let i = m.r0; i <= m.r1; i++) { const on = rows.get(i); if (!on) rows.set(i, [m]); else if (on.length < BR_SHEET_LIMITS.columns) on.push(m); }
    }
  }
  return rows.get(r) ?? [];
}

interface HeadingTexts { texts: string[]; ends: number[]; /** The two halves of a joined text; '' = that row has none. */ halves: [string, string][] }
/** The texts of a heading row, with the row under it joined when `two`. null = this row (or the one under it) holds figures. */
function headingTexts(grid: BrGrid, r: number, two: boolean): HeadingTexts | null {
  const row = grid.rows[r] ?? [], below = two ? grid.rows[r + 1] ?? [] : [];
  if (two && (!row.some((c) => c) || !below.some((c) => c) || below.some((c) => c && c.k !== 'T'))) return null;
  const width = Math.max(row.length, below.length);
  const texts: string[] = [], ends: number[] = [], halves: [string, string][] = [], merges = mergesOn(grid, r);
  for (let c = 0; c < width; c++) {
    let top = row[c]?.k === 'T' ? row[c]!.t : '';
    const under = below[c]?.t ?? '';
    const merge = merges.find((m) => m.c0 <= c && m.c1 >= c);
    // a name over several columns counts for each of them when a second row tells them apart ("Discount" over "%" and "Amt")
    if (merge && under && c > merge.c0) top = grid.rows[merge.r0]?.[merge.c0]?.t ?? '';
    texts.push(`${top} ${under}`.trim());
    halves.push([top, under]);
    ends.push(merge && !under ? Math.min(merge.c1, BR_SHEET_LIMITS.columns - 1) : c);
  }
  return { texts, ends, halves };
}

/** An upper name that says what the figures under it are: "SGST" over "Amt", "Discount" over "Rate", "Free" over "Value" are no amount and no rate of the bill. */
const SAYS_ITSELF = /\b([csi]|ut)?gst\b|\b(tax\w*|vat|cess|disc\w*|scheme|sch|freight|charges?|free|bonus|foc)\b/i;
/** A lower name that is a heading by itself, when the two names together say nothing: "Quantity" over "Free" is the free quantity. */
function lowerMeaning([top, under]: [string, string]): BrSheetMeaning | null {
  const { meaning, exact } = top && under ? sheetHeading(under) : { meaning: null, exact: false };
  if (!meaning || !exact || NOT_THE_BILLED_QTY.test(top) || NOT_THE_PURCHASE_RATE.test(top)) return null;
  if (meaning === 'free' && MONEY.test(top)) return null;
  return ['qty', 'rate', 'rateGst', 'gst', 'disc', 'amount'].includes(meaning) && SAYS_ITSELF.test(top) ? null : meaning;
}

/** "Free" read from one row, while the row over or under it says that it is money or a rate ("Amount", "Rs", "Rate"): the two names together, else null. */
function moneyOfFree(grid: BrGrid, r: number, c: number): string | null {
  const text = (row: number): string => { const x = grid.rows[row]?.[c]; return x?.k === 'T' && x.t.length <= 60 && !/\d/.test(x.t) ? x.t.trim() : ''; };
  const over = text(r - 1), own = text(r), under = text(r + 1);
  if (under && (MONEY.test(under) || ['amount', 'rate', 'rateGst', 'mrp', 'disc', 'gst'].includes(sheetHeading(under).meaning ?? ''))) return `${own} ${under}`;
  return over && MONEY.test(over) ? `${over} ${own}` : null;
}

/** The heading row: the one that names the most kinds of column, an item, a quantity and a rate or amount among them. */
function findHead(grid: BrGrid): Head | null {
  const known = new Map<string, ReturnType<typeof sheetHeading>>();
  // a sheet full of heading-like texts (none is a real one) must not hold the server: after 500 different ones only whole headings count
  const read = (text: string): ReturnType<typeof sheetHeading> => {
    let k = known.get(text);
    if (!k) known.set(text, (k = known.size < 500 ? sheetHeading(text) : { meaning: HEADING_OF.get(brKey(text)) ?? null, exact: true }));
    return k;
  };
  const speaks = (cell: BrGridCell | null): boolean => !!cell && cell.k === 'T' && cell.t.length <= 60 && (HEADING_OF.has(brKey(cell.t)) || cell.t.split(/[\s/&,([]+/).some((w) => HEADING_OF.has(brKey(w))));
  const named = (r: number, two: boolean): (Head & { score: number }) | null => {
    const got = headingTexts(grid, r, two);
    if (!got) return null;
    const columns = got.texts.map((heading, c) => {
      const said = read(heading), meaning = said.meaning ?? (two ? lowerMeaning(got.halves[c]) : null);
      const whole = !two && meaning === 'free' ? moneyOfFree(grid, r, c) : null;
      if (whole) return { c, heading: whole, c1: got.ends[c], meaning: null, exact: false };
      return { c, heading, c1: got.ends[c], meaning, exact: said.exact };
    });
    const meanings = new Set(columns.map((c) => c.meaning).filter((m) => m && m !== 'other'));
    const has = (list: BrSheetMeaning[]) => list.some((m) => meanings.has(m));
    return has(IDS) && has(['qty']) && has([...RATES, 'amount']) ? { row: r, rows: two ? 2 : 1, columns, score: meanings.size } : null;
  };
  const heard: number[] = [];
  const spoken = (r: number): number => { if (heard[r] === undefined) { let n = 0; for (const c of grid.rows[r] ?? []) if (n < 3 && speaks(c)) n++; heard[r] = n; } return heard[r]; };
  let tried = 0;
  let best: (Head & { score: number }) | null = null;
  for (let r = 0; r < grid.rows.length; r++) {
    if (spoken(r) + spoken(r + 1) < 3) continue;
    if (++tried > 500) break;                                                              // so many rows of heading words are no bill
    const one = named(r, false), next = named(r + 1, false), two = named(r, true);
    // two rows only when they say more together than each alone, or when the lower one tells apart what stands under a merged
    // name ("Discount" over "%" and "Amt") or only gives units ("(Rs)")
    const alone = Math.max(one?.score ?? 0, next?.score ?? 0);
    const groups = grid.rows[r].filter((c) => c).length > 1 && mergesOn(grid, r).some((m) => m.r0 === r && m.r1 === r);
    const units = !!one && (grid.rows[r + 1] ?? []).every((c) => !c || /^[([].*[)\]]$|^%$/.test(c.t));
    const pick = two && (two.score > alone || (two.score === alone && (groups || units))) ? two : one;
    if (pick && pick.score > (best?.score ?? 0)) best = pick;
  }
  return best;
}

/** The heading row of a taught layout: 60 % of its headings must be there (the rule of a PDF layout). */
function findTaughtHead(grid: BrGrid, layout: BrSheetLayout): Head | null {
  const want = [...new Set(layout.columns.map((c) => c.heading).filter((h) => h))];
  if (!want.length) return null;
  type Hit = { r: number; two: boolean; hits: number; got: HeadingTexts };
  let best = null as Hit | null;
  for (let r = 0; r < grid.rows.length; r++) for (const two of [false, true]) {
    const got = headingTexts(grid, r, two);
    if (!got) continue;
    const keys = new Set(got.texts.map(brKey));
    const hits = want.filter((w) => keys.has(w)).length;
    // on a tie one row, not a title joined to it
    if (hits > (best?.hits ?? 0) || (hits > 0 && hits === best?.hits && best.two && !two)) best = { r, two, hits, got };
  }
  if (!best || best.hits < Math.max(Math.min(2, want.length), Math.ceil(want.length * 0.6))) return null;
  const { texts, ends } = best.got, keys = texts.map(brKey);
  const width = Math.max(texts.length, ...grid.rows.slice(best.r, best.r + 200).map((x) => x.length));
  const columns: Column[] = Array.from({ length: width }, (_, c) => ({ c, heading: texts[c] ?? '', c1: ends[c] ?? c, meaning: null, exact: true }));
  const taught = new Set<number>(), used = new Set<BrSheetMeaning>();
  for (const t of layout.columns) {
    const same = t.heading ? keys.flatMap((k, c) => (k === t.heading ? [c] : [])) : [];
    const letter = columns.findIndex((c) => columnLetters(c.c) === t.col);
    // by its heading; the letter only when the heading is empty or stands there twice
    const at = same.length === 1 ? same[0] : !t.heading ? (letter >= 0 && !keys[letter] ? letter : -1) : same.includes(letter) ? letter : same[0] ?? -1;
    if (at < 0) continue;
    taught.add(at);
    if (t.meaning !== 'other' && used.has(t.meaning)) continue;
    used.add(t.meaning);
    columns[at].meaning = t.meaning;
  }
  // a column the supplier added since: by its name, when that meaning is still free
  for (const c of columns) {
    if (taught.has(c.c) || !c.heading) continue;
    const meaning = sheetHeading(c.heading).meaning ?? (best.two && best.got.halves[c.c] ? lowerMeaning(best.got.halves[c.c]) : null);
    if (meaning && meaning !== 'other' && !used.has(meaning) && !(RATES.includes(meaning) && RATES.some((m) => used.has(m)))) { c.meaning = meaning; used.add(meaning); }
  }
  const head: Head = { row: best.r, rows: best.two ? 2 : 1, columns };
  useHalves(grid, head);
  return head;
}

// ── figures ──────────────────────────────────────────────────────────────
/** "-", "nil" in a figure column: nothing is there. */
const blank = (cell: BrGridCell | null | undefined): boolean => !cell || (cell.k === 'T' && /^([-–—.]+|nil|n\/a)$/i.test(cell.t));

interface Figure { value: number | null; pct: boolean; unit?: string }
/** The figure of a cell; null = it holds none that is sure (a decimal comma, "12 or 13"). */
function figure(cell: BrGridCell | null | undefined, meaning: BrColumnMeaning): Figure {
  const none = { value: null, pct: false };
  if (!cell || blank(cell)) return none;
  const percent = meaning === 'disc' || meaning === 'sch' || meaning === 'gst';
  if (cell.k === 'N') return { value: round6(percent && cell.pct ? (cell.n as number) * 100 : (cell.n as number)), pct: !!cell.pct };
  if (cell.k !== 'T') return none;
  const text = unescapeFormula(cell.t);
  if (percent) {
    const m = /^(?:[a-z+ ]*gst\s*@?\s*)?(\d+(?:\.\d+)?)\s*%$/i.exec(text);
    if (m) return { value: Number(m[1]), pct: true };
  }
  const n = parseNumber(text);
  if (n) return { value: round6(n.value), pct: false };
  const withUnit = meaning === 'qty' || meaning === 'free' ? /^([\d.,]+)\s*([A-Za-z.]+)$/.exec(text) : null;
  const unit = withUnit ? unitWord(withUnit[2]) : null, q = withUnit ? parseNumber(withUnit[1]) : null;
  return unit && q ? { value: q.value, pct: false, unit } : none;
}

// ── CGST % + SGST % ──────────────────────────────────────────────────────
interface Halves { cgst: number; sgst: number; igst: number }
/** The columns "CGST %" and "SGST %" (or only "IGST %"), when their figures make GST rates; with a "GST %" column they are not needed. */
function findHalves(grid: BrGrid, head: Head): Halves | undefined {
  const part = (which: RegExp) => head.columns.find((c) => which.test(c.heading) && !/\b(amt|amount|value|rs|inr)\b|₹/i.test(c.heading))?.c ?? -1;
  const h: Halves = { cgst: part(/^c[\s.]*gst\b/i), sgst: part(/^(s|ut)[\s.]*gst\b/i), igst: part(/^i[\s.]*gst\b/i) };
  if (h.cgst < 0 || h.sgst < 0) { h.cgst = -1; h.sgst = -1; }
  const parts = [h.cgst, h.sgst, h.igst].filter((c) => c >= 0), gst = colOf(head.columns, 'gst');
  if (!parts.length || (gst >= 0 && !parts.includes(gst))) return undefined;
  const from = head.row + head.rows;
  const held = grid.rows.slice(from, from + 200).map((r) => figure(halvesCell(r, h), 'gst').value).filter((v): v is number => v !== null && v !== 0);
  const named = parts.every((c) => /%|\b(rate|per)\b/i.test(head.columns[c].heading));
  return (held.length ? held.filter(isGstRate).length / held.length >= 0.6 : named) ? h : undefined;
}
/** The GST % of a row as one cell: 9 and 9 are 18. A half that is missing or no figure makes it a text, so it is red. */
function halvesCell(row: (BrGridCell | null)[], h: Halves): BrGridCell | null {
  const at = [h.cgst, h.sgst, h.igst].map((c) => (c >= 0 ? row[c] ?? null : null)), held = at.map((c) => !blank(c));
  if (!held.some((v) => v)) return null;
  const bad = at.find((c, i) => held[i] && (c!.k === 'E' || c!.k === 'F'));
  if (bad) return bad;
  const [c, s, i] = at.map((cell) => figure(cell, 'gst').value);
  const t = at.filter((_, k) => held[k]).map((cell) => cell!.t).join(' + ');
  if (held[0] !== held[1] || at.some((_, k) => held[k] && [c, s, i][k] === null) || ((c ?? 0) + (s ?? 0) > 0 && (i ?? 0) > 0)) return { k: 'T', t: `${t} +` };
  return { k: 'N', t, n: round6((c ?? 0) + (s ?? 0) + (i ?? 0)) };
}
/** Sets the halves of a heading row: the first of them stands for the GST %. */
function useHalves(grid: BrGrid, head: Head): void {
  const h = findHalves(grid, head);
  if (!h) return;
  head.halves = h;
  const first = h.cgst >= 0 ? h.cgst : h.igst;
  for (const col of head.columns) if ([h.cgst, h.sgst, h.igst].includes(col.c)) col.meaning = col.c === first ? 'gst' : 'other';
}
/** The cell of a row for a meaning. */
function cellFor(head: Head, row: (BrGridCell | null)[], m: BrSheetMeaning): BrGridCell | null {
  if (m === 'gst' && head.halves) return halvesCell(row, head.halves);
  const c = colOf(head.columns, m);
  return c >= 0 ? row[c] ?? null : null;
}

// ── cess ─────────────────────────────────────────────────────────────────
const CESS_MONEY = /\b(amt|amount|value|rs|inr)\b|₹|\b(non|specific|add\w*|per|unit|piece|pcs)\b(?!\s*cent)/i, CESS_PERCENT = /%|\bper\s?cent\w*|\bpct\b/i;
interface CessCol { c: number; pct: boolean; money: boolean; /** "Non-advol Cess": on top of the percent */ extra: boolean }
interface CessFigures { pct: number; money: number; /** a cell that is no figure, or below 0 */ bad: boolean }
/** The cess columns. A bare "Cess" is a percent when the figures of the lines show it, and none shows that it is money (at a rate of 100, 12 for each piece is 12 %). */
function cessCols(grid: BrGrid, head: Head): CessCol[] {
  const all = head.columns.filter((c) => /\bcess\b/i.test(c.heading) && (!c.meaning || c.meaning === 'other'))
    .map(({ c, heading }): CessCol => ({ c, money: CESS_MONEY.test(heading), pct: CESS_PERCENT.test(heading) && !CESS_MONEY.test(heading), extra: /\b(non|specific|add\w*)\b/i.test(heading) }));
  const money = all.filter((x) => x.money && !x.extra);
  for (const col of all) {
    if (col.pct || col.money) continue;
    let percent = 0, amounts = 0;
    for (let r = head.row + head.rows; r < grid.rows.length; r++) {
      const row = grid.rows[r], v = figure(row[col.c], 'gst').value;
      if (!v || v < 0) continue;
      const of = (m: BrSheetMeaning) => figure(cellFor(head, row, m), m).value, gst = of('gst'), q = of('qty'), ex = of('rate'), incl = of('rateGst'), a = of('amount'), disc = of('disc');
      if (gst === null || !q || (ex ?? incl) === null) continue;
      const net = q * ((ex ?? incl) as number) * (1 - (disc ?? 0) / 100), near = (x: number, y: number) => Math.abs(x - y) <= 0.05;
      let isPct = false, isMoney = false;
      if (ex !== null && a !== null && !lineAdds(q, ex, a, disc, gst || null)) { isPct = lineAdds(q, ex, a, disc, gst + v); isMoney = near(net * (1 + gst / 100) + v, a) || (!isPct && near(net * (1 + gst / 100) + v * q, a)); }
      const base = ex !== null ? net : net / (1 + (gst + v) / 100), told = money.map((x) => figure(row[x.c], 'amount').value).find((m) => m !== null && m !== 0);
      if (told !== undefined && told !== null) { if (near(base * v / 100, told)) isPct = true; if (near(told, v)) isMoney = true; }
      if (isPct && !isMoney) percent++; else if (isMoney && !isPct) amounts++;
    }
    col.pct = percent > 0 && amounts === 0;
  }
  return all;
}
/** What the cess cells of a row hold; a cell with a % sign is a percent in any column. */
function cessFigures(cols: CessCol[], row: (BrGridCell | null)[]): CessFigures {
  const out: CessFigures = { pct: 0, money: 0, bad: false };
  let extra = false;
  for (const col of cols) {
    const cell = row[col.c];
    if (blank(cell)) continue;
    const f = figure(cell, 'gst');
    if (f.value === null || f.value < 0) { if (!(cell!.k === 'F' && col.money && !col.extra)) out.bad = true; continue; }
    if (f.pct || col.pct) out.pct += f.value; else { out.money += f.value; if (col.extra && f.value) extra = true; }
  }
  if (out.pct && !extra) out.money = 0;                                                       // the percent in money
  return out;
}
/** The cess % of a row. null = a cess in money, for each piece, or not clear; undefined = none. */
const cessOf = ({ pct, money, bad }: CessFigures): number | null | undefined => (bad || money || pct > 300 ? null : pct ? round6(pct) : undefined);

const colOf = (columns: Column[], m: BrColumnMeaning): number => columns.find((c) => c.meaning === m)?.c ?? -1;
/** The column a row's rate stands in. Our template has a column for each of the two rates, and a line fills one: with both filled, the rate without GST. */
function rateColumn(columns: Column[], row: (BrGridCell | null)[], template: boolean): number {
  const without = colOf(columns, 'rate'), withGst = colOf(columns, 'rateGst');
  if (without < 0 || (template && withGst >= 0 && blank(row[without]) && !blank(row[withGst]))) return withGst;
  return without;
}

/** One column for each meaning, chosen by what the columns hold. Changes the columns in place. */
function settleColumns(grid: BrGrid, head: Head): void {
  const { columns } = head;
  const from = head.row + head.rows;
  const body = grid.rows.slice(from, from + 200);
  // a name merged over several columns stands for the first that holds something
  for (const col of columns) {
    if (!col.meaning || col.c1 <= col.c || body.some((r) => r[col.c])) continue;
    const next = columns.find((x) => x.c > col.c && x.c <= col.c1 && !x.heading && body.some((r) => r[x.c]));
    if (next) { next.meaning = col.meaning; next.heading = col.heading; next.exact = col.exact; col.meaning = null; col.heading = ''; }
  }
  useHalves(grid, head);
  // "GST" over money is the tax amount
  for (const col of columns) {
    if (col.meaning !== 'gst' || head.halves) continue;
    const held = body.map((r) => figure(r[col.c], 'gst').value).filter((v): v is number => v !== null && v !== 0);
    if (held.length && held.filter(isGstRate).length / held.length < 0.6) col.meaning = 'other';
  }
  const of = (...m: BrColumnMeaning[]) => columns.filter((c) => c.meaning && m.includes(c.meaning)).sort((a, b) => Number(b.exact) - Number(a.exact) || a.c - b.c);
  const keep = (list: Column[], one: Column | undefined) => list.forEach((c) => { if (c !== one) c.meaning = 'other'; });
  // two rates, one with GST: the one without
  if (of('rate').length) of('rateGst').forEach((c) => { c.meaning = 'other'; });
  const qs = of('qty'), rs = of('rate', 'rateGst'), as = of('amount');
  if (qs.length > 1 || rs.length > 1 || as.length > 1) {
    const disc = colOf(columns, 'disc');
    let best = { n: 0, q: qs[0], r: rs[0], a: as[0] as Column | undefined };
    for (const q of qs) for (const r of rs) for (const a of as) {
      const n = body.filter((row) => {
        const [qv, rv, av] = [figure(row[q.c], 'qty').value, figure(row[r.c], 'rate').value, figure(row[a.c], 'amount').value];
        return qv !== null && rv !== null && av !== null && qv > 0 && rv > 0 && lineAdds(qv, rv, av, disc >= 0 ? figure(row[disc], 'disc').value : null, null);
      }).length;
      if (n > best.n) best = { n, q, r, a };
    }
    keep(qs, best.q); keep(rs, best.r); keep(as, best.a);
  }
  const names = of('name');
  const letters = (c: Column) => body.reduce((s, r) => s + (r[c.c]?.k === 'T' ? r[c.c]!.t.length : 0), 0);
  if (names.length > 1) keep(names, [...names].sort((a, b) => letters(b) - letters(a))[0]);
  for (const m of ['sl', ...BR_LINE_KEYS] as BrSheetMeaning[]) { const same = of(m); if (same.length > 1) keep(same, same.find((c) => body.some((r) => r[c.c])) ?? same[0]); }
}

// ── which rows are lines ─────────────────────────────────────────────────
/** A text that ends the lines: Total, Sub Total, CGST, Round off, "Difference …". `strong` = also with more words after it, `stop` = by its words, not only by "total" at its end. */
function totalText(text: string): { strong: boolean; alone: boolean; stop: boolean } | null {
  const key = brKey(text);
  if (/^(difference|diff|variance|shortage|excess)\b/i.test(text)) return { strong: false, stop: true, alone: /^(difference|diff|variance|shortage|excess)$/.test(key) };
  const last = /\btotal\W*$/i.test(text);                                                // "Group A total", "Page total"
  const stop = stopKind(wordsRow([text]), false) !== null;
  if (!last && !stop) return null;
  return { stop, strong: last || stopKind(wordsRow([`${text} aa bb cc dd`]), false) !== null, alone: /^(total|subtotal|grandtotal|nettotal|totalamount|totalqty|less|add)$/.test(key) };
}

/** Labels that are never an item: "Total", "Grand Total (incl. GST)", "Page total", "CGST @ 9%". */
const CLEAR_TOTAL = /^\W*(page|sheet|group|category|section|rack|counter)\b.*\btotal\W*$|^\W*((grand|sub|net|page|sheet|group|category|section|gross|bill|invoice)[\s-]*total|(add|less)?\s*:?\s*(output|input)?\s*(c|s|i|ut)gst)\b/i;

/** Labels made only of such words ("Totals", "Bill Value", "Total Amount (INR)", "Total after discount") are sums too. */
const SUM_WORDS = new Set('grand sub net gross bill invoice final page total totals sum value amount amt payable due rs inr pcs nos no of qty quantity items taxable the with without incl inclusive including excl of tax taxes gst after before discount less rounded weight wt kg kgs mrp savings saved bags box boxes cases units outstanding balance cgst sgst igst cess'.split(' '));
const sumLabel = (label: string): boolean => { const w = label.toLowerCase().split(/[^a-z]+/).filter((x) => x); return w.some((x) => /^(totals?|sum|value|amount|amt|payable)$/.test(x)) && w.every((x) => SUM_WORDS.has(x)); };
/** What is added or taken off under the lines: "Less : Cash Discount", "Add TCS". "Add On Pack" is none. */
const ADJUST_WORDS = new Set('less add discount disc cash trade special scheme spl cd tcs tds tax gst cess round rounded off on rounding page bank note remarks terms by of sale sales'.split(' '));
const adjustLabel = (label: string): boolean => label.toLowerCase().split(/[^a-z]+/).filter((x) => x).every((x) => ADJUST_WORDS.has(x));

/** The headings of a tax summary under the bill (HSN, taxable value, CGST …). */
const TAX_HEAD = /^\W*(hsn|sac|taxable|(c|s|i|ut)[\s.]*gst|gst|tax|total\s+tax|cess)\b/i;

interface Scan {
  lines: { r: number; charge?: { label: string; labelAt: number; amountAt: number }; /** the name may be a total's: please look */ doubt?: true }[];
  below: number[]; totals: number; noQty: number; /** `aside`: said only while the lines are not proved by the bill total */ missed: { r: number; why: string; aside?: true }[];
}
/** What the lines read so far add up to, to tell a total row from an item called "Colgate Total". */
class Sums {
  private group = { q: 0, free: 0, a: 0, t: 0, lines: 0 };
  private all = { q: 0, free: 0, a: 0, t: 0, lines: 0 };
  /** `billTotal`: what the top of the sheet says the bill comes to. */
  constructor(private readonly billTotal: number | null) {}
  /** `tax` = the GST % (and cess %) of the line, null = not known: then the sum with GST is not known either. */
  add(q: number | null, free: number | null, a: number | null, tax: number | null): void { for (const s of [this.group, this.all]) { s.q += q ?? 0; s.free += free ?? 0; s.a += a ?? 0; s.t += tax === null ? NaN : (a ?? 0) * (1 + tax / 100); s.lines++; } }
  /** Do these figures repeat the sums? An amount that is there decides, else the quantity. `lines` = how many lines stand behind it. */
  says(q: number | null, a: number | null): { is: boolean; lines: number } {
    const near = (x: number, y: number, by: number) => y !== 0 && Math.abs(x - y) <= by;
    for (const s of [this.group, this.all]) {
      if (!s.lines) continue;
      const qty = q !== null && (near(q, s.q, 0.001) || near(q, s.q + s.free, 0.001)), amount = a !== null && near(a, s.a, 0.01 + 0.005 * s.lines);
      const withTax = a !== null && (near(a, s.t, 1) || (this.billTotal !== null && near(a, this.billTotal, 0.011)));
      if (qty ? a === null || amount || withTax : amount && q === null) return { is: true, lines: s.lines };
    }
    return { is: false, lines: 0 };
  }
  nextGroup(): void { this.group = { q: 0, free: 0, a: 0, t: 0, lines: 0 }; }
}

/** Every row under the headings: an item line, a charge, a total, or nothing. A row that holds a quantity or an amount and is none of them is named in `missed`. */
function scanRows(grid: BrGrid, head: Head, template: boolean, billTotal: number | null, cess: CessCol[]): Scan {
  const { columns } = head;
  const at = Object.fromEntries((['sl', ...BR_LINE_KEYS] as BrSheetMeaning[]).map((m) => [m, colOf(columns, m)])) as Record<BrSheetMeaning, number>;
  const headTexts = columns.filter((c) => c.heading).map((c) => ({ c: c.c, key: brKey(c.heading) })).filter((h) => h.key);
  const firstRowKeys = new Map((grid.rows[head.row] ?? []).flatMap((c, i) => (c && brKey(c.t) ? [[i, brKey(c.t)] as [number, string]] : [])));
  const out: Scan = { lines: [], below: [], totals: 0, noQty: 0, missed: [] };
  const sums = new Sums(billTotal);
  let ended = false, grouped = false, summary = false, skip = 0, lastSl: number | null = null;
  const UNDER = 'stands under the total and is not in the lines', NO_QTY = 'has an amount and no quantity', BY_FIGURES = 'looks like a total and not like an item';
  for (let r = head.row + head.rows; r < grid.rows.length; r++) {
    const row = grid.rows[r];
    if (skip > 0) { skip--; continue; }
    if (!row.length) continue;
    at.rate = rateColumn(columns, row, template);
    const cell = (m: BrSheetMeaning) => (m === 'gst' ? cellFor(head, row, m) : at[m] >= 0 ? row[at[m]] ?? null : null);
    // the heading again, on every printed page
    const again = headTexts.filter((h) => brKey(row[h.c]?.t ?? '') === h.key || brKey(row[h.c]?.t ?? '') === (firstRowKeys.get(h.c) ?? '-')).length;
    if (again >= Math.max(2, Math.ceil(headTexts.length * 0.6))) { ended = false; summary = false; skip = head.rows - 1; continue; }
    const numbers = row.filter((c) => c && c.k === 'N').map((c) => c!.n as number);
    if (row.every((c) => !c || c.k === 'N') && numbers.length >= 4 && numbers.every((n, i) => n === i + 1)) continue;   // 1 2 3 4 … under the headings
    const q = figure(cell('qty'), 'qty').value, rate = figure(cell('rate'), 'rate').value, free = figure(cell('free'), 'free').value, amount = figure(cell('amount'), 'amount').value;
    const held = (m: BrSheetMeaning) => !blank(cell(m));
    const both = held('qty') && held('rate') && q !== 0;
    const id = IDS.some((m) => { const c = cell(m); return !!c && (c.k !== 'T' || brKey(c.t) !== '' || /[^\x00-\x7f]/.test(c.t)); });
    const nothing = (m: BrSheetMeaning, v: number | null) => !held(m) || v === 0;
    const noCount = nothing('qty', q) && nothing('free', free);
    const line = (more: { doubt?: true } = {}) => { out.lines.push({ r, ...more }); const gst = figure(cell('gst'), 'gst').value, more1 = cessOf(cessFigures(cess, row)); sums.add(q, free, amount ?? (q !== null && rate !== null && at.amount < 0 ? q * rate : null), gst === null || more1 === null ? null : gst + (more1 ?? 0)); };

    if (template) {
      // our own sheet lists items to fill in: nothing in it is a total, a charge or the end of the lines
      if (!noCount) { if (id || held('rate')) line(); else out.missed.push({ r, why: 'has a quantity and no item' }); }
      else if (id && held('rate') && rate !== 0) out.missed.push({ r, why: 'has a rate and no quantity' });
      else if (id) out.noQty++;
      continue;
    }

    const labelAt = row.findIndex((c) => c && c.k === 'T' && /[A-Za-z]/.test(c.t) && !parseNumber(c.t));
    const label = labelAt >= 0 ? row[labelAt]!.t : '';
    // a charge printed under or among the lines: a name with a charge word and its amount only (the rule of the PDF reading)
    if (label && !held('qty') && !held('rate') && !/^(total|sub|grand)\b/i.test(label)) {
      const amountAt = at.amount >= 0 && amount !== null ? at.amount : lastFigure(row, labelAt, columns, true);
      const value = amountAt >= 0 ? figure(row[amountAt], 'amount').value : null;
      if (value !== null && value > 0 && isChargeLine(lineOf({ name: textValue(label), amount: value }))) { out.lines.push({ r, charge: { label, labelAt, amountAt } }); continue; }
    }
    const slText = cell('sl')?.t ?? '';
    const sl = /^\d{1,4}\.?$/.test(slText) ? parseInt(slText, 10) : null;
    const next = sl !== null && sl === (lastSl ?? 0) + 1;
    if (ended && row.filter((c) => c).length > 1 && row.every((c) => !c || c.k === 'T') && row.filter((c) => c && TAX_HEAD.test(c.t)).length > 1) { summary = true; continue; }
    const under = () => out.missed.push({ r, why: UNDER, ...(summary ? { aside: true as const } : {}) });
    const words = sumLabel(label);
    const total = label ? totalText(label) ?? (words ? { strong: true, alone: true, stop: true } : null) : null;
    const figures = row.filter((c, i) => c && (c.k === 'N' || c.k === 'F') && i !== at.sl);
    const onlySums = figures.length > 0 && figures.every((c) => /^=\s*\+?(SUM|SUBTOTAL)\(/i.test(c!.formula ?? ''));
    const isSum = sums.says(q, amount);
    const endsHere = () => { out.totals++; ended = true; out.below.push(r); sums.nextGroup(); };
    /** A total only by its figures: always named, and what it says is never the bill total. */
    const byFigures = () => { out.totals++; ended = true; out.missed.push({ r, why: BY_FIGURES, aside: true }); sums.nextGroup(); grouped = true; };

    // ── a total, or an item with such a name ("Colgate Total")? Its label when that is clear, else its figures against the lines above it
    let doubt = false;
    if (onlySums && !both) { endsHere(); continue; }
    if (total) {
      const alone = total.alone || words, clear = alone || CLEAR_TOTAL.test(label);
      if (clear && (!held('sl') || labelAt === at.sl) && (!both || alone || isSum.is)) { endsHere(); continue; }
      const ends = clear || adjustLabel(label) || /^(difference|diff|variance|shortage|excess)\b/i.test(label) || ['taxable', 'tax', 'roundOff', 'totalDue'].includes(labelOf(label) ?? '') ? endsHere : byFigures;
      if (!held('qty') && !next) {
        const money = lastFigure(row, labelAt, columns, true), sumIsThere = held('amount') || (money >= 0 && !(money === at.rate && at.amount >= 0));
        if ((total.stop && sumIsThere) || isSum.is || (cell('amount')?.k === 'F' && !held('sl'))) { ends(); continue; }
        if (amount !== null && amount !== 0) { if (ended) under(); else out.missed.push({ r, why: NO_QTY }); if (!ended) out.totals++; else out.below.push(r); continue; }
      } else if (!both && !next) {
        if (isSum.is && (isSum.lines > 1 || total.stop || grouped)) { ends(); continue; }
        doubt = true;
      }
    } else if (label && !both && !next && isSum.is && isSum.lines > 1) doubt = true;           // an item, or a total under a name of its own
    if (!id) {
      const counts = q !== null && q > 0 && ((amount !== null && amount !== 0) || both);
      if (counts && !ended && !(isSum.is && !both)) { line(); continue; }
      if (counts && ended && !isSum.is) under();
      if (!ended && figures.some((c) => c!.k === 'N' && c!.n !== 0)) {                        // rows with formulas made ready in advance are nothing
        out.totals++;
        if (!counts && !isSum.is && ((q !== null && q !== 0) || (amount !== null && amount !== 0))) out.missed.push({ r, why: 'has figures and no item' });
      }
      if (ended) out.below.push(r);
      continue;
    }
    if (ended) {
      // under a sub total the lines go on only when the row proves it: the next serial number, or its own arithmetic
      const adds = q !== null && rate !== null && amount !== null && q > 0 && rate > 0 && lineAdds(q, rate, amount, figure(cell('disc'), 'disc').value, figure(cell('gst'), 'gst').value);
      if (!(next && lastSl !== null && held('qty')) && !adds) {
        const spoken = total !== null || /^(difference|diff|round(ed)?\s*off)\b/i.test(label);
        if (both || (!spoken && ((q !== null && q > 0) || (amount !== null && amount !== 0)))) under();
        out.below.push(r);
        continue;
      }
      ended = false; summary = false;
    }
    if (noCount && !(amount !== null && amount > 0)) {
      if (amount !== null && amount !== 0) out.missed.push({ r, why: NO_QTY });
      else out.noQty++;
      continue;
    }
    if (sl !== null) lastSl = sl;
    line(doubt ? { doubt: true } : {});
  }
  return out;
}

/** The last figure of a row right of its label, never one of the quantity columns (`money`: nor a price or a code). -1 = none. */
function lastFigure(row: (BrGridCell | null)[], labelAt: number, columns: Column[], money = false): number {
  for (let c = row.length - 1; c > labelAt; c--) {
    const m = columns[c]?.meaning ?? null;
    if (m === 'qty' || m === 'free' || m === 'sl' || m === 'gst' || m === 'disc') continue;
    if (money && m && ['mrp', 'hsn', 'code', 'barcode', 'batch', 'expiry'].includes(m)) continue;
    if (figure(row[c], 'amount').value !== null && !row[c]!.pct) return c;
  }
  return -1;
}

// ── the cells of a line ──────────────────────────────────────────────────
const empty = (state: BrState = 'OK', at?: string): BrSheetCell => ({ value: null, raw: '', page: 1, box: null, conf: 0, state, ...(at ? { at } : {}) });
const read = (value: BrCell['value'], raw: string, at: string, state: BrState = 'OK'): BrSheetCell => ({ value, raw, page: 1, box: null, conf: 100, state, at });
const textValue = (t: string): string => unescapeFormula(t).trim();
/** A line for the shared rules that look only at some of its cells. */
const lineOf = (v: Partial<Record<BrLineKey, BrCell['value']>>): BrLine => ({ lineNo: 0, page: 1, slPrinted: null, cells: Object.fromEntries(BR_LINE_KEYS.map((k) => [k, v[k] === undefined ? null : read(v[k], '', '')])) as BrLineCells });

/** 8.9E+12: Excel shortened the number; its digits are gone. */
const SHORTENED = /^\d(\.\d+)?E\+?\d{1,3}$/i;
const FIGURES: CellKey[] = ['qty', 'free', 'mrp', 'rate', 'amount', 'disc', 'sch', 'gst'];

interface ReadContext { csv: boolean; date1904: boolean; checks: BrCheck[]; template: boolean }

/** One cell of a line as the value its column means; what is doubtful is said in `checks`. */
function lineCell(key: CellKey, cell: BrGridCell | null, at: string, lineNo: number, ctx: ReadContext): BrSheetCell {
  const say = (code: string, level: BrCheck['level'], message: string) => ctx.checks.push({ code, level, lineNo, cells: [key], message });
  if (!cell || (FIGURES.includes(key) && blank(cell))) return empty('OK', at);
  if (cell.k === 'E') { say(BR.CELL_UNREAD, 'ERROR', `${at}: the file says ${cell.t} here. Type it from the bill.`); return read(null, cell.t, at, 'ERROR'); }
  if (cell.k === 'F') {
    if (key === 'amount') return empty('OK', at);                                       // as if not printed: qty x rate and the bill total are the check
    say(BRS.FORMULA_NO_RESULT, 'ERROR', `${at}: this is a formula with no saved result. Open the file in Excel, save it once, and read it again.`);
    return read(null, cell.t, at, 'ERROR');
  }
  const raw = cell.t, num = cell.k === 'N' && !cell.zeros ? { num: true as const } : {};
  if (FIGURES.includes(key)) {
    const f = figure(cell, key);
    if (f.value === null) { say(BR.CELL_UNREAD, 'ERROR', `${at}: "${raw}" is not a clean number. Type it from the bill.`); return read(null, raw, at, 'ERROR'); }
    if (key === 'sch' && (f.value < 0 || f.value > 100)) {
      say(BR.CELL_UNREAD, 'LOOK', `${at}: ${raw} is no scheme discount in percent (0 to 100), so it was left out. Type it from the bill.`);
      return read(null, raw, at, 'LOOK');
    }
    if (key === 'disc' ? false : f.value < 0 || (key === 'gst' && f.value > 100)) return read(f.value, raw, at, 'LOOK');
    return read(f.value, raw, at);
  }
  const text = textValue(raw);
  if (key === 'expiry') return expiryCell(cell, text, at, ctx, say);
  if (key === 'name') return read(text || null, raw, at, cell.k === 'D' ? 'LOOK' : 'OK');
  if (key === 'batch') return read(text || null, raw, at, cell.k === 'D' ? 'LOOK' : 'OK');          // "12-26" typed as a batch turned into a date
  if (key === 'unit') return read(text.toUpperCase().replace(/[^A-Z0-9 ]/g, '').trim() || null, raw, at, cell.k === 'T' ? 'OK' : 'LOOK');
  if (key === 'hsn') {
    const value = text.replace(/[^0-9A-Za-z]/g, '');
    if (/^(\d{3}|\d{5}|\d{7})$/.test(value) && (cell.k === 'N' || ctx.csv)) {
      say(BRS.ZERO_ADDED, 'LOOK', `${at}: a 0 was put in front of ${value}. Check it.`);
      return { ...read(`0${value}`, raw, at, 'LOOK'), ...num };
    }
    return { ...read(value || null, raw, at, /^(\d{4}|\d{6}|\d{8})$/.test(value) ? 'OK' : 'LOOK'), ...num };
  }
  // code, barcode
  const compact = key === 'barcode' ? text.replace(/\s+/g, '') : text;
  const lost = SHORTENED.test(compact) && (key === 'barcode' || compact.includes('+')) || (cell.k === 'N' && Math.abs(cell.n as number) >= 1e15);
  if (lost) {
    say(BRS.BARCODE_ROUNDED, 'ERROR', `${at}: Excel shortened this ${key === 'barcode' ? 'barcode' : 'item code'} (${raw}). Scan the item or pick it.`);
    return { ...read(null, raw, at, 'ERROR'), ...num };
  }
  const doubt = cell.k === 'D' || (key === 'barcode' && !/^\d{8,14}$/.test(compact) && !ctx.template);
  return { ...read(compact || null, raw, at, doubt ? 'LOOK' : 'OK'), ...num };
}

/** A day-first date from text, and whether it can be read both ways round. */
function textDate(text: string): { iso: string; swapped: boolean; both: boolean } | null {
  const t = text.replace(/^[:\s]+/, '').replace(/[T\s]\d{1,2}:\d{2}(:\d{2})?(\.\d+)?\s*([AP]M)?Z?$/i, '').trim();
  const m = /^(\d{1,2})([-/.])(\d{1,2})\2(\d{4}|\d{2})$/.exec(t);
  const iso = parseBillDate(t);
  if (iso) return { iso, swapped: false, both: !!m && Number(m[1]) <= 12 && Number(m[3]) <= 12 && Number(m[1]) !== Number(m[3]) };
  const other = m ? parseBillDate(`${m[3]}-${m[1]}-${m[4]}`) : null;
  return other ? { iso: other, swapped: true, both: false } : null;
}

type Say = (code: string, level: BrCheck['level'], message: string) => void;
const dmy = (iso: string): string => iso.split('-').reverse().join('-');
/** A date cell: a real date, a serial number, or a text (day first; month first only when it cannot be a day). */
function dateCell(cell: BrGridCell, at: string, ctx: Pick<ReadContext, 'csv' | 'date1904'>, say: Say): BrSheetCell {
  if (cell.k === 'D') return cell.iso && cell.iso.length === 10 ? read(cell.iso, cell.t, at) : read(null, cell.t, at, 'ERROR');
  if (cell.k === 'N') {
    const iso = Number.isInteger(cell.n) && (cell.n as number) >= 32874 && (cell.n as number) <= 73050 ? serialToIso(cell.n as number, ctx.date1904) : null;
    if (!iso) return read(null, cell.t, at, 'ERROR');
    say(BR.DATE_DOUBT, 'LOOK', `${at}: the date is stored as the number ${cell.t}, which is ${dmy(iso)}. Check it.`);
    return read(iso, cell.t, at, 'LOOK');
  }
  if (cell.k === 'F') { say(BRS.FORMULA_NO_RESULT, 'ERROR', `${at}: this is a formula with no saved result. Open the file in Excel, save it once, and read it again.`); return read(null, cell.t, at, 'ERROR'); }
  const d = cell.k === 'T' ? textDate(textValue(cell.t)) : null;
  if (!d) return read(null, cell.t, at, 'ERROR');
  if (d.swapped || (d.both && ctx.csv)) {
    say(BR.DATE_DOUBT, 'LOOK', d.swapped ? `${at}: ${cell.t} has the month first; it is read as ${dmy(d.iso)}. Check it.` : `${at}: ${cell.t} is read day first, as ${dmy(d.iso)}. Excel may have written the month first. Check it.`);
    return read(d.iso, cell.t, at, 'LOOK');
  }
  return read(d.iso, cell.t, at);
}

function expiryCell(cell: BrGridCell, text: string, at: string, ctx: ReadContext, say: Say): BrSheetCell {
  if (cell.k === 'D') return read(cell.iso ?? null, cell.t, at);
  if (cell.k === 'T') {
    if (textDate(text)) return dateCell(cell, at, ctx, say);
    const month = parseExpiry(text);
    return read(month, cell.t, at, month ? 'OK' : 'LOOK');
  }
  const got = dateCell(cell, at, ctx, say);
  return got.value === null ? { ...got, state: 'LOOK' } : got;
}

// ── GST in the rate, and the bill total ──────────────────────────────────
/**
 * Column "Rate with GST": the rate without GST from the line's GST % (6 places), always for a look. gst null = not known: the
 * rate stays empty and the line says why. The cess % of the line (line.cess) goes out with it: give only the GST %. For a line that was read, with the
 * item's GST % when the file has none: readRateAgain.
 */
export function takeGstOut(line: BrSheetLine, gst: number | null, checks: BrCheck[]): void {
  const rate = line.cells.rate;
  if (line.rateWithGst === undefined || !rate) return;
  for (let i = checks.length - 1; i >= 0; i--) if (checks[i].lineNo === line.lineNo && (checks[i].code === BRS.RATE_GST_UNKNOWN || checks[i].code === BRS.RATE_GST_TAKEN_OUT)) checks.splice(i, 1);
  const shown = plainNumber(line.rateWithGst);
  if (line.cess === null) {
    rate.value = null; rate.state = 'ERROR';
    checks.push({ code: BRS.RATE_GST_UNKNOWN, level: 'ERROR', lineNo: line.lineNo, cells: ['rate'], message: `The rate ${shown} has GST and cess in it, and the cess is not given as a percent. Type the rate without them.` });
    return;
  }
  if (gst === null || gst < 0) {
    rate.value = null; rate.state = 'ERROR';
    checks.push({ code: BRS.RATE_GST_UNKNOWN, level: 'ERROR', lineNo: line.lineNo, cells: ['rate'], message: `The rate ${shown} has GST in it, and the GST % of this line is not known. Type the rate without GST.` });
    return;
  }
  const without = D(line.rateWithGst).div(D(100).plus(gst).plus(line.cess ?? 0).div(100)).toDecimalPlaces(6);
  rate.value = without.toNumber(); rate.state = worse(rate.state === 'ERROR' && !checks.some((c) => c.lineNo === line.lineNo && c.level === 'ERROR' && c.cells.includes('rate')) ? 'OK' : rate.state, 'LOOK');
  checks.push({ code: BRS.RATE_GST_TAKEN_OUT, level: 'LOOK', lineNo: line.lineNo, cells: ['rate'], message: line.cess ? `${shown} with GST and cess is ${without.toString()} without them.` : `${shown} with GST is ${without.toString()} without GST.` });
}

const valueOf = (cell: BrCell | null | undefined): number | null => (cell && typeof cell.value === 'number' ? cell.value : null);

/** The states checkSheetTotal changed: what they were before, so that a second call begins where the first one did. */
const changedStates = new WeakMap<BrSheetCell, { was: BrState; set: BrState }>();
const takeBack = (cell: BrSheetCell | null): void => { const c = cell && changedStates.get(cell); if (cell && c) { if (cell.state === c.set) cell.state = c.was; changedStates.delete(cell); } };
const mark = (cell: BrSheetCell): void => { const was = cell.state, set = worse(was, 'LOOK'); if (set === was) return; changedStates.set(cell, { was, set }); cell.state = set; };

/** The state of a rate before checkTwoRates looked at it. */
const rateBefore = new WeakMap<BrSheetCell, BrState>();
/**
 * Our template with both rates on a line: the one without GST was taken, and is for a look when the other one says something else.
 * They agree when either, worked out from the other, is the same to the paisa. gst null = not known. gstDue false = a bill without
 * GST: the two must be the same. Any number of calls (the service knows the item's GST %) give what the last one alone gives;
 * checkSheetTotal comes after it.
 */
export function checkTwoRates(line: BrSheetLine, gst: number | null, gstDue: boolean, checks: BrCheck[]): void {
  const rate = line.cells.rate, other = line.otherRate, without = valueOf(rate);
  if (!rate || other === undefined || without === null) return;                              // no clean number: the line is red for it already
  for (let i = checks.length - 1; i >= 0; i--) if (checks[i].lineNo === line.lineNo && checks[i].code === BRS.RATES_DIFFER) checks.splice(i, 1);
  takeBack(rate);
  if (!rateBefore.has(rate)) rateBefore.set(rate, rate.state);
  rate.state = rateBefore.get(rate) as BrState;
  const look = (why: string) => {
    rate.state = worse(rate.state, 'LOOK');
    checks.push({ code: BRS.RATES_DIFFER, level: 'LOOK', lineNo: line.lineNo, cells: ['rate'], message: `Line ${line.lineNo}: ${why} The rate without GST, ${plainNumber(without)}, is taken. Check it.` });
  };
  if (other === null) return look('both rates are filled, but the rate with GST is not a clean number.');
  const tax = gstDue ? gst : 0;
  if (tax === null || tax < 0) return look(`both rates are filled, but the GST % is not known, so they could not be compared (${plainNumber(other)} with GST).`);
  const factor = D(100).plus(tax).div(100), paise = (v: Prisma.Decimal) => v.toDecimalPlaces(2);
  if (paise(D(without).times(factor)).equals(paise(D(other))) || paise(D(other).div(factor)).equals(paise(D(without)))) return;
  look(gstDue ? `the two rates do not agree: ${plainNumber(without)} is ${money(D(without).times(factor))} with GST ${plainNumber(tax)} %, the file says ${plainNumber(other)}.`
    : `this bill has no GST, but the rate with GST, ${plainNumber(other)}, is not the same as the one without.`);
}

/** Of a sheet, by its bill total cell: what is said of the rows that were not read. `proved` = only that, once lines and total agree. */
const notRead = new WeakMap<BrSheetCell, Record<'all' | 'proved', BrCheck[]>>();

/**
 * The lines against the bill total. A sheet seldom prints a taxable value or a tax row, so the total is held against the lines
 * without GST, with GST (when every line's GST % is known: `gstOf`, else the file's own) and as printed. Sets the state of the
 * total, and of every rate when the lines make the total WITHOUT the GST that is due. Called once by readBillSheet; the service
 * calls it again, on the same objects, when it knows the items' GST %: the messages and the states of the call before are taken
 * back first, so any number of calls give what the last one alone gives. gstDue false = a bill without GST.
 */
export function checkSheetTotal(p: Pick<BrSheetParsed, 'header' | 'lines' | 'checks'>, opts: { gstOf?: (line: BrSheetLine) => number | null; gstDue?: boolean } = {}): void {
  const rows = notRead.get(p.header.total);
  if (rows) for (let i = p.checks.length - 1; i >= 0; i--) if (rows.all.includes(p.checks[i]) || rows.proved.includes(p.checks[i])) p.checks.splice(i, 1);
  const agree = totalAgrees(p, opts) && p.header.total.state !== 'ERROR' && (p.header.total.state === 'OK' || p.header.total.note !== undefined);
  // a tax summary under the total, the totals of groups: nothing to say about them on a bill that adds up
  if (rows) p.checks.push(...(agree ? rows.proved : rows.all));
}
/** The writer's words when it knows no reason (BR_EXCEL_SAYS.lookThis). */
const LOOK_AT_THIS = 'Compare this with the bill.';
/**
 * A GSTIN with a wrong check digit: our own check says it, and names the supplier when he is known. The same beside it in a file
 * of "Save as Excel" is not said again; what is written there besides stays.
 */
function sayGstinOnce(checks: BrCheck[]): void {
  const at = checks.findIndex((c) => c.code === BRS.SAVED_DOUBT && c.cells[0] === 'gstin');
  if (at < 0 || !checks.some((c) => c.code === BR.GSTIN_CHECK)) return;
  const more = checks[at].message.replace(/The supplier GSTIN reads "[^"]*": its check digit is wrong\.?( Pick the supplier by hand\.)?/, '').trim();
  if (!more || more === LOOK_AT_THIS) checks.splice(at, 1);
  else checks[at].message = more;
}
/**
 * An empty bill no, date or total: one check. The reason saved beside it says why it could not be read, so it stands for ours.
 * One without a reason (the value was taken out since) goes, and one that says something else stays beside ours.
 */
function sayEmpty(header: BrSheetParsed['header'], ours: BrCheck, checks: BrCheck[]): void {
  const cell = header[ours.cells[0] as BrHeaderKey];
  const at = cell.raw ? -1 : checks.findIndex((c) => c.code === BRS.SAVED_DOUBT && c.cells[0] === ours.cells[0]);
  if (at >= 0 && /could not be read|type it from the bill/i.test(checks[at].message)) { checks[at].level = worse(checks[at].level, ours.level) as BrCheck['level']; return; }
  if (at >= 0 && checks[at].message === LOOK_AT_THIS) checks.splice(at, 1);
  checks.push(ours);
}

/** Does what checkSheetTotal says; true = the lines make the bill total. */
function totalAgrees(p: Pick<BrSheetParsed, 'header' | 'lines' | 'checks'>, opts: { gstOf?: (line: BrSheetLine) => number | null; gstDue?: boolean }): boolean {
  const { header, lines, checks } = p;
  for (let i = checks.length - 1; i >= 0; i--) {
    const c = checks[i];
    if (c.lineNo === null && (c.code === BR.LINES_TOTAL || c.code === BRS.RATE_MAY_HAVE_GST || (c.code === BR.CELL_UNREAD && c.cells[0] === 'total'))) checks.splice(i, 1);
  }
  takeBack(header.total);
  for (const l of lines) takeBack(l.cells.rate);
  const total = valueOf(header.total);
  if (total === null) {
    mark(header.total);
    sayEmpty(header, { code: BR.CELL_UNREAD, level: 'LOOK', lineNo: null, cells: ['total'], message: 'No bill total was found in the file. Type it from the bill: it is the check of the lines.' }, checks);
    return false;
  }
  if (!lines.length) return false;
  const goods = lines.filter((l) => !l.charge);
  let plain = D(0), without = D(0), withGst: Prisma.Decimal | null = D(0), due = false, unknown = false, noGst = false;
  const cess = lines.filter((l) => l.cess === null).length;
  for (const l of lines) {
    const q = valueOf(l.cells.qty), printed = valueOf(l.cells.amount), rate = valueOf(l.cells.rate), disc = valueOf(l.cells.disc) ?? 0, sch = valueOf(l.cells.sch) ?? 0;
    const net = (r: number) => D(q as number).times(r).times(D(100).minus(disc)).div(100).times(D(100).minus(sch)).div(100);
    const ex = q !== null && rate !== null ? net(rate) : printed !== null && l.rateWithGst === undefined ? D(printed) : null;
    const shown = printed !== null ? D(printed) : q !== null && l.rateWithGst !== undefined ? net(l.rateWithGst) : ex;
    if (ex === null || shown === null) { mark(header.total); return false; }                 // the line itself says what is wrong
    plain = plain.plus(shown); without = without.plus(ex);
    const only = l.charge ? valueOf(l.cells.gst) : opts.gstOf?.(l) ?? valueOf(l.cells.gst), gst = only === null || l.cess === null ? null : only + (l.cess ?? 0);
    if (only === null) noGst = true;
    if (gst === null) { unknown = true; withGst = null; } else { if (gst > 0) due = true; withGst = withGst?.plus(ex.times(D(100).plus(gst)).div(100)) ?? null; }
  }
  if (opts.gstDue === false) { due = false; unknown = noGst = false; withGst = without; }
  const roundOff = valueOf(header.roundOff), target = D(total).minus(roundOff ?? 0);
  // a total in whole rupees with no round-off row may be up to a rupee off; else a paisa for each line rounded on its own
  const tolerance = roundOff === null && D(total).isInteger() ? D('0.99') : D('0.011').plus(D('0.005').times(lines.length));
  const near = (v: Prisma.Decimal | null, to: Prisma.Decimal = target) => v !== null && v.minus(to).abs().lessThanOrEqualTo(tolerance);
  const tax = valueOf(header.tax), taxable = valueOf(header.taxable);
  const says = (level: BrCheck['level'], cells: string[], message: string) => { checks.push({ code: BR.LINES_TOTAL, level, lineNo: null, cells, message }); mark(header.total); };
  const inRates = goods.some((l) => l.rateWithGst !== undefined);
  if (taxable !== null && ![plain, without].some((v) => near(v, D(taxable)))) { says('ERROR', ['taxable', 'total'], `The lines add up to ${money(without)}, the bill says ${money(taxable)}: a line may be missing or misread.`); return false; }
  if (near(withGst) || (tax !== null && (near(without.plus(tax)) || (!inRates && near(plain.plus(tax)))))) return true;
  if (near(without) && !inRates) {
    if (!due) return true;                                                                    // no GST, or not known yet: the service asks again
    for (const l of goods) if (l.cells.rate) mark(l.cells.rate);
    checks.push({ code: BRS.RATE_MAY_HAVE_GST, level: 'LOOK', lineNo: null, cells: ['rate'], message: 'The lines alone make the bill total. The rates may already include GST.' });
    return true;
  }
  if (near(plain)) return true;                                                               // the amounts have the GST in them
  // the printed GST settles what the lines do not say, but for a cess that may stand beside it
  const printed = tax !== null && !lines.some((l) => l.cess !== undefined) ? without.plus(tax) : null;
  if (unknown && !printed && target.greaterThan(without) && target.lessThanOrEqualTo(without.times(cess ? 3 : '1.4'))) {
    says('LOOK', ['total'], `The lines add up to ${money(without)} without GST, the bill says ${money(total)}. ${[noGst || !cess ? 'The file does not give the GST % of every line' : '', cess ? `${noGst ? 'the' : 'The'} cess of ${cess} ${cess === 1 ? 'line' : 'lines'} is not given as a percent` : ''].filter((x) => x).join(', and ')}, so this could not be proved.`);
    return false;
  }
  const taxed = withGst ?? printed;
  says('ERROR', ['total'], `The lines add up to ${money(without)}${taxed && !taxed.equals(without) ? ` (${money(taxed)} with GST)` : ''}, the bill says ${money(total)}: a line may be missing or misread.`);
  return false;
}

// ── header ───────────────────────────────────────────────────────────────
type Label = 'supplier' | 'gstin' | 'billNo' | 'date' | 'buyer' | 'total' | 'totalWeak' | 'totalDue' | 'other' | 'taxable' | 'tax' | 'roundOff';
const SUPPLIER_LABEL = /^(supplier|vendor|seller)('?s)?(name)?$|^(nameofsupplier|suppliername|vendorname|sellername|soldby|billedby)$/;
const GSTIN_LABEL = /^(supplier|vendor|seller|our)?gst(in|n)?(uin)?(no|number)?$/;

const E_WAY_BILL = /\be[\s.-]*way([\s-]*bill)?\b|\bewb\b/gi;
/** Numbers and dates of other papers than the bill, and other numbers a head of a bill holds. */
const OTHER_PAPER = /\be[\s.-]*way|\bewb\b|\back(n|nowledge?ment)?\b|\birn\b|\border\b|\bp[\s.]*o\b|\bs[\s.]*o\b|\bd[\s.]*c\b|\bchall?ans?\b|\bl[\s.]*r\b|\bg[\s.]*r\b|\blorry\b|\btransport\w*|\bdeliver\w*|\bdispatch\w*|\bdespatch\w*|\bvehicle\b|\bphone\b|\bmob(ile)?\b|\bcell\b|\btel\b|\bfax\b|\bpan\b|\bcin\b|\bfssai\b|\ba\/?c\b|\baccount\b|\bdue\b|\bexp(iry)?\b|\bmfg\b/i;
const NUMBER_OR_DATE = /\b(no|nos|num|number|date|dt|dated)\b|#/i;
/** "Invoice", "Bill" in a label, not counting the e-way bill. */
const saysBill = (text: string): boolean => /\b(inv\w*|bill)\b/i.test(text.replace(E_WAY_BILL, ' '));
/** Does this label ask for the number or the date of another paper? "PO / Invoice No" asks for the bill's too. */
const otherPaper = (text: string): boolean => OTHER_PAPER.test(text) && !saysBill(text);
/** Sums that are not what the bill comes to: counts, weights, and money that is said beside it. */
const NOT_THE_TOTAL = /\b(page|group|weight|wt|qty|quantity|items?|pcs|pieces|box(es)?|cases|bags|mrp|disc(ount)?|savings?|saved|credit|previous|old|limit)\b/i;
/** The number or date of another bill, or of something else that names the bill: only when nothing better is there. */
const ANOTHER_BILL = /\b(previous|prev|original|orig|last|old|earlier|against|linked|ref(erence)?|due|payment)\b/i;
/** Numbers in the head of a bill that have no date of their own: a "Date" further on in the row is not theirs. */
const WITHOUT_DATE = /\b(phone|mob(ile)?|cell|tel|fax|pan|cin|fssai|account|vehicle)\b|\ba\/?c\b/i;
/** Without what stands in brackets to say how or how many: "Net Amount (After Discount)", "Total (Items: 3)". "Total (Qty)" keeps it. */
const bare = (t: string): string => t.replace(/[([]([^)\]]*)[)\]]/g, (all: string, inner: string) => (/\d|\b(after|before|less|incl\w*|excl\w*|with|without|net)\b/i.test(inner) ? ' ' : all)).replace(/\s+/g, ' ').trim() || t;
/** What is left to pay: the total only when nothing better is there. */
const LEFT_TO_PAY = /\b(balance|due|outstanding|paid|received)\b/i;

/** What the label in one cell asks for. The words are those of the PDF reading: the cell is given to it with a value behind. */
function labelOf(text: string): Label | null {
  const t = text.replace(/[\s:*.\-–]+$/, '');
  if (!t || t.length > 40 || !/[A-Za-z]/.test(t) || t.split(' ').length > 6) return null;
  const key = brKey(t);
  if (SUPPLIER_LABEL.test(key)) return 'supplier';
  if (GSTIN_LABEL.test(key)) return 'gstin';
  if (buyerHeadings([wordsRow([t])]).length) return 'buyer';
  if (otherPaper(t) && (NUMBER_OR_DATE.test(t) || /^(irn|ack)$/.test(key))) return 'other';
  if (findBillNo([wordsRow([`${t} A1`])], TEXT, 1).value === 'A1') return 'billNo';
  if (findBillDate([wordsRow([`${t} 01-01-2026`])], TEXT, 1).state === 'OK') return 'date';
  const b = bare(t), sums = readTotals([wordsRow([b, '1.00'])], false, 1);
  if (sums.taxable) return 'taxable';
  if (sums.taxParts.length || sums.taxTotal) return 'tax';
  if (sums.roundOff) return 'roundOff';
  if (sums.total && NOT_THE_TOTAL.test(b)) return 'other';
  if (sums.total && LEFT_TO_PAY.test(t)) return 'totalDue';
  if (sums.total) return ['total', 'net', 'payable'].includes(brKey(b)) || sums.totalDoubt ? 'totalWeak' : 'total';
  return null;
}

interface Spot { r: number; c: number }
interface HeaderRead {
  header: Record<BrHeaderKey, BrSheetCell>; gstins: BrGstin[]; supplierName: BrParsed['supplierName'];
  spots: BrSheetLayout['header']; taxKinds: BrParsed['taxKinds']; totalStrong: boolean;
}

/** The header values: each right of its label, else under it; a label and its value may also share a cell ("Bill No: 418"). */
function readHeader(grid: BrGrid, rows: number, ctx: ReadContext, opts: BrSheetOptions, taught: BrSheetLayout | null): HeaderRead {
  const header = Object.fromEntries((['billNo', 'billDate', 'total', 'taxable', 'tax', 'roundOff', 'irn', 'ackNo'] as BrHeaderKey[]).map((k) => [k, empty()])) as Record<BrHeaderKey, BrSheetCell>;
  const out: HeaderRead = { header, gstins: [], supplierName: null, spots: {}, taxKinds: { igst: false, cgstSgst: false }, totalStrong: false };
  const cellOf = (s: Spot): BrGridCell | null => grid.rows[s.r]?.[s.c] ?? null;
  const labels = new Map<string, Label | null>();
  const label = (cell: BrGridCell | null): Label | null => {
    if (cell?.k !== 'T') return null;
    let l = labels.get(cell.t);
    if (l === undefined) labels.set(cell.t, (l = labelOf(cell.t)));
    return l;
  };
  const wordless = (cell: BrGridCell) => cell.k === 'T' && !/[\p{L}\p{N}]/u.test(cell.t);      // ":" "-"
  const valueSpot = (s: Spot): Spot | null => {
    const row = grid.rows[s.r];
    for (let c = s.c + 1; c < row.length; c++) { const v = row[c]; if (!v || wordless(v)) continue; if (label(v)) break; return { r: s.r, c }; }
    if (ctx.template) return null;                                                          // there the value always stands beside its label
    const under = { r: s.r + 1, c: s.c }, v = cellOf(under);
    return v && under.r < rows && !wordless(v) && !label(v) ? under : null;
  };
  const say = (key: string): Say => (code, level, message) => { ctx.checks.push({ code, level, lineNo: null, cells: [key], message }); };
  const spots: (Spot & { cell: BrGridCell })[] = [];
  // the head of a bill is short: a sheet of another kind must not hold the server
  for (let r = 0; r < Math.min(rows, 200) && spots.length < 2000; r++) grid.rows[r].forEach((cell, c) => { if (cell) spots.push({ r, c, cell }); });
  const labelled = spots.map((s) => ({ ...s, label: label(s.cell) })).filter((s) => s.label);

  // a bill no and a date from a spot
  const billNoAt = (s: Spot): BrSheetCell | null => {
    const cell = cellOf(s);
    if (!cell || cell.k === 'E' || cell.k === 'F') return null;
    const at = cellAt(s.r, s.c), value = textValue(cell.t).replace(/^[:.#\s]+/, '').replace(/[,;:.\s]+$/, '');
    if (!/\d/.test(value)) return null;
    if (SHORTENED.test(value) && value.includes('+')) return read(null, cell.t, at, 'ERROR');
    return { ...read(value, cell.t, at, cell.k === 'D' ? 'LOOK' : 'OK'), ...(cell.k === 'N' && !cell.zeros ? { num: true as const } : {}) };
  };
  const dateAt = (s: Spot): BrSheetCell | null => { const cell = cellOf(s); if (!cell) return null; const said: [string, BrCheck['level'], string][] = []; const d = dateCell(cell, cellAt(s.r, s.c), ctx, (...a) => said.push(a)); if (d.value === null) return null; said.forEach((a) => say('billDate')(...a)); return d; };
  const totalAt = (s: Spot, key: 'total' | 'taxable' | 'tax' | 'roundOff'): BrSheetCell | null => { const cell = cellOf(s), v = figure(cell, 'amount').value; return cell && v !== null ? read(key === 'roundOff' ? v : Math.abs(v), cell.t, cellAt(s.r, s.c)) : null; };
  /** The taught place: by its label, else (when the general reading found nothing) by its cell. */
  const taughtSpot = (key: 'billNo' | 'billDate' | 'total', byCell: boolean): Spot | null => {
    const t = taught?.header[key];
    if (!t) return null;
    if (!byCell) { const l = t.label ? spots.find((s) => s.cell.k === 'T' && brKey(s.cell.t) === t.label) : undefined; return l ? valueSpot(l) : null; }
    const m = /^([A-Z]{1,2})(\d{1,4})$/.exec(t.cell);
    if (!m) return null;
    const c = [...m[1]].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1, r = Number(m[2]) - 1;
    return cellOf({ r, c }) && !label(cellOf({ r, c })) ? { r, c } : null;
  };
  const take = (key: 'billNo' | 'billDate' | 'total', got: BrSheetCell | null, labelText: string): boolean => {
    if (!got) return false;
    header[key] = got;
    out.spots[key] = { label: brKey(labelText), cell: got.at as string };
    return true;
  };
  const readAt = { billNo: billNoAt, billDate: dateAt, total: (s: Spot) => totalAt(s, 'total') };
  const byTaught = (key: 'billNo' | 'billDate' | 'total', byCell: boolean): boolean => { const s = taughtSpot(key, byCell); return !!s && take(key, readAt[key](s), taught?.header[key]?.label ?? ''); };

  /** The best of several finds: labels with "invoice" or "bill" first, then the first one. Another value under an equally good label = for a look. */
  interface Find { got: BrSheetCell; label: string; strong: boolean; /** under the label of another bill */ weak: boolean; words: string; r: number; said?: () => void }
  const best = (key: 'billNo' | 'billDate', word: string, finds: Find[]): Find | null => {
    const own = finds.some((f) => !f.weak) ? finds.filter((f) => !f.weak) : finds;
    const good = own.some((f) => f.strong) ? own.filter((f) => f.strong) : own;
    if (!good.length) return null;
    const [one] = good, plain = (v: BrCell['value']) => String(v).replace(/[^0-9A-Za-z]/g, '').toUpperCase();
    one.said?.();
    take(key, one.got, one.label);
    if (one.weak && !/\bref/i.test(one.words) && one.got.value !== null) {
      header[key].state = worse(header[key].state, 'LOOK');
      say(key)(BRS.OTHER_BILL, 'LOOK', `The only bill ${word} in the file stands beside "${one.words.trim()}" (${one.got.at}). Check that it is this bill's.`);
    }
    const two = good.find((f) => plain(f.got.value) !== plain(one.got.value));
    if (two && one.got.value !== null) {
      header[key].state = worse(header[key].state, 'LOOK');
      say(key)(BRS.TWO_FOUND, 'LOOK', `The file has two bill ${word}s: ${one.got.raw} (${one.got.at}) and ${two.got.raw} (${two.got.at}). Check which one is right.`);
    }
    return one;
  };
  const texts = spots.filter((s) => s.cell.k === 'T' && s.cell.t.length <= 200 && /\d/.test(s.cell.t));
  /** The words in front of a value in the same cell. */
  const before = (text: string, raw: string): string => { const i = text.indexOf(raw.split(' ')[0]); return i > 0 ? text.slice(0, i) : ''; };

  // bill no
  let noRow = -1;
  if (!byTaught('billNo', false)) {
    const finds: Find[] = [];
    for (const s of spots) {
      if (s.cell.k !== 'T' || finds.length >= 20) continue;
      if (texts.includes(s)) {
        const inside = findBillNo([wordsRow([s.cell.t])], TEXT, 1), front = inside.value !== null ? before(s.cell.t, String(inside.value)) : '';
        if (inside.value !== null && !otherPaper(front)) { finds.push({ got: { ...read(inside.value, s.cell.t, cellAt(s.r, s.c)) }, label: '', strong: saysBill(front), weak: ANOTHER_BILL.test(front), words: front, r: s.r }); continue; }
      }
      if (label(s.cell) !== 'billNo') continue;
      const v = valueSpot(s), got = v ? billNoAt(v) : null;
      if (got) finds.push({ got, label: s.cell.t, strong: saysBill(s.cell.t), weak: ANOTHER_BILL.test(s.cell.t), words: s.cell.t, r: s.r });
    }
    noRow = best('billNo', 'number', finds)?.r ?? -1;
    if (header.billNo.value === null && header.billNo.raw === '') byTaught('billNo', true);
  }
  // bill date: "Invoice Date" before a bare "Date", then the one nearest the bill no; a date without a label is for a look
  if (!byTaught('billDate', false)) {
    const finds: Find[] = [];
    /** A bare "Date" beside "PO No 55" is the date of the order. */
    const ofAnother = (s: Spot): boolean => { for (let c = s.c - 1; c >= 0; c--) { const cell = grid.rows[s.r][c]; if (cell?.k !== 'T' || !/[A-Za-z]/.test(cell.t)) continue; if (WITHOUT_DATE.test(cell.t) && otherPaper(cell.t)) continue; const l = label(cell); if (l === 'other' || otherPaper(cell.t) && NUMBER_OR_DATE.test(cell.t)) return true; if (l) return false; } return false; };
    /** The label in front of a bare date, when it is of another bill: "Original Invoice No B9, Dated …". '' = none. */
    const besideOther = (s: Spot): string => { for (let c = s.c - 1; c >= 0; c--) { const cell = grid.rows[s.r][c]; if (cell?.k === 'T' && (label(cell) === 'billNo' || (cell.t.length <= 60 && saysBill(cell.t)))) return ANOTHER_BILL.test(cell.t) ? cell.t : ''; } return ''; };
    for (const s of labelled) {
      if (s.label !== 'date' || finds.length >= 20 || (!saysBill(s.cell.t) && ofAnother(s))) continue;
      const v = valueSpot(s), cell = v ? cellOf(v) : null;
      if (!v || !cell) continue;
      const said: Parameters<Say>[] = [], got = dateCell(cell, cellAt(v.r, v.c), ctx, (...a) => said.push(a));
      const other = ANOTHER_BILL.test(s.cell.t) ? s.cell.t : saysBill(s.cell.t) ? '' : besideOther(s);
      if (got.value !== null) finds.push({ got, label: s.cell.t, strong: saysBill(s.cell.t), weak: other !== '', words: other, r: s.r, said: () => said.forEach((a) => say('billDate')(...a)) });
    }
    for (const s of texts) {
      if (finds.length >= 40) break;
      const inside = findBillDate([wordsRow([s.cell.t])], TEXT, 1);
      if (inside.state !== 'OK' || inside.value === null) continue;
      const front = before(s.cell.t, inside.raw.replace(/^[:.\s]+/, ''));
      if (otherPaper(front) || (!saysBill(front) && ofAnother(s))) continue;
      const d = textDate(inside.raw.replace(/^[:.\s]+/, '').replace(/[,;.\s]+$/, '')), doubt = !!d?.both && ctx.csv, at = cellAt(s.r, s.c);
      const other = ANOTHER_BILL.test(front) ? front : saysBill(front) ? '' : besideOther(s);
      finds.push({ got: read(inside.value, s.cell.t, at, doubt ? 'LOOK' : 'OK'), label: '', strong: saysBill(front), weak: other !== '', words: other, r: s.r,
        said: () => { if (doubt) say('billDate')(BR.DATE_DOUBT, 'LOOK', `${at}: ${inside.raw} is read day first, as ${dmy(String(inside.value))}. Excel may have written the month first. Check it.`); } });
    }
    best('billDate', 'date', finds.sort((a, b) => (noRow >= 0 ? Math.abs(a.r - noRow) - Math.abs(b.r - noRow) : 0) || a.r - b.r));
    if (header.billDate.value === null) byTaught('billDate', true);
    if (header.billDate.value === null && !ctx.template) {
      const spare = spots.find((s) => s.cell.k === 'D' && s.cell.iso?.length === 10);
      if (spare) { take('billDate', dateAt(spare), ''); header.billDate.state = 'LOOK'; }
    }
  }
  // the sums that stand above the table
  let weak: BrSheetCell | null = null, weakLabel = '', due: BrSheetCell | null = null, dueLabel = '';
  const byLabel = byTaught('total', false);
  if (byLabel) out.totalStrong = true;
  for (const s of labelled) {
    if (!['total', 'totalWeak', 'totalDue', 'taxable', 'tax', 'roundOff'].includes(s.label as string)) continue;
    const key = (s.label === 'totalWeak' || s.label === 'totalDue' ? 'total' : s.label) as 'total' | 'taxable' | 'tax' | 'roundOff';
    const v = valueSpot(s), got = v ? totalAt(v, key) : null;
    if (!got) continue;
    if (s.label === 'totalDue') { if (!due) { due = { ...got, state: 'LOOK' }; dueLabel = s.cell.t; } continue; }
    if (s.label === 'totalWeak') { if (!weak) { weak = got; weakLabel = s.cell.t; } continue; }
    if (key === 'total') { if (!out.totalStrong) { take('total', got, s.cell.t); out.totalStrong = true; } continue; }
    if (key === 'tax') { const sums = readTotals([wordsRow([s.cell.t, '1.00'])], false, 1); if (sums.igst) out.taxKinds.igst = true; if (sums.cgstSgst) out.taxKinds.cgstSgst = true; if (header.tax.value === null) header.tax = got; else if (sums.taxParts.length) header.tax = { ...header.tax, value: D(header.tax.value).plus(got.value as number).toNumber(), raw: `${header.tax.raw} + ${got.raw}` }; continue; }
    if (header[key].value === null) header[key] = got;
  }
  if (!out.totalStrong && !byTaught('total', true)) { if (weak) take('total', weak, weakLabel); else if (due) take('total', due, dueLabel); }

  // GSTINs: ours, or one beside or under a buyer's label, is the buyer's
  const buyer = (opts.buyerGstin ?? '').trim().toUpperCase();
  const buyers = labelled.filter((s) => s.label === 'buyer'), sellers = labelled.filter((s) => s.label === 'supplier');
  for (const s of spots) {
    if (s.cell.k !== 'T' || out.gstins.length >= 40) continue;
    for (const word of s.cell.t.toUpperCase().split(/[^0-9A-Z]+/)) {
      if (!BR_GSTIN_SHAPE.test(word)) continue;
      const above = (l: Spot) => (l.r === s.r && l.c <= s.c) || (l.r < s.r && Math.abs(l.c - s.c) <= 2);
      const last = [...buyers, ...sellers].filter(above).sort((a, b) => b.r - a.r || b.c - a.c)[0];
      const ours = (!!buyer && editDistance(word, buyer, 2) <= 2) || last?.label === 'buyer' || (s.cell.t.length > word.length && buyerHeadings([wordsRow([s.cell.t])]).length > 0);
      out.gstins.push({ value: word, raw: word, valid: isValidGstin(word), repaired: false, role: ours ? 'BUYER' : 'SUPPLIER', page: 1, box: null, conf: 100 });
    }
  }
  const suppliers = out.gstins.filter((g) => g.role === 'SUPPLIER');
  const keep = suppliers.find((g) => g.valid) ?? suppliers[0];
  for (const g of suppliers) if (g !== keep) g.role = 'BUYER';

  // the supplier's name: beside its label, else the first text above the buyer that is a name
  for (const s of sellers) {
    const v = valueSpot(s), cell = v ? cellOf(v) : null;
    if (cell?.k !== 'T' || BR_GSTIN_SHAPE.test(brKey(cell.t).toUpperCase())) continue;
    const name = textValue(cell.t).toUpperCase();
    out.supplierName = { name, rows: [name] };
    break;
  }
  if (!out.supplierName && !ctx.template) out.supplierName = findSupplierName(spots.filter((s) => s.cell.k === 'T').map((s, i) => wordsRow([s.cell.t], i)), false);
  for (const s of spots) if (s.cell.k === 'T' && s.cell.t.length >= 64) { const irn = findIrn([wordsRow([s.cell.t])], TEXT, 1); if (irn.value !== null) { header.irn = read(irn.value, s.cell.t, cellAt(s.r, s.c)); break; } }
  return out;
}

const firstLabel = (row: (BrGridCell | null)[]): string => row.find((c) => c && c.k === 'T' && /[A-Za-z]/.test(c.t))?.t ?? '';
const isBillTotal = (row: (BrGridCell | null)[]): boolean => ['total', 'totalWeak'].includes(labelOf(firstLabel(row)) ?? '');
/** The sums printed under the lines, where the top of the sheet has none. */
function readBelow(grid: BrGrid, below: number[], columns: Column[], head: HeaderRead): void {
  const spots = new Map<string, Spot>(), rows: BrRow[] = [];
  for (const r of below) {
    const row = grid.rows[r];
    const labelAt = row.findIndex((c) => c && c.k === 'T' && /[A-Za-z]/.test(c.t) && !parseNumber(c.t));
    if (labelAt < 0) continue;
    const amountCol = colOf(columns, 'amount');
    const at = amountCol > labelAt && figure(row[amountCol], 'amount').value !== null ? amountCol : lastFigure(row, labelAt, columns);
    if (at < 0) continue;
    const words = row.slice(0, at).filter((c): c is BrGridCell => !!c && c.k === 'T').map((c) => c.t);
    if (!words.length) continue;
    if (['total', 'totalWeak', 'totalDue'].includes(labelOf(words[0]) ?? '')) words[0] = bare(words[0]);
    // "Total Weight", "Balance Due": never the total when another row says it
    if (labelOf(words[0]) === 'other') continue;
    if (LEFT_TO_PAY.test(words[0]) && below.some((b) => b !== r && isBillTotal(grid.rows[b]))) continue;
    const line = wordsRow([...words, plainNumber(figure(row[at], 'amount').value as number)], r);
    rows.push(line);
    spots.set(String(r), { r, c: at });
  }
  const sums = readTotals(rows, false, 1);
  if (sums.igst) head.taxKinds.igst = true;
  if (sums.cgstSgst) head.taxKinds.cgstSgst = true;
  const cellFrom = (toks: { cy: number }[], value: number | null): BrSheetCell | null => {
    const s = toks.length ? spots.get(String(toks[toks.length - 1].cy)) : undefined;
    return s && value !== null ? read(value, grid.rows[s.r][s.c]!.t, cellAt(s.r, s.c)) : null;
  };
  const { header } = head;
  if (header.taxable.value === null && sums.taxable) header.taxable = cellFrom(sums.taxable.toks, sums.taxable.read.value) ?? header.taxable;
  if (header.roundOff.value === null && sums.roundOff) header.roundOff = cellFrom(sums.roundOff.toks, sums.roundOff.read.value) ?? header.roundOff;
  if (header.tax.value === null) {
    const parts = sums.taxParts.map((p) => ({ cell: cellFrom(p.r.toks, p.r.read.value), value: p.r.read.value })).filter((p) => p.cell && p.value !== null);
    if (parts.length) header.tax = { ...(parts[0].cell as BrSheetCell), value: parts.reduce((s, p) => s.plus(p.value as number), D(0)).toNumber(), raw: parts.map((p) => p.cell!.raw).join(' + ') };
    else if (sums.taxTotal) header.tax = cellFrom(sums.taxTotal.toks, sums.taxTotal.read.value) ?? header.tax;
  }
  if (head.totalStrong || !sums.total) return;
  const got = cellFrom(sums.total.toks, sums.total.read.value);
  if (!got) return;
  // a sum of the lines made by the sheet itself agrees with itself: it is shown, and proves nothing
  const s = spots.get(String(sums.total.toks[sums.total.toks.length - 1].cy)) as Spot;
  if (grid.rows[s.r][s.c]!.formula || sums.totalDoubt || LEFT_TO_PAY.test(firstLabel(grid.rows[s.r]))) got.state = 'LOOK';
  header.total = got;
  const label = grid.rows[s.r].find((c) => c && c.k === 'T' && /[A-Za-z]/.test(c.t));
  head.spots.total = { label: brKey(label?.t ?? ''), cell: got.at as string };
}

// ── a file that Read bill saved as Excel ─────────────────────────────────
/** The headings the writer (bill-read.excel.ts) gives its columns; the optional ones may be missing. */
const SAVED_COLUMNS: Record<string, BrSheetMeaning | null> = { slno: 'sl', itemname: 'name', hsn: 'hsn', qty: 'qty', free: 'free', unit: 'unit', rate: 'rate', disc: 'disc', gst: 'gst', amount: 'amount', mrp: 'mrp', supplieritemcode: 'code', barcode: 'barcode', batch: 'batch', expiry: 'expiry', pleasecheck: null };
/** Its heading row; null = the headings were changed, and it is read like any sheet. */
function headOfSaved(grid: BrGrid): Head | null {
  for (let r = 1; r < Math.min(grid.rows.length, 40); r++) {
    const columns = grid.rows[r].map((cell, c): Column => ({ c, heading: cell?.t ?? '', meaning: (cell && SAVED_COLUMNS[brKey(cell.t)]) ?? null, exact: true, c1: c }));
    const has = columns.map((c) => c.meaning).filter((m) => m);
    if (new Set(has).size === has.length && (['name', 'qty', 'rate', 'amount'] as BrSheetMeaning[]).every((m) => has.includes(m))) return { row: r, rows: 1, columns };
  }
  return null;
}
/** The label in A, the value in C, a doubt about it in D. What stands under the lines is added by scanSaved. */
function headerOfSaved(grid: BrGrid, head: Head, ctx: ReadContext, opts: BrSheetOptions): HeaderRead {
  const out = readHeader({ ...grid, rows: [] }, 0, ctx, opts, null), { header } = out;
  const hsn = colOf(head.columns, 'hsn'), valueAt = hsn > 0 ? hsn : 2;                        // the values stand over the HSN, also when a column was put in
  const doubts: [string, string][] = [];
  for (let r = 1; r < head.row; r++) {
    const key = brKey(grid.rows[r][0]?.t ?? ''), c = grid.rows[r].findIndex((v, i) => i > 0 && i <= valueAt && !!v), beside = grid.rows[r][valueAt + 1];
    const about = ({ suppliergstin: 'gstin', billno: 'billNo', billdate: 'billDate', billtotal: 'total' } as Record<string, string>)[key];
    if (about && beside && textValue(beside.t)) doubts.push([about, textValue(beside.t)]);
    const cell = c > 0 ? grid.rows[r][c]! : null;
    if (!cell) continue;
    const at = cellAt(r, c), text = textValue(cell.t), good = cell.k !== 'E' && cell.k !== 'F';
    if (key === 'supplier' && good) out.supplierName = { name: text.toUpperCase(), rows: [text.toUpperCase()] };
    else if (key === 'suppliergstin') {
      const word = text.toUpperCase().replace(/\s/g, '');
      if (BR_GSTIN_SHAPE.test(word)) out.gstins.push({ value: word, raw: word, valid: isValidGstin(word), repaired: false, role: word === (opts.buyerGstin ?? '').trim().toUpperCase() ? 'BUYER' : 'SUPPLIER', page: 1, box: null, conf: 100 });
    } else if (key === 'billno') header.billNo = good ? { ...read(text, cell.t, at, cell.k === 'D' ? 'LOOK' : 'OK'), ...(cell.k === 'N' && !cell.zeros ? { num: true as const } : {}) } : read(null, cell.t, at, 'ERROR');
    else if (key === 'billdate') header.billDate = dateCell(cell, at, ctx, (code, level, message) => { ctx.checks.push({ code, level, lineNo: null, cells: ['billDate'], message }); });
    else if (key === 'billtotal') { const v = figure(cell, 'amount').value; header.total = read(v, cell.t, at, v === null ? 'ERROR' : 'OK'); }
  }
  for (const [about, note] of doubts) {
    const cell = about === 'gstin' ? null : header[about as 'billNo' | 'billDate' | 'total'];
    if (cell) { cell.state = worse(cell.state, 'LOOK'); cell.note = note; }
    ctx.checks.push({ code: BRS.SAVED_DOUBT, level: 'LOOK', lineNo: null, cells: [about], message: note });
  }
  return out;
}
/** The rows under the lines, in the order the writer puts them (with the names a user may give them). */
const SAVED_SUMS: Record<string, number> = { taxablevalue: 0, taxable: 0, taxableamount: 0, subtotal: 0, totalgst: 1, gsttotal: 1, totaltax: 1, roundoff: 2, roundedoff: 2, rounding: 2, total: 3, billtotal: 4, difference: 5 };
/**
 * Its rows: the lines, then the charges (a name and an amount, nothing else), then the sums. Taxable value, Total GST and Round
 * off go to the header; Total, Bill total and Difference are worked out by the sheet and prove nothing, so they are not read.
 * Any of the sums may have been deleted, emptied or renamed.
 */
function scanSaved(grid: BrGrid, head: Head, top: HeaderRead): Scan {
  const out: Scan = { lines: [], below: [], totals: 0, noQty: 0, missed: [] };
  const nameAt = colOf(head.columns, 'name'), amountAt = colOf(head.columns, 'amount'), end = grid.rows.length;
  const known = head.columns.filter((c) => c.meaning), key = (r: number) => brKey(grid.rows[r][nameAt]?.t ?? '');
  const holds = (r: number) => known.some((c) => grid.rows[r][c.c]), alone = (r: number) => known.every((c) => c.c === nameAt || c.c === amountAt || !grid.rows[r][c.c]);
  const amountOf = (r: number) => figure(grid.rows[r][amountAt], 'amount').value, formula = (r: number) => grid.rows[r][amountAt]?.formula ?? '';
  const upTo: Prisma.Decimal[] = [];                                                        // the amounts above each row
  for (let r = 0, s = D(0); r < end; r++) { upTo.push(s); if (r > head.row) s = s.plus(amountOf(r) ?? 0); }
  const same = (a: Prisma.Decimal, b: number | null) => b !== null && a.minus(b).abs().lessThanOrEqualTo('0.02');
  // a sum under another name: a sum formula, or the sum of all above it behind the empty row
  const isSum = (r: number) => /^=\s*(SUM|SUBTOTAL)\(/i.test(formula(r)) || (r > head.row + 2 && !holds(r - 1) && same(upTo[r], amountOf(r)));
  // … and of these the first one, the "Taxable value": what it adds up are the lines
  const isFirst = (r: number) => same(upTo[r], amountOf(r)) || Number(/^=\s*(?:SUM|SUBTOTAL)\((?:\d+,)?\$?[A-Z]+\$?(\d+)/i.exec(formula(r))?.[1] ?? end + 1) <= head.row + 2;
  // From the bottom up, while they stand in the writer's order: a "Round off" above the "Taxable value" is a charge.
  let sums = end, rank = 6, others = false, gap = false;
  for (let r = end - 1; r > head.row && rank > 0; r--) {
    if (!holds(r)) { gap = true; continue; }
    const at = alone(r) ? SAVED_SUMS[key(r)] ?? (isSum(r) ? (isFirst(r) ? 0 : rank - 1) : undefined) : undefined;
    if (at !== undefined && at < rank && (sums < end || !others || at >= 3 || formula(r))) { sums = r; rank = at; gap = false; continue; }
    if (sums < end && (gap || !alone(r) || at !== undefined)) break;                        // the last charge or line
    others = true;                                                                          // typed under the sums, or among them
  }
  for (let r = head.row + 1; r < sums; r++) if (holds(r)) out.lines.push(alone(r) ? { r, charge: { label: grid.rows[r][nameAt]?.t ?? '', labelAt: nameAt, amountAt } } : { r });
  // which sum each row is: by its name, else by its place when just as many names are missing between two known ones
  const which = new Map<number, number>();
  for (let r = sums, before = -1, unnamed: number[] = []; sums < end && r <= end; r++) {
    if (r < end && (!holds(r) || !alone(r))) continue;
    const at = r === end ? 6 : SAVED_SUMS[key(r)];
    if (at === undefined) { unnamed.push(r); continue; }
    if (unnamed.length === at - before - 1) unnamed.forEach((x, i) => which.set(x, before + 1 + i));
    if (r === end) break;
    which.set(r, at);
    before = key(r) === 'subtotal' ? 1 : at; unnamed = [];                                  // no Total GST under a "Sub total"
  }
  if (rank === 0 && !which.has(sums)) which.set(sums, 0);
  const { header } = top, typed: number[] = [];
  for (let r = sums; r < end; r++) {
    if (!holds(r)) continue;
    const cell = grid.rows[r][amountAt], v = amountOf(r), at = which.get(r);
    const into = at === undefined || key(r) === 'subtotal' ? undefined : (['taxable', 'tax', 'roundOff'] as const)[at];
    if (into) { if (cell && !blank(cell) && !(cell.k === 'F' && at === 0)) header[into] = v === null ? read(null, cell.t, cellAt(r, amountAt), 'LOOK') : read(v, cell.t, cellAt(r, amountAt)); }
    else if (at === undefined) { if (!alone(r) || (v !== null && v !== 0 && !formula(r))) out.missed.push({ r, why: 'stands under the total and is not in the lines' }); }
    else if (v && !formula(r)) typed.push(r);
  }
  // a figure without a formula that is none of the sums may be a charge that is called "Total"
  const all = upTo[sums] ?? D(0), more = D(valueOf(header.roundOff) ?? 0), whole = all.plus(more).plus(valueOf(header.tax) ?? 0), billTotal = valueOf(header.total);
  const fair = [all, all.plus(more), whole, ...(billTotal === null ? [] : [D(billTotal), whole.minus(billTotal), all.plus(more).minus(billTotal)])];
  for (const r of typed) if (!fair.some((f) => same(f, amountOf(r)))) out.missed.push({ r, why: 'is called like a sum, but its amount is none' });
  return out;
}
/** A charge without its name or its amount. */
function checkSavedCharge(line: BrSheetLine, checks: BrCheck[]): void {
  for (const key of ['name', 'amount'] as const) {
    const cell = line.cells[key];
    if (!cell || cell.value !== null) continue;
    if (!checks.some((c) => c.lineNo === line.lineNo && c.cells.includes(key))) checks.push({ code: BR.CELL_UNREAD, level: 'ERROR', lineNo: line.lineNo, cells: [key], message: `${cell.at}: no ${key} on this charge. Type it from the bill.` });
    cell.state = 'ERROR';
  }
}

// ── the whole sheet ──────────────────────────────────────────────────────

/** The heading row of a template of ours of that version; null = its headings are not all ours, or a needed one is gone. */
function ownHead(grid: BrGrid, version: number): Head | null {
  let best: { row: number; hits: number } = { row: -1, hits: 0 };
  grid.rows.slice(0, 40).forEach((row, r) => { const hits = row.filter((c) => c?.k === 'T' && templateColumnOf(c.t, version)).length; if (hits > best.hits) best = { row: r, hits }; });
  if (best.hits < 3) return null;
  const titles = grid.rows[best.row].map((cell) => (cell ? templateColumnOf(cell.t, version) : null));
  if (grid.rows[best.row].some((cell, c) => cell && !titles[c])) return null;
  const columns = titles.map((known, c): Column => ({ c, heading: grid.rows[best.row][c]?.t ?? '', meaning: known?.meaning ?? null, exact: true, c1: c }));
  const has = columns.map((c) => c.meaning).filter((m) => m && m !== 'other');
  if (new Set(has).size !== has.length || !has.includes('qty') || !RATES.some((m) => has.includes(m)) || !IDS.some((m) => has.includes(m))) return null;
  return { row: best.row, rows: 1, columns };
}
/** Our template's heading row, or a refusal when the headings are no longer ours. */
const templateHead = (grid: BrGrid, version: number): Head => ownHead(grid, version) ?? purRefuse('The headings of this template were changed', PBS.TEMPLATE_CHANGED, 'file');
/**
 * Copied rows with the headings of our template: all of them are ours, and among them the scheme or both rates, which only a
 * template of version 2 has side by side. Any other copied heading row is read like a supplier's.
 */
function pastedHead(grid: BrGrid): Head | null {
  const head = ownHead(grid, BR_TEMPLATE_VERSION);
  return head && (colOf(head.columns, 'sch') >= 0 || RATES.every((m) => colOf(head.columns, m) >= 0)) ? head : null;
}

/** Which sheet to read; null = the user must pick. */
function pickSheet(file: BrSheetFile, offered: BrGrid[], opts: BrSheetOptions): BrGrid | null {
  const named = (name: string): BrGrid | undefined => offered.find((s) => s.name === name) ?? offered.find((s) => s.name.trim().toLowerCase() === name.trim().toLowerCase());
  const asked = opts.sheet?.trim() ? opts.sheet : null;
  if (file.type === 'CSV') return offered[0];                                            // one sheet; its name is the file's
  if (asked) return named(asked) ?? purRefuseWith(`The file has no sheet named "${asked}"`, PBS.NOT_FOUND, 'sheet', { sheet: asked });
  const ours = offered.find((s) => templateVersion(s.rows[0]?.[0]?.t) !== null) ?? offered.find((s) => savedBillVersion(s.rows[0]?.[0]?.t) !== null);
  return ours ?? (opts.layout?.sheet ? named(opts.layout.sheet) : undefined) ?? (offered.length === 1 ? offered[0] : null);
}

/** Letters of sheet.cells in one answer. */
const SHOWN_LETTERS = 1_000_000;

/** The sheets of a file (readSheetFile) → the bill, or a refusal with one of PBS (no data, no such sheet, too many lines, a changed template). */
export function readBillSheet(file: BrSheetFile, opts: BrSheetOptions = {}): BrSheetParsed {
  const data = file.sheets.filter((s) => !s.hidden && s.used > 0);
  const isOurs = data.some((s) => templateVersion(s.rows[0]?.[0]?.t) !== null);
  const offered = data.filter((s) => !(isOurs && s.name === BR_TEMPLATE_HOW_SHEET)).slice(0, BR_SHEET_LIMITS.sheets);
  if (!offered.length) purRefuse('No sheet in this file has any data', PBS.EMPTY, 'file');
  const grid = pickSheet(file, offered, opts);
  const checks: BrCheck[] = [];
  const result = (rest: Partial<BrSheetParsed> & { sheet?: BrSheetInfo } = {}): BrSheetParsed => ({
    source: 'XLSX', needSheet: false, template: false, savedBill: false, layoutUsed: 'GENERAL', gstins: [], taxKinds: { igst: false, cgstSgst: false }, lines: [], drawn: [], checks,
    header: Object.fromEntries((['billNo', 'billDate', 'total', 'taxable', 'tax', 'roundOff', 'irn', 'ackNo'] as BrHeaderKey[]).map((k) => [k, empty()])) as Record<BrHeaderKey, BrSheetCell>,
    einvoice: null, supplierName: null, detectedLayout: null, ...rest,
    sheet: rest.sheet ?? { name: null, names: offered.map((s) => ({ name: s.name, rows: s.used })), headRow: null, firstLine: null, lastLine: null, columns: [], cells: [], leftOut: { noQty: 0, totals: 0 }, notes: [] },
  });
  if (!grid) return result({ needSheet: true });

  // ── heading row and columns ──
  const version = templateVersion(grid.rows[0]?.[0]?.t);
  if (version !== null && version > BR_TEMPLATE_VERSION) purRefuse(`This template is version ${version}, made by a newer NexERP`, PBS.TEMPLATE_CHANGED, 'file');
  const ownRows = version === null && opts.pasted ? pastedHead(grid) : null;
  const template = version !== null || ownRows !== null;
  const savedBy = template ? null : savedBillVersion(grid.rows[0]?.[0]?.t);
  const savedHead = savedBy === BR_SAVED_BILL_VERSION ? headOfSaved(grid) : null, savedBill = savedHead !== null;
  let layoutUsed: BrSheetParsed['layoutUsed'] = template ? 'TEMPLATE' : 'GENERAL';
  let head: Head | null = version !== null ? templateHead(grid, version) : ownRows ?? savedHead;
  if (!template && !savedBill && opts.layout) {
    head = findTaughtHead(grid, opts.layout);
    if (head) layoutUsed = 'GIVEN';
    else checks.push({ code: BR.LAYOUT_MISMATCH, level: 'LOOK', lineNo: null, cells: [], message: "This file does not look like the supplier's saved layout, so it was read the general way." });
  }
  if (!head) { head = findHead(grid); if (head) settleColumns(grid, head); }

  // ── header ──
  const ctx: ReadContext = { csv: file.type === 'CSV', date1904: file.date1904, checks, template };
  const top = savedHead ? headerOfSaved(grid, savedHead, ctx, opts) : readHeader(grid, head ? head.row : Math.min(grid.rows.length, 60), ctx, opts, layoutUsed === 'GIVEN' ? opts.layout ?? null : null);

  // ── lines ──
  const cess = head ? cessCols(grid, head) : [], cessAt = new Map<number, CessFigures>();
  const scan: Scan = savedHead ? scanSaved(grid, savedHead, top) : head ? scanRows(grid, head, template, valueOf(top.header.total), cess) : { lines: [], below: [], totals: 0, noQty: 0, missed: [] };
  if (scan.lines.length > BR_MOST_LINES) purRefuse(`This sheet has ${scan.lines.length} lines; the limit is ${BR_MOST_LINES}`, PBS.TOO_MANY_LINES, 'file');
  const columns = head?.columns ?? [];
  const at = (m: BrColumnMeaning) => colOf(columns, m);
  const discPct = /%|(per|pct|percent|percentage)\W*$/i.test(columns.find((c) => c.meaning === 'disc')?.heading ?? '');
  const withGst = at('rateGst'), schAt = at('sch');
  const lines: BrSheetLine[] = [], work: BrWorkLine[] = [], noteAt = savedBill ? columns.find((c) => brKey(c.heading) === 'pleasecheck')?.c ?? -1 : -1;
  const formulas: BrSheetLine[] = [];
  for (const s of scan.lines) {
    const lineNo = lines.length + 1, row = grid.rows[s.r], rateAt = rateColumn(columns, row, template);
    const has = (k: BrLineKey) => at(k) >= 0 || (k === 'rate' && withGst >= 0);
    const cells = Object.fromEntries(BR_LINE_KEYS.map((k) => {
      if (s.charge && (k === 'name' || k === 'amount')) {
        const c = k === 'name' ? s.charge.labelAt : s.charge.amountAt;
        return [k, k === 'name' ? read(textValue(s.charge.label) || null, s.charge.label, cellAt(s.r, c)) : lineCell('amount', row[c], cellAt(s.r, c), lineNo, ctx)];
      }
      if (!has(k)) return [k, null];
      const c = k === 'rate' ? rateAt : at(k);
      return [k, s.charge ? empty('OK', cellAt(s.r, c)) : lineCell(k, k === 'gst' && head ? cellFor(head, row, 'gst') : row[c] ?? null, cellAt(s.r, c), lineNo, ctx)];
    })) as BrSheetCells;
    if (schAt >= 0) cells.sch = lineCell('sch', row[schAt] ?? null, cellAt(s.r, schAt), lineNo, ctx);
    const unit = !s.charge && at('qty') >= 0 ? figure(row[at('qty')], 'qty').unit : undefined;          // "25 NOS" in the Qty column
    if (unit && (!cells.unit || cells.unit.value === null)) cells.unit = read(unit, row[at('qty')]!.t, cellAt(s.r, at('qty')));
    const slText = at('sl') >= 0 ? (row[at('sl')]?.t ?? '').replace(/\.$/, '') : '';
    const line: BrSheetLine = { lineNo, page: 1, row: s.r + 1, slPrinted: !s.charge && /^\d{1,4}$/.test(slText) ? parseInt(slText, 10) : null, cells, ...(s.charge ? { charge: true } : {}) };
    const twoRates = template && withGst >= 0 && rateAt !== withGst;
    if (twoRates && !blank(row[rateAt]) && !blank(row[withGst])) line.otherRate = figure(row[withGst], 'rateGst').value;
    if (withGst >= 0 && !twoRates && !s.charge) { const v = valueOf(cells.rate); if (v !== null) line.rateWithGst = v; }
    if (!s.charge && at('amount') >= 0 && row[at('amount')]?.k === 'F') formulas.push(line);
    if (s.doubt && cells.name) {
      cells.name.state = worse(cells.name.state, 'LOOK');
      checks.push({ code: BR.LINE_MISSING, level: 'LOOK', lineNo, cells: ['name'], message: `Row ${s.r + 1} may be a total and not an item. Check it.` });
    }
    if (noteAt >= 0 && row[noteAt]) line.note = textValue(row[noteAt].t);
    lines.push(line);
    if (s.charge) { if (savedBill) checkSavedCharge(line, checks); continue; }
    if (cess.length) {
      const held = cessFigures(cess, row), pct = cessOf(held);
      if (pct !== undefined) { line.cess = pct; cessAt.set(lineNo, held); }
    }
    // the PDF reading's arithmetic, on the figures as the file prints them: an amount that is not there is not asked for
    work.push({ line: cells.amount && cells.amount.value === null && cells.amount.state === 'OK' ? { ...line, cells: { ...cells, amount: null } } : line,
      nums: {}, ocr: false, discPct: discPct || template || (at('disc') >= 0 && figure(row[at('disc')] ?? null, 'disc').pct) });
  }
  checkLines(work, lines, checks, cessAt);
  for (const l of lines) checkTwoRates(l, valueOf(l.cells.gst), true, checks);
  // an amount that is a formula without a saved result: quantity x rate stands for it (one note for all), else the line is for a look
  let notSaved = 0;
  for (const l of formulas) {
    const { qty, rate, amount } = l.cells;
    if (!amount || (valueOf(qty) !== null && (l.rateWithGst ?? valueOf(rate)) !== null)) { notSaved++; continue; }
    amount.state = worse(amount.state, 'LOOK');
    if ([qty, rate].some((c) => c?.state === 'ERROR')) continue;                             // the line already says what is missing
    checks.push({ code: BRS.FORMULA_NO_RESULT, level: 'LOOK', lineNo: l.lineNo, cells: ['amount'], message: `${amount.at}: the amount is a formula with no saved result, and the line has no quantity and rate to work it out. Open the file in Excel, save it once, and read it again.` });
  }
  if (head && !savedBill) readBelow(grid, scan.below, columns, top);
  if (lines.length) {
    // the GST rates of the lines, and the tax against them (taxable + tax = total only when the sheet prints both)
    const whole = !savedBill && top.header.taxable.value !== null && top.header.tax.value !== null;
    const forTotals: BrHeader = whole ? { ...top.header } : { ...top.header, total: empty(), taxable: empty(), tax: empty(), roundOff: empty() };
    const found: BrCheck[] = [];
    checkTotals(forTotals, { reads: {}, ocr: false, taxParts: 2 }, work, found);
    // the printed GST has that of the charges in it, and may have the cess
    const more = lines.some((l) => l.charge || l.cess !== undefined);
    checks.push(...found.filter((c) => c.code !== BR.LINES_TOTAL && !c.suggest && !(more && c.code === BR.TAX_SUM)));                    // checkSheetTotal holds the lines against the total
  }
  if (!head) checks.push({ code: BR.NO_TABLE, level: 'ERROR', lineNo: null, cells: [], message: 'No heading row was found. Press Teach layout and mark it.' });
  else if (!lines.length) checks.push({ code: BR.NO_TABLE, level: 'ERROR', lineNo: null, cells: [], message: 'No item lines were found under the headings. Check that the quantities are filled in.' });
  if (!scan.noQty) serialNumbers(lines, checks);                                         // rows left out on purpose leave gaps
  const missing = (list: Scan['missed']): BrCheck[] => {
    const out = list.slice(0, 20).map((m) => `Row ${m.r + 1} ${m.why}. It was not read.`);
    if (list.length > 20) out.push(`${list.length - 20} more rows with figures were not read, the last one is row ${list[list.length - 1].r + 1}.`);
    return out.map((message) => ({ code: BR.LINE_MISSING, level: 'LOOK', lineNo: null, cells: [], message }));
  };
  notRead.set(top.header.total, { all: missing(scan.missed), proved: missing(scan.missed.filter((m) => !m.aside)) });
  checkGstin(top.gstins, opts.buyerGstin ?? null, top.taxKinds, checks);
  sayGstinOnce(checks);
  checkBillNoAndDate(top.header, checks, opts.today ?? null);
  checkSheetTotal({ header: top.header, lines, checks });

  const notes: BrSheetNote[] = [];
  if (savedBy !== null && !savedBill) notes.push({ code: BRS.SAVED_BY_OTHER_VERSION, message: savedBy === BR_SAVED_BILL_VERSION ? 'This file was saved by Read bill, but its headings were changed. It was read like any other sheet.' : 'This file was saved by another version of NexERP. It was read like any other sheet.' });
  if (!template && !savedBill) for (const c of columns) {
    if (c.meaning || !namesKnown(c.heading) || !scan.lines.some((l) => !l.charge && figure(grid.rows[l.r][c.c], 'qty').value)) continue;
    notes.push({ code: BRS.COLUMN_NOT_READ, message: `Column ${columnLetters(c.c)} ("${c.heading.slice(0, 60)}") has figures, but it was not read. If the bill needs it, choose what it means with Teach layout.` });
  }
  if (grid.hiddenParts) notes.push({ code: BRS.ROWS_HIDDEN, message: 'This sheet has hidden rows or columns. They were read too.' });
  if (scan.noQty) notes.push({ code: BRS.ROWS_WITHOUT_QTY, message: `${scan.noQty} ${scan.noQty === 1 ? 'line' : 'lines'} without a quantity ${scan.noQty === 1 ? 'was' : 'were'} left out.` });
  if (notSaved) notes.push({ code: BRS.AMOUNTS_NOT_SAVED, message: `The amount of ${notSaved} ${notSaved === 1 ? 'line' : 'lines'} is a formula with no saved result. Quantity x rate was used to check the bill total.` });
  if (grid.cut) notes.push({ code: BRS.SHEET_CUT, message: `Only the first ${BR_SHEET_LIMITS.rows} rows and ${BR_SHEET_LIMITS.columns} columns of this sheet were looked at.` });
  let letters = 0, shortened = false;
  const cells = grid.rows.map((r) => r.map((c) => {
    if (!c) return '';
    if (letters >= SHOWN_LETTERS) { shortened = true; return ''; }
    const t = c.t.slice(0, 100);
    letters += t.length;
    return t;
  }));
  if (shortened) notes.push({ code: BRS.CELLS_NOT_SHOWN, message: 'This sheet holds too much text to show all of it here. It was read to its end.' });
  const shown = columns.filter((c) => c.heading || c.meaning);
  return result({
    template, savedBill, layoutUsed, lines, header: top.header, gstins: top.gstins, taxKinds: top.taxKinds, supplierName: top.supplierName,
    detectedLayout: head && layoutUsed === 'GENERAL' && !savedBill ? { kind: 'XLSX', sheet: grid.name, columns: columns.flatMap((c) => (c.meaning && c.meaning !== 'sch' ? [{ heading: brKey(c.heading), col: columnLetters(c.c), meaning: c.meaning }] : [])), header: top.spots } : null,
    sheet: { name: grid.name, names: offered.map((s) => ({ name: s.name, rows: s.used })), headRow: head ? head.row + 1 : null, firstLine: lines[0]?.row ?? null, lastLine: lines[lines.length - 1]?.row ?? null,
      columns: shown.map((c) => ({ col: columnLetters(c.c), heading: c.heading, meaning: c.meaning })), cells, leftOut: { noQty: scan.noQty, totals: scan.totals }, notes },
  });
}

/** The amount is off by just the cess in money (of the line, or of each piece): then the line is for a look, not wrong. */
function cessInTheWay(line: BrSheetLine, disc: number | null, gst: number | null, cess: CessFigures | undefined, found: BrCheck[]): void {
  const at = found.findIndex((c) => c.lineNo === line.lineNo && c.code === BR.LINE_AMOUNT);
  const { qty, rate, amount } = line.cells, q = valueOf(qty), r = line.rateWithGst ?? valueOf(rate), a = valueOf(amount);
  if (at < 0 || q === null || r === null || a === null || !cess?.money || cess.bad) return;
  const net = D(q).times(r).times(D(100).minus(disc ?? 0)).div(100), tax = line.rateWithGst === undefined ? D(100).plus(gst ?? 0).plus(cess.pct) : D(100);
  const more = [D(cess.money), D(cess.money).times(q)].find((m) => net.times(tax).div(100).plus(m).minus(a).abs().lessThanOrEqualTo('0.05'));
  if (!more) return;
  for (const c of [qty, rate, amount]) if (c?.state === 'ERROR') c.state = 'LOOK';
  found[at] = { ...found[at], level: 'LOOK', message: `Line ${line.lineNo}: ${plainNumber(q)} x ${money(r)} is ${money(net)}, the amount is ${money(a)}. It fits with the GST and a cess of ${money(more)}. Check it.` };
}

/** checkSerials, but a line without a number (or a charge) between two numbered ones may have a number of its own or not: 2, –, 3 is no gap. */
function serialNumbers(lines: BrSheetLine[], checks: BrCheck[]): void {
  const found: BrCheck[] = [];
  checkSerials(lines, found);
  for (const c of found) {
    const i = lines.findIndex((l) => l.lineNo === c.lineNo);
    let k = i - 1;
    while (k >= 0 && lines[k].slPrinted === null) k--;
    const step = k >= 0 ? (lines[i].slPrinted as number) - (lines[k].slPrinted as number) : 0;
    if (!(step >= 1 && step <= i - k)) checks.push(c);
  }
}

/** A line with "Rate with GST": its amount may be with or without the GST, so it is held against the rate as printed, else against the rate without GST. */
function rateLine(w: BrWorkLine, line: BrSheetLine, gst: number | null, cess: CessFigures | undefined, found: BrCheck[]): void {
  const rate = line.cells.rate as BrSheetCell, q = valueOf(line.cells.qty), a = valueOf(line.cells.amount);
  const tax = gst === null || line.cess === null ? null : gst + (line.cess ?? 0);
  const { pct } = settleDiscount(w);
  const asPrinted = q === null || a === null || tax === null || lineAdds(q, line.rateWithGst as number, a, pct, null);
  if (!asPrinted) rate.value = D(line.rateWithGst as number).div(D(100).plus(tax).div(100)).toDecimalPlaces(6).toNumber();
  checkLineArithmetic([{ ...w, line: { ...w.line, cells: { ...w.line.cells, gst: asPrinted ? null : { ...(w.line.cells.gst ?? empty()), value: tax } } } }], found);
  if (line.cess === null) cessInTheWay(line, pct, gst, cess, found);
  takeGstOut(line, gst, found);
}

/** Of a line with "Rate with GST": its cells before the reading's own arithmetic, and what that said. */
const firstReading = new WeakMap<BrSheetLine, { w: BrWorkLine; cess: CessFigures | undefined; cells: { c: BrSheetCell; value: BrSheetCell['value']; state: BrState }[]; said: BrCheck[] }>();
/**
 * The same line again, when more is known than the file says: the GST % of its item, or that the bill has no GST (`gstDue` false:
 * nothing is taken out, the whole rate is what the goods cost). What the reading said of its qty, rate and amount is taken back
 * and they are held against each other anew. A cell that is wrong for another reason stays red.
 */
export function readRateAgain(line: BrSheetLine, gst: number | null, gstDue: boolean, checks: BrCheck[]): void {
  const first = firstReading.get(line), rate = line.cells.rate;
  if (!first || !rate || line.rateWithGst === undefined) return;
  for (let i = checks.length - 1; i >= 0; i--) if (first.said.includes(checks[i])) checks.splice(i, 1);
  for (const { c, value, state } of first.cells) { takeBack(c); if (c.value === null && value === null) continue; c.value = value; c.state = state; }
  const said: BrCheck[] = [];
  // the name is not looked at again: it may have been found by its code since
  const w: BrWorkLine = { ...first.w, line: { ...first.w.line, cells: { ...first.w.line.cells, name: null } } };
  if (gstDue) rateLine(w, line, gst, first.cess, said);
  else {
    rate.value = line.rateWithGst;
    checkLineArithmetic([{ ...w, line: { ...w.line, cells: { ...w.line.cells, gst: null } } }], said);
    if (line.rateWithGst < 0) rate.state = worse(rate.state, 'LOOK');
  }
  const known = new Set(checks.filter((c) => c.lineNo === line.lineNo).flatMap((c) => c.cells));
  checks.push(...said.filter((c) => !(c.code === BR.CELL_UNREAD && c.cells.every((k) => known.has(k)))));
  for (const { c, state } of first.cells) if (state === 'ERROR') c.state = 'ERROR';
  for (const k of ['qty', 'rate', 'amount'] as BrLineKey[]) { const c = line.cells[k]; if (c && checks.some((x) => x.lineNo === line.lineNo && x.level === 'ERROR' && x.cells.includes(k))) c.state = 'ERROR'; }
  first.said = said;
}

/** qty x rate = amount on every line, and what is missing on it. */
function checkLines(work: BrWorkLine[], lines: BrSheetLine[], checks: BrCheck[], cess: Map<number, CessFigures>): void {
  const said = new Set(checks.filter((c) => c.lineNo !== null).flatMap((c) => c.cells.map((k) => `${c.lineNo}.${k}`)));
  const red = new Map<BrSheetCell, true>();
  for (const l of lines) for (const c of Object.values(l.cells)) if (c?.state === 'ERROR') red.set(c, true);
  const found: BrCheck[] = [];
  const byNo = new Map(lines.map((l) => [l.lineNo, l]));
  for (const w of work) {
    const line = byNo.get(w.line.lineNo) as BrSheetLine;
    const gst = valueOf(line.cells.gst), tax = gst === null || line.cess === null ? null : gst + (line.cess ?? 0);
    /** The arithmetic with the cess on top of the GST. */
    const withCess = (x: BrWorkLine): BrWorkLine => (line.cess && tax !== null && x.line.cells.gst ? { ...x, line: { ...x.line, cells: { ...x.line.cells, gst: { ...x.line.cells.gst, value: tax } } } } : x);
    if (line.rateWithGst !== undefined && line.cells.rate) {
      const cells = (['qty', 'rate', 'amount', 'disc'] as BrLineKey[]).flatMap((k) => { const c = line.cells[k]; return c ? [{ c, value: c.value, state: c.state }] : []; });
      const said: BrCheck[] = [];
      rateLine(w, line, gst, cess.get(line.lineNo), said);
      firstReading.set(line, { w, cess: cess.get(line.lineNo), cells, said });
      found.push(...said);
    } else {
      checkLineArithmetic([withCess(w)], found);
      if (line.cess === null) cessInTheWay(line, settleDiscount(w).pct, gst, cess.get(line.lineNo), found);
    }
  }
  // what a cell was already said to be is not said again as "could not be read", and a red cell stays red
  checks.push(...found.filter((c) => !(c.code === BR.CELL_UNREAD && c.cells.every((k) => said.has(`${c.lineNo}.${k}`)))));
  for (const cell of red.keys()) cell.state = 'ERROR';
  const now = new Set(checks.filter((c) => c.lineNo !== null).flatMap((c) => c.cells.map((k) => `${c.lineNo}.${k}`)));
  for (const w of work) {
    const l = byNo.get(w.line.lineNo) as BrSheetLine;
    const { name, code, barcode } = l.cells;
    // the item is known by any one of the three
    if (name && name.value === null && name.raw === '' && [code, barcode].some((c) => c && c.value !== null)) name.state = 'OK';
    for (const key of ['name', 'qty', 'rate'] as BrLineKey[]) {
      const c = l.cells[key];
      if (c && c.value === null && c.state === 'ERROR' && !now.has(`${l.lineNo}.${key}`))
        checks.push({ code: BR.CELL_UNREAD, level: 'ERROR', lineNo: l.lineNo, cells: [key], message: `${c.at}: no ${key === 'name' ? 'item' : key === 'qty' ? 'quantity' : 'rate'} on this line. Type it from the bill.` });
    }
  }
}

function checkBillNoAndDate(header: BrSheetParsed['header'], checks: BrCheck[], today: string | null): void {
  for (const [key, word] of [['billNo', 'bill number'], ['billDate', 'bill date']] as const) {
    if (header[key].value !== null) continue;
    header[key].state = 'ERROR';
    sayEmpty(header, { code: BR.CELL_UNREAD, level: 'ERROR', lineNo: null, cells: [key], message: `The ${word} could not be read. Type it from the bill.` }, checks);
  }
  if (!today || typeof header.billDate.value !== 'string') return;
  const days = (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${header.billDate.value}T00:00:00Z`)) / 86400000;
  if (days >= 0 && days <= 400) return;
  header.billDate.state = worse(header.billDate.state, 'LOOK');
  checks.push({ code: BR.DATE_DOUBT, level: 'LOOK', lineNo: null, cells: ['billDate'], message: days < 0 ? `The bill date ${header.billDate.value} is after today.` : `The bill date ${header.billDate.value} is more than 400 days old.` });
}
