import { SalesExceptionFilter } from "../../../common/utils/module-exception-filter.utils";
import { CouponErrorDetail, CouponErrorResponse } from './types/coupon-api.types';
export declare class CouponExceptionFilter extends SalesExceptionFilter<CouponErrorDetail, CouponErrorResponse> {
    constructor();
}
