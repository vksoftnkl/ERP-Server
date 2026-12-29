import { Module } from '@nestjs/common';
import { AuditLogModule } from '../../audit-log/audit-log.module';
import { AppSettingsModule } from '../../settings/appSettings/app-settings.module';
import { WhatsappModule } from '../../whatsapp/whatsapp.module';
import { CouponExceptionFilter } from '../coupon/coupon-exception.filter';
import { PromotionSchemeModule } from '../promotion-scheme/promotion-scheme.module';
import { CouponPersonalService } from './coupon-personal.service';
import { QuickCouponController } from './quick-coupon.controller';

/** Quick Coupon (menu 328): one coupon for one customer. CouponPersonalService also makes the occasion coupons. */
@Module({
  imports: [AuditLogModule, AppSettingsModule, PromotionSchemeModule, WhatsappModule],
  controllers: [QuickCouponController],
  providers: [CouponPersonalService, CouponExceptionFilter],
  exports: [CouponPersonalService],
})
export class QuickCouponModule {}
