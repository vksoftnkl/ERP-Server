import { randomInt } from 'node:crypto';
import { addDays } from '../../posting/sales-doc.utils';
import { CouponErrorDetail } from '../types/coupon-api.types';
import { CouponErrorCode } from '../types/coupon-error-codes';

export const LCB_STATUSES = ['DRAFT', 'ACTIVE', 'STOPPED'] as const;
export const LCB_MEASURE_ON = ['BILL', 'ITEMS'] as const;
export const LCB_PAID_BY = ['ANY', 'CASH', 'CARD', 'UPI'] as const;
export const LCB_BELOW_COST = ['REFUSE', 'WARN', 'ALLOW'] as const;
export const LCB_GIVE_BY = ['HAND', 'BILL', 'BIRTHDAY', 'WEDDING', 'QUICK'] as const;
/** The kinds NexERP makes a batch for by itself, for one customer each. */
export const NEXERP_GIVE_BY = ['QUICK', 'BIRTHDAY', 'WEDDING'] as const;
/**
 * A batch NexERP made (CouponPersonalService), not a person on the Coupons screen. Only NexERP writes
 * lcb_is_transferable = false; the screen can choose the same "given by" but has no key for that column.
 */
export function isMadeByNexErp(c: { lcbGiveBy: string; lcbIsTransferable: boolean }): boolean {
  return !c.lcbIsTransferable && (NEXERP_GIVE_BY as readonly string[]).includes(c.lcbGiveBy);
}

/** Numbers made, given or blocked in one press. */
export const MAX_RANGE = 10000;

/** The coupon's status word and the scheme status behind it. */
export const SCHEME_STATUS_OF: Record<string, string> = {
  DRAFT: 'DRAFT',
  ACTIVE: 'APPROVED',
  STOPPED: 'SUSPENDED',
};
export function couponStatusOf(prmStatus: string): string {
  return Object.keys(SCHEME_STATUS_OF).find((k) => SCHEME_STATUS_OF[k] === prmStatus) ?? 'STOPPED';
}

/** The hidden scheme's code. A hyphen is not allowed in a coupon code, so it never meets one typed by hand. */
export function schemeCodeOf(lcbCode: string): string {
  return `CPN-${lcbCode}`;
}

/** No 0 O 1 I L: read out over a phone, they are the ones that go wrong. */
const LETTERS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export function randomTail(length = 4): string {
  let out = '';
  for (let i = 0; i < length; i += 1) out += LETTERS[randomInt(LETTERS.length)];
  return out;
}
export function couponCodeOf(prefix: string | null, serial: number): string {
  return `${prefix ?? ''}${serial}-${randomTail()}`;
}

/**
 * The days one given coupon works. `days` counts from the day it is given; the earlier of that and the coupon's last
 * date wins. Null when no day is left.
 */
export function workingDays(
  givenOn: string,
  c: { from: string; upto: string; days: number; startsAfter: number },
): { from: string; upto: string } | null {
  const start = addDays(givenOn, c.startsAfter);
  const from = start > c.from ? start : c.from;
  const byDays = c.days > 0 ? addDays(givenOn, c.days) : c.upto;
  const upto = byDays < c.upto ? byDays : c.upto;
  return from <= upto ? { from, upto } : null;
}

/** Everything a save leaves behind, whichever part of it this request sent. */
export interface EffectiveCoupon {
  code: string;
  name: string;
  measureOn: string;
  paidBy: string;
  belowCost: string;
  giveBy: string;
  needCust: boolean;
  billAbove: number;
  every: number;
  maxPercOfBill: number;
  from: string | null;
  upto: string | null;
  /** Works for so many days after it is given; 0 = up to the last date. */
  days: number;
  startsAfter: number;
  giveFrom: string | null;
  giveUpto: string | null;
  benefit: string;
  /** The Items tab works on its list, not on all items. */
  chosenItems: boolean;
  rows: Array<{ min: number; max: number | null }>;
}

/** Collected, not one at a time, so the screen can show them together. */
export function collectCouponErrors(c: EffectiveCoupon): CouponErrorDetail[] {
  const errors: CouponErrorDetail[] = [];
  const add = (field: string, message: string, code: CouponErrorCode) =>
    errors.push({ field, message, code });
  const oneOf = (field: string, value: string, list: readonly string[]) => {
    if (!list.includes(value))
      add(field, `${field} must be one of ${list.join(', ')}`, CouponErrorCode.VALUE_NOT_ALLOWED);
  };

  if (!/^[A-Z][A-Z0-9_]*$/.test(c.code))
    add(
      'lcb_code',
      'lcb_code: letters, digits and _, starting with a letter',
      CouponErrorCode.CODE_SHAPE,
    );
  oneOf('lcb_measure_on', c.measureOn, LCB_MEASURE_ON);
  oneOf('lcb_paid_by', c.paidBy, LCB_PAID_BY);
  oneOf('lcb_below_cost', c.belowCost, LCB_BELOW_COST);
  oneOf('lcb_give_by', c.giveBy, LCB_GIVE_BY);
  if (c.maxPercOfBill > 100)
    add(
      'lcb_max_perc_of_bill',
      'lcb_max_perc_of_bill is 0 to 100',
      CouponErrorCode.VALUE_NOT_ALLOWED,
    );

  if (!c.name) add('lcb_name', 'lcb_name is required', CouponErrorCode.FIELD_REQUIRED);
  if (!c.from) add('lcb_valid_from', 'lcb_valid_from is required', CouponErrorCode.FIELD_REQUIRED);
  if (!c.upto) add('lcb_valid_upto', 'lcb_valid_upto is required', CouponErrorCode.FIELD_REQUIRED);
  if (c.from && c.upto && c.upto < c.from)
    add(
      'lcb_valid_upto',
      'lcb_valid_upto is before lcb_valid_from',
      CouponErrorCode.END_BEFORE_START,
    );
  if (
    c.from &&
    c.upto &&
    c.upto >= c.from &&
    !workingDays(c.from, { from: c.from, upto: c.upto, days: c.days, startsAfter: c.startsAfter })
  )
    add(
      'lcb_starts_after_days',
      'a coupon given on the first day has no day left',
      CouponErrorCode.NO_DAY_LEFT,
    );
  if (c.giveFrom && c.giveUpto && c.giveUpto < c.giveFrom)
    add('lcb_give_upto', 'lcb_give_upto is before lcb_give_from', CouponErrorCode.END_BEFORE_START);

  if (c.giveBy !== 'HAND' && !c.needCust)
    add(
      'lcb_give_need_cust',
      'a customer is needed unless given by hand',
      CouponErrorCode.CUSTOMER_NEEDED,
    );
  if (c.giveBy === 'BILL' && c.billAbove <= 0 && c.every <= 0)
    add(
      'lcb_give_every',
      'given by the bill needs Bill above or One for every',
      CouponErrorCode.GIVE_AMOUNT_REQUIRED,
    );

  if (c.benefit === 'FIXED_PRICE' && c.measureOn !== 'ITEMS')
    add(
      'lcb_measure_on',
      'a fixed price needs chosen items',
      CouponErrorCode.FIXED_PRICE_NEEDS_ITEMS,
    );
  if (c.measureOn === 'ITEMS' && !c.chosenItems)
    add('prm_item_scope', 'chosen items need a list', CouponErrorCode.ITEMS_NEEDED);
  if (c.rows.length === 0) {
    add('slabs', 'at least one What it gives row', CouponErrorCode.FIELD_REQUIRED);
  } else {
    const rows = [...c.rows].sort((a, b) => a.min - b.min);
    for (let i = 1; i < rows.length; i += 1) {
      const before = rows[i - 1].max;
      if (before === null || before >= rows[i].min) {
        add('slabs', `two rows cover a bill of ${rows[i].min}`, CouponErrorCode.ROWS_OVERLAP);
        break;
      }
    }
  }
  return errors;
}
