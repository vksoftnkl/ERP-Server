import { createHash } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import * as ExcelJS from 'exceljs';
import { parseCsv } from '../../modules/stocks/stock-voucher/csv.helper';
import { throwBadRequest, throwUnprocessable } from '../utils/module-shared.utils';
import type { ImportFileType, ImportSheet, ImportSheetRow, ImportUpload, RawCell } from './import-types';

/**
 * Customer Import plan rev 3 §4.0 / §5.1 / §9 R3 — reads an uploaded .xlsx or .csv into one
 * sheet of rows. Refuses, with the master's codes (`<prefix>_FILE_*`), a missing file, one over
 * the size cap, a type that is neither, a workbook that will not open or unzips to more than
 * 50 MB, a CSV that is not UTF-8, a sheet that is not there and more data rows than allowed.
 * The file type is judged from the bytes, not only the name.
 */

export const IMPORT_MAX_BYTES = 5 * 1024 * 1024;
/** Multer's hard cut, so a huge body stops early; the 5 MB refusal is the service's. */
export const IMPORT_MULTER_MAX_BYTES = 6 * 1024 * 1024;
export const IMPORT_MAX_UNZIPPED_BYTES = 50 * 1024 * 1024;
export const IMPORT_MAX_ROWS = 2000;

export interface ImportReadOptions {
  /** The master's code prefix, e.g. CUSTOMER_IMPORT. */
  codePrefix: string;
  /**
   * The sheet asked for; blank = the one named like the master, else the first whose row 1
   * has the master's name column (`isDataSheet`), else the first.
   */
  sheet?: string | null;
  /** The master's own sheet name ("Customers"). */
  defaultSheet: string;
  maxRows?: number;
  /**
   * True when a sheet's row 1 holds the master's name column (II-C07, 14-12): a workbook with no
   * sheet named like the master is read from the first sheet that is really a data sheet, not
   * from a "Notes" sheet in front of it.
   */
  isDataSheet?: (headers: readonly string[]) => boolean;
  /**
   * Item Import rev 3 (R3-9), opt-in: 2 = the template has a band row above the column names. The
   * names are then read from row 2 when `isDataSheet(row 2)`, else from row 1 (a .csv, a file whose
   * band row was deleted, a file from other software); the data starts on the row after them. The
   * sheet fallback looks at rows 1 and 2. Absent / 1 = one header row, row 1 (Customer, Supplier).
   */
  headerRows?: 1 | 2;
}

/**
 * Which row holds the column names (1 or 2), from the first two rows of a sheet. Row 2 only when
 * two header rows are asked for and row 2 really is the header row (`isDataSheet`).
 */
export function headerRowOf(
  options: Pick<ImportReadOptions, 'headerRows' | 'isDataSheet'>,
  row2: () => readonly string[],
): 1 | 2 {
  return options.headerRows === 2 && options.isDataSheet !== undefined && options.isDataSheet(row2()) ? 2 : 1;
}

/** sha256 of the bytes, hex: ties row numbers to the file that was checked. */
export function fileHashOf(buffer: Buffer): string {
  return createHash('sha256').update(buffer).digest('hex');
}

function refuse(
  status: 400 | 422,
  code: string,
  message: string,
  field = 'file',
  params?: Record<string, string | string[]>,
): never {
  const detail = { field, code, message, ...(params ? { params } : {}) };
  if (status === 400) {
    throwBadRequest('Import file refused', [detail]);
  }
  throwUnprocessable('Import file refused', [detail]);
}

const ZIP_SIGNATURE = Buffer.from([0x50, 0x4b, 0x03, 0x04]);
const OLE_SIGNATURE = Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1]);

/** XLSX by its zip signature; CSV for text with a .csv name; null = neither. */
export function sniffFileType(buffer: Buffer, fileName: string | null | undefined): ImportFileType | 'OLE' | null {
  if (buffer.length >= 4 && buffer.subarray(0, 4).equals(ZIP_SIGNATURE)) {
    return 'XLSX';
  }
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(OLE_SIGNATURE)) {
    // An .xls, or an .xlsx saved with a password (Excel wraps those in an OLE file).
    return 'OLE';
  }
  if (/\.csv$/i.test(fileName ?? '') && !buffer.includes(0)) {
    return 'CSV';
  }
  return null;
}

/** One entry of a zip's central directory. */
export interface ZipEntry {
  /** 0 = stored, 8 = deflate (the only two an .xlsx uses). */
  method: number;
  compressedSize: number;
  /** What the directory SAYS it unzips to; a crafted file may lie (review S4). */
  declaredSize: number;
  localOffset: number;
}

/**
 * The zip's central directory, or null when it cannot be read (or is ZIP64, which no 5 MB
 * template needs).
 */
export function zipEntries(buffer: Buffer): ZipEntry[] | null {
  const EOCD = 0x06054b50;
  const CEN = 0x02014b50;
  const start = Math.max(0, buffer.length - 22 - 0xffff);
  let eocd = -1;
  for (let at = buffer.length - 22; at >= start; at -= 1) {
    if (buffer.readUInt32LE(at) === EOCD) {
      eocd = at;
      break;
    }
  }
  if (eocd < 0) {
    return null;
  }
  const count = buffer.readUInt16LE(eocd + 10);
  const dirSize = buffer.readUInt32LE(eocd + 12);
  const dirOffset = buffer.readUInt32LE(eocd + 16);
  if (count === 0xffff || dirOffset === 0xffffffff || dirOffset + dirSize > buffer.length) {
    return null;
  }
  const entries: ZipEntry[] = [];
  let at = dirOffset;
  for (let i = 0; i < count; i += 1) {
    if (at + 46 > buffer.length || buffer.readUInt32LE(at) !== CEN) {
      return null;
    }
    const entry: ZipEntry = {
      method: buffer.readUInt16LE(at + 10),
      compressedSize: buffer.readUInt32LE(at + 20),
      declaredSize: buffer.readUInt32LE(at + 24),
      localOffset: buffer.readUInt32LE(at + 42),
    };
    if (entry.declaredSize === 0xffffffff || entry.compressedSize === 0xffffffff || entry.localOffset === 0xffffffff) {
      return null;
    }
    entries.push(entry);
    at += 46 + buffer.readUInt16LE(at + 28) + buffer.readUInt16LE(at + 30) + buffer.readUInt16LE(at + 32);
  }
  return entries;
}

/** The total unzipped size the central directory declares (a quick first refusal), or null. */
export function zipUnpackedSize(buffer: Buffer): number | null {
  const entries = zipEntries(buffer);
  return entries === null ? null : entries.reduce((total, entry) => total + entry.declaredSize, 0);
}

/**
 * Review S4: whether every entry REALLY unzips within `budget` bytes in all. The declared sizes
 * prove nothing — JSZip (inside exceljs) checks them only after inflating — so each entry is
 * inflated here first with `maxOutputLength` = what is left of the budget (a stored entry
 * counts its length). False on a budget overrun, an entry that will not inflate, a method other
 * than stored / deflate, or a local header out of place.
 */
export function zipInflatesWithin(buffer: Buffer, budget: number): boolean {
  const entries = zipEntries(buffer);
  if (entries === null) {
    return false;
  }
  const LOC = 0x04034b50;
  let left = budget;
  for (const entry of entries) {
    const at = entry.localOffset;
    if (at + 30 > buffer.length || buffer.readUInt32LE(at) !== LOC) {
      return false;
    }
    const dataStart = at + 30 + buffer.readUInt16LE(at + 26) + buffer.readUInt16LE(at + 28);
    const dataEnd = dataStart + entry.compressedSize;
    if (dataEnd > buffer.length) {
      return false;
    }
    let size: number;
    if (entry.method === 0) {
      size = entry.compressedSize;
    } else if (entry.method === 8) {
      try {
        // At least 1: with the budget spent, an empty entry still passes and any byte fails.
        const maxOutputLength = Math.max(left, 1);
        size = inflateRawSync(buffer.subarray(dataStart, dataEnd), { maxOutputLength }).length;
      } catch {
        return false; // over the budget (ERR_BUFFER_TOO_LARGE), or not deflate data
      }
    } else {
      return false;
    }
    left -= size;
    if (left < 0) {
      return false;
    }
  }
  return true;
}

/** The file part, checked for presence and size. */
export function assertUpload(upload: ImportUpload | undefined, codePrefix: string): Buffer {
  if (!upload?.buffer?.length) {
    refuse(400, `${codePrefix}_FILE_MISSING`, 'Attach the file as the "file" part of the form');
  }
  if (upload.buffer.length > IMPORT_MAX_BYTES) {
    const sizeMb = (upload.buffer.length / 1024 / 1024).toFixed(1);
    refuse(422, `${codePrefix}_FILE_TOO_BIG`, `The file is ${sizeMb} MB; the limit is 5 MB`, 'file', {
      sizeMb,
    });
  }
  return upload.buffer;
}

/** An exceljs cell value as a raw cell: rich text, formulas, links and errors flattened. */
export function rawOfExcelValue(value: ExcelJS.CellValue): RawCell {
  if (value === null || value === undefined) {
    return null;
  }
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Date) {
    return value;
  }
  if (typeof value === 'object') {
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((part) => part.text).join('');
    }
    if ('result' in value) {
      return rawOfExcelValue((value as { result?: ExcelJS.CellValue }).result ?? null);
    }
    if ('formula' in value || 'sharedFormula' in value) {
      return null;
    }
    if ('text' in value && typeof (value as { text?: unknown }).text === 'string') {
      return (value as { text: string }).text;
    }
    if ('error' in value) {
      return null;
    }
  }
  return null;
}

function isBlank(raw: RawCell): boolean {
  return raw === null || (typeof raw === 'string' && raw.trim() === '');
}

function headerText(raw: RawCell): string {
  if (raw === null) {
    return '';
  }
  return raw instanceof Date ? raw.toISOString().slice(0, 10) : String(raw).trim();
}

function capRows(rows: ImportSheetRow[], options: ImportReadOptions, sheet: string, sheets: string[]): void {
  const limit = options.maxRows ?? IMPORT_MAX_ROWS;
  if (rows.length > limit) {
    refuse(
      422,
      `${options.codePrefix}_TOO_MANY_ROWS`,
      `The sheet has ${rows.length} data rows; one file takes up to ${limit}`,
      'file',
      { rows: String(rows.length), limit: String(limit), sheet, sheets },
    );
  }
}

/** Row 1 (or `rowNumber`) of a sheet, as typed (trimmed), by 0-based column index; a gap is ''. */
function headersOf(worksheet: ExcelJS.Worksheet, rowNumber = 1): string[] {
  const headers: string[] = [];
  worksheet.getRow(rowNumber).eachCell({ includeEmpty: false }, (cell, colNumber) => {
    headers[colNumber - 1] = headerText(rawOfExcelValue(cell.value));
  });
  for (let i = 0; i < headers.length; i += 1) {
    headers[i] ??= '';
  }
  return headers;
}

async function readXlsx(buffer: Buffer, options: ImportReadOptions): Promise<ImportSheet> {
  const unpacked = zipUnpackedSize(buffer);
  // The declared sizes first (cheap), then the real ones (review S4: a file may lie).
  if (unpacked === null || unpacked > IMPORT_MAX_UNZIPPED_BYTES || !zipInflatesWithin(buffer, IMPORT_MAX_UNZIPPED_BYTES)) {
    refuse(422, `${options.codePrefix}_FILE_UNREADABLE`, 'The workbook could not be opened (or unzips to more than 50 MB)');
  }
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer as unknown as Parameters<ExcelJS.Xlsx['load']>[0]);
  } catch {
    refuse(422, `${options.codePrefix}_FILE_UNREADABLE`, 'The workbook could not be opened');
  }
  const sheets = workbook.worksheets.map((ws) => ws.name);
  if (sheets.length === 0) {
    refuse(422, `${options.codePrefix}_FILE_UNREADABLE`, 'The workbook has no sheet');
  }
  const asked = (options.sheet ?? '').trim();
  let worksheet: ExcelJS.Worksheet | undefined;
  if (asked) {
    worksheet = workbook.worksheets.find((ws) => ws.name === asked) ??
      workbook.worksheets.find((ws) => ws.name.trim().toLowerCase() === asked.toLowerCase());
    if (!worksheet) {
      refuse(422, `${options.codePrefix}_SHEET_NOT_FOUND`, `The workbook has no sheet "${asked}"`, 'sheet', {
        sheet: asked,
        sheets,
      });
    }
  } else {
    const isDataSheet = options.isDataSheet;
    // Rev 3 (R3-9): with two header rows the names may sit in row 2, under the band.
    const looksLikeData = (ws: ExcelJS.Worksheet) =>
      isDataSheet !== undefined && (isDataSheet(headersOf(ws)) || (options.headerRows === 2 && isDataSheet(headersOf(ws, 2))));
    worksheet =
      workbook.worksheets.find((ws) => ws.name.trim().toLowerCase() === options.defaultSheet.toLowerCase()) ??
      (isDataSheet ? workbook.worksheets.find(looksLikeData) : undefined) ??
      workbook.worksheets[0];
  }
  const picked = worksheet;
  const headerRow = headerRowOf(options, () => headersOf(picked, 2));
  const headers = headersOf(worksheet, headerRow);
  const rows: ImportSheetRow[] = [];
  worksheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber <= headerRow) {
      return;
    }
    const cells = new Map<number, RawCell>();
    row.eachCell({ includeEmpty: false }, (cell, colNumber) => {
      const raw = rawOfExcelValue(cell.value);
      if (!isBlank(raw)) {
        cells.set(colNumber - 1, raw);
      }
    });
    if (cells.size > 0) {
      rows.push({ rowNo: rowNumber, cells });
    }
  });
  capRows(rows, options, worksheet.name, sheets);
  return {
    fileType: 'XLSX',
    sheets,
    sheet: worksheet.name,
    headers,
    rows,
    ...(options.headerRows === 2 ? { headerRow } : {}),
  };
}

function readCsvFile(buffer: Buffer, fileName: string, options: ImportReadOptions): ImportSheet {
  let text: string;
  try {
    // A BOM is dropped by the decoder; anything that is not UTF-8 throws (decision 29).
    text = new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    refuse(422, `${options.codePrefix}_CSV_NOT_UTF8`, 'The CSV file is not UTF-8');
  }
  const records = parseCsv(text);
  // Rev 3 (R3-9): the same rule as a workbook, names in record 2 when it is the header row.
  const headerRow = headerRowOf(options, () => (records[1] ?? []).map((cell) => cell.trim()));
  const headers = (records[headerRow - 1] ?? []).map((cell) => cell.trim());
  const rows: ImportSheetRow[] = [];
  for (let i = headerRow; i < records.length; i += 1) {
    const cells = new Map<number, RawCell>();
    records[i].forEach((cell, index) => {
      if (cell.trim() !== '') {
        cells.set(index, cell);
      }
    });
    if (cells.size > 0) {
      rows.push({ rowNo: i + 1, cells });
    }
  }
  // A CSV has one sheet: `options.sheet` is never read here (review N1), and the name it is
  // answered under (the file's base name) is cut to the DTO's 255 so the screen can send it back.
  const sheet = (fileName.replace(/\.[^.]*$/, '') || 'CSV').slice(0, 255);
  capRows(rows, options, sheet, [sheet]);
  return { fileType: 'CSV', sheets: [sheet], sheet, headers, rows, ...(options.headerRows === 2 ? { headerRow } : {}) };
}

/** Reads the upload into one sheet, or refuses the whole request. */
export async function readImportFile(
  upload: ImportUpload | undefined,
  options: ImportReadOptions,
): Promise<{ sheet: ImportSheet; buffer: Buffer; fileName: string; fileHash: string }> {
  const buffer = assertUpload(upload, options.codePrefix);
  const fileName = (upload?.originalname ?? '').trim() || 'import';
  const type = sniffFileType(buffer, fileName);
  if (type === 'OLE' && /\.xlsx$/i.test(fileName)) {
    refuse(422, `${options.codePrefix}_FILE_UNREADABLE`, 'The workbook is protected with a password');
  }
  if (type !== 'XLSX' && type !== 'CSV') {
    refuse(422, `${options.codePrefix}_FILE_TYPE`, 'Only .xlsx and .csv files can be read');
  }
  const sheet = type === 'XLSX' ? await readXlsx(buffer, options) : readCsvFile(buffer, fileName, options);
  return { sheet, buffer, fileName, fileHash: fileHashOf(buffer) };
}
