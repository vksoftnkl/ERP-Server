import { Module } from '@nestjs/common';
import { ClockModule } from '../../clock/clock.module';
import { FiscalYearsController } from './fiscal-years.controller';
import { FiscalYearsService } from './fiscal-years.service';

/** Txn date rule plan rev 2.1 §4.3 — POST /fiscal-years/start-next (menu 312 Start New Year). */
@Module({
  imports: [ClockModule],
  controllers: [FiscalYearsController],
  providers: [FiscalYearsService],
})
export class FiscalYearsModule {}
