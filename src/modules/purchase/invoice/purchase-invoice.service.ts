import { Injectable } from '@nestjs/common';
import { applyValueSlabs } from '../common/purchase-value-slab';
import { assertNoUnregisteredRcm } from '../common/purchase-rcm';
import { recordSisterPull } from '../sister/purchase-sister';
import { Prisma, type PurInvoice, type PurInvoiceItem, type PurItemAlloc } from '@prisma/client';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import {
  appendTxnStatusLog,
  TxnStatusDocType,
  TxnStatusEvent,
  TxnStatusSrcModule,
} from 'src/common/txn-status-log/txn-status-log.helper';
import { VoucherPostingService } from 'src/common/posting/voucher-posting.service';
import type { VoucherLeg } from 'src/common/posting/voucher-leg.types';
import { StockPostingService } from 'src/modules/stocks/posting/stock-posting.service';
import { SellingPriceBulkService } from 'src/modules/stocks/selling-price-bulk/selling-price-bulk.service';
import { PurchasePriceStepService, type PurchasePriceNote } from 'src/modules/stocks/selling-price-bulk/purchase-price-step.service';
import { purchasePriceModeOf } from 'src/modules/stocks/selling-price-bulk/purchase-price-step.rules';
import { isHqUserType } from 'src/modules/stocks/selling-price-bulk/types/selling-price-bulk.types';
import { PRICE_MENU_ID } from 'src/modules/Inventory/item-price-log/types/price-change-log.types';
import { loadRights } from 'src/common/posting/rights';
import { StockVoucherSource } from 'src/modules/stocks/posting/stock-voucher.source';
import { nextStockVoucherSlno } from 'src/modules/stocks/stock-voucher/stock-voucher-numbering.helper';
import type { StockVoucherTypeRules } from 'src/modules/stocks/stock-voucher/types/stock-voucher.types';
import { revalueOnHand, reverseCostRevaluation, type CostRevaluationLine } from 'src/modules/stocks/stock-voucher/stock-voucher-posting.helper';
import { recordSupplierItems } from '../supplier-item/purchase-supplier-item';
import { recordBillReadLater, type BillReadPostDto } from '../bill-read/bill-read.learn';
import { closePosOnFirstBill } from '../order/purchase-order';
import { loadPurchaseSettings, type PurchaseSettings } from '../common/purchase-settings';
import { calcGstPieces, calcPurchase, gstBreakup, sellLevel, type CalcChargeIn, type CalcIn, type CalcOut, type GstBreakupRow, type ItcClass } from '../common/purchase-calc';
import { loadPurchaseChargeMasters, purchaseChargeInput, type PurchaseChargeMaster } from '../common/purchase-charges';
import { PUR, purConflict, purNotFound, purRefuse, purRefuseMany, purRefuseWith, type PurErrorDetail } from '../common/purchase.errors';
import { knownProfitType, knownRoundOff, priceRowsOf, type PriceRow } from 'src/modules/stocks/selling-price-bulk/purchase-price-rows.rules';
import { HttpStatus } from '@nestjs/common';
import {
  allocateDocNumber, assertBillsUnsettled, assertNoLiveReturns, assertShortagesUntouched, numberTextileBatches, payeeLedgers, raiseBillRow, writeTextileDetails, statusLog, voucherTypeId, withdrawBillRows,
  shelfLifeIssues, refuseDocNumberClash, refuseOtherBranchResave, otherBranchRefusals, unitNames,
} from '../common/purchase-doc.helpers';
import type { SavePurchaseInvoiceDto, PurchaseInvoiceLineDto, CancelPurchaseInvoiceDto, GrnLinesQueryDto, PurchaseInvoiceHoldDto, PurchaseItemPriceRowsQueryDto, PurchaseTransportDto } from './dto/save-purchase-invoice.dto';
import { checkLines, priceLevelFacts, type LineCheck, type LineFact, type PurIssue } from './purchase-invoice-checks';
import { cessShareOf, costInclOf, costWotUnitOf, gstBillState, piecesOf, solveTypedCostIncl } from './purchase-invoice-cost';
import { savedMinPrice, shownMinPrice } from './purchase-invoice-msp';
import { countIssueMessage, countView, judgeCountLine, LIVE_COUNT, type CountLineIn, type CountResult } from './purchase-invoice-count';
import { STOCK_ADJUSTMENT_RULES } from 'src/modules/stocks/stock-adjustment/stock-adjustment.rules';
import { approxProfit, billNoValueIssue, PI_AUDIT, poSourceOf, receivedByIssue, sellCellsShown } from './purchase-invoice-extras';
import { AuditLogService } from 'src/modules/audit-log/audit-log.service';
import { msmeDueDays } from '../lookup/purchase-lookup';
import { supplierBillFrom, type BillFromRow } from '../common/purchase-bill-from';
import { TransportBandService, type TransportBandInput } from 'src/modules/sales/posting/transport-band.service';
import { isPresentField } from 'src/common/utils/module-shared.utils';
import { assertNotUnknownSupplier, sameId, unknownSupplier } from '../common/purchase-unknown-supplier';
import { grnTakeable, lockGrnsOfLines, repointGrnsOf, repointPlaceholderGrns } from './purchase-invoice-repoint';
import { TxnDateService } from 'src/modules/txn-date/txn-date.service';
import { throwTxnDate } from 'src/modules/txn-date/txn-date.errors';
import { businessTodayFor } from 'src/modules/txn-date/business-day';
import type { TxnDateRefusal } from 'src/modules/txn-date/txn-date.types';
import { docDateRefusals, lineIndexOf, mfgPartyDates, storedLrDate, storedMfgDates, type PartyDateFact, type SourceDateFact } from '../common/purchase-doc-dates';

/**
 * Purchase Invoice — save (draft), save + post, get, preview, cancel.
 * plan-purchase-backend.md B6 (direct bill slice). The calculation is
 * `calcPurchase` and nothing else: the client's figures are a preview, these
 * are the ones stored and posted.
 *
 * POST, in one transaction:
 *   1  stock   a shadow RECEIPT stock voucher (`svh_link_src_* = PURCHASE /
 *              PURCHASE_BILL / pi_id`), one `svi` per allocation row, cost =
 *              the landed cost WITHOUT recoverable GST per base unit (D4).
 *              The engine resolves the lots; they are written back to
 *              `pia_lot_id`.
 *   2  books   Dr INVENTORY (landed value) · Dr INPUT_* (eligible GST) ·
 *              Dr INPUT_TAX_PENDING (GST of the short) · Dr SHORTAGE_RECEIVABLE ·
 *              Dr non-landing on-bill charges · Dr TCS_RECEIVABLE · round off ·
 *              Cr supplier (net payable) · Cr each off-bill payee.
 *   3  bills   acc_bill_balance PURCHASE (CR) for the supplier and each payee.
 *   4  short   a pur_shortage row per line with a pending short.
 *   5  log     txn_status_log POSTED.
 *
 * A line billed off a GRN line (`grnItemId`, R4 / R5) has no stock voucher —
 * the goods came in on the GRN at its provisional value. Its books are
 * Dr GRNI (the GRN line's provisional value) and the difference to the bill's
 * landed value split by R2: the share still on hand → INVENTORY (value-only
 * revaluation rows, P13 `revalueOnHand`), the rest → PURCHASE_PRICE_VARIANCE.
 * The GRN's challan-short row is ADOPTED (R3): value + pending GST set on it,
 * never a second row.
 *
 * R18 — a GRN line with goods sent back on a GRN return: KEPT = received +
 * damaged − returned. The bill must cover what was kept; what it bills beyond
 * that, up to the returned qty, is REJECTED (pii_rejected_at_grn_qty). Post
 * then writes the debit note for it in the same transaction: a PURCHASE_RETURN
 * against this bill, no stock (the goods left on the GRN return), money per
 * billed unit of the line with its GST — Dr Supplier / Cr GRNI / Cr input GST.
 * The bill debits GRNI by the same value, so GRNI nets out exactly; only the
 * kept qty is revalued against the GRN value still open. That debit note is
 * the bill's: it is recognised by having no allocation rows, and it is
 * cancelled with the bill, never on its own.
 *
 * WS6 (10-28) — no longer refused:
 *  - a DRAFT GRN return on the line: the bill goes through; that return can no
 *    longer post (its line is billed — return the goods against the bill).
 *  - a challan short already received / closed (R3 slice 2): what a Shortage
 *    Receipt brought in counts as received on the line (its value sits in GRNI,
 *    the bill clears it and revalues those lots too); what was closed is never
 *    billed (billed beyond kept + still-open short is refused). The old row is
 *    settled at received + closed; a short the bill still bills opens its own
 *    SHORT_BILL row. Cancel puts the row back as the GRN made it.
 *  - billing less than was kept: the units not billed are the supplier's free
 *    goods — they share the bill's cost (D2) and GRNI clears whole (a warning).
 * Still refused, by plan (addendum 2 R4): off-bill charges on a bill from a GRN
 * — our own labour / freight stays on the GRN.
 *
 * Txn date rule P2-2 (2026-12-12, plan §5.8 row 6 + Addendum 12-12; p2-2-route-inventory.md §5): save (the draft too,
 * owner PE-A12) / validate / post judge header.docDate NEW (kind OTHER), not before its latest GRN (TXN_DATE_BEFORE_SOURCE,
 * Q8; a bill from a PO only is not judged), supplier invoice / goods received / e-way bill / LR dates and the direct lines'
 * batch mfg dates ≤ it (TXN_PARTY_DATE_AFTER_DOC, night rule). Save / post throw ONE 422 before anything else; validate
 * lists them in refusals[]. Cancel: CANCEL on the stored date (locked books / closed year). common/purchase-doc-dates.ts.
 */

const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
const ZERO = D(0);
const num = (v: Prisma.Decimal) => Number(v.toFixed(2));
const DOC_TYPE = 'PURCHASE_BILL';
const SRC_MODULE = 'PURCHASE';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Txn date rule P2-2 — the fields the date refusals name (the screen focuses them; mfg: lines.{i}.allocs.{k}.mfgDate). */
export const PE_DATE_FIELD = {
  DOC: 'header.docDate',
  SUPPLIER_INV: 'header.supplierInvDate',
  GOODS_RECEIVED: 'header.goodsReceivedOn',
  EWB: 'header.ewbDate',
  LR: 'header.transport.lrDate',
} as const;

type Tx = Prisma.TransactionClient;
/** A note the post / cancel answers in warnings[]: the old {code, message, field}, plus (P2 price notes) the bill line and the wording's placeholders / variant. */
type PostNote = { code: string; message: string; field: string; lineNo?: number | null; params?: Record<string, string | number>; rule?: string };

interface SupplierRow {
  sup_id: string; sup_name: string; sup_state_code: string | null; sup_gst_type: string | null; sup_gst_no: string | null; sup_credit_days: number | null;
  led_is_reverse_charge: boolean | null; msme_category: string | null; sup_msme_activity: string | null; sup_msme_agreement: boolean | null; sup_msme_agreed_days: number | null;
}
interface StoredCountItem { item_id: string; name: string; min_kg: Prisma.Decimal | null; max_kg: Prisma.Decimal | null; loss: Prisma.Decimal | null }
interface ItemRow { iuc_id: string; iuc_item_id: string; iuc_to_base_factor: Prisma.Decimal; base_iuc_id: string; item_default_tax_id: string | null; item_hsn_code: string | null; item_itc_class: string | null; item_shortage_pct: Prisma.Decimal | null;
  /** Meat shop — Count with weight (live birds) and its kg per bird limits. */
  item_count_with_weight: boolean; item_count_min_kg: Prisma.Decimal | null; item_count_max_kg: Prisma.Decimal | null; item_name: string | null }
interface TaxRow { tax_id: string; tax_rate_perc: Prisma.Decimal; tax_cess_perc: Prisma.Decimal | null; tax_cess_per_unit: Prisma.Decimal | null }
type ChargeRow = PurchaseChargeMaster;

/** The GRN line a bill line bills — read at save (prepare) and again at post. */
interface GrnFacts {
  gri_id: string; gri_acc_year: string; gri_line_no: number; gri_item_id: string; gri_uom_id: string;
  gri_received_qty: Prisma.Decimal; gri_damaged_qty: Prisma.Decimal; gri_free_qty: Prisma.Decimal; gri_challan_qty: Prisma.Decimal;
  gri_to_base_factor: Prisma.Decimal; gri_value: Prisma.Decimal; gri_offbill_share: Prisma.Decimal; gri_provisional_rate: Prisma.Decimal;
  grn_id: string; grn_refno: string; grn_doc_date: Date; grn_status: string; grn_company_id: string; grn_branch_id: string; grn_supplier_id: string;
  billed_in: string | null; draft_return: string | null; short_touched: bigint;
  /** the GRN's challan-short row (R3) and what happened to it before the bill: posted receipts (base qty, value), closes (base qty) */
  short_id: string | null; short_year: string | null; short_qty_base: Prisma.Decimal | null;
  short_rcv_base: Prisma.Decimal; short_rcv_value: Prisma.Decimal; short_closed_base: Prisma.Decimal;
  /** posted GRN returns of the line: paid qty, free qty (line unit), and the GRNI value they took off */
  returned_qty: Prisma.Decimal; returned_free: Prisma.Decimal; returned_value: Prisma.Decimal;
  /** set by prepare: of the returned qty, how much this bill bills (→ its debit note) */
  rejected_billed?: Prisma.Decimal;
  /** set by prepare: kept units the bill does not bill (taken as free goods) */
  free_kept?: Prisma.Decimal;
}

/** WS6 — a GRN line's quantities as the bill sees them (line unit): what came in (incl. a challan short received
 *  before the bill), what went back, what of the challan short is still open, and whether that short row has history. */
function grnKept(g: GrnFacts) {
  const f = g.gri_to_base_factor.isZero() ? D(1) : g.gri_to_base_factor;
  const shortRecv = g.short_rcv_base.dividedBy(f);
  const history = g.short_id != null && (!g.short_rcv_base.isZero() || !g.short_closed_base.isZero());
  const openShort = g.short_qty_base == null ? ZERO : Prisma.Decimal.max(0, g.short_qty_base.minus(g.short_rcv_base).minus(g.short_closed_base).dividedBy(f));
  const closed = g.short_closed_base.dividedBy(f);
  return { f, shortRecv, history, openShort, closed, kept: g.gri_received_qty.plus(g.gri_damaged_qty).plus(shortRecv).minus(g.returned_qty) };
}

/**
 * Pending GRNs review N7 — a GRN line's open figures, in the line's unit, EXACTLY as grid 232 (Pending GRNs desk) states
 * them from the same facts (the first open SHORT_CHALLAN row, posted returns / Shortage Receipts, closes):
 *   openQty      = round(received + damaged + free − returned − returned free + short_rcv_base ÷ factor, 6)      (grid 232 `qty`)
 *   openValue    = gri_value − returned_value + short_rcv_value — the bill post's grniOpen                       (grid 232 `open_value`)
 *   shortOpenQty = no short row → 0, else round(max(0, short_qty_base − short_rcv_base − short_closed_base) ÷ factor, 6)
 * A factor of 0 reads as 1, as the grid's COALESCE(NULLIF(factor, 0), 1).
 */
export function grnOpenFigures(g: {
  gri_received_qty: Prisma.Decimal; gri_damaged_qty: Prisma.Decimal; gri_free_qty: Prisma.Decimal; gri_to_base_factor: Prisma.Decimal; gri_value: Prisma.Decimal;
  returned_qty: Prisma.Decimal; returned_free: Prisma.Decimal; returned_value: Prisma.Decimal;
  short_id: string | null; short_qty_base: Prisma.Decimal | null; short_rcv_base: Prisma.Decimal; short_rcv_value: Prisma.Decimal; short_closed_base: Prisma.Decimal;
}) {
  const f = D(g.gri_to_base_factor).isZero() ? D(1) : D(g.gri_to_base_factor);
  const six = (v: Prisma.Decimal) => v.toDecimalPlaces(6, Prisma.Decimal.ROUND_HALF_UP);
  return {
    openQty: six(D(g.gri_received_qty).plus(D(g.gri_damaged_qty)).plus(D(g.gri_free_qty)).minus(D(g.returned_qty)).minus(D(g.returned_free)).plus(D(g.short_rcv_base).dividedBy(f))),
    openValue: D(g.gri_value).minus(D(g.returned_value)).plus(D(g.short_rcv_value)),
    shortOpenQty: g.short_id == null ? ZERO
      : six(Prisma.Decimal.max(0, D(g.short_qty_base).minus(D(g.short_rcv_base)).minus(D(g.short_closed_base))).dividedBy(f)),
  };
}

/** DOC-04 — the PO line a direct bill line receives (goods came with the bill). */
interface PoFacts {
  poi_id: string; poi_acc_year: string; poi_line_no: number; poi_item_id: string; poi_to_base_factor: Prisma.Decimal;
  poi_qty: Prisma.Decimal; poi_short_closed_qty: Prisma.Decimal; poi_rate: Prisma.Decimal;
  po_id: string; po_acc_year: string; po_refno: string; po_status: string; po_company_id: string; po_branch_id: string; po_supplier_id: string;
  /** base units already received on GRNs / billed on other bills (not cancelled) */
  used_base: Prisma.Decimal;
}

/** per line, what the answer shows beside the money: the (back-solved) rate, the cost incl. tax per billed unit, Sell A–D with their
 *  markup / margin (P8), the item's HSN and the line's MSP (P9: typed, else the item's current minimum here) */
interface LineInfo {
  rate: number; costIncl: string | null;
  sellA: number | null; markupAPct: string | null; marginAPct: string | null;
  sellB: number | null; markupBPct: string | null; marginBPct: string | null;
  sellC: number | null; markupCPct: string | null; marginCPct: string | null;
  sellD: number | null; markupDPct: string | null; marginDPct: string | null;
  hsn: string | null; minPrice: string | null;
  /** PI item card prices (plan 2026-12-21 §5.2 / §5.5) — Cost w/o per billed unit (landed a base unit × factor, 6 places) and Cost incl.
   *  by the new rule (2 places; = Cost w/o on ineligible / blocked ITC and on a bill without GST). `costIncl` carries the same figure. */
  costWotUnit: string | null; costInclUnit: string | null;
  /** The item card rows the line holds (kept as sent, or re-worked to the bill's cost — decision 13); null = none sent. */
  priceRows: PriceRow[] | null;
  /** The same item key on a later line: that line's rows are the ones Post writes (decision 13). */
  priceRowsFrom: number | null;
  /** B6 — the cess % and cess per unit the calculation used (0 on a line without tax): what the line saves. */
  cessPct: string; cessPerUnit: string;
  /** B10 — a GRN / PO line's qty and rate at its source, in the line's unit: the paid pieces kept on the GRN at its provisional rate, or
   *  the PO's paid qty still due (this bill's own draft not counted) at the PO's rate. Null on a direct line. */
  srcQty: string | null; srcRate: string | null;
}

interface Prepared {
  supplier: SupplierRow;
  interState: boolean;
  taxMode: 'REGULAR' | 'COMPOSITION' | 'UNREGISTERED';
  items: Map<string, ItemRow>;
  taxes: Map<string, TaxRow>;
  charges: ChargeRow[];
  calc: CalcOut;
  /** lineNo → the GRN line it bills */
  grn: Map<number, GrnFacts>;
  /** lineNo → the PO line it receives (DOC-04) */
  po: Map<number, PoFacts>;
  /** Pending GRNs S-D: the company's placeholder supplier (SUPPLIER NOT KNOWN) when the bill takes GRN lines and one is set */
  placeholder: { id: string; name: string } | null;
  info: LineInfo[];
  /** P9 — per line (dto order), the MSP the line SHOWS: typed, else the item's current minimum here, else null.
   *  The line SAVES only a typed one (purchase-invoice-msp). */
  minPrices: (Prisma.Decimal | null)[];
  /** P12 — the bill's GST by rate (lines + taxed after-tax charges) */
  gstBreakup: GstBreakupRow[];
  /** set by save (the purchase.* settings snapshotted on the bill) */
  settings?: PurchaseSettings;
  /** S1/S2 — the header facts the server derives: bill-from GSTIN + its state, place of supply (our branch's state), reverse charge, agent */
  billFrom: BillFromRow;
  supplierState: string | null;
  posStcd: string | null;
  reverseCharge: { value: boolean; reason: string };
  /** PI item card prices §3.4 — the bill's GST Bill tick as saved (false: no GST on any line or charge) and why the screen locks it. */
  gstBill: boolean;
  gstBillLocked: 'SUPPLIER' | 'SISTER_SALE' | null;
  agent: { id: string; name: string } | null;
  allocs: Map<number, { godownId: string; bucket: string; batchNo: string | null; mfgDate: string | null; expiryDate: string | null; mrp: number | null; salePrice: number | null; serialNo: string | null; warrantyTo: string | null; sizeId: string | null; colourId: string | null; model: string | null; qty: Prisma.Decimal; freeQty: Prisma.Decimal }[]>;
}

@Injectable()
export class PurchaseInvoiceService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
    private readonly vouchers: VoucherPostingService,
    private readonly stockPosting: StockPostingService,
    private readonly prices: SellingPriceBulkService,
    private readonly transportBand: TransportBandService,
    /** Change Selling Price P2 — "After a purchase": the post's price step, Cancel's put-back, afterPurchase. */
    private readonly priceStep: PurchasePriceStepService,
    /** Txn date rule P2-2 — the one date judge. */
    private readonly txnDate: TxnDateService,
    /** Batch B (B9) — one revision per save of the bill. */
    private readonly audit: AuditLogService,
  ) {}

  /**
   * Txn date rule P2-2 — every date refusal of a bill being saved or checked (never throws): header.docDate NEW under the
   * stored row's company / branch on a re-save; not before the latest GRN its lines bill (Q8); supplier invoice / goods
   * received (as sent) / e-way bill / LR (header.transport omitted on a re-save = the stored band's) / the direct lines'
   * mfg dates ≤ it. Run BEFORE prepare (prepare drops a GRN line's allocs).
   */
  private async saveDateRefusals(db: Tx, dto: SavePurchaseInvoiceDto, stored: { piCompanyId: string; piBranchId: string } | null,
                                 userId: string): Promise<TxnDateRefusal[]> {
    const h = dto.header;
    const lrDate = h.transport !== undefined ? (h.transport?.lrDate ?? null) : stored && h.piId ? await storedLrDate(db, DOC_TYPE, h.piId, h.accYear) : null;
    const griIds = [...new Set(dto.lines.map((l) => l.grnItemId).filter((x): x is string => !!x && UUID.test(x)))];
    return docDateRefusals(this.txnDate, db, {
      companyId: stored?.piCompanyId ?? h.companyId, branchId: stored?.piBranchId ?? h.branchId, accYear: h.accYear, userId,
      docDate: h.docDate.slice(0, 10), docField: PE_DATE_FIELD.DOC, mode: 'NEW',
      sources: await this.grnSources(db, Prisma.sql`gri.gri_id = ANY(${griIds}::uuid[])`, griIds.length > 0),
      party: [
        ...this.headerPartyDates({ supplierInvDate: h.supplierInvDate, goodsReceivedOn: h.goodsReceivedOn ?? null, ewbDate: h.ewbDate ?? null, lrDate }),
        ...mfgPartyDates(dto.lines, (l) => !!l.grnItemId),
      ],
    });
  }

  /** B: the header's party dates, in the order the refusals list them. */
  private headerPartyDates(d: { supplierInvDate: string | null; goodsReceivedOn: string | null; ewbDate: string | null; lrDate: string | null }): PartyDateFact[] {
    return [
      { date: d.supplierInvDate, field: PE_DATE_FIELD.SUPPLIER_INV, label: 'supplier invoice date' },
      { date: d.goodsReceivedOn, field: PE_DATE_FIELD.GOODS_RECEIVED, label: 'goods received date' },
      { date: d.ewbDate, field: PE_DATE_FIELD.EWB, label: 'e-way bill date' },
      { date: d.lrDate, field: PE_DATE_FIELD.LR, label: 'LR date' },
    ];
  }

  /** Q8: the GRNs a bill's lines come from (number + date); `where` picks the GRN lines. */
  private async grnSources(db: Tx, where: Prisma.Sql, any: boolean): Promise<SourceDateFact[]> {
    if (!any) return [];
    const rows = await db.$queryRaw<{ ref: string; d: string }[]>`
      SELECT DISTINCT g.grn_refno AS ref, to_char(g.grn_doc_date, 'YYYY-MM-DD') AS d
        FROM purchase.pur_grn_item gri
        JOIN purchase.pur_grn g ON g.grn_id = gri.gri_grn_id AND g.grn_acc_year = gri.gri_acc_year
       WHERE ${where} AND NOT gri.gri_is_deleted AND NOT g.grn_is_deleted`;
    return rows.map((r) => ({ date: r.d, label: 'GRN', ref: r.ref.trim() }));
  }

  /** The date refusals as strip entries (validate's refusals[]): level REFUSE, the bill line, params, rule. */
  private dateIssues(refusals: TxnDateRefusal[], dto: SavePurchaseInvoiceDto): PurIssue[] {
    return refusals.map((x) => {
      const i = lineIndexOf(x.field);
      return { code: x.code, level: 'REFUSE' as const, lineNo: i === null ? null : dto.lines[i]?.lineNo ?? i + 1, field: x.field, message: x.message, needsRight: null,
               params: x.params, ...(x.rule ? { rule: x.rule } : {}) };
    });
  }

  /**
   * Txn date rule P2-2 — /invoices/post of a saved draft: its STORED date judged as a new document (it was saved on another
   * day, or before the rule), its GRNs (Q8) and its stored supplier invoice / goods received / e-way bill / LR / mfg dates;
   * one 422 before anything. The draft row is locked (FOR UPDATE) for the guard and the post. A row that is not a live
   * DRAFT is left to postInTx (404 / 409 as before).
   */
  private async assertStoredDraftDates(tx: Tx, piId: string, accYear: string, actor: string) {
    const [s] = await tx.$queryRaw<{ status: string; company_id: string; branch_id: string; doc: string; inv: string | null; grcv: string | null; ewb: string | null }[]>`
      SELECT pi_status AS status, pi_company_id AS company_id, pi_branch_id AS branch_id, to_char(pi_doc_date, 'YYYY-MM-DD') AS doc,
             to_char(pi_supplier_inv_date, 'YYYY-MM-DD') AS inv, to_char(pi_goods_received_on, 'YYYY-MM-DD') AS grcv, to_char(pi_ewb_date, 'YYYY-MM-DD') AS ewb
        FROM purchase.pur_invoice WHERE pi_id = ${piId}::uuid AND pi_acc_year = ${accYear}::bpchar AND NOT pi_is_deleted FOR UPDATE`;
    if (!s || s.status !== 'DRAFT') return;
    const refusals = await docDateRefusals(this.txnDate, tx, {
      companyId: s.company_id, branchId: s.branch_id, accYear, userId: actor, docDate: s.doc, docField: PE_DATE_FIELD.DOC, mode: 'NEW',
      sources: await this.grnSources(tx, Prisma.sql`gri.gri_id IN (SELECT pii.pii_src_item_id FROM purchase.pur_invoice_item pii
                                                     WHERE pii.pii_pi_id = ${piId}::uuid AND pii.pii_acc_year = ${accYear}::bpchar
                                                       AND pii.pii_src_doc_type = 'GRN' AND NOT pii.pii_is_deleted)`, true),
      party: [
        ...this.headerPartyDates({ supplierInvDate: s.inv, goodsReceivedOn: s.grcv, ewbDate: s.ewb, lrDate: await storedLrDate(tx, DOC_TYPE, piId, accYear) }),
        ...(await storedMfgDates(tx, DOC_TYPE, piId, accYear, 'INVOICE')),
      ],
    });
    if (refusals.length) throwTxnDate(refusals);
  }

  /** The bill being re-saved, locked (FOR UPDATE) — only a DRAFT is edited. */
  private async lockedDraft(tx: Tx, piId: string, accYear: string) {
    await tx.$queryRaw`SELECT pi_id FROM purchase.pur_invoice WHERE pi_id = ${piId}::uuid AND pi_acc_year = ${accYear}::bpchar FOR UPDATE`;
    const cur = await tx.purInvoice.findFirst({ where: { piId, piAccYear: accYear, piIsDeleted: false } });
    if (!cur) purNotFound(`Purchase invoice ${piId} not found`);
    if (cur.piStatus !== 'DRAFT') purConflict(`${cur.piRefno} is ${cur.piStatus} — only a draft can be edited.`, PUR.NOT_DRAFT, 'piId');
    return cur;
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  preview — the calculation only, nothing written
  // ═══════════════════════════════════════════════════════════════════════
  async preview(dto: SavePurchaseInvoiceDto) {
    const db = this.prisma as unknown as Tx;
    // txn date rule P2-2: the date refusals of a save are LISTED (never thrown), first in refusals[]; before prepare (it drops GRN lines' allocs)
    const stored = dto.header.piId
      ? await db.purInvoice.findFirst({ where: { piId: dto.header.piId, piAccYear: dto.header.accYear, piIsDeleted: false }, select: { piCompanyId: true, piBranchId: true, piRefno: true, piReceivedBy: true } })
      : null;
    // owner 16-12 (A): another company's / branch's bill is the save's 409 PUR_DOC_OTHER_BRANCH — listed here, first
    const otherBranch = await otherBranchRefusals(db, stored && { companyId: stored.piCompanyId, branchId: stored.piBranchId, refno: stored.piRefno }, dto.header);
    const dates = this.dateIssues(await this.saveDateRefusals(db, dto, stored, this.requestContext.getUserId() ?? ''), dto);
    const p = await this.prepare(db, dto);
    p.settings = await loadPurchaseSettings(db, dto.header.companyId, dto.header.branchId);
    const { issues, checks } = await this.collectIssues(db, dto, p, p.settings);
    const receivedBy = await receivedByIssue(db, dto.header.receivedById, stored?.piReceivedBy);
    if (receivedBy) issues.unshift(receivedBy);
    const payload = this.calcPayload(p, dto, checks);
    const profit = await this.profitOf(db, dto.header.companyId, dto.header.branchId, p.settings.priceUpdate, p.calc.netPayable, p.calc.offbillCharges,
      dto.lines.map((l, i) => ({ itemId: l.itemId, uomId: l.uomId, mrp: l.mrp ?? null, billed: l.billedQty, free: l.freeQty, sellA: l.sellA, total: p.calc.lines[i]?.total })));
    return { ...payload, header: { ...payload.header, approxProfit: profit }, warnings: issues.filter((x) => x.level === 'WARN'), refusals: [...otherBranch, ...dates, ...issues.filter((x) => x.level === 'REFUSE')],
             // Pending GRNs S-D: the GRNs the post will move from SUPPLIER NOT KNOWN to this supplier (the Post confirm names them)
             repointGrns: repointGrnsOf(p.grn.values(), p.placeholder?.id, dto.header.supplierId) };
  }

  /**
   * R19 — put a posted bill on payment hold, or release it. Hold: the reason is kept on the bill
   * and Payment refuses to settle it (unless the payer holds the release right). Release clears
   * it and records who / when. Both go on the bill's trail. (Rights are the controller's.)
   */
  async setHold(dto: PurchaseInvoiceHoldDto) {
    const actor = this.actor();
    const reason = dto.reason.trim();
    if (!reason) purRefuse('Say why.', PUR.QTY_INVALID, 'reason');
    await this.prisma.$transaction(async (tx) => {
      const cur = await tx.purInvoice.findFirst({ where: { piId: dto.piId, piAccYear: dto.accYear, piIsDeleted: false } });
      if (!cur) purNotFound(`Purchase invoice ${dto.piId} not found`);
      if (cur.piStatus !== 'POSTED') purConflict(`${cur.piRefno} is ${cur.piStatus} — only a posted bill is held or released.`, PUR.NOT_POSTED, 'piId');
      if (cur.piPaymentHold === dto.hold) purConflict(`${cur.piRefno} is ${dto.hold ? 'already on hold' : 'not on hold'}.`, 'PUR_HOLD_UNCHANGED', 'hold');
      const now = new Date();
      await tx.purInvoice.update({
        where: { piId_piAccYear: { piId: dto.piId, piAccYear: dto.accYear } },
        data: dto.hold
          ? { piPaymentHold: true, piHoldReason: reason.slice(0, 250), piHoldReleasedBy: null, piHoldReleasedOn: null, piModifiedBy: actor, piModifiedOn: now }
          : { piPaymentHold: false, piHoldReleasedBy: actor, piHoldReleasedOn: now, piModifiedBy: actor, piModifiedOn: now },
      });
      await appendTxnStatusLog(tx, {
        companyId: cur.piCompanyId, branchId: cur.piBranchId, accYear: dto.accYear, srcModule: TxnStatusSrcModule.PURCHASE, srcDocType: TxnStatusDocType.PURCHASE_BILL,
        srcDocId: dto.piId, srcDocRefno: cur.piRefno, event: dto.hold ? TxnStatusEvent.HOLD : TxnStatusEvent.RELEASED, fromStatus: 'POSTED', toStatus: 'POSTED',
        changedBy: actor, remarks: reason, deviceId: cur.piDeviceId,
      });
    }, { timeout: 30000, maxWait: 10000 });
    return this.get(dto.piId, dto.accYear);
  }

  /**
   * PI item card prices (plan 2026-12-21 §5.1, PIP-01) — GET /purchase/invoices/item-price-rows: the item card rows a bill line
   * starts from (the post's own targets, PurchasePriceStepService.itemPriceRows), the item's sales tax (the one the card's prices
   * carry, on a GST bill and a bill without GST alike), Price A–D and the step's settings. View on menu 24 (the controller).
   */
  async itemPriceRows(q: PurchaseItemPriceRowsQueryDto) {
    const db = this.prisma as unknown as Tx;
    const [item] = await db.$queryRaw<{ item_name: string | null }[]>`
      SELECT item_name_en AS item_name FROM inventory.item_master WHERE item_id = ${q.itemId}::uuid AND NOT item_is_deleted`;
    if (!item) purNotFound(`Item ${q.itemId} not found`, PUR.ITEM_NOT_FOUND, 'itemId');
    const [unit] = await db.$queryRaw<{ item_id: string; factor: Prisma.Decimal; unit_name: string | null }[]>`
      SELECT iuc.iuc_item_id AS item_id, iuc.iuc_to_base_factor AS factor, u.unit_name
        FROM inventory.item_unit_conversion iuc LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
       WHERE iuc.iuc_id = ${q.uomId}::uuid AND NOT iuc.iuc_is_deleted`;
    if (!unit || unit.item_id !== q.itemId) purRefuse("The unit is not one of this item's units.", PUR.UNIT_NOT_FOUND, 'uomId', HttpStatus.BAD_REQUEST);
    // B5's "later": after the draft's own date / time, else the bill's date (today: now; another day: its end)
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
    let docDate = q.docDate ? q.docDate.slice(0, 10) : null;
    let docDatetime: Date | null = null;
    if (q.piId && q.accYear) {
      const [d] = await db.$queryRaw<{ d: string; t: Date | null }[]>`
        SELECT to_char(pi_doc_date, 'YYYY-MM-DD') AS d, pi_doc_datetime AS t FROM purchase.pur_invoice
         WHERE pi_id = ${q.piId}::uuid AND pi_acc_year = ${q.accYear}::bpchar AND NOT pi_is_deleted`;
      if (d && (!docDate || docDate === d.d)) { docDate = d.d; docDatetime = d.t; }
    }
    docDate = docDate ?? today;
    docDatetime = docDatetime ?? (docDate === today ? new Date() : new Date(`${docDate}T23:59:59.999+05:30`));
    const settings = await loadPurchaseSettings(db, q.companyId, q.branchId);
    const got = await this.priceStep.itemPriceRows(db, {
      companyId: q.companyId, branchId: q.branchId, itemId: q.itemId, itemName: item.item_name ?? '', uomId: q.uomId, unitName: unit.unit_name,
      factor: D(unit.factor), mrp: q.mrp !== undefined && q.mrp > 0 ? D(q.mrp) : null, salePrice: q.salePrice !== undefined && q.salePrice > 0 ? D(q.salePrice) : null,
      piId: q.piId ?? null, docDate, docDatetime, isHq: isHqUserType(this.requestContext.getUserType()),
    });
    return {
      itemId: q.itemId, uomId: q.uomId,
      // the tax the rows are worked on, as the item card has it (decision 7): GST %, cess % and cess a unit, state cess folded in
      tax: { gstPct: got.tax.gstPerc.toNumber(), cessPct: got.tax.cessPerc.toNumber(), cessPerUnit: got.tax.cessQty.toNumber() },
      levels: got.levels,
      settings: { priceUpdate: settings.priceUpdate, skipMrp: got.settings.skipMrp, belowCostPrice: got.settings.belowCost, defaultLevel: got.settings.defaultLevel },
      rows: got.rows,
    };
  }

  /** The purchase.* settings in force for a branch — what the screen needs to know (WARN / REFUSE, prices). */
  async settings(companyId: string, branchId: string) {
    return loadPurchaseSettings(this.prisma as unknown as Tx, companyId, branchId);
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  save (draft) / save + post
  // ═══════════════════════════════════════════════════════════════════════
  async save(dto: SavePurchaseInvoiceDto) {
    const actor = this.actor();
    const h = dto.header;
    const warnings: PurIssue[] = [];
    let refusals: PurIssue[] = [];
    const piId = await this.prisma.$transaction(
      async (tx) => {
        // txn date rule P2-2 (owner PE-A12): the edit's row read first and locked; the date refusals are ONE 422 on every
        // save, the draft included — before prepare and before the draft-lists-the-rest behaviour below
        const cur = h.piId ? await this.lockedDraft(tx, h.piId, h.accYear) : null;
        // owner 16-12 (A): a re-save stays in the bill's own company / branch: another one is 409 PUR_DOC_OTHER_BRANCH, never a move
        if (cur) await refuseOtherBranchResave(tx, { companyId: cur.piCompanyId, branchId: cur.piBranchId, refno: cur.piRefno }, h);
        const dateRefusals = await this.saveDateRefusals(tx, dto, cur, actor);
        if (dateRefusals.length) throwTxnDate(dateRefusals);
        const receivedBy = await receivedByIssue(tx, h.receivedById, cur?.piReceivedBy);
        if (receivedBy) purRefuse(receivedBy.message, receivedBy.code, receivedBy.field);
        const p = await this.prepare(tx, dto);
        const settings = await loadPurchaseSettings(tx, h.companyId, h.branchId);
        p.settings = settings;
        const legacy: { code: string; message: string; field: string }[] = [];
        await this.assertNotDuplicate(tx, dto, settings, legacy);        // REFUSE setting: 409 on any save (unchanged)
        if (h.post) this.assertPrintedAmount(p, dto, settings, legacy);  // REFUSE setting: 422 at post (unchanged)
        warnings.push(...legacy.map((w) => this.issueOf(w, 'WARN', dto)));
        // S4: the strip — WS6 kept-not-billed, ENT-15 shelf life, the line checks (rate / short / serials / prices), RCM
        const { issues } = await this.collectIssues(tx, dto, p, settings, { skipDuplicate: true, skipAmount: !!h.post });
        refusals = issues.filter((x) => x.level === 'REFUSE');
        if (h.post && refusals.length) purRefuseMany(refusals[0].message, refusals.map((x) => ({ field: x.field, code: x.code, message: x.message })));
        // a post says shelf life itself (postInTx, under the post's own settings)
        warnings.push(...issues.filter((x) => x.level === 'WARN' && !(h.post && x.code === 'PUR_SHELF_LIFE')));

        let id = h.piId ?? null;
        let slno: bigint, refno: string, fromStatus: string | null = null;
        let before: object | null = null;   // B9: the bill as this save found it, read before its lines go
        if (id && cur) {
          // read and locked at the top (lockedDraft: 404 / PUR_NOT_DRAFT)
          slno = cur.piSlno; refno = cur.piRefno; fromStatus = 'DRAFT';
          before = (await this.billDoc(tx, id, h.accYear)).out;
          await tx.purItemAlloc.deleteMany({ where: { piaDocType: DOC_TYPE, piaDocId: id, piaAccYear: h.accYear } });
          await tx.purInvoiceItem.deleteMany({ where: { piiPiId: id, piiAccYear: h.accYear } });
          await tx.$executeRaw`DELETE FROM public.txn_charge_detail WHERE cd_doc_type = ${DOC_TYPE} AND cd_doc_id = ${id}::uuid AND cd_acc_year = ${h.accYear}::bpchar`;
        } else {
          ({ slno, refno } = await allocateDocNumber(tx, 'PUR', h.companyId, h.branchId, h.accYear, h.deviceId));
        }
        // the device stays the one that numbered it (its code is in the refno; ux_pi_device_slno is per device), as on the GRN
        id = await this.writeDocument(tx, dto, p, id, slno, refno, actor, cur?.piDeviceId ?? h.deviceId);
        if (!fromStatus) {
          await this.log(tx, dto, id, refno, TxnStatusEvent.CREATED, null, 'DRAFT', actor);
        }
        if (h.post) {
          const notes = await this.postInTx(tx, id, h.accYear, actor, { override: !!h.overrideWarnings, reason: h.overrideReason ?? null });
          for (const note of notes) {
            // P2's price notes (they carry lineNo / params) are one per level or unit: never merged into a strip entry
            const own = note.lineNo !== undefined || note.params !== undefined;
            const hit = own ? undefined : warnings.find((w) => w.code === note.code && w.field === note.field);
            if (hit) Object.assign(hit, { message: note.message }); else warnings.push(this.issueOf(note, 'WARN', dto));
          }
          // S5: what the override went past is not "on hold" — the PUR_WARN_OVERRIDDEN note says what happened instead
          if (notes.some((n) => n.code === 'PUR_WARN_OVERRIDDEN')) warnings.splice(0, warnings.length, ...warnings.filter((w) => w.code !== 'PUR_RATE_ABOVE_PO'));
        }
        await this.logRevision(tx, id, h, before, actor);
        return id;
      },
      { timeout: 60000, maxWait: 10000 },
    ).catch(refuseDocNumberClash);   // a number clash = 409 SEQUENCE_NUMBER_TAKEN, never a 500
    // Read bill (contract D): the posted bill is committed; its printed names and log row are written apart, the answer does not wait for them
    if (h.post && dto.billRead) recordBillReadLater(this.prisma, { piId, accYear: h.accYear }, dto.billRead, actor);
    // a WARN setting lets the bill through and says so; a draft lists what Post would refuse
    return { ...(await this.get(piId, h.accYear)), warnings, refusals: h.post ? [] : refusals };
  }

  async post(piId: string, accYear: string, opts: { override?: boolean; reason?: string | null; billRead?: BillReadPostDto } = {}) {
    const actor = this.actor();
    const notes = await this.prisma.$transaction(async (tx) => {
      await this.assertStoredDraftDates(tx, piId, accYear, actor);   // txn date rule P2-2
      return this.postInTx(tx, piId, accYear, actor, { override: !!opts.override, reason: opts.reason ?? null });
    }, { timeout: 60000, maxWait: 10000 }).catch(refuseDocNumberClash);   // the rejected-goods debit note draws a PRN number
    if (opts.billRead) recordBillReadLater(this.prisma, { piId, accYear }, opts.billRead, actor);   // Read bill: after the commit, not waited for, never throws
    return { ...(await this.get(piId, accYear)), warnings: notes.map((n) => this.issueOf(n, 'WARN', null)), refusals: [] as PurIssue[] };
  }

  /**
   * A {code, message, field} note as a strip entry. A note that names its bill line (`lineNo`, the
   * P2 price notes) keeps it; its wording placeholders (`params`) and variant (`rule`) ride along.
   */
  private issueOf(w: PostNote, level: 'WARN' | 'REFUSE', dto: SavePurchaseInvoiceDto | null): PurIssue {
    const m = /^lines\.(\d+)/.exec(w.field);
    const lineNo = typeof w.lineNo === 'number' ? w.lineNo
      : w.lineNo === null ? null
      : m ? (dto ? dto.lines[Number(m[1])]?.lineNo ?? Number(m[1]) + 1 : Number(m[1])) : null;
    return { code: w.code, level, lineNo, field: w.field, message: w.message, needsRight: null,
             ...(w.params ? { params: w.params } : {}), ...(w.rule ? { rule: w.rule } : {}) };
  }

  /**
   * S4 — every WARN / REFUSE the screen shows before Post, nothing thrown: duplicate bill and printed amount
   * (by their settings), WS6 kept-not-billed, ENT-15 shelf life, the line checks, reverse charge.
   */
  private async collectIssues(tx: Tx, dto: SavePurchaseInvoiceDto, p: Prepared, settings: PurchaseSettings, opts: { skipDuplicate?: boolean; skipAmount?: boolean } = {}) {
    const h = dto.header;
    const out: PurIssue[] = [];
    if (!opts.skipDuplicate) {
      const dup = await this.duplicateOf(tx, dto);
      if (dup) out.push({ code: PUR.DUPLICATE_SUPPLIER_INVOICE, level: settings.duplicateBillMode === 'WARN' ? 'WARN' : 'REFUSE', lineNo: null, field: 'header.supplierInvNo', needsRight: null, message: dup });
    }
    if (!opts.skipAmount) {
      const diff = D(h.invoiceAmountPrinted).minus(p.calc.netPayable);
      if (!diff.isZero()) {
        out.push({ code: PUR.INVOICE_AMOUNT_MISMATCH, level: settings.invAmountCheck === 'WARN' ? 'WARN' : 'REFUSE', lineNo: null, field: 'header.invoiceAmountPrinted', needsRight: null,
          message: settings.invAmountCheck === 'WARN'
            ? `Posted at the net payable ${p.calc.netPayable.toFixed(2)}; the bill says ${D(h.invoiceAmountPrinted).toFixed(2)} (difference ${diff.toFixed(2)}).`
            : `Invoice amount ${D(h.invoiceAmountPrinted).toFixed(2)} does not match the net payable ${p.calc.netPayable.toFixed(2)} (difference ${diff.toFixed(2)}). Check the lines, charges and round off.` });
      }
    }
    // B13: nothing to post — a draft lists it, Post refuses it
    const noValue = billNoValueIssue(p.calc.netPayable, p.calc.offbillCharges);
    if (noValue) out.push(noValue);
    // WS6: a GRN line billed for less than was kept — the rest are free goods (they share the cost)
    dto.lines.forEach((l, i) => {
      const g = p.grn.get(l.lineNo);
      if (g?.free_kept?.greaterThan(0)) {
        out.push({ code: 'PUR_GRN_KEPT_NOT_BILLED', level: 'WARN', lineNo: l.lineNo, field: `lines.${i}.billedQty`, needsRight: null,
          message: `Line ${l.lineNo}: ${g.free_kept.toString()} of what came in on ${g.grn_refno} is not billed — taken as free goods, they share the bill's cost. If the supplier will bill them, bill them here, or return them.` });
      }
    });
    // ENT-15 on a direct bill (lines from a GRN were judged on the GRN)
    const shelf = await shelfLifeIssues(tx, settings.shelfLifeMode, settings.minShelfLifePct, h.docDate,
      dto.lines.flatMap((l, i) => (l.grnItemId ? [] : (l.allocs ?? []).map((a) => ({
        lineNo: l.lineNo, index: i, itemId: l.itemId, bucket: a.bucket, mfgDate: a.mfgDate ? new Date(a.mfgDate) : null, expiryDate: a.expiryDate ? new Date(a.expiryDate) : null })))));
    out.push(...shelf.map((x) => this.issueOf(x, settings.shelfLifeMode === 'REFUSE' ? 'REFUSE' : 'WARN', dto)));
    if (p.reverseCharge.value) {
      out.push({ code: 'PUR_RCM_NOT_SUPPORTED', level: 'REFUSE', lineNo: null, field: 'header.supplierId', needsRight: null,
        message: `${p.supplier.sup_name} is a reverse-charge party — phase 1 posts no reverse-charge GST. Enter it through Expense Voucher (RCM).` });
    }
    // meat shop step 2 — birds, kg a bird and road loss of the live bird lines
    const kgCheck = await this.kgPerBirdCheck(tx, h.companyId, h.branchId, dto.lines.some((l) => this.isCountLine(l, p.items.get(l.uomId)!)));
    dto.lines.forEach((l, i) => {
      const it = p.items.get(l.uomId)!;
      if (!this.isCountLine(l, it)) return;
      out.push(...this.countNotes(judgeCountLine(this.countLineOf(l, it, p.calc.lines[i].shortQty), kgCheck), i, l.lineNo, it.item_name ?? ''));
    });
    const judged = await checkLines(tx, { companyId: h.companyId, branchId: h.branchId, docDate: h.docDate.slice(0, 10), piId: h.piId ?? null, tolerancePct: settings.rateTolerancePct },
                                    this.factsFromDto(dto, p));
    out.push(...judged.issues);
    return { issues: out, checks: judged.checks };
  }

  /** Live birds bought on this bill. A GRN line's stock came in on the GRN: it is billed in kg only, as before. */
  private isCountLine(l: PurchaseInvoiceLineDto, it: ItemRow): boolean {
    return it.item_count_with_weight && !l.grnItemId;
  }

  private countLineOf(l: PurchaseInvoiceLineDto, it: ItemRow, short: Prisma.Decimal) {
    return { billed: D(l.billedQty), damaged: D(l.damagedQty), short, toBaseFactor: D(it.iuc_to_base_factor),
             billedCount: l.billedCount, receivedCount: l.receivedCount, damagedCount: l.damagedCount,
             minKg: it.item_count_min_kg, maxKg: it.item_count_max_kg, lossPct: it.item_shortage_pct };
  }

  private countNotes(r: CountResult, index: number, lineNo: number, itemName: string): PurIssue[] {
    return r.issues.map((x) => ({ code: x.code, level: x.level, lineNo, field: `lines.${index}.${x.field}`, needsRight: null,
                                  message: countIssueMessage(lineNo, itemName, x), params: { ...x.params, item: itemName } }));
  }

  /** meatshop.kg_per_bird_check: REFUSE, else WARN (also when empty). Not read when no line needs it. */
  private async kgPerBirdCheck(tx: Tx, companyId: string, branchId: string, needed: boolean): Promise<'WARN' | 'REFUSE'> {
    if (!needed) return 'WARN';
    const [row] = await tx.$queryRaw<{ value: string | null }[]>`
      SELECT out_effective_value AS value FROM public.fn_app_settings_effective(${companyId}::uuid, ${branchId}::uuid, NULL::uuid, NULL::uuid)
       WHERE out_asd_key = 'meatshop.kg_per_bird_check'`;
    return (row?.value ?? '').trim().toUpperCase() === 'REFUSE' ? 'REFUSE' : 'WARN';
  }

  /** The same rules over a saved bill, for a Post of a draft: its refusals. */
  private async storedCountRefusals(tx: Tx, pi: { piCompanyId: string; piBranchId: string }, lines: PurInvoiceItem[]): Promise<PurIssue[]> {
    const items = await this.countItemsOf(tx, lines);
    if (!items.size) return [];
    const kgCheck = await this.kgPerBirdCheck(tx, pi.piCompanyId, pi.piBranchId, true);
    return lines.flatMap((l) => {
      const it = items.get(l.piiItemId);
      if (!it || l.piiSrcDocType === 'GRN') return [];
      return this.countNotes(judgeCountLine(this.storedCountLine(l, it), kgCheck), l.piiLineNo - 1, l.piiLineNo, it.name);
    }).filter((x) => x.level === 'REFUSE');
  }

  /** The items ticked Count with weight on the lines that are not a GRN's; `saved`: also those with numbers saved on the line. */
  private async countItemsOf(db: Tx, lines: PurInvoiceItem[], saved = false): Promise<Map<string, StoredCountItem>> {
    const ids = [...new Set(lines.filter((l) => l.piiSrcDocType !== 'GRN').map((l) => l.piiItemId))];
    if (!ids.length) return new Map();
    const counted = saved ? lines.filter((l) => l.piiBilledCount !== null).map((l) => l.piiItemId) : [];
    return new Map((await db.$queryRaw<StoredCountItem[]>`
      SELECT item_id, item_name_en AS name, item_count_min_kg AS min_kg, item_count_max_kg AS max_kg, item_shortage_pct AS loss
        FROM inventory.item_master WHERE item_id = ANY(${ids}::uuid[]) AND (item_count_with_weight OR item_id = ANY(${counted}::uuid[]))`).map((r) => [r.item_id, r]));
  }

  private storedCountLine(l: PurInvoiceItem, it: StoredCountItem): CountLineIn {
    // a line saved before the item was ticked has its short as the supplier's: both together are the road loss
    return { billed: l.piiBilledQty, damaged: l.piiDamagedQty, short: l.piiAbsorbedShortQty.plus(l.piiShortQty), toBaseFactor: l.piiToBaseFactor,
             billedCount: l.piiBilledCount, receivedCount: l.piiReceivedCount, damagedCount: l.piiDamagedCount, minKg: it.min_kg, maxKg: it.max_kg, lossPct: it.loss };
  }

  /** What a saved live bird line shows; null on any other line. A draft follows the item's tick today; a posted or cancelled
   *  bill follows its own saved numbers, whatever was done to the item since. */
  private storedCountShown(l: PurInvoiceItem, items: Map<string, StoredCountItem>, draft: boolean) {
    const it = l.piiSrcDocType === 'GRN' ? undefined : items.get(l.piiItemId);
    if (draft ? !it : l.piiBilledCount === null) return null;
    return countView(this.storedCountLine(l, it ?? { item_id: l.piiItemId, name: '', min_kg: null, max_kg: null, loss: null }));
  }

  private factsFromDto(dto: SavePurchaseInvoiceDto, p: Prepared): LineFact[] {
    return dto.lines.map((l, i) => {
      const o = p.calc.lines[i];
      const it = p.items.get(l.uomId)!;
      const g = p.grn.get(l.lineNo), po = p.po.get(l.lineNo);
      const rows = p.allocs.get(l.lineNo) ?? [];
      const billed = D(l.billedQty);
      const pieces = g ? D(l.receivedQty).plus(D(l.damagedQty)).plus(D(l.freeQty)) : rows.reduce((a, r) => a.plus(r.qty).plus(r.freeQty), ZERO);
      return {
        index: i, lineNo: l.lineNo, itemId: l.itemId, itemName: it.item_name, factor: D(it.iuc_to_base_factor), billed, taxable: o.taxable,
        // PIP-12 — the cost the line shows (Cost incl. by the new rule)
        costInclUnit: billed.greaterThan(0) && p.info[i].costInclUnit !== null ? D(p.info[i].costInclUnit) : null, pieces,
        srcType: g ? 'GRN' : po ? 'PURCHASE_ORDER' : null, srcItemId: g?.gri_id ?? po?.poi_id ?? null,
        serials: rows.map((r) => r.serialNo).filter((x): x is string => !!x),
        mrps: [l.mrp, ...rows.map((r) => r.mrp)].filter((x): x is number => x !== null && x !== undefined).map((x) => D(x)),
        sellA: l.sellA !== null && l.sellA !== undefined ? D(l.sellA) : null,
        sells: sellsOf([l.sellA, l.sellB, l.sellC, l.sellD]), minPrice: p.minPrices[i],
        pendingShort: o.pendingShortQty, shortValue: o.shortValue, gstOnShort: o.itcPending, priceUpdateResult: null,
        priceLevels: priceLevelFacts(p.info[i].priceRows, {
          uomId: l.uomId, unitName: null, costInclUnit: p.info[i].costInclUnit !== null ? D(p.info[i].costInclUnit) : null,
          mrps: [l.mrp, ...rows.map((r) => r.mrp)].filter((x): x is number => x !== null && x !== undefined).map((x) => D(x)),
          typedMin: savedMinPrice(l.minPrice), shownMin: p.minPrices[i] }),
      };
    });
  }

  /** The same facts from a saved bill (post / get). */
  private factsFromStored(lines: PurInvoiceItem[], allocs: PurItemAlloc[], names: Map<string, string>): LineFact[] {
    return lines.map((l, i) => {
      const rows = allocs.filter((a) => a.piaLineId === l.piiId);
      const pieces = l.piiSrcDocType === 'GRN' ? l.piiReceivedQty.plus(l.piiDamagedQty).plus(l.piiFreeQty) : rows.reduce((a, r) => a.plus(r.piaQty).plus(r.piaFreeQty), ZERO);
      const costInclUnit = l.piiBilledQty.greaterThan(0) ? storedCostIncl(l) : null;
      return {
        index: i, lineNo: l.piiLineNo, itemId: l.piiItemId, itemName: names.get(l.piiItemId) ?? null, factor: l.piiToBaseFactor, billed: l.piiBilledQty, taxable: l.piiTaxableAmt,
        costInclUnit, pieces,
        srcType: l.piiSrcDocType ?? null, srcItemId: l.piiSrcItemId ?? null,
        serials: rows.map((r) => r.piaSerialNo).filter((x): x is string => !!x),
        mrps: [l.piiMrp, ...rows.map((r) => r.piaMrp)].filter((x): x is Prisma.Decimal => !!x),
        sellA: l.piiSellA ?? null, sells: sellsOf([l.piiSellA, l.piiSellB, l.piiSellC, l.piiSellD]), minPrice: l.piiMinPrice ?? null,
        pendingShort: l.piiShortQty,
        shortValue: l.piiBilledQty.isZero() ? ZERO : l.piiTaxableAmt.times(l.piiShortQty).dividedBy(l.piiBilledQty).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP),
        gstOnShort: l.piiItcPendingAmt, priceUpdateResult: l.piiPriceUpdateResult ?? null,
        priceLevels: priceLevelFacts(priceRowsOf(l.piiPriceRows), {
          uomId: l.piiUomId, unitName: null, costInclUnit,
          mrps: [l.piiMrp, ...rows.map((r) => r.piaMrp)].filter((x): x is Prisma.Decimal => !!x),
          typedMin: l.piiMinPrice ?? null, shownMin: null }),
      };
    });
  }

  private async itemNames(db: Tx, ids: string[]) {
    const rows = ids.length ? await db.$queryRaw<{ item_id: string; n: string }[]>`SELECT item_id, item_name_en AS n FROM inventory.item_master WHERE item_id = ANY(${[...new Set(ids)]}::uuid[])` : [];
    return new Map(rows.map((r) => [r.item_id, r.n]));
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  get
  // ═══════════════════════════════════════════════════════════════════════
  async get(piId: string, accYear: string) {
    const db = this.prisma as unknown as Tx;
    const doc = await this.billDoc(db, piId, accYear);
    const { header, lines, allocs } = doc.stored;
    // S7 — the Check column, live (never in a revision's snapshot): the saved rows judged under today's settings
    const settings = await loadPurchaseSettings(db, header.piCompanyId, header.piBranchId);
    const judged = await checkLines(db, { companyId: header.piCompanyId, branchId: header.piBranchId, docDate: isoDate(header.piDocDate), piId, tolerancePct: settings.rateTolerancePct },
                                    this.factsFromStored(lines, allocs, new Map(lines.map((l) => [l.piiItemId, doc.names.get(l.piiUomId)?.itemName ?? '']))));
    const priceView = await this.priceStep.afterPurchaseView(piId, accYear);
    const [screen] = await this.prisma.$queryRaw<{ id: number }[]>`
      SELECT screen_id AS id FROM audit.audit_screen WHERE screen_name = ${PI_AUDIT.screenName} AND screen_status ORDER BY screen_id LIMIT 1`;
    // B8 — the prices the bill was made under ("After a purchase", snapshotted) say whether it has Sell cells
    const priceUpdate = ((header.piPolicy ?? {}) as { priceUpdate?: string }).priceUpdate ?? settings.priceUpdate;
    const profit = await this.profitOf(db, header.piCompanyId, header.piBranchId, priceUpdate, header.piNetPayable, header.piOffbillCharges,
      lines.map((l) => ({ itemId: l.piiItemId, uomId: l.piiUomId, mrp: l.piiMrp === null ? null : Number(l.piiMrp), billed: l.piiBilledQty, free: l.piiFreeQty, sellA: l.piiSellA, total: l.piiTotalAmt })));
    return jsonSafe({
      ...doc.out,
      // auditScreenId: where History finds the revisions (GET /audit-log…; made per database by the first save) — null until then
      header: { ...doc.out.header, auditScreenId: screen?.id ?? null, approxProfit: profit },
      // P2 review N5 — each line's OWN later bill (B5 live; null when none), so its LATER BILL chip names the right one
      lines: doc.out.lines.map((l) => ({ ...l, check: judged.checks.get(l.piiLineNo) ?? null, laterBill: priceView.lineLaterBills.get(l.piiId) ?? null })),
      // Change Selling Price P2 §7.4 — the bill's price step, its review state, and whether the caller may open it on menu 30
      afterPurchase: priceView.state,
    });
  }

  /** B8 — the bill's approximate profit; with no Sell cells on the bill (Cost only / Do nothing) a line takes the item's Sell A in force. */
  private async profitOf(db: Tx, companyId: string, branchId: string, priceUpdate: string, netPayable: Prisma.Decimal, offbill: Prisma.Decimal,
                         lines: { itemId: string; uomId: string; mrp: number | null; billed: Prisma.Decimal.Value; free: Prisma.Decimal.Value | null | undefined; sellA: Prisma.Decimal.Value | null | undefined; total: Prisma.Decimal.Value | null | undefined }[]) {
    const current = sellCellsShown(priceUpdate) ? [] : await this.prices.currentSellA(db, companyId, branchId, lines);
    return approxProfit(lines.map((l, i) => ({ billed: l.billed, free: l.free, sellA: l.sellA ?? current[i] ?? null, total: l.total })), netPayable, offbill);
  }

  /**
   * The bill as saved, in the /get shape, from any client: a save reads it inside its transaction for its revision (before and
   * after), /get adds what is live — the checks, later bills, after-purchase, profit. `stored` = the rows it was read from.
   */
  private async billDoc(db: Tx, piId: string, accYear: string) {
    const header = await db.purInvoice.findFirst({ where: { piId, piAccYear: accYear, piIsDeleted: false } });
    if (!header) purNotFound(`Purchase invoice ${piId} not found`);
    const [lines, allocs, charges, supplier] = await Promise.all([
      db.purInvoiceItem.findMany({ where: { piiPiId: piId, piiAccYear: accYear, piiIsDeleted: false }, orderBy: { piiLineNo: 'asc' } }),
      db.purItemAlloc.findMany({ where: { piaDocType: DOC_TYPE, piaDocId: piId, piaAccYear: accYear, piaIsDeleted: false }, orderBy: [{ piaRowNo: 'asc' }] }),
      db.$queryRaw<Record<string, unknown>[]>`
        SELECT cd.cd_chg_id AS "chgId", cd.cd_chg_name AS "chgName", cd.cd_on_bill AS "onBill", cd.cd_before_tax AS "beforeTax",
               cd.cd_method AS "method", cd.cd_type AS "type", cd.cd_tax_perc AS "taxPct",
               cd.cd_landing_cost AS "landingCost", cd.cd_rate AS "rate", cd.cd_amount AS "amount", cd.cd_party_id AS "partyId",
               l.led_name AS "partyName", cd.cd_cgst_amt AS "cgst", cd.cd_sgst_amt AS "sgst", cd.cd_igst_amt AS "igst"
          FROM public.txn_charge_detail cd
          LEFT JOIN accounts.acc_ledger_master l ON l.led_id = cd.cd_party_id
         WHERE cd.cd_doc_type = ${DOC_TYPE} AND cd.cd_doc_id = ${piId}::uuid AND cd.cd_acc_year = ${accYear}::bpchar AND cd.cd_is_deleted = false
         ORDER BY cd.cd_slno`,
      db.$queryRaw<{ sup_name: string }[]>`SELECT sup_name FROM purchase.suppliers WHERE sup_id = ${header.piSupplierId}::uuid`,
    ]);
    const names = await unitNames(db, lines.map((l) => l.piiUomId));
    const countItems = await this.countItemsOf(db, lines, header.piStatus !== 'DRAFT');
    const byLine = new Map<string, typeof allocs>();
    for (const a of allocs) byLine.set(a.piaLineId, [...(byLine.get(a.piaLineId) ?? []), a]);
    const [extra] = await db.$queryRaw<{ godown: string | null; agent: string | null; received_by: string | null; pos_name: string | null; branch_state: string | null }[]>`
      SELECT (SELECT gdl_name FROM inventory.godown_locations WHERE gdl_id = ${header.piGodownId}::uuid) AS godown,
             (SELECT pag_name FROM purchase.pur_agent WHERE pag_id = ${header.piAgentId}::uuid) AS agent,
             (SELECT emp_name FROM public.employee_master WHERE emp_id = ${header.piReceivedBy}::uuid) AS received_by,
             (SELECT state_name FROM fixed.state_codes WHERE state_code = ${header.piPosStcd}) AS pos_name,
             (SELECT COALESCE(NULLIF(trim(b.br_state_code), ''), NULLIF(trim(c.comp_state_code), '')) FROM public.branch_master b JOIN public.companys c ON c.comp_id = b.br_comp_id
               WHERE b.br_id = ${header.piBranchId}::uuid) AS branch_state`;
    // S2 — which of the supplier's GSTINs the bill is from (the address row when it is not the master's)
    const gstin = (header.piSupplierGstin ?? '').trim().toUpperCase();
    const billFrom = gstin ? (await this.billFromOptions(db, header.piSupplierId)).find((o) => o.gstin === gstin) ?? null : null;
    const billFromState = billFrom?.state_code ?? (/^\d{2}/.test(gstin) ? gstin.slice(0, 2) : null);
    const pos = header.piPosStcd ?? extra?.branch_state ?? null;
    const band = await this.transportBand.read({ docType: DOC_TYPE as 'PURCHASE_BILL', docId: piId, accYear }, db);
    // S6 — the TOTALS panel, computed from the saved rows
    const chargeTax = charges.reduce((a, c) => a.plus(D(c.cgst as Prisma.Decimal)).plus(D(c.sgst as Prisma.Decimal)).plus(D(c.igst as Prisma.Decimal)), ZERO);
    const totals = {
      gross: header.piGrossAmt.toFixed(2), discount: header.piDiscAmt.toFixed(2), taxable: header.piTaxableAmt.toFixed(2),
      cgst: header.piCgstAmt.toFixed(2), sgst: header.piSgstAmt.toFixed(2), igst: header.piIgstAmt.toFixed(2), cess: header.piCessAmt.toFixed(2), chargeTax: chargeTax.toFixed(2),
      chargesOnBill: header.piChargesOnBill.toFixed(2), tcs: header.piTcsAmt.toFixed(2), roundOff: header.piRoundOff.toFixed(2), netPayable: header.piNetPayable.toFixed(2),
      offbillCharges: header.piOffbillCharges.toFixed(2), shortValue: header.piShortValue.toFixed(2),
      itcEligible: header.piItcEligibleAmt.toFixed(2), itcPending: header.piItcPendingAmt.toFixed(2), itcIneligible: header.piItcIneligibleAmt.toFixed(2),
      ...this.panelTotals({ cgst: header.piCgstAmt, sgst: header.piSgstAmt, igst: header.piIgstAmt, cess: header.piCessAmt, chargeTax, netPayable: header.piNetPayable,
                            printed: header.piInvoiceAmountPrinted, mode: header.piMode, shortQty: lines.reduce((a, l) => a.plus(l.piiShortQty), ZERO),
                            shortLines: lines.filter((l) => l.piiShortQty.greaterThan(0)).length, itcPending: header.piItcPendingAmt }),
    };
    // P12 — the GST break-up from the saved rows: the lines, and each after-tax on-bill charge that carries its own GST
    const breakup = gstBreakup([
      ...lines.map((l) => ({ gstPct: l.piiGstPct, taxable: l.piiTaxableAmt, cgst: l.piiCgstAmt, sgst: l.piiSgstAmt, igst: l.piiIgstAmt, cess: l.piiCessAmt })),
      ...charges.filter((c) => c.onBill && !c.beforeTax && !(D(c.cgst as Prisma.Decimal).isZero() && D(c.sgst as Prisma.Decimal).isZero() && D(c.igst as Prisma.Decimal).isZero()))
        .map((c) => ({ gstPct: D(c.taxPct as Prisma.Decimal), taxable: c.type === 'DEDUCT' ? D(c.amount as Prisma.Decimal).negated() : D(c.amount as Prisma.Decimal),
                       cgst: D(c.cgst as Prisma.Decimal), sgst: D(c.sgst as Prisma.Decimal), igst: D(c.igst as Prisma.Decimal), cess: ZERO })),
    ]);
    const out = {
      header: { ...header, supplierName: supplier[0]?.sup_name ?? null, godownName: extra?.godown ?? null,
                agentName: extra?.agent ?? null,
                receivedById: header.piReceivedBy ?? null, receivedByName: extra?.received_by ?? null,
                billFromGstin: gstin || null, billFromAddrId: billFrom?.addr_id ?? null, billFromStateCode: billFromState,
                posStateName: extra?.pos_name ?? null, interState: !!billFromState && !!pos && billFromState !== pos,
                // PI item card prices §5.3 — the tick as saved (piIsGstBill rides in the row too) and why the screen locks it
                gstBill: header.piIsGstBill,
                gstBillLocked: header.piSupplierGstType === 'COMPOSITION' || header.piSupplierGstType === 'UNREGISTERED' ? 'SUPPLIER'
                  : header.piSourceKind === 'SISTER_SALE' ? 'SISTER_SALE' : null,
                reverseChargeReason: !header.piIsGstBill && header.piSupplierGstType === 'REGULAR' ? 'not a GST bill'
                  : header.piIsReverseCharge ? 'supplier ledger is marked reverse charge'
                  : header.piSupplierGstType === 'COMPOSITION' ? 'composition supplier' : header.piSupplierGstType === 'UNREGISTERED' ? 'unregistered supplier, no notified goods' : 'regular supplier',
                transport: band || header.piVehicleNo || header.piDriverName ? { vehicleNo: header.piVehicleNo ?? null, driverName: header.piDriverName ?? null, mode: band?.mode ?? null, transporterId: band?.transporterId ?? null, transporterName: band?.transporterName ?? null,
                                    transporterGstin: band?.transporterGstin ?? null, lrNo: band?.lrNo ?? null, lrDate: band?.lrDate ? String(band.lrDate).slice(0, 10) : null,
                                    distanceKm: band?.distanceKm ?? null, remarks: band?.remarks ?? null, from: band?.from ?? null, to: band?.to ?? null } : null },
      lines: lines.map((l) => ({ ...l, ...names.get(l.piiUomId), count: this.storedCountShown(l, countItems, header.piStatus === 'DRAFT'), allocs: byLine.get(l.piiId) ?? [],
                                 // PI item card prices §5.3 / §5.5 — Cost w/o and Cost incl. per billed unit (piiPriceRows rides in the row)
                                 costWotUnit: costWotUnitOf(l.piiLandedCostWot, l.piiToBaseFactor).toFixed(6),
                                 costInclUnit: storedCostIncl(l).toFixed(2) })),
      charges,
      totals,
      gstBreakup: breakupJson(breakup),
    };
    return { stored: { header, lines, allocs }, names, out };
  }

  /** B9 — the ONE revision of a save: the bill before it (null = new) and after it, in the save's own transaction (as Opening Stock and the PO). */
  private async logRevision(tx: Tx, piId: string, h: SavePurchaseInvoiceDto['header'], before: object | null, actor: string) {
    const after = (await this.billDoc(tx, piId, h.accYear)).out;
    await this.audit.logDocumentRevision({
      ...PI_AUDIT, docId: piId, displayName: after.header.piRefno, before: before && jsonSafe(before), after: jsonSafe(after), userId: actor, branchId: h.branchId, deviceId: h.deviceId,
      notes: `Purchase Entry ${before ? 'updated' : 'created'}${h.post ? ' and posted' : ''}`,
    }, tx);
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  cancel — a posted bill nothing has settled
  // ═══════════════════════════════════════════════════════════════════════
  async cancel(dto: CancelPurchaseInvoiceDto) {
    const actor = this.actor();
    let priceNotes: PurchasePriceNote[] = [];
    await this.prisma.$transaction(async (tx) => {
      // CSP P2 review N2 / S5 — the bill row locked FIRST (bill → price rows, the order the purchase view's save
      // keeps): a save from the view waits for this cancel, or this cancel waits for it, never both at once
      await tx.$queryRaw`SELECT h.pi_id FROM purchase.pur_invoice h WHERE h.pi_id = ${dto.piId}::uuid AND h.pi_acc_year = ${dto.accYear}::bpchar FOR UPDATE OF h`;
      const cur = await tx.purInvoice.findFirst({ where: { piId: dto.piId, piAccYear: dto.accYear, piIsDeleted: false } });
      if (!cur) purNotFound(`Purchase invoice ${dto.piId} not found`);
      if (cur.piStatus !== 'POSTED') purConflict(`${cur.piRefno} is ${cur.piStatus} — only a posted bill can be cancelled.`, PUR.NOT_POSTED, 'piId');
      // txn date rule P2-2: a cancel reverses on the original date — refused when that day is in locked books (rule=CHANGE) or
      // its year is not OPEN; judged under the stored company / branch / year, before the paid / return checks
      {
        const stored = isoDate(cur.piDocDate);
        const refusals = await docDateRefusals(this.txnDate, tx, { companyId: cur.piCompanyId, branchId: cur.piBranchId, accYear: cur.piAccYear.trim(), userId: actor,
                                                                   docDate: stored, docField: PE_DATE_FIELD.DOC, mode: 'CANCEL', storedDate: stored });
        if (refusals.length) throwTxnDate(refusals);
      }
      // §3.8 — nothing may have settled it: a payment / adjustment allocation on any of its bill rows
      const [paid] = await tx.$queryRaw<{ n: bigint }[]>`
        SELECT count(*) AS n FROM accounts.acc_bill_balance
         WHERE abl_src_module = ${SRC_MODULE} AND abl_src_doc_type = ${DOC_TYPE} AND abl_src_doc_id = ${dto.piId}::uuid
           AND abl_is_deleted = false AND (abl_alloc_amount + abl_disc_amount + abl_writeoff_amount) <> 0`;
      if (Number(paid.n) > 0) {
        purConflict(`${cur.piRefno} is already paid or adjusted — undo the payment allocation first, or enter a debit note.`, PUR.EDIT_LOCKED_PAID, 'piId');
      }
      await this.cancelRejectedDebitNotes(tx, dto.piId, cur.piRefno, dto.reason, actor);   // R18: the bill's own note goes with it
      await assertNoLiveReturns(tx, dto.piId, cur.piRefno);
      await assertShortagesUntouched(tx, dto.piId, cur.piRefno);
      const cancelledOn = new Date();
      const rules = this.stockRules();
      const shadows = await tx.$queryRaw<{ svh_id: string; svh_voucher_type: string }[]>`
        SELECT svh_id, svh_voucher_type FROM stock.stock_voucher
         WHERE svh_link_src_module = ${SRC_MODULE} AND svh_link_src_doc_type = ${DOC_TYPE}
           AND svh_link_src_doc_id = ${dto.piId}::uuid AND svh_acc_year = ${dto.accYear}::bpchar
           AND svh_status = 'POSTED' AND svh_is_deleted = false
         ORDER BY (svh_voucher_type = 'DAMAGE') DESC, svh_id`;   // the dead birds' write-off comes back before the receipt goes
      for (const s of shadows) {
        await this.stockPosting.cancel(
          tx,
          new StockVoucherSource({ svhId: s.svh_id, accYear: dto.accYear, companyId: cur.piCompanyId, branchId: cur.piBranchId,
                                   rules: s.svh_voucher_type === 'DAMAGE' ? STOCK_ADJUSTMENT_RULES.DAMAGE : rules }),
          { actor, reason: dto.reason, cancelledOn: new Date() },
        );
      }
      if (cur.piPostedVoucherId) {
        await this.vouchers.reverseLegs(tx, cur.piPostedVoucherId, dto.accYear, `Purchase ${cur.piRefno} cancelled: ${dto.reason}`, actor);
      }
      // GRN lines: the revaluation comes out of what is still on hand; what already left stock stays a variance
      const docDate = isoDate(cancelledOn);
      const { forward, reversed } = await reverseCostRevaluation(tx,
        { companyId: cur.piCompanyId, branchId: cur.piBranchId, accYear: dto.accYear, srcModule: SRC_MODULE, srcDocType: DOC_TYPE, srcDocId: dto.piId,
          srcAccYear: dto.accYear, docDate, narration: `Purchase ${cur.piRefno} cancelled: ${dto.reason}` },
        actor, cancelledOn);
      const left = forward.plus(reversed);   // the mirror took `forward` out of INVENTORY; only −`reversed` left stock
      if (!left.toDecimalPlaces(2).isZero()) {
        // a journal of its own series — the PUR series carries the bills' own refnos
        const [vt] = await tx.$queryRaw<{ id: number }[]>`SELECT vchr_type_id AS id FROM accounts.acc_voucher_types WHERE vchr_type_code = 'Jrl' AND vchr_is_active LIMIT 1`;
        if (!vt) purRefuse('Voucher type Jrl (Journal) is missing.', PUR.VOUCHER_TYPE_MISSING);
        const amt = Math.abs(num(left));
        await this.vouchers.postLegs(tx, {
          header: {
            companyId: cur.piCompanyId, branchId: cur.piBranchId, accYear: dto.accYear, voucherTypeId: vt.id, voucherDate: docDate,
            srcModule: SRC_MODULE, srcDocType: DOC_TYPE, srcDocId: dto.piId, docLabel: 'Purchase revaluation', docRefno: `${cur.piRefno}/RV`, docDate,
            usrRefno: cur.piSupplierInvNo, docAmount: amt, partyId: cur.piSupplierId, userId: actor, sessionId: cur.piSessionId, deviceId: cur.piDeviceId,
            remarks: `Purchase ${cur.piRefno} cancelled — revaluation of stock already sold stays`, createdBy: actor,
          },
          legs: [
            { role: 'INVENTORY', drCr: left.greaterThan(0) ? 'DR' : 'CR', amount: amt, roleTag: 'INVENTORY', remarks: `Revaluation still in stock · ${cur.piRefno}` },
            { role: 'PURCHASE_PRICE_VARIANCE', drCr: left.greaterThan(0) ? 'CR' : 'DR', amount: amt, roleTag: 'PURCHASE_PRICE_VARIANCE', remarks: `Bill vs GRN rate on stock already out · ${cur.piRefno}` },
          ],
        });
      }
      // R3: a GRN challan short this bill adopted goes back to the GRN, qty-only
      await tx.$executeRaw`
        UPDATE purchase.pur_shortage s
           SET psh_reason = 'SHORT_CHALLAN', psh_bill_doc_id = NULL, psh_bill_doc_year = NULL, psh_bill_item_id = NULL,
               psh_qty_base = (gri.gri_challan_qty - gri.gri_received_qty - gri.gri_damaged_qty) * gri.gri_to_base_factor,
               psh_value = NULL, psh_gst_pending = NULL,
               psh_origin_cost_rate = CASE WHEN (gri.gri_received_qty + gri.gri_damaged_qty + gri.gri_free_qty) * gri.gri_to_base_factor = 0 THEN 0
                 ELSE ROUND((gri.gri_value + gri.gri_offbill_share) / ((gri.gri_received_qty + gri.gri_damaged_qty + gri.gri_free_qty) * gri.gri_to_base_factor), 6) END,
               psh_is_deleted = false, psh_modified_by = ${actor}, psh_modified_on = ${cancelledOn}
          FROM purchase.pur_grn_item gri
         WHERE s.psh_bill_doc_id = ${dto.piId}::uuid AND s.psh_bill_doc_year = ${dto.accYear}::bpchar
           AND s.psh_src_doc_type = 'GRN' AND gri.gri_id = s.psh_src_item_id AND gri.gri_acc_year = s.psh_src_doc_year`;
      // WS6: a challan short received / closed before the bill was settled at what it saw — back to what the GRN opened
      await tx.$executeRaw`
        UPDATE purchase.pur_shortage s
           SET psh_qty_base = (gri.gri_challan_qty - gri.gri_received_qty - gri.gri_damaged_qty) * gri.gri_to_base_factor,
               psh_modified_by = ${actor}, psh_modified_on = ${cancelledOn}
          FROM purchase.pur_invoice_item pii
          JOIN purchase.pur_grn_item gri ON gri.gri_id = pii.pii_src_item_id AND gri.gri_acc_year = pii.pii_src_doc_year
         WHERE pii.pii_pi_id = ${dto.piId}::uuid AND pii.pii_acc_year = ${dto.accYear}::bpchar AND pii.pii_src_doc_type = 'GRN' AND NOT pii.pii_is_deleted
           AND s.psh_src_doc_type = 'GRN' AND s.psh_src_item_id = gri.gri_id AND s.psh_src_doc_year = gri.gri_acc_year
           AND s.psh_reason = 'SHORT_CHALLAN' AND s.psh_bill_doc_id IS NULL AND NOT s.psh_is_deleted`;
      await tx.accBillBalance.updateMany({
        where: { ablSrcModule: SRC_MODULE, ablSrcDocType: DOC_TYPE, ablSrcDocId: dto.piId, ablIsDeleted: false },
        data: { ablIsDeleted: true, ablModifiedBy: actor },
      });
      await tx.purShortage.updateMany({
        where: { pshSrcDocType: DOC_TYPE, pshSrcDocId: dto.piId, pshIsDeleted: false },
        data: { pshIsDeleted: true, pshModifiedBy: actor, pshModifiedOn: new Date() },
      });
      // Change Selling Price P2 §4.9 (Q7) — the prices this bill's post moved go back when untouched since
      priceNotes = await this.priceStep.undo(tx, { piId: dto.piId, accYear: dto.accYear, refno: cur.piRefno, actor });
      await tx.purInvoice.update({
        where: { piId_piAccYear: { piId: dto.piId, piAccYear: dto.accYear } },
        data: { piStatus: 'CANCELLED', piModifiedBy: actor, piModifiedOn: new Date() },
      });
      await appendTxnStatusLog(tx, {
        companyId: cur.piCompanyId, branchId: cur.piBranchId, accYear: dto.accYear,
        srcModule: TxnStatusSrcModule.PURCHASE, srcDocType: TxnStatusDocType.PURCHASE_BILL, srcDocId: dto.piId,
        srcDocRefno: cur.piRefno, event: TxnStatusEvent.CANCELLED, fromStatus: 'POSTED', toStatus: 'CANCELLED',
        changedBy: actor, remarks: dto.reason, deviceId: cur.piDeviceId,
      });
    }, { timeout: 60000, maxWait: 10000 });
    // P2 — the put-back's notes (PUR_PRICE_RESTORED / PUR_PRICE_KEPT_ON_CANCEL / PUR_PRICE_REVIEW_KEPT), the post's shape
    return { ...(await this.get(dto.piId, dto.accYear)), warnings: priceNotes.map((n) => this.issueOf(n, 'WARN', null)) };
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  internals
  // ═══════════════════════════════════════════════════════════════════════
  private actor(): string {
    const u = this.requestContext.getUserId();
    if (!u) purRefuse('No signed-in user on the request.', 'PUR_NO_USER', 'userId', 401);
    return u;
  }

  /** Reads every master the calculation needs and runs it. Refuses what cannot be priced. */
  private async prepare(tx: Tx, dto: SavePurchaseInvoiceDto): Promise<Prepared> {
    const h = dto.header;
    if ((h.mode ?? 'CREDIT') !== 'CREDIT') {
      purRefuse('Cash purchase is not built yet — enter it as Credit and pay it in Payment.', PUR.MODE_NOT_SUPPORTED, 'header.mode');
    }
    const [supplier] = await tx.$queryRaw<SupplierRow[]>`
      SELECT s.sup_id, s.sup_name, s.sup_state_code, s.sup_gst_type, s.sup_gst_no, s.sup_credit_days,
             l.led_is_reverse_charge, COALESCE(NULLIF(s.sup_msme_category, ''), NULLIF(l.led_msme_type, '')) AS msme_category,
             s.sup_msme_activity, s.sup_msme_agreement, s.sup_msme_agreed_days
        FROM purchase.suppliers s LEFT JOIN accounts.acc_ledger_master l ON l.led_id = s.sup_id
       WHERE s.sup_id = ${h.supplierId}::uuid AND s.sup_is_deleted = false`;
    if (!supplier) purNotFound(`Supplier ${h.supplierId} not found`, PUR.SUPPLIER_NOT_FOUND, 'header.supplierId');
    // Pending GRNs S-D (N4): the bill's supplier is never the placeholder (SUPPLIER NOT KNOWN) — save, validate and post
    await assertNotUnknownSupplier(tx, [{ id: h.supplierId, field: 'header.supplierId' }]);
    const placeholder = dto.lines.some((l) => l.grnItemId) ? await unknownSupplier(tx, h.companyId, h.branchId) : null;
    const [branch] = await tx.$queryRaw<{ state: string | null }[]>`
      SELECT COALESCE(NULLIF(trim(b.br_state_code), ''), NULLIF(trim(c.comp_state_code), '')) AS state
        FROM public.branch_master b JOIN public.companys c ON c.comp_id = b.br_comp_id
       WHERE b.br_id = ${h.branchId}::uuid`;
    // S2 — bill from: the supplier GSTIN the bill is from (default the master's); its state is the supplier's side of the IGST test
    const billFrom = await this.resolveBillFrom(tx, supplier, h.billFromGstin ?? null);
    // S1 — place of supply of goods received here = our branch's state (read-only on the screen)
    const ourState = (branch?.state ?? '').trim();
    const theirState = (billFrom.state_code ?? '').trim() || billFrom.gstin.slice(0, 2) || (supplier.sup_state_code ?? '').trim();
    const interState = !!ourState && !!theirState && ourState !== theirState;
    const gt = (supplier.sup_gst_type ?? 'REGULAR').toUpperCase();
    const taxMode = gt.startsWith('COMP') ? 'COMPOSITION' : gt.startsWith('UNREG') ? 'UNREGISTERED' : 'REGULAR';
    // S1 — reverse charge is DERIVED, never typed (plan §3.3 "auto from supplier + item / service"): the supplier's ledger is
    // marked reverse charge. Notified goods from an unregistered supplier never get here (R13 refuses them).
    // PI item card prices §3.4 (PIP-G1 / G5 / G6) — the GST Bill tick: a composition / unregistered supplier's bill has no GST
    // anyway (saved false whatever is sent); a bill made from a sister company's sale carries its GST (refused unticked).
    const sisterLine = dto.lines.find((l) => l.sisterSaleItemId);
    // Review S5 — an edit that does not send the tick (an older desktop) keeps the draft's own; omitted = ticked only on New
    const storedGstBill = h.gstBill === undefined && h.piId
      ? (await tx.purInvoice.findFirst({ where: { piId: h.piId, piAccYear: h.accYear, piIsDeleted: false }, select: { piIsGstBill: true } }))?.piIsGstBill ?? null
      : null;
    const { gstBill, locked: gstBillLocked, refuse: sisterRefuse } = gstBillState(taxMode, h.gstBill, !!sisterLine, storedGstBill);
    if (sisterRefuse) await this.refuseSisterGstBill(tx, sisterLine!.sisterSaleItemId!);
    const reverseCharge = taxMode === 'REGULAR' && !gstBill
      ? { value: false, reason: 'not a GST bill' }
      : supplier.led_is_reverse_charge
      ? { value: true, reason: 'supplier ledger is marked reverse charge' }
      : { value: false, reason: taxMode === 'REGULAR' ? 'regular supplier' : taxMode === 'COMPOSITION' ? 'composition supplier' : 'unregistered supplier, no notified goods' };
    // S1 — agent: a purchase agent (pur_agent.pag_id = his ledger)
    let agent: Prepared['agent'] = null;
    if (h.agentId) {
      const [a] = await tx.$queryRaw<{ pag_id: string; pag_name: string; pag_is_active: boolean; pag_company_id: string | null }[]>`
        SELECT pag_id, pag_name, pag_is_active, pag_company_id FROM purchase.pur_agent WHERE pag_id = ${h.agentId}::uuid AND NOT pag_is_deleted`;
      if (!a || (a.pag_company_id && a.pag_company_id !== h.companyId)) purNotFound(`Agent ${h.agentId} not found`, 'PUR_AGENT_NOT_FOUND', 'header.agentId');
      if (!a.pag_is_active) purRefuse(`Agent ${a.pag_name} is inactive.`, 'PUR_AGENT_INACTIVE', 'header.agentId');
      agent = { id: a.pag_id, name: a.pag_name };
    }
    if (h.transport?.transporterId) {
      const [t] = await tx.$queryRaw<{ n: bigint }[]>`SELECT count(*) AS n FROM public.transporter_master WHERE trn_id = ${h.transport.transporterId}::uuid AND NOT trn_is_deleted`;
      if (!Number(t?.n)) purNotFound(`Transporter ${h.transport.transporterId} not found`, 'PUR_TRANSPORTER_NOT_FOUND', 'header.transport.transporterId');
    }

    const uomIds = [...new Set(dto.lines.map((l) => l.uomId))];
    const items = new Map(
      (
        await tx.$queryRaw<ItemRow[]>`
        SELECT iuc.iuc_id, iuc.iuc_item_id, iuc.iuc_to_base_factor,
               COALESCE(base.iuc_id, iuc.iuc_id) AS base_iuc_id,
               im.item_default_tax_id, im.item_hsn_code, im.item_itc_class, im.item_shortage_pct, im.item_name_en AS item_name,
               im.item_count_with_weight, im.item_count_min_kg, im.item_count_max_kg
          FROM inventory.item_unit_conversion iuc
          JOIN inventory.item_master im ON im.item_id = iuc.iuc_item_id
          LEFT JOIN LATERAL (SELECT b.iuc_id FROM inventory.item_unit_conversion b
                              WHERE b.iuc_item_id = iuc.iuc_item_id AND b.iuc_is_base_unit AND NOT b.iuc_is_deleted
                              ORDER BY b.iuc_unit_slno LIMIT 1) base ON true
         WHERE iuc.iuc_id = ANY(${uomIds}::uuid[]) AND NOT iuc.iuc_is_deleted`
      ).map((r) => [r.iuc_id, r]),
    );
    const problems: PurErrorDetail[] = [];
    const grn = await this.loadGrnLines(tx, dto, problems, placeholder?.id ?? null);
    const po = await this.loadPoLines(tx, dto, items, problems);
    dto.lines.forEach((l, i) => {
      const it = items.get(l.uomId);
      if (!it) problems.push({ field: `lines.${i}.uomId`, code: PUR.UNIT_NOT_FOUND, message: `Line ${l.lineNo}: unit ${l.uomId} not found` });
      else if (it.iuc_item_id !== l.itemId) problems.push({ field: `lines.${i}.uomId`, code: PUR.UNIT_NOT_FOUND, message: `Line ${l.lineNo}: the unit belongs to another item` });
      const billed = D(l.billedQty), recd = l.receivedQty === undefined ? null : D(l.receivedQty), dmg = D(l.damagedQty);
      if (billed.isZero() && D(l.freeQty).isZero()) problems.push({ field: `lines.${i}.billedQty`, code: PUR.QTY_INVALID, message: `Line ${l.lineNo}: no qty` });
      // a GRN line billed for less than was kept is allowed (WS6: the rest are free goods); a direct line enters its excess separately
      if (recd && !l.grnItemId && recd.plus(dmg).greaterThan(billed)) problems.push({ field: `lines.${i}.receivedQty`, code: PUR.QTY_INVALID, message: `Line ${l.lineNo}: received + damaged is more than billed — enter the excess separately` });
      // live birds: impossible counts are refused on every save (ck_pii_count holds the same rule)
      if (it && this.isCountLine(l, it)) {
        for (const x of judgeCountLine(this.countLineOf(l, it, ZERO), 'WARN').issues.filter((c) => c.code === LIVE_COUNT.INVALID)) {
          problems.push({ field: `lines.${i}.${x.field}`, code: x.code, message: countIssueMessage(l.lineNo, it.item_name ?? '', x), params: { ...x.params, item: it.item_name ?? '' } });
        }
      }
    });
    // a line without a tax id takes the item's default rate
    for (const l of dto.lines) if (!l.taxId) l.taxId = items.get(l.uomId)?.item_default_tax_id ?? undefined;
    await applyValueSlabs(tx, dto.lines, (u) => items.get(u)?.iuc_to_base_factor);   // ENT-09 / P15: value per piece picks the slab rate
    // PIP-G2 — a bill without GST: every line saved with no tax id and GST / cess 0, whatever was sent
    if (taxMode === 'REGULAR' && !gstBill) {
      for (const l of dto.lines) { l.taxId = undefined; l.cessPct = 0; l.cessPerUnit = 0; }
    }
    const taxIds = [...new Set(dto.lines.map((l) => l.taxId).filter((t): t is string => !!t))];
    const taxes = new Map(
      (
        taxIds.length
          ? await tx.$queryRaw<TaxRow[]>`SELECT tax_id, tax_rate_perc, tax_cess_perc, tax_cess_per_unit FROM inventory.tax_rate_master WHERE tax_id = ANY(${taxIds}::uuid[])`
          : []
      ).map((t) => [t.tax_id, t]),
    );
    const chgById = await loadPurchaseChargeMasters(tx, (dto.charges ?? []).map((c) => c.chgId));
    const charges: ChargeRow[] = [...chgById.values()];
    // loadmen are picked as employees: each is owed on his own staff ledger (as on the GRN)
    for (const [i, c] of (dto.charges ?? []).entries()) if (c.payees?.length) c.payees = await payeeLedgers(tx, c.payees, `charges.${i}.payees`);
    const calcCharges: CalcChargeIn[] = [];
    const payeeIds = new Set<string>();
    (dto.charges ?? []).forEach((c, i) => {
      const m = chgById.get(c.chgId);
      if (!m) { problems.push({ field: `charges.${i}.chgId`, code: PUR.CHARGE_NOT_FOUND, message: `Charge ${c.chgId} is not a purchase charge` }); return; }
      if (!m.chg_on_bill && grn.size) {
        problems.push({ field: `charges.${i}.chgId`, code: PUR.GRN_OFFBILL_REFUSED, message: `${m.chg_name}: our own (off-bill) charges stay on the GRN — a bill from a GRN takes only the supplier's charges` });
      }
      if (!m.chg_on_bill && !(c.payees?.length) && !m.chg_ledger_code) {
        problems.push({ field: `charges.${i}.payees`, code: PUR.OFFBILL_NO_PAYEE, message: `${m.chg_name}: say who is owed (pick the loadmen / party)` });
      }
      c.payees?.forEach((p) => payeeIds.add(p.partyId));
      calcCharges.push(purchaseChargeInput(m, c, String(i)));   // the master's real flags (common/purchase-charges — the PO builds its charges there too)
    });
    if (payeeIds.size) {
      const led = await tx.$queryRaw<{ led_id: string; led_name: string; led_is_reverse_charge: boolean | null }[]>`
        SELECT led_id, led_name, led_is_reverse_charge FROM accounts.acc_ledger_master WHERE led_id = ANY(${[...payeeIds]}::uuid[]) AND NOT led_is_deleted`;
      const ok = new Map(led.map((l) => [l.led_id, l]));
      for (const id of payeeIds) {
        const l = ok.get(id);
        if (!l) problems.push({ field: 'charges', code: PUR.OFFBILL_NO_PAYEE, message: `Payee ledger ${id} not found` });
        else if (l.led_is_reverse_charge) problems.push({ field: 'charges', code: PUR.OFFBILL_GTA_REFUSED, message: `${l.led_name} is a reverse-charge (GTA) party — enter its bill in Expense Voucher (RCM).` });
      }
    }
    if (problems.length) purRefuseMany(problems[0].message, problems);

    const linesIn = () =>
      dto.lines.map((l) => {
        const it = items.get(l.uomId)!;
        const tax = l.taxId ? taxes.get(l.taxId) : undefined;
        return {
          key: String(l.lineNo), billedQty: l.billedQty, receivedQty: l.receivedQty ?? null, damagedQty: l.damagedQty ?? 0,
          freeQty: l.freeQty ?? 0, toBaseFactor: it.iuc_to_base_factor, rate: l.rate,
          discPct: l.discPct, discPerQty: l.discPerQty, discAmt: l.discAmt, schPct: l.schPct, schPerQty: l.schPerQty, schAmt: l.schAmt,
          extraDiscAmt: l.extraDiscAmt, gstPct: tax?.tax_rate_perc ?? 0,
          cessPct: l.cessPct ?? tax?.tax_cess_perc ?? 0, cessPerUnit: l.cessPerUnit ?? tax?.tax_cess_per_unit ?? 0,
          weight: l.weight ?? 0, itcClass: (it.item_itc_class as ItcClass | null) ?? 'ELIGIBLE', shortagePct: it.item_shortage_pct ?? 0,
          countItem: this.isCountLine(l, it),
        };
      });
    const calcIn: CalcIn = {
      interState,
      supplierTaxMode: taxMode,
      gstBill: taxMode === 'REGULAR' ? gstBill : null,
      tcsAmount: h.tcsAmount ?? 0,
      roundOffStep: 1,
      charges: calcCharges,
      lines: linesIn(),
    };
    // ENT-04 (PIP-11, plan §5.5): a typed Cost incl. back-solves the rate (solveTypedCostIncl); the answer's Cost incl. is what shows
    const calc = solveTypedCostIncl(calcIn, dto.lines, taxMode === 'REGULAR' && gstBill, linesIn);

    // P9 — the MSP each line starts from: typed, else the item's current minimum on the price row Post would write (unit + MRP bucket)
    const current = await this.prices.currentMinPrices(tx, h.companyId, h.branchId,
      dto.lines.map((l) => ({ itemId: l.itemId, uomId: l.uomId, mrp: l.mrp ?? null })));
    const minPrices = dto.lines.map((l, i) => shownMinPrice(l.minPrice, current[i]));

    // ENT-18 / P8: Sell A–D each from a markup % on the cost without tax (GST added), or the markup / margin of a typed sell —
    // the same basis for all four (costUnit = landed cost w/o tax per billed unit). A typed sell wins; the markup is kept for the save.
    const pct2 = (v: Prisma.Decimal | null) => (v ? v.toFixed(2) : null);
    const info: LineInfo[] = dto.lines.map((l, i) => {
      const o = calc.lines[i];
      const costUnit = o.landedCostWot.times(D(items.get(l.uomId)!.iuc_to_base_factor));
      const a = sellLevel(costUnit, o.gstPct, l.sellA, l.markupAPct);
      const b = sellLevel(costUnit, o.gstPct, l.sellB, l.markupBPct);
      const c = sellLevel(costUnit, o.gstPct, l.sellC, l.markupCPct);
      const d = sellLevel(costUnit, o.gstPct, l.sellD, l.markupDPct);
      if (a.fromMarkup) l.sellA = Number(a.sell);
      if (b.fromMarkup) l.sellB = Number(b.sell);
      if (c.fromMarkup) l.sellC = Number(c.sell);
      if (d.fromMarkup) l.sellD = Number(d.sell);
      l.markupAPct = a.markupPct ? Number(a.markupPct.toFixed(4)) : undefined;
      l.markupBPct = b.markupPct ? Number(b.markupPct.toFixed(4)) : undefined;
      l.markupCPct = c.markupPct ? Number(c.markupPct.toFixed(4)) : undefined;
      l.markupDPct = d.markupPct ? Number(d.markupPct.toFixed(4)) : undefined;
      const billed = D(l.billedQty);
      const ci = calcIn.lines[i], cessOn = !o.cess.isZero();
      const wotUnit = costWotUnitOf(o.landedCostWot, items.get(l.uomId)!.iuc_to_base_factor);
      const cessShare = cessShareOf(ci.cessPerUnit, billed, piecesOf(l.billedQty, l.receivedQty, l.damagedQty, l.freeQty));
      const incl = costInclOf(wotUnit, o.gstPct, cessOn ? D(ci.cessPct) : ZERO, cessOn ? cessShare : ZERO, o.itcClass);
      const taxed = taxMode === 'REGULAR' && gstBill, g = grn.get(l.lineNo), poLine = po.get(l.lineNo);
      const src = g ? { qty: grnKept(g).kept.toDecimalPlaces(6), rate: D(g.gri_provisional_rate) } : poLine ? poSourceOf(poLine, items.get(l.uomId)!.iuc_to_base_factor) : null;
      return {
        rate: l.rate, costIncl: billed.greaterThan(0) ? incl.toFixed(2) : null,
        costWotUnit: wotUnit.toFixed(6), costInclUnit: incl.toFixed(2),
        priceRows: null, priceRowsFrom: null,
        cessPct: shown(taxed ? D(ci.cessPct) : ZERO), cessPerUnit: shown(taxed ? D(ci.cessPerUnit) : ZERO),
        srcQty: src ? shown(src.qty) : null, srcRate: src ? shown(src.rate) : null,
        sellA: l.sellA ?? null, markupAPct: pct2(a.markupPct), marginAPct: pct2(a.marginPct),
        sellB: l.sellB ?? null, markupBPct: pct2(b.markupPct), marginBPct: pct2(b.marginPct),
        sellC: l.sellC ?? null, markupCPct: pct2(c.markupPct), marginCPct: pct2(c.marginPct),
        sellD: l.sellD ?? null, markupDPct: pct2(d.markupPct), marginDPct: pct2(d.marginPct),
        hsn: items.get(l.uomId)!.item_hsn_code ?? null, minPrice: minPrices[i] ? minPrices[i]!.toFixed(2) : null,
      };
    });

    // allocation rows: given ones must add up to what came in; else one SALEABLE + one DAMAGED row in the header godown
    const allocs: Prepared['allocs'] = new Map();
    const allocProblems: { field: string; code: string; message: string }[] = [];
    dto.lines.forEach((l, i) => {
      const out = calc.lines[i];
      if (grn.has(l.lineNo)) { allocs.set(l.lineNo, []); return; }   // stock came in on the GRN
      const recd = l.receivedQty === undefined || l.receivedQty === null ? D(l.billedQty).minus(D(l.damagedQty)) : D(l.receivedQty);
      const dmg = D(l.damagedQty), free = D(l.freeQty);
      if (l.allocs && l.allocs.length) {
        const rows = l.allocs.map((a) => ({
          godownId: a.godownId ?? h.godownId, bucket: a.bucket ?? 'SALEABLE', batchNo: a.batchNo?.trim() || null,
          mfgDate: a.mfgDate ?? null, expiryDate: a.expiryDate ?? null, mrp: a.mrp ?? l.mrp ?? null, salePrice: a.salePrice ?? l.sellA ?? null,
          serialNo: a.serialNo?.trim() || null, warrantyTo: a.warrantyTo ?? null, sizeId: a.sizeId ?? null, colourId: a.colourId ?? null,
          model: a.model?.trim() || null, qty: D(a.qty), freeQty: D(a.freeQty),
        }));
        const sum = rows.reduce((s, r) => s.plus(r.qty).plus(r.freeQty), ZERO);
        const want = recd.plus(dmg).plus(free);
        if (!sum.equals(want)) {
          allocProblems.push({ field: `lines.${i}.allocs`, code: PUR.ALLOC_SUM_MISMATCH, message: `Line ${l.lineNo}: the batch split adds up to ${sum.toString()}, it must be ${want.toString()} (received + damaged + free)` });
        }
        rows.forEach((r, k) => {
          if (r.serialNo && !r.qty.plus(r.freeQty).equals(1)) {
            allocProblems.push({ field: `lines.${i}.allocs.${k}.qty`, code: PUR.SERIAL_COUNT, message: `Line ${l.lineNo}: a serial-number row is one piece` });
          }
        });
        allocs.set(l.lineNo, rows);
      } else {
        const base = { godownId: h.godownId, batchNo: null, mfgDate: null, expiryDate: null, mrp: l.mrp ?? null, salePrice: l.sellA ?? null, serialNo: null, warrantyTo: null, sizeId: null, colourId: null, model: null };
        const rows: ReturnType<Prepared['allocs']['get']> & object = [];
        if (recd.plus(free).greaterThan(0)) rows.push({ ...base, bucket: 'SALEABLE', qty: recd, freeQty: free });
        if (dmg.greaterThan(0)) rows.push({ ...base, bucket: 'DAMAGED', qty: dmg, freeQty: ZERO });
        allocs.set(l.lineNo, rows);
      }
      void out;
    });
    if (allocProblems.length) purRefuseMany(allocProblems[0].message, allocProblems);

    // PI item card prices §5.2 (decision 13) — the rows each line holds: checked, then made the bill's (kept or re-worked)
    if (dto.lines.some((l) => l.priceRows?.length)) {
      await this.checkPriceRows(tx, dto, items);
      const held = await this.priceStep.holdPriceRows(tx, {
        companyId: h.companyId, branchId: h.branchId, isHq: isHqUserType(this.requestContext.getUserType()),
        lines: dto.lines.map((l, i) => {
          const it = items.get(l.uomId)!;
          const factor = D(it.iuc_to_base_factor);
          const g = grn.get(l.lineNo);
          const rows = allocs.get(l.lineNo) ?? [];
          const sells = [l.sellA, l.sellB, l.sellC, l.sellD].map((v) => (v === undefined || v === null ? null : D(v))) as [Prisma.Decimal | null, Prisma.Decimal | null, Prisma.Decimal | null, Prisma.Decimal | null];
          // the keys the line brings in (as the post reads them: an allocation row's MRP / sale price, else the line's)
          const keyed = new Map<string, { mrp: Prisma.Decimal | null; salePrice: Prisma.Decimal | null; baseQty: Prisma.Decimal }>();
          for (const r of g || !rows.length ? [] : rows) {
            const mrp = r.mrp === null ? null : D(r.mrp), sp = r.salePrice === null ? null : D(r.salePrice);
            const k = `${mrp?.toFixed(6) ?? ''}|${sp?.toFixed(6) ?? ''}`;
            const cur = keyed.get(k) ?? { mrp, salePrice: sp, baseQty: ZERO };
            cur.baseQty = cur.baseQty.plus(r.qty.plus(r.freeQty).times(factor));
            keyed.set(k, cur);
          }
          const billed = D(l.billedQty), dmg = D(l.damagedQty);
          const recd = l.receivedQty === undefined || l.receivedQty === null ? billed.minus(dmg) : D(l.receivedQty);
          const portions = keyed.size ? [...keyed.values()]
            : [{ mrp: l.mrp === undefined || l.mrp === null ? null : D(l.mrp), salePrice: sells[0], baseQty: recd.plus(dmg).plus(D(l.freeQty)).times(factor) }];
          return {
            lineNo: l.lineNo, itemId: l.itemId, itemName: it.item_name ?? '', uomId: l.uomId,
            unitName: l.priceRows?.find((r) => r.kind === 'BOUGHT' && r.uomId === l.uomId)?.unitName ?? null,
            factor, billedQty: billed, freeQty: D(l.freeQty), rate: D(l.rate), landedCostWot: calc.lines[i].landedCostWot,
            mrp: l.mrp === undefined || l.mrp === null ? null : D(l.mrp), sells, portions,
            priceRows: l.priceRows?.length ? (l.priceRows as unknown as PriceRow[]) : null,
          };
        }),
      });
      dto.lines.forEach((l, i) => {
        const got = held.get(l.lineNo);
        if (got) { info[i].priceRows = got.rows; info[i].priceRowsFrom = got.from; }
      });
    }

    return { supplier, interState, taxMode, items, taxes, charges, calc, allocs, grn, po, placeholder, info, minPrices,
             gstBreakup: gstBreakup(calcGstPieces(calcIn, calc)),
             billFrom, supplierState: theirState || null, posStcd: ourState || null, reverseCharge, gstBill, gstBillLocked, agent };
  }

  /**
   * PI item card prices §5.2 — each price row's unit is a unit of the line's item (else PUR_UNIT_NOT_FOUND rule=PRICE_ROW), its
   * Profit Type and R.Off are the card's (else PUR_PRICE_ROW_BAD). All refusals at once (422).
   */
  private async checkPriceRows(tx: Tx, dto: SavePurchaseInvoiceDto, items: Map<string, ItemRow>) {
    const ids = [...new Set(dto.lines.flatMap((l) => (l.priceRows ?? []).map((r) => r.uomId)))];
    const units = new Map(
      (await tx.$queryRaw<{ iuc_id: string; iuc_item_id: string; unit_name: string | null }[]>`
        SELECT iuc.iuc_id, iuc.iuc_item_id, u.unit_name
          FROM inventory.item_unit_conversion iuc LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
         WHERE iuc.iuc_id = ANY(${ids}::uuid[]) AND NOT iuc.iuc_is_deleted`).map((r) => [r.iuc_id, r]),
    );
    const problems: PurErrorDetail[] = [];
    dto.lines.forEach((l, i) => {
      const item = items.get(l.uomId)?.item_name ?? '';
      (l.priceRows ?? []).forEach((r, k) => {
        const u = units.get(r.uomId);
        const unit = u?.unit_name ?? r.unitName ?? r.uomId;
        const params = { n: l.lineNo, item, unit };
        if (!u || u.iuc_item_id !== l.itemId) {
          problems.push({ field: `lines.${i}.priceRows.${k}.uomId`, code: PUR.UNIT_NOT_FOUND, rule: 'PRICE_ROW', params,
                          message: `Line ${l.lineNo}: ${unit} is not a unit of ${item} any more, so its price row cannot be kept.` });
        } else if (!knownProfitType(r.profitType) || !knownRoundOff(r.roundOff)) {
          problems.push({ field: `lines.${i}.priceRows.${k}.${knownProfitType(r.profitType) ? 'roundOff' : 'profitType'}`, code: PUR.PRICE_ROW_BAD, params,
                          message: `Line ${l.lineNo}: ${item} ${unit} has a Profit Type or R.Off the item card does not have.` });
        }
      });
    });
    if (problems.length) purRefuseMany(problems[0].message, problems);
  }

  /** PIP-G6 — a sister-sale bill unticked: 400 PUR_GST_BILL_LOCKED naming the sale and its company. */
  private async refuseSisterGstBill(tx: Tx, saleItemId: string): Promise<never> {
    const [s] = await tx.$queryRaw<{ refno: string | null; company: string | null }[]>`
      SELECT sb.sb_bill_refno AS refno, c.comp_name AS company
        FROM sales.sale_bill_item sbi
        JOIN sales.sale_bill sb ON sb.sb_id = sbi.sbi_bill_id AND sb.sb_acc_year = sbi.sbi_acc_year
        LEFT JOIN public.companys c ON c.comp_id = sb.sb_company_id
       WHERE sbi.sbi_id = ${saleItemId}::uuid`;
    const company = s?.company ?? 'the sister company', refno = (s?.refno ?? '').trim();
    return purRefuseWith(`This bill is made from ${company}'s sale ${refno}, which carries GST, so it cannot be a bill without GST.`,
                         PUR.GST_BILL_LOCKED, 'header.gstBill', { company, refno }, HttpStatus.BAD_REQUEST);
  }

  /** S2 — the supplier's GSTINs (common/purchase-bill-from). */
  billFromOptions(db: Tx, supplierId: string) { return supplierBillFrom(db, supplierId); }

  private async resolveBillFrom(tx: Tx, supplier: SupplierRow, wanted: string | null): Promise<BillFromRow> {
    const want = (wanted ?? '').trim().toUpperCase();
    const master: BillFromRow = { addr_id: null, gstin: (supplier.sup_gst_no ?? '').trim().toUpperCase(), state_code: (supplier.sup_state_code ?? '').trim() || null,
                                  state_name: null, name: supplier.sup_name, addr: null, place: null, pin: null, is_default: true, source: 'MASTER' };
    if (!want || want === master.gstin) return master;
    const hit = (await this.billFromOptions(tx, supplier.sup_id)).find((o) => o.gstin === want);
    if (!hit) purRefuse(`${want} is not one of ${supplier.sup_name}'s GSTINs — add it as a billing address on the supplier's ledger, or pick another.`, 'PUR_BILL_FROM_UNKNOWN', 'header.billFromGstin');
    return hit;
  }

  /**
   * DOC-04 — PO lines a direct bill receives. Same supplier, branch and item, a confirmed PO, and the
   * billed qty (base units, Σ over the bill's lines of one PO line) within what the PO still has
   * pending: ordered − short-closed − received on GRNs − billed on other live bills (this bill's own
   * saved draft is not counted). Goods come with the bill, so the line is otherwise a direct line.
   */
  private async loadPoLines(tx: Tx, dto: SavePurchaseInvoiceDto, items: Map<string, ItemRow>, problems: PurErrorDetail[]) {
    const h = dto.header;
    const out = new Map<number, PoFacts>();
    const named = dto.lines.filter((l) => l.poItemId);
    if (!named.length) return out;
    const rows = await tx.$queryRaw<PoFacts[]>`
      SELECT poi.poi_id, poi.poi_acc_year, poi.poi_line_no, poi.poi_item_id, poi.poi_to_base_factor, poi.poi_qty, poi.poi_short_closed_qty, poi.poi_rate,
             po.po_id, po.po_acc_year, po.po_refno, po.po_status, po.po_company_id, po.po_branch_id, po.po_supplier_id,
             COALESCE((SELECT SUM((gri.gri_received_qty + gri.gri_damaged_qty) * gri.gri_to_base_factor)
                         FROM purchase.pur_grn_item gri JOIN purchase.pur_grn g ON g.grn_id = gri.gri_grn_id AND g.grn_acc_year = gri.gri_acc_year
                        WHERE gri.gri_src_doc_type = 'PURCHASE_ORDER' AND gri.gri_src_item_id = poi.poi_id AND NOT gri.gri_is_deleted
                          AND NOT g.grn_is_deleted AND g.grn_status <> 'CANCELLED'), 0)
           + COALESCE((SELECT SUM(pii.pii_billed_qty * pii.pii_to_base_factor)
                         FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
                        WHERE pii.pii_src_doc_type = 'PURCHASE_ORDER' AND pii.pii_src_item_id = poi.poi_id AND NOT pii.pii_is_deleted
                          AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED' AND p.pi_id IS DISTINCT FROM ${h.piId ?? null}::uuid), 0) AS used_base
        FROM purchase.pur_order_item poi
        JOIN purchase.pur_order po ON po.po_id = poi.poi_po_id AND po.po_acc_year = poi.poi_acc_year
       WHERE poi.poi_id = ANY(${named.map((l) => l.poItemId!)}::uuid[]) AND NOT poi.poi_is_deleted AND NOT po.po_is_deleted`;
    const byId = new Map(rows.map((r) => [r.poi_id, r]));
    const want = new Map<string, Prisma.Decimal>();
    dto.lines.forEach((l, i) => {
      if (!l.poItemId) return;
      const field = `lines.${i}.poItemId`;
      // rule: the catalogue variant when the code means something else here (PUR_GRN_MISMATCH rule=ITEM: the item / unit is not the line's)
      const say = (code: string, message: string, rule?: string) => problems.push({ field, code, message: `Line ${l.lineNo}: ${message}`, ...(rule ? { rule } : {}) });
      if (l.grnItemId) return say(PUR.QTY_INVALID, 'a line comes from a GRN or from a PO, not both');
      const p = byId.get(l.poItemId);
      if (!p) return say(PUR.NOT_FOUND, 'its PO line was not found');
      if (p.po_status !== 'POSTED') return say(PUR.NOT_POSTED, `${p.po_refno} is ${p.po_status} — only a confirmed PO is received`);
      if (p.po_supplier_id !== h.supplierId) return say(PUR.GRN_MISMATCH, `${p.po_refno} is another supplier's PO`);
      if (p.po_company_id !== h.companyId || p.po_branch_id !== h.branchId) return say(PUR.GRN_MISMATCH, `${p.po_refno} is another branch's PO`);
      if (p.poi_item_id !== l.itemId) return say(PUR.GRN_MISMATCH, `the item must be the PO line's (${p.po_refno} line ${p.poi_line_no})`, 'ITEM');
      const factor = D(items.get(l.uomId)?.iuc_to_base_factor ?? 1);
      want.set(p.poi_id, (want.get(p.poi_id) ?? ZERO).plus(D(l.billedQty).times(factor)));
      out.set(l.lineNo, p);
    });
    for (const [id, base] of want) {
      const p = byId.get(id)!;
      const pending = p.poi_qty.minus(p.poi_short_closed_qty).times(p.poi_to_base_factor).minus(p.used_base);
      // only free pieces taken here (batch B): the paid side of the PO line has nothing to say, not even when it came in over
      if (base.greaterThan(0) && base.greaterThan(pending)) {
        const i = dto.lines.findIndex((l) => l.poItemId === id);
        const unit = p.poi_to_base_factor.isZero() ? base : base.dividedBy(p.poi_to_base_factor);
        problems.push({ field: `lines.${i}.billedQty`, code: PUR.QTY_INVALID,
          message: `Line ${dto.lines[i].lineNo}: ${unit.toDecimalPlaces(3).toString()} billed against ${p.po_refno} line ${p.poi_line_no}, only ${Prisma.Decimal.max(0, pending.dividedBy(p.poi_to_base_factor.isZero() ? 1 : p.poi_to_base_factor)).toDecimalPlaces(3).toString()} pending — enter the excess as a separate line` });
      }
    }
    return out;
  }

  /**
   * The GRN lines the bill names, checked and taken over (R4): unit, received,
   * damaged and free come from the GRN and overwrite what the client sent. A
   * GRN line is billed whole, by one bill, at the GRN's branch (R2).
   */
  private async loadGrnLines(tx: Tx, dto: SavePurchaseInvoiceDto, problems: PurErrorDetail[], placeholderId: string | null = null) {
    const h = dto.header;
    const out = new Map<number, GrnFacts>();
    const named = dto.lines.filter((l) => l.grnItemId);
    if (!named.length) return out;
    const rows = await this.grnFacts(tx, named.map((l) => l.grnItemId!), h.piId ?? null);
    const byId = new Map(rows.map((r) => [r.gri_id, r]));
    const seen = new Set<string>();
    dto.lines.forEach((l, i) => {
      if (!l.grnItemId) return;
      const g = byId.get(l.grnItemId);
      const field = `lines.${i}.grnItemId`;
      // rule: the catalogue variant when the code means something else here (PUR_GRN_MISMATCH rule=ITEM: the item / unit is not the line's)
      const say = (code: string, message: string, rule?: string) => problems.push({ field, code, message: `Line ${l.lineNo}: ${message}`, ...(rule ? { rule } : {}) });
      if (!g) return say(PUR.NOT_FOUND, 'its GRN line was not found');
      if (seen.has(g.gri_id)) return say(PUR.GRN_LINE_BILLED, `${g.grn_refno} line ${g.gri_line_no} is on this bill twice`);
      seen.add(g.gri_id);
      if (g.grn_status !== 'POSTED') return say(PUR.NOT_POSTED, `${g.grn_refno} is ${g.grn_status} — only a posted GRN is billed`);
      // PH-04: its own supplier's GRNs and SUPPLIER NOT KNOWN's (re-pointed to this supplier at the post)
      if (!grnTakeable(g.grn_supplier_id, h.supplierId, placeholderId)) return say(PUR.GRN_MISMATCH, `${g.grn_refno} is another supplier's GRN`);
      if (g.grn_company_id !== h.companyId || g.grn_branch_id !== h.branchId) return say(PUR.GRN_MISMATCH, `${g.grn_refno} was received at another branch — bill it there`);
      if (g.billed_in) return say(PUR.GRN_LINE_BILLED, `${g.grn_refno} line ${g.gri_line_no} is already billed in ${g.billed_in}`);
      if (l.itemId !== g.gri_item_id || l.uomId !== g.gri_uom_id) return say(PUR.GRN_MISMATCH, `the item and unit must be the GRN line's (${g.grn_refno} line ${g.gri_line_no})`, 'ITEM');
      const k = grnKept(g);
      const kept = k.kept;
      // billed < kept: the rest is the supplier's free goods (shares the cost); prepare's caller warns
      g.free_kept = Prisma.Decimal.max(0, kept.minus(D(l.billedQty)));
      // R18: billed beyond what was kept, up to what went back = rejected (its debit note is written at post);
      // the calculation sees it as having come in, so its GST is claimed here and reversed by that note
      const rejected = Prisma.Decimal.min(g.returned_qty, Prisma.Decimal.max(0, D(l.billedQty).minus(kept)));
      g.rejected_billed = rejected;
      // a challan short the supplier's later goods / closes already touched: only what is still open can be billed short
      const shortBilled = Prisma.Decimal.max(0, D(l.billedQty).minus(kept).minus(rejected));
      if (k.history && shortBilled.greaterThan(k.openShort)) {
        return say(PUR.QTY_INVALID, `billed ${D(l.billedQty).toString()}: ${kept.toString()} came in on ${g.grn_refno}${k.shortRecv.isZero() ? '' : ` (${k.shortRecv.toString()} of it on a shortage receipt)`} and only ${k.openShort.toString()} is still short — ${k.closed.toString()} of the challan short was closed, it is not billed`);
      }
      let notBilledBack = g.returned_qty.minus(rejected);
      const recd = Prisma.Decimal.max(0, g.gri_received_qty.minus(notBilledBack));
      notBilledBack = notBilledBack.minus(g.gri_received_qty.minus(recd));
      l.receivedQty = Number(recd.plus(k.shortRecv));
      l.damagedQty = Number(g.gri_damaged_qty.minus(notBilledBack));
      l.freeQty = Number(Prisma.Decimal.max(0, g.gri_free_qty.minus(g.returned_free)));
      l.allocs = undefined;
      out.set(l.lineNo, g);
    });
    return out;
  }

  private async grnFacts(db: Tx, griIds: string[], exceptPiId: string | null) {
    return db.$queryRaw<GrnFacts[]>`
      SELECT gri.gri_id, gri.gri_acc_year, gri.gri_line_no, gri.gri_item_id, gri.gri_uom_id,
             gri.gri_received_qty, gri.gri_damaged_qty, gri.gri_free_qty, gri.gri_challan_qty, gri.gri_to_base_factor, gri.gri_value, gri.gri_offbill_share, gri.gri_provisional_rate,
             g.grn_id, g.grn_refno, g.grn_doc_date, g.grn_status, g.grn_company_id, g.grn_branch_id, g.grn_supplier_id,
             (SELECT p.pi_refno FROM purchase.pur_invoice_item x
                JOIN purchase.pur_invoice p ON p.pi_id = x.pii_pi_id AND p.pi_acc_year = x.pii_acc_year
               WHERE x.pii_src_doc_type = 'GRN' AND x.pii_src_item_id = gri.gri_id AND NOT x.pii_is_deleted
                 AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED'
                 AND (${exceptPiId}::uuid IS NULL OR p.pi_id <> ${exceptPiId}::uuid)
               LIMIT 1) AS billed_in,
             (SELECT pr.pr_refno FROM purchase.pur_return_item ri
                JOIN purchase.pur_return pr ON pr.pr_id = ri.pri_pr_id AND pr.pr_acc_year = ri.pri_acc_year
               WHERE ri.pri_src_doc_type = 'GRN' AND ri.pri_src_item_id = gri.gri_id AND NOT ri.pri_is_deleted
                 AND pr.pr_status = 'DRAFT' AND NOT pr.pr_is_deleted
               LIMIT 1) AS draft_return,
             COALESCE(ret.qty, 0) AS returned_qty, COALESCE(ret.free, 0) AS returned_free, COALESCE(ret.value, 0) AS returned_value,
             (SELECT count(*) FROM purchase.pur_shortage s
               WHERE s.psh_src_doc_type = 'GRN' AND s.psh_src_item_id = gri.gri_id AND NOT s.psh_is_deleted
                 AND (EXISTS (SELECT 1 FROM purchase.pur_shortage_receipt_item i
                                JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
                               WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status <> 'CANCELLED')
                   OR COALESCE((SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c
                                 WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted), 0) <> 0)) AS short_touched,
             sh.psh_id AS short_id, sh.psh_acc_year AS short_year, sh.psh_qty_base AS short_qty_base,
             COALESCE(sh.rcv_base, 0) AS short_rcv_base, COALESCE(sh.rcv_value, 0) AS short_rcv_value, COALESCE(sh.closed_base, 0) AS short_closed_base
        FROM purchase.pur_grn_item gri
        JOIN purchase.pur_grn g ON g.grn_id = gri.gri_grn_id AND g.grn_acc_year = gri.gri_acc_year
        LEFT JOIN LATERAL (
          SELECT SUM(ri.pri_qty) AS qty, SUM(ri.pri_free_qty) AS free, SUM(ri.pri_taxable_amt) AS value
            FROM purchase.pur_return_item ri
            JOIN purchase.pur_return pr ON pr.pr_id = ri.pri_pr_id AND pr.pr_acc_year = ri.pri_acc_year
           WHERE ri.pri_src_doc_type = 'GRN' AND ri.pri_src_item_id = gri.gri_id AND NOT ri.pri_is_deleted
             AND pr.pr_status = 'POSTED' AND NOT pr.pr_is_deleted) ret ON true
        LEFT JOIN LATERAL (
          SELECT s.psh_id, s.psh_acc_year, s.psh_qty_base,
                 (SELECT SUM(i.psri_qty * i.psri_to_base_factor) FROM purchase.pur_shortage_receipt_item i
                    JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
                   WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_base,
                 (SELECT SUM(i.psri_value) FROM purchase.pur_shortage_receipt_item i
                    JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
                   WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status = 'POSTED') AS rcv_value,
                 (SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted) AS closed_base
            FROM purchase.pur_shortage s
           WHERE s.psh_src_doc_type = 'GRN' AND s.psh_src_item_id = gri.gri_id AND s.psh_src_doc_year = gri.gri_acc_year
             AND s.psh_reason = 'SHORT_CHALLAN' AND s.psh_bill_item_id IS NULL AND NOT s.psh_is_deleted
           LIMIT 1) sh ON true
       WHERE gri.gri_id = ANY(${griIds}::uuid[]) AND NOT gri.gri_is_deleted AND NOT g.grn_is_deleted`;
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  grn-lines — what a supplier's posted GRNs still have to be billed
  // ═══════════════════════════════════════════════════════════════════════
  async grnLines(q: GrnLinesQueryDto) {
    // Pending GRNs S-E: the supplier's lines AND the placeholder's (SUPPLIER NOT KNOWN — the bill's post makes them his);
    // grnItemIds (Make bill → openFromGrnLines) keeps only those lines
    const placeholder = await unknownSupplier(this.prisma as unknown as Tx, q.companyId, q.branchId);
    const suppliers = [q.supplierId, ...(placeholder ? [placeholder.id] : [])];
    const only = q.grnItemIds?.length ? q.grnItemIds : null;
    const ids = await this.prisma.$queryRaw<{ gri_id: string }[]>`
      SELECT gri.gri_id FROM purchase.pur_grn_item gri
        JOIN purchase.pur_grn g ON g.grn_id = gri.gri_grn_id AND g.grn_acc_year = gri.gri_acc_year
       WHERE g.grn_company_id = ${q.companyId}::uuid AND g.grn_branch_id = ${q.branchId}::uuid AND g.grn_supplier_id = ANY(${suppliers}::uuid[])
         AND (${only}::uuid[] IS NULL OR gri.gri_id = ANY(${only}::uuid[]))
         AND g.grn_status = 'POSTED' AND NOT g.grn_is_deleted AND NOT gri.gri_is_deleted`;
    if (!ids.length) return [];
    const facts = (await this.grnFacts(this.prisma as unknown as Tx, ids.map((r) => r.gri_id), q.piId ?? null)).filter((f) => !f.billed_in);
    if (!facts.length) return [];
    const extra = await this.prisma.$queryRaw<{ gri_id: string; gri_provisional_rate: Prisma.Decimal; gri_mrp: Prisma.Decimal | null; gri_sell_a: Prisma.Decimal | null;
                                                 gri_sell_b: Prisma.Decimal | null; gri_sell_c: Prisma.Decimal | null; gri_sell_d: Prisma.Decimal | null;
                                                 gri_src_doc_refno: string | null; grn_challan_no: string | null; grn_supplier_inv_no: string | null;
                                                 item_name: string; unit_name: string; item_default_tax_id: string | null; poi_disc_pct: Prisma.Decimal | null; poi_rate: Prisma.Decimal | null; poi_tax_id: string | null;
                                                 sup_name: string | null; grn_vehicle_no: string | null; arm_name: string | null;
                                                 grn_godown_id: string | null; gdl_name: string | null; grn_supervisor_id: string | null; emp_name: string | null }[]>`
      SELECT gri.gri_id, gri.gri_provisional_rate, gri.gri_mrp, gri.gri_sell_a, gri.gri_sell_b, gri.gri_sell_c, gri.gri_sell_d, po.po_refno AS gri_src_doc_refno, g.grn_challan_no, g.grn_supplier_inv_no,
             im.item_name_en AS item_name, u.unit_name, im.item_default_tax_id,
             poi.poi_disc_pct, poi.poi_rate, poi.poi_tax_id,
             sp.sup_name, NULLIF(btrim(g.grn_vehicle_no), '') AS grn_vehicle_no, ar.arm_name,
             g.grn_godown_id, gd.gdl_name, g.grn_supervisor_id, em.emp_name
        FROM purchase.pur_grn_item gri
        JOIN purchase.pur_grn g ON g.grn_id = gri.gri_grn_id AND g.grn_acc_year = gri.gri_acc_year
        LEFT JOIN purchase.suppliers sp ON sp.sup_id = g.grn_supplier_id
        LEFT JOIN sales.area_master ar ON ar.arm_id = g.grn_area_id
        LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = g.grn_godown_id
        LEFT JOIN public.employee_master em ON em.emp_id = g.grn_supervisor_id AND NOT em.emp_is_deleted
        JOIN inventory.item_master im ON im.item_id = gri.gri_item_id
        JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = gri.gri_uom_id
        JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
        LEFT JOIN purchase.pur_order_item poi ON gri.gri_src_doc_type = 'PURCHASE_ORDER' AND poi.poi_id = gri.gri_src_item_id
        LEFT JOIN purchase.pur_order po ON po.po_id = poi.poi_po_id AND po.po_acc_year = poi.poi_acc_year
       WHERE gri.gri_id = ANY(${facts.map((f) => f.gri_id)}::uuid[])`;
    const ex = new Map(extra.map((e) => [e.gri_id, e]));
    const isUnknown = (f: GrnFacts) => !!placeholder && sameId(f.grn_supplier_id, placeholder.id) && !sameId(q.supplierId, placeholder.id);
    return jsonSafe(
      facts
        // the supplier's own lines first, SUPPLIER NOT KNOWN's after them (Ctrl+L's second heading); each by GRN date, number, line
        .sort((a, b) => Number(isUnknown(a)) - Number(isUnknown(b)) || a.grn_doc_date.getTime() - b.grn_doc_date.getTime() || a.grn_refno.localeCompare(b.grn_refno) || a.gri_line_no - b.gri_line_no)
        .map((f) => {
          const e = ex.get(f.gri_id);
          const blocked = null;   // WS6: a draft return / a touched challan short no longer stop the bill
          return {
            grnItemId: f.gri_id, grnItemAccYear: f.gri_acc_year, grnId: f.grn_id, grnRefno: f.grn_refno, grnDate: isoDate(f.grn_doc_date), lineNo: f.gri_line_no,
            challanNo: e?.grn_challan_no ?? null, supplierInvNo: e?.grn_supplier_inv_no ?? null, poRefno: e?.gri_src_doc_refno ?? null,
            itemId: f.gri_item_id, itemName: e?.item_name ?? null, uomId: f.gri_uom_id, unitName: e?.unit_name ?? null,
            challanQty: f.gri_challan_qty, receivedQty: f.gri_received_qty, damagedQty: f.gri_damaged_qty, freeQty: f.gri_free_qty,
            returnedQty: f.returned_qty, returnedFreeQty: f.returned_free,
            provisionalRate: e?.gri_provisional_rate ?? null, provisionalValue: f.gri_value,
            poRate: e?.poi_rate ?? null, poDiscPct: e?.poi_disc_pct ?? null, taxId: e?.poi_tax_id ?? e?.item_default_tax_id ?? null,
            mrp: e?.gri_mrp ?? null, sellA: e?.gri_sell_a ?? null,
            sellB: e?.gri_sell_b ?? null, sellC: e?.gri_sell_c ?? null, sellD: e?.gri_sell_d ?? null, blocked,
            // Pending GRNs S-E (additive): whose GRN it is now, and the GRN header's vehicle / area
            supplierId: f.grn_supplier_id, supplierName: e?.sup_name ?? null,
            // review N7 (additive): the desk's Qty / Open value / short still open, in the line's unit — grid 232's own figures
            ...grnOpenFigures(f),
            isUnknownSupplier: !!placeholder && sameId(f.grn_supplier_id, placeholder.id),
            vehicleNo: e?.grn_vehicle_no ?? null, areaName: e?.arm_name ?? null,
            // batch B (additive): the GRN's godown, and its supervisor — the bill's Received by starts from him
            godownId: e?.grn_godown_id ?? null, godownName: e?.gdl_name ?? null, supervisorId: e?.emp_name ? e.grn_supervisor_id : null, supervisorName: e?.emp_name ?? null,
          };
        }),
    );
  }

  /** What a live bird line shows; null on any other line. */
  private countShown(l: PurchaseInvoiceLineDto, p: Prepared, i: number) {
    const it = p.items.get(l.uomId)!;
    if (!this.isCountLine(l, it)) return null;
    return countView(this.countLineOf(l, it, p.calc.lines[i].shortQty));
  }

  private calcPayload(p: Prepared, dto: SavePurchaseInvoiceDto, checks: Map<number, LineCheck>) {
    const c = p.calc;
    const h = dto.header;
    const dd = this.dueDates(dto, p);
    return {
      interState: p.interState,
      supplierTaxMode: p.taxMode,
      // S1 / S2 — what the server derives for the header (read-only on the screen)
      header: {
        billFromGstin: p.billFrom.gstin || null, billFromAddrId: p.billFrom.addr_id, billFromStateCode: p.supplierState,
        posStcd: p.posStcd, isReverseCharge: p.reverseCharge.value, reverseChargeReason: p.reverseCharge.reason,
        // PI item card prices §5.2 — the GST Bill tick as it will be saved, and why the screen locks it
        gstBill: p.gstBill, gstBillLocked: p.gstBillLocked,
        agentId: p.agent?.id ?? null, agentName: p.agent?.name ?? null,
        creditDays: dd.creditDays, goodsReceivedOn: dd.goodsReceivedOn, creditDueDate: dd.creditDue, msmeDueDate: dd.msmeDue, dueDate: dd.due,
        transport: h.transport ? this.bandInput(h.transport, dto, p) : null,
      },
      // amount (P10) = total + the after-tax charge share, the PO's `amount` (Sale Entry's line Total); `total` stays taxable + tax
      lines: c.lines.map((l, i) => ({ lineNo: dto.lines[i].lineNo, ...decimals(l), amount: l.total.plus(l.chrgAfterTax).toFixed(2),
                                      rejectedQty: (p.grn.get(dto.lines[i].lineNo)?.rejected_billed ?? ZERO).toString(),
                                      ...p.info[i], poRefno: p.po.get(dto.lines[i].lineNo)?.po_refno ?? null, count: this.countShown(dto.lines[i], p, i), check: checks.get(dto.lines[i].lineNo) ?? null })),
      charges: c.charges.map((ch, i) => ({ chgId: dto.charges![i].chgId, ...decimals(ch), payees: ch.payees.map((x) => ({ partyId: x.partyId, amount: x.amount.toFixed(2) })) })),
      totals: { ...decimals({ ...c, lines: undefined, charges: undefined }), ...this.panelTotals({ cgst: c.cgst, sgst: c.sgst, igst: c.igst, cess: c.cess, chargeTax: c.chargeTax,
                netPayable: c.netPayable, printed: D(h.invoiceAmountPrinted), mode: h.mode ?? 'CREDIT', shortQty: c.lines.reduce((a, l) => a.plus(l.pendingShortQty), ZERO), shortLines: c.lines.filter((l) => l.pendingShortQty.greaterThan(0)).length, itcPending: c.itcPending }) },
      invoiceAmountPrinted: dto.header.invoiceAmountPrinted,
      difference: D(dto.header.invoiceAmountPrinted).minus(c.netPayable).toFixed(2),
      gstBreakup: breakupJson(p.gstBreakup),
    };
  }

  /** S6 — the TOTALS panel's computed rows (never stored): GST split + total, printed vs net, short parked, cash tender. */
  private panelTotals(a: { cgst: Prisma.Decimal; sgst: Prisma.Decimal; igst: Prisma.Decimal; cess: Prisma.Decimal; chargeTax: Prisma.Decimal; netPayable: Prisma.Decimal;
                           printed: Prisma.Decimal; mode: string; shortQty: Prisma.Decimal; shortLines: number; itcPending: Prisma.Decimal }) {
    const diff = a.printed.minus(a.netPayable);
    return {
      gstTotal: a.cgst.plus(a.sgst).plus(a.igst).plus(a.chargeTax).toFixed(2),   // cess is its own row (totals.cess)
      invoiceAmountPrinted: a.printed.toFixed(2), difference: diff.toFixed(2), amountMatches: diff.isZero(),
      shortQty: a.shortQty.toString(), shortLines: a.shortLines, gstOnShort: a.itcPending.toFixed(2),
      mode: a.mode,
      // DOC-09 cash purchase is not built (prepare refuses mode CASH, PUR_MODE_NOT_SUPPORTED): no tender rows to show
      cashTender: null as null,
    };
  }

  private async assertNotDuplicate(tx: Tx, dto: SavePurchaseInvoiceDto, settings: PurchaseSettings, warnings: { code: string; message: string; field: string }[]) {
    const message = await this.duplicateOf(tx, dto);
    if (!message) return;
    // purchase.duplicate_bill_mode — WARN lets it through (a supplier that reuses numbers)
    if (settings.duplicateBillMode === 'WARN') warnings.push({ code: PUR.DUPLICATE_SUPPLIER_INVOICE, message, field: 'header.supplierInvNo' });
    else purConflict(message, PUR.DUPLICATE_SUPPLIER_INVOICE, 'header.supplierInvNo');
  }

  /** The bill this supplier invoice no is already entered as, said in words; null = none. */
  private async duplicateOf(tx: Tx, dto: SavePurchaseInvoiceDto): Promise<string | null> {
    const h = dto.header;
    // R1 / P17: company-wide, every branch; not a unique index (offline branches)
    const dup = await tx.$queryRaw<{ pi_refno: string; br: string | null }[]>`
      SELECT pi.pi_refno, b.br_name AS br FROM purchase.pur_invoice pi
        LEFT JOIN public.branch_master b ON b.br_id = pi.pi_branch_id
       WHERE pi.pi_company_id = ${h.companyId}::uuid AND pi.pi_supplier_id = ${h.supplierId}::uuid
         AND upper(trim(pi.pi_supplier_inv_no)) = upper(trim(${h.supplierInvNo}))
         AND pi.pi_acc_year = ${h.accYear}::bpchar AND pi.pi_is_deleted = false AND pi.pi_status <> 'CANCELLED'
         AND (${h.piId ?? null}::uuid IS NULL OR pi.pi_id <> ${h.piId ?? null}::uuid)
       LIMIT 1`;
    return dup.length ? `Supplier invoice ${h.supplierInvNo} is already entered as ${dup[0].pi_refno}${dup[0].br ? ` (${dup[0].br})` : ''}.` : null;
  }

  private assertPrintedAmount(p: Prepared, dto: SavePurchaseInvoiceDto, settings: PurchaseSettings, warnings: { code: string; message: string; field: string }[]) {
    const diff = D(dto.header.invoiceAmountPrinted).minus(p.calc.netPayable);
    if (!diff.isZero() && settings.invAmountCheck === 'WARN') {
      // purchase.inv_amount_check WARN: posted on the net payable; the printed figure stays on the bill
      warnings.push({ code: PUR.INVOICE_AMOUNT_MISMATCH, field: 'header.invoiceAmountPrinted',
        message: `Posted at the net payable ${p.calc.netPayable.toFixed(2)}; the bill says ${D(dto.header.invoiceAmountPrinted).toFixed(2)} (difference ${diff.toFixed(2)}).` });
      return;
    }
    if (!diff.isZero()) {
      purRefuse(`Invoice amount ${D(dto.header.invoiceAmountPrinted).toFixed(2)} does not match the net payable ${p.calc.netPayable.toFixed(2)} (difference ${diff.toFixed(2)}). Check the lines, charges and round off.`,
        PUR.INVOICE_AMOUNT_MISMATCH, 'header.invoiceAmountPrinted');
    }
  }

  /** The three counts a line saves: all of them for a live bird line with a billed count, else none. */
  private savedCounts(l: PurchaseInvoiceLineDto, it: ItemRow) {
    if (!this.isCountLine(l, it) || !l.billedCount) return {};
    const dead = l.damagedCount ?? 0;
    return { piiBilledCount: l.billedCount, piiReceivedCount: l.receivedCount ?? l.billedCount - dead, piiDamagedCount: dead };
  }

  private async writeDocument(tx: Tx, dto: SavePurchaseInvoiceDto, p: Prepared, id: string | null, slno: bigint, refno: string, actor: string,
                              deviceId: string): Promise<string> {
    const h = dto.header;
    const c = p.calc;
    const { creditDays, goodsReceivedOn, msmeDue, due } = this.dueDates(dto, p);
    const data = {
      piCompanyId: h.companyId, piBranchId: h.branchId, piAccYear: h.accYear, piDeviceId: deviceId, piSessionId: h.sessionId ?? null,
      piSlno: slno, piRefno: refno, piDocDate: new Date(`${h.docDate}T00:00:00Z`), piStatus: 'DRAFT',
      piSupplierId: h.supplierId, piSupplierGstin: p.billFrom.gstin || p.supplier.sup_gst_no, piSupplierGstType: p.taxMode,
      piSupplierInvNo: h.supplierInvNo.trim(), piSupplierInvDate: new Date(`${h.supplierInvDate}T00:00:00Z`),
      piGoodsReceivedOn: new Date(`${goodsReceivedOn}T00:00:00Z`),
      piSourceKind: p.grn.size ? 'GRN' : 'DIRECT', piSisterCompanyId: null, piGodownId: h.godownId, piInvoiceAmountPrinted: D(h.invoiceAmountPrinted), piMode: h.mode ?? 'CREDIT',
      piCreditDays: creditDays, piDueDate: new Date(`${due}T00:00:00Z`), piMsmeDueDate: msmeDue ? new Date(`${msmeDue}T00:00:00Z`) : null,
      piIsReverseCharge: p.reverseCharge.value, piIsGstBill: p.gstBill, piPosStcd: p.posStcd, piAgentId: p.agent?.id ?? null,
      piEwbNo: h.ewbNo ?? null, piEwbDate: h.ewbDate ? new Date(`${h.ewbDate}T00:00:00Z`) : null, piIrn: h.irn ?? null, piAckNo: h.ackNo ?? null,
      piGrossAmt: c.gross, piDiscAmt: c.discount, piTaxableAmt: c.taxable, piCgstAmt: c.cgst, piSgstAmt: c.sgst, piIgstAmt: c.igst, piCessAmt: c.cess,
      piChargesOnBill: c.chargesOnBill, piTcsAmt: c.tcs, piRoundOff: c.roundOff, piNetPayable: c.netPayable, piOffbillCharges: c.offbillCharges,
      piShortValue: c.shortValue, piItcEligibleAmt: c.itcEligible, piItcPendingAmt: c.itcPending, piItcIneligibleAmt: c.itcIneligible,
      // the rules this bill is made under (an old bill keeps them)
      piPolicy: {
        invAmountCheck: p.settings?.invAmountCheck ?? 'REFUSE', duplicateBillMode: p.settings?.duplicateBillMode ?? 'REFUSE', roundOffStep: 1,
        // P2 §4.1 — "After a purchase", snapshotted; allowPriceUpdate is derived (the old key is retired)
        allowPriceUpdate: (p.settings?.priceUpdate ?? 'NONE') !== 'NONE', priceUpdate: p.settings?.priceUpdate ?? 'NONE',
      } as Prisma.InputJsonValue,
      piRemarks: h.remarks ?? null,
      ...(h.receivedById !== undefined ? { piReceivedBy: h.receivedById } : {}),   // B12: not sent = kept (a desktop that has no field yet), null = cleared
      // vehicle / driver ride in the transport object but live on the bill: omitted = kept; transport null = cleared
      ...(h.transport === null ? { piVehicleNo: null, piDriverName: null } : {}),
      ...(h.transport && isPresentField(h.transport, 'vehicleNo') ? { piVehicleNo: h.transport.vehicleNo?.trim() || null } : {}),
      ...(h.transport && isPresentField(h.transport, 'driverName') ? { piDriverName: h.transport.driverName?.trim() || null } : {}),
    };
    let piId: string;
    if (id) {
      await tx.purInvoice.update({ where: { piId_piAccYear: { piId: id, piAccYear: h.accYear } }, data: { ...data, piModifiedBy: actor, piModifiedOn: new Date(), piRevisionNo: { increment: 1 } } });
      piId = id;
    } else {
      const row = await tx.purInvoice.create({ data: { ...data, piCreatedBy: actor }, select: { piId: true } });
      piId = row.piId;
    }

    for (let i = 0; i < dto.lines.length; i++) {
      const l: PurchaseInvoiceLineDto = dto.lines[i];
      const o = c.lines[i];
      const it = p.items.get(l.uomId)!;
      const g = p.grn.get(l.lineNo);
      const po = p.po.get(l.lineNo);
      const row = await tx.purInvoiceItem.create({
        data: {
          piiPiId: piId, piiCompanyId: h.companyId, piiBranchId: h.branchId, piiAccYear: h.accYear, piiLineNo: l.lineNo,
          ...(g ? { piiSrcDocType: 'GRN', piiSrcDocId: g.grn_id, piiSrcDocYear: g.gri_acc_year, piiSrcItemId: g.gri_id, piiSrcDocLineNo: g.gri_line_no, piiSrcDocRefno: g.grn_refno,
                    piiRejectedAtGrnQty: g.rejected_billed ?? ZERO }
             : po ? { piiSrcDocType: 'PURCHASE_ORDER', piiSrcDocId: po.po_id, piiSrcDocYear: po.poi_acc_year, piiSrcItemId: po.poi_id,
                      piiSrcDocLineNo: po.poi_line_no, piiSrcDocRefno: po.po_refno } : {}),
          piiItemId: l.itemId, piiUomId: l.uomId, piiBaseUomId: it.base_iuc_id, piiToBaseFactor: it.iuc_to_base_factor,
          piiHsnCode: it.item_hsn_code, piiWeight: l.weight ?? null, piiSrcQty: p.info[i].srcQty, piiSrcRate: p.info[i].srcRate,
          piiBilledQty: D(l.billedQty), piiReceivedQty: l.grnItemId && l.receivedQty != null ? D(l.receivedQty) : D(l.billedQty).minus(D(l.damagedQty)).minus(o.shortQty), piiDamagedQty: D(l.damagedQty),   // a GRN line may have received more than billed (WS6)
          piiShortQty: o.pendingShortQty, piiAbsorbedShortQty: o.absorbedShortQty, piiFreeQty: D(l.freeQty),
          ...this.savedCounts(l, it),
          piiRate: D(l.rate), piiDiscPct: D(l.discPct), piiDiscPerQty: D(l.discPerQty), piiDiscAmt: o.discAmt,
          piiSchPct: D(l.schPct), piiSchPerQty: D(l.schPerQty), piiSchAmt: o.schAmt, piiExtraDiscAmt: o.extraDiscAmt,
          piiChrgBeforeTax: o.chrgBeforeTax, piiChrgAfterTax: o.chrgAfterTax,
          piiGrossAmt: o.gross, piiTaxableAmt: o.taxable, piiTaxId: l.taxId ?? null, piiGstPct: o.gstPct,
          piiCgstAmt: o.cgst, piiSgstAmt: o.sgst, piiIgstAmt: o.igst, piiCessPct: D(p.info[i].cessPct), piiCessPerUnit: D(p.info[i].cessPerUnit), piiCessAmt: o.cess,
          piiTotalAmt: o.total, piiItcEligibleAmt: o.itcEligible, piiItcPendingAmt: o.itcPending, piiItcIneligibleAmt: o.itcIneligible,
          piiItcClass: o.itcClass, piiLandedCostWot: o.landedCostWot, piiMarkupAPct: l.markupAPct ?? null,
          piiMarkupBPct: l.markupBPct ?? null, piiMarkupCPct: l.markupCPct ?? null, piiMarkupDPct: l.markupDPct ?? null,
          piiMinPrice: savedMinPrice(l.minPrice),   // P9: only a typed MSP is saved (NULL = leave the item's minimum alone on Post)
          piiSellA: l.sellA ?? null, piiSellB: l.sellB ?? null, piiSellC: l.sellC ?? null, piiSellD: l.sellD ?? null, piiMrp: l.mrp ?? null,
          // P2 §7.1 — OFF under Do nothing; else set by the post's price step
          piiPriceUpdateResult: (p.settings?.priceUpdate ?? 'NONE') === 'NONE' ? 'OFF' : null, piiRemarks: l.remarks ?? null, piiCreatedBy: actor,
          // PI item card prices §4.1 — the item card rows the line holds (kept / re-worked at prepare); NULL = none (today's path)
          piiPriceRows: p.info[i].priceRows ? (p.info[i].priceRows as unknown as Prisma.InputJsonValue) : Prisma.DbNull,
        },
        select: { piiId: true },
      });
      const rows = p.allocs.get(l.lineNo) ?? [];
      let rowNo = 0;
      for (const a of rows) {
        await tx.purItemAlloc.create({
          data: {
            piaCompanyId: h.companyId, piaBranchId: h.branchId, piaAccYear: h.accYear, piaDocType: DOC_TYPE, piaDocId: piId, piaLineId: row.piiId,
            piaRowNo: ++rowNo, piaGodownId: a.godownId, piaBucket: a.bucket, piaBatchNo: a.batchNo,
            piaMfgDate: a.mfgDate ? new Date(`${a.mfgDate}T00:00:00Z`) : null, piaExpiryDate: a.expiryDate ? new Date(`${a.expiryDate}T00:00:00Z`) : null,
            piaMrp: a.mrp, piaSalePrice: a.salePrice, piaSizeId: a.sizeId, piaColourId: a.colourId, piaModel: a.model,
            piaSerialNo: a.serialNo, piaWarrantyTo: a.warrantyTo ? new Date(`${a.warrantyTo}T00:00:00Z`) : null,
            piaQty: a.qty, piaFreeQty: a.freeQty, piaCreatedBy: actor,
          },
        });
      }
    }

    // charges: one detail row per charge, or per payee for an off-bill charge
    let slnoC = 0;
    for (let i = 0; i < (dto.charges ?? []).length; i++) {
      const ch = dto.charges![i];
      const m = p.charges.find((x) => x.chg_id === ch.chgId)!;
      const out = c.charges[i];
      const rows = out.payees.length ? out.payees.map((x) => ({ partyId: x.partyId, amount: x.amount })) : [{ partyId: null as string | null, amount: out.amount }];
      for (const r of rows) {
        slnoC++;
        await tx.$executeRaw`
          INSERT INTO public.txn_charge_detail (
            cd_doc_type, cd_doc_id, cd_slno, cd_comp_id, cd_branch_id, cd_acc_year, cd_voucher_no,
            cd_chg_id, cd_chg_name, cd_role, cd_method, cd_type, cd_apply_on, cd_ledger_code,
            cd_landing_cost, cd_cost_alloc, cd_before_tax, cd_tax_apl, cd_sep_post,
            cd_rate, cd_amount, cd_tax_perc, cd_cgst_amt, cd_sgst_amt, cd_igst_amt, cd_net_amt,
            cd_on_bill, cd_party_id, cd_created_by)
          VALUES (${DOC_TYPE}, ${piId}::uuid, ${slnoC}::int, ${h.companyId}::uuid, ${h.branchId}::uuid, ${h.accYear}::bpchar, ${slno}::bigint,
            ${m.chg_id}::uuid, ${m.chg_name}, ${m.chg_role}, ${m.chg_method}, ${m.chg_type}, ${m.chg_cost_alloc ?? 'VALUE'}, ${m.chg_ledger_code}::uuid,
            ${m.chg_on_bill ? m.chg_landing_cost : true}, ${m.chg_cost_alloc}, ${m.chg_before_tax}, ${m.chg_tax_apl}, ${!m.chg_landing_cost},
            ${ch.rate ?? m.chg_default_rate ?? 0}::numeric, ${r.amount.abs()}::numeric, ${p.taxMode === 'REGULAR' && !p.gstBill ? 0 : (m.tax_rate_perc ?? 0)}::numeric,
            ${rows.length === 1 ? out.cgst : ZERO}::numeric, ${rows.length === 1 ? out.sgst : ZERO}::numeric, ${rows.length === 1 ? out.igst : ZERO}::numeric,
            ${r.amount.abs()}::numeric, ${m.chg_on_bill}, ${r.partyId}::uuid, ${actor})`;
      }
    }
    // R13: notified RCM goods from an unregistered supplier — refused in phase 1 (common/purchase-rcm)
    await assertNoUnregisteredRcm(tx, { companyId: h.companyId, supplierId: h.supplierId, docDate: h.docDate }, dto.lines);
    // DOC-08: lines pulled from a sister company sale bill (purchase/sister)
    await recordSisterPull(tx, { companyId: h.companyId, supplierId: h.supplierId, piId, accYear: h.accYear }, dto.lines);
    // S3: the transport band (txn_transport_detail, INWARD) — omitted = kept, null / blank = removed
    if (h.transport !== undefined) await this.writeTransport(tx, dto, p, piId, refno, actor);
    return piId;
  }

  /** S1 — credit days → due date from the supplier's invoice date; R27: an MSME pay-by date (from goods received) that comes first wins. */
  private dueDates(dto: SavePurchaseInvoiceDto, p: Prepared) {
    const h = dto.header;
    const creditDays = h.creditDays ?? p.supplier.sup_credit_days ?? 0;
    const goodsReceivedOn = h.goodsReceivedOn?.slice(0, 10)
      ?? (p.grn.size ? isoDate(new Date(Math.min(...[...p.grn.values()].map((g) => g.grn_doc_date.getTime())))) : h.docDate.slice(0, 10));
    const creditDue = addDays(h.supplierInvDate, creditDays);
    const msmeDays = msmeDueDays(p.supplier.msme_category?.trim() || null, p.supplier.sup_msme_activity?.trim() || null, p.supplier.sup_msme_agreement, p.supplier.sup_msme_agreed_days);
    const msmeDue = msmeDays == null ? null : addDays(goodsReceivedOn, msmeDays);
    return { creditDays, goodsReceivedOn, creditDue, msmeDue, due: msmeDue && msmeDue < creditDue ? msmeDue : creditDue };
  }

  private bandInput(t: PurchaseTransportDto, dto: SavePurchaseInvoiceDto, p: Prepared): TransportBandInput {
    return {
      direction: 'INWARD',
      from: { name: p.supplier.sup_name, gstin: p.billFrom.gstin || null, stcd: p.supplierState, addrId: p.billFrom.addr_id },
      to: { godownId: dto.header.godownId, branchId: dto.header.branchId, stcd: p.posStcd },
      mode: t.mode ?? null, transporterId: t.transporterId ?? null, transporterName: t.transporterName?.trim() || null,
      transporterGstin: t.transporterGstin?.trim() || null, lrNo: t.lrNo?.trim() || null, lrDate: t.lrDate?.slice(0, 10) ?? null,
      distanceKm: t.distanceKm ?? null, remarks: t.remarks?.trim() || null,
    };
  }

  private async writeTransport(tx: Tx, dto: SavePurchaseInvoiceDto, p: Prepared, piId: string, refno: string, actor: string) {
    const h = dto.header;
    const ref = { docType: DOC_TYPE as 'PURCHASE_BILL', docId: piId, accYear: h.accYear, companyId: h.companyId, branchId: h.branchId, docRefno: refno };
    const t = h.transport;
    const carriage = t && (t.mode || t.transporterId || t.transporterName?.trim() || t.transporterGstin?.trim() || t.lrNo?.trim() || t.lrDate || t.distanceKm != null || t.remarks?.trim());
    if (!t || !carriage) { await this.transportBand.remove(tx, ref, actor); return; }
    const input = this.bandInput(t, dto, p);
    if (input.transporterId && !input.transporterName) {
      const [m] = await tx.$queryRaw<{ trn_name: string; trn_gstin: string | null }[]>`SELECT trn_name, trn_gstin FROM public.transporter_master WHERE trn_id = ${input.transporterId}::uuid`;
      input.transporterName = m?.trn_name ?? null;
      input.transporterGstin = input.transporterGstin ?? m?.trn_gstin ?? null;
    }
    await this.transportBand.write(tx, ref, input, actor, { gdrId: null });   // a purchase bill has no register row of ours: never IRN / EWB-locked here
  }

  private stockRules(): StockVoucherTypeRules {
    return {
      voucherType: 'RECEIPT', typeCode: DOC_TYPE, displayName: 'Purchase', requiresToGodown: true, requiresFromGodown: false,
      isInward: true, ledgerTxnTypes: ['PURCHASE'], quantityMode: 'QTY', defaultRateSource: 'MANUAL', allowsCount: false,
      allowsToBranch: false, postShape: 'SIMPLE', auditScreenName: 'Purchase', statusDocType: TxnStatusDocType.PURCHASE_BILL,
    } as StockVoucherTypeRules;
  }

  /**
   * Meat shop step 2 — a DAMAGE voucher (reason DEAD) behind the bill for the birds that arrived dead: out of the
   * DAMAGED bucket they were received into, at what the stock cost. Posted without a ledgerSource, so the stock
   * engine writes its accounts pair (shortage ledger / stock) as for any damage write-off; Cancel takes it back first.
   */
  private async writeOffDeadBirds(tx: Tx, pi: PurInvoice, dead: PurItemAlloc[], lineById: Map<string, PurInvoiceItem>, actor: string, postedOn: Date): Promise<void> {
    const accYear = pi.piAccYear;
    const [reason] = await tx.$queryRaw<{ srm_id: string }[]>`
      SELECT srm_id FROM stock.stock_reason_master
       WHERE srm_code = 'DEAD' AND srm_is_active AND NOT srm_is_deleted AND (srm_company_id IS NULL OR srm_company_id = ${pi.piCompanyId}::uuid)
       ORDER BY srm_company_id NULLS LAST LIMIT 1`;
    if (!reason) purRefuse('The stock reason DEAD (Dead birds) is missing or switched off. Switch it on in Stock Reasons, then post again.', LIVE_COUNT.REASON_MISSING, 'lines');
    const slno = await nextStockVoucherSlno(tx, { companyId: pi.piCompanyId, branchId: pi.piBranchId, accYear, voucherType: 'DAMAGE', deviceId: pi.piDeviceId });
    const totalQty = dead.reduce((s, a) => s.plus(a.piaQty), ZERO);
    const [hdr] = await tx.$queryRaw<{ svh_id: string }[]>`
      INSERT INTO stock.stock_voucher (
        svh_company_id, svh_branch_id, svh_acc_year, svh_device_id, svh_session_id,
        svh_voucher_type, svh_slno, svh_refno, svh_usr_refno, svh_doc_date, svh_doc_datetime,
        svh_from_godown_id, svh_reason_id,
        svh_link_src_module, svh_link_src_doc_type, svh_link_src_doc_id, svh_link_src_acc_year,
        svh_line_count, svh_total_qty, svh_status, svh_rate_source, svh_remarks, svh_created_on, svh_created_by)
      VALUES (${pi.piCompanyId}::uuid, ${pi.piBranchId}::uuid, ${accYear}::bpchar, ${pi.piDeviceId}::uuid, ${pi.piSessionId}::uuid,
        'DAMAGE', ${slno}::bigint, ${`${DOC_TYPE}/${pi.piRefno}/r${pi.piRevisionNo}/DEAD`}, ${pi.piSupplierInvNo}, ${isoDate(pi.piDocDate)}::date, ${postedOn},
        ${pi.piGodownId}::uuid, ${reason.srm_id}::uuid,
        ${SRC_MODULE}, ${DOC_TYPE}, ${pi.piId}::uuid, ${accYear}::bpchar,
        ${dead.length}::int, ${totalQty}::numeric, 'DRAFT', 'AVG_COST', ${`Dead birds on purchase ${pi.piRefno}`}, ${postedOn}, ${actor})
      RETURNING svh_id`;
    const values = dead.map((a, k) => {
      const l = lineById.get(a.piaLineId)!;
      return Prisma.sql`(
        ${hdr.svh_id}::uuid, ${pi.piCompanyId}::uuid, ${pi.piBranchId}::uuid, ${accYear}::bpchar, ${k + 1}::int, 1,
        ${l.piiItemId}::uuid, ${l.piiUomId}::uuid, ${l.piiBaseUomId}::uuid, ${l.piiToBaseFactor}::numeric,
        ${a.piaGodownId}::uuid, ${a.piaLotId}::uuid, 'DAMAGED', ${a.piaBatchNo}, ${a.piaMfgDate}::date, ${a.piaExpiryDate}::date,
        ${a.piaMrp}::numeric, ${a.piaSalePrice}::numeric, ${a.piaSerialNo}, ${pi.piSupplierId}::uuid,
        ${a.piaQty}::numeric, ${a.piaQty.times(l.piiToBaseFactor)}::numeric, ${l.piiLandedCostWot}::numeric, ${l.piiLandedCostWot}::numeric,
        ${reason.srm_id}::uuid, -1, ${`${l.piiDamagedCount} dead on purchase ${pi.piRefno}`}, ${postedOn}, ${actor})`;
    });
    await tx.$executeRaw`
      INSERT INTO stock.stock_voucher_item (
        svi_voucher_id, svi_company_id, svi_branch_id, svi_acc_year, svi_line_no, svi_split_no,
        svi_item_id, svi_uom_id, svi_base_uom_id, svi_to_base_factor,
        svi_godown_id, svi_lot_id, svi_bucket, svi_batch_no, svi_mfg_date, svi_expiry_date,
        svi_mrp, svi_sale_price, svi_serial_no, svi_supplier_id,
        svi_qty, svi_base_qty, svi_cost_rate, svi_cost_rate_wot,
        svi_reason_id, svi_direction, svi_remarks, svi_created_on, svi_created_by) VALUES ${Prisma.join(values)}`;
    await this.stockPosting.post(tx,
      new StockVoucherSource({ svhId: hdr.svh_id, accYear, companyId: pi.piCompanyId, branchId: pi.piBranchId, rules: STOCK_ADJUSTMENT_RULES.DAMAGE }),
      { actor, postedOn });
  }

  /** Posts the draft; returns what the screen should be told (prices kept / not written). */
  private async postInTx(tx: Tx, piId: string, accYear: string, actor: string,
                         opts: { override: boolean; reason: string | null } = { override: false, reason: null }): Promise<PostNote[]> {
    const notes: PostNote[] = [];
    const pi = await tx.purInvoice.findFirst({ where: { piId, piAccYear: accYear, piIsDeleted: false } });
    if (!pi) purNotFound(`Purchase invoice ${piId} not found`);
    if (pi.piStatus !== 'DRAFT') purConflict(`${pi.piRefno} is ${pi.piStatus} — only a draft can be posted.`, PUR.NOT_DRAFT, 'piId');
    // Pending GRNs S-D (N4): never posted for the placeholder supplier (a draft saved before the setting named it)
    await assertNotUnknownSupplier(tx, [{ id: pi.piSupplierId, field: 'header.supplierId' }]);
    const diff = pi.piInvoiceAmountPrinted.minus(pi.piNetPayable);
    const policy = (pi.piPolicy ?? {}) as { invAmountCheck?: string };
    if (!diff.isZero() && policy.invAmountCheck !== 'WARN') {
      purRefuse(`Invoice amount ${pi.piInvoiceAmountPrinted.toFixed(2)} does not match the net payable ${pi.piNetPayable.toFixed(2)} (difference ${diff.toFixed(2)}).`, PUR.INVOICE_AMOUNT_MISMATCH, 'header.invoiceAmountPrinted');
    }
    // B13: a bill of 0.00 in plain words, before anything is written (it was a 500 at the voucher)
    const noValue = billNoValueIssue(pi.piNetPayable, pi.piOffbillCharges);
    if (noValue) purRefuse(noValue.message, noValue.code, noValue.field);
    const lines = await tx.purInvoiceItem.findMany({ where: { piiPiId: piId, piiAccYear: accYear, piiIsDeleted: false }, orderBy: { piiLineNo: 'asc' } });
    const allocs = await tx.purItemAlloc.findMany({ where: { piaDocType: DOC_TYPE, piaDocId: piId, piaAccYear: accYear, piaIsDeleted: false }, orderBy: { piaRowNo: 'asc' } });
    // Pending GRNs PH-04 / PH-05 (review N4): the bill's GRN headers held FIRST — before any stock or price row is locked —
    // so two bills on one GRN queue up here instead of crossing locks later; read again under the lock in 1b
    const grnLines = lines.filter((l) => l.piiSrcDocType === 'GRN' && l.piiSrcItemId);
    if (grnLines.length) await lockGrnsOfLines(tx, grnLines.map((l) => l.piiSrcItemId!));
    const postedOn = new Date();
    const docDate = isoDate(pi.piDocDate);
    // ENT-15 under the post too (a draft saved before the setting changed); GRN lines carry no allocation rows here
    {
      const st = await loadPurchaseSettings(tx, pi.piCompanyId, pi.piBranchId);
      const lineOf = new Map(lines.map((l) => [l.piiId, l]));
      const shelf = await shelfLifeIssues(tx, st.shelfLifeMode, st.minShelfLifePct, docDate,
        allocs.filter((a) => lineOf.has(a.piaLineId)).map((a) => { const l = lineOf.get(a.piaLineId)!; return { lineNo: l.piiLineNo, index: l.piiLineNo - 1, itemId: l.piiItemId, bucket: a.piaBucket, mfgDate: a.piaMfgDate, expiryDate: a.piaExpiryDate }; }));
      if (shelf.length && st.shelfLifeMode === 'REFUSE') purRefuseMany(shelf[0].message, shelf);
      for (const x of shelf) notes.push({ code: x.code, field: x.field, message: x.message });
    }
    // S4 under the post, from what was saved: serial count / duplicates refuse; the rate checks decide the hold (4b2)
    const settingsNow = await loadPurchaseSettings(tx, pi.piCompanyId, pi.piBranchId);
    const judged = await checkLines(tx, { companyId: pi.piCompanyId, branchId: pi.piBranchId, docDate, piId, tolerancePct: settingsNow.rateTolerancePct },
                                    this.factsFromStored(lines, allocs, await this.itemNames(tx, lines.map((l) => l.piiItemId))));
    const refused = [...(await this.storedCountRefusals(tx, pi, lines)), ...judged.issues.filter((x) => x.level === 'REFUSE')];
    if (refused.length) purRefuseMany(refused[0].message, refused.map((x) => ({ field: x.field, code: x.code, message: x.message })));
    {
      const [rc] = await tx.$queryRaw<{ rc: boolean | null }[]>`SELECT led_is_reverse_charge AS rc FROM accounts.acc_ledger_master WHERE led_id = ${pi.piSupplierId}::uuid`;
      // PIP-G6 — a bill without GST carries no reverse charge (pi_is_reverse_charge is saved false with it)
      if (pi.piIsGstBill && (pi.piIsReverseCharge || rc?.rc)) purRefuse('This supplier is a reverse-charge party — phase 1 posts no reverse-charge GST. Enter it through Expense Voucher (RCM).', 'PUR_RCM_NOT_SUPPORTED', 'header.supplierId');
    }

    // ── 1 · stock: the shadow RECEIPT ───────────────────────────────────
    const stockAllocs = allocs.filter((a) => a.piaQty.plus(a.piaFreeQty).greaterThan(0));
    if (stockAllocs.length) {
      const rules = this.stockRules();
      const slno = await nextStockVoucherSlno(tx, { companyId: pi.piCompanyId, branchId: pi.piBranchId, accYear, voucherType: 'RECEIPT', deviceId: pi.piDeviceId });
      const totalQty = stockAllocs.reduce((s, a) => s.plus(a.piaQty).plus(a.piaFreeQty), ZERO);
      const [hdr] = await tx.$queryRaw<{ svh_id: string }[]>`
        INSERT INTO stock.stock_voucher (
          svh_company_id, svh_branch_id, svh_acc_year, svh_device_id, svh_session_id,
          svh_voucher_type, svh_slno, svh_refno, svh_usr_refno, svh_doc_date, svh_doc_datetime,
          svh_to_godown_id, svh_supplier_id, svh_party_ref,
          svh_link_src_module, svh_link_src_doc_type, svh_link_src_doc_id, svh_link_src_acc_year,
          svh_line_count, svh_total_qty, svh_status, svh_rate_source, svh_remarks, svh_created_on, svh_created_by)
        VALUES (${pi.piCompanyId}::uuid, ${pi.piBranchId}::uuid, ${accYear}::bpchar, ${pi.piDeviceId}::uuid, ${pi.piSessionId}::uuid,
          'RECEIPT', ${slno}::bigint, ${`${DOC_TYPE}/${pi.piRefno}/r${pi.piRevisionNo}`}, ${pi.piSupplierInvNo}, ${docDate}::date, ${postedOn},
          ${pi.piGodownId}::uuid, ${pi.piSupplierId}::uuid, ${pi.piSupplierId},
          ${SRC_MODULE}, ${DOC_TYPE}, ${piId}::uuid, ${accYear}::bpchar,
          ${stockAllocs.length}::int, ${totalQty}::numeric, 'DRAFT', 'MANUAL', ${`Purchase ${pi.piRefno} · ${pi.piSupplierInvNo}`}, ${postedOn}, ${actor})
        RETURNING svh_id`;
      const lineById = new Map(lines.map((l) => [l.piiId, l]));
      // textile: a blank batch on a batch-tracked item takes the server's number; its size / colour / model are kept against it
      const textileRows = stockAllocs.map((a) => ({ itemId: lineById.get(a.piaLineId)!.piiItemId, batchNo: a.piaBatchNo, sizeId: a.piaSizeId, colourId: a.piaColourId, model: a.piaModel }));
      const textile = await numberTextileBatches(tx, { companyId: pi.piCompanyId, branchId: pi.piBranchId, accYear, docDate }, textileRows);
      stockAllocs.forEach((a, k) => { a.piaBatchNo = textile.batchNos[k]; textileRows[k].batchNo = textile.batchNos[k]; });
      const values = stockAllocs.map((a, k) => {
        const l = lineById.get(a.piaLineId)!;
        const f = l.piiToBaseFactor;
        return Prisma.sql`(
          ${hdr.svh_id}::uuid, ${pi.piCompanyId}::uuid, ${pi.piBranchId}::uuid, ${accYear}::bpchar, ${k + 1}::int, 1,
          ${l.piiItemId}::uuid, ${l.piiUomId}::uuid, ${l.piiBaseUomId}::uuid, ${f}::numeric,
          ${a.piaGodownId}::uuid, ${a.piaBucket}, ${a.piaBatchNo}, ${a.piaMfgDate}::date, ${a.piaExpiryDate}::date,
          ${a.piaMrp}::numeric, ${a.piaSalePrice}::numeric, ${a.piaSerialNo}, ${pi.piSupplierId}::uuid,
          ${a.piaQty}::numeric, ${a.piaQty.times(f)}::numeric, ${a.piaFreeQty}::numeric, ${a.piaFreeQty.times(f)}::numeric,
          ${l.piiLandedCostWot}::numeric, ${l.piiLandedCostWot}::numeric, ${l.piiLandedCostWot}::numeric, 0::numeric,
          ${postedOn}, ${actor})`;
      });
      await tx.$executeRaw`
        INSERT INTO stock.stock_voucher_item (
          svi_voucher_id, svi_company_id, svi_branch_id, svi_acc_year, svi_line_no, svi_split_no,
          svi_item_id, svi_uom_id, svi_base_uom_id, svi_to_base_factor,
          svi_godown_id, svi_bucket, svi_batch_no, svi_mfg_date, svi_expiry_date,
          svi_mrp, svi_sale_price, svi_serial_no, svi_supplier_id,
          svi_qty, svi_base_qty, svi_free_qty, svi_free_base_qty,
          svi_cost_rate, svi_cost_rate_wot, svi_landed_rate, svi_tax_perc,
          svi_created_on, svi_created_by) VALUES ${Prisma.join(values)}`;
      await writeTextileDetails(tx, { companyId: pi.piCompanyId, accYear, svhId: hdr.svh_id, actor }, textileRows, textile.numbered);
      await this.stockPosting.post(
        tx,
        new StockVoucherSource({ svhId: hdr.svh_id, accYear, companyId: pi.piCompanyId, branchId: pi.piBranchId, rules }),
        { actor, postedOn, ledgerSource: { srcModule: SRC_MODULE, srcDocType: DOC_TYPE, srcRefno: pi.piRefno, partyId: pi.piSupplierId } },
      );
      const [moved] = await tx.$queryRaw<{ qty: Prisma.Decimal | null }[]>`
        SELECT SUM(sml_qty + sml_free_qty) AS qty FROM stock.stock_ledger
         WHERE sml_src_doc_id = ${hdr.svh_id}::uuid AND sml_acc_year = ${accYear}::bpchar AND sml_is_reversal = false AND sml_is_deleted = false`;
      if (!D(moved?.qty).toDecimalPlaces(4).equals(totalQty.toDecimalPlaces(4))) {
        throw new Error(`${PUR.STOCK_QTY_MISMATCH}: ${pi.piRefno} moved ${D(moved?.qty).toString()} against ${totalQty.toString()}`);
      }
      const lots = await tx.$queryRaw<{ svi_line_no: number; svi_lot_id: string | null; svi_id: string }[]>`
        SELECT svi_line_no, svi_lot_id, svi_id FROM stock.stock_voucher_item WHERE svi_voucher_id = ${hdr.svh_id}::uuid AND svi_acc_year = ${accYear}::bpchar`;
      for (const r of lots) {
        const a = stockAllocs[r.svi_line_no - 1];
        if (a) await tx.purItemAlloc.update({ where: { piaId_piaAccYear: { piaId: a.piaId, piaAccYear: accYear } }, data: { piaLotId: r.svi_lot_id, piaSviId: r.svi_id, piaSviAccYear: accYear, piaBatchNo: a.piaBatchNo } });
        if (a) a.piaLotId = r.svi_lot_id;
      }
      // the birds that came dead go out again at once, in this transaction
      const dead = stockAllocs.filter((a) => a.piaBucket === 'DAMAGED' && a.piaQty.greaterThan(0) && (lineById.get(a.piaLineId)!.piiDamagedCount ?? 0) > 0);
      if (dead.length) await this.writeOffDeadBirds(tx, pi, dead, lineById, actor, postedOn);
    }

    // ── 1b · lines billed off a GRN: re-check under the post, revalue what is still on hand (R2 / P13) ──
    let grniDr = ZERO, variance = ZERO;
    const grnOf = new Map<string, GrnFacts>();
    // Pending GRNs PH-04 / PH-05: the company's placeholder supplier (the GRNs are held since the start of the post)
    const placeholder = grnLines.length ? await unknownSupplier(tx, pi.piCompanyId, pi.piBranchId) : null;
    if (grnLines.length) {
      for (const g of await this.grnFacts(tx, grnLines.map((l) => l.piiSrcItemId!), piId)) grnOf.set(g.gri_id, g);
      const revLines: CostRevaluationLine[] = [];
      for (const l of grnLines) {
        const g = grnOf.get(l.piiSrcItemId!);
        if (!g || g.grn_status !== 'POSTED') purConflict(`Line ${l.piiLineNo}: its GRN is no longer posted.`, PUR.NOT_POSTED, 'lines');
        if (g.billed_in) purConflict(`Line ${l.piiLineNo}: ${g.grn_refno} line ${g.gri_line_no} is already billed in ${g.billed_in}.`, PUR.GRN_LINE_BILLED, 'lines');
        // PH-04 under the post: a placeholder GRN another bill re-pointed since this draft was saved is that supplier's now
        if (!grnTakeable(g.grn_supplier_id, pi.piSupplierId, placeholder?.id)) {
          purConflict(`Line ${l.piiLineNo}: ${g.grn_refno} is another supplier's GRN now (another bill took it) — take it off this bill.`, PUR.GRN_MISMATCH, 'lines');
        }
        // R18 + WS6: what the draft was saved with (rejected qty; received + damaged incl. a shortage received meanwhile)
        // must still be what the GRN's returns / shortage receipts / closes say
        const k = grnKept(g);
        const kept = k.kept;
        const rejected = Prisma.Decimal.min(g.returned_qty, Prisma.Decimal.max(0, l.piiBilledQty.minus(kept)));
        if (!rejected.equals(l.piiRejectedAtGrnQty) || !l.piiReceivedQty.plus(l.piiDamagedQty).equals(kept.plus(rejected))
            || (k.history && l.piiShortQty.greaterThan(k.openShort))) {
          purConflict(`Line ${l.piiLineNo}: the returns / shortage receipts against ${g.grn_refno} changed since this draft was saved — save it again.`, PUR.GRN_NOT_BUILT, 'lines');
        }
        const f = g.gri_to_base_factor;
        const keptBase = kept.plus(Prisma.Decimal.max(0, g.gri_free_qty.minus(g.returned_free))).times(f);
        // GRNI holds the GRN line's value (less what went back) and what a challan short received before the bill added
        const grniOpen = g.gri_value.minus(g.returned_value).plus(g.short_rcv_value);
        const landedKept = l.piiLandedCostWot.times(keptBase).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        grniDr = grniDr.plus(grniOpen);
        variance = variance.plus(landedKept.minus(grniOpen));
        if (rejected.greaterThan(0)) {
          // billed but rejected: off GRNI at the bill's value (its debit note puts the same back), the landed rest → variance
          const dn = this.rejectedMoney(l);
          grniDr = grniDr.plus(dn.taxable);
          variance = variance.plus(l.piiLandedCostWot.times(rejected.times(f)).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP).minus(dn.taxable));
        }
        revLines.push({ lineId: l.piiId, itemId: l.piiItemId, inBaseQty: keptBase, delta: landedKept.minus(grniOpen), lots: [] });
      }
      const gAllocs = await tx.purItemAlloc.findMany({ where: { piaDocType: 'GRN', piaLineId: { in: grnLines.map((l) => l.piiSrcItemId!) }, piaIsDeleted: false } });
      // what each lot gave back on posted GRN returns (base qty), so a lot's share is what it kept
      const back = await tx.$queryRaw<{ gri_id: string; lot_id: string; qty: Prisma.Decimal }[]>`
        SELECT ri.pri_src_item_id AS gri_id, a.pia_lot_id AS lot_id, SUM((a.pia_qty + a.pia_free_qty) * ri.pri_to_base_factor) AS qty
          FROM purchase.pur_return_item ri
          JOIN purchase.pur_return pr ON pr.pr_id = ri.pri_pr_id AND pr.pr_acc_year = ri.pri_acc_year
          JOIN purchase.pur_item_alloc a ON a.pia_doc_type = 'PURCHASE_RETURN' AND a.pia_line_id = ri.pri_id AND a.pia_acc_year = ri.pri_acc_year AND NOT a.pia_is_deleted
         WHERE ri.pri_src_doc_type = 'GRN' AND ri.pri_src_item_id = ANY(${grnLines.map((l) => l.piiSrcItemId!)}::uuid[])
           AND NOT ri.pri_is_deleted AND pr.pr_status = 'POSTED' AND NOT pr.pr_is_deleted
         GROUP BY 1, 2`;
      // WS6: the lots a challan short brought in before the bill (posted Shortage Receipts on the GRN line's row)
      const srLots = await tx.$queryRaw<{ gri_id: string; lot_id: string; qty: Prisma.Decimal }[]>`
        SELECT s.psh_src_item_id AS gri_id, a.pia_lot_id AS lot_id, SUM(a.pia_qty * i.psri_to_base_factor) AS qty
          FROM purchase.pur_shortage s
          JOIN purchase.pur_shortage_receipt_item i ON i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted
          JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year AND r.psr_status = 'POSTED' AND NOT r.psr_is_deleted
          JOIN purchase.pur_item_alloc a ON a.pia_doc_type = 'SHORTAGE_RECEIPT' AND a.pia_line_id = i.psri_id AND a.pia_acc_year = i.psri_acc_year AND NOT a.pia_is_deleted
         WHERE s.psh_src_doc_type = 'GRN' AND s.psh_src_item_id = ANY(${grnLines.map((l) => l.piiSrcItemId!)}::uuid[])
           AND s.psh_reason = 'SHORT_CHALLAN' AND NOT s.psh_is_deleted AND a.pia_lot_id IS NOT NULL
         GROUP BY 1, 2`;
      for (const r of revLines) {
        const l = grnLines.find((x) => x.piiId === r.lineId)!;
        const g = grnOf.get(l.piiSrcItemId!)!;
        const lotIn = new Map<string, Prisma.Decimal>();
        for (const a of gAllocs.filter((x) => x.piaLineId === g.gri_id && x.piaLotId)) {
          lotIn.set(a.piaLotId!, (lotIn.get(a.piaLotId!) ?? ZERO).plus(a.piaQty.plus(a.piaFreeQty).times(g.gri_to_base_factor)));
        }
        for (const b of back.filter((x) => x.gri_id === g.gri_id)) lotIn.set(b.lot_id, (lotIn.get(b.lot_id) ?? ZERO).minus(D(b.qty)));
        for (const s2 of srLots.filter((x) => x.gri_id === g.gri_id)) lotIn.set(s2.lot_id, (lotIn.get(s2.lot_id) ?? ZERO).plus(D(s2.qty)));
        r.lots = [...lotIn].filter(([, q]) => q.greaterThan(0)).map(([lotId, baseQty]) => ({ lotId, baseQty }));
      }
      const intoStock = await revalueOnHand(tx,
        { companyId: pi.piCompanyId, branchId: pi.piBranchId, accYear, srcModule: SRC_MODULE, srcDocType: DOC_TYPE, srcDocId: piId, srcAccYear: accYear,
          srcRefno: pi.piRefno, docDate, narration: `Purchase ${pi.piRefno} — bill rate over GRN rate` },
        revLines, actor, postedOn);
      for (const v of intoStock.values()) variance = variance.minus(v);
      // PH-05: the placeholder GRNs become this supplier's (GRN, voucher party, short rows, band, stock party columns) + SUPPLIER_SET
      const repoint = repointGrnsOf(grnOf.values(), placeholder?.id, pi.piSupplierId);
      if (repoint.length && placeholder) {
        const [sup] = await tx.$queryRaw<{ sup_name: string }[]>`SELECT sup_name FROM purchase.suppliers WHERE sup_id = ${pi.piSupplierId}::uuid`;
        await repointPlaceholderGrns(tx, { grns: repoint, companyId: pi.piCompanyId, deviceId: pi.piDeviceId, placeholder,
          supplier: { id: pi.piSupplierId, name: sup?.sup_name ?? pi.piSupplierId }, billRefno: pi.piRefno, actor });
      }
    }

    // ── 2 · books ───────────────────────────────────────────────────────
    const [vt] = await tx.$queryRaw<{ id: number }[]>`SELECT vchr_type_id AS id FROM accounts.acc_voucher_types WHERE vchr_type_code = 'PUR' AND vchr_is_active LIMIT 1`;
    if (!vt) purRefuse('Voucher type PUR is missing (migration 20261028100000).', PUR.VOUCHER_TYPE_MISSING);
    const nature = pi.piIgstAmt.greaterThan(0) ? 'INTER' : 'INTRA';
    const legs: VoucherLeg[] = [];
    const add = (leg: VoucherLeg) => { if (Math.abs(leg.amount) >= 0.005) legs.push(leg); };
    // eligible input tax, per rate and head; pending → INPUT_TAX_PENDING
    for (const l of lines) {
      const tax = l.piiCgstAmt.plus(l.piiSgstAmt).plus(l.piiIgstAmt).plus(l.piiCessAmt);
      if (tax.isZero()) continue;
      const eligShare = l.piiItcEligibleAmt.dividedBy(tax);
      const heads: [string, Prisma.Decimal][] = [['INPUT_CGST', l.piiCgstAmt], ['INPUT_SGST', l.piiSgstAmt], ['INPUT_IGST', l.piiIgstAmt], ['INPUT_CESS', l.piiCessAmt]];
      let given = ZERO;
      heads.forEach(([role, amt], k) => {
        if (amt.isZero()) return;
        const isLast = heads.slice(k + 1).every(([, a]) => a.isZero());
        const part = isLast ? l.piiItcEligibleAmt.minus(given) : amt.times(eligShare).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
        given = given.plus(part);
        add({ role, drCr: 'DR', amount: num(part), taxId: l.piiTaxId, supplyNature: nature as never, roleTag: role, field: `lines.${l.piiLineNo}` });
      });
      add({ role: 'INPUT_TAX_PENDING', drCr: 'DR', amount: num(l.piiItcPendingAmt), roleTag: 'INPUT_TAX_PENDING' });
    }
    add({ role: 'SHORTAGE_RECEIVABLE', drCr: 'DR', amount: num(pi.piShortValue), roleTag: 'SHORTAGE_RECEIVABLE' });
    // charges: non-landing on-bill charges to their own ledger; on-bill charge GST to input; off-bill to each payee (Cr)
    const chargeRows = await tx.$queryRaw<{ cd_on_bill: boolean; cd_landing_cost: boolean; cd_before_tax: boolean; cd_type: string; cd_amount: Prisma.Decimal; cd_ledger_code: string; cd_party_id: string | null; cd_cgst_amt: Prisma.Decimal; cd_sgst_amt: Prisma.Decimal; cd_igst_amt: Prisma.Decimal; cd_chg_name: string }[]>`
      SELECT cd_on_bill, cd_landing_cost, cd_before_tax, cd_type, cd_amount, cd_ledger_code, cd_party_id, cd_cgst_amt, cd_sgst_amt, cd_igst_amt, cd_chg_name
        FROM public.txn_charge_detail WHERE cd_doc_type = ${DOC_TYPE} AND cd_doc_id = ${piId}::uuid AND cd_acc_year = ${accYear}::bpchar AND cd_is_deleted = false`;
    for (const r of chargeRows) {
      const sign = r.cd_type === 'DEDUCT' ? -1 : 1;
      if (r.cd_on_bill) {
        if (!r.cd_landing_cost) {
          const amt = sign * num(r.cd_amount);
          add({ ledgerId: r.cd_ledger_code, drCr: amt >= 0 ? 'DR' : 'CR', amount: Math.abs(amt), remarks: r.cd_chg_name });
        }
        for (const [role, v] of [['INPUT_CGST', r.cd_cgst_amt], ['INPUT_SGST', r.cd_sgst_amt], ['INPUT_IGST', r.cd_igst_amt]] as const) {
          const amt = sign * num(v);
          add({ role, drCr: amt >= 0 ? 'DR' : 'CR', amount: Math.abs(amt), supplyNature: nature as never, roleTag: role, remarks: r.cd_chg_name });
        }
      } else {
        add({ ledgerId: r.cd_party_id ?? r.cd_ledger_code, drCr: 'CR', amount: num(r.cd_amount), remarks: `${r.cd_chg_name} · ${pi.piRefno}`, docRefno: pi.piRefno });
      }
    }
    add({ role: 'TCS_RECEIVABLE', drCr: 'DR', amount: num(pi.piTcsAmt), roleTag: 'TCS_RECEIVABLE' });
    if (!pi.piRoundOff.isZero()) add({ role: 'ROUND_OFF', drCr: pi.piRoundOff.greaterThan(0) ? 'DR' : 'CR', amount: Math.abs(num(pi.piRoundOff)), roleTag: 'ROUND_OFF' });
    add({ ledgerId: pi.piSupplierId, drCr: 'CR', amount: num(pi.piNetPayable), remarks: `Bill ${pi.piSupplierInvNo}`, docRefno: pi.piRefno });
    // GRN lines: the GRN's provisional value off GRNI; the part of the difference that left stock → variance
    add({ role: 'GRNI', drCr: 'DR', amount: num(grniDr), roleTag: 'GRNI', remarks: `GRN billed · ${pi.piRefno}` });
    if (!variance.isZero()) {
      add({ role: 'PURCHASE_PRICE_VARIANCE', drCr: variance.greaterThan(0) ? 'DR' : 'CR', amount: Math.abs(num(variance)), roleTag: 'PURCHASE_PRICE_VARIANCE', remarks: `Bill vs GRN rate, stock already out · ${pi.piRefno}` });
    }
    // INVENTORY = what balances the voucher: by the calculation it IS Σ landed value of the direct lines
    // (taxable + landing charges + off-bill + ineligible GST − short value) plus the revaluation of the GRN
    // lines' stock; taking it as the balance keeps the voucher exact to the paisa however the figures rounded.
    // A bill cheaper than its GRN can make it a credit.
    const cents = (x: number) => Math.round(x * 100);
    const crTotal = legs.filter((g) => g.drCr === 'CR').reduce((s2, g) => s2 + cents(g.amount), 0);
    const drTotal = legs.filter((g) => g.drCr === 'DR').reduce((s2, g) => s2 + cents(g.amount), 0);
    const inventory = (crTotal - drTotal) / 100;
    if (inventory < 0 && !grnLines.length) throw new Error(`Purchase ${pi.piRefno}: stock value came out negative (${inventory})`);
    add({ role: 'INVENTORY', drCr: inventory >= 0 ? 'DR' : 'CR', amount: Math.abs(inventory), remarks: `Purchase ${pi.piRefno}`, roleTag: 'INVENTORY' });

    const posted = await this.vouchers.postLegs(tx, {
      header: {
        companyId: pi.piCompanyId, branchId: pi.piBranchId, accYear, voucherTypeId: vt.id, voucherDate: docDate,
        srcModule: SRC_MODULE, srcDocType: DOC_TYPE, srcDocId: piId, docLabel: 'Purchase', docRefno: pi.piRefno, docDate,
        usrRefno: pi.piSupplierInvNo, docAmount: num(pi.piNetPayable), roundOff: num(pi.piRoundOff), partyId: pi.piSupplierId,
        userId: actor, sessionId: pi.piSessionId, deviceId: pi.piDeviceId, remarks: pi.piRemarks ?? `Purchase ${pi.piSupplierInvNo}`,
        // No presetNo: pi_slno runs per DEVICE (PUR/2026-2027/D8/00001), but ux_avh_voucher_no is per branch + type,
        // so a second device's bill No 1 hit the first device's voucher No 1 (23505 → 500). avh_voucher_no takes the
        // company serial instead, as stock vouchers do; avh_voucher_refno is still the bill's own number.
        createdBy: actor, presetRefno: pi.piRefno,
      },
      legs,
    });

    // ── 3 · bill-wise rows: the supplier and each off-bill payee ────────
    const billRow = async (partyId: string, amount: Prisma.Decimal, narration: string, dueDate: Date | null, refSuffix: string | null) => {
      if (!amount.greaterThan(0)) return;
      await tx.accBillBalance.create({
        data: {
          ablCompanyId: pi.piCompanyId, ablBranchId: pi.piBranchId, ablAccYear: accYear, ablPartyId: partyId, ablBillType: 'PURCHASE',
          ablSrcModule: SRC_MODULE, ablSrcDocType: DOC_TYPE, ablSrcDocId: piId, ablSrcAccYear: accYear,
          ablVoucherId: posted.voucherId, ablVoucherTypeId: vt.id, ablVoucherNo: pi.piSlno, ablVoucherDate: new Date(`${docDate}T00:00:00Z`),
          ablVoucherRefno: pi.piRefno, ablDocRefno: refSuffix ? `${pi.piRefno}/${refSuffix}` : pi.piRefno,
          ablDocDate: pi.piSupplierInvDate, ablDueDate: dueDate, ablCreditDays: dueDate ? (pi.piCreditDays ?? 0) : 0,
          ablDrCr: 'CR', ablBillAmount: amount, ablNarration: narration, ablCreatedBy: actor,
        },
      });
    };
    await billRow(pi.piSupplierId, pi.piNetPayable, `Purchase bill ${pi.piSupplierInvNo} (${pi.piRefno})`, pi.piDueDate, null);
    let k = 0;
    for (const r of chargeRows.filter((x) => !x.cd_on_bill)) {
      k++;
      await billRow(r.cd_party_id ?? r.cd_ledger_code, r.cd_amount, `${r.cd_chg_name} — ${pi.piRefno}`, null, `C${k}`);
    }

    // ── 4 · shortage rows ───────────────────────────────────────────────
    for (const l of lines) {
      const value = l.piiBilledQty.isZero() ? ZERO : l.piiTaxableAmt.times(l.piiShortQty).dividedBy(l.piiBilledQty).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      const g = l.piiSrcItemId ? grnOf.get(l.piiSrcItemId) : undefined;
      if (g) {
        // R3: the GRN's challan-short row is this line's shortage — adopt it; no short on the bill closes it
        const [row] = await tx.$queryRaw<{ psh_id: string; psh_acc_year: string }[]>`
          SELECT psh_id, psh_acc_year FROM purchase.pur_shortage
           WHERE psh_src_doc_type = 'GRN' AND psh_src_item_id = ${g.gri_id}::uuid AND psh_src_doc_year = ${g.gri_acc_year}::bpchar
             AND psh_bill_item_id IS NULL AND NOT psh_is_deleted LIMIT 1`;
        if (row && g.short_id === row.psh_id && grnKept(g).history) {
          // WS6: received / closed before the bill — the row is settled at what it saw; a short still billed opens its own row below
          await tx.purShortage.update({
            where: { pshId_pshAccYear: { pshId: row.psh_id, pshAccYear: row.psh_acc_year } },
            data: { pshQtyBase: g.short_rcv_base.plus(g.short_closed_base), pshModifiedBy: actor, pshModifiedOn: postedOn },
          });
        } else if (row) {
          const short = l.piiShortQty.greaterThan(0);
          await tx.purShortage.update({
            where: { pshId_pshAccYear: { pshId: row.psh_id, pshAccYear: row.psh_acc_year } },
            data: {
              pshBillDocId: piId, pshBillDocYear: accYear, pshBillItemId: l.piiId,
              ...(short
                ? { pshReason: 'SHORT_BILL', pshQtyBase: l.piiShortQty.times(l.piiToBaseFactor), pshValue: value, pshGstPending: l.piiItcPendingAmt, pshOriginCostRate: l.piiLandedCostWot }
                : { pshIsDeleted: true }),
              pshModifiedBy: actor, pshModifiedOn: postedOn,
            },
          });
          continue;
        }
      }
      if (!l.piiShortQty.greaterThan(0)) continue;
      await tx.purShortage.create({
        data: {
          pshCompanyId: pi.piCompanyId, pshBranchId: pi.piBranchId, pshAccYear: accYear, pshSupplierId: pi.piSupplierId, pshItemId: l.piiItemId,
          pshSrcDocType: DOC_TYPE, pshSrcDocId: piId, pshSrcDocYear: accYear, pshSrcItemId: l.piiId, pshSrcDocRefno: pi.piRefno,
          pshReason: 'SHORT_BILL', pshQtyBase: l.piiShortQty.times(l.piiToBaseFactor), pshValue: value, pshGstPending: l.piiItcPendingAmt,
          pshOriginCostRate: l.piiLandedCostWot, pshCreatedBy: actor,
        },
      });
    }

    // ── 4b2 · R19: a bill rate over the PO rate beyond purchase.rate_tolerance_pct puts the bill on payment hold
    //    (the PO reaches the bill through its GRN line or a direct PO line; taxable per base unit on both sides, R28).
    //    S5: overrideWarnings (the controller checked Override on menu 24) posts it free of the hold — logged.
    {
      const over = judged.issues.filter((x) => x.code === 'PUR_RATE_ABOVE_PO');
      if (over.length) {
        const what = over.map((x) => { const c = judged.checks.get(x.lineNo!)?.rate; return `line ${x.lineNo} ${D(c?.diffPct ?? 0).toFixed(1)}% over ${c?.refno}`; }).join('; ');   // one decimal: the hold reason's old wording
        const tol = D(settingsNow.rateTolerancePct).toString();
        if (opts.override) {
          const remarks = `Overrode PUR_RATE_ABOVE_PO (tolerance ${tol}%): ${what}${opts.reason?.trim() ? ` — ${opts.reason.trim()}` : ''}`.slice(0, 500);
          await appendTxnStatusLog(tx, {
            companyId: pi.piCompanyId, branchId: pi.piBranchId, accYear, srcModule: TxnStatusSrcModule.PURCHASE, srcDocType: TxnStatusDocType.PURCHASE_BILL,
            srcDocId: piId, srcDocRefno: pi.piRefno, event: TxnStatusEvent.WARN_OVERRIDE, fromStatus: 'DRAFT', toStatus: 'POSTED', changedBy: actor, remarks, deviceId: pi.piDeviceId,
          });
          notes.push({ code: 'PUR_WARN_OVERRIDDEN', field: 'header.overrideWarnings', message: `Posted without the payment hold (override logged) — ${what}` });
        } else {
          const reason = `Rate over PO beyond ${tol}%: ${what}`.slice(0, 250);
          await tx.purInvoice.update({ where: { piId_piAccYear: { piId, piAccYear: accYear } }, data: { piPaymentHold: true, piHoldReason: reason } });
          await appendTxnStatusLog(tx, {
            companyId: pi.piCompanyId, branchId: pi.piBranchId, accYear, srcModule: TxnStatusSrcModule.PURCHASE, srcDocType: TxnStatusDocType.PURCHASE_BILL,
            srcDocId: piId, srcDocRefno: pi.piRefno, event: TxnStatusEvent.HOLD, fromStatus: 'POSTED', toStatus: 'POSTED', changedBy: actor, remarks: reason, deviceId: pi.piDeviceId,
          });
          notes.push({ code: 'PUR_PAYMENT_HOLD', field: 'header', message: `On payment hold — ${reason}` });
        }
      }
    }

    // ── 4c · Change Selling Price P2: "After a purchase", by the bill's own mode (pi_policy, an old snapshot mapped) ──
    //    NONE: lines OFF · OPEN_CHANGE_SELLING: nothing written, lines TO_REVIEW / LATER_BILL · COST_ONLY / UPDATE_PRICES:
    //    the bill's landing cost (+ prices) onto its lines and their chain units, only where this is the latest purchase.
    //    After stock (the judged stock cost includes this bill), in the bill's transaction; the price rows are locked last.
    {
      const mode = purchasePriceModeOf(pi.piPolicy);
      // txn date rule P2-2: "today" is the shop's BUSINESS day (IST − till.day_cutoff), not the UTC day
      const today = (await businessTodayFor(tx, { companyId: pi.piCompanyId, branchId: pi.piBranchId })) === docDate;
      // business time (D16): the bill's own moment — now for today's bill, the end of its day for a late entry
      const businessTime = today ? postedOn : new Date(`${docDate}T23:59:59.999+05:30`);
      // O8 / P2A-Q2: without Edit on Change Selling Price the review waits (a note says so)
      const canReview = mode === 'OPEN_CHANGE_SELLING' ? (await loadRights(tx, actor, PRICE_MENU_ID.CHANGE_SELLING_PRICE)).edit : true;
      const step = await this.priceStep.afterPurchase(tx, {
        piId, accYear, mode, actor, isHq: isHqUserType(this.requestContext.getUserType()), businessTime, canReview,
      });
      for (const l of lines) {
        const r = step.lines.get(l.piiId);
        if (!r) continue;
        await tx.purInvoiceItem.update({
          where: { piiId_piiAccYear: { piiId: l.piiId, piiAccYear: accYear } },
          data: { piiPriceUpdateResult: r.result, piiOldPrices: r.oldPrices.length ? (r.oldPrices as unknown as Prisma.InputJsonValue) : Prisma.DbNull },
        });
      }
      notes.push(...step.notes);
    }

    // ── 4a · MST-02: the first bill of a (supplier, item) pair makes its supplier–item row (AUTO); an existing row is kept
    await recordSupplierItems(tx, pi.piCompanyId, pi.piSupplierId, lines.map((l) => ({ itemId: l.piiItemId, uomId: l.piiUomId, factor: l.piiToBaseFactor })), actor);
    // ── 4a' · purchase.close_po_on_first_bill (WS3): the PO's unbilled rest closes with its first bill
    notes.push(...await closePosOnFirstBill(tx, { piId, accYear, companyId: pi.piCompanyId, branchId: pi.piBranchId, refno: pi.piRefno, actor }));

    // ── 4b · R18: the debit note for what the bill charges but the GRN sent back ──
    const rejectedLines = grnLines.filter((l) => l.piiRejectedAtGrnQty.greaterThan(0));
    if (rejectedLines.length) await this.writeRejectedDebitNote(tx, pi, rejectedLines, actor, postedOn);

    // ── 5 · status ──────────────────────────────────────────────────────
    await tx.purInvoice.update({ where: { piId_piAccYear: { piId, piAccYear: accYear } }, data: { piStatus: 'POSTED', piPostedVoucherId: posted.voucherId, piModifiedBy: actor, piModifiedOn: postedOn } });
    await appendTxnStatusLog(tx, {
      companyId: pi.piCompanyId, branchId: pi.piBranchId, accYear, srcModule: TxnStatusSrcModule.PURCHASE, srcDocType: TxnStatusDocType.PURCHASE_BILL,
      srcDocId: piId, srcDocRefno: pi.piRefno, event: TxnStatusEvent.POSTED, fromStatus: 'DRAFT', toStatus: 'POSTED', changedBy: actor, deviceId: pi.piDeviceId,
    });
    return notes;
  }

  /** The rejected qty's money: per billed unit of the line, each head rounded, the total their sum (as the return module's money()). */
  private rejectedMoney(l: { piiBilledQty: Prisma.Decimal; piiRejectedAtGrnQty: Prisma.Decimal; piiTaxableAmt: Prisma.Decimal;
                             piiCgstAmt: Prisma.Decimal; piiSgstAmt: Prisma.Decimal; piiIgstAmt: Prisma.Decimal; piiCessAmt: Prisma.Decimal }) {
    const per = (v: Prisma.Decimal) => (l.piiBilledQty.isZero() ? ZERO : v.times(l.piiRejectedAtGrnQty).dividedBy(l.piiBilledQty).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP));
    const taxable = per(l.piiTaxableAmt), cgst = per(l.piiCgstAmt), sgst = per(l.piiSgstAmt), igst = per(l.piiIgstAmt), cess = per(l.piiCessAmt);
    return { taxable, cgst, sgst, igst, cess, total: taxable.plus(cgst).plus(sgst).plus(igst).plus(cess) };
  }

  /**
   * R18 — one PURCHASE_RETURN against this bill, a RETURN row per rejected line, POSTED at once:
   * Dr Supplier (bill-wise PURCHASE_RETURN) / Cr GRNI (the value the bill put on GRNI) / Cr input GST.
   * No stock voucher and no allocation rows — the goods already left on the GRN return.
   */
  private async writeRejectedDebitNote(tx: Tx, pi: { piId: string; piAccYear: string; piCompanyId: string; piBranchId: string; piDeviceId: string; piSessionId: string | null;
                                                      piRefno: string; piSupplierId: string; piDocDate: Date; piIgstAmt: Prisma.Decimal },
                                       lines: { piiId: string; piiLineNo: number; piiItemId: string; piiUomId: string; piiBaseUomId: string; piiToBaseFactor: Prisma.Decimal;
                                                piiHsnCode: string | null; piiRate: Prisma.Decimal; piiTaxId: string | null; piiGstPct: Prisma.Decimal; piiBilledQty: Prisma.Decimal;
                                                piiRejectedAtGrnQty: Prisma.Decimal; piiTaxableAmt: Prisma.Decimal; piiCgstAmt: Prisma.Decimal; piiSgstAmt: Prisma.Decimal;
                                                piiIgstAmt: Prisma.Decimal; piiCessAmt: Prisma.Decimal; piiSrcDocRefno: string | null }[],
                                       actor: string, postedOn: Date) {
    const accYear = pi.piAccYear;
    const docDate = isoDate(pi.piDocDate);
    const { slno, refno } = await allocateDocNumber(tx, 'PRN', pi.piCompanyId, pi.piBranchId, accYear, pi.piDeviceId);
    const money = lines.map((l) => ({ l, m: this.rejectedMoney(l) }));
    const total = money.reduce((s2, x) => s2.plus(x.m.total), ZERO);
    const grnRefs = [...new Set(lines.map((l) => l.piiSrcDocRefno).filter((x): x is string => !!x))].join(', ');
    const pr = await tx.purReturn.create({
      data: {
        prCompanyId: pi.piCompanyId, prBranchId: pi.piBranchId, prAccYear: accYear, prDeviceId: pi.piDeviceId, prSessionId: pi.piSessionId, prSlno: slno, prRefno: refno,
        prDocDate: pi.piDocDate, prKind: 'AGAINST_INVOICE', prSrcDocId: pi.piId, prSrcAccYear: accYear, prSupplierId: pi.piSupplierId,
        prSettlement: 'ADJUST', prOurRef: pi.piRefno, prReturnValue: total, prStatus: 'DRAFT',
        prRemarks: `Billed in ${pi.piRefno} but rejected at ${grnRefs} — debit note raised with the bill`, prCreatedBy: actor,
      },
      select: { prId: true },
    });
    for (const { l, m } of money) {
      await tx.purReturnItem.create({ data: {
        priPrId: pr.prId, priCompanyId: pi.piCompanyId, priBranchId: pi.piBranchId, priAccYear: accYear, priLineNo: l.piiLineNo,
        priItemId: l.piiItemId, priUomId: l.piiUomId, priBaseUomId: l.piiBaseUomId, priToBaseFactor: l.piiToBaseFactor, priHsnCode: l.piiHsnCode,
        priSrcDocType: DOC_TYPE, priSrcDocId: pi.piId, priSrcDocYear: accYear, priSrcItemId: l.piiId, priSrcDocLineNo: l.piiLineNo, priSrcDocRefno: pi.piRefno,
        priOutcome: 'RETURN', priQty: l.piiRejectedAtGrnQty, priFreeQty: ZERO, priRate: l.piiRate,
        priGrossAmt: m.taxable, priTaxableAmt: m.taxable, priTaxId: l.piiTaxId, priGstPct: l.piiGstPct,
        priCgstAmt: m.cgst, priSgstAmt: m.sgst, priIgstAmt: m.igst, priCessAmt: m.cess, priTotalAmt: m.total,
        priItcReversedInBooks: true, priSupplierCnStatus: 'PENDING', priRemarks: `Rejected at ${l.piiSrcDocRefno ?? 'GRN'}`, priCreatedBy: actor,
      } });
    }
    const vt = await voucherTypeId(tx, 'PRN');
    const nature = pi.piIgstAmt.greaterThan(0) ? 'INTER' : 'INTRA';
    const legs: VoucherLeg[] = [];
    const add = (leg: VoucherLeg) => { if (leg.amount >= 0.005) legs.push(leg); };
    add({ ledgerId: pi.piSupplierId, drCr: 'DR', amount: num(total), remarks: `Rejected at GRN, billed in ${pi.piRefno}`, docRefno: refno });
    add({ role: 'GRNI', drCr: 'CR', amount: num(money.reduce((s2, x) => s2.plus(x.m.taxable), ZERO)), roleTag: 'GRNI', remarks: `Rejected at ${grnRefs} · ${refno}` });
    const heads = new Map<string, { role: string; taxId: string | null; amt: Prisma.Decimal }>();
    for (const { l, m } of money) {
      for (const [role, v] of [['INPUT_CGST', m.cgst], ['INPUT_SGST', m.sgst], ['INPUT_IGST', m.igst], ['INPUT_CESS', m.cess]] as const) {
        if (v.isZero()) continue;
        const k = `${role}|${l.piiTaxId ?? ''}`;
        const cur = heads.get(k) ?? { role, taxId: l.piiTaxId, amt: ZERO };
        cur.amt = cur.amt.plus(v);
        heads.set(k, cur);
      }
    }
    for (const v of heads.values()) add({ role: v.role, drCr: 'CR', amount: num(v.amt), taxId: v.taxId, supplyNature: nature as never, roleTag: v.role });
    const posted = await this.vouchers.postLegs(tx, {
      header: { companyId: pi.piCompanyId, branchId: pi.piBranchId, accYear, voucherTypeId: vt, voucherDate: docDate, srcModule: SRC_MODULE, srcDocType: 'PURCHASE_RETURN', srcDocId: pr.prId,
        docLabel: 'Purchase Return', docRefno: refno, docDate, usrRefno: null, docAmount: num(total), partyId: pi.piSupplierId,
        userId: actor, sessionId: pi.piSessionId, deviceId: pi.piDeviceId, remarks: `Rejected at ${grnRefs}, billed in ${pi.piRefno}`, createdBy: actor,
        presetRefno: refno }, // no presetNo: the per-device slno collides on ux_avh_voucher_no (see the bill's post)
      legs,
    });
    await raiseBillRow(tx, { companyId: pi.piCompanyId, branchId: pi.piBranchId, accYear, partyId: pi.piSupplierId, billType: 'PURCHASE_RETURN', drCr: 'DR',
      amount: total, docType: 'PURCHASE_RETURN', docId: pr.prId, voucherId: posted.voucherId, voucherTypeId: vt, voucherNo: slno, voucherDate: docDate,
      refno, docDate: pi.piDocDate, narration: `Return ${refno}: rejected at ${grnRefs}, billed in ${pi.piRefno}`, actor });
    await tx.purReturn.update({ where: { prId_prAccYear: { prId: pr.prId, prAccYear: accYear } }, data: { prStatus: 'POSTED', prPostedVoucherId: posted.voucherId, prModifiedBy: actor, prModifiedOn: postedOn } });
    await statusLog(tx, { companyId: pi.piCompanyId, branchId: pi.piBranchId, accYear, docType: TxnStatusDocType.PURCHASE_RETURN, docId: pr.prId, refno,
      event: TxnStatusEvent.POSTED, from: null, to: 'POSTED', actor, deviceId: pi.piDeviceId, remarks: `Debit note of ${pi.piRefno} (rejected at GRN)` });
  }

  /** A bill's own R18 debit notes (no allocation rows), still POSTED — cancelled with the bill. */
  private async cancelRejectedDebitNotes(tx: Tx, piId: string, refno: string, reason: string, actor: string) {
    const notes = await tx.$queryRaw<{ pr_id: string; pr_acc_year: string; pr_refno: string; pr_company_id: string; pr_branch_id: string; pr_posted_voucher_id: string | null }[]>`
      SELECT pr.pr_id, pr.pr_acc_year, pr.pr_refno, pr.pr_company_id, pr.pr_branch_id, pr.pr_posted_voucher_id
        FROM purchase.pur_return pr
       WHERE pr.pr_src_doc_id = ${piId}::uuid AND pr.pr_kind = 'AGAINST_INVOICE' AND pr.pr_status = 'POSTED' AND NOT pr.pr_is_deleted
         AND NOT EXISTS (SELECT 1 FROM purchase.pur_item_alloc a
                           JOIN purchase.pur_return_item ri ON ri.pri_id = a.pia_line_id AND ri.pri_acc_year = a.pia_acc_year
                          WHERE a.pia_doc_type = 'PURCHASE_RETURN' AND ri.pri_pr_id = pr.pr_id AND NOT a.pia_is_deleted)`;
    for (const n of notes) {
      await assertBillsUnsettled(tx, 'PURCHASE_RETURN', n.pr_id, n.pr_refno);
      if (n.pr_posted_voucher_id) await this.vouchers.reverseLegs(tx, n.pr_posted_voucher_id, n.pr_acc_year, `Return ${n.pr_refno} cancelled with ${refno}: ${reason}`, actor);
      await withdrawBillRows(tx, 'PURCHASE_RETURN', n.pr_id, actor);
      await tx.purReturn.update({ where: { prId_prAccYear: { prId: n.pr_id, prAccYear: n.pr_acc_year } }, data: { prStatus: 'CANCELLED', prModifiedBy: actor, prModifiedOn: new Date() } });
      await statusLog(tx, { companyId: n.pr_company_id, branchId: n.pr_branch_id, accYear: n.pr_acc_year, docType: TxnStatusDocType.PURCHASE_RETURN, docId: n.pr_id, refno: n.pr_refno,
        event: TxnStatusEvent.CANCELLED, from: 'POSTED', to: 'CANCELLED', actor, remarks: `Cancelled with ${refno}: ${reason}` });
    }
  }

  private async log(tx: Tx, dto: SavePurchaseInvoiceDto, id: string, refno: string, event: TxnStatusEvent, from: string | null, to: string, actor: string) {
    await appendTxnStatusLog(tx, {
      companyId: dto.header.companyId, branchId: dto.header.branchId, accYear: dto.header.accYear,
      srcModule: TxnStatusSrcModule.PURCHASE, srcDocType: TxnStatusDocType.PURCHASE_BILL, srcDocId: id, srcDocRefno: refno,
      event, fromStatus: from, toStatus: to, changedBy: actor, deviceId: dto.header.deviceId,
    });
  }
}

/** PIP-12 — Cost incl. of a saved line (its Cost w/o per unit and its own tax as saved). */
function storedCostIncl(l: PurInvoiceItem): Prisma.Decimal {
  const cessOn = !l.piiCessAmt.isZero();
  const cessShare = cessShareOf(l.piiCessPerUnit, l.piiBilledQty, piecesOf(l.piiBilledQty, l.piiReceivedQty, l.piiDamagedQty, l.piiFreeQty));
  return costInclOf(costWotUnitOf(l.piiLandedCostWot, l.piiToBaseFactor), l.piiGstPct, cessOn ? l.piiCessPct : ZERO, cessOn ? cessShare : ZERO, l.piiItcClass);
}

/** BigInt (pi_slno) → string, recursively: JSON cannot carry a BigInt. Decimals and dates serialise themselves. */
function jsonSafe<T>(v: T): T {
  if (typeof v === 'bigint') return v.toString() as unknown as T;
  if (Array.isArray(v)) return v.map((x) => jsonSafe(x)) as unknown as T;
  if (v && typeof v === 'object' && !(v instanceof Date) && !(v instanceof Prisma.Decimal)) {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) out[k] = jsonSafe(x);
    return out as T;
  }
  return v;
}
function addDays(iso: string, days: number): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
function isoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
/** Sell A–D as the line checks take them (only those given). */
function sellsOf(v: (Prisma.Decimal.Value | null | undefined)[]): { level: 'A' | 'B' | 'C' | 'D'; price: Prisma.Decimal }[] {
  const levels = ['A', 'B', 'C', 'D'] as const;
  return v.flatMap((x, k) => (x === null || x === undefined ? [] : [{ level: levels[k], price: D(x) }]));
}
/** P12 — the GST break-up as the answer carries it: rate as the lines show it, money to 2 places. */
function breakupJson(rows: GstBreakupRow[]) {
  return rows.map((r) => ({
    gstPct: r.gstPct.toFixed(Math.max(2, Math.min(6, r.gstPct.decimalPlaces()))),
    taxable: r.taxable.toFixed(2), cgst: r.cgst.toFixed(2), sgst: r.sgst.toFixed(2), igst: r.igst.toFixed(2), cess: r.cess.toFixed(2), total: r.total.toFixed(2),
  }));
}
/** A figure at its own decimals, 2 at least and 6 at most (as `decimals`). */
const shown = (v: Prisma.Decimal) => v.toFixed(Math.max(2, Math.min(6, v.decimalPlaces())));
function decimals(o: object): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(o)) {
    if (v === undefined) continue;
    out[k] = v instanceof Prisma.Decimal ? shown(v) : v;
  }
  return out;
}
void UUID;
