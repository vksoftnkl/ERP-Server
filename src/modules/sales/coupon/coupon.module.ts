import { Module } from '@nestjs/common';
import { AuditLogModule } from '../../audit-log/audit-log.module';
import { PromotionSchemeModule } from '../promotion-scheme/promotion-scheme.module';
import { CouponController } from './coupon.controller';
import { CouponExceptionFilter } from './coupon-exception.filter';
import { CouponService } from './coupon.service';
import { SalesPostingModule } from '../posting/posting.module';
import { LoyaltyLedgerService } from '../posting/loyalty-ledger.service';
import { CouponUseReader } from './coupon-use.reader';
import { CouponTxnWriter, CouponUseService } from './coupon-use.service';

/** Coupons (menu 326): the coupon, the promotion scheme behind it, its numbers, and their use on a Sales Bill. */
@Module({
  imports: [AuditLogModule, PromotionSchemeModule, SalesPostingModule],
  controllers: [CouponController],
  providers: [
    CouponService,
    CouponExceptionFilter,
    CouponUseReader,
    CouponUseService,
    { provide: CouponTxnWriter, useExisting: LoyaltyLedgerService },
  ],
  exports: [CouponService, CouponUseService],
})
export class CouponModule {}
