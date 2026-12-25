import { Module } from '@nestjs/common';
import { AuditLogModule } from '../../audit-log/audit-log.module';
import { PromotionSchemeModule } from '../promotion-scheme/promotion-scheme.module';
import { CouponController } from './coupon.controller';
import { CouponExceptionFilter } from './coupon-exception.filter';
import { CouponService } from './coupon.service';

/** Coupons (menu 326): the coupon, the promotion scheme behind it, and its numbers. */
@Module({
  imports: [AuditLogModule, PromotionSchemeModule],
  controllers: [CouponController],
  providers: [CouponService, CouponExceptionFilter],
  exports: [CouponService],
})
export class CouponModule {}
