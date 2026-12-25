import type { SalesErrorDetail, SalesErrorResponse } from 'src/common/types/module-api.types';
import type { PromotionSchemePayload } from '../../promotion-scheme/types/promotion-scheme-api.types';
import type { CouponErrorCode } from './coupon-error-codes';

export interface CouponErrorDetail extends SalesErrorDetail {
  code: CouponErrorCode;
}
export type CouponErrorResponse = SalesErrorResponse<CouponErrorDetail>;
export type { SalesSuccessResponse as CouponSuccessResponse } from 'src/common/types/module-api.types';

export interface CouponNumberTotals {
  made: number;
  not_given: number;
  given: number;
  used: number;
  blocked: number;
  open: number;
  /** After the highest running number of any branch. */
  next_no: number;
}

export interface CouponPayload {
  lcb_id: string;
  lcb_comp_id: string;
  lcb_comp_name: string | null;
  lcb_code: string;
  lcb_name: string;
  lcb_status: string;
  lcb_season: string | null;
  lcb_printing_cost: number;
  lcb_remarks: string | null;
  lcb_measure_on: string;
  lcb_amount_with_gst: boolean;
  lcb_max_per_bill: number;
  lcb_max_per_cust_day: number;
  lcb_max_perc_of_bill: number;
  lcb_paid_by: string;
  lcb_below_cost: string;
  lcb_valid_from: string | null;
  lcb_valid_upto: string | null;
  lcb_validity_days: number;
  lcb_starts_after_days: number;
  lcb_give_by: string;
  lcb_give_bill_above: number;
  lcb_give_every: number;
  lcb_give_max_per_bill: number;
  lcb_give_max_per_cust: number;
  lcb_give_need_cust: boolean;
  lcb_give_from: string | null;
  lcb_give_upto: string | null;
  lcb_prefix: string | null;
  lcb_created_on: string;
  lcb_created_by: string | null;
  lcb_modified_on: string | null;
  lcb_modified_by: string | null;
  /** The promotion scheme behind the coupon: rows, limits, branches, customers, items. */
  rules: PromotionSchemePayload;
  numbers: CouponNumberTotals;
}

export interface CouponNumbersResult {
  lcb_id: string;
  from_no: number;
  to_no: number;
  count: number;
  numbers: CouponNumberTotals;
}
