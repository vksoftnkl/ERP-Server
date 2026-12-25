import { RequestContextService } from '../../../common/request-context/request-context.service';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { CouponService } from './coupon.service';
import { BlockCouponsDto, CouponRangeDto, GiveCouponsDto } from './dto/coupon-numbers.dto';
import { SaveCouponDto } from './dto/save-coupon.dto';
import { CouponNumbersResult, CouponPayload, CouponSuccessResponse } from './types/coupon-api.types';
export declare const COUPON_MENU_ID = 326;
export declare class CouponController {
    private readonly service;
    private readonly prisma;
    private readonly ctx;
    constructor(service: CouponService, prisma: PrismaService, ctx: RequestContextService);
    private right;
    save(dto: SaveCouponDto): Promise<CouponSuccessResponse<CouponPayload>>;
    get(lcbId: string): Promise<CouponSuccessResponse<CouponPayload>>;
    seasons(): Promise<CouponSuccessResponse<string[]>>;
    remove(lcbId: string): Promise<CouponSuccessResponse<{
        lcb_id: string;
        deleted: true;
    }>>;
    make(dto: CouponRangeDto): Promise<CouponSuccessResponse<CouponNumbersResult>>;
    give(dto: GiveCouponsDto): Promise<CouponSuccessResponse<CouponNumbersResult>>;
    block(dto: BlockCouponsDto): Promise<CouponSuccessResponse<CouponNumbersResult>>;
}
