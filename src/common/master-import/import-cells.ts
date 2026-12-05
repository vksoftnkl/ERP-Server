import { Prisma } from '@prisma/client';
import type { RawCell } from './import-types';

/**
 * Customer Import plan rev 3 §5.1 — cell normalisers. Each reads one raw cell into the value a
 * save takes, or says it is blank, or that it is not a value of that kind (the row check turns
 * that into the column's ERROR code). No DB, no wording.
 */

export type CellResult<T> =
  | { kind: 'BLANK' }
  | { kind: 'OK'; value: T }
  | { kind: 'INVALID'; shown: string };

const BLANK = { kind: 'BLANK' } as const;
const ok = <T>(value: T): CellResult<T> => ({ kind: 'OK', value });
const invalid = <T>(raw: RawCell): CellResult<T> => ({ kind: 'INVALID', shown: cellShown(raw) });

const pad2 = (n: number): string => String(n).padStart(2, '0');

/** The cell as the user sees it, for a problem's `{value}` and the problem file. */
export function cellShown(raw: RawCell): string {
  if (raw === null || raw === undefined) {
    return '';
  }
  if (raw instanceof Date) {
    return Number.isNaN(raw.getTime())
      ? ''
      : `${pad2(raw.getUTCDate())}/${pad2(raw.getUTCMonth() + 1)}/${raw.getUTCFullYear()}`;
  }
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && Math.abs(raw) < 1e21 ? raw.toFixed(0) : String(raw);
  }
  if (typeof raw === 'boolean') {
    return raw ? 'Yes' : 'No';
  }
  return String(raw).trim();
}

export function isBlankCell(raw: RawCell): boolean {
  return cellShown(raw) === '';
}

/** Text, trimmed; `collapse` turns runs of spaces into one (names). */
export function readText(raw: RawCell, options: { collapse?: boolean } = {}): CellResult<string> {
  const shown = cellShown(raw);
  if (!shown) {
    return BLANK;
  }
  return ok(options.collapse ? shown.replace(/\s+/g, ' ') : shown);
}

/**
 * Digits only: an Excel number comes back as its digit string; spaces, '-', '(', ')' and '+'
 * are dropped ("+91 98430 11223" → "919843011223"). Anything else left is not a number.
 */
export function readDigits(raw: RawCell): CellResult<string> {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 0 && raw < 1e21 ? ok(raw.toFixed(0)) : invalid(raw);
  }
  const shown = cellShown(raw);
  if (!shown) {
    return BLANK;
  }
  const digits = shown.replace(/[\s\-()+]/g, '');
  return /^\d+$/.test(digits) ? ok(digits) : invalid(raw);
}

/** Upper case with every space removed (GSTIN, PAN). The shape is the row check's. */
export function readUpper(raw: RawCell): CellResult<string> {
  const shown = cellShown(raw);
  if (!shown) {
    return BLANK;
  }
  return ok(shown.replace(/\s+/g, '').toUpperCase());
}

const YES = new Set(['yes', 'y', 'true', '1']);
const NO = new Set(['no', 'n', 'false', '0']);

/** Yes / No / Y / N / True / False / 1 / 0, any case. */
export function readYesNo(raw: RawCell): CellResult<boolean> {
  if (typeof raw === 'boolean') {
    return ok(raw);
  }
  const shown = cellShown(raw).toLowerCase();
  if (!shown) {
    return BLANK;
  }
  if (YES.has(shown)) {
    return ok(true);
  }
  if (NO.has(shown)) {
    return ok(false);
  }
  return invalid(raw);
}

/** A whole number of 0 or more. */
export function readInt(raw: RawCell): CellResult<number> {
  if (typeof raw === 'number') {
    return Number.isInteger(raw) && raw >= 0 && raw <= 2_147_483_647 ? ok(raw) : invalid(raw);
  }
  const shown = cellShown(raw).replace(/,/g, '');
  if (!shown) {
    return BLANK;
  }
  if (!/^\d+$/.test(shown)) {
    return invalid(raw);
  }
  const value = Number.parseInt(shown, 10);
  return value <= 2_147_483_647 ? ok(value) : invalid(raw);
}

/** A number of 0 or more, as a string with two places (money stays exact). */
export function readDecimal(raw: RawCell): CellResult<string> {
  let text: string;
  if (typeof raw === 'number') {
    if (!Number.isFinite(raw)) {
      return invalid(raw);
    }
    text = String(raw);
  } else {
    text = cellShown(raw).replace(/,/g, '');
    if (!text) {
      return BLANK;
    }
  }
  if (!/^\d+(\.\d+)?$|^\.\d+$/.test(text)) {
    return invalid(raw);
  }
  return ok(new Prisma.Decimal(text).toDecimalPlaces(2).toFixed(2));
}

const EXCEL_EPOCH_MS = Date.UTC(1899, 11, 30);
const MS_PER_DAY = 86_400_000;

function isoOf(year: number, month: number, day: number): string | null {
  const date = new Date(Date.UTC(year, month - 1, day));
  if (
    year < 1900 ||
    year > 9999 ||
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }
  return `${year}-${pad2(month)}-${pad2(day)}`;
}

/**
 * A date as 'YYYY-MM-DD': an Excel date cell takes its UTC year-month-day (exceljs reads a date
 * cell at UTC midnight); an Excel serial number its day; text dd/mm/yyyy (or with '-' / '.')
 * or yyyy-mm-dd. A day that does not exist (31/02) is not a date.
 */
export function readDate(raw: RawCell): CellResult<string> {
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      return invalid(raw);
    }
    const iso = isoOf(raw.getUTCFullYear(), raw.getUTCMonth() + 1, raw.getUTCDate());
    return iso ? ok(iso) : invalid(raw);
  }
  if (typeof raw === 'number') {
    if (!Number.isInteger(raw) || raw < 1 || raw > 2_958_465) {
      return invalid(raw);
    }
    const date = new Date(EXCEL_EPOCH_MS + raw * MS_PER_DAY);
    const iso = isoOf(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    return iso ? ok(iso) : invalid(raw);
  }
  const shown = cellShown(raw);
  if (!shown) {
    return BLANK;
  }
  let match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(shown);
  if (match) {
    const iso = isoOf(Number(match[3]), Number(match[2]), Number(match[1]));
    return iso ? ok(iso) : invalid(raw);
  }
  match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(shown);
  if (match) {
    const iso = isoOf(Number(match[1]), Number(match[2]), Number(match[3]));
    return iso ? ok(iso) : invalid(raw);
  }
  return invalid(raw);
}

/** 'YYYY-MM-DD' → 'dd/mm/yyyy' (what the screen shows). */
export function dmyOf(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
}
