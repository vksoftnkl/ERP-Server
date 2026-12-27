import { Module } from '@nestjs/common';
import { StockConversionModule } from '../../modules/stocks/stock-conversion/stock-conversion.module';
import { StockVoucherExceptionFilter } from '../../modules/stocks/stock-voucher/stock-voucher-exception.filter';
import { MobileShopInwardController } from './mobile-shop-inward.controller';
import { MobileShopInwardService } from './mobile-shop-inward.service';

/** /mobile/shop-inward: birds to the cutting area (meat shop step 8b). */
@Module({
  imports: [StockConversionModule],
  controllers: [MobileShopInwardController],
  providers: [MobileShopInwardService, StockVoucherExceptionFilter],
  exports: [MobileShopInwardService],
})
export class MobileShopInwardModule {}
