import { Module } from '@nestjs/common';
import { AuditLogModule } from 'src/modules/audit-log/audit-log.module';
import { AppSettingsModule } from 'src/modules/settings/appSettings/app-settings.module';
import { SellingPriceBulkController } from './selling-price-bulk.controller';
import { SellingPriceBulkExceptionFilter } from './selling-price-bulk-exception.filter';
import { SellingPriceBulkService } from './selling-price-bulk.service';
import { PriceBucketGateway } from './price-bucket.gateway';
import { PurchasePriceStepGateway } from './purchase-price-step.gateway';
import { PurchasePriceStepService } from './purchase-price-step.service';
import { ItemPriceLogModule } from '../../Inventory/item-price-log/item-price-log.module';
import { ItemRecipeModule } from '../../Inventory/item-recipe/item-recipe.module';

/**
 * Change Selling Price (bulk), menu 30.
 *
 * It writes `inventory.item_price_master` — the ONE price table, buckets and
 * headlines alike (plan-nestjs-one-price-table.md) — through PriceBucketGateway,
 * which holds every statement the screen runs. It lives under `stocks/`
 * because what it prices is stock: the grid is one row per live bucket on
 * hand, read from stock.stock_balance.
 *
 * AppSettingsModule exports AppSettingValueService (for §0.3's below-cost
 * setting); AuditLogModule the audit trail every save is filed under. There
 * is no ItemsPriceMasterModule import any more: the headline fan-out it
 * served is gone.
 *
 * PriceBucketGateway is exported as well: the Opening Stock item picker
 * (OpeningStockVoucherModule) seeds a line's MRP and sale price from the same
 * rows, and the rule that every bucket statement lives in that one class is
 * worth more than module tidiness.
 */
@Module({
  // ItemPriceLogModule: the save's writes go through its PriceMasterWriter (notes 144).
  // ItemRecipeModule (kit phase 1 A, RP13): the recipe cost on the GET's lines.
  imports: [AuditLogModule, AppSettingsModule, ItemPriceLogModule, ItemRecipeModule],
  controllers: [SellingPriceBulkController],
  // P2 — PurchasePriceStepService: the purchase invoice's price step (PurchaseModule) and the
  // purchase view of menu 30; its gateway reads the bills.
  providers: [
    SellingPriceBulkService,
    SellingPriceBulkExceptionFilter,
    PriceBucketGateway,
    PurchasePriceStepGateway,
    PurchasePriceStepService,
  ],
  // Kit phase 1 B1: Stock Conversion's Q4 prices (applyBucketPrice) and N5 put-back read the row
  // tokens / figures through PurchasePriceStepGateway (P2's Q7 rule).
  exports: [SellingPriceBulkService, PriceBucketGateway, PurchasePriceStepService, PurchasePriceStepGateway],
})
export class SellingPriceBulkModule {}
