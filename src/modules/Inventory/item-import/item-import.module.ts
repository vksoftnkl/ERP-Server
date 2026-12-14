import { Module } from '@nestjs/common';
import { AppSettingsModule } from '../../settings/appSettings/app-settings.module';
import { ItemsMasterModule } from '../items-master/items-master.module';
import { ItemImportExceptionFilter } from './item-import-exception.filter';
import { ItemImportController } from './item-import.controller';
import { ItemImportService } from './item-import.service';

/**
 * Item Import (menu 316), plan rev 2 Phase A. Saves each row through ItemsMasterService.saveComposite
 * (the card's own save: uniqueness, HSN, units, prices, barcodes, reorder, History) and judges the
 * HSN with ItemHsnCheckService (both exported by ItemsMasterModule, P1-S); reads the default
 * template and the price settings through AppSettingValueService. DataChangeService and
 * PrismaService are global.
 */
@Module({
  imports: [ItemsMasterModule, AppSettingsModule],
  controllers: [ItemImportController],
  providers: [ItemImportService, ItemImportExceptionFilter],
})
export class ItemImportModule {}
