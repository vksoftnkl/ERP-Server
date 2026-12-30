import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsOptional, IsString, IsUUID, Matches, MaxLength, Validate, ValidatorConstraint, type ValidationArguments, type ValidatorConstraintInterface } from 'class-validator';
import { layoutProblem } from './bill-read.dto';
import { BR_SHEET_LIMITS, columnLetters } from './bill-read.sheet-file';
import type { BrSheetLayout } from './bill-read.sheet';
import { brKey, hasControlChars } from './bill-read.text';
import { BR_LINE_KEYS } from './bill-read.types';

/**
 * Read bill from Excel: the request of purchase/bill-read/parse-sheet and the check of a sheet's layout (kind XLSX), also for
 * purchase/bill-layouts/save. A layout that is not right is 400 VALIDATION_BILL_SHEET_LAYOUT.
 */
export const BR_SHEET_LAYOUT_LIMITS = { name: 255, heading: 1000, label: 500 } as const;
const MEANINGS: string[] = [...BR_LINE_KEYS, 'sl', 'other', 'rateGst'];
/** The places in `header` of a sheet's layout. */
export const BR_SHEET_SPOTS = ['billNo', 'billDate', 'total'] as const;
const COLUMNS = Array.from({ length: BR_SHEET_LIMITS.columns }, (_, i) => columnLetters(i));

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const extraKey = (o: object, keys: readonly string[]): string | null => Object.keys(o).find((k) => !keys.includes(k)) ?? null;
const isText = (v: unknown, most: number): v is string => typeof v === 'string' && v.length <= most && !hasControlChars(v);

/** What is wrong with a sheet's layout, in words; null = fine. */
export function sheetLayoutProblem(layout: unknown): string | null {
  if (!isObj(layout)) return 'layout must be an object { kind, sheet, columns, header }';
  const extra = extraKey(layout, ['kind', 'sheet', 'columns', 'header']);
  if (extra) return `layout.${extra} is not a known key`;
  if (layout.kind !== 'XLSX') return 'layout.kind must be XLSX';
  if (!isText(layout.sheet, BR_SHEET_LAYOUT_LIMITS.name) || !layout.sheet.trim()) return `layout.sheet must be the name of the sheet (1 to ${BR_SHEET_LAYOUT_LIMITS.name} characters)`;
  if (!Array.isArray(layout.columns) || layout.columns.length < 1 || layout.columns.length > BR_SHEET_LIMITS.columns) return `layout.columns must hold 1 to ${BR_SHEET_LIMITS.columns} columns`;
  const cols = new Set<string>(), meanings = new Set<string>();
  for (let i = 0; i < layout.columns.length; i++) {
    const c: unknown = layout.columns[i], at = `layout.columns.${i}`;
    if (!isObj(c) || extraKey(c, ['heading', 'col', 'meaning'])) return `${at} must be { heading, col, meaning }`;
    if (!isText(c.heading, BR_SHEET_LAYOUT_LIMITS.heading)) return `${at}.heading must be text of at most ${BR_SHEET_LAYOUT_LIMITS.heading} characters`;
    if (typeof c.col !== 'string' || !COLUMNS.includes(c.col)) return `${at}.col must be a column from A to ${COLUMNS[COLUMNS.length - 1]}`;
    if (cols.has(c.col)) return `${at}: column ${c.col} is there twice`;
    if (typeof c.meaning !== 'string' || !MEANINGS.includes(c.meaning)) return `${at}.meaning must be one of ${MEANINGS.join(', ')}`;
    cols.add(c.col); meanings.add(c.meaning);
  }
  if (!['name', 'code', 'barcode'].some((m) => meanings.has(m)) || !meanings.has('qty')) return 'layout.columns must have an item column (name, code or barcode) and qty';
  if (layout.header === undefined) return null;
  if (!isObj(layout.header)) return 'layout.header must be an object';
  const spot = extraKey(layout.header, BR_SHEET_SPOTS);
  if (spot) return `layout.header.${spot} is not a known key`;
  for (const k of BR_SHEET_SPOTS) {
    const s = layout.header[k];
    if (s === undefined || s === null) continue;
    if (!isObj(s) || extraKey(s, ['label', 'cell'])) return `layout.header.${k} must be { label, cell }`;
    if (!isText(s.label, BR_SHEET_LAYOUT_LIMITS.label)) return `layout.header.${k}.label must be text of at most ${BR_SHEET_LAYOUT_LIMITS.label} characters`;
    const cell = typeof s.cell === 'string' ? /^([A-Z]{1,2})([1-9]\d{0,3})$/.exec(s.cell) : null;
    if (!cell || !COLUMNS.includes(cell[1]) || Number(cell[2]) > BR_SHEET_LIMITS.rows) return `layout.header.${k}.cell must be the address of a cell (C3)`;
  }
  return null;
}

/** A layout as the reader compares it: headings and labels as brKey of what was printed. Only for one that sheetLayoutProblem finds fine. */
export function plainSheetLayout(l: BrSheetLayout): BrSheetLayout {
  const header: BrSheetLayout['header'] = {};
  for (const k of BR_SHEET_SPOTS) { const s = l.header?.[k]; if (s) header[k] = { label: brKey(s.label), cell: s.cell }; }
  return { kind: 'XLSX', sheet: l.sheet, columns: l.columns.map((c) => ({ heading: brKey(c.heading), col: c.col, meaning: c.meaning })), header };
}

@ValidatorConstraint({ name: 'billSheetLayout', async: false })
export class BillSheetLayoutRule implements ValidatorConstraintInterface {
  validate(value: unknown): boolean { return sheetLayoutProblem(value) === null; }
  defaultMessage(args: ValidationArguments): string { return sheetLayoutProblem(args.value) ?? 'layout is not valid'; }
}
/** purchase/bill-layouts/save takes both sorts of layout; each is held against its own rule and refused under its own code. */
const isSheet = (v: unknown): boolean => isObj(v) && v.kind === 'XLSX';
@ValidatorConstraint({ name: 'billReadLayout', async: false })
export class PageLayoutOfTwoRule implements ValidatorConstraintInterface {
  validate(value: unknown): boolean { return isSheet(value) || layoutProblem(value) === null; }
  defaultMessage(args: ValidationArguments): string { return layoutProblem(args.value) ?? 'layout is not valid'; }
}
@ValidatorConstraint({ name: 'billSheetLayout', async: false })
export class SheetLayoutOfTwoRule implements ValidatorConstraintInterface {
  validate(value: unknown): boolean { return !isSheet(value) || sheetLayoutProblem(value) === null; }
  defaultMessage(args: ValidationArguments): string { return sheetLayoutProblem(args.value) ?? 'layout is not valid'; }
}

/** An empty text of a form is a field left out. */
const leftOut = ({ value }: { value: unknown }): unknown => (typeof value === 'string' && !value.trim() ? undefined : value);
/** A form holds only text: the layout comes as JSON. What is no JSON stays a text, which the rule refuses. */
const fromJson = ({ value }: { value: unknown }): unknown => {
  if (typeof value !== 'string') return value;
  if (!value.trim()) return undefined;
  try { return JSON.parse(value) as unknown; } catch { return value; }
};

export class ParseBillSheetDto {
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty({ description: 'The accounting year of the entry being made (2026-2027), as for parse.', example: '2026-2027' })
  // eslint-disable-next-line no-control-regex
  @IsString() @MaxLength(9) @Matches(/^[^\u0000-\u001f\u007f]*$/, { message: 'accYear must be plain text' }) accYear!: string;
  @ApiPropertyOptional({ description: 'The supplier picked by hand.' }) @Transform(leftOut) @IsOptional() @IsUUID() supplierId?: string;
  @ApiPropertyOptional({ description: 'The sheet the user picked, by its name.' }) @Transform(leftOut) @IsOptional() @IsString() @MaxLength(BR_SHEET_LAYOUT_LIMITS.name) sheet?: string;
  @ApiPropertyOptional({ type: String, description: 'Teach layout: a layout of kind XLSX to try, as JSON text.' })
  @Transform(fromJson) @IsOptional() @Type(() => Object) @Validate(BillSheetLayoutRule) layout?: BrSheetLayout;
  @ApiPropertyOptional({ enum: ['true', 'false'], description: 'The GST Bill tick. false = the lines are held against the bill total without GST. Omitted = true. A supplier without GST (composition, unregistered) is always without.' })
  @Transform(leftOut) @IsOptional() @IsIn(['true', 'false']) gstBill?: string;
  @ApiPropertyOptional({ description: 'Rows copied in Excel, tab separated (at most 1 MB), with their headings; without them they are read by the taught layout of the supplier. Not used when a file comes.' }) @IsOptional() @IsString() pasted?: string;
  @ApiPropertyOptional({ type: 'string', format: 'binary', description: 'The .xlsx or .csv, at most 5 MB.' }) @IsOptional() file?: unknown;
}

export class BillTemplateQueryDto {
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiPropertyOptional({ description: 'With his name, GSTIN and usual items.' }) @Transform(leftOut) @IsOptional() @IsUUID() supplierId?: string;
}
