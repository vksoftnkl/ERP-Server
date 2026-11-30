import { Module } from '@nestjs/common';
import { AppSettingsModule } from 'src/modules/settings/appSettings/app-settings.module';
import { ItemPriceLogModule } from '../item-price-log/item-price-log.module';
import { ItemRecipeController } from './item-recipe.controller';
import { ItemRecipeGateway } from './item-recipe.gateway';
import { ItemRecipeService } from './item-recipe.service';

/**
 * Kit phase 1 A — the item card's Made from tab (plan inventory/kit-repack/
 * plan-kit-phase-1-2026-11-27.md §4 / §6): GET /items/recipe/facts, the recipe and bulk godown
 * rows of POST /items/create (ItemsMasterModule calls ItemRecipeService), RP7, and the recipe
 * cost menu 30 shows (SellingPriceBulkModule). AppSettingsModule: inventory.bulk_godown.
 * ItemPriceLogModule: PriceMasterWriter, the only price-table writer (RP7's fill).
 */
@Module({
  imports: [AppSettingsModule, ItemPriceLogModule],
  controllers: [ItemRecipeController],
  providers: [ItemRecipeService, ItemRecipeGateway],
  // Kit phase 1 B1: Stock Conversion (menu 43) reads recipes, users and bulk godowns through the gateway.
  exports: [ItemRecipeService, ItemRecipeGateway],
})
export class ItemRecipeModule {}
