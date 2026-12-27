import { Module } from '@nestjs/common';
import { StockConversionModule } from '../../modules/stocks/stock-conversion/stock-conversion.module';
import { StockVoucherExceptionFilter } from '../../modules/stocks/stock-voucher/stock-voucher-exception.filter';
import { MobileCleaningController } from './mobile-cleaning.controller';
import { MobileCleaningService } from './mobile-cleaning.service';

/** /mobile/cleaning: the shop app's cleaning entry (meat shop step 4). */
@Module({
  imports: [StockConversionModule],
  controllers: [MobileCleaningController],
  providers: [MobileCleaningService, StockVoucherExceptionFilter],
  exports: [MobileCleaningService],
})
export class MobileCleaningModule {}
