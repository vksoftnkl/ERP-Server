import type { SalesErrorDetail, SalesErrorResponse } from 'src/common/types/module-api.types';

/** fixed.menu_master 329 "Birthday and Wedding Coupons" (Sales > Offers). */
export const OCCASION_COUPON_MENU_ID = 329;

export const OCCASIONS = ['BIRTHDAY', 'WEDDING'] as const;
export type Occasion = (typeof OCCASIONS)[number];

/** ALL = every branch; BRANCH = the customer's own, or every branch when he has none. */
export const USED_AT = ['ALL', 'BRANCH'] as const;
export type UsedAt = (typeof USED_AT)[number];

/** Refusals. A missing right is OCC_RIGHT_VIEW / _CREATE / _EDIT (assertMenuRight). */
export enum OccasionCouponErrorCode {
  /** This is a shop's own server: ux_lcp_occasion holds only while one server makes these coupons. */
  MAIN_ONLY = 'OCC_MAIN_ONLY',
  SETTING_WRONG = 'OCC_SETTING_WRONG',
  /** What would be given now is not what the screen showed: nothing is given. */
  CHANGED = 'OCC_CHANGED',
}
export type OccasionCouponErrorDetail = SalesErrorDetail;
export type OccasionCouponErrorResponse = SalesErrorResponse<OccasionCouponErrorDetail>;

export interface OccasionTerms {
  /** 0 = no coupons for this occasion. */
  amount: number;
  minBill: number;
  daysBefore: number;
  daysAfter: number;
}

export interface OccasionSettings {
  birthday: OccasionTerms;
  wedding: OccasionTerms;
  usedAt: UsedAt;
  /** The four below are for sending on WhatsApp, which is not built: shown, not saved here. */
  sendMode: string;
  autoSendTime: string;
  autoDailyLimit: number;
  autoMonthBudget: number;
}

export interface PrepareResult {
  today: string;
  /** Coupons made by this call: birthday + wedding. */
  made: number;
  birthday: number;
  wedding: number;
}

/**
 * GIVEN = open, tell the code; USED; ENDED = not used in time; BLOCKED = on the Coupons screen.
 * Without a coupon: NOT_MADE = the day is still ahead; MISSED = the day went by; HAD_ONE = he got one for another day
 * less than 300 days away (his date was corrected); SAME_PERSON = entered twice, the other record has or gets it.
 */
export type OccasionStatus =
  | 'GIVEN'
  | 'USED'
  | 'ENDED'
  | 'BLOCKED'
  | 'NOT_MADE'
  | 'MISSED'
  | 'HAD_ONE'
  | 'SAME_PERSON';

export interface OccasionRow {
  /** Null when the customer has no coupon for this day. */
  couponId: string | null;
  custId: string;
  name: string;
  mobile: string | null;
  occasion: Occasion;
  /** The birthday or wedding day this time, YYYY-MM-DD. */
  occasionOn: string;
  /** Agreed to get offers on WhatsApp (cus_wa_offers). */
  agreed: boolean;
  code: string | null;
  validUpto: string | null;
  status: OccasionStatus;
  statusText: string;
  /** Always false until sending exists. */
  canSend: boolean;
}

export interface ToGiveTerms {
  /** Coupons that `prepare` would make for this occasion, all branches. */
  count: number;
  amount: number;
  minBill: number;
  /** The coupon works up to so many days after the day. */
  daysAfter: number;
}

/** What the user is asked to confirm. `prepare` gives exactly this, or nothing. */
export interface ToGive {
  token: string;
  count: number;
  birthday: ToGiveTerms;
  wedding: ToGiveTerms;
  usedAt: UsedAt;
}

export interface OccasionDue {
  today: string;
  tiles: {
    toSend: number;
    noPermission: number;
    sentThisMonth: number;
    usedThisMonth: number;
    noDate: number;
  };
  /** For the whole company, also when the list is of one branch. */
  toGive: ToGive;
  rows: OccasionRow[];
}
