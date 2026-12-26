import { Module } from '@nestjs/common';
import { CommonPostingModule } from 'src/common/posting/posting.module';
import { AuditLogModule } from 'src/modules/audit-log/audit-log.module';
import { ItemPriceLogModule } from 'src/modules/Inventory/item-price-log/item-price-log.module';
import { ItemRecipeModule } from 'src/modules/Inventory/item-recipe/item-recipe.module';
import { AppSettingsModule } from 'src/modules/settings/appSettings/app-settings.module';
import { TxnDateModule } from 'src/modules/txn-date/txn-date.module';
import { StockCogsModeService } from '../posting/stock-cogs-mode.service';
import { StockPostingModule } from '../posting/stock-posting.module';
import { SellingPriceBulkModule } from '../selling-price-bulk/selling-price-bulk.module';
import { StockVoucherExceptionFilter } from '../stock-voucher/stock-voucher-exception.filter';
import { StockCleaningController } from './stock-cleaning.controller';
import { StockCleaningService } from './stock-cleaning.service';
import { StockConversionController } from './stock-conversion.controller';
import { StockConversionGateway } from './stock-conversion.gateway';
import { StockConversionPrices } from './stock-conversion.prices';
import { StockConversionService } from './stock-conversion.service';
import { StockConversionStore } from './stock-conversion.store';
import { StockConversionWorker } from './stock-conversion.worker';

/**
 * Kit phase 1 B1 — Stock Conversion, menu 43 (plan inventory/kit-repack/
 * plan-kit-phase-1-2026-11-27.md §9–§11): /stock/conversion/save · validate · post · get · cancel.
 *
 * StockPostingModule: the one stock engine (REPACK_OUT / REPACK_IN shadow vouchers).
 * CommonPostingModule: VoucherPostingService, the SCV accounts voucher. AppSettingsModule: the
 * bulk godown, the empty-bag item, inventory.below_cost_price and accounts.cogs_mode (its own
 * StockCogsModeService: the posting module does not export it). ItemRecipeModule: the recipes,
 * their users and bulk godown rows (ItemRecipeGateway). SellingPriceBulkModule + ItemPriceLogModule:
 * Q4 prices through applyBucketPrice, N5's put-back. AuditLogModule: revisions. TxnDateModule: the txn date
 * rule (menu 43 wired 15-12, owner decision): save / validate / post judge the doc date, cancel of a posted entry its day.
 */
@Module({
  imports: [
    StockPostingModule,
    CommonPostingModule,
    AppSettingsModule,
    ItemRecipeModule,
    SellingPriceBulkModule,
    ItemPriceLogModule,
    AuditLogModule,
    TxnDateModule,
  ],
  controllers: [StockConversionController, StockCleaningController],
  providers: [
    StockConversionService,
    StockCleaningService,
    StockConversionWorker,
    StockConversionGateway,
    StockConversionStore,
    StockConversionPrices,
    StockCogsModeService,
    StockVoucherExceptionFilter,
  ],
  // StockCleaningService: /mobile/cleaning (the shop app); StockConversionGateway: the meat count's kg a bird
  exports: [StockConversionService, StockCleaningService, StockConversionGateway],
})
export class StockConversionModule {}
