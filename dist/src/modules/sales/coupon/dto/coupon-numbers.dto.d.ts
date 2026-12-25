export declare class CouponRangeDto {
    lcb_id: string;
    from_no: number;
    to_no: number;
}
export declare class GiveCouponsDto extends CouponRangeDto {
    cust_id?: string | null;
}
export declare class BlockCouponsDto extends CouponRangeDto {
    reason: string;
}
