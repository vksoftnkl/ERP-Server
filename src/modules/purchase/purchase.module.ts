import { Module } from '@nestjs/common';
import { CommonPostingModule } from 'src/common/posting/posting.module';
import { StockPostingModule } from 'src/modules/stocks/posting/stock-posting.module';
import { AccountLedgerMastersModule } from 'src/modules/accountsModule/accountLedgerMasters/account-ledger-masters.module';
import { SellingPriceBulkModule } from 'src/modules/stocks/selling-price-bulk/selling-price-bulk.module';
import { PurchaseAgentController, PurchaseAgentService } from './agent/purchase-agent';
import { PurchaseSupplierItemController, PurchaseSupplierItemService } from './supplier-item/purchase-supplier-item';
import { PurchaseGrnController, PurchaseGrnService } from './grn/purchase-grn';
import { PurchaseInvoiceController } from './invoice/purchase-invoice.controller';
import { PurchaseLookupController, PurchaseLookupService } from './lookup/purchase-lookup';
import { PurchaseSisterController, PurchaseSisterService } from './sister/purchase-sister';
import { PurchaseAttachmentController, PurchaseAttachmentService } from './attachment/purchase-attachment';
import { PurchaseInvoiceService } from './invoice/purchase-invoice.service';
import { PurchaseOrderController, PurchaseOrderService } from './order/purchase-order';
import { PurchaseReorderController, PurchaseReorderService } from './reorder/purchase-reorder';
import { AuditLogModule } from 'src/modules/audit-log/audit-log.module';
import { PurchaseReturnController, PurchaseReturnService } from './return/purchase-return';
import { PurchaseShortageController, PurchaseShortageService } from './shortage/purchase-shortage';
import { TransportBandService } from 'src/modules/sales/posting/transport-band.service';
import { PurchaseSupplierDuesController, PurchaseSupplierDuesService } from './dues/purchase-supplier-dues';
import { PurchaseTermsController, PurchaseTermsService } from './terms/purchase-terms';
import { PurchaseGrnPendingController, PurchaseGrnPendingService } from './grn-pending/purchase-grn-pending';
import { TxnDateModule } from 'src/modules/txn-date/txn-date.module';
import { PurchaseBillReadController } from './bill-read/bill-read.controller';
import { PurchaseBillReadService } from './bill-read/bill-read.service';
import { PurchaseBillSheetService } from './bill-read/bill-read.sheet.service';
import { BillReadLearnRepository } from './bill-read/bill-read.repository';
import { PurchaseBillLayoutController, PurchaseBillLayoutService } from './bill-read/bill-layouts';

/**
 * Purchase — plan-purchase-backend.md. B2 calc (common/purchase-calc.ts), B6
 * Purchase Invoice (direct bill), B4 Purchase Order, B5 GRN, B8 Return / claim, B7 Shortages.
 * Masters: supplier–item map (MST-02, menu 295), agents (MST-05, menu 28), PO terms (pur_terms, rights on menu 23). B9 lookups (supplier / item context).
 * Pending GRNs (menu 310): GET /purchase/grn-pending/books — the GRNI books vs the open list (the lists are grids 232–234).
 * Read bill (OCR, menu 24): POST /purchase/bill-read/parse — words of a supplier bill → header, lines, matches, checks; writes nothing (bill-read/).
 * Read bill from Excel: POST /purchase/bill-read/parse-sheet (.xlsx, .csv) and GET /purchase/bill-read/template.
 * Supplier Bill Layouts (menu 318): /purchase/bill-layouts get / save / active; the list is grid 249 (bill-read/bill-layouts.ts).
 * Txn date rule P2-1: the GRN routes judge their dates with TxnDateService (TxnDateModule).
 */
@Module({
  imports: [AuditLogModule, CommonPostingModule, StockPostingModule, AccountLedgerMastersModule, SellingPriceBulkModule, TxnDateModule],
  controllers: [PurchaseReorderController, PurchaseInvoiceController, PurchaseOrderController, PurchaseGrnController, PurchaseReturnController, PurchaseShortageController,
                PurchaseAgentController, PurchaseSupplierItemController, PurchaseLookupController, PurchaseSisterController, PurchaseAttachmentController, PurchaseSupplierDuesController,
                PurchaseTermsController, PurchaseGrnPendingController, PurchaseBillReadController, PurchaseBillLayoutController],
  providers: [PurchaseReorderService, PurchaseInvoiceService, PurchaseOrderService, PurchaseGrnService, PurchaseReturnService, PurchaseShortageService,
              PurchaseAgentService, PurchaseSupplierItemService, PurchaseLookupService, PurchaseSisterService, PurchaseAttachmentService,
              TransportBandService, PurchaseSupplierDuesService, PurchaseTermsService, PurchaseGrnPendingService, PurchaseBillReadService, PurchaseBillSheetService, BillReadLearnRepository, PurchaseBillLayoutService],
})
export class PurchaseModule {}
