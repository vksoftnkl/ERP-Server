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
exports.PurchaseBillReadController = exports.PUR_READ_BILL_OFF = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const rights_1 = require("../../../common/posting/rights");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const purchase_invoice_controller_1 = require("../invoice/purchase-invoice.controller");
const purchase_errors_1 = require("../common/purchase.errors");
const bill_read_company_1 = require("./bill-read.company");
const bill_read_dto_1 = require("./bill-read.dto");
const bill_read_repository_1 = require("./bill-read.repository");
const bill_read_service_1 = require("./bill-read.service");
exports.PUR_READ_BILL_OFF = 'PUR_READ_BILL_OFF';
let PurchaseBillReadController = class PurchaseBillReadController {
    service;
    prisma;
    ctx;
    learned;
    constructor(service, prisma, ctx, learned) {
        this.service = service;
        this.prisma = prisma;
        this.ctx = ctx;
        this.learned = learned;
    }
    async parse(dto) {
        (0, bill_read_company_1.assertWorkCompany)(this.ctx, dto.companyId);
        const userId = this.ctx.getUserId();
        await (0, rights_1.assertMenuRight)(this.prisma, { userId, menuId: purchase_invoice_controller_1.PURCHASE_INVOICE_MENU_ID, right: 'create', codePrefix: 'PUR', action: "read a supplier's bill into Purchase Entry" });
        await (0, rights_1.assertMenuFeatureRight)(this.prisma, { userId, menuId: purchase_invoice_controller_1.PURCHASE_INVOICE_MENU_ID, right: 'readBill', codePrefix: 'PUR', action: 'use Read bill' });
        if ((await this.learned.readBillEnabled(dto.companyId)) !== true)
            (0, purchase_errors_1.purRefuse)('Read bill is switched off for this company (Settings: Purchase, Entry, Read bill).', exports.PUR_READ_BILL_OFF, 'companyId');
        const data = await this.service.parse(dto);
        const look = data.checks.filter((c) => c.level === 'LOOK').length, errors = data.checks.filter((c) => c.level === 'ERROR').length;
        return { success: true, message: `Bill read: ${data.lines.length} line${data.lines.length === 1 ? '' : 's'}${errors ? `, ${errors} to correct` : ''}${look ? `, ${look} to look at` : ''}`, data };
    }
};
exports.PurchaseBillReadController = PurchaseBillReadController;
__decorate([
    (0, common_1.Post)('parse'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, common_1.HttpCode)(200),
    (0, swagger_1.ApiOperation)({ summary: 'Read bill: the words of a supplier bill (PDF text or OCR, with their boxes) → supplier, header, item lines with our items, and checks. Writes nothing. Needs Create and Read bill on menu 24 and the setting purchase.read_bill ON.',
        description: 'data: { supplier { id, name, how GIVEN | GSTIN | NONE, gstinRead }, duplicate { piId, accYear, refno } | null, waitingGrns, '
            + 'header { billNo, billDate (yyyy-mm-dd), total, taxable, tax, roundOff, irn : Cell }, '
            + 'lines [ { lineNo, page, cells { name, code, barcode, hsn, qty, free, unit, mrp, rate, disc, gst, batch, expiry, amount : Cell }, match { itemId, itemName, uomId, taxId, how BARCODE | CODE | LEARNED | SIMILAR | NONE, candidates [ { itemId, itemName, score } ] } } ], '
            + 'checks [ { code, level ERROR | LOOK, lineNo | null, cells [key], message, suggest? { cell, value } } ], layoutUsed { id, kind, version } | "GENERAL" | "GIVEN", detectedLayout Layout | null, einvoice | null }. '
            + 'Cell = { value, raw, page, box { x, y, w, h } | null, conf, state OK | LOOK | ERROR }; money and quantities are plain numbers; expiry is yyyy-mm-dd, or yyyy-mm when the bill prints month and year only. '
            + 'A suggestion is never applied: a figure read without its decimal point ("434 97") keeps value null and the check offers 434.97 when qty x rate = amount proves it. A SIMILAR match is always LOOK; NONE keeps the printed name and no item. '
            + 'einvoice is the e-invoice QR as decoded (signatureVerified is always false: the signature is not checked). '
            + 'Refusals: 400 VALIDATION_* (VALIDATION_BILL_READ_PAGES / _LAYOUT name what is out of bounds), 403 AUTH_COMPANY_NOT_ALLOWED / PUR_RIGHT_CREATE / PUR_RIGHT_READ_BILL, 422 PUR_READ_BILL_OFF, 404 PUR_NOT_FOUND (branchId is not of companyId), 404 PUR_SUPPLIER_NOT_FOUND, 422 PUR_SUPPLIER_OTHER_COMPANY, 422 PUR_UNKNOWN_SUPPLIER_NOT_HERE.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [bill_read_dto_1.ParseBillDto]),
    __metadata("design:returntype", Promise)
], PurchaseBillReadController.prototype, "parse", null);
exports.PurchaseBillReadController = PurchaseBillReadController = __decorate([
    (0, swagger_1.ApiTags)('Purchase — Read bill (OCR)'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('purchase/bill-read'),
    __metadata("design:paramtypes", [bill_read_service_1.PurchaseBillReadService, prisma_service_1.PrismaService, request_context_service_1.RequestContextService,
        bill_read_repository_1.BillReadLearnRepository])
], PurchaseBillReadController);
//# sourceMappingURL=bill-read.controller.js.map