import { Module } from '@nestjs/common';
import { PhysicalStockVoucherModule } from '../../physical-stock-voucher/physical-stock-voucher.module';
import { MeatDayController } from './meat-day.controller';
import { MeatDayService } from './meat-day.service';

/** Meat Day Report (menu 327), /stock/reports/meat-day/*. The service is exported for the print providers. */
@Module({
  imports: [PhysicalStockVoucherModule],
  controllers: [MeatDayController],
  providers: [MeatDayService],
  exports: [MeatDayService],
})
export class MeatDayModule {}
