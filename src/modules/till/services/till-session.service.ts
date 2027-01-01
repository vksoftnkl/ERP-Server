/**
 * till-session.service.ts — the cashier's till session from open to close, the decisions and
 * exceptions after it, and the hooks the money paths call (TILL_DESIGN.md REV 1 §5 / §7.4, REV 2,
 * notes 98 / 105 / 112 / 113 / 114 / 117 / 122 / 124).
 *
 * What it owns (D11, "Single writers" in the README): the ONLY writer of accounts.till_session,
 * till_count and till_count_line — a session's OPEN / CLOSE / RECOUNT counts (writeCount), a
 * movement's count (writeMovementCount, for TillMovementService) and a safe's or a remittance's
 * (writeSafeCount, for TillSafeService). It creates the OPEN / CLOSE rows of till_variance and
 * gives every stage its treatment; TillPostingService posts them (TVar) and the movements (TFlt /
 * TDrp / TRcv), TillEventService journals, TillApprovalService judges the approver.
 *
 * Who calls it: TillController (every sessions/* route but approve-cash, which is
 * TillMovementService's); TillDayCloseService (lockForForce + forceCloseIn for the day-close
 * exception, exceptionReason); TillMovementService / TillSafeService (priceLines,
 * writeMovementCount / writeSafeCount, varianceReason, staffLedgerOf, hasAnyPending); the money
 * paths — /bills/post, /bills/retender, /bills/cancel, /sale-returns/post, /receipts/post,
 * /payments/post, the expense voucher and the voucher register — through resolveForMoney /
 * routeMoneyDoc / routeCashToLedger / stampVoucher / stampTenderRows / assertNoTillCashLeg /
 * assertMoneyDocCancellable / assertCancellable / logMoneyDoc, and /bills/void through lockLive.
 *
 * Flows. Each route is a lock plus a body (endBillingIn / countIn / closeIn), so a force close
 * runs all three in one transaction (notes 117):
 *  · open-check → open: requireDevice → knownDevice → settings; in one transaction claimCounter
 *    (linked, or the free counter picked — the counter row locked) → assertCounterFree /
 *    assertDeviceFree / assertOperatorFree → TillDayService.ensureOpenDay → the float (ISSUED
 *    out of the counter's safe, CARRIED through carriedFrom, NONE) → priceLines (cash only) →
 *    floatMismatchReason + the FLOAT_MISMATCH gate (assessGate) → nextDaySeq → the till_session
 *    row → SESSION_OPEN → writeCount OPEN → postMovement FLOAT_ISSUE (TFlt) → counted ≠ issued:
 *    an OPEN-stage till_variance posted at once as EXPENSE (postVariance), VARIANCE_DECIDED,
 *    settleGate.
 *  · suspend / resume: lockOwn (the cashier, on the session's device) → the status → the event.
 *  · end-billing → count → close: assertDeviceSynced (REV 2 §2.6, logged outside the refused
 *    transaction) → lockOwn → endBillingIn (held bills per till.close_with_holds; COUNTING);
 *    lockForCount → countIn (TillLedgerService.expected → priceLines → assertCountable /
 *    assertTerminalNamed → countedByTender → compare → writeCount → varianceRow per tender →
 *    ACCEPTED / RECOUNT_REQUIRED / SENT_FOR_APPROVAL, PENDING_APPROVAL on the last attempt);
 *    lockForCount → closeIn (428 while PENDING_APPROVAL; TILL_NOT_COUNTED with no final count or
 *    an undecided drawer gap → postVariance for each CLOSE-stage TVar → postMovement
 *    CLOSE_HANDOVER (TDrp; to Till cash awaiting receipt under till.handover_receipt REQUIRED) →
 *    countTotals → the counter's Z → CLOSED, SESSION_CLOSE).
 *  · decide-variance (notes 105 A): with tcmId → decideReceive (a received bag's RECEIVE gap:
 *    APPROVE only, the TVar at once against the awaiting ledger); on a CLOSED session →
 *    decideAfterClose (notes 124 §1: APPROVE only, the TVar at once); else assertPendingApproval
 *    → varianceAsk → judgeCloseDecision (the rule, assertApprover with the cashier as requester,
 *    the reason, RECOVER's staff ledger) → TillApprovalService.record → APPROVE: every PENDING
 *    variance treated, COUNTING for /close; RECOUNT: COUNTING, uncounted, one more attempt (notes
 *    112) → VARIANCE_DECIDED.
 *  · force-close (notes 117 §4): peekSession → exceptionReason FORCE_CLOSE → exceptionApprover →
 *    lock → record → forceCloseIn (endBillingIn at CASH_OFFICE → countIn forced → ACCEPTED:
 *    closeIn, and for the day close receiveOwnHandOver; else SENT_FOR_APPROVAL) →
 *    SESSION_FORCE_CLOSE.
 *  · reopen (notes 117 §5): assertReopenable → exceptionReason REOPEN → exceptionApprover → lock
 *    → record → voidMovement on the hand-over, reverseVariance on every posted CLOSE TVar → back
 *    to COUNTING, uncounted, the Z kept → SESSION_REOPEN.
 *  · x-report (notes 117 §6): lock (a live session) → the next xNo from the X_REPORT events →
 *    X_REPORT → getWithExpected.
 *  · the money paths (§7.4): resolveForMoney (the held, linked or named session → assertLive /
 *    assertOwnedHere for a late arrival, the day cut-off, the cash block limit, cash out over
 *    expected) → stampTenderRows / stampVoucher; routeMoneyDoc (a receipt / payment / expense's
 *    cash: the session, the branch safe, or TILL_SESSION_REQUIRED) → routeCashToLedger;
 *    assertNoTillCashLeg (journals and contras); assertMoneyDocCancellable / assertCancellable;
 *    logMoneyDoc.
 *  · reads: current / openCheck / get / getWithExpected → expectedVisible (the blind close) →
 *    toPayload (the expectation, or the CLOSE rows frozen at close; movements; variances;
 *    cashState; receiptOf / receiptStateOf).
 */
import { Injectable } from '@nestjs/common';
import { Prisma, type TillCounter, type TillReason, type TillSession } from '@prisma/client';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { TillContextService, type TillCaller } from '../till-context.service';
import {
  accYearOf,
  businessDateAt,
  businessDateNow,
  dateParam,
  isoDateOf,
  sessionNumber,
} from '../till-dates';
import { throwTill, throwTillBadRequest, throwTillNotFound, tillErrorCodeOf } from '../till-errors';
import { resolveRoleLedgers } from '../../accountsModule/ledgerRole/ledger-map.helper';
import type { TillSettings } from '../till.settings';
import { TillApprovalService, type GateAsk, type GateVerdict } from './till-approval.service';
import { TillDayService } from './till-day.service';
import { TillEventService } from './till-event.service';
import { TillLedgerService, type TenderExpectation } from './till-ledger.service';
import { TillPostingService, type PostingSession } from './till-posting.service';
import {
  APPROVABLE_TREATMENTS,
  CASH_TENDER_TYPE_ID,
  HOLDING_SESSION_STATUSES,
  LIVE_SESSION_STATUSES,
  TenderCloseMode,
  TILL_MENU,
  TillCashReceiptState,
  TillCountKind,
  TillCountOutcome,
  TillCounterClaim,
  TillDayStatus,
  TillDrawerMode,
  TillErrorCode,
  TillEventCode,
  TillFloatMode,
  TillHandoverReceipt,
  TillMovementKind,
  TillReceiptStatus,
  TillSessionStatus,
  TillSessionVarianceStatus,
  TillVarianceDecision,
  TillVarianceStage,
  TillVarianceTreatment,
  CASH_IN_TRANSIT_ROLE,
  TILL_CASH_AWAITING_ROLE,
  VARIANCE_STATUS_OF_TREATMENT,
} from '../types/till-enum';
import type {
  TillCarriedFromPayload,
  TillCountLineInput,
  TillCountResultPayload,
  TillForceClosePayload,
  TillOpenCheckCounterPayload,
  TillOpenCheckPayload,
  TillOpenCheckSessionPayload,
  TillMovementPayload,
  TillSessionPayload,
  TillSessionReopenPayload,
  TillSessionTenderPayload,
  TillVarianceDecisionPayload,
  TillVariancePayload,
  TillXReportPayload,
} from '../types/till-api.types';

type Tx = Prisma.TransactionClient;
type Client = Tx | PrismaService;
const ZERO = new Prisma.Decimal(0);
/** Billing: the drawer still takes money (the till strip shows its gauge). */
const MOVABLE: readonly TillSessionStatus[] = [TillSessionStatus.OPEN, TillSessionStatus.SUSPENDED];
/** A Decimal from a column or an input; null / undefined read as 0. */
const dec = (v: Prisma.Decimal | number | string | null | undefined): Prisma.Decimal =>
  v === null || v === undefined ? ZERO : new Prisma.Decimal(v);
/** A payload number: 2 places; null / undefined read as 0. */
const num = (v: Prisma.Decimal | null | undefined): number => (v ? Number(v.toFixed(2)) : 0);

/** What every sessions/* route names: company, branch and year scope the row, tssId picks it. */
export interface SessionKey {
  companyId: string;
  branchId: string;
  accYear: string;
  tssId: string;
}

/** What a money-moving post learns from the till (§7.4): the session to stamp. */
export interface LiveSessionRef {
  tssId: string;
  tssAccYear: string;
  tssCounterId: string;
  tssDeviceId: string;
  tssOperatorId: string;
  businessDate: string;
}

/** /till/sessions/decide-variance (notes 105 A1). */
export interface DecideVarianceInput {
  decision: TillVarianceDecision;
  treatment: TillVarianceTreatment | null;
  reasonId: string | null;
  note: string;
  approverPin: string | null;
  /** Notes 113: a received bag's RECEIVE-stage difference instead of the close's. */
  tcmId?: string | null;
}

/** The session's document counts and net sales (§5): counted live, frozen on the row at close. */
type SessionTotals = Pick<
  TillSession,
  | 'tssBillCount'
  | 'tssReturnCount'
  | 'tssReceiptCount'
  | 'tssPaymentCount'
  | 'tssExpenseCount'
  | 'tssNoSaleCount'
  | 'tssNetSales'
>;

/**
 * countedByTender's row: what the count's lines add up to for one tender — the one drawer for
 * cash, one terminal (type + tender) for slips, with its slip count.
 */
interface CountedTender {
  key: string;
  tenderTypeId: number;
  tenderId: string | null;
  amount: Prisma.Decimal;
  slips: number;
}

/**
 * The cashier's session (§5.2): one cashier × one counter × one stretch of
 * time, the accountability unit for one drawer (D1). Phase 1:
 *
 *   open → OPEN ⇄ SUSPENDED → (end billing) COUNTING → count 1..N (blind)
 *        → within tolerance: close → CLOSED (hand-over TDrp, TVar, Z no)
 *        → still out after the last recount: PENDING_APPROVAL, and the close
 *          answers 428 TILL_APPROVAL_REQUIRED until an approver decides it
 *          (decideVariance, notes 105 A): APPROVE → COUNTING with a treatment,
 *          then close; RECOUNT → COUNTING, uncounted, with one more attempt
 *          (notes 112: the close waits for that count).
 *
 * ONE writer per row (D11): this service is the only writer of till_session,
 * till_count and till_count_line; TillPostingService of till_cash_movement and
 * the TVar status of till_variance.
 */

/** Notes 117 §4: a session whose cashier has gone — still taking money, or being counted. */
const FORCE_CLOSABLE: readonly TillSessionStatus[] = [
  TillSessionStatus.OPEN,
  TillSessionStatus.SUSPENDED,
  TillSessionStatus.COUNTING,
];
@Injectable()
export class TillSessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly approval: TillApprovalService,
    private readonly context: TillContextService,
    private readonly days: TillDayService,
    private readonly ledger: TillLedgerService,
    private readonly posting: TillPostingService,
    private readonly events: TillEventService,
  ) {}

  // ═════════════════════════════════════════════════════════════════════════
  //  Open
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * S1 — open a session on this device (plan-till-counter-claim, §5.2, notes 98 / 124). Before
   * the transaction: a registered, usable device (requireDevice / knownDevice) and the till.*
   * settings. In it: claimCounter (the linked counter, or the free one named — locked), one
   * drawer per counter / device / cashier (assertCounterFree / assertDeviceFree /
   * assertOperatorFree), the business day (TillDayService.ensureOpenDay: opened here under
   * till.day_auto_open, else TILL_DAY_NOT_OPEN), the float — ISSUED (the amount named or the
   * counter's default, out of the counter's safe: TILL_SAFE_MISSING without one), CARRIED (the
   * last close's float left, carriedFrom), NONE for a counter with no drawer — then the
   * opening count, cash only, priced by priceLines. Counted ≠ issued needs a FLOAT_MISMATCH
   * reason (floatMismatchReason) and meets the FLOAT_MISMATCH gate (assessGate: 428 under
   * till.approval_gate REFUSE). Then the row (sessionNumber, nextDaySeq; a race on the counter
   * is TILL_COUNTER_BUSY through rethrowCounterTaken), SESSION_OPEN carrying the claim, the
   * OPEN count (writeCount), the TFlt (postMovement FLOAT_ISSUE) and, on a mismatch, an
   * OPEN-stage till_variance posted at once as EXPENSE (postVariance, VARIANCE_DECIDED with
   * byDefault) with the gate settled on it (settleGate: an approved request named on the
   * variance, or a WARN request filed on the session). Answers the session as its cashier
   * sees it.
   */
  async open(input: {
    companyId: string;
    branchId: string;
    tenantId?: string | null;
    counterId?: string | null;
    floatMode?: TillFloatMode | null;
    floatIssued?: number | null;
    prevSessionId?: string | null;
    lines: TillCountLineInput[];
    /** Counted ≠ issued: the FLOAT_MISMATCH reason (notes 98 §2). */
    reasonId?: string | null;
    notes?: string | null;
    /** Notes 124 §5: an approved FLOAT_MISMATCH request for this counter. */
    approvalId?: string | null;
  }): Promise<TillSessionPayload> {
    const caller = await this.context.caller();
    const deviceId = this.requireDevice(caller);
    await this.knownDevice(this.prisma, deviceId);
    const settings = await this.context.settings({
      companyId: input.companyId,
      branchId: input.branchId,
      deviceId,
      userId: caller.userId,
    });

    const opened = await this.prisma.$transaction(async (tx) => {
      const { counter, claim } = await this.claimCounter(tx, {
        companyId: input.companyId,
        branchId: input.branchId,
        counterId: input.counterId ?? null,
        deviceId,
      });
      await this.assertCounterFree(tx, counter.tcnId);
      await this.assertDeviceFree(tx, deviceId);
      await this.assertOperatorFree(tx, input.companyId, caller.userId);

      const day = await this.days.ensureOpenDay(
        tx,
        { companyId: input.companyId, branchId: input.branchId, tenantId: input.tenantId ?? null },
        settings,
        caller,
        'SESSION',
      );

      // ── the float ────────────────────────────────────────────────────
      const floatMode =
        (counter.tcnDrawerMode as TillDrawerMode) === TillDrawerMode.NONE
          ? TillFloatMode.NONE
          : (input.floatMode ?? settings.floatMode);
      let floatIssued = ZERO;
      let prevSessionId: string | null = null;
      if (floatMode === TillFloatMode.ISSUED) {
        floatIssued = dec(input.floatIssued ?? counter.tcnDefaultFloat);
        if (floatIssued.isNegative()) {
          throwTill(
            TillErrorCode.FLOAT_INVALID,
            'The float issued cannot be negative',
            'floatIssued',
          );
        }
      } else if (floatMode === TillFloatMode.CARRIED) {
        const prev = await this.carriedFrom(tx, counter.tcnId, input.prevSessionId ?? null);
        prevSessionId = prev.tssId;
        floatIssued = prev.tssFloatLeft;
      } else if (input.floatIssued && input.floatIssued !== 0) {
        throwTill(TillErrorCode.FLOAT_INVALID, 'A NONE float issues nothing', 'floatIssued');
      }

      const safe = floatIssued.isZero()
        ? null
        : await this.ledger.safeFor(tx, {
            companyId: input.companyId,
            branchId: input.branchId,
            counterSafeId: counter.tcnSafeId,
          });
      if (floatMode === TillFloatMode.ISSUED && !floatIssued.isZero() && !safe) {
        throwTill(
          TillErrorCode.SAFE_MISSING,
          'An ISSUED float comes out of a safe, and this branch has none (Till Masters, menu 275)',
          'floatIssued',
        );
      }

      // ── the opening count (cash only) ────────────────────────────────
      if (floatMode === TillFloatMode.NONE && input.lines.length > 0) {
        throwTill(
          TillErrorCode.COUNT_INVALID,
          'A session with no float has nothing to count at open',
          'lines',
        );
      }
      input.lines.forEach((line, i) => {
        if (line.tenderTypeId !== CASH_TENDER_TYPE_ID) {
          throwTill(
            TillErrorCode.COUNT_INVALID,
            'The opening count is cash only',
            `lines.${i}.tenderTypeId`,
          );
        }
      });
      const priced = await this.priceLines(tx, input.companyId, input.lines);
      const floatCounted = priced.reduce((s, l) => s.plus(l.amount), ZERO);
      const floatVariance = floatCounted.minus(floatIssued);
      const floatReason = floatVariance.isZero()
        ? null
        : await this.floatMismatchReason(tx, {
            companyId: input.companyId,
            reasonId: input.reasonId ?? null,
            notes: input.notes ?? null,
          });
      // Notes 124 §5 — the FLOAT_MISMATCH gate. There is no session yet, so an
      // approval asked for before the open names the counter; under
      // till.approval_gate REFUSE the open waits for one (428).
      const floatAsk: GateAsk = {
        companyId: input.companyId,
        branchId: input.branchId,
        tenantId: input.tenantId ?? null,
        accYear: day.tbdAccYear,
        event: 'FLOAT_MISMATCH',
        onDate: day.businessDate,
        amount: floatVariance.abs(),
        requesterId: caller.userId,
        deviceId,
        sessionId: null,
        counterId: counter.tcnId,
        srcDocType: 'TILL_COUNTER',
        srcDocId: counter.tcnId,
        srcRefno: counter.tcnCode,
        approvalId: input.approvalId ?? null,
        field: 'approvalId',
      };
      const floatGate: GateVerdict = floatReason
        ? await this.approval.assessGate(tx, floatAsk)
        : { state: 'NONE' };
      if (floatGate.state === 'REFUSE') {
        this.approval.throwApprovalRequired(floatGate.need, floatAsk);
      }

      // ── the row ──────────────────────────────────────────────────────
      const daySeq = await this.nextDaySeq(tx, counter.tcnId, day.businessDate);
      const session = await tx.tillSession
        .create({
          data: {
            tssCompanyId: input.companyId,
            tssBranchId: input.branchId,
            tssTenantId: input.tenantId ?? null,
            tssAccYear: day.tbdAccYear,
            tssDayId: day.tbdId,
            tssBusinessDate: dateParam(day.businessDate),
            tssCounterId: counter.tcnId,
            tssDeviceId: deviceId,
            tssOperatorId: caller.userId,
            tssSessionNo: sessionNumber(counter.tcnCode, day.businessDate, daySeq),
            tssDaySeq: daySeq,
            tssStatus: TillSessionStatus.OPEN,
            tssFloatMode: floatMode,
            tssPrevSessionId: prevSessionId,
            tssFloatIssued: floatIssued,
            tssFloatCounted: floatCounted,
            tssNotes: input.notes ?? null,
            tssCreatedBy: caller.actorName,
          },
        })
        .catch((error: unknown) => this.rethrowCounterTaken(error, counter.tcnCode));
      const postingSession = this.postingSession(session, day.businessDate);
      await this.events.log(tx, {
        companyId: input.companyId,
        branchId: input.branchId,
        accYear: session.tssAccYear,
        code: TillEventCode.SESSION_OPEN,
        sessionId: session.tssId,
        dayId: day.tbdId,
        counterId: counter.tcnId,
        deviceId,
        userId: caller.userId,
        srcRefno: session.tssSessionNo,
        amount: floatCounted,
        payload: {
          claim,
          floatMode,
          floatIssued: floatIssued.toFixed(2),
          floatCounted: floatCounted.toFixed(2),
          prevSessionId,
        },
      });

      if (floatMode !== TillFloatMode.NONE) {
        const count = await this.writeCount(tx, session, {
          kind: TillCountKind.OPEN,
          attemptNo: 1,
          isFinal: true,
          isBlind: false,
          lines: priced,
          expected: floatIssued,
          caller,
          deviceId,
        });
        await tx.tillSession.update({
          where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
          data: { tssOpenCountId: count.tctId },
        });
        if (floatMode === TillFloatMode.ISSUED && !floatIssued.isZero() && safe) {
          const tillCash = await this.ledger.tillCashTender(tx, input.companyId, input.branchId);
          await this.posting.postMovement(tx, {
            session: postingSession,
            kind: TillMovementKind.FLOAT_ISSUE,
            amount: floatIssued,
            safe,
            tillCash,
            caller,
            countId: count.tctId,
          });
        }
        // Counted ≠ issued: the OPEN-stage variance (47 §6). Until the
        // FLOAT_MISMATCH approval (phase 3) it is posted here with the default
        // treatment — TVar Dr / Cr Cash Short & Excess against till cash — so
        // the till ledger holds what was counted and a close nets to the float
        // left (notes 98 §1, option b). The approver re-treats it later.
        if (floatReason) {
          const tillCash = await this.ledger.tillCashTender(tx, input.companyId, input.branchId);
          const variance = await tx.tillVariance.create({
            data: {
              tvrCompanyId: input.companyId,
              tvrBranchId: input.branchId,
              tvrTenantId: input.tenantId ?? null,
              tvrAccYear: session.tssAccYear,
              tvrSessionId: session.tssId,
              tvrStage: 'OPEN',
              tvrTenderTypeId: CASH_TENDER_TYPE_ID,
              tvrTenderId: tillCash.tenderId,
              tvrOpenAmount: floatIssued,
              tvrExpected: floatIssued,
              tvrCounted: floatCounted,
              tvrTolerance: ZERO,
              tvrTreatment: TillVarianceTreatment.EXPENSE,
              tvrReasonId: floatReason.trsId,
              tvrDecidedBy: caller.userId,
              tvrDecidedOn: new Date(),
              tvrNotes: input.notes ?? null,
              tvrStatus: 'OPEN',
              tvrCreatedBy: caller.actorName,
            },
          });
          const voucherId = await this.posting.postVariance(tx, {
            session: postingSession,
            tvrId: variance.tvrId,
            tenderLedgerId: tillCash.ledgerId,
            tenderLabel: 'Cash at open',
            variance: floatVariance,
            treatment: TillVarianceTreatment.EXPENSE,
            caller,
          });
          await this.logSessionEvent(tx, session, caller, TillEventCode.VARIANCE_DECIDED, {
            tvrId: variance.tvrId,
            stage: 'OPEN',
            treatment: TillVarianceTreatment.EXPENSE,
            byDefault: true,
            variance: floatVariance.toFixed(2),
            reasonId: floatReason.trsId,
            voucherId,
          });
          // The approval: an approved request is taken and named on the
          // variance; under WARN one is filed on the session, for the inbox,
          // and lands on the variance when decided.
          const tapId = await this.approval.settleGate(
            tx,
            floatGate.state === 'APPROVED'
              ? { ...floatAsk, sessionId: session.tssId }
              : {
                  ...floatAsk,
                  sessionId: session.tssId,
                  srcDocType: 'TILL_SESSION',
                  srcDocId: session.tssId,
                  srcRefno: session.tssSessionNo,
                  payload: { tvrId: variance.tvrId },
                },
            floatGate,
          );
          if (tapId && floatGate.state === 'APPROVED') {
            await tx.tillVariance.update({
              where: {
                tvrId_tvrAccYear: { tvrId: variance.tvrId, tvrAccYear: variance.tvrAccYear },
              },
              data: { tvrApprovalId: tapId },
            });
          }
        }
      }

      return session;
    });

    return this.get(
      {
        companyId: input.companyId,
        branchId: input.branchId,
        accYear: opened.tssAccYear,
        tssId: opened.tssId,
      },
      { asOperator: true },
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  Reads
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * The live session for this device, else for this user, in this branch —
   * what the client resumes at login (§8 S1). Null when there is none.
   */
  async current(scope: {
    companyId: string;
    branchId: string;
  }): Promise<TillSessionPayload | null> {
    const caller = await this.context.caller();
    const live = await this.prisma.tillSession.findFirst({
      where: {
        tssCompanyId: scope.companyId,
        tssBranchId: scope.branchId,
        tssIsDeleted: false,
        tssStatus: { in: [...LIVE_SESSION_STATUSES, TillSessionStatus.PENDING_APPROVAL] },
        OR: [
          ...(caller.deviceId ? [{ tssDeviceId: caller.deviceId }] : []),
          { tssOperatorId: caller.userId },
        ],
      },
      orderBy: { tssOpenedOn: 'desc' },
      select: { tssId: true, tssAccYear: true, tssOperatorId: true },
    });
    if (!live) {
      return null;
    }
    return this.get(
      { ...scope, accYear: live.tssAccYear, tssId: live.tssId },
      { asOperator: live.tssOperatorId === caller.userId },
    );
  }

  /**
   * Everything S1 needs before an open, in one read (plan-till-counter-claim §4):
   * whether this device needs a session at all, the business day, the counter it
   * is linked to or the free ones it may pick, and any session already holding
   * this device or this user. Advice only: `open` checks it all again.
   */
  async openCheck(scope: {
    companyId: string;
    branchId: string;
    deviceId?: string | null;
    userId?: string | null;
    counterId?: string | null;
  }): Promise<TillOpenCheckPayload> {
    const caller = await this.context.caller();
    const deviceId = this.requireDevice(caller);
    if (scope.deviceId && scope.deviceId !== deviceId) {
      throwTillBadRequest(
        TillErrorCode.NOT_THIS_LOGIN,
        'deviceId is not the device this login came from',
        'deviceId',
      );
    }
    if (scope.userId && scope.userId !== caller.userId) {
      throwTillBadRequest(
        TillErrorCode.NOT_THIS_LOGIN,
        'userId is not the user of this login',
        'userId',
      );
    }
    await this.knownDevice(this.prisma, deviceId);
    const settings = await this.context.settings({
      companyId: scope.companyId,
      branchId: scope.branchId,
      deviceId,
      userId: caller.userId,
    });

    const businessDate = await businessDateNow(this.prisma, settings.dayCutoff);
    const accYear = accYearOf(businessDate);
    const day = await this.prisma.tillBusinessDay.findFirst({
      where: {
        tbdCompanyId: scope.companyId,
        tbdBranchId: scope.branchId,
        tbdAccYear: accYear,
        tbdBusinessDate: dateParam(businessDate),
        tbdIsDeleted: false,
      },
      select: { tbdId: true, tbdStatus: true },
    });
    const [deviceSession] = await this.holdingSessions(this.prisma, { tssDeviceId: deviceId });
    const [userSessionElsewhere] = await this.holdingSessions(this.prisma, {
      tssCompanyId: scope.companyId,
      tssOperatorId: caller.userId,
      tssDeviceId: { not: deviceId },
    });
    const linked = await this.linkedCounter(this.prisma, { ...scope, deviceId });

    const payload: TillOpenCheckPayload = {
      // A counter that needs no session is as good as a back-office PC: no S1.
      requireSession: settings.requireSession && (!linked || linked.tcnRequiresSession),
      businessDay: {
        dayId: day?.tbdId ?? null,
        accYear,
        date: businessDate,
        status: (day?.tbdStatus as TillDayStatus | undefined) ?? null,
        autoOpen: settings.dayAutoOpen,
      },
      linkedCounter: null,
      freeCounters: [],
      busyCounters: [],
      deviceSession: deviceSession ?? null,
      userSessionElsewhere: userSessionElsewhere ?? null,
      carriedFrom: null,
    };
    if (!payload.requireSession) {
      return payload;
    }
    if (linked) {
      const [live] = await this.holdingSessions(this.prisma, { tssCounterId: linked.tcnId });
      const row = await this.counterRow(this.prisma, linked);
      payload.linkedCounter = {
        ...row,
        liveSessionId: live?.sessionId ?? null,
        inactive: !linked.tcnIsActive,
      };
      payload.carriedFrom = row.carriedFrom;
      return payload;
    }
    const board = await this.counterBoard(this.prisma, scope);
    payload.freeCounters = await Promise.all(
      board.free.map((c) => this.counterRow(this.prisma, c)),
    );
    payload.busyCounters = board.busy.map(({ counter, session }) => ({
      counterId: counter.tcnId,
      code: counter.tcnCode,
      name: counter.tcnName,
      session,
    }));
    payload.carriedFrom =
      payload.freeCounters.find((c) => c.counterId === scope.counterId)?.carriedFrom ?? null;
    return payload;
  }

  /**
   * One session. The figures a blind close hides (§5.4) come back NULL unless
   * the count is OPEN, the session is CLOSED, or the caller holds OVERRIDE on
   * Till Sessions (273).
   */
  async get(key: SessionKey, opts: { asOperator?: boolean } = {}): Promise<TillSessionPayload> {
    const session = await this.prisma.tillSession.findFirst({
      where: {
        tssId: key.tssId,
        tssAccYear: key.accYear,
        tssCompanyId: key.companyId,
        tssBranchId: key.branchId,
        tssIsDeleted: false,
      },
      include: { counter: { select: { tcnCode: true, tcnName: true, tcnSafeId: true } } },
    });
    if (!session) {
      throwTillNotFound(TillErrorCode.SESSION_NOT_FOUND, 'Till session', 'tssId', key.tssId);
    }
    const settings = await this.context.settings({
      companyId: key.companyId,
      branchId: key.branchId,
      deviceId: session.tssDeviceId,
      userId: session.tssOperatorId,
    });
    const visible = await this.expectedVisible(session, settings, opts.asOperator === true);
    return this.toPayload(session, visible);
  }

  /** The expected figures, always shown: Till Sessions (273) OVERRIDE is checked by the controller. */
  async getWithExpected(key: SessionKey): Promise<TillSessionPayload> {
    const session = await this.prisma.tillSession.findFirst({
      where: {
        tssId: key.tssId,
        tssAccYear: key.accYear,
        tssCompanyId: key.companyId,
        tssBranchId: key.branchId,
        tssIsDeleted: false,
      },
      include: { counter: { select: { tcnCode: true, tcnName: true, tcnSafeId: true } } },
    });
    if (!session) {
      throwTillNotFound(TillErrorCode.SESSION_NOT_FOUND, 'Till session', 'tssId', key.tssId);
    }
    return this.toPayload(session, true);
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  During
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * A break / idle lock: OPEN → SUSPENDED, by the cashier on the session's own device (lockOwn);
   * tss_suspend_count + 1, SESSION_SUSPEND with the reason named.
   */
  async suspend(key: SessionKey, reasonId?: string | null): Promise<TillSessionPayload> {
    const caller = await this.context.caller();
    await this.prisma.$transaction(async (tx) => {
      const session = await this.lockOwn(tx, key, caller, [TillSessionStatus.OPEN]);
      await tx.tillSession.update({
        where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
        data: {
          tssStatus: TillSessionStatus.SUSPENDED,
          tssSuspendedOn: new Date(),
          tssSuspendCount: { increment: 1 },
          tssModifiedOn: new Date(),
          tssModifiedBy: caller.actorName,
        },
      });
      await this.logSessionEvent(tx, session, caller, TillEventCode.SESSION_SUSPEND, { reasonId });
    });
    return this.get(key, { asOperator: true });
  }

  /**
   * Back from a break: SUSPENDED → OPEN, by the cashier on the session's own device (lockOwn);
   * SESSION_RESUME with how many minutes it was suspended.
   */
  async resume(key: SessionKey): Promise<TillSessionPayload> {
    const caller = await this.context.caller();
    await this.prisma.$transaction(async (tx) => {
      const session = await this.lockOwn(tx, key, caller, [TillSessionStatus.SUSPENDED]);
      const suspendedFor = session.tssSuspendedOn
        ? Math.round((Date.now() - session.tssSuspendedOn.getTime()) / 60000)
        : null;
      await tx.tillSession.update({
        where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
        data: {
          tssStatus: TillSessionStatus.OPEN,
          tssSuspendedOn: null,
          tssModifiedOn: new Date(),
          tssModifiedBy: caller.actorName,
        },
      });
      await this.logSessionEvent(tx, session, caller, TillEventCode.SESSION_RESUME, {
        suspendedMinutes: suspendedFor,
      });
    });
    return this.get(key, { asOperator: true });
  }

  /**
   * Stop taking money (S4 step 1). Held bills on the session either go to the
   * branch pool — session and counter cleared, any counter resumes them — or,
   * under till.close_with_holds = BLOCK, refuse the end with how many there are.
   */
  async endBilling(
    key: SessionKey,
    sync: { outboxCount?: number | null; lastClientSeq?: number | null } = {},
  ): Promise<TillSessionPayload> {
    const caller = await this.context.caller();
    await this.assertDeviceSynced(key, sync, caller);
    await this.prisma.$transaction(async (tx) => {
      const session = await this.lockOwn(tx, key, caller, [
        TillSessionStatus.OPEN,
        TillSessionStatus.SUSPENDED,
      ]);
      await this.endBillingIn(tx, session, caller);
    });
    return this.get(key, { asOperator: true });
  }

  /** endBilling's work on a session already locked (OPEN / SUSPENDED) — force close's too. */
  private async endBillingIn(
    tx: Tx,
    session: TillSession,
    caller: TillCaller,
    opts: { countPlace?: 'COUNTER' | 'CASH_OFFICE' } = {},
  ): Promise<void> {
    const settings = await this.context.settings({
      companyId: session.tssCompanyId,
      branchId: session.tssBranchId,
      deviceId: session.tssDeviceId,
      userId: session.tssOperatorId,
    });

    const holds = await tx.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n
        FROM public.txn_hold
       WHERE txh_session_id = ${session.tssId}::uuid
         AND txh_is_deleted = false
         AND txh_kind = 'HOLD'
         AND txh_status IN ('HELD','LOCKED')`;
    const held = holds[0]?.n ?? 0;
    if (held > 0 && settings.closeWithHolds === 'BLOCK') {
      throwTill(
        TillErrorCode.HOLDS_OPEN,
        `${held} held bill(s) are on this session; resume or cancel them first (till.close_with_holds = BLOCK)`,
        'tssId',
        { holds: held },
      );
    }
    let released = 0;
    if (held > 0) {
      released = await tx.$executeRaw`
        UPDATE public.txn_hold
           SET txh_session_id  = NULL,
               txh_counter_id  = NULL,
               txh_modified_on = now(),
               txh_modified_by = ${caller.actorName}
         WHERE txh_session_id = ${session.tssId}::uuid
           AND txh_is_deleted = false
           AND txh_kind = 'HOLD'
           AND txh_status IN ('HELD','LOCKED')`;
    }

    await tx.tillSession.update({
      where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
      data: {
        tssStatus: TillSessionStatus.COUNTING,
        tssSuspendedOn: null,
        tssBillingEndedOn: new Date(),
        tssCountMode: settings.blindClose ? 'BLIND' : 'OPEN',
        tssCountPlace: opts.countPlace ?? settings.countPlace,
        tssModifiedOn: new Date(),
        tssModifiedBy: caller.actorName,
      },
    });
    await this.logSessionEvent(tx, session, caller, TillEventCode.SESSION_END_BILLING, {
      holdsReleased: released,
      countMode: settings.blindClose ? 'BLIND' : 'OPEN',
    });
  }

  /**
   * REV 2 §2.6 — the count waits for the device's unsent bills. Expected cash
   * is the store server's; a till that billed while cut off still holds bills
   * in its outbox, and counting now shows a false excess (and later a false
   * shortage). The device reports its outbox and its last journal sequence;
   * anything still out refuses COUNTING with TILL_DEVICE_UNSYNCED, and the
   * attempt is logged as SYNC_PENDING_AT_CLOSE — written OUTSIDE the refused
   * transaction, so the record survives the refusal. A client that sends
   * nothing (today's) is not checked.
   */
  private async assertDeviceSynced(
    key: SessionKey,
    sync: { outboxCount?: number | null; lastClientSeq?: number | null },
    caller: TillCaller,
  ): Promise<void> {
    const outbox = sync.outboxCount ?? 0;
    if (outbox <= 0 && (sync.lastClientSeq === undefined || sync.lastClientSeq === null)) {
      return;
    }
    const session = await this.prisma.tillSession.findFirst({
      where: {
        tssId: key.tssId,
        tssAccYear: key.accYear,
        tssCompanyId: key.companyId,
        tssBranchId: key.branchId,
      },
    });
    if (!session) {
      throwTillNotFound(TillErrorCode.SESSION_NOT_FOUND, 'Till session', 'tssId', key.tssId);
    }
    let serverSeq: number | null = null;
    if (sync.lastClientSeq !== undefined && sync.lastClientSeq !== null) {
      const [row] = await this.prisma.$queryRaw<{ s: bigint | null }[]>`
        SELECT max(tev_client_seq) AS s FROM accounts.till_event
         WHERE tev_device_id = ${session.tssDeviceId}::uuid AND tev_client_seq IS NOT NULL`;
      serverSeq = row?.s === null || row?.s === undefined ? 0 : Number(row.s);
    }
    const eventsBehind = serverSeq !== null && serverSeq < (sync.lastClientSeq ?? 0);
    if (outbox <= 0 && !eventsBehind) {
      return;
    }
    await this.events.log(this.prisma, {
      companyId: session.tssCompanyId,
      branchId: session.tssBranchId,
      accYear: session.tssAccYear,
      code: TillEventCode.SYNC_PENDING_AT_CLOSE,
      sessionId: session.tssId,
      dayId: session.tssDayId,
      counterId: session.tssCounterId,
      deviceId: caller.deviceId ?? session.tssDeviceId,
      userId: caller.userId,
      srcRefno: session.tssSessionNo,
      payload: { outboxCount: outbox, lastClientSeq: sync.lastClientSeq ?? null, serverSeq },
    });
    throwTill(
      TillErrorCode.DEVICE_UNSYNCED,
      outbox > 0
        ? `This device still holds ${outbox} unsent document(s): let it sync, then end billing`
        : `The server has the device's journal up to ${serverSeq}, the device is at ${sync.lastClientSeq}: let it sync, then end billing`,
      'outboxCount',
      { outboxCount: outbox, lastClientSeq: sync.lastClientSeq ?? null, serverSeq },
    );
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  Count
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * One count attempt (S4 steps 2–3). Every attempt is its own row and stays
   * (D5). The cashier is told only ACCEPTED / RECOUNT_REQUIRED /
   * SENT_FOR_APPROVAL — never the figure in blind mode.
   *
   *  * every drawer tender within its tolerance → ACCEPTED: this attempt is
   *    final and the variances are written (WITHIN_TOLERANCE); /close posts them;
   *  * out, with a recount left (till.max_recounts) → RECOUNT_REQUIRED;
   *  * out on the last attempt → SENT_FOR_APPROVAL: final, the out-of-tolerance
   *    variances PENDING, the session PENDING_APPROVAL.
   *
   * Only the drawer decides (notes 99 §1). A SLIPS line (a card / UPI batch
   * total) out of tolerance never sends the cashier back: the gap is not in
   * the drawer, so a recount of the cash cannot find it. Its variance is
   * written PENDING with the final count (`slipCheckRequired`) for the
   * supervisor's slip check, a re-tender, then the NONCASH_VARIANCE decision
   * (non-cash plan §4.2). Until phase 3's gate that decision is reported, not
   * enforced: the session still closes, /close posts nothing for it, and the
   * card money's truth arrives with the statement (Not received / write-off).
   *
   * The expectation is frozen into the variance rows the moment the count is
   * final, so what the cashier was judged against is what the Z shows.
   */
  async count(
    key: SessionKey,
    input: { lines: TillCountLineInput[]; witnessBy?: string | null; notes?: string | null },
  ): Promise<TillCountResultPayload> {
    const caller = await this.context.caller();
    const supervisor = (await this.context.rights(TILL_MENU.SESSIONS)).override;

    const result = await this.prisma.$transaction(async (tx) => {
      const session = await this.lockForCount(tx, key, caller, supervisor, [
        TillSessionStatus.COUNTING,
      ]);
      return this.countIn(tx, session, caller, input);
    });

    // The cashier of a blind count never sees the figure, even one who also
    // holds the supervisor flag: a supervisor counting SOMEONE ELSE'S drawer does.
    const ownCount = result.operatorId === caller.userId;
    const showFigures = !result.blind || (supervisor && !ownCount);
    const variances = showFigures
      ? (await this.get(key, { asOperator: ownCount })).variances
      : null;
    return {
      tssId: key.tssId,
      tssAccYear: key.accYear,
      tctId: result.tctId,
      attemptNo: result.attemptNo,
      attemptsLeft: result.attemptsLeft,
      outcome: result.outcome,
      slipCheckRequired: result.slipCheckRequired,
      tssStatus: result.status,
      variances,
    };
  }

  /**
   * count's work on a session already locked COUNTING. `forced` (notes 117,
   * force close): the supervisor's one count is final whatever the attempts —
   * within tolerance ACCEPTED, else SENT_FOR_APPROVAL, never a recount.
   */
  private async countIn(
    tx: Tx,
    session: TillSession,
    caller: TillCaller,
    input: { lines: TillCountLineInput[]; witnessBy?: string | null; notes?: string | null },
    opts: { forced?: boolean } = {},
  ) {
    const settings = await this.context.settings({
      companyId: session.tssCompanyId,
      branchId: session.tssBranchId,
      deviceId: session.tssDeviceId,
      userId: session.tssOperatorId,
    });
    // A RECOUNT decision (notes 105) grants attempts past till.max_recounts.
    const maxAttempts = 1 + settings.maxRecounts + session.tssRecountsGranted;
    if (!opts.forced && session.tssCountAttempts >= maxAttempts) {
      throwTill(
        TillErrorCode.RECOUNT_LIMIT,
        `${session.tssCountAttempts} count(s) already made; a further recount needs RECOUNT approval`,
        'tssId',
        { event: 'RECOUNT', attempts: session.tssCountAttempts },
      );
    }
    if (input.witnessBy && input.witnessBy === caller.userId) {
      throwTill(
        TillErrorCode.COUNT_INVALID,
        'The witness must be someone other than the counter',
        'witnessBy',
      );
    }

    const expectations = await this.ledger.expected(tx, this.expectationSession(session));
    const priced = await this.priceLines(tx, session.tssCompanyId, input.lines);
    await this.assertCountable(tx, input.lines);
    if (settings.closeByTerminal) {
      this.assertTerminalNamed(input.lines, expectations);
    }
    const counted = this.countedByTender(priced, expectations);

    const rows = this.compare(expectations, counted, settings);
    const outOfTolerance = rows.filter((r) => !r.within);
    const drawerOut = outOfTolerance.filter((r) => !isSlipRow(r));
    const slipsOut = outOfTolerance.filter(isSlipRow);
    const attemptNo = session.tssCountAttempts + 1;
    const isLast = opts.forced || attemptNo >= maxAttempts;
    const outcome =
      drawerOut.length === 0
        ? TillCountOutcome.ACCEPTED
        : isLast
          ? TillCountOutcome.SENT_FOR_APPROVAL
          : TillCountOutcome.RECOUNT_REQUIRED;
    const isFinal = outcome !== TillCountOutcome.RECOUNT_REQUIRED;
    const slipCheckRequired = isFinal && slipsOut.length > 0;

    const countedRows = rows.filter((r) => r.counted !== null);
    if (isFinal) {
      // A RECOUNT decision (notes 105) sent a PENDING_APPROVAL session back to
      // COUNTING with its last final count still flagged: this one takes the
      // flag (ux_tct_final keeps one per session; every attempt stays, numbered).
      await tx.tillCount.updateMany({
        where: {
          tctSessionId: session.tssId,
          tctAccYear: session.tssAccYear,
          tctKind: { in: [TillCountKind.CLOSE, TillCountKind.RECOUNT] },
          tctIsFinal: true,
          tctIsDeleted: false,
        },
        data: { tctIsFinal: false },
      });
    }
    const count = await this.writeCount(tx, session, {
      kind: attemptNo === 1 ? TillCountKind.CLOSE : TillCountKind.RECOUNT,
      attemptNo,
      isFinal,
      isBlind: session.tssCountMode === 'BLIND',
      lines: priced,
      expected: countedRows.reduce((s, r) => s.plus(r.expectation.expected), ZERO),
      caller,
      deviceId: caller.deviceId ?? session.tssDeviceId,
      witnessBy: input.witnessBy ?? null,
      notes: input.notes ?? null,
    });

    const cash = rows.find((r) => r.expectation.tenderTypeId === CASH_TENDER_TYPE_ID)!;
    const slips = rows.filter((r) => r.expectation.closeMode === TenderCloseMode.SLIPS);
    const sessionData: Prisma.TillSessionUpdateInput = {
      tssCountAttempts: attemptNo,
      tssModifiedOn: new Date(),
      tssModifiedBy: caller.actorName,
    };

    // A drop received for other than was handed over (notes 113) still waits
    // for its decision whatever this count says.
    const receivePending = isFinal ? await this.hasPendingReceive(tx, session) : false;
    if (isFinal) {
      // A RECOUNT decision (notes 105) sent a PENDING_APPROVAL session back to
      // COUNTING with its last final count's variances still on file: this
      // count replaces them (ux_tvr_live holds one live row per tender); the
      // count itself took the final flag above.
      await tx.tillVariance.updateMany({
        where: {
          tvrSessionId: session.tssId,
          tvrAccYear: session.tssAccYear,
          tvrStage: 'CLOSE',
          tvrStatus: 'OPEN',
          tvrIsDeleted: false,
        },
        data: { tvrIsDeleted: true, tvrModifiedOn: new Date(), tvrModifiedBy: caller.actorName },
      });
      for (const row of countedRows) {
        await tx.tillVariance.create({
          data: this.varianceRow(session, row, settings, caller, outcome),
        });
      }
      Object.assign(sessionData, {
        tssCloseCountId: count.tctId,
        tssCountedOn: new Date(),
        tssCountedBy: caller.userId,
        tssWitnessBy: input.witnessBy ?? null,
        tssCashExpected: cash.expectation.expected,
        tssCashCounted: cash.counted ?? ZERO,
        tssNoncashExpected: slips.reduce((s, r) => s.plus(r.expectation.expected), ZERO),
        tssNoncashCounted: slips.reduce((s, r) => s.plus(r.counted ?? ZERO), ZERO),
        tssVarianceStatus:
          outcome === TillCountOutcome.SENT_FOR_APPROVAL || slipCheckRequired || receivePending
            ? TillSessionVarianceStatus.PENDING
            : rows.every((r) => r.variance.isZero())
              ? TillSessionVarianceStatus.NONE
              : TillSessionVarianceStatus.WITHIN_TOLERANCE,
        ...(outcome === TillCountOutcome.SENT_FOR_APPROVAL
          ? { tssStatus: TillSessionStatus.PENDING_APPROVAL }
          : {}),
      } satisfies Prisma.TillSessionUpdateInput);
    }
    await tx.tillSession.update({
      where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
      data: sessionData,
    });

    await this.logSessionEvent(
      tx,
      session,
      caller,
      attemptNo === 1 ? TillEventCode.SESSION_COUNT : TillEventCode.SESSION_RECOUNT,
      { attemptNo, outcome, countId: count.tctId },
    );
    if (outcome === TillCountOutcome.SENT_FOR_APPROVAL) {
      await this.logSessionEvent(tx, session, caller, TillEventCode.APPROVAL_REQUESTED, {
        event: outOfTolerance.some((r) => r.expectation.tenderTypeId === CASH_TENDER_TYPE_ID)
          ? 'CASH_VARIANCE'
          : 'NONCASH_VARIANCE',
        variance: outOfTolerance.map((r) => ({
          tenderTypeId: r.expectation.tenderTypeId,
          tenderId: r.expectation.tenderId,
          variance: r.variance.toFixed(2),
        })),
      });
    } else if (slipCheckRequired) {
      // The drawer agreed, a slip total did not: reported for the slip check
      // and the approver (phase 3); nothing waits on it (`enforced: false`).
      await this.logSessionEvent(tx, session, caller, TillEventCode.APPROVAL_REQUESTED, {
        event: 'NONCASH_VARIANCE',
        enforced: false,
        variance: slipsOut.map((r) => ({
          tenderTypeId: r.expectation.tenderTypeId,
          tenderId: r.expectation.tenderId,
          variance: r.variance.toFixed(2),
        })),
      });
    }

    return {
      tctId: count.tctId,
      attemptNo,
      attemptsLeft: Math.max(0, maxAttempts - attemptNo),
      outcome,
      slipCheckRequired,
      status:
        isFinal && outcome === TillCountOutcome.SENT_FOR_APPROVAL
          ? TillSessionStatus.PENDING_APPROVAL
          : (session.tssStatus as TillSessionStatus),
      blind: session.tssCountMode === 'BLIND',
      operatorId: session.tssOperatorId,
    };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  Close
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * CLOSED (S4 step 4 / §5.7): the accepted count's variances posted (TVar),
   * the cash that leaves the drawer handed to the safe (TDrp CLOSE_HANDOVER),
   * the rest left as the next session's float, the totals frozen and the
   * counter's Z number issued. All in one transaction.
   *
   * A session PENDING_APPROVAL answers 428 TILL_APPROVAL_REQUIRED with what
   * the decision needs (event, amount, the rule's level and channel) until an
   * approver decides it on decideVariance (notes 105 A).
   */
  async close(
    key: SessionKey,
    input: { floatLeft?: number | null; notes?: string | null },
  ): Promise<TillSessionPayload> {
    const caller = await this.context.caller();
    const supervisor = (await this.context.rights(TILL_MENU.SESSIONS)).override;

    await this.prisma.$transaction(async (tx) => {
      const session = await this.lockForCount(tx, key, caller, supervisor, [
        TillSessionStatus.COUNTING,
        TillSessionStatus.PENDING_APPROVAL,
      ]);
      await this.closeIn(tx, session, caller, input);
    });
    return this.get(key, { asOperator: true });
  }

  /**
   * close's work on a session already locked (COUNTING / PENDING_APPROVAL).
   * A session closed before and reopened (notes 117) keeps its Z number.
   */
  private async closeIn(
    tx: Tx,
    session: TillSession,
    caller: TillCaller,
    input: { floatLeft?: number | null; notes?: string | null },
  ): Promise<void> {
    const key = {
      companyId: session.tssCompanyId,
      branchId: session.tssBranchId,
      accYear: session.tssAccYear,
      tssId: session.tssId,
    };
    if ((session.tssStatus as TillSessionStatus) === TillSessionStatus.PENDING_APPROVAL) {
      const ask = this.varianceAsk(await this.pendingVariances(tx, session));
      const rule = await this.approval.ruleOrDefault(tx, {
        companyId: key.companyId,
        branchId: key.branchId,
        event: ask.event,
        onDate: isoDateOf(session.tssBusinessDate),
      });
      throwTill(
        TillErrorCode.APPROVAL_REQUIRED,
        'The count is outside tolerance: an approver decides the variance first (sessions/decide-variance)',
        'tssId',
        {
          event: ask.event,
          amount: num(ask.amount),
          requiredRole: rule.tar_min_role,
          channel: rule.tar_channel,
          allowSelf: rule.tar_allow_self,
        },
      );
    }
    if (!session.tssCloseCountId) {
      throwTill(
        TillErrorCode.NOT_COUNTED,
        'Count the drawer first (/till/sessions/count)',
        'tssId',
      );
    }
    // A drawer gap still PENDING means no accepted count stands behind this
    // close, and nothing can decide it once the session is CLOSED (notes 112).
    // Only a slip gap may close undecided (notes 99 §1).
    const undecided = (await this.pendingVariances(tx, session)).filter((v) => !isSlipVariance(v));
    if (undecided.length > 0) {
      throwTill(
        TillErrorCode.NOT_COUNTED,
        'A drawer variance from the last count is still undecided: count the drawer again (/till/sessions/count)',
        'tssId',
        { tenderTypeIds: undecided.map((v) => v.tvrTenderTypeId) },
      );
    }

    const settings = await this.context.settings({
      companyId: key.companyId,
      branchId: key.branchId,
      deviceId: session.tssDeviceId,
      userId: session.tssOperatorId,
    });
    const counter = await tx.tillCounter.findUniqueOrThrow({
      where: { tcnId: session.tssCounterId },
    });
    const businessDate = isoDateOf(session.tssBusinessDate);
    const postingSession = this.postingSession(session, businessDate);

    // ── what stays in the drawer, what goes to the safe ──────────────
    const cashCounted = dec(session.tssCashCounted);
    const floatLeft =
      input.floatLeft !== undefined && input.floatLeft !== null
        ? dec(input.floatLeft)
        : settings.floatMode === TillFloatMode.CARRIED
          ? Prisma.Decimal.min(cashCounted, dec(counter.tcnDefaultFloat))
          : ZERO;
    if (floatLeft.isNegative() || floatLeft.greaterThan(cashCounted)) {
      throwTill(
        TillErrorCode.FLOAT_INVALID,
        `The float left must be between 0 and the cash counted`,
        'floatLeft',
      );
    }
    const handedOver = cashCounted.minus(floatLeft);

    // ── the variances (TVar) ─────────────────────────────────────────
    const variances = await tx.tillVariance.findMany({
      where: {
        tvrSessionId: session.tssId,
        tvrAccYear: session.tssAccYear,
        tvrIsDeleted: false,
        tvrStage: 'CLOSE',
        tvrStatus: 'OPEN',
      },
    });
    const tillCash = await this.ledger.tillCashTender(tx, key.companyId, key.branchId);
    for (const v of variances) {
      const treatment = v.tvrTreatment as TillVarianceTreatment;
      if (
        treatment === TillVarianceTreatment.PENDING ||
        treatment === TillVarianceTreatment.RETENDERED
      ) {
        // RETENDERED posts nothing; a slip gap left PENDING by an accepted
        // count stays OPEN for its NONCASH_VARIANCE decision
        continue;
      }
      const tenderLedgerId =
        v.tvrTenderTypeId === CASH_TENDER_TYPE_ID
          ? tillCash.ledgerId
          : await this.tenderLedger(tx, v.tvrTenderId, v.tvrTenderTypeId);
      await this.posting.postVariance(tx, {
        session: postingSession,
        tvrId: v.tvrId,
        tenderLedgerId,
        tenderLabel:
          v.tvrTenderTypeId === CASH_TENDER_TYPE_ID ? 'Cash' : `tender type ${v.tvrTenderTypeId}`,
        variance: dec(v.tvrCounted).minus(dec(v.tvrExpected)),
        treatment,
        recoveryLedgerId: v.tvrRecoveryLedgerId,
        caller,
      });
    }

    // ── the hand-over (TDrp) ─────────────────────────────────────────
    // Notes 113: under till.handover_receipt REQUIRED the bag goes to Till
    // cash awaiting receipt, and reaches the safe when a supervisor receives it.
    if (handedOver.greaterThan(0)) {
      const safe = await this.ledger.safeFor(tx, {
        companyId: key.companyId,
        branchId: key.branchId,
        counterSafeId: counter.tcnSafeId,
      });
      if (!safe) {
        throwTill(
          TillErrorCode.SAFE_MISSING,
          `${handedOver.toFixed(2)} goes to the safe at close, and this branch has none (Till Masters, menu 275)`,
          'floatLeft',
        );
      }
      await this.posting.postMovement(tx, {
        session: postingSession,
        kind: TillMovementKind.CLOSE_HANDOVER,
        amount: handedOver,
        safe,
        tillCash,
        caller,
        countId: session.tssCloseCountId,
        awaitingLedgerId:
          settings.handoverReceipt === TillHandoverReceipt.REQUIRED
            ? await this.ledger.roleLedger(tx, TILL_CASH_AWAITING_ROLE, key.companyId, key.branchId)
            : null,
      });
    }

    // ── frozen totals, Z, CLOSED ─────────────────────────────────────
    const totals = await this.countTotals(tx, session);
    // A reopened session (notes 117) closes again under the Z it had.
    const zNo = session.tssZNo ?? counter.tcnZLastNo + 1;
    if (session.tssZNo === null) {
      await tx.tillCounter.update({
        where: { tcnId: counter.tcnId },
        data: { tcnZLastNo: zNo, tcnModifiedOn: new Date(), tcnModifiedBy: caller.actorName },
      });
    }
    await tx.tillSession.update({
      where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
      data: {
        ...totals,
        tssHandedOver: handedOver,
        tssFloatLeft: floatLeft,
        tssZNo: zNo,
        tssStatus: TillSessionStatus.CLOSED,
        tssClosedOn: new Date(),
        tssClosedBy: caller.userId,
        tssNotes: input.notes ?? session.tssNotes,
        tssModifiedOn: new Date(),
        tssModifiedBy: caller.actorName,
      },
    });
    await this.logSessionEvent(tx, session, caller, TillEventCode.SESSION_CLOSE, {
      zNo,
      handedOver: handedOver.toFixed(2),
      floatLeft: floatLeft.toFixed(2),
      ...(session.tssReopenCount > 0 ? { reopenCount: session.tssReopenCount } : {}),
    });
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  The variance decision (notes 105 Part A)
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * An approver decides a PENDING_APPROVAL session (A1): APPROVE gives every
   * PENDING variance a treatment, a reason and the approval, and sends the
   * session back to COUNTING so `close()` runs unchanged and posts the TVar
   * (RECOVER to the cashier's staff advance ledger, SUSPENSE to Tender
   * suspense); RECOUNT sends it back to COUNTING, uncounted, with one more
   * attempt, and the next final count replaces the variances. Either way one
   * `till_approval` row (A3) and a VARIANCE_DECIDED event.
   *
   * Who may (A2) is `TillApprovalService.assertApprover`: not the cashier, a
   * 285 grant at the rule's level covering the amount (a SUPER ADMIN's is
   * implicit), the channel's PIN. It is judged BEFORE the transaction so a
   * wrong PIN is journalled (PIN_FAIL) rather than rolled back with it.
   */
  async decideVariance(
    key: SessionKey,
    input: DecideVarianceInput,
  ): Promise<TillVarianceDecisionPayload> {
    const caller = await this.context.caller();
    const approve = input.decision === TillVarianceDecision.APPROVE;
    if (!input.note.trim()) {
      throwTillBadRequest(TillErrorCode.NOTE_REQUIRED, 'A decision note is required', 'note');
    }
    if (approve && !(APPROVABLE_TREATMENTS as readonly string[]).includes(input.treatment ?? '')) {
      throwTillBadRequest(
        TillErrorCode.TREATMENT_REQUIRED,
        'APPROVE names a treatment: EXPENSE, RECOVER or SUSPENSE',
        'treatment',
      );
    }
    if (input.tcmId) {
      return this.decideReceive(key, input, input.tcmId, caller);
    }

    // 1 · the session as it stands: who asked, what is pending, which rule.
    const peek = await this.prisma.tillSession.findFirst({
      where: {
        tssId: key.tssId,
        tssAccYear: key.accYear,
        tssCompanyId: key.companyId,
        tssBranchId: key.branchId,
        tssIsDeleted: false,
      },
    });
    if (!peek) {
      throwTillNotFound(TillErrorCode.SESSION_NOT_FOUND, 'Till session', 'tssId', key.tssId);
    }
    if ((peek.tssStatus as TillSessionStatus) === TillSessionStatus.CLOSED) {
      return this.decideAfterClose(key, input, peek, caller);
    }
    this.assertPendingApproval(peek);
    const ask = this.varianceAsk(await this.pendingVariances(this.prisma, peek));
    // 2 · the approver (A2), before anything is written; 3 · the reason, RECOVER's ledger.
    const { rule, verdict, treatment, reason, recoveryLedgerId } = await this.judgeCloseDecision(
      peek,
      ask,
      input,
      caller,
    );

    const tapId = await this.prisma.$transaction(async (tx) => {
      const session = await this.lock(tx, key, [TillSessionStatus.PENDING_APPROVAL]);
      const pending = await this.pendingVariances(tx, session);
      const now = new Date();
      const id = await this.approval.record(tx, {
        companyId: session.tssCompanyId,
        branchId: session.tssBranchId,
        tenantId: session.tssTenantId,
        accYear: session.tssAccYear,
        event: ask.event,
        sessionId: session.tssId,
        counterId: session.tssCounterId,
        srcDocType: 'TILL_SESSION',
        srcDocId: session.tssId,
        srcRefno: session.tssSessionNo,
        amount: ask.amount,
        rule,
        verdict,
        requestedBy: session.tssOperatorId,
        requestedOn: session.tssCountedOn ?? now,
        reasonId: reason?.trsId ?? null,
        status: approve ? 'APPROVED' : 'REJECTED',
        decidedBy: caller.userId,
        decidedOn: now,
        decidedDeviceId: caller.deviceId,
        decisionNote: input.note.trim(),
        payload: {
          decision: input.decision,
          treatment,
          variances: pending.map((v) => ({
            tvrId: v.tvrId,
            tenderTypeId: v.tvrTenderTypeId,
            variance: dec(v.tvrCounted).minus(dec(v.tvrExpected)).toFixed(2),
          })),
        },
      });

      if (approve && treatment) {
        for (const v of pending) {
          await tx.tillVariance.update({
            where: { tvrId_tvrAccYear: { tvrId: v.tvrId, tvrAccYear: v.tvrAccYear } },
            data: {
              tvrTreatment: treatment,
              tvrReasonId: reason!.trsId,
              tvrRecoveryLedgerId: recoveryLedgerId,
              tvrApprovalId: id,
              tvrDecidedBy: caller.userId,
              tvrDecidedOn: now,
              tvrNotes: input.note.trim(),
              tvrModifiedOn: now,
              tvrModifiedBy: caller.actorName,
            },
          });
        }
        await tx.tillSession.update({
          where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
          data: {
            tssStatus: TillSessionStatus.COUNTING,
            tssVarianceStatus: (await this.hasPendingReceive(tx, session))
              ? TillSessionVarianceStatus.PENDING
              : VARIANCE_STATUS_OF_TREATMENT[treatment as (typeof APPROVABLE_TREATMENTS)[number]],
            tssCloseApprovalId: id,
            tssModifiedOn: now,
            tssModifiedBy: caller.actorName,
          },
        });
      } else {
        // The rejected count no longer stands behind the session (notes 112):
        // until the next count it is uncounted, so /close answers
        // TILL_NOT_COUNTED. Its variances stay on file, PENDING, for that
        // count to replace.
        await tx.tillSession.update({
          where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
          data: {
            tssStatus: TillSessionStatus.COUNTING,
            tssRecountsGranted: { increment: 1 },
            tssCloseCountId: null,
            tssCountedOn: null,
            tssCountedBy: null,
            tssWitnessBy: null,
            tssCashCounted: ZERO,
            tssNoncashCounted: ZERO,
            tssModifiedOn: now,
            tssModifiedBy: caller.actorName,
          },
        });
      }

      await this.events.log(tx, {
        companyId: session.tssCompanyId,
        branchId: session.tssBranchId,
        accYear: session.tssAccYear,
        code: TillEventCode.VARIANCE_DECIDED,
        sessionId: session.tssId,
        dayId: session.tssDayId,
        counterId: session.tssCounterId,
        deviceId: caller.deviceId ?? session.tssDeviceId,
        userId: caller.userId,
        srcDocType: 'TILL_SESSION',
        srcDocId: session.tssId,
        srcRefno: session.tssSessionNo,
        amount: ask.amount,
        reasonId: reason?.trsId ?? null,
        approvalId: id,
        payload: {
          stage: 'CLOSE',
          decision: input.decision,
          treatment,
          event: ask.event,
          amount: ask.amount.toFixed(2),
          requiredRole: rule.tar_min_role,
          approverRole: verdict.role,
          channel: verdict.channel,
          implicitGrant: verdict.implicit,
          grantId: verdict.grantId,
          reasonId: reason?.trsId ?? null,
          recoveryLedgerId,
          variances: pending.map((v) => v.tvrId),
        },
      });
      return id;
    });

    return {
      tapId,
      decision: input.decision,
      event: ask.event,
      amount: num(ask.amount),
      requiredRole: rule.tar_min_role,
      approverRole: verdict.role,
      channel: verdict.channel,
      treatment,
      tcmId: null,
      session: await this.get(key),
    };
  }

  /**
   * A close-stage decision's checks, before anything is written: the event's
   * rule on the business date; the approver (A2) with the session's cashier as
   * the requester, a wrong PIN journalled PIN_FAIL here (outside the
   * transaction that would roll it back); an APPROVE's reason and RECOVER's
   * ledger (the cashier's staff advance).
   */
  private async judgeCloseDecision(
    peek: TillSession,
    ask: { event: 'CASH_VARIANCE' | 'NONCASH_VARIANCE'; amount: Prisma.Decimal },
    input: DecideVarianceInput,
    caller: TillCaller,
  ) {
    const rule = await this.approval.ruleOrDefault(this.prisma, {
      companyId: peek.tssCompanyId,
      branchId: peek.tssBranchId,
      event: ask.event,
      onDate: isoDateOf(peek.tssBusinessDate),
    });
    let verdict: Awaited<ReturnType<TillApprovalService['assertApprover']>>;
    try {
      verdict = await this.approval.assertApprover(this.prisma, {
        companyId: peek.tssCompanyId,
        branchId: peek.tssBranchId,
        event: ask.event,
        amount: ask.amount,
        rule,
        approverId: caller.userId,
        requesterId: peek.tssOperatorId,
        pin: input.approverPin,
      });
    } catch (error: unknown) {
      if (input.approverPin?.trim() && tillErrorCodeOf(error) === TillErrorCode.APPROVER_PIN) {
        await this.events.log(this.prisma, {
          companyId: peek.tssCompanyId,
          branchId: peek.tssBranchId,
          accYear: peek.tssAccYear,
          code: TillEventCode.PIN_FAIL,
          sessionId: peek.tssId,
          dayId: peek.tssDayId,
          counterId: peek.tssCounterId,
          deviceId: caller.deviceId ?? peek.tssDeviceId,
          userId: caller.userId,
          srcRefno: peek.tssSessionNo,
          payload: { action: 'decide-variance', event: ask.event },
        });
      }
      throw error;
    }

    const treatment =
      input.decision === TillVarianceDecision.APPROVE
        ? (input.treatment as TillVarianceTreatment)
        : null;
    const reason = treatment
      ? await this.varianceReason(this.prisma, {
          companyId: peek.tssCompanyId,
          reasonId: input.reasonId,
          event: ask.event,
        })
      : null;
    let recoveryLedgerId: string | null = null;
    if (treatment === TillVarianceTreatment.RECOVER) {
      const staff = await this.staffLedgerOf(this.prisma, peek.tssOperatorId);
      if (!staff.ledgerId) {
        throwTill(
          TillErrorCode.LEDGER_UNMAPPED,
          `RECOVER posts to the cashier’s staff advance ledger, and ${staff.login} has none (an employee with a loan ledger, notes 95)`,
          'treatment',
          { treatment, operatorId: peek.tssOperatorId },
        );
      }
      recoveryLedgerId = staff.ledgerId;
    }
    return { rule, verdict, treatment, reason, recoveryLedgerId };
  }

  /**
   * Notes 124 §1 (notes 112 §3) — a drawer gap still PENDING on a CLOSED
   * session: closed before notes 112 made `/close` refuse one, so no voucher
   * holds it. Decided as on a PENDING_APPROVAL session (same rule, approver,
   * reason, till_approval row and VARIANCE_DECIDED), but only APPROVE — the
   * cash was handed over at the close, so there is nothing to recount — and
   * the TVar posts at once, as the close would have: against till cash, dated
   * the session's business date. The session stays CLOSED. A slip gap is not
   * decided here (the slip check decides it, notes 99), and with no drawer gap
   * pending a CLOSED session is refused as before.
   */
  private async decideAfterClose(
    key: SessionKey,
    input: DecideVarianceInput,
    peek: TillSession,
    caller: TillCaller,
  ): Promise<TillVarianceDecisionPayload> {
    const drawerPending = async (client: Client, session: TillSession) =>
      (await this.pendingVariances(client, session)).filter((v) => !isSlipVariance(v));
    const pending = await drawerPending(this.prisma, peek);
    if (pending.length === 0) {
      this.assertPendingApproval(peek);
    }
    if (input.decision !== TillVarianceDecision.APPROVE) {
      throwTillBadRequest(
        TillErrorCode.RECOUNT_NOT_ALLOWED,
        `Session ${peek.tssSessionNo} is CLOSED and its cash was handed over: there is nothing to recount. APPROVE the gap with a treatment (SUSPENSE to look into it)`,
        'decision',
      );
    }
    const ask = this.varianceAsk(pending);
    const { rule, verdict, treatment, reason, recoveryLedgerId } = await this.judgeCloseDecision(
      peek,
      ask,
      input,
      caller,
    );
    const posted = treatment as (typeof APPROVABLE_TREATMENTS)[number];

    const tapId = await this.prisma.$transaction(async (tx) => {
      const session = await this.lock(tx, key, [TillSessionStatus.CLOSED]);
      const rows = await drawerPending(tx, session);
      if (rows.length === 0) {
        throwTill(
          TillErrorCode.VARIANCE_NOT_PENDING,
          `Session ${session.tssSessionNo} has no drawer variance waiting for a decision`,
          'tssId',
        );
      }
      const now = new Date();
      const id = await this.approval.record(tx, {
        companyId: session.tssCompanyId,
        branchId: session.tssBranchId,
        tenantId: session.tssTenantId,
        accYear: session.tssAccYear,
        event: ask.event,
        sessionId: session.tssId,
        counterId: session.tssCounterId,
        srcDocType: 'TILL_SESSION',
        srcDocId: session.tssId,
        srcRefno: session.tssSessionNo,
        amount: ask.amount,
        rule,
        verdict,
        requestedBy: session.tssOperatorId,
        requestedOn: session.tssCountedOn ?? session.tssClosedOn ?? now,
        reasonId: reason!.trsId,
        status: 'APPROVED',
        decidedBy: caller.userId,
        decidedOn: now,
        decidedDeviceId: caller.deviceId,
        decisionNote: input.note.trim(),
        payload: {
          decision: input.decision,
          treatment,
          afterClose: true,
          variances: rows.map((v) => ({
            tvrId: v.tvrId,
            tenderTypeId: v.tvrTenderTypeId,
            variance: dec(v.tvrCounted).minus(dec(v.tvrExpected)).toFixed(2),
          })),
        },
      });

      const postingSession = this.postingSession(session, isoDateOf(session.tssBusinessDate));
      const tillCash = await this.ledger.tillCashTender(
        tx,
        session.tssCompanyId,
        session.tssBranchId,
      );
      for (const v of rows) {
        await tx.tillVariance.update({
          where: { tvrId_tvrAccYear: { tvrId: v.tvrId, tvrAccYear: v.tvrAccYear } },
          data: {
            tvrTreatment: posted,
            tvrReasonId: reason!.trsId,
            tvrRecoveryLedgerId: recoveryLedgerId,
            tvrApprovalId: id,
            tvrDecidedBy: caller.userId,
            tvrDecidedOn: now,
            tvrNotes: input.note.trim(),
            tvrModifiedOn: now,
            tvrModifiedBy: caller.actorName,
          },
        });
        await this.posting.postVariance(tx, {
          session: postingSession,
          tvrId: v.tvrId,
          tenderLedgerId:
            v.tvrTenderTypeId === CASH_TENDER_TYPE_ID
              ? tillCash.ledgerId
              : await this.tenderLedger(tx, v.tvrTenderId, v.tvrTenderTypeId),
          tenderLabel:
            v.tvrTenderTypeId === CASH_TENDER_TYPE_ID ? 'Cash' : `tender type ${v.tvrTenderTypeId}`,
          variance: dec(v.tvrCounted).minus(dec(v.tvrExpected)),
          treatment: posted,
          recoveryLedgerId,
          caller,
        });
      }
      await tx.tillSession.update({
        where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
        data: {
          tssVarianceStatus: (await this.hasAnyPending(tx, session))
            ? TillSessionVarianceStatus.PENDING
            : VARIANCE_STATUS_OF_TREATMENT[posted],
          tssCloseApprovalId: session.tssCloseApprovalId ?? id,
          tssModifiedOn: now,
          tssModifiedBy: caller.actorName,
        },
      });
      await this.events.log(tx, {
        companyId: session.tssCompanyId,
        branchId: session.tssBranchId,
        accYear: session.tssAccYear,
        code: TillEventCode.VARIANCE_DECIDED,
        sessionId: session.tssId,
        dayId: session.tssDayId,
        counterId: session.tssCounterId,
        deviceId: caller.deviceId ?? session.tssDeviceId,
        userId: caller.userId,
        srcDocType: 'TILL_SESSION',
        srcDocId: session.tssId,
        srcRefno: session.tssSessionNo,
        amount: ask.amount,
        reasonId: reason!.trsId,
        approvalId: id,
        payload: {
          stage: 'CLOSE',
          afterClose: true,
          decision: input.decision,
          treatment,
          event: ask.event,
          amount: ask.amount.toFixed(2),
          requiredRole: rule.tar_min_role,
          approverRole: verdict.role,
          channel: verdict.channel,
          implicitGrant: verdict.implicit,
          grantId: verdict.grantId,
          reasonId: reason!.trsId,
          recoveryLedgerId,
          variances: rows.map((v) => v.tvrId),
        },
      });
      return id;
    });

    return {
      tapId,
      decision: input.decision,
      event: ask.event,
      amount: num(ask.amount),
      requiredRole: rule.tar_min_role,
      approverRole: verdict.role,
      channel: verdict.channel,
      treatment,
      tcmId: null,
      session: await this.get(key),
    };
  }

  /**
   * Notes 113 §4 — a received bag's difference (its RECEIVE-stage variance,
   * PENDING because it was out of tolerance), decided as a close variance is:
   * the CASH_VARIANCE rule, an approver who is neither the receiver (the
   * request's author) nor the session's cashier, the channel's PIN, one
   * till_approval row (APPROVED) and a VARIANCE_DECIDED event. Only APPROVE:
   * the bag is in the safe and its count stands, so there is nothing to
   * recount — SUSPENSE parks a gap that needs looking into. The TVar posts at
   * once (there is no close to run), Dr / Cr Till cash awaiting receipt, dated
   * today; the session keeps its status.
   */
  private async decideReceive(
    key: SessionKey,
    input: DecideVarianceInput,
    tcmId: string,
    caller: TillCaller,
  ): Promise<TillVarianceDecisionPayload> {
    if (input.decision !== TillVarianceDecision.APPROVE) {
      throwTillBadRequest(
        TillErrorCode.RECOUNT_NOT_ALLOWED,
        'A received bag is not recounted: APPROVE its difference with a treatment (SUSPENSE to look into it)',
        'decision',
      );
    }
    const treatment = input.treatment as TillVarianceTreatment;

    // 1 · the session, the bag and its pending difference.
    const peek = await this.prisma.tillSession.findFirst({
      where: {
        tssId: key.tssId,
        tssAccYear: key.accYear,
        tssCompanyId: key.companyId,
        tssBranchId: key.branchId,
        tssIsDeleted: false,
      },
    });
    if (!peek) {
      throwTillNotFound(TillErrorCode.SESSION_NOT_FOUND, 'Till session', 'tssId', key.tssId);
    }
    const pendingOf = (client: Client) =>
      client.tillVariance.findFirst({
        where: {
          tvrSessionId: peek.tssId,
          tvrAccYear: peek.tssAccYear,
          tvrStage: TillVarianceStage.RECEIVE,
          tvrMovementId: tcmId,
          tvrIsDeleted: false,
          tvrStatus: 'OPEN',
          tvrTreatment: TillVarianceTreatment.PENDING,
        },
      });
    const pending = await pendingOf(this.prisma);
    const movement = pending
      ? await this.prisma.tillCashMovement.findUnique({
          where: { tcmId_tcmAccYear: { tcmId, tcmAccYear: peek.tssAccYear } },
        })
      : null;
    if (!pending || !movement?.tcmReceivedBy) {
      throwTill(
        TillErrorCode.VARIANCE_NOT_PENDING,
        `Movement ${movement?.tcmDocNo ?? tcmId} of session ${peek.tssSessionNo} has no receive difference waiting for a decision`,
        'tcmId',
      );
    }
    const variance = dec(pending.tvrCounted).minus(dec(pending.tvrExpected));
    const amount = variance.abs();
    const event = 'CASH_VARIANCE';
    const settings = await this.context.settings({
      companyId: key.companyId,
      branchId: key.branchId,
    });
    const today = await businessDateNow(this.prisma, settings.dayCutoff);
    const rule = await this.approval.ruleOrDefault(this.prisma, {
      companyId: key.companyId,
      branchId: key.branchId,
      event,
      onDate: today,
    });

    // 2 · the approver: not the receiver (the request's author, judged by
    // assertApprover) and not the cashier whose bag it is.
    if (caller.userId === peek.tssOperatorId && !rule.tar_allow_self) {
      throwTill(
        TillErrorCode.APPROVER_SELF,
        'The cashier whose bag it is does not decide its receive difference',
        'userId',
        { event, requiredRole: rule.tar_min_role },
      );
    }
    let verdict: Awaited<ReturnType<TillApprovalService['assertApprover']>>;
    try {
      verdict = await this.approval.assertApprover(this.prisma, {
        companyId: key.companyId,
        branchId: key.branchId,
        event,
        amount,
        rule,
        approverId: caller.userId,
        requesterId: movement.tcmReceivedBy,
        pin: input.approverPin,
      });
    } catch (error: unknown) {
      if (input.approverPin?.trim() && tillErrorCodeOf(error) === TillErrorCode.APPROVER_PIN) {
        await this.events.log(this.prisma, {
          companyId: peek.tssCompanyId,
          branchId: peek.tssBranchId,
          accYear: peek.tssAccYear,
          code: TillEventCode.PIN_FAIL,
          sessionId: peek.tssId,
          dayId: peek.tssDayId,
          counterId: peek.tssCounterId,
          deviceId: caller.deviceId ?? peek.tssDeviceId,
          userId: caller.userId,
          srcRefno: movement.tcmDocNo,
          payload: { action: 'decide-variance', event, stage: TillVarianceStage.RECEIVE, tcmId },
        });
      }
      throw error;
    }

    // 3 · the reason, and RECOVER's ledger (the cashier's, as at the close).
    const reason = await this.varianceReason(this.prisma, {
      companyId: key.companyId,
      reasonId: input.reasonId,
      event,
    });
    let recoveryLedgerId: string | null = null;
    if (treatment === TillVarianceTreatment.RECOVER) {
      const staff = await this.staffLedgerOf(this.prisma, peek.tssOperatorId);
      if (!staff.ledgerId) {
        throwTill(
          TillErrorCode.LEDGER_UNMAPPED,
          `RECOVER posts to the cashier’s staff advance ledger, and ${staff.login} has none (an employee with a loan ledger, notes 95)`,
          'treatment',
          { treatment, operatorId: peek.tssOperatorId },
        );
      }
      recoveryLedgerId = staff.ledgerId;
    }

    const tapId = await this.prisma.$transaction(async (tx) => {
      const session = await this.lock(tx, key, Object.values(TillSessionStatus));
      const row = await pendingOf(tx);
      if (!row) {
        throwTill(
          TillErrorCode.VARIANCE_NOT_PENDING,
          `Movement ${movement.tcmDocNo} has no receive difference waiting for a decision`,
          'tcmId',
        );
      }
      const now = new Date();
      const id = await this.approval.record(tx, {
        companyId: session.tssCompanyId,
        branchId: session.tssBranchId,
        tenantId: session.tssTenantId,
        accYear: session.tssAccYear,
        event,
        sessionId: session.tssId,
        counterId: session.tssCounterId,
        srcDocType: 'TILL_MOVEMENT',
        srcDocId: tcmId,
        srcRefno: movement.tcmDocNo,
        amount,
        rule,
        verdict,
        requestedBy: movement.tcmReceivedBy!,
        requestedOn: movement.tcmReceivedOn ?? now,
        reasonId: reason.trsId,
        status: 'APPROVED',
        decidedBy: caller.userId,
        decidedOn: now,
        decidedDeviceId: caller.deviceId,
        decisionNote: input.note.trim(),
        payload: {
          decision: input.decision,
          treatment,
          stage: TillVarianceStage.RECEIVE,
          tcmId,
          variances: [
            { tvrId: row.tvrId, tenderTypeId: row.tvrTenderTypeId, variance: variance.toFixed(2) },
          ],
        },
      });
      await tx.tillVariance.update({
        where: { tvrId_tvrAccYear: { tvrId: row.tvrId, tvrAccYear: row.tvrAccYear } },
        data: {
          tvrTreatment: treatment,
          tvrReasonId: reason.trsId,
          tvrRecoveryLedgerId: recoveryLedgerId,
          tvrApprovalId: id,
          tvrDecidedBy: caller.userId,
          tvrDecidedOn: now,
          tvrNotes: input.note.trim(),
          tvrModifiedOn: now,
          tvrModifiedBy: caller.actorName,
        },
      });
      await this.posting.postVariance(tx, {
        session: this.postingSession(session, isoDateOf(session.tssBusinessDate)),
        tvrId: row.tvrId,
        tenderLedgerId: await this.ledger.roleLedger(
          tx,
          TILL_CASH_AWAITING_ROLE,
          session.tssCompanyId,
          session.tssBranchId,
        ),
        tenderLabel: `Cash received (${movement.tcmDocNo})`,
        variance,
        treatment: treatment as Exclude<
          TillVarianceTreatment,
          TillVarianceTreatment.PENDING | TillVarianceTreatment.RETENDERED
        >,
        recoveryLedgerId,
        caller,
        on: { date: today, accYear: accYearOf(today) },
      });
      await tx.tillSession.update({
        where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
        data: {
          tssVarianceStatus: (await this.hasAnyPending(tx, session))
            ? TillSessionVarianceStatus.PENDING
            : VARIANCE_STATUS_OF_TREATMENT[treatment as (typeof APPROVABLE_TREATMENTS)[number]],
          tssModifiedOn: now,
          tssModifiedBy: caller.actorName,
        },
      });
      await this.events.log(tx, {
        companyId: session.tssCompanyId,
        branchId: session.tssBranchId,
        accYear: session.tssAccYear,
        code: TillEventCode.VARIANCE_DECIDED,
        sessionId: session.tssId,
        dayId: session.tssDayId,
        counterId: session.tssCounterId,
        deviceId: caller.deviceId ?? session.tssDeviceId,
        userId: caller.userId,
        srcDocType: 'TILL_MOVEMENT',
        srcDocId: tcmId,
        srcRefno: movement.tcmDocNo,
        amount,
        reasonId: reason.trsId,
        approvalId: id,
        payload: {
          stage: TillVarianceStage.RECEIVE,
          decision: input.decision,
          treatment,
          event,
          amount: amount.toFixed(2),
          requiredRole: rule.tar_min_role,
          approverRole: verdict.role,
          channel: verdict.channel,
          implicitGrant: verdict.implicit,
          grantId: verdict.grantId,
          reasonId: reason.trsId,
          recoveryLedgerId,
          tcmId,
          variances: [row.tvrId],
        },
      });
      return id;
    });

    return {
      tapId,
      decision: input.decision,
      event,
      amount: num(amount),
      requiredRole: rule.tar_min_role,
      approverRole: verdict.role,
      channel: verdict.channel,
      treatment,
      tcmId,
      session: await this.get(key),
    };
  }

  /** A RECEIVE-stage difference still waiting for its decision (notes 113). */
  private async hasPendingReceive(client: Client, session: TillSession): Promise<boolean> {
    const n = await client.tillVariance.count({
      where: {
        tvrSessionId: session.tssId,
        tvrAccYear: session.tssAccYear,
        tvrStage: TillVarianceStage.RECEIVE,
        tvrIsDeleted: false,
        tvrStatus: 'OPEN',
        tvrTreatment: TillVarianceTreatment.PENDING,
      },
    });
    return n > 0;
  }

  /** Any live variance of the session, of any stage, still PENDING (a slip gap included). */
  async hasAnyPending(client: Client, session: TillSession): Promise<boolean> {
    const n = await client.tillVariance.count({
      where: {
        tvrSessionId: session.tssId,
        tvrAccYear: session.tssAccYear,
        tvrIsDeleted: false,
        tvrStatus: 'OPEN',
        tvrTreatment: TillVarianceTreatment.PENDING,
      },
    });
    return n > 0;
  }

  /** 409 unless the session waits for an approver. */
  private assertPendingApproval(session: TillSession): void {
    if ((session.tssStatus as TillSessionStatus) !== TillSessionStatus.PENDING_APPROVAL) {
      throwTill(
        TillErrorCode.SESSION_NOT_OPEN,
        `Session ${session.tssSessionNo} is ${session.tssStatus}; a variance is decided on a PENDING_APPROVAL session`,
        'tssId',
        { status: session.tssStatus },
      );
    }
  }

  /** The CLOSE-stage variances still waiting for a decision. */
  private async pendingVariances(client: Client, session: TillSession) {
    return client.tillVariance.findMany({
      where: {
        tvrSessionId: session.tssId,
        tvrAccYear: session.tssAccYear,
        tvrIsDeleted: false,
        tvrStage: 'CLOSE',
        tvrStatus: 'OPEN',
        tvrTreatment: TillVarianceTreatment.PENDING,
      },
      orderBy: { tvrTenderTypeId: 'asc' },
    });
  }

  /**
   * What the approval is of: CASH_VARIANCE when the cash gap is among the
   * pending ones, else NONCASH_VARIANCE; the amount is Σ|counted − expected|
   * (what the 428 has always reported).
   */
  private varianceAsk(
    pending: { tvrTenderTypeId: number; tvrExpected: Prisma.Decimal; tvrCounted: Prisma.Decimal }[],
  ): { event: 'CASH_VARIANCE' | 'NONCASH_VARIANCE'; amount: Prisma.Decimal } {
    return {
      event: pending.some((p) => p.tvrTenderTypeId === CASH_TENDER_TYPE_ID)
        ? 'CASH_VARIANCE'
        : 'NONCASH_VARIANCE',
      amount: pending.reduce(
        (s, p) => s.plus(dec(p.tvrCounted).minus(dec(p.tvrExpected)).abs()),
        ZERO,
      ),
    };
  }

  /** An APPROVE's reason: an active VARIANCE (cash) or NONCASH (slips) reason of the company or shared. */
  async varianceReason(
    client: Client,
    input: { companyId: string; reasonId: string | null; event: string },
  ): Promise<TillReason> {
    // CASH_VARIANCE and SAFE_VARIANCE (notes 118) are cash gaps: VARIANCE reasons.
    const category = input.event === 'NONCASH_VARIANCE' ? 'NONCASH' : 'VARIANCE';
    if (!input.reasonId) {
      throwTill(TillErrorCode.REASON_INVALID, `APPROVE names a ${category} reason`, 'reasonId');
    }
    const reason = await client.tillReason.findFirst({
      where: {
        trsId: input.reasonId,
        trsCategory: category,
        trsIsDeleted: false,
        trsIsActive: true,
        OR: [{ trsCompanyId: null }, { trsCompanyId: input.companyId }],
      },
    });
    if (!reason) {
      throwTill(
        TillErrorCode.REASON_INVALID,
        `The reason must be an active ${category} reason`,
        'reasonId',
      );
    }
    return reason;
  }

  /** The cashier's staff advance ledger: usr_employee_id → employee_master.emp_loan_ledger_id (notes 95). */
  async staffLedgerOf(
    client: Client,
    userId: string,
  ): Promise<{ login: string; ledgerId: string | null }> {
    const [row] = await client.$queryRaw<{ login: string; ledger: string | null }[]>`
      SELECT u.usr_login_name AS login, e.emp_loan_ledger_id::text AS ledger
        FROM public.user_master u
        LEFT JOIN public.employee_master e
          ON e.emp_id = u.usr_employee_id AND e.emp_is_deleted = false
       WHERE u.usr_id = ${userId}::uuid`;
    return { login: row?.login ?? userId, ledgerId: row?.ledger ?? null };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  The session exceptions (notes 117): force close, reopen, X read
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * Notes 117 §4 — the cashier has gone: a supervisor counts the drawer in
   * their place. Under the FORCE_CLOSE rule (assertApprover with the cashier
   * as the requester, so never the cashier), the caller's own PIN. One
   * transaction: end billing (holds per till.close_with_holds), the caller's
   * count at CASH_OFFICE — final, no recount — then within tolerance the close
   * (the hand-over the caller's, which notes 116 lets them approve), beyond it
   * PENDING_APPROVAL for decide-variance and /close. tss_force_closed and the
   * reason stay on the session; SESSION_FORCE_CLOSE is journalled.
   */
  async forceClose(
    key: SessionKey,
    input: {
      reasonId: string;
      approverPin?: string | null;
      lines: TillCountLineInput[];
      floatLeft?: number | null;
      notes?: string | null;
    },
  ): Promise<TillForceClosePayload> {
    const caller = await this.context.caller();
    const peek = await this.peekSession(key);
    if (!FORCE_CLOSABLE.includes(peek.tssStatus as TillSessionStatus)) {
      throwTill(
        TillErrorCode.SESSION_NOT_OPEN,
        (peek.tssStatus as TillSessionStatus) === TillSessionStatus.PENDING_APPROVAL
          ? `Session ${peek.tssSessionNo} is counted and waits for its variance decision (sessions/decide-variance), then /close`
          : `Session ${peek.tssSessionNo} is ${peek.tssStatus}: only a live session is force-closed`,
        'tssId',
        { status: peek.tssStatus },
      );
    }
    const reason = await this.exceptionReason(this.prisma, {
      companyId: key.companyId,
      category: 'FORCE_CLOSE',
      reasonId: input.reasonId,
      notes: input.notes ?? null,
    });
    const { rule, verdict } = await this.exceptionApprover(peek, caller, {
      event: 'FORCE_CLOSE',
      requesterId: peek.tssOperatorId,
      pin: input.approverPin ?? null,
      onDate: isoDateOf(peek.tssBusinessDate),
    });

    const done = await this.prisma.$transaction(async (tx) => {
      const session = await this.lock(tx, key, [...FORCE_CLOSABLE]);
      const now = new Date();
      const tapId = await this.approval.record(tx, {
        companyId: session.tssCompanyId,
        branchId: session.tssBranchId,
        tenantId: session.tssTenantId,
        accYear: session.tssAccYear,
        event: 'FORCE_CLOSE',
        sessionId: session.tssId,
        counterId: session.tssCounterId,
        srcDocType: 'TILL_SESSION',
        srcDocId: session.tssId,
        srcRefno: session.tssSessionNo,
        amount: ZERO,
        rule,
        verdict,
        requestedBy: session.tssOperatorId,
        requestedOn: now,
        reasonId: reason.trsId,
        status: 'APPROVED',
        decidedBy: caller.userId,
        decidedOn: now,
        decidedDeviceId: caller.deviceId,
        decisionNote: input.notes?.trim() || reason.trsName,
        payload: { action: 'force-close', status: session.tssStatus },
      });
      const result = await this.forceCloseIn(tx, session, caller, {
        reasonId: reason.trsId,
        approvalId: tapId,
        lines: input.lines,
        floatLeft: input.floatLeft ?? null,
        notes: input.notes ?? null,
      });
      return { ...result, tapId };
    });
    return {
      outcome: done.outcome,
      tapId: done.tapId,
      tctId: done.tctId,
      session: await this.get(key),
    };
  }

  /**
   * The force close on a session already locked (OPEN / SUSPENDED /
   * COUNTING), under an approval already recorded — the route's FORCE_CLOSE,
   * or the day close's DAY_CLOSE_EXCEPTION (TillDayCloseService).
   */
  async forceCloseIn(
    tx: Tx,
    session: TillSession,
    caller: TillCaller,
    input: {
      reasonId: string;
      approvalId: string;
      lines: TillCountLineInput[];
      floatLeft: number | null;
      notes: string | null;
      /**
       * The day close's force close (notes 117 §2): a hand-over that would
       * wait for a supervisor's receipt (till.handover_receipt REQUIRED) is
       * received at once by the caller, on their own count — the supervisor
       * who counted the drawer is the one who would approve it, and the day
       * cannot close over cash still awaiting receipt.
       */
      receiveHandOver?: boolean;
    },
  ): Promise<{ outcome: 'CLOSED' | 'SENT_FOR_APPROVAL'; tctId: string }> {
    const reread = () =>
      tx.tillSession.findUniqueOrThrow({
        where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
      });
    if ((session.tssStatus as TillSessionStatus) !== TillSessionStatus.COUNTING) {
      await this.endBillingIn(tx, session, caller, { countPlace: 'CASH_OFFICE' });
    }
    await tx.tillSession.update({
      where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
      data: {
        tssForceClosed: true,
        tssForceReasonId: input.reasonId,
        tssCountPlace: 'CASH_OFFICE',
        tssModifiedOn: new Date(),
        tssModifiedBy: caller.actorName,
      },
    });
    const counted = await this.countIn(
      tx,
      await reread(),
      caller,
      { lines: input.lines, notes: input.notes },
      { forced: true },
    );
    const outcome =
      counted.outcome === TillCountOutcome.ACCEPTED ? 'CLOSED' : ('SENT_FOR_APPROVAL' as const);
    await this.logSessionEvent(tx, session, caller, TillEventCode.SESSION_FORCE_CLOSE, {
      reasonId: input.reasonId,
      approvalId: input.approvalId,
      countId: counted.tctId,
      outcome,
      cashierId: session.tssOperatorId,
    });
    if (outcome === 'CLOSED') {
      await this.closeIn(tx, await reread(), caller, {
        floatLeft: input.floatLeft,
        notes: input.notes,
      });
      if (input.receiveHandOver) {
        await this.receiveOwnHandOver(tx, await reread(), caller, counted.tctId);
      }
    }
    return { outcome, tctId: counted.tctId };
  }

  /** forceCloseIn's `receiveHandOver`: the session's AWAITING hand-over received as handed over. */
  private async receiveOwnHandOver(
    tx: Tx,
    session: TillSession,
    caller: TillCaller,
    countId: string,
  ): Promise<void> {
    const waiting = await tx.tillCashMovement.findMany({
      where: {
        tcmSessionId: session.tssId,
        tcmAccYear: session.tssAccYear,
        tcmIsDeleted: false,
        tcmStatus: 'POSTED',
        tcmKind: TillMovementKind.CLOSE_HANDOVER,
        tcmReceiptStatus: TillReceiptStatus.AWAITING,
      },
    });
    if (waiting.length === 0) {
      return;
    }
    const settings = await this.context.settings({
      companyId: session.tssCompanyId,
      branchId: session.tssBranchId,
    });
    const today = await businessDateNow(tx, settings.dayCutoff);
    const awaitingLedgerId = await this.ledger.roleLedger(
      tx,
      TILL_CASH_AWAITING_ROLE,
      session.tssCompanyId,
      session.tssBranchId,
    );
    for (const m of waiting) {
      const safe = await tx.tillSafe.findUniqueOrThrow({
        where: { tsfId: m.tcmSafeId! },
        select: { tsfId: true, tsfLedgerId: true, tsfName: true },
      });
      await this.posting.postReceive(tx, {
        movement: m,
        session: this.postingSession(session, isoDateOf(session.tssBusinessDate)),
        safe: { safeId: safe.tsfId, ledgerId: safe.tsfLedgerId, name: safe.tsfName },
        awaitingLedgerId,
        received: new Prisma.Decimal(m.tcmAmount),
        countId,
        on: { date: today, accYear: accYearOf(today) },
        caller,
        notes: 'Received on the supervisor’s own count at the day close (notes 117)',
      });
    }
  }

  /** A live session locked for a force close (the day close's, notes 117). */
  async lockForForce(tx: Tx, key: SessionKey): Promise<TillSession> {
    return this.lock(tx, key, [...FORCE_CLOSABLE]);
  }

  /**
   * Notes 117 §5 — a session closed by mistake goes back to COUNTING. Under
   * the SESSION_REOPEN rule (requester = its cashier), the caller's PIN, a
   * REOPEN reason. Refused while its business day is CLOSED, once its
   * hand-over has been received into the safe (notes 113/114), and while a
   * later session on the counter carries its float or the counter is busy.
   * The close's own vouchers are mirrored, never deleted: the hand-over voided
   * (its TDrp reversed) and every posted CLOSE-stage TVar REVERSED. The close
   * count no longer stands (as a RECOUNT, notes 112) and one more attempt is
   * granted; the Z number is kept for the next close.
   */
  async reopen(
    key: SessionKey,
    input: { reasonId: string; approverPin?: string | null; notes?: string | null },
  ): Promise<TillSessionReopenPayload> {
    const caller = await this.context.caller();
    const peek = await this.peekSession(key);
    await this.assertReopenable(this.prisma, peek);
    const reason = await this.exceptionReason(this.prisma, {
      companyId: key.companyId,
      category: 'REOPEN',
      reasonId: input.reasonId,
      notes: input.notes ?? null,
    });
    const { rule, verdict } = await this.exceptionApprover(peek, caller, {
      event: 'SESSION_REOPEN',
      requesterId: peek.tssOperatorId,
      pin: input.approverPin ?? null,
      onDate: isoDateOf(peek.tssBusinessDate),
    });
    const reasonText = input.notes?.trim()
      ? `${reason.trsName} — ${input.notes.trim()}`
      : reason.trsName;

    const done = await this.prisma.$transaction(async (tx) => {
      const session = await this.lock(tx, key, [TillSessionStatus.CLOSED]);
      await tx.$queryRaw`
        SELECT tcm_id FROM accounts.till_cash_movement
         WHERE tcm_session_id = ${session.tssId}::uuid AND tcm_acc_year = ${session.tssAccYear}::char(9)
           AND tcm_is_deleted = false AND tcm_kind = 'CLOSE_HANDOVER'
           FOR UPDATE`;
      await this.assertReopenable(tx, session);
      const now = new Date();
      const tapId = await this.approval.record(tx, {
        companyId: session.tssCompanyId,
        branchId: session.tssBranchId,
        tenantId: session.tssTenantId,
        accYear: session.tssAccYear,
        event: 'SESSION_REOPEN',
        sessionId: session.tssId,
        counterId: session.tssCounterId,
        srcDocType: 'TILL_SESSION',
        srcDocId: session.tssId,
        srcRefno: session.tssSessionNo,
        amount: ZERO,
        rule,
        verdict,
        requestedBy: session.tssOperatorId,
        requestedOn: now,
        reasonId: reason.trsId,
        status: 'APPROVED',
        decidedBy: caller.userId,
        decidedOn: now,
        decidedDeviceId: caller.deviceId,
        decisionNote: reasonText,
        payload: { action: 'reopen', zNo: session.tssZNo },
      });
      const posting = this.postingSession(session, isoDateOf(session.tssBusinessDate));
      const reversals: string[] = [];

      // the hand-over: voided, its TDrp mirrored
      const handOvers = await tx.tillCashMovement.findMany({
        where: {
          tcmSessionId: session.tssId,
          tcmAccYear: session.tssAccYear,
          tcmIsDeleted: false,
          tcmStatus: 'POSTED',
          tcmKind: TillMovementKind.CLOSE_HANDOVER,
        },
      });
      for (const m of handOvers) {
        const rev = await this.posting.voidMovement(tx, {
          movement: m,
          session: posting,
          reasonId: reason.trsId,
          reasonText: `session reopened: ${reasonText}`,
          caller,
          approvalId: tapId,
        });
        if (rev) {
          reversals.push(rev);
        }
      }
      // the close's TVar: REVERSED
      const posted = await tx.tillVariance.findMany({
        where: {
          tvrSessionId: session.tssId,
          tvrAccYear: session.tssAccYear,
          tvrIsDeleted: false,
          tvrStage: TillVarianceStage.CLOSE,
          tvrStatus: 'POSTED',
        },
      });
      for (const v of posted) {
        const rev = await this.posting.reverseVariance(tx, {
          variance: v,
          reasonText: `session ${session.tssSessionNo} reopened: ${reasonText}`,
          caller,
        });
        if (rev) {
          reversals.push(rev);
        }
      }

      await tx.tillSession.update({
        where: { tssId_tssAccYear: { tssId: session.tssId, tssAccYear: session.tssAccYear } },
        data: {
          tssStatus: TillSessionStatus.COUNTING,
          tssClosedOn: null,
          tssClosedBy: null,
          tssCloseCountId: null,
          tssCountedOn: null,
          tssCountedBy: null,
          tssWitnessBy: null,
          tssCashCounted: ZERO,
          tssNoncashCounted: ZERO,
          tssHandedOver: ZERO,
          tssFloatLeft: ZERO,
          tssCloseApprovalId: null,
          tssReopenCount: { increment: 1 },
          tssRecountsGranted: { increment: 1 },
          tssVarianceStatus: (await this.hasAnyPending(tx, session))
            ? TillSessionVarianceStatus.PENDING
            : TillSessionVarianceStatus.NONE,
          tssModifiedOn: now,
          tssModifiedBy: caller.actorName,
        },
      });
      await this.logSessionEvent(tx, session, caller, TillEventCode.SESSION_REOPEN, {
        reasonId: reason.trsId,
        approvalId: tapId,
        zNo: session.tssZNo,
        reopenCount: session.tssReopenCount + 1,
        reversalVoucherIds: reversals,
      });
      return { tapId, reversals };
    });
    return {
      tapId: done.tapId,
      reversalVoucherIds: done.reversals,
      session: await this.get(key),
    };
  }

  /** The refusals of a reopen, checked before the approver and again under the locks. */
  private async assertReopenable(client: Client, session: TillSession): Promise<void> {
    if ((session.tssStatus as TillSessionStatus) !== TillSessionStatus.CLOSED) {
      throwTill(
        TillErrorCode.SESSION_NOT_OPEN,
        `Session ${session.tssSessionNo} is ${session.tssStatus}: only a CLOSED session is reopened`,
        'tssId',
        { status: session.tssStatus },
      );
    }
    const day = await client.tillBusinessDay.findUnique({
      where: { tbdId_tbdAccYear: { tbdId: session.tssDayId, tbdAccYear: session.tssAccYear } },
      select: { tbdStatus: true, tbdBusinessDate: true },
    });
    if ((day?.tbdStatus as TillDayStatus | undefined) === TillDayStatus.CLOSED) {
      throwTill(
        TillErrorCode.DAY_CLOSED,
        `Business day ${isoDateOf(day!.tbdBusinessDate)} is closed: reopen the day first (days/reopen)`,
        'tssId',
        { businessDate: isoDateOf(day!.tbdBusinessDate) },
      );
    }
    const received = await client.tillCashMovement.findFirst({
      where: {
        tcmSessionId: session.tssId,
        tcmAccYear: session.tssAccYear,
        tcmIsDeleted: false,
        tcmStatus: 'POSTED',
        tcmKind: TillMovementKind.CLOSE_HANDOVER,
        tcmReceiptStatus: TillReceiptStatus.RECEIVED,
      },
      select: { tcmDocNo: true, tcmReceivedBy: true, tcmReceivedOn: true },
    });
    if (received) {
      throwTill(
        TillErrorCode.CASH_ALREADY_APPROVED,
        `Session ${session.tssSessionNo}'s cash (${received.tcmDocNo}) is already approved into the safe: undoing that receipt is a safe matter, so the session stays closed`,
        'tssId',
        {
          receivedBy: received.tcmReceivedBy ?? '',
          receivedOn: received.tcmReceivedOn?.toISOString() ?? '',
        },
      );
    }
    const next = await client.tillSession.findFirst({
      where: {
        tssIsDeleted: false,
        tssStatus: { not: TillSessionStatus.VOIDED },
        OR: [
          { tssPrevSessionId: session.tssId },
          {
            tssCounterId: session.tssCounterId,
            tssAccYear: session.tssAccYear,
            tssStatus: { in: [...LIVE_SESSION_STATUSES] },
          },
        ],
      },
      select: { tssSessionNo: true, tssStatus: true, tssPrevSessionId: true },
    });
    if (next) {
      throwTill(
        TillErrorCode.REOPEN_BLOCKED,
        next.tssPrevSessionId === session.tssId
          ? `Session ${next.tssSessionNo} opened on the float ${session.tssSessionNo} left: it cannot be reopened under it`
          : `Session ${next.tssSessionNo} is ${next.tssStatus} on the same counter: close it first`,
        'tssId',
        { sessionNo: next.tssSessionNo, status: next.tssStatus },
      );
    }
  }

  /**
   * Notes 117 §6 — a supervisor's mid-shift reading of a live session: the
   * sessions/expected payload, numbered (the session's X_REPORT events) and
   * journalled. The controller refuses the session's own cashier, as
   * /expected does.
   */
  async xReport(key: SessionKey): Promise<TillXReportPayload> {
    const caller = await this.context.caller();
    const read = await this.prisma.$transaction(async (tx) => {
      const session = await this.lock(tx, key, [
        TillSessionStatus.OPEN,
        TillSessionStatus.SUSPENDED,
        TillSessionStatus.COUNTING,
        TillSessionStatus.PENDING_APPROVAL,
      ]);
      const [prior] = await tx.$queryRaw<{ n: number }[]>`
        SELECT count(*)::int AS n FROM accounts.till_event
         WHERE tev_session_id = ${session.tssId}::uuid
           AND tev_acc_year = ${session.tssAccYear}::char(9)
           AND tev_event_code = ${TillEventCode.X_REPORT}
           AND tev_payload ? 'xNo'`;
      // Only the server's own X reads are numbered: a device may still report
      // one it printed itself through events/batch (CLIENT_EVENT_CODES).
      const xNo = (prior?.n ?? 0) + 1;
      const readOn = new Date();
      await this.logSessionEvent(tx, session, caller, TillEventCode.X_REPORT, {
        xNo,
        readOn: readOn.toISOString(),
      });
      return { xNo, readOn };
    });
    return {
      ...(await this.getWithExpected(key)),
      xNo: read.xNo,
      xReadOn: read.readOn.toISOString(),
    };
  }

  /**
   * An exception's reason (notes 117): active, of the category, the
   * company's or a shipped one; a reason that needs a note needs `notes`.
   */
  async exceptionReason(
    client: Client,
    input: { companyId: string; category: string; reasonId: string | null; notes: string | null },
  ): Promise<TillReason> {
    const reason = input.reasonId
      ? await client.tillReason.findFirst({
          where: {
            trsId: input.reasonId,
            trsCategory: input.category,
            trsIsDeleted: false,
            trsIsActive: true,
            OR: [{ trsCompanyId: null }, { trsCompanyId: input.companyId }],
          },
        })
      : null;
    if (!reason) {
      throwTill(
        TillErrorCode.REASON_INVALID,
        `Name an active ${input.category} reason`,
        'reasonId',
        { category: input.category },
      );
    }
    if (reason.trsNeedsNote && !input.notes?.trim()) {
      throwTill(TillErrorCode.REASON_INVALID, `“${reason.trsName}” needs a note`, 'notes');
    }
    return reason;
  }

  /**
   * An exception's approver (notes 117), as decide-variance judges one: the
   * event's rule, assertApprover with the caller as the approver, before any
   * write so a wrong PIN is journalled (PIN_FAIL on the session).
   */
  private async exceptionApprover(
    session: TillSession,
    caller: TillCaller,
    ask: { event: string; requesterId: string; pin: string | null; onDate: string },
  ) {
    const rule = await this.approval.ruleOrDefault(this.prisma, {
      companyId: session.tssCompanyId,
      branchId: session.tssBranchId,
      event: ask.event,
      onDate: ask.onDate,
    });
    try {
      const verdict = await this.approval.assertApprover(this.prisma, {
        companyId: session.tssCompanyId,
        branchId: session.tssBranchId,
        event: ask.event,
        amount: ZERO,
        rule,
        approverId: caller.userId,
        requesterId: ask.requesterId,
        pin: ask.pin,
      });
      return { rule, verdict };
    } catch (error: unknown) {
      if (ask.pin?.trim() && tillErrorCodeOf(error) === TillErrorCode.APPROVER_PIN) {
        await this.events.log(this.prisma, {
          companyId: session.tssCompanyId,
          branchId: session.tssBranchId,
          accYear: session.tssAccYear,
          code: TillEventCode.PIN_FAIL,
          sessionId: session.tssId,
          dayId: session.tssDayId,
          counterId: session.tssCounterId,
          deviceId: caller.deviceId ?? session.tssDeviceId,
          userId: caller.userId,
          srcRefno: session.tssSessionNo,
          payload: { action: ask.event.toLowerCase(), event: ask.event },
        });
      }
      throw error;
    }
  }

  /** The session read unlocked, for checks made before the transaction. */
  private async peekSession(key: SessionKey): Promise<TillSession> {
    const session = await this.prisma.tillSession.findFirst({
      where: {
        tssId: key.tssId,
        tssAccYear: key.accYear,
        tssCompanyId: key.companyId,
        tssBranchId: key.branchId,
        tssIsDeleted: false,
      },
    });
    if (!session) {
      throwTillNotFound(TillErrorCode.SESSION_NOT_FOUND, 'Till session', 'tssId', key.tssId);
    }
    return session;
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  The money paths' check (§7.4)
  // ═════════════════════════════════════════════════════════════════════════

  /**
   * The session a money-moving post on this device must carry, or null when
   * the till does not govern this device.
   *
   * The till governs a device that HOLDS a live session (tss_device_id — a
   * counter it picked, plan-till-counter-claim §2.2), and one LINKED to an
   * active counter (till_counter.tcn_device_id) that requires a session while
   * till.require_session holds for it. Phase 1 rollout rule: every other
   * device — the back office, the web, and every till that has not been set
   * up yet — posts as it did before: whatever session id the client sent is
   * passed through untouched (today's client sends a random uuid per app run,
   * §4, which matches no session and must not start failing bills).
   *
   * On a governed device: the session named (or, if none is named, the
   * device's live one, else the linked counter's) must be OPEN, in this
   * company and branch, on this device (§3.1), and the caller's own.
   */
  async resolveForMoney(
    client: Tx | PrismaService,
    scope: {
      companyId: string;
      branchId: string;
      sessionId: string | null | undefined;
      field: string;
      /**
       * When the document was made — a bill's own datetime. A bill made while
       * its session was live but reaching the server after the session
       * stopped billing (an offline till) is a LATE ARRIVAL: accepted, never
       * refused — the sale happened — and logged (REV 2 §2.6). It also judges
       * the business-day cut-off (§2.7). Left out = now.
       */
      docTime?: Date | null;
      /**
       * When the document REACHED this server (a bill's sb_created_on). A late
       * arrival made before billing stopped must also have arrived after it —
       * a draft that sat on the server while the session was live and is
       * posted after the end is not late, it is late to the drawer.
       */
      arrivedAt?: Date | null;
      /** Only a bill may arrive late; any other document into a closed session is refused. */
      lateArrivalOk?: boolean;
      /**
       * No session on a governed device is not a refusal: the document moves
       * no drawer money (48 §3.1 — a receipt or payment with no CASH tender).
       * A live session is still stamped on it.
       */
      optional?: boolean;
      /**
       * The document brings money INTO the drawer (a bill, a receipt): refused
       * while the drawer is over the counter's block limit — "billing stops
       * until a pickup" (§8 S2). A refund or a payment takes cash OUT and is
       * never blocked by it.
       */
      cashIn?: boolean;
      /**
       * The CASH the document pays OUT of the drawer (a payment, an expense, a
       * refund): under till.cash_out_over_expected = REFUSE it may not exceed
       * the drawer's expected cash (notes 122 §5, TILL_CASH_SHORT_IN_DRAWER).
       */
      cashOut?: Prisma.Decimal | null;
    },
  ): Promise<LiveSessionRef | null> {
    const caller = await this.context.caller(client);
    if (!caller.deviceId) {
      return null;
    }
    const limits = {
      tcnId: true,
      tcnRequiresSession: true,
      tcnCashAlertLimit: true,
      tcnCashBlockLimit: true,
    } as const;
    // The session this device holds: the drawer it picked, linked or not —
    // counted and waiting for an approver included (notes 122 §1: an
    // unlinked till whose session was PENDING_APPROVAL took cash with none).
    const held = await client.tillSession.findFirst({
      where: {
        tssDeviceId: caller.deviceId,
        tssCompanyId: scope.companyId,
        tssBranchId: scope.branchId,
        tssIsDeleted: false,
        tssStatus: { in: HOLDING_SESSION_STATUSES as TillSessionStatus[] },
      },
      orderBy: { tssOpenedOn: 'desc' },
    });
    const counter = held
      ? await client.tillCounter.findUniqueOrThrow({
          where: { tcnId: held.tssCounterId },
          select: limits,
        })
      : await client.tillCounter.findFirst({
          where: {
            tcnDeviceId: caller.deviceId,
            tcnCompanyId: scope.companyId,
            tcnBranchId: scope.branchId,
            tcnIsDeleted: false,
            tcnIsActive: true,
          },
          select: limits,
        });
    // The session the document names, when it IS a till session (today's
    // random client uuid, or a login session id, names nothing).
    const named =
      scope.sessionId && isUuidLike(scope.sessionId)
        ? await client.tillSession.findFirst({
            where: { tssId: scope.sessionId, tssIsDeleted: false },
          })
        : null;
    let settings: TillSettings | null = null;
    const settingsHere = async () =>
      (settings ??= await this.context.settings({
        companyId: scope.companyId,
        branchId: scope.branchId,
        deviceId: caller.deviceId,
        userId: caller.userId,
      }));
    const governed =
      !!held || (!!counter && counter.tcnRequiresSession && (await settingsHere()).requireSession);
    // A device the till does not govern posts as before — unless a document
    // that moves drawer money names a real till session: that one is judged
    // like any other (notes 122 §1), so cash never lands in a drawer that is
    // no longer taking money.
    if (!governed && (!named || scope.optional)) {
      return null;
    }

    // The session named; else the device's own; else the linked counter's —
    // which, run from another device, is refused by assertLive (§3.1).
    const session =
      named ??
      held ??
      (counter
        ? await client.tillSession.findFirst({
            where: {
              tssCounterId: counter.tcnId,
              tssIsDeleted: false,
              tssStatus: { in: LIVE_SESSION_STATUSES as TillSessionStatus[] },
            },
            orderBy: { tssOpenedOn: 'desc' },
          })
        : null);
    if (!session) {
      if (scope.optional) {
        return null;
      }
      throwTill(
        TillErrorCode.SESSION_REQUIRED,
        'This counter has no open till session: open one (Open Till) before taking money',
        scope.field,
      );
    }
    if (
      scope.optional &&
      !named &&
      (session.tssStatus as TillSessionStatus) !== TillSessionStatus.OPEN
    ) {
      // A document that moves no drawer money needs no session (48 §3.1): the
      // device's drawer being counted is no reason to refuse it.
      return null;
    }
    const status = session.tssStatus as TillSessionStatus;
    if (named && status !== TillSessionStatus.OPEN && status !== TillSessionStatus.SUSPENDED) {
      // Billing had stopped (COUNTING, PENDING_APPROVAL, CLOSED, VOIDED).
      const stoppedAt = session.tssBillingEndedOn ?? session.tssClosedOn;
      const late =
        scope.lateArrivalOk === true &&
        status !== TillSessionStatus.VOIDED &&
        !!scope.docTime &&
        !!scope.arrivedAt &&
        !!stoppedAt &&
        scope.docTime.getTime() <= stoppedAt.getTime() &&
        scope.arrivedAt.getTime() > stoppedAt.getTime();
      if (late) {
        const ref = this.assertOwnedHere(session, {
          ...scope,
          userId: caller.userId,
          deviceId: caller.deviceId,
        });
        await this.events.log(client, {
          companyId: session.tssCompanyId,
          branchId: session.tssBranchId,
          accYear: session.tssAccYear,
          code: TillEventCode.LATE_ARRIVAL,
          sessionId: session.tssId,
          dayId: session.tssDayId,
          counterId: session.tssCounterId,
          deviceId: caller.deviceId,
          userId: caller.userId,
          payload: {
            status,
            docTime: scope.docTime!.toISOString(),
            billingStoppedAt: stoppedAt.toISOString(),
          },
        });
        return ref;
      }
      if (status === TillSessionStatus.CLOSED) {
        throwTill(
          TillErrorCode.SESSION_CLOSED,
          `Session ${session.tssSessionNo} is closed: money moves in the session that is open now`,
          scope.field,
          { sessionNo: session.tssSessionNo },
        );
      }
    }
    const ref = this.assertLive(session, {
      ...scope,
      userId: caller.userId,
      deviceId: caller.deviceId,
    });
    // REV 2 §2.7 — past the business-day cut-off a session bills no more: it is
    // ended and counted (or force-closed), and the next bill needs a session on
    // the new business date. Logged outside the refused transaction.
    const { dayCutoff, cashOutOverExpected } = await settingsHere();
    const today = scope.docTime
      ? await businessDateAt(client, scope.docTime, dayCutoff)
      : await businessDateNow(client, dayCutoff);
    if (today !== ref.businessDate) {
      await this.events.log(this.prisma, {
        companyId: session.tssCompanyId,
        branchId: session.tssBranchId,
        accYear: session.tssAccYear,
        code: TillEventCode.SESSION_DAY_ENDED,
        sessionId: session.tssId,
        dayId: session.tssDayId,
        counterId: session.tssCounterId,
        deviceId: caller.deviceId,
        userId: caller.userId,
        payload: {
          sessionDate: ref.businessDate,
          businessDateNow: today,
          cutoff: dayCutoff,
        },
      });
      throwTill(
        TillErrorCode.SESSION_DAY_ENDED,
        `Session ${session.tssSessionNo} belongs to business date ${ref.businessDate}; it is now ${today} ` +
          `(cut-off ${dayCutoff}). End and count it, then open a session for today.`,
        scope.field,
        { sessionDate: ref.businessDate, businessDate: today },
      );
    }
    // The limits are the drawer's: the session's counter.
    const drawer =
      session.tssCounterId === counter?.tcnId
        ? counter
        : await client.tillCounter.findUniqueOrThrow({
            where: { tcnId: session.tssCounterId },
            select: limits,
          });
    if (scope.cashIn && dec(drawer.tcnCashBlockLimit).greaterThan(0)) {
      const cash = await this.cashState(client, session, drawer);
      if (cash.state === 'BLOCKED') {
        throwTill(
          TillErrorCode.CASH_BLOCKED,
          `The drawer is over its block limit (${num(dec(drawer.tcnCashBlockLimit))}): a pickup or a drop first`,
          scope.field,
          { blockLimit: num(dec(drawer.tcnCashBlockLimit)), event: 'CASH_LIMIT_OVERRIDE' },
        );
      }
    }
    // Notes 122 §5 — cash paid out never takes the drawer below nothing. The
    // expectation counts POSTED documents only, so this one is not in it yet.
    // The figure itself stays out of the refusal: a blind cashier never sees it.
    const cashOut = dec(scope.cashOut);
    if (cashOut.greaterThan(0) && cashOutOverExpected === 'REFUSE') {
      const cash = await this.cashState(client, session, drawer);
      if (cashOut.greaterThan(cash.cash)) {
        throwTill(
          TillErrorCode.CASH_SHORT_IN_DRAWER,
          `The drawer does not hold ${num(cashOut)} in cash: pay less in cash, top the drawer up first, ` +
            'or pay by bank (till.cash_out_over_expected = REFUSE)',
          scope.field,
          { sessionNo: session.tssSessionNo, cashOut: num(cashOut) },
        );
      }
    }
    return ref;
  }

  /**
   * How full the drawer is against the counter's limits (§8 S2 — "a gauge
   * against the alert limit, never the figure"): NORMAL / ALERT ("pickup
   * due") / BLOCKED (billing stops), and a 0–4 gauge in quarters of the alert
   * limit. The cash itself is the expectation's cash row, the server's own.
   */
  async cashState(
    client: Tx | PrismaService,
    session: TillSession,
    counter?: { tcnCashAlertLimit: Prisma.Decimal; tcnCashBlockLimit: Prisma.Decimal },
  ): Promise<{
    state: 'NORMAL' | 'ALERT' | 'BLOCKED';
    gauge: number | null;
    alertLimit: number;
    blockLimit: number;
    cash: Prisma.Decimal;
  }> {
    const limits =
      counter ??
      (await client.tillCounter.findUniqueOrThrow({
        where: { tcnId: session.tssCounterId },
        select: { tcnCashAlertLimit: true, tcnCashBlockLimit: true },
      }));
    const alert = dec(limits.tcnCashAlertLimit);
    const block = dec(limits.tcnCashBlockLimit);
    const expectations = await this.ledger.expected(client, this.expectationSession(session));
    const cash = expectations.find((e) => e.tenderTypeId === CASH_TENDER_TYPE_ID)?.expected ?? ZERO;
    const state =
      block.greaterThan(0) && cash.greaterThanOrEqualTo(block)
        ? 'BLOCKED'
        : alert.greaterThan(0) && cash.greaterThanOrEqualTo(alert)
          ? 'ALERT'
          : 'NORMAL';
    const gauge = alert.greaterThan(0)
      ? Math.max(0, Math.min(4, Math.floor(cash.dividedBy(alert).times(4).toNumber())))
      : null;
    return { state, gauge, alertLimit: num(alert), blockLimit: num(block), cash };
  }

  /**
   * Re-point a money document's live tender rows at the session the money
   * moved in (D7 — a draft saved earlier, or under today's random client
   * session uuid, is posted in THIS drawer). Returns how many rows moved.
   */
  async stampTenderRows(
    tx: Tx,
    ref: LiveSessionRef,
    doc: { srcDocType: string; srcDocId: string; accYear: string },
    actorName: string,
  ): Promise<number> {
    return tx.$executeRaw`
      UPDATE accounts.acc_tender_detail
         SET td_session_id  = ${ref.tssId}::uuid,
             td_modified_on = now(),
             td_modified_by = ${actorName}
       WHERE td_src_doc_type = ${doc.srcDocType}
         AND td_src_doc_id   = ${doc.srcDocId}::uuid
         AND td_acc_year     = ${doc.accYear}::char(9)
         AND td_is_deleted   = false
         AND td_is_voided    = false
         AND td_session_id IS DISTINCT FROM ${ref.tssId}::uuid`;
  }

  /**
   * A money VOUCHER (receipt, payment — 48: they join the session) and its
   * tender rows carry the session the money moved in. The header object is
   * the caller's to update in place; this writes the rows.
   */
  async stampVoucher(
    tx: Tx,
    ref: LiveSessionRef,
    doc: { voucherId: string; accYear: string; srcDocType: string },
    actorName: string,
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE accounts.acc_voucher_header
         SET avh_session_id  = ${ref.tssId}::uuid,
             avh_modified_on = now(),
             avh_modified_by = ${actorName}
       WHERE avh_voucher_id = ${doc.voucherId}::uuid
         AND avh_acc_year   = ${doc.accYear}::char(9)
         AND avh_session_id IS DISTINCT FROM ${ref.tssId}::uuid`;
    await this.stampTenderRows(
      tx,
      ref,
      { srcDocType: doc.srcDocType, srcDocId: doc.voucherId, accYear: doc.accYear },
      actorName,
    );
  }

  /**
   * A receipt, payment or expense voucher about to post (plan-till-receipt-
   * payment-expense §2.3 / §3): which drawer its cash moves through.
   *
   *   · till.money_docs_in_session off for the device → nothing changes;
   *   · a device holding a live session (or governed by its counter) → that
   *     session, stamped on the document; CASH with no session is
   *     TILL_SESSION_REQUIRED, a document with no CASH needs none;
   *   · a back-office device in a branch that runs a till (an active counter
   *     needing a session) with CASH → till.backoffice_cash_from: SAFE puts the
   *     cash on the branch's default safe (`cashLedgerId`, so the safe book
   *     shows it and the till cash ledger never moves outside a session);
   *     REFUSE is TILL_SESSION_REQUIRED;
   *   · a branch with no till → nothing changes (the rollout rule).
   */
  async routeMoneyDoc(
    client: Tx | PrismaService,
    scope: {
      companyId: string;
      branchId: string;
      sessionId: string | null | undefined;
      field: string;
      /** Any tender row of the document is CASH (ttm_type_id 1). */
      hasCash: boolean;
      /** A receipt: money INTO the drawer, so the block limit applies. */
      cashIn?: boolean;
      /** The CASH the document pays out of the drawer (notes 122 §5). */
      cashOut?: Prisma.Decimal | null;
    },
  ): Promise<{
    ref: LiveSessionRef | null;
    /** The ledger the CASH rows post to instead of the tender's own: the default safe's. */
    cashLedgerId: string | null;
    safeName: string | null;
  }> {
    const none = { ref: null, cashLedgerId: null, safeName: null };
    const caller = await this.context.caller(client);
    const settings = await this.context.settings({
      companyId: scope.companyId,
      branchId: scope.branchId,
      deviceId: caller.deviceId,
      userId: caller.userId,
    });
    if (!settings.moneyDocsInSession) {
      return none;
    }
    // Notes 126 §2: a call with no device id is a BACK-OFFICE call — its cash
    // comes from the safe (or is refused under REFUSE) — never a pass.
    const ref = caller.deviceId
      ? await this.resolveForMoney(client, {
          companyId: scope.companyId,
          branchId: scope.branchId,
          sessionId: scope.sessionId,
          field: scope.field,
          optional: !scope.hasCash,
          cashIn: scope.cashIn,
          cashOut: scope.cashOut,
        })
      : null;
    if (ref || !scope.hasCash) {
      return { ...none, ref };
    }
    const tillHere = await client.tillCounter.findFirst({
      where: {
        tcnCompanyId: scope.companyId,
        tcnBranchId: scope.branchId,
        tcnIsDeleted: false,
        tcnIsActive: true,
        tcnRequiresSession: true,
      },
      select: { tcnId: true },
    });
    if (!tillHere) {
      return none;
    }
    if (settings.backofficeCashFrom === 'REFUSE') {
      throwTill(
        TillErrorCode.SESSION_REQUIRED,
        'This device is not a till, and this branch takes cash only through a till session ' +
          '(till.backoffice_cash_from = REFUSE): post it on a till, or pay by bank',
        scope.field,
      );
    }
    const safe = await this.ledger.safeFor(client as Tx, {
      companyId: scope.companyId,
      branchId: scope.branchId,
      counterSafeId: null,
    });
    if (!safe) {
      throwTill(
        TillErrorCode.SAFE_MISSING,
        'Cash on a back-office device comes from the branch safe, and this branch has none (Till Masters, menu 275)',
        scope.field,
      );
    }
    return { ref: null, cashLedgerId: safe.ledgerId, safeName: safe.name };
  }

  /**
   * routeMoneyDoc's SAFE answer, written: the document's CASH tender rows name
   * the safe's ledger, so the safe book (and anything reading the rows) shows
   * where the cash really came from. The caller posts its CASH legs there too.
   */
  async routeCashToLedger(
    tx: Tx,
    doc: { srcDocType: string; srcDocId: string; accYear: string; ledgerId: string; actor: string },
  ): Promise<void> {
    await tx.$executeRaw`
      UPDATE accounts.acc_tender_detail
         SET td_tender_ledger_id = ${doc.ledgerId}::uuid,
             td_settle_ledger_id = NULL,
             td_modified_on      = now(),
             td_modified_by      = ${doc.actor}
       WHERE td_src_doc_type   = ${doc.srcDocType}
         AND td_src_doc_id     = ${doc.srcDocId}::uuid
         AND td_acc_year       = ${doc.accYear}::char(9)
         AND td_tender_type_id = ${CASH_TENDER_TYPE_ID}::int
         AND td_is_deleted     = false
         AND td_is_voided      = false`;
  }

  /**
   * 48 §2.3 — a receipt, payment or expense in a till session is cancelled only
   * while that session still takes money (OPEN, SUSPENDED): its cash really
   * moved, and a counted drawer is not changed after the fact. After that it is
   * corrected by a new document or an accounts journal. TILL_SESSION_CLOSED.
   */
  async assertMoneyDocCancellable(
    client: Tx | PrismaService,
    doc: { sessionId: string | null; field: string },
  ): Promise<void> {
    if (!doc.sessionId || !isUuidLike(doc.sessionId)) {
      return;
    }
    const session = await client.tillSession.findFirst({
      where: { tssId: doc.sessionId, tssIsDeleted: false },
      select: { tssSessionNo: true, tssStatus: true },
    });
    if (!session || MOVABLE.includes(session.tssStatus as TillSessionStatus)) {
      return;
    }
    throwTill(
      TillErrorCode.SESSION_CLOSED,
      `This document moved money in till session ${session.tssSessionNo}, which is ${session.tssStatus}: ` +
        'correct it with a new document or an accounts journal',
      doc.field,
      { sessionNo: session.tssSessionNo, status: session.tssStatus },
    );
  }

  /**
   * RECEIPT_POSTED / PAYMENT_POSTED / EXPENSE_POSTED / MONEY_DOC_CANCELLED / RETENDER in the
   * session's journal. A session id that names no till session (an ungoverned device's random
   * uuid) logs nothing.
   */
  async logMoneyDoc(
    tx: Tx,
    doc: {
      sessionId: string;
      code:
        | TillEventCode.RECEIPT_POSTED
        | TillEventCode.PAYMENT_POSTED
        | TillEventCode.EXPENSE_POSTED
        | TillEventCode.MONEY_DOC_CANCELLED
        | TillEventCode.RETENDER;
      srcDocType: 'RECEIPT' | 'PAYMENT' | 'EXPENSE' | 'SALE_BILL';
      srcDocId: string;
      srcRefno: string | null;
      amount: Prisma.Decimal | number;
      payload?: Prisma.InputJsonValue;
    },
  ): Promise<void> {
    const session = await tx.tillSession.findFirst({
      where: { tssId: doc.sessionId, tssIsDeleted: false },
    });
    if (!session) {
      return;
    }
    const caller = await this.context.caller(tx);
    await this.events.log(tx, {
      companyId: session.tssCompanyId,
      branchId: session.tssBranchId,
      accYear: session.tssAccYear,
      code: doc.code,
      sessionId: session.tssId,
      dayId: session.tssDayId,
      counterId: session.tssCounterId,
      deviceId: caller.deviceId,
      userId: caller.userId,
      srcDocType: doc.srcDocType,
      srcDocId: doc.srcDocId,
      srcRefno: doc.srcRefno,
      amount: new Prisma.Decimal(doc.amount),
      payload: doc.payload,
    });
  }

  /**
   * 48 §2.2, widened by notes 126 §2 — in a branch that runs a till, a journal
   * or contra never has a leg on the till's own cash: the till cash ledger, a
   * safe's, Till cash awaiting receipt or Cash in transit (TILL_CASH_LEDGER_DIRECT),
   * from ANY device or none. That cash moves only through a till movement or
   * the Cash Office (pickup, drop, remittance), so the safe book and the books
   * move together. A branch with no till posts as before (the rollout rule).
   */
  async assertNoTillCashLeg(
    client: Tx | PrismaService,
    scope: { companyId: string; branchId: string; ledgerIds: readonly string[]; field: string },
  ): Promise<void> {
    if (scope.ledgerIds.length === 0) {
      return;
    }
    const tillHere = await client.tillCounter.findFirst({
      where: {
        tcnCompanyId: scope.companyId,
        tcnBranchId: scope.branchId,
        tcnIsDeleted: false,
        tcnIsActive: true,
        tcnRequiresSession: true,
      },
      select: { tcnId: true },
    });
    if (!tillHere) {
      return;
    }
    const guarded = new Map<string, string>();
    const cash = await this.ledger.tillCashTender(client as Tx, scope.companyId, scope.branchId);
    guarded.set(cash.ledgerId, 'the till cash ledger');
    const safes = await client.tillSafe.findMany({
      where: {
        tsfCompanyId: scope.companyId,
        tsfBranchId: scope.branchId,
        tsfIsDeleted: false,
        tsfIsActive: true,
      },
      select: { tsfLedgerId: true, tsfName: true },
    });
    for (const safe of safes) {
      guarded.set(safe.tsfLedgerId, `safe ${safe.tsfName}'s ledger`);
    }
    const roles = await resolveRoleLedgers(
      client as Tx,
      [{ role: TILL_CASH_AWAITING_ROLE }, { role: CASH_IN_TRANSIT_ROLE }],
      { companyId: scope.companyId, branchId: scope.branchId, where: 'till' },
    );
    for (const hit of roles.values()) {
      if (hit) {
        guarded.set(hit.ledgerId, `${hit.ledgerName ?? 'the till'} ledger`);
      }
    }
    const touched = scope.ledgerIds.find((id) => guarded.has(id));
    if (touched) {
      throwTill(
        TillErrorCode.CASH_LEDGER_DIRECT,
        `This branch runs a till: ${guarded.get(touched)} moves only through a till movement or the Cash ` +
          'Office (pickup, drop, remittance), never a journal or contra',
        scope.field,
      );
    }
  }

  /**
   * D7 / §5.5: a document that took CASH in a session whose drawer has been
   * counted (COUNTING, PENDING_APPROVAL, CLOSED) is not cancelled — the cash
   * it took was counted, and a cancel would change a counted drawer after the
   * fact. A sale return takes the cash out of TODAY's drawer instead. A
   * non-cash document, or one whose session id names no till session (today's
   * random client uuid), is not the till's business.
   */
  async assertCancellable(
    client: Tx | PrismaService,
    doc: {
      sessionId: string | null;
      srcDocType: string;
      srcDocId: string;
      accYear: string;
      field: string;
    },
  ): Promise<void> {
    const session = await this.countedSession(client, doc.sessionId);
    if (!session) {
      return;
    }
    const [cash] = await client.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM accounts.acc_tender_detail
       WHERE td_src_doc_type = ${doc.srcDocType}
         AND td_src_doc_id   = ${doc.srcDocId}::uuid
         AND td_acc_year     = ${doc.accYear}::char(9)
         AND td_tender_type_id = ${CASH_TENDER_TYPE_ID}::int
         AND td_is_deleted = false
         AND td_is_voided  = false`;
    if ((cash?.n ?? 0) > 0) {
      throwTill(
        TillErrorCode.SESSION_CLOSED_USE_RETURN,
        `This document took cash in till session ${session.tssSessionNo}, which is ${session.tssStatus}: ` +
          'do a sale return, so the cash leaves today’s drawer',
        doc.field,
        { sessionNo: session.tssSessionNo, status: session.tssStatus },
      );
    }
  }

  /**
   * A re-tender books its new rows in TODAY's drawer. Cash kept from a counted session went
   * out with that session's count, so booking it again makes the live drawer expect money it
   * never took. Changing ALL of that cash to another tender stays allowed.
   */
  async assertCashNotKept(
    client: Tx | PrismaService,
    sessionId: string | null,
    field: string,
  ): Promise<void> {
    const session = await this.countedSession(client, sessionId);
    if (session) {
      throwTill(
        TillErrorCode.SESSION_CLOSED_USE_RETURN,
        `This bill took cash in till session ${session.tssSessionNo}, which is ${session.tssStatus}: ` +
          'part of it cannot stay as cash. Change the whole cash amount, or do a sale return',
        field,
        { sessionNo: session.tssSessionNo, status: session.tssStatus },
      );
    }
  }

  /** The session, when its drawer has been counted (or is being counted); null otherwise. */
  private async countedSession(
    client: Tx | PrismaService,
    sessionId: string | null,
  ): Promise<{ tssSessionNo: string; tssStatus: string } | null> {
    if (!sessionId || !isUuidLike(sessionId)) {
      return null;
    }
    const session = await client.tillSession.findFirst({
      where: { tssId: sessionId, tssIsDeleted: false },
      select: { tssSessionNo: true, tssStatus: true },
    });
    const counted = [
      TillSessionStatus.COUNTING,
      TillSessionStatus.PENDING_APPROVAL,
      TillSessionStatus.CLOSED,
    ].includes(session?.tssStatus as TillSessionStatus);
    return counted ? session : null;
  }

  /** A late arrival's check: this branch, this device, this cashier — whatever the status. */
  private assertOwnedHere(
    session: TillSession,
    scope: { companyId: string; branchId: string; userId: string; deviceId: string; field: string },
  ): LiveSessionRef {
    return this.assertLive({ ...session, tssStatus: TillSessionStatus.OPEN }, scope);
  }

  /** The §7.4 check itself, for a session row already in hand. */
  assertLive(
    session: TillSession,
    scope: { companyId: string; branchId: string; userId: string; deviceId: string; field: string },
  ): LiveSessionRef {
    if (session.tssCompanyId !== scope.companyId || session.tssBranchId !== scope.branchId) {
      throwTill(
        TillErrorCode.SESSION_NOT_FOUND,
        `Session ${session.tssSessionNo} belongs to another branch`,
        scope.field,
      );
    }
    if ((session.tssStatus as TillSessionStatus) !== TillSessionStatus.OPEN) {
      throwTill(
        TillErrorCode.SESSION_NOT_OPEN,
        `Session ${session.tssSessionNo} is ${session.tssStatus}: it takes no money`,
        scope.field,
        { status: session.tssStatus },
      );
    }
    if (session.tssDeviceId !== scope.deviceId) {
      throwTill(
        TillErrorCode.SESSION_WRONG_DEVICE,
        `Session ${session.tssSessionNo} was opened on another device; money posts only from it`,
        scope.field,
      );
    }
    if (session.tssOperatorId !== scope.userId) {
      throwTill(
        TillErrorCode.SESSION_NOT_YOURS,
        `Session ${session.tssSessionNo} belongs to another cashier`,
        scope.field,
      );
    }
    return {
      tssId: session.tssId,
      tssAccYear: session.tssAccYear,
      tssCounterId: session.tssCounterId,
      tssDeviceId: session.tssDeviceId,
      tssOperatorId: session.tssOperatorId,
      businessDate: isoDateOf(session.tssBusinessDate),
    };
  }

  // ═════════════════════════════════════════════════════════════════════════
  //  Internals
  // ═════════════════════════════════════════════════════════════════════════

  /** The login's device id, or TILL_DEVICE_REQUIRED: a session needs a registered device. */
  private requireDevice(caller: TillCaller): string {
    if (!caller.deviceId) {
      throwTill(
        TillErrorCode.DEVICE_REQUIRED,
        'A till session opens on a registered device, and this login carries none',
        'deviceId',
      );
    }
    return caller.deviceId;
  }

  /**
   * Counter claim §2 rule 1: the login's device is registered and usable. A
   * blocked device cannot log in either; this catches one blocked since.
   */
  private async knownDevice(client: Tx | PrismaService, deviceId: string): Promise<void> {
    const device = await client.deviceMaster.findFirst({
      where: { devId: deviceId, devIsDeleted: false },
      select: { devIsBlocked: true, devIsActive: true, devBlockReason: true },
    });
    if (!device) {
      throwTill(
        TillErrorCode.DEVICE_UNKNOWN,
        'This device is not registered (Device Master): no till session opens on it',
        'deviceId',
      );
    }
    if (device.devIsBlocked || !device.devIsActive) {
      const why = device.devIsBlocked
        ? `blocked${device.devBlockReason ? ` (${device.devBlockReason})` : ''}`
        : 'switched off';
      throwTill(
        TillErrorCode.DEVICE_BLOCKED,
        `This device is ${why} in Device Master: no till session opens on it`,
        'deviceId',
      );
    }
  }

  /** The counter of this branch the device is linked to (tcn_device_id), active or not. */
  private linkedCounter(
    client: Tx | PrismaService,
    scope: { companyId: string; branchId: string; deviceId: string },
  ): Promise<TillCounter | null> {
    return client.tillCounter.findFirst({
      where: {
        tcnDeviceId: scope.deviceId,
        tcnCompanyId: scope.companyId,
        tcnBranchId: scope.branchId,
        tcnIsDeleted: false,
      },
    });
  }

  /**
   * Counter claim §2.1: the counters an unlinked device may pick — this branch,
   * active, needing a session, linked to no device — split into the free ones
   * and the ones a session still holds. tcn_sort_order, then tcn_code.
   */
  private async counterBoard(
    client: Tx | PrismaService,
    scope: { companyId: string; branchId: string },
  ): Promise<{
    free: TillCounter[];
    busy: { counter: TillCounter; session: TillOpenCheckSessionPayload }[];
  }> {
    const counters = await client.tillCounter.findMany({
      where: {
        tcnCompanyId: scope.companyId,
        tcnBranchId: scope.branchId,
        tcnIsDeleted: false,
        tcnIsActive: true,
        tcnRequiresSession: true,
        tcnDeviceId: null,
      },
      orderBy: [{ tcnSortOrder: 'asc' }, { tcnCode: 'asc' }],
    });
    const holding =
      counters.length === 0
        ? []
        : await this.holdingSessions(client, {
            tssCounterId: { in: counters.map((c) => c.tcnId) },
          });
    const byCounter = new Map(holding.map((h) => [h.counterId, h]));
    return {
      free: counters.filter((c) => !byCounter.has(c.tcnId)),
      busy: counters
        .filter((c) => byCounter.has(c.tcnId))
        .map((counter) => ({ counter, session: byCounter.get(counter.tcnId)! })),
    };
  }

  /**
   * One counter of the open-check: code, name, default float and `carriedFrom` — the last
   * CLOSED session's float left, null once a later session has carried it (lastClosed).
   */
  private async counterRow(
    client: Tx | PrismaService,
    counter: TillCounter,
  ): Promise<TillOpenCheckCounterPayload> {
    const { prev, takenBy } = await this.lastClosed(client, counter.tcnId, null);
    return {
      counterId: counter.tcnId,
      code: counter.tcnCode,
      name: counter.tcnName,
      defaultFloat: num(counter.tcnDefaultFloat),
      carriedFrom:
        prev && !takenBy
          ? ({
              sessionId: prev.tssId,
              accYear: prev.tssAccYear,
              sessionNo: prev.tssSessionNo,
              floatLeft: num(prev.tssFloatLeft),
            } satisfies TillCarriedFromPayload)
          : null,
    };
  }

  /** Sessions still holding a drawer, newest first, with who and where — for S1's messages. */
  private async holdingSessions(
    client: Tx | PrismaService,
    where: Prisma.TillSessionWhereInput,
  ): Promise<TillOpenCheckSessionPayload[]> {
    const rows = await client.tillSession.findMany({
      where: {
        ...where,
        tssIsDeleted: false,
        tssStatus: { in: [...HOLDING_SESSION_STATUSES] },
      },
      orderBy: { tssOpenedOn: 'desc' },
      include: { counter: { select: { tcnCode: true } } },
    });
    if (rows.length === 0) {
      return [];
    }
    const [users, devices] = await Promise.all([
      client.userMaster.findMany({
        where: { usrId: { in: [...new Set(rows.map((r) => r.tssOperatorId))] } },
        select: { usrId: true, usrDisplayName: true, usrLoginName: true },
      }),
      client.deviceMaster.findMany({
        where: { devId: { in: [...new Set(rows.map((r) => r.tssDeviceId))] } },
        select: { devId: true, devDeviceName: true },
      }),
    ]);
    const userName = new Map(
      users.map((u) => [u.usrId, u.usrDisplayName?.trim() || u.usrLoginName]),
    );
    const deviceName = new Map(devices.map((d) => [d.devId, d.devDeviceName]));
    return rows.map((r) => ({
      sessionId: r.tssId,
      accYear: r.tssAccYear,
      sessionNo: r.tssSessionNo,
      counterId: r.tssCounterId,
      counterCode: r.counter.tcnCode,
      operatorId: r.tssOperatorId,
      operatorName: userName.get(r.tssOperatorId) ?? r.tssOperatorId,
      deviceId: r.tssDeviceId,
      deviceName: deviceName.get(r.tssDeviceId) ?? null,
      openedOn: r.tssOpenedOn.toISOString(),
      status: r.tssStatus as TillSessionStatus,
    }));
  }

  /**
   * Counter claim §2: the counter this open is on, locked for the rest of the
   * transaction — which serialises every open on it (day seq, Z number), so two
   * devices picking the same free counter meet at assertCounterFree (§2.3).
   *
   *   linked (rule 3)   → that counter. Another counterId is TILL_COUNTER_NOT_YOURS;
   *                       an inactive counter TILL_COUNTER_INACTIVE.
   *   unlinked (rule 4) → the counterId named, which must be on the free list.
   *
   * Nothing is written to the counter or the device: the claim is the session
   * row's (tss_device_id), and it ends when the session closes (§2.2). Linking a
   * PC to a counter is the counter master's.
   */
  private async claimCounter(
    tx: Tx,
    scope: { companyId: string; branchId: string; counterId: string | null; deviceId: string },
  ): Promise<{ counter: TillCounter; claim: TillCounterClaim }> {
    const linked = await this.linkedCounter(tx, scope);
    if (linked) {
      if (scope.counterId && scope.counterId !== linked.tcnId) {
        throwTill(
          TillErrorCode.COUNTER_NOT_YOURS,
          `This device is linked to counter ${linked.tcnCode}: it opens only there`,
          'counterId',
        );
      }
      const counter = await this.lockCounter(tx, linked.tcnId);
      if (!counter.tcnIsActive) {
        throwTill(
          TillErrorCode.COUNTER_INACTIVE,
          `Counter ${counter.tcnCode}, which this device is linked to, is inactive (Till Masters)`,
          'counterId',
        );
      }
      return { counter, claim: TillCounterClaim.LINKED };
    }

    if (!scope.counterId) {
      const board = await this.counterBoard(tx, scope);
      if (board.free.length === 0) {
        throwTill(
          TillErrorCode.NO_FREE_COUNTER,
          'This device is linked to no counter, and no counter of this branch is free',
          'counterId',
          {
            busy: board.busy.map((b) => ({
              code: b.counter.tcnCode,
              operator: b.session.operatorName,
            })),
          },
        );
      }
      throwTillBadRequest(
        TillErrorCode.COUNTER_REQUIRED,
        'This device is linked to no counter: name one of the free counters (counterId)',
        'counterId',
      );
    }
    const found = await tx.tillCounter.findFirst({
      where: {
        tcnId: scope.counterId,
        tcnCompanyId: scope.companyId,
        tcnBranchId: scope.branchId,
        tcnIsDeleted: false,
      },
      select: { tcnId: true },
    });
    if (!found) {
      throwTill(
        TillErrorCode.COUNTER_NOT_FOUND,
        `Counter ${scope.counterId} is not a counter of this branch`,
        'counterId',
      );
    }
    const counter = await this.lockCounter(tx, found.tcnId);
    const notFree = counter.tcnDeviceId
      ? 'is linked to another device; only that device opens on it'
      : !counter.tcnIsActive
        ? 'is inactive'
        : !counter.tcnRequiresSession
          ? 'takes no till session'
          : null;
    if (notFree) {
      throwTill(
        TillErrorCode.COUNTER_NOT_YOURS,
        `Counter ${counter.tcnCode} ${notFree}: pick a free counter`,
        'counterId',
      );
    }
    // A live session on it is TILL_COUNTER_BUSY, from assertCounterFree.
    return { counter, claim: TillCounterClaim.PICKED };
  }

  /** The counter row FOR UPDATE for the rest of the transaction: opens on it queue here. */
  private async lockCounter(tx: Tx, tcnId: string): Promise<TillCounter> {
    await tx.$queryRaw`SELECT tcn_id FROM accounts.till_counter WHERE tcn_id = ${tcnId}::uuid FOR UPDATE`;
    return tx.tillCounter.findUniqueOrThrow({ where: { tcnId } });
  }

  /**
   * §2.3's backstop: the counter lock already serialises two opens on one
   * counter, but should ux_tss_counter_live still refuse the insert, the
   * second device hears TILL_COUNTER_BUSY like any other.
   */
  private rethrowCounterTaken(error: unknown, counterCode: string): never {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === 'P2002' &&
      `${error.message} ${JSON.stringify(error.meta ?? {})}`.includes('counter')
    ) {
      throwTill(
        TillErrorCode.COUNTER_BUSY,
        `Counter ${counterCode} was just taken: pick another`,
        'counterId',
      );
    }
    throw error;
  }

  /**
   * Counter claim §3.2: one drawer per device. A device holding a session —
   * any cashier's — opens no other: its cashier resumes it, or a supervisor
   * force-closes it.
   */
  private async assertDeviceFree(tx: Tx, deviceId: string): Promise<void> {
    const [live] = await this.holdingSessions(tx, { tssDeviceId: deviceId });
    if (live) {
      throwTill(
        TillErrorCode.COUNTER_BUSY,
        `This device holds session ${live.sessionNo} (${live.status}) of ${live.operatorName} on counter ` +
          `${live.counterCode}: resume it, or a supervisor force-closes it`,
        'counterId',
        { sessionNo: live.sessionNo, operatorName: live.operatorName },
      );
    }
  }

  /** One session per counter (§2.3): a live or PENDING_APPROVAL one on it is TILL_COUNTER_BUSY. */
  private async assertCounterFree(tx: Tx, counterId: string): Promise<void> {
    const live = await tx.tillSession.findFirst({
      where: {
        tssCounterId: counterId,
        tssIsDeleted: false,
        tssStatus: { in: [...LIVE_SESSION_STATUSES, TillSessionStatus.PENDING_APPROVAL] },
      },
      select: { tssSessionNo: true, tssStatus: true },
    });
    if (live) {
      throwTill(
        TillErrorCode.COUNTER_BUSY,
        `Counter already has session ${live.tssSessionNo} (${live.tssStatus})`,
        'counterId',
        { sessionNo: live.tssSessionNo },
      );
    }
  }

  /** One live session per operator — a service rule, NOT an index (§5.9). */
  private async assertOperatorFree(tx: Tx, companyId: string, userId: string): Promise<void> {
    const live = await tx.tillSession.findFirst({
      where: {
        tssCompanyId: companyId,
        tssOperatorId: userId,
        tssIsDeleted: false,
        tssStatus: { in: [...LIVE_SESSION_STATUSES, TillSessionStatus.PENDING_APPROVAL] },
      },
      select: { tssSessionNo: true },
    });
    if (live) {
      throwTill(
        TillErrorCode.OPERATOR_BUSY,
        `You already have session ${live.tssSessionNo} open; close or resume it first`,
        'tssOperatorId',
        { sessionNo: live.tssSessionNo },
      );
    }
  }

  /** The CLOSED session whose drawer this one inherits (CARRIED float). */
  /**
   * The FLOAT_MISMATCH reason an opening difference is filed under (notes 98
   * §2): the one named, else the shipped UNKNOWN (a company row before the
   * global one). A reason that needs a note needs the open's `notes`.
   */
  private async floatMismatchReason(
    tx: Tx,
    input: { companyId: string; reasonId: string | null; notes: string | null },
  ): Promise<TillReason> {
    const reason = await tx.tillReason.findFirst({
      where: {
        ...(input.reasonId ? { trsId: input.reasonId } : { trsCode: 'UNKNOWN' }),
        trsCategory: 'FLOAT_MISMATCH',
        trsIsDeleted: false,
        trsIsActive: true,
        OR: [{ trsCompanyId: null }, { trsCompanyId: input.companyId }],
      },
      orderBy: { trsCompanyId: { sort: 'asc', nulls: 'last' } },
    });
    if (!reason) {
      throwTill(
        TillErrorCode.REASON_INVALID,
        input.reasonId
          ? 'The reason must be an active FLOAT_MISMATCH reason'
          : 'The count differs from the float issued: name a FLOAT_MISMATCH reason',
        'reasonId',
      );
    }
    if (reason.trsNeedsNote && !input.notes?.trim()) {
      throwTill(TillErrorCode.REASON_INVALID, `“${reason.trsName}” needs a note`, 'notes');
    }
    return reason;
  }

  /**
   * The CLOSED session whose float this CARRIED open inherits: the one named, else the
   * counter's last close (lastClosed). None, or a float that a later session already carried,
   * is TILL_FLOAT_INVALID on prevSessionId.
   */
  private async carriedFrom(tx: Tx, counterId: string, prevSessionId: string | null) {
    const { prev, takenBy } = await this.lastClosed(tx, counterId, prevSessionId);
    if (!prev) {
      throwTill(
        TillErrorCode.FLOAT_INVALID,
        prevSessionId
          ? `Session ${prevSessionId} is not a CLOSED session of this counter`
          : 'No CLOSED session on this counter left a float to carry',
        'prevSessionId',
      );
    }
    if (takenBy) {
      throwTill(
        TillErrorCode.FLOAT_INVALID,
        `The float ${prev.tssSessionNo} left was already carried into ${takenBy}`,
        'prevSessionId',
      );
    }
    return prev;
  }

  /** The counter's last CLOSED session (or the one named), and who already carried its float. */
  private async lastClosed(
    client: Tx | PrismaService,
    counterId: string,
    prevSessionId: string | null,
  ) {
    const prev = await client.tillSession.findFirst({
      where: {
        tssCounterId: counterId,
        tssIsDeleted: false,
        tssStatus: TillSessionStatus.CLOSED,
        ...(prevSessionId ? { tssId: prevSessionId } : {}),
      },
      orderBy: { tssClosedOn: 'desc' },
      select: { tssId: true, tssAccYear: true, tssFloatLeft: true, tssSessionNo: true },
    });
    if (!prev) {
      return { prev: null, takenBy: null };
    }
    const taken = await client.tillSession.findFirst({
      where: {
        tssPrevSessionId: prev.tssId,
        tssIsDeleted: false,
        tssStatus: { not: TillSessionStatus.VOIDED },
      },
      select: { tssSessionNo: true },
    });
    return { prev, takenBy: taken?.tssSessionNo ?? null };
  }

  /** The counter's next tss_day_seq on the business date — the session number's last part. */
  private async nextDaySeq(tx: Tx, counterId: string, businessDate: string): Promise<number> {
    const [row] = await tx.$queryRaw<{ n: number }[]>`
      SELECT COALESCE(max(tss_day_seq), 0)::int AS n
        FROM accounts.till_session
       WHERE tss_counter_id = ${counterId}::uuid
         AND tss_business_date = ${businessDate}::date
         AND tss_acc_year = ${accYearOf(businessDate)}::char(9)`;
    return (row?.n ?? 0) + 1;
  }

  /**
   * Void bill (REV 2 §3.2 step 3): the bill's session locked while it still
   * takes money (OPEN / SUSPENDED — else 409 TILL_SESSION_NOT_OPEN), by its
   * cashier on its own device (as end-billing), or by a supervisor — Till
   * Sessions (273) OVERRIDE, judged by the caller — from anywhere. Exposed for
   * the sales module, which owns /bills/void; the till keeps the lock rules.
   */
  async lockLive(
    tx: Tx,
    key: SessionKey,
    caller: TillCaller,
    opts: { supervisor: boolean },
  ): Promise<TillSession> {
    return opts.supervisor
      ? this.lock(tx, key, [...MOVABLE])
      : this.lockOwn(tx, key, caller, [...MOVABLE]);
  }

  /** The session row locked, and the caller its operator on its device. */
  private async lockOwn(
    tx: Tx,
    key: SessionKey,
    caller: TillCaller,
    statuses: TillSessionStatus[],
  ): Promise<TillSession> {
    const session = await this.lock(tx, key, statuses);
    if (session.tssOperatorId !== caller.userId) {
      throwTill(
        TillErrorCode.SESSION_NOT_YOURS,
        `Session ${session.tssSessionNo} belongs to another cashier`,
        'tssId',
      );
    }
    if (caller.deviceId !== session.tssDeviceId) {
      throwTill(
        TillErrorCode.SESSION_WRONG_DEVICE,
        `Session ${session.tssSessionNo} is driven from the device it was opened on`,
        'tssId',
      );
    }
    return session;
  }

  /**
   * Count / close: the operator on the session's device, or — CASH_OFFICE
   * counting, an absent cashier — a supervisor (Till Sessions OVERRIDE) on any
   * device. Force close proper (an OPEN session) is phase 4.
   */
  private async lockForCount(
    tx: Tx,
    key: SessionKey,
    caller: TillCaller,
    supervisor: boolean,
    statuses: TillSessionStatus[],
  ): Promise<TillSession> {
    const session = await this.lock(tx, key, statuses);
    if (supervisor) {
      return session;
    }
    if (session.tssOperatorId !== caller.userId) {
      throwTill(
        TillErrorCode.SESSION_NOT_YOURS,
        `Session ${session.tssSessionNo} belongs to another cashier`,
        'tssId',
      );
    }
    if (session.tssCountPlace !== 'CASH_OFFICE' && caller.deviceId !== session.tssDeviceId) {
      throwTill(
        TillErrorCode.SESSION_WRONG_DEVICE,
        `Session ${session.tssSessionNo} is counted at its own counter`,
        'tssId',
      );
    }
    return session;
  }

  /**
   * The session row FOR UPDATE, in this company / branch / year (else 404
   * TILL_SESSION_NOT_FOUND) and in one of `statuses` (else 409 TILL_SESSION_NOT_OPEN naming
   * what it needs). Every writer locks through here; lockOwn / lockForCount add who may.
   */
  private async lock(tx: Tx, key: SessionKey, statuses: TillSessionStatus[]): Promise<TillSession> {
    const locked = await tx.$queryRaw<{ tss_id: string }[]>`
      SELECT tss_id FROM accounts.till_session
       WHERE tss_id = ${key.tssId}::uuid
         AND tss_acc_year = ${key.accYear}::char(9)
         AND tss_company_id = ${key.companyId}::uuid
         AND tss_branch_id = ${key.branchId}::uuid
         AND tss_is_deleted = false
       FOR UPDATE`;
    if (locked.length === 0) {
      throwTillNotFound(TillErrorCode.SESSION_NOT_FOUND, 'Till session', 'tssId', key.tssId);
    }
    const session = await tx.tillSession.findUniqueOrThrow({
      where: { tssId_tssAccYear: { tssId: key.tssId, tssAccYear: key.accYear } },
    });
    if (!statuses.includes(session.tssStatus as TillSessionStatus)) {
      throwTill(
        TillErrorCode.SESSION_NOT_OPEN,
        `Session ${session.tssSessionNo} is ${session.tssStatus}; this needs ${statuses.join(' or ')}`,
        'tssId',
        { status: session.tssStatus },
      );
    }
    return session;
  }

  /**
   * Each line's amount: a DENOM line is face value × pieces from the
   * denomination master (never the client's arithmetic — tcl_amount is
   * GENERATED from the two); any other line is the amount typed.
   */
  async priceLines(
    tx: Tx,
    companyId: string,
    lines: TillCountLineInput[],
  ): Promise<(TillCountLineInput & { faceValue: Prisma.Decimal; amount: Prisma.Decimal })[]> {
    const ids = [...new Set(lines.map((l) => l.denominationId).filter((id): id is string => !!id))];
    const denoms = ids.length
      ? await tx.tillDenomination.findMany({
          where: {
            tdnId: { in: ids },
            tdnIsDeleted: false,
            tdnIsActive: true,
            OR: [{ tdnCompanyId: null }, { tdnCompanyId: companyId }],
          },
          select: { tdnId: true, tdnValue: true },
        })
      : [];
    const valueOf = new Map(denoms.map((d) => [d.tdnId, dec(d.tdnValue)]));
    return lines.map((line, i) => {
      const qty = line.qty ?? 0;
      if (!Number.isInteger(qty) || qty < 0) {
        throwTill(
          TillErrorCode.COUNT_INVALID,
          'A quantity is a whole number of pieces or slips',
          `lines.${i}.qty`,
        );
      }
      if (line.denominationId) {
        const face = valueOf.get(line.denominationId);
        if (!face) {
          throwTill(
            TillErrorCode.COUNT_INVALID,
            'Unknown or withdrawn denomination',
            `lines.${i}.denominationId`,
          );
        }
        if (line.tenderTypeId !== CASH_TENDER_TYPE_ID) {
          throwTill(
            TillErrorCode.COUNT_INVALID,
            'Only cash is counted by denomination',
            `lines.${i}.denominationId`,
          );
        }
        return { ...line, faceValue: face, amount: face.times(qty) };
      }
      const entered = dec(line.enteredAmount ?? 0);
      if (entered.isNegative()) {
        throwTill(
          TillErrorCode.COUNT_INVALID,
          'An amount counted cannot be negative',
          `lines.${i}.enteredAmount`,
        );
      }
      return { ...line, faceValue: ZERO, amount: entered };
    });
  }

  /**
   * The denomination count of a movement (PICKUP, a TOP_UP's FLOAT_ISSUE,
   * either side of an EXCHANGE): its own till_count row naming the movement,
   * written here so till_count keeps one writer.
   */
  async writeMovementCount(
    tx: Tx,
    session: TillSession,
    input: {
      kind: TillCountKind;
      lines: (TillCountLineInput & { faceValue: Prisma.Decimal; amount: Prisma.Decimal })[];
      safeId: string | null;
      movementId: string;
      caller: TillCaller;
      deviceId: string | null;
      witnessBy?: string | null;
      /** Notes 113: a receive (DROP_VERIFY) is counted blind, against what was handed over. */
      isBlind?: boolean;
      expected?: Prisma.Decimal;
      notes?: string | null;
    },
  ): Promise<string> {
    const total = input.lines.reduce((s, l) => s.plus(l.amount), ZERO);
    const count = await this.writeCount(tx, session, {
      kind: input.kind,
      attemptNo: 1,
      isFinal: true,
      isBlind: input.isBlind ?? false,
      lines: input.lines,
      expected: input.expected ?? total,
      caller: input.caller,
      deviceId: input.deviceId,
      witnessBy: input.witnessBy ?? null,
      notes: input.notes ?? null,
    });
    await tx.tillCount.update({
      where: { tctId_tctAccYear: { tctId: count.tctId, tctAccYear: session.tssAccYear } },
      data: { tctSafeId: input.safeId, tctMovementId: input.movementId },
    });
    return count.tctId;
  }

  /**
   * Notes 118 — a count of the safe (kind SAFE: its day, what it should hold)
   * or of a remittance's cash (kind REMIT: the movement), with no session —
   * written here so till_count keeps one writer. Cash only, by denomination.
   */
  async writeSafeCount(
    tx: Tx,
    input: {
      kind: TillCountKind.SAFE | TillCountKind.REMIT;
      companyId: string;
      branchId: string;
      tenantId: string | null;
      accYear: string;
      safeId: string;
      /** SAFE: the business day it counts for. */
      dayId: string | null;
      /** REMIT: the remittance. */
      movementId: string | null;
      lines: (TillCountLineInput & { faceValue: Prisma.Decimal; amount: Prisma.Decimal })[];
      /** What the safe should hold (SAFE), or the amount sent (REMIT). */
      expected: Prisma.Decimal;
      isBlind: boolean;
      caller: TillCaller;
      witnessBy?: string | null;
      notes?: string | null;
    },
  ): Promise<{ tctId: string; total: Prisma.Decimal; countedOn: Date }> {
    const total = input.lines.reduce((sum, l) => sum.plus(l.amount), ZERO);
    const count = await tx.tillCount.create({
      data: {
        tctCompanyId: input.companyId,
        tctBranchId: input.branchId,
        tctTenantId: input.tenantId,
        tctAccYear: input.accYear,
        tctKind: input.kind,
        tctSessionId: null,
        tctSafeId: input.safeId,
        tctDayId: input.dayId,
        tctMovementId: input.movementId,
        tctAttemptNo: 1,
        tctIsFinal: true,
        tctIsBlind: input.isBlind,
        tctCountedBy: input.caller.userId,
        tctWitnessBy: input.witnessBy ?? null,
        tctDeviceId: input.caller.deviceId,
        tctTotalCounted: total,
        tctExpected: input.expected,
        tctNotes: input.notes ?? null,
        tctCreatedBy: input.caller.actorName,
      },
      select: { tctId: true, tctCountedOn: true },
    });
    if (input.lines.length > 0) {
      await tx.tillCountLine.createMany({
        data: input.lines.map((line, i) => ({
          tclAccYear: input.accYear,
          tclCountId: count.tctId,
          tclRowNo: i + 1,
          tclTenderTypeId: line.tenderTypeId,
          tclTenderId: line.tenderId ?? null,
          tclDenominationId: line.denominationId ?? null,
          tclFaceValue: line.faceValue,
          tclQty: new Prisma.Decimal(line.qty ?? 0),
          tclEnteredAmount: line.denominationId ? ZERO : line.amount,
          tclBatchRef: line.batchRef ?? null,
        })),
      });
    }
    return { tctId: count.tctId, total, countedOn: count.tctCountedOn };
  }

  /** STATEMENT / NONE tenders are never counted at the till (47 §1.8). */
  private async assertCountable(tx: Tx, lines: TillCountLineInput[]): Promise<void> {
    const typeIds = [...new Set(lines.map((l) => l.tenderTypeId))];
    if (typeIds.length === 0) {
      return;
    }
    const types = await tx.accTenderType.findMany({
      where: { ttmTypeId: { in: typeIds } },
      select: { ttmTypeId: true, ttmTypeName: true, ttmCloseMode: true },
    });
    const byId = new Map(types.map((t) => [t.ttmTypeId, t]));
    lines.forEach((line, i) => {
      const type = byId.get(line.tenderTypeId);
      if (!type) {
        throwTill(
          TillErrorCode.COUNT_INVALID,
          `Unknown tender type ${line.tenderTypeId}`,
          `lines.${i}.tenderTypeId`,
        );
      }
      if (
        (type.ttmCloseMode as TenderCloseMode) !== TenderCloseMode.DENOM &&
        (type.ttmCloseMode as TenderCloseMode) !== TenderCloseMode.SLIPS
      ) {
        throwTill(
          TillErrorCode.COUNT_INVALID,
          `${type.ttmTypeName} is not counted at the till (${type.ttmCloseMode}): it is reconciled against its statement`,
          `lines.${i}.tenderTypeId`,
        );
      }
    });
  }

  /**
   * Non-cash plan §4.1 (`tender.close_by_terminal`): one batch total per
   * terminal. A slip line that names no tender is taken as its type's only
   * row — which is a guess once the session took that money on two terminals
   * (CARD-T1, CARD-T2): then the line must say which.
   */
  private assertTerminalNamed(
    lines: TillCountLineInput[],
    expectations: TenderExpectation[],
  ): void {
    lines.forEach((line, i) => {
      if (line.tenderTypeId === CASH_TENDER_TYPE_ID || line.tenderId) {
        return;
      }
      const terminals = expectations.filter((e) => e.tenderTypeId === line.tenderTypeId);
      if (terminals.length > 1) {
        throwTill(
          TillErrorCode.COUNT_INVALID,
          `This session took ${terminals[0].tenderTypeName} money on ${terminals.length} terminals ` +
            `(${terminals.map((t) => t.tenderName ?? t.tenderId).join(', ')}): count each batch on its own line, naming its tender`,
          `lines.${i}.tenderId`,
        );
      }
    });
  }

  /**
   * Counted money per expectation row. Cash: every cash line, one drawer.
   * Slips: by (type, tender); a line that names no tender goes to the only
   * row of its type. A counted tender nobody expected becomes a row of its
   * own with nothing expected — an excess, not a silently dropped slip.
   */
  private countedByTender(
    priced: (TillCountLineInput & { amount: Prisma.Decimal })[],
    expectations: TenderExpectation[],
  ): Map<string, CountedTender> {
    const counted = new Map<string, CountedTender>();
    const add = (
      key: string,
      typeId: number,
      tenderId: string | null,
      amount: Prisma.Decimal,
      slips: number,
    ) => {
      const row = counted.get(key) ?? {
        key,
        tenderTypeId: typeId,
        tenderId,
        amount: ZERO,
        slips: 0,
      };
      row.amount = row.amount.plus(amount);
      row.slips += slips;
      counted.set(key, row);
    };
    for (const line of priced) {
      if (line.tenderTypeId === CASH_TENDER_TYPE_ID) {
        const cash = expectations.find((e) => e.tenderTypeId === CASH_TENDER_TYPE_ID)!;
        add(
          tenderKey(cash.tenderTypeId, cash.tenderId),
          cash.tenderTypeId,
          cash.tenderId,
          line.amount,
          0,
        );
        continue;
      }
      let tenderId = line.tenderId ?? null;
      if (!tenderId) {
        const ofType = expectations.filter((e) => e.tenderTypeId === line.tenderTypeId);
        if (ofType.length === 1) {
          tenderId = ofType[0].tenderId;
        }
      }
      add(
        tenderKey(line.tenderTypeId, tenderId),
        line.tenderTypeId,
        tenderId,
        line.amount,
        line.qty ?? 0,
      );
    }
    return counted;
  }

  /** Expected vs counted, per row, with its tolerance verdict. */
  private compare(
    expectations: TenderExpectation[],
    counted: Map<string, CountedTender>,
    settings: TillSettings,
  ): {
    expectation: TenderExpectation;
    counted: Prisma.Decimal | null;
    slips: number | null;
    variance: Prisma.Decimal;
    tolerance: Prisma.Decimal;
    within: boolean;
  }[] {
    const rows: ReturnType<TillSessionService['compare']> = [];
    const seen = new Set<string>();
    for (const e of expectations) {
      const key = tenderKey(e.tenderTypeId, e.tenderId);
      seen.add(key);
      const countable =
        e.closeMode === TenderCloseMode.DENOM || e.closeMode === TenderCloseMode.SLIPS;
      if (!countable) {
        rows.push({
          expectation: e,
          counted: null,
          slips: null,
          variance: ZERO,
          tolerance: ZERO,
          within: true,
        });
        continue;
      }
      const c = counted.get(key);
      const amount = c?.amount ?? ZERO;
      const tolerance =
        e.tenderTypeId === CASH_TENDER_TYPE_ID ? settings.cashTolerance : settings.noncashTolerance;
      const variance = amount.minus(e.expected);
      rows.push({
        expectation: e,
        counted: amount,
        slips: c ? c.slips : 0,
        variance,
        tolerance,
        within: variance.abs().lessThanOrEqualTo(tolerance),
      });
    }
    for (const [key, c] of counted) {
      if (seen.has(key)) {
        continue;
      }
      const orphan: TenderExpectation = {
        tenderTypeId: c.tenderTypeId,
        tenderTypeName: String(c.tenderTypeId),
        closeMode: TenderCloseMode.SLIPS,
        tenderId: c.tenderId,
        tenderName: null,
        ledgerId: null,
        open: ZERO,
        sales: ZERO,
        refund: ZERO,
        receipt: ZERO,
        payment: ZERO,
        expense: ZERO,
        movedIn: ZERO,
        movedOut: ZERO,
        paidFromBank: ZERO,
        txnCount: 0,
        noRefCount: 0,
        expected: ZERO,
      };
      const tolerance = settings.noncashTolerance;
      rows.push({
        expectation: orphan,
        counted: c.amount,
        slips: c.slips,
        variance: c.amount,
        tolerance,
        within: c.amount.abs().lessThanOrEqualTo(tolerance),
      });
    }
    return rows;
  }

  /**
   * The CLOSE-stage till_variance row of one compared tender: the expectation frozen into it
   * (open, sales, refunds, receipts, payments, expenses, moved in / out, txn count), what was
   * counted, the slip count on a SLIPS row, the tolerance, and the treatment — PENDING when out
   * of tolerance and the count was SENT_FOR_APPROVAL or the row is a slip line (notes 99 §1),
   * else WITHIN_TOLERANCE, decided by the counter now.
   */
  private varianceRow(
    session: TillSession,
    row: ReturnType<TillSessionService['compare']>[number],
    settings: TillSettings,
    caller: TillCaller,
    outcome: TillCountOutcome,
  ): Prisma.TillVarianceUncheckedCreateInput {
    const e = row.expectation;
    // A slip gap waits for its decision even when the drawer was accepted (notes 99 §1).
    const pending =
      !row.within && (outcome === TillCountOutcome.SENT_FOR_APPROVAL || isSlipRow(row));
    return {
      tvrCompanyId: session.tssCompanyId,
      tvrBranchId: session.tssBranchId,
      tvrTenantId: session.tssTenantId,
      tvrAccYear: session.tssAccYear,
      tvrSessionId: session.tssId,
      tvrStage: 'CLOSE',
      tvrTenderTypeId: e.tenderTypeId,
      tvrTenderId: e.tenderId,
      tvrOpenAmount: e.open,
      tvrSalesAmount: e.sales,
      tvrRefundAmount: e.refund,
      tvrReceiptAmount: e.receipt,
      tvrPaymentAmount: e.payment,
      tvrExpenseAmount: e.expense,
      tvrMovedIn: e.movedIn,
      tvrMovedOut: e.movedOut,
      tvrTxnCount: e.txnCount,
      tvrExpected: e.expected,
      tvrCounted: row.counted ?? ZERO,
      tvrSlipCount: e.closeMode === TenderCloseMode.SLIPS ? row.slips : null,
      tvrTolerance: row.tolerance,
      tvrTreatment: pending
        ? TillVarianceTreatment.PENDING
        : TillVarianceTreatment.WITHIN_TOLERANCE,
      tvrDecidedBy: pending ? null : caller.userId,
      tvrDecidedOn: pending ? null : new Date(),
      tvrStatus: 'OPEN',
      tvrCreatedBy: caller.actorName,
    };
  }

  /**
   * One till_count row of the session (OPEN / CLOSE / RECOUNT, or a movement's through
   * writeMovementCount) with its till_count_line rows: the total counted, the expected, blind or
   * not, who counted and witnessed, and on which device. The one place a session's count is
   * written.
   */
  private async writeCount(
    tx: Tx,
    session: TillSession,
    input: {
      kind: TillCountKind;
      attemptNo: number;
      isFinal: boolean;
      isBlind: boolean;
      lines: (TillCountLineInput & { faceValue: Prisma.Decimal; amount: Prisma.Decimal })[];
      expected: Prisma.Decimal;
      caller: TillCaller;
      deviceId: string | null;
      witnessBy?: string | null;
      notes?: string | null;
    },
  ): Promise<{ tctId: string }> {
    const total = input.lines.reduce((s, l) => s.plus(l.amount), ZERO);
    const count = await tx.tillCount.create({
      data: {
        tctCompanyId: session.tssCompanyId,
        tctBranchId: session.tssBranchId,
        tctTenantId: session.tssTenantId,
        tctAccYear: session.tssAccYear,
        tctKind: input.kind,
        tctSessionId: session.tssId,
        tctAttemptNo: input.attemptNo,
        tctIsFinal: input.isFinal,
        tctIsBlind: input.isBlind,
        tctCountedBy: input.caller.userId,
        tctWitnessBy: input.witnessBy ?? null,
        tctDeviceId: input.deviceId,
        tctTotalCounted: total,
        tctExpected: input.expected,
        tctNotes: input.notes ?? null,
        tctCreatedBy: input.caller.actorName,
      },
      select: { tctId: true },
    });
    if (input.lines.length > 0) {
      await tx.tillCountLine.createMany({
        data: input.lines.map((line, i) => ({
          tclAccYear: session.tssAccYear,
          tclCountId: count.tctId,
          tclRowNo: i + 1,
          tclTenderTypeId: line.tenderTypeId,
          tclTenderId: line.tenderId ?? null,
          tclDenominationId: line.denominationId ?? null,
          tclFaceValue: line.faceValue,
          tclQty: new Prisma.Decimal(line.qty ?? 0),
          tclEnteredAmount: line.denominationId ? ZERO : line.amount,
          tclBatchRef: line.batchRef ?? null,
        })),
      });
    }
    return count;
  }

  /**
   * The counts of §5 from the session's own documents as they stand: close() freezes them on the
   * row, and toPayload shows them while the session is not closed.
   */
  private async countTotals(client: Client, session: TillSession): Promise<SessionTotals> {
    const [docs] = await client.$queryRaw<
      { bills: number; bill_amt: Prisma.Decimal; returns: number; return_amt: Prisma.Decimal }[]
    >`
      SELECT (SELECT count(*)::int FROM sales.sale_bill
               WHERE sb_session_id = ${session.tssId}::uuid AND sb_acc_year = ${session.tssAccYear}::char(9)
                 AND sb_status = 'POSTED') AS bills,
             (SELECT COALESCE(sum(sb_bill_amt), 0) FROM sales.sale_bill
               WHERE sb_session_id = ${session.tssId}::uuid AND sb_acc_year = ${session.tssAccYear}::char(9)
                 AND sb_status = 'POSTED') AS bill_amt,
             (SELECT count(*)::int FROM sales.sale_return
               WHERE sr_session_id = ${session.tssId}::uuid AND sr_acc_year = ${session.tssAccYear}::char(9)
                 AND sr_status = 'POSTED') AS returns,
             (SELECT COALESCE(sum(sr_return_amt), 0) FROM sales.sale_return
               WHERE sr_session_id = ${session.tssId}::uuid AND sr_acc_year = ${session.tssAccYear}::char(9)
                 AND sr_status = 'POSTED') AS return_amt`;
    const [money] = await client.$queryRaw<
      { receipts: number; payments: number; expenses: number }[]
    >`
      SELECT count(DISTINCT t.td_voucher_id) FILTER (WHERE t.td_src_doc_type = 'RECEIPT')::int AS receipts,
             count(DISTINCT t.td_voucher_id) FILTER (WHERE t.td_src_doc_type = 'PAYMENT')::int AS payments,
             count(DISTINCT t.td_voucher_id) FILTER (WHERE t.td_src_doc_type = 'EXPENSE')::int AS expenses
        FROM accounts.acc_tender_detail t
        JOIN accounts.acc_voucher_header h ON h.avh_voucher_id = t.td_voucher_id
       WHERE t.td_session_id = ${session.tssId}::uuid
         AND t.td_acc_year = ${session.tssAccYear}::char(9)
         AND t.td_is_deleted = false
         AND h.avh_voucher_status = 'POSTED'`;
    const [noSale] = await client.$queryRaw<{ n: number }[]>`
      SELECT count(*)::int AS n FROM accounts.till_event
       WHERE tev_session_id = ${session.tssId}::uuid
         AND tev_acc_year = ${session.tssAccYear}::char(9)
         AND tev_event_code = ${TillEventCode.NO_SALE}`;
    return {
      tssBillCount: docs.bills,
      tssReturnCount: docs.returns,
      tssReceiptCount: money.receipts,
      tssPaymentCount: money.payments,
      tssExpenseCount: money.expenses,
      tssNoSaleCount: noSale.n,
      tssNetSales: dec(docs.bill_amt).minus(dec(docs.return_amt)),
    };
  }

  /**
   * The ledger a non-cash variance posts against: its tender's own
   * (acc_tender_master.tnd_ledger_id). A variance naming no tender with a ledger is
   * TILL_LEDGER_UNMAPPED.
   */
  private async tenderLedger(tx: Tx, tenderId: string | null, typeId: number): Promise<string> {
    const tender = tenderId
      ? await tx.accTenderMaster.findUnique({
          where: { tndId: tenderId },
          select: { tndLedgerId: true },
        })
      : null;
    if (!tender?.tndLedgerId) {
      throwTill(
        TillErrorCode.LEDGER_UNMAPPED,
        `A tender type ${typeId} variance names no tender with a ledger, so it has nothing to post to`,
        'tvrTenderId',
      );
    }
    return tender.tndLedgerId;
  }

  /**
   * The blind close (§5.4): whether the caller may see the expected / variance figures — always
   * once CLOSED or VOIDED, always under an OPEN count (tss_count_mode, else till.blind_close),
   * never the session's own cashier while blind; otherwise Till Sessions (273) OVERRIDE decides.
   */
  private async expectedVisible(
    session: TillSession,
    settings: TillSettings,
    asOperator: boolean,
  ): Promise<boolean> {
    if (
      (session.tssStatus as TillSessionStatus) === TillSessionStatus.CLOSED ||
      (session.tssStatus as TillSessionStatus) === TillSessionStatus.VOIDED
    ) {
      return true;
    }
    const blind = session.tssCountMode ? session.tssCountMode === 'BLIND' : settings.blindClose;
    if (!blind) {
      return true;
    }
    if (asOperator) {
      return false;
    }
    return (await this.context.rights(TILL_MENU.SESSIONS)).override;
  }

  /**
   * The sessions/get payload. Per tender the expectation (TillLedgerService.expected) — on a
   * session no longer live, the figures frozen in its CLOSE-stage till_variance rows — and what
   * the final count's lines add up to; `visible` false nulls every expected / variance figure
   * (expectedVisible). Plus the counter, the cashier, the drop safe (dropSafeFor, notes 110 §3),
   * the counts and net sales (frozen on a CLOSED / VOIDED session, else countTotals), the cash
   * gauge while billing (cashState — shown blind too), the movements, the variances (only when
   * visible) and the receipt state (receiptOf, notes 114).
   */
  private async toPayload(
    session: TillSession & {
      counter: { tcnCode: string; tcnName: string; tcnSafeId: string | null };
    },
    visible: boolean,
  ): Promise<TillSessionPayload> {
    const operator = await this.prisma.userMaster.findUnique({
      where: { usrId: session.tssOperatorId },
      select: { usrLoginName: true, usrDisplayName: true },
    });
    const dropSafe = await this.ledger.dropSafeFor(this.prisma, {
      companyId: session.tssCompanyId,
      branchId: session.tssBranchId,
      counterSafeId: session.counter.tcnSafeId,
    });
    const [movements, variances, finalLines] = await Promise.all([
      this.prisma.tillCashMovement.findMany({
        where: { tcmSessionId: session.tssId, tcmAccYear: session.tssAccYear, tcmIsDeleted: false },
        orderBy: { tcmCreatedOn: 'asc' },
      }),
      this.prisma.tillVariance.findMany({
        where: { tvrSessionId: session.tssId, tvrAccYear: session.tssAccYear, tvrIsDeleted: false },
        orderBy: [{ tvrStage: 'desc' }, { tvrTenderTypeId: 'asc' }],
      }),
      session.tssCloseCountId
        ? this.prisma.tillCountLine.findMany({
            where: { tclCountId: session.tssCloseCountId, tclAccYear: session.tssAccYear },
          })
        : Promise.resolve([]),
    ]);

    const live = [
      TillSessionStatus.OPEN,
      TillSessionStatus.SUSPENDED,
      TillSessionStatus.COUNTING,
    ].includes(session.tssStatus as TillSessionStatus);
    const expectations = await this.ledger.expected(this.prisma, this.expectationSession(session));
    const closeVariance = variances.filter(
      (v) => v.tvrStage === 'CLOSE' && v.tvrStatus !== 'REVERSED',
    );
    const tenders: TillSessionTenderPayload[] = expectations.map((e) => {
      const frozen = live
        ? undefined
        : closeVariance.find(
            (v) => v.tvrTenderTypeId === e.tenderTypeId && v.tvrTenderId === e.tenderId,
          );
      const counted =
        frozen?.tvrCounted ??
        (e.closeMode === TenderCloseMode.DENOM || e.closeMode === TenderCloseMode.SLIPS
          ? finalLines.length > 0
            ? finalLines
                .filter((l) =>
                  e.tenderTypeId === CASH_TENDER_TYPE_ID
                    ? l.tclTenderTypeId === CASH_TENDER_TYPE_ID
                    : l.tclTenderTypeId === e.tenderTypeId &&
                      (l.tclTenderId ?? e.tenderId) === e.tenderId,
                )
                .reduce((s, l) => s.plus(dec(l.tclAmount)), ZERO)
            : null
          : null);
      const show = (v: Prisma.Decimal | null | undefined): number | null =>
        visible ? num(v ?? ZERO) : null;
      const expected = frozen ? dec(frozen.tvrExpected) : e.expected;
      return {
        tenderTypeId: e.tenderTypeId,
        tenderTypeName: e.tenderTypeName,
        tenderId: e.tenderId,
        tenderName: e.tenderName,
        closeMode: e.closeMode,
        openAmount: show(frozen ? dec(frozen.tvrOpenAmount) : e.open),
        salesAmount: show(frozen ? dec(frozen.tvrSalesAmount) : e.sales),
        refundAmount: show(frozen ? dec(frozen.tvrRefundAmount) : e.refund),
        receiptAmount: show(frozen ? dec(frozen.tvrReceiptAmount) : e.receipt),
        paymentAmount: show(frozen ? dec(frozen.tvrPaymentAmount) : e.payment),
        expenseAmount: show(frozen ? dec(frozen.tvrExpenseAmount) : e.expense),
        movedIn: show(frozen ? dec(frozen.tvrMovedIn) : e.movedIn),
        movedOut: show(frozen ? dec(frozen.tvrMovedOut) : e.movedOut),
        paidFromBank: show(e.paidFromBank),
        txnCount: visible ? (frozen ? frozen.tvrTxnCount : e.txnCount) : null,
        noRefCount: e.noRefCount,
        expected: show(expected),
        counted: counted === null || counted === undefined ? null : num(dec(counted)),
        variance:
          visible && counted !== null && counted !== undefined
            ? num(dec(counted).minus(expected))
            : null,
      };
    });

    const hide = (v: Prisma.Decimal | null): number | null => (visible ? num(v ?? ZERO) : null);
    // The tss_*_count columns are written only by close(): until then (a reopened session
    // included, whose columns still hold its first close) the documents are counted.
    const ended = [TillSessionStatus.CLOSED, TillSessionStatus.VOIDED].includes(
      session.tssStatus as TillSessionStatus,
    );
    const totals: SessionTotals = ended ? session : await this.countTotals(this.prisma, session);
    return {
      tssId: session.tssId,
      tssAccYear: session.tssAccYear,
      tssCompanyId: session.tssCompanyId,
      tssBranchId: session.tssBranchId,
      tssDayId: session.tssDayId,
      tssBusinessDate: isoDateOf(session.tssBusinessDate),
      tssCounterId: session.tssCounterId,
      counterCode: session.counter.tcnCode,
      counterName: session.counter.tcnName,
      dropSafeName: dropSafe?.name ?? null,
      tssDeviceId: session.tssDeviceId,
      tssOperatorId: session.tssOperatorId,
      operatorName: operator?.usrDisplayName ?? operator?.usrLoginName ?? null,
      tssSessionNo: session.tssSessionNo,
      tssDaySeq: session.tssDaySeq,
      tssStatus: session.tssStatus as TillSessionStatus,
      tssOpenedOn: session.tssOpenedOn.toISOString(),
      tssFloatMode: session.tssFloatMode as TillFloatMode,
      tssPrevSessionId: session.tssPrevSessionId,
      tssFloatIssued: num(session.tssFloatIssued),
      tssFloatCounted: num(session.tssFloatCounted),
      tssFloatVariance: num(dec(session.tssFloatCounted).minus(dec(session.tssFloatIssued))),
      tssSuspendCount: session.tssSuspendCount,
      tssSuspendedOn: session.tssSuspendedOn?.toISOString() ?? null,
      tssBillingEndedOn: session.tssBillingEndedOn?.toISOString() ?? null,
      tssCountMode: session.tssCountMode as 'BLIND' | 'OPEN' | null,
      tssCountPlace: session.tssCountPlace as 'COUNTER' | 'CASH_OFFICE' | null,
      tssCountAttempts: session.tssCountAttempts,
      tssCountedOn: session.tssCountedOn?.toISOString() ?? null,
      tssClosedOn: session.tssClosedOn?.toISOString() ?? null,
      tssClosedBy: session.tssClosedBy,
      tssZNo: session.tssZNo,
      tssForceClosed: session.tssForceClosed,
      tssForceReasonId: session.tssForceReasonId,
      tssReopenCount: session.tssReopenCount,
      tssPrintCount: session.tssPrintCount,
      tssVarianceStatus: session.tssVarianceStatus as TillSessionVarianceStatus,
      totals: {
        billCount: totals.tssBillCount,
        returnCount: totals.tssReturnCount,
        receiptCount: totals.tssReceiptCount,
        paymentCount: totals.tssPaymentCount,
        expenseCount: totals.tssExpenseCount,
        netSales: hide(totals.tssNetSales),
        cashExpected: hide(session.tssCashExpected),
        cashCounted: hide(session.tssCashCounted),
        cashVariance: hide(dec(session.tssCashCounted).minus(dec(session.tssCashExpected))),
        noncashExpected: hide(session.tssNoncashExpected),
        noncashCounted: hide(session.tssNoncashCounted),
        noncashVariance: hide(
          dec(session.tssNoncashCounted).minus(dec(session.tssNoncashExpected)),
        ),
        handedOver: num(session.tssHandedOver),
        floatLeft: num(session.tssFloatLeft),
      },
      expectedVisible: visible,
      cashLimit: MOVABLE.includes(session.tssStatus as TillSessionStatus)
        ? await this.cashState(this.prisma, session).then(
            ({ state, gauge, alertLimit, blockLimit }) => ({
              state,
              gauge,
              alertLimit,
              blockLimit,
            }),
          )
        : null,
      tenders,
      movements: movements.map(
        (m): TillMovementPayload => ({
          tcmId: m.tcmId,
          tcmAccYear: m.tcmAccYear,
          tcmKind: m.tcmKind as TillMovementKind,
          tcmDocNo: m.tcmDocNo,
          tcmDocDate: isoDateOf(m.tcmDocDate),
          tcmAmount: num(m.tcmAmount),
          tcmSafeId: m.tcmSafeId,
          tcmVoucherId: m.tcmVoucherId,
          tcmStatus: m.tcmStatus as 'POSTED' | 'VOIDED',
          tcmCreatedOn: m.tcmCreatedOn.toISOString(),
          tcmReceiptStatus: (m.tcmReceiptStatus as TillReceiptStatus | null) ?? null,
          tcmReceivedAmount: m.tcmReceivedAmount === null ? null : num(m.tcmReceivedAmount),
          tcmReceivedOn: m.tcmReceivedOn?.toISOString() ?? null,
        }),
      ),
      variances: visible
        ? variances.map(
            (v): TillVariancePayload => ({
              tvrId: v.tvrId,
              tvrAccYear: v.tvrAccYear,
              tvrStage: v.tvrStage as TillVarianceStage,
              tvrMovementId: v.tvrMovementId,
              tvrTenderTypeId: v.tvrTenderTypeId,
              tvrTenderId: v.tvrTenderId,
              tvrExpected: num(v.tvrExpected),
              tvrCounted: num(v.tvrCounted),
              tvrVariance: num(dec(v.tvrCounted).minus(dec(v.tvrExpected))),
              tvrTolerance: num(v.tvrTolerance),
              tvrTreatment: v.tvrTreatment as TillVarianceTreatment,
              tvrReasonId: v.tvrReasonId,
              tvrStatus: v.tvrStatus as 'OPEN' | 'POSTED' | 'REVERSED',
              tvrVoucherId: v.tvrVoucherId,
              tvrApprovalId: v.tvrApprovalId,
              tvrDecidedBy: v.tvrDecidedBy,
              tvrRecoveryLedgerId: v.tvrRecoveryLedgerId,
            }),
          )
        : [],
      ...(await this.receiptOf(movements, session.tssOperatorId)),
    };
  }

  /** Notes 114 — the session's cash receipt: its state, what still waits, the latest receipt. */
  private async receiptOf(
    movements: Parameters<typeof receiptStateOf>[0],
    operatorId: string | null,
  ) {
    const bags = movements.filter(
      (m) => m.tcmStatus === 'POSTED' && !m.tcmIsDeleted && m.tcmReceiptStatus !== null,
    );
    const latest = bags
      .filter((m) => m.tcmReceivedOn !== null)
      .sort((a, b) => b.tcmReceivedOn!.getTime() - a.tcmReceivedOn!.getTime())[0];
    const receiver = latest?.tcmReceivedBy
      ? await this.prisma.userMaster.findUnique({
          where: { usrId: latest.tcmReceivedBy },
          select: { usrLoginName: true, usrDisplayName: true },
        })
      : null;
    return {
      receiptState: receiptStateOf(movements),
      cashAwaiting: num(
        bags
          .filter((m) => m.tcmReceiptStatus === TillReceiptStatus.AWAITING)
          .reduce((sum, m) => sum.plus(dec(m.tcmAmount)), ZERO),
      ),
      receivedBy: latest?.tcmReceivedBy ?? null,
      receivedByName: receiver ? receiver.usrDisplayName?.trim() || receiver.usrLoginName : null,
      receivedOn: latest?.tcmReceivedOn?.toISOString() ?? null,
      receivedBySelf: !!latest?.tcmReceivedBy && latest.tcmReceivedBy === operatorId,
    };
  }

  /** The session fields TillLedgerService.expected reads (ExpectationSession). */
  private expectationSession(session: TillSession) {
    return {
      tssId: session.tssId,
      tssAccYear: session.tssAccYear,
      tssCompanyId: session.tssCompanyId,
      tssBranchId: session.tssBranchId,
      tssFloatCounted: dec(session.tssFloatCounted),
      tssClosedOn: session.tssClosedOn,
    };
  }

  /** What TillPostingService stamps on a till voucher (PostingSession), dated `businessDate`. */
  private postingSession(session: TillSession, businessDate: string): PostingSession {
    return {
      tssId: session.tssId,
      tssAccYear: session.tssAccYear,
      tssCompanyId: session.tssCompanyId,
      tssBranchId: session.tssBranchId,
      tssTenantId: session.tssTenantId,
      tssDayId: session.tssDayId,
      tssCounterId: session.tssCounterId,
      tssDeviceId: session.tssDeviceId,
      sessionNo: session.tssSessionNo,
      businessDate,
    };
  }

  /**
   * A till_event on the session — its day, counter and number filled in — by the caller, on
   * their device or, from the office, the session's.
   */
  private async logSessionEvent(
    tx: Tx,
    session: TillSession,
    caller: TillCaller,
    code: TillEventCode,
    payload: Record<string, unknown>,
  ): Promise<void> {
    await this.events.log(tx, {
      companyId: session.tssCompanyId,
      branchId: session.tssBranchId,
      accYear: session.tssAccYear,
      code,
      sessionId: session.tssId,
      dayId: session.tssDayId,
      counterId: session.tssCounterId,
      deviceId: caller.deviceId ?? session.tssDeviceId,
      userId: caller.userId,
      srcRefno: session.tssSessionNo,
      payload: payload as Prisma.InputJsonValue,
    });
  }
}

const UUID_LIKE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** A uuid in shape — today's client sends a random one per run, which names no session (§4). */
function isUuidLike(value: string): boolean {
  return UUID_LIKE.test(value);
}

/** The (type, tender) key a count line and an expectation row are matched on; '*' = none named. */
function tenderKey(typeId: number, tenderId: string | null): string {
  return `${typeId}|${tenderId ?? '*'}`;
}

/** A batch-total line (card / UPI slips): its gap is not in the drawer (notes 99 §1). */
function isSlipRow(row: { expectation: { closeMode: TenderCloseMode } }): boolean {
  return row.expectation.closeMode === TenderCloseMode.SLIPS;
}

/**
 * Notes 113 / 114 — the session's cash receipt, over its live bags that waited
 * for a receipt (tcm_receipt_status set): any AWAITING → AWAITING; any received
 * for other than was handed over → DIFFERENCE; else APPROVED; none → NONE.
 */
function receiptStateOf(
  movements: {
    tcmStatus: string;
    tcmIsDeleted: boolean;
    tcmReceiptStatus: string | null;
    tcmAmount: Prisma.Decimal;
    tcmReceivedAmount: Prisma.Decimal | null;
    tcmReceivedBy: string | null;
    tcmReceivedOn: Date | null;
  }[],
): TillCashReceiptState {
  const bags = movements.filter(
    (m) => m.tcmStatus === 'POSTED' && !m.tcmIsDeleted && m.tcmReceiptStatus !== null,
  );
  if (bags.length === 0) {
    return TillCashReceiptState.NONE;
  }
  if (bags.some((m) => m.tcmReceiptStatus === TillReceiptStatus.AWAITING)) {
    return TillCashReceiptState.AWAITING;
  }
  return bags.some((m) => !dec(m.tcmReceivedAmount).equals(dec(m.tcmAmount)))
    ? TillCashReceiptState.DIFFERENCE
    : TillCashReceiptState.APPROVED;
}

/** The same test on a written variance: only a SLIPS row carries a slip count (varianceRow). */
function isSlipVariance(v: { tvrSlipCount: number | null }): boolean {
  return v.tvrSlipCount !== null;
}

// re-exported for the controller's 400s
export { throwTillBadRequest };
