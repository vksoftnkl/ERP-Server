import { Module } from '@nestjs/common';
import { AppSettingsModule } from '../settings/appSettings/app-settings.module';
import { ClockController } from './clock.controller';
import { ClockService } from './clock.service';
import { ClockSkewInterceptor } from './clock-skew.interceptor';

/**
 * Txn date rule plan rev 2.1 §4.2 (TD-06 … TD-11): the PC / server / internet clock checks, the
 * server clock mark and the clock log. ClockSkewInterceptor is registered globally in AppModule
 * (APP_INTERCEPTOR); AuthModule asks ClockService at login; TxnDateService reads the mark (rule 1).
 */
@Module({
  imports: [AppSettingsModule],
  controllers: [ClockController],
  providers: [ClockService, ClockSkewInterceptor],
  exports: [ClockService, ClockSkewInterceptor],
})
export class ClockModule {}
