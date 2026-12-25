import { Injectable } from '@nestjs/common';
import { Prisma, SaleOrder, SaleOrderItem } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { tillSessionIdOrNull } from '../../till/till-session-id';
import { AuditLogService } from '../../audit-log/audit-log.service';
import {
  resolveDefaultSaleGodowns,
  saleGodownKey,
  saleLineAllowsNegativeStock,
  SaleGodown,
} from '../../../common/utils/sale-line-godown.utils';
import { SaveSaleOrderDto } from './dto/save-sale-order.dto';
import { SaveSaleOrderItemDto } from './dto/save-sale-order-item.dto';
import {
  SALE_ORDER_CANCEL_SRC_MODULES,
  SALE_ORDER_CHARGE_AUDIT,
  SALE_ORDER_CHARGE_DOC_TYPE,
  SALE_ORDER_DOC_TYPES,
  SALE_ORDER_SRC_DOC_TYPE,
  SALE_ORDER_STATUS_SRC_DOC_TYPE,
  SALE_ORDER_STATUS_SRC_MODULE,
  SALE_ORDER_TENDER_AUDIT,
  SALE_ORDER_TENDER_DR_CR,
  SALE_ORDER_TENDER_SRC_DOC_TYPE,
  SALE_ORDER_TENDER_SRC_MODULE,
  SaleOrderCancelLinesResult,
  SaleOrderCancelledLine,
  SaleOrderChargePayload,
  SaleOrderErrorDetail,
  SaleOrderErrorResponse,
  SaleOrderFulfilledLine,
  SaleOrderFulfilmentResult,
  SaleOrderItemPayload,
  SaleOrderLineRef,
  SaleOrderPayload,
  SaleOrderSrcDocFields,
  SaleOrderSrcDocPendingAmount,
  SaleOrderTenderPayload,
} from './types/sale-order-api.types';
import { challanDrawsOf, type ChallanDraw } from './order-challan-draws';
import { billedByOrderLine, orderLineOf } from './order-line-source';
import { keepTakenOrderLines } from './order-line-taken.guard';
import { assertOrderNotChanged, assertPriceLevelsExist } from './order-save.guards';
import { SaleOrderErrorCode } from './types/sale-order-error-codes';
import { SALES_ERROR_CODES } from '../posting/types/posting.types';
import { throwSalesLocked, throwSalesRight } from '../posting/sales.errors';
import { SalesContextService } from '../posting/sales-context.service';
import { StockReservationService } from '../posting/stock-reservation.service';
import { SALES_MENU_ID } from '../posting/sales-doc.utils';
// Which sale bills draw quantity down off an order line. Imported rather than
// restated so the two modules can never disagree about what "billed" means; the
// dependency only points this way, so it adds no cycle to the sale-bill module
// that calls syncOrderFulfilment.
import { BILL_STATUS_POSTED } from '../bill/types/bill-api.types';
import { CancelSaleOrderLinesDto } from './dto/cancel-sale-order-lines.dto';
import {
  TxnStatusEvent,
  appendTxnStatusLog,
} from '../../../common/txn-status-log/txn-status-log.helper';
import { ChargeDetailService } from '../../master/charge-detail/charge-detail.service';
import { ChargeDocumentScope } from '../../master/charge-detail/types/charge-detail-api.types';
import { TenderDetailService } from '../../accountsModule/tenderDetail/tender-detail.service';
import { TenderDocumentScope } from '../../accountsModule/tenderDetail/types/tender-detail-api.types';
import {
  DEFAULT_ACTOR,
  PresentFieldTransform,
  SalesWriteClient,
  applyPresentFields,
  normalizeRequiredText,
  resolveActor,
  throwOnUniqueConstraintError,
  throwSalesBadRequest,
  throwSalesConflict,
  throwSalesNotFound,
} from 'src/common/utils/module-service.utils';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { allocateVoucherNumber } from 'src/common/Sequence/voucher-sequence.helper';
import {
  assertTaxRateRefs,
  collectTaxRateRefs,
} from '../../Inventory/tax-rate-master/utils/tax-rate-reference.helper';
import {
  OrderAdvanceLiveBalance,
  OrderAdvancePostingSyncResult,
  deleteOrderAdvancePosting,
  readOrderAdvanceBalance,
  syncOrderAdvancePosting,
} from './order-advance-posting.helper';
import {
  CHEQUE_TENDER_TYPE_ID,
  matchChequeDetails,
  readPdcChequeDetails,
  type PdcChequeDetail,
} from '../posting/pdc-register.helper';
// accounts.acc_voucher_types row "SOr" / Sales Order (seeded by
// prisma/seed/Acc_Voucher_Types_Sale_Order.sql). Its numbering format
// (prefix / width / reset frequency) seeds the acc_voucher_seq row the order
// numbers are drawn from.
const SALE_ORDER_VCHR_TYPE_ID = 4;
export const SALE_ORDER_TABLE_NAME = 'sale_order';
const SALE_ORDER_ITEM_TABLE_NAME = 'sale_order_item';
// audit.audit_screen 87. EVERY sales-order audit row files here — the saves'
// revisions, the lifecycle verbs and the order desk (user, 2026-11-11). The
// older rows under 103 'Sales Order' stay where they are.
export const SALE_ORDER_AUDIT_SCREEN_NAME = 'Sale Order';
// Allowed-value sets mirroring the DB CHECK constraints on sale_order /
// sale_order_item (migration 20260808132323). Unlike
// sale_bill — whose ck_sb_* constraints were dropped before ever being applied —
// these constraints EXIST in the database; the mirrors below are so a bad value
// comes back as a 400 naming the field instead of a raw Postgres 23514, with
// the DB as the backstop.
//
// ck_so_doc_type's mirror is the one exception to "defined here": the cancel
// endpoint's srcModule vocabulary is built from it, so SALE_ORDER_DOC_TYPES
// lives in the types file where both readers can see it.
const SALE_ORDER_TYPES = ['CASH', 'CREDIT'] as const;
const SALE_ORDER_PRIORITIES = ['LOW', 'NORMAL', 'HIGH', 'URGENT'] as const;
const SALE_ORDER_DELIVERY_MODES = [
  'STORE_PICKUP',
  'HOME_DELIVERY',
  'SHIP_FROM_STORE',
  'COURIER',
  'TRANSPORT',
] as const;
const SALE_ORDER_STATUSES = [
  'DRAFT',
  'CONFIRMED',
  'PARTIAL',
  'COMPLETED',
  'CANCELLED',
  'CLOSED',
  'EXPIRED',
] as const;
// The status a soft-deleted order is left in. sale_order has no cancellation
// columns of its own — who cancelled and why is public.txn_status_log's fact —
// so the status move is all the header records.
const SALE_ORDER_STATUS_CANCELLED = 'CANCELLED';
/**
 * The ck_so_status values that mean the order is finished: delivered in full,
 * cancelled, closed or expired. DRAFT / CONFIRMED / PARTIAL are still open.
 * An order in one of these is not edited again (plan SO 2026-11-10, Answers 6
 * item 1): /create with a soId, /amend and /cancel refuse it.
 */
export const SALE_ORDER_TERMINAL_STATUSES: readonly string[] = [
  'COMPLETED',
  SALE_ORDER_STATUS_CANCELLED,
  'CLOSED',
  'EXPIRED',
];
/**
 * 409 when the order's STORED status is terminal. Pass the row the caller read
 * under its own transaction, never the request body: a body may say DRAFT for
 * an order that is cancelled. CANCELLED answers SALES_DOC_CANCELLED (as /amend
 * always has); COMPLETED / CLOSED / EXPIRED answer SALES_DOC_NOT_DRAFT. Both
 * carry the stored status on the detail.
 */
export function assertSaleOrderNotTerminal(order: Pick<SaleOrder, 'soStatus'>): void {
  if (!SALE_ORDER_TERMINAL_STATUSES.includes(order.soStatus)) {
    return;
  }
  throwSalesLocked(
    `This order is ${order.soStatus} and cannot be changed`,
    order.soStatus === SALE_ORDER_STATUS_CANCELLED
      ? SALES_ERROR_CODES.DOC_CANCELLED
      : SALES_ERROR_CODES.DOC_NOT_DRAFT,
    'soId',
    { status: order.soStatus },
  );
}
/**
 * What PUT /sale-orders/cancel-lines refuses (409 SALES_ORDER_CLOSED, the
 * status on the detail). CANCELLED / COMPLETED stay its idempotent no-op.
 */
const SALE_ORDER_CANCEL_LINES_REFUSED_STATUSES: readonly string[] = ['CLOSED', 'EXPIRED'];
/**
 * A finished order is not left on delivery hold (Sales Order Management,
 * user 2026-11-10). When an order that IS held reaches a terminal status —
 * cancelled, closed by cancelling its open lines, completed by its bills, or
 * deleted — the hold is released exactly as the desk's release writes it (the
 * four so_delivery_hold* columns: off, the remark as the reason, the actor,
 * now), and the caller appends a DELIVERY_RELEASED step with `remarks`
 * (from = to = the end status). The DELIVERY_HOLD step stays in the trail. A
 * non-held order gives null: nothing is written and no step is added.
 */
export function finishedOrderHoldRelease(
  order: Pick<SaleOrder, 'soDeliveryHold'>,
  endStatus: string,
  cause: 'cancelled' | 'closed' | 'completed' | 'deleted',
  actor: string,
  now: Date,
): {
  data: {
    soDeliveryHold: false;
    soDeliveryHoldReason: string;
    soDeliveryHoldBy: string;
    soDeliveryHoldOn: Date;
  };
  remarks: string;
} | null {
  if (!order.soDeliveryHold || !SALE_ORDER_TERMINAL_STATUSES.includes(endStatus)) {
    return null;
  }
  const remarks = `Delivery hold released because the order was ${cause}`;
  return {
    data: {
      soDeliveryHold: false,
      soDeliveryHoldReason: remarks,
      soDeliveryHoldBy: actor,
      soDeliveryHoldOn: now,
    },
    remarks,
  };
}
/**
 * The stored statuses a save over the order counts as an amendment for: it is
 * confirmed (reserved, billable), so `/create` with its soId — plain, or the
 * one-call confirm — needs the Amend right, judged exactly as `/amend` judges
 * it. A DRAFT keeps the rights a save had before (2026-11-10).
 */
const SALE_ORDER_AMEND_RIGHT_STATUSES: readonly string[] = ['CONFIRMED', 'PARTIAL'];
const SALE_ORDER_FULFIL_STATUSES = ['PENDING', 'PARTIAL', 'COMPLETED', 'CANCELLED'] as const;
const SALE_ORDER_PAY_STATUSES = ['UNPAID', 'PARTIAL', 'PAID'] as const;
const SALE_ORDER_ADVANCE_POLICIES = ['NONE', 'FIXED', 'PERC', 'FULL'] as const;
const SALE_ORDER_ADVANCE_STATUSES = [
  'NONE',
  'PENDING',
  'PARTIAL',
  'RECEIVED',
  'ADJUSTED',
  'REFUNDED',
  'FORFEITED',
] as const;
const SALE_ORDER_ITEM_FREE_TYPES = ['SCHEME', 'SAMPLE', 'REPLACEMENT'] as const;
// ck_soi_line_status. soi_line_status is GENERATED from the three quantities
// (migration 20260814060000), so the DB decides the value and every path that
// has written a line reads it back off the row. deriveLineStatus mirrors that
// CASE for the one caller which cannot wait for the write — the header roll-up,
// which counts lines by the status they are ABOUT to hold. The vocabulary is
// also stated here because a payload may carry the column and gets told when it
// names something that is not one of these.
const SALE_ORDER_ITEM_LINE_STATUSES = ['PENDING', 'PARTIAL', 'DELIVERED', 'CANCELLED'] as const;
type SaleOrderLineStatus = (typeof SALE_ORDER_ITEM_LINE_STATUSES)[number];
const SALE_ORDER_LINE_PENDING: SaleOrderLineStatus = 'PENDING';
const SALE_ORDER_LINE_PARTIAL: SaleOrderLineStatus = 'PARTIAL';
const SALE_ORDER_LINE_DELIVERED: SaleOrderLineStatus = 'DELIVERED';
const SALE_ORDER_LINE_CANCELLED: SaleOrderLineStatus = 'CANCELLED';
// Header fulfilment states the recompute can land on. COMPLETED / PARTIAL are
// shared with ck_so_status, which is why the same tokens serve both columns.
const SALE_ORDER_FULFIL_PENDING = 'PENDING';
const SALE_ORDER_FULFIL_PARTIAL = 'PARTIAL';
const SALE_ORDER_FULFIL_COMPLETED = 'COMPLETED';
const SALE_ORDER_FULFIL_CANCELLED = 'CANCELLED';
// The remark carried by a status step a BILL drove. ck_tsl_reason_required
// wants one on a CANCELLED step, and an order whose status moved because a bill
// was raised or retired against it has no reason of its own to give.
const SALE_ORDER_FULFIL_STATUS_REMARK = 'Order fulfilment recomputed from its sale bills';
// The REOPENED step of a COMPLETED order that got quantity back from its bills,
// when the caller names no bill (syncOrderFulfilment's reopenRemark).
const SALE_ORDER_REOPEN_REMARK = 'Reopened: a bill against it no longer delivers all of it';
const SALE_ORDER_STATUS_CONFIRMED = 'CONFIRMED';
// One order a fulfilment recompute has to visit, with every reference the
// calling document made to it folded into a single visit: the lines it named,
// and the field names each rejection should be worded from.
type OrderFulfilmentTarget = {
  soId: string;
  soAccYear: string;
  // The order lines named, by id and / or number. Which line each one IS now is
  // read under the order's lock (orderLineOf).
  lines: { soiId: string | null; lineNo: number | null; held: boolean; draft: boolean }[];
  // Every reference to the order is a held one: a deleted order is passed over.
  held: boolean;
  fields: SaleOrderSrcDocFields;
  // Null when the order was reached only by a header reference — nothing named
  // a line, so no unknown-line rejection can arise to need the name.
  lineNoField: string | null;
};
// Every acc-year column in the database is char(9) in the `YYYY-YYYY` form —
// ck_abl_src_acc_year enforces it on the column this pattern guards. Checked at
// the edge so a malformed year answers 400 naming the field, rather than
// matching no row and reading back as a perfectly innocent "nothing pending".
const ACC_YEAR_PATTERN = /^\d{4}-\d{4}$/;
const SALE_ORDER_VALUE_GUARDS = [
  { field: 'soDocType', allowed: SALE_ORDER_DOC_TYPES, nullable: false },
  { field: 'soOrderType', allowed: SALE_ORDER_TYPES, nullable: false },
  { field: 'soPriority', allowed: SALE_ORDER_PRIORITIES, nullable: false },
  { field: 'soDeliveryMode', allowed: SALE_ORDER_DELIVERY_MODES, nullable: false },
  { field: 'soStatus', allowed: SALE_ORDER_STATUSES, nullable: false },
  { field: 'soFulfilStatus', allowed: SALE_ORDER_FULFIL_STATUSES, nullable: false },
  { field: 'soPayStatus', allowed: SALE_ORDER_PAY_STATUSES, nullable: false },
  { field: 'soAdvancePolicy', allowed: SALE_ORDER_ADVANCE_POLICIES, nullable: false },
  // Nullable since migration 20260810150000: so_advance_status dropped NOT NULL,
  // and ck_so_advance_status is an `= ANY (...)` test, which a NULL satisfies.
  // A payload that explicitly sends null means "no advance state yet".
  { field: 'soAdvanceStatus', allowed: SALE_ORDER_ADVANCE_STATUSES, nullable: true },
] as const satisfies ReadonlyArray<{
  field: string;
  allowed: readonly string[];
  nullable: boolean;
}>;
type SaleOrderGuardedField = (typeof SALE_ORDER_VALUE_GUARDS)[number]['field'];
type SaleOrderGuardedValues = Partial<Record<SaleOrderGuardedField, string | null | undefined>>;
// The two scales this table keeps: money in numeric(15,2), quantity in
// numeric(15,3). Every figure below is rounded to its column's scale ONCE and
// then compared exactly.
//
// THERE ARE NO EPSILONS HERE ANY MORE, and that is the point. This module used
// to carry `AMOUNT_EPSILON = 0.005`, which is a system saying out loud that its
// own arithmetic drifts: float64 holds 1.005 as 1.00499999…, so
// `Math.round(1.005 * 100) / 100` is 1.00 and not 1.01. Decimal arithmetic does
// not drift, so equality is equality and the mirrored CHECKs agree with the
// database's own `round(x, n)` exactly rather than approximately.
const AMOUNT_SCALE = 2;
const QTY_SCALE = 3;
// Header fields copied straight through when present on the payload. The
// partition/scope keys (soCompanyId, soBranchId, soTenantId, soAccYear,
// soPriceLevel, soUserId) and the server-assigned number (soOrderSlno /
// soOrderRefno) are intentionally excluded — see the README's "Order numbering"
// section.
//
// soStatus is excluded too (2026-11-10): a save never writes the body's status.
// A new order is born DRAFT and an existing one keeps its STORED status; only
// the verbs move it — /post (or post:true / soStatus 'CONFIRMED', the one-call
// confirm), /cancel, and the delivery / billing paths (PARTIAL / COMPLETED).
// The body's soStatus is still validated against ck_so_status, then ignored.
//
// So are the fulfilment caches only deliveries and bills move (2026-11-10):
// soFulfilStatus, soDeliveredItems, soCompletedOn, soLastBilledOn. They are
// still validated (the soFulfilStatus value guard, the DTO's integer / date
// checks) and never written from the body: a new order takes the column
// defaults (PENDING / 0 / NULL / NULL), an existing one keeps what
// syncOrderFulfilment and cancelOrderOpenLines last wrote. soTotItems and
// soPayStatus stay writable: the Qt screen computes and sends them.
const SALE_ORDER_OPTIONAL_FIELDS = [
  'soSessionId',
  'soDeviceId',
  'soDocType',
  'soOrderType',
  'soUsrRefno',
  'soOrderDate',
  'soOrderDatetime',
  'soDeliveryDate',
  'soDeliverySlot',
  'soPriority',
  'soValidUntil',
  'soSrcDocType',
  'soSrcDocId',
  'soSrcDocAccYear',
  'soSrcDocRefno',
  'soSrcDocDate',
  'soDeliveryMode',
  'soCustId',
  'soCustName',
  'soCustAddr',
  'soCustPlace',
  'soCustPin',
  'soCustPhone',
  'soCustEmail',
  'soCustGstin',
  'soCustGstType',
  'soCustStcd',
  'soPosStcd',
  'soStateName',
  'soContactPerson',
  'soContactPhone',
  'soShipName',
  'soShipAddr',
  'soShipPlace',
  'soShipPin',
  'soShipPhone',
  'soShipStcd',
  'soShipLandmark',
  'soShipLat',
  'soShipLng',
  'soHasLoad',
  'soHasUnload',
  'soHasFreight',
  'soHasPromo',
  'soHasComm',
  'soHasLoyalty',
  'soSalesmanId',
  'soAgentId',
  'soAgentCommPerc',
  'soAgentCommAmt',
  'soPackedId',
  'soTotItems',
  'soTotWeight',
  'soTotBags',
  'soGrossAmt',
  'soItemDisc',
  'soSplDisc',
  'soSchDisc',
  'soBillSchDisc',
  'soAddlDisc1',
  'soAddlDisc2',
  'soCashDiscPerc',
  'soCashDisc',
  'soTaxableAmt',
  'soCgstAmt',
  'soSgstAmt',
  'soIgstAmt',
  'soCessAmt',
  'soTaxAmt',
  'soFreightAmt',
  'soLoadAmt',
  'soUnloadAmt',
  'soOtherAmt1',
  'soOtherAmt2',
  'soRoundOff',
  'soOrderAmt',
  'soTotalCost',
  'soMarginAmt',
  'soMarginAmtWot',
  'soMarginPerc',
  'soMarginPercWot',
  'soMrpSavings',
  'soMrpSavingsPerc',
  'soAdvancePolicy',
  'soAdvancePerc',
  'soAdvanceRequired',
  'soAdvanceDueDate',
  'soIsAdvanceMandatory',
  'soAdvanceLedgerId',
  'soAdvanceRecdAmt',
  'soAdvanceAdjustedAmt',
  'soAdvanceRefundAmt',
  'soAdvanceForfeitAmt',
  'soAdvanceBalanceAmt',
  'soAdvanceStatus',
  'soAdvanceRecdOn',
  'soPayMode',
  'soSurchargeAmt',
  'soTenderAmt',
  'soRefundAmt',
  'soPayStatus',
  'soBilledAmt',
  'soCancelledAmt',
  'soPendingAmt',
  'soPaymentTerms',
  'soDeliveryTerms',
  'soTermsConditions',
  'soRemarks',
  'soFreightCalcType',
  'soLoadingCalcType',
  'soDiscAlterBase',
  'soRoundOffStep',
  'soVersionNo',
  'soPrintCount',
];
// Line-item fields copied straight through when present on the payload. The
// scope keys (order/company/branch/tenant/accYear/lineNo/priceLevel) and the
// two fields required for a new line (soiItemId, soiItemUnitId) are set
// explicitly, so they are excluded here.
//
// soiPendingQty and soiLineStatus are excluded for a different reason: since
// migration 20260814060000 the DB DERIVES both (GENERATED ALWAYS ... STORED),
// and Postgres answers 428C9 to any statement that names a generated column.
// The payload may still carry them — a client round-tripping a GET response
// does — and they are validated below, but they are never written.
const SALE_ORDER_ITEM_OPTIONAL_FIELDS = [
  'soiSrcDocType',
  'soiSrcDocId',
  'soiSrcDocAccYear',
  'soiSrcDocRefno',
  'soiSrcLineNo',
  'soiToBaseFactor',
  'soiHsnCode',
  'soiEanCode',
  'soiSize',
  'soiSizeUom',
  'soiGodownId',
  'soiIsReserved',
  'soiReservedQty',
  'soiReserveExpiresOn',
  'soiIsTaxIncl',
  'soiIsPromo',
  'soiIsFree',
  'soiFreeType',
  'soiIsService',
  'soiHasFreight',
  'soiCaseQty',
  'soiOrderQty',
  'soiLengthQty',
  'soiNetQty',
  'soiWeightQty',
  'soiAvailableStock',
  'soiDeliveredQty',
  'soiCancelledQty',
  'soiBilledAmt',
  'soiRate',
  'soiRatePreTax',
  'soiRateDiff',
  'soiActPrice',
  'soiMaxPrice',
  'soiMinPrice',
  'soiCostPrice',
  'soiCostPreTax',
  'soiIsRateLocked',
  'soiItemDiscPerc',
  'soiItemDiscQty',
  'soiItemDiscAmt',
  'soiSplDiscPerc',
  'soiSplDiscQty',
  'soiSplDiscAmt',
  'soiSchDiscPerc',
  'soiSchDiscQty',
  'soiSchDiscAmt',
  'soiBillSchPerc',
  'soiBillSchQty',
  'soiBillSchAmt',
  'soiAddlDisc1Perc',
  'soiAddlDisc1Amt',
  'soiAddlDisc2Perc',
  'soiAddlDisc2Amt',
  'soiCashDiscPerc',
  'soiCashDiscAmt',
  'soiGrossAmt',
  'soiNetGross',
  'soiChrgBeforeTax',
  'soiChrgAfterTax',
  'soiTaxId',
  'soiTaxableAmt',
  'soiTaxPerc',
  'soiTaxAmt',
  'soiCgstPerc',
  'soiCgstAmt',
  'soiSgstPerc',
  'soiSgstAmt',
  'soiIgstPerc',
  'soiIgstAmt',
  'soiCessPerc',
  'soiCessPerUnit',
  'soiCessAmt',
  'soiAcessPerc',
  'soiAcessPerUnit',
  'soiAcessAmt',
  'soiFreightQty',
  'soiFreightAmt',
  'soiLoadQty',
  'soiLoadAmt',
  'soiUnloadQty',
  'soiUnloadAmt',
  'soiRoundOff',
  'soiNetAmt',
  'soiSoldPrice',
  'soiSoldPreTax',
  'soiItemProfit',
  'soiProfitPreTax',
  'soiMrpSavings',
  'soiMrpSavingsPerc',
  'soiDeliveryDate',
  'soiSalesmanId',
  'soiSchemeId',
  'soiSchemeName',
  'soiRemarks',
  // The qty slab (inventory.item_qty_price.iqp_id) that priced the line,
  // picked in the client (plan SO-7 / qty-price B4). Stored as sent: no FK and
  // no price logic here. null clears it on an edit, absent keeps it.
  'soiQtyPriceId',
];
// Every date / timestamptz column reachable from the payload. JSON carries them
// as ISO strings, Prisma wants Date objects, so each one is converted on the way
// in (and a malformed value comes back as a 400 naming the field).
const SALE_ORDER_DATE_FIELDS = [
  'soOrderDate',
  'soOrderDatetime',
  'soDeliveryDate',
  'soValidUntil',
  'soSrcDocDate',
  'soAdvanceDueDate',
  'soAdvanceRecdOn',
  'soLastBilledOn',
  'soCompletedOn',
];
const SALE_ORDER_ITEM_DATE_FIELDS = ['soiReserveExpiresOn', 'soiDeliveryDate'];
function toDateOrNull(value: unknown, field: string): Date | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null || value === '') {
    return null;
  }
  const dateValue = new Date(value as string);
  if (Number.isNaN(dateValue.getTime())) {
    throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>('Validation failed', [
      {
        field,
        message: `${field} must be a valid ISO date`,
        code: SaleOrderErrorCode.INVALID_DATE,
      },
    ]);
  }
  return dateValue;
}
function buildDateTransforms(
  fields: readonly string[],
): Partial<Record<string, PresentFieldTransform>> {
  return Object.fromEntries(
    fields.map((field) => [field, (value: unknown) => toDateOrNull(value, field)]),
  );
}
const SALE_ORDER_DATE_TRANSFORMS = buildDateTransforms(SALE_ORDER_DATE_FIELDS);
const SALE_ORDER_ITEM_DATE_TRANSFORMS = buildDateTransforms(SALE_ORDER_ITEM_DATE_FIELDS);
// Payload values arrive as string | number, existing rows carry Prisma.Decimal;
// the cross-field equations below work in Decimal from end to end. null,
// undefined and '' answer 0, which matches every DEFAULT 0 column involved, and
// so does anything that is not a number at all — a refusal belongs in the
// validator, not in a coercion helper.
//
// The string form matters: `new Prisma.Decimal(Number(v))` puts the value
// through float64 BEFORE it becomes a Decimal, so the Decimal faithfully stores
// whatever float64 already lost. Handed the string, Decimal keeps it exactly.
function dec(value: unknown): Prisma.Decimal {
  if (value === null || value === undefined || value === '') {
    return new Prisma.Decimal(0);
  }
  if (value instanceof Prisma.Decimal) {
    return value;
  }
  try {
    const decimal = new Prisma.Decimal(value as string | number);
    return decimal.isFinite() ? decimal : new Prisma.Decimal(0);
  } catch {
    return new Prisma.Decimal(0);
  }
}
// Rounded to the last digit the column actually stores — once, at the column,
// half-up — so a computed value never carries more precision into a
// numeric(15,3) / numeric(15,2) column than the column keeps, and the DB's own
// round(x, n) comparisons agree with ours exactly.
function roundQty(value: unknown): Prisma.Decimal {
  return dec(value).toDecimalPlaces(QTY_SCALE, Prisma.Decimal.ROUND_HALF_UP);
}
function roundAmount(value: unknown): Prisma.Decimal {
  return dec(value).toDecimalPlaces(AMOUNT_SCALE, Prisma.Decimal.ROUND_HALF_UP);
}
const ZERO = new Prisma.Decimal(0);
// The header advance roll-ups restateAdvanceRollups keeps in step with the books.
type AdvanceRollups = {
  soAdvanceRecdAmt: Prisma.Decimal;
  soAdvanceAdjustedAmt: Prisma.Decimal;
  soAdvanceBalanceAmt: Prisma.Decimal;
  soAdvanceStatus: string;
};
// payload-first, falling back to the existing row: the merged value the DB
// would actually end up with, which is what the mirrored CHECKs must judge.
// Two type parameters because the two sides differ — the payload carries
// string | number where the stored row carries Prisma.Decimal.
function merged<T, U>(
  inputValue: T | undefined,
  existingValue: U | undefined | null,
): T | U | null {
  if (inputValue !== undefined) {
    return inputValue;
  }
  return existingValue === undefined ? null : existingValue;
}
// The immutable scope inherited by every line / charge / tender row
// from its parent order. The last five are only read by the tender lines, which
// snapshot the document's date, party and capture context (acc_tender_detail
// has no FK back to sale_order to join them from).
interface SaleOrderScope {
  soId: string;
  soCompanyId: string;
  soBranchId: string;
  soTenantId: string | null;
  soAccYear: string;
  soPriceLevel: number;
  soOrderSlno: bigint;
  soOrderDate: Date;
  soCustId: string;
  soUserId: string;
  soSessionId: string | null;
  soDeviceId: string;
}
type SaleOrderWriteClient = SalesWriteClient;
// Only populated when the item was fetched with the item/unit joins (getById);
// create/update paths pass plain SaleOrderItem rows where these are absent.
type SaleOrderItemWithNames = SaleOrderItem & {
  item?: {
    itemNameEn: string;
    itemGroupId: string;
    itemBrandId: string | null;
    itemSectionId: string | null;
    itemCategoryId: string | null;
    itemIsService: boolean;
    itemAllowNegStock: boolean;
  } | null;
  itemUnitConversion?: { unit: { unit_name: string; unit_decimal_count: number } } | null;
};
// The master names the GET response labels its id columns with. None of these
// ids has an FK to hang an `include` off — sale_order declares no relation for
// its company / branch / salesman columns, and the charge / tender rows are
// polymorphic — so every map is filled by one batched findMany over the
// distinct ids the order actually carries. Empty on the create/update paths,
// which resolve no display names (see toItemPayload).
interface SaleOrderNameMaps {
  companyNameById: Map<string, string>;
  branchNameById: Map<string, string>;
  employeeNameById: Map<string, string>;
  ledgerNameById: Map<string, string>;
  userNameById: Map<string, string>;
  // so_created_by / so_modified_by → usr_login_name, keyed by the lower-cased
  // user id (plan SO-5, the GRN way). See actorLabel.
  actorNameById: Map<string, string>;
  godownById: Map<string, OrderLineGodown>;
  // notes (51): what soiAllowNegativeStock needs beyond the line — the
  // company's switch, and for a line with no godown of its own the godown a
  // new bill line of that item would default to (keyed by saleGodownKey).
  companyAllowsNegStock: boolean | null;
  defaultGodownByLine: Map<string, SaleGodown | null>;
}
type OrderLineGodown = { gdlName: string; gdlNegativeStock: boolean };
const EMPTY_NAME_MAPS: SaleOrderNameMaps = {
  companyNameById: new Map(),
  branchNameById: new Map(),
  employeeNameById: new Map(),
  ledgerNameById: new Map(),
  userNameById: new Map(),
  actorNameById: new Map(),
  godownById: new Map(),
  companyAllowsNegStock: null,
  defaultGodownByLine: new Map(),
};
// Plan SO-5 (2026-11-10): so_created_by / so_modified_by are text columns. The
// save paths and the lifecycle verbs (confirm / cancel / amend) stamp the
// signed-in user's id; rows written before that hold a login name instead.
// So only a uuid-shaped value is looked up — never cast, so a name cannot fail
// the query — and any other text is already a name and is shown as it is.
const ACTOR_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function actorLabel(value: string | null | undefined, names: Map<string, string>): string | null {
  const actor = value?.trim();
  if (!actor) {
    return null;
  }
  return ACTOR_UUID.test(actor) ? (names.get(actor.toLowerCase()) ?? null) : actor;
}
// What an audit row records of an order: the /get payload WITHOUT the two
// display-only labels. The audit keeps the ids (soCreatedBy / soModifiedBy);
// the labels are resolved only where names were looked up, so a before built
// without them read "createdByName: null → VKPOS" in every update's
// log_changed_fields (reviewer, plan SO-5).
type SaleOrderAuditRecord = Omit<SaleOrderPayload, 'createdByName' | 'modifiedByName'>;
/** How `updateOrderInTx` runs inside a caller's transaction. */
export interface SaleOrderSaveInTxOptions {
  /**
   * false: write no revision (P6). `/amend` saves through here and then writes
   * ONE revision itself, after the revision number and the reservations, so an
   * amend reads as one save in History. Default true.
   */
  revision?: boolean;
}
// The three fulfilment money caches the header carries (see orderAmountsOf).
export interface SaleOrderAmounts {
  soPendingAmt: Prisma.Decimal;
  soCancelledAmt: Prisma.Decimal;
  soBilledAmt: Prisma.Decimal;
}
function auditRecordOf(payload: SaleOrderPayload): SaleOrderAuditRecord {
  const { createdByName: _createdByName, modifiedByName: _modifiedByName, ...record } = payload;
  void _createdByName;
  void _modifiedByName;
  return record;
}
// The distinct, present ids out of a column gathered across header, lines,
// charges and tenders — nulls dropped, so an all-null column costs no
// query at all.
function distinctIds(values: readonly (string | null | undefined)[]): string[] {
  return [...new Set(values.filter((value): value is string => !!value))];
}
@Injectable()
export class SaleOrderService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogService: AuditLogService,
    private readonly requestContextService: RequestContextService,
    // txn_charge_detail is owned by the charge-detail module: the order hands
    // it the charges[] array and its own scope rather than writing that table
    // itself, so both entry points share one set of guards and one audit trail.
    private readonly chargeDetailService: ChargeDetailService,
    // Same arrangement for acc_tender_detail and the tenders[] array — the
    // advance money the customer handed over against the order.
    private readonly tenderDetailService: TenderDetailService,
    // The menu rights, as the lifecycle verbs read them: a save over a
    // confirmed order is judged on /amend's Amend right (see
    // assertAmendRightToEdit).
    private readonly salesContext: SalesContextService,
    // What a line closed by /cancel-lines held is free again.
    private readonly reservations: StockReservationService,
  ) {}
  async save(saveOrderDto: SaveSaleOrderDto): Promise<SaleOrderPayload> {
    this.prepareSave(saveOrderDto);
    if (saveOrderDto.soId) {
      return this.updateOrder(saveOrderDto);
    }
    return this.createOrder(saveOrderDto);
  }
  /**
   * What every save runs before it writes — the value guards. Public because
   * the one-call save-and-confirm (notes 94 B / 106,
   * `SaleOrderLifecycleService.saveAndPost`) runs the same draft write inside
   * its own transaction.
   */
  prepareSave(saveOrderDto: SaveSaleOrderDto): void {
    this.ensureOrderValuesAreAllowed(saveOrderDto);
  }
  /**
   * Who a save is stamped with (plan SO-5): the authenticated request's user
   * id — the same source purchase GRN / PI use — never a body field. The nil
   * DEFAULT_ACTOR only when the request carries no user (a guarded route
   * always does).
   */
  private signedInActor(): string {
    return resolveActor(null, this.requestContextService.getUserId());
  }
  /**
   * A save over a CONFIRMED / PARTIAL order (`/create` with its soId, plain or
   * the one-call confirm) is an edit of a confirmed document, so it needs the
   * Amend right, judged exactly as `/sale-orders/amend` judges it: the same
   * context resolve on the Sales Order menu, the same 403 SALES_RIGHT_AMEND.
   * Pass the row read under the save's own lock. A DRAFT keeps the rights a
   * save had before. `/amend` checks the right under its own lock first and
   * then saves through here, so it is simply asked twice.
   *
   * Only the right: this save does not bump soRevisionNo and asks for no
   * baseRevision — `/amend` keeps that optimistic lock. What every save does
   * write is its History revision (P6: an audit row with log_rev_no, see
   * writeRevision).
   */
  private async assertAmendRightToEdit(
    tx: Prisma.TransactionClient,
    stored: SaleOrder,
  ): Promise<void> {
    if (!SALE_ORDER_AMEND_RIGHT_STATUSES.includes(stored.soStatus)) {
      return;
    }
    const ctx = await this.salesContext.resolve(
      { companyId: stored.soCompanyId, branchId: stored.soBranchId },
      SALES_MENU_ID.SALES_ORDER,
      tx,
    );
    if (!ctx.rights.amend) {
      throwSalesRight('This user may not amend on this menu', SALES_ERROR_CODES.RIGHT_AMEND);
    }
  }
  /**
   * Re-throws a unique-index clash as the 409 `/sale-orders/create` answers;
   * any other error passes through untouched. For a caller that owns the
   * transaction `createOrderInTx` / `updateOrderInTx` run in.
   */
  throwIfDuplicate(error: unknown): void {
    const duplicate = this.describeDuplicate(error);
    throwOnUniqueConstraintError<SaleOrderErrorDetail, SaleOrderErrorResponse>(
      error,
      duplicate.message,
      duplicate.errors,
    );
  }
  /**
   * The /get payload. `client` is a save's transaction when a revision reads
   * the order before / after that save (P6, notes 89): every read below goes
   * through it, so the uncommitted header and lines are seen.
   */
  async getById(
    soId: string,
    soCompanyId: string,
    soBranchId: string,
    soAccYear: string,
    client: SaleOrderWriteClient = this.prisma,
  ): Promise<SaleOrderPayload> {
    const record = await client.saleOrder.findFirst({
      where: {
        soId,
        soCompanyId,
        soBranchId,
        soAccYear,
        soIsDeleted: false,
      },
      include: {
        items: {
          where: { soiIsDeleted: false },
          orderBy: { soiLineNo: 'asc' },
          include: {
            item: {
              select: {
                itemNameEn: true,
                itemGroupId: true,
                itemBrandId: true,
                itemSectionId: true,
                itemCategoryId: true,
                // Two of the three switches behind the line's effective
                // soiAllowNegativeStock; see toItemPayload.
                itemIsService: true,
                itemAllowNegStock: true,
              },
            },
            itemUnitConversion: {
              select: { unit: { select: { unit_name: true, unit_decimal_count: true } } },
            },
          },
        },
      },
    });
    if (!record) {
      throwSalesNotFound<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Order not found',
        'soId',
        `No active order found with id ${soId}`,
        SALES_ERROR_CODES.NOT_FOUND,
      );
    }
    // txn_charge_detail is polymorphic (no FK to sale_order), so the applied
    // charges are fetched by discriminator rather than by `include` — through
    // the charge-detail module, which also resolves each line's ledger name.
    const charges = await this.chargeDetailService.getByDocument(
      SALE_ORDER_CHARGE_DOC_TYPE,
      soId,
      undefined,
      client,
    );
    // acc_tender_detail is polymorphic for the same reason, and read the same
    // way — through its own module, which resolves each line's tender and
    // ledger names.
    const tenders = await this.tenderDetailService.getByDocument(
      SALE_ORDER_TENDER_SRC_MODULE,
      SALE_ORDER_TENDER_SRC_DOC_TYPE,
      soId,
      client,
    );
    // The remaining ids — the godown, the company / branch / salesman columns on
    // the header and its lines, and the company / party ledger / user the charge
    // and tender rows carry — have no FK to ride an `include` on, so they are
    // resolved in one batched lookup per master over the ids this order uses.
    const names = await this.resolveDisplayNames(record, charges, tenders, client);
    const tendersWithCheques = await this.withChequeDetails(client, tenders);
    // The header's advance roll-ups are a cache; the ADVANCE row is the truth,
    // and a bill setting the advance off moves only the row. A bill importing
    // this order sets off soAdvanceBalanceAmt, so it has to be what is open.
    const live = await readOrderAdvanceBalance(client, record);
    return this.toPayload(
      {
        ...record,
        ...(live ? this.advanceRollupsFromLive(record, live) : {}),
        charges,
        tenders: tendersWithCheques,
      },
      names,
    );
  }
  /// What accounts.acc_bill_balance still has outstanding against ONE source
  /// document, addressed by the (abl_src_doc_type, abl_src_doc_id,
  /// abl_src_acc_year) tuple the bill row carries. For a sale order that is its
  /// ADVANCE row's abl_pending_amount: money the customer handed over that no
  /// invoice has eaten yet, which is what an order or bill screen shows as the
  /// advance still available to adjust.
  ///
  /// Read off acc_bill_balance rather than off the header's
  /// so_advance_balance_amt, because the two answer different questions. The
  /// header column is a cache this module writes on save; abl_pending_amount is
  /// a GENERATED column (bill − alloc − disc − writeoff) that moves the moment
  /// an acc_bill_adjustment lands, with no save on the order at all. Accounts
  /// settle against the bill row, so the bill row is what a "how much is left"
  /// question has to be asked of.
  ///
  /// No acc-year filter on the bill itself: a bill lives in the partition of the
  /// year it was RAISED in and is never carried forward, which is not
  /// necessarily the year of the document it points at (an advance adjusted in
  /// the next FY is the ordinary case). So only the source tuple is filtered on
  /// and the read rides ix_abl_src_doc across every partition — the same
  /// reasoning the party credit summary is built on.
  ///
  /// Summed, not read as a single row: an order carries at most one live
  /// ADVANCE row today, but every row against one source document sits on the
  /// same side of the books (an order's advances are all CR), so the total is
  /// the amount outstanding however many rows there turn out to be.
  ///
  /// A document with no row answers 0, not 404. An order that took no advance —
  /// or one whose advance has been adjusted away in full — is an ordinary
  /// state, and a screen asking "how much is left" wants the zero.
  async getSrcDocPendingAmount(
    ablSrcDocType: string,
    ablSrcDocId: string,
    ablSrcAccYear: string,
  ): Promise<SaleOrderSrcDocPendingAmount> {
    // Normalised the way cancelOpenLines normalises its srcModule, and for the
    // same reason: the stored discriminators are uppercase underscore tokens, so
    // 'sales order' and 'Sales-Order' both name SALES_ORDER rather than silently
    // matching nothing.
    const srcDocType = (ablSrcDocType ?? '')
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, '_');
    if (!srcDocType) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Invalid source document type',
        [
          {
            field: 'ablSrcDocType',
            message: `ablSrcDocType is required — the document discriminator the bill row carries, e.g. ${SALE_ORDER_DOC_TYPES.join(', ')}`,
            code: SaleOrderErrorCode.SRC_DOC_TYPE_REQUIRED,
          },
        ],
      );
    }
    const srcAccYear = (ablSrcAccYear ?? '').trim();
    if (!ACC_YEAR_PATTERN.test(srcAccYear)) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Invalid accounting year',
        [
          {
            field: 'ablSrcAccYear',
            message: 'ablSrcAccYear must be in the YYYY-YYYY form, e.g. 2026-2027',
            code: SaleOrderErrorCode.ACC_YEAR_INVALID,
          },
        ],
      );
    }
    const totals = await this.prisma.accBillBalance.aggregate({
      _sum: { ablPendingAmount: true },
      where: {
        ablSrcDocType: srcDocType,
        ablSrcDocId,
        ablSrcAccYear: srcAccYear,
        // A retired advance is money that is no longer held; ux_abl_doc_refno
        // skips deleted rows for the same reason.
        ablIsDeleted: false,
      },
    });
    // _sum is null when nothing matched, which `dec` turns into the 0 this
    // answers with. Rounded to the two decimals abl_pending_amount stores, then
    // handed to JSON as a number: the wire is the one place a plain number is
    // right, and at two decimals it round-trips exactly.
    return { ablPendingAmount: roundAmount(totals._sum.ablPendingAmount).toNumber() };
  }
  async softDelete(
    soId: string,
    soCompanyId: string,
    soBranchId: string,
    soAccYear: string,
  ): Promise<{ soId: string; deleted: true }> {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.saleOrder.findFirst({
        where: {
          soId,
          soCompanyId,
          soBranchId,
          soAccYear,
          soIsDeleted: false,
        },
      });
      if (!existing) {
        throwSalesNotFound<SaleOrderErrorDetail, SaleOrderErrorResponse>(
          'Order not found',
          'soId',
          `No active order found with id ${soId}`,
          SALES_ERROR_CODES.NOT_FOUND,
        );
      }
      // Money the company still HOLDS blocks the delete: an order whose advance
      // balance is not zero must first refund, forfeit or transfer what it took
      // (which also updates the roll-ups), or the liability would vanish from
      // every list while the customer's money stays in the till.
      if ((await this.heldAdvanceBalance(tx, existing)).greaterThan(0)) {
        throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>(
          'Order holds an unsettled advance',
          [
            {
              field: 'soAdvanceBalanceAmt',
              message:
                'The order still holds an advance balance; refund, forfeit or transfer it before deleting',
              code: SaleOrderErrorCode.ADVANCE_HELD,
            },
          ],
        );
      }
      const modifiedOn = new Date();
      const actor = this.requestContextService.getUserId() ?? DEFAULT_ACTOR;
      // A deleted order is a cancelled order: the status moves with the flag so
      // anything reading soStatus rather than soIsDeleted still sees a document
      // that is out of play. Who cancelled it and why is public.txn_status_log's
      // fact (sale_order carries no cancellation columns of its own). This path
      // does not append a trail step yet — cancelOpenLines is the only writer so
      // far — so the audit log entry below is this operation's record.
      // A held order leaves its delivery hold behind (in practice only a
      // DRAFT is deleted, and a draft is never held).
      const holdRelease = finishedOrderHoldRelease(
        existing,
        SALE_ORDER_STATUS_CANCELLED,
        'deleted',
        actor,
        modifiedOn,
      );
      const headerChanges = {
        soStatus: SALE_ORDER_STATUS_CANCELLED,
        soIsDeleted: true,
        soModifiedOn: modifiedOn,
        soModifiedBy: actor,
        ...(holdRelease?.data ?? {}),
      };
      const result = await tx.saleOrder.updateMany({
        where: {
          soId,
          soCompanyId,
          soBranchId,
          soAccYear,
          soIsDeleted: false,
        },
        data: headerChanges,
      });
      if (result.count === 0) {
        throwSalesNotFound<SaleOrderErrorDetail, SaleOrderErrorResponse>(
          'Order not found',
          'soId',
          `No active order found with id ${soId}`,
          SALES_ERROR_CODES.NOT_FOUND,
        );
      }
      // Cascade the soft delete to the order's line items so no line stays
      // active while the header is logically deleted.
      await tx.saleOrderItem.updateMany({
        where: {
          soiOrderId: soId,
          // sale_order_item is partitioned by soi_acc_year like its header, so
          // the year is passed down to keep the cascade on one partition.
          soiAccYear: soAccYear,
          soiIsDeleted: false,
        },
        data: {
          soiIsDeleted: true,
          soiModifiedOn: modifiedOn,
          soiModifiedBy: actor,
        },
      });
      // Same cascade for the applied charges — an active charge line must never
      // outlive the document it was charged on.
      await this.chargeDetailService.softDeleteDocumentCharges(
        tx,
        SALE_ORDER_CHARGE_DOC_TYPE,
        soId,
        actor,
        modifiedOn,
      );
      // ... and for the tendered money, so no payment line stays active against
      // an order that no longer exists.
      await this.tenderDetailService.softDeleteDocumentTenders(
        tx,
        SALE_ORDER_TENDER_SRC_MODULE,
        SALE_ORDER_TENDER_SRC_DOC_TYPE,
        soId,
        actor,
        modifiedOn,
      );
      // ... and for the accounting rows the tendered money raised: the advance
      // receipt in accounts.acc_voucher_header and its acc_vouchers ledger
      // lines. Nothing may keep pointing at a document that is gone.
      await deleteOrderAdvancePosting(tx, { soId, soCompanyId, soAccYear }, actor, modifiedOn);
      if (holdRelease) {
        await this.logStatusStep(
          tx,
          existing,
          {
            event: TxnStatusEvent.DELIVERY_RELEASED,
            fromStatus: SALE_ORDER_STATUS_CANCELLED,
            toStatus: SALE_ORDER_STATUS_CANCELLED,
            remarks: holdRelease.remarks,
          },
          actor,
          modifiedOn,
        );
      }
      const originalRecord = auditRecordOf(this.toPayload(existing));
      const modifiedRecord = auditRecordOf(this.toPayload({ ...existing, ...headerChanges }));
      await this.auditLogService.logEntityChange(
        {
          // A soft delete is logged as 'cancel', the way every other module logs
          // one: audit.audit_log_action has no 'delete' member, so
          // AuditLogService.normalizeAction answers 400 for it.
          action: 'cancel',
          tableName: SALE_ORDER_TABLE_NAME,
          screenName: SALE_ORDER_AUDIT_SCREEN_NAME,
          screenType: 'transaction',
          pk: soId,
          displayName: existing.soOrderRefno || soId,
          originalRecord,
          modifiedRecord,
          userId: actor,
          notes: 'Order soft deleted',
        },
        tx,
      );
      return {
        soId,
        deleted: true,
      };
    });
  }
  // Closes out an order's remaining quantity: every still-open line addressed
  // has its pending quantity moved into cancelled, and the header roll-ups are
  // recomputed from what ALL the lines then say.
  //
  // The order is addressed the way a DOWNSTREAM document holds it — the
  // (srcModule, srcDocId, srcAccYear) tuple a sale bill carries in
  // sb_src_doc_type / sb_src_doc_id — because the screen that calls this is the
  // sales line, which knows the order only as its source. srcAccYear is the
  // accounting year both tables are partitioned by, so no company / branch is
  // needed to address one row unambiguously; both are read off the record.
  //
  // srcDocId is either id, and which one decides the SCOPE:
  //   so_id  — the whole order: every open line closes out.
  //   soi_id — that one line, its siblings left alone.
  // The screen calling this has the order line in front of it, so soi_id is
  // often the nearer id to hand; the header is tried first and the line lookup
  // only runs when nothing matched, so the common path still costs one read.
  //
  // Idempotent by construction: a second call finds nothing open, writes
  // nothing and answers 0. That is what makes PUT the honest verb here.
  //
  // This is the first server-side writer of the soi_delivered_qty /
  // soi_cancelled_qty / soi_pending_qty caches — until now they were whatever
  // the client last posted.
  async cancelOpenLines(
    srcModule: string,
    srcDocId: string,
    srcAccYear: string,
    cancelDto: CancelSaleOrderLinesDto,
  ): Promise<SaleOrderCancelLinesResult> {
    // A sale order is only ever reachable from SALES, and the sales line screen
    // addresses it by the source tuple it stores — whose discriminator is the
    // doc type (SALES_ORDER, or BOOKING / CUSTOM_ORDER for those orders), not
    // the module. Every one of them names this document, so all are accepted;
    // anything else — a bill, a delivery challan — gets a 400 naming the field
    // rather than cancelling an order the caller did not mean to address.
    //
    // Separators are normalised before matching, so 'sales order' and
    // 'Sales-Order' land on SALES_ORDER: the word the caller means is the same
    // one either way, and a screen that spells it with a space is not making
    // the kind of mistake this guard exists to catch.
    const normalisedModule = (srcModule ?? '')
      .trim()
      .toUpperCase()
      .replace(/[\s-]+/g, '_');
    if (!SALE_ORDER_CANCEL_SRC_MODULES.includes(normalisedModule)) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>('Invalid source module', [
        {
          field: 'srcModule',
          message: `srcModule must be one of ${SALE_ORDER_CANCEL_SRC_MODULES.join(', ')} for a sales order`,
          code: SaleOrderErrorCode.SRC_MODULE_INVALID,
        },
      ]);
    }
    return this.prisma.$transaction(async (tx) => {
      // The order first (by its id or a line's), before any read and before the
      // stock rows below: the lock order of every bill, challan and desk action.
      await tx.$queryRaw`
        SELECT so_id FROM sales.sale_order
         WHERE so_acc_year = ${srcAccYear}::bpchar
           AND (so_id = ${srcDocId}::uuid
                OR so_id = (SELECT soi_order_id FROM sales.sale_order_item
                             WHERE soi_id = ${srcDocId}::uuid AND soi_acc_year = ${srcAccYear}::bpchar))
           FOR UPDATE`;
      let existing = await tx.saleOrder.findFirst({
        where: {
          soId: srcDocId,
          soAccYear: srcAccYear,
          soIsDeleted: false,
        },
      });
      // Null means srcDocId was not an order id — the other thing it is allowed
      // to be is one of the order's own line ids, which narrows the call to that
      // line. A soft-deleted line is not addressable: there is nothing left on
      // it to cancel, and resolving through it would silently widen the call to
      // its order.
      let targetLineId: string | null = null;
      let targetLineNo: number | undefined;
      if (!existing) {
        const line = await tx.saleOrderItem.findFirst({
          where: { soiId: srcDocId, soiAccYear: srcAccYear, soiIsDeleted: false },
          select: { soiId: true, soiOrderId: true, soiLineNo: true },
        });
        if (line) {
          targetLineId = line.soiId;
          targetLineNo = line.soiLineNo;
          existing = await tx.saleOrder.findFirst({
            where: {
              soId: line.soiOrderId,
              soAccYear: srcAccYear,
              soIsDeleted: false,
            },
          });
        }
      }
      if (!existing) {
        throwSalesNotFound<SaleOrderErrorDetail, SaleOrderErrorResponse>(
          'Order not found',
          'srcDocId',
          `No active order or order line found with id ${srcDocId} in accounting year ${srcAccYear}`,
          SALES_ERROR_CODES.NOT_FOUND,
        );
      }
      // A CLOSED / EXPIRED order is finished without being settled line by
      // line: its open lines are not written off here (user 2026-11-10). A
      // CANCELLED / COMPLETED one stays the idempotent no-op below.
      if (SALE_ORDER_CANCEL_LINES_REFUSED_STATUSES.includes(existing.soStatus)) {
        throwSalesLocked(
          `This order is ${existing.soStatus}: nothing is left open on it`,
          SALES_ERROR_CODES.ORDER_CLOSED,
          'srcDocId',
          { status: existing.soStatus },
        );
      }
      const actor = this.requestContextService.getUserId() ?? DEFAULT_ACTOR;
      const now = new Date();
      // As the desk's close-open-lines (23-12-2026): the closed lines hold no
      // stock. Also on a repeat call, for an order closed before this did it.
      await this.reservations.release(
        tx,
        { docType: SALE_ORDER_STATUS_SRC_DOC_TYPE, docId: existing.soId, lineNo: targetLineNo },
        cancelDto?.soiCancelReason || 'Open lines cancelled',
        actor,
        now,
      );
      return this.cancelOrderOpenLines(tx, {
        order: existing,
        srcAccYear,
        targetLineId,
        cancelReason: cancelDto?.soiCancelReason,
        actor,
        now,
      });
    });
  }

  // Cancels the open balance of every order a DOWNSTREAM document points at,
  // from the same source-doc references syncOrderFulfilment already takes — so
  // the bill module describes what it is pointing at once and this module
  // decides what that addresses.
  //
  // Both grains of reference collapse to the same thing here: whether the bill
  // named the order (sb_src_doc_id) or one of its lines (sbi_src_doc_id), what
  // gets cancelled is the WHOLE order's open balance. A bill is not a line-level
  // instruction to write off — it says "this order is finished", and an order
  // with one line still open is not.
  //
  // Orders are cancelled in a stable order (as resolveOrderRefs grouped them),
  // and one throwing takes the caller's transaction down with it, which is the
  // point: a bill must not end up having cancelled two of the three orders it
  // named.
  async cancelOpenLinesForRefs(
    tx: Prisma.TransactionClient,
    refs: SaleOrderLineRef[],
    cancelReason: string | null | undefined,
    actor: string,
    now: Date,
  ): Promise<SaleOrderCancelLinesResult[]> {
    if (refs.length === 0) {
      return [];
    }
    const targets = await this.resolveOrderRefs(tx, refs);
    const results: SaleOrderCancelLinesResult[] = [];
    for (const target of targets) {
      const existing = await tx.saleOrder.findFirst({
        where: { soId: target.soId, soAccYear: target.soAccYear, soIsDeleted: false },
      });
      // resolveOrderRefs already rejected a reference that names no live order,
      // so this only fires on a delete that landed between the two reads.
      if (!existing) {
        throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>('Order not found', [
          {
            field: target.fields.docId,
            message:
              `No active order found with id ${target.soId} in accounting year ` +
              `${target.soAccYear}`,
            code: SALES_ERROR_CODES.NOT_FOUND,
          },
        ]);
      }
      results.push(
        await this.cancelOrderOpenLines(tx, {
          order: existing,
          srcAccYear: target.soAccYear,
          targetLineId: null,
          cancelReason,
          actor,
          now,
        }),
      );
    }
    return results;
  }

  // The cancellation itself, with the order already resolved and the
  // transaction already open — so a caller that is in the middle of its OWN
  // write can cancel an order in the same transaction and roll the whole thing
  // back together. POST /bills/delete is that caller: it hands over the orders
  // its bill was raised against and gets the same three steps this endpoint
  // performs (lines, header, trail) without a nested $transaction, which Prisma
  // would refuse anyway.
  //
  // `actor` and `now` are passed IN rather than read here: one cancel writes
  // rows to sale_order_item, sale_order, public.txn_status_log and
  // audit.audit_log, and they must all carry the same instant and the same
  // person — which for the bill route is the username off the payload, not
  // whoever the request context happens to name.
  async cancelOrderOpenLines(
    tx: Prisma.TransactionClient,
    request: {
      order: SaleOrder;
      srcAccYear: string;
      // The single line to close out, or null for every open line of the order.
      targetLineId: string | null;
      // undefined leaves soi_cancel_reason alone; a value writes it on every
      // line this call closes.
      cancelReason?: string | null;
      actor: string;
      now: Date;
    },
  ): Promise<SaleOrderCancelLinesResult> {
    const { order: existing, srcAccYear, targetLineId, actor, now } = request;
    // Read once, and always the WHOLE order: the same rows drive both the
    // per-line writes and the header recompute, and the recompute needs the
    // lines this call does not touch just as much as the ones it does — which
    // is the whole point when a single line was named.
    const lines = await tx.saleOrderItem.findMany({
      where: {
        soiOrderId: existing.soId,
        // sale_order_item is partitioned by soi_acc_year like its header, so
        // the year keeps the read on one partition.
        soiAccYear: srcAccYear,
        soiIsDeleted: false,
      },
      orderBy: { soiLineNo: 'asc' },
    });
    // What each line will hold once this call is done: the open ones this call
    // addresses with their pending quantity moved across, the rest exactly as
    // they are. A line the caller did not name is 'the rest' even when it is
    // wide open — it still counts towards the header roll-ups below, which is
    // how a one-line cancel leaves the order PARTIAL rather than settled.
    const settledLines = lines.map((line) => {
      const delivered = roundQty(line.soiDeliveredQty);
      const billedAmt = roundAmount(line.soiBilledAmt);
      const pending = roundQty(line.soiPendingQty);
      if (pending.lessThanOrEqualTo(0) || (targetLineId !== null && line.soiId !== targetLineId)) {
        return {
          line,
          delivered,
          cancelled: roundQty(line.soiCancelledQty),
          pending,
          billedAmt,
          moved: ZERO,
        };
      }
      return {
        line,
        delivered,
        cancelled: roundQty(roundQty(line.soiCancelledQty).plus(pending)),
        pending: ZERO,
        billedAmt,
        moved: pending,
      };
    });
    const rollup = this.summariseOrderLines(settledLines);
    // softDelete refuses outright on an unsettled advance. Here that would be
    // too blunt — money held against an order that DID deliver is legitimate,
    // and this call is not retiring the document. What must not happen is the
    // order going fully CANCELLED while the customer's money is still in the
    // till: refund, forfeit or transfer it first, which also moves the
    // roll-up. It is also what keeps the advance posting honest, see below.
    if (
      rollup.fulfilStatus === SALE_ORDER_FULFIL_CANCELLED &&
      (await this.heldAdvanceBalance(tx, existing)).greaterThan(0)
    ) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Order holds an unsettled advance',
        [
          {
            field: 'soAdvanceBalanceAmt',
            message:
              'The order still holds an advance balance; refund, forfeit or transfer it before ' +
              'cancelling the remaining quantity',
            code: SaleOrderErrorCode.ADVANCE_HELD,
          },
        ],
      );
    }
    // Only soi_cancelled_qty is written: soi_pending_qty and soi_line_status
    // are GENERATED columns since migration 20260814060000, so moving the
    // pending quantity into cancelled IS what drives pending to zero and the
    // status to CANCELLED / PARTIAL. Naming either of them in the statement
    // would be a 428C9 rather than a redundant assignment.
    //
    // A loop rather than updateMany: soi_cancelled_qty += soi_pending_qty is a
    // column-to-column increment (Prisma's { increment } takes a literal). The
    // rows are already in memory and an order's line count is UI-bounded, so
    // the round trips are cheap; if that ever stops being true the escape
    // hatch is one raw UPDATE over the whole order.
    //
    // soi_reserved_qty is deliberately left alone: ck_soi_reserved only caps
    // it at soi_order_qty, which does not move here, and releasing a
    // reservation is inventory's decision rather than this endpoint's.
    const cancelledLines: SaleOrderCancelledLine[] = [];
    // One reason, both places it belongs: soi_cancel_reason on each line this
    // call closes out, and the status-trail step below. Omitted is not the
    // same as cleared — the key is left off the update entirely when the
    // caller said nothing, so a line cancelled in an earlier call keeps the
    // reason it was given then.
    const cancelReason = request.cancelReason;
    for (const settled of settledLines) {
      if (settled.moved.lessThanOrEqualTo(0)) {
        continue;
      }
      const { line } = settled;
      const lineChanges = {
        soiCancelledQty: settled.cancelled,
        ...(cancelReason !== undefined ? { soiCancelReason: cancelReason } : {}),
        soiModifiedOn: now,
        soiModifiedBy: actor,
      };
      const updated = await tx.saleOrderItem.update({
        where: { soiId_soiAccYear: { soiId: line.soiId, soiAccYear: line.soiAccYear } },
        data: lineChanges,
      });
      await this.auditLogService.logEntityChange(
        {
          action: 'update',
          tableName: SALE_ORDER_ITEM_TABLE_NAME,
          screenName: SALE_ORDER_AUDIT_SCREEN_NAME,
          screenType: 'transaction',
          pk: line.soiId,
          displayName: `${existing.soOrderRefno || existing.soId} #${line.soiLineNo}`,
          originalRecord: this.toItemPayload(line),
          modifiedRecord: this.toItemPayload(updated),
          userId: actor,
          notes: 'Order line cancelled',
        },
        tx,
      );
      cancelledLines.push({
        soiId: line.soiId,
        soiLineNo: line.soiLineNo,
        // The API payload is JSON, where a plain number at the column's own
        // scale round-trips exactly; the arithmetic that produced it was Decimal.
        soiCancelledQty: settled.moved.toNumber(),
        // Read back off the row the write returned rather than predicted here:
        // the DB is what decides this column now, so what the caller is told is
        // what the row actually holds.
        soiLineStatus: updated.soiLineStatus,
      });
    }
    // The header caches are recomputed even when nothing was cancelled: they
    // were caller-stated until this endpoint existed, so a repeat call is
    // also the cheapest way to get them back in step with the lines.
    const headerChanges: Prisma.SaleOrderUncheckedUpdateInput = {
      soBilledAmt: rollup.billedAmt,
      soCancelledAmt: rollup.cancelledAmt,
      soPendingAmt: rollup.pendingAmt,
      soTotItems: rollup.totItems,
      soDeliveredItems: rollup.deliveredItems,
      soFulfilStatus: rollup.fulfilStatus,
      soModifiedOn: now,
      soModifiedBy: actor,
    };
    // A still-open order keeps whatever it was (DRAFT / CONFIRMED): only a
    // settled one has a header status the lines can dictate. Note the
    // vocabularies differ — ck_so_status has no DELIVERED and
    // ck_soi_line_status has no COMPLETED.
    const soStatus = rollup.headerStatus ?? existing.soStatus;
    if (rollup.headerStatus) {
      headerChanges.soStatus = rollup.headerStatus;
    }
    // Settled → no longer on delivery hold (the same write as a desk release).
    const holdRelease = rollup.headerStatus
      ? finishedOrderHoldRelease(
          existing,
          rollup.headerStatus,
          rollup.headerStatus === SALE_ORDER_STATUS_CANCELLED ? 'cancelled' : 'closed',
          actor,
          now,
        )
      : null;
    if (holdRelease) {
      Object.assign(headerChanges, holdRelease.data);
    }
    // so_completed_on means completed, not closed: a cancelled order's
    // timestamp is the status trail's row, not this column. Only set once.
    if (rollup.fulfilStatus === SALE_ORDER_FULFIL_COMPLETED && !existing.soCompletedOn) {
      headerChanges.soCompletedOn = now;
    }
    const result = await tx.saleOrder.updateMany({
      where: {
        soId: existing.soId,
        soAccYear: srcAccYear,
        // Re-asserted rather than trusted from the read above: a concurrent
        // delete between the two is what this catches.
        soIsDeleted: false,
      },
      data: headerChanges,
    });
    if (result.count === 0) {
      throwSalesNotFound<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Order not found',
        'srcDocId',
        `No active order found with id ${existing.soId} in accounting year ${srcAccYear}`,
        SALES_ERROR_CODES.NOT_FOUND,
      );
    }
    // Only a real status MOVE is a step in the trail, the same rule the
    // quotation module follows: a call that cancels nothing, or one that
    // leaves an already-partial order partial, has nothing to say here. What
    // changed field by field is audit.audit_log's job.
    if (soStatus !== existing.soStatus) {
      await this.logStatusStep(
        tx,
        existing,
        {
          event: TxnStatusEvent.CANCELLED,
          fromStatus: existing.soStatus,
          toStatus: soStatus,
          remarks: cancelReason,
        },
        actor,
        now,
      );
    }
    if (holdRelease) {
      await this.logStatusStep(
        tx,
        existing,
        {
          event: TxnStatusEvent.DELIVERY_RELEASED,
          fromStatus: soStatus,
          toStatus: soStatus,
          remarks: holdRelease.remarks,
        },
        actor,
        now,
      );
    }
    const originalRecord = auditRecordOf(this.toPayload(existing));
    const modifiedRecord = auditRecordOf(
      this.toPayload({ ...existing, ...headerChanges } as SaleOrder),
    );
    await this.auditLogService.logEntityChange(
      {
        action: 'cancel',
        tableName: SALE_ORDER_TABLE_NAME,
        screenName: SALE_ORDER_AUDIT_SCREEN_NAME,
        screenType: 'transaction',
        pk: existing.soId,
        displayName: existing.soOrderRefno || existing.soId,
        originalRecord,
        modifiedRecord,
        userId: actor,
        notes: targetLineId
          ? `Order line cancelled (${cancelledLines.length})`
          : `Order open lines cancelled (${cancelledLines.length})`,
      },
      tx,
    );
    // The advance posting is deliberately NOT touched. The order is not being
    // deleted and its receipt in accounts.acc_voucher_header is a real one, so
    // deleteOrderAdvancePosting would be wrong here. Nothing touches it later
    // either: a CANCELLED order is not saved again (409 SALES_DOC_CANCELLED,
    // assertSaleOrderNotTerminal) and no save writes CANCELLED (2026-11-10),
    // so syncOrderAdvancePosting never meets this order cancelled and its
    // receipt stays as it is. What a cancel should do to the receipt is a
    // separate, planned job. The advance guard above keeps that safe meanwhile:
    // the header can only reach CANCELLED here when no advance is held.
    return {
      soId: existing.soId,
      soAccYear: existing.soAccYear,
      soStatus,
      soFulfilStatus: rollup.fulfilStatus,
      cancelledLines: cancelledLines.length,
      cancelledQty: roundQty(
        cancelledLines.reduce((total, line) => total.plus(dec(line.soiCancelledQty)), ZERO),
      ).toNumber(),
      soCancelledAmt: rollup.cancelledAmt.toNumber(),
      soPendingAmt: rollup.pendingAmt.toNumber(),
      lines: cancelledLines,
    };
  }
  /**
   * so_pending_amt / so_cancelled_amt / so_billed_amt as the given lines stand,
   * by the SAME pro-rata roll-up (summariseOrderLines) the bill recompute and
   * the line cancel write. Before 2026-11-10 only those two paths wrote them,
   * so an order nobody had billed or cancelled against read so_pending_amt
   * 0.00 with every unit still to deliver: the save took the three from the
   * body (fulfilment caches the Qt screen rightly never sends) and /post did
   * not touch them. Amounts only — the status columns stay with the paths that
   * settle lines, and so_tot_items / so_delivered_items are left as they are.
   *
   * Public because /post (SaleOrderLifecycleService) restates them too.
   */
  orderAmountsOf(lines: readonly SaleOrderItem[]): SaleOrderAmounts {
    const rollup = this.summariseOrderLines(
      lines.map((line) => {
        const netQty = roundQty(line.soiNetQty);
        const delivered = roundQty(line.soiDeliveredQty);
        const cancelled = roundQty(line.soiCancelledQty);
        return {
          line,
          netQty,
          delivered,
          cancelled,
          // soi_pending_qty's own GENERATED expression, so the answer does not
          // depend on whether the row in hand was read back with it.
          pending: roundQty(netQty.minus(delivered).minus(cancelled)),
          billedAmt: roundAmount(line.soiBilledAmt),
        };
      }),
    );
    return {
      soPendingAmt: rollup.pendingAmt,
      soCancelledAmt: rollup.cancelledAmt,
      soBilledAmt: rollup.billedAmt,
    };
  }
  // Writes orderAmountsOf back onto the header when it differs, in the same
  // spirit as restateAdvanceRollups: whatever the body stated for the three
  // caches is replaced by what the lines say.
  private async restateOrderAmounts(
    tx: SaleOrderWriteClient,
    order: SaleOrder,
    lines: readonly SaleOrderItem[],
  ): Promise<SaleOrder> {
    const amounts = this.orderAmountsOf(lines);
    if (
      amounts.soPendingAmt.equals(roundAmount(order.soPendingAmt)) &&
      amounts.soCancelledAmt.equals(roundAmount(order.soCancelledAmt)) &&
      amounts.soBilledAmt.equals(roundAmount(order.soBilledAmt))
    ) {
      return order;
    }
    return tx.saleOrder.update({
      where: { soId_soAccYear: { soId: order.soId, soAccYear: order.soAccYear } },
      data: amounts,
    });
  }
  // The header roll-ups, derived from what the lines will hold once the caller's
  // write has been applied — a cancel, or a bill's recompute. sale_order carries
  // no quantity columns of its own, only line COUNTS and amounts, so the counts
  // are what decide the two status columns and the quantities are summed only to
  // tell a cancelled order from a completed one.
  //
  // Nothing in the DB enforces these: sale_order's CHECK set covers the status
  // vocabularies and the advance equations, and stops there. The invariant is
  // this method's, which is why it is stated in one place.
  //
  // The quantities and the billed amount are passed in rather than read off
  // `line`: both callers hold values the row does not yet carry — the cancel
  // path has moved pending into cancelled, the bill path has just re-summed
  // delivered — and summing the stored column would answer with the state the
  // caller is in the middle of replacing.
  private summariseOrderLines(
    settledLines: {
      line: SaleOrderItem;
      // The BILLABLE quantity — soi_net_qty, the same base soi_pending_qty is
      // generated from — as the line will hold it once the caller's write lands,
      // which is not line.soiNetQty on a line an over-delivery just revised
      // upwards. Left off by the cancel path, which never moves it.
      netQty?: Prisma.Decimal;
      delivered: Prisma.Decimal;
      cancelled: Prisma.Decimal;
      pending: Prisma.Decimal;
      billedAmt: Prisma.Decimal;
    }[],
  ): {
    billedAmt: Prisma.Decimal;
    cancelledAmt: Prisma.Decimal;
    pendingAmt: Prisma.Decimal;
    totItems: number;
    deliveredItems: number;
    fulfilStatus: string;
    headerStatus: string | null;
  } {
    let totalBilledAmt = ZERO;
    let cancelledAmt = ZERO;
    let pendingAmt = ZERO;
    let deliveredItems = 0;
    let deliveredQty = ZERO;
    for (const {
      line,
      netQty: settledQty,
      delivered,
      cancelled,
      pending,
      billedAmt,
    } of settledLines) {
      const netQty = settledQty ?? roundQty(line.soiNetQty);
      // soi_net_amt is the only line-level money covering the whole line (after
      // discount, tax and the per-line charges), so the cancelled / pending
      // split is taken pro-rata from it. A zero-quantity line contributes
      // nothing rather than dividing by zero.
      //
      // The share is NOT rounded per line: it is a ratio, not money, and the
      // sum it feeds is rounded once at the end. Rounding each line's share
      // would lose or invent paise across a long order.
      const unitShare = netQty.greaterThan(0) ? dec(line.soiNetAmt).div(netQty) : ZERO;
      cancelledAmt = cancelledAmt.plus(cancelled.times(unitShare));
      pendingAmt = pendingAmt.plus(pending.times(unitShare));
      // soi_billed_amt is a maintained cache, so it is summed as-is rather than
      // re-derived from soi_delivered_qty: a bill that priced differently from
      // the order must not be silently overwritten with the order's own rate.
      totalBilledAmt = totalBilledAmt.plus(billedAmt);
      deliveredQty = deliveredQty.plus(delivered);
      // so_delivered_items counts every SETTLED line — soi_line_status
      // DELIVERED or CANCELLED — not only the ones that shipped. A line the
      // customer withdrew has nothing more to come off it, so counting it is
      // what lets the order below reach COMPLETED instead of sitting at PARTIAL
      // waiting on a quantity nobody is ever going to deliver. A part-delivered
      // line is PARTIAL, not settled, and so counts for nothing here.
      const lineStatus = this.deriveLineStatus(netQty, delivered, cancelled);
      if (lineStatus === SALE_ORDER_LINE_DELIVERED || lineStatus === SALE_ORDER_LINE_CANCELLED) {
        deliveredItems += 1;
      }
    }
    return {
      billedAmt: roundAmount(totalBilledAmt),
      cancelledAmt: roundAmount(cancelledAmt),
      pendingAmt: roundAmount(pendingAmt),
      totItems: settledLines.length,
      deliveredItems,
      ...this.deriveOrderStatus(settledLines.length, deliveredItems, deliveredQty),
    };
  }
  // soi_line_status as the DB generates it (migration 20260814060000), computed
  // on the quantities the row is ABOUT to hold. Reading the stored column here
  // would answer with the state the caller is in the middle of replacing, and
  // the roll-up above has to count the lines before the write, not after it —
  // so this CASE is the mirror of that one and the two must move together.
  //
  // The branch ORDER is the whole definition:
  //   nothing billable ........... PENDING   (a zero line is not cancelled)
  //   nothing left, none billed .. CANCELLED (the line was withdrawn whole)
  //   nothing left ............... DELIVERED
  //   something settled .......... PARTIAL
  //   otherwise .................. PENDING
  //
  // roundQty, not an epsilon comparison: the generated column rounds to 3 dp
  // and tests the result against zero, so rounding the same way is exact rather
  // than approximately right.
  private deriveLineStatus(
    netQty: Prisma.Decimal,
    delivered: Prisma.Decimal,
    cancelled: Prisma.Decimal,
  ): SaleOrderLineStatus {
    const pending = roundQty(netQty.minus(delivered).minus(cancelled));
    if (roundQty(netQty).lessThanOrEqualTo(0)) {
      return SALE_ORDER_LINE_PENDING;
    }
    if (pending.lessThanOrEqualTo(0)) {
      return roundQty(delivered).lessThanOrEqualTo(0)
        ? SALE_ORDER_LINE_CANCELLED
        : SALE_ORDER_LINE_DELIVERED;
    }
    if (roundQty(delivered.plus(cancelled)).greaterThan(0)) {
      return SALE_ORDER_LINE_PARTIAL;
    }
    return SALE_ORDER_LINE_PENDING;
  }
  // ck_so_fulfil_status: PENDING / PARTIAL / COMPLETED / CANCELLED, decided by
  // the LINE COUNTS — so_delivered_items against so_tot_items — so the header
  // says the same thing the line list shows: every line settled is COMPLETED,
  // some of them settled is PARTIAL, none of them is PENDING. A line with
  // quantity still to come is not settled, and that is what holds an order short
  // of COMPLETED.
  //
  // headerStatus is null when the order is still open, meaning "leave so_status
  // alone" — a DRAFT that still has lines to deliver is not something a cancel
  // of some other line should promote.
  private deriveOrderStatus(
    totItems: number,
    deliveredItems: number,
    deliveredQty: Prisma.Decimal,
  ): { fulfilStatus: string; headerStatus: string | null } {
    const delivered = roundQty(deliveredQty).greaterThan(0);
    if (deliveredItems >= totItems) {
      // Every line settled — including the degenerate empty order, which has
      // nothing left to settle either.
      //
      // The count alone cannot tell a completed order from a cancelled one:
      // both close every line. The quantity is what picks between them, and it
      // has to stay that way — cancelOrderOpenLines refuses to leave an order
      // holding an unsettled advance in CANCELLED, and reads this status to
      // know.
      if (!delivered) {
        return {
          fulfilStatus: SALE_ORDER_FULFIL_CANCELLED,
          headerStatus: SALE_ORDER_STATUS_CANCELLED,
        };
      }
      // Delivered whole, or part delivered with the remainder written off:
      // either way there is nothing outstanding, so the order is done.
      return {
        fulfilStatus: SALE_ORDER_FULFIL_COMPLETED,
        headerStatus: SALE_ORDER_FULFIL_COMPLETED,
      };
    }
    // Some lines settled, some still open. `delivered` is tested as well as the
    // count because a PART delivered line is not settled and so counts for
    // nothing above — and an order that has shipped something is not PENDING.
    if (deliveredItems > 0 || delivered) {
      return { fulfilStatus: SALE_ORDER_FULFIL_PARTIAL, headerStatus: null };
    }
    return { fulfilStatus: SALE_ORDER_FULFIL_PENDING, headerStatus: null };
  }
  // Re-derives the fulfilment caches — soi_delivered_qty / soi_billed_amt, and
  // through them the GENERATED soi_pending_qty / soi_line_status, then the header
  // roll-ups — from the bills standing against the order. The sale-bill module calls this inside its own
  // save / delete transaction, once its lines are written, handing over every
  // order line the bill touches: the ones it points at NOW plus the ones it
  // pointed at BEFORE the save, because a line the payload drops or repoints has
  // to give the abandoned order line its quantity back.
  //
  // RECOMPUTED, never incremented. sale_bill_item is the truth (the comment on
  // soi_delivered_qty says so), so every affected line is re-summed from
  // scratch. That is what makes the call idempotent — a repeat save, a re-post,
  // a retried transaction all land on the same numbers — and it repairs caches
  // that were whatever the client last posted, which until now is all they were.
  //
  // Only a POSTED bill counts. A draft is still being keyed and may never become
  // a document; taking a bill out of POSTED, cancelling it or deleting it
  // releases its quantity back into soi_pending_qty on the very next call.
  //
  // soi_cancelled_qty is deliberately untouched: writing off what a customer no
  // longer wants is the cancel endpoint's decision, not a bill's. This method
  // only ever moves quantity between delivered and pending — with one exception,
  // an over-delivery, which raises soi_order_qty; see the settlement below.
  //
  // References come at two grains, and both end up at the same place. A bill
  // line carries the order LINE's own id in sbi_src_doc_id, which addresses one
  // sale_order_item row by itself; the bill HEADER carries the ORDER's id in
  // sb_src_doc_id, which names no line and asks only for the order to be
  // re-derived. resolveOrderRefs turns either into the same (order, line number)
  // pair, so a bill that fills in only its header still leaves the order's
  // status telling the truth.
  async syncOrderFulfilment(
    tx: Prisma.TransactionClient,
    request: {
      refs: SaleOrderLineRef[];
      // The REOPENED step's remark when a COMPLETED order gets quantity back
      // (e.g. "Reopened: bill BIL/0040 cancelled"); a generic one otherwise.
      reopenRemark?: string;
    },
    actor: string,
    now: Date,
  ): Promise<SaleOrderFulfilmentResult[]> {
    if (request.refs.length === 0) {
      return [];
    }
    const targets = await this.resolveOrderRefs(tx, request.refs);
    const results: SaleOrderFulfilmentResult[] = [];
    for (const order of targets) {
      const result = await this.syncOneOrderFulfilment(
        tx,
        order,
        actor,
        now,
        request.reopenRemark,
      );
      if (result) {
        results.push(result);
      }
    }
    return results;
  }
  // Every reference the calling document made, resolved to the orders they
  // actually name and grouped one entry per order — so a bill that points at
  // four lines of one order recomputes it once, and a header reference collapses
  // into that same recompute rather than adding a second.
  //
  // srcDocId is looked up as an ORDER id and as an order LINE id, the pair of
  // grains PUT /cancel-lines already accepts on the same tuple. Both lookups run
  // as one `in` read per accounting year rather than a pair per reference: a
  // bill converting a twenty-line order would otherwise pay forty round trips to
  // learn what two tell it.
  //
  // Deliberately BEFORE the per-order FOR UPDATE lock, because it is only a
  // mapping from ids to orders. Which line each reference stands on is read under
  // that lock: a line deleted before it is the unknown-line 400 below — a
  // rejection, never a wrong number — unless the document already held it.
  private async resolveOrderRefs(
    tx: Prisma.TransactionClient,
    refs: SaleOrderLineRef[],
  ): Promise<OrderFulfilmentTarget[]> {
    // sale_order and sale_order_item are both partitioned by the accounting
    // year, so the reads are grouped by it: one partition each, never a scan
    // across every year the database holds.
    const byYear = new Map<string, SaleOrderLineRef[]>();
    for (const ref of refs) {
      const forYear = byYear.get(ref.srcAccYear) ?? [];
      forYear.push(ref);
      byYear.set(ref.srcAccYear, forYear);
    }
    const byOrder = new Map<string, OrderFulfilmentTarget>();
    const addressOf = (ref: SaleOrderLineRef) =>
      [ref.srcAccYear, ref.srcDocId, ref.soiId ?? '', ref.soLineNo ?? ''].join('|');
    const heldAddresses = new Set(refs.filter((ref) => ref.held).map(addressOf));
    for (const [srcAccYear, yearRefs] of byYear) {
      const srcDocIds = [...new Set(yearRefs.map((ref) => ref.srcDocId))];
      const lineIds = [
        ...new Set([...srcDocIds, ...yearRefs.flatMap((ref) => (ref.soiId ? [ref.soiId] : []))]),
      ];
      const [orders, orderLines] = await Promise.all([
        tx.saleOrder.findMany({
          where: { soId: { in: srcDocIds }, soAccYear: srcAccYear, soIsDeleted: false },
          select: { soId: true },
        }),
        // Deleted lines too, for the documents that held them before. A new
        // reference in srcDocId to one is not addressable, as ever.
        tx.saleOrderItem.findMany({
          where: { soiId: { in: lineIds }, soiAccYear: srcAccYear },
          select: { soiId: true, soiOrderId: true, soiLineNo: true, soiIsDeleted: true },
        }),
      ]);
      const orderIds = new Set(orders.map((order) => order.soId));
      const lineById = new Map(orderLines.map((line) => [line.soiId, line]));
      for (const ref of yearRefs) {
        // The line grain first: an id that is an order line is one, and no uuid
        // is ever both.
        const held = heldAddresses.has(addressOf(ref));
        const byDocId = lineById.get(ref.srcDocId);
        const line = byDocId?.soiIsDeleted && !held ? undefined : byDocId;
        const soId = line ? line.soiOrderId : orderIds.has(ref.srcDocId) ? ref.srcDocId : null;
        // The order itself is gone (only a draft can be deleted): nothing on it
        // to give back to.
        if (soId === null && held) {
          continue;
        }
        // A 400, not a 404, and for the same reason the unknown-line rejection
        // below is one: the document being saved is the BILL, and a reference on
        // its payload that addresses no order is a bad field on that payload,
        // not a missing bill. Answered as a 404 this was indistinguishable in
        // the access log from an unrouted POST /bills/create, which is exactly
        // how it was first misread.
        if (soId === null) {
          throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>('Order not found', [
            {
              field: ref.fields.docId,
              message:
                `No active order or order line found with id ${ref.srcDocId} in accounting ` +
                `year ${srcAccYear}. ${ref.fields.docId} takes the sale order LINE's soi_id ` +
                `(or the order's so_id with ${ref.fields.lineNo ?? 'a line number'}), and ` +
                `${ref.fields.accYear} takes that order's OWN accounting year, not the bill's.`,
              code: SALES_ERROR_CODES.NOT_FOUND,
            },
          ]);
        }
        const own = line ?? (ref.soiId ? lineById.get(ref.soiId) : undefined);
        const soiId = own && own.soiOrderId === soId ? own.soiId : null;
        const lineNo = line ? line.soiLineNo : ref.soLineNo;
        const key = `${soId}|${srcAccYear}`;
        const entry = byOrder.get(key) ?? {
          soId,
          soAccYear: srcAccYear,
          lines: [],
          held: true,
          // Whichever reference reached this order first words a rejection about
          // the order itself; either one is true, and the first is the one the
          // caller listed first.
          fields: ref.fields,
          lineNoField: null,
        };
        entry.held &&= held;
        if (soiId !== null || lineNo !== null) {
          entry.lines.push({ soiId, lineNo, held, draft: ref.draft === true });
          // Only a reference that named a line can produce an unknown-line
          // rejection, so that message is worded from a reference that has one.
          entry.lineNoField = entry.lineNoField ?? ref.fields.lineNo ?? null;
        }
        byOrder.set(key, entry);
      }
    }
    // so_id order, as lockSourceOrders: the callers lock the orders one by one in this order.
    return [...byOrder.values()].sort((a, b) => (a.soId < b.soId ? -1 : a.soId > b.soId ? 1 : 0));
  }
  private async syncOneOrderFulfilment(
    tx: Prisma.TransactionClient,
    target: OrderFulfilmentTarget,
    actor: string,
    now: Date,
    reopenRemark?: string,
  ): Promise<SaleOrderFulfilmentResult | null> {
    const { soId, soAccYear, fields } = target;
    // Serialises concurrent recomputes of ONE order, and is taken before
    // anything is read. Two bills posted against the same order line in
    // overlapping transactions would otherwise each re-sum sale_bill_item
    // without seeing the other's uncommitted line, and whichever committed
    // second would write a delivered total that silently misses the first.
    // Holding the header row makes the second wait; by the time it reads, READ
    // COMMITTED gives its statement a snapshot that already includes the first.
    //
    // A bill racing PUT /cancel-lines is a different story and is deliberately
    // left to the database: that one ends in a ck_soi_qty_balance violation, so
    // the losing transaction rolls back with an error rather than committing a
    // wrong number.
    await tx.$queryRaw`
      SELECT so_id
        FROM sales.sale_order
       WHERE so_id = ${soId}::uuid
         AND so_acc_year = ${soAccYear}::bpchar
         FOR UPDATE`;
    const order = await tx.saleOrder.findFirst({
      where: { soId, soAccYear, soIsDeleted: false },
    });
    // Reachable two ways, and a 400 for both. Either the order was soft-deleted
    // in the window between resolveOrderRefs and this lock, or the reference
    // arrived at a LINE whose parent order is already deleted — resolveOrderRefs
    // filters deleted lines but reads soi_order_id straight off a live one. Both
    // are the payload naming an order that cannot be billed, same as above. A
    // document that only gives back to it has nothing to give back to.
    if (!order && target.held) {
      return null;
    }
    if (!order) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>('Order not found', [
        {
          field: fields.docId,
          message: `No active order found with id ${soId} in accounting year ${soAccYear}`,
          code: SALES_ERROR_CODES.NOT_FOUND,
        },
      ]);
    }
    // Every line, not just the referenced ones: the header roll-up below needs
    // the lines this call does NOT touch just as much as the ones it does. The
    // deleted ones are read to tell a bill that stands on one of them from a
    // bill of the line that has its number now; they are never in the roll-up.
    const everyLine = await tx.saleOrderItem.findMany({
      where: {
        soiOrderId: soId,
        // sale_order_item is partitioned by soi_acc_year like its header, so the
        // year keeps the read on one partition.
        soiAccYear: soAccYear,
      },
      orderBy: [{ soiLineNo: 'asc' }, { soiModifiedOn: 'asc' }],
    });
    const lines = everyLine.filter((line) => !line.soiIsDeleted);
    // Which line each reference stands on. One that is not on the order is the
    // caller's mistake, not an empty recompute: answering 200 would leave the
    // operator looking at a bill that says it delivered an order which never
    // moved. A HELD reference is not refused: its deleted line is settled on its
    // own (droppedLines), and the order does not get the quantity back.
    const named = new Set<string>();
    const droppedLines = new Map<string, SaleOrderItem>();
    const unknownLineNos = new Set<number>();
    let passedOver = false;
    for (const at of target.lines) {
      const line = orderLineOf(everyLine, { soiId: at.soiId, lineNo: at.lineNo });
      if (line && !line.soiIsDeleted) {
        named.add(line.soiId);
      } else if (line && at.draft && !at.held && line.soiId === at.soiId) {
        passedOver = true;
      } else if (!at.held) {
        unknownLineNos.add(at.lineNo ?? line?.soiLineNo ?? 0);
      } else if (line) {
        droppedLines.set(line.soiId, line);
      }
    }
    if (unknownLineNos.size > 0) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>('Unknown order line', [
        {
          // Non-null wherever this can fire: a line number only ever reached
          // the target from a reference that carries the column it came out of.
          field: target.lineNoField ?? fields.docId,
          message:
            `Order ${order.soOrderRefno || soId} has no active line numbered ` +
            [...unknownLineNos].sort((left, right) => left - right).join(', '),
          code: SALES_ERROR_CODES.LINE_NOT_FOUND,
        },
      ]);
    }
    // Everything billed against this order, from every POSTED bill in ANY
    // accounting year — an order taken in one year is routinely billed in the
    // next — which is why this filters on sbi_src_doc_year (the ORDER's year)
    // and not on the bill line's own partition key. The relation filter is what
    // keeps a draft, a cancelled and a deleted bill out of the sum.
    //
    // Both grains are swept up in one read: bill lines that stored a soi_id and
    // bill lines (or headers) that stored the so_id. A bill written before the
    // line grain existed and one written after it therefore sum together, which
    // is what stops an order's delivered quantity depending on which client
    // keyed which delivery.
    const lineIds = everyLine.map((line) => line.soiId);
    const billedItems = await tx.saleBillItem.findMany({
      where: {
        sbiSrcDocType: SALE_ORDER_SRC_DOC_TYPE,
        sbiSrcDocId: { in: [soId, ...lineIds] },
        sbiSrcDocYear: soAccYear,
        sbiIsDeleted: false,
        bill: { sbStatus: BILL_STATUS_POSTED, sbIsDeleted: false },
      },
      select: {
        sbiSrcItemId: true,
        sbiSrcDocId: true,
        sbiSrcDocLineNo: true,
        sbiNetQty: true,
        sbiNetAmt: true,
      },
    });
    // Summed per ORDER line, not per bill line: one order line routinely becomes
    // several bill lines — a batch split within one bill, or a part delivery
    // spread across several. By the line's id where the bill line has one, else
    // by its number (orderLineOf). sbi_net_qty, not sbi_bill_qty: the quantity in
    // the order line's own terms — what soi_delivered_qty and soi_net_qty are
    // counted in — after the bill line has resolved its case / length / pack.
    // In Decimal: a twenty-bill order accumulating in float64 lands a fraction
    // off the quantity its own bills say went out.
    const billedByLine = billedByOrderLine(billedItems, everyLine);
    // User 2026-11-17 — the POSTED challans taken from these lines draw them
    // down too, less what their POSTED DC returns took back (order-challan-draws).
    const challanByLineNo = await challanDrawsOf(tx, soAccYear, lines);
    const settle = (line: SaleOrderItem, wanted: boolean, viaChallans?: ChallanDraw) => {
      const stored = {
        line,
        netQty: roundQty(line.soiNetQty),
        delivered: roundQty(line.soiDeliveredQty),
        cancelled: roundQty(line.soiCancelledQty),
        pending: roundQty(line.soiPendingQty),
        billedAmt: roundAmount(line.soiBilledAmt),
        changed: false,
      };
      // Recomputed for the lines this call was handed AND for any line that
      // still carries billed quantity. The second set is what hands a line its
      // quantity back when the bill that consumed it is edited to point
      // elsewhere. Every other line keeps exactly what it holds — a quantity
      // cancelled by hand is not this method's to reinterpret.
      if (
        !wanted &&
        !billedByLine.has(line.soiId) &&
        !viaChallans
      ) {
        return stored;
      }
      const billed = billedByLine.get(line.soiId) ?? { qty: ZERO, amt: ZERO };
      // Delivered = what the line's own bills took + what its challans took,
      // net of their returns (user 11-17). Billed = the line's own bills'
      // money + the money of the bills of its challans (user 11-17; a
      // challan itself bills nothing, and each bill line is read once).
      const delivered = roundQty(billed.qty.plus(viaChallans?.qty ?? ZERO));
      const billedAmt = roundAmount(billed.amt.plus(viaChallans?.billedAmt ?? ZERO));
      const cancelled = stored.cancelled;
      // soi_pending_qty is GENERATED as net − delivered − cancelled, so pending
      // is not written and not decided here: this mirrors the DB's expression
      // only to know what the row will hold, which the header roll-up needs
      // before the write returns.
      let netQty = stored.netQty;
      let pending = roundQty(netQty.minus(delivered).minus(cancelled));
      // Below zero is below zero: with Decimal there is no noise to allow for,
      // so any negative pending is a real over-delivery.
      if (pending.isNegative()) {
        // More went out than the line ever had to give — the customer took the
        // extra at the counter, or the order was keyed short. The bill is the
        // record of what physically moved, so the LINE is revised up to it rather
        // than the delivery being refused: soi_net_qty becomes what is settled
        // and nothing is left pending. Only ever upwards, and only from a bill
        // that over-delivers; a bill for LESS than the line carried leaves the
        // shortfall sitting in soi_pending_qty, which is what a part delivery is.
        //
        // soi_order_qty is deliberately not touched: it is what the customer
        // asked for, in the unit they asked for it in, and no longer takes part
        // in the fulfilment identity. Without this the generated pending would go
        // negative and ck_soi_qty_signs would refuse the write.
        netQty = roundQty(delivered.plus(cancelled));
        pending = ZERO;
      }
      return {
        line,
        netQty,
        delivered,
        cancelled,
        pending,
        billedAmt,
        // The three written columns are what decide the two generated ones, so
        // comparing them is the whole test: a line whose net / delivered / billed
        // amount all still stand cannot have a stale pending or status either.
        // Each side is already at its column's scale, so this is equality and
        // not a tolerance.
        changed:
          !netQty.equals(stored.netQty) ||
          !delivered.equals(stored.delivered) ||
          !billedAmt.equals(stored.billedAmt),
      };
    };
    const settledLines = lines.map((line) =>
      settle(line, named.has(line.soiId), challanByLineNo.get(line.soiLineNo)),
    );
    // A deleted line whose bill is cancelled or amended: its own figures follow
    // the bill (delivered back to 0), and it stays deleted. It is in no total of
    // the order, so the order's quantity, amounts and status do not move.
    const settledDropped: typeof settledLines = [];
    for (const line of droppedLines.values()) {
      const draws = await challanDrawsOf(tx, soAccYear, [line]);
      settledDropped.push(settle(line, true, draws.get(line.soiLineNo)));
    }
    const fulfilledLines: SaleOrderFulfilledLine[] = [];
    for (const settled of [...settledLines, ...settledDropped]) {
      if (!settled.changed) {
        continue;
      }
      const { line } = settled;
      const updated = await tx.saleOrderItem.update({
        where: { soiId_soiAccYear: { soiId: line.soiId, soiAccYear: line.soiAccYear } },
        data: {
          // Unchanged on all but an over-delivered line, and sent every time
          // regardless: it is the base soi_pending_qty is generated from, so it
          // belongs in the same statement as the delivered quantity it is
          // balanced against — the row the CHECK sees is the finished one.
          soiNetQty: settled.netQty,
          soiDeliveredQty: settled.delivered,
          soiBilledAmt: settled.billedAmt,
          soiModifiedOn: now,
          soiModifiedBy: actor,
        },
      });
      await this.auditLogService.logEntityChange(
        {
          action: 'update',
          tableName: SALE_ORDER_ITEM_TABLE_NAME,
          screenName: SALE_ORDER_AUDIT_SCREEN_NAME,
          screenType: 'transaction',
          pk: line.soiId,
          displayName: `${order.soOrderRefno || order.soId} #${line.soiLineNo}`,
          originalRecord: this.toItemPayload(line),
          modifiedRecord: this.toItemPayload(updated),
          userId: actor,
          notes: line.soiIsDeleted
            ? 'Deleted order line: its delivered quantity follows its bill, the order is unchanged'
            : 'Order line fulfilment recomputed from its bills and challans',
        },
        tx,
      );
      if (line.soiIsDeleted) {
        continue;
      }
      // The payload is JSON, so the Decimals become numbers HERE and nowhere
      // earlier: at each column's own scale that conversion is exact.
      fulfilledLines.push({
        soiId: line.soiId,
        soiLineNo: line.soiLineNo,
        soiNetQty: settled.netQty.toNumber(),
        soiDeliveredQty: settled.delivered.toNumber(),
        soiCancelledQty: settled.cancelled.toNumber(),
        // The two generated columns come off the row the write returned, not off
        // the prediction above: what the caller is told is what the DB derived.
        soiPendingQty: dec(updated.soiPendingQty).toNumber(),
        soiBilledAmt: settled.billedAmt.toNumber(),
        soiLineStatus: updated.soiLineStatus,
      });
    }
    // An order with no line left (all deleted) has nothing to say about itself.
    if (lines.length === 0 && (droppedLines.size > 0 || passedOver)) {
      return {
        soId,
        soAccYear,
        soStatus: order.soStatus,
        soFulfilStatus: order.soFulfilStatus,
        lines: [],
      };
    }
    const rollup = this.summariseOrderLines(settledLines);
    // A still-open order keeps whatever it was (DRAFT / CONFIRMED): only a
    // settled one has a header status its lines can dictate — with one
    // exception, the REOPEN (user 2026-11-10). A COMPLETED order whose bills no
    // longer deliver all of it (a bill cancelled, deleted or amended down after
    // the rest was closed) has pending quantity again, so it is open again, and
    // ALWAYS as CONFIRMED, like every other open order (user 2026-11-10): what
    // is still delivered shows in so_fulfil_status (PARTIAL / PENDING, off the
    // lines), never in so_status. The reopened quantity is NOT re-reserved: the
    // close released the order's reservations and only a bill cancel's give-back
    // to a fully consumed row restores any (re-reserving is on the backlog).
    // Only COMPLETED reopens — a CANCELLED order is final (and never had
    // anything delivered: a cancel with deliveries ends COMPLETED), and CLOSED /
    // EXPIRED are not this method's to undo; their lines take the quantity back
    // as pending, which no bill, challan or desk can draw on while the header
    // stays shut.
    const reopenStatus: string | null =
      rollup.headerStatus === null && order.soStatus === SALE_ORDER_FULFIL_COMPLETED
        ? SALE_ORDER_STATUS_CONFIRMED
        : null;
    const soStatus = rollup.headerStatus ?? reopenStatus ?? order.soStatus;
    // The header is only rewritten when it has something new to say. A draft
    // bill saved over and over against the same order reaches here every time,
    // and must not leave an audit row and a bumped so_modified_on each time.
    const headerChanged =
      fulfilledLines.length > 0 ||
      !rollup.billedAmt.equals(roundAmount(order.soBilledAmt)) ||
      !rollup.cancelledAmt.equals(roundAmount(order.soCancelledAmt)) ||
      !rollup.pendingAmt.equals(roundAmount(order.soPendingAmt)) ||
      rollup.totItems !== order.soTotItems ||
      rollup.deliveredItems !== order.soDeliveredItems ||
      rollup.fulfilStatus !== order.soFulfilStatus ||
      soStatus !== order.soStatus;
    if (!headerChanged) {
      return {
        soId,
        soAccYear,
        soStatus: order.soStatus,
        soFulfilStatus: order.soFulfilStatus,
        lines: [],
      };
    }
    const headerChanges: Prisma.SaleOrderUncheckedUpdateInput = {
      soBilledAmt: rollup.billedAmt,
      soCancelledAmt: rollup.cancelledAmt,
      soPendingAmt: rollup.pendingAmt,
      soTotItems: rollup.totItems,
      soDeliveredItems: rollup.deliveredItems,
      soFulfilStatus: rollup.fulfilStatus,
      soModifiedOn: now,
      soModifiedBy: actor,
    };
    if (rollup.headerStatus) {
      headerChanges.soStatus = rollup.headerStatus;
    } else if (reopenStatus) {
      headerChanges.soStatus = reopenStatus;
      // Not completed any more; the next completion stamps its own date.
      headerChanges.soCompletedOn = null;
    }
    // Settled by its bills → no longer on delivery hold (a held order is not
    // billed, so this is the safety net, not the flow). A reopen leaves the
    // hold alone: the order was released when it finished, so it reopens
    // un-held.
    const holdRelease = rollup.headerStatus
      ? finishedOrderHoldRelease(
          order,
          rollup.headerStatus,
          rollup.headerStatus === SALE_ORDER_STATUS_CANCELLED ? 'cancelled' : 'completed',
          actor,
          now,
        )
      : null;
    if (holdRelease) {
      Object.assign(headerChanges, holdRelease.data);
    }
    // so_completed_on means completed, not closed, and is only ever set once —
    // the same rule the cancel path follows.
    if (rollup.fulfilStatus === SALE_ORDER_FULFIL_COMPLETED && !order.soCompletedOn) {
      headerChanges.soCompletedOn = now;
    }
    const result = await tx.saleOrder.updateMany({
      where: {
        soId,
        soAccYear,
        // Re-asserted rather than trusted from the read above: a concurrent
        // delete between the two is what this catches.
        soIsDeleted: false,
      },
      data: headerChanges,
    });
    if (result.count === 0) {
      throwSalesNotFound<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Order not found',
        fields.docId,
        `No active order found with id ${soId} in accounting year ${soAccYear}`,
        SALES_ERROR_CODES.NOT_FOUND,
      );
    }
    // Only a real status MOVE is a step in the trail — an edit that leaves the
    // order PARTIAL has nothing to say here. What changed field by field is
    // audit.audit_log's job.
    if (soStatus !== order.soStatus) {
      await this.logStatusStep(
        tx,
        order,
        {
          // The chain's own word for it: the order became the next document.
          // A recompute that RETIRES a bill can move the status back the other
          // way; that is the same fact read in reverse and carries the same
          // event, with the remark saying which direction it went.
          event: reopenStatus
            ? TxnStatusEvent.REOPENED
            : soStatus === SALE_ORDER_STATUS_CANCELLED
              ? TxnStatusEvent.CANCELLED
              : TxnStatusEvent.CONVERTED,
          fromStatus: order.soStatus,
          toStatus: soStatus,
          remarks: reopenStatus
            ? (reopenRemark ?? SALE_ORDER_REOPEN_REMARK)
            : SALE_ORDER_FULFIL_STATUS_REMARK,
        },
        actor,
        now,
      );
    }
    if (holdRelease) {
      await this.logStatusStep(
        tx,
        order,
        {
          event: TxnStatusEvent.DELIVERY_RELEASED,
          fromStatus: soStatus,
          toStatus: soStatus,
          remarks: holdRelease.remarks,
        },
        actor,
        now,
      );
    }
    await this.auditLogService.logEntityChange(
      {
        action: 'update',
        tableName: SALE_ORDER_TABLE_NAME,
        screenName: SALE_ORDER_AUDIT_SCREEN_NAME,
        screenType: 'transaction',
        pk: order.soId,
        displayName: order.soOrderRefno || order.soId,
        originalRecord: auditRecordOf(this.toPayload(order)),
        modifiedRecord: auditRecordOf(this.toPayload({ ...order, ...headerChanges } as SaleOrder)),
        userId: actor,
        notes: `Order fulfilment recomputed from its bills and challans (${fulfilledLines.length} line(s))`,
      },
      tx,
    );
    return {
      soId,
      soAccYear,
      soStatus,
      soFulfilStatus: rollup.fulfilStatus,
      lines: fulfilledLines,
    };
  }
  // One step of the order's history in public.txn_status_log. so_status is only
  // ever the CURRENT state; the trail is the ordered set of moves that got it
  // there. Written inside the caller's transaction, so the step commits with the
  // write that caused it — an order that says CANCELLED with nothing saying who
  // cancelled it is what this prevents.
  private async logStatusStep(
    tx: Prisma.TransactionClient,
    order: SaleOrder,
    step: {
      event: TxnStatusEvent;
      fromStatus: string | null;
      toStatus: string;
      remarks?: string | null;
    },
    actor: string,
    changedOn: Date,
  ): Promise<void> {
    await appendTxnStatusLog(tx, {
      companyId: order.soCompanyId,
      branchId: order.soBranchId,
      tenantId: order.soTenantId,
      // The order's own year, not today's: txn_status_log is partitioned by it,
      // exactly like sale_order.
      accYear: order.soAccYear,
      srcModule: SALE_ORDER_STATUS_SRC_MODULE,
      srcDocType: SALE_ORDER_STATUS_SRC_DOC_TYPE,
      srcDocId: order.soId,
      srcDocRefno: order.soOrderRefno,
      event: step.event,
      fromStatus: step.fromStatus,
      toStatus: step.toStatus,
      changedOn,
      changedBy: actor,
      // ck_tsl_reason_required wants one on a CANCELLED step. sale_order has no
      // cancellation columns to fall back on — the caller's reason is all there
      // is — and the helper substitutes rather than failing the write.
      remarks: step.remarks,
      deviceId: order.soDeviceId,
      sessionId: order.soSessionId,
    });
  }
  private async createOrder(saveOrderDto: SaveSaleOrderDto): Promise<SaleOrderPayload> {
    try {
      return await this.prisma.$transaction((tx) => this.createOrderInTx(tx, saveOrderDto));
    } catch (error: unknown) {
      this.throwIfDuplicate(error);
      throw error;
    }
  }
  /**
   * The create, inside a transaction the CALLER owns. `/sale-orders/create`
   * wraps it in its own; the one-call save-and-confirm (notes 94 B / 106) runs
   * it in the same transaction as the post, so a refusal there rolls the
   * header, the lines AND the number back. Run `prepareSave` first.
   */
  async createOrderInTx(
    tx: Prisma.TransactionClient,
    saveOrderDto: SaveSaleOrderDto,
  ): Promise<SaleOrderPayload> {
    saveOrderDto.soSessionId = await tillSessionIdOrNull(tx, saveOrderDto.soSessionId);
    const normalizedCustName = normalizeRequiredText<SaleOrderErrorDetail, SaleOrderErrorResponse>(
      saveOrderDto.soCustName ?? '',
      'soCustName',
    );
    this.ensureAdvanceRollupsAreConsistent(saveOrderDto, undefined);
    await assertPriceLevelsExist(tx, saveOrderDto);
    const now = new Date();
    // Plan SO-5: the signed-in user's id, as GRN / PI stamp it. The body's
    // soCreatedBy (Qt sends a login name, other callers an id) is ignored.
    const createdBy = this.signedInActor();
    const orderDate = saveOrderDto.soOrderDate ? new Date(saveOrderDto.soOrderDate) : now;
    // Voucher type 4 numbers the document: the running number consumed from
    // accounts.acc_voucher_seq becomes soOrderSlno and its printable form
    // becomes soOrderRefno. Both are server-assigned — the voucher type is
    // AUTO-numbered with manual numbers disallowed, so whatever the client
    // sent for either field is ignored.
    const orderNumber = await allocateVoucherNumber(tx, {
      vchrTypeId: SALE_ORDER_VCHR_TYPE_ID,
      companyId: saveOrderDto.soCompanyId,
      branchId: saveOrderDto.soBranchId,
      accYear: saveOrderDto.soAccYear,
      documentDate: orderDate,
    });
    const data: Prisma.SaleOrderUncheckedCreateInput = {
      soCompanyId: saveOrderDto.soCompanyId,
      soBranchId: saveOrderDto.soBranchId,
      soTenantId: saveOrderDto.soTenantId,
      soAccYear: saveOrderDto.soAccYear,
      soDeviceId: saveOrderDto.soDeviceId,
      soPriceLevel: saveOrderDto.soPriceLevel,
      soOrderSlno: orderNumber.lastNo,
      soOrderRefno: orderNumber.refno,
      soOrderDate: orderDate,
      soCustId: saveOrderDto.soCustId,
      soCustName: normalizedCustName,
      soUserId: saveOrderDto.soUserId,
      soCreatedOn: now,
      soCreatedBy: createdBy,
      // Always DRAFT, whatever the body says: the one-call confirm
      // (saveAndPost) moves it to CONFIRMED through /post's own path, and no
      // save may give birth to a CANCELLED / COMPLETED order.
      soStatus: 'DRAFT',
    };
    this.applyOptionalFields(data, saveOrderDto);
    data.soCustName = normalizedCustName;
    data.soOrderDate = orderDate;
    // The balance roll-up is derived when the payload does not carry it —
    // see ensureAdvanceRollupsAreConsistent.
    if (saveOrderDto.soAdvanceBalanceAmt === undefined) {
      data.soAdvanceBalanceAmt = this.deriveAdvanceBalance(saveOrderDto, undefined);
    }
    const created = await tx.saleOrder.create({ data });
    const scope: SaleOrderScope = {
      soId: created.soId,
      soCompanyId: created.soCompanyId,
      soBranchId: created.soBranchId,
      soTenantId: created.soTenantId,
      soAccYear: created.soAccYear,
      soPriceLevel: created.soPriceLevel,
      soOrderSlno: created.soOrderSlno,
      soOrderDate: created.soOrderDate,
      soCustId: created.soCustId,
      soUserId: created.soUserId,
      soSessionId: created.soSessionId,
      soDeviceId: created.soDeviceId,
    };
    const items = await this.syncItems(tx, scope, saveOrderDto.items, createdBy);
    const charges = await this.chargeDetailService.syncDocumentCharges(
      tx,
      this.toChargeScope(scope),
      saveOrderDto.charges,
      createdBy,
      SALE_ORDER_CHARGE_AUDIT,
    );
    const tenders = await this.tenderDetailService.syncDocumentTenders(
      tx,
      this.toTenderScope(scope),
      saveOrderDto.tenders,
      createdBy,
      SALE_ORDER_TENDER_AUDIT,
    );
    // The tendered money is now stored; posting it is what puts it in the
    // ledgers. On create there is never a live receipt, so this always
    // either creates one or does nothing.
    const posting = await this.syncAdvanceVoucher(
      tx,
      created,
      createdBy,
      now,
      matchChequeDetails(saveOrderDto.tenders ?? [], tenders),
    );
    const advanced = await this.restateAdvanceRollups(tx, created, posting, saveOrderDto);
    // so_pending_amt & co. off the lines just written (see orderAmountsOf).
    const restated = await this.restateOrderAmounts(tx, advanced, items);
    // The first row of the order's trail. Every other document logs its
    // birth; orders did not, and a day-end "what is still unposted" walk
    // over txn_status_log could not see a single draft order (§1.10).
    await this.logStatusStep(
      tx,
      restated,
      { event: TxnStatusEvent.CREATED, fromStatus: null, toStatus: restated.soStatus },
      createdBy,
      now,
    );
    const payload = this.toPayload(
      {
        ...restated,
        items,
        charges,
        tenders: await this.withChequeDetails(tx, tenders),
      },
      {
        ...EMPTY_NAME_MAPS,
        actorNameById: await this.resolveActorNames(tx, [restated.soCreatedBy]),
      },
    );
    // P6 / notes 89 — Rev 1: the order as /get answers it, nothing before.
    // A merge's new order (sale-order-desk) is born here too, so it gets it.
    await this.writeRevision(tx, created, null, createdBy, 'Order created');
    return payload;
  }
  /**
   * P6 (plan-sales-order-management-qt-2026-11-10-addendum-1 §6.2), notes 89 —
   * the ONE audit row of an order save: the whole order AFTER it, read through
   * the save's own transaction in the /get shape, beside the `before` the save
   * read first (null on a create). History diffs the two; nothing here lists
   * the changes. Screen 87 'Sale Order', table sale_order, log_rev_no counted
   * per order. Both snapshots go through auditRecordOf — the /get payload
   * without the two display-only labels (plan SO-5: the audit keeps the ids).
   * Public for `/amend`, which writes ONE revision after its own writes (the
   * revision number and the reservations) instead of the save's.
   */
  async writeRevision(
    tx: Prisma.TransactionClient,
    order: Pick<SaleOrder, 'soId' | 'soCompanyId' | 'soBranchId' | 'soAccYear'>,
    before: SaleOrderPayload | null,
    actor: string,
    notes: string,
  ): Promise<{ revNo: number; after: SaleOrderPayload }> {
    const after = await this.getById(
      order.soId,
      order.soCompanyId,
      order.soBranchId,
      order.soAccYear,
      tx,
    );
    const { revNo } = await this.auditLogService.logDocumentRevision(
      {
        screenName: SALE_ORDER_AUDIT_SCREEN_NAME,
        tableName: SALE_ORDER_TABLE_NAME,
        docId: order.soId,
        displayName: after.soOrderRefno || order.soId,
        before: before === null ? null : auditRecordOf(before),
        after: auditRecordOf(after),
        userId: actor,
        branchId: order.soBranchId,
        deviceId: after.soDeviceId ?? null,
        notes,
      },
      tx,
    );
    return { revNo, after };
  }
  private async updateOrder(saveOrderDto: SaveSaleOrderDto): Promise<SaleOrderPayload> {
    try {
      return await this.prisma.$transaction((tx) => this.updateOrderInTx(tx, saveOrderDto));
    } catch (error: unknown) {
      this.throwIfDuplicate(error);
      throw error;
    }
  }
  /**
   * The edit, inside a transaction the CALLER owns — the same split as
   * `createOrderInTx`, for the same one-call save-and-confirm. Run
   * `prepareSave` first.
   */
  async updateOrderInTx(
    tx: Prisma.TransactionClient,
    saveOrderDto: SaveSaleOrderDto,
    options: SaleOrderSaveInTxOptions = {},
  ): Promise<SaleOrderPayload> {
    saveOrderDto.soSessionId = await tillSessionIdOrNull(tx, saveOrderDto.soSessionId);
    const soId = saveOrderDto.soId!;
    // Row lock first, as the lifecycle verbs take it, so the status read below
    // cannot be overtaken by a /cancel committing in between.
    await tx.$queryRaw`
      SELECT so_id FROM sales.sale_order
       WHERE so_id = ${soId}::uuid AND so_is_deleted = false
       FOR UPDATE`;
    const existing = await tx.saleOrder.findFirst({
      where: {
        soId,
        soIsDeleted: false,
      },
    });
    if (!existing) {
      throwSalesNotFound<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Order not found',
        'soId',
        `No active order found with id ${soId}`,
        SALES_ERROR_CODES.NOT_FOUND,
      );
    }
    // A finished order is not edited (409), whatever soStatus the body sends.
    assertSaleOrderNotTerminal(existing);
    // A confirmed one (CONFIRMED / PARTIAL) only with the Amend right (403).
    await this.assertAmendRightToEdit(tx, existing);
    assertOrderNotChanged(existing, saveOrderDto);
    await assertPriceLevelsExist(tx, saveOrderDto);
    // Sales Bill R3, fault 7: a line bills or challans have taken from stays on
    // the order (409 SALES_ORDER_LINE_DELIVERED), and keeps its id.
    await keepTakenOrderLines(tx, existing, saveOrderDto.items);
    // P6 — the order as /get answered it, under the lock and before anything
    // is touched: the revision's `before`. /amend reads its own.
    const writesRevision = options.revision !== false;
    const before = writesRevision
      ? await this.getById(
          existing.soId,
          existing.soCompanyId,
          existing.soBranchId,
          existing.soAccYear,
          tx,
        )
      : null;
    this.ensureAdvanceRollupsAreConsistent(saveOrderDto, existing);
    const now = new Date();
    // Plan SO-5: the signed-in user's id; the body's soModifiedBy is ignored.
    const modifiedBy = this.signedInActor();
    const data: Prisma.SaleOrderUncheckedUpdateInput = {
      soModifiedOn: now,
      soModifiedBy: modifiedBy,
    };
    this.applyOptionalFields(data, saveOrderDto);
    // Keep the derived balance in step when the payload moves any of the
    // four components without restating the balance itself.
    if (
      saveOrderDto.soAdvanceBalanceAmt === undefined &&
      (saveOrderDto.soAdvanceRecdAmt !== undefined ||
        saveOrderDto.soAdvanceAdjustedAmt !== undefined ||
        saveOrderDto.soAdvanceRefundAmt !== undefined ||
        saveOrderDto.soAdvanceForfeitAmt !== undefined)
    ) {
      data.soAdvanceBalanceAmt = this.deriveAdvanceBalance(saveOrderDto, existing);
    }
    const updated = await tx.saleOrder.update({
      where: { soId_soAccYear: { soId: existing.soId, soAccYear: existing.soAccYear } },
      data,
    });
    const scope: SaleOrderScope = {
      soId: updated.soId,
      soCompanyId: updated.soCompanyId,
      soBranchId: updated.soBranchId,
      soTenantId: updated.soTenantId,
      soAccYear: updated.soAccYear,
      soPriceLevel: updated.soPriceLevel,
      soOrderSlno: updated.soOrderSlno,
      soOrderDate: updated.soOrderDate,
      soCustId: updated.soCustId,
      soUserId: updated.soUserId,
      soSessionId: updated.soSessionId,
      soDeviceId: updated.soDeviceId,
    };
    const items = await this.syncItems(tx, scope, saveOrderDto.items, modifiedBy);
    const charges = await this.chargeDetailService.syncDocumentCharges(
      tx,
      this.toChargeScope(scope),
      saveOrderDto.charges,
      modifiedBy,
      SALE_ORDER_CHARGE_AUDIT,
    );
    const tenders = await this.tenderDetailService.syncDocumentTenders(
      tx,
      this.toTenderScope(scope),
      saveOrderDto.tenders,
      modifiedBy,
      SALE_ORDER_TENDER_AUDIT,
    );
    // Brings the receipt in line with whatever the edit did to the tenders:
    // creates one for money just taken, re-syncs an existing one, or cancels
    // it when the last tender is gone. (A save never meets a CANCELLED order:
    // the terminal check above refuses it, and no save writes CANCELLED.)
    // A payload that re-sends the tenders but not soAdvanceRecdAmt lets the
    // tenders decide what is held. The stored figure is otherwise the one
    // restateAdvanceRollups wrote off the LAST tenders, and resolveAdvanceHeld
    // prefers a stated figure — so an edit from 100 to 50 would go on
    // booking 100.
    const postingSource =
      saveOrderDto.tenders !== undefined && saveOrderDto.soAdvanceRecdAmt === undefined
        ? { ...updated, soAdvanceRecdAmt: ZERO }
        : updated;
    const posting = await this.syncAdvanceVoucher(
      tx,
      postingSource,
      modifiedBy,
      now,
      matchChequeDetails(saveOrderDto.tenders ?? [], tenders),
    );
    const advanced = await this.restateAdvanceRollups(tx, updated, posting, saveOrderDto);
    // An edit (or an amend, which saves through here) can change what is
    // left to deliver — a quantity, a rate, a line added or dropped.
    const restated = await this.restateOrderAmounts(tx, advanced, items);
    const payload = this.toPayload(
      {
        ...restated,
        items,
        charges,
        tenders: await this.withChequeDetails(tx, tenders),
      },
      {
        ...EMPTY_NAME_MAPS,
        actorNameById: await this.resolveActorNames(tx, [
          restated.soCreatedBy,
          restated.soModifiedBy,
        ]),
      },
    );
    // P6 / notes 89 — the next revision: the whole order before and after.
    if (writesRevision) {
      await this.writeRevision(tx, restated, before, modifiedBy, 'Order updated');
    }
    return payload;
  }
  // Reconciles the order's line items with the payload array:
  //   - a line carrying soiId updates that existing line
  //   - a line without soiId is created
  //   - an existing line absent from the array is soft deleted
  // Passing `undefined` (property omitted) leaves the current lines untouched.
  //
  // Order matters, for the same reason as the bill/quotation modules — and here
  // the dance is load-bearing rather than precautionary: ux_soi_order_line is a
  // real partial unique index in the DB. The replaced lines are soft deleted
  // first (freeing their line numbers — the index ignores deleted rows), and
  // surviving lines the payload reorders are parked above every requested
  // number before being renumbered down, so a 1<->2 swap never passes through a
  // state where both rows want the same number.
  private async syncItems(
    tx: SaleOrderWriteClient,
    scope: SaleOrderScope,
    inputItems: SaveSaleOrderItemDto[] | undefined,
    actorId: string,
  ): Promise<SaleOrderItem[]> {
    const existing = await tx.saleOrderItem.findMany({
      where: { soiOrderId: scope.soId, soiIsDeleted: false },
      orderBy: { soiLineNo: 'asc' },
    });
    if (inputItems === undefined) {
      return existing;
    }
    // The rate each line quotes, before anything is written: fk_soi_tax only
    // proves the row exists, and a soft-deleted or deactivated rate satisfies
    // it just as well as a live one.
    await assertTaxRateRefs(
      tx,
      collectTaxRateRefs(
        inputItems,
        (item) => item.soiTaxId,
        (index) => `items.${index}.soiTaxId`,
      ),
      'Invalid order item tax rate',
    );
    const existingMap = new Map(existing.map((item) => [item.soiId, item]));
    const now = new Date();
    // Line numbers first: an entry keeps the number it sent, otherwise it takes
    // its position in the array.
    const resolvedItems = inputItems.map((inputItem, index) => ({
      inputItem,
      lineNo: inputItem.soiLineNo ?? index + 1,
    }));
    const seenLineNos = new Set<number>();
    const keptIds = new Set<string>();
    for (const { inputItem, lineNo } of resolvedItems) {
      if (seenLineNos.has(lineNo)) {
        throwSalesConflict<SaleOrderErrorDetail, SaleOrderErrorResponse>(
          'Duplicate order line number is not allowed',
          [
            {
              field: 'soiLineNo',
              message: `An order line already exists with line number ${lineNo}`,
              code: SALES_ERROR_CODES.LINE_NO_DUPLICATE,
            },
          ],
        );
      }
      seenLineNos.add(lineNo);
      if (inputItem.soiId) {
        if (!existingMap.has(inputItem.soiId)) {
          throwSalesNotFound<SaleOrderErrorDetail, SaleOrderErrorResponse>(
            'Order item not found',
            'soiId',
            `No active order line found with id ${inputItem.soiId} on this order`,
            SALES_ERROR_CODES.LINE_NOT_FOUND,
          );
        }
        keptIds.add(inputItem.soiId);
      }
    }
    // Retire the lines the payload dropped before inserting anything: leaving
    // them active would hold their line numbers against the replacements.
    await this.softDeleteItems(
      tx,
      existing.filter((item) => !keptIds.has(item.soiId)),
      actorId,
      now,
    );
    // The surviving lines can still be in each other's way when the payload
    // reorders them (1<->2 renumbers through a state where both rows want 2),
    // so they are parked above every number the payload asks for and
    // renumbered down from there. Skipped when no survivor changes number,
    // which is the usual edit.
    const reordersItems = resolvedItems.some(
      ({ inputItem, lineNo }) =>
        inputItem.soiId !== undefined && existingMap.get(inputItem.soiId)?.soiLineNo !== lineNo,
    );
    if (reordersItems && keptIds.size > 0) {
      await tx.saleOrderItem.updateMany({
        where: { soiId: { in: [...keptIds] } },
        data: { soiLineNo: { increment: Math.max(...seenLineNos) + 1 } },
      });
    }
    const persisted: SaleOrderItem[] = [];
    for (const { inputItem, lineNo } of resolvedItems) {
      if (inputItem.soiId) {
        // Present — the validation pass above already rejected an id that is not
        // an active line on this order.
        const existingItem = existingMap.get(inputItem.soiId)!;
        this.ensureOrderItemValuesAreAllowed(inputItem, existingItem);
        const updateData: Prisma.SaleOrderItemUncheckedUpdateInput = {
          soiLineNo: lineNo,
          soiItemId: inputItem.soiItemId ?? existingItem.soiItemId,
          soiItemUnitId: inputItem.soiItemUnitId ?? existingItem.soiItemUnitId,
          soiPriceLevel: inputItem.soiPriceLevel ?? scope.soPriceLevel,
          soiModifiedOn: now,
          // Plan SO-5: the line carries the saver too; the body's soiModifiedBy is ignored.
          soiModifiedBy: actorId,
        };
        applyPresentFields(
          updateData,
          inputItem,
          SALE_ORDER_ITEM_OPTIONAL_FIELDS,
          SALE_ORDER_ITEM_DATE_TRANSFORMS,
        );
        this.applyDerivedItemQuantities(updateData, inputItem, existingItem);
        const updated = await tx.saleOrderItem.update({
          where: {
            soiId_soiAccYear: { soiId: inputItem.soiId, soiAccYear: existingItem.soiAccYear },
          },
          data: updateData,
        });
        // No audit row per line (notes 89 A.5): the save's revision holds the
        // whole order before and after, lines included.
        persisted.push(updated);
        continue;
      }
      this.ensureOrderItemValuesAreAllowed(inputItem, undefined);
      const createData: Prisma.SaleOrderItemUncheckedCreateInput = {
        soiOrderId: scope.soId,
        soiCompanyId: inputItem.soiCompanyId ?? scope.soCompanyId,
        soiBranchId: inputItem.soiBranchId ?? scope.soBranchId,
        soiTenantId: inputItem.soiTenantId ?? scope.soTenantId,
        soiAccYear: inputItem.soiAccYear ?? scope.soAccYear,
        soiLineNo: lineNo,
        soiItemId: this.requireItemField(inputItem.soiItemId, 'soiItemId'),
        soiItemUnitId: this.requireItemField(inputItem.soiItemUnitId, 'soiItemUnitId'),
        soiPriceLevel: inputItem.soiPriceLevel ?? scope.soPriceLevel,
        soiCreatedOn: now,
        // Plan SO-5: the body's soiCreatedBy is ignored.
        soiCreatedBy: actorId,
      };
      applyPresentFields(
        createData,
        inputItem,
        SALE_ORDER_ITEM_OPTIONAL_FIELDS,
        SALE_ORDER_ITEM_DATE_TRANSFORMS,
      );
      this.applyDerivedItemQuantities(createData, inputItem, undefined);
      const created = await tx.saleOrderItem.create({ data: createData });
      persisted.push(created);
    }
    return persisted.sort((left, right) => left.soiLineNo - right.soiLineNo);
  }
  // Retires the lines the payload no longer carries. Called before the payload
  // is written so the freed line numbers are available to the replacements.
  private async softDeleteItems(
    tx: SaleOrderWriteClient,
    removed: SaleOrderItem[],
    actorId: string,
    now: Date,
  ): Promise<void> {
    for (const removedItem of removed) {
      // Only an order save drops lines, and its revision records the drop.
      await tx.saleOrderItem.update({
        where: {
          soiId_soiAccYear: { soiId: removedItem.soiId, soiAccYear: removedItem.soiAccYear },
        },
        data: {
          soiIsDeleted: true,
          soiModifiedOn: now,
          soiModifiedBy: actorId,
        },
      });
    }
  }
  // Posts the order's tendered money to accounts, or brings an already-posted
  // receipt back in line with it.
  //
  // The tender rows are re-read here rather than taken from what
  // syncDocumentTenders answered: that method returns display payloads (decimals
  // as numbers) and returns the STORED lines untouched when the save omitted the
  // tenders array, whereas the books need the current rows as Prisma decimals
  // either way.
  //
  // Runs inside the save's own transaction, so an order and the receipt behind
  // its advance commit or roll back together.
  private async syncAdvanceVoucher(
    tx: SaleOrderWriteClient,
    order: SaleOrder,
    actor: string,
    now: Date,
    // notes (48) — the payload's `cheque` objects by td_id, for the register.
    chequeDetails: Record<string, PdcChequeDetail | null> = {},
  ): Promise<OrderAdvancePostingSyncResult> {
    const tenders = await this.tenderDetailService.findDocumentTenders(
      tx,
      SALE_ORDER_TENDER_SRC_MODULE,
      SALE_ORDER_TENDER_SRC_DOC_TYPE,
      order.soId,
    );
    return syncOrderAdvancePosting(
      tx,
      order,
      tenders.map((tender) =>
        tender.tdId in chequeDetails ? { ...tender, cheque: chequeDetails[tender.tdId] } : tender,
      ),
      actor,
      now,
    );
  }
  // notes (48) — a CHEQUE row echoes its drawer / bank branch / IFSC / MICR
  // from the cheque register (the order registers on save), so an edit
  // re-sends what was keyed. Null on every other row.
  private async withChequeDetails(
    client: SaleOrderWriteClient,
    tenders: SaleOrderTenderPayload[],
  ): Promise<SaleOrderTenderPayload[]> {
    const isCheque = (t: SaleOrderTenderPayload) =>
      Number(t.tdTenderTypeId) === CHEQUE_TENDER_TYPE_ID;
    const details = await readPdcChequeDetails(
      client as Prisma.TransactionClient,
      tenders.filter(isCheque).map((t) => t.tdId),
    );
    return tenders.map((t) => ({
      ...t,
      cheque: isCheque(t) ? (details.get(t.tdId) ?? null) : null,
    }));
  }
  // Names the duplicate a P2002 actually is. sale_order DOES define unique
  // indexes (ux_so_slno per device, ux_so_order_no per branch/year — both
  // partial, both DB-only) and sale_order_item has ux_soi_order_line — but the
  // tables are PARTITIONED, so Postgres reports the violation against the
  // partition-local index (e.g. sale_order_2026_2027_so_company_id_..._idx4),
  // whose auto-generated name is truncated at 63 chars and positional. The
  // header's two indexes truncate to the same prefix, so they cannot be told
  // apart by name — only the line index (a different table) can.
  private describeDuplicate(error: unknown): { message: string; errors: SaleOrderErrorDetail[] } {
    const target = (error as { meta?: { target?: unknown } } | null)?.meta?.target;
    const targetText = Array.isArray(target)
      ? target.join(',')
      : typeof target === 'string'
        ? target
        : '';
    if (targetText.includes('sale_order_item')) {
      return {
        message: 'Duplicate order line number is not allowed',
        errors: [
          {
            field: 'soiLineNo',
            message: 'An order line already exists with this line number',
            code: SALES_ERROR_CODES.LINE_NO_DUPLICATE,
          },
        ],
      };
    }
    return {
      message: 'Order number already exists',
      errors: [
        {
          field: 'soOrderRefno',
          message:
            'An order already exists with this order number in this company/branch/year scope',
          code: SaleOrderErrorCode.ORDER_NO_TAKEN,
        },
      ],
    };
  }
  // Mirrors the single-column DB CHECK constraints on sale_order (ck_so_doc_type
  // / ck_so_order_type / ck_so_priority / ck_so_delivery_mode / ck_so_status /
  // ck_so_fulfil_status / ck_so_pay_status / ck_so_advance_policy /
  // ck_so_advance_status, migration 20260808132323) so a bad value comes back as
  // a 400 with the offending field instead of a raw Postgres 23514. Only the
  // fields present on the payload are checked — an update that omits a field
  // leaves whatever is already stored untouched, so there is nothing new to
  // validate.
  private ensureOrderValuesAreAllowed(dto: SaveSaleOrderDto): void {
    const values: SaleOrderGuardedValues = {
      soDocType: dto.soDocType,
      soOrderType: dto.soOrderType,
      soPriority: dto.soPriority,
      soDeliveryMode: dto.soDeliveryMode,
      soStatus: dto.soStatus,
      soFulfilStatus: dto.soFulfilStatus,
      soPayStatus: dto.soPayStatus,
      soAdvancePolicy: dto.soAdvancePolicy,
      soAdvanceStatus: dto.soAdvanceStatus,
    };
    const details: SaleOrderErrorDetail[] = [];
    for (const guard of SALE_ORDER_VALUE_GUARDS) {
      const value = values[guard.field];
      if (value === undefined) {
        continue;
      }
      if (value === null) {
        if (!guard.nullable) {
          details.push({
            field: guard.field,
            message: `${guard.field} is required`,
            code: SALES_ERROR_CODES.FIELD_REQUIRED,
          });
        }
        continue;
      }
      if (!(guard.allowed as readonly string[]).includes(value)) {
        details.push({
          field: guard.field,
          message: `${guard.field} must be one of: ${guard.allowed.join(', ')}`,
          code: SaleOrderErrorCode.VALUE_NOT_ALLOWED,
        });
      }
    }
    if (details.length > 0) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Invalid order value',
        details,
      );
    }
  }
  // Mirrors the cross-field advance CHECKs on the header (ck_so_advance_amounts
  // / ck_so_advance_balance / ck_so_advance_policy_input), judged on the FINAL
  // resolved values — the payload's, falling back to the existing row's on
  // update — the same way the bill module judges ck_sbi_batch_split. The
  // balance itself is special-cased: when the payload does not carry it, it is
  // DERIVED from the other four (see deriveAdvanceBalance) rather than judged,
  // so an ordinary save never trips the equation by omission.
  private ensureAdvanceRollupsAreConsistent(
    dto: SaveSaleOrderDto,
    existing: SaleOrder | undefined,
  ): void {
    const details: SaleOrderErrorDetail[] = [];
    const recd = roundAmount(merged(dto.soAdvanceRecdAmt, existing?.soAdvanceRecdAmt));
    const adjusted = roundAmount(merged(dto.soAdvanceAdjustedAmt, existing?.soAdvanceAdjustedAmt));
    const refund = roundAmount(merged(dto.soAdvanceRefundAmt, existing?.soAdvanceRefundAmt));
    const forfeit = roundAmount(merged(dto.soAdvanceForfeitAmt, existing?.soAdvanceForfeitAmt));
    const required = roundAmount(merged(dto.soAdvanceRequired, existing?.soAdvanceRequired));
    const amounts: Array<[string, Prisma.Decimal]> = [
      ['soAdvanceRequired', required],
      ['soAdvanceRecdAmt', recd],
      ['soAdvanceAdjustedAmt', adjusted],
      ['soAdvanceRefundAmt', refund],
      ['soAdvanceForfeitAmt', forfeit],
    ];
    for (const [field, amount] of amounts) {
      if (amount.isNegative()) {
        details.push({
          field,
          message: `${field} must not be negative`,
          code: SaleOrderErrorCode.NEGATIVE_VALUE,
        });
      }
    }
    const expectedBalance = roundAmount(recd.minus(adjusted).minus(refund).minus(forfeit));
    if (dto.soAdvanceBalanceAmt !== undefined) {
      const balance = roundAmount(dto.soAdvanceBalanceAmt);
      if (balance.isNegative()) {
        details.push({
          field: 'soAdvanceBalanceAmt',
          message: 'soAdvanceBalanceAmt must not be negative',
          code: SaleOrderErrorCode.NEGATIVE_VALUE,
        });
      }
      // Both sides rounded to the paisa the column keeps, then compared for
      // equality: ck_so_advance_balance is an equation, not an approximation.
      if (!balance.equals(expectedBalance)) {
        details.push({
          field: 'soAdvanceBalanceAmt',
          message:
            'soAdvanceBalanceAmt must equal soAdvanceRecdAmt − soAdvanceAdjustedAmt − ' +
            'soAdvanceRefundAmt − soAdvanceForfeitAmt (ck_so_advance_balance)',
          code: SaleOrderErrorCode.ADVANCE_BALANCE_MISMATCH,
        });
      }
    } else if (expectedBalance.isNegative()) {
      // The derived balance would be negative, which ck_so_advance_amounts
      // rejects: more money was used than was ever received.
      details.push({
        field: 'soAdvanceBalanceAmt',
        message:
          'The advance roll-ups use more than was received: received − adjusted − refunded − ' +
          'forfeited must not be negative',
        code: SaleOrderErrorCode.ADVANCE_OVERUSED,
      });
    }
    // A percentage policy needs a percentage; a fixed one needs an amount.
    const policy = merged(dto.soAdvancePolicy, existing?.soAdvancePolicy) ?? 'NONE';
    const perc = dec(merged(dto.soAdvancePerc, existing?.soAdvancePerc));
    if (policy === 'PERC' && perc.lessThanOrEqualTo(0)) {
      details.push({
        field: 'soAdvancePerc',
        message: "soAdvancePerc must be greater than 0 when soAdvancePolicy is 'PERC'",
        code: SaleOrderErrorCode.ADVANCE_PERC_REQUIRED,
      });
    }
    if (policy === 'FIXED' && required.lessThanOrEqualTo(0)) {
      details.push({
        field: 'soAdvanceRequired',
        message: "soAdvanceRequired must be greater than 0 when soAdvancePolicy is 'FIXED'",
        code: SaleOrderErrorCode.ADVANCE_AMOUNT_REQUIRED,
      });
    }
    if (details.length > 0) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Invalid order value',
        details,
      );
    }
  }
  // What the order still holds for the customer: its live ADVANCE row when it
  // has one, the header's own roll-up otherwise (an advance stated by the
  // client with no tender behind it has no row).
  private async heldAdvanceBalance(
    tx: SaleOrderWriteClient,
    order: SaleOrder,
  ): Promise<Prisma.Decimal> {
    const live = await readOrderAdvanceBalance(tx, order);
    return live ? live.pendingAmount : dec(order.soAdvanceBalanceAmt);
  }
  // Writes the advance the posting just booked back onto the header, so
  // soAdvanceRecdAmt / soAdvanceBalanceAmt / soAdvanceStatus say what the books
  // say. Without it an order created with a tender and a 0 roll-up (the screen
  // sends 0) held 100 in accounts while its header said NONE — and a bill
  // importing it set off 0.
  private async restateAdvanceRollups(
    tx: SaleOrderWriteClient,
    order: SaleOrder,
    posting: OrderAdvancePostingSyncResult,
    dto: SaveSaleOrderDto,
  ): Promise<SaleOrder> {
    const live = await readOrderAdvanceBalance(tx, order);
    let rollups: AdvanceRollups | null = null;
    if (live) {
      rollups = this.advanceRollupsFromLive(order, live);
    } else if (
      posting.action === 'cancelled' &&
      order.soStatus !== SALE_ORDER_STATUS_CANCELLED &&
      dto.soAdvanceRecdAmt === undefined &&
      dto.soAdvanceBalanceAmt === undefined &&
      dec(order.soAdvanceRefundAmt).isZero() &&
      dec(order.soAdvanceForfeitAmt).isZero()
    ) {
      // The last tender went off a live order: the receipt is cancelled and the
      // ADVANCE row retired (which refuses once anything was set off), so the
      // order holds nothing. A CANCELLED order keeps whatever refund / forfeit
      // the caller stated.
      rollups = {
        soAdvanceRecdAmt: ZERO,
        soAdvanceAdjustedAmt: ZERO,
        soAdvanceBalanceAmt: ZERO,
        soAdvanceStatus: this.deriveAdvanceStatus(order, ZERO, ZERO),
      };
    }
    if (
      !rollups ||
      (dec(order.soAdvanceRecdAmt).equals(rollups.soAdvanceRecdAmt) &&
        dec(order.soAdvanceAdjustedAmt).equals(rollups.soAdvanceAdjustedAmt) &&
        dec(order.soAdvanceBalanceAmt).equals(rollups.soAdvanceBalanceAmt) &&
        order.soAdvanceStatus === rollups.soAdvanceStatus)
    ) {
      return order;
    }
    return tx.saleOrder.update({
      where: { soId_soAccYear: { soId: order.soId, soAccYear: order.soAccYear } },
      data: rollups,
    });
  }
  // The header roll-ups the live ADVANCE row implies. Received is the row's
  // face; what is still open is its pending amount; refund and forfeit stay as
  // the caller stated them, and everything else that is gone was adjusted into
  // a bill — which keeps ck_so_advance_balance true by construction.
  private advanceRollupsFromLive(order: SaleOrder, live: OrderAdvanceLiveBalance): AdvanceRollups {
    const recd = roundAmount(live.billAmount);
    const givenBack = roundAmount(
      dec(order.soAdvanceRefundAmt).plus(dec(order.soAdvanceForfeitAmt)),
    );
    const usedUp = recd.minus(roundAmount(live.pendingAmount)).minus(givenBack);
    const adjusted = usedUp.isNegative() ? ZERO : usedUp;
    const balance = recd.minus(adjusted).minus(givenBack);
    return {
      soAdvanceRecdAmt: recd,
      soAdvanceAdjustedAmt: adjusted,
      soAdvanceBalanceAmt: balance.isNegative() ? ZERO : balance,
      soAdvanceStatus: this.deriveAdvanceStatus(order, recd, balance),
    };
  }
  // ck_so_advance_status, decided by the money rather than stated: nothing
  // taken is PENDING against a required advance (NONE without one); something
  // still held is RECEIVED, or PARTIAL while short of what was required; all
  // of it gone is named after where most of it went.
  private deriveAdvanceStatus(
    order: SaleOrder,
    recd: Prisma.Decimal,
    balance: Prisma.Decimal,
  ): string {
    const required = dec(order.soAdvanceRequired);
    if (!recd.greaterThan(0)) {
      return required.greaterThan(0) ? 'PENDING' : 'NONE';
    }
    if (balance.greaterThan(0)) {
      return required.greaterThan(recd) ? 'PARTIAL' : 'RECEIVED';
    }
    const refund = dec(order.soAdvanceRefundAmt);
    const forfeit = dec(order.soAdvanceForfeitAmt);
    const adjusted = recd.minus(refund).minus(forfeit);
    if (forfeit.greaterThan(refund) && forfeit.greaterThan(adjusted)) {
      return 'FORFEITED';
    }
    if (refund.greaterThan(adjusted)) {
      return 'REFUNDED';
    }
    return 'ADJUSTED';
  }
  // What the company still holds = taken − used − given back − kept, rounded to
  // the paisa exactly as ck_so_advance_balance demands.
  private deriveAdvanceBalance(
    dto: SaveSaleOrderDto,
    existing: SaleOrder | undefined,
  ): Prisma.Decimal {
    const recd = dec(merged(dto.soAdvanceRecdAmt, existing?.soAdvanceRecdAmt));
    const adjusted = dec(merged(dto.soAdvanceAdjustedAmt, existing?.soAdvanceAdjustedAmt));
    const refund = dec(merged(dto.soAdvanceRefundAmt, existing?.soAdvanceRefundAmt));
    const forfeit = dec(merged(dto.soAdvanceForfeitAmt, existing?.soAdvanceForfeitAmt));
    return roundAmount(recd.minus(adjusted).minus(refund).minus(forfeit));
  }
  // Mirrors the DB CHECK constraints on sale_order_item (ck_soi_free_type /
  // ck_soi_line_status / ck_soi_qty_signs / ck_soi_reserved / ck_soi_size),
  // judged on the FINAL resolved values. The fulfilment identity — what is left
  // pending — is handled separately by applyDerivedItemQuantities, since
  // migration 20260814060000 made soi_pending_qty a generated column.
  private ensureOrderItemValuesAreAllowed(
    inputItem: SaveSaleOrderItemDto,
    existingItem: SaleOrderItem | undefined,
  ): void {
    const details: SaleOrderErrorDetail[] = [];
    if (inputItem.soiFreeType !== undefined && inputItem.soiFreeType !== null) {
      if (!(SALE_ORDER_ITEM_FREE_TYPES as readonly string[]).includes(inputItem.soiFreeType)) {
        details.push({
          field: 'soiFreeType',
          message: `soiFreeType must be one of: ${SALE_ORDER_ITEM_FREE_TYPES.join(', ')}`,
          code: SaleOrderErrorCode.VALUE_NOT_ALLOWED,
        });
      }
    }
    // soi_line_status is generated, so a payload value is never written — but a
    // client sending one that is not even in the vocabulary has misunderstood
    // the column, and is told so rather than having it quietly dropped.
    if (inputItem.soiLineStatus !== undefined) {
      if (
        inputItem.soiLineStatus === null ||
        !(SALE_ORDER_ITEM_LINE_STATUSES as readonly string[]).includes(inputItem.soiLineStatus)
      ) {
        details.push({
          field: 'soiLineStatus',
          message: `soiLineStatus must be one of: ${SALE_ORDER_ITEM_LINE_STATUSES.join(', ')}`,
          code: SaleOrderErrorCode.VALUE_NOT_ALLOWED,
        });
      }
    }
    // ck_soi_size: NULL is allowed, a blank string is not. The DTO already
    // trims, so anything left is either null or has content.
    if (inputItem.soiSize !== undefined && inputItem.soiSize !== null) {
      if (inputItem.soiSize.trim().length === 0) {
        details.push({
          field: 'soiSize',
          message: 'soiSize must not be blank; omit it or send null instead',
          code: SaleOrderErrorCode.SIZE_BLANK,
        });
      }
    }
    const orderQty = roundQty(merged(inputItem.soiOrderQty, existingItem?.soiOrderQty));
    const deliveredQty = roundQty(merged(inputItem.soiDeliveredQty, existingItem?.soiDeliveredQty));
    const cancelledQty = roundQty(merged(inputItem.soiCancelledQty, existingItem?.soiCancelledQty));
    const reservedQty = roundQty(merged(inputItem.soiReservedQty, existingItem?.soiReservedQty));
    for (const [field, qty] of [
      ['soiOrderQty', orderQty],
      ['soiDeliveredQty', deliveredQty],
      ['soiCancelledQty', cancelledQty],
    ] as Array<[string, Prisma.Decimal]>) {
      if (qty.isNegative()) {
        details.push({
          field,
          message: `${field} must not be negative`,
          code: SaleOrderErrorCode.NEGATIVE_VALUE,
        });
      }
    }
    if (inputItem.soiPendingQty !== undefined && dec(inputItem.soiPendingQty).isNegative()) {
      details.push({
        field: 'soiPendingQty',
        message: 'soiPendingQty must not be negative',
        code: SaleOrderErrorCode.NEGATIVE_VALUE,
      });
    }
    if (reservedQty.isNegative() || reservedQty.greaterThan(orderQty)) {
      details.push({
        field: 'soiReservedQty',
        message: 'soiReservedQty must be between 0 and soiOrderQty (ck_soi_reserved)',
        code: SaleOrderErrorCode.RESERVED_OUT_OF_RANGE,
      });
    }
    if (details.length > 0) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Invalid order item value',
        details,
      );
    }
  }
  // The fulfilment identity, now that the DB owns it: soi_pending_qty is
  // GENERATED as soi_net_qty − delivered − cancelled (migration
  // 20260814060000), so nothing here writes it. What is left is to keep a
  // payload from producing a row Postgres would refuse, and to word the refusal
  // in the client's own field names rather than as a raw ck_soi_qty_signs
  // violation.
  //
  // soi_net_qty is the BILLABLE quantity — the one soi_delivered_qty is summed
  // against from sbi_net_qty — so a new line that says only how much was ordered
  // is given the same number to be billed against. Without it the line would sit
  // at net 0 with nothing pending, and the first bill against it would be an
  // over-delivery.
  private applyDerivedItemQuantities(
    data: Prisma.SaleOrderItemUncheckedCreateInput | Prisma.SaleOrderItemUncheckedUpdateInput,
    inputItem: SaveSaleOrderItemDto,
    existingItem: SaleOrderItem | undefined,
  ): void {
    const orderQty = roundQty(merged(inputItem.soiOrderQty, existingItem?.soiOrderQty));
    if (!existingItem && inputItem.soiNetQty === undefined) {
      data.soiNetQty = orderQty;
    }
    const netQty =
      inputItem.soiNetQty !== undefined
        ? roundQty(inputItem.soiNetQty)
        : existingItem
          ? roundQty(existingItem.soiNetQty)
          : orderQty;
    const deliveredQty = roundQty(merged(inputItem.soiDeliveredQty, existingItem?.soiDeliveredQty));
    const cancelledQty = roundQty(merged(inputItem.soiCancelledQty, existingItem?.soiCancelledQty));
    // Rounded to the milli-unit exactly as the numeric(15,3) column stores it,
    // which is also how the generated column rounds.
    const derivedPending = roundQty(netQty.minus(deliveredQty).minus(cancelledQty));
    if (derivedPending.isNegative()) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Invalid order item value',
        [
          {
            field: 'soiNetQty',
            message:
              'soiDeliveredQty + soiCancelledQty must not exceed soiNetQty ' +
              '(soi_pending_qty is derived from the three and ck_soi_qty_signs keeps it positive)',
            code: SaleOrderErrorCode.QTY_OVER_NET,
          },
        ],
      );
    }
    // A payload that carries the derived column is not refused for carrying it —
    // a client round-tripping a GET response does — but it IS told when the
    // number it sent is not the number the row will hold, rather than saving
    // something that silently disagrees with what it displayed.
    if (
      inputItem.soiPendingQty !== undefined &&
      !roundQty(inputItem.soiPendingQty).equals(derivedPending)
    ) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        'Invalid order item value',
        [
          {
            field: 'soiPendingQty',
            message:
              'soiPendingQty is derived by the database as soiNetQty − soiDeliveredQty − ' +
              'soiCancelledQty and cannot be set; omit it or send the derived value',
            code: SaleOrderErrorCode.PENDING_QTY_DERIVED,
          },
        ],
      );
    }
  }
  private requireItemField(value: string | undefined, field: string): string {
    if (!value) {
      throwSalesBadRequest<SaleOrderErrorDetail, SaleOrderErrorResponse>(
        `${field} is required for a new entry`,
        [
          {
            field,
            message: `${field} must be provided when creating this entry`,
            code: SALES_ERROR_CODES.LINE_FIELD_REQUIRED,
          },
        ],
      );
    }
    return value;
  }
  // The order's applied charges as the charge-detail module wants them: its
  // lines carry the ORDER discriminator, and every charge inherits the header's
  // company / branch / accounting year and defaults its cdVoucherNo to the
  // order's own number.
  private toChargeScope(scope: SaleOrderScope): ChargeDocumentScope {
    return {
      cdDocType: SALE_ORDER_CHARGE_DOC_TYPE,
      cdDocId: scope.soId,
      cdCompId: scope.soCompanyId,
      cdBranchId: scope.soBranchId,
      cdAccYear: scope.soAccYear,
      cdVoucherNo: scope.soOrderSlno,
    };
  }
  // The same for the tendered money: an order's tenders are SALES / SALES_ORDER
  // rows pointing at soId, dated with the order, raised against the customer's
  // ledger and captured by the order's own user / session / device.
  //
  // td_party_ledger_id takes soCustId: a customer row and its account ledger
  // share one primary key (CustomerService mirrors every customer into
  // acc_ledger_master under the same id), so the order's customer IS the ledger
  // the money is owed by. A line may still name a different party ledger, and
  // the tender module verifies whichever id it gets.
  private toTenderScope(scope: SaleOrderScope): TenderDocumentScope {
    return {
      tdSrcModule: SALE_ORDER_TENDER_SRC_MODULE,
      tdSrcDocType: SALE_ORDER_TENDER_SRC_DOC_TYPE,
      tdSrcDocId: scope.soId,
      tdCompanyId: scope.soCompanyId,
      tdBranchId: scope.soBranchId,
      tdTenantId: scope.soTenantId,
      tdAccYear: scope.soAccYear,
      tdDocDate: scope.soOrderDate,
      tdPartyLedgerId: scope.soCustId,
      tdUserId: scope.soUserId,
      tdSessionId: scope.soSessionId,
      // td_device_id is free text on the tender side; the order's device uuid
      // is passed through as its string form.
      tdDeviceId: scope.soDeviceId,
      tdDrCr: SALE_ORDER_TENDER_DR_CR,
    };
  }
  private applyOptionalFields(
    data: Prisma.SaleOrderUncheckedCreateInput | Prisma.SaleOrderUncheckedUpdateInput,
    dto: SaveSaleOrderDto,
  ): void {
    applyPresentFields(data, dto, SALE_ORDER_OPTIONAL_FIELDS, SALE_ORDER_DATE_TRANSFORMS);
  }
  // One batched read of the godowns the order's lines point at (name and
  // negative-stock switch), keyed by gdl_id. soi_godown_id is nullable (a
  // reservation is optional), so null entries are skipped. Empty on the
  // create/update paths, which do not resolve display names — see toItemPayload.
  private async resolveGodowns(
    items: readonly Pick<SaleOrderItem, 'soiGodownId'>[] = [],
    client: SaleOrderWriteClient = this.prisma,
  ): Promise<Map<string, OrderLineGodown>> {
    const godownIds = [
      ...new Set(
        items
          .map((item) => item.soiGodownId)
          .filter((godownId): godownId is string => godownId !== null),
      ),
    ];
    if (godownIds.length === 0) {
      return new Map();
    }
    const godowns = await client.godownLocation.findMany({
      where: { gdlId: { in: godownIds } },
      select: { gdlId: true, gdlName: true, gdlNegativeStock: true },
    });
    return new Map(
      godowns.map((godown) => [
        godown.gdlId,
        { gdlName: godown.gdlName, gdlNegativeStock: godown.gdlNegativeStock },
      ]),
    );
  }
  // The login names behind the header's created_by / modified_by (plan SO-5,
  // as purchase-grn's getById). Only uuid-shaped values are looked up — a row
  // holding a name is labelled by actorLabel without a query.
  private async resolveActorNames(
    client: SaleOrderWriteClient,
    actors: readonly (string | null | undefined)[],
  ): Promise<Map<string, string>> {
    const ids = distinctIds(
      actors
        .map((actor) => actor?.trim().toLowerCase())
        .filter((actor): actor is string => typeof actor === 'string' && ACTOR_UUID.test(actor)),
    );
    if (ids.length === 0) {
      return new Map();
    }
    const users = await client.userMaster.findMany({
      where: { usrId: { in: ids } },
      select: { usrId: true, usrLoginName: true },
    });
    return new Map(users.map((user) => [user.usrId.toLowerCase(), user.usrLoginName.trim()]));
  }
  // One batched read per master over every id the order and its children point
  // at, run concurrently. An id column that is empty across the whole document
  // (no salesman on any line, no tenders at all) issues no query.
  private async resolveDisplayNames(
    record: SaleOrder & { items?: SaleOrderItemWithNames[] },
    charges: readonly SaleOrderChargePayload[],
    tenders: readonly SaleOrderTenderPayload[],
    client: SaleOrderWriteClient = this.prisma,
  ): Promise<SaleOrderNameMaps> {
    const items = record.items ?? [];
    const companyIds = distinctIds([
      record.soCompanyId,
      ...items.map((item) => item.soiCompanyId),
      ...charges.map((charge) => charge.cdCompId),
      ...tenders.map((tender) => tender.tdCompanyId),
    ]);
    const branchIds = distinctIds([
      record.soBranchId,
      ...items.map((item) => item.soiBranchId),
      ...charges.map((charge) => charge.cdBranchId),
    ]);
    // so_salesman_id is a uuid[] (an order can be credited to several people),
    // soi_salesman_id a single uuid; both point at settings.employee_master.
    const employeeIds = distinctIds([
      ...(record.soSalesmanId ?? []),
      ...items.map((item) => item.soiSalesmanId),
    ]);
    const ledgerIds = distinctIds(tenders.map((tender) => tender.tdPartyLedgerId));
    const userIds = distinctIds(tenders.map((tender) => tender.tdUserId));
    const [
      companies,
      branches,
      employees,
      ledgers,
      users,
      actorNameById,
      godownById,
      defaultGodownByLine,
    ] = await Promise.all([
      companyIds.length
        ? client.company.findMany({
            where: { compId: { in: companyIds } },
            select: { compId: true, compName: true, compNegStkApl: true, compIsDeleted: true },
          })
        : [],
      branchIds.length
        ? client.branchMaster.findMany({
            where: { brId: { in: branchIds } },
            select: { brId: true, brName: true },
          })
        : [],
      employeeIds.length
        ? client.employeeMaster.findMany({
            where: { empId: { in: employeeIds } },
            select: { empId: true, empName: true },
          })
        : [],
      ledgerIds.length
        ? client.accLedgerMaster.findMany({
            where: { ledId: { in: ledgerIds } },
            select: { ledId: true, ledName: true },
          })
        : [],
      userIds.length
        ? client.userMaster.findMany({
            where: { usrId: { in: userIds } },
            select: { usrId: true, usrDisplayName: true },
          })
        : [],
      this.resolveActorNames(client, [record.soCreatedBy, record.soModifiedBy]),
      this.resolveGodowns(items, client),
      // A line with no godown of its own takes the one a bill line of that
      // item would default to (notes 51, sale-line-godown.utils).
      resolveDefaultSaleGodowns(
        client,
        record.soBranchId,
        items
          .filter((item) => item.soiGodownId === null)
          .map((item) => ({ itemId: item.soiItemId, iucId: item.soiItemUnitId })),
      ),
    ]);
    // company.comp_negstk_apl, the second of the three switches behind a
    // line's soiAllowNegativeStock. A missing or retired company is not a
    // "no" — the godown and the item still decide — so it answers null.
    const orderCompany = companies.find(
      (company) => company.compId === record.soCompanyId && !company.compIsDeleted,
    );
    return {
      companyNameById: new Map(companies.map((company) => [company.compId, company.compName])),
      branchNameById: new Map(branches.map((branch) => [branch.brId, branch.brName])),
      employeeNameById: new Map(employees.map((employee) => [employee.empId, employee.empName])),
      ledgerNameById: new Map(ledgers.map((ledger) => [ledger.ledId, ledger.ledName])),
      userNameById: new Map(users.map((user) => [user.usrId, user.usrDisplayName])),
      actorNameById,
      godownById,
      companyAllowsNegStock: orderCompany?.compNegStkApl ?? null,
      defaultGodownByLine,
    };
  }
  private toPayload(
    record: SaleOrder & {
      items?: SaleOrderItemWithNames[];
      // Already shaped by ChargeDetailService / TenderDetailService — the order
      // passes them through.
      charges?: SaleOrderChargePayload[];
      tenders?: SaleOrderTenderPayload[];
    },
    names: SaleOrderNameMaps = EMPTY_NAME_MAPS,
  ): SaleOrderPayload {
    const {
      soCreatedOn,
      soModifiedOn,
      soOrderDatetime,
      soSyncDate,
      soOrderSlno,
      items,
      charges,
      tenders,
      ...rest
    } = record;
    return {
      ...rest,
      soCreatedOn: soCreatedOn?.toISOString(),
      soModifiedOn: soModifiedOn?.toISOString() ?? null,
      soOrderDatetime: soOrderDatetime?.toISOString(),
      soSyncDate: soSyncDate?.toISOString() ?? null,
      // bigint column — stringified here for the same reason cdVoucherNo is:
      // JSON has no bigint and res.json() throws on one.
      soOrderSlno: soOrderSlno?.toString() ?? null,
      soCompanyName: names.companyNameById.get(rest.soCompanyId) ?? null,
      soBranchName: names.branchNameById.get(rest.soBranchId) ?? null,
      // Parallel to the uuid[] it labels, so position n of one is position n of
      // the other. A partially-built record (an audit original) may not carry
      // the column at all, which stays null rather than becoming [].
      soSalesmanName: Array.isArray(rest.soSalesmanId)
        ? rest.soSalesmanId.map((salesmanId) => names.employeeNameById.get(salesmanId) ?? null)
        : null,
      // Plan SO-5: who saved it, as a name — see actorLabel.
      createdByName: actorLabel(rest.soCreatedBy, names.actorNameById),
      modifiedByName: actorLabel(rest.soModifiedBy, names.actorNameById),
      items: items ? items.map((item) => this.toItemPayload(item, names)) : [],
      charges: (charges ?? []).map((charge) => this.withChargeNames(charge, names)),
      tenders: (tenders ?? []).map((tender) => this.withTenderNames(tender, names)),
    };
  }
  private toItemPayload(
    record: SaleOrderItemWithNames,
    names: SaleOrderNameMaps = EMPTY_NAME_MAPS,
  ): SaleOrderItemPayload {
    const { soiCreatedOn, soiModifiedOn, soiSyncDate, item, itemUnitConversion, ...rest } = record;
    return {
      ...rest,
      soiCreatedOn: soiCreatedOn?.toISOString(),
      soiModifiedOn: soiModifiedOn?.toISOString() ?? null,
      soiSyncDate: soiSyncDate?.toISOString() ?? null,
      soiItemName: item?.itemNameEn ?? null,
      soiUnitName: itemUnitConversion?.unit.unit_name ?? null,
      soiDecimalCount: itemUnitConversion?.unit.unit_decimal_count ?? null,
      soiGroupId: item?.itemGroupId ?? null,
      soiBrandId: item?.itemBrandId ?? null,
      soiSectionId: item?.itemSectionId ?? null,
      soiCategoryId: item?.itemCategoryId ?? null,
      soiGodownName: record.soiGodownId
        ? (names.godownById.get(record.soiGodownId)?.gdlName ?? null)
        : null,
      // notes (51): the effective answer to "may this line go below zero",
      // derived as the bill derives sbiAllowNegativeStock — a service item
      // always may, otherwise it is blocked only when the godown, the company
      // AND the item all say no. The godown is the line's own; a line with no
      // godown uses the one a bill line of that item defaults to. Read-only
      // and GET-only — null when the item join was not made.
      soiAllowNegativeStock: item
        ? saleLineAllowsNegativeStock(
            item,
            record.soiGodownId
              ? names.godownById.get(record.soiGodownId)?.gdlNegativeStock
              : names.defaultGodownByLine.get(
                  saleGodownKey({ itemId: record.soiItemId, iucId: record.soiItemUnitId }),
                )?.gdlNegativeStock,
            names.companyAllowsNegStock,
          )
        : null,
      soiCompanyName: names.companyNameById.get(record.soiCompanyId) ?? null,
      soiBranchName: names.branchNameById.get(record.soiBranchId) ?? null,
      soiSalesmanName: record.soiSalesmanId
        ? (names.employeeNameById.get(record.soiSalesmanId) ?? null)
        : null,
    };
  }
  // The charge / tender rows are already shaped by their owning module by the
  // time they get here, so the names are layered on rather than built in.
  private withChargeNames(
    payload: SaleOrderChargePayload,
    names: SaleOrderNameMaps,
  ): SaleOrderChargePayload {
    return {
      ...payload,
      cdCompName: names.companyNameById.get(payload.cdCompId) ?? null,
      cdBranchName: names.branchNameById.get(payload.cdBranchId) ?? null,
    };
  }
  private withTenderNames(
    payload: SaleOrderTenderPayload,
    names: SaleOrderNameMaps,
  ): SaleOrderTenderPayload {
    return {
      ...payload,
      tdCompanyName: names.companyNameById.get(payload.tdCompanyId) ?? null,
      tdPartyLedgerName: names.ledgerNameById.get(payload.tdPartyLedgerId) ?? null,
      tdUserName: names.userNameById.get(payload.tdUserId) ?? null,
    };
  }
}
