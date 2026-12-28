import { Module } from '@nestjs/common';
import { AuditLogModule } from 'src/modules/audit-log/audit-log.module';
import { AppSettingsModule } from 'src/modules/settings/appSettings/app-settings.module';
import { SellingPriceBulkModule } from '../selling-price-bulk/selling-price-bulk.module';
import { ItemPriceLogModule } from '../../Inventory/item-price-log/item-price-log.module';
import { CostPriceBulkExceptionFilter } from './cost-price-bulk-exception.filter';
import { CostPriceBulkController } from './cost-price-bulk.controller';
import { CostPriceBulkGateway } from './cost-price-bulk.gateway';
import { CostPriceBulkService } from './cost-price-bulk.service';

/**
 * Cost Price – Bulk Change, menu 298 (plan 2026-11-05). Writes prices only
 * through ItemPriceLogModule's PriceMasterWriter; AppSettingsModule gives the
 * below-cost setting, AuditLogModule the audit trail. The error filter
 * extends Change Selling Price's (plus the numeric-overflow 422).
 */
@Module({
  imports: [AuditLogModule, AppSettingsModule, ItemPriceLogModule, SellingPriceBulkModule],
  controllers: [CostPriceBulkController],
  providers: [CostPriceBulkService, CostPriceBulkGateway, CostPriceBulkExceptionFilter],
  // Qty-wise Prices (menu 244, plan 2026-11-05 §4.6 item 6) reads an item's
  // Plain-stock eligibility through findItem — the one rule, not a copy.
  exports: [CostPriceBulkGateway],
})
export class CostPriceBulkModule {}
