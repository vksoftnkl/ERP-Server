import { Module } from '@nestjs/common';
import { PhysicalStockVoucherModule } from '../../modules/stocks/physical-stock-voucher/physical-stock-voucher.module';
import { StockAdjustmentModule } from '../../modules/stocks/stock-adjustment/stock-adjustment.module';
import { StockVoucherModule } from '../../modules/stocks/stock-voucher/stock-voucher.module';
import { TxnDateModule } from '../../modules/txn-date/txn-date.module';
import { MobileMeatCountController } from './mobile-meat-count.controller';
import { MobileMeatCountService } from './mobile-meat-count.service';

/** /mobile/meat-count: the shop app's count of birds and meat (meat shop step 6). */
@Module({
  imports: [PhysicalStockVoucherModule, StockVoucherModule, StockAdjustmentModule, TxnDateModule],
  controllers: [MobileMeatCountController],
  providers: [MobileMeatCountService],
})
export class MobileMeatCountModule {}
