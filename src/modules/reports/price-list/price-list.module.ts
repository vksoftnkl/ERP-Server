import { Module } from '@nestjs/common';
import { PriceListController } from './price-list.controller';
import { PriceListRunStore } from './price-list-run.store';
import { PriceListSentService } from './price-list-sent.service';
import { PriceListTemplateService } from './price-list-template.service';
import { PriceListService } from './price-list.service';

/**
 * price-list — Reports › Price List, menu 317 (plan 2026-12-14). Read-only
 * report + its templates and Sent log.
 *
 * The run store is a singleton of this module (process memory, decision 4).
 * Prisma, the request context and ConfiguredGridSqlService are global. The
 * service is exported for the print providers
 * (settings/print-render/data/providers/price-list.providers.ts).
 */
@Module({
  controllers: [PriceListController],
  providers: [PriceListService, PriceListRunStore, PriceListTemplateService, PriceListSentService],
  exports: [PriceListService],
})
export class PriceListModule {}
