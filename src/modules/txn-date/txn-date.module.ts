import { Module } from '@nestjs/common';
import { ClockModule } from '../clock/clock.module';
import { TxnDateController } from './txn-date.controller';
import { TxnDateService } from './txn-date.service';

/**
 * Txn date rule plan rev 2.1 §4.1 (TD-01 … TD-03): the shared date guard and GET /txn/date-window.
 * Exported: each form's batch (P2) wires `assertDocDate` into its own dated routes.
 */
@Module({
  imports: [ClockModule],
  controllers: [TxnDateController],
  providers: [TxnDateService],
  exports: [TxnDateService],
})
export class TxnDateModule {}
