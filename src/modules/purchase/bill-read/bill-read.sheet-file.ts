import { promisify } from 'node:util';
import { inflateRaw } from 'node:zlib';
import { zipEntries, type ZipEntry } from 'src/common/master-import/import-file.reader';
import { purRefuse } from '../common/purchase.errors';
import { stripControlChars } from './bill-read.text';
import { breather } from './bill-read.yield';

/**
 * Read bill from Excel (plan-purchase-excel-2026-12-28): the bytes of a .xlsx / .csv → sheets of plain cells.
 * No DB, no meaning of any cell here (that is bill-read.sheet.ts).
 *
 * The .xlsx is not given to exceljs: that expands every range and count it finds in the XML (a column up to 2,000,000,000 or a
 * name over a whole sheet ends the server from a file of a few KB). Here only the parts that hold cells are unpacked, each
 * within what is left of the size limit, and of them only rows, cells, texts, number formats and merged cells are read, tag by
 * tag from left to right. Nothing else in the file is looked at, and no number in it decides how much is made.
 */
export const PBS = {
  FILE_MISSING: 'PUR_BILL_SHEET_FILE_MISSING',
  FILE_TOO_BIG: 'PUR_BILL_SHEET_FILE_TOO_BIG',
  OLD_XLS: 'PUR_BILL_SHEET_OLD_XLS',
  PASSWORD: 'PUR_BILL_SHEET_PASSWORD',
  UNREADABLE: 'PUR_BILL_SHEET_UNREADABLE',
  EMPTY: 'PUR_BILL_SHEET_EMPTY',
  NOT_FOUND: 'PUR_BILL_SHEET_NOT_FOUND',
  TOO_MANY_LINES: 'PUR_BILL_SHEET_TOO_MANY_LINES',
  TEMPLATE_CHANGED: 'PUR_BILL_SHEET_TEMPLATE_CHANGED',
} as const;

/** Rows copied in Excel, sent as text. */
export const BR_PASTED_BYTES = 1024 * 1024;
export const BR_SHEET_LIMITS = {
  bytes: 5 * 1024 * 1024,
  /** Unpacked, all the parts we read together. A bill of 1,000 lines has about 1 MB, a full sheet of 5,000 rows x 60 columns about 12 MB. */
  unpacked: 20 * 1024 * 1024,
  /** Letters looked at, all parts and passes together: a fair file needs each part once, its texts and its end once more. */
  work: 60 * 1024 * 1024,
  /** For the whole file, the waiting for other requests in it. */
  ms: 15_000,
  /** Sheets in the list of the workbook, hidden ones too. */
  sheets: 20,
  rows: 5000,
  columns: 60,
  /** Cells of all sheets together (also empty, formatted ones), and as many different texts. */
  cells: 300_000,
  /** XML tags of all parts together: the work a file can ask for. A sheet needs about 6 for a cell. */
  tags: 4_000_000,
  /** Parts of the file that we read (sheets, texts, styles). */
  parts: 500,
  /** Letters kept of one cell. */
  text: 500,
} as const;

/** T text · N number · D date · E error (#N/A) · F formula without a saved result. An empty cell is null. */
export type BrGridKind = 'T' | 'N' | 'D' | 'E' | 'F';
export interface BrGridCell {
  k: BrGridKind;
  /** As shown to the user: a number in full, a date dd-mm-yyyy, a formula without a result as its formula. */
  t: string;
  /** N: the real value. For a cell with a % format 5 % is 0.05. D: the serial behind the date. */
  n?: number;
  /** N: the cell has a % format. */
  pct?: true;
  /** N: `t` has zeros in front, from a number format of zeros only (0000000000000). */
  zeros?: true;
  /** D: yyyy-mm-dd; yyyy-mm when the cell shows only the month and the year. */
  iso?: string;
  /** The formula, when the cell has one. */
  formula?: string;
}
export interface BrGridMerge { r0: number; c0: number; r1: number; c1: number }
/** One sheet. Rows and columns count from 0 here; `at` addresses and `row` numbers in the answer count from 1. */
export interface BrGrid {
  name: string;
  hidden: boolean;
  rows: (BrGridCell | null)[][];
  /** Rows that hold anything. */
  used: number;
  merges: BrGridMerge[];
  /** Rows or columns with data are hidden (they are read too). */
  hiddenParts: boolean;
  /** The sheet goes on past the rows or columns looked at. */
  cut: boolean;
}
export interface BrSheetFile { type: 'XLSX' | 'CSV'; date1904: boolean; sheets: BrGrid[] }

const tooBig = (why: string): never => purRefuse(why, PBS.FILE_TOO_BIG, 'file', 413);
const unreadable = (why: string): never => purRefuse(why, PBS.UNREADABLE, 'file');

/** 0 → A, 26 → AA. */
export function columnLetters(index: number): string {
  let out = '';
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) out = String.fromCharCode(65 + ((n - 1) % 26)) + out;
  return out;
}
/** (10, 5) → F11. */
export const cellAt = (r: number, c: number): string => `${columnLetters(c)}${r + 1}`;

/** One line of text: spaces of every kind are one space, no control characters, not longer than we keep. */
/** _x000D_: how an .xlsx writes a letter that XML cannot hold; _x005F_ is the _ of a text that only looks like one. */
const decoded = (s: string): string => (s.includes('_x') ? s.replace(/_x([0-9A-Fa-f]{4})_/g, (_all, hex: string) => String.fromCharCode(parseInt(hex, 16))) : s);
const cleanText = (s: string): string =>
  stripControlChars(s.slice(0, BR_SHEET_LIMITS.text * 4).replace(/[\u200b-\u200f\u2060\ufeff]/g, '').replace(/\s+/g, ' ')).trim().slice(0, BR_SHEET_LIMITS.text);
const textCell = (s: string, formula?: string): BrGridCell | null => { const t = cleanText(s); return t ? { k: 'T', t, ...(formula ? { formula } : {}) } : null; };

/** A number written out in full, without the noise of a binary fraction (412.49999999999994 → 412.5). */
export function plainNumber(n: number): string {
  const v = Math.abs(n) < 1e15 ? Number(n.toFixed(6)) : n;
  return Object.is(v, -0) ? '0' : String(v);
}

const pad = (n: number, w = 2): string => String(n).padStart(w, '0');
/** The day of an Excel serial (whole days; the time is dropped). null = no day a bill can have. */
export function serialToIso(serial: number, date1904: boolean): string | null {
  const day = Math.floor(serial + 1e-6) + (date1904 ? 1462 : 0);
  if (!(day >= 1 && day <= 2958465)) return null;
  const d = new Date(Date.UTC(1899, 11, 30) + day * 86400000);
  return `${pad(d.getUTCFullYear(), 4)}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
}

/** The first section of a number format without quotes, colours and escaped letters. */
const plainFormat = (fmt: string): string => fmt.slice(0, 300).replace(/"[^"]*"/g, '').replace(/\\./g, '').replace(/[_*]./g, '').replace(/\[[^\]]*\]/g, '').split(';')[0].toLowerCase();
type FormatKind = 'DATE' | 'MONTH' | 'TIME' | 'PERCENT' | null;
/** What a number format makes of a number. */
export function formatKind(fmt: string | undefined): FormatKind {
  if (!fmt || /^general$/i.test(fmt)) return null;
  const f = plainFormat(fmt);
  if (f.includes('%')) return 'PERCENT';
  if (/[0#?]/.test(f.replace(/\.0+/g, ''))) return null;
  if (/y/.test(f)) return /d/.test(f) ? 'DATE' : 'MONTH';
  if (/d/.test(f)) return 'DATE';
  return /[hs]/.test(f) ? 'TIME' : /m/.test(f) ? 'DATE' : null;
}
/** A number format, as far as it changes what a cell says. `zeros` = the digits a format like 000000 fills up to. */
interface Format { kind: FormatKind; zeros: number }
const PLAIN: Format = { kind: null, zeros: 0 };
function formatOf(fmt: string | undefined): Format {
  const kind = formatKind(fmt), f = fmt && !kind ? plainFormat(fmt).trim() : '';
  return { kind, zeros: /^0{2,20}$/.test(f) ? f.length : 0 };
}

function numberCell(n: number, format: Format, date1904: boolean, formula?: string): BrGridCell | null {
  if (!Number.isFinite(n)) return null;
  const f = formula ? { formula } : {};
  const { kind } = format;
  if (kind === 'DATE' || kind === 'MONTH') {
    const iso = serialToIso(n, date1904);
    if (iso) {
      const [y, m, d] = iso.split('-');
      return { k: 'D', t: kind === 'MONTH' ? `${m}-${y}` : `${d}-${m}-${y}`, n, iso: kind === 'MONTH' ? `${y}-${m}` : iso, ...f };
    }
  }
  if (kind === 'PERCENT') return { k: 'N', t: `${plainNumber(n * 100)}%`, n, pct: true, ...f };
  const t = plainNumber(n);
  if (format.zeros > t.length && /^\d+$/.test(t)) return { k: 'N', t: t.padStart(format.zeros, '0'), n, zeros: true, ...f };
  return { k: 'N', t, n, ...f };
}

// ── .xlsx ────────────────────────────────────────────────────────────────

/** An entry's name and whether it is encrypted, from its local header. */
function entryHead(buffer: Buffer, e: ZipEntry): { name: string; encrypted: boolean; from: number } {
  const at = e.localOffset;
  if (at + 30 > buffer.length || buffer.readUInt32LE(at) !== 0x04034b50) unreadable('The file is damaged');
  const nameLength = buffer.readUInt16LE(at + 26);
  return { name: buffer.toString('utf8', at + 30, at + 30 + nameLength).replace(/^\/+/, '').replace(/\\/g, '/'), encrypted: (buffer.readUInt16LE(at + 6) & 1) === 1, from: at + 30 + nameLength + buffer.readUInt16LE(at + 28) };
}

/** The parts of a workbook that hold its cells; everything else stays packed. Their names have no case. */
const PARTS = /^(xl\/workbook\.xml|xl\/_rels\/workbook\.xml\.rels|xl\/sharedStrings\.xml|xl\/styles\.xml|xl\/worksheets\/[^/]+\.xml)$/i;

const inflate = promisify(inflateRaw);
async function unpack(buffer: Buffer): Promise<Map<string, string>> {
  const entries = zipEntries(buffer);
  if (!entries) return unreadable('The file is damaged or is not an Excel workbook');
  const parts = new Map<string, string>();
  let left: number = BR_SHEET_LIMITS.unpacked, wanted = 0;
  for (const e of entries) {
    const head = entryHead(buffer, e);
    if (!PARTS.test(head.name)) continue;
    if (++wanted > BR_SHEET_LIMITS.parts) tooBig('The workbook has too many parts');
    if (head.encrypted) purRefuse('The file has a password', PBS.PASSWORD, 'file');
    const packed = buffer.subarray(head.from, head.from + e.compressedSize);
    if (packed.length < e.compressedSize || (e.method !== 0 && e.method !== 8)) unreadable('The file is damaged');
    if (e.declaredSize > left) tooBig('The workbook unpacks to more than 20 MB');
    let xml: Buffer = packed;
    if (e.method === 8) {
      // the declared size proves nothing: the unpacking itself stops at what is left
      try { xml = await inflate(packed, { maxOutputLength: Math.max(left, 1) }); } catch (error) {
        if ((error as { code?: string }).code === 'ERR_BUFFER_TOO_LARGE') tooBig('The workbook unpacks to more than 20 MB');
        unreadable('The file is damaged');
      }
    }
    left -= xml.length;
    if (left < 0) tooBig('The workbook unpacks to more than 20 MB');
    parts.set(head.name.toLowerCase(), xml[0] === 0xff && xml[1] === 0xfe ? xml.toString('utf16le') : xml.toString('utf8'));
  }
  return parts;
}

const unescapeXml = (s: string): string => (s.includes('&') ? s.replace(/&(?:lt|gt|quot|apos|amp|#(\d{1,7})|#x([0-9a-f]{1,6}));/gi, (all, dec?: string, hex?: string) => {
  const code = dec ? Number(dec) : hex ? parseInt(hex, 16) : 0;
  return code ? (code <= 0x10ffff ? String.fromCodePoint(code) : '') : ({ '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&amp;': '&' } as Record<string, string>)[all.toLowerCase()] ?? all;
}) : s);

/** Reads XML tag by tag, only forwards; never builds a tree. Prefixes (<x:row>) are left out of the names. */
class Tags {
  name = '';
  close = false;
  /** <v/>: open and closed in one. */
  empty = false;
  private attributes = '';
  constructor(private readonly xml: string, private readonly work: Reading, public at = 0) {}

  /** The next tag; false = the end. */
  next(): boolean {
    const from = this.at, more = this.step();
    looked(this.work, (more ? this.at : this.xml.length) - from);
    return more;
  }
  private step(): boolean {
    const { xml } = this;
    for (;;) {
      const lt = xml.indexOf('<', this.at);
      if (lt < 0) return false;
      if (++this.work.tags > BR_SHEET_LIMITS.tags) tooBig('The workbook is too large');
      const second = xml.charCodeAt(lt + 1);
      if (second === 33 || second === 63) {                                                  // <!-- -->, <![CDATA[ ]]>, <?xml ?>
        const end = xml.startsWith('<!--', lt) ? '-->' : xml.startsWith('<![CDATA[', lt) ? ']]>' : '>';
        const to = xml.indexOf(end, lt + 2);
        if (to < 0) return false;
        this.at = to + end.length;
        continue;
      }
      this.close = second === 47;
      let i = lt + (this.close ? 2 : 1), c = xml.charCodeAt(i), from = i;
      for (; c > 32 && c !== 62 && c !== 47; c = xml.charCodeAt(++i)) if (c === 58) from = i + 1;
      this.name = xml.slice(from, i);
      const rest = i;
      for (; c !== 62; c = xml.charCodeAt(++i)) {                                             // a > inside quotes belongs to the value
        if (c !== 34 && c !== 39) { if (c !== c) return false; continue; }
        i = xml.indexOf(c === 34 ? '"' : "'", i + 1);
        if (i < 0) return false;
      }
      this.empty = xml.charCodeAt(i - 1) === 47;
      this.attributes = rest === i ? '' : xml.slice(rest, Math.min(i, rest + 2000));
      this.at = i + 1;
      return true;
    }
  }
  /** Opened just now, with something in it. */
  opens(name: string): boolean { return this.name === name && !this.close && !this.empty; }
  attr(which: RegExp): string | undefined { const m = this.attributes ? which.exec(this.attributes) : null; return m ? unescapeXml(m[1] ?? m[2]) : undefined; }
  /** The text up to the next tag. */
  text(): string {
    const { xml } = this;
    let out = '';
    for (let at = this.at; out.length < TEXT_READ;) {
      const lt = xml.indexOf('<', at), end = lt < 0 ? xml.length : lt;
      out += unescapeXml(xml.slice(at, Math.min(end, at + TEXT_READ)));
      const letters = xml.startsWith('<![CDATA[', end);
      if (!letters && !xml.startsWith('<!--', end)) break;
      const to = xml.indexOf(letters ? ']]>' : '-->', end + 4);
      looked(this.work, (to < 0 ? xml.length : to) - at);
      if (to < 0) break;
      if (letters) out += xml.slice(end + 9, Math.min(to, end + 9 + TEXT_READ));
      at = to + 3;
    }
    return decoded(out);
  }
}
const TEXT_READ = BR_SHEET_LIMITS.text * 4;
const attribute = (name: string): RegExp => new RegExp(`\\s(?:\\w+:)?${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`);
const A = { r: attribute('r'), t: attribute('t'), s: attribute('s'), si: attribute('si'), hidden: attribute('hidden'), min: attribute('min'), max: attribute('max'), ref: attribute('ref'), name: attribute('name'), state: attribute('state'),
  id: attribute('id'), Id: attribute('Id'), Target: attribute('Target'), date1904: attribute('date1904'), numFmtId: attribute('numFmtId'), formatCode: attribute('formatCode') };
const yes = (v: string | undefined): boolean => v === '1' || v === 'true';

/** What the parts of one file share: the work done so far, and the pauses for other requests. */
interface Reading { tags: number; cells: number; letters: number; until: number; breathe: () => Promise<void> }
/** Counts what was looked at. Over the limit of work, or of time, the file is refused: whatever trick it holds, it ends. */
function looked(work: Reading, letters: number): void {
  work.letters += letters;
  if (work.letters > BR_SHEET_LIMITS.work) tooBig('The workbook is too much work to read');
  if (work.tags % 1024 === 0 || letters > 65536) inTime(work);
}
function inTime(work: Pick<Reading, 'until'>): void { if (performance.now() > work.until) tooBig('The workbook takes too long to read'); }
/** Every so many tags, let the waiting requests run. */
const PAUSE = 8192;

/** xl/sharedStrings.xml: the texts, as we keep them. */
async function readTexts(xml: string, work: Reading): Promise<string[]> {
  const out: string[] = [], tag = new Tags(xml, work);
  let text = '', phonetic = false;
  while (tag.next()) {
    if (work.tags % PAUSE === 0) await work.breathe();
    if (tag.name === 'si') { if (tag.close || tag.empty) out.push(cleanText(text)); text = ''; if (out.length > BR_SHEET_LIMITS.cells) tooBig('The workbook holds too many texts'); }
    else if (tag.name === 'rPh') phonetic = !tag.close && !tag.empty;
    else if (tag.opens('t') && !phonetic && text.length < TEXT_READ) text += tag.text();
  }
  return out;
}

/** The number formats Excel does not write into the file: dates, times and percents. */
const BUILT_IN: Record<string, string> = Object.fromEntries([...[9, 10].map((i) => [i, '0%']), ...[14, 15, 22, 27, 28, 29, 30, 31, 36, 50, 51, 52, 53, 54, 57, 58].map((i) => [i, 'd-m-yy']), [16, 'd-mmm'], [17, 'mmm-yy'],
  ...[18, 19, 20, 21, 32, 33, 34, 35, 45, 46, 47, 55, 56].map((i) => [i, 'h:mm:ss'])] as [number, string][]);
/** xl/styles.xml: the number format of each cell style. */
async function readFormats(xml: string, work: Reading): Promise<Format[]> {
  const codes = new Map<string, string>(), known = new Map<string, Format>(), out: Format[] = [], tag = new Tags(xml, work);
  let inCells = false;
  while (tag.next()) {
    if (work.tags % PAUSE === 0) await work.breathe();
    if (tag.name === 'cellXfs') { if (tag.close || tag.empty) break; inCells = true; }
    else if (tag.name === 'numFmt' && !tag.close) codes.set(tag.attr(A.numFmtId) ?? '', tag.attr(A.formatCode) ?? '');
    else if (inCells && tag.name === 'xf' && !tag.close) {
      const id = tag.attr(A.numFmtId) ?? '';
      let format = known.get(id);
      if (!format) known.set(id, (format = formatOf(codes.get(id) ?? BUILT_IN[id])));
      out.push(format);
    }
  }
  return out;
}

const refAt = (ref: string | undefined): { r: number; c: number } | null => {
  const m = ref ? /^\$?([A-Z]{1,3})\$?(\d{1,7})$/.exec(ref) : null;
  return m ? { r: Number(m[2]) - 1, c: columnIndex(m[1]) } : null;
};
function columnIndex(letters: string): number { let n = 0; for (let i = 0; i < letters.length; i++) n = n * 26 + letters.charCodeAt(i) - 64; return n - 1; }
/** A formula moved by so many rows and columns ("shared" formulas are written once). A long one is only shown, so it stays as it is. */
const movedFormula = (f: string, dr: number, dc: number): string => f.length > 100 ? f : f.replace(/"[^"]*"|'[^']*'|(?<![\w.])(\$?)([A-Z]{1,3})(\$?)(\d{1,7})(?![\w(])/g, (all: string, fixC?: string, col?: string, fixR?: string, row?: string) =>
  (col === undefined ? all : `${fixC}${fixC ? col : columnLetters(Math.max(0, columnIndex(col) + dc))}${fixR}${fixR ? row : Math.max(1, Number(row) + dr)}`));

/** What stands in one <c>. */
interface RawCell { type: string; format: Format; value: string | null; inline: string; formula?: string }
function gridCell(raw: RawCell, texts: string[], date1904: boolean): BrGridCell | null {
  const { type, value, formula } = raw, f = formula ? { formula } : {};
  if (formula && !value) return type === 'str' && value === '' ? null : { k: 'F', t: formula, formula };      // t="str" with an empty value: a saved result that is empty
  if (type === 'inlineStr') return textCell(raw.inline, formula);
  if (value === null || value === '') return null;
  if (type === 's') { const t = texts[Number(value)] ?? unreadable('The file is damaged: a text is missing'); return t ? { k: 'T', t, ...f } : null; }
  if (type === 'str') return textCell(value, formula);
  if (type === 'b') return textCell(value.trim() === '1' || value.trim() === 'true' ? 'TRUE' : 'FALSE', formula);
  if (type === 'e') return { k: 'E', t: cleanText(value) || '#ERROR', ...f };
  if (type === 'd') {
    const m = /^\s*(\d{4})-(\d{2})-(\d{2})/.exec(value), serial = m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 + 25569 : NaN;
    return numberCell(date1904 ? serial - 1462 : serial, { kind: 'DATE', zeros: 0 }, date1904, formula) ?? textCell(value, formula);
  }
  return numberCell(value.trim() === '' ? NaN : Number(value), raw.format, date1904, formula);
}

interface Book { texts: string[]; formats: Format[]; date1904: boolean }
/** One sheet part: the rows and columns we look at, whether more stand behind them, and the merged ranges. */
async function readSheet(xml: string, book: Book, work: Reading): Promise<Pick<BrGrid, 'rows' | 'hiddenParts' | 'cut' | 'merges'>> {
  const rows: (BrGridCell | null)[][] = [], hidden = new Set<number>(), shared = new Map<string, { r: number; c: number; formula: string }>();
  const tag = new Tags(xml, work);
  let hiddenParts = false, cut = false, inData = false, ended = false, r = -1, c = -1, rowHidden = false, phonetic = false, raw: RawCell | null = null;
  const put = () => {
    if (!raw) return;
    const holds = raw.value !== null || raw.inline !== '';
    if (r >= BR_SHEET_LIMITS.rows || c >= BR_SHEET_LIMITS.columns) { if (holds) cut = true; raw = null; return; }
    const got = gridCell(raw, book.texts, book.date1904);
    raw = null;
    if (!got) return;
    while (rows.length <= r) rows.push([]);
    const row = rows[r];
    while (row.length < c) row.push(null);
    row[c] = got;
    if (rowHidden || hidden.has(c)) hiddenParts = true;
  };
  while (!ended && !(cut && r >= BR_SHEET_LIMITS.rows) && tag.next()) {
    if (work.tags % PAUSE === 0) await work.breathe();
    const { name } = tag;
    if (name === 'sheetData') { if (tag.close || tag.empty) ended = true; else inData = true; continue; }
    if (!inData) {
      if (name === 'col' && !tag.close && yes(tag.attr(A.hidden))) {
        const to = Math.min(Number(tag.attr(A.max)) || 0, BR_SHEET_LIMITS.columns);
        for (let i = Math.max(1, Number(tag.attr(A.min)) || 1); i <= to; i++) hidden.add(i - 1);
      }
      continue;
    }
    if (name === 'row') {
      if (tag.close) continue;
      const told = tag.attr(A.r);
      r = told && /^\d{1,10}$/.test(told) && Number(told) > 0 ? Number(told) - 1 : r + 1;
      c = -1; rowHidden = yes(tag.attr(A.hidden));
    } else if (name === 'c') {
      if (tag.close) { put(); continue; }
      put(); phonetic = false;                                                               // the one before was never closed
      if (++work.cells > BR_SHEET_LIMITS.cells) tooBig(`The workbook has more than ${BR_SHEET_LIMITS.cells} cells`);
      if (r < 0) r = 0;
      const at = refAt(tag.attr(A.r));
      if (at) { r = at.r; c = at.c; } else c++;
      if (!tag.empty) raw = { type: tag.attr(A.t) ?? 'n', format: book.formats[Number(tag.attr(A.s) ?? 0)] ?? PLAIN, value: null, inline: '' };
    } else if (name === 'rPh') phonetic = !tag.close && !tag.empty;
    else if (raw && !tag.close) {
      if (name === 'v') raw.value = tag.empty ? '' : tag.text();
      else if (name === 't') { if (!tag.empty && !phonetic && raw.inline.length < TEXT_READ) raw.inline += tag.text(); }
      else if (name === 'f') {
        const si = tag.attr(A.t) === 'shared' ? tag.attr(A.si) : undefined;
        const own = tag.empty ? '' : cleanText(tag.text()), first = si === undefined ? undefined : shared.get(si);
        if (si !== undefined && own && !first) shared.set(si, { r, c, formula: own });
        raw.formula = `=${own || (first ? movedFormula(first.formula, r - first.r, c - first.c) : '')}`;
      }
    }
  }
  if (inData && !ended && !cut) unreadable('The file is damaged');
  return { rows, hiddenParts, cut, merges: readMerges(xml, tag.at, work) };
}
const MERGES = 'mergeCells';
/** Is the word at `at` the name of an opening tag, <mergeCells …> or <x:mergeCells …>? */
function opensAt(xml: string, at: number): boolean {
  if (!/[\s>]/.test(xml.charAt(at + MERGES.length))) return false;
  if (xml[at - 1] === '<') return true;
  if (xml[at - 1] !== ':') return false;
  let i = at - 2;
  while (i > at - 45 && /[\w.-]/.test(xml.charAt(i))) i--;
  return xml[i] === '<' && i < at - 2;
}
/** The merged ranges that begin where we look, 5,000 at most; they stand after the cells. */
function readMerges(xml: string, from: number, work: Reading): BrGridMerge[] {
  const out: BrGridMerge[] = [];
  let at = xml.indexOf(MERGES, from);
  while (at >= 0 && !opensAt(xml, at)) at = xml.indexOf(MERGES, at + MERGES.length);
  looked(work, (at < 0 ? xml.length : at) - from);
  if (at < 0) return out;
  const tag = new Tags(xml, work, at + MERGES.length + 1);
  for (let n = 0; n < 20_000 && out.length < 5000 && tag.next() && tag.name === 'mergeCell'; n++) {
    if (tag.close) continue;
    const [a, b] = (tag.attr(A.ref) ?? '').split(':', 2).map((v) => refAt(v));
    if (a && b && a.r < BR_SHEET_LIMITS.rows && a.c < BR_SHEET_LIMITS.columns && b.r >= a.r && b.c >= a.c) out.push({ r0: a.r, c0: a.c, r1: b.r, c1: b.c });
  }
  return out;
}

const trimRow = (row: (BrGridCell | null)[]): (BrGridCell | null)[] => { let n = row.length; while (n > 0 && !row[n - 1]) n--; return row.slice(0, n); };
/** Rows to a grid: no empty cells at a row's end, no empty rows at the end. */
function gridOf(name: string, rows: (BrGridCell | null)[][], rest: Partial<BrGrid> = {}): BrGrid {
  const trimmed = rows.map(trimRow);
  while (trimmed.length && !trimmed[trimmed.length - 1].length) trimmed.pop();
  return { name, hidden: false, rows: trimmed, used: trimmed.filter((r) => r.length).length, merges: [], hiddenParts: false, cut: false, ...rest };
}

async function readXlsx(buffer: Buffer): Promise<BrSheetFile> {
  const until = performance.now() + BR_SHEET_LIMITS.ms, parts = await unpack(buffer);
  const work: Reading = { tags: 0, cells: 0, letters: 0, until, breathe: breather(10) };
  const main = parts.get('xl/workbook.xml') ?? unreadable('The file is not an Excel workbook');
  // which sheets there are, and which part holds each
  const listed: { name: string; hidden: boolean; id: string }[] = [], target = new Map<string, string>();
  let date1904 = false;
  for (const tag = new Tags(main, work); tag.next();) {
    if (tag.close) { if (tag.name === 'sheets') break; continue; }
    if (tag.name === 'workbookPr') date1904 = yes(tag.attr(A.date1904));
    else if (tag.name === 'sheet') { const state = tag.attr(A.state); listed.push({ name: decoded(tag.attr(A.name) ?? ''), hidden: state !== undefined && state !== 'visible', id: tag.attr(A.id) ?? '' }); }
    if (listed.length > BR_SHEET_LIMITS.sheets) tooBig(`The workbook has more than ${BR_SHEET_LIMITS.sheets} sheets`);
  }
  for (const tag = new Tags(parts.get('xl/_rels/workbook.xml.rels') ?? '', work); tag.next();) if (tag.name === 'Relationship' && !tag.close) target.set(tag.attr(A.Id) ?? '', `xl/${(tag.attr(A.Target) ?? '').toLowerCase().replace(/^\/?xl\//, '').replace(/^\.\//, '')}`);
  const book: Book = { texts: await readTexts(parts.get('xl/sharedstrings.xml') ?? '', work), formats: await readFormats(parts.get('xl/styles.xml') ?? '', work), date1904 };
  const sheets: BrGrid[] = [], read = new Set<string>();
  for (const { name, hidden, id } of listed) {
    const at = target.get(id);
    if (at?.startsWith('xl/chartsheets/') || at?.startsWith('xl/dialogsheets/') || at?.startsWith('xl/macrosheets/')) continue;       // no cells of a bill
    inTime(work);
    if (at && read.has(at)) unreadable('The file is damaged: two sheets are the same part');
    read.add(at ?? '');
    const { rows, ...rest } = await readSheet(parts.get(at ?? '') ?? unreadable('The file is damaged: a sheet is missing'), book, work);
    sheets.push(gridOf(name, rows, { hidden, ...rest }));
  }
  if (!sheets.length) unreadable('The workbook has no sheet');
  return { type: 'XLSX', date1904, sheets };
}

// ── .csv ─────────────────────────────────────────────────────────────────

function decodeText(buffer: Buffer): string {
  if (buffer[0] === 0xff && buffer[1] === 0xfe) return new TextDecoder('utf-16le').decode(buffer);
  if (buffer[0] === 0xfe && buffer[1] === 0xff) return new TextDecoder('utf-16be').decode(buffer);
  try { return new TextDecoder('utf-8', { fatal: true }).decode(buffer); } catch { return new TextDecoder('windows-1252').decode(buffer); }
}

/**
 * Text → records. A quote opens a quoted value only at its start (Pipe 2" black is a name); a quote that never closes is a
 * letter. The master imports' parseCsv knows only the comma and lets such a quote swallow the rest of the file.
 */
export function splitCsv(text: string, separator: string, maxRows: number): { rows: string[][]; cut: boolean } {
  const rows: string[][] = [];
  let row: string[] = [], i = 0, unclosed = 0;
  const endRow = () => { rows.push(row); row = []; };
  while (i <= text.length) {
    if (rows.length >= maxRows) return { rows, cut: /[^\s,;|]/.test(text.slice(i)) };
    let value = '', j = i;
    if (text[i] === '"' && unclosed < 3) {
      const parts: string[] = [];
      let from = i + 1, close = text.indexOf('"', from);
      while (close >= 0 && text[close + 1] === '"') { parts.push(text.slice(from, close + 1)); from = close + 2; close = text.indexOf('"', from); }
      if (close >= 0) { parts.push(text.slice(from, close)); value = parts.join(''); j = close + 1; } else unclosed++;
    }
    let end = j;
    while (end < text.length && text[end] !== separator && text[end] !== '\n' && text[end] !== '\r') end++;
    if (row.length < 1000) row.push(value + text.slice(j, end));                              // nobody has more columns; a line of commas costs nothing
    if (end >= text.length) { if (row.length > 1 || row[0] !== '') endRow(); break; }
    if (text[end] === separator) { i = end + 1; continue; }
    endRow();
    i = end + (text[end] === '\r' && text[end + 1] === '\n' ? 2 : 1);
  }
  return { rows, cut: false };
}

/** Comma, semicolon, tab or bar: the one that gives the same number of columns (2 or more) on most rows, then the most columns. */
export function csvSeparator(text: string): string {
  let best = { separator: ',', rows: 0, columns: 0 };
  for (const separator of [',', ';', '\t', '|']) {
    const counts = new Map<number, number>();
    for (const r of splitCsv(text.slice(0, 65536), separator, 200).rows) if (r.length > 1) counts.set(r.length, (counts.get(r.length) ?? 0) + 1);
    for (const [columns, rows] of counts) if (rows > best.rows || (rows === best.rows && columns > best.columns)) best = { separator, rows, columns };
  }
  return best.separator;
}

/** ="001": how a .csv keeps the zeros in front of a code from Excel. */
const unwrapped = (v: string): string => { const m = /^\s*="((?:[^"]|"")*)"\s*$/.exec(v); return m ? m[1].replace(/""/g, '"') : v; };

/** Bytes that are no text, or the text of another kind of file. */
// eslint-disable-next-line no-control-regex
const notPlain = (text: string): boolean => /[\u0000-\u0008\u000e-\u001f]/.test(text) || /^\s*(<|%PDF|\{\\rtf)/.test(text);

function readCsv(buffer: Buffer, fileName: string): BrSheetFile {
  let text = decodeText(buffer).replace(/^\ufeff/, '');
  if (notPlain(text)) unreadable('The file is neither Excel nor CSV');
  const told = /^sep=(.)\r?\n/i.exec(text);
  if (told) text = text.slice(told[0].length);
  const { rows, cut } = splitCsv(text, told ? told[1] : csvSeparator(text), BR_SHEET_LIMITS.rows);
  const wide = rows.some((r) => r.slice(BR_SHEET_LIMITS.columns).some((v) => v.trim() !== ''));
  const name = cleanText(fileName.replace(/^.*[\\/]/, '').replace(/\.[^.]*$/, '')).slice(0, 255) || 'CSV';
  return { type: 'CSV', date1904: false, sheets: [gridOf(name, rows.map((r) => r.slice(0, BR_SHEET_LIMITS.columns).map((v) => textCell(unwrapped(v)))), { cut: cut || wide })] };
}

// ── either ───────────────────────────────────────────────────────────────

const startsWith = (b: Buffer, ...bytes: number[]): boolean => bytes.every((v, i) => b[i] === v);

/** Whether a file kept with a bill is what it is said to be, by its bytes (attachments); its cells are not read. */
export function isSheetFile(buffer: Buffer, type: BrSheetFile['type']): boolean {
  const zip = startsWith(buffer, 0x50, 0x4b, 0x03, 0x04);
  if (type === 'CSV') return !zip && buffer.length > 0 && !notPlain(decodeText(buffer).replace(/^\ufeff/, ''));
  if (!zip) return false;
  try { return (zipEntries(buffer) ?? []).some((e) => entryHead(buffer, e).name.toLowerCase() === 'xl/workbook.xml'); } catch { return false; }
}

/** The uploaded file → its sheets, or a refusal with one of PBS. The kind of file is told by its bytes, never by its name. */
export async function readSheetFile(buffer: Buffer | null | undefined, fileName = ''): Promise<BrSheetFile> {
  if (!buffer?.length) return purRefuse('No file came', PBS.FILE_MISSING, 'file', 400);
  if (buffer.length > BR_SHEET_LIMITS.bytes) tooBig('The file is larger than 5 MB');
  if (startsWith(buffer, 0x50, 0x4b, 0x03, 0x04)) return readXlsx(buffer);
  if (startsWith(buffer, 0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) {
    // an .xlsx with a password and an old .xls begin alike; the names of the streams inside tell them apart
    const holds = (stream: string) => buffer.includes(Buffer.from(stream, 'utf16le'));
    if (holds('EncryptedPackage') || holds('EncryptionInfo')) purRefuse('The file has a password', PBS.PASSWORD, 'file');
    if (holds('Workbook') || holds('Book')) purRefuse('The file is an old .xls', PBS.OLD_XLS, 'file');
    unreadable('The file is not an Excel workbook');
  }
  if (buffer[0] === 0x09 && [0x00, 0x02, 0x04, 0x08].includes(buffer[1]) && buffer[3] === 0x00) purRefuse('The file is an old .xls', PBS.OLD_XLS, 'file');
  return readCsv(buffer, fileName);
}
