"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
var __metadata = (this && this.__metadata) || function (k, v) {
    if (typeof Reflect === "object" && typeof Reflect.metadata === "function") return Reflect.metadata(k, v);
};
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.PurchaseInvoiceController = exports.PURCHASE_INVOICE_MENU_ID = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const rights_1 = require("../../../common/posting/rights");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const purchase_invoice_service_1 = require("./purchase-invoice.service");
const save_purchase_invoice_dto_1 = require("./dto/save-purchase-invoice.dto");
exports.PURCHASE_INVOICE_MENU_ID = 24;
let PurchaseInvoiceController = class PurchaseInvoiceController {
    service;
    prisma;
    requestContext;
    constructor(service, prisma, requestContext) {
        this.service = service;
        this.prisma = prisma;
        this.requestContext = requestContext;
    }
    async save(dto) {
        await this.right(dto.header.piId ? 'edit' : 'create', 'save a purchase invoice');
        if (dto.header.post)
            await this.right('post', 'post a purchase invoice');
        if (dto.header.post && dto.header.overrideWarnings)
            await this.right('override', 'post a purchase invoice past its warnings');
        const data = await this.service.save(dto);
        const base = dto.header.post ? `Purchase ${data.header.piRefno} posted` : `Purchase ${data.header.piRefno} saved as draft`;
        return { success: true, message: data.warnings.length ? `${base} — ${data.warnings.map((w) => w.message).join(' ')}` : base, data };
    }
    async validate(dto) {
        await this.right('view', 'calculate a purchase invoice');
        return { success: true, message: 'Purchase invoice calculated', data: await this.service.preview(dto) };
    }
    async post(dto) {
        await this.right('post', 'post a purchase invoice');
        if (dto.overrideWarnings)
            await this.right('override', 'post a purchase invoice past its warnings');
        const data = await this.service.post(dto.piId, dto.accYear, { override: !!dto.overrideWarnings, reason: dto.overrideReason ?? null, billRead: dto.billRead });
        return { success: true, message: `Purchase ${data.header.piRefno} posted`, data };
    }
    async get(q) {
        await this.right('view', 'open a purchase invoice');
        return { success: true, message: 'Purchase invoice fetched', data: await this.service.get(q.piId, q.accYear) };
    }
    async hold(dto) {
        if (dto.hold)
            await this.right('edit', 'put a bill on payment hold');
        else
            await this.right('override', 'release a payment hold');
        const data = await this.service.setHold(dto);
        return { success: true, message: `Purchase ${data.header.piRefno} ${dto.hold ? 'put on payment hold' : 'released for payment'}`, data };
    }
    async settings(q) {
        await this.right('view', 'read the purchase settings');
        return { success: true, message: 'Purchase settings', data: await this.service.settings(q.companyId, q.branchId) };
    }
    async itemPriceRows(q) {
        await this.right('view', 'read the item card prices of a purchase line');
        return { success: true, message: 'Item card prices', data: await this.service.itemPriceRows(q) };
    }
    async grnLines(q) {
        await this.right('view', 'list GRN lines to bill');
        return { success: true, message: 'GRN lines to bill', data: await this.service.grnLines(q) };
    }
    async grnLinesPost(q) {
        await this.right('view', 'list GRN lines to bill');
        return { success: true, message: 'GRN lines to bill', data: await this.service.grnLines(q) };
    }
    async cancel(dto) {
        await this.right('cancel', 'cancel a purchase invoice');
        const data = await this.service.cancel(dto);
        return { success: true, message: `Purchase ${data.header.piRefno} cancelled`, data };
    }
    async right(right, action) {
        await (0, rights_1.assertMenuRight)(this.prisma, { userId: this.requestContext.getUserId(), menuId: exports.PURCHASE_INVOICE_MENU_ID, right, codePrefix: 'PUR', action });
    }
};
exports.PurchaseInvoiceController = PurchaseInvoiceController;
__decorate([
    (0, common_1.Post)('save'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Save a purchase invoice draft; header.post = true saves and posts in one transaction (stock in, books, bill-wise, shortage).',
        description: 'Txn date rule (P2-2): 422 with every date refusal in errors[] { field, code, message, params, rule? } on EVERY save, the draft included (owner PE-A12), before anything else — field header.docDate: TXN_YEAR_NOT_SET_UP, VCH_YEAR_CLOSED, TXN_DATE_OUTSIDE_YEAR (rule BOOKS_BEGIN), TXN_DATE_FUTURE, TXN_DATE_BOOKS_LOCKED, TXN_DATE_NO_RIGHT, TXN_DATE_BEYOND_USER_DAYS, TXN_CLOCK_BEHIND_LAST_ENTRY, TXN_DATE_BEFORE_SOURCE (params date, sourceLabel GRN, sourceRef, sourceDate: dated before the latest GRN its lines bill; a bill from a PO only is not judged); TXN_PARTY_DATE_AFTER_DOC on header.supplierInvDate / header.goodsReceivedOn / header.ewbDate / header.transport.lrDate / lines.{i}.allocs.{k}.mfgDate (direct lines; header.transport omitted on a re-save = the stored LR date). A party date may be the IST calendar day between midnight and the cut-off on a bill dated the business day. A re-saved draft is locked and judged under its stored company / branch. Batch B (22-12): header.receivedById (an employee, else 422 PUR_RECEIVED_BY_NOT_FOUND; omitted on a re-save = kept, null = cleared); a post of a bill of 0.00 = 422 PUR_BILL_NO_VALUE on lines (a draft lists it in refusals[]); every save writes ONE revision, the whole bill before and after, in its own transaction (audit screen header.auditScreenId, record = piId).' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_purchase_invoice_dto_1.SavePurchaseInvoiceDto]),
    __metadata("design:returntype", Promise)
], PurchaseInvoiceController.prototype, "save", null);
__decorate([
    (0, common_1.Post)('validate'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'The server calculation of a bill (lines, charges, ITC, short, landed cost, net payable) — nothing is written. Also the WARN / REFUSE strip (warnings[], refusals[]: code, level, lineNo, field, message, needsRight), the per-line check{} and the derived header (bill from, place of supply, reverse charge, agent, due dates).',
        description: 'Txn date rule (P2-2): the date refusals of a save are listed in refusals[] (level REFUSE, field, params, rule?), never thrown — the codes and fields of /save; first, after PUR_DOC_OTHER_BRANCH (owner 16-12 A: header.piId naming a bill stored in another company / branch; field request, lineNo null, params doc, branch — the save refuses it 409). Batch B: header.approxProfit { saleValue, cost, amount, pct (null at cost 0), linesWithoutSellA }; per line cessPct / cessPerUnit (what the calculation used) and srcQty / srcRate (the GRN / PO line\'s qty and rate in the line\'s unit, null on a direct line).' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_purchase_invoice_dto_1.SavePurchaseInvoiceDto]),
    __metadata("design:returntype", Promise)
], PurchaseInvoiceController.prototype, "validate", null);
__decorate([
    (0, common_1.Post)('post'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Post a saved draft. overrideWarnings (Override right on menu 24) posts past the WARN items that need it — PUR_RATE_ABOVE_PO: no payment hold — and logs it (WARN_OVERRIDE).',
        description: 'Txn date rule (P2-2): the STORED draft is locked (FOR UPDATE) and judged as a new document — its doc date (header.docDate codes of /save), its GRNs (TXN_DATE_BEFORE_SOURCE) and its stored supplier invoice / goods received / e-way bill / LR / mfg dates (TXN_PARTY_DATE_AFTER_DOC) — one 422 before anything.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_purchase_invoice_dto_1.PostPurchaseInvoiceDto]),
    __metadata("design:returntype", Promise)
], PurchaseInvoiceController.prototype, "post", null);
__decorate([
    (0, common_1.Get)('get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'A purchase invoice: header (receivedById / receivedByName, auditScreenId = where its revisions are, approxProfit), printed lines with their allocation rows, charges.' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_purchase_invoice_dto_1.GetPurchaseInvoiceQueryDto]),
    __metadata("design:returntype", Promise)
], PurchaseInvoiceController.prototype, "get", null);
__decorate([
    (0, common_1.Post)('hold'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Put a posted bill on payment hold (Edit right), or release it (Override right — "Release payment hold"). Payment refuses a held bill unless the payer has that right.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_purchase_invoice_dto_1.PurchaseInvoiceHoldDto]),
    __metadata("design:returntype", Promise)
], PurchaseInvoiceController.prototype, "hold", null);
__decorate([
    (0, common_1.Get)('settings'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'The purchase.* settings in force for a branch (App Settings, module PURCHASE): invoice amount / duplicate checks, price update, …' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_purchase_invoice_dto_1.PurchaseSettingsQueryDto]),
    __metadata("design:returntype", Promise)
], PurchaseInvoiceController.prototype, "settings", null);
__decorate([
    (0, common_1.Get)('item-price-rows'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: "PI item card prices (plan 2026-12-21 §5.1): the item card rows a bill line starts from — the bought unit's row (this branch / all branches / → this branch, as the post would write) and one row for each unit that follows it — with Rule, R.Off, cost, prices, MRP / MIN as they stand, the item's sales tax, the price levels and the step's settings.",
        description: 'Query: companyId, branchId, itemId, uomId (iuc_id), mrp? / salePrice? (the line\'s stock key), piId? + accYear? (a draft), docDate? (the bill\'s date for the later-bill test). Refusals: 404 PUR_ITEM_NOT_FOUND (field itemId), 400 PUR_UNIT_NOT_FOUND (field uomId), 403 PUR_RIGHT_VIEW. Reads only.' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_purchase_invoice_dto_1.PurchaseItemPriceRowsQueryDto]),
    __metadata("design:returntype", Promise)
], PurchaseInvoiceController.prototype, "itemPriceRows", null);
__decorate([
    (0, common_1.Get)('grn-lines'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: "A supplier's posted GRN lines at the branch not yet billed (R4) — what a bill from GRN picks. `blocked` says why a line cannot be billed yet. godownId / godownName and supervisorId / supervisorName are the GRN's." }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_purchase_invoice_dto_1.GrnLinesQueryDto]),
    __metadata("design:returntype", Promise)
], PurchaseInvoiceController.prototype, "grnLines", null);
__decorate([
    (0, common_1.Post)('grn-lines'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'The same answer as GET grn-lines, the query in a JSON body — for a long grnItemIds list (Pending GRNs Make bill → openFromGrnLines).',
        description: 'Body: { companyId, branchId, supplierId, piId?, grnItemIds?: [gri_id, …] } (grnItemIds may also be a comma string). Rows as GET grn-lines.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_purchase_invoice_dto_1.GrnLinesQueryDto]),
    __metadata("design:returntype", Promise)
], PurchaseInvoiceController.prototype, "grnLinesPost", null);
__decorate([
    (0, common_1.Post)('cancel'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Cancel a posted bill nothing has paid or adjusted: stock out, voucher reversed, bill-wise and shortage rows withdrawn.',
        description: 'Txn date rule (P2-2): reversed on its own date — 422 field header.docDate TXN_DATE_BOOKS_LOCKED rule CHANGE when that day is in locked books, VCH_YEAR_CLOSED when its year is not OPEN. No Change date right needed.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [save_purchase_invoice_dto_1.CancelPurchaseInvoiceDto]),
    __metadata("design:returntype", Promise)
], PurchaseInvoiceController.prototype, "cancel", null);
exports.PurchaseInvoiceController = PurchaseInvoiceController = __decorate([
    (0, swagger_1.ApiTags)('Purchase — Invoice'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('purchase/invoices'),
    __metadata("design:paramtypes", [purchase_invoice_service_1.PurchaseInvoiceService,
        prisma_service_1.PrismaService,
        request_context_service_1.RequestContextService])
], PurchaseInvoiceController);
//# sourceMappingURL=purchase-invoice.controller.js.map