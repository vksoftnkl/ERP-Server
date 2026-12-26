import { Body, Controller, Get, Injectable, Post, Query, Version } from '@nestjs/common';
import { businessTodayFor } from '../../txn-date/business-day';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsDateString, IsInt, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, ValidateNested } from 'class-validator';
import { Prisma, type PurOrderItem } from '@prisma/client';
import { API_VERSION } from 'src/common/constants/api-version';
import { assertMenuRight, type MenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { AuditLogService } from 'src/modules/audit-log/audit-log.service';
import { calcPurchase, type CalcLineIn, type CalcOut } from '../common/purchase-calc';
import { loadPurchaseChargeMasters, purchaseChargeInput, type PurchaseChargeMaster } from '../common/purchase-charges';
import { poChargeRate, poFigures, poGoodsValue, poSavedTaxSplit, poSupplierTaxMode } from './purchase-order-figures';
import { poLineDue, poLineUsage, poUsedRowsSql, type PoLineUsed } from './purchase-order-free';
import { PurchaseChargeDto } from '../invoice/dto/save-purchase-invoice.dto';
import { loadPurchaseSettings } from '../common/purchase-settings';
import { pickableTermsId, termsOf } from '../terms/purchase-terms';
import { isPresentField } from 'src/common/utils/module-shared.utils';
import { PUR, purConflict, purNotFound, purRefuse, purRefuseMany, type PurErrorDetail } from '../common/purchase.errors';
import {
  allocateDocNumber, refuseDocNumberClash, refuseOtherBranchResave, otherBranchRefusals, D, isInterState, isoDate, jsonSafe, r2, unitNames, loadTaxRates, loadUnits, statusLog, assertSupplierOfCompany, supplierCompanyProblem, supplierRow, TxnStatusDocType, TxnStatusEvent, ZERO,
} from '../common/purchase-doc.helpers';
import { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { throwTxnDate } from 'src/modules/txn-date/txn-date.errors';
import { dayOf, docDateRefusals } from '../common/purchase-doc-dates';
import { assertNotUnknownSupplier } from '../common/purchase-unknown-supplier';
import { noStockError, readNoStockNames } from '../../stocks/posting/no-stock-guard';

/**
 * Purchase Order — menu 23 (plan §3.1). Posts nothing. "Post" CONFIRMS it (open
 * for GRNs / bills). Received / pending per line are DERIVED from the GRN and
 * bill lines whose src_* name it — never a counter (3.0 re-added qty on every save).
 *
 * DOC-01 (2026-10-28):
 *  - Amend: a confirmed PO is saved again in place — its line ids stay (GRN / bill
 *    lines point at them), po_revision_no + 1, the trail says AMENDED. A line may not
 *    drop below what has come in (received + short-closed), nor change its item / unit
 *    once anything came; a line that something came against cannot be removed.
 *    Since 2026-11-04 (PO-1, Q1 = a) a PO that any live GRN / bill line names — drafts too — is not amended at all
 *    (409 PUR_PO_CONVERTED; get: header.isConverted / convertedBy); the floor rules stay as a second guard.
 *  - Every save keeps the whole PO before and after (audit.audit_log, notes 89) —
 *    that is the revision history (GET /revisions).
 *  - Clone: a new draft with the lines of any PO. Merge: the PENDING of several
 *    confirmed POs of one supplier into one new draft; the sources are short-closed
 *    ("Merged into …") in the same transaction.
 *  - Approval (purchase.po_approval_above > 0): a PO confirmed above it waits
 *    (po_approval_status AWAITING) and feeds no GRN / bill until approved (OVERRIDE on
 *    menu 23); an amendment that raises the value above it asks again.
 *  - purchase.close_po_on_first_bill: closePosOnFirstBill(), called by the bill's post.
 *  - Txn date rule P2-2 (2026-12-12, plan §5.8 + Addendum 12-12 Q6): every save through saveIn (save / confirm / amend,
 *    clone, merge) judges header.docDate — NEW for a new PO or a draft, AMEND against the stored date for a confirmed one
 *    (stored company / branch / year). Cancel of a CONFIRMED PO: CANCEL on its date. A draft cancel, short-close and
 *    approve take no date check. Clone / merge default docDate to the business day; a clone's year, when toAccYear is not
 *    sent, is the one holding that date (Q2).
 */
export const PURCHASE_ORDER_MENU_ID = 23;
/** Txn date rule P2-2 — the field the date refusals name. */
export const PO_DATE_FIELD = { DOC: 'header.docDate' } as const;

export class PurchaseOrderLineDto {
  @ApiProperty() @IsInt() @Min(1) lineNo!: number;
  @ApiProperty() @IsUUID() itemId!: string;
  @ApiProperty() @IsUUID() uomId!: string;
  @ApiProperty() @IsNumber() @Min(0) qty!: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) freeQty?: number;
  @ApiProperty() @IsNumber() @Min(0) rate!: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() discPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() schPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsUUID() taxId?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() mrp?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() weight?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(250) remarks?: string;
  @ApiPropertyOptional({ description: 'The line being changed (pur_order_item.poi_id) — an amendment keeps it; blank = a new line.' })
  @IsOptional() @IsUUID() lineId?: string;
}
export class PurchaseOrderHeaderDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() poId?: string;
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty() @IsString() @MaxLength(9) accYear!: string;
  @ApiProperty() @IsUUID() deviceId!: string;
  @ApiProperty() @IsUUID() supplierId!: string;
  @ApiProperty() @IsDateString() docDate!: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() expectedDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() godownId?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) creditDays?: number;
  @ApiPropertyOptional({ description: 'purchase.pur_agent.pag_id (Agents master, menu 28). Omit / null = no agent.' }) @IsOptional() @IsUUID() agentId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(150) contact?: string;
  @ApiPropertyOptional({ description: 'The PO\'s own copy of the terms. Omitted: a newly picked termsId = that row\'s text; on an edit = keep the saved text.' }) @IsOptional() @IsString() termsText?: string;
  @ApiPropertyOptional({ nullable: true, description: 'purchase.pur_terms.pte_id (PO terms master, dropdown 73) the terms came from (get: header.poTermsId + termsName). Omit = keep the saved one; null = typed terms, no master row.' })
  @IsOptional() @IsUUID() termsId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) remarks?: string;
  @ApiPropertyOptional({ description: 'Confirm: the PO is open for GRNs and bills.' }) @IsOptional() @IsBoolean() post?: boolean;
  @ApiPropertyOptional({ description: 'Why a confirmed PO is amended (kept on the trail).' }) @IsOptional() @IsString() @MaxLength(250) amendReason?: string;
}
export class SavePurchaseOrderDto {
  @ApiProperty({ type: PurchaseOrderHeaderDto }) @ValidateNested() @Type(() => PurchaseOrderHeaderDto) header!: PurchaseOrderHeaderDto;
  @ApiProperty({ type: [PurchaseOrderLineDto] }) @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => PurchaseOrderLineDto) lines!: PurchaseOrderLineDto[];
  @ApiPropertyOptional({ type: [PurchaseChargeDto], description: 'CHG-07: estimated charges (freight, coolie …) — nothing posts. Spread on the lines as the bill spreads them (2026-11-02): a before-tax charge joins the line taxable (and its GST); after-tax and off-bill ones give each line its share and its landed cost. po_net_amt = the lines (taxable + GST); po_charges_amt = the rest (after-tax + their own GST + off-bill); the PO total is both. Payees are ignored on a PO. Every save replaces the set.' })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => PurchaseChargeDto) charges?: PurchaseChargeDto[];
}
export class PurchaseOrderRefDto {
  @ApiProperty() @IsUUID() poId!: string;
  @ApiProperty() @IsString() @MaxLength(9) accYear!: string;
}
export class PurchaseOrderReasonDto extends PurchaseOrderRefDto {
  @ApiProperty() @IsString() @MaxLength(250) reason!: string;
  @ApiPropertyOptional({ description: 'Short-close only these lines (poi_id); default every pending line.' }) @IsOptional() @IsArray() @IsUUID('all', { each: true }) lineIds?: string[];
}
export class PurchaseOrderApproveDto extends PurchaseOrderRefDto {
  @ApiPropertyOptional({ description: 'false = reject (reason required). Default approve.' }) @IsOptional() @IsBoolean() approve?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(250) reason?: string;
}
export class ClonePurchaseOrderDto extends PurchaseOrderRefDto {
  @ApiProperty() @IsUUID() deviceId!: string;
  @ApiPropertyOptional({ description: 'The new PO\'s year (default: the year holding docDate; txn date rule P2-2 Q2).' }) @IsOptional() @IsString() @MaxLength(9) toAccYear?: string;
  @ApiPropertyOptional({ description: 'Default: the shop\'s business day (send the working date).' }) @IsOptional() @IsDateString() docDate?: string;
}
export class MergeSourceDto {
  @ApiProperty() @IsUUID() poId!: string;
  @ApiProperty() @IsString() @MaxLength(9) accYear!: string;
}
export class MergePurchaseOrdersDto {
  @ApiProperty({ type: [MergeSourceDto] }) @IsArray() @ArrayMinSize(2) @ValidateNested({ each: true }) @Type(() => MergeSourceDto) sources!: MergeSourceDto[];
  @ApiProperty() @IsString() @MaxLength(9) accYear!: string;
  @ApiProperty() @IsUUID() deviceId!: string;
  @ApiPropertyOptional({ description: 'Default today.' }) @IsOptional() @IsDateString() docDate?: string;
}
export class PendingPoLinesQueryDto {
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty() @IsUUID() supplierId!: string;
}

type Db = Prisma.TransactionClient | PrismaService;
interface PoChargeEstimate {
  chgId: string; chgName: string; role: string | null; type: string; method: string; rate: Prisma.Decimal; amount: Prisma.Decimal; signedAmount: Prisma.Decimal;
  onBill: boolean; ledgerId: string; costAlloc: string | null; beforeTax: boolean; landingCost: boolean;
  /** Own GST — an after-tax, tax-applicable, on-bill charge only (as the bill). */
  taxApl: boolean; taxPct: Prisma.Decimal; cgst: Prisma.Decimal; sgst: Prisma.Decimal; igst: Prisma.Decimal;
}
const isoDay = (d: Date | string) => (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10);
/**
 * DOC-01 line status, derived (never stored): DONE = all came; SHORT_CLOSED = the rest closed; PART = some came; OPEN = nothing yet.
 * Batch B (22-12): the free pieces count too (`free`, purchase-order-free) — a line is DONE only when no free piece is due, a
 * free-only line (qty 0) closes when its free is in, and a line whose missing free was closed with a reason is SHORT_CLOSED.
 */
export function poLineStatus(qty: Prisma.Decimal, received: Prisma.Decimal, shortClosed: Prisma.Decimal,
                             free?: { ordered: Prisma.Decimal; received: Prisma.Decimal; pending: Prisma.Decimal; closedByReason: boolean }) {
  const due = free?.pending ?? ZERO;
  const freeCut = !!free?.closedByReason && free.received.lessThan(free.ordered);   // some free was given up, with a reason
  const paidIn = received.greaterThanOrEqualTo(qty), asked = qty.greaterThan(0) || !!free?.ordered.greaterThan(0);
  if (!due.greaterThan(0)) {
    if (paidIn && asked && !freeCut) return 'DONE';
    if ((shortClosed.greaterThan(0) || freeCut) && received.plus(shortClosed).greaterThanOrEqualTo(qty)) return 'SHORT_CLOSED';
  }
  if (received.greaterThan(0) || free?.received.greaterThan(0)) return 'PART';
  return 'OPEN';
}
/** The status the screen's chip shows — DRAFT / CANCELLED / AWAITING_APPROVAL / NOT_APPROVED / CONFIRMED / PART_RECEIVED / RECEIVED / CLOSED. */
export function poDocStatus(status: string, approval: string, lineStatuses: string[]) {
  if (status === 'CANCELLED') return 'CANCELLED';
  if (status === 'DRAFT') return 'DRAFT';
  if (approval === 'AWAITING') return 'AWAITING_APPROVAL';
  if (approval === 'REJECTED') return 'NOT_APPROVED';
  const open = lineStatuses.filter((x) => x === 'OPEN' || x === 'PART').length;
  if (!open) return lineStatuses.every((x) => x === 'DONE') ? 'RECEIVED' : 'CLOSED';
  return lineStatuses.some((x) => x !== 'OPEN') ? 'PART_RECEIVED' : 'CONFIRMED';
}
/**
 * PO approval (purchase.po_approval_above, 0 = off) — on the GOODS value only (user 2026-10-29): the lines' taxable +
 * GST with NO charge in it (poGoodsValue). The charges estimate (CHG-07) never counts towards approval — not even a
 * before-tax charge, which since 2026-11-02 sits inside the stored line taxable / po_net_amt. Confirming decides afresh;
 * an amendment keeps an approval unless the goods value rises (a rise asks again) or drops to the limit or below.
 */
export function poApprovalStatus(a: {
  limit: Prisma.Decimal; goods: { taxable: Prisma.Decimal; cgst: Prisma.Decimal; sgst: Prisma.Decimal; igst: Prisma.Decimal; cess: Prisma.Decimal };
  chargesEstimate: Prisma.Decimal; confirming: boolean; amending: boolean; current: string | null; currentGoodsValue: Prisma.Decimal | null;
}) {
  void a.chargesEstimate;   // deliberately not part of the basis
  const value = a.goods.taxable.plus(a.goods.cgst).plus(a.goods.sgst).plus(a.goods.igst).plus(a.goods.cess);
  const above = a.limit.greaterThan(0) && value.greaterThan(a.limit);
  let status = a.current ?? 'NOT_REQUIRED';
  if (a.confirming) status = above ? 'AWAITING' : 'NOT_REQUIRED';
  if (a.amending) {
    if (!above) status = 'NOT_REQUIRED';
    else if (status !== 'APPROVED' || value.greaterThan(a.currentGoodsValue ?? 0)) status = 'AWAITING';
  }
  return { status, value };
}
const PO_AUDIT = { screenName: 'purchase order', tableName: 'pur_order' } as const;

/** A PO's credit days can be 3650 at most (A3; po_credit_days is smallint, the screen's own cap). */
export const PO_CREDIT_DAYS_MAX = 3650;
const ddmmyyyy = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split('-'); return `${d}/${m}/${y}`; };

/**
 * PO rework §5.1 (B5, B6, B7, A3) — what /purchase/orders/save refuses before anything is read or written. /validate
 * runs none of them (it keeps answering figures while the operator types; the screen checks the same before it
 * sends, §6.5), nor do clone / merge (they copy saved lines). Every problem at once, the lines first (in line order),
 * then the header; field / code as the screen maps them (G7).
 */
export function poSaveProblems(dto: Pick<SavePurchaseOrderDto, 'header' | 'lines'>): PurErrorDetail[] {
  const problems: PurErrorDetail[] = [];
  dto.lines.forEach((l, i) => {
    if (D(l.qty).plus(D(l.freeQty)).lessThanOrEqualTo(0))
      problems.push({ field: `lines.${i}.qty`, code: PUR.PO_LINE_NO_QTY, message: `Line ${l.lineNo}: ordered and free are both 0` });
    if (l.discPct !== null && l.discPct !== undefined && D(l.discPct).greaterThan(100))
      problems.push({ field: `lines.${i}.discPct`, code: PUR.PO_DISC_OVER_100, message: `Line ${l.lineNo}: discount ${l.discPct} % is above 100` });
    if (l.schPct !== null && l.schPct !== undefined && D(l.schPct).greaterThan(100))
      problems.push({ field: `lines.${i}.schPct`, code: PUR.PO_DISC_OVER_100, message: `Line ${l.lineNo}: scheme ${l.schPct} % is above 100` });
  });
  const h = dto.header;
  // both are YYYY-MM-DD (IsDateString): compared as text, no Date (the IST session shifts a Date bound as timestamptz)
  if (h.expectedDate && h.docDate && h.expectedDate.slice(0, 10) < h.docDate.slice(0, 10))
    problems.push({ field: 'header.expectedDate', code: PUR.PO_EXPECTED_BEFORE_DATE,
                    message: `Expected ${ddmmyyyy(h.expectedDate)} is before the PO date ${ddmmyyyy(h.docDate)}` });
  if (h.creditDays !== null && h.creditDays !== undefined && h.creditDays > PO_CREDIT_DAYS_MAX)
    problems.push({ field: 'header.creditDays', code: PUR.PO_CREDIT_DAYS_MAX, message: `Credit days ${h.creditDays}: ${PO_CREDIT_DAYS_MAX} at most` });
  return problems;
}

/** A stored PO line's due figures (paid + free, its own unit). */
const lineDue = (l: PurOrderItem, used: Map<string, PoLineUsed>) =>
  poLineDue({ qty: l.poiQty, freeQty: l.poiFreeQty, factor: l.poiToBaseFactor, shortClosedQty: l.poiShortClosedQty, shortCloseReason: l.poiShortCloseReason }, used.get(l.poiId));

/**
 * PO-1 (plan 2026-11-04, Q1 = a): the GRNs / purchase bills whose lines name the PO — the documents `poLineUsage` reads
 * (not cancelled, not deleted, DRAFTS INCLUDED), any qty. Their numbers, newest first; none = the PO is not converted.
 */
export async function poConversions(tx: Db, poId: string) {
  const rows = await tx.$queryRaw<{ refno: string }[]>`
    SELECT refno FROM (
      SELECT DISTINCT g.grn_id AS id, g.grn_refno AS refno, g.grn_created_on AS made_on
        FROM purchase.pur_grn_item gri JOIN purchase.pur_grn g ON g.grn_id = gri.gri_grn_id AND g.grn_acc_year = gri.gri_acc_year
       WHERE gri.gri_src_doc_type = 'PURCHASE_ORDER' AND gri.gri_src_doc_id = ${poId}::uuid AND NOT gri.gri_is_deleted AND NOT g.grn_is_deleted AND g.grn_status <> 'CANCELLED'
      UNION ALL
      SELECT DISTINCT p.pi_id, p.pi_refno, p.pi_created_on
        FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
       WHERE pii.pii_src_doc_type = 'PURCHASE_ORDER' AND pii.pii_src_doc_id = ${poId}::uuid AND NOT pii.pii_is_deleted AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED'
    ) x ORDER BY made_on DESC, refno DESC`;
  return rows.map((r) => r.refno);
}

/** "GRN/…/00003" · "GRN/…/00003, PUR/…/00002" · "A, B, C and 2 more". */
export function conversionList(refnos: string[], max = 3) {
  const shown = refnos.slice(0, max).join(', ');
  return refnos.length > max ? `${shown} and ${refnos.length - max} more` : shown;
}

/** A PO waiting for approval (or refused) feeds no GRN / bill — called where a PO line is taken in. */
export async function assertPoApproved(tx: Db, poId: string) {
  const [po] = await tx.$queryRaw<{ po_refno: string; po_approval_status: string }[]>`
    SELECT po_refno, po_approval_status FROM purchase.pur_order WHERE po_id = ${poId}::uuid AND NOT po_is_deleted LIMIT 1`;
  if (po && (po.po_approval_status === 'AWAITING' || po.po_approval_status === 'REJECTED'))
    purConflict(`${po.po_refno} is ${po.po_approval_status === 'AWAITING' ? 'waiting for approval' : 'not approved'} — it cannot feed a GRN or a bill yet.`,
                'PUR_PO_NOT_APPROVED', 'lines.poItemId');
}

/** Short-close every pending line of a PO in this transaction — paid or free pieces due (the reason alone closes the free); returns how many lines it closed. */
async function shortCloseIn(tx: Prisma.TransactionClient, poId: string, accYear: string, reason: string, actor: string, lineIds?: string[]) {
  const used = await poLineUsage(tx, poId);
  const lines = await tx.purOrderItem.findMany({ where: { poiPoId: poId, poiAccYear: accYear, poiIsDeleted: false } });
  let closed = 0;
  for (const l of lines) {
    if (lineIds?.length && !lineIds.includes(l.poiId)) continue;
    const { pending, pendingFree } = lineDue(l, used);
    if (!pending.greaterThan(0) && !pendingFree.greaterThan(0)) continue;
    await tx.purOrderItem.update({ where: { poiId_poiAccYear: { poiId: l.poiId, poiAccYear: accYear } },
      data: { poiShortClosedQty: l.poiShortClosedQty.plus(pending), poiShortCloseReason: reason.slice(0, 250), poiModifiedBy: actor, poiModifiedOn: new Date() } });
    closed++;
  }
  return closed;
}

/**
 * purchase.close_po_on_first_bill — called by the purchase bill's post, in its transaction.
 * Each PO the bill draws on (its own PO lines, or the PO behind a GRN line it bills) that no
 * other posted bill has drawn on yet gets its unbilled rest short-closed. Returns notes for
 * the bill's answer.
 */
export async function closePosOnFirstBill(tx: Prisma.TransactionClient, a: { piId: string; accYear: string; companyId: string; branchId: string; refno: string; actor: string }) {
  const settings = await loadPurchaseSettings(tx, a.companyId, a.branchId);
  if (!settings.closePoOnFirstBill) return [] as { code: string; message: string; field: string }[];
  const pos = await tx.$queryRaw<{ po_id: string; po_acc_year: string; po_refno: string; po_company_id: string; po_branch_id: string; po_status: string }[]>`
    WITH mine AS (
      SELECT pii.pii_src_doc_id AS po_id FROM purchase.pur_invoice_item pii
       WHERE pii.pii_pi_id = ${a.piId}::uuid AND pii.pii_acc_year = ${a.accYear} AND pii.pii_src_doc_type = 'PURCHASE_ORDER' AND NOT pii.pii_is_deleted
      UNION
      SELECT gri.gri_src_doc_id FROM purchase.pur_invoice_item pii
        JOIN purchase.pur_grn_item gri ON gri.gri_id = pii.pii_src_item_id
       WHERE pii.pii_pi_id = ${a.piId}::uuid AND pii.pii_acc_year = ${a.accYear} AND pii.pii_src_doc_type = 'GRN' AND NOT pii.pii_is_deleted
         AND gri.gri_src_doc_type = 'PURCHASE_ORDER')
    SELECT po.po_id, po.po_acc_year, po.po_refno, po.po_company_id, po.po_branch_id, po.po_status
      FROM purchase.pur_order po JOIN mine ON mine.po_id = po.po_id
     WHERE po.po_status = 'POSTED' AND NOT po.po_is_deleted
       AND NOT EXISTS (
         SELECT 1 FROM purchase.pur_invoice p JOIN purchase.pur_invoice_item x ON x.pii_pi_id = p.pi_id AND x.pii_acc_year = p.pi_acc_year AND NOT x.pii_is_deleted
           LEFT JOIN purchase.pur_grn_item g2 ON x.pii_src_doc_type = 'GRN' AND g2.gri_id = x.pii_src_item_id
          WHERE p.pi_status = 'POSTED' AND NOT p.pi_is_deleted AND p.pi_id <> ${a.piId}::uuid
            AND ((x.pii_src_doc_type = 'PURCHASE_ORDER' AND x.pii_src_doc_id = po.po_id)
                 OR (g2.gri_src_doc_type = 'PURCHASE_ORDER' AND g2.gri_src_doc_id = po.po_id)))`;
  const notes: { code: string; message: string; field: string }[] = [];
  for (const po of pos) {
    const reason = `Closed on its first bill ${a.refno} (purchase.close_po_on_first_bill)`;
    const n = await shortCloseIn(tx, po.po_id, po.po_acc_year, reason, a.actor);
    if (!n) continue;
    await tx.purOrder.update({ where: { poId_poAccYear: { poId: po.po_id, poAccYear: po.po_acc_year } },
      data: { poIsShortClosed: true, poShortCloseReason: reason.slice(0, 250), poModifiedBy: a.actor, poModifiedOn: new Date() } });
    await statusLog(tx, { companyId: po.po_company_id, branchId: po.po_branch_id, accYear: po.po_acc_year, docType: TxnStatusDocType.PURCHASE_ORDER, docId: po.po_id,
      refno: po.po_refno, event: TxnStatusEvent.CLOSED, from: 'POSTED', to: 'POSTED', actor: a.actor, remarks: reason });
    notes.push({ code: 'PUR_PO_CLOSED_ON_FIRST_BILL', field: 'header', message: `${po.po_refno}: the rest (${n} line${n === 1 ? '' : 's'}) is short-closed — first bill of the PO.` });
  }
  return notes;
}

/** A row of the pending-lines query → what the route answers: the free due added, the working columns out; null = nothing due. */
export function pendingLineOf(row: Record<string, unknown>): Record<string, unknown> | null {
  const { usedPaid, usedFree, usedBefore, factor, closeReason, ...r } = row;
  const dec = (v: unknown) => D(v as Prisma.Decimal.Value | null);
  const due = poLineDue({ qty: dec(r.orderedQty), freeQty: dec(r.freeQty), factor: dec(factor ?? 1), shortClosedQty: dec(r.shortClosedQty), shortCloseReason: (closeReason as string | null) ?? null },
                        { paid: dec(usedPaid), free: dec(usedFree), paidBefore: dec(usedBefore) });
  const paidDue = dec(r.pendingQty).greaterThan(0);
  if (!paidDue && !due.pendingFree.greaterThan(0)) return null;
  return { ...r, ...(paidDue ? {} : { pendingQty: ZERO, pendingValue: ZERO }), freeQty: dec(r.freeQty), receivedFreeQty: due.receivedFree, pendingFreeQty: due.pendingFree };
}

@Injectable()
export class PurchaseOrderService {
  constructor(private readonly prisma: PrismaService, private readonly ctx: RequestContextService, private readonly audit: AuditLogService,
              private readonly txnDate: TxnDateService) {}

  private actor() {
    const u = this.ctx.getUserId();
    if (!u) purRefuse('No signed-in user on the request.', 'PUR_NO_USER', 'userId', 401);
    return u;
  }

  /**
   * The money of a PO as the server figures it — the same calc save uses, nothing written. ONE calcPurchase over the
   * lines AND the charges (user 2026-11-02, "full, like Sale Entry"): each charge with its master's real flags, built
   * where the bill builds them (common/purchase-charges). Everything ordered counts as received (received = ordered,
   * free = free, nothing damaged or short), so every line has a landed cost. The PO RATE is never changed: it stays the
   * rate a GRN / bill is judged against.
   */
  private async compute(tx: Prisma.TransactionClient | PrismaService, dto: SavePurchaseOrderDto) {
    const h = dto.header;
    const sup = await supplierRow(tx as Prisma.TransactionClient, h.supplierId);
    const inter = await isInterState(tx as Prisma.TransactionClient, h.branchId, sup);
    const units = await loadUnits(tx as Prisma.TransactionClient, dto.lines.map((l) => l.uomId));
    const problems = dto.lines.flatMap((l, i) => {
      const u = units.get(l.uomId);
      return !u || u.iuc_item_id !== l.itemId ? [{ field: `lines.${i}.uomId`, code: PUR.UNIT_NOT_FOUND, message: `Line ${l.lineNo}: unit not found for the item` }] : [];
    });
    if (problems.length) purRefuseMany(problems[0].message, problems);
    for (const l of dto.lines) if (!l.taxId) l.taxId = units.get(l.uomId)?.item_default_tax_id ?? undefined;
    const taxes = await loadTaxRates(tx as Prisma.TransactionClient, dto.lines.map((l) => l.taxId));
    const lineIns: CalcLineIn[] = dto.lines.map((l) => ({ key: String(l.lineNo), billedQty: l.qty, receivedQty: l.qty, damagedQty: 0, freeQty: l.freeQty ?? 0,
      rate: l.rate, discPct: l.discPct, schPct: l.schPct,
      gstPct: l.taxId ? taxes.get(l.taxId)?.tax_rate_perc ?? 0 : 0, toBaseFactor: units.get(l.uomId)!.iuc_to_base_factor, weight: l.weight ?? 0 }));
    const keyed = dto.charges ?? [];
    const masters = await loadPurchaseChargeMasters(tx, keyed.map((c) => c.chgId));
    const chgProblems = keyed.flatMap((c, i) => (masters.has(c.chgId) ? [] : [{ field: `charges.${i}.chgId`, code: PUR.CHARGE_NOT_FOUND, message: `Charge ${c.chgId} is not a purchase charge` }]));
    if (chgProblems.length) purRefuseMany(chgProblems[0].message, chgProblems);
    // B17: a composition / unregistered supplier → no GST on any line or charge (as the Purchase Entry bills them)
    const taxMode = poSupplierTaxMode(sup.sup_gst_type);
    // payees are not taken on a PO (nothing posts from it): the charge's own ledger stands
    const calc = calcPurchase({ interState: inter, supplierTaxMode: taxMode, roundOffStep: 0, lines: lineIns,
                                charges: keyed.map((c, i) => purchaseChargeInput(masters.get(c.chgId)!, { rate: c.rate, amount: c.amount }, String(i))) });
    const figures = poFigures(calc, dto.lines);
    const charges = this.chargeRows(keyed, masters, calc);
    const agent = await this.agentOf(tx, dto.header.agentId, dto.header.companyId);
    return { sup, units, inter, taxMode, lineIns, calc, figures, charges, agent };
  }

  /** The PO's agent (pur_agent.pag_id = his ledger), checked like the bill's. */
  private async agentOf(db: Db, agentId: string | null | undefined, companyId: string) {
    if (!agentId) return null;
    const [a] = await db.$queryRaw<{ pag_id: string; pag_name: string; pag_is_active: boolean; pag_company_id: string | null }[]>`
      SELECT pag_id, pag_name, pag_is_active, pag_company_id FROM purchase.pur_agent WHERE pag_id = ${agentId}::uuid AND NOT pag_is_deleted`;
    if (!a || (a.pag_company_id && a.pag_company_id !== companyId)) purNotFound(`Agent ${agentId} not found`, 'PUR_AGENT_NOT_FOUND', 'header.agentId');
    if (!a.pag_is_active) purRefuse(`Agent ${a.pag_name} is inactive.`, 'PUR_AGENT_INACTIVE', 'header.agentId');
    return { id: a.pag_id, name: a.pag_name };
  }

  /**
   * CHG-07 — one estimate row per keyed charge: its amount by the master's method (fixed / % / per qty / weight), its own
   * GST, the master's flags. The PO's one calc has already spread it on the lines; nothing is posted from it.
   */
  private chargeRows(keyed: PurchaseChargeDto[], masters: Map<string, PurchaseChargeMaster>, calc: CalcOut): PoChargeEstimate[] {
    return keyed.map((c, i) => {
      const m = masters.get(c.chgId)!;
      const out = calc.charges[i];
      const amount = out.amount.abs();
      const signed = m.chg_type === 'DEDUCT' ? amount.negated() : amount;
      const taxed = !out.cgst.plus(out.sgst).plus(out.igst).isZero();
      // B18: a typed amount with no rate keeps rate 0 (poChargeRate)
      return { chgId: c.chgId, chgName: m.chg_name, role: m.chg_role, type: m.chg_type, method: m.chg_method, rate: poChargeRate(c, m.chg_default_rate),
               amount, signedAmount: signed, onBill: m.chg_on_bill, ledgerId: m.chg_ledger_code, costAlloc: m.chg_cost_alloc, beforeTax: m.chg_before_tax, landingCost: m.chg_landing_cost,
               taxApl: m.chg_tax_apl, taxPct: taxed ? D(m.tax_rate_perc) : ZERO, cgst: out.cgst, sgst: out.sgst, igst: out.igst };
    });
  }

  async preview(dto: SavePurchaseOrderDto) {
    const h = dto.header;
    // owner 16-12 (A): a stored PO of another company / branch is the save's 409 PUR_DOC_OTHER_BRANCH — the one refusal
    // /validate lists (refusals[]: REFUSE entries, field "request", params {doc, branch}); empty for a new PO and for its own branch.
    // The §5.1 checks stay save-only (the screen checks them before it sends).
    const stored = h.poId
      ? await this.prisma.purOrder.findFirst({ where: { poId: h.poId, poAccYear: h.accYear, poIsDeleted: false }, select: { poCompanyId: true, poBranchId: true, poRefno: true } })
      : null;
    const refusals = await otherBranchRefusals(this.prisma as unknown as Prisma.TransactionClient,
                                               stored && { companyId: stored.poCompanyId, branchId: stored.poBranchId, refno: stored.poRefno }, h);
    const { figures, charges, agent, taxMode } = await this.compute(this.prisma, dto);
    const t = figures.totals;
    return jsonSafe({
      header: { agentId: agent?.id ?? null, agentName: agent?.name ?? null, taxMode },
      lines: figures.lines.map((o) => ({ key: o.key, gross: o.gross, discAmt: o.discAmt, taxable: o.taxable, gstPct: o.gstPct, tax: o.tax, total: o.total,
        netGross: o.netGross, chrgBeforeTax: o.chrgBeforeTax, chrgAfterTax: o.chrgAfterTax, offbillShare: o.offbillShare, amount: o.amount,
        landedValue: o.landedValue, landedCost: o.landedCost, landedCostIncl: o.landedCostIncl })),
      charges: charges.map((c) => ({ chgId: c.chgId, chgName: c.chgName, role: c.role, type: c.type, method: c.method, rate: c.rate.toString(),
        amount: c.amount.toFixed(2), signedAmount: c.signedAmount.toFixed(2), onBill: c.onBill, ledgerId: c.ledgerId, costAlloc: c.costAlloc,
        beforeTax: c.beforeTax, landingCost: c.landingCost, taxPct: c.taxPct.toString(), tax: c.cgst.plus(c.sgst).plus(c.igst).toFixed(2) })),
      totals: { gross: t.gross, taxable: t.taxable, tax: t.tax, net: t.net,
                // C21 / C23: the lines' GST split, Σ = tax (a charge's own GST stays in chargeTax)
                cgst: t.cgst.toFixed(2), sgst: t.sgst.toFixed(2), igst: t.igst.toFixed(2), cess: t.cess.toFixed(2),
                lines: dto.lines.length, orderedValue: t.net.toFixed(2), chargesEstimate: t.chargesEstimate.toFixed(2), poTotal: t.poTotal.toFixed(2),
                netGross: t.netGross.toFixed(2), chrgBeforeTax: t.chrgBeforeTax.toFixed(2), chrgAfterTax: t.chrgAfterTax.toFixed(2), chargeTax: t.chargeTax.toFixed(2),
                offbill: t.offbill.toFixed(2), chargesTotal: t.chargesTotal.toFixed(2), amount: t.amount.toFixed(2), landedValue: t.landedValue.toFixed(2) },
      refusals,
    });
  }

  async save(dto: SavePurchaseOrderDto) {
    const actor = this.actor();
    // §5.1: the save's own refusals (B5 / B6 / B7 / A3), all at once, before any read or write
    const problems = poSaveProblems(dto);
    if (problems.length) purRefuseMany(problems[0].message, problems);
    const id = await this.prisma.$transaction(async (tx) => this.saveIn(tx, dto, actor), { timeout: 60000, maxWait: 10000 }).catch(refuseDocNumberClash);
    return this.get(id, dto.header.accYear);
  }

  /** The save, inside a transaction — create / edit a draft, confirm, or amend a confirmed PO. */
  async saveIn(tx: Prisma.TransactionClient, dto: SavePurchaseOrderDto, actor: string, opts: { auditNote?: string } = {}) {
    const h = dto.header;
    const { sup, units, inter, taxMode, lineIns, calc, figures, charges, agent } = await this.compute(tx, dto);
    // D5 (user 2026-12-02): another company's supplier is refused on a save, a confirm and an amend (also clone / merge,
    // which save through here); /validate keeps answering figures
    const otherCompany = supplierCompanyProblem(sup, h.companyId);
    if (otherCompany) purRefuse(otherCompany.message, otherCompany.code, otherCompany.field);
    // Pending GRNs S-F (N4): the placeholder supplier (SUPPLIER NOT KNOWN) has no POs — save, confirm, amend, clone, merge
    await assertNotUnknownSupplier(tx, [{ id: h.supplierId, field: 'header.supplierId' }]);
    // Meat shop step 5: an item with no stock of its own is never bought — a PO posts no stock, so it is judged here
    const noStock = await readNoStockNames(tx, dto.lines.map((l) => l.itemId));
    const keyed = dto.lines.flatMap((l, i) => {
      const n = noStock.get(l.itemId);
      return n ? [{ ...noStockError({ lineNo: l.lineNo, ...n }), field: `lines.${i}.itemId` }] : [];
    });
    if (keyed.length) purRefuseMany(keyed.map((e) => e.message).join('; '), keyed);
    let poId = h.poId ?? null;
    let slno: bigint, refno: string, isNew = false;
    let cur: Awaited<ReturnType<typeof tx.purOrder.findFirst>> = null;
    let before: unknown = null;
    if (poId) {
      // lock the PO row FIRST, then read it: two saves of one PO queue up, and the status / stored date the amend rule and the
      // txn date check use are the ones after the other save committed (review 12-12 S1 — a draft save queued behind a
      // confirm must be judged AMEND, not NEW)
      await tx.$executeRaw`SELECT 1 FROM purchase.pur_order WHERE po_id = ${poId}::uuid AND po_acc_year = ${h.accYear} FOR UPDATE`;
      cur = await tx.purOrder.findFirst({ where: { poId, poAccYear: h.accYear, poIsDeleted: false } });
      if (!cur) purNotFound(`Purchase order ${poId} not found`);
      if (cur.poStatus === 'CANCELLED') purConflict(`${cur.poRefno} is cancelled.`, PUR.NOT_DRAFT, 'poId');
      // owner 16-12 (A): a draft re-save / confirm / amend stays in the PO's own company / branch: another one is 409
      // PUR_DOC_OTHER_BRANCH, never a move (clone / merge make a new PO and are not judged)
      await refuseOtherBranchResave(tx, { companyId: cur.poCompanyId, branchId: cur.poBranchId, refno: cur.poRefno }, h);
      before = await this.getDoc(tx, poId, h.accYear);
      slno = cur.poSlno; refno = cur.poRefno;
    } else {
      ({ slno, refno } = await allocateDocNumber(tx, 'PO', h.companyId, h.branchId, h.accYear, h.deviceId));
      isNew = true;
    }
    const amending = cur?.poStatus === 'POSTED';
    // PO-1 (Q1 = a, user 2026-11-04): a confirmed PO that any live GRN / bill line names (drafts too) is not amended —
    // short-close what is pending, or raise a new PO. Before any write; the floor checks below stay as a second guard.
    if (amending) {
      const used = await poConversions(tx, poId!);
      if (used.length)
        purConflict(`${refno} has ${conversionList(used)} against it — it can't be amended. Short-close what is pending, or make a new PO.`,
                    'PUR_PO_CONVERTED', 'poId');
    }
    // txn date rule P2-2: header.docDate — NEW (a new PO, a draft re-save, clone, merge) or AMEND against the stored date of a
    // confirmed PO, under the stored company / branch / year; one 422 before anything is written (a new PO's number rolls back)
    {
      const stored = amending ? isoDate(cur!.poDocDate) : null;
      const refusals = await docDateRefusals(this.txnDate, tx, {
        companyId: cur?.poCompanyId ?? h.companyId, branchId: cur?.poBranchId ?? h.branchId, accYear: cur ? cur.poAccYear.trim() : h.accYear, userId: actor,
        docDate: h.docDate.slice(0, 10), docField: PO_DATE_FIELD.DOC, mode: amending ? 'AMEND' : 'NEW', storedDate: stored,
      });
      if (refusals.length) throwTxnDate(refusals);
    }
    // po_net_amt = the lines (taxable + GST; a before-tax charge sits inside); po_charges_amt = the rest of the estimate
    // (after-tax charges + their own GST + off-bill) — net + charges = the PO total, nothing counted twice (purchase-order-figures)
    const { tax, net, chargesEstimate } = figures.totals;
    const confirming = !amending && !!h.post;
    // approval: purchase.po_approval_above (0 = off)
    const settings = await loadPurchaseSettings(tx, h.companyId, h.branchId);
    const limit = D(settings.poApprovalAbove ?? 0);
    // the basis is the goods alone (no charge), now and as last saved — po_net_amt holds a before-tax charge since 2026-11-02.
    // B17: both on the supplier's tax mode, so a PO saved with GST before B17 is compared like for like when amended
    const storedGoods = amending
      ? poGoodsValue((await tx.purOrderItem.findMany({ where: { poiPoId: poId!, poiAccYear: h.accYear, poiIsDeleted: false } }))
          .map((l) => ({ key: l.poiId, billedQty: l.poiQty, rate: l.poiRate, discPct: l.poiDiscPct, schPct: l.poiSchPct, gstPct: l.poiGstPct })), inter, taxMode)
      : null;
    const { status: approval, value: goodsValue } = poApprovalStatus({ limit, goods: poGoodsValue(lineIns, inter, taxMode), chargesEstimate, confirming, amending,
                                        current: cur?.poApprovalStatus ?? null, currentGoodsValue: storedGoods?.value ?? null });
    // PO terms master row (dropdown 73): a new pick must be live, active, shared or this company's; the row the PO already
    // names is kept as is (switched off or deleted since: the PO has its own copy of the text — review 2026-10-29)
    const keepTerms = !!cur && !!h.termsId && h.termsId === cur.poTermsId;
    const terms = h.termsId ? await termsOf(tx, h.termsId, h.companyId, 'header.termsId', { keep: keepTerms }) : null;
    // the text: typed = that; a new pick with none typed = the row's text; else absent = keep (an edit) / none (a new PO)
    const termsText = isPresentField(h, 'termsText') ? (h.termsText ?? null) : terms && !keepTerms ? terms.text : cur ? undefined : null;
    const data = {
      // the device stays the one that numbered it (its code is in the refno; ux_po_device_slno is per device), as on the GRN
      poCompanyId: h.companyId, poBranchId: h.branchId, poAccYear: h.accYear, poDeviceId: cur?.poDeviceId ?? h.deviceId, poSlno: slno, poRefno: refno,
      poDocDate: new Date(`${h.docDate}T00:00:00Z`), poSupplierId: h.supplierId, poExpectedDate: h.expectedDate ? new Date(`${h.expectedDate}T00:00:00Z`) : null,
      poDeliverGodownId: h.godownId ?? null, poAgentId: agent?.id ?? null, poContact: h.contact ?? null, poCreditDays: h.creditDays ?? sup.sup_credit_days ?? null,
      ...(termsText !== undefined ? { poTermsText: termsText } : {}), ...(h.termsId !== undefined ? { poTermsId: h.termsId } : {}), poGrossAmt: calc.gross, poTaxableAmt: calc.taxable, poTaxAmt: tax, poChargesAmt: chargesEstimate, poNetAmt: net,
      poRemarks: h.remarks ?? null, poStatus: amending ? 'POSTED' : h.post ? 'POSTED' : 'DRAFT', poApprovalStatus: approval,
    };
    if (amending && cur!.poSupplierId !== h.supplierId) {
      const used0 = await poLineUsage(tx, poId!);
      if ([...used0.values()].some((u) => u.paid.greaterThan(0) || u.free.greaterThan(0))) purConflict(`${refno}: goods came from this supplier — the supplier cannot change now.`, PUR.NOT_DRAFT, 'header.supplierId');
    }
    if (isNew) poId = (await tx.purOrder.create({ data: { ...data, poCreatedBy: actor }, select: { poId: true } })).poId;
    else await tx.purOrder.update({ where: { poId_poAccYear: { poId: poId!, poAccYear: h.accYear } },
      data: { ...data, poModifiedBy: actor, poModifiedOn: new Date(), ...(amending ? { poRevisionNo: { increment: 1 } } : {}) } });

    const lineData = (i: number) => {
      const l = dto.lines[i], o = calc.lines[i], u = units.get(l.uomId)!;
      return {
        poiLineNo: l.lineNo, poiItemId: l.itemId, poiUomId: l.uomId, poiBaseUomId: u.base_iuc_id, poiToBaseFactor: u.iuc_to_base_factor, poiHsnCode: u.item_hsn_code,
        poiWeight: l.weight ?? null, poiQty: D(l.qty), poiFreeQty: D(l.freeQty), poiRate: D(l.rate), poiDiscPct: D(l.discPct), poiDiscAmt: o.discAmt,
        poiSchPct: D(l.schPct), poiSchAmt: o.schAmt, poiChrgBeforeTax: o.chrgBeforeTax, poiChrgAfterTax: o.chrgAfterTax, poiGrossAmt: o.gross, poiTaxableAmt: o.taxable, poiTaxId: l.taxId ?? null, poiGstPct: o.gstPct,
        poiCgstAmt: o.cgst, poiSgstAmt: o.sgst, poiIgstAmt: o.igst, poiCessAmt: o.cess, poiTotalAmt: o.total, poiMrp: l.mrp ?? null,
        poiRemarks: l.remarks ?? null,
      };
    };
    if (!amending) {
      if (!isNew) await tx.purOrderItem.deleteMany({ where: { poiPoId: poId!, poiAccYear: h.accYear } });
      for (let i = 0; i < dto.lines.length; i++)
        await tx.purOrderItem.create({ data: { ...lineData(i), poiPoId: poId!, poiCompanyId: h.companyId, poiBranchId: h.branchId, poiAccYear: h.accYear, poiCreatedBy: actor } });
    } else {
      // DOC-01 amendment: lines kept by id — GRN / bill lines point at them
      const used = await poLineUsage(tx, poId!);
      const existing = await tx.purOrderItem.findMany({ where: { poiPoId: poId!, poiAccYear: h.accYear, poiIsDeleted: false } });
      const byId = new Map(existing.map((e) => [e.poiId, e]));
      const kept = new Set<string>();
      const problems: { field: string; code: string; message: string }[] = [];
      for (let i = 0; i < dto.lines.length; i++) {
        const l = dto.lines[i];
        const e = l.lineId ? byId.get(l.lineId) : undefined;
        if (l.lineId && !e) { problems.push({ field: `lines.${i}.lineId`, code: PUR.NOT_FOUND, message: `Line ${l.lineNo}: not a line of ${refno}` }); continue; }
        if (!e) continue;
        kept.add(e.poiId);
        const f = e.poiToBaseFactor.isZero() ? D(1) : e.poiToBaseFactor;
        const came = D(used.get(e.poiId)?.paid).dividedBy(f);
        // batch B: free pieces that came count too — a GRN / bill line of the old item points at this line
        if ((came.greaterThan(0) || D(used.get(e.poiId)?.free).greaterThan(0)) && (e.poiItemId !== l.itemId || e.poiUomId !== l.uomId))
          problems.push({ field: `lines.${i}.itemId`, code: PUR.QTY_INVALID, message: `Line ${l.lineNo}: goods came against it — its item and unit cannot change` });
        const floor = came.plus(e.poiShortClosedQty);
        if (D(l.qty).lessThan(floor))
          problems.push({ field: `lines.${i}.qty`, code: PUR.QTY_INVALID, message: `Line ${l.lineNo}: ${floor.toDecimalPlaces(3)} already received / closed — the qty cannot go below it` });
      }
      for (const e of existing) {
        if (kept.has(e.poiId)) continue;
        if (D(used.get(e.poiId)?.paid).plus(D(used.get(e.poiId)?.free)).greaterThan(0))
          problems.push({ field: 'lines', code: PUR.QTY_INVALID, message: `Line ${e.poiLineNo}: goods came against it — it cannot be removed (short-close it instead)` });
      }
      if (problems.length) purRefuseMany(problems[0].message, problems);
      for (const e of existing) if (!kept.has(e.poiId)) await tx.purOrderItem.delete({ where: { poiId_poiAccYear: { poiId: e.poiId, poiAccYear: h.accYear } } });
      for (let i = 0; i < dto.lines.length; i++) {
        const l = dto.lines[i];
        if (l.lineId) await tx.purOrderItem.update({ where: { poiId_poiAccYear: { poiId: l.lineId, poiAccYear: h.accYear } }, data: { ...lineData(i), poiModifiedBy: actor, poiModifiedOn: new Date() } });
        else await tx.purOrderItem.create({ data: { ...lineData(i), poiPoId: poId!, poiCompanyId: h.companyId, poiBranchId: h.branchId, poiAccYear: h.accYear, poiCreatedBy: actor } });
      }
    }
    // CHG-07: the estimated charges — the set is replaced on every save (nothing posts from them)
    await tx.$executeRaw`DELETE FROM public.txn_charge_detail WHERE cd_doc_type = 'PURCHASE_ORDER' AND cd_doc_id = ${poId}::uuid AND cd_acc_year = ${h.accYear}::bpchar`;
    let n = 0;
    for (const c of charges) {
      await tx.$executeRaw`
        INSERT INTO public.txn_charge_detail (cd_doc_type, cd_doc_id, cd_slno, cd_comp_id, cd_branch_id, cd_acc_year, cd_voucher_no,
          cd_chg_id, cd_chg_name, cd_role, cd_method, cd_type, cd_apply_on, cd_ledger_code, cd_landing_cost, cd_cost_alloc, cd_before_tax, cd_tax_apl, cd_sep_post,
          cd_rate, cd_amount, cd_tax_perc, cd_cgst_amt, cd_sgst_amt, cd_igst_amt, cd_net_amt, cd_on_bill, cd_remarks, cd_created_by)
        VALUES ('PURCHASE_ORDER', ${poId}::uuid, ${++n}::int, ${h.companyId}::uuid, ${h.branchId}::uuid, ${h.accYear}::bpchar, ${slno}::bigint,
          ${c.chgId}::uuid, ${c.chgName}, ${c.role}, ${c.method}, ${c.type}, ${c.costAlloc ?? 'VALUE'}, ${c.ledgerId}::uuid, ${c.landingCost}, ${c.costAlloc}, ${c.beforeTax}, ${c.taxApl}, false,
          ${c.rate}::numeric, ${c.amount}::numeric, ${c.taxPct}::numeric, ${c.cgst}::numeric, ${c.sgst}::numeric, ${c.igst}::numeric, ${c.amount}::numeric, ${c.onBill}, 'estimate', ${actor})`;
    }
    const log = (event: TxnStatusEvent, from: string | null, to: string, remarks?: string) =>
      statusLog(tx, { companyId: h.companyId, branchId: h.branchId, accYear: h.accYear, docType: TxnStatusDocType.PURCHASE_ORDER, docId: poId!, refno, event, from, to, actor, deviceId: h.deviceId, remarks });
    if (isNew) await log(TxnStatusEvent.CREATED, null, 'DRAFT', opts.auditNote);
    if (confirming) await log(TxnStatusEvent.POSTED, 'DRAFT', 'POSTED');
    if (amending) await log(TxnStatusEvent.AMENDED, 'POSTED', 'POSTED', `Revision ${(cur!.poRevisionNo ?? 1) + 1}${h.amendReason ? `: ${h.amendReason}` : ''}`.slice(0, 250));
    if ((confirming || amending) && approval === 'AWAITING' && cur?.poApprovalStatus !== 'AWAITING')
      await log(TxnStatusEvent.SUBMITTED, 'POSTED', 'POSTED', `Waiting for approval — PO value ${goodsValue.toFixed(2)} is above ${limit.toFixed(2)}`);
    // notes 89: the whole PO before / after this save — the revision history
    const after = await this.getDoc(tx, poId!, h.accYear);
    await this.audit.logDocumentRevision({ ...PO_AUDIT, docId: poId!, displayName: refno, before, after, userId: actor, branchId: h.branchId, deviceId: h.deviceId,
      notes: opts.auditNote ?? (amending ? `Amended (revision ${(cur!.poRevisionNo ?? 1) + 1})${h.amendReason ? ` — ${h.amendReason}` : ''}` : isNew ? 'Created' : 'Saved') + (confirming ? ' and confirmed' : '') }, tx);
    return poId!;
  }

  /** /get: the document (getDoc) + per-line context the screen shows beside it (last rate, stock, reorder) — kept out of
   *  getDoc so the revision snapshots (audit before / after) do not change when only the stock did. The same goes for
   *  header.isConverted / convertedBy (PO-1: a GRN or bill names the PO, drafts too — the amend lock; ≤ 3 numbers, newest first). */
  async get(poId: string, accYear: string) {
    const doc = await this.getDoc(this.prisma, poId, accYear) as unknown as { header: Record<string, unknown>; lines: Record<string, unknown>[]; totals: Record<string, unknown> };
    const [ctx, conv, sup] = await Promise.all([
      this.lineContext(this.prisma, String(doc.header.poCompanyId), String(doc.header.poBranchId), (doc.header.poDeliverGodownId as string | null) ?? null,
        doc.lines.map((l) => ({ id: String(l.poiId), itemId: String(l.poiItemId), factor: D(l.poiToBaseFactor as string) }))),
      poConversions(this.prisma, poId),
      this.prisma.$queryRaw<{ sup_gst_type: string | null }[]>`SELECT sup_gst_type FROM purchase.suppliers WHERE sup_id = ${String(doc.header.poSupplierId)}::uuid`,
    ]);
    // B17 taxMode: the supplier's footing now — what a save / an amendment applies. The figures are the PO's as saved:
    // a PO saved before B17 keeps its GST (Q15) even when taxMode now says COMPOSITION / UNREGISTERED.
    const header: Record<string, unknown> = { ...doc.header, isConverted: conv.length > 0, convertedBy: conv.slice(0, 3), taxMode: poSupplierTaxMode(sup[0]?.sup_gst_type) };
    return jsonSafe({ ...doc, header,
                      lines: doc.lines.map((l) => ({ ...l, ...ctx.get(String(l.poiId)) })),
                      // C21 / C23: the saved lines' GST split (Σ = header.poTaxAmt)
                      totals: { ...doc.totals, ...poSavedTaxSplit(doc.lines) } });
  }

  /**
   * Per line, in the line's unit: the item's last posted purchase-bill rate in the company (any supplier — what the
   * Last rate column shows), SALEABLE stock on hand at the branch, and the branch's reorder level / qty (item card,
   * inventory.item_reorders: the PO's godown row before the any-godown row).
   */
  private async lineContext(db: Db, companyId: string, branchId: string, godownId: string | null, lines: { id: string; itemId: string; factor: Prisma.Decimal }[]) {
    const out = new Map<string, Record<string, unknown>>();
    const items = [...new Set(lines.map((l) => l.itemId))];
    if (!items.length) return out;
    const [last, stock, reorder] = await Promise.all([
      db.$queryRaw<{ item_id: string; refno: string; doc_date: Date; rate_base: Prisma.Decimal | null }[]>`
        SELECT DISTINCT ON (pii.pii_item_id) pii.pii_item_id AS item_id, pi.pi_refno AS refno, pi.pi_doc_date AS doc_date,
               pii.pii_rate / NULLIF(pii.pii_to_base_factor, 0) AS rate_base
          FROM purchase.pur_invoice_item pii
          JOIN purchase.pur_invoice pi ON pi.pi_id = pii.pii_pi_id AND pi.pi_acc_year = pii.pii_acc_year
         WHERE pi.pi_company_id = ${companyId}::uuid AND pii.pii_item_id = ANY(${items}::uuid[])
           AND pi.pi_status = 'POSTED' AND NOT pi.pi_is_deleted AND NOT pii.pii_is_deleted AND pii.pii_billed_qty > 0
         ORDER BY pii.pii_item_id, pi.pi_doc_date DESC, pi.pi_created_on DESC`,
      db.$queryRaw<{ item_id: string; q: Prisma.Decimal | null }[]>`
        SELECT sbl_item_id AS item_id, SUM(sbl_on_hand_qty) AS q FROM stock.stock_balance
         WHERE sbl_company_id = ${companyId}::uuid AND sbl_branch_id = ${branchId}::uuid AND sbl_item_id = ANY(${items}::uuid[])
           AND sbl_bucket = 'SALEABLE' AND NOT sbl_is_deleted GROUP BY 1`,
      db.$queryRaw<{ item_id: string; level: Prisma.Decimal | null; qty: Prisma.Decimal | null; factor: Prisma.Decimal | null }[]>`
        SELECT DISTINCT ON (ir.ir_item_id) ir.ir_item_id AS item_id, ir.ir_reorder_level AS level, ir.ir_reorder_qty AS qty, iuc.iuc_to_base_factor AS factor
          FROM inventory.item_reorders ir LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = ir.ir_uc_unit_id
         WHERE ir.ir_branch_id = ${branchId}::uuid AND ir.ir_item_id = ANY(${items}::uuid[]) AND ir.ir_is_active AND NOT ir.ir_is_deleted
           AND (ir.ir_godown_id IS NULL OR ir.ir_godown_id = ${godownId}::uuid)
         ORDER BY ir.ir_item_id, (ir.ir_godown_id IS NOT NULL) DESC, ir.ir_modified_on DESC NULLS LAST`,
    ]);
    const lastBy = new Map(last.map((r) => [r.item_id, r])), stockBy = new Map(stock.map((r) => [r.item_id, D(r.q)])), roBy = new Map(reorder.map((r) => [r.item_id, r]));
    const inUnit = (base: Prisma.Decimal, f: Prisma.Decimal) => (f.isZero() ? base : base.dividedBy(f)).toDecimalPlaces(3).toString();
    for (const l of lines) {
      const lr = lastBy.get(l.itemId), ro = roBy.get(l.itemId);
      const roF = D(ro?.factor ?? 1);
      out.set(l.id, {
        lastRate: lr?.rate_base != null ? D(lr.rate_base).times(l.factor).toDecimalPlaces(2).toFixed(2) : null, lastRateRefno: lr?.refno ?? null,
        lastRateDate: lr ? isoDay(lr.doc_date) : null,
        stockQty: inUnit(stockBy.get(l.itemId) ?? ZERO, l.factor),
        reorderLevel: ro?.level != null ? inUnit(D(ro.level).times(roF), l.factor) : null,
        reorderQty: ro?.qty != null ? inUnit(D(ro.qty).times(roF), l.factor) : null,
      });
    }
    return out;
  }

  /** A PO in the /get shape, from any client (a save reads it inside its transaction for the audit snapshot). */
  private async getDoc(db: Db, poId: string, accYear: string) {
    const header = await db.purOrder.findFirst({ where: { poId, poAccYear: accYear, poIsDeleted: false } });
    if (!header) purNotFound(`Purchase order ${poId} not found`);
    const lines = await db.purOrderItem.findMany({ where: { poiPoId: poId, poiAccYear: accYear, poiIsDeleted: false }, orderBy: { poiLineNo: 'asc' } });
    const used = await poLineUsage(db, poId);
    const [sup] = await db.$queryRaw<{ sup_name: string }[]>`SELECT sup_name FROM purchase.suppliers WHERE sup_id = ${header.poSupplierId}::uuid`;
    const names = await unitNames(db as never, lines.map((l) => l.poiUomId));
    // approval: who / when, from the trail (no columns of its own)
    const [appr] = header.poApprovalStatus === 'APPROVED' || header.poApprovalStatus === 'REJECTED' ? await db.$queryRaw<{ by: string | null; on: Date; remarks: string | null }[]>`
      SELECT COALESCE(u.usr_login_name, t.tsl_changed_by::text) AS by, t.tsl_changed_on AS on, t.tsl_remarks AS remarks
        FROM public.txn_status_log t LEFT JOIN public.user_master u ON u.usr_id = t.tsl_changed_by
       WHERE t.tsl_src_doc_id = ${poId}::uuid AND t.tsl_event IN ('APPROVED', 'REJECTED') AND NOT t.tsl_is_deleted
       ORDER BY t.tsl_seq_no DESC LIMIT 1` : [];
    // the last amendment's reason ("Revision 2: qty raised on line 4"), the deliver-to godown and agent names
    const [amend] = await db.$queryRaw<{ remarks: string | null }[]>`
      SELECT t.tsl_remarks AS remarks FROM public.txn_status_log t
       WHERE t.tsl_src_doc_id = ${poId}::uuid AND t.tsl_event = 'AMENDED' AND NOT t.tsl_is_deleted ORDER BY t.tsl_seq_no DESC LIMIT 1`;
    const [names2] = await db.$queryRaw<{ godown: string | null; agent: string | null; terms: string | null }[]>`
      SELECT (SELECT gdl_name FROM inventory.godown_locations WHERE gdl_id = ${header.poDeliverGodownId}::uuid) AS godown,
             (SELECT pag_name FROM purchase.pur_agent WHERE pag_id = ${header.poAgentId}::uuid) AS agent,
             (SELECT pte_name FROM purchase.pur_terms WHERE pte_id = ${header.poTermsId}::uuid) AS terms`;
    const charges = await db.$queryRaw<Record<string, unknown>[]>`
      SELECT cd_id AS "cdId", cd_slno AS "slNo", cd_chg_id AS "chgId", cd_chg_name AS "chgName", cd_role AS "role", cd_type AS "type", cd_method AS "method",
             cd_rate AS "rate", cd_amount AS "amount", CASE WHEN cd_type = 'DEDUCT' THEN -cd_amount ELSE cd_amount END AS "signedAmount", cd_on_bill AS "onBill"
        FROM public.txn_charge_detail
       WHERE cd_doc_type = 'PURCHASE_ORDER' AND cd_doc_id = ${poId}::uuid AND cd_acc_year = ${accYear}::bpchar AND NOT cd_is_deleted ORDER BY cd_slno`;
    let recdValue = ZERO, pendValue = ZERO, closedValue = ZERO, closedLines = 0;
    const outLines = lines.map((l) => {
      const { received, pending, receivedFree, pendingFree } = lineDue(l, used);
      const unit = l.poiQty.isZero() ? ZERO : l.poiTotalAmt.dividedBy(l.poiQty);   // value incl. tax per ordered unit
      recdValue = recdValue.plus(Prisma.Decimal.min(received, l.poiQty).times(unit));
      pendValue = pendValue.plus(pending.times(unit));
      const lineStatus = poLineStatus(l.poiQty, received, l.poiShortClosedQty,
        { ordered: D(l.poiFreeQty), received: receivedFree, pending: pendingFree, closedByReason: (l.poiShortCloseReason ?? null) !== null });
      if (l.poiShortClosedQty.greaterThan(0)) closedValue = closedValue.plus(l.poiShortClosedQty.times(unit));
      if (l.poiShortClosedQty.greaterThan(0) || lineStatus === 'SHORT_CLOSED') closedLines++;   // a line closed for its free only counts, at no value
      return { ...l, ...names.get(l.poiUomId), receivedQty: received.toString(), pendingQty: pending.toString(),
               receivedFreeQty: receivedFree.toString(), pendingFreeQty: pendingFree.toString(), lineStatus };
    });
    const docStatus = poDocStatus(header.poStatus, header.poApprovalStatus, outLines.map((l) => l.lineStatus));
    const net = header.poNetAmt, chg = header.poChargesAmt ?? ZERO;
    return jsonSafe({
      header: { ...header, supplierName: sup?.sup_name ?? null, approvedBy: appr?.by ?? null, approvedOn: appr?.on ?? null, approvalRemarks: appr?.remarks ?? null,
                deliverGodownName: names2?.godown ?? null, agentName: names2?.agent ?? null, termsName: names2?.terms ?? null, revisionNo: header.poRevisionNo ?? 1,
                lastAmendReason: amend?.remarks ?? null, docStatus },
      lines: outLines,
      charges,
      totals: { lines: outLines.length, orderedValue: net.toFixed(2), receivedValue: r2(recdValue).toFixed(2), pendingValue: r2(pendValue).toFixed(2),
                shortClosedLines: closedLines, shortClosedValue: r2(closedValue).toFixed(2), chargesEstimate: chg.toFixed(2), poTotal: net.plus(chg).toFixed(2) },
    });
  }

  async cancel(dto: PurchaseOrderReasonDto) {
    const actor = this.actor();
    await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT po_id FROM purchase.pur_order WHERE po_id = ${dto.poId}::uuid AND po_acc_year = ${dto.accYear}::bpchar FOR UPDATE`;
      const cur = await tx.purOrder.findFirst({ where: { poId: dto.poId, poAccYear: dto.accYear, poIsDeleted: false } });
      if (!cur) purNotFound(`Purchase order ${dto.poId} not found`);
      // txn date rule P2-2 (owner Q6): only a CONFIRMED PO's cancel is judged — CANCEL on its own date (locked books rule=CHANGE,
      // a closed year); a draft cancel takes no date check
      if (cur.poStatus === 'POSTED') {
        const stored = isoDate(cur.poDocDate);
        const refusals = await docDateRefusals(this.txnDate, tx, { companyId: cur.poCompanyId, branchId: cur.poBranchId, accYear: cur.poAccYear.trim(), userId: actor,
                                                                   docDate: stored, docField: PO_DATE_FIELD.DOC, mode: 'CANCEL', storedDate: stored });
        if (refusals.length) throwTxnDate(refusals);
      }
      const used = await poLineUsage(tx, dto.poId);
      if ([...used.values()].some((u) => u.paid.greaterThan(0) || u.free.greaterThan(0))) purConflict(`${cur.poRefno} has goods received against it — short-close the rest instead.`, PUR.NOT_DRAFT, 'poId');
      await tx.purOrder.update({ where: { poId_poAccYear: { poId: dto.poId, poAccYear: dto.accYear } }, data: { poStatus: 'CANCELLED', poModifiedBy: actor, poModifiedOn: new Date() } });
      await statusLog(tx, { companyId: cur.poCompanyId, branchId: cur.poBranchId, accYear: dto.accYear, docType: TxnStatusDocType.PURCHASE_ORDER, docId: dto.poId, refno: cur.poRefno, event: TxnStatusEvent.CANCELLED, from: cur.poStatus, to: 'CANCELLED', actor, remarks: dto.reason });
    });
    return this.get(dto.poId, dto.accYear);
  }

  async shortClose(dto: PurchaseOrderReasonDto) {
    const actor = this.actor();
    await this.prisma.$transaction(async (tx) => {
      const cur = await tx.purOrder.findFirst({ where: { poId: dto.poId, poAccYear: dto.accYear, poIsDeleted: false } });
      if (!cur) purNotFound(`Purchase order ${dto.poId} not found`);
      if (cur.poStatus !== 'POSTED') purConflict(`${cur.poRefno} is ${cur.poStatus} — only a confirmed PO is short-closed.`, PUR.NOT_POSTED, 'poId');
      const closed = await shortCloseIn(tx, dto.poId, dto.accYear, dto.reason, actor, dto.lineIds);
      if (!closed) purConflict('Nothing is pending on this PO.', PUR.QTY_INVALID, 'poId');
      if (!dto.lineIds?.length) await tx.purOrder.update({ where: { poId_poAccYear: { poId: dto.poId, poAccYear: dto.accYear } }, data: { poIsShortClosed: true, poShortCloseReason: dto.reason, poModifiedBy: actor, poModifiedOn: new Date() } });
      await statusLog(tx, { companyId: cur.poCompanyId, branchId: cur.poBranchId, accYear: dto.accYear, docType: TxnStatusDocType.PURCHASE_ORDER, docId: dto.poId, refno: cur.poRefno, event: TxnStatusEvent.CLOSED, from: cur.poStatus, to: cur.poStatus, actor, remarks: `Short-closed: ${dto.reason}` });
    });
    return this.get(dto.poId, dto.accYear);
  }

  /** Approve (or reject) a PO waiting for approval — OVERRIDE on menu 23. Who / when stay on the trail. */
  async approve(dto: PurchaseOrderApproveDto) {
    const actor = this.actor();
    const approve = dto.approve !== false;
    if (!approve && !dto.reason?.trim()) purRefuse('Say why the PO is not approved.', PUR.QTY_INVALID, 'reason');
    await this.prisma.$transaction(async (tx) => {
      const cur = await tx.purOrder.findFirst({ where: { poId: dto.poId, poAccYear: dto.accYear, poIsDeleted: false } });
      if (!cur) purNotFound(`Purchase order ${dto.poId} not found`);
      if (cur.poStatus !== 'POSTED' || cur.poApprovalStatus !== 'AWAITING')
        purConflict(`${cur.poRefno} is not waiting for approval.`, 'PUR_PO_NOT_AWAITING', 'poId');
      // D5: approving opens the PO for GRNs / bills — not for another company's supplier (a reject stays allowed: it closes the PO off)
      if (approve) await assertSupplierOfCompany(tx, cur.poSupplierId, cur.poCompanyId);
      await tx.purOrder.update({ where: { poId_poAccYear: { poId: dto.poId, poAccYear: dto.accYear } },
        data: { poApprovalStatus: approve ? 'APPROVED' : 'REJECTED', poModifiedBy: actor, poModifiedOn: new Date() } });
      await statusLog(tx, { companyId: cur.poCompanyId, branchId: cur.poBranchId, accYear: dto.accYear, docType: TxnStatusDocType.PURCHASE_ORDER, docId: dto.poId,
        refno: cur.poRefno, event: approve ? TxnStatusEvent.APPROVED : TxnStatusEvent.REJECTED, from: 'POSTED', to: 'POSTED', actor,
        remarks: (dto.reason?.trim() || (approve ? `Approved at ${cur.poNetAmt.toFixed(2)}` : '')).slice(0, 250) });
    });
    return this.get(dto.poId, dto.accYear);
  }

  /** A new draft with the lines of any PO (qty as ordered), today's date. */
  async clone(dto: ClonePurchaseOrderDto) {
    const actor = this.actor();
    const src = await this.getDoc(this.prisma, dto.poId, dto.accYear) as unknown as { header: Record<string, unknown>; lines: Record<string, unknown>[] };
    const h = src.header;
    // Txn date rule P0 §4.4 (D): the shop's business day, not the UTC day; P2-2 Q2: the new PO's year, when toAccYear is not
    // sent, is the one holding that date (was the source's)
    const docDate = dayOf(dto.docDate) ?? (await businessTodayFor(this.prisma, { companyId: String(h.poCompanyId), branchId: String(h.poBranchId) }));
    const toAccYear = dto.toAccYear ?? (await this.txnDate.yearHolding(this.prisma, String(h.poCompanyId), docDate)) ?? dto.accYear;
    const save: SavePurchaseOrderDto = {
      header: { companyId: String(h.poCompanyId), branchId: String(h.poBranchId), accYear: toAccYear, deviceId: dto.deviceId,
                supplierId: String(h.poSupplierId),
                docDate,
                godownId: (h.poDeliverGodownId as string | null) ?? undefined,
                creditDays: (h.poCreditDays as number | null) ?? undefined, contact: (h.poContact as string | null) ?? undefined, agentId: (h.poAgentId as string | null) ?? undefined,
                termsText: (h.poTermsText as string | null) ?? undefined, termsId: (await pickableTermsId(this.prisma, h.poTermsId as string | null, String(h.poCompanyId))) ?? undefined, remarks: `Copy of ${h.poRefno}`.slice(0, 500) },
      charges: ((src as unknown as { charges: Record<string, unknown>[] }).charges ?? []).map((c) => ({ chgId: String(c.chgId), rate: Number(c.rate), amount: Number(c.amount) })),
      lines: src.lines.map((l, i) => ({ lineNo: i + 1, itemId: String(l.poiItemId), uomId: String(l.poiUomId), qty: Number(l.poiQty), freeQty: Number(l.poiFreeQty ?? 0),
        rate: Number(l.poiRate), discPct: Number(l.poiDiscPct ?? 0), schPct: Number(l.poiSchPct ?? 0), taxId: (l.poiTaxId as string | null) ?? undefined,
        mrp: l.poiMrp != null ? Number(l.poiMrp) : undefined, weight: l.poiWeight != null ? Number(l.poiWeight) : undefined, remarks: (l.poiRemarks as string | null) ?? undefined })),
    };
    const id = await this.prisma.$transaction(async (tx) => this.saveIn(tx, save, actor, { auditNote: `Cloned from ${h.poRefno}` }), { timeout: 60000, maxWait: 10000 })
      .catch(refuseDocNumberClash);
    return this.get(id, save.header.accYear);
  }

  /**
   * The PENDING (paid and free) of several confirmed POs of one supplier → one new draft. Lines of the same item,
   * unit, rate, discounts and tax are added together. The sources' pending is short-closed
   * "Merged into …" in the same transaction, so nothing is ordered twice.
   */
  async merge(dto: MergePurchaseOrdersDto) {
    const actor = this.actor();
    const keys = new Set(dto.sources.map((x) => `${x.poId}|${x.accYear}`));
    if (keys.size < 2) purRefuse('Pick at least two different purchase orders to merge.', PUR.QTY_INVALID, 'sources');
    const id = await this.prisma.$transaction(async (tx) => {
      const srcs = [];
      for (const x of dto.sources) {
        const po = await tx.purOrder.findFirst({ where: { poId: x.poId, poAccYear: x.accYear, poIsDeleted: false } });
        if (!po) purNotFound(`Purchase order ${x.poId} not found`);
        if (po.poStatus !== 'POSTED') purConflict(`${po.poRefno} is ${po.poStatus} — only confirmed orders are merged.`, PUR.NOT_POSTED, 'sources');
        srcs.push(po);
      }
      const first = srcs[0];
      for (const po of srcs) {
        if (po.poSupplierId !== first.poSupplierId) purConflict(`${po.poRefno} is from another supplier — merge one supplier's orders only.`, 'PUR_SUPPLIER_MISMATCH', 'sources');
        if (po.poCompanyId !== first.poCompanyId || po.poBranchId !== first.poBranchId) purConflict(`${po.poRefno} is from another branch.`, 'PUR_BRANCH_MISMATCH', 'sources');
      }
      type Acc = { itemId: string; uomId: string; qty: Prisma.Decimal; freeQty: Prisma.Decimal; rate: Prisma.Decimal; discPct: Prisma.Decimal; schPct: Prisma.Decimal; taxId: string | null; mrp: Prisma.Decimal | null; weight: Prisma.Decimal | null };
      const merged = new Map<string, Acc>();
      for (const po of srcs) {
        const used = await poLineUsage(tx, po.poId);
        const lines = await tx.purOrderItem.findMany({ where: { poiPoId: po.poId, poiAccYear: po.poAccYear, poiIsDeleted: false }, orderBy: { poiLineNo: 'asc' } });
        for (const l of lines) {
          const { pending, pendingFree } = lineDue(l, used);
          if (!pending.greaterThan(0) && !pendingFree.greaterThan(0)) continue;
          const k = [l.poiItemId, l.poiUomId, l.poiRate.toString(), l.poiDiscPct.toString(), l.poiSchPct.toString(), l.poiTaxId ?? ''].join('|');
          const a = merged.get(k);
          if (a) { a.qty = a.qty.plus(pending); a.freeQty = a.freeQty.plus(pendingFree); }
          else merged.set(k, { itemId: l.poiItemId, uomId: l.poiUomId, qty: pending, freeQty: pendingFree, rate: l.poiRate, discPct: l.poiDiscPct, schPct: l.poiSchPct, taxId: l.poiTaxId, mrp: l.poiMrp, weight: l.poiWeight });
        }
      }
      if (!merged.size) purConflict('Nothing is pending on these orders.', PUR.QTY_INVALID, 'sources');
      const refs = srcs.map((p) => p.poRefno);
      const save: SavePurchaseOrderDto = {
        header: { companyId: first.poCompanyId, branchId: first.poBranchId, accYear: dto.accYear, deviceId: dto.deviceId, supplierId: first.poSupplierId,
                  // Txn date rule P0 §4.4 (D): the shop's business day, not the UTC day.
                  docDate: dto.docDate ?? (await businessTodayFor(this.prisma, { companyId: first.poCompanyId, branchId: first.poBranchId })),
                  godownId: first.poDeliverGodownId ?? undefined, creditDays: first.poCreditDays ?? undefined,
                  remarks: `Merged from ${refs.join(', ')}`.slice(0, 500) },
        lines: [...merged.values()].map((a, i) => ({ lineNo: i + 1, itemId: a.itemId, uomId: a.uomId, qty: Number(a.qty.toDecimalPlaces(6)), freeQty: Number(a.freeQty.toDecimalPlaces(6)), rate: Number(a.rate),
          discPct: Number(a.discPct), schPct: Number(a.schPct), taxId: a.taxId ?? undefined, mrp: a.mrp != null ? Number(a.mrp) : undefined, weight: a.weight != null ? Number(a.weight) : undefined })),
      };
      const newId = await this.saveIn(tx, save, actor, { auditNote: `Merged from ${refs.join(', ')}` });
      const [nw] = await tx.$queryRaw<{ po_refno: string }[]>`SELECT po_refno FROM purchase.pur_order WHERE po_id = ${newId}::uuid`;
      for (const po of srcs) {
        const reason = `Merged into ${nw.po_refno}`;
        await shortCloseIn(tx, po.poId, po.poAccYear, reason, actor);
        await tx.purOrder.update({ where: { poId_poAccYear: { poId: po.poId, poAccYear: po.poAccYear } }, data: { poIsShortClosed: true, poShortCloseReason: reason, poModifiedBy: actor, poModifiedOn: new Date() } });
        await statusLog(tx, { companyId: po.poCompanyId, branchId: po.poBranchId, accYear: po.poAccYear, docType: TxnStatusDocType.PURCHASE_ORDER, docId: po.poId, refno: po.poRefno,
          event: TxnStatusEvent.CLOSED, from: 'POSTED', to: 'POSTED', actor, deviceId: dto.deviceId, remarks: reason });
      }
      return newId;
    }, { timeout: 60000, maxWait: 10000 }).catch(refuseDocNumberClash);   // a number clash = 409 SEQUENCE_NUMBER_TAKEN, never a 500
    return this.get(id, dto.accYear);
  }

  /** The PO's saved versions, newest first (audit.audit_log, one row per save — notes 89). */
  async revisions(poId: string) {
    const rows = await this.prisma.$queryRaw<Record<string, unknown>[]>`
      SELECT l.log_rev_no AS "revNo", l.log_date AS "savedOn", l.log_action::text AS "action", l.log_notes AS "notes",
             COALESCE(u.usr_login_name, l.log_user_id::text) AS "savedBy", l.log_original_record AS "before", l.log_modified_record AS "after"
        FROM audit.audit_log l LEFT JOIN public.user_master u ON u.usr_id = l.log_user_id
       WHERE l.log_table_name = 'pur_order' AND l.log_pk = ${poId} AND l.log_rev_no IS NOT NULL
       ORDER BY l.log_rev_no DESC`;
    return jsonSafe(rows);
  }

  /**
   * A supplier's confirmed PO lines with qty still pending — offered on a GRN / bill, and the PO's own pending-orders
   * window (C5). PO rework §5.2 added, per row (additive; the GRN and the Purchase Entry read named keys only):
   * expectedDate, receivedQty (the line's unit, 6 places), shortClosedQty, gstPct, pendingValue (pending × poi_total_amt
   * ÷ poi_qty, incl. tax, 2 places — as /get's totals.pendingValue) and poNetAmt.
   * Batch B (22-12) added freeQty, receivedFreeQty, pendingFreeQty (purchase-order-free), deliverGodownId / Name and
   * poStatus. A line is kept when paid OR free pieces are due; a free-only one has pendingQty 0 and pendingValue 0.
   */
  async pendingLines(q: PendingPoLinesQueryDto) {
    const rows = await this.prisma.$queryRaw<Record<string, unknown>[]>`
      WITH used AS (${poUsedRowsSql(null)})
      SELECT po.po_id AS "poId", po.po_acc_year AS "accYear", po.po_refno AS "refno", po.po_doc_date AS "docDate",
             poi.poi_id AS "poiId", poi.poi_line_no AS "lineNo", poi.poi_item_id AS "itemId", im.item_name_en AS "itemName",
             poi.poi_uom_id AS "uomId", u.unit_name AS "unitName", poi.poi_rate AS "rate", poi.poi_disc_pct AS "discPct", poi.poi_sch_pct AS "schPct",
             poi.poi_tax_id AS "taxId", poi.poi_mrp AS "mrp", poi.poi_qty AS "orderedQty",
             poi.poi_qty - uq.q / NULLIF(poi.poi_to_base_factor, 0) - poi.poi_short_closed_qty AS "pendingQty",
             po.po_expected_date AS "expectedDate",
             ROUND(uq.q / NULLIF(poi.poi_to_base_factor, 0), 6) AS "receivedQty",
             poi.poi_short_closed_qty AS "shortClosedQty",
             poi.poi_gst_pct AS "gstPct",
             ROUND((poi.poi_qty - uq.q / NULLIF(poi.poi_to_base_factor, 0) - poi.poi_short_closed_qty) * poi.poi_total_amt / NULLIF(poi.poi_qty, 0), 2) AS "pendingValue",
             po.po_net_amt AS "poNetAmt",
             poi.poi_free_qty AS "freeQty", uq.free AS "usedFree", uq.before AS "usedBefore", poi.poi_to_base_factor AS "factor", poi.poi_short_close_reason AS "closeReason",
             po.po_deliver_godown_id AS "deliverGodownId", gd.gdl_name AS "deliverGodownName", po.po_status AS "poStatus", uq.q AS "usedPaid"
        FROM purchase.pur_order po
        JOIN purchase.pur_order_item poi ON poi.poi_po_id = po.po_id AND poi.poi_acc_year = po.po_acc_year AND NOT poi.poi_is_deleted
        CROSS JOIN LATERAL (SELECT COALESCE(SUM(used.q), 0) AS q, COALESCE(SUM(used.free), 0) AS free, COALESCE(SUM(used.before), 0) AS before
                              FROM used WHERE used.id = poi.poi_id) uq
        LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = po.po_deliver_godown_id
        JOIN inventory.item_master im ON im.item_id = poi.poi_item_id
        JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = poi.poi_uom_id
        JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
       WHERE po.po_company_id = ${q.companyId}::uuid AND po.po_branch_id = ${q.branchId}::uuid AND po.po_supplier_id = ${q.supplierId}::uuid
         AND po.po_status = 'POSTED' AND NOT po.po_is_deleted AND po.po_approval_status NOT IN ('AWAITING', 'REJECTED')
       ORDER BY po.po_doc_date, po.po_refno, poi.poi_line_no`;
    return jsonSafe(rows.map((r) => pendingLineOf(r)).filter((r) => r !== null));
  }
}

@ApiTags('Purchase — Order')
@ApiBearerAuth()
@Controller('purchase/orders')
export class PurchaseOrderController {
  constructor(private readonly service: PurchaseOrderService, private readonly prisma: PrismaService, private readonly ctx: RequestContextService) {}

  private async right(right: MenuRight, action: string) {
    await assertMenuRight(this.prisma, { userId: this.ctx.getUserId(), menuId: PURCHASE_ORDER_MENU_ID, right, codePrefix: 'PO', action });
  }

  @Post('save') @Version(API_VERSION) @ApiOperation({ summary: 'Save a PO draft; header.post = true confirms it (open for GRNs / bills). A confirmed PO is amended in place (right amend) until a GRN or bill names it (409 PUR_PO_CONVERTED).', description: 'PO rework §5.1: refused 422 with every problem in errors[] (lines first, then the header) — PUR_PO_LINE_NO_QTY (lines.{i}.qty: ordered + free = 0), PUR_PO_DISC_OVER_100 (lines.{i}.discPct / .schPct above 100), PUR_PO_EXPECTED_BEFORE_DATE (header.expectedDate before docDate), PUR_PO_CREDIT_DAYS_MAX (header.creditDays above 3650). B17: a composition / unregistered supplier\'s PO carries no GST (header.taxMode). B18: a charge sent with an amount and no rate is stored with rate 0. Txn date rule (P2-2): header.docDate after the §5.1 checks, in ONE 422 — TXN_YEAR_NOT_SET_UP, VCH_YEAR_CLOSED, TXN_DATE_OUTSIDE_YEAR (rule BOOKS_BEGIN), TXN_DATE_FUTURE, TXN_DATE_BOOKS_LOCKED, TXN_DATE_NO_RIGHT, TXN_DATE_BEYOND_USER_DAYS, TXN_CLOCK_BEHIND_LAST_ENTRY; amending a confirmed PO is judged against its stored date: TXN_DATE_BOOKS_LOCKED rule CHANGE (out of / into locked books), TXN_DATE_NO_RIGHT rule CHANGE (a changed date without the Change date right), the new date in the stored year.' })
  async save(@Body() dto: SavePurchaseOrderDto) {
    await this.right(dto.header.poId ? 'edit' : 'create', 'save a purchase order');
    if (dto.header.post) await this.right('post', 'confirm a purchase order');
    if (dto.header.poId) {
      const [cur] = await this.prisma.$queryRaw<{ po_status: string }[]>`SELECT po_status FROM purchase.pur_order WHERE po_id = ${dto.header.poId}::uuid AND po_acc_year = ${dto.header.accYear}`;
      if (cur?.po_status === 'POSTED') await this.right('amend', 'amend a confirmed purchase order');
    }
    const data = await this.service.save(dto);
    return { success: true, message: `Purchase order ${data.header.poRefno} ${dto.header.post ? 'confirmed' : 'saved'}`, data };
  }

  @Post('validate') @Version(API_VERSION) @ApiOperation({ summary: 'The server\'s figures for a PO being keyed — per line taxable / tax / total with the charges spread on it (before / after tax, off-bill), amount and landed cost (without / with GST, per the line\'s unit); the charge estimate rows and the totals. Writes nothing.', description: 'Refuses none of the save\'s §5.1 checks (it answers figures while the operator types). refusals[] (code, level REFUSE, lineNo null, field, message, needsRight null, params) lists one entry only: PUR_DOC_OTHER_BRANCH (field request, params doc, branch) when header.poId names a PO stored in another company / branch (owner 16-12 A: the save refuses it 409) — empty otherwise. header.taxMode = REGULAR / COMPOSITION / UNREGISTERED (B17: no GST for the last two); totals.cgst / sgst / igst / cess = the lines\' GST split (Σ = totals.tax).' })
  async validate(@Body() dto: SavePurchaseOrderDto) {
    await this.right('view', 'check a purchase order');
    return { success: true, message: 'Purchase order calculated', data: await this.service.preview(dto) };
  }
  @Get('get') @Version(API_VERSION) @ApiOperation({ summary: 'A PO with received / pending per line, paid and free (receivedFreeQty / pendingFreeQty), derived; header.isConverted / convertedBy (≤ 3 GRN / bill numbers, newest first); header.taxMode (the supplier\'s GST footing now); totals.cgst / sgst / igst / cess (the saved lines\' split).' })
  async get(@Query() q: PurchaseOrderRefDto) {
    await this.right('view', 'open a purchase order');
    return { success: true, message: 'Purchase order fetched', data: await this.service.get(q.poId, q.accYear) };
  }

  @Get('pending-lines') @Version(API_VERSION) @ApiOperation({ summary: 'A supplier\'s confirmed PO lines with paid or free pieces still pending; per row also expectedDate, receivedQty, shortClosedQty, gstPct, pendingValue (incl. tax), poNetAmt, freeQty, receivedFreeQty, pendingFreeQty, deliverGodownId / Name, poStatus. A free-only line has pendingQty 0 and pendingValue 0.' })
  async pending(@Query() q: PendingPoLinesQueryDto) {
    await this.right('view', 'read pending purchase orders');
    return { success: true, message: 'Pending PO lines', data: await this.service.pendingLines(q) };
  }

  @Post('cancel') @Version(API_VERSION) @ApiOperation({ summary: 'Cancel a PO nothing has been received against.',
    description: 'Txn date rule (P2-2, owner Q6): a CONFIRMED PO is cancelled on its own date — 422 header.docDate TXN_DATE_BOOKS_LOCKED rule CHANGE / VCH_YEAR_CLOSED. A draft takes no date check.' })
  async cancel(@Body() dto: PurchaseOrderReasonDto) {
    await this.right('cancel', 'cancel a purchase order');
    const data = await this.service.cancel(dto);
    return { success: true, message: `Purchase order ${data.header.poRefno} cancelled`, data };
  }

  @Post('short-close') @Version(API_VERSION) @ApiOperation({ summary: 'Close what is still pending (all lines, or lineIds), with a reason.' })
  async shortClose(@Body() dto: PurchaseOrderReasonDto) {
    await this.right('edit', 'short-close a purchase order');
    const data = await this.service.shortClose(dto);
    return { success: true, message: `Purchase order ${data.header.poRefno} short-closed`, data };
  }

  @Post('approve') @Version(API_VERSION) @ApiOperation({ summary: 'Approve (approve:false = reject, with a reason) a PO waiting for approval — purchase.po_approval_above.' })
  async approve(@Body() dto: PurchaseOrderApproveDto) {
    await this.right('override', 'approve a purchase order');
    const data = await this.service.approve(dto);
    return { success: true, message: `Purchase order ${data.header.poRefno} ${dto.approve === false ? 'not approved' : 'approved'}`, data };
  }

  @Post('clone') @Version(API_VERSION) @ApiOperation({ summary: 'A new draft PO with the lines of this one (DOC-01).',
    description: 'Txn date rule (P2-2): docDate default = the shop\'s business day; toAccYear default = the year holding docDate. Judged as a new PO (the /save date codes on header.docDate).' })
  async clone(@Body() dto: ClonePurchaseOrderDto) {
    await this.right('create', 'copy a purchase order');
    const data = await this.service.clone(dto);
    return { success: true, message: `Purchase order ${data.header.poRefno} made from the copy`, data };
  }

  @Post('merge') @Version(API_VERSION) @ApiOperation({ summary: 'The pending of several confirmed POs of one supplier → one new draft; the sources are short-closed (DOC-01).',
    description: 'Txn date rule (P2-2): docDate default = the shop\'s business day; the new PO is judged NEW on it (the /save date codes on header.docDate). The sources\' short-close takes no date check.' })
  async merge(@Body() dto: MergePurchaseOrdersDto) {
    await this.right('create', 'merge purchase orders');
    await this.right('edit', 'short-close the merged purchase orders');
    const data = await this.service.merge(dto);
    return { success: true, message: `Purchase order ${data.header.poRefno} made from ${dto.sources.length} orders`, data };
  }

  @Get('revisions') @Version(API_VERSION) @ApiOperation({ summary: 'Every saved version of a PO, newest first, before / after (audit log).' })
  async revisions(@Query() q: PurchaseOrderRefDto) {
    await this.right('view', 'read the history of a purchase order');
    return { success: true, message: 'Purchase order revisions', data: await this.service.revisions(q.poId) };
  }
}
