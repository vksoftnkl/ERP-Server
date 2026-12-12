import { Module } from '@nestjs/common';
import { AppSettingsModule } from '../../settings/appSettings/app-settings.module';
import { SuppliersModule } from '../suppliers/suppliers.module';
import { SupplierImportExceptionFilter } from './supplier-import-exception.filter';
import { SupplierImportController } from './supplier-import.controller';
import { SupplierImportService } from './supplier-import.service';

/**
 * Supplier Import (menu 314), plan rev 1. Saves through SuppliersService (the ledger, the bank
 * account, the audit row and the GSTIN rule stay in one place); reads the default template
 * through AppSettingValueService. DataChangeService and PrismaService are global.
 */
@Module({
  imports: [SuppliersModule, AppSettingsModule],
  controllers: [SupplierImportController],
  providers: [SupplierImportService, SupplierImportExceptionFilter],
})
export class SupplierImportModule {}
