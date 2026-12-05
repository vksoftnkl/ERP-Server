import { Module } from '@nestjs/common';
import { AppSettingsModule } from '../../settings/appSettings/app-settings.module';
import { CustomerModule } from '../customer/customer.module';
import { SalesPostingModule } from '../posting/posting.module';
import { CustomerImportExceptionFilter } from './customer-import-exception.filter';
import { CustomerImportController } from './customer-import.controller';
import { CustomerImportService } from './customer-import.service';

/**
 * Customer Import (menu 313), plan rev 3. Saves through CustomerService; reads the default
 * template through AppSettingValueService. DataChangeService and PrismaService are global.
 * Addendum L: the opening loyalty points go through LoyaltyLedgerService (SalesPostingModule).
 */
@Module({
  imports: [CustomerModule, AppSettingsModule, SalesPostingModule],
  controllers: [CustomerImportController],
  providers: [CustomerImportService, CustomerImportExceptionFilter],
})
export class CustomerImportModule {}
