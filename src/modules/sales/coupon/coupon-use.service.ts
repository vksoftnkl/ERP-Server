import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Prisma } from '@prisma/client';
import { type UserWording, wordingFor } from 'src/common/error-wording/error-wording';
import { isOfflineSite } from '../../../config/offline-site';
import { accYearOf } from '../posting/sales-doc.utils';
import { type CouponBillKeys, type CouponClient, CouponUseReader } from './coupon-use.reader';
import {
  type AskedCoupon,
  COUPON_REASONS,
  type CouponBill,
  type CouponLine,
  type CouponReason,
  type CouponResult,
  type CouponVerdict,
  amountWords,
  conditionLines,
  costOf,
  figuresChanged,
  givesText,
  judgeCoupons,
  paidByReason,
  workDates,
} from './coupon-use.rule';

type Amount = Prisma.Decimal.Value;
const dec = (v: Amount | null | undefined): Prisma.Decimal => new Prisma.Decimal(v ?? 0);
const PAISA = dec('0.01');

// ─── what the bill hands over ─────────────────────────────────────────────────

/** A bill line as the screen sent it; the coupon part is taken out here. */
export interface CouponLineInput {
  lineNo: number;
  itemId: string;
  itemUnitId: string;
  priceLevel: number;
  isFree: boolean;
  schemeId: string | null;
  netQty: Amount;
  /** What leaves the stock: this many units of `toBaseFactor` (null = the unit's own factor). */
  stockQty: Amount;
  toBaseFactor: Amount | null;
  /** sbi_net_gross: after the coupon. */
  netGross: Amount;
  /** sbi_coupon_amt */
  couponAmt: Amount;
  /** Item and special discount typed on the line. */
  typedDisc: Amount;
  schDisc: Amount;
  /** sbi_bill_sch_amt: bill offer + coupon. */
  billSchAmt: Amount;
  chargeBefore: Amount;
  chargeAfter: Amount;
  gstPerc: Amount;
  cessPerc: Amount;
  cessPerUnit: Amount;
  /** sbi_cgst_amt + sbi_sgst_amt; null on an IGST line. */
  localGst: Amount | null;
  /** sbi_cost_pre_tax */
  cost: Amount | null;
}

export interface CouponBillInput extends CouponBillKeys {
  /** Null, or the walk-in customer, with `isWalkIn`. */
  custId: string | null;
  isWalkIn: boolean;
  billType: string;
  priceLevel: number;
  /** The branch's business day, never the bill's own date. */
  day: string;
  roundOffStep: Amount;
  /** The charges' own GST + TCS - cash discount: in the bill total, on no line. */
  extra: Amount;
  /** The part of `extra` that is in no CGST or SGST of the charges. */
  extraOdd: Amount;
  /** Null = no payment in the request yet. */
  paid: CouponBill['paid'];
  roundOff: Amount;
  billAmt: Amount;
  lines: CouponLineInput[];
  coupons: Array<{ lcpCode: string; amount?: Amount | null }>;
}

// ─── what the bill gets back ──────────────────────────────────────────────────

export interface CouponCheckAnswer {
  coupons: Array<{
    lcpId: string | null;
    lcpCode: string;
    lcbId: string | null;
    lcbName: string | null;
    ok: boolean;
    amount: number;
    amountText: string;
    validUpto: string | null;
    conditions: string[];
    custName: string | null;
    givenOn: string | null;
    reason: (CouponReason & { user: UserWording | null }) | null;
    warning: (CouponReason & { user: UserWording | null }) | null;
  }>;
  lines: Array<{ lineNo: number; couponAmt: number }>;
  freeLines: Array<{
    lcpCode: string;
    itemId: string;
    itemUnitId: string;
    itemName: string | null;
    qty: number;
    /** Always 0: a free line is billed at rate 0. */
    rate: number;
    worth: number;
    taxPerc: number;
    schemeId: string;
    schemeName: string;
  }>;
  totals: { couponDisc: number; couponWithGst: number; roundOff: number; billAmt: number };
  customerCoupons: Array<{
    lcpCode: string;
    lcbName: string;
    validUpto: string | null;
    gives: string;
  }>;
}

/** The coupons of a save, judged under lock: hand `uses` to `record`. */
export interface CouponJudgement {
  refusals: CouponReason[];
  warnings: CouponReason[];
  uses: CouponUse[];
  /** The hidden offers of the coupons on this bill: allowed on its free lines, and no offer of their own. */
  schemeIds: string[];
}

export interface CouponUse {
  lcpId: string;
  lcbId: string;
  /** Discount, or the selling value of the free goods. */
  amount: Prisma.Decimal;
  percent: Prisma.Decimal;
  /** The day it was first used on this bill: an amend keeps it. Null = used now. */
  day: string | null;
}

/** Who and where, for the rows of loyalty_coupon_txn. */
export interface CouponUseStamp {
  day: string;
  billRefno: string | null;
  custId: string | null;
  billAmt: Amount;
  userId: string | null;
  sessionId: string | null;
  deviceId: string | null;
  /** lct_created_by */
  actor: string;
}

export interface BillCoupon {
  lcpId: string;
  lcpCode: string;
  lcbName: string;
  amount: number;
}

/** One row for loyalty_coupon_txn. `amount` is negative only on a row that takes another back. */
export interface CouponTxnRow {
  compId: string;
  branchId: string;
  accYear: string;
  lcpId: string;
  lcbId: string;
  custId: string | null;
  txnType: 'DISCOUNT';
  rowNo: number;
  amount: Prisma.Decimal;
  txnDate: string;
  billAmount: Prisma.Decimal;
  percentApplied: Prisma.Decimal;
  srcModule: 'SALES';
  srcDocType: 'SALE_BILL';
  srcDocId: string;
  srcAccYear: string;
  srcDocRefno: string | null;
  reversalOfId: string | null;
  reversalOfAccYear: string | null;
  reversalReason: string | null;
  userId: string | null;
  sessionId: string | null;
  deviceId: string | null;
  createdBy: string;
}

/**
 * Writes loyalty_coupon_txn and brings the number's and the coupon's totals up to date. LoyaltyLedgerService is the only
 * writer of that table; the module gives it under this name.
 */
export abstract class CouponTxnWriter {
  abstract writeCouponTxnRows(tx: Prisma.TransactionClient, rows: CouponTxnRow[]): Promise<number>;
}

/**
 * A coupon on the Sales Bill (plan step 3). The bill calls:
 *   preview  for the check while billing; writes and locks nothing;
 *   lock     in its transaction right after the header lock, before any order or stock row;
 *   judge    with its other checks, for a post and an amend;
 *   reverse  then `record`, once the bill has its number;
 *   reverse  alone in a cancel or void;
 *   paymentReason  when only the payment of a posted bill is changed;
 *   ofBill   when a posted bill is read.
 * The server works out every figure; the screen shows them.
 */
@Injectable()
export class CouponUseService {
  constructor(
    private readonly reader: CouponUseReader,
    private readonly writer: CouponTxnWriter,
    private readonly config: ConfigService,
  ) {}

  /** What the coupons do to this bill now. A coupon that does not work says why; the call itself never fails. */
  async preview(client: CouponClient, input: CouponBillInput): Promise<CouponCheckAnswer> {
    const bill = await this.billOf(client, input);
    if (isOfflineSite(this.config)) return this.offlineAnswer(input, bill);
    const asked = await this.asked(client, input);
    const result = judgeCoupons(asked, bill);
    return {
      ...this.answer(result, bill),
      customerCoupons: await this.customerCoupons(client, input),
    };
  }

  /**
   * Locks the coupons this save touches: the numbers asked for, those the bill already uses, and `givenLcpIds`, the
   * numbers it gave (CouponGiveService.givenIds). False when there are none, so nothing has to be taken back either.
   */
  async lock(
    tx: Prisma.TransactionClient,
    bill: CouponBillKeys,
    codes: string[],
    day: string,
    givenLcpIds: string[] = [],
  ): Promise<boolean> {
    const found = await this.reader.find(tx, bill.companyId, codes);
    const before = await this.reader.usesOf(tx, bill, day);
    const used = [...found.flatMap((f) => f.lcpId ?? []), ...before.map((u) => u.lcpId)];
    await this.reader.lock(tx, bill.companyId, [...new Set(used)], givenLcpIds);
    return used.length > 0 || givenLcpIds.length > 0;
  }

  /** The same checks as `preview` at the save, on the rows `lock` holds, and against the figures the screen sent. */
  async judge(client: CouponClient, input: CouponBillInput): Promise<CouponJudgement> {
    const none: CouponJudgement = { refusals: [], warnings: [], uses: [], schemeIds: [] };
    if (input.coupons.length === 0) return none;
    if (isOfflineSite(this.config)) return { ...none, refusals: [COUPON_REASONS.offline()] };

    const bill = await this.billOf(client, input);
    const asked = await this.asked(client, input);
    const result = judgeCoupons(asked, bill);
    const refusals = result.coupons.flatMap((v) => v.reason ?? []);
    const sent = {
      coupons: this.sentAmounts(input, asked),
      lineAmt: new Map(input.lines.map((l) => [l.lineNo, dec(l.couponAmt)])),
      roundOff: dec(input.roundOff),
      billAmt: dec(input.billAmt),
    };
    if (refusals.length === 0 && figuresChanged(result, sent, bill)) {
      refusals.push(COUPON_REASONS.changed());
    }
    return {
      refusals,
      warnings: result.coupons.flatMap((v) => v.warning ?? []),
      uses: refusals.length > 0 ? [] : result.coupons.flatMap((v) => this.useOf(v) ?? []),
      schemeIds: result.coupons.flatMap((v) => v.number?.kind.scheme.id ?? []),
    };
  }

  /** Why the coupons on a posted bill do not allow this payment; null when they do. `paid` is asked only if one minds. */
  async paymentReason(
    client: CouponClient,
    bill: CouponBillKeys,
    day: string,
    paid: () => Promise<NonNullable<CouponBill['paid']>>,
  ): Promise<CouponReason | null> {
    const rules = (await this.reader.usesOf(client, bill, day)).filter((u) => u.paidBy !== 'ANY');
    if (rules.length === 0) return null;
    const how = await paid();
    return rules.map((u) => paidByReason(u.paidBy, how)).find((r) => r !== null) ?? null;
  }

  /** Writes one use per coupon. The bill's earlier uses must be taken back first. */
  async record(
    tx: Prisma.TransactionClient,
    bill: CouponBillKeys & { billId: string },
    uses: CouponUse[],
    stamp: CouponUseStamp,
  ): Promise<number> {
    if (uses.length === 0) return 0;
    const last = await this.reader.lastRowNos(tx, bill, stamp.day);
    return this.writer.writeCouponTxnRows(
      tx,
      uses.map((u) => ({
        ...this.rowBase(bill, { ...stamp, day: u.day ?? stamp.day }),
        lcpId: u.lcpId,
        lcbId: u.lcbId,
        custId: stamp.custId,
        rowNo: (last.get(u.lcpId) ?? 0) + 1,
        amount: u.amount,
        billAmount: dec(stamp.billAmt),
        percentApplied: u.percent,
        reversalOfId: null,
        reversalOfAccYear: null,
        reversalReason: null,
      })),
    );
  }

  /**
   * Takes back every use this bill still has: cancel, void, and the old side of an amend. The bill holds `lock`. Answers
   * the numbers it freed (lcp_id), for CouponGiveService.dropFreed.
   */
  async reverse(
    tx: Prisma.TransactionClient,
    bill: CouponBillKeys & { billId: string },
    stamp: Omit<CouponUseStamp, 'billAmt' | 'custId'>,
    reason: string,
  ): Promise<string[]> {
    const uses = await this.reader.usesOf(tx, bill, stamp.day);
    if (uses.length === 0) return [];
    const last = await this.reader.lastRowNos(tx, bill, stamp.day);
    await this.writer.writeCouponTxnRows(
      tx,
      uses.map((u) => ({
        ...this.rowBase(bill, stamp),
        lcpId: u.lcpId,
        lcbId: u.lcbId,
        custId: u.custId,
        rowNo: (last.get(u.lcpId) ?? 0) + 1,
        amount: u.amount.negated(),
        billAmount: u.billAmt,
        percentApplied: u.percent,
        reversalOfId: u.lctId,
        reversalOfAccYear: u.accYear,
        reversalReason: reason.slice(0, 250),
      })),
    );
    return uses.map((u) => u.lcpId);
  }

  /** The coupons a posted bill uses. */
  async ofBill(client: CouponClient, bill: CouponBillKeys, day: string): Promise<BillCoupon[]> {
    const uses = await this.reader.usesOf(client, bill, day);
    return uses.map(({ lcpId, lcpCode, lcbName, amount }) => ({
      lcpId,
      lcpCode,
      lcbName,
      amount: amount.toNumber(),
    }));
  }

  // ─── the bill, as the rules read it ─────────────────────────────────────────

  private async billOf(client: CouponClient, input: CouponBillInput): Promise<CouponBill> {
    const facts = await this.reader.items(
      client,
      input.lines.map((l) => l.itemId),
    );
    const factors = await this.reader.unitFactors(
      client,
      input.lines.filter((l) => l.isFree).map((l) => l.itemUnitId),
    );
    const custId = input.isWalkIn ? null : input.custId;
    return {
      branchId: input.branchId,
      cust: custId ? await this.reader.customer(client, input.companyId, custId) : null,
      billType: input.billType.toUpperCase(),
      day: input.day,
      time: await this.reader.clock(client),
      roundOffStep: dec(input.roundOffStep),
      extra: dec(input.extra),
      extraOdd: dec(input.extraOdd),
      paid: input.paid,
      lines: input.lines.map((l): CouponLine => {
        const item = facts.get(l.itemId);
        const unit = factors.get(l.itemUnitId);
        const offer = dec(l.schDisc).plus(dec(l.billSchAmt)).minus(dec(l.couponAmt));
        return {
          lineNo: l.lineNo,
          itemId: l.itemId,
          unitId: l.itemUnitId,
          itemName: item?.name ?? '',
          groupId: item?.groupId ?? '',
          categoryId: item?.categoryId ?? '',
          brandId: item?.brandId ?? '',
          sectionId: item?.sectionId ?? '',
          priceLevel: l.priceLevel,
          isFree: l.isFree,
          schemeId: l.schemeId,
          netQty: dec(l.netQty),
          stockQty:
            unit?.gt(0) && l.toBaseFactor !== null
              ? dec(l.stockQty).times(l.toBaseFactor).div(unit).toDecimalPlaces(3)
              : dec(l.stockQty),
          // Six places: more than any rate needs, and it drops the noise of a sent double.
          value: dec(l.netGross).plus(dec(l.couponAmt)).toDecimalPlaces(6),
          chargeBefore: dec(l.chargeBefore),
          chargeAfter: dec(l.chargeAfter),
          gstPerc: dec(l.gstPerc),
          cessPerc: dec(l.cessPerc),
          cessPerUnit: dec(l.cessPerUnit),
          // Two places drop the noise of two doubles added.
          localGst: l.localGst === null ? null : dec(l.localGst).toDecimalPlaces(2),
          hasOffer: l.schemeId !== null || offer.gte(PAISA),
          hasTypedDisc: dec(l.typedDisc).gt(0),
          cost: l.cost === null ? null : dec(l.cost),
        };
      }),
    };
  }

  /** The coupons asked for, each number once; those the bill already has come first, so a limit hits the new one. */
  private async asked(client: CouponClient, input: CouponBillInput): Promise<AskedCoupon[]> {
    const codes = input.coupons.map((c) => c.lcpCode);
    const found = await this.reader.find(client, input.companyId, codes);
    const numbers = await this.reader.numbers(
      client,
      { ...input, custId: input.isWalkIn ? null : input.custId },
      [...new Set(found.flatMap((f) => f.lcpId ?? []))],
    );
    const seen = new Set<string>();
    const asked = found.flatMap((f): AskedCoupon[] => {
      const key = f.lcpId ?? f.typed.trim().toUpperCase();
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ typed: f.typed.trim(), number: numbers.get(f.lcpId ?? '') ?? null, many: f.many }];
    });
    const isOwn = (a: AskedCoupon): number => (a.number?.own ? 0 : 1);
    return asked.sort((a, b) => isOwn(a) - isOwn(b));
  }

  private sentAmounts(input: CouponBillInput, asked: AskedCoupon[]): Map<string, Prisma.Decimal> {
    const byCode = new Map(input.coupons.map((c) => [c.lcpCode.trim(), c.amount]));
    const sent = new Map<string, Prisma.Decimal>();
    for (const a of asked) {
      const amount = byCode.get(a.typed);
      if (a.number && amount !== null && amount !== undefined)
        sent.set(a.number.lcpId, dec(amount));
    }
    return sent;
  }

  private useOf(v: CouponVerdict): CouponUse | null {
    if (!v.number || v.reason) return null;
    // ck_lct_amount_nonzero: free goods without a price still need a figure.
    const amount = Prisma.Decimal.max(costOf(v), PAISA);
    const { lcpId, kind, own } = v.number;
    return { lcpId, lcbId: kind.lcbId, amount, percent: v.percent, day: own?.day ?? null };
  }

  private rowBase(
    bill: CouponBillKeys & { billId: string },
    stamp: Omit<CouponUseStamp, 'billAmt' | 'custId'>,
  ) {
    return {
      compId: bill.companyId,
      branchId: bill.branchId,
      accYear: accYearOf(stamp.day),
      txnType: 'DISCOUNT' as const,
      txnDate: stamp.day,
      srcModule: 'SALES' as const,
      srcDocType: 'SALE_BILL' as const,
      srcDocId: bill.billId,
      srcAccYear: bill.accYear,
      srcDocRefno: stamp.billRefno,
      userId: stamp.userId,
      sessionId: stamp.sessionId,
      deviceId: stamp.deviceId,
      createdBy: stamp.actor,
    };
  }

  // ─── the answer of the check ────────────────────────────────────────────────

  private answer(
    result: CouponResult,
    bill: CouponBill,
  ): Omit<CouponCheckAnswer, 'customerCoupons'> {
    const { totals } = result;
    return {
      coupons: result.coupons.map((v) => ({
        lcpId: v.number?.lcpId ?? null,
        lcpCode: v.number?.code ?? v.typed,
        lcbId: v.number?.kind.lcbId ?? null,
        lcbName: v.number?.kind.name ?? null,
        ok: v.reason === null,
        amount: v.amount.toNumber(),
        amountText: amountWords(v),
        validUpto: v.number ? workDates(v.number).upto : null,
        conditions: v.number ? conditionLines(v.number.kind) : [],
        custName: v.number?.custName ?? null,
        givenOn: v.number?.givenOn ?? null,
        reason: worded(v.reason),
        warning: worded(v.warning),
      })),
      lines: bill.lines.map((l) => ({
        lineNo: l.lineNo,
        couponAmt: (result.lineAmt.get(l.lineNo) ?? dec(0)).toNumber(),
      })),
      freeLines: result.coupons.flatMap((v) =>
        v.free && v.number
          ? [
              {
                lcpCode: v.number.code,
                itemId: v.free.itemId,
                itemUnitId: v.free.unitId,
                itemName: v.free.slab.freeItemName,
                qty: v.free.slab.freeQty.toNumber(),
                rate: 0,
                worth: v.free.worth.toNumber(),
                taxPerc: v.free.taxPerc.toNumber(),
                schemeId: v.number.kind.scheme.id,
                schemeName: v.number.kind.name,
              },
            ]
          : [],
      ),
      totals: {
        couponDisc: totals.couponDisc.toNumber(),
        couponWithGst: totals.couponWithGst.toNumber(),
        roundOff: totals.roundOff.toNumber(),
        billAmt: totals.billAmt.toNumber(),
      },
    };
  }

  /** At a branch working offline its copy of the coupons may be old, so none is looked up. */
  private offlineAnswer(input: CouponBillInput, bill: CouponBill): CouponCheckAnswer {
    const nothing = judgeCoupons([], bill);
    const coupons = input.coupons.map(
      (c): CouponVerdict => ({
        typed: c.lcpCode.trim(),
        number: null,
        reason: COUPON_REASONS.offline(),
        warning: null,
        amount: dec(0),
        percent: dec(0),
        free: null,
      }),
    );
    return { ...this.answer({ ...nothing, coupons }, bill), customerCoupons: [] };
  }

  private async customerCoupons(
    client: CouponClient,
    input: CouponBillInput,
  ): Promise<CouponCheckAnswer['customerCoupons']> {
    if (input.isWalkIn || !input.custId) return [];
    const rows = await this.reader.customerCoupons(client, input);
    const { kinds } = await this.reader.kinds(client, input, [
      ...new Set(rows.map((r) => r.lcbId)),
    ]);
    return rows.flatMap((r) => {
      const kind = kinds.get(r.lcbId);
      return kind
        ? [
            {
              lcpCode: r.lcpCode,
              lcbName: kind.name,
              validUpto: r.validUpto,
              gives: givesText(kind),
            },
          ]
        : [];
    });
  }
}

/** The reason with its words from the message table: this answer's errors are inside `data`, no filter words them. */
function worded(reason: CouponReason | null): (CouponReason & { user: UserWording | null }) | null {
  return reason ? { ...reason, user: wordingFor({ ...reason }) } : null;
}
