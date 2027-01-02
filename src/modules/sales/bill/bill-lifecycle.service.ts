import { billGodownSlips, oldPendingDeliveries } from './bill-delivery-read';
import {
  DEFAULT_OLD_DAYS,
  DELIVERY_ERROR_CODES,
  DELIVERY_SETTING_KEYS,
} from '../delivery/core/delivery.constants';
import {
  assertAmendKeepsDelivery,
  assertNothingGiven,
  deliveryLineNames,
  istDateText,
  posDeliveryModeRefusal,
} from './bill-delivery.helper';
import { DeliveryStatusService } from '../delivery/core/delivery-status.service';
import { DeliveryPendingService } from '../delivery/core/delivery-pending.service';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { assertSaleBillNotPulled } from 'src/modules/purchase/sister/purchase-sister';
import { isOfflineSite } from '../../../config/offline-site';
import { Prisma, SaleBill, SaleBillItem } from '@prisma/client';
import { BILL_SOURCE_KEYS, resolveSourceLines } from '../posting/source-lines';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { AuditLogService } from '../../audit-log/audit-log.service';
import {
  appendTxnStatusLog,
  TxnStatusEvent,
} from 'src/common/txn-status-log/txn-status-log.helper';
import { appendTempCreditStatus } from 'src/common/txn-status-log/temp-credit-status';
import { SaleOrderService } from '../sale-order/sale-order.service';
import { orderLineStandings, type OrderLineStanding } from '../sale-order/order-line-source';
import { ChargeCarryService } from '../posting/charge-carry.service';
import { DcFulfilmentService } from '../posting/dc-fulfilment.service';
import {
  askCancel,
  type CancelAnswer,
  type CancelQuestionKeys,
  endCancel,
} from '../../../common/posting/cancel-question';
import { DocRegisterService } from '../../../common/posting/doc-register.service';
import type { GstDocLocks } from '../../../common/posting/gst-doc-locks';
import { GstGatewayService } from '../posting/gst-gateway.service';
import { amountPaid, type BillBefore, type GiveNote } from '../coupon/coupon-give.rule';
import { CouponGiveService } from '../coupon/coupon-give.service';
import { type CouponCheckAnswer, CouponUseService } from '../coupon/coupon-use.service';
import { COUPON_REASONS } from '../coupon/coupon-use.rule';
import { LoyaltyLedgerService } from '../posting/loyalty-ledger.service';
import { PromotionUsageService } from '../posting/promotion-usage.service';
import { SalesContextService, type SalesCallContext } from '../posting/sales-context.service';
import { SalesDocBlocksService } from '../posting/sales-doc-blocks.service';
import { buildBillLegs } from '../posting/sales-leg.sources';
import { VoucherPostingService } from '../../../common/posting/voucher-posting.service';
import { lotOf, SalesStockService } from '../posting/sales-stock.service';
import {
  type GivenBack,
  netOrderLineMoves,
  StockReservationService,
  type OrderLineQty,
} from '../posting/stock-reservation.service';
import { StatutoryService } from '../../../common/posting/statutory.service';
import { TransportBandService } from '../posting/transport-band.service';
import { dcSourceOrdersOfLines, lockChallansOfLines } from '../delivery-challan/dc-common';
import { lockQuotations } from '../quotation/quotation-lock';
import {
  assertAccYearWritable,
  assertAmendable,
  assertBandWritable,
  assertCancellable,
  assertCreditLimit,
  assertRight,
  assertSalesmen,
  assertTenderTotal,
  assertVoucherPartitionExists,
  loadDayClosed,
  loadDeclaredLocks,
  heldAmong,
  heldOrdersDrawnMore,
  info,
  lockSourceOrders,
  type OrderDraw,
  refuse,
  refuseHeldOrders,
  // warn, — the bill's warnings are commented out below; restore with them.
} from '../posting/sales.guards';
import { throwSalesLocked, throwSalesRefusals, throwSalesRight } from '../posting/sales.errors';
import {
  billCarriedRowRefusals,
  heldBeforeOf,
  readBillCarriedRows,
  type HeldBefore,
} from './bill-carried-rows';
import { billLineGodownRefusals } from './bill-line-godown.rule';
import {
  billLineNotForSaleRefusals,
  lotPricedLines,
  priorLinesOf,
  storedBillLines,
} from './bill-line-sale-item.rule';
import { billLineTaxRefusals, taxLinesOf, type BillTaxContext } from './bill-line-tax.rule';
import {
  SALES_ERROR_CODES,
  createGuardContext,
  type SalesGuardContext,
  // type SalesWarning, — used only by the commented-out HSN warning.
} from '../posting/types/posting.types';
import type { RegisterDetailLine, RegisterDoc } from '../../../common/posting/doc-register.types';
import type { LoyaltyBillSource } from '../posting/types/loyalty.types';
import type { PromotionApplied } from '../posting/types/promotion.types';
import {
  SALES_MENU_ID,
  TENDER_TYPE,
  addDays,
  bucketTaxes,
  isoDate,
  isoToday,
  num,
  numericTail,
  round2,
  supplyNatureOf,
} from '../posting/sales-doc.utils';
import { AUTO_ROLES } from './bill-auto-charges';
import {
  ownCarried,
  postedZeroRoles,
  readCarryOrders,
  readChallanLineIds,
  readStoredBill,
} from './bill-auto-charges.reader';
import { BillAutoChargesService } from './bill-auto-charges.service';
import { keepTillOnAmend } from './bill-amend-till';
import { BillService } from './bill.service';
import {
  couponInputOf,
  couponPartsWrong,
  giveWarnings,
  givingKeysOf,
  givingLookOf,
} from './bill-coupons';
import { assertBooksReconcile } from '../../accountsModule/reconcile/books-reconcile.guard';
import { readDraftCheques } from './bill-cheque-details';
import { fillCouponParts, readDraftCoupons } from './bill-draft-coupons';
import { retireCounterAllocations, syncCounterAllocations } from './bill-counter-allocation.helper';
import {
  assertBillPdcHeld,
  cancelBillPdcRegister,
  syncBillPdcRegister,
} from './bill-pdc-posting.helper';
import {
  loadSetOffCredits,
  setOffKey,
  splitSetOffs,
  syncBillAdjustments,
} from '../../../common/posting/bill-adjustment.helper';
import {
  cashTendered,
  chargeLegsOf,
  decimal,
  docTaxOf,
  goodsAlreadyMoved,
  isCreditTender,
  movesGoods,
  partyDebitOf,
  registerChargesOf,
  salesAmountOf,
  setOffAmtOf,
  settledByTenders,
  snapshotFromDto,
  snapshotFromRows,
  type BillSnapshot,
  type BillSnapshotItem,
  type TenderMasterRow,
} from './bill-snapshot';
import type {
  AmendBillDto,
  CancelBillDto,
  PostBillDto,
  ValidateBillDto,
} from './dto/bill-lifecycle.dto';
import type { SaveBillAdjustmentDto } from './dto/save-bill-adjustment.dto';
import type { SaveBillDto } from './dto/save-bill.dto';
import {
  assertBillTypeAtSite,
  billTypeRefusals,
  billVoucherTypeOf,
} from './bill-voucher-type.helper';
import { TillSessionService, type LiveSessionRef } from '../../till/services/till-session.service';
import { TillSessionStatus } from '../../till/types/till-enum';
import {
  BILL_STATUS_CANCELLED,
  BILL_STATUS_DRAFT,
  BILL_STATUS_POSTED,
  BILL_STATUS_SRC_DOC_TYPE,
  BILL_STATUS_SRC_MODULE,
  type BillPayload,
} from './types/bill-api.types';

/**
 * The bill's one-way doors — HANDOVER §2.2 `/validate`, §2.3 `/post`, §2.4
 * `/cancel`, §2.5 `/amend`.
 *
 * `/validate` and `/post` run THE SAME guards over THE SAME snapshot shape; the
 * only difference is `throwOnRefusal`. `/post` is one transaction, flow §5.1
 * steps 1–13, status written LAST so a failure anywhere leaves a DRAFT. A
 * cancel is a reversal, never a delete. An amend is unwind + re-apply +
 * re-post, one transaction, `sb_revision_no + 1`.
 */
// Exported for a caller that owns the save-and-post transaction itself
// (`saveAndPostInTx`, the mobile bill upload): the same bounds as /post.
export const POST_TX_OPTIONS = { timeout: 60_000, maxWait: 10_000 } as const;

type BillKeys = Pick<PostBillDto, 'sbId' | 'sbCompanyId' | 'sbBranchId' | 'sbAccYear'>;

interface PostResult {
  bill: SaleBill;
  gdrId: string | null;
  einvoice: boolean;
  ewaybill: boolean;
  /** Why coupons this bill earned were not given. */
  couponNotes: GiveNote[];
}

/**
 * What `saveAndPostInTx` hands back: the saved bill's keys, and what
 * `afterSaveAndPost` needs once the caller's transaction has committed.
 */
export interface BillSavedAndPosted {
  keys: BillKeys;
  /** Null only when the bill was already POSTED (an idempotent /post). */
  posted: PostResult | null;
}

@Injectable()
export class BillLifecycleService {
  private readonly logger = new Logger(BillLifecycleService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly bills: BillService,
    private readonly salesContext: SalesContextService,
    private readonly statutory: StatutoryService,
    private readonly legs: VoucherPostingService,
    private readonly register: DocRegisterService,
    private readonly stock: SalesStockService,
    private readonly reservations: StockReservationService,
    private readonly loyalty: LoyaltyLedgerService,
    private readonly promo: PromotionUsageService,
    private readonly chargeCarry: ChargeCarryService,
    private readonly dcFulfilment: DcFulfilmentService,
    private readonly saleOrders: SaleOrderService,
    private readonly transportBand: TransportBandService,
    private readonly docBlocks: SalesDocBlocksService,
    private readonly gst: GstGatewayService,
    private readonly audit: AuditLogService,
    private readonly till: TillSessionService,
    // CLOUD_SYNC_ENABLED: an offline site bills Sales Bill (3) only (Voucher
    // Types decision 64, isOfflineSite).
    private readonly config: ConfigService,
    // Delivery tracking (plan §5.2 / §8.4): the computed delivery status and
    // the billed-not-delivered readers behind the D6 guards.
    private readonly deliveryStatus: DeliveryStatusService,
    private readonly deliveryPending: DeliveryPendingService,
    // Sales Bill R3: the freight / loading / unloading save check.
    private readonly autoCharges: BillAutoChargesService,
    private readonly coupons: CouponUseService,
    private readonly couponGiving: CouponGiveService,
  ) {}

  // ═══════════════════════════════════════════════════════════════════════
  //  §2.2 — /bills/validate: the dry run
  // ═══════════════════════════════════════════════════════════════════════

  async validate(dto: ValidateBillDto): Promise<Record<string, unknown>> {
    const ctx = await this.salesContext.resolve(
      { companyId: dto.sbCompanyId, branchId: dto.sbBranchId, deviceId: dto.sbDeviceId },
      SALES_MENU_ID.SALE_BILL,
    );
    const masters = await this.tenderMasters(
      this.prisma,
      (dto.tenders ?? []).map((t) => t.tdTenderId),
    );
    // A charge row that does not say its cdType takes its master's, as the
    // save gives it — so this dry run and the post read the same sign.
    const chargeTypes = await this.bills.chargeTypesOf(this.prisma, dto.charges);
    await this.keepCoupons(dto);
    // P4: the source links as the save will store them, so /validate = /post.
    await resolveSourceLines(
      this.prisma as unknown as Prisma.TransactionClient,
      dto.items as unknown as Record<string, unknown>[] | undefined,
      BILL_SOURCE_KEYS,
      ['SALES_ORDER', 'DELIVERY_CHALLAN'],
    );
    const snap = snapshotFromDto(dto, masters, chargeTypes, ctx.businessToday);
    const guard = createGuardContext({
      overrides: dto.overrides ?? [],
      canOverride: ctx.rights.override,
      throwOnRefusal: false,
      dryRun: true,
    });
    // Delivery tracking decision 42 (round 2): the save refuses a POS bill with
    // Pickup / Dispatch first of all (BILL_DELIVERY_MODE_POS); validate agrees.
    const posMode = posDeliveryModeRefusal(dto.sbBillMode, dto.sbDeliveryMode);
    if (posMode) {
      guard.refusals.push(posMode);
    }
    await this.prisma.$transaction(async (tx) => {
      // Voucher Types plan §7.4: what the save would refuse on the bill's type
      // (VT_BILL_TYPE_REQUIRED / _INVALID on a first save, VT_BILL_TYPE_LOCKED on
      // a saved bill), from the same helper the save throws from. First, as the
      // save meets it first.
      guard.refusals.push(
        ...(await billTypeRefusals(
          tx,
          (companyId, branchId, deviceId, keys) =>
            this.salesContext.values(companyId, branchId, deviceId, keys),
          dto,
          { offlineSite: isOfflineSite(this.config) },
        )),
      );
      // A POSTED bill is validated for its AMEND: judged with the lines and the customer it
      // was posted with, as the amend judges it.
      const posted = await this.postedBillOf(tx, dto);
      await this.runGuards(tx, snap, ctx, guard, {
        adjustments: dto.adjustments,
        arrival: { sessionId: snap.sessionId, docTime: snap.billDatetime, arrivedAt: new Date() },
        ...posted,
      });
      // What each carried charge row may name, as the save checks it before that lock.
      guard.refusals.push(
        ...(await this.bills.carriedRowsDryRun(
          tx,
          dto,
          chargeTypes,
          ctx.rights.override
            ? undefined
            : (client, rows, opts) => this.chargeCarry.overCarried(client, rows, opts),
        )),
      );
      // Review step 6 (U6): the acting user's rate / discount lock, as the save judges it.
      guard.refusals.push(...(await this.bills.rateDiscountDryRun(tx, dto, chargeTypes)));
      // Sales Bill R3 (S4): freight / loading / unloading, as the save checks them.
      guard.refusals.push(...(await this.autoCharges.dryRun(tx, dto)));
      // Delivery tracking Q8 (§8.4 item 1): the customer's oldest bill with
      // goods still in the godown past sales.delivery_old_days. A warning
      // only, never a block — so it is never routed through warn(), which
      // would refuse it at /post.
      await this.oldPendingDeliveryWarning(tx, dto, guard);
      // Nothing is written: the transaction exists only so every read sees
      // one snapshot.
    });
    const proposals = await this.proposals(snap, ctx);
    return {
      ok: guard.refusals.length === 0,
      refusals: guard.refusals,
      warnings: guard.warnings,
      rights: ctx.rights,
      proposals,
    };
  }

  /** POST /bills/points-preview: what the bill on screen will earn when it is saved. */
  async pointsPreview(dto: ValidateBillDto): Promise<{ enabled: boolean; points: number }> {
    const ctx = await this.salesContext.resolve(
      { companyId: dto.sbCompanyId, branchId: dto.sbBranchId, deviceId: dto.sbDeviceId },
      SALES_MENU_ID.SALE_BILL,
    );
    if (!ctx.rights.view) {
      await assertRight(this.prisma, ctx.userId, SALES_MENU_ID.SALE_BILL, 'view');
    }
    if (!ctx.settings.loyaltyEnabled) {
      return { enabled: false, points: 0 };
    }
    const none = { enabled: true, points: 0 };
    const masters = await this.tenderMasters(
      this.prisma,
      (dto.tenders ?? []).map((t) => t.tdTenderId),
    );
    const chargeTypes = await this.bills.chargeTypesOf(this.prisma, dto.charges);
    const snap = snapshotFromDto(dto, masters, chargeTypes, ctx.businessToday);
    const isWalkIn = snap.custId === ctx.settings.defaultCustomerId;
    if (!snap.custId || snap.items.length === 0 || (isWalkIn && !snap.loyaltyMemberId)) {
      return none;
    }
    return this.prisma.$transaction(async (tx) => {
      const party = await this.loyaltyParty(tx, snap, true);
      if (party.off) {
        return none;
      }
      const source = this.loyaltySource(
        snap,
        await this.loyaltyLines(tx, snap),
        snap.loyaltyMemberId,
        party.custGroupId,
      );
      const memberId =
        snap.loyaltyMemberId ??
        (await this.loyalty.resolveMember(tx, source, { autoEnrol: false, isWalkIn })) ??
        // A first bill: the save opens the wallet.
        (ctx.settings.loyaltyAutoEnrol ? source.custId : null);
      if (!memberId) {
        return none;
      }
      const earn = await this.loyalty.earn(tx, { ...source, memberId }, { memberId, dryRun: true });
      return { enabled: true, points: earn.points };
    });
  }

  /** POST /bills/coupon-check: what the coupons do to the bill on screen, or why they do not work. */
  async couponCheck(dto: ValidateBillDto): Promise<CouponCheckAnswer> {
    const ctx = await this.salesContext.resolve(
      { companyId: dto.sbCompanyId, branchId: dto.sbBranchId, deviceId: dto.sbDeviceId },
      SALES_MENU_ID.SALE_BILL,
    );
    if (!ctx.rights.view) {
      await assertRight(this.prisma, ctx.userId, SALES_MENU_ID.SALE_BILL, 'view');
    }
    const masters = await this.tenderMasters(
      this.prisma,
      (dto.tenders ?? []).map((t) => t.tdTenderId),
    );
    const chargeTypes = await this.bills.chargeTypesOf(this.prisma, dto.charges);
    await this.keepCoupons(dto);
    const snap = snapshotFromDto(dto, masters, chargeTypes, ctx.businessToday);
    return this.coupons.preview(
      this.prisma as unknown as Prisma.TransactionClient,
      this.couponInput(snap, ctx, true),
    );
  }

  private couponInput(snap: BillSnapshot, ctx: SalesCallContext, dryRun: boolean) {
    return couponInputOf(snap, {
      day: ctx.businessToday,
      defaultCustomerId: ctx.settings.defaultCustomerId,
      roundOffStep: ctx.settings.roundOffStep,
      dryRun,
    });
  }

  /**
   * What the save leaves as stored when the client does not send it: the round off step, and the coupons (with the
   * coupon parts of the lines it names) of a client that does not know them. So the check reads what the save will.
   */
  private async keepCoupons(dto: ValidateBillDto): Promise<void> {
    if (!dto.sbId || (dto.sbCoupons && dto.sbRoundOffStep !== undefined)) {
      return;
    }
    const bill = await this.prisma.saleBill.findFirst({
      where: {
        sbId: dto.sbId,
        sbAccYear: dto.sbAccYear,
        sbCompanyId: dto.sbCompanyId,
        sbBranchId: dto.sbBranchId,
        sbIsDeleted: false,
      },
      select: { sbStatus: true, sbDraftCoupons: true, sbRoundOffStep: true },
    });
    if (bill) {
      dto.sbRoundOffStep ??= num(bill.sbRoundOffStep);
    }
    if (dto.sbCoupons) {
      return;
    }
    const kept =
      bill?.sbStatus === BILL_STATUS_POSTED
        ? await this.coupons.ofBill(
            this.prisma as unknown as Prisma.TransactionClient,
            {
              companyId: dto.sbCompanyId,
              branchId: dto.sbBranchId,
              accYear: dto.sbAccYear,
              billId: dto.sbId,
            },
            isoToday(),
          )
        : readDraftCoupons(bill?.sbDraftCoupons);
    if (kept.length === 0) {
      return;
    }
    dto.sbCoupons = kept.map(({ lcpCode, amount }) => ({ lcpCode, amount }));
    const lines = await this.prisma.saleBillItem.findMany({
      where: { sbiBillId: dto.sbId, sbiAccYear: dto.sbAccYear, sbiIsDeleted: false },
      select: { sbiId: true, sbiCouponAmt: true },
    });
    const partOf = new Map(lines.map((l) => [l.sbiId, num(l.sbiCouponAmt)]));
    for (const item of dto.items ?? []) {
      item.sbiCouponAmt ??= partOf.get(item.sbiId ?? '');
    }
  }

  /** The stored bill behind a /validate when it is POSTED; {} for a new bill or a draft. */
  private async postedBillOf(
    tx: Prisma.TransactionClient,
    dto: ValidateBillDto,
  ): Promise<{
    priorItems?: SaleBillItem[];
    priorCustId?: string | null;
    priorPosStcd?: string | null;
    stillPosted?: boolean;
  }> {
    const bill = dto.sbId
      ? await tx.saleBill.findFirst({
          where: {
            sbId: dto.sbId,
            sbCompanyId: dto.sbCompanyId,
            sbBranchId: dto.sbBranchId,
            sbStatus: BILL_STATUS_POSTED,
            sbIsDeleted: false,
          },
        })
      : null;
    if (!bill) {
      return {};
    }
    const priorItems = await tx.saleBillItem.findMany({
      where: { sbiBillId: bill.sbId, sbiAccYear: bill.sbAccYear, sbiIsDeleted: false },
    });
    return {
      priorItems,
      priorCustId: bill.sbCustId ?? null,
      priorPosStcd: bill.sbPosStcd,
      stillPosted: true,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  §2.3 — /bills/post: the one-way door
  // ═══════════════════════════════════════════════════════════════════════

  async post(dto: PostBillDto): Promise<BillPayload> {
    const giveCoupons = await this.couponGiving.prepare(givingLookOf(dto), this.mayGive('post'));
    const posted = await this.prisma.$transaction(async (tx) => {
      const bill = await this.bills.lockHeader(tx, dto);
      if (giveCoupons) {
        await this.lockCouponCustomer(tx, dto, bill.sbCustId);
      }
      return this.postDraftInTx(tx, bill, { ...dto, giveCoupons }, new Date());
    }, POST_TX_OPTIONS);
    this.afterPost(posted);
    return this.withCouponNotes(
      await this.withGodownSlips(
        await this.bills.getById(dto.sbId, dto.sbCompanyId, dto.sbBranchId, dto.sbAccYear),
      ),
      posted,
    );
  }

  /** The answer with what the cashier is told about the coupons this bill earned. */
  private withCouponNotes(payload: BillPayload, posted: PostResult | null): BillPayload {
    return { ...payload, warnings: giveWarnings(posted?.couponNotes ?? []) };
  }

  /** No numbers are made for a user whose save will be refused. Asked only when a coupon runs. */
  private mayGive(right: 'post' | 'amend'): () => Promise<boolean> {
    return async () => (await this.salesContext.rights(SALES_MENU_ID.SALE_BILL))[right];
  }

  private async settleCoupons(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    snap: Pick<BillSnapshot, 'refno' | 'billDate' | 'custId' | 'billAmt' | 'tcsAmt'>,
    ctx: SalesCallContext,
    before: BillBefore | null,
  ): Promise<GiveNote[]> {
    const { notes } = await this.couponGiving.settle(tx, {
      ...givingKeysOf(bill),
      billRefno: snap.refno,
      billDate: snap.billDate,
      before,
      custId: snap.custId,
      isWalkIn: snap.custId === ctx.settings.defaultCustomerId,
      billAmt: new Prisma.Decimal(snap.billAmt),
      tcsAmt: new Prisma.Decimal(snap.tcsAmt),
    });
    return notes;
  }

  /** Before any coupon, order or stock row: two bills of one customer count "most per customer" one after the other. */
  private async lockCouponCustomer(
    tx: Prisma.TransactionClient,
    keys: Pick<BillKeys, 'sbCompanyId' | 'sbBranchId'>,
    custId: string | null,
  ): Promise<void> {
    const { defaultCustomerId } = await this.salesContext.settings(
      keys.sbCompanyId,
      keys.sbBranchId,
    );
    await this.couponGiving.lockCustomer(tx, {
      companyId: keys.sbCompanyId,
      custId,
      isWalkIn: custId === defaultCustomerId,
    });
  }

  /**
   * Delivery tracking Q11 (§8.4 item 2): a posted Pickup / Dispatch bill tells
   * the client which godown slips to print — one per godown with the
   * Delivery Sheet tick (gdl_del_sheet) and pending lines. [] otherwise.
   */
  private async withGodownSlips(payload: BillPayload): Promise<BillPayload> {
    const godownSlips =
      payload.sbStatus === BILL_STATUS_POSTED
        ? await billGodownSlips(
            this.prisma as unknown as Prisma.TransactionClient,
            this.deliveryPending,
            {
              sbId: payload.sbId,
              sbAccYear: payload.sbAccYear,
              sbDeliveryMode: payload.sbDeliveryMode,
            },
          )
        : [];
    return { ...payload, godownSlips };
  }

  /** Q8 — BILL_OLD_PENDING_DELIVERY on /bills/validate (WARN, not overridable, never refused). */
  private async oldPendingDeliveryWarning(
    tx: Prisma.TransactionClient,
    dto: ValidateBillDto,
    guard: SalesGuardContext,
  ): Promise<void> {
    if (!dto.sbCustId || (dto.sbBillMode ?? '').toUpperCase() === 'POS') {
      return;
    }
    const raw = await this.salesContext.setting(
      dto.sbCompanyId,
      dto.sbBranchId,
      DELIVERY_SETTING_KEYS.OLD_DAYS,
    );
    const n = Number(raw);
    const oldDays = Number.isInteger(n) && n > 0 ? n : DEFAULT_OLD_DAYS;
    const [oldest] = await oldPendingDeliveries(tx, {
      companyId: dto.sbCompanyId,
      branchId: dto.sbBranchId,
      custId: dto.sbCustId,
      oldDays,
      limit: 1,
    });
    if (!oldest) {
      return;
    }
    const customer = dto.sbCustName ?? '';
    guard.warnings.push({
      code: DELIVERY_ERROR_CODES.BILL_OLD_PENDING_DELIVERY,
      level: 'WARN',
      message: `${customer || 'This customer'} still has ${oldest.billRefno ?? ''} with ${oldest.leftText} not collected after ${oldest.days} days`,
      field: 'sbCustId',
      overridable: false,
      params: {
        customer,
        bill: oldest.billRefno ?? '',
        qty: oldest.leftText,
        days: oldest.days,
      },
    });
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  §2.1 + §2.3 in one call — notes 94 B / 106
  // ═══════════════════════════════════════════════════════════════════════

  /**
   * `/bills/create` with `post: true` (or `sbStatus: 'POSTED'`): the draft
   * save and the whole of `/post` in ONE transaction.
   *
   * Every Save & Post used to be two calls — `/create` (a DRAFT, and the
   * number is issued here) then `/post` — and when `/post` refused something
   * `/validate` had not caught, the draft already existed and its number was
   * gone (on 2026-10-12 alone: bil01125, 26, 27, 32, 34–38, 41, 42 created and
   * deleted again). Here a refusal rolls the save back with the post: no
   * header, no lines, no number consumed, nothing in the list — and the
   * refusal is exactly what `/post` answers (codes, line numbers, the WARN
   * list and `overrides[]`), because it is the same guard run.
   *
   * Judged on the Post right alone (notes 94 A): the save that a posting
   * request makes is part of the post. `/create` without the flag and `/post`
   * on a draft somebody saved on purpose are unchanged.
   */
  async saveAndPost(dto: SaveBillDto): Promise<BillPayload> {
    const giveCoupons = await this.couponGiving.prepare(givingLookOf(dto), this.mayGive('post'));
    let result: BillSavedAndPosted;
    try {
      result = await this.prisma.$transaction(
        (tx) => this.saveAndPostInTx(tx, dto, { giveCoupons }),
        POST_TX_OPTIONS,
      );
    } catch (error: unknown) {
      await this.bills.throwIfDuplicate(error);
      throw error;
    }
    this.afterSaveAndPost(result);
    const k = result.keys;
    return this.withCouponNotes(
      await this.withGodownSlips(
        await this.bills.getById(k.sbId, k.sbCompanyId, k.sbBranchId, k.sbAccYear),
      ),
      result.posted,
    );
  }

  /**
   * The draft save and the whole of `/post`, inside a transaction the CALLER
   * owns: `saveAndPost` above, and the mobile bill upload, which keeps its
   * resend check and the client-uuid stamp in the same transaction. It is
   * the one-call path itself, so a refusal is /post's. The caller runs
   * `afterSaveAndPost` once its transaction has committed, and maps a unique
   * clash with `BillService.throwIfDuplicate`.
   *
   * `giveCoupons` is the answer of CouponGiveService.prepare. The phone does
   * not pass it: its bills give no coupons. `fromPhone`: made on a phone, maybe offline
   * and long ago (bill-line-tax.rule.ts).
   */
  async saveAndPostInTx(
    tx: Prisma.TransactionClient,
    dto: SaveBillDto,
    { giveCoupons = false, fromPhone = false }: { giveCoupons?: boolean; fromPhone?: boolean } = {},
  ): Promise<BillSavedAndPosted> {
    const { post: _post, overrides, ...saveDto } = dto;
    void _post;
    this.bills.prepareSave(saveDto);
    const now = new Date();
    const usesCoupons = !!saveDto.sbCoupons?.length;
    if (usesCoupons || giveCoupons) {
      // Before the save draws the bill number: a counter that waits for a coupon must not hold the number back.
      const draft = saveDto.sbId
        ? await this.bills.lockHeader(tx, { ...saveDto, sbId: saveDto.sbId })
        : null;
      if (giveCoupons) {
        const custId = saveDto.sbCustId === undefined ? draft?.sbCustId : saveDto.sbCustId;
        await this.lockCouponCustomer(tx, saveDto, custId ?? null);
      }
    }
    if (usesCoupons) {
      const { sbCompanyId: companyId, sbBranchId: branchId, sbAccYear: accYear } = saveDto;
      const codes = (saveDto.sbCoupons ?? []).map((c) => c.lcpCode);
      await this.coupons.lock(tx, { companyId, branchId, accYear, billId: null }, codes, isoToday());
    }
    const saved = saveDto.sbId
      ? await this.bills.updateBillInTx(tx, saveDto, { fromPhone })
      : await this.bills.createBillInTx(tx, saveDto, { fromPhone });
    const keys: BillKeys = {
      sbId: saved.sbId,
      sbCompanyId: saved.sbCompanyId,
      sbBranchId: saved.sbBranchId,
      sbAccYear: saved.sbAccYear,
    };
    // Re-read under the row lock, exactly as /post does, so the post sees
    // the row the save left rather than the object the create returned.
    const bill = await this.bills.lockHeader(tx, keys);
    const posted = await this.postDraftInTx(
      tx,
      bill,
      { overrides, adjustments: saveDto.adjustments, chargesChecked: true, giveCoupons, fromPhone },
      now,
    );
    return { keys, posted };
  }

  /** After the caller's commit: what `saveAndPostInTx` leaves to do (the GST queue). */
  afterSaveAndPost(done: BillSavedAndPosted): void {
    this.afterPost(done.posted);
  }

  /**
   * The one-way door itself, on a bill the caller has locked: the status
   * gates, the right, the till, the guards, then `postCore`. Null when the
   * bill is already POSTED (idempotent). Shared by `/post` and the one-call
   * save-and-post so there is one definition of what posting a bill means.
   */
  private async postDraftInTx(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    opts: {
      overrides?: string[];
      adjustments?: SaveBillAdjustmentDto[];
      /** The save in this same transaction has just checked freight / loading / unloading. */
      chargesChecked?: boolean;
      giveCoupons?: boolean;
      fromPhone?: boolean;
    },
    now: Date,
  ): Promise<PostResult | null> {
    if (bill.sbStatus === BILL_STATUS_POSTED) {
      // Idempotent: a POSTED id answers 200 with the same response.
      return null;
    }
    if (bill.sbStatus === BILL_STATUS_CANCELLED) {
      throwSalesLocked('This bill is CANCELLED', SALES_ERROR_CODES.BILL_CANCELLED, 'sbId');
    }
    const ctx = await this.salesContext.resolve(
      { companyId: bill.sbCompanyId, branchId: bill.sbBranchId, deviceId: bill.sbDeviceId },
      SALES_MENU_ID.SALE_BILL,
      tx,
    );
    if (!ctx.rights.post) {
      throwSalesRight('This user may not post on this menu', SALES_ERROR_CODES.RIGHT_POST);
    }
    // Voucher Types decision 64: an offline site posts Sales Bill (3) bills only.
    assertBillTypeAtSite(bill, { offlineSite: isOfflineSite(this.config) });
    const codes = readDraftCoupons(bill.sbDraftCoupons).map((c) => c.lcpCode);
    if (codes.length > 0) {
      await this.coupons.lock(tx, couponKeysOf(bill), codes, ctx.businessToday);
    }
    // The till (TILL_DESIGN.md §7.4): on a counter's device the bill posts
    // in the live session, stamped on the bill and its tender rows BEFORE
    // the snapshot and the voucher read them. Any other device posts as
    // before (resolveForMoney answers null).
    const till = await this.till.resolveForMoney(tx, {
      companyId: bill.sbCompanyId,
      branchId: bill.sbBranchId,
      sessionId: bill.sbSessionId,
      field: 'sbSessionId',
      cashIn: true,
      // An offline till's bill reaches us after its session stopped billing:
      // judged on when it was MADE (REV 2 §2.6 late arrival, §2.7 cut-off).
      docTime: bill.sbBillDatetime ?? null,
      arrivedAt: bill.sbCreatedOn,
      lateArrivalOk: true,
    });
    if (till) {
      await this.stampTillSession(tx, bill, till, ctx.actorName);
    }
    const parts = await this.bills.loadParts(tx, bill);
    const snap = snapshotFromRows(bill, parts.items, parts.charges, parts.tenders);
    const guard = createGuardContext({
      overrides: opts.overrides ?? [],
      canOverride: ctx.rights.override,
      throwOnRefusal: false,
    });
    await this.runGuards(tx, snap, ctx, guard, {
      adjustments: opts.adjustments,
      arrival: opts.fromPhone
        ? 'phone'
        : {
            sessionId: bill.sbSessionId,
            docTime: bill.sbBillDatetime ?? null,
            arrivedAt: bill.sbCreatedOn,
          },
    });
    // Sales Bill R3 (S4): a stored draft is judged with its own kept rates (A2-27). Not again
    // after its own save in save-and-post: since 23-12-2026 the three charges of an order bill
    // come from the order LINES' rates, which no other bill can use up.
    if (bill.sbChargesStamped && !opts.chargesChecked) {
      guard.refusals.push(...(await this.autoCharges.postRefusals(tx, bill)));
    }
    if (guard.refusals.length > 0) {
      throwSalesRefusals('Bill cannot be posted', guard.refusals);
    }
    return this.postCore(tx, bill, parts.items, snap, ctx, {
      adjustments: opts.adjustments,
      now,
      fromStatus: BILL_STATUS_DRAFT,
      giveCoupons: opts.giveCoupons,
    });
  }

  /** After the commit: the e-invoice / e-way bill queue, never inside the transaction. */
  private afterPost(posted: PostResult | null): void {
    if (posted) {
      this.gst.enqueueAfterPost({
        gdrId: posted.gdrId,
        einvoice: posted.einvoice,
        ewaybill: posted.ewaybill,
      });
    }
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  §2.4 — /bills/cancel
  // ═══════════════════════════════════════════════════════════════════════

  /** Could it be cancelled, apart from a living number? The cancel itself, rolled back. */
  askCancel(keys: CancelQuestionKeys): Promise<CancelAnswer> {
    return askCancel(() =>
      this.cancel(
        {
          sbId: keys.id,
          sbCompanyId: keys.companyId,
          sbBranchId: keys.branchId,
          sbAccYear: keys.accYear,
          reason: 'asked',
        },
        true,
      ),
    );
  }

  async cancel(dto: CancelBillDto, asked = false): Promise<Record<string, unknown>> {
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const bill = await this.bills.lockHeader(tx, dto);
      if (bill.sbStatus === BILL_STATUS_CANCELLED) {
        // Idempotent.
        return this.cancelResponse(tx, bill, now);
      }
      if (bill.sbStatus !== BILL_STATUS_POSTED) {
        throwSalesLocked(
          'Only a POSTED bill can be cancelled — a DRAFT is deleted',
          SALES_ERROR_CODES.DOC_NOT_DRAFT,
          'sbId',
        );
      }
      const ctx = await this.salesContext.resolve(
        { companyId: bill.sbCompanyId, branchId: bill.sbBranchId, deviceId: bill.sbDeviceId },
        SALES_MENU_ID.SALE_BILL,
        tx,
      );
      if (!ctx.rights.cancel) {
        throwSalesRight('This user may not cancel on this menu', SALES_ERROR_CODES.RIGHT_CANCEL);
      }
      // Void bill (REV 2 §3.4): a bill whose till session still takes money is
      // voided, not cancelled — the void records what the cancel does not
      // (printed before, minutes after post, the session's n-th) and the
      // session's timeline, Z and reports all see it.
      const live = await this.liveSessionOf(tx, bill.sbSessionId);
      if (live) {
        throwSalesLocked(
          `This bill is in the open till session ${live.tssSessionNo}: void it instead (/bills/void)`,
          SALES_ERROR_CODES.USE_VOID,
          'sbId',
          { sessionNo: live.tssSessionNo, sessionStatus: live.tssStatus } as never,
        );
      }
      // D7: cash taken in a till session whose drawer is already counted is
      // not cancelled — a sale return takes it out of today's drawer.
      await this.till.assertCancellable(tx, {
        sessionId: bill.sbSessionId,
        srcDocType: 'SALE_BILL',
        srcDocId: bill.sbId,
        accYear: bill.sbAccYear,
        field: 'sbId',
      });
      const reversal = await this.cancelIn(tx, bill, ctx, dto.reason, now, { asked });
      return {
        sbId: bill.sbId,
        sbCompanyId: bill.sbCompanyId,
        sbBranchId: bill.sbBranchId,
        sbAccYear: bill.sbAccYear,
        sbStatus: BILL_STATUS_CANCELLED,
        reversalVoucherRefno: reversal.reversalRefno,
        cancelledOn: now.toISOString(),
        warnings: giveWarnings(reversal.couponNotes),
      };
    }, POST_TX_OPTIONS);
  }

  /**
   * The bill's till session while it still takes money (OPEN / SUSPENDED), or
   * null: no session id, an id that names no till session (today's random
   * client uuid), or a session already counting / closed.
   */
  async liveSessionOf(
    tx: Prisma.TransactionClient,
    sessionId: string | null,
  ): Promise<{ tssId: string; tssSessionNo: string; tssStatus: string } | null> {
    if (!sessionId || !/^[0-9a-f-]{36}$/i.test(sessionId)) {
      return null;
    }
    const session = await tx.tillSession.findFirst({
      where: { tssId: sessionId, tssIsDeleted: false },
      select: { tssId: true, tssSessionNo: true, tssStatus: true },
    });
    if (
      !session ||
      ![TillSessionStatus.OPEN, TillSessionStatus.SUSPENDED].includes(
        session.tssStatus as TillSessionStatus,
      )
    ) {
      return null;
    }
    return session;
  }

  /**
   * The cancel proper, on a POSTED bill already locked and judged (rights, the
   * till's say): the unwind (reversal, stock, tenders, loyalty, promotion,
   * register), status CANCELLED, the status log, the audit row, the trial check,
   * and last the GST gate: a living number refuses and all of it rolls back.
   * `/bills/cancel` and `/bills/void` (BillVoidService) both end here — a void
   * is a cancel that is recorded and shown, with no second reversal engine.
   */
  async cancelIn(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    ctx: SalesCallContext,
    reason: string,
    now: Date,
    opts: { action?: 'cancel' | 'void'; asked?: boolean } = {},
  ): Promise<{
    reversalRefno: string | null;
    reversalVoucherId: string | null;
    /** The coupons this bill gave that are used already, and stay. */
    couponNotes: GiveNote[];
  }> {
    const action = opts.action ?? 'cancel';
    const locks = await this.assertUnwindable(tx, bill, ctx, 'cancel');
    await assertSaleBillNotPulled(tx, bill.sbId); // P19: in a sister company purchase
    const items = await tx.saleBillItem.findMany({
      where: { sbiBillId: bill.sbId, sbiAccYear: bill.sbAccYear, sbiIsDeleted: false },
    });
    const given = await this.couponGiving.givenIds(tx, givingKeysOf(bill));
    const hasCoupon = await this.coupons.lock(
      tx,
      couponKeysOf(bill),
      [],
      ctx.businessToday,
      given,
    );
    // The source orders first, before the unwind's stock writes (lock order:
    // sale_order, then stock — lockSourceOrders).
    await lockBillOrders(tx, [bill], [items]);
    // Then its goods, before the reversal draws the company's voucher serial.
    await lockBillGoods(this.stock, tx, bill, [sourceOf(bill)], items.map(goodsOf), 'cancel');
    const reversal = await this.unwind(tx, bill, items, ctx, reason, now);
    if (hasCoupon) {
      const stamp = await this.couponStamp(tx, bill, ctx);
      const freed = await this.coupons.reverse(tx, couponKeysOf(bill), stamp, reason);
      await this.couponGiving.dropFreed(tx, givingKeysOf(bill), freed);
    }
    const { notes: couponNotes } =
      given.length > 0
        ? await this.couponGiving.cancel(tx, givingKeysOf(bill), reason)
        : { notes: [] };
    const cancelled = await tx.saleBill.update({
      where: { sbId_sbAccYear: { sbId: bill.sbId, sbAccYear: bill.sbAccYear } },
      data: { sbStatus: BILL_STATUS_CANCELLED, sbModifiedOn: now, sbModifiedBy: ctx.actorName },
    });
    await this.afterStatusChange(tx, cancelled, items, ctx.actor, now);
    await this.bills.releaseQuotation(tx, cancelled, ctx.actor, now);
    // Delivery tracking §5.2: a cancelled (or voided) bill drops out of BND → NA.
    await this.deliveryStatus.recompute(tx, [{ billId: bill.sbId, billAccYear: bill.sbAccYear }]);
    await appendTxnStatusLog(tx, {
      companyId: bill.sbCompanyId,
      branchId: bill.sbBranchId,
      tenantId: bill.sbTenantId,
      accYear: bill.sbAccYear,
      srcModule: BILL_STATUS_SRC_MODULE,
      srcDocType: BILL_STATUS_SRC_DOC_TYPE,
      srcDocId: bill.sbId,
      srcDocRefno: bill.sbBillRefno,
      event: TxnStatusEvent.CANCELLED,
      fromStatus: BILL_STATUS_POSTED,
      toStatus: BILL_STATUS_CANCELLED,
      changedOn: now,
      changedBy: ctx.actor,
      remarks: reason,
      deviceId: bill.sbDeviceId,
      sessionId: bill.sbSessionId,
    });
    await this.audit.logEntityChange(
      {
        action: 'cancel',
        tableName: 'sale_bill',
        screenName: 'Sale Bill',
        screenType: 'transaction',
        pk: bill.sbId,
        displayName: bill.sbBillRefno || bill.sbId,
        originalRecord: { sbStatus: BILL_STATUS_POSTED },
        modifiedRecord: { sbStatus: BILL_STATUS_CANCELLED },
        userId: ctx.actor,
        notes: action === 'void' ? `Bill voided: ${reason}` : `Bill cancelled: ${reason}`,
      },
      tx,
    );
    // The trial check (notes 47), after every write. The reversal mirrors
    // the original's legs, so the original names every ledger it moved.
    await assertBooksReconcile(tx, {
      companyId: bill.sbCompanyId,
      accYear: bill.sbAccYear,
      ledgerIds: [bill.sbCustId],
      vouchers: bill.sbPostedVoucherId
        ? [{ voucherId: bill.sbPostedVoucherId, accYear: bill.sbAccYear }]
        : [],
    });
    await endCancel(
      () => this.assertNumbersGone(tx, bill, ctx, locks, reason, 'cancel'),
      opts.asked ?? false,
      bill.sbId,
    );
    return { ...reversal, couponNotes };
  }

  private async cancelResponse(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    now: Date,
  ): Promise<Record<string, unknown>> {
    const [row] = bill.sbPostedVoucherId
      ? await tx.$queryRaw<{ refno: string | null; on: Date | null }[]>`
          SELECT r.avh_voucher_refno AS refno, o.avh_status_on AS "on"
            FROM accounts.acc_voucher_header o
            LEFT JOIN accounts.acc_voucher_header r
                   ON r.avh_voucher_id = o.avh_reversal_voucher_id AND r.avh_acc_year = o.avh_reversal_acc_year
           WHERE o.avh_voucher_id = ${bill.sbPostedVoucherId}::uuid AND o.avh_acc_year = ${bill.sbAccYear}::char(9)`
      : [];
    return {
      sbId: bill.sbId,
      sbCompanyId: bill.sbCompanyId,
      sbBranchId: bill.sbBranchId,
      sbAccYear: bill.sbAccYear,
      sbStatus: BILL_STATUS_CANCELLED,
      reversalVoucherRefno: row?.refno ?? null,
      cancelledOn: (row?.on ?? bill.sbModifiedOn ?? now).toISOString(),
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  §2.5 — /bills/amend: R20 on the bill
  // ═══════════════════════════════════════════════════════════════════════

  async amend(dto: AmendBillDto): Promise<BillPayload> {
    const now = new Date();
    // Also true for a bill that gave coupons which are stopped since: it may have to take some back.
    const giving = await this.couponGiving.prepare(givingLookOf(dto), this.mayGive('amend'));
    let posted: PostResult | null = null;
    await this.prisma.$transaction(async (tx) => {
      const bill = await this.bills.lockHeader(tx, {
        sbId: dto.sbId,
        sbCompanyId: dto.sbCompanyId,
        sbBranchId: dto.sbBranchId,
        sbAccYear: dto.sbAccYear,
      });
      if (bill.sbStatus !== BILL_STATUS_POSTED) {
        throwSalesLocked(
          bill.sbStatus === BILL_STATUS_CANCELLED
            ? 'This bill is CANCELLED'
            : 'This bill is a DRAFT — use /bills/create',
          bill.sbStatus === BILL_STATUS_CANCELLED
            ? SALES_ERROR_CODES.BILL_CANCELLED
            : SALES_ERROR_CODES.DOC_NOT_DRAFT,
          'sbId',
        );
      }
      await assertSaleBillNotPulled(tx, bill.sbId); // P19: in a sister company purchase
      const ctx = await this.salesContext.resolve(
        { companyId: bill.sbCompanyId, branchId: bill.sbBranchId, deviceId: bill.sbDeviceId },
        SALES_MENU_ID.SALE_BILL,
        tx,
      );
      if (!ctx.rights.amend) {
        throwSalesRight('This user may not amend on this menu', SALES_ERROR_CODES.RIGHT_AMEND);
      }
      if (!ctx.settings.allowPostedAmend) {
        throwSalesLocked(
          'Amending a posted bill is switched off (sales.allow_posted_amend)',
          SALES_ERROR_CODES.AMEND_OFF,
          'sbId',
        );
      }
      if (bill.sbRevisionNo !== dto.baseRevision) {
        throwSalesLocked(
          `This bill has been amended since you opened it (now revision ${bill.sbRevisionNo}, you sent ${dto.baseRevision}). Reload it and make the change again.`,
          SALES_ERROR_CODES.REVISION_STALE,
          'baseRevision',
        );
      }
      // A bill of the phone gives no coupons, here neither.
      const giveCoupons = giving && !bill.sbClientUuid;
      if (giveCoupons) {
        const custId = dto.sbCustId === undefined ? bill.sbCustId : dto.sbCustId;
        await this.lockCouponCustomer(tx, bill, custId);
      }
      // Lock 2: a declared document is not ours to edit.
      await assertAmendable(tx, bill.sbDocRegisterId);
      const locks = await this.assertUnwindable(tx, bill, ctx, 'amend', dto);
      await this.assertNumbersGone(tx, bill, ctx, locks, dto.editRemark, 'amend');

      const priorItems = await tx.saleBillItem.findMany({
        where: { sbiBillId: bill.sbId, sbiAccYear: bill.sbAccYear, sbiIsDeleted: false },
      });
      const before = await this.bills.getById(
        bill.sbId,
        bill.sbCompanyId,
        bill.sbBranchId,
        bill.sbAccYear,
      );
      fillCouponParts(dto);
      // A client that does not know coupons keeps those of the bill.
      if (!dto.sbCoupons && before.sbCoupons?.length > 0) {
        dto.sbCoupons = before.sbCoupons.map(({ lcpCode, amount }) => ({ lcpCode, amount }));
      }
      await this.coupons.lock(
        tx,
        couponKeysOf(bill),
        (dto.sbCoupons ?? []).map((c) => c.lcpCode),
        ctx.businessToday,
        giveCoupons ? await this.couponGiving.givenIds(tx, givingKeysOf(bill)) : [],
      );

      // 0 · the source orders, old and new, locked BEFORE the unwind's stock
      //     writes (lock order: sale_order, then stock — lockSourceOrders).
      //     P6 R3: the new lines' sources resolved first, so a line naming its
      //     challan line by document + line number has its challan (and that
      //     challan's orders) locked here too, not after the unwind.
      await resolveSourceLines(
        tx,
        dto.items as unknown as Record<string, unknown>[] | undefined,
        BILL_SOURCE_KEYS,
        ['SALES_ORDER', 'DELIVERY_CHALLAN'],
      );
      await lockBillOrders(tx, [bill, dto], [priorItems, dto.items ?? priorItems]);
      // Then the goods of both, old and new lines in one call.
      await lockBillGoods(
        this.stock,
        tx,
        bill,
        [sourceOf(bill), sourceOf(dto)],
        [...priorItems, ...(dto.items ?? [])].map(goodsOf),
        'post',
      );
      // What the bill, as POSTED, holds of its orders' charge rows: its re-post may take that
      // much again though the order has since dropped the row (bill-carried-rows.ts).
      const heldCarry = heldBeforeOf(await readBillCarriedRows(tx, bill.sbId));

      // 1 · unwind — the old money leaves, the old goods come back, DRAFT again.
      //     The voucher is not mirrored: it is restated in place at step 3.
      const { restateVoucherId } = await this.unwind(
        tx,
        bill,
        priorItems,
        ctx,
        `Amended: ${dto.editRemark}`,
        now,
        'amend',
      );
      const draft = await tx.saleBill.update({
        where: { sbId_sbAccYear: { sbId: bill.sbId, sbAccYear: bill.sbAccYear } },
        data: {
          sbStatus: BILL_STATUS_DRAFT,
          sbPostedVoucherId: null,
          sbDocRegisterId: null,
          sbCogsAmt: 0,
          sbLoyaltyEarned: 0,
          sbLoyaltyRedeemed: 0,
          sbLoyaltyEarnPoints: 0,
          sbLoyaltyRedeemPoints: 0,
          sbModifiedOn: now,
          sbModifiedBy: ctx.actorName,
        },
      });
      await appendTxnStatusLog(tx, {
        companyId: bill.sbCompanyId,
        branchId: bill.sbBranchId,
        tenantId: bill.sbTenantId,
        accYear: bill.sbAccYear,
        srcModule: BILL_STATUS_SRC_MODULE,
        srcDocType: BILL_STATUS_SRC_DOC_TYPE,
        srcDocId: bill.sbId,
        srcDocRefno: bill.sbBillRefno,
        event: TxnStatusEvent.AMENDED,
        fromStatus: BILL_STATUS_POSTED,
        toStatus: BILL_STATUS_DRAFT,
        changedOn: now,
        changedBy: ctx.actor,
        remarks: dto.editRemark,
        deviceId: bill.sbDeviceId,
        sessionId: bill.sbSessionId,
      });

      // 2 · apply the new payload through the ONE definition of a bill edit.
      const { baseRevision: _b, editRemark: _e, overrides: _o, printAfter: _p, ...saveDto } = dto;
      void _b;
      void _e;
      void _o;
      void _p;
      await keepTillOnAmend(tx, bill, saveDto);
      const { updated, items } = await this.bills.applySaveInTx(
        tx,
        draft,
        saveDto,
        ctx.actor,
        now,
        {
          notes: `Bill amended (revision ${bill.sbRevisionNo} → ${bill.sbRevisionNo + 1}): ${dto.editRemark}`,
          amend: true,
        },
      );

      // 3 · re-post, same guards as /post, and the revision counter.
      const parts = await this.bills.loadParts(tx, updated);
      const snap = snapshotFromRows(updated, items, parts.charges, parts.tenders);
      const guard = createGuardContext({
        overrides: dto.overrides ?? [],
        canOverride: ctx.rights.override,
        throwOnRefusal: false,
      });
      await this.runGuards(tx, snap, ctx, guard, {
        adjustments: dto.adjustments,
        priorItems,
        priorCustId: bill.sbCustId ?? null,
        priorPosStcd: bill.sbPosStcd,
      });
      if (guard.refusals.length > 0) {
        throwSalesRefusals('Bill cannot be amended', guard.refusals);
      }
      posted = await this.postCore(tx, updated, items, snap, ctx, {
        adjustments: dto.adjustments,
        now,
        fromStatus: BILL_STATUS_DRAFT,
        revisionNo: bill.sbRevisionNo + 1,
        restateVoucherId,
        // The unwind gave nothing back to the orders' reservations: the
        // re-post moves them by new − old (afterStatusChange).
        priorItems,
        heldCarry,
        giveCoupons,
        couponsBefore: { custId: bill.sbCustId, paid: amountPaid(bill.sbBillAmt, bill.sbTcsAmt) },
      });
      await this.audit.logEntityChange(
        {
          action: 'update',
          tableName: 'sale_bill',
          screenName: 'Sale Bill',
          screenType: 'transaction',
          pk: bill.sbId,
          displayName: bill.sbBillRefno || bill.sbId,
          originalRecord: before,
          modifiedRecord: {
            ...(saveDto as unknown as Record<string, unknown>),
            sbRevisionNo: bill.sbRevisionNo + 1,
          },
          userId: ctx.actor,
          notes: `Bill amended to revision ${bill.sbRevisionNo + 1}: ${dto.editRemark}`,
        },
        tx,
      );
    }, POST_TX_OPTIONS);

    if (posted) {
      const p = posted as PostResult;
      this.gst.enqueueAfterPost({ gdrId: p.gdrId, einvoice: p.einvoice, ewaybill: p.ewaybill });
    }
    return this.withCouponNotes(
      await this.bills.getById(dto.sbId, dto.sbCompanyId, dto.sbBranchId, dto.sbAccYear),
      posted,
    );
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  The guards — flow §9, one list for validate, post and amend
  // ═══════════════════════════════════════════════════════════════════════

  async runGuards(
    tx: Prisma.TransactionClient,
    snap: BillSnapshot,
    ctx: SalesCallContext,
    g: SalesGuardContext,
    opts: {
      adjustments?: SaveBillAdjustmentDto[];
      /** Amend: the lines as they were posted (the delivery hold allows less, not more). */
      priorItems?: SaleBillItem[];
      /** Amend: the customer the bill was posted for (null = none; undefined = not an amend). */
      priorCustId?: string | null;
      /** Amend: the place of supply the bill was posted with. */
      priorPosStcd?: string | null;
      /** Not an amend: when the bill was made and reached this server (a late one is not lost). */
      arrival?: BillTaxContext['arrival'];
      /**
       * /validate of a POSTED bill: nothing is unwound, so its orders still count its own
       * quantity as delivered. An amend has already given that back.
       */
      stillPosted?: boolean;
    },
  ): Promise<void> {
    const s = ctx.settings;
    const today = ctx.businessToday; // txn date rule P0 §4.4 (J)

    // 2 · the year and its partitions (400 either way — a request problem).
    await assertAccYearWritable(tx, snap.companyId, snap.accYear, 'sbAccYear');
    await assertVoucherPartitionExists(tx, snap.accYear, 'sbAccYear');

    // 3 · the calendar.
    if (snap.billDate > today) {
      refuse(
        g,
        SALES_ERROR_CODES.BACKDATE,
        `A bill cannot be dated ${snap.billDate}, which is in the future`,
        { field: 'sbBillDate' },
      );
    } else if (snap.billDate !== today && s.backdateMode !== 'ALLOW') {
      const msg = `This bill is dated ${snap.billDate}, before today (${today})`;
      if (s.backdateMode === 'REFUSE') {
        refuse(g, SALES_ERROR_CODES.BACKDATE, msg, { field: 'sbBillDate' });
      } else {
        // warn(g, SALES_ERROR_CODES.BACKDATE, msg, { field: 'sbBillDate' });
      }
    }
    if (await loadDayClosed(tx, snap.companyId, snap.branchId, snap.billDate)) {
      refuse(
        g,
        SALES_ERROR_CODES.DAY_CLOSED,
        `The books for ${snap.billDate} are closed at this branch`,
        { field: 'sbBillDate' },
      );
    }

    // 5 · the party. Every accounting row is raised AGAINST somebody.
    if (!snap.custId) {
      refuse(
        g,
        SALES_ERROR_CODES.CUSTOMER_REQUIRED,
        'A bill must name a customer to post: its voucher and receivable are raised against the customer ledger (the walk-in customer has one too)',
        { field: 'sbCustId' },
      );
    }
    if (snap.items.length === 0) {
      refuse(g, SALES_ERROR_CODES.STOCK_QTY_MISMATCH, 'A bill with no lines cannot be posted', {
        field: 'items',
      });
    }
    // Sales Bill rework R2, C8 (b): a line on another branch's godown. This list
    // runs on /validate, /post of a draft and /amend, never on retender / void,
    // so a POSTED bill that already holds one is left as it is (owner answer 5).
    for (const r of await billLineGodownRefusals(tx, snap.branchId, snap.items)) {
      refuse(g, r.code, r.message, { field: r.field, line: r.line, params: r.params });
    }
    // R2 review m7: a NEW line whose item is not for sale (item_allow_sales off).
    // Owner 19-12 "new lines only": compared with the bill as posted (amend) or as
    // stored (validate of a saved bill, post of a draft); carried lines are exempt.
    const priorLines = opts.priorItems
      ? priorLinesOf(opts.priorItems)
      : await storedBillLines(tx, snap.sbId, snap.accYear);
    for (const r of await billLineNotForSaleRefusals(tx, snap.items, priorLines)) {
      refuse(g, r.code, r.message, { field: r.field, line: r.line, params: r.params });
    }

    // A taxed line whose place of supply left it without tax (owner 02-01-2027).
    for (const r of await billLineTaxRefusals(tx, snap, snap.items, {
      posted: opts.priorItems && {
        posStcd: opts.priorPosStcd ?? null,
        lines: taxLinesOf(opts.priorItems),
      },
      arrival: opts.priorItems ? undefined : opts.arrival,
    })) {
      refuse(g, r.code, r.message, { field: r.field, line: r.line, params: r.params });
    }

    // 6 · salesmen — the guard that replaces a foreign key.
    await assertSalesmen(tx, snap.companyId, snap.salesmanId.length ? snap.salesmanId : null, {
      field: 'sbSalesmanId',
    });
    if (s.salesmanMandatory && snap.salesmanId.length === 0) {
      refuse(
        g,
        SALES_ERROR_CODES.SALESMAN_INVALID,
        'A salesman is mandatory on every bill (sales.salesman_mandatory)',
        { field: 'sbSalesmanId' },
      );
    }

    // 7 · the law — 269ST cash limit and PAN / Form 60.
    const cash = cashTendered(snap);
    if (cash > 0 && snap.custId) {
      const [row] = await tx.$queryRaw<{ cash: Prisma.Decimal | null }[]>`
        SELECT SUM(t.td_amount) AS cash
          FROM accounts.acc_tender_detail t
          JOIN sales.sale_bill b ON b.sb_id = t.td_src_doc_id AND b.sb_acc_year = t.td_acc_year
         WHERE t.td_party_ledger_id = ${snap.custId}::uuid AND t.td_tender_type_id = ${TENDER_TYPE.CASH}
           AND t.td_doc_date = ${snap.billDate}::date AND t.td_is_deleted = false AND t.td_is_voided = false
           AND t.td_src_module = 'SALES' AND t.td_src_doc_type = 'SALE_BILL'
           AND b.sb_status = 'POSTED' AND b.sb_id <> ${snap.sbId ?? '00000000-0000-0000-0000-000000000000'}::uuid`;
      // const cashToday = num(row?.cash);
      // const isWalkIn = snap.custId === s.defaultCustomerId;
      // const limit = await this.statutory.assertCashLimit(
      //   snap.companyId,
      //   isWalkIn ? cash : cash + cashToday,
      //   snap.billDate,
      //   tx,
      // );
      // if (limit.exceeded && limit.limit) {
      //   const st = {
      //     code: limit.limit.code,
      //     value: limit.limit.value,
      //     effectiveFrom: limit.limit.effectiveFrom,
      //     isCompanyOverride: limit.limit.isCompanyOverride,
      //   };
      //   const msg = `Cash received from this party today (${round2(cash + (isWalkIn ? 0 : cashToday))}) reaches the ${limit.limit.label} limit of ${limit.limit.value}`;
      //   // if (limit.limit.enforce === 'REFUSE') {
      //   //   refuse(g, SALES_ERROR_CODES.CASH_LIMIT, msg, { field: 'tenders', statutory: st });
      //   // } else {
      //   //   warn(g, SALES_ERROR_CODES.CASH_LIMIT, msg, { field: 'tenders', statutory: st });
      //   // }
      // }
      // const pan = await this.statutory.assertPanOrForm60(snap.companyId, cash, snap.billDate, tx);
      // if (pan.required && pan.limit && !snap.custPan && !snap.form60Ref) {
      //   refuse(
      //     g,
      //     SALES_ERROR_CODES.PAN_REQUIRED,
      //     `A cash sale above ${pan.limit.value} needs the customer's PAN or a Form 60 reference`,
      //     {
      //       field: 'sbCustPan',
      //       statutory: {
      //         code: pan.limit.code,
      //         value: pan.limit.value,
      //         effectiveFrom: pan.limit.effectiveFrom,
      //         isCompanyOverride: pan.limit.isCompanyOverride,
      //       },
      //     },
      //   );
      // }
    }

    // HSN digits — INFO, never blocks.
    // const hsn = await this.statutory.hsnDigits(snap.companyId, snap.billDate, tx);
    // if (hsn.digits) {
    //   for (const i of snap.items) {
    //     if (!i.isService && (i.hsnCode ?? '').trim().length < hsn.digits) {
    //       g.warnings.push({
    //         code: SALES_ERROR_CODES.HSN_DIGITS,
    //         level: 'INFO',
    //         message: `Line ${i.lineNo}: HSN ${i.hsnCode ?? '(blank)'} is shorter than the ${hsn.digits} digits this company must report`,
    //         line: i.lineNo,
    //         overridable: false,
    //       } satisfies SalesWarning);
    //     }
    //   }
    // }

    // 8 · the money.
    const separately = s.postSchemeDiscSeparately;
    const debit = partyDebitOf(snap, separately);
    if (Math.abs(debit - snap.billAmt) > 0.01) {
      refuse(
        g,
        SALES_ERROR_CODES.AMOUNT_MISMATCH,
        `The bill does not add up: taxable + tax + charges + round-off + TCS − discounts make ${debit.toFixed(2)}, the bill says ${snap.billAmt.toFixed(2)}`,
        { field: 'sbBillAmt' },
      );
    }
    // sbTaxAmt is the lines' GST plus each separately posted charge's own GST,
    // signed: a freight charge's GST adds, a deducting charge's comes off.
    const docTax = docTaxOf(snap);
    if (Math.abs(docTax - snap.taxAmt) > 0.01) {
      refuse(
        g,
        SALES_ERROR_CODES.AMOUNT_MISMATCH,
        `Line and charge taxes total ${docTax.toFixed(2)} but sbTaxAmt says ${snap.taxAmt.toFixed(2)}`,
        { field: 'sbTaxAmt' },
      );
    }
    const tendered = round2(snap.tenders.reduce((t, x) => t + x.amount, 0));
    assertTenderTotal(g, tendered + setOffAmtOf(snap), snap.billAmt, s);
    // A bill with an outstanding must be CREDIT, or carry a credit tender.
    const settled = settledByTenders(snap) + setOffAmtOf(snap);
    const outstanding = round2(snap.billAmt - settled);
    if (outstanding > 0.01 && snap.custId) {
      if (
        snap.custId === s.defaultCustomerId &&
        !snap.tenders.some((t) => t.tenderTypeId === TENDER_TYPE.TEMP_CREDIT)
      ) {
        refuse(
          g,
          SALES_ERROR_CODES.TEMP_CREDIT_DETAILS_MISSING,
          `The walk-in customer cannot owe ${outstanding.toFixed(2)} — add a TEMP_CR tender with the person's name and mobile, or collect it`,
          { field: 'tenders' },
        );
      }
      await assertCreditLimit(
        tx,
        g,
        { custId: snap.custId, partyLedgerId: snap.custId },
        snap.companyId,
        outstanding,
        s,
        snap.billDate,
      );
    }

    // Discount caps.
    // R2 review m2: a line priced from its held lot's own sticker has no minimum (owner,
    // 19-12); only lines the REFUSE rule would stop, and only those holding a lot, are asked.
    const lotPriced =
      s.rateBelowMinMode === 'REFUSE'
        ? await lotPricedLines(
            tx,
            {
              companyId: snap.companyId,
              branchId: snap.branchId,
              custId: snap.custId,
              billDate: snap.billDate,
            },
            snap.items.filter(
              (i) =>
                !!i.lotId &&
                !i.isFree &&
                i.minPrice !== null &&
                i.minPrice > 0 &&
                i.rate < i.minPrice - 0.001,
            ),
          )
        : new Set<BillSnapshotItem>();
    for (const i of snap.items) {
      // if (s.maxLineDiscPerc < 100 && i.itemDiscPerc > s.maxLineDiscPerc + 0.001) {
      //   warn(
      //     g,
      //     SALES_ERROR_CODES.DISC_CAP,
      //     `Line ${i.lineNo}: ${i.itemDiscPerc}% discount exceeds the ${s.maxLineDiscPerc}% line cap`,
      //     { field: 'items', line: i.lineNo },
      //   );
      // }
      if (
        s.rateBelowMinMode !== 'ALLOW' &&
        i.minPrice !== null &&
        i.minPrice > 0 &&
        !i.isFree &&
        i.rate < i.minPrice - 0.001 &&
        !lotPriced.has(i)
      ) {
        const msg = `Line ${i.lineNo}: rate ${i.rate} is below the minimum ${i.minPrice}`;
        if (s.rateBelowMinMode === 'REFUSE') {
          refuse(g, SALES_ERROR_CODES.RATE_BELOW_MIN, msg, { field: 'items', line: i.lineNo });
        } else {
          // warn(g, SALES_ERROR_CODES.RATE_BELOW_MIN, msg, { field: 'items', line: i.lineNo });
        }
      }
    }
    // if (s.maxBillDiscPerc < 100 && snap.grossAmt > 0) {
    //   const disc = snap.itemDisc + snap.splDisc + snap.schDisc + snap.billSchDisc + snap.cashDisc;
    //   const perc = (disc / snap.grossAmt) * 100;
    //   if (perc > s.maxBillDiscPerc + 0.001) {
    //     warn(
    //       g,
    //       SALES_ERROR_CODES.DISC_CAP,
    //       `Discounts of ${round2(disc)} are ${perc.toFixed(2)}% of the bill, over the ${s.maxBillDiscPerc}% cap`,
    //       { field: 'sbCashDisc' },
    //     );
    //   }
    // }

    // Tender master limits.
    // const masters = await this.tenderMasters(
    //   tx,
    //   snap.tenders.map((t) => t.tenderId),
    // );
    // for (const t of snap.tenders) {
    //   const m = t.tenderId ? masters.get(t.tenderId) : undefined;
    //   if (!m) {
    //     continue;
    //   }
    //   if (
    //     m.tnd_min_amount !== null &&
    //     num(m.tnd_min_amount) > 0 &&
    //     t.amount < num(m.tnd_min_amount)
    //   ) {
    //     warn(
    //       g,
    //       SALES_ERROR_CODES.TENDER_MIN_MAX,
    //       `${m.tnd_name ?? 'Tender'} ${t.amount} is below its minimum ${num(m.tnd_min_amount)}`,
    //       { field: 'tenders' },
    //     );
    //   }
    //   if (
    //     m.tnd_max_amount !== null &&
    //     num(m.tnd_max_amount) > 0 &&
    //     t.amount > num(m.tnd_max_amount)
    //   ) {
    //     warn(
    //       g,
    //       SALES_ERROR_CODES.TENDER_MIN_MAX,
    //       `${m.tnd_name ?? 'Tender'} ${t.amount} is above its maximum ${num(m.tnd_max_amount)}`,
    //       { field: 'tenders' },
    //     );
    //   }
    //   if (m.tnd_daily_limit !== null && num(m.tnd_daily_limit) > 0) {
    //     const [d] = await tx.$queryRaw<{ used: Prisma.Decimal | null }[]>`
    //       SELECT SUM(td_amount) AS used FROM accounts.acc_tender_detail
    //        WHERE td_tender_id = ${t.tenderId}::uuid AND td_doc_date = ${snap.billDate}::date
    //          AND td_branch_id = ${snap.branchId}::uuid AND td_is_deleted = false AND td_is_voided = false
    //          AND td_src_doc_id <> ${snap.sbId ?? '00000000-0000-0000-0000-000000000000'}::uuid`;
    //     if (num(d?.used) + t.amount > num(m.tnd_daily_limit)) {
    //       warn(
    //         g,
    //         SALES_ERROR_CODES.TENDER_DAILY_LIMIT,
    //         `${m.tnd_name ?? 'Tender'} would exceed its daily limit of ${num(m.tnd_daily_limit)}`,
    //         { field: 'tenders' },
    //       );
    //     }
    //   }
    // }

    // 9 · the sources — an order line and a challan line may not be over-taken.
    await this.guardSources(tx, snap, g, s.allowBillOverOrderQty, opts.priorItems, {
      allowChange: s.allowCustomerChangeOnImport,
      priorCustId: opts.priorCustId,
      stillPosted: opts.stillPosted,
    });
    // The goods right after the orders: before the offers' rows and any voucher serial.
    if (!g.dryRun && snap.sbId) {
      await lockBillGoods(
        this.stock,
        tx,
        {
          sbId: snap.sbId,
          sbCompanyId: snap.companyId,
          sbBranchId: snap.branchId,
          sbAccYear: snap.accYear,
          sbDeviceId: snap.deviceId,
        },
        [{ srcDocType: snap.srcDocType, srcDocId: snap.srcDocId }],
        snap.items,
        'post',
      );
    }

    // 9b · coupons: judged before the offers, which must know what belongs to a coupon.
    await this.guardCoupons(tx, snap, ctx, g);

    // 10 · offers: on now, for this customer, within their limits (owner 25-12: an offer that
    // has ended by the time the bill is saved is refused; an offline shop is only told).
    const offers = this.promoApplied(snap);
    if (offers.length > 0) {
      const issues = await this.promo.check(tx, this.promoDoc(snap), offers, {
        lock: !g.dryRun,
        isWalkIn: snap.custId !== null && snap.custId === s.defaultCustomerId,
        prior: opts.priorItems
          ? { applied: this.priorOffers(opts.priorItems), custId: opts.priorCustId ?? null }
          : undefined,
      });
      for (const issue of issues) {
        const line = snap.items.find((i) => i.schemeId === issue.schemeId)?.lineNo;
        if (issue.code === SALES_ERROR_CODES.COUPON_NOT_OFFER) {
          refuse(g, issue.code, 'A coupon works only with its number', { field: 'sbCoupons', line });
          continue;
        }
        const msg = `Offer ${issue.name} ${issue.reason}`;
        const note = { field: 'sbiSchemeId', line, params: { offer: issue.name, reason: issue.reason } };
        if (isOfflineSite(this.config)) {
          info(g, issue.code, msg, note);
        } else {
          refuse(g, issue.code, msg, note);
        }
      }
    }

    // 11 · loyalty — a redemption within its caps.
    const loyaltyTenders = snap.tenders.filter((t) => t.tenderTypeId === TENDER_TYPE.LOYALTY);
    if (loyaltyTenders.length > 0) {
      const memberId = snap.loyaltyMemberId;
      const party = await this.loyaltyParty(tx, snap, s.loyaltyEnabled);
      if (party.off) {
        refuse(g, SALES_ERROR_CODES.LOYALTY_CAP, party.off, { field: 'tenders' });
      } else if (!memberId) {
        refuse(
          g,
          SALES_ERROR_CODES.LOYALTY_CAP,
          'This bill redeems points but names no loyalty member',
          { field: 'sbLoyaltyMemberId' },
        );
      } else {
        const lines = await this.loyaltyLines(tx, snap);
        const preview = await this.loyalty.preview(
          this.loyaltySource(snap, lines, memberId, party.custGroupId),
          tx,
        );
        // /validate of a POSTED bill: nothing is unwound, so the points this bill itself spent
        // are still out of the wallet. Its amend gives them back before it checks.
        const redeemable =
          preview.redeemable + (opts.stillPosted ? await this.ownRedeemed(tx, snap) : 0);
        const points = loyaltyTenders.reduce((t, x) => t + x.unitsUsed, 0);
        const amount = loyaltyTenders.reduce((t, x) => t + x.amount, 0);
        if (!preview.allowPointRedeem) {
          refuse(g, SALES_ERROR_CODES.LOYALTY_CAP, 'The scheme does not allow point redemption', {
            field: 'tenders',
          });
        }
        if (points > redeemable + 0.0001) {
          refuse(
            g,
            SALES_ERROR_CODES.LOYALTY_CAP,
            `Redeeming ${points} points but only ${redeemable} are redeemable today`,
            { field: 'tenders' },
          );
        }
        if (preview.minPoints > 0 && points < preview.minPoints) {
          refuse(
            g,
            SALES_ERROR_CODES.LOYALTY_CAP,
            `At least ${preview.minPoints} points must be redeemed at a time`,
            { field: 'tenders' },
          );
        }
        if (preview.maxPoints !== null && points > preview.maxPoints) {
          refuse(
            g,
            SALES_ERROR_CODES.LOYALTY_CAP,
            `At most ${preview.maxPoints} points may be redeemed on one bill`,
            { field: 'tenders' },
          );
        }
        if (preview.maxRedeemAmount !== null && amount > preview.maxRedeemAmount + 0.01) {
          refuse(
            g,
            SALES_ERROR_CODES.LOYALTY_CAP,
            `Redemption ${amount} exceeds the scheme's cap of ${preview.maxRedeemAmount} on this bill`,
            { field: 'tenders' },
          );
        }
        if (preview.rate > 0 && Math.abs(points * preview.rate - amount) > 0.01) {
          refuse(
            g,
            SALES_ERROR_CODES.LOYALTY_CAP,
            `${points} points at ${preview.rate} per point is ${round2(points * preview.rate)}, not ${amount}`,
            { field: 'tenders' },
          );
        }
      }
    }

    // 12 · temporary credit (31).
    for (const t of snap.tenders.filter((x) => x.tenderTypeId === TENDER_TYPE.TEMP_CREDIT)) {
      if (!t.tempCredit?.name || !t.tempCredit.mobile) {
        refuse(
          g,
          SALES_ERROR_CODES.TEMP_CREDIT_DETAILS_MISSING,
          'A temporary credit needs the name and mobile of the person who owes it',
          { field: 'tenders' },
        );
        continue;
      }
      if (s.tempCreditMaxDays > 0 && t.tempCredit.days > s.tempCreditMaxDays) {
        refuse(
          g,
          SALES_ERROR_CODES.TEMP_CREDIT_DAYS,
          `A temporary credit may run at most ${s.tempCreditMaxDays} days`,
          { field: 'tenders' },
        );
      }
      if (s.tempCreditMaxAmount > 0 && t.amount > s.tempCreditMaxAmount) {
        refuse(
          g,
          SALES_ERROR_CODES.TEMP_CREDIT_AMOUNT,
          `A temporary credit may be at most ${s.tempCreditMaxAmount}`,
          { field: 'tenders' },
        );
      }
      if (s.tempCreditBlockOpen !== 'OFF') {
        const [open] = await tx.$queryRaw<{ n: bigint; bal: Prisma.Decimal | null }[]>`
          SELECT COUNT(*) AS n, SUM(atc_balance_amount) AS bal FROM accounts.acc_temp_credit
           WHERE atc_company_id = ${snap.companyId}::uuid AND atc_mobile = ${t.tempCredit.mobile}
             AND atc_status IN ('OPEN', 'PARTIAL') AND atc_is_deleted = false
             AND atc_src_doc_id <> ${snap.sbId ?? '00000000-0000-0000-0000-000000000000'}::uuid`;
        if (Number(open?.n ?? 0) > 0) {
          const msg = `${t.tempCredit.mobile} already has ${Number(open?.n)} open temporary credit(s) totalling ${num(open?.bal)}`;
          if (s.tempCreditBlockOpen === 'REFUSE') {
            refuse(g, SALES_ERROR_CODES.TEMP_CREDIT_OPEN, msg, { field: 'tenders' });
          } else {
            // warn(g, SALES_ERROR_CODES.TEMP_CREDIT_OPEN, msg, { field: 'tenders' });
          }
        }
      }
    }

    // 13 · adjustments, when the post body names them — each header figure
    //      against its own kind of credit: advances, then credit notes.
    if (opts.adjustments && opts.adjustments.length > 0 && snap.custId) {
      const split = splitSetOffs(opts.adjustments, await loadSetOffCredits(tx, opts.adjustments));
      for (const [field, total, declared, kind] of [
        ['sbAdvanceAmt', round2(split.advance), snap.advanceAmt, 'advance'],
        ['sbNoteAdjAmt', round2(split.note), snap.noteAdjAmt, 'credit-note'],
      ] as const) {
        if (Math.abs(total - declared) > 0.01) {
          refuse(
            g,
            SALES_ERROR_CODES.AMOUNT_MISMATCH,
            `${kind} adjustments total ${total} but ${field} says ${declared}`,
            { field },
          );
        }
      }
    }

    // 14 · e-way bill: applicable but the band is empty.
    // const company = await this.company(tx, snap.companyId);
    // const inter = supplyNatureOf(company?.comp_state_code, snap.posStcd) === 'INTER';
    // const eway = await this.statutory.ewayApplicable(
    //   snap.companyId,
    //   snap.billAmt,
    //   snap.billDate,
    //   { interState: inter, stateCode: snap.posStcd },
    //   tx,
    // );
    // if (eway.applicable && snap.billMode !== 'POS') {
    //   // The band the BODY carries wins: a /validate of a draft that has not
    //   // been saved yet has no stored band, and was told "transport missing"
    //   // for it (E-WAY-DB). A body that says nothing about transport reads the
    //   // stored band, as post and amend do.
    //   const band =
    //     snap.transport !== undefined
    //       ? snap.transport
    //       : snap.sbId
    //         ? await this.transportBand.read(
    //             { docType: 'SALE_BILL', docId: snap.sbId, accYear: snap.accYear },
    //             tx,
    //           )
    //         : null;
    //   if (!band || (!band.transporterId && !band.transporterName && !band.lrNo)) {
    //     warn(
    //       g,
    //       SALES_ERROR_CODES.EWAY_TRANSPORT_MISSING,
    //       `An e-way bill is required for this consignment (${snap.billAmt} ${inter ? 'inter' : 'intra'}-state) and the transport band is empty`,
    //       { field: 'transport' },
    //     );
    //   }
    // }

    // 15 · stock — what the engine will say, said early.
    // for (const i of snap.items) {
    //   if (i.isService || i.srcDocType === 'DELIVERY_CHALLAN' || i.qty <= 0) {
    //     continue;
    //   }
    //   const [row] = await tx.$queryRaw<{ on_hand: Prisma.Decimal | null }[]>`
    //     SELECT SUM(sbl_available_qty) AS on_hand FROM stock.stock_balance
    //      WHERE sbl_company_id = ${snap.companyId}::uuid AND sbl_branch_id = ${snap.branchId}::uuid
    //        AND sbl_godown_id = ${i.godownId}::uuid AND sbl_item_id = ${i.itemId}::uuid
    //        AND sbl_bucket = ${i.bucket} AND sbl_is_deleted = false`;
    //   const factor = i.toBaseFactor ?? 1;
    //   if (num(row?.on_hand) < i.qty * factor - 0.0005) {
    //     g.warnings.push({
    //       code: SALES_ERROR_CODES.STOCK_NEGATIVE,
    //       level: 'INFO',
    //       message: `Line ${i.lineNo}: ${num(row?.on_hand)} on hand in this godown against ${round2(i.qty * factor)} billed — the item's negative-stock policy decides at post`,
    //       line: i.lineNo,
    //       overridable: false,
    //     });
    //   }
    // }
  }

  private async guardSources(
    tx: Prisma.TransactionClient,
    snap: BillSnapshot,
    g: SalesGuardContext,
    allowOverOrder: boolean,
    priorItems?: SaleBillItem[],
    /** sales.allow_customer_change_on_import, and at an amend the customer the bill was posted for. */
    party: { allowChange: boolean; priorCustId?: string | null; stillPosted?: boolean } = {
      allowChange: false,
    },
  ): Promise<void> {
    const orderLines = snap.items.filter((i) => i.srcDocType === 'SALES_ORDER' && i.srcItemId);
    const dcLines = snap.items.filter((i) => i.srcDocType === 'DELIVERY_CHALLAN' && i.srcItemId);
    // Only a CONFIRMED or PARTIAL order is billable — the same rule
    // /bills/open-sources lists by. It was only ever enforced there, so a
    // whole-order import of a DRAFT posted, and drew down an order nobody had
    // confirmed. Checked by order, from the header and every line, so a line
    // that names its order without a line id is caught too.
    const orderIds = [
      ...new Set(
        [
          snap.srcDocType === 'SALES_ORDER' ? snap.srcDocId : null,
          ...snap.items.map((i) => (i.srcDocType === 'SALES_ORDER' ? i.srcDocId : null)),
        ].filter((id): id is string => !!id),
      ),
    ];
    // P6 S1 (decision 36: orders → challan headers → challan lines → stock):
    // the orders the bill's CHALLANS came from are locked in the same so_id
    // order as its own, before any challan row (the bill re-derives them late,
    // in afterStatusChange; a challan cancel / return holds them first). A
    // challan named without its line has its orders locked too: its bill's
    // freight / loading / unloading are judged on them (Sales Bill R3).
    const viaChallans = await dcSourceOrdersOfLines(
      tx,
      await readChallanLineIds(tx, snap.srcDocType, snap.srcDocId, snap.items),
    );
    if (viaChallans.orderIds.length > 0 || viaChallans.orderLineIds.length > 0) {
      await lockSourceOrders(
        tx,
        [...orderIds, ...viaChallans.orderIds],
        [...orderLines.map((l) => l.srcItemId!), ...viaChallans.orderLineIds],
      );
    }
    // Every source order — by id and by order-line id — locked FOR UPDATE in
    // so_id order and read under that lock: the status and the delivery hold
    // below come off these rows, and a bill takes the order rows before any
    // stock lock (lockSourceOrders; review 2026-11-11). (Already held when the
    // call above took them with the challans'.)
    const sources = await lockSourceOrders(
      tx,
      orderIds,
      orderLines.map((l) => l.srcItemId!),
    );
    // An AMEND: the orders the bill was POSTED on, and its draws on them. An order line deleted
    // and keyed again counts as the line it is now.
    const was = priorItems ? await ordersOfBillItems(tx, priorItems) : new Set<string>();
    const stands = await orderLineStandings(
      tx,
      (priorItems ?? [])
        .filter((i) => i.sbiSrcDocType === 'SALES_ORDER')
        .map((i) => i.sbiSrcItemId),
    );
    const nowId = (soiId: string | null) => (soiId ? (stands.get(soiId)?.soiId ?? soiId) : null);
    const priorDraws = billItemDraws(priorItems ?? []).map((d) => ({
      ...d,
      soiId: nowId(d.soiId),
    }));
    if (orderIds.length > 0) {
      const byId = new Map(sources.map((o) => [o.soId, o]));
      // An order closed since (cancelled with the billed line already deleted, 23-12-2026) does
      // not stop an amend that takes no more from it than the bill was posted with.
      const closed = sources.filter(
        (o) => was.has(o.soId) && !['CONFIRMED', 'PARTIAL'].includes(o.status),
      );
      const closedMore = new Set(
        (
          await heldOrdersDrawnMore(
            tx,
            closed.map((o) => ({ soId: o.soId, refno: o.refno, reason: null })),
            snapshotDraws(snap),
            priorDraws,
          )
        ).map((o) => o.soId),
      );
      for (const id of orderIds) {
        const o = byId.get(id);
        if (
          o &&
          was.has(id) &&
          // The bill itself completed the order: its amend reopens it first.
          (!closedMore.has(id) || (party.stillPosted && o.status === 'COMPLETED'))
        ) {
          continue;
        }
        if (!o || !['CONFIRMED', 'PARTIAL'].includes(o.status)) {
          refuse(
            g,
            SALES_ERROR_CODES.ORDER_NOT_OPEN,
            o
              ? `Order ${o.refno} is ${o.status} — only a CONFIRMED or PARTIAL order can be billed`
              : `Order ${id} does not exist`,
            { field: 'items' },
          );
        }
      }
    }
    // An order of ANOTHER COMPANY is not billed (review 23-12): its lines, rates and charges are
    // not this company's to take. Every order locked for the bill, named by id or by a line.
    // An AMEND of a bill that was POSTED on such an order still goes through for that order
    // (old bills must amend); a new one cannot be added.
    const foreign = sources.filter((o) => o.companyId && o.companyId !== snap.companyId);
    // An order of ANOTHER CUSTOMER (owner 23-12-2026, as the desktop's customer lock and 3.0's
    // setting 45): refused while sales.allow_customer_change_on_import is off. With it on the
    // order may be billed to another account, as before. A bill that was POSTED on the order
    // still amends whatever the setting says now, as long as its customer stays the one it was
    // posted for: changing the customer of an order bill is what the lock forbids.
    const otherParty = party.allowChange
      ? []
      : sources.filter(
          (o) => o.custId !== undefined && (o.custId ?? null) !== (snap.custId ?? null),
        );
    if (foreign.length > 0 || otherParty.length > 0) {
      for (const o of foreign.filter((x) => !was.has(x.soId))) {
        refuse(g, SALES_ERROR_CODES.ORDER_NOT_OPEN, `Order ${o.refno} belongs to another company`, {
          field: 'items',
        });
      }
      const customerKept =
        party.priorCustId !== undefined && (party.priorCustId ?? null) === (snap.custId ?? null);
      for (const o of otherParty) {
        const posted = was.has(o.soId);
        if (posted && customerKept) {
          continue;
        }
        const who = o.custName?.trim() || 'another customer';
        refuse(
          g,
          SALES_ERROR_CODES.BILL_ORDER_OTHER_CUSTOMER,
          `Order ${o.refno} is for ${who}, not this bill's customer`,
          {
            // An amend that changed the customer: the customer is what must go back.
            field: posted ? 'sbCustId' : 'items',
            params: { order: o.refno, party: who },
          },
        );
      }
    }
    // An order on delivery hold (Sales Order Management, D18) is not billed:
    // /validate lists it, /post refuses it (422), with no override. A draft
    // may still be saved. Reached by the order id or by a line's order-line
    // id, so a line that names only its soi_id is caught too. An AMEND of a
    // bill posted before the hold is refused only when it draws MORE from the
    // held order than the bill did (user, 2026-11-11): a rate fix, a lower
    // quantity or a dropped line goes through.
    const held = heldAmong(sources);
    refuseHeldOrders(
      g,
      priorItems ? await heldOrdersDrawnMore(tx, held, snapshotDraws(snap), priorDraws) : held,
    );
    if (orderLines.length > 0) {
      const rows = await tx.$queryRaw<
        {
          soi_id: string;
          soi_pending_qty: Prisma.Decimal | null;
          so_status: string;
          soi_is_free: boolean | null;
          soi_is_deleted?: boolean;
          soi_line_no?: number;
          so_order_refno?: string | null;
        }[]
      >`
        SELECT d.soi_id, d.soi_pending_qty, h.so_status, d.soi_is_free,
               d.soi_is_deleted, d.soi_line_no, h.so_order_refno
          FROM sales.sale_order_item d JOIN sales.sale_order h ON h.so_id = d.soi_order_id AND h.so_acc_year = d.soi_acc_year
         WHERE d.soi_id = ANY(${orderLines.map((l) => l.srcItemId)}::uuid[])`;
      const by = new Map(rows.map((r) => [r.soi_id, r]));
      // User 2026-11-17: a line taken from an order keeps the order line's Free flag.
      refuseFreeMismatch(
        g,
        orderLines,
        new Map(rows.map((r) => [r.soi_id, r.soi_is_free === true])),
        'order',
      );
      const taken = new Map<string, number>();
      for (const l of orderLines) {
        taken.set(l.srcItemId!, (taken.get(l.srcItemId!) ?? 0) + l.qty);
      }
      // What the bill, as POSTED, took of each line: as billed, and as the order counts it.
      const own = new Map<string, { qty: number; net: number }>();
      for (const i of priorItems ?? []) {
        const id = i.sbiSrcDocType === 'SALES_ORDER' ? nowId(i.sbiSrcItemId) : null;
        if (id) {
          const o = own.get(id) ?? { qty: 0, net: 0 };
          own.set(id, { qty: o.qty + num(i.sbiBillQty), net: o.net + num(i.sbiNetQty) });
        }
      }
      for (const [soiId, qty] of taken) {
        const r = by.get(soiId);
        const mine = own.get(soiId);
        // An amend that takes no more of the line than the bill already had.
        if (r && mine && qty <= mine.qty + 0.0005) {
          continue;
        }
        if (!r || r.soi_is_deleted === true) {
          refuse(
            g,
            SALES_ERROR_CODES.ORDER_LINE_OVER,
            r
              ? `Order ${r.so_order_refno ?? ''} no longer has line ${r.soi_line_no}: take the line off the bill`
              : `Order line ${soiId} does not exist`,
            { field: 'items' },
          );
          continue;
        }
        const pending = num(r.soi_pending_qty) + (party.stillPosted ? (mine?.net ?? 0) : 0);
        if (qty > pending + 0.0005) {
          const msg = `Order line has ${pending} pending; this bill takes ${qty}`;
          if (allowOverOrder) {
            // warn(g, SALES_ERROR_CODES.ORDER_LINE_OVER, msg, { field: 'items' });
          } else {
            refuse(g, SALES_ERROR_CODES.ORDER_LINE_OVER, msg, { field: 'items' });
          }
        }
      }
    }
    if (dcLines.length > 0) {
      await this.guardChallanSources(tx, snap, g, dcLines);
    }
  }

  /**
   * N1 (challan plan §5.4, decisions 25 / 36 / 37) — the challans a bill's
   * lines name, checked after the order checks and before any stock lock:
   *  1. their lines locked FOR UPDATE in sdi_id order (two counters cannot
   *     over-draw one line);
   *  2. each challan POSTED (else SALES_DC_LINE_OVER, as built);
   *  3. of the bill's company and branch, else SALES_BILL_DC_MISMATCH rule BRANCH;
   *  4. of the bill's customer, else rule PARTY;
   *  5. GST No: refused only when the challan's and the bill's are both filled
   *     and differ (Q-N1: a challan raised before the GST No was entered bills);
   *  6. place of supply: refused (rule POS) only when the challan's and the
   *     bill's are both filled and differ; with no POS on the bill, the
   *     challans that have one must agree (user 11-16, as Q-N1);
   *  7. purpose SUPPLY, else SALES_DC_PURPOSE_NOT_ALLOWED rule CONVERT;
   *  8. per challan line, Σ this bill's qty in base units ≤ what is open in base
   *     units, else SALES_DC_LINE_OVER. "Open" is re-derived from the rows under
   *     the lock (dc − POSTED bills − POSTED returns, each × its own factor) with
   *     THIS bill left out, so an amend's own prior quantity is added back
   *     whatever the stored sdi_billed_qty last counted. Decimal, no epsilon.
   * A challan's header mismatch is said once, not per line.
   */
  private async guardChallanSources(
    tx: Prisma.TransactionClient,
    snap: BillSnapshot,
    g: SalesGuardContext,
    dcLines: BillSnapshot['items'],
  ): Promise<void> {
    const sdiIds = [...new Set(dcLines.map((l) => l.srcItemId!))];
    // P6 S1: the challan headers, then their lines (the orders are held).
    await lockChallanLines(tx, sdiIds);
    const rows = await tx.$queryRaw<
      {
        sdi_id: string;
        sdi_line_no: number;
        sdi_dc_qty: Prisma.Decimal | null;
        sdi_to_base_factor: Prisma.Decimal | null;
        billed_base: Prisma.Decimal | null;
        returned_base: Prisma.Decimal | null;
        sdc_id: string;
        sdc_dc_refno: string | null;
        sdc_purpose: string | null;
        sdc_status: string;
        sdc_company_id: string;
        sdc_branch_id: string;
        sdc_cust_id: string | null;
        sdc_cust_name: string | null;
        sdc_cust_gstin: string | null;
        sdc_pos_stcd: string | null;
        sdi_is_free: boolean | null;
      }[]
    >`
      SELECT d.sdi_id, d.sdi_line_no, d.sdi_dc_qty, d.sdi_to_base_factor, d.sdi_is_free,
             COALESCE((
               SELECT SUM(b.sbi_bill_qty * COALESCE(NULLIF(b.sbi_to_base_factor, 0), 1))
                 FROM sales.sale_bill_item b
                 JOIN sales.sale_bill bh ON bh.sb_id = b.sbi_bill_id AND bh.sb_acc_year = b.sbi_acc_year
                WHERE b.sbi_src_item_id = d.sdi_id AND b.sbi_src_doc_type = 'DELIVERY_CHALLAN'
                  AND b.sbi_is_deleted = false AND bh.sb_is_deleted = false AND bh.sb_status = 'POSTED'
                  AND bh.sb_id <> ${snap.sbId ?? NIL_UUID}::uuid), 0) AS billed_base,
             COALESCE((
               SELECT SUM(r.sdri_return_qty * COALESCE(NULLIF(r.sdri_to_base_factor, 0), 1))
                 FROM sales.sale_dc_return_item r
                 JOIN sales.sale_dc_return rh ON rh.sdr_id = r.sdri_return_id AND rh.sdr_acc_year = r.sdri_acc_year
                WHERE r.sdri_dc_item_id = d.sdi_id
                  AND r.sdri_is_deleted = false AND rh.sdr_is_deleted = false AND rh.sdr_status = 'POSTED'), 0) AS returned_base,
             h.sdc_id, h.sdc_dc_refno, h.sdc_purpose, h.sdc_status, h.sdc_company_id, h.sdc_branch_id,
             h.sdc_cust_id, h.sdc_cust_name, h.sdc_cust_gstin, h.sdc_pos_stcd
        FROM sales.sale_dc_item d
        JOIN sales.sale_dc h ON h.sdc_id = d.sdi_dc_id AND h.sdc_acc_year = d.sdi_acc_year
       WHERE d.sdi_id = ANY(${sdiIds}::uuid[]) AND d.sdi_is_deleted = false AND h.sdc_is_deleted = false`;
    const by = new Map(rows.map((r) => [r.sdi_id, r]));
    // User 2026-11-17: billing a challan keeps each line's Free flag.
    refuseFreeMismatch(
      g,
      dcLines,
      new Map(rows.map((r) => [r.sdi_id, r.sdi_is_free === true])),
      'challan',
    );
    const factor = (v: Prisma.Decimal.Value | null | undefined): Prisma.Decimal => {
      const f = new Prisma.Decimal(v ?? 0);
      return f.isZero() ? new Prisma.Decimal(1) : f;
    };
    // Σ base qty per challan line; the bill's line numbers for the message.
    const takenBase = new Map<string, Prisma.Decimal>();
    const firstLine = new Map<string, number>();
    for (const l of dcLines) {
      const k = l.srcItemId!;
      // Snapshot quantities are numbers read from numeric columns (or the body):
      // Decimal(number) gives their exact decimal text back.
      const base = new Prisma.Decimal(l.qty).times(factor(l.toBaseFactor));
      takenBase.set(k, (takenBase.get(k) ?? new Prisma.Decimal(0)).plus(base));
      if (!firstLine.has(k)) {
        firstLine.set(k, l.lineNo);
      }
    }
    const blank = (v: string | null | undefined) => (v ?? '').trim();
    const billGstin = blank(snap.custGstin).toUpperCase();
    const billPos = blank(snap.posStcd);
    // User 11-16 (as Q-N1 for the GSTIN): a blank place of supply never
    // conflicts. A challan's POS is judged against the bill's; when the bill
    // has none, against the first challan (in line order) that has one, so
    // two challans of different states still cannot share a bill.
    let refPos = billPos;
    if (refPos === '') {
      for (const sdiId of takenBase.keys()) {
        const r = by.get(sdiId);
        const p = r && r.sdc_status === 'POSTED' ? blank(r.sdc_pos_stcd) : '';
        if (p !== '') {
          refPos = p;
          break;
        }
      }
    }
    const judged = new Set<string>();
    for (const [sdiId, base] of takenBase) {
      const r = by.get(sdiId);
      const line = firstLine.get(sdiId);
      if (!r || r.sdc_status !== 'POSTED') {
        refuse(
          g,
          SALES_ERROR_CODES.DC_LINE_OVER,
          r
            ? `Challan ${r.sdc_dc_refno ?? r.sdc_id} is ${r.sdc_status}: only a POSTED challan is billed`
            : `Challan line ${sdiId} is not on a POSTED challan`,
          { field: 'items', line },
        );
        continue;
      }
      const dc = r.sdc_dc_refno ?? r.sdc_id;
      if (!judged.has(r.sdc_id)) {
        judged.add(r.sdc_id);
        if (r.sdc_company_id !== snap.companyId || r.sdc_branch_id !== snap.branchId) {
          refuse(g, SALES_ERROR_CODES.BILL_DC_MISMATCH, `Challan ${dc} belongs to another branch`, {
            field: 'items',
            line,
            rule: 'BRANCH',
            params: { dc },
          });
        }
        if ((r.sdc_cust_id ?? null) !== (snap.custId ?? null)) {
          refuse(
            g,
            SALES_ERROR_CODES.BILL_DC_MISMATCH,
            `Challan ${dc} is for ${r.sdc_cust_name ?? r.sdc_cust_id ?? '—'}, not this bill's customer`,
            {
              field: 'items',
              line,
              rule: 'PARTY',
              params: { dc, party: r.sdc_cust_name ?? r.sdc_cust_id ?? '' },
            },
          );
        }
        const dcGstin = blank(r.sdc_cust_gstin).toUpperCase();
        if (dcGstin !== '' && billGstin !== '' && dcGstin !== billGstin) {
          refuse(
            g,
            SALES_ERROR_CODES.BILL_DC_MISMATCH,
            `Challan ${dc} carries GST No ${dcGstin}; this bill has ${billGstin}`,
            {
              field: 'sbCustGstin',
              line,
              rule: 'GSTIN',
              params: { dc, gstin: dcGstin, billGstin },
            },
          );
        }
        const dcPos = blank(r.sdc_pos_stcd);
        if (dcPos !== '' && refPos !== '' && dcPos !== refPos) {
          if (billPos !== '') {
            refuse(
              g,
              SALES_ERROR_CODES.BILL_DC_MISMATCH,
              `Challan ${dc} was sent to state ${dcPos}; this bill is for ${billPos}`,
              { field: 'sbPosStcd', line, rule: 'POS', params: { dc, pos: dcPos, billPos } },
            );
          } else {
            // The bill names no POS: the challans disagree among themselves.
            refuse(
              g,
              SALES_ERROR_CODES.BILL_DC_MISMATCH,
              `Challan ${dc} was sent to state ${dcPos}; the bill's other challans to ${refPos}`,
              {
                field: 'items',
                line,
                rule: 'POS_CHALLANS',
                params: { dc, pos: dcPos, otherPos: refPos },
              },
            );
          }
        }
        if ((r.sdc_purpose ?? 'SUPPLY') !== 'SUPPLY') {
          refuse(
            g,
            SALES_ERROR_CODES.DC_PURPOSE_NOT_ALLOWED,
            `Challan ${dc} was sent for ${r.sdc_purpose}: convert it to SUPPLY before billing against it`,
            { field: 'items', line, rule: 'CONVERT', params: { dc, purpose: r.sdc_purpose ?? '' } },
          );
        }
      }
      const dcFactor = factor(r.sdi_to_base_factor);
      const openBase = new Prisma.Decimal(r.sdi_dc_qty ?? 0)
        .times(dcFactor)
        .minus(new Prisma.Decimal(r.billed_base ?? 0))
        .minus(new Prisma.Decimal(r.returned_base ?? 0));
      if (base.greaterThan(openBase)) {
        refuse(
          g,
          SALES_ERROR_CODES.DC_LINE_OVER,
          `Challan ${dc} line ${r.sdi_line_no} has ${openBase.dividedBy(dcFactor).toString()} open; this bill takes ${base.dividedBy(dcFactor).toString()}`,
          { field: 'items', line },
        );
      }
    }
  }

  /**
   * The bill and its live tender rows carry the till session the money moved
   * in, and the counter it belongs to (§7.4 "stamp sbCounterId from the
   * session"). The row object is updated in place, so everything downstream
   * — the snapshot, the voucher's avh_session_id, the status log — reads the
   * session that was asserted.
   */
  private async stampTillSession(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    till: LiveSessionRef,
    actorName: string,
  ): Promise<void> {
    if (bill.sbSessionId !== till.tssId || bill.sbCounterId !== till.tssCounterId) {
      await tx.$executeRaw`
        UPDATE sales.sale_bill
           SET sb_session_id  = ${till.tssId}::uuid,
               sb_counter_id  = ${till.tssCounterId}::uuid,
               sb_modified_on = now(),
               sb_modified_by = ${actorName}
         WHERE sb_id = ${bill.sbId}::uuid
           AND sb_acc_year = ${bill.sbAccYear}::char(9)`;
      bill.sbSessionId = till.tssId;
      bill.sbCounterId = till.tssCounterId;
    }
    await this.till.stampTenderRows(
      tx,
      till,
      { srcDocType: 'SALE_BILL', srcDocId: bill.sbId, accYear: bill.sbAccYear },
      actorName,
    );
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  postCore — flow §5.1 steps 1–13, status LAST
  // ═══════════════════════════════════════════════════════════════════════

  async postCore(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    items: SaleBillItem[],
    snap: BillSnapshot,
    ctx: SalesCallContext,
    opts: {
      adjustments?: SaveBillAdjustmentDto[];
      now: Date;
      fromStatus: string;
      revisionNo?: number;
      /** Amend: the bill's own voucher, back in DRAFT, to restate in place. */
      restateVoucherId?: string | null;
      /**
       * Amend: the bill's lines as they were POSTED. The order reservations
       * move by the difference between these and `items`, never by `items`
       * on top of what the posted bill already consumed.
       */
      priorItems?: SaleBillItem[];
      /** Amend: what the bill held of each order charge row as it was POSTED. */
      heldCarry?: HeldBefore;
      /** The company gives coupons by the bill (CouponGiveService.prepare), and this is not a bill of the phone. */
      giveCoupons?: boolean;
      /** Amend: the bill as it stood, to judge whether given coupons may be taken back. */
      couponsBefore?: BillBefore;
    },
  ): Promise<PostResult> {
    const { now } = opts;
    const actor = ctx.actor;
    const partyId = snap.custId!;
    const company = await this.company(tx, snap.companyId);
    const supplyNature = supplyNatureOf(company?.comp_state_code, snap.posStcd);
    const refno = snap.refno ?? bill.sbBillRefno ?? bill.sbId;

    // 1 · the goods. Lines against a challan already left the shelf.
    const moving = snap.items.filter(movesGoods);
    const stock = await this.stock.post(
      tx,
      {
        docType: 'SALE_BILL',
        docId: bill.sbId,
        accYear: bill.sbAccYear,
        companyId: bill.sbCompanyId,
        branchId: bill.sbBranchId,
        tenantId: bill.sbTenantId,
        deviceId: bill.sbDeviceId,
        sessionId: bill.sbSessionId,
        docDate: snap.billDate,
        docDatetime: bill.sbBillDatetime ?? now,
        refno,
        revision: opts.revisionNo ?? bill.sbRevisionNo,
        partyId,
        direction: 'OUT',
        txnType: 'SALE',
        lines: moving.map((i) => ({
          lineId: i.sbiId!,
          lineNo: i.lineNo,
          itemId: i.itemId,
          itemUnitId: i.itemUnitId,
          godownId: i.godownId,
          lotId: i.lotId,
          bucket: i.bucket,
          qty: i.isFree ? 0 : i.qty,
          freeQty: i.isFree ? i.qty : 0,
          weightQty: i.weightQty,
          toBaseFactor: i.toBaseFactor,
          batchNo: i.batchNo,
          batchDate: i.batchDate,
          expiryDate: i.expiryDate,
          serialNo: i.serialNo,
          mrp: i.maxPrice,
          rate: i.rate,
          taxPerc: i.taxPerc,
        })),
      },
      actor,
      now,
    );
    // Write the resolved lot and the cost back onto the bill's own lines.
    for (const i of moving) {
      const cost = stock.costByLine.get(i.sbiId!) ?? 0;
      // No-stock item: its lot is null, never the one an older revision kept.
      const lot = lotOf(stock, i.sbiId!, i.lotId);
      await tx.saleBillItem.update({
        where: { sbiId_sbiAccYear: { sbiId: i.sbiId!, sbiAccYear: bill.sbAccYear } },
        data: { sbiCogsAmt: decimal(cost), sbiLotId: lot },
      });
    }
    const cogsAmt = ctx.cogsMode === 'PERPETUAL' ? stock.cogsTotal : 0;

    // 2 · the set-offs the post will make — decided BEFORE the legs.
    const adjustments = await this.resolveAdjustments(tx, snap, partyId, opts.adjustments);
    const credits = await loadSetOffCredits(tx, adjustments);
    const split = splitSetOffs(adjustments, credits);
    const advanceAdjusted = round2(split.advance);
    const noteAdjusted = round2(split.note);
    // One leg pair per ledger the spent credits were HELD in — see
    // loadSetOffCredits. A credit held on the party moves nothing.
    const setOffs = new Map<string, number>();
    for (const a of adjustments) {
      const credit = credits.get(setOffKey(a.againstBillId, a.againstBillAccYear));
      if (credit && credit.holdingLedgerId !== partyId) {
        setOffs.set(
          credit.holdingLedgerId,
          round2((setOffs.get(credit.holdingLedgerId) ?? 0) + num(a.amount)),
        );
      }
    }

    // 3 · the legs.
    const legs = buildBillLegs({
      partyLedgerId: partyId,
      supplyNature,
      // Less every separately posted charge already inside the taxable value
      // (P0.2 / P0.3), which posts on its own ledger below.
      salesAmount: salesAmountOf(snap),
      taxes: bucketTaxes(
        snap.items.map((i) => ({
          taxId: i.taxId,
          cgst: i.cgstAmt,
          sgst: i.sgstAmt,
          igst: i.igstAmt,
          cess: i.cessAmt,
          acess: i.acessAmt,
        })),
      ),
      charges: chargeLegsOf(snap),
      cashDiscount: snap.cashDisc,
      schemeDiscount: ctx.settings.postSchemeDiscSeparately ? snap.schDisc + snap.billSchDisc : 0,
      roundOff: snap.roundOff,
      tcsAmount: snap.tcsAmt,
      setOffs: [...setOffs].map(([ledgerId, amount]) => ({ ledgerId, amount })),
      tenders: snap.tenders.map((t) => ({
        tenderTypeId: t.tenderTypeId,
        tenderLedgerId: t.tenderLedgerId,
        amount: t.amount,
        isLoyalty: t.tenderTypeId === TENDER_TYPE.LOYALTY,
        isCredit: isCreditTender(t),
        name: t.name,
      })),
      cogsAmount: cogsAmt,
    });
    // A 0.00 bill (free goods only) moves stock and COGS, as Sale Return's 0.00 note does: no
    // register row, no receivable, nothing to settle. Without a COGS pair either (PERIODIC, or
    // goods with no cost) there is no leg at all, and it posts with no voucher.
    const zeroBill = round2(snap.billAmt) === 0;
    const hasLegs = legs.some((l) => Math.round(Math.abs(l.amount) * 100) !== 0);
    if (!hasLegs && opts.restateVoucherId) {
      await this.legs.dropRetired(tx, opts.restateVoucherId, bill.sbAccYear, actor);
    }
    const voucher = !hasLegs
      ? null
      : await this.legs.postLegs(tx, {
          header: {
            companyId: bill.sbCompanyId,
            branchId: bill.sbBranchId,
            tenantId: bill.sbTenantId,
            accYear: bill.sbAccYear,
            // Voucher Types plan §7.4: the bill's own type (3, or a child of 3), so
            // two children's bill no. 1 are two keys of ux_avh_voucher_no.
            voucherTypeId: billVoucherTypeOf(bill),
            voucherDate: snap.billDate,
            srcModule: 'SALES',
            srcDocType: 'SALE_BILL',
            srcDocId: bill.sbId,
            docRefno: refno,
            docDate: snap.billDate,
            usrRefno: snap.usrRefno,
            docAmount: snap.billAmt,
            roundOff: snap.roundOff,
            partyId,
            userId: isUuid(snap.userId) ? snap.userId : actor,
            sessionId: snap.sessionId,
            deviceType: snap.deviceType,
            deviceId: isUuid(snap.deviceId) ? snap.deviceId : null,
            remarks: snap.remarks,
            deviceCode: snap.billMode === 'POS' ? snap.deviceId : null,
            createdBy: actor,
            presetRefno: bill.sbBillRefno,
            presetNo: bill.sbBillSlno,
            restateVoucherId: opts.restateVoucherId ?? null,
          },
          legs,
        });

    // 3b · the cheques. A CHEQUE tender posted DR Cheques In Hand above, but
    //      the money is still paper: the register row is what lets it be
    //      deposited, cleared or bounced (notes 46). On an amend's re-post a
    //      td row that kept its id keeps its register row.
    await syncBillPdcRegister(
      tx,
      bill,
      voucher ? { voucherId: voucher.voucherId, accYear: bill.sbAccYear } : null,
      actor,
      now,
      // notes (48): drawer / branch / IFSC / MICR the draft kept for /post.
      { details: readDraftCheques(bill.sbDraftCheques) },
    );

    // 4 · the GST view.
    const reg =
      zeroBill || !voucher
        ? { gdrId: null, einvoiceApplicable: false, ewaybillApplicable: false }
        : await this.register.write(
            tx,
            this.registerDoc(
              bill,
              snap,
              voucher.voucherId,
              voucher.voucherLastNo,
              supplyNature,
              actor,
            ),
            {
              companyEinvoiceFlag: company?.comp_einvoice_applicable ?? false,
              interState: supplyNature === 'INTER',
            },
          );

    // 5 · the receivable.
    const settled = settledByTenders(snap);
    const ablId =
      zeroBill || !voucher
        ? null
        : await this.writeBalanceRow(
            tx,
            bill,
            snap,
            partyId,
            voucher.voucherId,
            voucher.voucherLastNo,
            settled,
            actor,
            now,
          );

    // 5b · what was paid at the counter, as ALLOCATION rows on the receivable
    //      (notes 49 item 2): the recompute every receipt runs counts only
    //      adjustment rows, and a counter payment with no row behind it was
    //      dropped by the first receipt. Before the set-offs, and capped at
    //      what the set-offs leave — the same figure writeBalanceRow seeded.
    const setOffTotal = adjustments.reduce((t, a) => t + num(a.amount), 0);
    if (ablId && voucher) {
      await syncCounterAllocations(tx, {
        bill,
        abl: { ablId, ablAccYear: bill.sbAccYear },
        partyId,
        voucherFor: () => ({ voucherId: voucher.voucherId, accYear: bill.sbAccYear }),
        cap: decimal(Math.max(0, round2(snap.billAmt - setOffTotal))),
        actor,
        now,
      });
    }

    // 6 · the set-offs, now that the invoice row exists.
    if (ablId && adjustments.length > 0) {
      await syncBillAdjustments(
        tx,
        {
          billId: ablId,
          billAccYear: bill.sbAccYear,
          billAmount: decimal(snap.billAmt),
          paidAmount: decimal(settled),
          companyId: bill.sbCompanyId,
          branchId: bill.sbBranchId,
          tenantId: bill.sbTenantId,
          accYear: bill.sbAccYear,
          partyId,
          adjDate: bill.sbBillDate,
          userId: isUuid(snap.userId) ? snap.userId : actor,
          sessionId: snap.sessionId,
        },
        adjustments,
        actor,
        now,
      );
    }

    // 7 · temporary credits — the WHO on the balance row.
    for (const t of snap.tenders.filter(
      (x) => x.tenderTypeId === TENDER_TYPE.TEMP_CREDIT && x.tempCredit,
    )) {
      if (!ablId) {
        break; // a 0.00 bill leaves nothing to give on credit
      }
      const tc = t.tempCredit!;
      const dueOn = addDays(snap.billDate, tc.days);
      const credit = await tx.accTempCredit.create({
        data: {
          atcCompanyId: bill.sbCompanyId,
          atcBranchId: bill.sbBranchId,
          atcTenantId: bill.sbTenantId,
          atcAccYear: bill.sbAccYear,
          atcPartyId: partyId,
          atcSrcDocType: 'SALE_BILL',
          atcSrcDocId: bill.sbId,
          atcBillRefno: refno,
          atcBillDate: bill.sbBillDate,
          atcBillAmount: decimal(snap.billAmt),
          atcAblId: ablId,
          atcAblAccYear: bill.sbAccYear,
          atcTenderId: t.tdId,
          atcTenderAccYear: t.tdId ? bill.sbAccYear : null,
          atcName: tc.name,
          atcMobile: tc.mobile,
          atcPlace: tc.place,
          atcAddr: tc.addr,
          atcIdRef: tc.idRef,
          atcDays: tc.days,
          atcDueDate: new Date(`${dueOn}T00:00:00Z`),
          atcCreditAmount: decimal(t.amount),
          atcBalanceAmount: decimal(t.amount),
          atcStatus: 'OPEN',
          atcRemarks: tc.notes,
          atcUserId: isUuid(snap.userId) ? snap.userId : null,
          atcCounterId: bill.sbCounterId,
          atcSessionId: snap.sessionId,
          atcCreatedOn: now,
          atcCreatedBy: actor,
        },
        select: { atcId: true },
      });
      // Notes 90 A — the credit's own first step, keyed by ITS id: Ctrl+H on
      // Temp Credits reads txn_status_log by atc_id, and the bill's steps
      // file under the bill's.
      const amount = new Prisma.Decimal(t.amount).toFixed(2);
      await appendTempCreditStatus(tx, {
        credit: {
          atcId: credit.atcId,
          accYear: bill.sbAccYear,
          companyId: bill.sbCompanyId,
          branchId: bill.sbBranchId,
          tenantId: bill.sbTenantId,
          billRefno: refno,
        },
        event: TxnStatusEvent.CREATED,
        fromStatus: null,
        toStatus: 'OPEN',
        changedBy: ctx.actor,
        changedOn: now,
        remarks: `credit ${amount} to ${tc.name} (${tc.mobile}), ${tc.days} days, due ${dueOn}`,
        deviceId: bill.sbDeviceId,
        sessionId: snap.sessionId,
      });
      // Notes 90 B — the WHO as it was given, so an edit of the name / mobile
      // before the post is traceable. The follow-ups only ever wrote `update`.
      await this.audit.logEntityChange(
        {
          action: 'insert',
          tableName: 'acc_temp_credit',
          screenName: 'Temporary Credit',
          screenType: 'transaction',
          pk: credit.atcId,
          entityId: credit.atcId,
          displayName: refno,
          modifiedRecord: {
            atcBillRefno: refno,
            atcName: tc.name,
            atcMobile: tc.mobile,
            atcPlace: tc.place ?? null,
            atcAddr: tc.addr ?? null,
            atcIdRef: tc.idRef ?? null,
            atcDays: tc.days,
            atcDueDate: dueOn,
            atcCreditAmount: amount,
            atcRemarks: tc.notes ?? null,
          },
          userId: ctx.actor,
          branchId: bill.sbBranchId,
          notes: `Temporary credit given with bill ${refno}`,
        },
        tx,
      );
    }

    // 8 · loyalty — redeem what the tenders spent, earn on the rest.
    let earned = 0;
    let earnPoints = 0;
    let redeemed = 0;
    let redeemPoints = 0;
    let lscId: string | null = null;
    const loyaltyParty = await this.loyaltyParty(tx, snap, ctx.settings.loyaltyEnabled);
    if (!loyaltyParty.off && (partyId !== ctx.settings.defaultCustomerId || snap.loyaltyMemberId)) {
      const lines = await this.loyaltyLines(tx, snap);
      const source = this.loyaltySource(
        snap,
        lines,
        snap.loyaltyMemberId,
        loyaltyParty.custGroupId,
      );
      const memberId = await this.loyalty.resolveMember(tx, source, {
        autoEnrol: ctx.settings.loyaltyAutoEnrol,
        isWalkIn: partyId === ctx.settings.defaultCustomerId,
        createdBy: actor,
      });
      if (memberId) {
        for (const t of snap.tenders.filter(
          (x) => x.tenderTypeId === TENDER_TYPE.LOYALTY && x.tdId,
        )) {
          const r = await this.loyalty.redeem(
            tx,
            { ...source, memberId },
            {
              tenderId: t.tdId!,
              tenderAccYear: bill.sbAccYear,
              points: t.unitsUsed,
              amount: t.amount,
            },
            { memberId, createdBy: actor },
          );
          redeemed += r.amount;
          redeemPoints += r.points;
        }
        const e = await this.loyalty.earn(
          tx,
          { ...source, memberId, redeemedAmount: redeemed },
          { memberId, createdBy: actor },
        );
        earnPoints = e.points;
        earned = e.points;
        lscId = e.schemeId;
        for (const l of e.lines) {
          const item = items.find((x) => x.sbiLineNo === l.lineNo);
          if (item) {
            await tx.saleBillItem.update({
              where: { sbiId_sbiAccYear: { sbiId: item.sbiId, sbiAccYear: bill.sbAccYear } },
              data: {
                sbiLoyaltyPoints: new Prisma.Decimal(l.points),
                sbiLoyaltyPv: new Prisma.Decimal(l.pv),
              },
            });
          }
        }
        if (memberId !== snap.loyaltyMemberId) {
          snap.loyaltyMemberId = memberId;
        }
      }
    }

    // 9 · promotions and charge carry.
    const applied = this.promoApplied(snap);
    if (applied.length > 0) {
      await this.promo.record(tx, this.promoDoc(snap, refno), applied);
    }
    await this.writeCouponUses(tx, bill, { ...snap, refno }, ctx, opts.revisionNo !== undefined);
    await this.assertCarriedSources(tx, bill.sbId, snap, opts.heldCarry);
    await this.takeOrderCharges(tx, snap, ctx.rights.override, opts.heldCarry?.amounts);

    // 10 · the header, status LAST.
    const paid = round2(settled + advanceAdjusted + noteAdjusted);
    const balance = round2(snap.billAmt - paid);
    const revisionNo = opts.revisionNo ?? bill.sbRevisionNo;
    const posted = await tx.saleBill.update({
      where: { sbId_sbAccYear: { sbId: bill.sbId, sbAccYear: bill.sbAccYear } },
      data: {
        sbStatus: BILL_STATUS_POSTED,
        sbPostedVoucherId: voucher?.voucherId ?? null,
        sbDocRegisterId: reg.gdrId,
        sbCogsAmt: decimal(cogsAmt),
        sbTotalCost: decimal(stock.cogsTotal),
        sbLoyaltyMemberId: snap.loyaltyMemberId,
        sbLoyaltyEarned: decimal(earned),
        sbLoyaltyRedeemed: decimal(redeemed),
        sbLoyaltyEarnPoints: new Prisma.Decimal(earnPoints),
        sbLoyaltyRedeemPoints: new Prisma.Decimal(redeemPoints),
        sbLscId: lscId,
        sbAdvanceAmt: decimal(advanceAdjusted),
        sbNoteAdjAmt: decimal(noteAdjusted),
        sbPaidAmt: decimal(paid),
        sbBalanceAmt: decimal(balance),
        sbPayStatus: balance <= 0.005 ? 'PAID' : paid > 0 ? 'PARTIAL' : 'UNPAID',
        sbRevisionNo: revisionNo,
        // The draft's cheque details are in the register now (step 3b).
        sbDraftCheques: Prisma.DbNull,
        // The coupons are in loyalty_coupon_txn now.
        sbDraftCoupons: Prisma.DbNull,
        sbHasDc: snap.items.some((i) => i.srcDocType === 'DELIVERY_CHALLAN'),
        sbModifiedOn: now,
        sbModifiedBy: ctx.actorName,
      },
    });

    // 11 · the sources — only a POSTED bill draws down an order or a challan.
    await this.afterStatusChange(tx, posted, items, actor, now, opts.priorItems);

    // 11b · delivery tracking (§5.2, decision 36): the ONE writer of
    //       sb_delivery_status — Instant → NA, Pickup / Dispatch → PENDING, or
    //       PART on an amend that keeps given lines.
    await this.deliveryStatus.recompute(tx, [{ billId: bill.sbId, billAccYear: bill.sbAccYear }]);

    // 12 · the trail.
    await appendTxnStatusLog(tx, {
      companyId: bill.sbCompanyId,
      branchId: bill.sbBranchId,
      tenantId: bill.sbTenantId,
      accYear: bill.sbAccYear,
      srcModule: BILL_STATUS_SRC_MODULE,
      srcDocType: BILL_STATUS_SRC_DOC_TYPE,
      srcDocId: bill.sbId,
      srcDocRefno: refno,
      event: TxnStatusEvent.POSTED,
      fromStatus: opts.fromStatus,
      toStatus: BILL_STATUS_POSTED,
      changedOn: now,
      changedBy: actor,
      remarks: opts.revisionNo ? `Re-posted as revision ${opts.revisionNo}` : null,
      deviceId: bill.sbDeviceId,
      sessionId: bill.sbSessionId,
    });
    await this.audit.logEntityChange(
      {
        action: 'update',
        tableName: 'sale_bill',
        screenName: 'Sale Bill',
        screenType: 'transaction',
        pk: bill.sbId,
        displayName: refno,
        originalRecord: { sbStatus: opts.fromStatus },
        modifiedRecord: {
          sbStatus: BILL_STATUS_POSTED,
          sbPostedVoucherId: voucher?.voucherId ?? null,
          sbDocRegisterId: reg.gdrId,
          sbCogsAmt: cogsAmt,
        },
        userId: actor,
        notes: voucher
          ? `Bill posted (voucher ${voucher.voucherRefno})`
          : 'Bill posted (0.00: no voucher)',
      },
      tx,
    );

    // 12b · the coupons this bill earns, each number with its customer and days. A note says what
    //       could not be given; the bill is posted all the same.
    const couponNotes = opts.giveCoupons
      ? await this.settleCoupons(tx, bill, { ...snap, refno }, ctx, opts.couponsBefore ?? null)
      : [];

    // 13 · the trial check (notes 47) — LAST, after every write: the party's
    //      bills = its ledger, Cheques In Hand = the register.
    await assertBooksReconcile(tx, {
      companyId: bill.sbCompanyId,
      accYear: bill.sbAccYear,
      ledgerIds: [partyId],
      vouchers: voucher ? [{ voucherId: voucher.voucherId, accYear: bill.sbAccYear }] : [],
    });

    return {
      bill: posted,
      gdrId: reg.gdrId,
      einvoice: reg.einvoiceApplicable,
      ewaybill: reg.ewaybillApplicable,
      couponNotes,
    };
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  unwind — cancel and amend share it
  // ═══════════════════════════════════════════════════════════════════════

  private async assertUnwindable(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    ctx: SalesCallContext,
    verb: 'cancel' | 'amend',
    amend?: Pick<AmendBillDto, 'sbDeliveryMode' | 'items'>,
  ): Promise<GstDocLocks> {
    const docDate = isoDate(bill.sbBillDate) ?? ctx.businessToday;
    await assertAccYearWritable(tx, bill.sbCompanyId, bill.sbAccYear, 'sbAccYear');
    if (await loadDayClosed(tx, bill.sbCompanyId, bill.sbBranchId, docDate)) {
      throwSalesLocked(
        `The books for ${docDate} are closed at this branch`,
        SALES_ERROR_CODES.DAY_CLOSED,
        'sbBillDate',
      );
    }
    await assertCancellable(tx, {
      billId: bill.sbId,
      accYear: bill.sbAccYear,
      companyId: bill.sbCompanyId,
    });
    // A cheque the bank has already seen is the Cheques screen's story now —
    // refused here, before its number is asked about.
    await assertBillPdcHeld(tx, bill);
    // Delivery tracking D6 (§8.4 items 3 / 4, C7): goods that left the godown
    // refuse a cancel / void, and an amend may not take a line below what is
    // given or returned — refused here, BEFORE the IRN below is cancelled.
    await this.assertDeliveryUnwindable(tx, bill, verb, amend);

    // Lock 2: its papers, locked here in the order of every other writer. In a JSON file or being sent
    // refuses now; a living number refuses last (assertNumbersGone).
    return loadDeclaredLocks(tx, bill.sbDocRegisterId);
  }

  /**
   * Lock 2, the number itself: inside the portal's window the number goes FIRST, and the document only after it.
   * A cancel asks this as its very last step (endCancel): whatever else refuses it is said before
   * anybody cancels a number on the portal for nothing. An amend asks it before it changes anything.
   */
  private async assertNumbersGone(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    ctx: SalesCallContext,
    { irnLive, ewbLive }: GstDocLocks,
    reason: string,
    verb: 'cancel' | 'amend',
  ): Promise<void> {
    const docDate = isoDate(bill.sbBillDate) ?? ctx.businessToday;
    if (irnLive || ewbLive) {
      const gst = await this.docBlocks.gstRows(tx, bill.sbDocRegisterId, bill.sbAccYear);
      if (irnLive) {
        const w = gst.irnGeneratedOn
          ? await this.statutory.withinCancelWindow(
              bill.sbCompanyId,
              'IRN',
              gst.irnGeneratedOn,
              docDate,
              new Date(),
              tx,
            )
          : { within: false };
        if (!w.within) {
          throwSalesLocked(
            `The IRN's cancellation window has passed — a posted invoice is now corrected by a credit note, not by ${verb === 'cancel' ? 'cancelling it' : 'an amendment'}`,
            SALES_ERROR_CODES.IRN_WINDOW_PASSED,
            'posting.irn',
          );
        }
        await this.gst.cancelIrn({
          gdrId: bill.sbDocRegisterId!,
          accYear: bill.sbAccYear,
          companyId: bill.sbCompanyId,
          reason,
        });
      }
      if (ewbLive) {
        const w = gst.ewbGeneratedOn
          ? await this.statutory.withinCancelWindow(
              bill.sbCompanyId,
              'EWAYBILL',
              gst.ewbGeneratedOn,
              docDate,
              new Date(),
              tx,
            )
          : { within: false };
        if (!w.within) {
          throwSalesLocked(
            "The e-way bill's cancellation window has passed — cancel it at the portal or let it expire first",
            SALES_ERROR_CODES.EWB_WINDOW_PASSED,
            'posting.ewb',
          );
        }
        await this.gst.cancelEwb({
          gdrId: bill.sbDocRegisterId!,
          accYear: bill.sbAccYear,
          companyId: bill.sbCompanyId,
          reason,
        });
      }
    }
  }

  /**
   * D6 (§8.4 items 3 / 4). Cancel / void: any line with given ≠ 0 →
   * BILL_DELIVERED_CANCEL. Amend: a changed mode → BILL_DELIVERY_MODE_LOCKED;
   * a line with any event dropped, re-keyed or taken below its settled qty →
   * BILL_DELIVERED_AMEND. A bill with no event at all passes untouched.
   */
  private async assertDeliveryUnwindable(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    verb: 'cancel' | 'amend',
    amend?: Pick<AmendBillDto, 'sbDeliveryMode' | 'items'>,
  ): Promise<void> {
    if (verb === 'amend') {
      const requested = amend?.sbDeliveryMode;
      const lines = await this.deliveryPending.linesOfBills(tx, [
        { billId: bill.sbId, billAccYear: bill.sbAccYear },
      ]);
      const evented = lines.filter((l) => !l.settledQty.isZero() || !l.givenQty.isZero());
      const names = await deliveryLineNames(
        tx,
        evented.map((l) => l.billItemId),
      );
      assertAmendKeepsDelivery(
        { sbDeliveryMode: bill.sbDeliveryMode, sbBillRefno: bill.sbBillRefno },
        requested,
        evented,
        (amend?.items ?? []) as never,
        names,
      );
      return;
    }
    if (bill.sbDeliveryMode === 'INSTANT' && bill.sbDeliveryStatus === 'NA') {
      // An Instant bill has no events unless it was a Pickup / Dispatch bill once.
      const [any] = await tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM sales.sale_delivery_event
         WHERE sde_bill_id = ${bill.sbId}::uuid AND sde_bill_acc_year = ${bill.sbAccYear}::bpchar`;
      if (!any || any.n === 0) {
        return;
      }
    }
    const lines = await this.deliveryPending.linesOfBills(tx, [
      { billId: bill.sbId, billAccYear: bill.sbAccYear },
    ]);
    if (lines.every((l) => l.givenQty.isZero())) {
      return;
    }
    const [last] = await tx.$queryRaw<{ refno: string | null; at: Date | null }[]>`
      SELECT e.sde_src_refno AS refno, e.sde_event_datetime AS at
        FROM sales.sale_delivery_event e
       WHERE e.sde_bill_id = ${bill.sbId}::uuid AND e.sde_bill_acc_year = ${bill.sbAccYear}::bpchar
         AND e.sde_kind IN ('GIVEN', 'CLEANUP')
       ORDER BY e.sde_event_datetime DESC LIMIT 1`;
    assertNothingGiven(
      { sbBillRefno: bill.sbBillRefno },
      lines,
      last ? { refno: last.refno ?? 'go-live cleanup', date: istDateText(last.at) } : null,
    );
  }

  private async unwind(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    items: SaleBillItem[],
    ctx: SalesCallContext,
    reason: string,
    now: Date,
    mode: 'cancel' | 'amend' = 'cancel',
  ): Promise<{
    reversalRefno: string | null;
    reversalVoucherId: string | null;
    restateVoucherId: string | null;
  }> {
    const actor = ctx.actor;
    let reversalRefno: string | null = null;
    let reversalVoucherId: string | null = null;
    let restateVoucherId: string | null = null;

    // 1 · the mirror voucher — or, on an amend, the voucher back to DRAFT with
    //     its legs retired, for the re-post to restate under the same number.
    if (bill.sbPostedVoucherId && mode === 'amend') {
      if (await this.legs.retireForRestate(tx, bill.sbPostedVoucherId, bill.sbAccYear, actor)) {
        restateVoucherId = bill.sbPostedVoucherId;
      }
    } else if (bill.sbPostedVoucherId) {
      const r = await this.legs.reverseLegs(
        tx,
        bill.sbPostedVoucherId,
        bill.sbAccYear,
        reason,
        actor,
      );
      if (r) {
        const [row] = await tx.$queryRaw<{ avh_voucher_refno: string | null }[]>`
          SELECT avh_voucher_refno FROM accounts.acc_voucher_header
           WHERE avh_voucher_id = ${r.voucherId}::uuid AND avh_acc_year = ${bill.sbAccYear}::char(9)`;
        reversalRefno = row?.avh_voucher_refno ?? null;
        reversalVoucherId = r.voucherId;
      }
    }
    // 2 · the goods come back.
    await this.stock.cancel(
      tx,
      {
        docType: 'SALE_BILL',
        docId: bill.sbId,
        accYear: bill.sbAccYear,
        companyId: bill.sbCompanyId,
        branchId: bill.sbBranchId,
        direction: 'OUT',
        txnType: 'SALE',
      },
      actor,
      reason,
      now,
    );
    // 3 · the register row. An amend refiles the same invoice number, so its
    //     old row is retired rather than marked CANCELED (see retire()).
    if (bill.sbDocRegisterId && mode === 'amend') {
      await this.register.retire(tx, bill.sbDocRegisterId, bill.sbAccYear, actor);
    } else if (bill.sbDocRegisterId) {
      await this.register.cancel(tx, bill.sbDocRegisterId, bill.sbAccYear, reason, actor);
    }
    // 4 · loyalty — earned points taken back, redeemed points restored.
    await this.loyalty.reverseForCancel(
      tx,
      {
        docId: bill.sbId,
        accYear: bill.sbAccYear,
        docType: 'SALE_BILL',
        docRefno: bill.sbBillRefno,
      },
      { reason, createdBy: actor },
    );
    // 5 · promotions and charge carry.
    await this.promo.reverse(tx, { docId: bill.sbId, accYear: bill.sbAccYear }, reason, actor);
    const charges = await this.prismaChargesOf(tx, bill);
    await this.chargeCarry.release(tx, charges, bill.sbId);
    // 6 · the set-offs and the receivable.
    const abl = await tx.accBillBalance.findFirst({
      where: {
        ablSrcDocId: bill.sbId,
        ablAccYear: bill.sbAccYear,
        ablSrcDocType: 'SALE_BILL',
        ablIsDeleted: false,
      },
      select: { ablId: true },
    });
    if (abl) {
      // The counter-payment rows go with the receivable they settle.
      await retireCounterAllocations(
        tx,
        bill,
        { ablId: abl.ablId, ablAccYear: bill.sbAccYear },
        actor,
        now,
      );
    }
    if (abl && bill.sbCustId) {
      await syncBillAdjustments(
        tx,
        {
          billId: abl.ablId,
          billAccYear: bill.sbAccYear,
          billAmount: bill.sbBillAmt ?? new Prisma.Decimal(0),
          paidAmount: bill.sbPaidAmt ?? new Prisma.Decimal(0),
          companyId: bill.sbCompanyId,
          branchId: bill.sbBranchId,
          tenantId: bill.sbTenantId,
          accYear: bill.sbAccYear,
          partyId: bill.sbCustId,
          adjDate: bill.sbBillDate,
          userId: isUuid(bill.sbUserId) ? bill.sbUserId : actor,
          sessionId: bill.sbSessionId,
        },
        [],
        actor,
        now,
      );
      await tx.accBillBalance.update({
        where: { ablId_ablAccYear: { ablId: abl.ablId, ablAccYear: bill.sbAccYear } },
        data: {
          ablIsActive: false,
          ablIsDeleted: true,
          ablNarration: reason,
          ablModifiedOn: now,
          ablModifiedBy: actor,
        },
      });
    }
    // 7 · temporary credits — read first, so the trail names each one (notes 90 A).
    const credits = await tx.accTempCredit.findMany({
      where: {
        atcSrcDocId: bill.sbId,
        atcAccYear: bill.sbAccYear,
        atcIsDeleted: false,
        atcStatus: { not: 'CANCELLED' },
      },
      select: {
        atcId: true,
        atcStatus: true,
        atcBalanceAmount: true,
        atcBillRefno: true,
        atcTenantId: true,
      },
    });
    await tx.accTempCredit.updateMany({
      where: { atcSrcDocId: bill.sbId, atcAccYear: bill.sbAccYear, atcIsDeleted: false },
      data: {
        atcStatus: 'CANCELLED',
        atcBalanceAmount: 0,
        atcRemarks: reason,
        atcModifiedOn: now,
        atcModifiedBy: actor,
      },
    });
    for (const c of credits) {
      await appendTempCreditStatus(tx, {
        credit: {
          atcId: c.atcId,
          accYear: bill.sbAccYear,
          companyId: bill.sbCompanyId,
          branchId: bill.sbBranchId,
          tenantId: c.atcTenantId,
          billRefno: c.atcBillRefno,
        },
        event: TxnStatusEvent.CANCELLED,
        fromStatus: c.atcStatus,
        toStatus: 'CANCELLED',
        changedBy: actor,
        changedOn: now,
        remarks: `${mode === 'amend' ? 'Bill amended' : 'Bill cancelled'}: ${reason} — balance ${c.atcBalanceAmount.toFixed(2)} cleared`,
        deviceId: bill.sbDeviceId,
        sessionId: bill.sbSessionId,
      });
    }
    // 8 · the cheques. A cancel takes them out of the register; an amend
    //     leaves them for the re-post's sync, which keeps the row of every td
    //     row that survives the edit and cancels the rest.
    if (mode === 'cancel') {
      await cancelBillPdcRegister(tx, bill, reason, actor, now);
    }
    void items;
    return { reversalRefno, reversalVoucherId, restateVoucherId };
  }

  /** Order and challan fulfilment, re-derived after any status change. */
  private async afterStatusChange(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    items: SaleBillItem[],
    actor: string,
    now: Date,
    priorItems: SaleBillItem[] = [],
  ): Promise<void> {
    // The order's reservations: a post consumes, a cancel gives back, and an
    // amend's re-post moves them by the NET change per order line — the bill
    // as it is now (`items`) less the bill as it was posted (`priorItems`).
    // The amend's unwind gives nothing back, so taking `items` alone consumed
    // the old quantity a second time (2026-11-11). Net, not give-back-all then
    // take-all: an amend that leaves a line's quantity alone writes nothing,
    // and a CONSUMED row is not handed over and re-taken on every amend.
    // A give-back runs through consume(), so the newer-hold hand-over and the
    // released-hold rule apply as on a cancel.
    const posted = bill.sbStatus === BILL_STATUS_POSTED;
    const sign = posted ? 1 : -1;
    // Reservations key on the order and its line NUMBER, which an order save may have changed
    // since: each line's number as it is now, and whether it is off the order (then what it
    // gives back is recorded and never held again).
    const stands = await orderLineStandings(
      tx,
      [...items, ...priorItems]
        .filter((i) => i.sbiSrcDocType === 'SALES_ORDER')
        .map((i) => i.sbiSrcItemId),
    );
    const moves = netOrderLineMoves([
      ...orderLineQtys(items, sign, stands),
      ...orderLineQtys(priorItems, -1, stands),
    ]);
    const givenBack: GivenBack[] = [];
    for (const m of moves) {
      const back = await this.reservations.consume(
        tx,
        { docId: m.docId, lineNo: m.lineNo, droppedItemId: m.droppedItemId },
        m.baseQty,
        actor,
        now,
      );
      givenBack.push(...(back ?? []));
    }
    // User 2026-11-17 — then re-derived from the documents (bills, challans,
    // returns): a no-op when the moves above landed whole; it heals a line a
    // short reservation or a challan left off the net. A bill line of a
    // CHALLAN consumes nothing (the challan did).
    const direct = new Map<string, number[]>();
    for (const q of [
      ...orderLineQtys(items, 1, stands),
      ...orderLineQtys(priorItems, 1, stands),
    ].filter((l) => !l.droppedItemId)) {
      direct.set(q.docId, [...(direct.get(q.docId) ?? []), q.lineNo]);
    }
    for (const [soId, lineNos] of direct) {
      const back = await this.reservations.rederiveOrderLines(tx, soId, lineNos, actor, now);
      givenBack.push(...(back ?? []));
    }
    // A bill of a challan bills the challan's order line (user 2026-11-17):
    // those orders are re-derived too, now and before an amend.
    const dcLineIds = [...items, ...priorItems]
      .filter((i) => i.sbiSrcDocType === 'DELIVERY_CHALLAN' && !!i.sbiSrcItemId)
      .map((i) => i.sbiSrcItemId as string);
    const viaChallans =
      dcLineIds.length > 0 ? await this.dcFulfilment.orderRefsOfDcLines(tx, dcLineIds) : [];
    await this.saleOrders.syncOrderFulfilment(
      tx,
      {
        // The orders the bill names now AND those it named before an amend, so
        // an order whose line the amend dropped is re-derived here too (the
        // draft save already did it once, with the bill out of the count).
        refs: [
          // Held: what a cancelled bill, or the bill before its amend, stood on. A line the
          // order has deleted since takes its quantity back without coming back itself.
          ...this.bills.orderRefsOf(bill, items, !posted),
          ...(priorItems.length > 0 ? this.bills.orderRefsOf(bill, priorItems, true) : []),
          ...viaChallans,
        ],
        // A cancel can hand a COMPLETED order quantity back: it reopens, and its
        // REOPENED step names the bill (Sales Order Management, 2026-11-10).
        reopenRemark: `Reopened: bill ${bill.sbBillRefno || bill.sbId} ${
          bill.sbStatus === BILL_STATUS_CANCELLED ? 'cancelled' : bill.sbStatus.toLowerCase()
        }`,
      },
      actor,
      now,
    );
    // Owner 24-12-2026: with the order's pending now right, an open order holds it again.
    if (givenBack.length > 0) {
      await this.reservations.rehold(tx, givenBack, actor, now);
    }
    const dcs = await this.dcFulfilment.dcRefsOfBill(tx, bill.sbId, bill.sbAccYear);
    // An amend may have dropped a challan line: that challan is re-derived too.
    const priorDcLines = priorItems
      .filter((i) => i.sbiSrcDocType === 'DELIVERY_CHALLAN' && !!i.sbiSrcItemId)
      .map((i) => i.sbiSrcItemId as string);
    const droppedDcs =
      priorDcLines.length > 0 ? await this.dcFulfilment.dcRefsOfLines(tx, priorDcLines) : [];
    await this.dcFulfilment.recompute(tx, [...dcs, ...droppedDcs], actor, now);
  }

  // ═══════════════════════════════════════════════════════════════════════
  //  helpers
  // ═══════════════════════════════════════════════════════════════════════

  /**
   * The set-offs to apply. Named in the body → those. Otherwise the party's
   * open credits FIFO, each kind up to its own header figure: advances up to
   * `sbAdvanceAmt` (the bill's own order's advance first), then credit notes
   * up to `sbNoteAdjAmt`.
   */
  private async resolveAdjustments(
    tx: Prisma.TransactionClient,
    snap: BillSnapshot,
    partyId: string,
    named: SaveBillAdjustmentDto[] | undefined,
  ): Promise<SaveBillAdjustmentDto[]> {
    if (named && named.length > 0) {
      return named;
    }
    const out: SaveBillAdjustmentDto[] = [];
    for (const [billType, field, asked] of [
      ['ADVANCE', 'sbAdvanceAmt', round2(snap.advanceAmt)],
      ['SALES_RETURN', 'sbNoteAdjAmt', round2(snap.noteAdjAmt)],
    ] as const) {
      let want = asked;
      if (want <= 0) {
        continue;
      }
      const credits = await tx.$queryRaw<
        {
          abl_id: string;
          abl_acc_year: string;
          abl_pending_amount: Prisma.Decimal | null;
        }[]
      >`
        SELECT abl_id, abl_acc_year, abl_pending_amount
          FROM accounts.acc_bill_balance
         WHERE abl_company_id = ${snap.companyId}::uuid AND abl_party_id = ${partyId}::uuid
           AND abl_dr_cr = 'CR' AND abl_pending_amount > 0 AND abl_is_deleted = false AND abl_is_active = true
           AND abl_bill_type = ${billType}
         ORDER BY (abl_src_doc_id = ${snap.srcDocId ?? '00000000-0000-0000-0000-000000000000'}::uuid) DESC,
                  abl_doc_date, abl_created_on
         FOR UPDATE`;
      for (const c of credits) {
        if (want <= 0.005) {
          break;
        }
        const take = Math.min(want, num(c.abl_pending_amount));
        if (take <= 0) {
          continue;
        }
        out.push({
          againstBillId: c.abl_id,
          againstBillAccYear: c.abl_acc_year.trim(),
          amount: round2(take),
        });
        want = round2(want - take);
      }
      if (want > 0.005) {
        refuse(
          createGuardContext(),
          SALES_ERROR_CODES.AMOUNT_MISMATCH,
          `${field} asks to set off ${asked} but the customer holds only ${round2(asked - want)} in open ${billType === 'ADVANCE' ? 'advances' : 'credit notes'}`,
          { field },
        );
      }
    }
    return out;
  }

  private registerDoc(
    bill: SaleBill,
    snap: BillSnapshot,
    voucherId: string,
    voucherNo: bigint,
    supplyNature: 'INTRA' | 'INTER',
    actor: string,
  ): RegisterDoc {
    const lines: RegisterDetailLine[] = snap.items.map((i) => {
      const tax = i.cgstAmt + i.sgstAmt + i.igstAmt + i.cessAmt;
      const taxable = i.taxableAmt;
      return {
        rowNo: i.lineNo,
        itemId: i.itemId,
        hsnCode: i.hsnCode,
        unitId: i.itemUnitId,
        qty: i.qty,
        rate: i.rate,
        discount: i.itemDiscAmt + i.splDiscAmt + i.schDiscAmt + i.billSchAmt,
        isService: i.isService,
        taxableValue: taxable,
        taxId: i.taxId,
        totalTaxRate: i.taxPerc,
        cgstRate: i.cgstPerc,
        sgstRate: i.sgstPerc,
        igstRate: i.igstPerc,
        cessRate: i.cessPerc,
        cgstAmount: i.cgstAmt,
        sgstAmount: i.sgstAmt,
        igstAmount: i.igstAmt,
        cessAmount: i.cessAmt,
        otherAmount: 0,
        totalValue: round2(taxable + tax),
        billValue: i.netAmt || round2(taxable + tax),
        taxability: tax > 0 || i.taxPerc > 0 ? 'TAXABLE' : 'EXEMPT',
        supplyNature: supplyNature === 'INTER' ? 'INTER_STATE' : 'INTRA_STATE',
      };
    });
    const taxed = lines.filter((l) => l.taxability === 'TAXABLE').length;
    const services = snap.items.filter((i) => i.isService).length;
    const charges = registerChargesOf(snap);
    return {
      companyId: bill.sbCompanyId,
      branchId: bill.sbBranchId,
      accYear: bill.sbAccYear,
      voucherId,
      voucherTypeId: billVoucherTypeOf(bill),
      voucherNo: bill.sbBillSlno ?? numericTail(bill.sbBillRefno, voucherNo),
      voucherDate: snap.billDate,
      voucherRefno: bill.sbBillRefno,
      sourceDocId: bill.sbId,
      docType: snap.docType === 'BILL_OF_SUPPLY' ? 'BILL_OF_SUPPLY' : 'INVOICE',
      tranNature: 'SALE',
      docFlow: 'OUTWARD',
      goodsAlreadyMoved: goodsAlreadyMoved(snap.items),
      docSign: 1,
      docNo: bill.sbBillRefno ?? bill.sbId,
      docDate: snap.billDate,
      docRefNo: snap.usrRefno,
      taxability: taxed === 0 ? 'EXEMPT' : taxed === lines.length ? 'TAXABLE' : 'MIXED',
      supplyClass: services === 0 ? 'GOODS' : services === snap.items.length ? 'SERVICES' : 'MIXED',
      supplyNature: supplyNature === 'INTER' ? 'INTER_STATE' : 'INTRA_STATE',
      placeOfSupplyCode: snap.posStcd,
      placeOfSupplyName: snap.stateName,
      partyId: snap.custId!,
      partyName: snap.custName,
      partyAddr1: snap.custAddr,
      partyLocation: snap.custPlace,
      partyPin: snap.custPin,
      partyStateCode: snap.custStcd,
      partyStateName: snap.stateName,
      partyGstType: snap.custGstType,
      partyGstin: snap.custGstin?.trim() || null,
      grossValue: snap.grossAmt,
      discountValue: round2(
        snap.itemDisc +
          snap.splDisc +
          snap.schDisc +
          snap.billSchDisc +
          snap.cashDisc +
          charges.deduction,
      ),
      taxableValue: snap.taxableAmt,
      cgstValue: snap.cgstAmt,
      sgstValue: snap.sgstAmt,
      igstValue: snap.igstAmt,
      cessValue: snap.cessAmt,
      stateCessValue: 0,
      tcsValue: snap.tcsAmt,
      otherCharge: charges.other,
      roundOff: snap.roundOff,
      billValue: snap.billAmt,
      remarks: snap.remarks,
      createdBy: actor,
      lines,
    };
  }

  private async writeBalanceRow(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    snap: BillSnapshot,
    partyId: string,
    voucherId: string,
    voucherNo: bigint,
    settled: number,
    actor: string,
    now: Date,
  ): Promise<string> {
    const alloc = Math.min(settled, snap.billAmt);
    const created = await tx.accBillBalance.create({
      data: {
        ablCompanyId: bill.sbCompanyId,
        ablBranchId: bill.sbBranchId,
        ablTenantId: bill.sbTenantId,
        ablAccYear: bill.sbAccYear,
        ablPartyId: partyId,
        ablSalesmanId: snap.salesmanId[0] ?? null,
        ablAgentId: bill.sbAgentId,
        ablBillType: 'SALES',
        ablSrcModule: 'SALES',
        ablSrcDocType: 'SALE_BILL',
        ablSrcDocId: bill.sbId,
        ablSrcAccYear: bill.sbAccYear,
        ablVoucherId: voucherId,
        ablVoucherTypeId: billVoucherTypeOf(bill),
        ablVoucherNo: bill.sbBillSlno ?? voucherNo,
        ablVoucherDate: bill.sbBillDate,
        ablVoucherRefno: bill.sbBillRefno,
        ablDocRefno: bill.sbBillRefno ?? bill.sbId,
        ablDocDate: bill.sbBillDate,
        ablDueDate: bill.sbDueDate,
        ablCreditDays: bill.sbDueDays ?? 0,
        ablDrCr: 'DR',
        ablBillAmount: decimal(snap.billAmt),
        ablAllocAmount: decimal(alloc),
        ablTcsAmount: decimal(snap.tcsAmt),
        ablNarration: bill.sbRemarks,
        ablCreatedOn: now,
        ablCreatedBy: actor,
      },
      select: { ablId: true },
    });
    return created.ablId;
  }

  /** The coupons on the bill, under the locks taken at the start of a save; a dry run takes none. */
  private async guardCoupons(
    tx: Prisma.TransactionClient,
    snap: BillSnapshot,
    ctx: SalesCallContext,
    g: SalesGuardContext,
  ): Promise<void> {
    const asked = (snap.coupons ?? []).length > 0;
    const r = asked ? await this.coupons.judge(tx, this.couponInput(snap, ctx, g.dryRun)) : null;
    snap.couponUses = r?.uses ?? [];
    snap.couponSchemeIds = r?.schemeIds ?? [];
    const refusals = r?.refusals ?? [];
    if (refusals.length === 0 && couponPartsWrong(snap)) {
      refusals.push(COUPON_REASONS.changed());
    }
    for (const { code, message, params, rule, status } of refusals) {
      refuse(g, code, message, { field: 'sbCoupons', params, rule, status });
    }
    for (const { code, message, params } of r?.warnings ?? []) {
      info(g, code, message, { field: 'sbCoupons', params });
    }
  }

  /** The coupons the bill uses. An amend takes the uses written before back first, then uses its coupons anew. */
  private async writeCouponUses(
    tx: Prisma.TransactionClient,
    bill: SaleBill,
    snap: Pick<BillSnapshot, 'refno' | 'custId' | 'billAmt' | 'couponUses'>,
    ctx: SalesCallContext,
    isAmend: boolean,
  ): Promise<void> {
    const keys = couponKeysOf(bill);
    let freed: string[] = [];
    if (isAmend) {
      const stamp = await this.couponStamp(tx, bill, ctx);
      freed = await this.coupons.reverse(tx, keys, stamp, 'Bill amended');
    }
    if (snap.couponUses?.length) {
      const isWalkIn = snap.custId === ctx.settings.defaultCustomerId;
      await this.coupons.record(tx, keys, snap.couponUses, {
        ...(await this.couponStamp(tx, bill, ctx)),
        billRefno: snap.refno,
        custId: isWalkIn ? null : snap.custId,
        billAmt: snap.billAmt,
      });
    }
    // After the new uses: a coupon the bill keeps is in use again and is left alone.
    await this.couponGiving.dropFreed(tx, givingKeysOf(bill), freed);
  }

  /** Who and where, for a coupon's row in loyalty_coupon_txn. */
  private async couponStamp(tx: Prisma.TransactionClient, bill: SaleBill, ctx: SalesCallContext) {
    return {
      day: ctx.businessToday,
      billRefno: bill.sbBillRefno,
      userId: isUuid(ctx.actor) ? ctx.userId : null,
      sessionId: isUuid(bill.sbSessionId) ? bill.sbSessionId : null,
      deviceId: await this.stock.registeredDevice(tx, bill.sbDeviceId),
      actor: ctx.actor,
    };
  }

  private promoDoc(snap: BillSnapshot, refno?: string | null) {
    return {
      docId: snap.sbId ?? '00000000-0000-0000-0000-000000000000',
      accYear: snap.accYear,
      companyId: snap.companyId,
      branchId: snap.branchId,
      custId: snap.custId,
      docDate: snap.billDate,
      docRefno: refno ?? snap.refno,
      docType: 'SALE_BILL' as const,
      billType: snap.billType,
      srcModule: 'SALES' as const,
      userId: isUuid(snap.userId) ? snap.userId : null,
      deviceId: snap.deviceId,
    };
  }

  /** What each offer gave on the bill as it was posted. */
  private priorOffers(items: SaleBillItem[]): PromotionApplied[] {
    return this.promoApplied({
      items: items.map((i) => ({
        schemeId: i.sbiSchemeId,
        taxableAmt: num(i.sbiTaxableAmt),
        qty: num(i.sbiBillQty),
        schDiscAmt: num(i.sbiSchDiscAmt),
        billSchAmt: num(i.sbiBillSchAmt),
        couponAmt: num(i.sbiCouponAmt),
        isFree: i.sbiIsFree,
        freeType: i.sbiFreeType,
      })),
    });
  }

  /** What each offer gave. A coupon is no offer: its part of a line and its free item are left out. */
  private promoApplied(snap: {
    items: Pick<
      BillSnapshot['items'][number],
      | 'schemeId'
      | 'taxableAmt'
      | 'qty'
      | 'schDiscAmt'
      | 'billSchAmt'
      | 'couponAmt'
      | 'isFree'
      | 'freeType'
    >[];
    couponSchemeIds?: string[];
  }): PromotionApplied[] {
    const by = new Map<string, PromotionApplied>();
    for (const i of snap.items) {
      if (!i.schemeId || (i.isFree && snap.couponSchemeIds?.includes(i.schemeId))) {
        continue;
      }
      const a = by.get(i.schemeId) ?? {
        schemeId: i.schemeId,
        baseAmount: 0,
        baseQty: 0,
        benefitAmt: 0,
        freeQty: 0,
        lineCount: 0,
      };
      a.baseAmount = round2(a.baseAmount + i.taxableAmt);
      a.baseQty += i.qty;
      a.benefitAmt = round2(a.benefitAmt + i.schDiscAmt + i.billSchAmt - (i.couponAmt ?? 0));
      if (i.isFree && (i.freeType ?? 'SCHEME') === 'SCHEME') {
        a.freeQty += i.qty;
      }
      a.lineCount += 1;
      by.set(i.schemeId, a);
    }
    return [...by.values()];
  }

  private async loyaltyLines(tx: Prisma.TransactionClient, snap: BillSnapshot) {
    const ids = [...new Set(snap.items.map((i) => i.itemId))];
    const rows = ids.length
      ? await tx.itemMaster.findMany({
          where: { itemId: { in: ids } },
          select: {
            itemId: true,
            itemAllowLoyalty: true,
            itemGroupId: true,
            itemCategoryId: true,
            itemBrandId: true,
            itemSectionId: true,
          },
        })
      : [];
    const by = new Map(rows.map((r) => [r.itemId, r]));
    return snap.items.map((i) => {
      const m = by.get(i.itemId);
      return {
        lineNo: i.lineNo,
        itemId: i.itemId,
        unitId: i.itemUnitId,
        qty: i.qty,
        grossAmt: i.grossAmt,
        netAmt: i.netAmt,
        taxableAmt: i.taxableAmt,
        isFree: i.isFree,
        allowLoyalty: m?.itemAllowLoyalty ?? false,
        groupId: m?.itemGroupId ?? null,
        categoryId: m?.itemCategoryId ?? null,
        brandId: m?.itemBrandId ?? null,
        sectionId: m?.itemSectionId ?? null,
      };
    });
  }

  /**
   * May this bill touch points at all, and the customer's group for a program scoped to one.
   * `off` says why not: the master switch, the customer's Allow loyalty, the bill's Loyalty tick.
   */
  private async loyaltyParty(
    tx: Prisma.TransactionClient,
    snap: BillSnapshot,
    enabled: boolean,
  ): Promise<{ off: string | null; custGroupId: string | null }> {
    if (!enabled) {
      return { off: 'Loyalty points are switched off for this company', custGroupId: null };
    }
    if (!snap.hasLoyalty) {
      return { off: 'The Loyalty tick is off on this bill', custGroupId: null };
    }
    const [cus] = snap.custId
      ? await tx.$queryRaw<{ cus_group_id: string | null; cus_allow_loyalty: boolean }[]>`
          SELECT cus_group_id, cus_allow_loyalty
            FROM sales.customers
           WHERE cus_id = ${snap.custId}::uuid`
      : [];
    return {
      off: cus?.cus_allow_loyalty ? null : 'This customer is not allowed loyalty points',
      custGroupId: cus?.cus_group_id ?? null,
    };
  }

  /** The points this POSTED bill itself holds as redeemed, net of what was given back. */
  private async ownRedeemed(tx: Prisma.TransactionClient, snap: BillSnapshot): Promise<number> {
    const [r] = await tx.$queryRaw<{ points: Prisma.Decimal | null }[]>`
      SELECT -SUM(lld_points) AS points
        FROM sales.loyalty_ledger
       WHERE lld_src_doc_type = 'SALE_BILL' AND lld_src_doc_id = ${snap.sbId}::uuid
         AND lld_src_acc_year = ${snap.accYear}::char(9)
         AND lld_member_id = ${snap.loyaltyMemberId}::uuid
         AND lld_txn_type = 'REDEEM' AND lld_is_deleted = false`;
    return Math.max(0, num(r?.points));
  }

  private loyaltySource(
    snap: BillSnapshot,
    lines: LoyaltyBillSource['lines'],
    memberId: string | null,
    custGroupId: string | null,
  ): LoyaltyBillSource {
    return {
      docId: snap.sbId ?? '00000000-0000-0000-0000-000000000000',
      accYear: snap.accYear,
      companyId: snap.companyId,
      branchId: snap.branchId,
      custId: snap.custId ?? '00000000-0000-0000-0000-000000000000',
      docDate: snap.billDate,
      docRefno: snap.refno,
      docType: 'SALE_BILL',
      billType: snap.billType,
      memberId,
      custGroupId,
      chargesAmt: round2(snap.charges.reduce((t, c) => t + c.amount, 0)),
      redeemedAmount: round2(
        snap.tenders
          .filter((t) => t.tenderTypeId === TENDER_TYPE.LOYALTY)
          .reduce((t, x) => t + x.amount, 0),
      ),
      lines,
    };
  }

  /**
   * Post / amend (live run 23-12-2026, faults 5 and 6): each carried charge row names a LIVE
   * charge row, of the same charge, of an order on this bill, read with the source rows locked.
   * The lock order is take()'s own: the orders are held already (guardSources, by so_id), then
   * these rows in cd_id order FOR NO KEY UPDATE. A Sales Order save holds its order's lock before
   * it touches a charge row, so it has either committed (the row is read as it left it) or waits.
   */
  private async assertCarriedSources(
    tx: Prisma.TransactionClient,
    sbId: string,
    snap: Pick<BillSnapshot, 'srcDocType' | 'srcDocId' | 'items' | 'charges'>,
    held?: HeldBefore,
  ): Promise<void> {
    if (!snap.charges.some((c) => c.srcChargeId && c.amount !== 0)) {
      return;
    }
    const refusals = await billCarriedRowRefusals(
      tx,
      sbId,
      {
        srcDocType: snap.srcDocType,
        srcDocId: snap.srcDocId,
        lines: snap.items.map((i) => ({
          srcDocType: i.srcDocType ?? null,
          srcDocId: i.srcDocId ?? null,
          srcItemId: i.srcItemId ?? null,
        })),
      },
      { held: held?.amounts, heldTypes: held?.types, lock: true },
    );
    if (refusals.length > 0) {
      throwSalesRefusals('Bill cannot be posted', refusals);
    }
  }

  /** Marks on each order charge what this bill, as it is posted, carries of it. */
  private async takeOrderCharges(
    tx: Prisma.TransactionClient,
    snap: Pick<BillSnapshot, 'charges'>,
    canOverride: boolean,
    /** An amend: what the bill held of each order charge row as it was POSTED. */
    held?: ReadonlyMap<string, Prisma.Decimal>,
  ): Promise<void> {
    await this.chargeCarry.consume(
      tx,
      snap.charges.map((c) => ({
        srcChargeId: c.srcChargeId,
        srcAccYear: c.srcAccYear,
        // The carry compares against the order row's stored cd_amount, which
        // is a magnitude whatever its cd_type — so the magnitude, not the sign.
        amount: Math.abs(c.amount),
        basis: (c.carryBasis ?? undefined) as never,
      })),
      { canOverride, held },
    );
  }

  private async prismaChargesOf(tx: Prisma.TransactionClient, bill: SaleBill) {
    const rows = await tx.$queryRaw<
      {
        cd_src_cd_id: string | null;
        cd_src_acc_year: string | null;
        cd_amount: Prisma.Decimal | null;
        cd_carry_basis: string | null;
      }[]
    >`
      SELECT cd_src_cd_id, cd_src_acc_year, cd_amount, cd_carry_basis FROM public.txn_charge_detail
       WHERE cd_doc_type = 'INVOICE' AND cd_doc_id = ${bill.sbId}::uuid AND cd_is_deleted = false`;
    return rows.map((r) => ({
      srcChargeId: r.cd_src_cd_id,
      srcAccYear: r.cd_src_acc_year?.trim() ?? null,
      amount: num(r.cd_amount),
      basis: (r.cd_carry_basis ?? undefined) as never,
    }));
  }

  private async tenderMasters(
    c: Prisma.TransactionClient | PrismaService,
    ids: (string | null | undefined)[],
  ): Promise<
    Map<
      string,
      TenderMasterRow & {
        tnd_min_amount: Prisma.Decimal | null;
        tnd_max_amount: Prisma.Decimal | null;
        tnd_daily_limit: Prisma.Decimal | null;
      }
    >
  > {
    const uniq = [...new Set(ids.filter((x): x is string => !!x))];
    if (uniq.length === 0) {
      return new Map();
    }
    const rows = await c.$queryRaw<
      (TenderMasterRow & {
        tnd_min_amount: Prisma.Decimal | null;
        tnd_max_amount: Prisma.Decimal | null;
        tnd_daily_limit: Prisma.Decimal | null;
      })[]
    >`
      SELECT tnd_id, tnd_name, tnd_type_id, tnd_ledger_id, tnd_min_amount, tnd_max_amount, tnd_daily_limit
        FROM accounts.acc_tender_master WHERE tnd_id = ANY(${uniq}::uuid[])`;
    return new Map(rows.map((r) => [r.tnd_id, r]));
  }

  private async company(tx: Prisma.TransactionClient, companyId: string) {
    const [row] = await tx.$queryRaw<
      {
        comp_state_code: string | null;
        comp_einvoice_applicable: boolean;
        comp_dc_purposes: string[] | null;
      }[]
    >`
      SELECT comp_state_code, comp_einvoice_applicable, comp_dc_purposes FROM public.companys WHERE comp_id = ${companyId}::uuid`;
    return row ?? null;
  }

  /** §2.2 proposals — what the server would do, so the screen can show it. */
  private async proposals(
    snap: BillSnapshot,
    ctx: SalesCallContext,
  ): Promise<Record<string, unknown>> {
    const out: Record<string, unknown> = {
      charges: [],
      advances: [],
      creditNotes: [],
      loyalty: null,
      tempCredit: { openOnMobile: [] },
    };
    await this.prisma.$transaction(async (tx) => {
      const orders = await readCarryOrders(tx, snap);
      // A POSTED bill (its amend) is offered what it took itself again.
      const stored =
        orders.length > 0 && snap.sbId ? await readStoredBill(tx, { sbId: snap.sbId }) : null;
      const own = ownCarried(stored);
      // Owner 23-12: a charge it was posted without stays zero on its amend.
      const zero = postedZeroRoles(stored?.status === BILL_STATUS_POSTED ? stored : null);
      const offered = (role: string | null, amount: number) =>
        [...zero].some((r) => r === role) ? 0 : amount;
      // Owner 23-12 (as 3.0): freight, loading and unloading come from the order LINES' rates
      // (/bills/auto-charges), no longer from the order's charge rows. Such a row is offered only
      // to a bill that already holds it (saved before that change), so its amend reads as before.
      const held = new Set((stored?.charges ?? []).map((c) => c.srcCdId).filter(Boolean));
      const isAuto = (role: string | null) => AUTO_ROLES.some((r) => r === role);
      const charges: Record<string, unknown>[] = [];
      for (const order of orders) {
        const props = await this.chargeCarry.propose(tx, order, order.lines, {
          own,
          ownBillId: stored?.status === BILL_STATUS_POSTED ? snap.sbId : null,
        });
        charges.push(
          ...props
            // The header's order brings its other charges (cash discount, …) as ever; a further
            // order and a challan's order bring none of those.
            .filter((p) => (isAuto(p.role) ? held.has(p.srcChargeId) : order.isHeader))
            .map((p) => ({
              cdSrcCdId: p.srcChargeId,
              cdSrcAccYear: p.srcAccYear,
              cdChgId: p.chargeId,
              chgName: p.chargeName,
              cdRole: p.role,
              orderId: order.orderId,
              orderRefno: order.refno,
              orderAmount: p.amount,
              carriedSoFar: p.alreadyCarried,
              proposed: offered(p.role, p.proposed),
              basis: p.basis,
              isFinalBill: p.completesOrder,
            })),
        );
      }
      out.charges = charges;
      if (snap.custId) {
        const credits = await tx.$queryRaw<
          {
            abl_id: string;
            abl_acc_year: string;
            abl_doc_refno: string | null;
            abl_pending_amount: Prisma.Decimal | null;
            abl_bill_type: string;
            abl_src_doc_id: string | null;
          }[]
        >`
          SELECT abl_id, abl_acc_year, abl_doc_refno, abl_pending_amount, abl_bill_type, abl_src_doc_id
            FROM accounts.acc_bill_balance
           WHERE abl_company_id = ${snap.companyId}::uuid AND abl_party_id = ${snap.custId}::uuid
             AND abl_dr_cr = 'CR' AND abl_pending_amount > 0 AND abl_is_deleted = false AND abl_is_active = true
             AND abl_bill_type IN ('ADVANCE', 'SALES_RETURN')
           ORDER BY (abl_src_doc_id = ${snap.srcDocId ?? '00000000-0000-0000-0000-000000000000'}::uuid) DESC, abl_doc_date`;
        let want = snap.advanceAmt;
        out.advances = credits
          .filter((c) => c.abl_bill_type === 'ADVANCE')
          .map((c) => {
            const proposed = Math.min(Math.max(want, 0), num(c.abl_pending_amount));
            want = round2(want - proposed);
            return {
              ablId: c.abl_id,
              ablAccYear: c.abl_acc_year.trim(),
              refno: c.abl_doc_refno,
              pending: num(c.abl_pending_amount),
              proposed: round2(proposed),
            };
          });
        let wantNote = snap.noteAdjAmt;
        out.creditNotes = credits
          .filter((c) => c.abl_bill_type === 'SALES_RETURN')
          .map((c) => {
            const proposed = Math.min(Math.max(wantNote, 0), num(c.abl_pending_amount));
            wantNote = round2(wantNote - proposed);
            return {
              ablId: c.abl_id,
              ablAccYear: c.abl_acc_year.trim(),
              refno: c.abl_doc_refno,
              pending: num(c.abl_pending_amount),
              proposed: round2(proposed),
            };
          });
        const party = await this.loyaltyParty(tx, snap, ctx.settings.loyaltyEnabled);
        if (
          !party.off &&
          (snap.loyaltyMemberId || snap.custId !== ctx.settings.defaultCustomerId)
        ) {
          const lines = await this.loyaltyLines(tx, snap);
          const source = this.loyaltySource(snap, lines, snap.loyaltyMemberId, party.custGroupId);
          const memberId =
            snap.loyaltyMemberId ??
            (await this.loyalty.resolveMember(tx, source, {
              autoEnrol: false,
              isWalkIn: snap.custId === ctx.settings.defaultCustomerId,
            }));
          if (memberId) {
            const p = await this.loyalty.preview({ ...source, memberId }, tx);
            out.loyalty = {
              memberId,
              balance: p.balance,
              redeemable: p.redeemable,
              rate: p.rate,
              minPoints: p.minPoints,
              maxPoints: p.maxPoints,
              maxRedeemPerc: p.maxRedeemPerc,
              maxRedeemAmount: p.maxRedeemAmount,
              multiple: p.multiple,
              earnPreview: p.earnPreview,
              schemeId: p.schemeId,
            };
          }
        }
      }
      const mobiles = snap.tenders.map((t) => t.tempCredit?.mobile).filter((m): m is string => !!m);
      if (mobiles.length > 0) {
        const rows = await tx.$queryRaw<
          {
            atc_id: string;
            atc_bill_refno: string | null;
            atc_balance_amount: Prisma.Decimal;
            atc_due_date: Date;
            atc_mobile: string;
          }[]
        >`
          SELECT atc_id, atc_bill_refno, atc_balance_amount, atc_due_date, atc_mobile FROM accounts.acc_temp_credit
           WHERE atc_company_id = ${snap.companyId}::uuid AND atc_mobile = ANY(${mobiles}::text[])
             AND atc_status IN ('OPEN', 'PARTIAL') AND atc_is_deleted = false ORDER BY atc_due_date`;
        out.tempCredit = {
          openOnMobile: rows.map((r) => ({
            atcId: r.atc_id,
            billRefno: r.atc_bill_refno,
            balance: num(r.atc_balance_amount),
            dueDate: isoDate(r.atc_due_date),
            mobile: r.atc_mobile,
          })),
        };
      }
    });
    return out;
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Stands in for a bill not saved yet: no bill has it, so `sb_id <> NIL_UUID` leaves every bill in. */
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const couponKeysOf = (bill: SaleBill) => ({
  companyId: bill.sbCompanyId,
  branchId: bill.sbBranchId,
  accYear: bill.sbAccYear,
  billId: bill.sbId,
});

function isUuid(v: string | null | undefined): v is string {
  return !!v && UUID.test(v);
}

/**
 * User 2026-11-17 — a bill line taken from a challan or an order line keeps
 * that line's Free flag (the challan's came from its order, Ctrl+F4; nothing
 * marks a sourced line free by hand). A mismatch is refused as
 * SALES_AMOUNT_MISMATCH rule FREE_LINE_BILL (its own wording, catalogue
 * 2026-11-17.1: pick the order or challan lines again), params `{n}`, one per line.
 * A source line that does not exist is left to the caller's own refusal.
 */
export function refuseFreeMismatch(
  g: SalesGuardContext,
  lines: readonly Pick<BillSnapshot['items'][number], 'lineNo' | 'isFree' | 'srcItemId'>[],
  sourceFree: ReadonlyMap<string, boolean>,
  source: 'challan' | 'order',
): void {
  for (const l of lines) {
    const srcFree = l.srcItemId ? sourceFree.get(l.srcItemId) : undefined;
    if (srcFree === undefined || srcFree === (l.isFree === true)) {
      continue;
    }
    refuse(
      g,
      SALES_ERROR_CODES.AMOUNT_MISMATCH,
      srcFree
        ? `Line ${l.lineNo}: its ${source} line is free, so the bill line must be free too`
        : `Line ${l.lineNo}: its ${source} line is not free, so the bill line cannot be free`,
      { field: 'items', line: l.lineNo, rule: 'FREE_LINE_BILL', params: { n: l.lineNo } },
    );
  }
}

// Referenced so the lock-2 helper stays importable for the band verb.
void assertBandWritable;

/**
 * The base quantity each bill line draws on its sales-order line, signed
 * (+ take, − give back). Lines without an order source are skipped, as is a
 * line whose source names no line number (the reservations key on it).
 */
export function orderLineQtys(
  items: SaleBillItem[],
  sign: 1 | -1,
  /** Where each order line stands now (by soi_id); without it, as the bill line says. */
  stands: ReadonlyMap<string, OrderLineStanding> = new Map(),
): OrderLineQty[] {
  const out: OrderLineQty[] = [];
  for (const i of items) {
    if (i.sbiSrcDocType !== 'SALES_ORDER' || !i.sbiSrcDocId || i.sbiSrcDocLineNo === null) {
      continue;
    }
    const at = i.sbiSrcItemId ? stands.get(i.sbiSrcItemId) : undefined;
    const factor = new Prisma.Decimal(i.sbiToBaseFactor ?? 0);
    out.push({
      docId: at?.soId ?? i.sbiSrcDocId,
      lineNo: at?.lineNo ?? i.sbiSrcDocLineNo,
      ...(at?.dropped ? { droppedItemId: at.itemId } : {}),
      baseQty: new Prisma.Decimal(i.sbiBillQty ?? 0)
        .times(factor.isZero() ? 1 : factor)
        .times(sign),
    });
  }
  return out;
}

/** The order draws of a bill snapshot's lines, in base units. */
function snapshotDraws(snap: BillSnapshot): OrderDraw[] {
  return snap.items
    .filter((i) => i.srcDocType === 'SALES_ORDER')
    .map((i) => ({
      soId: i.srcDocId,
      soiId: i.srcItemId,
      baseQty: new Prisma.Decimal(i.qty).times(new Prisma.Decimal(i.toBaseFactor || 1)),
    }));
}

/** The order draws of posted bill lines, in base units. */
function billItemDraws(items: SaleBillItem[]): OrderDraw[] {
  return items
    .filter((i) => i.sbiSrcDocType === 'SALES_ORDER')
    .map((i) => {
      const factor = new Prisma.Decimal(i.sbiToBaseFactor ?? 0);
      return {
        soId: i.sbiSrcDocId,
        soiId: i.sbiSrcItemId,
        baseQty: new Prisma.Decimal(i.sbiBillQty ?? 0).times(factor.isZero() ? 1 : factor),
      };
    });
}

/** The Sales Orders a bill's stored lines name, by order id or through an order LINE id. */
async function ordersOfBillItems(
  tx: Prisma.TransactionClient,
  items: readonly SaleBillItem[],
): Promise<Set<string>> {
  const ofOrder = items.filter((i) => i.sbiSrcDocType === 'SALES_ORDER');
  const ids = new Set(ofOrder.map((i) => i.sbiSrcDocId).filter((id): id is string => !!id));
  const lineIds = ofOrder.map((i) => i.sbiSrcItemId).filter((id): id is string => !!id);
  if (lineIds.length > 0) {
    const rows = await tx.$queryRaw<{ soi_order_id: string }[]>`
      SELECT DISTINCT i.soi_order_id FROM sales.sale_order_item i
       WHERE i.soi_id = ANY(${lineIds}::uuid[])`;
    rows.forEach((r) => ids.add(r.soi_order_id));
  }
  return ids;
}

/**
 * Locks the sales orders a bill names — on its header(s) and on its lines,
 * by order id and by order-line id — before any stock write (lockSourceOrders).
 * `lineSets`: one per version of the bill (an amend's old and new lines). Each header is read
 * beside each of them, so all that guardSources locks later is already held.
 */
async function lockBillOrders(
  tx: Prisma.TransactionClient,
  headers: Array<{ sbSrcDocType?: string | null; sbSrcDocId?: string | null }>,
  lineSets: Array<
    Array<{
      sbiSrcDocType?: string | null;
      sbiSrcDocId?: string | null;
      sbiSrcItemId?: string | null;
    }>
  >,
): Promise<void> {
  const lines = lineSets.flat();
  const ids = new Set<string>();
  const lineIds = new Set<string>();
  for (const h of headers) {
    if (h.sbSrcDocType === 'SALES_ORDER' && h.sbSrcDocId) {
      ids.add(h.sbSrcDocId);
    }
  }
  for (const l of lines) {
    if (l.sbiSrcDocType !== 'SALES_ORDER') {
      continue;
    }
    if (l.sbiSrcDocId) {
      ids.add(l.sbiSrcDocId);
    }
    if (l.sbiSrcItemId) {
      lineIds.add(l.sbiSrcItemId);
    }
  }
  const dcLineIds = lines
    .filter((l) => l.sbiSrcDocType === 'DELIVERY_CHALLAN' && !!l.sbiSrcItemId)
    .map((l) => l.sbiSrcItemId as string);
  // P6 S1 (decision 36: orders → challan headers → challan lines → stock): the
  // orders its challans came from join the bill's own in ONE so_id-ordered lock.
  // So do those of a challan named without its line (Sales Bill R3).
  const viaLineIds = new Set<string>();
  for (const h of headers) {
    for (const set of lineSets) {
      const from = set.map((l) => ({
        srcDocType: l.sbiSrcDocType ?? null,
        srcDocId: l.sbiSrcDocId ?? null,
        srcItemId: l.sbiSrcItemId ?? null,
      }));
      for (const id of await readChallanLineIds(tx, h.sbSrcDocType, h.sbSrcDocId, from)) {
        viaLineIds.add(id);
      }
    }
  }
  const viaChallans = await dcSourceOrdersOfLines(tx, [...viaLineIds]);
  await lockSourceOrders(
    tx,
    [...ids, ...viaChallans.orderIds],
    [...lineIds, ...viaChallans.orderLineIds],
  );
  // Then the challans: headers, then lines.
  await lockChallanLines(tx, dcLineIds);
  // And the quotation: a bill created from it locks it before its stock too.
  await lockQuotations(
    tx,
    headers.map((h) => (h.sbSrcDocType === 'QUOTATION' ? h.sbSrcDocId : null)),
  );
}

interface GoodsSource {
  srcDocType: string | null;
  srcDocId: string | null;
}
interface GoodsLine extends GoodsSource {
  itemId: string;
  srcItemId: string | null;
}

const sourceOf = (h: {
  sbSrcDocType?: string | null;
  sbSrcDocId?: string | null;
}): GoodsSource => ({
  srcDocType: h.sbSrcDocType ?? null,
  srcDocId: h.sbSrcDocId ?? null,
});

const goodsOf = (l: {
  sbiItemId: string;
  sbiSrcDocType?: string | null;
  sbiSrcDocId?: string | null;
  sbiSrcItemId?: string | null;
}): GoodsLine => ({
  itemId: l.sbiItemId,
  srcDocType: l.sbiSrcDocType ?? null,
  srcDocId: l.sbiSrcDocId ?? null,
  srcItemId: l.sbiSrcItemId ?? null,
});

/** SalesStockService.lockGoods for a bill: its lines, and the orders whose reservations it moves. */
async function lockBillGoods(
  stock: SalesStockService,
  tx: Prisma.TransactionClient,
  bill: Pick<SaleBill, 'sbId' | 'sbAccYear' | 'sbCompanyId' | 'sbBranchId'> & {
    sbDeviceId: string | null;
  },
  headers: GoodsSource[],
  lines: GoodsLine[],
  verb: 'post' | 'cancel',
): Promise<void> {
  const ofOrders = <T extends GoodsSource>(rows: T[]) =>
    rows.filter((r) => r.srcDocType === 'SALES_ORDER');
  await stock.lockGoods(
    tx,
    {
      docType: 'SALE_BILL',
      docId: bill.sbId,
      accYear: bill.sbAccYear,
      companyId: bill.sbCompanyId,
      branchId: bill.sbBranchId,
      deviceId: bill.sbDeviceId,
      direction: 'OUT',
      txnType: 'SALE',
    },
    {
      itemIds: lines.map((l) => l.itemId),
      orderIds: ofOrders<GoodsSource>([...headers, ...lines]).map((r) => r.srcDocId ?? ''),
      orderLineIds: ofOrders(lines).map((l) => l.srcItemId ?? ''),
    },
    verb,
  );
}

/**
 * The challans a bill names (challan plan decision 36; P6 S1): their headers in
 * sdc_id order, then the named lines in sdi_id order, FOR UPDATE — after the
 * orders (the challans' too), before any stock. Then their orders again, read
 * off the locked rows: a challan amended in between may name another order.
 */
async function lockChallanLines(tx: Prisma.TransactionClient, sdiIds: string[]): Promise<void> {
  const ids = [...new Set(sdiIds)].filter((id) => isUuid(id)).sort();
  if (ids.length === 0) {
    return;
  }
  await lockChallansOfLines(tx, ids);
  const again = await dcSourceOrdersOfLines(tx, ids);
  await lockSourceOrders(tx, again.orderIds, again.orderLineIds);
}
