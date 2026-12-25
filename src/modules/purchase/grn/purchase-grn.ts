import { Body, Controller, Get, Injectable, Post, Query, Version } from '@nestjs/common';
import { assertPoApproved } from '../order/purchase-order';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiPropertyOptional, ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { ArrayMinSize, IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, MaxLength, Min, ValidateNested } from 'class-validator';
import { Prisma, type PurGrn, type PurGrnItem } from '@prisma/client';
import { API_VERSION } from 'src/common/constants/api-version';
import { assertMenuRight, type MenuRight } from 'src/common/posting/rights';
import { VoucherPostingService } from 'src/common/posting/voucher-posting.service';
import type { VoucherLeg } from 'src/common/posting/voucher-leg.types';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { StockPostingService } from 'src/modules/stocks/posting/stock-posting.service';
import { unreversedLedgerRow } from 'src/modules/stocks/stock-voucher/stock-voucher-posting.helper';
import { SellingPriceBulkService } from 'src/modules/stocks/selling-price-bulk/selling-price-bulk.service';
import { loadPurchaseSettings } from '../common/purchase-settings';
import { calcPurchase, type CalcChargeIn } from '../common/purchase-calc';
import { keptFreeExcess } from '../order/purchase-order-free';
import { PUR, purConflict, purConflictMany, purNotFound, purRefuse, purRefuseMany, type PurErrorDetail } from '../common/purchase.errors';
import {
  allocateDocNumber, refuseDocNumberClash, refuseOtherBranchResave, otherBranchRefusals, assertNoLiveReturns, payeeLedgers, assertShortagesUntouched, cancelShadowStock, D, dateOf, isoDate, jsonSafe, loadUnits, unitNames, type UnitRow, num2, postShadowStock, raiseBillRow, statusLog, stockRules,
  assertSupplierOfCompany, supplierCompanyProblem, supplierRow, TxnStatusDocType, TxnStatusEvent, voucherTypeId, withdrawBillRows, ZERO, shelfLifeIssues,
} from '../common/purchase-doc.helpers';
import { PurchaseAllocDto, PurchaseChargeDto, PurchaseTransportDto } from '../invoice/dto/save-purchase-invoice.dto';
import { serialFacts, type LineFact, type PurIssue } from '../invoice/purchase-invoice-checks';
import { TransportBandService, type TransportBandInput } from 'src/modules/sales/posting/transport-band.service';
import { grnShelfLife, judgeGrnLines, lowestMrp, type GrnLineCheck, type GrnLineFact } from './purchase-grn-checks';
import { assertChallanFree, challanFieldsToAsk } from './purchase-grn-challan';
import { blankSupplierIssue, blankSupplierOutcome, grnSupplierRules, realSupplierRequired, resolveBlankSupplier } from './purchase-grn-unknown-supplier';
import { sameId, unknownSupplierId } from '../common/purchase-unknown-supplier';
import { freeVoucherParty, withUniqueFallback } from '../common/purchase-savepoint';
import { countIssueMessage, countView, judgeCountLine, LIVE_COUNT, type CountLineIn } from '../invoice/purchase-invoice-count';
import { countNotes, kgPerBirdCheck, writeOffDeadBirds, type DeadBirdRow } from '../common/purchase-live-birds';
import { grnSentValueIssues, grnValueIssues } from './purchase-grn-value';
import { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { throwTxnDate } from 'src/modules/txn-date/txn-date.errors';
import type { TxnDateRefusal } from 'src/modules/txn-date/txn-date.types';
import { grnDateRefusals, mfgDatesOf, receivedAtClock, receivedAtOnDocDate, storedGrnDates, storedGrnLrDate, storedGrnPartyDates, type StoredGrnDates } from './purchase-grn-dates';

/**
 * GRN — goods received before the bill (plan §3.2, D5). Menu 196 ("Purchase Note"
 * in 3.0 was exactly this). POST: stock in at the PROVISIONAL rate (the PO's net
 * rate, else typed), Dr Stock-in-Hand / Cr GRNI; our own labour (off-bill
 * charges) Dr Stock / Cr each payee; a challan short opens a qty-only shortage
 * row the bill adopts later (R3). The bill clears GRNI (invoice-from-GRN: next step).
 *
 * GRN rework (2026-11-05):
 *  - #13 (D2): a DRAFT may be saved without a supplier; Post / an amend refuse (PUR_SUPPLIER_REQUIRED).
 *  - #15 / #16 (D3, D4): /save with header.grnId of a POSTED GRN and post = true AMENDS it in one transaction —
 *    the posting unwound as a cancel does (shadow stock reversed, the voucher back to DRAFT for a restate under its
 *    own number, coolie rows withdrawn, the challan-short rows dropped) without cancelling it, the lines rewritten as a
 *    draft save does, then posted again: same id / number, revision + 1, status stays POSTED, trail AMENDED.
 *    Refused (409) while a purchase bill line names it (drafts too, PUR_GRN_AMEND_BILLED), its goods have gone out
 *    (PUR_GRN_AMEND_STOCK_MOVED), or a cancel would be refused (return, paid coolie, touched shortage:
 *    PUR_EDIT_LOCKED_PAID). GET header.amendBlock says the same before the screen opens the edit.
 *
 * Txn date rule P2-1 (2026-12-04, plan §5.8 row 1): save / validate / post / cancel judge their dates with TxnDateService
 * (kind OTHER; NEW, AMEND on a POSTED GRN, CANCEL on the stored date) plus challan / e-way bill / LR / mfg ≤ the doc
 * date — purchase-grn-dates.ts. Draft delete takes no date.
 */
export const GRN_MENU_ID = 196;
const DOC = 'GRN';
/** #15 / #16 (D4): a purchase bill line names the GRN — drafts too. */
export const GRN_AMEND_BILLED = 'PUR_GRN_AMEND_BILLED';
/** #15 / #16 (D3): goods gone out of the lots it created, or a plain item's stock below what it brought in. */
export const GRN_AMEND_STOCK_MOVED = 'PUR_GRN_AMEND_STOCK_MOVED';
/** Why a POSTED GRN may not be amended now (GET header.amendBlock; the amend's 409). */
export interface GrnAmendBlock { code: string; message: string }
/** What an amend's unwind hands its re-post. */
interface CountItem { item_id: string; name: string; min_kg: Prisma.Decimal | null; max_kg: Prisma.Decimal | null; loss: Prisma.Decimal | null }
interface GrnAmend {
  /** The posted voucher, back in DRAFT with its legs retired: the re-post restates it under the same number. */
  restateVoucherId: string | null;
  /** Batch numbers the earlier post(s) were given (folded): kept, with their size / colour / model. */
  keepBatches: Set<string>;
  /** MRP / Sell A–D per line as posted (lineNo|item|unit) and what the price writer did then. */
  prevPrices: Map<string, { mrp: Prisma.Decimal | null; levels: (Prisma.Decimal | null)[]; result: string | null }>;
  reason: string | null;
}
const priceKey = (l: { griLineNo: number; griItemId: string; griUomId: string }) => `${l.griLineNo}|${l.griItemId}|${l.griUomId}`;
const sameDec = (a: Prisma.Decimal | null, b: Prisma.Decimal | null) => (a == null || b == null ? a == null && b == null : D(a).equals(D(b)));
/** "lines.3.allocs" → the line's own number (the strip names lines by number). */
const lineNoOf = (dto: SaveGrnDto, field: string) => {
  const m = /^lines\.(\d+)/.exec(field);
  return m ? dto.lines[Number(m[1])]?.lineNo ?? null : null;
};

export class GrnLineDto {
  @ApiProperty() @IsInt() @Min(1) lineNo!: number;
  @ApiProperty() @IsUUID() itemId!: string;
  @ApiProperty() @IsUUID() uomId!: string;
  @ApiPropertyOptional({ description: 'The PO line it receives (pur_order_item.poi_id).' }) @IsOptional() @IsUUID() poItemId?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(9) poItemAccYear?: string;
  @ApiPropertyOptional({ description: 'What the challan / bill says came.' }) @IsOptional() @IsNumber() @Min(0) challanQty?: number;
  @ApiProperty() @IsNumber() @Min(0) receivedQty!: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) damagedQty?: number;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Meat shop step 3: birds sent, from the slip. Read only for an item ticked Count with weight (needed to Post, with challanQty = the slip kg); such a line is valued on challanQty × rate, its short is road loss.' })
  @IsOptional() @IsInt() @Min(0) challanCount?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Birds that arrived alive. Defaults to challanCount − damagedCount.' }) @IsOptional() @IsInt() @Min(0) receivedCount?: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true, description: 'Birds that arrived dead (their kg = damagedQty); Post writes them off.' }) @IsOptional() @IsInt() @Min(0) damagedCount?: number | null;
  @ApiPropertyOptional() @IsOptional() @IsUUID() damageReasonId?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) freeQty?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) excessQty?: number;
  @ApiPropertyOptional({ enum: ['HOLD_FOR_BILL', 'RETURN', 'KEEP_FREE'] }) @IsOptional() @IsIn(['HOLD_FOR_BILL', 'RETURN', 'KEEP_FREE']) excessAction?: string;
  @ApiProperty({ description: 'Provisional net rate per unit, without tax (default: the PO line\'s).' }) @IsNumber() @Min(0) rate!: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() mrp?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() sellA?: number;
  @ApiPropertyOptional({ description: 'price_set_at = GRN: price level B written at post.' }) @IsOptional() @IsNumber() sellB?: number;
  @ApiPropertyOptional({ description: 'price_set_at = GRN: price level C written at post.' }) @IsOptional() @IsNumber() sellC?: number;
  @ApiPropertyOptional({ description: 'price_set_at = GRN: price level D written at post.' }) @IsOptional() @IsNumber() sellD?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() weight?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(250) remarks?: string;
  @ApiPropertyOptional({ type: [PurchaseAllocDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => PurchaseAllocDto) allocs?: PurchaseAllocDto[];
}
export class GrnHeaderDto {
  @ApiPropertyOptional() @IsOptional() @IsUUID() grnId?: string;
  @ApiProperty() @IsUUID() companyId!: string;
  @ApiProperty() @IsUUID() branchId!: string;
  @ApiProperty() @IsString() @MaxLength(9) accYear!: string;
  @ApiProperty() @IsUUID() deviceId!: string;
  @ApiPropertyOptional({ description: 'The supplier (purchase.suppliers.sup_id). A draft may leave it out (GRN rework #13, D2); post and amend refuse without it (PUR_SUPPLIER_REQUIRED, field header.supplierId).' })
  @IsOptional() @IsUUID() supplierId?: string;
  @ApiProperty() @IsUUID() godownId!: string;
  @ApiProperty() @IsDateString() docDate!: string;
  @ApiPropertyOptional({ description: 'When the goods came in (date-time, ISO 8601 with offset, e.g. 2026-10-24T16:35:00+05:30). Default: now on the first save, then kept.' })
  @IsOptional() @IsDateString() receivedAt?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) challanNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() challanDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(60) supplierInvNo?: string;
  @ApiPropertyOptional({ description: 'Employees who received / unloaded (the coolie payees).' }) @IsOptional() @IsArray() @IsUUID('all', { each: true }) receivedBy?: string[];
  @ApiPropertyOptional({ description: 'Pay the unloading coolie to receivedBy (default true when no charges are sent): the company\'s off-bill UNLOADING charge, split per loadman, owed to each one\'s staff ledger.' })
  @IsOptional() @IsBoolean() payCoolie?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsUUID() supervisorId?: string;
  @ApiPropertyOptional({ description: 'GRN-12 (user 2026-12-02): the area (sales.area_master.arm_id; live and active). Omit / null = none. Every save writes it (an omitted one clears it, as the other header fields).' })
  @IsOptional() @IsUUID() areaId?: string | null;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(20) vehicleNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(100) driverName?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(15) ewbNo?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() ewbDate?: string;
  @ApiPropertyOptional({ type: PurchaseTransportDto, nullable: true, description: 'The shared transport band (txn_transport_detail, INWARD: FROM the supplier, TO this godown) — LR no / date, transporter. Omit = keep the saved band; null = remove it.' })
  @IsOptional() @ValidateNested() @Type(() => PurchaseTransportDto) transport?: PurchaseTransportDto | null;
  @ApiPropertyOptional({ description: 'With post: go past the strip entries that need a right (needsRight = OVERRIDE: PUR_SHELF_LIFE when purchase.shelf_life_mode = REFUSE). Needs the Override right on menu 196; every WARN gone past is logged (WARN_OVERRIDE).' })
  @IsOptional() @IsBoolean() overrideWarnings?: boolean;
  @ApiPropertyOptional({ description: 'Why — kept in the trail.' }) @IsOptional() @IsString() @MaxLength(250) overrideReason?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) packagesSent?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) packagesReceived?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(500) remarks?: string;
  @ApiPropertyOptional({ description: 'Draft: save and post. With grnId of a POSTED GRN: AMEND it (unwind + re-post in one transaction, same number, revision + 1).' })
  @IsOptional() @IsBoolean() post?: boolean;
  @ApiPropertyOptional({ description: 'Amend: why — kept on the trail (AMENDED, "Revision n: …").' }) @IsOptional() @IsString() @MaxLength(250) amendReason?: string;
  @ApiPropertyOptional({ description: 'D6: the operator saw 409 PUR_GRN_CHALLAN_DUPLICATE (confirmable: the challan / supplier invoice no is already on another live GRN of the supplier, errors[].holders) and said Yes — save / post anyway.' })
  @IsOptional() @IsBoolean() challanDupConfirmed?: boolean;
  @ApiPropertyOptional({ description: 'purchase.grn_supplier_required OFF + a placeholder set: the operator saw 409 PUR_GRN_UNKNOWN_SUPPLIER_ASK (a post with no supplier; confirmable, errors[].params.name) and said Yes — post the GRN under SUPPLIER NOT KNOWN.' })
  @IsOptional() @IsBoolean() unknownSupplierConfirmed?: boolean;
}
export class SaveGrnDto {
  @ApiProperty({ type: GrnHeaderDto }) @ValidateNested() @Type(() => GrnHeaderDto) header!: GrnHeaderDto;
  @ApiProperty({ type: [GrnLineDto] }) @IsArray() @ArrayMinSize(1) @ValidateNested({ each: true }) @Type(() => GrnLineDto) lines!: GrnLineDto[];
  @ApiPropertyOptional({ type: [PurchaseChargeDto] }) @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => PurchaseChargeDto) charges?: PurchaseChargeDto[];
}
export class GrnRefDto {
  @ApiProperty() @IsUUID() grnId!: string;
  @ApiProperty() @IsString() @MaxLength(9) accYear!: string;
}
export class GrnPostDto extends GrnRefDto {
  @ApiPropertyOptional({ description: 'Go past PUR_SHELF_LIFE (REFUSE mode) — Override right on menu 196; logged.' }) @IsOptional() @IsBoolean() overrideWarnings?: boolean;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(250) overrideReason?: string;
  @ApiPropertyOptional({ description: 'D6: post although the challan / supplier invoice no is already on another live GRN of the supplier (the 409 PUR_GRN_CHALLAN_DUPLICATE answered Yes).' })
  @IsOptional() @IsBoolean() challanDupConfirmed?: boolean;
  @ApiPropertyOptional({ description: 'purchase.grn_supplier_required OFF + a placeholder set: post a draft that has no supplier under SUPPLIER NOT KNOWN (the 409 PUR_GRN_UNKNOWN_SUPPLIER_ASK answered Yes).' })
  @IsOptional() @IsBoolean() unknownSupplierConfirmed?: boolean;
}
export class GrnDeleteDto extends GrnRefDto {
  @ApiPropertyOptional({ description: 'Why — kept on the trail (DELETED).' }) @IsOptional() @IsString() @MaxLength(250) reason?: string;
}
export class GrnCancelDto extends GrnRefDto {
  @ApiProperty() @IsString() @MaxLength(250) reason!: string;
}

@Injectable()
export class PurchaseGrnService {
  constructor(private readonly prisma: PrismaService, private readonly ctx: RequestContextService,
              private readonly vouchers: VoucherPostingService, private readonly stockPosting: StockPostingService,
              private readonly prices: SellingPriceBulkService, private readonly transportBand: TransportBandService,
              private readonly txnDate: TxnDateService) {}

  /**
   * Txn date rule P2-1 (purchase-grn-dates.ts): every date refusal of a GRN being saved or checked — the doc date (NEW;
   * AMEND on a POSTED GRN, judged against its stored date and year), challan / e-way bill / LR date and the batch rows'
   * mfg dates ≤ the doc date. `stored` = the row saved again (null = a new GRN); header.transport omitted keeps the saved
   * band, so its stored LR date is judged then. A stored row is judged under its own company / branch / year (NIT 8),
   * never the request's. Never throws.
   */
  private async saveDateRefusals(db: Prisma.TransactionClient | PrismaService, dto: SaveGrnDto,
                                 stored: Pick<StoredGrnDates, 'status' | 'accYear' | 'companyId' | 'branchId'> & { docDate: string | null } | null,
                                 userId: string): Promise<TxnDateRefusal[]> {
    const h = dto.header;
    const q = db as Prisma.TransactionClient;
    const amend = stored?.status === 'POSTED';
    const lrDate = h.transport !== undefined ? (h.transport?.lrDate ?? null) : stored && h.grnId ? await storedGrnLrDate(q, h.grnId, stored.accYear) : null;
    return grnDateRefusals(this.txnDate, q, {
      companyId: stored?.companyId ?? h.companyId, branchId: stored?.branchId ?? h.branchId, accYear: stored?.accYear ?? h.accYear, userId,
      docDate: h.docDate.slice(0, 10), mode: amend ? 'AMEND' : 'NEW', storedDate: amend ? stored.docDate : null,
      challanDate: h.challanDate ?? null, ewbDate: h.ewbDate ?? null, lrDate, mfg: mfgDatesOf(dto.lines),
    });
  }

  private actor() {
    const u = this.ctx.getUserId();
    if (!u) purRefuse('No signed-in user on the request.', 'PUR_NO_USER', 'userId', 401);
    return u;
  }
  private rules() { return stockRules('IN', DOC, 'GRN', 'PURCHASE', TxnStatusDocType.GRN); }

  /**
   * Everything a save works out before it writes, shared with /validate: units, the F4 excess (KEEP_FREE moves it into
   * free on the dto), charges (the coolie default), the calc, and the strip / Check column. `problems` are the refusals
   * a save throws; /validate returns them as refusals[].
   */
  private async prepare(tx: Prisma.TransactionClient | PrismaService, dto: SaveGrnDto) {
    const h = dto.header;
    const db = tx as Prisma.TransactionClient;
    const sup = h.supplierId ? await supplierRow(db, h.supplierId) : null;   // D2: a draft may wait for it
    const units = await loadUnits(db, dto.lines.map((l) => l.uomId));
    const problems: PurErrorDetail[] = [];
    const warnings: { field: string; code: string; message: string }[] = [];
    dto.lines.forEach((l, i) => {
      const u = units.get(l.uomId);
      if (!u || u.iuc_item_id !== l.itemId) problems.push({ field: `lines.${i}.uomId`, code: PUR.UNIT_NOT_FOUND, message: `Line ${l.lineNo}: unit not found for the item` });
      if (D(l.receivedQty).plus(D(l.damagedQty)).plus(D(l.freeQty)).isZero()) problems.push({ field: `lines.${i}.receivedQty`, code: PUR.QTY_INVALID, message: `Line ${l.lineNo}: nothing received` });
      // live birds: impossible counts are refused on every save (ck_gri_count holds the same rule)
      if (u?.item_count_with_weight) {
        for (const x of judgeCountLine(this.countLineOf(l, u), 'WARN').issues.filter((c) => c.code === LIVE_COUNT.INVALID)) {
          problems.push({ field: `lines.${i}.${x.field}`, code: x.code, message: countIssueMessage(l.lineNo, u.item_name ?? '', x), params: { ...x.params, item: u.item_name ?? '' } });
        }
      }
    });
    if (problems.length) return { problems, warnings, sup, units, excessOf: [], settings: null, priceAtGrn: false, calc: null, issues: [] as PurIssue[], checks: new Map<number, GrnLineCheck>(), underPlaceholder: false };
    // the supervisor is an employee (grn_supervisor_id → employee_master): an unknown id is a refusal, not a 500
    if (h.supervisorId) {
      const [e] = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM public.employee_master WHERE emp_id = ${h.supervisorId}::uuid`;
      if (!Number(e?.n)) problems.push({ field: 'header.supervisorId', code: 'PUR_SUPERVISOR_NOT_FOUND', message: 'That supervisor is not an employee' });
    }
    // GRN-12: the area (sales.area_master) — live and active, else a refusal, not the FK's 500
    if (h.areaId) {
      const [a] = await db.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM sales.area_master WHERE arm_id = ${h.areaId}::uuid AND NOT arm_is_deleted AND arm_is_active`;
      if (!Number(a?.n)) problems.push({ field: 'header.areaId', code: PUR.AREA_NOT_FOUND, message: 'That area is not in the Area master (or it is deleted / inactive)' });
    }
    // D5 (user 2026-12-02, PN-J02): another company's supplier — a draft too
    const otherCompany = supplierCompanyProblem(sup, h.companyId);
    if (otherCompany) problems.push(otherCompany);
    // Pending GRNs S-C: under the placeholder (SUPPLIER NOT KNOWN) no PO lines, no supplier-wise items; PH-03 the PO lines are the supplier's
    const supplierRules = await grnSupplierRules(db, { companyId: h.companyId, branchId: h.branchId, docDate: h.docDate, supplierId: h.supplierId ?? null,
      lines: dto.lines.map((l, i) => ({ index: i, lineNo: l.lineNo, itemId: l.itemId, poItemId: l.poItemId ?? null })) });
    problems.push(...supplierRules.problems);
    const underPlaceholder = supplierRules.underPlaceholder;
    // damage reasons are Stock Reasons (menu 293)
    const reasonIds = [...new Set(dto.lines.map((l) => l.damageReasonId).filter((x): x is string => !!x))];
    if (reasonIds.length) {
      const found = await db.$queryRaw<{ srm_id: string }[]>`SELECT srm_id FROM stock.stock_reason_master WHERE srm_id = ANY(${reasonIds}::uuid[]) AND NOT srm_is_deleted`;
      const ok = new Set(found.map((r) => r.srm_id));
      dto.lines.forEach((l, i) => { if (l.damageReasonId && !ok.has(l.damageReasonId)) problems.push({ field: `lines.${i}.damageReasonId`, code: 'PUR_REASON_NOT_FOUND', message: `Line ${l.lineNo}: that damage reason is not in Stock Reasons` }); });
    }
    const settings = await loadPurchaseSettings(db, h.companyId, h.branchId);
    // purchase.grn_supplier_required ON (the default): SUPPLIER NOT KNOWN is not taken as a GRN's supplier (draft and post)
    if (underPlaceholder && settings.grnSupplierRequired) problems.push(realSupplierRequired());
    // Change Selling Price P2 (Q3): a GRN never writes prices — Sell A–D typed on it ride to the bill and apply at the
    // bill's post ("After a purchase"). Its lines' price result is always OFF.
    const priceAtGrn = false;

    // F4 excess: what came beyond the PO line's pending qty. HOLD_FOR_BILL (default) keeps it at the
    // provisional rate for the bill; KEEP_FREE takes it as free goods (no value); RETURN = sent back at
    // the gate — it is not in Received, only recorded.
    const excessOf: Prisma.Decimal[] = [];
    // batch B (22-12): the extra an earlier save of this GRN kept as free comes back inside Free — it stays marked as extra (keptFreeExcess)
    const storedExtra = new Map<string, Prisma.Decimal>(), typedFree = new Map<string, Prisma.Decimal>();
    if (h.grnId && dto.lines.some((l) => l.poItemId && l.excessAction === 'KEEP_FREE')) {
      const rows = await db.$queryRaw<{ id: string; q: Prisma.Decimal; typed: Prisma.Decimal }[]>`
        SELECT gri_src_item_id AS id, SUM(gri_excess_qty) AS q, SUM(GREATEST(gri_free_qty - gri_excess_qty, 0)) AS typed FROM purchase.pur_grn_item
         WHERE gri_grn_id = ${h.grnId}::uuid AND gri_acc_year = ${h.accYear}::bpchar AND gri_src_doc_type = 'PURCHASE_ORDER' AND gri_excess_action = 'KEEP_FREE' AND NOT gri_is_deleted
         GROUP BY 1`;
      for (const r of rows) { storedExtra.set(r.id, D(r.q)); typedFree.set(r.id, D(r.typed)); }
    }
    for (let i = 0; i < dto.lines.length; i++) {
      const l = dto.lines[i];
      let excess = ZERO;
      if (l.poItemId) {
        const pendingBase = await this.poPendingBase(db, l.poItemId, h.grnId ?? null);
        const f = units.get(l.uomId)!.iuc_to_base_factor;
        const inBase = D(l.receivedQty).plus(D(l.damagedQty)).times(f);
        if (pendingBase != null && inBase.greaterThan(pendingBase)) excess = inBase.minus(Prisma.Decimal.max(pendingBase, 0)).dividedBy(f).toDecimalPlaces(4);
      }
      const action = l.excessAction ?? (excess.greaterThan(0) ? 'HOLD_FOR_BILL' : null);
      if (action === 'RETURN') {
        if (excess.greaterThan(0)) problems.push({ field: `lines.${i}.receivedQty`, code: 'PUR_EXCESS_IN_RECEIVED',
          message: `Line ${l.lineNo}: ${excess.toString()} over the PO is still in Received — what goes back at the gate is not received (key it as Excess).` });
        excessOf.push(D(l.excessQty));
      } else if (action === 'KEEP_FREE' && (excess.greaterThan(0) || (l.poItemId && storedExtra.get(l.poItemId)?.greaterThan(0)))) {
        const freeSent = D(l.freeQty), stored = (l.poItemId && storedExtra.get(l.poItemId)) || ZERO;
        if (l.poItemId) storedExtra.set(l.poItemId, Prisma.Decimal.max(stored.minus(freeSent), ZERO));   // the PO line's next GRN line gets what is left
        // the excess becomes free goods: out of received, into free — on the line and its rows
        const take = Prisma.Decimal.min(excess, D(l.receivedQty));
        l.receivedQty = Number(D(l.receivedQty).minus(take));
        l.freeQty = Number(D(l.freeQty).plus(take));
        let left = take;
        for (const a of l.allocs ?? []) {
          if ((a.bucket ?? 'SALEABLE') !== 'SALEABLE' || !left.greaterThan(0)) continue;
          const m = Prisma.Decimal.min(left, D(a.qty));
          a.qty = Number(D(a.qty).minus(m)); a.freeQty = Number(D(a.freeQty).plus(m)); left = left.minus(m);
        }
        const kept = keptFreeExcess(take, freeSent, stored, l.poItemId ? typedFree.get(l.poItemId) : null);
        if (kept.greaterThan(0)) warnings.push({ field: `lines.${i}.receivedQty`, code: 'PUR_EXCESS_KEPT_FREE', message: `Line ${l.lineNo}: ${kept.toString()} over the PO taken as free goods (no value).` });
        excessOf.push(kept);
      } else {
        if (excess.greaterThan(0)) warnings.push({ field: `lines.${i}.receivedQty`, code: 'PUR_EXCESS_HELD',
          message: `Line ${l.lineNo}: ${excess.toString()} over the PO — received at the provisional rate; the bill must cover it.` });
        excessOf.push(excess);
      }
      l.excessAction = excessOf[i].greaterThan(0) ? (action ?? undefined) : undefined;
    }

    // charges: off-bill only on a GRN (our own labour / freight) — D13
    if (!dto.charges?.length && h.receivedBy?.length && h.payCoolie !== false) dto.charges = await this.coolieFor(db, h.receivedBy);
    for (const c of dto.charges ?? []) if (c.payees?.length) c.payees = await payeeLedgers(db, c.payees, 'header.receivedBy');
    const chg = await this.loadCharges(db, dto.charges ?? []);
    const calc = calcPurchase({
      interState: false, roundOffStep: 0, charges: chg,
      lines: dto.lines.map((l, i) => ({ key: String(l.lineNo), billedQty: this.valuedQty(l, units.get(l.uomId)!, excessOf[i]), countItem: units.get(l.uomId)!.item_count_with_weight, damagedQty: l.damagedQty ?? 0,
        receivedQty: l.receivedQty, freeQty: l.freeQty ?? 0, rate: l.rate, gstPct: 0, toBaseFactor: units.get(l.uomId)!.iuc_to_base_factor, weight: l.weight ?? 0 })),
    });

    // the strip + Check column (ENT-15 shelf life, short vs challan, damage reason, serials)
    const facts: GrnLineFact[] = dto.lines.map((l, i) => {
      const rows = l.allocs?.length
        ? l.allocs.map((a) => ({ bucket: a.bucket ?? 'SALEABLE', qty: D(a.qty).plus(D(a.freeQty)), mfgDate: dateOf(a.mfgDate), expiryDate: dateOf(a.expiryDate), serialNo: a.serialNo ?? null }))
        : [{ bucket: 'SALEABLE', qty: D(l.receivedQty).plus(D(l.freeQty)), mfgDate: null, expiryDate: null, serialNo: null },
           { bucket: 'DAMAGED', qty: D(l.damagedQty), mfgDate: null, expiryDate: null, serialNo: null }].filter((r) => r.qty.greaterThan(0));
      return { index: i, lineNo: l.lineNo, itemId: l.itemId, itemName: units.get(l.uomId)?.item_name ?? null,
        challan: this.challanOf(l, units.get(l.uomId)!), received: D(l.receivedQty), damaged: D(l.damagedQty), free: D(l.freeQty),
        count: this.countShown(l, units.get(l.uomId)!, excessOf[i]),
        damageReasonId: l.damageReasonId ?? null, excess: excessOf[i], excessAction: l.excessAction ?? null, rows,
        rate: D(l.rate), mrp: lowestMrp(l.mrp, (l.allocs ?? []).map((a) => a.mrp)) };
    });
    const { issues, checks } = await this.judge(db, h.companyId, h.branchId, h.docDate, settings, facts);
    // owner 2026-12-02 "refuse zero rate": a charged line (received + damaged) needs a rate > 0, and the GRN must have a value
    // to post — REFUSE entries: a post refuses them, a draft saves and lists them (refusals[]), /validate lists them
    issues.push(...grnValueIssues(dto.lines.map((l, i) => ({ index: i, lineNo: l.lineNo, received: l.receivedQty, damaged: l.damagedQty, rate: l.rate, charged: this.valuedQty(l, units.get(l.uomId)!, excessOf[i]) })),
                                  calc.lines.reduce((s, x) => s.plus(x.netGross), ZERO), calc.offbillCharges));
    // meat shop step 3 — birds, slip kg, kg a bird and road loss of the live bird lines
    const kgCheck = await kgPerBirdCheck(db, h.companyId, h.branchId, dto.lines.some((l) => units.get(l.uomId)!.item_count_with_weight));
    issues.unshift(...dto.lines.flatMap((l, i) => {
      const u = units.get(l.uomId)!;
      return u.item_count_with_weight ? this.countIssues(this.countLineOf(l, u, excessOf[i]), this.challanOf(l, u), D(l.receivedQty).plus(D(l.damagedQty)).plus(this.keptFree(l, excessOf[i])), kgCheck, i, l.lineNo, u.item_name ?? '') : [];
    }));
    return { problems, warnings, sup, units, excessOf, settings, priceAtGrn, calc, issues, checks, underPlaceholder };
  }

  // ── live birds: an item ticked "Count with weight" (meat shop step 3) ──
  /** The slip kg. A live bird line has no default: blank is 0 and stops the post. */
  private challanOf(l: GrnLineDto, u: UnitRow): Prisma.Decimal {
    return D(l.challanQty ?? (u.item_count_with_weight ? 0 : D(l.receivedQty).plus(D(l.damagedQty))));
  }
  /** The kg over the PO taken as free goods: on the slip, but not charged (they are inside Free, out of Received). */
  private keptFree(l: GrnLineDto, excess: Prisma.Decimal | undefined): Prisma.Decimal {
    return l.excessAction === 'KEEP_FREE' ? excess ?? ZERO : ZERO;
  }
  /** What the rate is charged on: the slip kg of live birds less what is kept free (the road loss is in the cost of what came), else received + damaged. */
  private valuedQty(l: GrnLineDto, u: UnitRow, excess: Prisma.Decimal | undefined): Prisma.Decimal {
    return u.item_count_with_weight ? Prisma.Decimal.max(this.challanOf(l, u).minus(this.keptFree(l, excess)), 0) : D(l.receivedQty).plus(D(l.damagedQty));
  }
  private countLineOf(l: GrnLineDto, u: UnitRow, excess: Prisma.Decimal = ZERO): CountLineIn {
    const short = Prisma.Decimal.max(this.challanOf(l, u).minus(this.keptFree(l, excess)).minus(D(l.receivedQty)).minus(D(l.damagedQty)), 0);
    return { billed: this.challanOf(l, u), damaged: D(l.damagedQty), short, toBaseFactor: u.iuc_to_base_factor,
             billedCount: l.challanCount, receivedCount: l.receivedCount, damagedCount: l.damagedCount, minKg: u.item_count_min_kg, maxKg: u.item_count_max_kg, lossPct: u.item_shortage_pct };
  }
  private countShown(l: GrnLineDto, u: UnitRow, excess: Prisma.Decimal) {
    return u.item_count_with_weight ? countView(this.countLineOf(l, u, excess)) : null;
  }
  /** The shared rules, and the GRN's own: the slip kg is needed and is not less than what arrived. */
  private countIssues(c: CountLineIn, sent: Prisma.Decimal, arrived: Prisma.Decimal, kgCheck: 'WARN' | 'REFUSE', index: number, lineNo: number, item: string): PurIssue[] {
    const out = countNotes(judgeCountLine(c, kgCheck), index, lineNo, item, 'challanCount');
    if (sent.greaterThan(0) && !arrived.greaterThan(sent)) return out;
    const params = { sent: sent.toString(), arrived: arrived.toString(), item };
    return [...out.filter((x) => x.code !== LIVE_COUNT.KG_PER_COUNT), { code: LIVE_COUNT.SENT_KG, level: 'REFUSE', lineNo, field: `lines.${index}.challanQty`, needsRight: null, params,
      message: `Line ${lineNo}, ${item}: ${sent.isZero() ? 'enter the kg sent (the slip) in Challan.' : `${params.arrived} came, but only ${params.sent} was sent. Check Challan, Received and Dmg.`}` }];
  }
  /** The live bird items of a saved GRN: a draft follows the item's tick today; a posted / cancelled one the numbers saved on its lines. */
  private async storedCountItems(db: Prisma.TransactionClient | PrismaService, lines: PurGrnItem[], draft: boolean): Promise<Map<string, CountItem>> {
    const ids = [...new Set(lines.filter((l) => draft || l.griChallanCount !== null).map((l) => l.griItemId))];
    const saved = lines.filter((l) => l.griChallanCount !== null).map((l) => l.griItemId);
    return new Map(ids.length ? (await db.$queryRaw<CountItem[]>`
      SELECT item_id, item_name_en AS name, item_count_min_kg AS min_kg, item_count_max_kg AS max_kg, item_shortage_pct AS loss
        FROM inventory.item_master WHERE item_id = ANY(${ids}::uuid[]) AND (item_count_with_weight OR item_id = ANY(${saved}::uuid[]))`).map((r) => [r.item_id, r]) : []);
  }
  private storedKeptFree(l: PurGrnItem): Prisma.Decimal { return l.griExcessAction === 'KEEP_FREE' ? l.griExcessQty : ZERO; }
  private storedCountLine(l: PurGrnItem, it: CountItem): CountLineIn {
    return { billed: l.griChallanQty, damaged: l.griDamagedQty,
             short: Prisma.Decimal.max(l.griChallanQty.minus(this.storedKeptFree(l)).minus(l.griReceivedQty).minus(l.griDamagedQty), 0), toBaseFactor: l.griToBaseFactor,
             billedCount: l.griChallanCount, receivedCount: l.griReceivedCount, damagedCount: l.griDamagedCount, minKg: it.min_kg, maxKg: it.max_kg, lossPct: it.loss };
  }
  private storedCountShown(l: PurGrnItem, items: Map<string, CountItem>, draft: boolean) {
    const it = items.get(l.griItemId);
    return it && (draft || l.griChallanCount !== null) ? countView(this.storedCountLine(l, it)) : null;
  }
  /** The three counts a line saves: all of them for a live bird line with the birds sent, else none. */
  private savedCounts(l: GrnLineDto, u: UnitRow) {
    if (!u.item_count_with_weight || !l.challanCount) return {};
    const dead = l.damagedCount ?? 0;
    return { griChallanCount: l.challanCount, griReceivedCount: l.receivedCount ?? l.challanCount - dead, griDamagedCount: dead };
  }

  /** The strip + Check column for a set of line facts (validate / save / get / post). */
  private async judge(db: Prisma.TransactionClient | PrismaService, companyId: string, branchId: string, docDate: string,
                      settings: { shelfLifeMode: 'OFF' | 'WARN' | 'REFUSE'; minShelfLifePct: number }, facts: GrnLineFact[]) {
    const tx = db as Prisma.TransactionClient;
    const [shelf, serial] = await Promise.all([
      grnShelfLife(tx, settings.minShelfLifePct, docDate, facts),
      serialFacts(tx, companyId, branchId, docDate, facts.map((f) => ({ itemId: f.itemId, serials: [] })) as unknown as LineFact[]),
    ]);
    return judgeGrnLines(facts, shelf, settings.shelfLifeMode, serial.tracked);
  }

  /** POST /grns/validate — the server's figures for a GRN being keyed, the strip and the Check column. Writes nothing. */
  async validate(dto: SaveGrnDto) {
    // txn date rule P2-1: the date refusals are collected (checkDocDate), never thrown; an edit of a POSTED GRN is judged as its amend
    const stored = dto.header.grnId ? await storedGrnDates(this.prisma as unknown as Prisma.TransactionClient, dto.header.grnId, dto.header.accYear) : null;
    // owner 16-12 (A): another company's / branch's GRN is the save's 409 PUR_DOC_OTHER_BRANCH — listed here, first
    const otherBranch = await otherBranchRefusals(this.prisma as unknown as Prisma.TransactionClient, stored, dto.header);
    const dates = await this.saveDateRefusals(this.prisma, dto, stored, this.ctx.getUserId() ?? '');
    const p = await this.prepare(this.prisma, dto);
    const issues: PurIssue[] = [
      ...otherBranch,
      ...dates.map((x) => ({ code: x.code, level: 'REFUSE' as const, lineNo: lineNoOf(dto, x.field), field: x.field, message: x.message, needsRight: null,
                             params: x.params, ...(x.rule ? { rule: x.rule } : {}) })),
      ...p.problems.map((x) => ({ ...x, level: 'REFUSE' as const, lineNo: lineNoOf(dto, x.field), needsRight: null })),
      ...p.warnings.map((x) => ({ ...x, level: 'WARN' as const, lineNo: lineNoOf(dto, x.field), needsRight: null })),
      ...p.issues,
      ...(dto.header.supplierId ? [] : [{ ...blankSupplierIssue(await blankSupplierOutcome(this.prisma as unknown as Prisma.TransactionClient, dto.header.companyId, dto.header.branchId)),
                                           lineNo: null, needsRight: null }]),
    ];
    const poRefs = await this.poRefsOf(this.prisma, dto.lines.map((l) => l.poItemId).filter((x): x is string => !!x), 'poi');
    const godown = await this.prisma.$queryRaw<{ gdl_name: string }[]>`SELECT gdl_name FROM inventory.godown_locations WHERE gdl_id = ${dto.header.godownId}::uuid`;
    const c = p.calc;
    const lines = dto.lines.map((l, i) => ({
      lineNo: l.lineNo, receivedQty: String(l.receivedQty), freeQty: String(l.freeQty ?? 0), excessQty: (p.excessOf[i] ?? ZERO).toString(), excessAction: l.excessAction ?? null,
      count: p.units.get(l.uomId) ? this.countShown(l, p.units.get(l.uomId)!, p.excessOf[i] ?? ZERO) : null,
      value: c ? c.lines[i].netGross.toFixed(2) : null, offbillShare: c ? c.lines[i].offbillShare.toFixed(2) : null, check: p.checks.get(l.lineNo) ?? null,
    }));
    const charges = c ? c.charges.map((ch, i) => ({ chgId: dto.charges![i].chgId, amount: ch.amount.abs().toFixed(2), payees: ch.payees.map((x) => ({ partyId: x.partyId, amount: x.amount.abs().toFixed(2) })) })) : [];
    return jsonSafe({
      header: { supplierName: p.sup?.sup_name ?? null, godownName: godown[0]?.gdl_name ?? null, poRefs, transport: dto.header.transport ? this.bandInput(dto.header.transport, dto.header, p.sup?.sup_name ?? null) : null },
      lines, charges,
      totals: c ? this.totalsOf(dto.lines.map((l, i) => ({ factor: p.units.get(l.uomId)?.iuc_to_base_factor ?? D(1), challan: this.challanOf(l, p.units.get(l.uomId)!),
                    received: D(l.receivedQty), damaged: D(l.damagedQty), free: D(l.freeQty), value: c.lines[i].netGross, count: this.countShown(l, p.units.get(l.uomId)!, p.excessOf[i]) })), c.offbillCharges) : null,
      warnings: issues.filter((x) => x.level === 'WARN'), refusals: issues.filter((x) => x.level === 'REFUSE'),
    });
  }

  /** The six cells of the totals strip. Live birds: their short is road loss (roadLossBase), not short; `birds` = null without them. */
  private totalsOf(rows: { factor: Prisma.Decimal; challan: Prisma.Decimal; received: Prisma.Decimal; damaged: Prisma.Decimal; free: Prisma.Decimal; value: Prisma.Decimal;
                           count: ReturnType<typeof countView> | null }[], offbill: Prisma.Decimal) {
    let road = ZERO, anyBirds = false;
    const birds = { received: 0, dead: 0 };
    let rec = ZERO, dmg = ZERO, free = ZERO, short = ZERO, val = ZERO, shortLines = 0;
    for (const r of rows) {
      rec = rec.plus(r.received.times(r.factor)); dmg = dmg.plus(r.damaged.times(r.factor)); free = free.plus(r.free.times(r.factor)); val = val.plus(r.value);
      const s = r.challan.minus(r.received).minus(r.damaged);
      if (r.count) {
        anyBirds = true; birds.received += r.count.received ?? 0; birds.dead += r.count.damaged ?? 0;
        road = road.plus(D(r.count.roadLossKg));
        continue;
      }
      if (s.greaterThan(0)) { short = short.plus(s.times(r.factor)); shortLines++; }
    }
    return { lines: rows.length, receivedBase: rec.toString(), damagedBase: dmg.toString(), freeBase: free.toString(), shortBase: short.toString(), shortLines, roadLossBase: road.toString(), birds: anyBirds ? birds : null,
             offbillCharges: offbill.abs().toFixed(2), provisionalValue: val.toFixed(2), total: val.plus(offbill.abs()).toFixed(2) };
  }

  /** The POs the lines draw on (multi-PO GRN): from PO line ids ('poi') or PO ids ('po'). */
  private async poRefsOf(db: Prisma.TransactionClient | PrismaService, ids: string[], kind: 'poi' | 'po') {
    if (!ids.length) return [] as { poId: string; accYear: string; refno: string }[];
    return kind === 'poi'
      ? db.$queryRaw<{ poId: string; accYear: string; refno: string }[]>`
          SELECT DISTINCT po.po_id AS "poId", po.po_acc_year AS "accYear", po.po_refno AS "refno" FROM purchase.pur_order_item poi
            JOIN purchase.pur_order po ON po.po_id = poi.poi_po_id AND po.po_acc_year = poi.poi_acc_year WHERE poi.poi_id = ANY(${[...new Set(ids)]}::uuid[]) ORDER BY 3`
      : db.$queryRaw<{ poId: string; accYear: string; refno: string }[]>`
          SELECT po_id AS "poId", po_acc_year AS "accYear", po_refno AS "refno" FROM purchase.pur_order WHERE po_id = ANY(${[...new Set(ids)]}::uuid[]) ORDER BY 3`;
  }

  private bandInput(t: PurchaseTransportDto, h: GrnHeaderDto, supplierName: string | null): TransportBandInput {
    return {
      direction: 'INWARD', from: { name: supplierName }, to: { godownId: h.godownId, branchId: h.branchId },
      mode: t.mode ?? null, transporterId: t.transporterId ?? null, transporterName: t.transporterName?.trim() || null,
      transporterGstin: t.transporterGstin?.trim() || null, lrNo: t.lrNo?.trim() || null, lrDate: t.lrDate?.slice(0, 10) ?? null,
      distanceKm: t.distanceKm ?? null, remarks: t.remarks?.trim() || null,
    };
  }

  /** The transport band: omitted = kept, null / all blank = removed. */
  private async writeTransport(tx: Prisma.TransactionClient, h: GrnHeaderDto, supplierName: string | null, grnId: string, refno: string, actor: string) {
    if (h.transport === undefined) return;
    const ref = { docType: 'GRN' as const, docId: grnId, accYear: h.accYear, companyId: h.companyId, branchId: h.branchId, docRefno: refno };
    const t = h.transport;
    const carriage = t && (t.mode || t.transporterId || t.transporterName?.trim() || t.transporterGstin?.trim() || t.lrNo?.trim() || t.lrDate || t.distanceKm != null || t.remarks?.trim());
    if (!t || !carriage) { await this.transportBand.remove(tx, ref, actor); return; }
    const input = this.bandInput(t, h, supplierName);
    if (input.transporterId) {
      const [m] = await tx.$queryRaw<{ trn_name: string; trn_gstin: string | null }[]>`SELECT trn_name, trn_gstin FROM public.transporter_master WHERE trn_id = ${input.transporterId}::uuid AND NOT trn_is_deleted`;
      if (!m) purNotFound(`Transporter ${input.transporterId} not found`, 'PUR_TRANSPORTER_NOT_FOUND', 'header.transport.transporterId');
      input.transporterName = input.transporterName ?? m.trn_name;
      input.transporterGstin = input.transporterGstin ?? m.trn_gstin ?? null;
    }
    await this.transportBand.write(tx, ref, input, actor, { gdrId: null });
  }

  async save(dto: SaveGrnDto) {
    const actor = this.actor();
    const h = dto.header;
    // D2: a draft may wait for its supplier; a post (and an amend, which posts) may not — unless the company switch
    // purchase.grn_supplier_required is OFF and the operator said Yes to SUPPLIER NOT KNOWN (409 PUR_GRN_UNKNOWN_SUPPLIER_ASK):
    // then the GRN goes under the placeholder and every placeholder rule applies
    if (h.post && !h.supplierId) {
      // review N6: a value refusal (no rate / nothing to post) comes before the question, never after a Yes
      const pre = grnSentValueIssues(dto);
      if (pre.length) purRefuseMany(pre[0].message, pre.map((x) => ({ field: x.field, code: x.code, message: x.message, ...(x.params ? { params: x.params } : {}) })));
      // txn date rule P2-1: a date refusal comes before the question too (N6) — judged again under the row lock below
      const stored = h.grnId ? await storedGrnDates(this.prisma as unknown as Prisma.TransactionClient, h.grnId, h.accYear) : null;
      // owner 16-12 (A): so does another branch's GRN (N6) — judged again under the row lock below
      if (stored) await refuseOtherBranchResave(this.prisma as unknown as Prisma.TransactionClient, stored, h);
      const before = await this.saveDateRefusals(this.prisma, dto, stored, actor);
      if (before.length) throwTxnDate(before);
      h.supplierId = await resolveBlankSupplier(this.prisma as unknown as Prisma.TransactionClient,
                                                { companyId: h.companyId, branchId: h.branchId, confirmed: h.unknownSupplierConfirmed === true });
    }
    const warnings: PurIssue[] = [];
    const id = await this.prisma.$transaction(async (tx) => {
      let grnId = h.grnId ?? null;
      let cur: PurGrn | null = null;
      if (grnId) {
        // two saves of one GRN queue up
        await tx.$executeRaw`SELECT 1 FROM purchase.pur_grn WHERE grn_id = ${grnId}::uuid AND grn_acc_year = ${h.accYear}::bpchar FOR UPDATE`;
        cur = await tx.purGrn.findFirst({ where: { grnId, grnAccYear: h.accYear, grnIsDeleted: false } });
        if (!cur) purNotFound(`GRN ${grnId} not found`);
      }
      // #15 / #16: a POSTED GRN saved again with post = true is AMENDED in place
      const amending = cur?.grnStatus === 'POSTED' && !!h.post;
      if (cur && cur.grnStatus !== 'DRAFT' && !amending) {
        purConflict(cur.grnStatus === 'POSTED' ? `${cur.grnRefno} is POSTED — a posted GRN is amended with Post (post = true).` : `${cur.grnRefno} is ${cur.grnStatus} — only a draft can be edited.`,
                    PUR.NOT_DRAFT, 'grnId');
      }
      // owner 16-12 (A): a draft re-save / amend stays in the GRN's own company / branch: another one is 409 PUR_DOC_OTHER_BRANCH, never a move
      if (cur) await refuseOtherBranchResave(tx, { companyId: cur.grnCompanyId, branchId: cur.grnBranchId, refno: cur.grnRefno }, h);
      // txn date rule P2-1 (plan §5.8 row 1): the doc date — NEW (a draft is re-judged at every save), AMEND on a POSTED GRN
      // (B1: not out of / into locked books, a changed date needs the Change date tick, never another year) — and challan /
      // e-way bill / LR / mfg ≤ the doc date; every date refusal in one 422 before any write
      const dateRefusals = await this.saveDateRefusals(tx, dto, cur ? { status: cur.grnStatus, accYear: cur.grnAccYear.trim(), companyId: cur.grnCompanyId, branchId: cur.grnBranchId,
                                                                        docDate: amending ? isoDate(cur.grnDocDate) : null } : null, actor);
      if (dateRefusals.length) throwTxnDate(dateRefusals);
      if (amending) {
        const block = await this.amendBlockOf(tx, cur!);
        if (block) purConflict(block.message, block.code, 'header.grnId');
      }
      const p = await this.prepare(tx, dto);
      if (p.problems.length) purRefuseMany(p.problems[0].message, p.problems);
      const { units, excessOf, priceAtGrn } = p;
      const calc = p.calc!;
      // the strip: REFUSE entries stop a post (a draft still saves) unless overridden (needsRight OVERRIDE)
      const refusals = p.issues.filter((x) => x.level === 'REFUSE' && !(h.overrideWarnings && x.needsRight === 'OVERRIDE'));
      if (h.post && refusals.length) purRefuseMany(refusals[0].message, refusals.map((x) => ({ field: x.field, code: x.code, message: x.message, ...(x.params ? { params: x.params } : {}) })));
      // D6: the supplier's challan / invoice no already on another live GRN of his — 409 confirmable until challanDupConfirmed.
      // Not asked under the placeholder (Pending GRNs S-C): SUPPLIER NOT KNOWN's challans are many suppliers' numbers.
      if (!p.underPlaceholder) await assertChallanFree(tx, { companyId: h.companyId, supplierId: h.supplierId ?? null, challanNo: h.challanNo, supplierInvNo: h.supplierInvNo,
        excludeGrnId: cur?.grnId ?? null, confirmed: h.challanDupConfirmed,
        fields: challanFieldsToAsk(cur ? { supplierId: cur.grnSupplierId, challanNo: cur.grnChallanNo, supplierInvNo: cur.grnSupplierInvNo, status: cur.grnStatus } : null,
                                   { supplierId: h.supplierId ?? null, challanNo: h.challanNo, supplierInvNo: h.supplierInvNo, post: !!h.post }) });
      warnings.push(...p.warnings.map((x) => ({ ...x, level: 'WARN' as const, lineNo: lineNoOf(dto, x.field), needsRight: null })), ...p.issues);
      // a draft saved without its supplier: what its post will meet (refusals[] REFUSE, or the WARN that it will be asked)
      if (!h.supplierId) warnings.push({ ...blankSupplierIssue(await blankSupplierOutcome(tx, h.companyId, h.branchId)), lineNo: null, needsRight: null });

      let slno: bigint, refno: string, isNew = false;
      let receivedAt: Date = h.receivedAt ? new Date(h.receivedAt) : new Date();
      let amend: GrnAmend | null = null;
      if (cur) {
        slno = cur.grnSlno; refno = cur.grnRefno;
        if (!h.receivedAt && cur.grnReceivedAt) receivedAt = cur.grnReceivedAt;   // kept unless typed again
        if (amending) amend = await this.unwindForAmend(tx, cur, h.amendReason?.trim() || null, actor);
        await tx.purItemAlloc.deleteMany({ where: { piaDocType: DOC, piaDocId: cur.grnId, piaAccYear: h.accYear } });
        await tx.purGrnItem.deleteMany({ where: { griGrnId: cur.grnId, griAccYear: h.accYear } });
        await tx.$executeRaw`DELETE FROM public.txn_charge_detail WHERE cd_doc_type = ${DOC} AND cd_doc_id = ${cur.grnId}::uuid AND cd_acc_year = ${h.accYear}::bpchar`;
      } else {
        ({ slno, refno } = await allocateDocNumber(tx, 'GRN', h.companyId, h.branchId, h.accYear, h.deviceId));
        isNew = true;
      }
      // txn date rule P2-1: the received date-time is the doc date's (one widget on the screen) — the moment whose BUSINESS day
      // (IST − till.day_cutoff) is docDate at the sent time of day (before the cut-off = docDate + 1), never after now
      const rc = await receivedAtClock(tx, { companyId: cur?.grnCompanyId ?? h.companyId, branchId: cur?.grnBranchId ?? h.branchId });
      receivedAt = receivedAtOnDocDate(h.docDate, receivedAt, rc.cutoff, rc.now);
      const provisional = calc.lines.reduce((s, l) => s.plus(l.netGross), ZERO);
      const data = {
        // the device stays the one that numbered it (its code is in the refno; ux_grn_device_slno is per device)
        grnCompanyId: h.companyId, grnBranchId: h.branchId, grnAccYear: h.accYear, grnDeviceId: cur?.grnDeviceId ?? h.deviceId, grnSlno: slno, grnRefno: refno,
        grnDocDate: dateOf(h.docDate)!, grnSupplierId: h.supplierId ?? null, grnGodownId: h.godownId, grnChallanNo: h.challanNo ?? null,
        grnChallanDate: dateOf(h.challanDate), grnSupplierInvNo: h.supplierInvNo ?? null,
        grnReceivedAt: receivedAt, grnReceivedBy: h.receivedBy ?? [], grnSupervisorId: h.supervisorId ?? null, grnAreaId: h.areaId ?? null,
        grnVehicleNo: h.vehicleNo ?? null, grnDriverName: h.driverName ?? null, grnEwbNo: h.ewbNo ?? null, grnEwbDate: dateOf(h.ewbDate),
        grnPackagesSent: h.packagesSent ?? null, grnPackagesReceived: h.packagesReceived ?? null,
        grnProvisionalValue: provisional, grnOffbillCharges: calc.offbillCharges, grnRemarks: h.remarks ?? null, grnStatus: amending ? 'POSTED' : 'DRAFT',
      };
      if (isNew) grnId = (await tx.purGrn.create({ data: { ...data, grnCreatedBy: actor }, select: { grnId: true } })).grnId;
      else await tx.purGrn.update({ where: { grnId_grnAccYear: { grnId: grnId!, grnAccYear: h.accYear } }, data: { ...data, grnModifiedBy: actor, grnModifiedOn: new Date(), grnRevisionNo: { increment: 1 } } });

      for (let i = 0; i < dto.lines.length; i++) {
        const l = dto.lines[i], o = calc.lines[i], u = units.get(l.uomId)!;
        const row = await tx.purGrnItem.create({ data: {
          griGrnId: grnId!, griCompanyId: h.companyId, griBranchId: h.branchId, griAccYear: h.accYear, griLineNo: l.lineNo,
          griItemId: l.itemId, griUomId: l.uomId, griBaseUomId: u.base_iuc_id, griToBaseFactor: u.iuc_to_base_factor, griHsnCode: u.item_hsn_code, griWeight: l.weight ?? null,
          griSrcDocType: l.poItemId ? 'PURCHASE_ORDER' : null, griSrcDocId: l.poItemId ? await this.poIdOf(tx, l.poItemId) : null,
          griSrcDocYear: l.poItemId ? (l.poItemAccYear ?? h.accYear) : null, griSrcItemId: l.poItemId ?? null,
          ...this.savedCounts(l, u), griChallanQty: this.challanOf(l, u), griReceivedQty: D(l.receivedQty), griDamagedQty: D(l.damagedQty),
          griDamageReasonId: l.damageReasonId ?? null, griFreeQty: D(l.freeQty), griExcessQty: excessOf[i], griExcessAction: l.excessAction ?? null,
          griProvisionalRate: D(l.rate), griOffbillShare: o.offbillShare, griValue: o.netGross, griMrp: l.mrp ?? null, griSellA: l.sellA ?? null,
          griSellB: l.sellB ?? null, griSellC: l.sellC ?? null, griSellD: l.sellD ?? null,
          griPriceUpdateResult: priceAtGrn ? 'NONE' : 'OFF',
          griRemarks: l.remarks ?? null, griCreatedBy: actor,
        }, select: { griId: true } });
        const allocs = l.allocs?.length ? l.allocs : [
          ...(D(l.receivedQty).plus(D(l.freeQty)).greaterThan(0) ? [{ bucket: 'SALEABLE', qty: l.receivedQty, freeQty: l.freeQty ?? 0 }] : []),
          ...(D(l.damagedQty).greaterThan(0) ? [{ bucket: 'DAMAGED', qty: l.damagedQty!, freeQty: 0 }] : []),
        ] as PurchaseAllocDto[];
        const sum = allocs.reduce((s, a) => s.plus(D(a.qty)).plus(D(a.freeQty)), ZERO);
        const want = D(l.receivedQty).plus(D(l.damagedQty)).plus(D(l.freeQty));
        if (!sum.equals(want)) purRefuse(`Line ${l.lineNo}: the batch split adds up to ${sum}, it must be ${want} (received + damaged + free)`, PUR.ALLOC_SUM_MISMATCH, `lines.${i}.allocs`);
        let k = 0;
        for (const a of allocs) {
          await tx.purItemAlloc.create({ data: {
            piaCompanyId: h.companyId, piaBranchId: h.branchId, piaAccYear: h.accYear, piaDocType: DOC, piaDocId: grnId!, piaLineId: row.griId, piaRowNo: ++k,
            piaGodownId: a.godownId ?? h.godownId, piaBucket: a.bucket ?? 'SALEABLE', piaBatchNo: a.batchNo?.trim() || null,
            piaMfgDate: dateOf(a.mfgDate), piaExpiryDate: dateOf(a.expiryDate), piaMrp: a.mrp ?? l.mrp ?? null, piaSalePrice: a.salePrice ?? l.sellA ?? null,
            piaSerialNo: a.serialNo?.trim() || null, piaSizeId: a.sizeId ?? null, piaColourId: a.colourId ?? null, piaModel: a.model ?? null,
            piaQty: D(a.qty), piaFreeQty: D(a.freeQty), piaCreatedBy: actor,
          } });
        }
      }
      await this.writeCharges(tx, dto, calc.charges, grnId!, slno, h, actor);
      await this.writeTransport(tx, h, p.sup?.sup_name ?? null, grnId!, refno, actor);
      if (isNew) await statusLog(tx, { companyId: h.companyId, branchId: h.branchId, accYear: h.accYear, docType: TxnStatusDocType.GRN, docId: grnId!, refno, event: TxnStatusEvent.CREATED, from: null, to: 'DRAFT', actor, deviceId: h.deviceId });
      if (h.post) {
        const notes = await this.postInTx(tx, grnId!, h.accYear, actor, { override: !!h.overrideWarnings, reason: h.overrideReason ?? null }, amend);
        // the strip's own entries (shelf life, rate above MRP) are in p.issues already
        warnings.push(...notes.filter((n) => n.code !== 'PUR_SHELF_LIFE' && n.code !== PUR.RATE_ABOVE_MRP).map((n) => ({ ...n, level: 'WARN' as const, lineNo: lineNoOf(dto, n.field), needsRight: null })));
      }
      return grnId!;
    }, { timeout: 60000, maxWait: 10000 }).catch(refuseDocNumberClash);   // a number clash = 409 SEQUENCE_NUMBER_TAKEN, never a 500
    return { ...(await this.get(id, h.accYear)), warnings: warnings.filter((w) => w.level === 'WARN'), refusals: h.post ? [] : warnings.filter((w) => w.level === 'REFUSE') };
  }

  /**
   * #15 / #16 — an amend's first half, after amendBlockOf passed: the posting undone exactly as cancel() does it, the GRN
   * left POSTED. The voucher goes back to DRAFT with its legs retired (retireForRestate) so the re-post restates it under
   * the same number — no Rev mirror per amend, as the Sale Bill / receipt amend. Returns what the re-post needs.
   */
  private async unwindForAmend(tx: Prisma.TransactionClient, g: PurGrn, reason: string | null, actor: string): Promise<GrnAmend> {
    const why = `GRN ${g.grnRefno} amended (revision ${g.grnRevisionNo + 1})${reason ? `: ${reason}` : ''}`.slice(0, 250);
    // the batch numbers its earlier post(s) were given (textile: their size / colour / model rows), before the shadow goes
    const given = await tx.$queryRaw<{ b: string }[]>`
      SELECT DISTINCT d.sbd_batch_no AS b FROM stock.stock_batch_detail d
       WHERE NOT d.sbd_is_deleted
         AND d.sbd_src_doc_id IN (SELECT s.svh_id FROM stock.stock_voucher s WHERE s.svh_link_src_module = 'PURCHASE' AND s.svh_link_src_doc_type = ${DOC}
                                     AND s.svh_link_src_doc_id = ${g.grnId}::uuid AND s.svh_acc_year = ${g.grnAccYear}::bpchar)`;
    const prev = await tx.purGrnItem.findMany({ where: { griGrnId: g.grnId, griAccYear: g.grnAccYear, griIsDeleted: false } });
    await cancelShadowStock(tx, this.stockPosting, DOC, g.grnId, g.grnAccYear, g.grnCompanyId, g.grnBranchId, this.rules(), actor, why);
    const restateVoucherId = g.grnPostedVoucherId && (await this.vouchers.retireForRestate(tx, g.grnPostedVoucherId, g.grnAccYear, actor)) ? g.grnPostedVoucherId : null;
    await withdrawBillRows(tx, DOC, g.grnId, actor);
    await tx.purShortage.updateMany({ where: { pshSrcDocType: DOC, pshSrcDocId: g.grnId, pshIsDeleted: false }, data: { pshIsDeleted: true, pshModifiedBy: actor, pshModifiedOn: new Date() } });
    return {
      restateVoucherId, reason,
      keepBatches: new Set(given.map((r) => r.b.trim().toUpperCase())),
      prevPrices: new Map(prev.map((l) => [priceKey(l), { mrp: l.griMrp, levels: [l.griSellA, l.griSellB, l.griSellC, l.griSellD], result: l.griPriceUpdateResult }])),
    };
  }

  /**
   * Why a POSTED GRN may not be amended now, or null (#15 / #16). Read-only: the amend's refusal and GET header.amendBlock.
   * In order: D4 — any purchase bill line names it, DRAFT bills too (PUR_GRN_AMEND_BILLED); the cancel's own refusals —
   * a live return, coolie already paid, a shortage already received / closed (PUR_EDIT_LOCKED_PAID, as cancel); D3 —
   * its goods have moved (PUR_GRN_AMEND_STOCK_MOVED, stockMovedOf).
   */
  private async amendBlockOf(db: Prisma.TransactionClient | PrismaService, g: Pick<PurGrn, 'grnId' | 'grnAccYear' | 'grnRefno' | 'grnCompanyId' | 'grnBranchId'>): Promise<GrnAmendBlock | null> {
    const q = db as Prisma.TransactionClient;
    const bills = await q.$queryRaw<{ refno: string; drafts: bigint }[]>`
      SELECT p.pi_refno AS refno, count(*) FILTER (WHERE p.pi_status = 'DRAFT') AS drafts
        FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
       WHERE pii.pii_src_doc_type = 'GRN' AND pii.pii_src_doc_id = ${g.grnId}::uuid AND NOT pii.pii_is_deleted
         AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED'
       GROUP BY p.pi_refno ORDER BY 1 LIMIT 3`;
    if (bills.length) {
      const list = bills.map((b) => (Number(b.drafts) > 0 ? `${b.refno} (draft)` : b.refno)).join(', ');
      return { code: GRN_AMEND_BILLED, message: `${g.grnRefno} is on ${list} — it can't be amended. Cancel / change that bill first.` };
    }
    const returns = await q.$queryRaw<{ pr_refno: string }[]>`
      SELECT DISTINCT pr.pr_refno FROM purchase.pur_return pr
       WHERE pr.pr_src_doc_id = ${g.grnId}::uuid AND pr.pr_status <> 'CANCELLED' AND NOT pr.pr_is_deleted ORDER BY 1 LIMIT 3`;
    if (returns.length) return { code: PUR.EDIT_LOCKED_PAID, message: `${g.grnRefno} has return ${returns.map((r) => r.pr_refno).join(', ')} against it — it can't be amended. Cancel the return first.` };
    const [paid] = await q.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM accounts.acc_bill_balance WHERE abl_src_doc_type = ${DOC} AND abl_src_doc_id = ${g.grnId}::uuid AND NOT abl_is_deleted
         AND (abl_alloc_amount + abl_disc_amount + abl_writeoff_amount) <> 0`;
    if (Number(paid.n) > 0) return { code: PUR.EDIT_LOCKED_PAID, message: `${g.grnRefno}: the loadmen are already paid — it can't be amended. Undo that payment first.` };
    const [touched] = await q.$queryRaw<{ n: bigint }[]>`
      SELECT count(*) AS n FROM purchase.pur_shortage s
       WHERE (s.psh_src_doc_id = ${g.grnId}::uuid OR s.psh_bill_doc_id = ${g.grnId}::uuid) AND NOT s.psh_is_deleted
         AND (EXISTS (SELECT 1 FROM purchase.pur_shortage_receipt_item i JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
                       WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status <> 'CANCELLED')
           OR COALESCE((SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted), 0) <> 0)`;
    if (Number(touched.n) > 0) return { code: PUR.EDIT_LOCKED_PAID, message: `${g.grnRefno}: a shortage of it is already received or closed — it can't be amended. Cancel that first.` };
    const moved = await this.stockMovedOf(q, g);
    return moved ? { code: GRN_AMEND_STOCK_MOVED, message: moved } : null;
  }

  /**
   * D3 (user 2026-11-04, the bill-amend rule D25): has anything gone out of what this GRN brought in? Two readings, per
   * allocation row of its live posting:
   *  - a TRACKED lot (track signature <> 'N') this GRN created (its first inward was one of the GRN's shadow vouchers):
   *    ANY unreversed outward ledger row of another document on the lot — sold, transferred, adjusted, moved bucket,
   *    returned — blocks, even if something came back since;
   *  - a plain item's lot (signature 'N', one lot per item) or a tracked lot that was there before: the godown / bucket
   *    holds less than the GRN brought into it (the unwind would take stock that is no longer there).
   * Returns the message for the first line it finds, else null.
   */
  private async stockMovedOf(q: Prisma.TransactionClient, g: Pick<PurGrn, 'grnId' | 'grnAccYear' | 'grnRefno' | 'grnCompanyId' | 'grnBranchId'>): Promise<string | null> {
    const [m] = await q.$queryRaw<{ kind: string; line_no: number; item_name: string | null; batch_no: string | null; base_in: Prisma.Decimal | null;
                                     on_hand: Prisma.Decimal | null; godown: string | null; unit: string | null }[]>`
      WITH sh AS (
        SELECT s.svh_id FROM stock.stock_voucher s
         WHERE s.svh_link_src_module = 'PURCHASE' AND s.svh_link_src_doc_type = ${DOC} AND s.svh_link_src_doc_id = ${g.grnId}::uuid AND s.svh_acc_year = ${g.grnAccYear}::bpchar
      ), r AS (
        SELECT a.pia_lot_id AS lot_id, a.pia_godown_id AS godown_id, a.pia_bucket AS bucket, gri.gri_line_no AS line_no, gri.gri_item_id AS item_id,
               gri.gri_base_uom_id AS base_uom_id, (a.pia_qty + a.pia_free_qty) * gri.gri_to_base_factor AS base_in
          FROM purchase.pur_item_alloc a
          JOIN purchase.pur_grn_item gri ON gri.gri_id = a.pia_line_id AND gri.gri_acc_year = a.pia_acc_year AND NOT gri.gri_is_deleted
         WHERE a.pia_doc_type = ${DOC} AND a.pia_doc_id = ${g.grnId}::uuid AND a.pia_acc_year = ${g.grnAccYear}::bpchar AND NOT a.pia_is_deleted
           AND a.pia_lot_id IS NOT NULL AND a.pia_qty + a.pia_free_qty > 0
           AND NOT (a.pia_bucket = 'DAMAGED' AND COALESCE(gri.gri_damaged_count, 0) > 0)   -- dead birds: this GRN's own write-off took them out
      ), own AS (
        SELECT DISTINCT r.lot_id FROM r JOIN stock.stock_lot l ON l.slt_id = r.lot_id
         WHERE l.slt_track_signature <> 'N' AND l.slt_inward_src_doc_id IN (SELECT svh_id FROM sh)
      ), hit AS (
        SELECT 'OUT' AS kind, min(r.line_no) AS line_no, r.item_id, max(l.slt_batch_no) AS batch_no, NULL::numeric AS base_in, NULL::numeric AS on_hand,
               NULL::uuid AS godown_id, NULL::uuid AS base_uom_id
          FROM r JOIN stock.stock_lot l ON l.slt_id = r.lot_id
         WHERE r.lot_id IN (SELECT lot_id FROM own)
           AND EXISTS (SELECT 1 FROM stock.stock_ledger sml
                        WHERE sml.sml_lot_id = r.lot_id AND sml.sml_direction = -1 AND sml.sml_src_doc_id NOT IN (SELECT svh_id FROM sh)
                          AND ${unreversedLedgerRow()})
         GROUP BY r.lot_id, r.item_id
        UNION ALL
        SELECT 'LEFT', min(r.line_no), r.item_id, NULL, sum(r.base_in), COALESCE(max(b.sbl_on_hand_qty), 0), r.godown_id, max(r.base_uom_id::text)::uuid
          FROM r LEFT JOIN stock.stock_balance b
               ON b.sbl_company_id = ${g.grnCompanyId}::uuid AND b.sbl_branch_id = ${g.grnBranchId}::uuid AND b.sbl_godown_id = r.godown_id
              AND b.sbl_item_id = r.item_id AND b.sbl_lot_id = r.lot_id AND b.sbl_bucket = r.bucket AND NOT b.sbl_is_deleted
         WHERE r.lot_id NOT IN (SELECT lot_id FROM own)
         GROUP BY r.godown_id, r.item_id, r.lot_id, r.bucket
        HAVING COALESCE(max(b.sbl_on_hand_qty), 0) < sum(r.base_in)
      )
      SELECT h.kind, h.line_no, im.item_name_en AS item_name, h.batch_no, h.base_in, h.on_hand, gd.gdl_name AS godown, u.unit_name AS unit
        FROM hit h
        LEFT JOIN inventory.item_master im ON im.item_id = h.item_id
        LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = h.godown_id
        LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = h.base_uom_id
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
       ORDER BY h.line_no LIMIT 1`;
    if (!m) return null;
    const what = `${g.grnRefno} line ${m.line_no}${m.item_name ? ` (${m.item_name})` : ''}`;
    if (m.kind === 'OUT') return `${what}: goods have already gone out of ${m.batch_no ? `batch ${m.batch_no}` : 'its lot'} (sold, moved, adjusted or returned) — it can't be amended.`;
    const n = (v: Prisma.Decimal | null) => D(v).toDecimalPlaces(3).toString();
    return `${what}: ${m.godown ?? 'the godown'} holds ${n(m.on_hand)}${m.unit ? ` ${m.unit}` : ''} of the ${n(m.base_in)} it brought in — it can't be amended.`;
  }

  /** The PO line's qty still to come, in BASE units, leaving out this GRN (a draft being saved again). */
  private async poPendingBase(tx: Prisma.TransactionClient, poiId: string, exceptGrnId: string | null): Promise<Prisma.Decimal | null> {
    const [r] = await tx.$queryRaw<{ pending: Prisma.Decimal | null }[]>`
      SELECT (poi.poi_qty - poi.poi_short_closed_qty) * poi.poi_to_base_factor
             - COALESCE((SELECT SUM((gri.gri_received_qty + gri.gri_damaged_qty) * gri.gri_to_base_factor)
                           FROM purchase.pur_grn_item gri JOIN purchase.pur_grn g ON g.grn_id = gri.gri_grn_id AND g.grn_acc_year = gri.gri_acc_year
                          WHERE gri.gri_src_doc_type = 'PURCHASE_ORDER' AND gri.gri_src_item_id = poi.poi_id AND NOT gri.gri_is_deleted
                            AND NOT g.grn_is_deleted AND g.grn_status <> 'CANCELLED' AND g.grn_id IS DISTINCT FROM ${exceptGrnId}::uuid), 0)
             - COALESCE((SELECT SUM(pii.pii_billed_qty * pii.pii_to_base_factor)
                           FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
                          WHERE pii.pii_src_doc_type = 'PURCHASE_ORDER' AND pii.pii_src_item_id = poi.poi_id AND NOT pii.pii_is_deleted
                            AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED'), 0) AS pending
        FROM purchase.pur_order_item poi WHERE poi.poi_id = ${poiId}::uuid AND NOT poi.poi_is_deleted`;
    return r ? D(r.pending) : null;
  }

  /** The company's off-bill unloading charge, one payee per loadman. None set up → no coolie. */
  private async coolieFor(tx: Prisma.TransactionClient, employees: string[]): Promise<PurchaseChargeDto[]> {
    const [c] = await tx.$queryRaw<{ chg_id: string }[]>`
      SELECT chg_id FROM public.charge_master
       WHERE chg_role = 'UNLOADING' AND chg_module IN ('P','B') AND NOT chg_on_bill AND chg_is_active AND NOT chg_is_deleted
       ORDER BY chg_module, chg_code LIMIT 1`;
    return c ? [{ chgId: c.chg_id, payees: employees.map((partyId) => ({ partyId })) } as PurchaseChargeDto] : [];
  }

  private async poIdOf(tx: Prisma.TransactionClient, poiId: string) {
    const [r] = await tx.$queryRaw<{ id: string }[]>`SELECT poi_po_id AS id FROM purchase.pur_order_item WHERE poi_id = ${poiId}::uuid LIMIT 1`;
    if (!r) purRefuse(`PO line ${poiId} not found`, PUR.NOT_FOUND, 'lines.poItemId', 404);
    await assertPoApproved(tx, r.id);   // purchase.po_approval_above (WS3)
    return r.id;
  }

  private async loadCharges(tx: Prisma.TransactionClient, charges: PurchaseChargeDto[]): Promise<CalcChargeIn[]> {
    if (!charges.length) return [];
    const ids = charges.map((c) => c.chgId);
    const rows = await tx.$queryRaw<{ chg_id: string; chg_type: string; chg_method: string; chg_default_rate: Prisma.Decimal | null; chg_cost_alloc: string | null; chg_on_bill: boolean; chg_name: string }[]>`
      SELECT chg_id, chg_type, chg_method, chg_default_rate, chg_cost_alloc, chg_on_bill, chg_name FROM public.charge_master
       WHERE chg_id = ANY(${ids}::uuid[]) AND NOT chg_is_deleted AND chg_module IN ('P','B')`;
    const by = new Map(rows.map((r) => [r.chg_id, r]));
    return charges.map((c, i) => {
      const m = by.get(c.chgId);
      if (!m) purRefuse(`Charge ${c.chgId} is not a purchase charge`, PUR.CHARGE_NOT_FOUND, `charges.${i}.chgId`);
      if (m.chg_on_bill) purRefuse(`${m.chg_name} is a supplier's-bill charge — it belongs on the purchase invoice, not the GRN.`, PUR.CHARGE_NOT_FOUND, `charges.${i}.chgId`);
      return { key: String(i), type: m.chg_type === 'DEDUCT' ? 'DEDUCT' : 'ADD', method: m.chg_method as CalcChargeIn['method'], rate: c.rate ?? m.chg_default_rate ?? 0,
        amount: c.amount ?? null, alloc: ((m.chg_cost_alloc && m.chg_cost_alloc !== 'NONE' ? m.chg_cost_alloc : 'VALUE') as CalcChargeIn['alloc']),
        beforeTax: false, onBill: false, landingCost: true, taxPct: 0, payees: (c.payees ?? []).map((p) => ({ partyId: p.partyId, amount: p.amount ?? null })) };
    });
  }

  private async writeCharges(tx: Prisma.TransactionClient, dto: SaveGrnDto, out: { amount: Prisma.Decimal; payees: { partyId: string; amount: Prisma.Decimal }[] }[],
                             grnId: string, slno: bigint, h: GrnHeaderDto, actor: string) {
    let n = 0;
    for (let i = 0; i < (dto.charges ?? []).length; i++) {
      const c = dto.charges![i];
      const [m] = await tx.$queryRaw<{ chg_name: string; chg_role: string | null; chg_method: string; chg_type: string; chg_cost_alloc: string | null; chg_ledger_code: string; chg_default_rate: Prisma.Decimal | null }[]>`
        SELECT chg_name, chg_role, chg_method, chg_type, chg_cost_alloc, chg_ledger_code, chg_default_rate FROM public.charge_master WHERE chg_id = ${c.chgId}::uuid`;
      const rows = out[i].payees.length ? out[i].payees : [{ partyId: null as unknown as string, amount: out[i].amount }];
      for (const r of rows) {
        await tx.$executeRaw`
          INSERT INTO public.txn_charge_detail (cd_doc_type, cd_doc_id, cd_slno, cd_comp_id, cd_branch_id, cd_acc_year, cd_voucher_no,
            cd_chg_id, cd_chg_name, cd_role, cd_method, cd_type, cd_apply_on, cd_ledger_code, cd_landing_cost, cd_cost_alloc, cd_before_tax, cd_tax_apl, cd_sep_post,
            cd_rate, cd_amount, cd_net_amt, cd_on_bill, cd_party_id, cd_created_by)
          VALUES (${DOC}, ${grnId}::uuid, ${++n}::int, ${h.companyId}::uuid, ${h.branchId}::uuid, ${h.accYear}::bpchar, ${slno}::bigint,
            ${c.chgId}::uuid, ${m.chg_name}, ${m.chg_role}, ${m.chg_method}, ${m.chg_type}, ${m.chg_cost_alloc ?? 'VALUE'}, ${m.chg_ledger_code}::uuid, true,
            ${m.chg_cost_alloc}, false, false, false, ${c.rate ?? m.chg_default_rate ?? 0}::numeric, ${r.amount.abs()}::numeric, ${r.amount.abs()}::numeric,
            false, ${r.partyId}::uuid, ${actor})`;
      }
    }
  }

  async post(grnId: string, accYear: string, ov: { override: boolean; reason: string | null } = { override: false, reason: null }, challanDupConfirmed = false,
             unknownSupplierConfirmed = false) {
    const actor = this.actor();
    const warnings = await this.prisma.$transaction(async (tx) => {
      await this.assertStoredDraftDates(tx, grnId, accYear, actor);
      return this.postInTx(tx, grnId, accYear, actor, ov, null, { confirmed: challanDupConfirmed }, { unknownSupplierConfirmed });
    }, { timeout: 60000, maxWait: 10000 });
    return { ...(await this.get(grnId, accYear)), warnings };
  }

  /**
   * Txn date rule P2-1 — /grns/post of a saved draft: its STORED date judged as a new document (NEW: the draft was saved
   * on another day, or before the rule), its stored challan / e-way bill / LR / mfg dates ≤ it; one 422 before any question
   * or write. A row that is not a live DRAFT is left to postInTx (404 / 409 as before).
   */
  private async assertStoredDraftDates(tx: Prisma.TransactionClient, grnId: string, accYear: string, actor: string) {
    // NIT 13: the read takes the row lock, held to the end of the transaction postInTx shares — a save of the same draft
    // (which locks it too) queues behind the post, never changes its dates between the guard and the post
    const s = await storedGrnDates(tx, grnId, accYear, true);
    if (!s || s.status !== 'DRAFT') return;
    const more = await storedGrnPartyDates(tx, grnId, accYear);
    const refusals = await grnDateRefusals(this.txnDate, tx, { companyId: s.companyId, branchId: s.branchId, accYear: s.accYear, userId: actor, docDate: s.docDate,
                                                                mode: 'NEW', challanDate: s.challanDate, ewbDate: s.ewbDate, lrDate: more.lrDate, mfg: more.mfg });
    if (refusals.length) throwTxnDate(refusals);
  }

  /**
   * Posts the draft; returns what the screen should be told (shelf life, prices kept / not written, an override logged).
   * `amend` (#15): the re-post of a POSTED GRN whose posting unwindForAmend undid — same checks and writes, the voucher
   * restated in place, the earlier batch numbers kept, the trail AMENDED instead of POSTED.
   */
  private async postInTx(tx: Prisma.TransactionClient, grnId: string, accYear: string, actor: string, ov: { override: boolean; reason: string | null } = { override: false, reason: null },
                         amend: GrnAmend | null = null, challanDup: { confirmed: boolean } | null = null, ack: { unknownSupplierConfirmed?: boolean } = {}) {
    const notes: { field: string; code: string; message: string }[] = [];
    const g = await tx.purGrn.findFirst({ where: { grnId, grnAccYear: accYear, grnIsDeleted: false } });
    if (!g) purNotFound(`GRN ${grnId} not found`);
    if (amend && g.grnStatus !== 'POSTED') purConflict(`${g.grnRefno} is ${g.grnStatus} — only a posted GRN is amended.`, PUR.NOT_POSTED, 'grnId');
    if (!amend && g.grnStatus !== 'DRAFT') purConflict(`${g.grnRefno} is ${g.grnStatus} — only a draft can be posted.`, PUR.NOT_DRAFT, 'grnId');
    const lines = await tx.purGrnItem.findMany({ where: { griGrnId: grnId, griAccYear: accYear, griIsDeleted: false }, orderBy: { griLineNo: 'asc' } });
    // owner 2026-12-02 "refuse zero rate", from the stored lines (a draft saved with a blank rate, /grns/post, an amend): never a
    // post with no voucher legs (that was a 500 in VoucherPostingService). Review N6: before any question (SUPPLIER NOT KNOWN,
    // duplicate challan) — a refusal never comes after the operator said Yes.
    // meat shop step 3: birds and slip kg the same way, first (their value comes from the slip kg)
    const countItems = await this.storedCountItems(tx, lines, true);
    if (countItems.size) {
      const kgCheck = await kgPerBirdCheck(tx, g.grnCompanyId, g.grnBranchId, true);
      const refused = lines.flatMap((l, i) => {
        const it = countItems.get(l.griItemId);
        return it ? this.countIssues(this.storedCountLine(l, it), l.griChallanQty, l.griReceivedQty.plus(l.griDamagedQty).plus(this.storedKeptFree(l)), kgCheck, i, l.griLineNo, it.name) : [];
      }).filter((x) => x.level === 'REFUSE');
      if (refused.length) purRefuseMany(refused[0].message, refused.map((x) => ({ field: x.field, code: x.code, message: x.message, params: x.params })));
    }
    const valueIssues = grnValueIssues(lines.map((l, i) => ({ index: i, lineNo: l.griLineNo, received: l.griReceivedQty, damaged: l.griDamagedQty, rate: l.griProvisionalRate,
                                                                        charged: l.griChallanCount != null ? l.griChallanQty.minus(this.storedKeptFree(l)) : null })),
                                       g.grnProvisionalValue, g.grnOffbillCharges);
    if (valueIssues.length) purRefuseMany(valueIssues[0].message, valueIssues.map((x) => ({ field: x.field, code: x.code, message: x.message, ...(x.params ? { params: x.params } : {}) })));
    // D2: a draft saved without its supplier is posted only once one is picked — or, purchase.grn_supplier_required OFF and
    // the 409 PUR_GRN_UNKNOWN_SUPPLIER_ASK answered Yes, under SUPPLIER NOT KNOWN (written on the draft first)
    let supplierId = g.grnSupplierId;
    if (!supplierId) {
      supplierId = await resolveBlankSupplier(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, confirmed: ack.unknownSupplierConfirmed === true });
      await tx.purGrn.update({ where: { grnId_grnAccYear: { grnId, grnAccYear: accYear } }, data: { grnSupplierId: supplierId, grnModifiedBy: actor, grnModifiedOn: new Date() } });
    }
    // D5: a draft saved for another company's supplier (before the rule, or the supplier moved since) is not posted
    await assertSupplierOfCompany(tx, supplierId, g.grnCompanyId);
    // Pending GRNs S-C: is the GRN under the placeholder (SUPPLIER NOT KNOWN)? Then D6 is not asked, and its lines are judged below
    const placeholderId = await unknownSupplierId(tx, g.grnCompanyId, g.grnBranchId);
    const underPlaceholder = sameId(supplierId, placeholderId);
    // purchase.grn_supplier_required ON (the default): a draft saved under the placeholder while the switch was OFF is not posted
    const settings = await loadPurchaseSettings(tx, g.grnCompanyId, g.grnBranchId);
    if (underPlaceholder && settings.grnSupplierRequired) { const e = realSupplierRequired(); purRefuse(e.message, e.code, e.field); }
    // D6, /grns/post of a saved draft (the save asks for itself): the challan / invoice no on another live GRN of the supplier
    if (challanDup && !underPlaceholder) await assertChallanFree(tx, { companyId: g.grnCompanyId, supplierId, challanNo: g.grnChallanNo, supplierInvNo: g.grnSupplierInvNo,
                                                  excludeGrnId: g.grnId, confirmed: challanDup.confirmed });
    const fromStatus = amend ? 'POSTED' : 'DRAFT';
    const allocs = await tx.purItemAlloc.findMany({ where: { piaDocType: DOC, piaDocId: grnId, piaAccYear: accYear, piaIsDeleted: false }, orderBy: { piaRowNo: 'asc' } });
    const byLine = new Map(lines.map((l) => [l.griId, l]));
    const postedOn = new Date();
    const docDate = isoDate(g.grnDocDate);
    // S-C under the post, from the stored lines (a draft saved before the setting, or before PH-03): placeholder rules, PO lines of the supplier
    const supplierRules = await grnSupplierRules(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, docDate, supplierId, placeholderId,
      lines: lines.map((l, i) => ({ index: i, lineNo: l.griLineNo, itemId: l.griItemId, poItemId: l.griSrcDocType === 'PURCHASE_ORDER' ? l.griSrcItemId : null })) });
    if (supplierRules.problems.length) purRefuseMany(supplierRules.problems[0].message, supplierRules.problems);
    // ENT-15 under the post too (a draft saved before the setting changed)
    const shelf = await shelfLifeIssues(tx, settings.shelfLifeMode, settings.minShelfLifePct, docDate,
      allocs.map((a) => { const l = byLine.get(a.piaLineId)!; return { lineNo: l.griLineNo, index: l.griLineNo - 1, itemId: l.griItemId, bucket: a.piaBucket, mfgDate: a.piaMfgDate, expiryDate: a.piaExpiryDate }; }));
    if (shelf.length && settings.shelfLifeMode === 'REFUSE' && !ov.override) purRefuseMany(shelf[0].message, shelf);
    const facts = await this.factsOfSaved(tx, g.grnCompanyId, g.grnBranchId, lines, allocs, countItems, true);
    const { issues } = await this.judge(tx, g.grnCompanyId, g.grnBranchId, docDate, settings, facts);
    // user 2026-10-29: serials short of the pieces stop the post (no override) — a draft saved before the rule, or posted by /grns/post
    const serialShort = issues.filter((x) => x.code === 'PUR_SERIAL_COUNT');
    if (serialShort.length) purRefuseMany(serialShort[0].message, serialShort.map((x) => ({ field: x.field, code: x.code, message: x.message })));
    // "override (logged)": what the post went past goes on the trail — the REFUSE shelf life and the strip's warnings
    if (ov.override) {
      if (issues.length) {
        const what = [...new Set(issues.map((x) => x.code))].join(', ');
        await statusLog(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear, docType: TxnStatusDocType.GRN, docId: grnId, refno: g.grnRefno,
          event: TxnStatusEvent.WARN_OVERRIDE, from: fromStatus, to: 'POSTED', actor, deviceId: g.grnDeviceId, remarks: `${what}${ov.reason ? ` — ${ov.reason}` : ''}`.slice(0, 250) });
        notes.push({ field: 'header.overrideWarnings', code: 'PUR_WARN_OVERRIDDEN', message: `Posted past ${what} (override logged).` });
      }
    }
    const cost = (l: (typeof lines)[number]) => {
      const inBase = l.griReceivedQty.plus(l.griDamagedQty).plus(l.griFreeQty).times(l.griToBaseFactor);
      return inBase.isZero() ? ZERO : l.griValue.plus(l.griOffbillShare).dividedBy(inBase).toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
    };
    const { perRow } = await postShadowStock(tx, this.stockPosting,
      { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear, deviceId: g.grnDeviceId, sessionId: g.grnSessionId, docType: DOC, docId: grnId,
        refno: g.grnRefno, revision: g.grnRevisionNo, usrRefno: g.grnChallanNo, docDate, supplierId, remarks: `GRN ${g.grnRefno}` },
      this.rules(),
      allocs.map((a) => {
        const l = byLine.get(a.piaLineId)!;
        return { itemId: l.griItemId, uomId: l.griUomId, baseUomId: l.griBaseUomId, factor: l.griToBaseFactor, godownId: a.piaGodownId, bucket: a.piaBucket,
          batchNo: a.piaBatchNo, mfgDate: a.piaMfgDate, expiryDate: a.piaExpiryDate, mrp: a.piaMrp, salePrice: a.piaSalePrice, serialNo: a.piaSerialNo,
          sizeId: a.piaSizeId, colourId: a.piaColourId, model: a.piaModel,
          supplierId, qty: a.piaQty, freeQty: a.piaFreeQty, costRate: cost(l) };
      }),
      actor, postedOn, { keepBatches: amend?.keepBatches });
    const dead: DeadBirdRow[] = [];
    for (let i = 0; i < allocs.length; i++) {
      const a = allocs[i], l = byLine.get(a.piaLineId)!;
      if (a.piaBucket === 'DAMAGED' && a.piaQty.greaterThan(0) && (l.griDamagedCount ?? 0) > 0) {
        dead.push({ itemId: l.griItemId, uomId: l.griUomId, baseUomId: l.griBaseUomId, factor: l.griToBaseFactor, godownId: a.piaGodownId, lotId: perRow[i]?.lotId ?? null,
          batchNo: perRow[i]?.batchNo ?? a.piaBatchNo, mfgDate: a.piaMfgDate, expiryDate: a.piaExpiryDate, mrp: a.piaMrp, salePrice: a.piaSalePrice, serialNo: a.piaSerialNo,
          qty: a.piaQty, costRate: cost(l), count: l.griDamagedCount });
      }
      if (perRow[i]?.sviId) await tx.purItemAlloc.update({ where: { piaId_piaAccYear: { piaId: allocs[i].piaId, piaAccYear: accYear } }, data: { piaLotId: perRow[i].lotId, piaSviId: perRow[i].sviId, piaSviAccYear: accYear, piaBatchNo: perRow[i].batchNo } });
    }

    // the birds that came dead go out again at once, in this transaction (they leave the DAMAGED bucket they came into)
    await writeOffDeadBirds(tx, this.stockPosting,
      { docType: DOC, docId: grnId, refno: g.grnRefno, revision: g.grnRevisionNo, usrRefno: g.grnChallanNo, docDate: g.grnDocDate, companyId: g.grnCompanyId, branchId: g.grnBranchId,
        accYear, deviceId: g.grnDeviceId, sessionId: g.grnSessionId, godownId: g.grnGodownId, supplierId, label: `GRN ${g.grnRefno}` }, dead, actor, postedOn);

    // books: Dr Stock (provisional + own labour) / Cr GRNI / Cr payees
    const vt = await voucherTypeId(tx, 'GRN');
    const charges = await tx.$queryRaw<{ cd_amount: Prisma.Decimal; cd_party_id: string | null; cd_ledger_code: string; cd_chg_name: string }[]>`
      SELECT cd_amount, cd_party_id, cd_ledger_code, cd_chg_name FROM public.txn_charge_detail WHERE cd_doc_type = ${DOC} AND cd_doc_id = ${grnId}::uuid AND cd_acc_year = ${accYear}::bpchar AND NOT cd_is_deleted`;
    const legs: VoucherLeg[] = [];
    const offbill = charges.reduce((s, c) => s.plus(c.cd_amount), ZERO);
    legs.push({ role: 'INVENTORY', drCr: 'DR', amount: num2(g.grnProvisionalValue.plus(offbill)), roleTag: 'INVENTORY', remarks: `GRN ${g.grnRefno}` });
    legs.push({ role: 'GRNI', drCr: 'CR', amount: num2(g.grnProvisionalValue), roleTag: 'GRNI', remarks: `GRN ${g.grnRefno} — bill pending` });
    for (const c of charges) legs.push({ ledgerId: c.cd_party_id ?? c.cd_ledger_code, drCr: 'CR', amount: num2(c.cd_amount), remarks: `${c.cd_chg_name} · ${g.grnRefno}` });
    // The voucher's party is a LABEL only (no leg names the supplier). S3 (user 2026-12-02): a GRN under SUPPLIER NOT KNOWN posts
    // with none — two of them (one device's refno at two branches) never meet on ux_avh_doc_refno (company, party, type, year,
    // doc_refno). Review D1: a real supplier gets it only while no other live voucher holds that key (one device's number at two
    // branches, or a placeholder GRN's voucher a bill labelled), the restated voucher of an amend not counted; and the write
    // runs in a SAVEPOINT — a key taken meanwhile posts it with no party, never a 500.
    const label = underPlaceholder ? null : await freeVoucherParty(tx, { companyId: g.grnCompanyId, partyId: supplierId, voucherTypeId: vt, accYear,
                                                                         docRefno: g.grnRefno, exceptVoucherId: amend?.restateVoucherId ?? null });
    const postVoucher = (partyId: string | null) => this.vouchers.postLegs(tx, {
      header: { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear, voucherTypeId: vt, voucherDate: docDate, srcModule: 'PURCHASE', srcDocType: DOC, srcDocId: grnId,
        docLabel: 'GRN', docRefno: g.grnRefno, docDate, usrRefno: g.grnChallanNo, docAmount: num2(g.grnProvisionalValue), partyId,
        userId: actor, sessionId: g.grnSessionId, deviceId: g.grnDeviceId, remarks: g.grnRemarks ?? `GRN ${g.grnRefno}`, createdBy: actor,
        // no presetNo: grn_slno runs per device and would collide on ux_avh_voucher_no (per branch + type)
        presetRefno: g.grnRefno,
        // an amend: the same voucher (number, slno) restated with the new legs, avh_revision_no + 1
        restateVoucherId: amend?.restateVoucherId ?? null },
      legs: legs.filter((l) => l.amount >= 0.005),
    });
    const posted = label ? await withUniqueFallback(tx, 'grn_voucher_label', () => postVoucher(label), () => postVoucher(null)) : await postVoucher(null);
    let k = 0;
    for (const c of charges) {
      await raiseBillRow(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear, partyId: c.cd_party_id ?? c.cd_ledger_code, billType: 'PURCHASE', drCr: 'CR',
        amount: c.cd_amount, docType: DOC, docId: grnId, voucherId: posted.voucherId, voucherTypeId: vt, voucherNo: g.grnSlno, voucherDate: docDate,
        refno: g.grnRefno, refSuffix: `C${++k}`, docDate: g.grnDocDate, narration: `${c.cd_chg_name} — ${g.grnRefno}`, actor });
    }
    // challan short → a qty-only shortage row the bill adopts (R3); live birds: road loss, ours, already in their cost
    for (const l of lines) {
      if (l.griChallanCount !== null) continue;
      const short = l.griChallanQty.minus(l.griReceivedQty).minus(l.griDamagedQty);
      if (!short.greaterThan(0)) continue;
      await tx.purShortage.create({ data: {
        pshCompanyId: g.grnCompanyId, pshBranchId: g.grnBranchId, pshAccYear: accYear, pshSupplierId: supplierId, pshItemId: l.griItemId,
        pshSrcDocType: DOC, pshSrcDocId: grnId, pshSrcDocYear: accYear, pshSrcItemId: l.griId, pshSrcDocRefno: g.grnRefno,
        pshReason: 'SHORT_CHALLAN', pshQtyBase: short.times(l.griToBaseFactor), pshOriginCostRate: cost(l), pshCreatedBy: actor,
      } });
    }
    // Change Selling Price P2 (Q3): the GRN's own price write (purchase.price_set_at = GRN) is gone — its Sell A–D / MRP
    // ride to the bill (grn-lines) and move prices only when the BILL is posted. Lines stay OFF.
    await tx.purGrn.update({ where: { grnId_grnAccYear: { grnId, grnAccYear: accYear } }, data: { grnStatus: 'POSTED', grnPostedVoucherId: posted.voucherId, grnModifiedBy: actor, grnModifiedOn: postedOn } });
    await statusLog(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear, docType: TxnStatusDocType.GRN, docId: grnId, refno: g.grnRefno,
      ...(amend ? { event: TxnStatusEvent.AMENDED, remarks: `Revision ${g.grnRevisionNo}${amend.reason ? `: ${amend.reason}` : ''}`.slice(0, 250) } : { event: TxnStatusEvent.POSTED }),
      from: fromStatus, to: 'POSTED', actor, deviceId: g.grnDeviceId });
    // D7: rate above the MRP, a warning the Post popup / the posted answer carries (as the shelf life)
    const aboveMrp = issues.filter((x) => x.code === PUR.RATE_ABOVE_MRP).map((x) => ({ field: x.field, code: x.code, message: x.message }));
    return [...shelf, ...aboveMrp, ...notes];
  }

  /** The line facts of a saved GRN (for the strip / Check column on /get and under an override). */
  private async factsOfSaved(db: Prisma.TransactionClient | PrismaService, _companyId: string, _branchId: string,
                             lines: PurGrnItem[],
                             allocs: { piaLineId: string; piaBucket: string; piaQty: Prisma.Decimal; piaFreeQty: Prisma.Decimal; piaMfgDate: Date | null; piaExpiryDate: Date | null; piaSerialNo: string | null;
                                       piaMrp: Prisma.Decimal | null }[], countItems: Map<string, CountItem>, draft: boolean): Promise<GrnLineFact[]> {
    const names = lines.length ? await db.$queryRaw<{ item_id: string; name: string | null }[]>`
      SELECT item_id, item_name_en AS name FROM inventory.item_master WHERE item_id = ANY(${[...new Set(lines.map((l) => l.griItemId))]}::uuid[])` : [];
    const nameOf = new Map(names.map((n) => [n.item_id, n.name]));
    return lines.map((l, i) => ({
      index: i, lineNo: l.griLineNo, itemId: l.griItemId, itemName: nameOf.get(l.griItemId) ?? null, challan: l.griChallanQty, received: l.griReceivedQty,
      damaged: l.griDamagedQty, free: l.griFreeQty, damageReasonId: l.griDamageReasonId, excess: l.griExcessQty ?? ZERO, excessAction: l.griExcessAction,
      rows: allocs.filter((a) => a.piaLineId === l.griId).map((a) => ({ bucket: a.piaBucket, qty: a.piaQty.plus(a.piaFreeQty), mfgDate: a.piaMfgDate, expiryDate: a.piaExpiryDate, serialNo: a.piaSerialNo })),
      count: this.storedCountShown(l, countItems, draft),
      rate: l.griProvisionalRate, mrp: lowestMrp(l.griMrp, allocs.filter((a) => a.piaLineId === l.griId).map((a) => a.piaMrp)),
    }));
  }

  async get(grnId: string, accYear: string) {
    const header = await this.prisma.purGrn.findFirst({ where: { grnId, grnAccYear: accYear, grnIsDeleted: false } });
    if (!header) purNotFound(`GRN ${grnId} not found`);
    const [lines, allocs, sup] = await Promise.all([
      this.prisma.purGrnItem.findMany({ where: { griGrnId: grnId, griAccYear: accYear, griIsDeleted: false }, orderBy: { griLineNo: 'asc' } }),
      this.prisma.purItemAlloc.findMany({ where: { piaDocType: DOC, piaDocId: grnId, piaAccYear: accYear, piaIsDeleted: false }, orderBy: { piaRowNo: 'asc' } }),
      this.prisma.$queryRaw<{ sup_name: string }[]>`SELECT sup_name FROM purchase.suppliers WHERE sup_id = ${header.grnSupplierId}::uuid`,
    ]);
    // bill status per line: a bill takes a GRN line WHOLE (grnItemId), so a line is billed or not; the GRN is BILLED / PART / NOT_BILLED
    const billedRows = await this.prisma.$queryRaw<{ id: string; refno: string }[]>`
      SELECT pii.pii_src_item_id AS id, p.pi_refno AS refno FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
       WHERE pii.pii_src_doc_type = 'GRN' AND pii.pii_src_doc_id = ${grnId}::uuid AND NOT pii.pii_is_deleted AND p.pi_status <> 'CANCELLED' AND NOT p.pi_is_deleted`;
    const billedBy = new Map(billedRows.map((r) => [r.id, r.refno]));
    const nBilled = lines.filter((l) => billedBy.has(l.griId)).length;
    const billStatus = !nBilled ? 'NOT_BILLED' : nBilled === lines.length ? 'BILLED' : 'PART';
    const names = await unitNames(this.prisma, lines.map((l) => l.griUomId));
    const poRefs = await this.poRefsOf(this.prisma, lines.map((l) => l.griSrcDocId).filter((x): x is string => !!x), 'po');
    const poRef = new Map(poRefs.map((r) => [r.poId, r.refno]));
    const people = [...header.grnReceivedBy, ...(header.grnSupervisorId ? [header.grnSupervisorId] : [])];
    const men = people.length ? await this.prisma.$queryRaw<{ id: string; name: string }[]>`
      SELECT emp_id AS id, emp_name AS name FROM public.employee_master WHERE emp_id = ANY(${people}::uuid[])` : [];
    const manName = new Map(men.map((m) => [m.id, m.name]));
    // the audit line's names (GRN rework #14): created_by / modified_by hold the user id as text
    const auditIds = [header.grnCreatedBy, header.grnModifiedBy].filter((x): x is string => !!x);
    const users = auditIds.length ? await this.prisma.$queryRaw<{ id: string; name: string }[]>`
      SELECT usr_id::text AS id, usr_login_name AS name FROM public.user_master WHERE usr_id::text = ANY(${auditIds}::text[])` : [];
    const userName = new Map(users.map((u) => [u.id.toLowerCase(), u.name]));
    const [gd] = await this.prisma.$queryRaw<{ gdl_name: string }[]>`SELECT gdl_name FROM inventory.godown_locations WHERE gdl_id = ${header.grnGodownId}::uuid`;
    // GRN-12: the area's name (kept for a deleted / inactive area the GRN already names)
    const [ar] = header.grnAreaId ? await this.prisma.$queryRaw<{ arm_name: string }[]>`SELECT arm_name FROM sales.area_master WHERE arm_id = ${header.grnAreaId}::uuid` : [];
    const reasons = await this.prisma.$queryRaw<{ srm_id: string; srm_name: string }[]>`
      SELECT srm_id, srm_name FROM stock.stock_reason_master WHERE srm_id = ANY(${lines.map((l) => l.griDamageReasonId).filter((x): x is string => !!x)}::uuid[])`;
    const reasonName = new Map(reasons.map((r) => [r.srm_id, r.srm_name]));
    // off-bill charges, one row per charge with its payees (loadmen / lorry owner)
    const cds = await this.prisma.$queryRaw<{ cd_chg_id: string; cd_chg_name: string; cd_role: string | null; cd_method: string; cd_type: string; cd_rate: Prisma.Decimal; cd_amount: Prisma.Decimal; cd_party_id: string | null; led_name: string | null }[]>`
      SELECT cd.cd_chg_id, cd.cd_chg_name, cd.cd_role, cd.cd_method, cd.cd_type, cd.cd_rate, cd.cd_amount, cd.cd_party_id, l.led_name
        FROM public.txn_charge_detail cd LEFT JOIN accounts.acc_ledger_master l ON l.led_id = cd.cd_party_id
       WHERE cd.cd_doc_type = ${DOC} AND cd.cd_doc_id = ${grnId}::uuid AND cd.cd_acc_year = ${accYear}::bpchar AND NOT cd.cd_is_deleted ORDER BY cd.cd_slno`;
    const charges: { chgId: string; chgName: string; role: string | null; method: string; type: string; rate: string; amount: Prisma.Decimal; payees: { partyId: string; partyName: string | null; amount: string }[] }[] = [];
    for (const c of cds) {
      let row = charges.find((x) => x.chgId === c.cd_chg_id);
      if (!row) { row = { chgId: c.cd_chg_id, chgName: c.cd_chg_name, role: c.cd_role, method: c.cd_method, type: c.cd_type, rate: D(c.cd_rate).toString(), amount: ZERO, payees: [] }; charges.push(row); }
      row.amount = row.amount.plus(c.cd_amount);
      if (c.cd_party_id) row.payees.push({ partyId: c.cd_party_id, partyName: c.led_name, amount: D(c.cd_amount).toFixed(2) });
    }
    const band = await this.transportBand.read({ docType: 'GRN', docId: grnId, accYear });
    const settings = await loadPurchaseSettings(this.prisma as unknown as Prisma.TransactionClient, header.grnCompanyId, header.grnBranchId);
    const draft = header.grnStatus === 'DRAFT';
    const countItems = await this.storedCountItems(this.prisma, lines, draft);
    const facts = await this.factsOfSaved(this.prisma, header.grnCompanyId, header.grnBranchId, lines, allocs, countItems, draft);
    const { checks } = await this.judge(this.prisma, header.grnCompanyId, header.grnBranchId, isoDate(header.grnDocDate), settings, facts);
    // #15 / #16: why F2 may not open an amend (null = it may; always null on a draft / cancelled GRN)
    const amendBlock = header.grnStatus === 'POSTED' ? await this.amendBlockOf(this.prisma, header) : null;
    return jsonSafe({
      header: { ...header, supplierName: sup[0]?.sup_name ?? null, godownName: gd?.gdl_name ?? null, areaName: ar?.arm_name ?? null,
                receivedBy: header.grnReceivedBy.map((id) => ({ id, name: manName.get(id) ?? id })),
                supervisorName: header.grnSupervisorId ? manName.get(header.grnSupervisorId) ?? null : null,
                createdByName: userName.get(header.grnCreatedBy.toLowerCase()) ?? null,
                modifiedByName: header.grnModifiedBy ? userName.get(header.grnModifiedBy.toLowerCase()) ?? null : null,
                billStatus, poRefs, amendBlock,
                transport: band ? { mode: band.mode ?? null, transporterId: band.transporterId ?? null, transporterName: band.transporterName ?? null,
                                    transporterGstin: band.transporterGstin ?? null, lrNo: band.lrNo ?? null, lrDate: band.lrDate ? String(band.lrDate).slice(0, 10) : null,
                                    distanceKm: band.distanceKm ?? null, remarks: band.remarks ?? null } : null },
      lines: lines.map((l) => ({ ...l, ...names.get(l.griUomId), poRefno: l.griSrcDocId ? poRef.get(l.griSrcDocId) ?? null : null,
        damageReasonName: l.griDamageReasonId ? reasonName.get(l.griDamageReasonId) ?? null : null,
        billed: billedBy.has(l.griId), billRefno: billedBy.get(l.griId) ?? null, count: this.storedCountShown(l, countItems, draft), check: checks.get(l.griLineNo) ?? null,
        allocs: allocs.filter((a) => a.piaLineId === l.griId) })),
      charges: charges.map((c) => ({ ...c, amount: c.amount.toFixed(2) })),
      totals: this.totalsOf(lines.map((l) => ({ factor: l.griToBaseFactor, challan: l.griChallanQty, received: l.griReceivedQty, damaged: l.griDamagedQty, free: l.griFreeQty, value: l.griValue,
                              count: this.storedCountShown(l, countItems, draft) })),
                            header.grnOffbillCharges ?? ZERO),
    });
  }

  async cancel(dto: GrnCancelDto) {
    const actor = this.actor();
    await this.prisma.$transaction(async (tx) => {
      const g = await tx.purGrn.findFirst({ where: { grnId: dto.grnId, grnAccYear: dto.accYear, grnIsDeleted: false } });
      if (!g) purNotFound(`GRN ${dto.grnId} not found`);
      if (g.grnStatus !== 'POSTED') purConflict(`${g.grnRefno} is ${g.grnStatus} — only a posted GRN is cancelled.`, PUR.NOT_POSTED, 'grnId');
      // txn date rule P2-1: a cancel reverses on the original date — refused when that day is in locked books (rule=CHANGE)
      // or its year is not OPEN; before the billed / paid / return checks (cancelling the bill would not help)
      const stored = isoDate(g.grnDocDate);
      const dateRefusals = await grnDateRefusals(this.txnDate, tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear: g.grnAccYear.trim(), userId: actor,
                                                                     docDate: stored, mode: 'CANCEL', storedDate: stored });
      if (dateRefusals.length) throwTxnDate(dateRefusals);
      const [billed] = await tx.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
         WHERE pii.pii_src_doc_type = 'GRN' AND pii.pii_src_doc_id = ${dto.grnId}::uuid AND NOT pii.pii_is_deleted AND p.pi_status <> 'CANCELLED' AND NOT p.pi_is_deleted`;
      if (Number(billed.n) > 0) purConflict(`${g.grnRefno} is already billed — cancel the bill first.`, PUR.EDIT_LOCKED_PAID, 'grnId');
      const [paid] = await tx.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM accounts.acc_bill_balance WHERE abl_src_doc_type = ${DOC} AND abl_src_doc_id = ${dto.grnId}::uuid AND NOT abl_is_deleted
           AND (abl_alloc_amount + abl_disc_amount + abl_writeoff_amount) <> 0`;
      if (Number(paid.n) > 0) purConflict(`${g.grnRefno}: the loadmen are already paid — undo that payment first.`, PUR.EDIT_LOCKED_PAID, 'grnId');
      await assertNoLiveReturns(tx, dto.grnId, g.grnRefno);
      await assertShortagesUntouched(tx, dto.grnId, g.grnRefno);
      await cancelShadowStock(tx, this.stockPosting, DOC, dto.grnId, dto.accYear, g.grnCompanyId, g.grnBranchId, this.rules(), actor, dto.reason);
      if (g.grnPostedVoucherId) await this.vouchers.reverseLegs(tx, g.grnPostedVoucherId, dto.accYear, `GRN ${g.grnRefno} cancelled: ${dto.reason}`, actor);
      await withdrawBillRows(tx, DOC, dto.grnId, actor);
      await tx.purShortage.updateMany({ where: { pshSrcDocType: DOC, pshSrcDocId: dto.grnId, pshIsDeleted: false }, data: { pshIsDeleted: true, pshModifiedBy: actor, pshModifiedOn: new Date() } });
      await tx.purGrn.update({ where: { grnId_grnAccYear: { grnId: dto.grnId, grnAccYear: dto.accYear } }, data: { grnStatus: 'CANCELLED', grnModifiedBy: actor, grnModifiedOn: new Date() } });
      await statusLog(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear: dto.accYear, docType: TxnStatusDocType.GRN, docId: dto.grnId, refno: g.grnRefno, event: TxnStatusEvent.CANCELLED, from: 'POSTED', to: 'CANCELLED', actor, remarks: dto.reason });
    }, { timeout: 60000, maxWait: 10000 });
    return this.get(dto.grnId, dto.accYear);
  }

  /**
   * D8 (user 2026-12-02, GRN test PN-F05) — a DRAFT GRN is deleted (soft): the header, its lines, batch rows, charges,
   * transport band and attached files are marked deleted and the trail gets DELETED (DRAFT → DRAFT; the number is not given again). A draft
   * posted nothing (no stock, voucher, coolie or shortage row), so there is nothing to undo there. What it held against
   * its PO(s) — a draft counts as received (PO-F09): the PO's received / pending, its amend lock (isConverted), the
   * pending-PO pick — is derived from live GRN lines (NOT grn_is_deleted), so the PO is back as it was before the draft.
   * A POSTED GRN is cancelled instead, a CANCELLED one stays (409 PUR_GRN_DELETE_NOT_DRAFT, errors[0].status).
   */
  async deleteDraft(dto: GrnDeleteDto) {
    const actor = this.actor();
    return this.prisma.$transaction(async (tx) => {
      // a save of the same draft in flight queues up behind (or ahead of) the delete
      await tx.$executeRaw`SELECT 1 FROM purchase.pur_grn WHERE grn_id = ${dto.grnId}::uuid AND grn_acc_year = ${dto.accYear}::bpchar FOR UPDATE`;
      const g = await tx.purGrn.findFirst({ where: { grnId: dto.grnId, grnAccYear: dto.accYear, grnIsDeleted: false } });
      if (!g) purNotFound(`GRN ${dto.grnId} not found`);
      if (g.grnStatus !== 'DRAFT') {
        const message = g.grnStatus === 'POSTED'
          ? `${g.grnRefno} is POSTED — only a draft is deleted; a posted GRN is cancelled (Cancel).`
          : `${g.grnRefno} is ${g.grnStatus} — only a draft is deleted.`;
        purConflictMany(message, [{ field: 'grnId', code: PUR.GRN_DELETE_NOT_DRAFT, message, status: g.grnStatus }]);
      }
      const lines = await tx.purGrnItem.findMany({ where: { griGrnId: g.grnId, griAccYear: g.grnAccYear, griIsDeleted: false }, select: { griSrcDocId: true } });
      const poRefs = await this.poRefsOf(tx, lines.map((l) => l.griSrcDocId).filter((x): x is string => !!x), 'po');
      const now = new Date();
      await tx.purItemAlloc.updateMany({ where: { piaDocType: DOC, piaDocId: g.grnId, piaAccYear: g.grnAccYear, piaIsDeleted: false },
                                         data: { piaIsDeleted: true, piaModifiedBy: actor, piaModifiedOn: now } });
      await tx.purGrnItem.updateMany({ where: { griGrnId: g.grnId, griAccYear: g.grnAccYear, griIsDeleted: false },
                                       data: { griIsDeleted: true, griModifiedBy: actor, griModifiedOn: now } });
      await tx.$executeRaw`
        UPDATE public.txn_charge_detail SET cd_is_deleted = true, cd_modified_by = ${actor}, cd_modified_on = ${now}
         WHERE cd_doc_type = ${DOC} AND cd_doc_id = ${g.grnId}::uuid AND cd_acc_year = ${g.grnAccYear}::bpchar AND NOT cd_is_deleted`;
      await this.transportBand.remove(tx, { docType: 'GRN', docId: g.grnId, accYear: g.grnAccYear }, actor);
      // its attached files (ENT-26, public.txn_attachment) go with it — soft, as the attachment's own delete
      await tx.$executeRaw`
        UPDATE public.txn_attachment SET tat_is_deleted = true, tat_modified_by = ${actor}, tat_modified_on = ${now}
         WHERE tat_src_doc_type = ${DOC} AND tat_src_doc_id = ${g.grnId}::uuid AND NOT tat_is_deleted`;
      await tx.purGrn.update({ where: { grnId_grnAccYear: { grnId: g.grnId, grnAccYear: g.grnAccYear } },
                               data: { grnIsDeleted: true, grnModifiedBy: actor, grnModifiedOn: now } });
      await statusLog(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear: g.grnAccYear, docType: TxnStatusDocType.GRN, docId: g.grnId, refno: g.grnRefno,
        event: TxnStatusEvent.DELETED, from: 'DRAFT', to: 'DRAFT', actor, deviceId: g.grnDeviceId, remarks: dto.reason?.trim() || null });
      return { grnId: g.grnId, grnAccYear: g.grnAccYear, grnRefno: g.grnRefno, deleted: true as const, poRefs };
    }, { timeout: 60000, maxWait: 10000 });
  }
}

@ApiTags('Purchase — GRN')
@ApiBearerAuth()
@Controller('purchase/grns')
export class PurchaseGrnController {
  constructor(private readonly service: PurchaseGrnService, private readonly prisma: PrismaService, private readonly ctx: RequestContextService) {}
  private async right(right: MenuRight, action: string) {
    await assertMenuRight(this.prisma, { userId: this.ctx.getUserId(), menuId: GRN_MENU_ID, right, codePrefix: 'GRN', action });
  }
  @Post('save') @Version(API_VERSION) @ApiOperation({ summary: 'Save a GRN draft (supplier optional on a draft); header.post = true saves and posts (stock in, Dr Stock / Cr GRNI, coolie per loadman, challan short; PUR_SUPPLIER_REQUIRED without a supplier). header.grnId of a POSTED GRN + post = true AMENDS it: unwind + re-post in one transaction, same number, revision + 1, trail AMENDED (header.amendReason); 409 PUR_GRN_AMEND_BILLED / PUR_GRN_AMEND_STOCK_MOVED / PUR_EDIT_LOCKED_PAID while blocked (GET header.amendBlock).',
    description: 'purchase.grn_supplier_required (company switch, default ON): ON — SUPPLIER NOT KNOWN as the supplier → 422 PUR_GRN_REAL_SUPPLIER_REQUIRED (draft and post); a post with no supplier → 422 PUR_SUPPLIER_REQUIRED. OFF — a post with no supplier → 409 PUR_GRN_UNKNOWN_SUPPLIER_ASK (confirmable, params.name) until header.unknownSupplierConfirmed: true, then saved and posted under SUPPLIER NOT KNOWN; no placeholder set → 422 PUR_UNKNOWN_SUPPLIER_NOT_SET. '
      + 'Txn date rule (P2-1): 422 with every date refusal in errors[] { field, code, message, params, rule? } — field docDate: TXN_YEAR_NOT_SET_UP, VCH_YEAR_CLOSED, TXN_DATE_OUTSIDE_YEAR (rule BOOKS_BEGIN), TXN_DATE_FUTURE, TXN_DATE_BOOKS_LOCKED, TXN_DATE_NO_RIGHT, TXN_DATE_BEYOND_USER_DAYS, TXN_CLOCK_BEHIND_LAST_ENTRY; an amend (POSTED + post) is judged against the stored date: TXN_DATE_BOOKS_LOCKED rule CHANGE (out of / into locked books), TXN_DATE_NO_RIGHT rule CHANGE (a changed date without the Change date right), the new date in the stored year. TXN_PARTY_DATE_AFTER_DOC on challanDate / ewbDate / transport.lrDate / lines.{i}.allocs.{k}.mfgDate (after docDate). header.receivedAt is composed by BUSINESS day: the moment whose business day (IST − till.day_cutoff) is docDate, at the sent IST time of day (a time before the cut-off lands on docDate + 1), never after now. On a GRN dated the business day, a party date (challan / e-way bill / LR / mfg) may be the IST calendar day now (between midnight and the cut-off); a back-dated GRN keeps ≤ docDate. '
      + 'PO / GRN batch 2026-12-02: 422 PUR_SUPPLIER_OTHER_COMPANY (header.supplierId: another company\'s supplier; a draft too). 409 PUR_GRN_CHALLAN_DUPLICATE, confirmable: true, holders[] { grnId, accYear, refno, docDate, status, number } — the challan / supplier invoice no is on another live GRN of the supplier (asked on a new GRN, on a post of a draft, and when the number or supplier changes); re-send with header.challanDupConfirmed: true. warnings[] PUR_RATE_ABOVE_MRP (lines.{i}.rate above the line\'s MRP; never a refusal).' })
  async save(@Body() dto: SaveGrnDto) {
    await this.right(dto.header.grnId ? 'edit' : 'create', 'save a GRN');
    if (dto.header.post) await this.right('post', 'post a GRN');
    if (dto.header.post && dto.header.overrideWarnings) await this.right('override', 'post a GRN past its warnings');
    const [cur] = dto.header.grnId && dto.header.post
      ? await this.prisma.$queryRaw<{ s: string }[]>`SELECT grn_status AS s FROM purchase.pur_grn WHERE grn_id = ${dto.header.grnId}::uuid AND grn_acc_year = ${dto.header.accYear}::bpchar`
      : [];
    const data = await this.service.save(dto);
    return { success: true, message: `GRN ${data.header.grnRefno} ${cur?.s === 'POSTED' ? 'amended' : dto.header.post ? 'posted' : 'saved as draft'}`, data };
  }
  @Post('validate') @Version(API_VERSION)
  @ApiOperation({ summary: 'The server\'s figures for a GRN being keyed — line value / off-bill share / excess, the charges, the six totals, the WARN / REFUSE strip (warnings[] / refusals[]: code, level, lineNo, field, message, needsRight) and lines[].check (chips, shelf life %, serials). Writes nothing.',
    description: 'Txn date rule (P2-1): the date refusals of a save (docDate; an edit of a POSTED GRN as its amend; challanDate / ewbDate / transport.lrDate / lines.{i}.allocs.{k}.mfgDate ≤ docDate) are listed in refusals[] (level REFUSE, params, rule), never thrown. Owner 16-12 (A): header.grnId naming a GRN stored in another company / branch lists the save\'s 409 PUR_DOC_OTHER_BRANCH FIRST (field request, lineNo null, params doc, branch).' })
  async validate(@Body() dto: SaveGrnDto) {
    await this.right('view', 'check a GRN');
    return { success: true, message: 'GRN checked', data: await this.service.validate(dto) };
  }
  @Post('post') @Version(API_VERSION) @ApiOperation({ summary: 'Post a saved GRN draft (PUR_SUPPLIER_REQUIRED while it has no supplier). overrideWarnings (Override right on menu 196) posts past PUR_SHELF_LIFE in REFUSE mode; logged (WARN_OVERRIDE).',
    description: '422 PUR_SUPPLIER_OTHER_COMPANY; 409 PUR_GRN_CHALLAN_DUPLICATE (confirmable, holders[]) until challanDupConfirmed: true; warnings[] carries PUR_SHELF_LIFE (WARN) and PUR_RATE_ABOVE_MRP. '
      + 'A draft with no supplier, by purchase.grn_supplier_required: ON (default) 422 PUR_SUPPLIER_REQUIRED; OFF + a placeholder 409 PUR_GRN_UNKNOWN_SUPPLIER_ASK (confirmable, params.name) until unknownSupplierConfirmed: true, then it posts under SUPPLIER NOT KNOWN; OFF + none set 422 PUR_UNKNOWN_SUPPLIER_NOT_SET. '
      + 'ON: a draft under SUPPLIER NOT KNOWN → 422 PUR_GRN_REAL_SUPPLIER_REQUIRED. '
      + 'Txn date rule (P2-1): the STORED draft date is judged as a new document (422 field docDate: the TXN_DATE_* / VCH_YEAR_CLOSED codes of /save), its stored challan / e-way bill / LR / mfg dates ≤ it (TXN_PARTY_DATE_AFTER_DOC; a draft dated the business day: ≤ the IST calendar day now) — before any question. The draft row is locked (FOR UPDATE) for the guard and the post.' })
  async post(@Body() dto: GrnPostDto) {
    await this.right('post', 'post a GRN');
    if (dto.overrideWarnings) await this.right('override', 'post a GRN past its warnings');
    const data = await this.service.post(dto.grnId, dto.accYear, { override: !!dto.overrideWarnings, reason: dto.overrideReason ?? null }, dto.challanDupConfirmed === true,
                                         dto.unknownSupplierConfirmed === true);
    return { success: true, message: `GRN ${data.header.grnRefno} posted`, data };
  }
  @Get('get') @Version(API_VERSION) @ApiOperation({ summary: 'A GRN with its lines, allocation rows and bill status. header.amendBlock: null when a POSTED GRN may be amended (and on a draft / cancelled one), else { code, message } — the amend\'s refusal.' })
  async get(@Query() q: GrnRefDto) {
    await this.right('view', 'open a GRN');
    return { success: true, message: 'GRN fetched', data: await this.service.get(q.grnId, q.accYear) };
  }
  @Post('cancel') @Version(API_VERSION) @ApiOperation({ summary: 'Cancel a posted, un-billed GRN: stock out, voucher reversed, coolie rows withdrawn.',
    description: 'Txn date rule (P2-1): reversed on its own date — 422 field docDate TXN_DATE_BOOKS_LOCKED rule CHANGE when that day is in locked books, VCH_YEAR_CLOSED when its year is not OPEN.' })
  async cancel(@Body() dto: GrnCancelDto) {
    await this.right('cancel', 'cancel a GRN');
    const data = await this.service.cancel(dto);
    return { success: true, message: `GRN ${data.header.grnRefno} cancelled`, data };
  }
  @Post('delete') @Version(API_VERSION)
  @ApiOperation({ summary: 'Delete a DRAFT GRN (soft; trail DELETED). Delete right on menu 196 (403 GRN_RIGHT_DELETE). A POSTED / CANCELLED GRN: 409 PUR_GRN_DELETE_NOT_DRAFT (errors[0].status). What the draft held against its PO(s) is freed (received / pending / isConverted are read from live GRNs).',
                  description: 'Answer data: { grnId, grnAccYear, grnRefno, deleted: true, poRefs: [{ poId, accYear, refno }] } — poRefs = the POs whose qty the draft no longer holds.' })
  async remove(@Body() dto: GrnDeleteDto) {
    await this.right('delete', 'delete a GRN draft');
    const data = await this.service.deleteDraft(dto);
    return { success: true, message: `GRN ${data.grnRefno} deleted`, data };
  }
}
