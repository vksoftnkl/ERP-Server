import { Module } from '@nestjs/common';
import { CouponReportController } from './coupon-report.controller';
import { CouponReportService } from './coupon-report.service';

/** Coupon Report (menu 331), read-only: /reports/coupon-report/*. */
@Module({
  controllers: [CouponReportController],
  providers: [CouponReportService],
})
export class CouponReportModule {}
