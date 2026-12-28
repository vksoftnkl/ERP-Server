import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { isUUID, IsOptional, IsString, IsUUID, Matches, MaxLength, Validate, ValidatorConstraint, type ValidationArguments, type ValidatorConstraintInterface } from 'class-validator';
import { hasControlChars } from './bill-read.text';
import { BR_LINE_KEYS, type BrLayout, type BrPage } from './bill-read.types';

/**
 * The bounds of one parse request. A bill is a few pages of a few hundred words; anything far beyond is not a bill
 * and is refused before it is parsed (the body itself is capped by REQUEST_BODY_LIMIT).
 */
export const BR_LIMITS = { pages: 20, wordsPerPage: 6000, wordsInAll: 30000, wordLength: 200, qrPerPage: 10, qrLength: 4096, pageSize: 100000, layoutColumns: 40, layoutHeadWords: 60, labelLength: 60, layoutCharges: 40, chargeNameLength: 200 } as const;

const isNum = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max;
const onlyKeys = (o: object, keys: string[]): string | null => Object.keys(o).find((k) => !keys.includes(k)) ?? null;
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** What is wrong with `pages`, in words; null = fine. One pass, no class per word (a page has thousands). */
export function pagesProblem(pages: unknown): string | null {
  if (!Array.isArray(pages) || pages.length < 1) return 'pages must hold at least one page';
  if (pages.length > BR_LIMITS.pages) return `pages: at most ${BR_LIMITS.pages} pages`;
  let total = 0;
  for (let p = 0; p < pages.length; p++) {
    const page: unknown = pages[p];
    if (!isObj(page)) return `pages.${p} must be an object`;
    const extra = onlyKeys(page, ['source', 'width', 'height', 'words', 'qr']);
    if (extra) return `pages.${p}.${extra} is not a known key`;
    if (page.source !== 'PDF_TEXT' && page.source !== 'OCR') return `pages.${p}.source must be PDF_TEXT or OCR`;
    if (!isNum(page.width, 1, BR_LIMITS.pageSize) || !isNum(page.height, 1, BR_LIMITS.pageSize)) return `pages.${p}.width / height must be numbers from 1 to ${BR_LIMITS.pageSize}`;
    if (!Array.isArray(page.words)) return `pages.${p}.words must be a list`;
    if (page.words.length > BR_LIMITS.wordsPerPage) return `pages.${p}.words: at most ${BR_LIMITS.wordsPerPage} words on a page`;
    total += page.words.length;
    if (total > BR_LIMITS.wordsInAll) return `pages: at most ${BR_LIMITS.wordsInAll} words in all`;
    for (let i = 0; i < page.words.length; i++) {
      const w: unknown = page.words[i];
      const at = `pages.${p}.words.${i}`;
      if (!isObj(w)) return `${at} must be an object`;
      const bad = onlyKeys(w, ['t', 'x', 'y', 'w', 'h', 'c']);
      if (bad) return `${at}.${bad} is not a known key`;
      if (typeof w.t !== 'string' || w.t.length > BR_LIMITS.wordLength) return `${at}.t must be text of at most ${BR_LIMITS.wordLength} characters`;
      if (!isNum(w.x, -BR_LIMITS.pageSize, BR_LIMITS.pageSize) || !isNum(w.y, -BR_LIMITS.pageSize, BR_LIMITS.pageSize)) return `${at}.x / y must be numbers`;
      if (!isNum(w.w, 0, BR_LIMITS.pageSize) || !isNum(w.h, 0, BR_LIMITS.pageSize)) return `${at}.w / h must be numbers, 0 or more`;
      if (!isNum(w.c, 0, 100)) return `${at}.c must be a number from 0 to 100`;
    }
    if (page.qr !== undefined) {
      if (!Array.isArray(page.qr) || page.qr.length > BR_LIMITS.qrPerPage) return `pages.${p}.qr must be a list of at most ${BR_LIMITS.qrPerPage} texts`;
      if (page.qr.some((q) => typeof q !== 'string' || q.length > BR_LIMITS.qrLength)) return `pages.${p}.qr: each must be text of at most ${BR_LIMITS.qrLength} characters`;
    }
  }
  return null;
}

const MEANINGS: string[] = [...BR_LINE_KEYS, 'sl', 'other'];

/** What is wrong with a `layout`, in words; null = fine. */
export function layoutProblem(layout: unknown): string | null {
  if (!isObj(layout)) return 'layout must be an object';
  const extra = onlyKeys(layout, ['kind', 'table', 'headWords', 'columns', 'spots', 'charges']);
  if (extra) return `layout.${extra} is not a known key`;
  if (layout.kind !== 'PDF' && layout.kind !== 'SCAN') return 'layout.kind must be PDF or SCAN';
  const t = layout.table;
  if (!isObj(t) || onlyKeys(t, ['x0', 'y0', 'x1', 'y1']) || !['x0', 'y0', 'x1', 'y1'].every((k) => isNum(t[k], 0, 1))) return 'layout.table must be { x0, y0, x1, y1 } as fractions of the page (0 to 1)';
  if (!Array.isArray(layout.headWords) || layout.headWords.length > BR_LIMITS.layoutHeadWords || layout.headWords.some((w) => typeof w !== 'string' || w.length > BR_LIMITS.labelLength))
    return `layout.headWords must be a list of at most ${BR_LIMITS.layoutHeadWords} words`;
  if (layout.headWords.some((w) => hasControlChars(w as string))) return 'layout.headWords must be plain text (no control characters)';
  if (!Array.isArray(layout.columns) || layout.columns.length < 1 || layout.columns.length > BR_LIMITS.layoutColumns) return `layout.columns must hold 1 to ${BR_LIMITS.layoutColumns} columns`;
  for (let i = 0; i < layout.columns.length; i++) {
    const c: unknown = layout.columns[i];
    if (!isObj(c) || onlyKeys(c, ['meaning', 'x0', 'x1'])) return `layout.columns.${i} must be { meaning, x0, x1 }`;
    if (typeof c.meaning !== 'string' || !MEANINGS.includes(c.meaning)) return `layout.columns.${i}.meaning must be one of ${MEANINGS.join(', ')}`;
    if (!isNum(c.x0, 0, 1) || !isNum(c.x1, 0, 1) || c.x1 <= c.x0) return `layout.columns.${i}: x0 and x1 must be fractions of the page width, x0 before x1`;
  }
  if (layout.spots !== undefined) {
    if (!isObj(layout.spots)) return 'layout.spots must be an object';
    const bad = onlyKeys(layout.spots, ['billNo', 'billDate', 'total']);
    if (bad) return `layout.spots.${bad} is not a known key`;
    for (const k of ['billNo', 'billDate', 'total']) {
      const s = layout.spots[k];
      if (s === undefined || s === null) continue;
      if (!isObj(s) || onlyKeys(s, ['label', 'x', 'y', 'w', 'h'])) return `layout.spots.${k} must be { label, x, y, w, h }`;
      if (typeof s.label !== 'string' || s.label.length > BR_LIMITS.labelLength) return `layout.spots.${k}.label must be text of at most ${BR_LIMITS.labelLength} characters`;
      if (hasControlChars(s.label)) return `layout.spots.${k}.label must be plain text (no control characters)`;
      if (!['x', 'y', 'w', 'h'].every((n) => isNum(s[n], 0, 1))) return `layout.spots.${k}: x, y, w, h must be fractions of the page (0 to 1)`;
    }
  }
  // the charges taught for the supplier (Teach bill layout, owner 26-12-2026): absent or [] = none
  if (layout.charges !== undefined) {
    if (!Array.isArray(layout.charges) || layout.charges.length > BR_LIMITS.layoutCharges) return `layout.charges must be a list of at most ${BR_LIMITS.layoutCharges} charges`;
    for (let i = 0; i < layout.charges.length; i++) {
      const c: unknown = layout.charges[i];
      if (!isObj(c) || onlyKeys(c, ['name', 'chargeId', 'spot', 'item']) || !('name' in c) || !('chargeId' in c)) return `layout.charges.${i} must be { name, chargeId }, { name, chargeId, spot } or { name, chargeId: null, item: true }`;
      if (typeof c.name !== 'string' || c.name.length < 1 || c.name.length > BR_LIMITS.chargeNameLength) return `layout.charges.${i}.name must be text of 1 to ${BR_LIMITS.chargeNameLength} characters`;
      if (hasControlChars(c.name)) return `layout.charges.${i}.name must be plain text (no control characters)`;
      if (c.chargeId !== null && (typeof c.chargeId !== 'string' || !isUUID(c.chargeId))) return `layout.charges.${i}.chargeId must be a charge id (uuid) or null`;
      const bad = spotProblem(c.spot, `layout.charges.${i}.spot`);
      if (bad) return bad;
      // a row taught as an item (owner 28-12-2026): it takes no charge and no box
      if (c.item !== undefined && typeof c.item !== 'boolean') return `layout.charges.${i}.item must be true or false`;
      if (c.item === true && c.chargeId !== null) return `layout.charges.${i} is an item (item true): its chargeId must be null`;
      if (c.item === true && c.spot !== undefined && c.spot !== null) return `layout.charges.${i} is an item (item true): it takes no box (leave spot out)`;
    }
  }
  return null;
}

/** A box may end this far past the page's edge: fractions worked out from pixels and rounded (4 places) can sum to 1.0001. */
const SPOT_SLACK = 0.001;

/**
 * The box drawn round a charge on the Teach (owner 28-12-2026): absent or null = none; else exactly { x, y, w, h }, fractions
 * of the page, w and h above 0, the box on the page. What is wrong, in words; null = fine.
 */
function spotProblem(s: unknown, at: string): string | null {
  if (s === undefined || s === null) return null;
  if (!isObj(s) || onlyKeys(s, ['x', 'y', 'w', 'h']) || !['x', 'y', 'w', 'h'].every((n) => n in s)) return `${at} must be { x, y, w, h }`;
  if (!['x', 'y', 'w', 'h'].every((n) => isNum(s[n], 0, 1))) return `${at}: x, y, w, h must be fractions of the page (0 to 1)`;
  if (!((s.w as number) > 0 && (s.h as number) > 0)) return `${at}: w and h must be above 0 (a box, not a point)`;
  if ((s.x as number) + (s.w as number) > 1 + SPOT_SLACK || (s.y as number) + (s.h as number) > 1 + SPOT_SLACK) return `${at} must lie on the page: x + w and y + h at most 1`;
  return null;
}

@ValidatorConstraint({ name: 'billReadPages', async: false })
export class BillReadPagesRule implements ValidatorConstraintInterface {
  validate(value: unknown): boolean { return pagesProblem(value) === null; }
  defaultMessage(args: ValidationArguments): string { return pagesProblem(args.value) ?? 'pages is not valid'; }
}

@ValidatorConstraint({ name: 'billReadLayout', async: false })
export class BillReadLayoutRule implements ValidatorConstraintInterface {
  validate(value: unknown): boolean { return layoutProblem(value) === null; }
  defaultMessage(args: ValidationArguments): string { return layoutProblem(args.value) ?? 'layout is not valid'; }
}

const WORD_SCHEMA = { type: 'object', required: ['t', 'x', 'y', 'w', 'h', 'c'], properties: { t: { type: 'string' }, x: { type: 'number' }, y: { type: 'number' }, w: { type: 'number' }, h: { type: 'number' }, c: { type: 'number', minimum: 0, maximum: 100 } } };

export class ParseBillDto {
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty({ description: 'The accounting year of the entry being made (2026-2027): the duplicate-bill test looks in it, as the save does.', example: '2026-2027' })
  // eslint-disable-next-line no-control-regex
  @IsString() @MaxLength(9) @Matches(/^[^\u0000-\u001f\u007f]*$/, { message: 'accYear must be plain text' }) accYear!: string;

  @ApiPropertyOptional({ description: 'The supplier picked by hand. Omit = found by the GSTIN printed on the bill (or in its e-invoice QR).' })
  @IsOptional() @IsUUID() supplierId?: string;

  @ApiPropertyOptional({ description: `Teach screen: a layout to try that is not saved yet. { kind PDF | SCAN, table { x0, y0, x1, y1 }, headWords [], columns [ { meaning, x0, x1 } ], spots { billNo, billDate, total: { label, x, y, w, h } }, charges? [ { name, chargeId, spot? { x, y, w, h } | null, item? true } ] }: every x / y a fraction of the page. charges = the charges taught for printed rows (at most ${BR_LIMITS.layoutCharges}; name = the name as printed, 1 to ${BR_LIMITS.chargeNameLength} characters; chargeId = a purchase charge, null = the row is a charge picked in the bill; spot = the box drawn round a charge printed outside the table (w, h above 0, on the page): the bill's charges[] gets it, drawn true, found by its name's words outside the table lines, else in the box on the table's last page; item true (chargeId null, no spot) = the row is an item, not a charge: a table line of exactly that name stays an item line); given, they are the picks of this reading, else the supplier's newest saved layout of either kind gives them.`,
    type: 'object', additionalProperties: true })
  @IsOptional() @Type(() => Object) @Validate(BillReadLayoutRule) layout?: BrLayout;

  @ApiPropertyOptional({ description: 'SHA-256 of the bill file: 64 lower-case hex digits. Not used by the parse; the post logs it (billRead.fileSha256).' })
  @IsOptional() @IsString() @Matches(/^[0-9a-f]{64}$/, { message: 'fileSha256 must be 64 lower-case hex digits' }) fileSha256?: string;

  @ApiProperty({ description: `The bill as words with their boxes, page by page (page units, origin top-left; c = confidence 0..100; qr = the texts of the QR codes on the page). At most ${BR_LIMITS.pages} pages, ${BR_LIMITS.wordsPerPage} words a page, ${BR_LIMITS.wordsInAll} in all, ${BR_LIMITS.wordLength} characters a word.`,
    type: 'array', items: { type: 'object', required: ['source', 'width', 'height', 'words'],
      properties: { source: { type: 'string', enum: ['PDF_TEXT', 'OCR'] }, width: { type: 'number' }, height: { type: 'number' }, words: { type: 'array', items: WORD_SCHEMA }, qr: { type: 'array', items: { type: 'string' } } } } })
  // @Type(() => Object): without it the pipe's implicit conversion turns each page (an element of an Array-typed property) into an empty array
  @Type(() => Object) @Validate(BillReadPagesRule) pages!: BrPage[];
}
