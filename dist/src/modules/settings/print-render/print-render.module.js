"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PrintRenderModule = void 0;
const common_1 = require("@nestjs/common");
const pg_module_1 = require("../../../database/pg/pg.module");
const print_template_assignment_module_1 = require("../print-template-assignment/print-template-assignment.module");
const dataset_runner_service_1 = require("./data/dataset-runner.service");
const print_data_provider_registry_1 = require("./data/print-data-provider.registry");
const branch_profile_provider_1 = require("./data/providers/branch-profile.provider");
const company_profile_provider_1 = require("./data/providers/company-profile.provider");
const sale_bill_header_provider_1 = require("./data/providers/sale-bill-header.provider");
const sale_bill_items_provider_1 = require("./data/providers/sale-bill-items.provider");
const sale_bill_tax_summary_provider_1 = require("./data/providers/sale-bill-tax-summary.provider");
const sticker_label_provider_1 = require("./data/providers/sticker-label.provider");
const sale_return_providers_1 = require("./data/providers/sale-return.providers");
const till_providers_1 = require("./data/providers/till.providers");
const till_module_1 = require("../../till/till.module");
const party_outstanding_providers_1 = require("./data/providers/party-outstanding.providers");
const party_outstanding_module_1 = require("../../reports/party-outstanding/party-outstanding.module");
const item_ledger_providers_1 = require("./data/providers/item-ledger.providers");
const item_ledger_module_1 = require("../../stocks/reports/item-ledger/item-ledger.module");
const stock_summary_providers_1 = require("./data/providers/stock-summary.providers");
const stock_summary_module_1 = require("../../stocks/reports/stock-summary/stock-summary.module");
const price_list_providers_1 = require("./data/providers/price-list.providers");
const price_list_module_1 = require("../../reports/price-list/price-list.module");
const delivery_providers_1 = require("./data/providers/delivery.providers");
const godown_position_providers_1 = require("./data/providers/godown-position.providers");
const delivery_challan_providers_1 = require("./data/providers/delivery-challan.providers");
const stock_conversion_providers_1 = require("./data/providers/stock-conversion.providers");
const stock_conversion_module_1 = require("../../stocks/stock-conversion/stock-conversion.module");
const delivery_core_module_1 = require("../../sales/delivery/core/delivery-core.module");
const delivery_module_1 = require("../../sales/delivery/delivery.module");
const posting_module_1 = require("../../sales/posting/posting.module");
const godown_position_module_1 = require("../../stocks/reports/godown-position/godown-position.module");
const font_registry_1 = require("./engine/fonts/font.registry");
const layout_engine_1 = require("./engine/layout/layout.engine");
const text_measure_1 = require("./engine/layout/text-measure");
const pack_label_checks_1 = require("./pack-label-checks");
const escp_renderer_1 = require("./engine/renderers/grid/escp.renderer");
const escpos_renderer_1 = require("./engine/renderers/grid/escpos.renderer");
const barcode_factory_1 = require("./engine/renderers/barcode.factory");
const image_cache_1 = require("./engine/renderers/image.cache");
const pdfkit_renderer_1 = require("./engine/renderers/pdfkit.renderer");
const print_log_service_1 = require("./print-log.service");
const print_render_controller_1 = require("./print-render.controller");
const print_render_exception_filter_1 = require("./print-render-exception.filter");
const print_render_service_1 = require("./print-render.service");
const print_share_controller_1 = require("./print-share.controller");
const print_share_service_1 = require("./print-share.service");
let PrintRenderModule = class PrintRenderModule {
};
exports.PrintRenderModule = PrintRenderModule;
exports.PrintRenderModule = PrintRenderModule = __decorate([
    (0, common_1.Module)({
        imports: [
            pg_module_1.PgModule,
            print_template_assignment_module_1.PrintTemplateAssignmentModule,
            till_module_1.TillModule,
            party_outstanding_module_1.ReportsPartyOutstandingModule,
            item_ledger_module_1.ItemLedgerModule,
            stock_summary_module_1.StockSummaryModule,
            price_list_module_1.PriceListModule,
            delivery_core_module_1.DeliveryCoreModule,
            delivery_module_1.DeliveryModule,
            posting_module_1.SalesPostingModule,
            godown_position_module_1.GodownPositionModule,
            stock_conversion_module_1.StockConversionModule,
        ],
        controllers: [print_render_controller_1.PrintRenderController, print_share_controller_1.PrintShareController],
        providers: [
            font_registry_1.FontRegistry,
            text_measure_1.TextMeasurer,
            layout_engine_1.LayoutEngine,
            image_cache_1.ImageCache,
            barcode_factory_1.BarcodeFactory,
            pdfkit_renderer_1.PdfKitRenderer,
            escpos_renderer_1.EscPosRenderer,
            escp_renderer_1.EscPRenderer,
            pack_label_checks_1.PackLabelChecks,
            company_profile_provider_1.CompanyProfileProvider,
            branch_profile_provider_1.BranchProfileProvider,
            sale_bill_header_provider_1.SaleBillHeaderProvider,
            sale_bill_items_provider_1.SaleBillItemsProvider,
            sale_bill_tax_summary_provider_1.SaleBillTaxSummaryProvider,
            sticker_label_provider_1.StickerLabelProvider,
            ...sale_return_providers_1.SALE_RETURN_PRINT_PROVIDERS,
            ...till_providers_1.TILL_PRINT_PROVIDERS,
            party_outstanding_providers_1.PartyOutstandingPrintSource,
            ...party_outstanding_providers_1.PARTY_OUTSTANDING_PRINT_PROVIDERS,
            item_ledger_providers_1.ItemLedgerPrintSource,
            ...item_ledger_providers_1.ITEM_LEDGER_PRINT_PROVIDERS,
            stock_summary_providers_1.StockSummaryPrintSource,
            ...stock_summary_providers_1.STOCK_SUMMARY_PRINT_PROVIDERS,
            price_list_providers_1.PriceListPrintSource,
            ...price_list_providers_1.PRICE_LIST_PRINT_PROVIDERS,
            delivery_providers_1.DeliveryPrintSource,
            ...delivery_providers_1.DELIVERY_PRINT_PROVIDERS,
            godown_position_providers_1.GodownPositionPrintSource,
            ...godown_position_providers_1.GODOWN_POSITION_PRINT_PROVIDERS,
            delivery_challan_providers_1.DcPrintSource,
            ...delivery_challan_providers_1.DC_PRINT_PROVIDERS,
            stock_conversion_providers_1.ScvPrintSource,
            ...stock_conversion_providers_1.SCV_PRINT_PROVIDERS,
            {
                provide: print_data_provider_registry_1.PRINT_DATA_PROVIDERS,
                useFactory: (...providers) => providers,
                inject: [
                    company_profile_provider_1.CompanyProfileProvider,
                    branch_profile_provider_1.BranchProfileProvider,
                    sale_bill_header_provider_1.SaleBillHeaderProvider,
                    sale_bill_items_provider_1.SaleBillItemsProvider,
                    sale_bill_tax_summary_provider_1.SaleBillTaxSummaryProvider,
                    sticker_label_provider_1.StickerLabelProvider,
                    ...sale_return_providers_1.SALE_RETURN_PRINT_PROVIDERS,
                    ...till_providers_1.TILL_PRINT_PROVIDERS,
                    ...party_outstanding_providers_1.PARTY_OUTSTANDING_PRINT_PROVIDERS,
                    ...item_ledger_providers_1.ITEM_LEDGER_PRINT_PROVIDERS,
                    ...stock_summary_providers_1.STOCK_SUMMARY_PRINT_PROVIDERS,
                    ...price_list_providers_1.PRICE_LIST_PRINT_PROVIDERS,
                    ...delivery_providers_1.DELIVERY_PRINT_PROVIDERS,
                    ...godown_position_providers_1.GODOWN_POSITION_PRINT_PROVIDERS,
                    ...delivery_challan_providers_1.DC_PRINT_PROVIDERS,
                    ...stock_conversion_providers_1.SCV_PRINT_PROVIDERS,
                ],
            },
            print_data_provider_registry_1.PrintDataProviderRegistry,
            dataset_runner_service_1.DatasetRunnerService,
            print_log_service_1.PrintLogService,
            print_render_service_1.PrintRenderService,
            print_render_exception_filter_1.PrintRenderExceptionFilter,
            print_share_service_1.PrintShareService,
        ],
        exports: [print_render_service_1.PrintRenderService],
    })
], PrintRenderModule);
//# sourceMappingURL=print-render.module.js.map