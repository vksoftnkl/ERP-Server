import { Module } from '@nestjs/common';
import { StockConversionModule } from '../../modules/stocks/stock-conversion/stock-conversion.module';
import { StockVoucherExceptionFilter } from '../../modules/stocks/stock-voucher/stock-voucher-exception.filter';
import { MobileCleaningModule } from '../cleaning/mobile-cleaning.module';
import { MobileShopInwardModule } from '../shop-inward/mobile-shop-inward.module';
import { MobileYieldTestController } from './mobile-yield-test.controller';
import { MobileYieldTestService } from './mobile-yield-test.service';

/** /mobile/yield-test: the shop's test average (meat shop step 8b). */
@Module({
  imports: [StockConversionModule, MobileShopInwardModule, MobileCleaningModule],
  controllers: [MobileYieldTestController],
  providers: [MobileYieldTestService, StockVoucherExceptionFilter],
})
export class MobileYieldTestModule {}
