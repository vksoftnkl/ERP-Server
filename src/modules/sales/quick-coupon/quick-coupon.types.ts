import type { SalesErrorDetail, SalesErrorResponse } from 'src/common/types/module-api.types';
import type { CouponMessage, MessageKey } from './coupon-message';

export const QUICK_REASONS = ['BIRTHDAY', 'WEDDING', 'THANKS', 'SORRY', 'OTHER'] as const;
export type QuickReason = (typeof QUICK_REASONS)[number];
/** The words kept in lcp_remarks. */
export const REASON_WORDS: Record<QuickReason, string> = {
  BIRTHDAY: 'Birthday',
  WEDDING: 'Wedding day',
  THANKS: 'Thanks',
  SORRY: 'Sorry',
  OTHER: 'Other',
};

/** Refusals of Quick Coupon. A missing right is QCPN_RIGHT_VIEW / QCPN_RIGHT_CREATE (assertMenuRight). */
export enum QuickCouponErrorCode {
  /** usr_max_coupon_amt is empty: this user cannot give one (owner 26-12). */
  LIMIT_NOT_SET = 'QCPN_LIMIT_NOT_SET',
  OVER_LIMIT = 'QCPN_OVER_LIMIT',
  AMOUNT_NEEDED = 'QCPN_AMOUNT_NEEDED',
  MIN_BILL_LOW = 'QCPN_MIN_BILL_LOW',
  DAYS_WRONG = 'QCPN_DAYS_WRONG',
  /** The couponId is taken by a coupon with other values. */
  ALREADY_MADE = 'QCPN_ALREADY_MADE',
  /** The shop's default (cash) customer: a bill of his counts as "no customer", so he could never use it. */
  WALKIN = 'QCPN_WALKIN',
  /** A shop's own server tells its coupons apart by the PC, and this login has none. */
  DEVICE_NEEDED = 'QCPN_DEVICE_NEEDED',
}

export interface QuickCouponErrorDetail extends SalesErrorDetail {
  params?: Record<string, string>;
}
export type QuickCouponErrorResponse = SalesErrorResponse<QuickCouponErrorDetail>;

export interface QuickCouponCustomer {
  custId: string;
  name: string;
  mobile: string | null;
  waOffers: boolean;
  /** He, or the number a coupon would go to, typed STOP. */
  waStopped: boolean;
  /** The shop's default (cash) customer: make refuses him (QCPN_WALKIN). */
  isWalkIn: boolean;
}

export interface QuickCouponDefaults {
  today: string;
  minBill: number;
  days: number;
  amounts: number[];
  /** null = the admin set no limit yet, so nothing may be given. */
  maxAmount: number | null;
  mayGive: boolean;
  branchId: string | null;
  branchName: string | null;
  companyName: string;
  customer: QuickCouponCustomer | null;
  canSend: boolean;
  cannotSendReason: string | null;
  /** The wordings with {{customer_name}}, {{amount}}, {{min_bill}}, {{code}} and {{last_date}} still open. */
  messageTemplates: Record<MessageKey, CouponMessage>;
}

export interface QuickCouponPayload {
  couponId: string;
  lcbId: string;
  serialNo: number;
  code: string;
  custId: string;
  custName: string;
  mobile: string | null;
  amount: number;
  minBill: number;
  days: number;
  reason: QuickReason | null;
  messageKey: MessageKey;
  validFrom: string;
  validUpto: string;
  /** Where it works: "our Coimbatore shop" or "any of our shops". */
  usedAt: string;
  status: string;
  message: CouponMessage;
  /** Its last WhatsApp message in the log; null = none yet. */
  wmlId: string | null;
  /** SENDING, SENT, DELIVERED, READ or FAILED. */
  waStatus: string | null;
  /** Why that one failed, in plain words. */
  waReason: string | null;
  /** May `send` be pressed now; else why not, in plain words. */
  canSend: boolean;
  cannotSendReason: string | null;
}
