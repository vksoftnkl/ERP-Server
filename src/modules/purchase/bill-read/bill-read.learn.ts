import { createHash } from 'node:crypto';
import { Logger } from '@nestjs/common';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMaxSize, IsArray, IsIn, IsInt, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, Validate, ValidateNested, ValidatorConstraint,
         type ValidationArguments, type ValidatorConstraintInterface } from 'class-validator';
import type { PrismaService } from 'src/database/prisma/prisma.service';
import { loadFeatureRight } from 'src/common/posting/rights';
import { normaliseBillItemName } from './bill-read.match';
import { stripControlChars } from './bill-read.text';

/** Purchase Entry (the menu whose READ_BILL verb the right belongs to). */
const READ_BILL_MENU_ID = 24;

/**
 * Read bill — what a POSTED purchase bill that was read from a file leaves behind (contract 2026-12-23 section D):
 *   purchase.pur_supplier_item_name   the name the supplier prints → the item (and unit) the user ended up with on that line
 *   purchase.pur_bill_read_log        one row: the file, how it was read, how much was filled and corrected
 * It is written AFTER the bill's own transaction has committed, and the post's answer does not wait for it: nothing here can
 * stop, slow or roll back the bill. The names and the log row are two statements on their own: one may fail without the
 * other. A failure goes to the server log only. A bill without `billRead` never comes here.
 */
const PBL_NAMESPACE = '2b7c9e14-5d3a-4f86-9a01-c4d5e6f7a8b9';
const PSN_NAMESPACE = '8e4a1f6d-7b2c-4d95-b3e0-d1c2b3a4f5e6';

function uuidV5(namespace: string, name: string): string {
  const hash = createHash('sha1').update(Buffer.from(namespace.replace(/-/g, ''), 'hex')).update(name, 'utf8').digest();
  hash[6] = (hash[6] & 0x0f) | 0x50;
  hash[8] = (hash[8] & 0x3f) | 0x80;
  const h = hash.subarray(0, 16).toString('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
/** pbl_id = uuid v5 over `company|supplier|kind` (built like supplierItemId, own namespace): two branches teaching the same supplier offline meet in one row. */
export const billLayoutId = (companyId: string, supplierId: string, kind: 'PDF' | 'SCAN' | 'XLSX'): string =>
  uuidV5(PBL_NAMESPACE, `${companyId.toLowerCase()}|${supplierId.toLowerCase()}|${kind}`);
/** psn_id = uuid v5 over `company|supplier|name_norm` (name_norm as normaliseBillItemName gives it). */
export const supplierItemNameId = (companyId: string, supplierId: string, nameNorm: string): string =>
  uuidV5(PSN_NAMESPACE, `${companyId.toLowerCase()}|${supplierId.toLowerCase()}|${nameNorm}`);

export const BR_POST_LIMITS = { names: 1000, corrections: 2000, nameLength: 300, correctionText: 300, correctionsBytes: 262144 } as const;
const CORRECTION_KEYS = ['lineNo', 'cell', 'from', 'to'];

/** What is wrong with `corrections`, in words; null = fine. Each: { lineNo (0 / null = header), cell, from, to }. */
export function correctionsProblem(v: unknown): string | null {
  if (!Array.isArray(v)) return 'corrections must be an array';
  if (v.length > BR_POST_LIMITS.corrections) return `corrections: at most ${BR_POST_LIMITS.corrections}`;
  for (let i = 0; i < v.length; i++) {
    const c: unknown = v[i];
    if (typeof c !== 'object' || c === null || Array.isArray(c)) return `corrections.${i} must be an object`;
    const o = c as Record<string, unknown>;
    const extra = Object.keys(o).find((k) => !CORRECTION_KEYS.includes(k));
    if (extra) return `corrections.${i}.${extra} is not a known key (lineNo, cell, from, to)`;
    if (o.lineNo !== undefined && o.lineNo !== null && !(Number.isInteger(o.lineNo) && (o.lineNo as number) >= 0 && (o.lineNo as number) <= 100000)) return `corrections.${i}.lineNo must be a line number, or null for the header`;
    if (typeof o.cell !== 'string' || !o.cell || o.cell.length > 30) return `corrections.${i}.cell must be the cell's key (at most 30 characters)`;
    for (const k of ['from', 'to'] as const) {
      const t = o[k];
      if (t !== undefined && t !== null && !((typeof t === 'string' && t.length <= BR_POST_LIMITS.correctionText) || (typeof t === 'number' && Number.isFinite(t))))
        return `corrections.${i}.${k} must be a text of at most ${BR_POST_LIMITS.correctionText} characters, a number or null`;
    }
  }
  return null;
}
@ValidatorConstraint({ name: 'billReadCorrections', async: false })
export class BillReadCorrectionsRule implements ValidatorConstraintInterface {
  validate(v: unknown): boolean { return correctionsProblem(v) === null; }
  defaultMessage(a: ValidationArguments): string { return correctionsProblem(a.value) ?? 'corrections is not valid'; }
}

export class BillReadNameDto {
  @ApiProperty({ description: 'The bill line (lineNo of the saved bill) the printed name was read for.' }) @IsInt() @Min(1) @Max(100000) lineNo!: number;
  @ApiProperty({ description: 'The item name as the supplier printed it.' }) @IsString() @MaxLength(BR_POST_LIMITS.nameLength) namePrinted!: string;
}

/** `billRead` of purchase/invoices/save and /post: the bill was filled by Read bill. Acted on at POST only. */
export class BillReadPostDto {
  @ApiPropertyOptional({ type: String, nullable: true, description: 'SHA-256 of the bill file: 64 lower-case hex digits, or null.' })
  @IsOptional() @IsString() @Matches(/^[0-9a-f]{64}$/, { message: 'fileSha256 must be 64 lower-case hex digits' }) fileSha256?: string | null;
  @ApiProperty({ enum: ['PDF_TEXT', 'OCR', 'MIXED', 'XLSX'], description: 'How the pages were read; MIXED = pages of both kinds; XLSX = an Excel or CSV file (pages 1).' })
  @IsIn(['PDF_TEXT', 'OCR', 'MIXED', 'XLSX']) source!: 'PDF_TEXT' | 'OCR' | 'MIXED' | 'XLSX';
  @ApiProperty() @IsInt() @Min(0) @Max(1000) pages!: number;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'The saved layout the parse used (layoutUsed.id), else null. One that is not a layout of the bill\'s company is logged as none.' })
  @IsOptional() @IsUUID() layoutId?: string | null;
  @ApiProperty({ description: 'How many cells Read bill filled.' }) @IsInt() @Min(0) @Max(1000000) fieldsFilled!: number;
  @ApiPropertyOptional({ description: 'What the user changed after the read: [ { lineNo (null = header), cell, from, to } ]. Its length is logged as cells corrected.',
    type: 'array', items: { type: 'object', properties: { lineNo: { type: 'integer', nullable: true }, cell: { type: 'string' }, from: { nullable: true }, to: { nullable: true } } } })
  @IsOptional() @Type(() => Object) @Validate(BillReadCorrectionsRule) corrections?: { lineNo?: number | null; cell: string; from?: string | number | null; to?: string | number | null }[];
  @ApiPropertyOptional({ type: [BillReadNameDto], description: 'The printed item name of each bill line that was read. Learned at post, from the item and unit the POSTED line carries.' })
  @IsOptional() @IsArray() @ArrayMaxSize(BR_POST_LIMITS.names) @ValidateNested({ each: true }) @Type(() => BillReadNameDto) names?: BillReadNameDto[];
}

/** The posted bill, as the recorder needs it (read back from the database after the post committed). */
export interface BillReadPostedBill { piId: string; accYear: string }
export interface BillReadRecordResult { learned: number; logged: boolean }

type Db = Pick<PrismaService, '$queryRaw' | '$executeRaw'>;
const logger = new Logger('BillReadLearn');

/** The names to learn: one per normalised name; a name printed for two different items on the same bill teaches nothing. */
export function namesToLearn(names: { lineNo: number; namePrinted: string }[], lines: Map<number, { itemId: string; uomId: string | null }>):
  { nameNorm: string; namePrinted: string; itemId: string; uomId: string | null }[] {
  const byNorm = new Map<string, { nameNorm: string; namePrinted: string; itemId: string; uomId: string | null } | null>();
  for (const n of names) {
    const line = lines.get(n.lineNo);
    const printed = stripControlChars(n.namePrinted.replace(/\s+/g, ' ')).trim();
    const nameNorm = normaliseBillItemName(printed).slice(0, BR_POST_LIMITS.nameLength);
    if (!line || !printed || !nameNorm.trim()) continue;                       // the line is not on the posted bill: nothing to learn from
    const seen = byNorm.get(nameNorm);
    if (seen === undefined) byNorm.set(nameNorm, { nameNorm, namePrinted: printed.slice(0, BR_POST_LIMITS.nameLength), itemId: line.itemId, uomId: line.uomId });
    else if (seen && seen.itemId.toLowerCase() !== line.itemId.toLowerCase()) byNorm.set(nameNorm, null);
  }
  return [...byNorm.values()].filter((v): v is NonNullable<typeof v> => v !== null);
}

/**
 * After a read bill is POSTED and committed: learn its names and write its log row. Never throws.
 * Everything is taken from the stored bill (company, branch, supplier, the item and unit of each line): the request only
 * says which printed name belonged to which line, so a name is learned only for the item the user ended up with.
 */
export async function recordBillRead(db: Db, bill: BillReadPostedBill, billRead: BillReadPostDto, userId: string): Promise<BillReadRecordResult> {
  const out: BillReadRecordResult = { learned: 0, logged: false };
  const failed = (what: string, error: unknown) =>
    logger.warn(`Read bill: ${what} of bill ${bill.piId} (${bill.accYear}) not written; the bill itself is posted. ${error instanceof Error ? error.message : String(error)}`);
  try {
    const [pi] = await db.$queryRaw<{ company_id: string; branch_id: string; supplier_id: string; status: string }[]>`
      SELECT pi.pi_company_id AS company_id, pi.pi_branch_id AS branch_id, pi.pi_supplier_id AS supplier_id, pi.pi_status AS status
        FROM purchase.pur_invoice pi
       WHERE pi.pi_id = ${bill.piId}::uuid AND pi.pi_acc_year = ${bill.accYear}::bpchar AND NOT pi.pi_is_deleted`;
    if (!pi || pi.status !== 'POSTED') return out;                              // learned from posted bills only
    // only for a user who may use Read bill, in a company where it is on: a request that merely carries `billRead` teaches nothing
    const mayRead = await loadFeatureRight(db, userId, READ_BILL_MENU_ID, 'readBill');
    const [setting] = await db.$queryRaw<{ value: string | null }[]>`
      SELECT out_effective_value AS value FROM public.fn_app_settings_effective(${pi.company_id}::uuid, NULL::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = 'purchase.read_bill'`;
    if (!mayRead || (setting?.value ?? '').trim().toLowerCase() !== 'true') return out;
    await Promise.all([
      learnNames(db, bill, pi, billRead, userId).then((n) => { out.learned = n; }).catch((e: unknown) => failed('names', e)),
      logRead(db, bill, pi, billRead, userId).then(() => { out.logged = true; }).catch((e: unknown) => failed('log', e)),
    ]);
  } catch (error: unknown) {
    failed('names / log', error);
  }
  return out;
}

/** What the post calls once it has committed: starts recordBillRead and goes on. No promise is left without a catch. */
export function recordBillReadLater(db: Db, bill: BillReadPostedBill, billRead: BillReadPostDto, userId: string): void {
  recordBillRead(db, bill, billRead, userId).catch((e: unknown) => logger.warn(`Read bill: bill ${bill.piId}: ${String(e)}`));
}

type PostedHead = { company_id: string; branch_id: string; supplier_id: string };

/** All names in one statement, in the order of their ids: two posts that learn the same names take the rows in the same order and never lock each other out. */
async function learnNames(db: Db, bill: BillReadPostedBill, pi: PostedHead, billRead: BillReadPostDto, userId: string): Promise<number> {
  if (!billRead.names?.length) return 0;
  const lineRows = await db.$queryRaw<{ line_no: number; item_id: string; uom_id: string | null }[]>`
    SELECT pii_line_no::int AS line_no, pii_item_id AS item_id, pii_uom_id AS uom_id
      FROM purchase.pur_invoice_item
     WHERE pii_pi_id = ${bill.piId}::uuid AND pii_acc_year = ${bill.accYear}::bpchar AND NOT pii_is_deleted`;
  const lines = new Map(lineRows.map((l) => [Number(l.line_no), { itemId: l.item_id, uomId: l.uom_id }]));
  const rows = namesToLearn(billRead.names, lines)
    .map((n) => ({ id: supplierItemNameId(pi.company_id, pi.supplier_id, n.nameNorm), norm: n.nameNorm, printed: n.namePrinted, item: n.itemId, uom: n.uomId }))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!rows.length) return 0;
  await db.$executeRaw`
    INSERT INTO purchase.pur_supplier_item_name (psn_id, psn_company_id, psn_supplier_id, psn_name_norm, psn_name_printed, psn_item_id, psn_uom_id,
                psn_times_used, psn_last_used_on, psn_created_by)
    SELECT n.id, ${pi.company_id}::uuid, ${pi.supplier_id}::uuid, n.norm, n.printed, n.item, n.uom, 1, (now() AT TIME ZONE 'Asia/Kolkata')::date, ${userId}
      FROM jsonb_to_recordset(${JSON.stringify(rows)}::jsonb) AS n(id uuid, norm text, printed text, item uuid, uom uuid)
     ORDER BY n.id
    ON CONFLICT (psn_id) DO UPDATE SET
      psn_name_printed = EXCLUDED.psn_name_printed, psn_item_id = EXCLUDED.psn_item_id, psn_uom_id = EXCLUDED.psn_uom_id,
      psn_times_used = CASE WHEN pur_supplier_item_name.psn_is_deleted THEN 1 ELSE pur_supplier_item_name.psn_times_used + 1 END,
      psn_last_used_on = EXCLUDED.psn_last_used_on, psn_is_deleted = false, psn_modified_on = now(), psn_modified_by = ${userId}`;
  return rows.length;
}

async function logRead(db: Db, bill: BillReadPostedBill, pi: PostedHead, billRead: BillReadPostDto, userId: string): Promise<void> {
  const corrections = billRead.corrections ?? [];
  const json = JSON.stringify(corrections, (_k, v: unknown) => (typeof v === 'string' ? stripControlChars(v) : v));
  // the layout is logged only when it is one of this company's (a foreign or made-up id is logged as none)
  await db.$executeRaw`
    INSERT INTO purchase.pur_bill_read_log (pbr_company_id, pbr_branch_id, pbr_supplier_id, pbr_file_sha256, pbr_source, pbr_pages, pbr_layout_id,
                pbr_pi_id, pbr_pi_acc_year, pbr_fields_filled, pbr_cells_corrected, pbr_corrections, pbr_user_id, pbr_created_by)
    VALUES (${pi.company_id}::uuid, ${pi.branch_id}::uuid, ${pi.supplier_id}::uuid, ${billRead.fileSha256 ? billRead.fileSha256.toLowerCase() : null}, ${billRead.source}, ${billRead.pages}::smallint,
            (SELECT l.pbl_id FROM purchase.pur_bill_layout l WHERE l.pbl_id = ${billRead.layoutId ?? null}::uuid AND l.pbl_company_id = ${pi.company_id}::uuid),
            ${bill.piId}::uuid, ${bill.accYear}::bpchar, ${billRead.fieldsFilled}::int, ${corrections.length}::int,
            ${json.length <= BR_POST_LIMITS.correctionsBytes ? json : '[]'}::jsonb, ${userId}::uuid, ${userId})`;
}
