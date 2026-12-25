import { CouponErrorDetail } from '../types/coupon-api.types';
export declare const LCB_STATUSES: readonly ["DRAFT", "ACTIVE", "STOPPED"];
export declare const LCB_MEASURE_ON: readonly ["BILL", "ITEMS"];
export declare const LCB_PAID_BY: readonly ["ANY", "CASH", "CARD", "UPI"];
export declare const LCB_BELOW_COST: readonly ["REFUSE", "WARN", "ALLOW"];
export declare const LCB_GIVE_BY: readonly ["HAND", "BILL", "BIRTHDAY", "WEDDING", "QUICK"];
export declare const MAX_RANGE = 10000;
export declare const SCHEME_STATUS_OF: Record<string, string>;
export declare function couponStatusOf(prmStatus: string): string;
export declare function schemeCodeOf(lcbCode: string): string;
export declare function randomTail(length?: number): string;
export declare function couponCodeOf(prefix: string | null, serial: number): string;
export declare function workingDays(givenOn: string, c: {
    from: string;
    upto: string;
    days: number;
    startsAfter: number;
}): {
    from: string;
    upto: string;
} | null;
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
    days: number;
    startsAfter: number;
    giveFrom: string | null;
    giveUpto: string | null;
    benefit: string;
    chosenItems: boolean;
    rows: Array<{
        min: number;
        max: number | null;
    }>;
}
export declare function collectCouponErrors(c: EffectiveCoupon): CouponErrorDetail[];
