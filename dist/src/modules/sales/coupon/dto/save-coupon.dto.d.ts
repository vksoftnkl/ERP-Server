import { SavePromotionSchemeDto } from '../../promotion-scheme/dto/save-promotion-scheme.dto';
declare const CouponRulesDto_base: import("@nestjs/common").Type<Pick<SavePromotionSchemeDto, "prm_benefit" | "prm_stack_mode" | "prm_allow_with_manual_disc" | "prm_bill_type" | "prm_min_qty" | "prm_price_level_id" | "prm_max_uses_total" | "prm_max_uses_per_cust" | "prm_budget_amount" | "prm_valid_from_time" | "prm_valid_to_time" | "prm_valid_weekdays" | "prm_branch_scope" | "prm_cust_scope" | "prm_item_scope" | "branches" | "parties" | "items" | "slabs">>;
export declare class CouponRulesDto extends CouponRulesDto_base {
}
export declare class SaveCouponDto {
    lcb_id?: string;
    expected_modified_on?: string | null;
    lcb_code?: string;
    lcb_name?: string;
    lcb_status?: string;
    lcb_season?: string | null;
    lcb_printing_cost?: number;
    lcb_remarks?: string | null;
    lcb_measure_on?: string;
    lcb_amount_with_gst?: boolean;
    lcb_max_per_bill?: number;
    lcb_max_per_cust_day?: number;
    lcb_max_perc_of_bill?: number;
    lcb_paid_by?: string;
    lcb_below_cost?: string;
    lcb_valid_from?: string | null;
    lcb_valid_upto?: string | null;
    lcb_validity_days?: number;
    lcb_starts_after_days?: number;
    lcb_give_by?: string;
    lcb_give_bill_above?: number;
    lcb_give_every?: number;
    lcb_give_max_per_bill?: number;
    lcb_give_max_per_cust?: number;
    lcb_give_need_cust?: boolean;
    lcb_give_from?: string | null;
    lcb_give_upto?: string | null;
    lcb_prefix?: string | null;
    rules?: CouponRulesDto;
}
export {};
