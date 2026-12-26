import { Prisma } from '@prisma/client';

type Decimal = Prisma.Decimal;

/** Fewer free numbers than this and the next ones are made, so many at a time. */
export const KEEP_FREE = 20;
export const MAKE_AT_ONCE = 100;

/** How a coupon is given by the bill (the Given tab of the Coupons screen). */
export interface GiveTerms {
  /** One for every so many rupees; 0 = one for the bill. */
  every: Decimal;
  billAbove: Decimal;
  maxPerBill: number;
  /** 0 = no limit. */
  maxPerCust: number;
}

/** A coupon number this bill gave. Never a CANCELLED one: that counts as not given. */
export interface GivenNumber {
  lcpId: string;
  lcpCode: string;
  lcbId: string;
  lcbName: string;
  custId: string | null;
  serialNo: number | null;
  status: string;
  /** 'YYYY-MM-DD' */
  givenOn: string;
}

// ─── the three questions of plan section 7 ────────────────────────────────────
// The owner answered a / a / a (26-12-2026). Each is one function; another answer changes only that, as noted.

/**
 * Question 1: the bill is cancelled and one of its coupons is already used.
 * (a) the unused ones are cancelled, a used one stays. For (b), the cancel refused, the service throws when `used`
 * is not empty; that needs a refusal code and its wording.
 */
export function onBillCancelled(given: GivenNumber[]): {
  cancel: GivenNumber[];
  used: GivenNumber[];
} {
  return { cancel: given.filter(isUnused), used: given.filter(isUsed) };
}

/** Question 2: goods come back. (a) a full return cancels the unused ones, a part return none. For (b) return []. */
export function onBillReturned(given: GivenNumber[], isFullReturn: boolean): GivenNumber[] {
  return isFullReturn ? given.filter(isUnused) : [];
}

/** Question 3: the free numbers run out. (a) how many NexERP makes by itself. For (b) return 0. */
export function numbersToMake(free: number, maxPerBill: number): number {
  const wanted = Math.max(KEEP_FREE, maxPerBill);
  return free >= wanted ? 0 : Math.max(MAKE_AT_ONCE, wanted);
}

// ─── how many ─────────────────────────────────────────────────────────────────

/** What the customer pays, after offers and coupons, without TCS. */
export function amountPaid(billAmt: Decimal, tcsAmt: Decimal): Decimal {
  return billAmt.minus(tcsAmt);
}

/** Coupons this bill earns. `custHas`: what the customer got from elsewhere, blocked and cancelled ones left out. */
export function couponsDue(amount: Decimal, t: GiveTerms, custHas: number): number {
  if (amount.lte(0) || amount.lt(t.billAbove)) return 0;
  const count = t.every.gt(0) ? amount.dividedToIntegerBy(t.every).toNumber() : 1;
  const left = t.maxPerCust > 0 ? Math.max(0, t.maxPerCust - custHas) : count;
  return Math.min(count, t.maxPerBill, left);
}

/** Inside Given from / up to, both days included. No date = no limit on that side. */
export function isGiveDay(today: string, from: string | null, upto: string | null): boolean {
  return (!from || today >= from) && (!upto || today <= upto);
}

/** The bill as it was before an amend. */
export interface BillBefore {
  custId: string | null;
  /** amountPaid of it. */
  paid: Decimal;
}

/**
 * May this save take given coupons back? They are printed and with the customer, so only when the bill itself changed:
 * less to pay, or another customer. Never because the coupon's own settings changed since.
 */
export function mayTakeBack(
  before: BillBefore | null,
  now: { custId: string | null; paid: Decimal },
): boolean {
  return before !== null && (before.custId !== now.custId || now.paid.lt(before.paid));
}

/**
 * What must change so that the bill holds `due` numbers of one coupon for this customer. The first post holds none,
 * so all are added; a repeated post finds them all and changes nothing. A used one is never taken back. A blocked one
 * still counts, or an amend would hand out a second coupon for it.
 */
export function settlePlan(
  due: number,
  held: GivenNumber[],
  custId: string | null,
  takeBack: boolean,
): { cancel: GivenNumber[]; add: number } {
  const mine = held.filter((n) => custId !== null && n.custId === custId);
  const others = held.filter((n) => !mine.includes(n));
  const surplus = Math.max(0, mine.length - due);
  const lastFirst = mine
    .filter(isUnused)
    .sort((a, b) => b.givenOn.localeCompare(a.givenOn) || (b.serialNo ?? 0) - (a.serialNo ?? 0));
  return {
    cancel: takeBack ? [...others.filter(isUnused), ...lastFirst.slice(0, surplus)] : [],
    add: Math.max(0, due - mine.length),
  };
}

function isUnused(n: GivenNumber): boolean {
  return n.status === 'ISSUED';
}
function isUsed(n: GivenNumber): boolean {
  return n.status === 'REDEEMED' || n.status === 'PARTIAL';
}

// ─── what the cashier is told ─────────────────────────────────────────────────

/** Said after the save, worded in Error_Messages.json. Never a refusal: the bill is saved either way. */
export interface GiveNote {
  code: string;
  message: string;
  params: Record<string, string | number>;
}

export const GIVE_NOTES = {
  customerNeeded: (): GiveNote => ({
    code: 'SALES_COUPON_GIVE_CUST_NEEDED',
    message: 'Choose the customer to give a coupon.',
    params: {},
  }),
  offline: (): GiveNote => ({
    code: 'SALES_COUPON_GIVE_OFFLINE',
    message: 'Coupons are given only with internet.',
    params: {},
  }),
  noNumbers: (n: number): GiveNote => ({
    code: 'SALES_COUPON_GIVE_NO_NUMBERS',
    message: `${n} coupon(s) could not be given. No numbers left.`,
    params: { n },
  }),
  givenUsed: (code: string, bill: string): GiveNote => ({
    code: 'SALES_COUPON_GIVEN_USED',
    message: `Coupon ${code}, given by this bill, was already used on bill ${bill}. It stays used.`,
    params: { code, bill },
  }),
  noDays: (coupon: string): GiveNote => ({
    code: 'SALES_COUPON_GIVE_NO_DAYS',
    message: `${coupon} was not given. It has no working day left.`,
    params: { coupon },
  }),
  /** An amend took printed coupons back. */
  givenCancelled: (codes: string[]): GiveNote => ({
    code: 'SALES_COUPON_GIVEN_CANCELLED',
    message: `The bill changed. Cancelled: ${codes.join(', ')}.`,
    params: { codes: codes.join(', '), n: codes.length },
  }),
  failed: (): GiveNote => ({
    code: 'SALES_COUPON_GIVE_FAILED',
    message: 'The coupons of this bill could not be given. The bill is saved.',
    params: {},
  }),
};
