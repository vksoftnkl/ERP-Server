import { Module } from '@nestjs/common';
import { PgModule } from 'src/database/pg/pg.module';
import { PrintTemplateAssignmentModule } from '../print-template-assignment/print-template-assignment.module';
import { DatasetRunnerService } from './data/dataset-runner.service';
import {
  PRINT_DATA_PROVIDERS,
  PrintDataProviderRegistry,
} from './data/print-data-provider.registry';
import { PrintDataProvider } from './data/print-data-provider.types';
import { BranchProfileProvider } from './data/providers/branch-profile.provider';
import { CompanyProfileProvider } from './data/providers/company-profile.provider';
import { SaleBillHeaderProvider } from './data/providers/sale-bill-header.provider';
import { SaleBillItemsProvider } from './data/providers/sale-bill-items.provider';
import { SaleBillTaxSummaryProvider } from './data/providers/sale-bill-tax-summary.provider';
import { StickerLabelProvider } from './data/providers/sticker-label.provider';
import { SALE_RETURN_PRINT_PROVIDERS } from './data/providers/sale-return.providers';
import { TILL_PRINT_PROVIDERS } from './data/providers/till.providers';
import { TillModule } from '../../till/till.module';
import {
  PARTY_OUTSTANDING_PRINT_PROVIDERS,
  PartyOutstandingPrintSource,
} from './data/providers/party-outstanding.providers';
import { ReportsPartyOutstandingModule } from '../../reports/party-outstanding/party-outstanding.module';
import {
  ITEM_LEDGER_PRINT_PROVIDERS,
  ItemLedgerPrintSource,
} from './data/providers/item-ledger.providers';
import { ItemLedgerModule } from '../../stocks/reports/item-ledger/item-ledger.module';
import {
  STOCK_SUMMARY_PRINT_PROVIDERS,
  StockSummaryPrintSource,
} from './data/providers/stock-summary.providers';
import { MEAT_DAY_PRINT_PROVIDERS, MeatDayPrintSource } from './data/providers/meat-day.providers';
import { MeatDayModule } from '../../stocks/reports/meat-day/meat-day.module';
import { TEST_AVERAGE_PRINT_PROVIDERS, TestAveragePrintSource } from './data/providers/test-average.providers';
import { TestAverageModule } from '../../stocks/reports/test-average/test-average.module';
import {
  SALESMAN_COMMISSION_PRINT_PROVIDERS,
  SalesmanCommissionPrintSource,
} from './data/providers/salesman-commission.providers';
import { SalesmanCommissionModule } from '../../reports/salesman-commission/salesman-commission.module';
import {
  SALESMAN_COMM_SCHEME_PRINT_PROVIDERS,
  SalesmanCommSchemePrintSource,
} from './data/providers/salesman-comm-scheme.providers';
import { SalesmanCommSchemeModule } from '../../sales/salesman-commission-scheme/salesman-comm-scheme.module';
import { StockSummaryModule } from '../../stocks/reports/stock-summary/stock-summary.module';
import {
  PRICE_LIST_PRINT_PROVIDERS,
  PriceListPrintSource,
} from './data/providers/price-list.providers';
import { PriceListModule } from '../../reports/price-list/price-list.module';
import {
  DELIVERY_PRINT_PROVIDERS,
  DeliveryPrintSource,
} from './data/providers/delivery.providers';
import {
  GODOWN_POSITION_PRINT_PROVIDERS,
  GodownPositionPrintSource,
} from './data/providers/godown-position.providers';
import { DC_PRINT_PROVIDERS, DcPrintSource } from './data/providers/delivery-challan.providers';
import { SCV_PRINT_PROVIDERS, ScvPrintSource } from './data/providers/stock-conversion.providers';
import { StockConversionModule } from '../../stocks/stock-conversion/stock-conversion.module';
import { DeliveryCoreModule } from '../../sales/delivery/core/delivery-core.module';
import { DeliveryModule } from '../../sales/delivery/delivery.module';
import { SalesPostingModule } from '../../sales/posting/posting.module';
import { GodownPositionModule } from '../../stocks/reports/godown-position/godown-position.module';
import { FontRegistry } from './engine/fonts/font.registry';
import { LayoutEngine } from './engine/layout/layout.engine';
import { TextMeasurer } from './engine/layout/text-measure';
import { PackLabelChecks } from './pack-label-checks';
import { EscPRenderer } from './engine/renderers/grid/escp.renderer';
import { EscPosRenderer } from './engine/renderers/grid/escpos.renderer';
import { BarcodeFactory } from './engine/renderers/barcode.factory';
import { ImageCache } from './engine/renderers/image.cache';
import { PdfKitRenderer } from './engine/renderers/pdfkit.renderer';
import { PrintLogService } from './print-log.service';
import { PrintRenderController } from './print-render.controller';
import { PrintRenderExceptionFilter } from './print-render-exception.filter';
import { PrintRenderService } from './print-render.service';
import { PrintShareController } from './print-share.controller';
import { PrintShareService } from './print-share.service';

/**
 * §8 — the renderer, wired.
 *
 * ── THE PROVIDER LIST IS THE REGISTRY ──────────────────────────────────────
 *
 * Every dataset provider is named once, below, and collected under one token.
 * Explicit rather than a decorator scan: a stored template row points at a
 * provider BY STRING, so the set of valid codes must be a fact about this
 * build and not about which files an import graph happened to pull in. The
 * failure mode of the other design is a template that renders on one
 * deployment and 500s on another with no diff to look at.
 *
 * Adding one is three lines — the class, the import, the array — and the
 * registry refuses two providers claiming one code at boot rather than letting
 * array order decide.
 */
@Module({
  // TillModule: the till.* providers read its payloads (notes 117 §7).
  // ReportsPartyOutstandingModule: the reports.party_outstanding.* providers
  // print the report's own /export rows. ItemLedgerModule: the same for the
  // reports.item_ledger.* providers (purpose ITEM_LEDGER, menu 301).
  // StockSummaryModule: reports.stock_summary.* read its runs (purpose STOCK_SUMMARY, menu 302).
  // MeatDayModule: reports.meat_day.* (purpose MEAT_DAY_REPORT, menu 327).
  // TestAverageModule: reports.test_average.* (purpose TEST_AVERAGE_REPORT, menu 334).
  // SalesmanCommissionModule: reports.salesman_commission.* (purpose SALESMAN_COMMISSION, menu 333).
  // SalesmanCommSchemeModule: sales.salesman_comm_scheme.* (purpose SALESMAN_COMM_SCHEME, menu 332).
  // PriceListModule: reports.price_list.* read its runs (purposes PRICE_LIST / PRICE_LIST_STAFF, menu 317).
  // Delivery tracking P5: DeliveryModule (the note's GET payload), DeliveryCoreModule
  // (pending lines), SalesPostingModule (the aging settings) for sales.delivery_note.*,
  // sales.bill.godown_slip.*, sales.bill.delivery and sales.delivery.*; GodownPositionModule
  // for reports.godown_position.* (purposes GODOWN_POSITION and COUNT_SHEET, menu 306).
  // Sales DC P5: sales.dc.* (DELIVERY_CHALLAN, menu 182) and sales.dcr.* (DC_RETURN,
  // menu 251) read the documents themselves (PrismaService, no module import).
  // Kit phase 1 B1: stock.conversion.* (STOCK_CONVERSION, menu 43) read the entry's own /get
  // (StockConversionModule's StockConversionService.document).
  imports: [
    PgModule,
    PrintTemplateAssignmentModule,
    TillModule,
    ReportsPartyOutstandingModule,
    ItemLedgerModule,
    StockSummaryModule,
    MeatDayModule,
    TestAverageModule,
    SalesmanCommissionModule,
    SalesmanCommSchemeModule,
    PriceListModule,
    DeliveryCoreModule,
    DeliveryModule,
    SalesPostingModule,
    GodownPositionModule,
    StockConversionModule,
  ],
  // PrintShareController: documents handed out as a link (the sale bill's
  // WhatsApp send) — the module's one public route.
  controllers: [PrintRenderController, PrintShareController],
  providers: [
    // The engine. Restored intact from the reporting module that was removed on
    // 2026-08-27: the layout pass, both renderer families, the jexl expression
    // sandbox and the font registry are unchanged, because they were never the
    // part that was wrong — they were written against exactly the band/element
    // body the canvas still produces. What changed is everything ABOVE them:
    // the storage they read is print_template_version, not a reports table.
    FontRegistry,
    TextMeasurer,
    LayoutEngine,
    ImageCache,
    BarcodeFactory,
    PdfKitRenderer,
    EscPosRenderer,
    EscPRenderer,
    // Kit phase 1 B2: a PACK_LABEL design's legal checks (render warnings).
    PackLabelChecks,

    // The data layer.
    CompanyProfileProvider,
    BranchProfileProvider,
    SaleBillHeaderProvider,
    SaleBillItemsProvider,
    SaleBillTaxSummaryProvider,
    // Sticker printing S-P1: the label designs' one field list (plan §4.2).
    StickerLabelProvider,
    ...SALE_RETURN_PRINT_PROVIDERS,
    ...TILL_PRINT_PROVIDERS,
    PartyOutstandingPrintSource,
    ...PARTY_OUTSTANDING_PRINT_PROVIDERS,
    ItemLedgerPrintSource,
    ...ITEM_LEDGER_PRINT_PROVIDERS,
    StockSummaryPrintSource,
    ...STOCK_SUMMARY_PRINT_PROVIDERS,
    MeatDayPrintSource,
    ...MEAT_DAY_PRINT_PROVIDERS,
    TestAveragePrintSource,
    ...TEST_AVERAGE_PRINT_PROVIDERS,
    SalesmanCommissionPrintSource,
    ...SALESMAN_COMMISSION_PRINT_PROVIDERS,
    SalesmanCommSchemePrintSource,
    ...SALESMAN_COMM_SCHEME_PRINT_PROVIDERS,
    PriceListPrintSource,
    ...PRICE_LIST_PRINT_PROVIDERS,
    DeliveryPrintSource,
    ...DELIVERY_PRINT_PROVIDERS,
    GodownPositionPrintSource,
    ...GODOWN_POSITION_PRINT_PROVIDERS,
    DcPrintSource,
    ...DC_PRINT_PROVIDERS,
    ScvPrintSource,
    ...SCV_PRINT_PROVIDERS,
    {
      provide: PRINT_DATA_PROVIDERS,
      useFactory: (...providers: PrintDataProvider[]): PrintDataProvider[] => providers,
      inject: [
        CompanyProfileProvider,
        BranchProfileProvider,
        SaleBillHeaderProvider,
        SaleBillItemsProvider,
        SaleBillTaxSummaryProvider,
        StickerLabelProvider,
        ...SALE_RETURN_PRINT_PROVIDERS,
        ...TILL_PRINT_PROVIDERS,
        ...PARTY_OUTSTANDING_PRINT_PROVIDERS,
        ...ITEM_LEDGER_PRINT_PROVIDERS,
        ...STOCK_SUMMARY_PRINT_PROVIDERS,
        ...MEAT_DAY_PRINT_PROVIDERS,
        ...TEST_AVERAGE_PRINT_PROVIDERS,
        ...SALESMAN_COMMISSION_PRINT_PROVIDERS,
        ...SALESMAN_COMM_SCHEME_PRINT_PROVIDERS,
        ...PRICE_LIST_PRINT_PROVIDERS,
        ...DELIVERY_PRINT_PROVIDERS,
        ...GODOWN_POSITION_PRINT_PROVIDERS,
        ...DC_PRINT_PROVIDERS,
        ...SCV_PRINT_PROVIDERS,
      ],
    },
    PrintDataProviderRegistry,
    DatasetRunnerService,

    // The module itself.
    PrintLogService,
    PrintRenderService,
    PrintRenderExceptionFilter,
    PrintShareService,
  ],
  exports: [PrintRenderService],
})
export class PrintRenderModule {}
