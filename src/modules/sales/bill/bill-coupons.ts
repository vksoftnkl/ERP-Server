import type { SaleBill } from '@prisma/client';
import type { GiveNote } from '../coupon/coupon-give.rule';
import type { GivingBillKeys, GivingLook } from '../coupon/coupon-give.service';
import type { CouponBillInput } from '../coupon/coupon-use.service';
import {
  type BillSnapshot,
  type BillSnapshotItem,
  chargeTaxOf,
  isCreditTender,
  setOffAmtOf,
  settledByTenders,
} from './bill-snapshot';
import { round2 } from '../posting/sales-doc.utils';
import type { SalesWarning } from '../posting/types/posting.types';

export const givingKeysOf = (
  bill: Pick<SaleBill, 'sbId' | 'sbCompanyId' | 'sbBranchId' | 'sbAccYear'>,
): GivingBillKeys => ({
  billId: bill.sbId,
  companyId: bill.sbCompanyId,
  branchId: bill.sbBranchId,
  accYear: bill.sbAccYear,
});

/** The same before the bill is read: /post sends no date, a first save no id. */
export const givingLookOf = (dto: {
  sbId?: string;
  sbCompanyId: string;
  sbBranchId: string;
  sbAccYear: string;
  sbBillDate?: string;
}): GivingLook => ({
  billId: dto.sbId ?? null,
  companyId: dto.sbCompanyId,
  branchId: dto.sbBranchId,
  accYear: dto.sbAccYear,
  billDate: dto.sbBillDate ?? null,
});

/** What the cashier is told about the coupons of a saved bill, in the shape of the warnings of /validate. */
export const giveWarnings = (notes: GiveNote[]): SalesWarning[] =>
  notes.map((n) => ({ ...n, level: 'INFO', field: 'couponsGiven', overridable: false }));

/** The net quantity of a line, by the rule of the Sales Bill screen: cases, and the quantity with its length. */
function billedQty(i: BillSnapshotItem): number {
  const each = i.lengthQty && i.lengthQty > 0 ? i.lengthQty : 1;
  return round3((i.caseQty ?? 0) * (i.toBaseFactor ?? 1) + i.qty * each);
}

const round3 = (v: number): number => Math.round(v * 1000) / 1000;

/** The value the line is billed on without its charge, as its taxable amount says it. */
const billedValue = (i: BillSnapshotItem): number => i.taxableAmt - (i.chargeBefore ?? 0);

/**
 * True when the lines of the bill do not explain its coupons:
 * - a coupon part with no coupon on the bill, or more than the bill offer it sits in;
 * - with a coupon: a net quantity or a net value that is not the one the line is billed on.
 * A bill without a coupon is not asked for the second: older screens and the phone leave those columns out.
 */
export function couponPartsWrong(snap: BillSnapshot): boolean {
  if ((snap.coupons ?? []).length === 0) return snap.items.some((i) => (i.couponAmt ?? 0) !== 0);
  return snap.items.some((i) => {
    const part = i.couponAmt ?? 0;
    return (
      part < 0 ||
      part > i.billSchAmt + 0.01 ||
      Math.abs((i.netQty ?? 0) - billedQty(i)) > 0.0015 ||
      // One paisa: the taxable amount is rounded, the net value has four places.
      (!!i.netGross && Math.abs(i.netGross - billedValue(i)) > 0.0101)
    );
  });
}

/** The bill as the coupon rules read it. */
export function couponInputOf(
  snap: BillSnapshot,
  o: {
    /** The branch's business day. */
    day: string;
    defaultCustomerId: string | null;
    roundOffStep: number;
    /** A check while billing: no tender yet means "not known", not "on account". */
    dryRun: boolean;
  },
): CouponBillInput {
  return {
    companyId: snap.companyId,
    branchId: snap.branchId,
    accYear: snap.accYear,
    billId: snap.sbId,
    custId: snap.custId,
    isWalkIn: !snap.custId || snap.custId === o.defaultCustomerId,
    billType: snap.billType,
    priceLevel: snap.priceLevel ?? 0,
    day: o.day,
    roundOffStep: snap.roundOffStep ?? o.roundOffStep,
    extra: offLineAmt(snap),
    extraOdd: chargeOddOf(snap),
    paid: paidOf(snap, o.dryRun),
    roundOff: snap.roundOff,
    billAmt: snap.billAmt,
    coupons: snap.coupons ?? [],
    lines: snap.items.map((i) => {
      const chargeBefore = i.chargeBefore ?? 0;
      return {
        lineNo: i.lineNo,
        itemId: i.itemId,
        itemUnitId: i.itemUnitId,
        priceLevel: i.priceLevel ?? 0,
        isFree: i.isFree,
        schemeId: i.schemeId,
        // Worked out here: the figures never rest on a net quantity the client left out.
        netQty: billedQty(i),
        stockQty: i.qty,
        toBaseFactor: i.toBaseFactor,
        // A client that sends no sbiNetGross still sends the taxable value it charges on.
        netGross: i.netGross || billedValue(i),
        couponAmt: i.couponAmt ?? 0,
        typedDisc: i.itemDiscAmt + i.splDiscAmt,
        schDisc: i.schDiscAmt,
        billSchAmt: i.billSchAmt,
        chargeBefore,
        chargeAfter: i.chargeAfter ?? 0,
        // A bill without GST keeps the item's rate in sbi_tax_perc and leaves the split at 0.
        gstPerc: i.cgstPerc + i.sgstPerc + i.igstPerc > 0 ? i.taxPerc : 0,
        cessPerc: i.cessPerc + (i.acessPerc ?? 0),
        localGst: i.igstAmt ? null : i.cgstAmt + i.sgstAmt,
        cessPerUnit: (i.cessPerUnit ?? 0) + (i.acessPerUnit ?? 0),
        cost: i.costPreTax ?? null,
      };
    }),
  };
}

/** In the bill total but on no line: the charges' own GST rounded once and TCS, less the cash discount. */
function offLineAmt(snap: BillSnapshot): number {
  // The desktop spreads an after-tax charge over the lines; another client may leave it on its own row.
  const spread = snap.items.some((i) => (i.chargeAfter ?? 0) !== 0);
  const unspread = spread
    ? 0
    : snap.charges
        .filter((c) => c.separatelyPosted && !c.beforeTax)
        .reduce((sum, c) => sum + c.amount, 0);
  return chargeTaxOf(snap) + chargeOddOf(snap) + unspread + snap.tcsAmt - snap.cashDisc;
}

const chargeOddOf = (snap: BillSnapshot): number =>
  round2(
    snap.charges.filter((c) => c.separatelyPosted).reduce((sum, c) => sum + (c.oddTax ?? 0), 0),
  );

function paidOf(snap: BillSnapshot, dryRun: boolean): CouponBillInput['paid'] {
  const tenders = snap.tenders.filter((t) => t.amount > 0);
  const setOff = setOffAmtOf(snap);
  if (dryRun && tenders.length === 0 && setOff === 0) return null;
  const onAccount = tenders.some(isCreditTender) || settledByTenders(snap) + 0.005 < snap.billAmt;
  return {
    tenderTypes: tenders.filter((t) => !isCreditTender(t)).map((t) => t.tenderTypeId),
    other: onAccount || setOff > 0,
  };
}
