import { Module } from '@nestjs/common';
import { AppSettingsModule } from '../../settings/appSettings/app-settings.module';
import { WhatsappModule } from '../../whatsapp/whatsapp.module';
import { CouponExceptionFilter } from '../coupon/coupon-exception.filter';
import { QuickCouponModule } from '../quick-coupon/quick-coupon.module';
import { OccasionCouponController } from './occasion-coupon.controller';
import { OccasionCouponService } from './occasion-coupon.service';

/** Birthday and Wedding Coupons (menu 329): the daily list and its coupons. */
@Module({
  imports: [AppSettingsModule, QuickCouponModule, WhatsappModule],
  controllers: [OccasionCouponController],
  providers: [OccasionCouponService, CouponExceptionFilter],
})
export class OccasionCouponModule {}
