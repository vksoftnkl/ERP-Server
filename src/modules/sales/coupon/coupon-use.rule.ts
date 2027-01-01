import { Prisma } from '@prisma/client';
import {
  PromoCode,
  type PromoScheme,
  type PromoSlab,
  branchQualifies,
  customerQualifies,
  itemRowFor,
  offerText,
  qtyText,
  slabFor,
  timeAllowed,
  weekdayAllowed,
} from '../../reports/price-list/price-list.schemes';
import { TENDER_TYPE } from '../posting/sales-doc.utils';

type Decimal = Prisma.Decimal;
const D = (v: Prisma.Decimal.Value): Decimal => new Prisma.Decimal(v);
const D0 = D(0);
const PAISA = D('0.01');
/** Any quantity: asks whether the item is on the list, whatever its minimum. */
const ANY_QTY = D('1e12');

/** The type of a coupon's use in loyalty_coupon_txn. */
export const COUPON_USE = 'DISCOUNT';

// ─── what goes in ─────────────────────────────────────────────────────────────

/** One bill line. Every amount is without GST. */
export interface CouponLine {
  lineNo: number;
  itemId: string;
  /** iuc_id */
  unitId: string;
  itemName: string;
  groupId: string;
  categoryId: string;
  brandId: string;
  sectionId: string;
  priceLevel: number;
  isFree: boolean;
  /** On a free line, the offer that gave it. */
  schemeId: string | null;
  netQty: Decimal;
  /** What leaves the stock, in the line's unit. */
  stockQty: Decimal;
  /** N: after every discount and offer, before the coupon and charges. */
  value: Decimal;
  chargeBefore: Decimal;
  chargeAfter: Decimal;
  gstPerc: Decimal;
  cessPerc: Decimal;
  cessPerUnit: Decimal;
  /** CGST + SGST as the bill sends them; null on an IGST line. */
  localGst: Decimal | null;
  /** An item offer or a bill offer already lowered this line. */
  hasOffer: boolean;
  hasTypedDisc: boolean;
  /** Per unit, without GST. Null = not known, so not checked. */
  cost: Decimal | null;
}

export interface CouponBill {
  branchId: string;
  /** Null for a walk-in bill. */
  cust: { id: string; name: string; groupId: string; areaId: string; cityId: string } | null;
  /** CASH or CREDIT */
  billType: string;
  /** Business day of the branch, 'YYYY-MM-DD'. */
  day: string;
  /** 'HH:MM:SS' */
  time: string;
  roundOffStep: Decimal;
  /** In the bill total but on no line: the charges' own GST, TCS, less cash discount. */
  extra: Decimal;
  /** The part of `extra` the charges' CGST + SGST do not show: their GST rounded once less the two halves. */
  extraOdd: Decimal;
  /** Null = not known yet. `other`: a part is on account, or paid by a note or an advance. */
  paid: { tenderTypes: number[]; other: boolean } | null;
  lines: CouponLine[];
}

/** The goods a free item coupon gives. */
export interface CouponFreeItem {
  itemId: string;
  /** iuc_id; '' when neither the coupon nor the item's price names one. */
  unitId: string;
  taxPerc: Decimal;
  /** Selling value of all of it. */
  worth: Decimal;
}

/** A coupon of the Coupons screen, with its hidden offer. */
export interface CouponKind {
  lcbId: string;
  name: string;
  isActive: boolean;
  validFrom: string | null;
  validUpto: string | null;
  measureOn: string;
  withGst: boolean;
  /** 0 = no limit, as every limit here. */
  maxPercOfBill: Decimal;
  maxPerBill: number;
  maxPerCust: number;
  maxPerCustDay: number;
  maxUses: number;
  budget: Decimal;
  paidBy: string;
  belowCost: string;
  isTransferable: boolean;
  allowTypedDisc: boolean;
  scheme: PromoScheme;
  /** By slab id. */
  freeItems: Map<string, CouponFreeItem>;
}

/** One coupon number, its coupon, and where it was used. Uses on this bill are only in `own`. */
export interface CouponNumber {
  lcpId: string;
  code: string;
  status: string;
  custId: string | null;
  custName: string | null;
  givenOn: string | null;
  validFrom: string | null;
  validUpto: string | null;
  kind: CouponKind;
  usedOn: { day: string; bill: string } | null;
  /** The bill being saved gave this number itself. */
  givenHere: boolean;
  uses: { total: number; amount: Decimal; byCust: number; byCustToday: number };
  /** This posted bill already uses the number (an amend), since `day`. */
  own: { amount: Decimal; custId: string | null; day: string } | null;
}

/** `many`: typed without the hyphen, it could be more than one coupon. */
export type AskedCoupon = { typed: string; number: CouponNumber | null; many?: boolean };

// ─── what comes out ───────────────────────────────────────────────────────────

/** `rule` and `status` pick the wording row in Error_Messages.json. */
export interface CouponReason {
  code: string;
  message: string;
  params: Record<string, string | number>;
  rule?: string;
  status?: string;
}

export interface CouponVerdict {
  typed: string;
  number: CouponNumber | null;
  reason: CouponReason | null;
  /** Would sell below cost, and the coupon only warns. */
  warning: CouponReason | null;
  /** What the customer pays less; 0 for a free item. */
  amount: Decimal;
  percent: Decimal;
  free: (CouponFreeItem & { slab: PromoSlab }) | null;
}

export interface CouponTotals {
  /** Without GST: the sum of the line parts. */
  couponDisc: Decimal;
  /** What the customer pays less. */
  couponWithGst: Decimal;
  /** With the GST of each line rounded once, as a desktop from before the equal halves (01-01-2027) adds it up. */
  roundOff: Decimal;
  billAmt: Decimal;
}

export interface CouponResult {
  coupons: CouponVerdict[];
  /** Coupon part of each line without GST, by line number. */
  lineAmt: Map<number, Decimal>;
  totals: CouponTotals;
}

// ─── the words ────────────────────────────────────────────────────────────────

/** 1,500 or 1,500.50 */
export function rupees(v: Decimal): string {
  const digits = v.isInteger() ? 0 : 2;
  return new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(v.toNumber());
}

function dmy(iso: string): string {
  return `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
}

function time12(hms: string): string {
  const h = Number(hms.slice(0, 2));
  return `${h % 12 === 0 ? 12 : h % 12}:${hms.slice(3, 5)} ${h < 12 ? 'AM' : 'PM'}`;
}

function daysText(csv: string): string {
  const days = csv
    .split(',')
    .map((d) => d.trim())
    .filter(Boolean);
  if (days.length === 0) return 'all days';
  return days.map((d) => d[0].toUpperCase() + d.slice(1, 3).toLowerCase()).join(', ');
}

const PAID_BY: Record<string, { type: number; word: string }> = {
  CASH: { type: TENDER_TYPE.CASH, word: 'cash' },
  CARD: { type: TENDER_TYPE.CARD, word: 'card' },
  UPI: { type: TENDER_TYPE.UPI, word: 'UPI' },
};

type Params = CouponReason['params'];
const say = (
  code: string,
  message: string,
  params: Params = {},
  pick: Pick<CouponReason, 'rule' | 'status'> = {},
): CouponReason => ({ code: `SALES_COUPON_${code}`, message, params, ...pick });

export const COUPON_REASONS = {
  notFound: (code: string) =>
    say('NOT_FOUND', `No coupon with number ${code}. Check the number.`, { code }),
  /** Same code: the cashier must type the number again. */
  many: (code: string) =>
    say(
      'NOT_FOUND',
      'Two coupons fit this number. Type it with the hyphen.',
      { code },
      { rule: 'MANY' },
    ),
  notGiven: () => say('NOT_GIVEN', 'This coupon was not given to anyone yet.'),
  used: (day: string, bill: string) =>
    say('USED', `Already used on ${dmy(day)}, bill ${bill}.`, { date: dmy(day), bill }),
  blocked: () => say('BLOCKED', 'This coupon is blocked.'),
  cancelled: () => say('BLOCKED', 'This coupon is cancelled.', {}, { status: 'CANCELLED' }),
  givenHere: () => say('OWN_BILL', 'This bill gave this coupon. Use it on another bill.'),
  notStarted: (day: string) =>
    say('NOT_STARTED', `This coupon works from ${dmy(day)}.`, { date: dmy(day) }),
  ended: (day: string) => say('ENDED', `This coupon ended on ${dmy(day)}.`, { date: dmy(day) }),
  stopped: (coupon: string) => say('STOPPED', `${coupon} is stopped.`, { coupon }),
  minBill: (more: Decimal, min: Decimal) =>
    say('MIN_BILL', `Add ₹${rupees(more)} more. This coupon needs a bill above ₹${rupees(min)}.`, {
      more: rupees(more),
      min: rupees(min),
    }),
  maxBill: (max: Decimal) =>
    say('MAX_BILL', `This coupon is for bills up to ₹${rupees(max)}.`, { max: rupees(max) }),
  branch: () => say('BRANCH', 'This coupon does not work at this branch.'),
  givenTo: (name: string) =>
    say('CUSTOMER', `This coupon was given to ${name}.`, { name }, { rule: 'GIVEN' }),
  notForCustomer: () => say('CUSTOMER', 'This coupon is not for this customer.'),
  custNeeded: () =>
    say('CUST_NEEDED', 'Choose the customer first. This coupon has a limit for each customer.'),
  /** A personal coupon: only the customer it was given to may use it. */
  personalCustNeeded: () =>
    say(
      'CUST_NEEDED',
      'This coupon is personal. Choose the customer first.',
      {},
      { rule: 'PERSONAL' },
    ),
  noItem: () => say('ITEMS', 'No item on this bill is covered by this coupon.'),
  moreItems: (qty: Decimal) =>
    say(
      'ITEMS',
      `Add ${qtyText(qty)} more of the coupon's items.`,
      { qty: qtyText(qty) },
      { rule: 'QTY' },
    ),
  hasOffer: () =>
    say(
      'HAS_OFFER',
      'The items on this bill already have an offer. This coupon does not join other offers.',
    ),
  typedDisc: () =>
    say(
      'TYPED_DISC',
      'The items on this bill have a typed discount. This coupon does not join it.',
    ),
  billType: (type: string, billType: string) =>
    say('BILL_TYPE', `Only for ${type} bills. This bill is ${billType}.`, { type, billType }),
  paidBy: (paidBy: string) => say('PAID_BY', `Only for bills paid by ${paidBy}.`, { paidBy }),
  dayTime: (s: PromoScheme) => {
    const days = daysText(s.validWeekdays);
    const from = time12(s.validFrom && s.validTo ? s.validFrom : '00:00:00');
    const to = time12(s.validFrom && s.validTo ? s.validTo : '23:59:00');
    return say('DAY_TIME', `This coupon works on ${days}, ${from} to ${to}.`, { days, from, to });
  },
  perBill: (n: number) => say('PER_BILL', `Only ${n} of this coupon on one bill.`, { n }),
  custLimit: (name: string, n: number) =>
    say('CUST_LIMIT', `${name} has used this coupon ${n} times. That is the limit.`, { name, n }),
  custDayLimit: (name: string, n: number) =>
    say(
      'CUST_LIMIT',
      `${name} has used this coupon ${n} times today. That is the limit for a day.`,
      { name, n },
      { rule: 'DAY' },
    ),
  totalLimit: (n: number) => say('TOTAL_LIMIT', `All ${n} uses of this coupon are over.`, { n }),
  budget: () => say('BUDGET', 'The amount kept for this coupon is over.'),
  belowCost: (item: string) =>
    say('BELOW_COST', `${item} would sell below cost with this coupon.`, { item }),
  changed: () =>
    say(
      'CHANGED',
      'The bill changed after the coupon was checked. See the new total and save again.',
    ),
  offline: () => say('OFFLINE', 'Coupons need the internet. Save the bill without the coupon.'),
  notOffer: () => say('NOT_OFFER', 'A coupon works only with its number.'),
};

// ─── the number as typed ──────────────────────────────────────────────────────

const strip = (v: string): string => v.toUpperCase().replace(/[\s-]/g, '');

/** What was typed, as the codes are kept: capital letters, no space at either end. */
export function typedCode(input: string): string {
  return input.trim().toUpperCase();
}

/**
 * The codes a typed number may stand for. A number is prefix + serial + '-' + 4 letters (6 on a quick coupon), so
 * without its hyphen or spaces it is rebuilt from the prefixes the company uses. The search then still compares whole
 * codes, as ux_lcp_code needs.
 */
export function codeCandidates(input: string, prefixes: readonly string[]): string[] {
  const typed = typedCode(input);
  const compact = strip(typed);
  const found = new Set([typed]);
  for (const prefix of ['', ...prefixes]) {
    const head = strip(prefix);
    if (!compact.startsWith(head)) continue;
    for (const letters of [4, 6]) {
      const serial = compact.slice(head.length, -letters);
      const tail = compact.slice(-letters);
      // The letters of a number never hold 0 or 1 (coupon.utils), so 6 with one of them are not its letters.
      if (/^[1-9]\d*$/.test(serial) && (letters === 4 || !/[01]/.test(tail)))
        found.add(`${prefix.toUpperCase()}${serial}-${tail}`);
    }
  }
  return [...found].filter(Boolean);
}

// ─── money ────────────────────────────────────────────────────────────────────

const round2 = (v: Decimal): Decimal => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
const floor2 = (v: Decimal): Decimal => v.toDecimalPlaces(2, Prisma.Decimal.ROUND_FLOOR);
const least = (...v: Decimal[]): Decimal => Prisma.Decimal.min(...v);
const atLeast0 = (v: Decimal): Decimal => Prisma.Decimal.max(v, D0);
const sum = (v: Decimal[]): Decimal => v.reduce((a, b) => a.plus(b), D0);

/** Round to the bill's round off step, a half goes up. Step 0 = no rounding. */
export function roundToStep(amount: Decimal, step: Decimal): Decimal {
  if (step.lte(0)) return round2(amount);
  return amount.plus(step.div(2)).div(step).floor().times(step);
}

const taxFactor = (l: CouponLine): Decimal => l.gstPerc.plus(l.cessPerc).div(100).plus(1);

const taxableOf = (l: CouponLine, coupon: Decimal): Decimal =>
  round2(l.value.minus(coupon).plus(l.chargeBefore));
const gstOnce = (l: CouponLine, taxable: Decimal): Decimal =>
  round2(taxable.times(l.gstPerc).div(100));

/** What a line adds to the bill, worked out as the Sales Bill screen does: GST on the taxable amount is rounded once. */
function lineTotal(l: CouponLine, coupon: Decimal): Decimal {
  const taxable = taxableOf(l, coupon);
  const gst = gstOnce(l, taxable);
  const cess = round2(taxable.times(l.cessPerc).div(100).plus(l.netQty.times(l.cessPerUnit)));
  return taxable.plus(gst).plus(cess).plus(l.chargeAfter);
}

/**
 * The odd paisa of a line with CGST + SGST: its GST rounded once less the two halves, each rounded by itself. The bill
 * adds up the halves, so its round off carries this. A desktop or a stored bill from before the equal halves splits the
 * GST rounded once and has none. The GST of the line says which of the two it is; no other figure is ever let through.
 */
function oddPaisa(l: CouponLine, coupon: Decimal): Decimal {
  if (!l.localGst) return D0;
  const taxable = taxableOf(l, coupon);
  const once = gstOnce(l, taxable);
  const halves = round2(taxable.times(l.gstPerc).div(200)).times(2);
  const isSplit = l.localGst.minus(once).abs().lt(l.localGst.minus(halves).abs());
  return isSplit ? D0 : once.minus(halves);
}

/**
 * Whole paise for each line. What rounding down leaves over goes one paisa each to the largest remainders, the first
 * line on a tie. No line goes below 0.
 */
export function shareOut(exact: Decimal[], most: Decimal[]): Decimal[] {
  const parts = exact.map(floor2);
  let left = round2(sum(exact)).minus(sum(parts)).div(PAISA).round().toNumber();
  const order = exact
    .map((v, i) => ({ i, rest: v.minus(parts[i]) }))
    .sort((a, b) => b.rest.comparedTo(a.rest) || a.i - b.i);
  for (const { i } of order) {
    if (left <= 0) break;
    // Half a paisa over is fine: the taxable amount still rounds to 0.
    if (parts[i].plus(PAISA).gt(most[i].plus('0.005'))) continue;
    parts[i] = parts[i].plus(PAISA);
    left -= 1;
  }
  return parts;
}

// ─── the bill, coupon by coupon ───────────────────────────────────────────────

/** What the coupons accepted so far have taken. */
interface Taken {
  lineAmt: Map<number, Decimal>;
  accepted: CouponVerdict[];
}

const takenOf = (t: Taken, l: CouponLine): Decimal => t.lineAmt.get(l.lineNo) ?? D0;

/** Without GST, how much of a line a coupon can still take. */
function roomOf(l: CouponLine, t: Taken): Decimal {
  return atLeast0(l.value.plus(least(l.chargeBefore, D0)).minus(takenOf(t, l)));
}

function measured(l: CouponLine, withGst: boolean): Decimal {
  return withGst
    ? round2(l.value.times(taxFactor(l)).plus(l.netQty.times(l.cessPerUnit)))
    : round2(l.value);
}

type LineFit = 'NO' | 'LOW_QTY' | 'HAS_OFFER' | 'TYPED_DISC' | 'YES';

function fitOf(k: CouponKind, l: CouponLine): LineFit {
  const s = k.scheme;
  if (l.isFree) return 'NO';
  if (s.priceLevelId !== 0 && s.priceLevelId !== l.priceLevel) return 'NO';
  if (!itemRowFor(s, { ...l, netQty: ANY_QTY }).qualifies) return 'NO';
  if (!itemRowFor(s, l).qualifies) return 'LOW_QTY';
  if (l.hasOffer && s.stackMode !== 'STACKABLE') return 'HAS_OFFER';
  if (l.hasTypedDisc && !k.allowTypedDisc) return 'TYPED_DISC';
  return 'YES';
}

/** The quantity still missing, or null when there is enough. */
function qtyMissing(k: CouponKind, bill: CouponBill, counted: CouponLine[]): Decimal | null {
  const low = bill.lines.find((l) => fitOf(k, l) === 'LOW_QTY');
  if (counted.length === 0) {
    if (!low) return null;
    const row = itemRowFor(k.scheme, { ...low, netQty: ANY_QTY }).row;
    return row ? row.minQty.minus(low.netQty) : null;
  }
  const missing = k.scheme.minQty.minus(sum(counted.map((l) => l.netQty)));
  return missing.gt(0) ? missing : null;
}

interface Gain {
  amount: Decimal;
  parts: Decimal[];
}

/** V and each line's part of it (plan 1.3 and 1.4). */
function gainOf(
  k: CouponKind,
  slab: PromoSlab,
  bill: CouponBill,
  lines: CouponLine[],
  t: Taken,
): Gain {
  const factor = (l: CouponLine): Decimal => (k.withGst ? taxFactor(l) : D(1));
  const room = lines.map((l) => roomOf(l, t));
  const roomWithTax = lines.map((l, i) => room[i].times(factor(l)));
  const most = sum(roomWithTax);
  if (most.lte(0)) return { amount: D0, parts: lines.map(() => D0) };

  const benefit = slab.benefit || k.scheme.benefit;
  // Fixed price takes each line's own difference; the others are shared by value.
  let weights = roomWithTax;
  let wanted = D0;
  if (benefit === PromoCode.FixedPrice && slab.fixedPrice) {
    const price = slab.fixedPrice;
    weights = lines.map((l, i) =>
      least(atLeast0(l.value.times(factor(l)).minus(price.times(l.netQty))), roomWithTax[i]),
    );
    wanted = sum(weights);
  } else if (benefit === PromoCode.DiscPerc) {
    wanted = sum(lines.map((l) => measured(l, k.withGst)))
      .times(slab.discPerc)
      .div(100);
  } else if (benefit === PromoCode.DiscAmt) {
    wanted = slab.discAmt;
  }

  const caps = [wanted, most];
  if (slab.maxBenefitAmt.gt(0)) caps.push(slab.maxBenefitAmt);
  if (k.scheme.maxBenefitPerBill.gt(0)) caps.push(k.scheme.maxBenefitPerBill);
  if (k.maxPercOfBill.gt(0)) {
    const all = sum(bill.lines.filter((l) => !l.isFree).map((l) => measured(l, k.withGst)));
    caps.push(all.times(k.maxPercOfBill).div(100));
  }
  const amount = round2(atLeast0(least(...caps)));
  const total = sum(weights);
  if (amount.lte(0) || total.lte(0)) return { amount: D0, parts: lines.map(() => D0) };
  // Multiplied first and divided once, so equal lines stay equal.
  const exact = lines.map((l, i) => amount.times(weights[i]).div(total.times(factor(l))));
  return { amount, parts: shareOut(exact, room) };
}

const later = (a: string | null, b: string | null): string | null => (!a || (b && b > a) ? b : a);
const earlier = (a: string | null, b: string | null): string | null => (!a || (b && b < a) ? b : a);

/** The days a number works: the later first date and the earlier last date of the number and its coupon. */
export function workDates(n: Pick<CouponNumber, 'validFrom' | 'validUpto' | 'kind'>): {
  from: string | null;
  upto: string | null;
} {
  const { kind: k } = n;
  return {
    from: later(later(n.validFrom, k.validFrom), k.scheme.startDate),
    upto: earlier(earlier(n.validUpto, k.validUpto), k.scheme.endDate),
  };
}

/** Can the number itself be used at all? Not asked for a coupon the bill already has. */
function numberReason(n: CouponNumber, bill: CouponBill): CouponReason | null {
  const { from, upto } = workDates(n);
  if (n.status === 'MADE') return COUPON_REASONS.notGiven();
  if (n.usedOn) return COUPON_REASONS.used(n.usedOn.day, n.usedOn.bill);
  if (n.status === 'BLOCKED') return COUPON_REASONS.blocked();
  if (n.status === 'CANCELLED') return COUPON_REASONS.cancelled();
  if (n.givenHere) return COUPON_REASONS.givenHere();
  if (from && bill.day < from) return COUPON_REASONS.notStarted(from);
  if (upto && bill.day > upto) return COUPON_REASONS.ended(upto);
  if (n.status === 'EXPIRED') return COUPON_REASONS.ended(upto ?? bill.day);
  if (!n.kind.isActive || !n.kind.scheme.isActive || n.kind.scheme.status !== PromoCode.Approved) {
    return COUPON_REASONS.stopped(n.kind.name);
  }
  return null;
}

function branchReason(k: CouponKind, bill: CouponBill): CouponReason | null {
  const s = k.scheme;
  const fits = (s.branchId === '' || s.branchId === bill.branchId) && branchQualifies(s, bill);
  return fits ? null : COUPON_REASONS.branch();
}

function customerReason(n: CouponNumber, bill: CouponBill): CouponReason | null {
  const { kind: k } = n;
  const cust = bill.cust;
  if (!k.isTransferable) {
    if (!cust) return COUPON_REASONS.personalCustNeeded();
    if (cust.id !== n.custId) {
      return n.custName ? COUPON_REASONS.givenTo(n.custName) : COUPON_REASONS.notForCustomer();
    }
  }
  const fits = customerQualifies(k.scheme, {
    custId: cust?.id ?? '',
    custGroupId: cust?.groupId ?? '',
    areaId: cust?.areaId ?? '',
    cityId: cust?.cityId ?? '',
  });
  if (!fits) return COUPON_REASONS.notForCustomer();
  if (!cust && (k.maxPerCust > 0 || k.maxPerCustDay > 0)) return COUPON_REASONS.custNeeded();
  return null;
}

/** Why no line counts, or null when enough of them do. */
function itemsReason(k: CouponKind, bill: CouponBill, counted: CouponLine[]): CouponReason | null {
  const missing = qtyMissing(k, bill, counted);
  if (counted.length > 0) return missing ? COUPON_REASONS.moreItems(missing) : null;
  const fits = bill.lines.map((l) => fitOf(k, l));
  if (fits.includes('HAS_OFFER')) return COUPON_REASONS.hasOffer();
  if (fits.includes('TYPED_DISC')) return COUPON_REASONS.typedDisc();
  return missing ? COUPON_REASONS.moreItems(missing) : COUPON_REASONS.noItem();
}

/** The row of "What it gives" for this bill, or the bill amount it still needs. */
function slabOrReason(
  k: CouponKind,
  value: Decimal,
): { slab: PromoSlab | null; reason: CouponReason | null } {
  const { slabs, minBillAmount } = k.scheme;
  const slab = slabFor(k.scheme, value);
  if (slab && value.gte(minBillAmount)) return { slab, reason: null };
  const next = slabs.map((s) => s.exceeds).filter((v) => v.gt(value));
  if (next.length > 0 || value.lt(minBillAmount)) {
    const min = Prisma.Decimal.max(next.length > 0 ? least(...next) : D0, minBillAmount);
    return { slab: null, reason: COUPON_REASONS.minBill(min.minus(value), min) };
  }
  const tops = slabs.flatMap((s) => (s.upto ? [s.upto] : []));
  return {
    slab: null,
    reason:
      tops.length > 0
        ? COUPON_REASONS.maxBill(Prisma.Decimal.max(...tops))
        : COUPON_REASONS.noItem(),
  };
}

/** Payment against the coupon's Paid by. Also asked when the payment of a posted bill is changed. */
export function paidByReason(paidBy: string, paid: CouponBill['paid']): CouponReason | null {
  const only = PAID_BY[paidBy];
  if (!only || !paid) return null;
  const fits = !paid.other && paid.tenderTypes.every((t) => t === only.type);
  return fits ? null : COUPON_REASONS.paidBy(only.word);
}

/** Every limit on how often and for how much, with what this bill already took of the same coupon. */
function limitReason(
  n: CouponNumber,
  bill: CouponBill,
  cost: Decimal,
  same: CouponVerdict[],
): CouponReason | null {
  const { kind: k, uses, own } = n;
  const here = same.length;
  if (!own) {
    if (here >= k.maxPerBill) return COUPON_REASONS.perBill(k.maxPerBill);
  }
  // Its own use was allowed for this customer before; another customer is counted anew.
  if (bill.cust && (!own || own.custId !== bill.cust.id)) {
    const byCust = uses.byCust + here;
    const today = uses.byCustToday + here;
    if (k.maxPerCust > 0 && byCust >= k.maxPerCust) {
      return COUPON_REASONS.custLimit(bill.cust.name, byCust);
    }
    if (k.maxPerCustDay > 0 && today >= k.maxPerCustDay) {
      return COUPON_REASONS.custDayLimit(bill.cust.name, today);
    }
  }
  if (!own && k.maxUses > 0 && uses.total + here >= k.maxUses) {
    return COUPON_REASONS.totalLimit(k.maxUses);
  }
  const spent = uses.amount.plus(sum(same.map(costOf)));
  const asBefore = own !== null && cost.lte(own.amount);
  if (k.budget.gt(0) && !asBefore && spent.plus(cost).gt(k.budget)) return COUPON_REASONS.budget();
  return null;
}

/** What a use costs the shop: the discount, or the selling value of the free goods. */
export function costOf(v: Pick<CouponVerdict, 'amount' | 'free'>): Decimal {
  return v.free ? v.free.worth : v.amount;
}

/** The checks in the order of plan table 2.3; the first that fails is the reason shown. */
function judgeOne(
  asked: AskedCoupon,
  bill: CouponBill,
  t: Taken,
): [CouponVerdict, Gain, CouponLine[]] {
  const n = asked.number;
  const verdict: CouponVerdict = {
    typed: asked.typed,
    number: n,
    reason: null,
    warning: null,
    amount: D0,
    percent: D0,
    free: null,
  };
  const no = (reason: CouponReason): [CouponVerdict, Gain, CouponLine[]] => [
    { ...verdict, reason, amount: D0, percent: D0, free: null },
    { amount: D0, parts: [] },
    [],
  ];
  if (!n) {
    return no(asked.many ? COUPON_REASONS.many(asked.typed) : COUPON_REASONS.notFound(asked.typed));
  }
  const k = n.kind;
  const s = k.scheme;
  const own = n.own !== null;

  const ownReason = n.givenHere ? COUPON_REASONS.givenHere() : null;
  const unusable = own ? ownReason : numberReason(n, bill);
  if (unusable) return no(unusable);

  const counted = bill.lines.filter((l) => fitOf(k, l) === 'YES');
  const byItems = k.measureOn === 'ITEMS';
  const value = sum(
    (byItems ? counted : bill.lines.filter((l) => !l.isFree)).map((l) => measured(l, k.withGst)),
  );
  // Measured on chosen items with none that count: the reason is the items, not the amount.
  const nothingToMeasure = byItems && counted.length === 0;
  const { slab, reason: amountReason } = slabOrReason(k, value);
  if (amountReason && !nothingToMeasure) return no(amountReason);

  const place = (own ? null : branchReason(k, bill)) ?? customerReason(n, bill);
  if (place) return no(place);

  const items = itemsReason(k, bill, counted);
  if (items) return no(items);
  if (!slab) return no(COUPON_REASONS.noItem());
  // Two different coupons join only when both say With other offers = Yes.
  const others = t.accepted.filter((v) => v.number?.kind.lcbId !== k.lcbId);
  const joins = [n, ...others.map((v) => v.number)].every(
    (x) => x?.kind.scheme.stackMode === 'STACKABLE',
  );
  if (others.length > 0 && !joins) return no(COUPON_REASONS.hasOffer());

  const freeItem = k.freeItems.get(slab.id);
  const isFree = (slab.benefit || s.benefit) === PromoCode.FreeItem;
  verdict.free = isFree && freeItem ? { ...freeItem, slab } : null;
  const gain: Gain = isFree
    ? { amount: D0, parts: counted.map(() => D0) }
    : gainOf(k, slab, bill, counted, t);
  // Nothing to take off (a fixed price above the rate): the coupon is not wasted on it.
  if (isFree ? !verdict.free : gain.amount.lte(0)) return no(COUPON_REASONS.noItem());
  verdict.amount = gain.amount;
  verdict.percent = (slab.benefit || s.benefit) === PromoCode.DiscPerc ? slab.discPerc : D0;

  if (s.billType && s.billType !== PromoCode.BillAll && s.billType !== bill.billType) {
    return no(COUPON_REASONS.billType(s.billType.toLowerCase(), bill.billType.toLowerCase()));
  }
  const paid = paidByReason(k.paidBy, bill.paid);
  if (paid) return no(paid);
  if (!own && !(weekdayAllowed(s.validWeekdays, bill.day) && timeAllowed(s, bill.time))) {
    return no(COUPON_REASONS.dayTime(s));
  }
  const same = t.accepted.filter((v) => v.number?.kind.lcbId === k.lcbId);
  const limit = limitReason(n, bill, costOf(verdict), same);
  if (limit) return no(limit);

  if (k.belowCost !== 'ALLOW') {
    const low = counted.find(
      (l, i) =>
        l.cost !== null &&
        gain.parts[i].gt(0) &&
        l.value.minus(takenOf(t, l)).minus(gain.parts[i]).lt(l.cost.times(l.netQty)),
    );
    if (low && k.belowCost !== 'WARN') return no(COUPON_REASONS.belowCost(low.itemName));
    if (low) verdict.warning = COUPON_REASONS.belowCost(low.itemName);
  }
  return [verdict, gain, counted];
}

/**
 * Judges the coupons in the order they were added and works out the bill with those that pass. The customer pays
 * exactly the amount of a "with GST" coupon less; what the lines cannot show in whole paise lands in the round off.
 */
export function judgeCoupons(asked: AskedCoupon[], bill: CouponBill): CouponResult {
  const t: Taken = { lineAmt: new Map(), accepted: [] };
  const beforeTax = new Map<number, Decimal>();
  const coupons = asked.map((a) => {
    const [verdict, gain, lines] = judgeOne(a, bill, t);
    if (verdict.reason) return verdict;
    lines.forEach((l, i) => {
      t.lineAmt.set(l.lineNo, takenOf(t, l).plus(gain.parts[i]));
      if (!verdict.number?.kind.withGst) {
        beforeTax.set(l.lineNo, (beforeTax.get(l.lineNo) ?? D0).plus(gain.parts[i]));
      }
    });
    t.accepted.push(verdict);
    return verdict;
  });

  const totalWith = (parts: Map<number, Decimal>): Decimal =>
    round2(sum(bill.lines.map((l) => lineTotal(l, parts.get(l.lineNo) ?? D0))).plus(bill.extra));
  const isGst = (v: CouponVerdict): boolean => v.number?.kind.withGst === true;
  const without = roundToStep(totalWith(new Map()), bill.roundOffStep);
  const withGst = sum(t.accepted.filter(isGst).map((v) => v.amount));
  const billAmt = roundToStep(atLeast0(totalWith(beforeTax).minus(withGst)), bill.roundOffStep);
  return {
    coupons,
    lineAmt: t.lineAmt,
    totals: {
      couponDisc: sum([...t.lineAmt.values()]),
      couponWithGst: without.minus(billAmt),
      roundOff: billAmt.minus(totalWith(t.lineAmt)),
      billAmt,
    },
  };
}

// ─── the save against the check ───────────────────────────────────────────────

/** The coupon figures the screen sent with the bill. */
export interface SentCouponFigures {
  /** By coupon number id. */
  coupons: Map<string, Decimal>;
  lineAmt: Map<number, Decimal>;
  roundOff: Decimal;
  billAmt: Decimal;
}

const differs = (a: Decimal, b: Decimal): boolean => a.minus(b).abs().gt(PAISA);

/** True when what the screen showed is not what the server works out now. */
export function figuresChanged(
  r: CouponResult,
  sent: SentCouponFigures,
  bill: CouponBill,
): boolean {
  const lineNos = new Set([...sent.lineAmt.keys(), ...r.lineAmt.keys()]);
  const odd = sum(bill.lines.map((l) => oddPaisa(l, r.lineAmt.get(l.lineNo) ?? D0)));
  return (
    differs(r.totals.billAmt, sent.billAmt) ||
    differs(r.totals.roundOff.plus(odd).plus(bill.extraOdd), sent.roundOff) ||
    [...lineNos].some((no) => differs(r.lineAmt.get(no) ?? D0, sent.lineAmt.get(no) ?? D0)) ||
    r.coupons.some((v) => {
      // A free item takes nothing off; its line is compared below.
      if (v.free) return false;
      const amount = v.number && sent.coupons.get(v.number.lcpId);
      return !amount || differs(v.amount, amount);
    }) ||
    !freeLinesMatch(r.coupons, bill)
  );
}

/** The free goods on the bill, and those that leave the stock, are exactly those its coupons give. */
function freeLinesMatch(coupons: CouponVerdict[], bill: CouponBill): boolean {
  const key = (scheme: string, item: string, unit: string): string => `${scheme}|${item}|${unit}`;
  const due = new Map<string, Decimal>();
  for (const v of coupons) {
    if (!v.free || !v.number) continue;
    const k = key(v.number.kind.scheme.id, v.free.itemId, v.free.unitId);
    due.set(k, (due.get(k) ?? D0).plus(v.free.slab.freeQty));
  }
  const schemes = new Set(coupons.map((v) => v.number?.kind.scheme.id));
  for (const l of bill.lines) {
    if (!l.isFree || !l.schemeId || !schemes.has(l.schemeId)) continue;
    if (!l.stockQty.eq(l.netQty)) return false;
    const k = key(l.schemeId, l.itemId, l.unitId);
    due.set(k, (due.get(k) ?? D0).minus(l.netQty));
  }
  return [...due.values()].every((v) => v.isZero());
}

// ─── the green card ───────────────────────────────────────────────────────────

/** "₹100 off" or "1 PCS SOAP free (worth ₹50)". */
export function amountWords(v: CouponVerdict): string {
  if (!v.free) return v.reason ? '' : `₹${rupees(v.amount)} off`;
  const { slab, worth } = v.free;
  const goods = [qtyText(slab.freeQty), slab.freeUnitName, slab.freeItemName];
  return `${goods.filter(Boolean).join(' ')} free (worth ₹${rupees(worth)})`;
}

/** A band from zero is no condition: "₹100 off", not "Bill ₹0+: ₹100 off". */
export function givesText(k: CouponKind): string {
  return offerText(k.scheme).replace(/(^|; )Bill ₹0\+: /g, '$1');
}

/** What limits the coupon, in the short words of the coupon window: "cash bill", "from ₹1,500". */
export function conditionLines(k: CouponKind): string[] {
  const { scheme: s } = k;
  const lines: string[] = [];
  const add = (says: boolean, words: string): void => {
    if (says) lines.push(words);
  };
  const onItems = s.itemScope === PromoCode.ScopeList;
  const byItems = onItems && k.measureOn === 'ITEMS';
  const hasInclude = s.items.some((i) => !i.isExclude);

  add(s.billType === PromoCode.BillCash, 'cash bill');
  add(s.billType === PromoCode.BillCredit, 'credit bill');
  // The smallest row of "What it gives" is the first amount the coupon works at.
  const starts = s.slabs.length > 0 ? least(...s.slabs.map((b) => b.exceeds)) : D0;
  const min = Prisma.Decimal.max(starts, s.minBillAmount);
  const tops = s.slabs.flatMap((b) => (b.upto ? [b.upto] : []));
  add(min.gt(0), `${byItems ? 'chosen items ' : ''}from ₹${rupees(min)}`);
  if (tops.length > 0 && tops.length === s.slabs.length) {
    add(true, `${byItems ? 'chosen items' : 'bill'} up to ₹${rupees(Prisma.Decimal.max(...tops))}`);
  }
  add(onItems && !(byItems && min.gt(0)), hasInclude ? 'chosen items only' : 'not on some items');
  add(s.minQty.gt(0), `quantity from ${qtyText(s.minQty)}`);
  const each = s.items.filter((i) => !i.isExclude && i.minQty.gt(0)).map((i) => i.minQty);
  if (each.length > 0) add(true, `from ${qtyText(least(...each))} of an item`);
  const only = PAID_BY[k.paidBy];
  if (only) add(true, `paid by ${only.word}`);
  add(s.validWeekdays.trim() !== '', `${daysText(s.validWeekdays)} only`);
  if (s.validFrom && s.validTo) add(true, `${time12(s.validFrom)} to ${time12(s.validTo)}`);
  add(k.maxPercOfBill.gt(0), `most ${k.maxPercOfBill.toString()} % of the bill`);
  add(s.maxBenefitPerBill.gt(0), `most ₹${rupees(s.maxBenefitPerBill)} off`);
  add(!k.isTransferable, 'only for the customer it was given to');
  return lines;
}
