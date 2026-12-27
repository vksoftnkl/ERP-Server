import { Module } from '@nestjs/common';
import { PhysicalStockVoucherModule } from '../../modules/stocks/physical-stock-voucher/physical-stock-voucher.module';
import { StockAdjustmentModule } from '../../modules/stocks/stock-adjustment/stock-adjustment.module';
import { StockVoucherExceptionFilter } from '../../modules/stocks/stock-voucher/stock-voucher-exception.filter';
import { TxnDateModule } from '../../modules/txn-date/txn-date.module';
import { MobileMortalityController } from './mobile-mortality.controller';
import { MobileMortalityService } from './mobile-mortality.service';

/** /mobile/mortality: dead birds at any time of the day (meat shop step 8b). */
@Module({
  imports: [PhysicalStockVoucherModule, StockAdjustmentModule, TxnDateModule],
  controllers: [MobileMortalityController],
  providers: [MobileMortalityService, StockVoucherExceptionFilter],
})
export class MobileMortalityModule {}
