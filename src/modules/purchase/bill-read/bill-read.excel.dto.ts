import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { IsIn, IsUUID, Validate, ValidatorConstraint, type ValidationArguments, type ValidatorConstraintInterface } from 'class-validator';
import { BR_MOST_LINES } from './bill-read.parser';
import { BR_LINE_KEYS, type BrLineKey, type BrState } from './bill-read.types';

/**
 * Save as Excel (plan-save-as-excel-2026-12-29 §5): the request of POST purchase/bill-read/excel. The desktop sends the bill as it
 * shows it (the user's corrected figures in it); every key is checked here, and what is wrong is 400 VALIDATION_BILL_EXCEL.
 */
export const BR_EXCEL_LIMITS = { lines: BR_MOST_LINES, charges: BR_MOST_LINES, figure: 1e12 } as const;
export const BR_PAGE_SOURCES = ['PDF_TEXT', 'OCR', 'MIXED'] as const;
export type BrPageSource = (typeof BR_PAGE_SOURCES)[number];

export interface BrExcelCell<V extends string | number = string | number> { value: V | null; state: BrState }
export interface BrExcelNoted<V extends string | number> extends BrExcelCell<V> { note?: string | null }
export interface BrExcelSupplier { name: string | null; gstin: string | null; gstinState?: BrState; gstinNote?: string | null }
export interface BrExcelHeader { billNo: BrExcelNoted<string>; billDate: BrExcelNoted<string>; total: BrExcelNoted<number>; tax: BrExcelNoted<number>; roundOff: BrExcelNoted<number> }
export interface BrExcelLine { cells: Partial<Record<BrLineKey, BrExcelCell | null>>; note?: string | null }
export interface BrExcelCharge { name: string | null; amount: BrExcelCell<number>; note?: string | null }

/** What a line cell holds. The writer goes by it too. */
export const BR_EXCEL_KIND: Record<BrLineKey, 'text' | 'figure' | 'expiry'> = {
  name: 'text', code: 'text', barcode: 'text', hsn: 'text', unit: 'text', batch: 'text', expiry: 'expiry',
  qty: 'figure', free: 'figure', mrp: 'figure', rate: 'figure', disc: 'figure', gst: 'figure', amount: 'figure',
};
type Kind = 'text' | 'figure' | 'date' | 'expiry';
const STATES: unknown[] = ['OK', 'LOOK', 'ERROR'];
const HEADER_KINDS: Record<keyof BrExcelHeader, Kind> = { billNo: 'text', billDate: 'date', total: 'figure', tax: 'figure', roundOff: 'figure' };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const extraKey = (o: object, keys: readonly string[]): string | null => Object.keys(o).find((k) => !keys.includes(k)) ?? null;
const textOrNull = (v: unknown): boolean => v === undefined || v === null || typeof v === 'string';

/** yyyy-mm-dd, a day that exists and that Excel can hold (1901 on: its 1900 has a day too many). */
export function isBillDay(v: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v) || v < '1901') return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
}

function valueProblem(v: unknown, kind: Kind, at: string): string | null {
  if (v === null) return null;
  if (kind === 'figure') return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= BR_EXCEL_LIMITS.figure ? null : `${at}.value must be a number or null`;
  if (typeof v !== 'string') return `${at}.value must be text or null`;
  if (kind === 'date' && !isBillDay(v)) return `${at}.value must be a date (yyyy-mm-dd) or null`;
  if (kind === 'expiry' && !isBillDay(/^\d{4}-\d{2}$/.test(v) ? `${v}-01` : v)) return `${at}.value must be a date (yyyy-mm-dd), a month (yyyy-mm) or null`;
  return null;
}
function cellProblem(c: unknown, kind: Kind, at: string, noted = false): string | null {
  if (!isObj(c)) return `${at} must be { value, state${noted ? ', note' : ''} }`;
  const extra = extraKey(c, noted ? ['value', 'state', 'note'] : ['value', 'state']);
  if (extra) return `${at}.${extra} is not a known key`;
  if (c.value === undefined) return `${at}.value is missing (null = not read)`;
  if (!STATES.includes(c.state)) return `${at}.state must be OK, LOOK or ERROR`;
  if (!textOrNull(c.note)) return `${at}.note must be text or null`;
  return valueProblem(c.value, kind, at);
}

export function excelSupplierProblem(s: unknown): string | null {
  if (!isObj(s)) return 'supplier must be { name, gstin }';
  const extra = extraKey(s, ['name', 'gstin', 'gstinState', 'gstinNote']);
  if (extra) return `supplier.${extra} is not a known key`;
  if (s.name === undefined || s.gstin === undefined) return 'supplier must be { name, gstin } (null = not read)';
  for (const k of ['name', 'gstin', 'gstinNote']) if (!textOrNull(s[k])) return `supplier.${k} must be text or null`;
  return s.gstinState === undefined || STATES.includes(s.gstinState) ? null : 'supplier.gstinState must be OK, LOOK or ERROR';
}
export function excelHeaderProblem(h: unknown): string | null {
  const keys = Object.keys(HEADER_KINDS) as (keyof BrExcelHeader)[];
  if (!isObj(h)) return `header must be { ${keys.join(', ')} }`;
  const extra = extraKey(h, keys);
  if (extra) return `header.${extra} is not a known key`;
  for (const k of keys) { const bad = cellProblem(h[k], HEADER_KINDS[k], `header.${k}`, true); if (bad) return bad; }
  return null;
}
export function excelLinesProblem(lines: unknown): string | null {
  if (!Array.isArray(lines) || lines.length < 1) return 'lines must hold at least one line';
  if (lines.length > BR_EXCEL_LIMITS.lines) return `lines: at most ${BR_EXCEL_LIMITS.lines} lines`;
  for (let i = 0; i < lines.length; i++) {
    const l: unknown = lines[i], at = `lines.${i}`;
    if (!isObj(l) || !isObj(l.cells)) return `${at} must be { cells, note }`;
    const extra = extraKey(l, ['cells', 'note']) ?? extraKey(l.cells, BR_LINE_KEYS);
    if (extra) return `${at}: ${extra} is not a known key`;
    if (!textOrNull(l.note)) return `${at}.note must be text or null`;
    for (const k of BR_LINE_KEYS) {
      const c = l.cells[k];
      if (c === undefined || c === null) continue;
      const bad = cellProblem(c, BR_EXCEL_KIND[k], `${at}.cells.${k}`);
      if (bad) return bad;
    }
  }
  return null;
}
export function excelChargesProblem(charges: unknown): string | null {
  if (!Array.isArray(charges)) return 'charges must be a list ([] = none)';
  if (charges.length > BR_EXCEL_LIMITS.charges) return `charges: at most ${BR_EXCEL_LIMITS.charges} charges`;
  for (let i = 0; i < charges.length; i++) {
    const c: unknown = charges[i], at = `charges.${i}`;
    if (!isObj(c)) return `${at} must be { name, amount, note }`;
    const extra = extraKey(c, ['name', 'amount', 'note']);
    if (extra) return `${at}.${extra} is not a known key`;
    if (c.name === undefined || !textOrNull(c.name)) return `${at}.name must be text or null`;
    if (!textOrNull(c.note)) return `${at}.note must be text or null`;
    const bad = cellProblem(c.amount, 'figure', `${at}.amount`);
    if (bad) return bad;
  }
  return null;
}

const PROBLEMS: Record<string, (v: unknown) => string | null> = { supplier: excelSupplierProblem, header: excelHeaderProblem, lines: excelLinesProblem, charges: excelChargesProblem };
const problemOf = (args?: ValidationArguments): string | null => (args ? PROBLEMS[args.property]?.(args.value) ?? null : null);

/** One pass over plain data, no class per cell. Its name makes the code: VALIDATION_BILL_EXCEL. */
@ValidatorConstraint({ name: 'billExcel', async: false })
export class BillExcelRule implements ValidatorConstraintInterface {
  validate(_value: unknown, args?: ValidationArguments): boolean { return problemOf(args) === null; }
  defaultMessage(args?: ValidationArguments): string { return problemOf(args) ?? 'the bill is not valid'; }
}

interface ValueSchema { type: 'string' | 'number'; nullable?: boolean; enum?: string[] }
const cellSchema = (value: ValueSchema, note = false): { type: 'object'; required: string[]; properties: Record<string, ValueSchema> } => ({
  type: 'object', required: ['value', 'state'],
  properties: { value: { ...value, nullable: true }, state: { type: 'string', enum: ['OK', 'LOOK', 'ERROR'] }, ...(note ? { note: { type: 'string', nullable: true } } : {}) } });
const TEXT: ValueSchema = { type: 'string' }, FIGURE: ValueSchema = { type: 'number' };

export class BillExcelDto {
  @ApiProperty() @IsUUID() companyId!: string;

  @ApiProperty({ enum: BR_PAGE_SOURCES, description: 'Where the words came from. PDF_TEXT: LOOK on a line\'s name gives no colour (it only says the item is not in our list).' })
  @IsIn(BR_PAGE_SOURCES) pageSource!: BrPageSource;

  // @Type(() => Object): the pipe's implicit conversion leaves the plain data as it was sent
  @ApiProperty({ type: 'object', required: ['name', 'gstin'], description: 'The supplier as printed; null = not read.',
    properties: { name: { type: 'string', nullable: true }, gstin: { type: 'string', nullable: true }, gstinState: { type: 'string', enum: ['OK', 'LOOK', 'ERROR'] }, gstinNote: { type: 'string', nullable: true } } })
  @Type(() => Object) @Validate(BillExcelRule) supplier!: BrExcelSupplier;

  @ApiProperty({ type: 'object', required: ['billNo', 'billDate', 'total', 'tax', 'roundOff'], description: 'billDate yyyy-mm-dd; the figures plain numbers; roundOff null = 0.',
    properties: { billNo: cellSchema(TEXT, true), billDate: cellSchema(TEXT, true), total: cellSchema(FIGURE, true), tax: cellSchema(FIGURE, true), roundOff: cellSchema(FIGURE, true) } })
  @Type(() => Object) @Validate(BillExcelRule) header!: BrExcelHeader;

  @ApiProperty({ type: 'array', description: `The item lines in the order of the bill, 1 to ${BR_EXCEL_LIMITS.lines}. cells = the line keys of parse, each { value, state }, left out or null = the bill has no such column. expiry yyyy-mm-dd or yyyy-mm. note = why to look, in words.`,
    items: { type: 'object', required: ['cells'], properties: {
      cells: { type: 'object', properties: Object.fromEntries(BR_LINE_KEYS.map((k) => [k, cellSchema(BR_EXCEL_KIND[k] === 'figure' ? FIGURE : TEXT)])) },
      note: { type: 'string', nullable: true } } } })
  @Type(() => Object) @Validate(BillExcelRule) lines!: BrExcelLine[];

  @ApiProperty({ type: 'array', description: `The charges printed on the bill, at most ${BR_EXCEL_LIMITS.charges}; [] = none.`,
    items: { type: 'object', required: ['name', 'amount'], properties: { name: { type: 'string', nullable: true }, amount: cellSchema(FIGURE), note: { type: 'string', nullable: true } } } })
  @Type(() => Object) @Validate(BillExcelRule) charges!: BrExcelCharge[];
}
