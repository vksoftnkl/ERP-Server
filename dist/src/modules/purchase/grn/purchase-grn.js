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
exports.PurchaseGrnController = exports.PurchaseGrnService = exports.GrnCancelDto = exports.GrnDeleteDto = exports.GrnPostDto = exports.GrnRefDto = exports.SaveGrnDto = exports.GrnHeaderDto = exports.GrnLineDto = exports.GRN_AMEND_STOCK_MOVED = exports.GRN_AMEND_BILLED = exports.GRN_MENU_ID = void 0;
const common_1 = require("@nestjs/common");
const purchase_order_1 = require("../order/purchase-order");
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const client_1 = require("@prisma/client");
const api_version_1 = require("../../../common/constants/api-version");
const rights_1 = require("../../../common/posting/rights");
const voucher_posting_service_1 = require("../../../common/posting/voucher-posting.service");
const request_context_service_1 = require("../../../common/request-context/request-context.service");
const prisma_service_1 = require("../../../database/prisma/prisma.service");
const stock_posting_service_1 = require("../../stocks/posting/stock-posting.service");
const stock_voucher_posting_helper_1 = require("../../stocks/stock-voucher/stock-voucher-posting.helper");
const selling_price_bulk_service_1 = require("../../stocks/selling-price-bulk/selling-price-bulk.service");
const purchase_settings_1 = require("../common/purchase-settings");
const purchase_calc_1 = require("../common/purchase-calc");
const purchase_order_free_1 = require("../order/purchase-order-free");
const purchase_errors_1 = require("../common/purchase.errors");
const purchase_doc_helpers_1 = require("../common/purchase-doc.helpers");
const save_purchase_invoice_dto_1 = require("../invoice/dto/save-purchase-invoice.dto");
const purchase_invoice_checks_1 = require("../invoice/purchase-invoice-checks");
const transport_band_service_1 = require("../../sales/posting/transport-band.service");
const purchase_grn_checks_1 = require("./purchase-grn-checks");
const purchase_grn_challan_1 = require("./purchase-grn-challan");
const purchase_grn_unknown_supplier_1 = require("./purchase-grn-unknown-supplier");
const purchase_unknown_supplier_1 = require("../common/purchase-unknown-supplier");
const purchase_savepoint_1 = require("../common/purchase-savepoint");
const purchase_invoice_count_1 = require("../invoice/purchase-invoice-count");
const purchase_live_birds_1 = require("../common/purchase-live-birds");
const purchase_grn_value_1 = require("./purchase-grn-value");
const txn_date_service_1 = require("../../txn-date/txn-date.service");
const txn_date_errors_1 = require("../../txn-date/txn-date.errors");
const purchase_grn_dates_1 = require("./purchase-grn-dates");
exports.GRN_MENU_ID = 196;
const DOC = 'GRN';
exports.GRN_AMEND_BILLED = 'PUR_GRN_AMEND_BILLED';
exports.GRN_AMEND_STOCK_MOVED = 'PUR_GRN_AMEND_STOCK_MOVED';
const priceKey = (l) => `${l.griLineNo}|${l.griItemId}|${l.griUomId}`;
const sameDec = (a, b) => (a == null || b == null ? a == null && b == null : (0, purchase_doc_helpers_1.D)(a).equals((0, purchase_doc_helpers_1.D)(b)));
const lineNoOf = (dto, field) => {
    const m = /^lines\.(\d+)/.exec(field);
    return m ? dto.lines[Number(m[1])]?.lineNo ?? null : null;
};
class GrnLineDto {
    lineNo;
    itemId;
    uomId;
    poItemId;
    poItemAccYear;
    challanQty;
    receivedQty;
    damagedQty;
    challanCount;
    receivedCount;
    damagedCount;
    damageReasonId;
    freeQty;
    excessQty;
    excessAction;
    rate;
    mrp;
    sellA;
    sellB;
    sellC;
    sellD;
    weight;
    remarks;
    allocs;
}
exports.GrnLineDto = GrnLineDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnLineDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnLineDto.prototype, "uomId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The PO line it receives (pur_order_item.poi_id).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnLineDto.prototype, "poItemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], GrnLineDto.prototype, "poItemAccYear", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'What the challan / bill says came.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "challanQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "receivedQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "damagedQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'Meat shop step 3: birds sent, from the slip. Read only for an item ticked Count with weight (needed to Post, with challanQty = the slip kg); such a line is valued on challanQty × rate, its short is road loss.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Object)
], GrnLineDto.prototype, "challanCount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'Birds that arrived alive. Defaults to challanCount − damagedCount.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Object)
], GrnLineDto.prototype, "receivedCount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: 'Birds that arrived dead (their kg = damagedQty); Post writes them off.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Object)
], GrnLineDto.prototype, "damagedCount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnLineDto.prototype, "damageReasonId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "freeQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "excessQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['HOLD_FOR_BILL', 'RETURN', 'KEEP_FREE'] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['HOLD_FOR_BILL', 'RETURN', 'KEEP_FREE']),
    __metadata("design:type", String)
], GrnLineDto.prototype, "excessAction", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Provisional net rate per unit, without tax (default: the PO line\'s).' }),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "rate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "sellA", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'price_set_at = GRN: price level B written at post.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "sellB", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'price_set_at = GRN: price level C written at post.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "sellC", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'price_set_at = GRN: price level D written at post.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "sellD", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    __metadata("design:type", Number)
], GrnLineDto.prototype, "weight", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], GrnLineDto.prototype, "remarks", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [save_purchase_invoice_dto_1.PurchaseAllocDto] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => save_purchase_invoice_dto_1.PurchaseAllocDto),
    __metadata("design:type", Array)
], GrnLineDto.prototype, "allocs", void 0);
class GrnHeaderDto {
    grnId;
    companyId;
    branchId;
    accYear;
    deviceId;
    supplierId;
    godownId;
    docDate;
    receivedAt;
    challanNo;
    challanDate;
    supplierInvNo;
    receivedBy;
    payCoolie;
    supervisorId;
    areaId;
    vehicleNo;
    driverName;
    ewbNo;
    ewbDate;
    transport;
    overrideWarnings;
    overrideReason;
    packagesSent;
    packagesReceived;
    remarks;
    post;
    amendReason;
    challanDupConfirmed;
    unknownSupplierConfirmed;
}
exports.GrnHeaderDto = GrnHeaderDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "grnId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "deviceId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The supplier (purchase.suppliers.sup_id). A draft may leave it out (GRN rework #13, D2); post and amend refuse without it (PUR_SUPPLIER_REQUIRED, field header.supplierId).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "godownId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'When the goods came in (date-time, ISO 8601 with offset, e.g. 2026-10-24T16:35:00+05:30). Default: now on the first save, then kept.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "receivedAt", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "challanNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "challanDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(60),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "supplierInvNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Employees who received / unloaded (the coolie payees).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsUUID)('all', { each: true }),
    __metadata("design:type", Array)
], GrnHeaderDto.prototype, "receivedBy", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Pay the unloading coolie to receivedBy (default true when no charges are sent): the company\'s off-bill UNLOADING charge, split per loadman, owed to each one\'s staff ledger.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], GrnHeaderDto.prototype, "payCoolie", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "supervisorId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'GRN-12 (user 2026-12-02): the area (sales.area_master.arm_id; live and active). Omit / null = none. Every save writes it (an omitted one clears it, as the other header fields).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", Object)
], GrnHeaderDto.prototype, "areaId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "vehicleNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "driverName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(15),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "ewbNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsDateString)(),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "ewbDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: save_purchase_invoice_dto_1.PurchaseTransportDto, nullable: true, description: 'The shared transport band (txn_transport_detail, INWARD: FROM the supplier, TO this godown) — LR no / date, transporter. Omit = keep the saved band; null = remove it.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => save_purchase_invoice_dto_1.PurchaseTransportDto),
    __metadata("design:type", Object)
], GrnHeaderDto.prototype, "transport", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'With post: go past the strip entries that need a right (needsRight = OVERRIDE: PUR_SHELF_LIFE when purchase.shelf_life_mode = REFUSE). Needs the Override right on menu 196; every WARN gone past is logged (WARN_OVERRIDE).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], GrnHeaderDto.prototype, "overrideWarnings", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Why — kept in the trail.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "overrideReason", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], GrnHeaderDto.prototype, "packagesSent", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Number)
], GrnHeaderDto.prototype, "packagesReceived", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(500),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "remarks", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Draft: save and post. With grnId of a POSTED GRN: AMEND it (unwind + re-post in one transaction, same number, revision + 1).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], GrnHeaderDto.prototype, "post", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Amend: why — kept on the trail (AMENDED, "Revision n: …").' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], GrnHeaderDto.prototype, "amendReason", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'D6: the operator saw 409 PUR_GRN_CHALLAN_DUPLICATE (confirmable: the challan / supplier invoice no is already on another live GRN of the supplier, errors[].holders) and said Yes — save / post anyway.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], GrnHeaderDto.prototype, "challanDupConfirmed", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'purchase.grn_supplier_required OFF + a placeholder set: the operator saw 409 PUR_GRN_UNKNOWN_SUPPLIER_ASK (a post with no supplier; confirmable, errors[].params.name) and said Yes — post the GRN under SUPPLIER NOT KNOWN.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], GrnHeaderDto.prototype, "unknownSupplierConfirmed", void 0);
class SaveGrnDto {
    header;
    lines;
    charges;
}
exports.SaveGrnDto = SaveGrnDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: GrnHeaderDto }),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => GrnHeaderDto),
    __metadata("design:type", GrnHeaderDto)
], SaveGrnDto.prototype, "header", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [GrnLineDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMinSize)(1),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => GrnLineDto),
    __metadata("design:type", Array)
], SaveGrnDto.prototype, "lines", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [save_purchase_invoice_dto_1.PurchaseChargeDto] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => save_purchase_invoice_dto_1.PurchaseChargeDto),
    __metadata("design:type", Array)
], SaveGrnDto.prototype, "charges", void 0);
class GrnRefDto {
    grnId;
    accYear;
}
exports.GrnRefDto = GrnRefDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsUUID)(),
    __metadata("design:type", String)
], GrnRefDto.prototype, "grnId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(9),
    __metadata("design:type", String)
], GrnRefDto.prototype, "accYear", void 0);
class GrnPostDto extends GrnRefDto {
    overrideWarnings;
    overrideReason;
    challanDupConfirmed;
    unknownSupplierConfirmed;
}
exports.GrnPostDto = GrnPostDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Go past PUR_SHELF_LIFE (REFUSE mode) — Override right on menu 196; logged.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], GrnPostDto.prototype, "overrideWarnings", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], GrnPostDto.prototype, "overrideReason", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'D6: post although the challan / supplier invoice no is already on another live GRN of the supplier (the 409 PUR_GRN_CHALLAN_DUPLICATE answered Yes).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], GrnPostDto.prototype, "challanDupConfirmed", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'purchase.grn_supplier_required OFF + a placeholder set: post a draft that has no supplier under SUPPLIER NOT KNOWN (the 409 PUR_GRN_UNKNOWN_SUPPLIER_ASK answered Yes).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], GrnPostDto.prototype, "unknownSupplierConfirmed", void 0);
class GrnDeleteDto extends GrnRefDto {
    reason;
}
exports.GrnDeleteDto = GrnDeleteDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Why — kept on the trail (DELETED).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], GrnDeleteDto.prototype, "reason", void 0);
class GrnCancelDto extends GrnRefDto {
    reason;
}
exports.GrnCancelDto = GrnCancelDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(250),
    __metadata("design:type", String)
], GrnCancelDto.prototype, "reason", void 0);
let PurchaseGrnService = class PurchaseGrnService {
    prisma;
    ctx;
    vouchers;
    stockPosting;
    prices;
    transportBand;
    txnDate;
    constructor(prisma, ctx, vouchers, stockPosting, prices, transportBand, txnDate) {
        this.prisma = prisma;
        this.ctx = ctx;
        this.vouchers = vouchers;
        this.stockPosting = stockPosting;
        this.prices = prices;
        this.transportBand = transportBand;
        this.txnDate = txnDate;
    }
    async saveDateRefusals(db, dto, stored, userId) {
        const h = dto.header;
        const q = db;
        const amend = stored?.status === 'POSTED';
        const lrDate = h.transport !== undefined ? (h.transport?.lrDate ?? null) : stored && h.grnId ? await (0, purchase_grn_dates_1.storedGrnLrDate)(q, h.grnId, stored.accYear) : null;
        return (0, purchase_grn_dates_1.grnDateRefusals)(this.txnDate, q, {
            companyId: stored?.companyId ?? h.companyId, branchId: stored?.branchId ?? h.branchId, accYear: stored?.accYear ?? h.accYear, userId,
            docDate: h.docDate.slice(0, 10), mode: amend ? 'AMEND' : 'NEW', storedDate: amend ? stored.docDate : null,
            challanDate: h.challanDate ?? null, ewbDate: h.ewbDate ?? null, lrDate, mfg: (0, purchase_grn_dates_1.mfgDatesOf)(dto.lines),
        });
    }
    actor() {
        const u = this.ctx.getUserId();
        if (!u)
            (0, purchase_errors_1.purRefuse)('No signed-in user on the request.', 'PUR_NO_USER', 'userId', 401);
        return u;
    }
    rules() { return (0, purchase_doc_helpers_1.stockRules)('IN', DOC, 'GRN', 'PURCHASE', purchase_doc_helpers_1.TxnStatusDocType.GRN); }
    async prepare(tx, dto) {
        const h = dto.header;
        const db = tx;
        const sup = h.supplierId ? await (0, purchase_doc_helpers_1.supplierRow)(db, h.supplierId) : null;
        const units = await (0, purchase_doc_helpers_1.loadUnits)(db, dto.lines.map((l) => l.uomId));
        const problems = [];
        const warnings = [];
        dto.lines.forEach((l, i) => {
            const u = units.get(l.uomId);
            if (!u || u.iuc_item_id !== l.itemId)
                problems.push({ field: `lines.${i}.uomId`, code: purchase_errors_1.PUR.UNIT_NOT_FOUND, message: `Line ${l.lineNo}: unit not found for the item` });
            if ((0, purchase_doc_helpers_1.D)(l.receivedQty).plus((0, purchase_doc_helpers_1.D)(l.damagedQty)).plus((0, purchase_doc_helpers_1.D)(l.freeQty)).isZero())
                problems.push({ field: `lines.${i}.receivedQty`, code: purchase_errors_1.PUR.QTY_INVALID, message: `Line ${l.lineNo}: nothing received` });
            if (u?.item_count_with_weight) {
                for (const x of (0, purchase_invoice_count_1.judgeCountLine)(this.countLineOf(l, u), 'WARN').issues.filter((c) => c.code === purchase_invoice_count_1.LIVE_COUNT.INVALID)) {
                    problems.push({ field: `lines.${i}.${x.field}`, code: x.code, message: (0, purchase_invoice_count_1.countIssueMessage)(l.lineNo, u.item_name ?? '', x), params: { ...x.params, item: u.item_name ?? '' } });
                }
            }
        });
        if (problems.length)
            return { problems, warnings, sup, units, excessOf: [], settings: null, priceAtGrn: false, calc: null, issues: [], checks: new Map(), underPlaceholder: false };
        if (h.supervisorId) {
            const [e] = await db.$queryRaw `SELECT count(*) AS n FROM public.employee_master WHERE emp_id = ${h.supervisorId}::uuid`;
            if (!Number(e?.n))
                problems.push({ field: 'header.supervisorId', code: 'PUR_SUPERVISOR_NOT_FOUND', message: 'That supervisor is not an employee' });
        }
        if (h.areaId) {
            const [a] = await db.$queryRaw `SELECT count(*) AS n FROM sales.area_master WHERE arm_id = ${h.areaId}::uuid AND NOT arm_is_deleted AND arm_is_active`;
            if (!Number(a?.n))
                problems.push({ field: 'header.areaId', code: purchase_errors_1.PUR.AREA_NOT_FOUND, message: 'That area is not in the Area master (or it is deleted / inactive)' });
        }
        const otherCompany = (0, purchase_doc_helpers_1.supplierCompanyProblem)(sup, h.companyId);
        if (otherCompany)
            problems.push(otherCompany);
        const supplierRules = await (0, purchase_grn_unknown_supplier_1.grnSupplierRules)(db, { companyId: h.companyId, branchId: h.branchId, docDate: h.docDate, supplierId: h.supplierId ?? null,
            lines: dto.lines.map((l, i) => ({ index: i, lineNo: l.lineNo, itemId: l.itemId, poItemId: l.poItemId ?? null })) });
        problems.push(...supplierRules.problems);
        const underPlaceholder = supplierRules.underPlaceholder;
        const reasonIds = [...new Set(dto.lines.map((l) => l.damageReasonId).filter((x) => !!x))];
        if (reasonIds.length) {
            const found = await db.$queryRaw `SELECT srm_id FROM stock.stock_reason_master WHERE srm_id = ANY(${reasonIds}::uuid[]) AND NOT srm_is_deleted`;
            const ok = new Set(found.map((r) => r.srm_id));
            dto.lines.forEach((l, i) => { if (l.damageReasonId && !ok.has(l.damageReasonId))
                problems.push({ field: `lines.${i}.damageReasonId`, code: 'PUR_REASON_NOT_FOUND', message: `Line ${l.lineNo}: that damage reason is not in Stock Reasons` }); });
        }
        const settings = await (0, purchase_settings_1.loadPurchaseSettings)(db, h.companyId, h.branchId);
        if (underPlaceholder && settings.grnSupplierRequired)
            problems.push((0, purchase_grn_unknown_supplier_1.realSupplierRequired)());
        const priceAtGrn = false;
        const excessOf = [];
        const storedExtra = new Map(), typedFree = new Map();
        if (h.grnId && dto.lines.some((l) => l.poItemId && l.excessAction === 'KEEP_FREE')) {
            const rows = await db.$queryRaw `
        SELECT gri_src_item_id AS id, SUM(gri_excess_qty) AS q, SUM(GREATEST(gri_free_qty - gri_excess_qty, 0)) AS typed FROM purchase.pur_grn_item
         WHERE gri_grn_id = ${h.grnId}::uuid AND gri_acc_year = ${h.accYear}::bpchar AND gri_src_doc_type = 'PURCHASE_ORDER' AND gri_excess_action = 'KEEP_FREE' AND NOT gri_is_deleted
         GROUP BY 1`;
            for (const r of rows) {
                storedExtra.set(r.id, (0, purchase_doc_helpers_1.D)(r.q));
                typedFree.set(r.id, (0, purchase_doc_helpers_1.D)(r.typed));
            }
        }
        for (let i = 0; i < dto.lines.length; i++) {
            const l = dto.lines[i];
            let excess = purchase_doc_helpers_1.ZERO;
            if (l.poItemId) {
                const pendingBase = await this.poPendingBase(db, l.poItemId, h.grnId ?? null);
                const f = units.get(l.uomId).iuc_to_base_factor;
                const inBase = (0, purchase_doc_helpers_1.D)(l.receivedQty).plus((0, purchase_doc_helpers_1.D)(l.damagedQty)).times(f);
                if (pendingBase != null && inBase.greaterThan(pendingBase))
                    excess = inBase.minus(client_1.Prisma.Decimal.max(pendingBase, 0)).dividedBy(f).toDecimalPlaces(4);
            }
            const action = l.excessAction ?? (excess.greaterThan(0) ? 'HOLD_FOR_BILL' : null);
            if (action === 'RETURN') {
                if (excess.greaterThan(0))
                    problems.push({ field: `lines.${i}.receivedQty`, code: 'PUR_EXCESS_IN_RECEIVED',
                        message: `Line ${l.lineNo}: ${excess.toString()} over the PO is still in Received — what goes back at the gate is not received (key it as Excess).` });
                excessOf.push((0, purchase_doc_helpers_1.D)(l.excessQty));
            }
            else if (action === 'KEEP_FREE' && (excess.greaterThan(0) || (l.poItemId && storedExtra.get(l.poItemId)?.greaterThan(0)))) {
                const freeSent = (0, purchase_doc_helpers_1.D)(l.freeQty), stored = (l.poItemId && storedExtra.get(l.poItemId)) || purchase_doc_helpers_1.ZERO;
                if (l.poItemId)
                    storedExtra.set(l.poItemId, client_1.Prisma.Decimal.max(stored.minus(freeSent), purchase_doc_helpers_1.ZERO));
                const take = client_1.Prisma.Decimal.min(excess, (0, purchase_doc_helpers_1.D)(l.receivedQty));
                l.receivedQty = Number((0, purchase_doc_helpers_1.D)(l.receivedQty).minus(take));
                l.freeQty = Number((0, purchase_doc_helpers_1.D)(l.freeQty).plus(take));
                let left = take;
                for (const a of l.allocs ?? []) {
                    if ((a.bucket ?? 'SALEABLE') !== 'SALEABLE' || !left.greaterThan(0))
                        continue;
                    const m = client_1.Prisma.Decimal.min(left, (0, purchase_doc_helpers_1.D)(a.qty));
                    a.qty = Number((0, purchase_doc_helpers_1.D)(a.qty).minus(m));
                    a.freeQty = Number((0, purchase_doc_helpers_1.D)(a.freeQty).plus(m));
                    left = left.minus(m);
                }
                const kept = (0, purchase_order_free_1.keptFreeExcess)(take, freeSent, stored, l.poItemId ? typedFree.get(l.poItemId) : null);
                if (kept.greaterThan(0))
                    warnings.push({ field: `lines.${i}.receivedQty`, code: 'PUR_EXCESS_KEPT_FREE', message: `Line ${l.lineNo}: ${kept.toString()} over the PO taken as free goods (no value).` });
                excessOf.push(kept);
            }
            else {
                if (excess.greaterThan(0))
                    warnings.push({ field: `lines.${i}.receivedQty`, code: 'PUR_EXCESS_HELD',
                        message: `Line ${l.lineNo}: ${excess.toString()} over the PO — received at the provisional rate; the bill must cover it.` });
                excessOf.push(excess);
            }
            l.excessAction = excessOf[i].greaterThan(0) ? (action ?? undefined) : undefined;
        }
        if (!dto.charges?.length && h.receivedBy?.length && h.payCoolie !== false)
            dto.charges = await this.coolieFor(db, h.receivedBy);
        for (const c of dto.charges ?? [])
            if (c.payees?.length)
                c.payees = await (0, purchase_doc_helpers_1.payeeLedgers)(db, c.payees, 'header.receivedBy');
        const chg = await this.loadCharges(db, dto.charges ?? []);
        const calc = (0, purchase_calc_1.calcPurchase)({
            interState: false, roundOffStep: 0, charges: chg,
            lines: dto.lines.map((l, i) => ({ key: String(l.lineNo), billedQty: this.valuedQty(l, units.get(l.uomId), excessOf[i]), countItem: units.get(l.uomId).item_count_with_weight, damagedQty: l.damagedQty ?? 0,
                receivedQty: l.receivedQty, freeQty: l.freeQty ?? 0, rate: l.rate, gstPct: 0, toBaseFactor: units.get(l.uomId).iuc_to_base_factor, weight: l.weight ?? 0 })),
        });
        const facts = dto.lines.map((l, i) => {
            const rows = l.allocs?.length
                ? l.allocs.map((a) => ({ bucket: a.bucket ?? 'SALEABLE', qty: (0, purchase_doc_helpers_1.D)(a.qty).plus((0, purchase_doc_helpers_1.D)(a.freeQty)), mfgDate: (0, purchase_doc_helpers_1.dateOf)(a.mfgDate), expiryDate: (0, purchase_doc_helpers_1.dateOf)(a.expiryDate), serialNo: a.serialNo ?? null }))
                : [{ bucket: 'SALEABLE', qty: (0, purchase_doc_helpers_1.D)(l.receivedQty).plus((0, purchase_doc_helpers_1.D)(l.freeQty)), mfgDate: null, expiryDate: null, serialNo: null },
                    { bucket: 'DAMAGED', qty: (0, purchase_doc_helpers_1.D)(l.damagedQty), mfgDate: null, expiryDate: null, serialNo: null }].filter((r) => r.qty.greaterThan(0));
            return { index: i, lineNo: l.lineNo, itemId: l.itemId, itemName: units.get(l.uomId)?.item_name ?? null,
                challan: this.challanOf(l, units.get(l.uomId)), received: (0, purchase_doc_helpers_1.D)(l.receivedQty), damaged: (0, purchase_doc_helpers_1.D)(l.damagedQty), free: (0, purchase_doc_helpers_1.D)(l.freeQty),
                count: this.countShown(l, units.get(l.uomId), excessOf[i]),
                damageReasonId: l.damageReasonId ?? null, excess: excessOf[i], excessAction: l.excessAction ?? null, rows,
                rate: (0, purchase_doc_helpers_1.D)(l.rate), mrp: (0, purchase_grn_checks_1.lowestMrp)(l.mrp, (l.allocs ?? []).map((a) => a.mrp)) };
        });
        const { issues, checks } = await this.judge(db, h.companyId, h.branchId, h.docDate, settings, facts);
        issues.push(...(0, purchase_grn_value_1.grnValueIssues)(dto.lines.map((l, i) => ({ index: i, lineNo: l.lineNo, received: l.receivedQty, damaged: l.damagedQty, rate: l.rate, charged: this.valuedQty(l, units.get(l.uomId), excessOf[i]) })), calc.lines.reduce((s, x) => s.plus(x.netGross), purchase_doc_helpers_1.ZERO), calc.offbillCharges));
        const kgCheck = await (0, purchase_live_birds_1.kgPerBirdCheck)(db, h.companyId, h.branchId, dto.lines.some((l) => units.get(l.uomId).item_count_with_weight));
        issues.unshift(...dto.lines.flatMap((l, i) => {
            const u = units.get(l.uomId);
            return u.item_count_with_weight ? this.countIssues(this.countLineOf(l, u, excessOf[i]), this.challanOf(l, u), (0, purchase_doc_helpers_1.D)(l.receivedQty).plus((0, purchase_doc_helpers_1.D)(l.damagedQty)).plus(this.keptFree(l, excessOf[i])), kgCheck, i, l.lineNo, u.item_name ?? '') : [];
        }));
        return { problems, warnings, sup, units, excessOf, settings, priceAtGrn, calc, issues, checks, underPlaceholder };
    }
    challanOf(l, u) {
        return (0, purchase_doc_helpers_1.D)(l.challanQty ?? (u.item_count_with_weight ? 0 : (0, purchase_doc_helpers_1.D)(l.receivedQty).plus((0, purchase_doc_helpers_1.D)(l.damagedQty))));
    }
    keptFree(l, excess) {
        return l.excessAction === 'KEEP_FREE' ? excess ?? purchase_doc_helpers_1.ZERO : purchase_doc_helpers_1.ZERO;
    }
    valuedQty(l, u, excess) {
        return u.item_count_with_weight ? client_1.Prisma.Decimal.max(this.challanOf(l, u).minus(this.keptFree(l, excess)), 0) : (0, purchase_doc_helpers_1.D)(l.receivedQty).plus((0, purchase_doc_helpers_1.D)(l.damagedQty));
    }
    countLineOf(l, u, excess = purchase_doc_helpers_1.ZERO) {
        const short = client_1.Prisma.Decimal.max(this.challanOf(l, u).minus(this.keptFree(l, excess)).minus((0, purchase_doc_helpers_1.D)(l.receivedQty)).minus((0, purchase_doc_helpers_1.D)(l.damagedQty)), 0);
        return { billed: this.challanOf(l, u), damaged: (0, purchase_doc_helpers_1.D)(l.damagedQty), short, toBaseFactor: u.iuc_to_base_factor,
            billedCount: l.challanCount, receivedCount: l.receivedCount, damagedCount: l.damagedCount, minKg: u.item_count_min_kg, maxKg: u.item_count_max_kg, lossPct: u.item_shortage_pct };
    }
    countShown(l, u, excess) {
        return u.item_count_with_weight ? (0, purchase_invoice_count_1.countView)(this.countLineOf(l, u, excess)) : null;
    }
    countIssues(c, sent, arrived, kgCheck, index, lineNo, item) {
        const out = (0, purchase_live_birds_1.countNotes)((0, purchase_invoice_count_1.judgeCountLine)(c, kgCheck), index, lineNo, item, 'challanCount');
        if (sent.greaterThan(0) && !arrived.greaterThan(sent))
            return out;
        const params = { sent: sent.toString(), arrived: arrived.toString(), item };
        return [...out.filter((x) => x.code !== purchase_invoice_count_1.LIVE_COUNT.KG_PER_COUNT), { code: purchase_invoice_count_1.LIVE_COUNT.SENT_KG, level: 'REFUSE', lineNo, field: `lines.${index}.challanQty`, needsRight: null, params,
                message: `Line ${lineNo}, ${item}: ${sent.isZero() ? 'enter the kg sent (the slip) in Challan.' : `${params.arrived} came, but only ${params.sent} was sent. Check Challan, Received and Dmg.`}` }];
    }
    async storedCountItems(db, lines, draft) {
        const ids = [...new Set(lines.filter((l) => draft || l.griChallanCount !== null).map((l) => l.griItemId))];
        const saved = lines.filter((l) => l.griChallanCount !== null).map((l) => l.griItemId);
        return new Map(ids.length ? (await db.$queryRaw `
      SELECT item_id, item_name_en AS name, item_count_min_kg AS min_kg, item_count_max_kg AS max_kg, item_shortage_pct AS loss
        FROM inventory.item_master WHERE item_id = ANY(${ids}::uuid[]) AND (item_count_with_weight OR item_id = ANY(${saved}::uuid[]))`).map((r) => [r.item_id, r]) : []);
    }
    storedKeptFree(l) { return l.griExcessAction === 'KEEP_FREE' ? l.griExcessQty : purchase_doc_helpers_1.ZERO; }
    storedCountLine(l, it) {
        return { billed: l.griChallanQty, damaged: l.griDamagedQty,
            short: client_1.Prisma.Decimal.max(l.griChallanQty.minus(this.storedKeptFree(l)).minus(l.griReceivedQty).minus(l.griDamagedQty), 0), toBaseFactor: l.griToBaseFactor,
            billedCount: l.griChallanCount, receivedCount: l.griReceivedCount, damagedCount: l.griDamagedCount, minKg: it.min_kg, maxKg: it.max_kg, lossPct: it.loss };
    }
    storedCountShown(l, items, draft) {
        const it = items.get(l.griItemId);
        return it && (draft || l.griChallanCount !== null) ? (0, purchase_invoice_count_1.countView)(this.storedCountLine(l, it)) : null;
    }
    savedCounts(l, u) {
        if (!u.item_count_with_weight || !l.challanCount)
            return {};
        const dead = l.damagedCount ?? 0;
        return { griChallanCount: l.challanCount, griReceivedCount: l.receivedCount ?? l.challanCount - dead, griDamagedCount: dead };
    }
    async judge(db, companyId, branchId, docDate, settings, facts) {
        const tx = db;
        const [shelf, serial] = await Promise.all([
            (0, purchase_grn_checks_1.grnShelfLife)(tx, settings.minShelfLifePct, docDate, facts),
            (0, purchase_invoice_checks_1.serialFacts)(tx, companyId, branchId, docDate, facts.map((f) => ({ itemId: f.itemId, serials: [] }))),
        ]);
        return (0, purchase_grn_checks_1.judgeGrnLines)(facts, shelf, settings.shelfLifeMode, serial.tracked);
    }
    async validate(dto) {
        const stored = dto.header.grnId ? await (0, purchase_grn_dates_1.storedGrnDates)(this.prisma, dto.header.grnId, dto.header.accYear) : null;
        const otherBranch = await (0, purchase_doc_helpers_1.otherBranchRefusals)(this.prisma, stored, dto.header);
        const dates = await this.saveDateRefusals(this.prisma, dto, stored, this.ctx.getUserId() ?? '');
        const p = await this.prepare(this.prisma, dto);
        const issues = [
            ...otherBranch,
            ...dates.map((x) => ({ code: x.code, level: 'REFUSE', lineNo: lineNoOf(dto, x.field), field: x.field, message: x.message, needsRight: null,
                params: x.params, ...(x.rule ? { rule: x.rule } : {}) })),
            ...p.problems.map((x) => ({ ...x, level: 'REFUSE', lineNo: lineNoOf(dto, x.field), needsRight: null })),
            ...p.warnings.map((x) => ({ ...x, level: 'WARN', lineNo: lineNoOf(dto, x.field), needsRight: null })),
            ...p.issues,
            ...(dto.header.supplierId ? [] : [{ ...(0, purchase_grn_unknown_supplier_1.blankSupplierIssue)(await (0, purchase_grn_unknown_supplier_1.blankSupplierOutcome)(this.prisma, dto.header.companyId, dto.header.branchId)),
                    lineNo: null, needsRight: null }]),
        ];
        const poRefs = await this.poRefsOf(this.prisma, dto.lines.map((l) => l.poItemId).filter((x) => !!x), 'poi');
        const godown = await this.prisma.$queryRaw `SELECT gdl_name FROM inventory.godown_locations WHERE gdl_id = ${dto.header.godownId}::uuid`;
        const c = p.calc;
        const lines = dto.lines.map((l, i) => ({
            lineNo: l.lineNo, receivedQty: String(l.receivedQty), freeQty: String(l.freeQty ?? 0), excessQty: (p.excessOf[i] ?? purchase_doc_helpers_1.ZERO).toString(), excessAction: l.excessAction ?? null,
            count: p.units.get(l.uomId) ? this.countShown(l, p.units.get(l.uomId), p.excessOf[i] ?? purchase_doc_helpers_1.ZERO) : null,
            value: c ? c.lines[i].netGross.toFixed(2) : null, offbillShare: c ? c.lines[i].offbillShare.toFixed(2) : null, check: p.checks.get(l.lineNo) ?? null,
        }));
        const charges = c ? c.charges.map((ch, i) => ({ chgId: dto.charges[i].chgId, amount: ch.amount.abs().toFixed(2), payees: ch.payees.map((x) => ({ partyId: x.partyId, amount: x.amount.abs().toFixed(2) })) })) : [];
        return (0, purchase_doc_helpers_1.jsonSafe)({
            header: { supplierName: p.sup?.sup_name ?? null, godownName: godown[0]?.gdl_name ?? null, poRefs, transport: dto.header.transport ? this.bandInput(dto.header.transport, dto.header, p.sup?.sup_name ?? null) : null },
            lines, charges,
            totals: c ? this.totalsOf(dto.lines.map((l, i) => ({ factor: p.units.get(l.uomId)?.iuc_to_base_factor ?? (0, purchase_doc_helpers_1.D)(1), challan: this.challanOf(l, p.units.get(l.uomId)),
                received: (0, purchase_doc_helpers_1.D)(l.receivedQty), damaged: (0, purchase_doc_helpers_1.D)(l.damagedQty), free: (0, purchase_doc_helpers_1.D)(l.freeQty), value: c.lines[i].netGross, count: this.countShown(l, p.units.get(l.uomId), p.excessOf[i]) })), c.offbillCharges) : null,
            warnings: issues.filter((x) => x.level === 'WARN'), refusals: issues.filter((x) => x.level === 'REFUSE'),
        });
    }
    totalsOf(rows, offbill) {
        let road = purchase_doc_helpers_1.ZERO, anyBirds = false;
        const birds = { received: 0, dead: 0 };
        let rec = purchase_doc_helpers_1.ZERO, dmg = purchase_doc_helpers_1.ZERO, free = purchase_doc_helpers_1.ZERO, short = purchase_doc_helpers_1.ZERO, val = purchase_doc_helpers_1.ZERO, shortLines = 0;
        for (const r of rows) {
            rec = rec.plus(r.received.times(r.factor));
            dmg = dmg.plus(r.damaged.times(r.factor));
            free = free.plus(r.free.times(r.factor));
            val = val.plus(r.value);
            const s = r.challan.minus(r.received).minus(r.damaged);
            if (r.count) {
                anyBirds = true;
                birds.received += r.count.received ?? 0;
                birds.dead += r.count.damaged ?? 0;
                road = road.plus((0, purchase_doc_helpers_1.D)(r.count.roadLossKg));
                continue;
            }
            if (s.greaterThan(0)) {
                short = short.plus(s.times(r.factor));
                shortLines++;
            }
        }
        return { lines: rows.length, receivedBase: rec.toString(), damagedBase: dmg.toString(), freeBase: free.toString(), shortBase: short.toString(), shortLines, roadLossBase: road.toString(), birds: anyBirds ? birds : null,
            offbillCharges: offbill.abs().toFixed(2), provisionalValue: val.toFixed(2), total: val.plus(offbill.abs()).toFixed(2) };
    }
    async poRefsOf(db, ids, kind) {
        if (!ids.length)
            return [];
        return kind === 'poi'
            ? db.$queryRaw `
          SELECT DISTINCT po.po_id AS "poId", po.po_acc_year AS "accYear", po.po_refno AS "refno" FROM purchase.pur_order_item poi
            JOIN purchase.pur_order po ON po.po_id = poi.poi_po_id AND po.po_acc_year = poi.poi_acc_year WHERE poi.poi_id = ANY(${[...new Set(ids)]}::uuid[]) ORDER BY 3`
            : db.$queryRaw `
          SELECT po_id AS "poId", po_acc_year AS "accYear", po_refno AS "refno" FROM purchase.pur_order WHERE po_id = ANY(${[...new Set(ids)]}::uuid[]) ORDER BY 3`;
    }
    bandInput(t, h, supplierName) {
        return {
            direction: 'INWARD', from: { name: supplierName }, to: { godownId: h.godownId, branchId: h.branchId },
            mode: t.mode ?? null, transporterId: t.transporterId ?? null, transporterName: t.transporterName?.trim() || null,
            transporterGstin: t.transporterGstin?.trim() || null, lrNo: t.lrNo?.trim() || null, lrDate: t.lrDate?.slice(0, 10) ?? null,
            distanceKm: t.distanceKm ?? null, remarks: t.remarks?.trim() || null,
        };
    }
    async writeTransport(tx, h, supplierName, grnId, refno, actor) {
        if (h.transport === undefined)
            return;
        const ref = { docType: 'GRN', docId: grnId, accYear: h.accYear, companyId: h.companyId, branchId: h.branchId, docRefno: refno };
        const t = h.transport;
        const carriage = t && (t.mode || t.transporterId || t.transporterName?.trim() || t.transporterGstin?.trim() || t.lrNo?.trim() || t.lrDate || t.distanceKm != null || t.remarks?.trim());
        if (!t || !carriage) {
            await this.transportBand.remove(tx, ref, actor);
            return;
        }
        const input = this.bandInput(t, h, supplierName);
        if (input.transporterId) {
            const [m] = await tx.$queryRaw `SELECT trn_name, trn_gstin FROM public.transporter_master WHERE trn_id = ${input.transporterId}::uuid AND NOT trn_is_deleted`;
            if (!m)
                (0, purchase_errors_1.purNotFound)(`Transporter ${input.transporterId} not found`, 'PUR_TRANSPORTER_NOT_FOUND', 'header.transport.transporterId');
            input.transporterName = input.transporterName ?? m.trn_name;
            input.transporterGstin = input.transporterGstin ?? m.trn_gstin ?? null;
        }
        await this.transportBand.write(tx, ref, input, actor, { gdrId: null });
    }
    async save(dto) {
        const actor = this.actor();
        const h = dto.header;
        if (h.post && !h.supplierId) {
            const pre = (0, purchase_grn_value_1.grnSentValueIssues)(dto);
            if (pre.length)
                (0, purchase_errors_1.purRefuseMany)(pre[0].message, pre.map((x) => ({ field: x.field, code: x.code, message: x.message, ...(x.params ? { params: x.params } : {}) })));
            const stored = h.grnId ? await (0, purchase_grn_dates_1.storedGrnDates)(this.prisma, h.grnId, h.accYear) : null;
            if (stored)
                await (0, purchase_doc_helpers_1.refuseOtherBranchResave)(this.prisma, stored, h);
            const before = await this.saveDateRefusals(this.prisma, dto, stored, actor);
            if (before.length)
                (0, txn_date_errors_1.throwTxnDate)(before);
            h.supplierId = await (0, purchase_grn_unknown_supplier_1.resolveBlankSupplier)(this.prisma, { companyId: h.companyId, branchId: h.branchId, confirmed: h.unknownSupplierConfirmed === true });
        }
        const warnings = [];
        const id = await this.prisma.$transaction(async (tx) => {
            let grnId = h.grnId ?? null;
            let cur = null;
            if (grnId) {
                await tx.$executeRaw `SELECT 1 FROM purchase.pur_grn WHERE grn_id = ${grnId}::uuid AND grn_acc_year = ${h.accYear}::bpchar FOR UPDATE`;
                cur = await tx.purGrn.findFirst({ where: { grnId, grnAccYear: h.accYear, grnIsDeleted: false } });
                if (!cur)
                    (0, purchase_errors_1.purNotFound)(`GRN ${grnId} not found`);
            }
            const amending = cur?.grnStatus === 'POSTED' && !!h.post;
            if (cur && cur.grnStatus !== 'DRAFT' && !amending) {
                (0, purchase_errors_1.purConflict)(cur.grnStatus === 'POSTED' ? `${cur.grnRefno} is POSTED — a posted GRN is amended with Post (post = true).` : `${cur.grnRefno} is ${cur.grnStatus} — only a draft can be edited.`, purchase_errors_1.PUR.NOT_DRAFT, 'grnId');
            }
            if (cur)
                await (0, purchase_doc_helpers_1.refuseOtherBranchResave)(tx, { companyId: cur.grnCompanyId, branchId: cur.grnBranchId, refno: cur.grnRefno }, h);
            const dateRefusals = await this.saveDateRefusals(tx, dto, cur ? { status: cur.grnStatus, accYear: cur.grnAccYear.trim(), companyId: cur.grnCompanyId, branchId: cur.grnBranchId,
                docDate: amending ? (0, purchase_doc_helpers_1.isoDate)(cur.grnDocDate) : null } : null, actor);
            if (dateRefusals.length)
                (0, txn_date_errors_1.throwTxnDate)(dateRefusals);
            if (amending) {
                const block = await this.amendBlockOf(tx, cur);
                if (block)
                    (0, purchase_errors_1.purConflict)(block.message, block.code, 'header.grnId');
            }
            const p = await this.prepare(tx, dto);
            if (p.problems.length)
                (0, purchase_errors_1.purRefuseMany)(p.problems[0].message, p.problems);
            const { units, excessOf, priceAtGrn } = p;
            const calc = p.calc;
            const refusals = p.issues.filter((x) => x.level === 'REFUSE' && !(h.overrideWarnings && x.needsRight === 'OVERRIDE'));
            if (h.post && refusals.length)
                (0, purchase_errors_1.purRefuseMany)(refusals[0].message, refusals.map((x) => ({ field: x.field, code: x.code, message: x.message, ...(x.params ? { params: x.params } : {}) })));
            if (!p.underPlaceholder)
                await (0, purchase_grn_challan_1.assertChallanFree)(tx, { companyId: h.companyId, supplierId: h.supplierId ?? null, challanNo: h.challanNo, supplierInvNo: h.supplierInvNo,
                    excludeGrnId: cur?.grnId ?? null, confirmed: h.challanDupConfirmed,
                    fields: (0, purchase_grn_challan_1.challanFieldsToAsk)(cur ? { supplierId: cur.grnSupplierId, challanNo: cur.grnChallanNo, supplierInvNo: cur.grnSupplierInvNo, status: cur.grnStatus } : null, { supplierId: h.supplierId ?? null, challanNo: h.challanNo, supplierInvNo: h.supplierInvNo, post: !!h.post }) });
            warnings.push(...p.warnings.map((x) => ({ ...x, level: 'WARN', lineNo: lineNoOf(dto, x.field), needsRight: null })), ...p.issues);
            if (!h.supplierId)
                warnings.push({ ...(0, purchase_grn_unknown_supplier_1.blankSupplierIssue)(await (0, purchase_grn_unknown_supplier_1.blankSupplierOutcome)(tx, h.companyId, h.branchId)), lineNo: null, needsRight: null });
            let slno, refno, isNew = false;
            let receivedAt = h.receivedAt ? new Date(h.receivedAt) : new Date();
            let amend = null;
            if (cur) {
                slno = cur.grnSlno;
                refno = cur.grnRefno;
                if (!h.receivedAt && cur.grnReceivedAt)
                    receivedAt = cur.grnReceivedAt;
                if (amending)
                    amend = await this.unwindForAmend(tx, cur, h.amendReason?.trim() || null, actor);
                await tx.purItemAlloc.deleteMany({ where: { piaDocType: DOC, piaDocId: cur.grnId, piaAccYear: h.accYear } });
                await tx.purGrnItem.deleteMany({ where: { griGrnId: cur.grnId, griAccYear: h.accYear } });
                await tx.$executeRaw `DELETE FROM public.txn_charge_detail WHERE cd_doc_type = ${DOC} AND cd_doc_id = ${cur.grnId}::uuid AND cd_acc_year = ${h.accYear}::bpchar`;
            }
            else {
                ({ slno, refno } = await (0, purchase_doc_helpers_1.allocateDocNumber)(tx, 'GRN', h.companyId, h.branchId, h.accYear, h.deviceId));
                isNew = true;
            }
            const rc = await (0, purchase_grn_dates_1.receivedAtClock)(tx, { companyId: cur?.grnCompanyId ?? h.companyId, branchId: cur?.grnBranchId ?? h.branchId });
            receivedAt = (0, purchase_grn_dates_1.receivedAtOnDocDate)(h.docDate, receivedAt, rc.cutoff, rc.now);
            const provisional = calc.lines.reduce((s, l) => s.plus(l.netGross), purchase_doc_helpers_1.ZERO);
            const data = {
                grnCompanyId: h.companyId, grnBranchId: h.branchId, grnAccYear: h.accYear, grnDeviceId: cur?.grnDeviceId ?? h.deviceId, grnSlno: slno, grnRefno: refno,
                grnDocDate: (0, purchase_doc_helpers_1.dateOf)(h.docDate), grnSupplierId: h.supplierId ?? null, grnGodownId: h.godownId, grnChallanNo: h.challanNo ?? null,
                grnChallanDate: (0, purchase_doc_helpers_1.dateOf)(h.challanDate), grnSupplierInvNo: h.supplierInvNo ?? null,
                grnReceivedAt: receivedAt, grnReceivedBy: h.receivedBy ?? [], grnSupervisorId: h.supervisorId ?? null, grnAreaId: h.areaId ?? null,
                grnVehicleNo: h.vehicleNo ?? null, grnDriverName: h.driverName ?? null, grnEwbNo: h.ewbNo ?? null, grnEwbDate: (0, purchase_doc_helpers_1.dateOf)(h.ewbDate),
                grnPackagesSent: h.packagesSent ?? null, grnPackagesReceived: h.packagesReceived ?? null,
                grnProvisionalValue: provisional, grnOffbillCharges: calc.offbillCharges, grnRemarks: h.remarks ?? null, grnStatus: amending ? 'POSTED' : 'DRAFT',
            };
            if (isNew)
                grnId = (await tx.purGrn.create({ data: { ...data, grnCreatedBy: actor }, select: { grnId: true } })).grnId;
            else
                await tx.purGrn.update({ where: { grnId_grnAccYear: { grnId: grnId, grnAccYear: h.accYear } }, data: { ...data, grnModifiedBy: actor, grnModifiedOn: new Date(), grnRevisionNo: { increment: 1 } } });
            for (let i = 0; i < dto.lines.length; i++) {
                const l = dto.lines[i], o = calc.lines[i], u = units.get(l.uomId);
                const row = await tx.purGrnItem.create({ data: {
                        griGrnId: grnId, griCompanyId: h.companyId, griBranchId: h.branchId, griAccYear: h.accYear, griLineNo: l.lineNo,
                        griItemId: l.itemId, griUomId: l.uomId, griBaseUomId: u.base_iuc_id, griToBaseFactor: u.iuc_to_base_factor, griHsnCode: u.item_hsn_code, griWeight: l.weight ?? null,
                        griSrcDocType: l.poItemId ? 'PURCHASE_ORDER' : null, griSrcDocId: l.poItemId ? await this.poIdOf(tx, l.poItemId) : null,
                        griSrcDocYear: l.poItemId ? (l.poItemAccYear ?? h.accYear) : null, griSrcItemId: l.poItemId ?? null,
                        ...this.savedCounts(l, u), griChallanQty: this.challanOf(l, u), griReceivedQty: (0, purchase_doc_helpers_1.D)(l.receivedQty), griDamagedQty: (0, purchase_doc_helpers_1.D)(l.damagedQty),
                        griDamageReasonId: l.damageReasonId ?? null, griFreeQty: (0, purchase_doc_helpers_1.D)(l.freeQty), griExcessQty: excessOf[i], griExcessAction: l.excessAction ?? null,
                        griProvisionalRate: (0, purchase_doc_helpers_1.D)(l.rate), griOffbillShare: o.offbillShare, griValue: o.netGross, griMrp: l.mrp ?? null, griSellA: l.sellA ?? null,
                        griSellB: l.sellB ?? null, griSellC: l.sellC ?? null, griSellD: l.sellD ?? null,
                        griPriceUpdateResult: priceAtGrn ? 'NONE' : 'OFF',
                        griRemarks: l.remarks ?? null, griCreatedBy: actor,
                    }, select: { griId: true } });
                const allocs = l.allocs?.length ? l.allocs : [
                    ...((0, purchase_doc_helpers_1.D)(l.receivedQty).plus((0, purchase_doc_helpers_1.D)(l.freeQty)).greaterThan(0) ? [{ bucket: 'SALEABLE', qty: l.receivedQty, freeQty: l.freeQty ?? 0 }] : []),
                    ...((0, purchase_doc_helpers_1.D)(l.damagedQty).greaterThan(0) ? [{ bucket: 'DAMAGED', qty: l.damagedQty, freeQty: 0 }] : []),
                ];
                const sum = allocs.reduce((s, a) => s.plus((0, purchase_doc_helpers_1.D)(a.qty)).plus((0, purchase_doc_helpers_1.D)(a.freeQty)), purchase_doc_helpers_1.ZERO);
                const want = (0, purchase_doc_helpers_1.D)(l.receivedQty).plus((0, purchase_doc_helpers_1.D)(l.damagedQty)).plus((0, purchase_doc_helpers_1.D)(l.freeQty));
                if (!sum.equals(want))
                    (0, purchase_errors_1.purRefuse)(`Line ${l.lineNo}: the batch split adds up to ${sum}, it must be ${want} (received + damaged + free)`, purchase_errors_1.PUR.ALLOC_SUM_MISMATCH, `lines.${i}.allocs`);
                let k = 0;
                for (const a of allocs) {
                    await tx.purItemAlloc.create({ data: {
                            piaCompanyId: h.companyId, piaBranchId: h.branchId, piaAccYear: h.accYear, piaDocType: DOC, piaDocId: grnId, piaLineId: row.griId, piaRowNo: ++k,
                            piaGodownId: a.godownId ?? h.godownId, piaBucket: a.bucket ?? 'SALEABLE', piaBatchNo: a.batchNo?.trim() || null,
                            piaMfgDate: (0, purchase_doc_helpers_1.dateOf)(a.mfgDate), piaExpiryDate: (0, purchase_doc_helpers_1.dateOf)(a.expiryDate), piaMrp: a.mrp ?? l.mrp ?? null, piaSalePrice: a.salePrice ?? l.sellA ?? null,
                            piaSerialNo: a.serialNo?.trim() || null, piaSizeId: a.sizeId ?? null, piaColourId: a.colourId ?? null, piaModel: a.model ?? null,
                            piaQty: (0, purchase_doc_helpers_1.D)(a.qty), piaFreeQty: (0, purchase_doc_helpers_1.D)(a.freeQty), piaCreatedBy: actor,
                        } });
                }
            }
            await this.writeCharges(tx, dto, calc.charges, grnId, slno, h, actor);
            await this.writeTransport(tx, h, p.sup?.sup_name ?? null, grnId, refno, actor);
            if (isNew)
                await (0, purchase_doc_helpers_1.statusLog)(tx, { companyId: h.companyId, branchId: h.branchId, accYear: h.accYear, docType: purchase_doc_helpers_1.TxnStatusDocType.GRN, docId: grnId, refno, event: purchase_doc_helpers_1.TxnStatusEvent.CREATED, from: null, to: 'DRAFT', actor, deviceId: h.deviceId });
            if (h.post) {
                const notes = await this.postInTx(tx, grnId, h.accYear, actor, { override: !!h.overrideWarnings, reason: h.overrideReason ?? null }, amend);
                warnings.push(...notes.filter((n) => n.code !== 'PUR_SHELF_LIFE' && n.code !== purchase_errors_1.PUR.RATE_ABOVE_MRP).map((n) => ({ ...n, level: 'WARN', lineNo: lineNoOf(dto, n.field), needsRight: null })));
            }
            return grnId;
        }, { timeout: 60000, maxWait: 10000 }).catch(purchase_doc_helpers_1.refuseDocNumberClash);
        return { ...(await this.get(id, h.accYear)), warnings: warnings.filter((w) => w.level === 'WARN'), refusals: h.post ? [] : warnings.filter((w) => w.level === 'REFUSE') };
    }
    async unwindForAmend(tx, g, reason, actor) {
        const why = `GRN ${g.grnRefno} amended (revision ${g.grnRevisionNo + 1})${reason ? `: ${reason}` : ''}`.slice(0, 250);
        const given = await tx.$queryRaw `
      SELECT DISTINCT d.sbd_batch_no AS b FROM stock.stock_batch_detail d
       WHERE NOT d.sbd_is_deleted
         AND d.sbd_src_doc_id IN (SELECT s.svh_id FROM stock.stock_voucher s WHERE s.svh_link_src_module = 'PURCHASE' AND s.svh_link_src_doc_type = ${DOC}
                                     AND s.svh_link_src_doc_id = ${g.grnId}::uuid AND s.svh_acc_year = ${g.grnAccYear}::bpchar)`;
        const prev = await tx.purGrnItem.findMany({ where: { griGrnId: g.grnId, griAccYear: g.grnAccYear, griIsDeleted: false } });
        await (0, purchase_doc_helpers_1.cancelShadowStock)(tx, this.stockPosting, DOC, g.grnId, g.grnAccYear, g.grnCompanyId, g.grnBranchId, this.rules(), actor, why);
        const restateVoucherId = g.grnPostedVoucherId && (await this.vouchers.retireForRestate(tx, g.grnPostedVoucherId, g.grnAccYear, actor)) ? g.grnPostedVoucherId : null;
        await (0, purchase_doc_helpers_1.withdrawBillRows)(tx, DOC, g.grnId, actor);
        await tx.purShortage.updateMany({ where: { pshSrcDocType: DOC, pshSrcDocId: g.grnId, pshIsDeleted: false }, data: { pshIsDeleted: true, pshModifiedBy: actor, pshModifiedOn: new Date() } });
        return {
            restateVoucherId, reason,
            keepBatches: new Set(given.map((r) => r.b.trim().toUpperCase())),
            prevPrices: new Map(prev.map((l) => [priceKey(l), { mrp: l.griMrp, levels: [l.griSellA, l.griSellB, l.griSellC, l.griSellD], result: l.griPriceUpdateResult }])),
        };
    }
    async amendBlockOf(db, g) {
        const q = db;
        const bills = await q.$queryRaw `
      SELECT p.pi_refno AS refno, count(*) FILTER (WHERE p.pi_status = 'DRAFT') AS drafts
        FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
       WHERE pii.pii_src_doc_type = 'GRN' AND pii.pii_src_doc_id = ${g.grnId}::uuid AND NOT pii.pii_is_deleted
         AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED'
       GROUP BY p.pi_refno ORDER BY 1 LIMIT 3`;
        if (bills.length) {
            const list = bills.map((b) => (Number(b.drafts) > 0 ? `${b.refno} (draft)` : b.refno)).join(', ');
            return { code: exports.GRN_AMEND_BILLED, message: `${g.grnRefno} is on ${list} — it can't be amended. Cancel / change that bill first.` };
        }
        const returns = await q.$queryRaw `
      SELECT DISTINCT pr.pr_refno FROM purchase.pur_return pr
       WHERE pr.pr_src_doc_id = ${g.grnId}::uuid AND pr.pr_status <> 'CANCELLED' AND NOT pr.pr_is_deleted ORDER BY 1 LIMIT 3`;
        if (returns.length)
            return { code: purchase_errors_1.PUR.EDIT_LOCKED_PAID, message: `${g.grnRefno} has return ${returns.map((r) => r.pr_refno).join(', ')} against it — it can't be amended. Cancel the return first.` };
        const [paid] = await q.$queryRaw `
      SELECT count(*) AS n FROM accounts.acc_bill_balance WHERE abl_src_doc_type = ${DOC} AND abl_src_doc_id = ${g.grnId}::uuid AND NOT abl_is_deleted
         AND (abl_alloc_amount + abl_disc_amount + abl_writeoff_amount) <> 0`;
        if (Number(paid.n) > 0)
            return { code: purchase_errors_1.PUR.EDIT_LOCKED_PAID, message: `${g.grnRefno}: the loadmen are already paid — it can't be amended. Undo that payment first.` };
        const [touched] = await q.$queryRaw `
      SELECT count(*) AS n FROM purchase.pur_shortage s
       WHERE (s.psh_src_doc_id = ${g.grnId}::uuid OR s.psh_bill_doc_id = ${g.grnId}::uuid) AND NOT s.psh_is_deleted
         AND (EXISTS (SELECT 1 FROM purchase.pur_shortage_receipt_item i JOIN purchase.pur_shortage_receipt r ON r.psr_id = i.psri_psr_id AND r.psr_acc_year = i.psri_acc_year
                       WHERE i.psri_shortage_id = s.psh_id AND NOT i.psri_is_deleted AND NOT r.psr_is_deleted AND r.psr_status <> 'CANCELLED')
           OR COALESCE((SELECT SUM(c.psc_qty_base) FROM purchase.pur_shortage_close c WHERE c.psc_shortage_id = s.psh_id AND NOT c.psc_is_deleted), 0) <> 0)`;
        if (Number(touched.n) > 0)
            return { code: purchase_errors_1.PUR.EDIT_LOCKED_PAID, message: `${g.grnRefno}: a shortage of it is already received or closed — it can't be amended. Cancel that first.` };
        const moved = await this.stockMovedOf(q, g);
        return moved ? { code: exports.GRN_AMEND_STOCK_MOVED, message: moved } : null;
    }
    async stockMovedOf(q, g) {
        const [m] = await q.$queryRaw `
      WITH sh AS (
        SELECT s.svh_id FROM stock.stock_voucher s
         WHERE s.svh_link_src_module = 'PURCHASE' AND s.svh_link_src_doc_type = ${DOC} AND s.svh_link_src_doc_id = ${g.grnId}::uuid AND s.svh_acc_year = ${g.grnAccYear}::bpchar
      ), r AS (
        SELECT a.pia_lot_id AS lot_id, a.pia_godown_id AS godown_id, a.pia_bucket AS bucket, gri.gri_line_no AS line_no, gri.gri_item_id AS item_id,
               gri.gri_base_uom_id AS base_uom_id, (a.pia_qty + a.pia_free_qty) * gri.gri_to_base_factor AS base_in
          FROM purchase.pur_item_alloc a
          JOIN purchase.pur_grn_item gri ON gri.gri_id = a.pia_line_id AND gri.gri_acc_year = a.pia_acc_year AND NOT gri.gri_is_deleted
         WHERE a.pia_doc_type = ${DOC} AND a.pia_doc_id = ${g.grnId}::uuid AND a.pia_acc_year = ${g.grnAccYear}::bpchar AND NOT a.pia_is_deleted
           AND a.pia_lot_id IS NOT NULL AND a.pia_qty + a.pia_free_qty > 0
           AND NOT (a.pia_bucket = 'DAMAGED' AND COALESCE(gri.gri_damaged_count, 0) > 0)   -- dead birds: this GRN's own write-off took them out
      ), own AS (
        SELECT DISTINCT r.lot_id FROM r JOIN stock.stock_lot l ON l.slt_id = r.lot_id
         WHERE l.slt_track_signature <> 'N' AND l.slt_inward_src_doc_id IN (SELECT svh_id FROM sh)
      ), hit AS (
        SELECT 'OUT' AS kind, min(r.line_no) AS line_no, r.item_id, max(l.slt_batch_no) AS batch_no, NULL::numeric AS base_in, NULL::numeric AS on_hand,
               NULL::uuid AS godown_id, NULL::uuid AS base_uom_id
          FROM r JOIN stock.stock_lot l ON l.slt_id = r.lot_id
         WHERE r.lot_id IN (SELECT lot_id FROM own)
           AND EXISTS (SELECT 1 FROM stock.stock_ledger sml
                        WHERE sml.sml_lot_id = r.lot_id AND sml.sml_direction = -1 AND sml.sml_src_doc_id NOT IN (SELECT svh_id FROM sh)
                          AND ${(0, stock_voucher_posting_helper_1.unreversedLedgerRow)()})
         GROUP BY r.lot_id, r.item_id
        UNION ALL
        SELECT 'LEFT', min(r.line_no), r.item_id, NULL, sum(r.base_in), COALESCE(max(b.sbl_on_hand_qty), 0), r.godown_id, max(r.base_uom_id::text)::uuid
          FROM r LEFT JOIN stock.stock_balance b
               ON b.sbl_company_id = ${g.grnCompanyId}::uuid AND b.sbl_branch_id = ${g.grnBranchId}::uuid AND b.sbl_godown_id = r.godown_id
              AND b.sbl_item_id = r.item_id AND b.sbl_lot_id = r.lot_id AND b.sbl_bucket = r.bucket AND NOT b.sbl_is_deleted
         WHERE r.lot_id NOT IN (SELECT lot_id FROM own)
         GROUP BY r.godown_id, r.item_id, r.lot_id, r.bucket
        HAVING COALESCE(max(b.sbl_on_hand_qty), 0) < sum(r.base_in)
      )
      SELECT h.kind, h.line_no, im.item_name_en AS item_name, h.batch_no, h.base_in, h.on_hand, gd.gdl_name AS godown, u.unit_name AS unit
        FROM hit h
        LEFT JOIN inventory.item_master im ON im.item_id = h.item_id
        LEFT JOIN inventory.godown_locations gd ON gd.gdl_id = h.godown_id
        LEFT JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = h.base_uom_id
        LEFT JOIN inventory.item_unit_master u ON u.unit_id = iuc.iuc_unit_id
       ORDER BY h.line_no LIMIT 1`;
        if (!m)
            return null;
        const what = `${g.grnRefno} line ${m.line_no}${m.item_name ? ` (${m.item_name})` : ''}`;
        if (m.kind === 'OUT')
            return `${what}: goods have already gone out of ${m.batch_no ? `batch ${m.batch_no}` : 'its lot'} (sold, moved, adjusted or returned) — it can't be amended.`;
        const n = (v) => (0, purchase_doc_helpers_1.D)(v).toDecimalPlaces(3).toString();
        return `${what}: ${m.godown ?? 'the godown'} holds ${n(m.on_hand)}${m.unit ? ` ${m.unit}` : ''} of the ${n(m.base_in)} it brought in — it can't be amended.`;
    }
    async poPendingBase(tx, poiId, exceptGrnId) {
        const [r] = await tx.$queryRaw `
      SELECT (poi.poi_qty - poi.poi_short_closed_qty) * poi.poi_to_base_factor
             - COALESCE((SELECT SUM((gri.gri_received_qty + gri.gri_damaged_qty) * gri.gri_to_base_factor)
                           FROM purchase.pur_grn_item gri JOIN purchase.pur_grn g ON g.grn_id = gri.gri_grn_id AND g.grn_acc_year = gri.gri_acc_year
                          WHERE gri.gri_src_doc_type = 'PURCHASE_ORDER' AND gri.gri_src_item_id = poi.poi_id AND NOT gri.gri_is_deleted
                            AND NOT g.grn_is_deleted AND g.grn_status <> 'CANCELLED' AND g.grn_id IS DISTINCT FROM ${exceptGrnId}::uuid), 0)
             - COALESCE((SELECT SUM(pii.pii_billed_qty * pii.pii_to_base_factor)
                           FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
                          WHERE pii.pii_src_doc_type = 'PURCHASE_ORDER' AND pii.pii_src_item_id = poi.poi_id AND NOT pii.pii_is_deleted
                            AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED'), 0) AS pending
        FROM purchase.pur_order_item poi WHERE poi.poi_id = ${poiId}::uuid AND NOT poi.poi_is_deleted`;
        return r ? (0, purchase_doc_helpers_1.D)(r.pending) : null;
    }
    async coolieFor(tx, employees) {
        const [c] = await tx.$queryRaw `
      SELECT chg_id FROM public.charge_master
       WHERE chg_role = 'UNLOADING' AND chg_module IN ('P','B') AND NOT chg_on_bill AND chg_is_active AND NOT chg_is_deleted
       ORDER BY chg_module, chg_code LIMIT 1`;
        return c ? [{ chgId: c.chg_id, payees: employees.map((partyId) => ({ partyId })) }] : [];
    }
    async poIdOf(tx, poiId) {
        const [r] = await tx.$queryRaw `SELECT poi_po_id AS id FROM purchase.pur_order_item WHERE poi_id = ${poiId}::uuid LIMIT 1`;
        if (!r)
            (0, purchase_errors_1.purRefuse)(`PO line ${poiId} not found`, purchase_errors_1.PUR.NOT_FOUND, 'lines.poItemId', 404);
        await (0, purchase_order_1.assertPoApproved)(tx, r.id);
        return r.id;
    }
    async loadCharges(tx, charges) {
        if (!charges.length)
            return [];
        const ids = charges.map((c) => c.chgId);
        const rows = await tx.$queryRaw `
      SELECT chg_id, chg_type, chg_method, chg_default_rate, chg_cost_alloc, chg_on_bill, chg_name FROM public.charge_master
       WHERE chg_id = ANY(${ids}::uuid[]) AND NOT chg_is_deleted AND chg_module IN ('P','B')`;
        const by = new Map(rows.map((r) => [r.chg_id, r]));
        return charges.map((c, i) => {
            const m = by.get(c.chgId);
            if (!m)
                (0, purchase_errors_1.purRefuse)(`Charge ${c.chgId} is not a purchase charge`, purchase_errors_1.PUR.CHARGE_NOT_FOUND, `charges.${i}.chgId`);
            if (m.chg_on_bill)
                (0, purchase_errors_1.purRefuse)(`${m.chg_name} is a supplier's-bill charge — it belongs on the purchase invoice, not the GRN.`, purchase_errors_1.PUR.CHARGE_NOT_FOUND, `charges.${i}.chgId`);
            return { key: String(i), type: m.chg_type === 'DEDUCT' ? 'DEDUCT' : 'ADD', method: m.chg_method, rate: c.rate ?? m.chg_default_rate ?? 0,
                amount: c.amount ?? null, alloc: (m.chg_cost_alloc && m.chg_cost_alloc !== 'NONE' ? m.chg_cost_alloc : 'VALUE'),
                beforeTax: false, onBill: false, landingCost: true, taxPct: 0, payees: (c.payees ?? []).map((p) => ({ partyId: p.partyId, amount: p.amount ?? null })) };
        });
    }
    async writeCharges(tx, dto, out, grnId, slno, h, actor) {
        let n = 0;
        for (let i = 0; i < (dto.charges ?? []).length; i++) {
            const c = dto.charges[i];
            const [m] = await tx.$queryRaw `
        SELECT chg_name, chg_role, chg_method, chg_type, chg_cost_alloc, chg_ledger_code, chg_default_rate FROM public.charge_master WHERE chg_id = ${c.chgId}::uuid`;
            const rows = out[i].payees.length ? out[i].payees : [{ partyId: null, amount: out[i].amount }];
            for (const r of rows) {
                await tx.$executeRaw `
          INSERT INTO public.txn_charge_detail (cd_doc_type, cd_doc_id, cd_slno, cd_comp_id, cd_branch_id, cd_acc_year, cd_voucher_no,
            cd_chg_id, cd_chg_name, cd_role, cd_method, cd_type, cd_apply_on, cd_ledger_code, cd_landing_cost, cd_cost_alloc, cd_before_tax, cd_tax_apl, cd_sep_post,
            cd_rate, cd_amount, cd_net_amt, cd_on_bill, cd_party_id, cd_created_by)
          VALUES (${DOC}, ${grnId}::uuid, ${++n}::int, ${h.companyId}::uuid, ${h.branchId}::uuid, ${h.accYear}::bpchar, ${slno}::bigint,
            ${c.chgId}::uuid, ${m.chg_name}, ${m.chg_role}, ${m.chg_method}, ${m.chg_type}, ${m.chg_cost_alloc ?? 'VALUE'}, ${m.chg_ledger_code}::uuid, true,
            ${m.chg_cost_alloc}, false, false, false, ${c.rate ?? m.chg_default_rate ?? 0}::numeric, ${r.amount.abs()}::numeric, ${r.amount.abs()}::numeric,
            false, ${r.partyId}::uuid, ${actor})`;
            }
        }
    }
    async post(grnId, accYear, ov = { override: false, reason: null }, challanDupConfirmed = false, unknownSupplierConfirmed = false) {
        const actor = this.actor();
        const warnings = await this.prisma.$transaction(async (tx) => {
            await this.assertStoredDraftDates(tx, grnId, accYear, actor);
            return this.postInTx(tx, grnId, accYear, actor, ov, null, { confirmed: challanDupConfirmed }, { unknownSupplierConfirmed });
        }, { timeout: 60000, maxWait: 10000 });
        return { ...(await this.get(grnId, accYear)), warnings };
    }
    async assertStoredDraftDates(tx, grnId, accYear, actor) {
        const s = await (0, purchase_grn_dates_1.storedGrnDates)(tx, grnId, accYear, true);
        if (!s || s.status !== 'DRAFT')
            return;
        const more = await (0, purchase_grn_dates_1.storedGrnPartyDates)(tx, grnId, accYear);
        const refusals = await (0, purchase_grn_dates_1.grnDateRefusals)(this.txnDate, tx, { companyId: s.companyId, branchId: s.branchId, accYear: s.accYear, userId: actor, docDate: s.docDate,
            mode: 'NEW', challanDate: s.challanDate, ewbDate: s.ewbDate, lrDate: more.lrDate, mfg: more.mfg });
        if (refusals.length)
            (0, txn_date_errors_1.throwTxnDate)(refusals);
    }
    async postInTx(tx, grnId, accYear, actor, ov = { override: false, reason: null }, amend = null, challanDup = null, ack = {}) {
        const notes = [];
        const g = await tx.purGrn.findFirst({ where: { grnId, grnAccYear: accYear, grnIsDeleted: false } });
        if (!g)
            (0, purchase_errors_1.purNotFound)(`GRN ${grnId} not found`);
        if (amend && g.grnStatus !== 'POSTED')
            (0, purchase_errors_1.purConflict)(`${g.grnRefno} is ${g.grnStatus} — only a posted GRN is amended.`, purchase_errors_1.PUR.NOT_POSTED, 'grnId');
        if (!amend && g.grnStatus !== 'DRAFT')
            (0, purchase_errors_1.purConflict)(`${g.grnRefno} is ${g.grnStatus} — only a draft can be posted.`, purchase_errors_1.PUR.NOT_DRAFT, 'grnId');
        const lines = await tx.purGrnItem.findMany({ where: { griGrnId: grnId, griAccYear: accYear, griIsDeleted: false }, orderBy: { griLineNo: 'asc' } });
        const countItems = await this.storedCountItems(tx, lines, true);
        if (countItems.size) {
            const kgCheck = await (0, purchase_live_birds_1.kgPerBirdCheck)(tx, g.grnCompanyId, g.grnBranchId, true);
            const refused = lines.flatMap((l, i) => {
                const it = countItems.get(l.griItemId);
                return it ? this.countIssues(this.storedCountLine(l, it), l.griChallanQty, l.griReceivedQty.plus(l.griDamagedQty).plus(this.storedKeptFree(l)), kgCheck, i, l.griLineNo, it.name) : [];
            }).filter((x) => x.level === 'REFUSE');
            if (refused.length)
                (0, purchase_errors_1.purRefuseMany)(refused[0].message, refused.map((x) => ({ field: x.field, code: x.code, message: x.message, params: x.params })));
        }
        const valueIssues = (0, purchase_grn_value_1.grnValueIssues)(lines.map((l, i) => ({ index: i, lineNo: l.griLineNo, received: l.griReceivedQty, damaged: l.griDamagedQty, rate: l.griProvisionalRate,
            charged: l.griChallanCount != null ? l.griChallanQty.minus(this.storedKeptFree(l)) : null })), g.grnProvisionalValue, g.grnOffbillCharges);
        if (valueIssues.length)
            (0, purchase_errors_1.purRefuseMany)(valueIssues[0].message, valueIssues.map((x) => ({ field: x.field, code: x.code, message: x.message, ...(x.params ? { params: x.params } : {}) })));
        let supplierId = g.grnSupplierId;
        if (!supplierId) {
            supplierId = await (0, purchase_grn_unknown_supplier_1.resolveBlankSupplier)(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, confirmed: ack.unknownSupplierConfirmed === true });
            await tx.purGrn.update({ where: { grnId_grnAccYear: { grnId, grnAccYear: accYear } }, data: { grnSupplierId: supplierId, grnModifiedBy: actor, grnModifiedOn: new Date() } });
        }
        await (0, purchase_doc_helpers_1.assertSupplierOfCompany)(tx, supplierId, g.grnCompanyId);
        const placeholderId = await (0, purchase_unknown_supplier_1.unknownSupplierId)(tx, g.grnCompanyId, g.grnBranchId);
        const underPlaceholder = (0, purchase_unknown_supplier_1.sameId)(supplierId, placeholderId);
        const settings = await (0, purchase_settings_1.loadPurchaseSettings)(tx, g.grnCompanyId, g.grnBranchId);
        if (underPlaceholder && settings.grnSupplierRequired) {
            const e = (0, purchase_grn_unknown_supplier_1.realSupplierRequired)();
            (0, purchase_errors_1.purRefuse)(e.message, e.code, e.field);
        }
        if (challanDup && !underPlaceholder)
            await (0, purchase_grn_challan_1.assertChallanFree)(tx, { companyId: g.grnCompanyId, supplierId, challanNo: g.grnChallanNo, supplierInvNo: g.grnSupplierInvNo,
                excludeGrnId: g.grnId, confirmed: challanDup.confirmed });
        const fromStatus = amend ? 'POSTED' : 'DRAFT';
        const allocs = await tx.purItemAlloc.findMany({ where: { piaDocType: DOC, piaDocId: grnId, piaAccYear: accYear, piaIsDeleted: false }, orderBy: { piaRowNo: 'asc' } });
        const byLine = new Map(lines.map((l) => [l.griId, l]));
        const postedOn = new Date();
        const docDate = (0, purchase_doc_helpers_1.isoDate)(g.grnDocDate);
        const supplierRules = await (0, purchase_grn_unknown_supplier_1.grnSupplierRules)(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, docDate, supplierId, placeholderId,
            lines: lines.map((l, i) => ({ index: i, lineNo: l.griLineNo, itemId: l.griItemId, poItemId: l.griSrcDocType === 'PURCHASE_ORDER' ? l.griSrcItemId : null })) });
        if (supplierRules.problems.length)
            (0, purchase_errors_1.purRefuseMany)(supplierRules.problems[0].message, supplierRules.problems);
        const shelf = await (0, purchase_doc_helpers_1.shelfLifeIssues)(tx, settings.shelfLifeMode, settings.minShelfLifePct, docDate, allocs.map((a) => { const l = byLine.get(a.piaLineId); return { lineNo: l.griLineNo, index: l.griLineNo - 1, itemId: l.griItemId, bucket: a.piaBucket, mfgDate: a.piaMfgDate, expiryDate: a.piaExpiryDate }; }));
        if (shelf.length && settings.shelfLifeMode === 'REFUSE' && !ov.override)
            (0, purchase_errors_1.purRefuseMany)(shelf[0].message, shelf);
        const facts = await this.factsOfSaved(tx, g.grnCompanyId, g.grnBranchId, lines, allocs, countItems, true);
        const { issues } = await this.judge(tx, g.grnCompanyId, g.grnBranchId, docDate, settings, facts);
        const serialShort = issues.filter((x) => x.code === 'PUR_SERIAL_COUNT');
        if (serialShort.length)
            (0, purchase_errors_1.purRefuseMany)(serialShort[0].message, serialShort.map((x) => ({ field: x.field, code: x.code, message: x.message })));
        if (ov.override) {
            if (issues.length) {
                const what = [...new Set(issues.map((x) => x.code))].join(', ');
                await (0, purchase_doc_helpers_1.statusLog)(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear, docType: purchase_doc_helpers_1.TxnStatusDocType.GRN, docId: grnId, refno: g.grnRefno,
                    event: purchase_doc_helpers_1.TxnStatusEvent.WARN_OVERRIDE, from: fromStatus, to: 'POSTED', actor, deviceId: g.grnDeviceId, remarks: `${what}${ov.reason ? ` — ${ov.reason}` : ''}`.slice(0, 250) });
                notes.push({ field: 'header.overrideWarnings', code: 'PUR_WARN_OVERRIDDEN', message: `Posted past ${what} (override logged).` });
            }
        }
        const cost = (l) => {
            const inBase = l.griReceivedQty.plus(l.griDamagedQty).plus(l.griFreeQty).times(l.griToBaseFactor);
            return inBase.isZero() ? purchase_doc_helpers_1.ZERO : l.griValue.plus(l.griOffbillShare).dividedBy(inBase).toDecimalPlaces(6, client_1.Prisma.Decimal.ROUND_HALF_UP);
        };
        const { perRow } = await (0, purchase_doc_helpers_1.postShadowStock)(tx, this.stockPosting, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear, deviceId: g.grnDeviceId, sessionId: g.grnSessionId, docType: DOC, docId: grnId,
            refno: g.grnRefno, revision: g.grnRevisionNo, usrRefno: g.grnChallanNo, docDate, supplierId, remarks: `GRN ${g.grnRefno}` }, this.rules(), allocs.map((a) => {
            const l = byLine.get(a.piaLineId);
            return { itemId: l.griItemId, uomId: l.griUomId, baseUomId: l.griBaseUomId, factor: l.griToBaseFactor, godownId: a.piaGodownId, bucket: a.piaBucket,
                batchNo: a.piaBatchNo, mfgDate: a.piaMfgDate, expiryDate: a.piaExpiryDate, mrp: a.piaMrp, salePrice: a.piaSalePrice, serialNo: a.piaSerialNo,
                sizeId: a.piaSizeId, colourId: a.piaColourId, model: a.piaModel,
                supplierId, qty: a.piaQty, freeQty: a.piaFreeQty, costRate: cost(l) };
        }), actor, postedOn, { keepBatches: amend?.keepBatches });
        const dead = [];
        for (let i = 0; i < allocs.length; i++) {
            const a = allocs[i], l = byLine.get(a.piaLineId);
            if (a.piaBucket === 'DAMAGED' && a.piaQty.greaterThan(0) && (l.griDamagedCount ?? 0) > 0) {
                dead.push({ itemId: l.griItemId, uomId: l.griUomId, baseUomId: l.griBaseUomId, factor: l.griToBaseFactor, godownId: a.piaGodownId, lotId: perRow[i]?.lotId ?? null,
                    batchNo: perRow[i]?.batchNo ?? a.piaBatchNo, mfgDate: a.piaMfgDate, expiryDate: a.piaExpiryDate, mrp: a.piaMrp, salePrice: a.piaSalePrice, serialNo: a.piaSerialNo,
                    qty: a.piaQty, costRate: cost(l), count: l.griDamagedCount });
            }
            if (perRow[i]?.sviId)
                await tx.purItemAlloc.update({ where: { piaId_piaAccYear: { piaId: allocs[i].piaId, piaAccYear: accYear } }, data: { piaLotId: perRow[i].lotId, piaSviId: perRow[i].sviId, piaSviAccYear: accYear, piaBatchNo: perRow[i].batchNo } });
        }
        await (0, purchase_live_birds_1.writeOffDeadBirds)(tx, this.stockPosting, { docType: DOC, docId: grnId, refno: g.grnRefno, revision: g.grnRevisionNo, usrRefno: g.grnChallanNo, docDate: g.grnDocDate, companyId: g.grnCompanyId, branchId: g.grnBranchId,
            accYear, deviceId: g.grnDeviceId, sessionId: g.grnSessionId, godownId: g.grnGodownId, supplierId, label: `GRN ${g.grnRefno}` }, dead, actor, postedOn);
        const vt = await (0, purchase_doc_helpers_1.voucherTypeId)(tx, 'GRN');
        const charges = await tx.$queryRaw `
      SELECT cd_amount, cd_party_id, cd_ledger_code, cd_chg_name FROM public.txn_charge_detail WHERE cd_doc_type = ${DOC} AND cd_doc_id = ${grnId}::uuid AND cd_acc_year = ${accYear}::bpchar AND NOT cd_is_deleted`;
        const legs = [];
        const offbill = charges.reduce((s, c) => s.plus(c.cd_amount), purchase_doc_helpers_1.ZERO);
        legs.push({ role: 'INVENTORY', drCr: 'DR', amount: (0, purchase_doc_helpers_1.num2)(g.grnProvisionalValue.plus(offbill)), roleTag: 'INVENTORY', remarks: `GRN ${g.grnRefno}` });
        legs.push({ role: 'GRNI', drCr: 'CR', amount: (0, purchase_doc_helpers_1.num2)(g.grnProvisionalValue), roleTag: 'GRNI', remarks: `GRN ${g.grnRefno} — bill pending` });
        for (const c of charges)
            legs.push({ ledgerId: c.cd_party_id ?? c.cd_ledger_code, drCr: 'CR', amount: (0, purchase_doc_helpers_1.num2)(c.cd_amount), remarks: `${c.cd_chg_name} · ${g.grnRefno}` });
        const label = underPlaceholder ? null : await (0, purchase_savepoint_1.freeVoucherParty)(tx, { companyId: g.grnCompanyId, partyId: supplierId, voucherTypeId: vt, accYear,
            docRefno: g.grnRefno, exceptVoucherId: amend?.restateVoucherId ?? null });
        const postVoucher = (partyId) => this.vouchers.postLegs(tx, {
            header: { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear, voucherTypeId: vt, voucherDate: docDate, srcModule: 'PURCHASE', srcDocType: DOC, srcDocId: grnId,
                docLabel: 'GRN', docRefno: g.grnRefno, docDate, usrRefno: g.grnChallanNo, docAmount: (0, purchase_doc_helpers_1.num2)(g.grnProvisionalValue), partyId,
                userId: actor, sessionId: g.grnSessionId, deviceId: g.grnDeviceId, remarks: g.grnRemarks ?? `GRN ${g.grnRefno}`, createdBy: actor,
                presetRefno: g.grnRefno,
                restateVoucherId: amend?.restateVoucherId ?? null },
            legs: legs.filter((l) => l.amount >= 0.005),
        });
        const posted = label ? await (0, purchase_savepoint_1.withUniqueFallback)(tx, 'grn_voucher_label', () => postVoucher(label), () => postVoucher(null)) : await postVoucher(null);
        let k = 0;
        for (const c of charges) {
            await (0, purchase_doc_helpers_1.raiseBillRow)(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear, partyId: c.cd_party_id ?? c.cd_ledger_code, billType: 'PURCHASE', drCr: 'CR',
                amount: c.cd_amount, docType: DOC, docId: grnId, voucherId: posted.voucherId, voucherTypeId: vt, voucherNo: g.grnSlno, voucherDate: docDate,
                refno: g.grnRefno, refSuffix: `C${++k}`, docDate: g.grnDocDate, narration: `${c.cd_chg_name} — ${g.grnRefno}`, actor });
        }
        for (const l of lines) {
            if (l.griChallanCount !== null)
                continue;
            const short = l.griChallanQty.minus(l.griReceivedQty).minus(l.griDamagedQty);
            if (!short.greaterThan(0))
                continue;
            await tx.purShortage.create({ data: {
                    pshCompanyId: g.grnCompanyId, pshBranchId: g.grnBranchId, pshAccYear: accYear, pshSupplierId: supplierId, pshItemId: l.griItemId,
                    pshSrcDocType: DOC, pshSrcDocId: grnId, pshSrcDocYear: accYear, pshSrcItemId: l.griId, pshSrcDocRefno: g.grnRefno,
                    pshReason: 'SHORT_CHALLAN', pshQtyBase: short.times(l.griToBaseFactor), pshOriginCostRate: cost(l), pshCreatedBy: actor,
                } });
        }
        await tx.purGrn.update({ where: { grnId_grnAccYear: { grnId, grnAccYear: accYear } }, data: { grnStatus: 'POSTED', grnPostedVoucherId: posted.voucherId, grnModifiedBy: actor, grnModifiedOn: postedOn } });
        await (0, purchase_doc_helpers_1.statusLog)(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear, docType: purchase_doc_helpers_1.TxnStatusDocType.GRN, docId: grnId, refno: g.grnRefno,
            ...(amend ? { event: purchase_doc_helpers_1.TxnStatusEvent.AMENDED, remarks: `Revision ${g.grnRevisionNo}${amend.reason ? `: ${amend.reason}` : ''}`.slice(0, 250) } : { event: purchase_doc_helpers_1.TxnStatusEvent.POSTED }),
            from: fromStatus, to: 'POSTED', actor, deviceId: g.grnDeviceId });
        const aboveMrp = issues.filter((x) => x.code === purchase_errors_1.PUR.RATE_ABOVE_MRP).map((x) => ({ field: x.field, code: x.code, message: x.message }));
        return [...shelf, ...aboveMrp, ...notes];
    }
    async factsOfSaved(db, _companyId, _branchId, lines, allocs, countItems, draft) {
        const names = lines.length ? await db.$queryRaw `
      SELECT item_id, item_name_en AS name FROM inventory.item_master WHERE item_id = ANY(${[...new Set(lines.map((l) => l.griItemId))]}::uuid[])` : [];
        const nameOf = new Map(names.map((n) => [n.item_id, n.name]));
        return lines.map((l, i) => ({
            index: i, lineNo: l.griLineNo, itemId: l.griItemId, itemName: nameOf.get(l.griItemId) ?? null, challan: l.griChallanQty, received: l.griReceivedQty,
            damaged: l.griDamagedQty, free: l.griFreeQty, damageReasonId: l.griDamageReasonId, excess: l.griExcessQty ?? purchase_doc_helpers_1.ZERO, excessAction: l.griExcessAction,
            rows: allocs.filter((a) => a.piaLineId === l.griId).map((a) => ({ bucket: a.piaBucket, qty: a.piaQty.plus(a.piaFreeQty), mfgDate: a.piaMfgDate, expiryDate: a.piaExpiryDate, serialNo: a.piaSerialNo })),
            count: this.storedCountShown(l, countItems, draft),
            rate: l.griProvisionalRate, mrp: (0, purchase_grn_checks_1.lowestMrp)(l.griMrp, allocs.filter((a) => a.piaLineId === l.griId).map((a) => a.piaMrp)),
        }));
    }
    async get(grnId, accYear) {
        const header = await this.prisma.purGrn.findFirst({ where: { grnId, grnAccYear: accYear, grnIsDeleted: false } });
        if (!header)
            (0, purchase_errors_1.purNotFound)(`GRN ${grnId} not found`);
        const [lines, allocs, sup] = await Promise.all([
            this.prisma.purGrnItem.findMany({ where: { griGrnId: grnId, griAccYear: accYear, griIsDeleted: false }, orderBy: { griLineNo: 'asc' } }),
            this.prisma.purItemAlloc.findMany({ where: { piaDocType: DOC, piaDocId: grnId, piaAccYear: accYear, piaIsDeleted: false }, orderBy: { piaRowNo: 'asc' } }),
            this.prisma.$queryRaw `SELECT sup_name FROM purchase.suppliers WHERE sup_id = ${header.grnSupplierId}::uuid`,
        ]);
        const billedRows = await this.prisma.$queryRaw `
      SELECT pii.pii_src_item_id AS id, p.pi_refno AS refno FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
       WHERE pii.pii_src_doc_type = 'GRN' AND pii.pii_src_doc_id = ${grnId}::uuid AND NOT pii.pii_is_deleted AND p.pi_status <> 'CANCELLED' AND NOT p.pi_is_deleted`;
        const billedBy = new Map(billedRows.map((r) => [r.id, r.refno]));
        const nBilled = lines.filter((l) => billedBy.has(l.griId)).length;
        const billStatus = !nBilled ? 'NOT_BILLED' : nBilled === lines.length ? 'BILLED' : 'PART';
        const names = await (0, purchase_doc_helpers_1.unitNames)(this.prisma, lines.map((l) => l.griUomId));
        const poRefs = await this.poRefsOf(this.prisma, lines.map((l) => l.griSrcDocId).filter((x) => !!x), 'po');
        const poRef = new Map(poRefs.map((r) => [r.poId, r.refno]));
        const people = [...header.grnReceivedBy, ...(header.grnSupervisorId ? [header.grnSupervisorId] : [])];
        const men = people.length ? await this.prisma.$queryRaw `
      SELECT emp_id AS id, emp_name AS name FROM public.employee_master WHERE emp_id = ANY(${people}::uuid[])` : [];
        const manName = new Map(men.map((m) => [m.id, m.name]));
        const auditIds = [header.grnCreatedBy, header.grnModifiedBy].filter((x) => !!x);
        const users = auditIds.length ? await this.prisma.$queryRaw `
      SELECT usr_id::text AS id, usr_login_name AS name FROM public.user_master WHERE usr_id::text = ANY(${auditIds}::text[])` : [];
        const userName = new Map(users.map((u) => [u.id.toLowerCase(), u.name]));
        const [gd] = await this.prisma.$queryRaw `SELECT gdl_name FROM inventory.godown_locations WHERE gdl_id = ${header.grnGodownId}::uuid`;
        const [ar] = header.grnAreaId ? await this.prisma.$queryRaw `SELECT arm_name FROM sales.area_master WHERE arm_id = ${header.grnAreaId}::uuid` : [];
        const reasons = await this.prisma.$queryRaw `
      SELECT srm_id, srm_name FROM stock.stock_reason_master WHERE srm_id = ANY(${lines.map((l) => l.griDamageReasonId).filter((x) => !!x)}::uuid[])`;
        const reasonName = new Map(reasons.map((r) => [r.srm_id, r.srm_name]));
        const cds = await this.prisma.$queryRaw `
      SELECT cd.cd_chg_id, cd.cd_chg_name, cd.cd_role, cd.cd_method, cd.cd_type, cd.cd_rate, cd.cd_amount, cd.cd_party_id, l.led_name
        FROM public.txn_charge_detail cd LEFT JOIN accounts.acc_ledger_master l ON l.led_id = cd.cd_party_id
       WHERE cd.cd_doc_type = ${DOC} AND cd.cd_doc_id = ${grnId}::uuid AND cd.cd_acc_year = ${accYear}::bpchar AND NOT cd.cd_is_deleted ORDER BY cd.cd_slno`;
        const charges = [];
        for (const c of cds) {
            let row = charges.find((x) => x.chgId === c.cd_chg_id);
            if (!row) {
                row = { chgId: c.cd_chg_id, chgName: c.cd_chg_name, role: c.cd_role, method: c.cd_method, type: c.cd_type, rate: (0, purchase_doc_helpers_1.D)(c.cd_rate).toString(), amount: purchase_doc_helpers_1.ZERO, payees: [] };
                charges.push(row);
            }
            row.amount = row.amount.plus(c.cd_amount);
            if (c.cd_party_id)
                row.payees.push({ partyId: c.cd_party_id, partyName: c.led_name, amount: (0, purchase_doc_helpers_1.D)(c.cd_amount).toFixed(2) });
        }
        const band = await this.transportBand.read({ docType: 'GRN', docId: grnId, accYear });
        const settings = await (0, purchase_settings_1.loadPurchaseSettings)(this.prisma, header.grnCompanyId, header.grnBranchId);
        const draft = header.grnStatus === 'DRAFT';
        const countItems = await this.storedCountItems(this.prisma, lines, draft);
        const facts = await this.factsOfSaved(this.prisma, header.grnCompanyId, header.grnBranchId, lines, allocs, countItems, draft);
        const { checks } = await this.judge(this.prisma, header.grnCompanyId, header.grnBranchId, (0, purchase_doc_helpers_1.isoDate)(header.grnDocDate), settings, facts);
        const amendBlock = header.grnStatus === 'POSTED' ? await this.amendBlockOf(this.prisma, header) : null;
        return (0, purchase_doc_helpers_1.jsonSafe)({
            header: { ...header, supplierName: sup[0]?.sup_name ?? null, godownName: gd?.gdl_name ?? null, areaName: ar?.arm_name ?? null,
                receivedBy: header.grnReceivedBy.map((id) => ({ id, name: manName.get(id) ?? id })),
                supervisorName: header.grnSupervisorId ? manName.get(header.grnSupervisorId) ?? null : null,
                createdByName: userName.get(header.grnCreatedBy.toLowerCase()) ?? null,
                modifiedByName: header.grnModifiedBy ? userName.get(header.grnModifiedBy.toLowerCase()) ?? null : null,
                billStatus, poRefs, amendBlock,
                transport: band ? { mode: band.mode ?? null, transporterId: band.transporterId ?? null, transporterName: band.transporterName ?? null,
                    transporterGstin: band.transporterGstin ?? null, lrNo: band.lrNo ?? null, lrDate: band.lrDate ? String(band.lrDate).slice(0, 10) : null,
                    distanceKm: band.distanceKm ?? null, remarks: band.remarks ?? null } : null },
            lines: lines.map((l) => ({ ...l, ...names.get(l.griUomId), poRefno: l.griSrcDocId ? poRef.get(l.griSrcDocId) ?? null : null,
                damageReasonName: l.griDamageReasonId ? reasonName.get(l.griDamageReasonId) ?? null : null,
                billed: billedBy.has(l.griId), billRefno: billedBy.get(l.griId) ?? null, count: this.storedCountShown(l, countItems, draft), check: checks.get(l.griLineNo) ?? null,
                allocs: allocs.filter((a) => a.piaLineId === l.griId) })),
            charges: charges.map((c) => ({ ...c, amount: c.amount.toFixed(2) })),
            totals: this.totalsOf(lines.map((l) => ({ factor: l.griToBaseFactor, challan: l.griChallanQty, received: l.griReceivedQty, damaged: l.griDamagedQty, free: l.griFreeQty, value: l.griValue,
                count: this.storedCountShown(l, countItems, draft) })), header.grnOffbillCharges ?? purchase_doc_helpers_1.ZERO),
        });
    }
    async cancel(dto) {
        const actor = this.actor();
        await this.prisma.$transaction(async (tx) => {
            const g = await tx.purGrn.findFirst({ where: { grnId: dto.grnId, grnAccYear: dto.accYear, grnIsDeleted: false } });
            if (!g)
                (0, purchase_errors_1.purNotFound)(`GRN ${dto.grnId} not found`);
            if (g.grnStatus !== 'POSTED')
                (0, purchase_errors_1.purConflict)(`${g.grnRefno} is ${g.grnStatus} — only a posted GRN is cancelled.`, purchase_errors_1.PUR.NOT_POSTED, 'grnId');
            const stored = (0, purchase_doc_helpers_1.isoDate)(g.grnDocDate);
            const dateRefusals = await (0, purchase_grn_dates_1.grnDateRefusals)(this.txnDate, tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear: g.grnAccYear.trim(), userId: actor,
                docDate: stored, mode: 'CANCEL', storedDate: stored });
            if (dateRefusals.length)
                (0, txn_date_errors_1.throwTxnDate)(dateRefusals);
            const [billed] = await tx.$queryRaw `
        SELECT count(*) AS n FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
         WHERE pii.pii_src_doc_type = 'GRN' AND pii.pii_src_doc_id = ${dto.grnId}::uuid AND NOT pii.pii_is_deleted AND p.pi_status <> 'CANCELLED' AND NOT p.pi_is_deleted`;
            if (Number(billed.n) > 0)
                (0, purchase_errors_1.purConflict)(`${g.grnRefno} is already billed — cancel the bill first.`, purchase_errors_1.PUR.EDIT_LOCKED_PAID, 'grnId');
            const [paid] = await tx.$queryRaw `
        SELECT count(*) AS n FROM accounts.acc_bill_balance WHERE abl_src_doc_type = ${DOC} AND abl_src_doc_id = ${dto.grnId}::uuid AND NOT abl_is_deleted
           AND (abl_alloc_amount + abl_disc_amount + abl_writeoff_amount) <> 0`;
            if (Number(paid.n) > 0)
                (0, purchase_errors_1.purConflict)(`${g.grnRefno}: the loadmen are already paid — undo that payment first.`, purchase_errors_1.PUR.EDIT_LOCKED_PAID, 'grnId');
            await (0, purchase_doc_helpers_1.assertNoLiveReturns)(tx, dto.grnId, g.grnRefno);
            await (0, purchase_doc_helpers_1.assertShortagesUntouched)(tx, dto.grnId, g.grnRefno);
            await (0, purchase_doc_helpers_1.cancelShadowStock)(tx, this.stockPosting, DOC, dto.grnId, dto.accYear, g.grnCompanyId, g.grnBranchId, this.rules(), actor, dto.reason);
            if (g.grnPostedVoucherId)
                await this.vouchers.reverseLegs(tx, g.grnPostedVoucherId, dto.accYear, `GRN ${g.grnRefno} cancelled: ${dto.reason}`, actor);
            await (0, purchase_doc_helpers_1.withdrawBillRows)(tx, DOC, dto.grnId, actor);
            await tx.purShortage.updateMany({ where: { pshSrcDocType: DOC, pshSrcDocId: dto.grnId, pshIsDeleted: false }, data: { pshIsDeleted: true, pshModifiedBy: actor, pshModifiedOn: new Date() } });
            await tx.purGrn.update({ where: { grnId_grnAccYear: { grnId: dto.grnId, grnAccYear: dto.accYear } }, data: { grnStatus: 'CANCELLED', grnModifiedBy: actor, grnModifiedOn: new Date() } });
            await (0, purchase_doc_helpers_1.statusLog)(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear: dto.accYear, docType: purchase_doc_helpers_1.TxnStatusDocType.GRN, docId: dto.grnId, refno: g.grnRefno, event: purchase_doc_helpers_1.TxnStatusEvent.CANCELLED, from: 'POSTED', to: 'CANCELLED', actor, remarks: dto.reason });
        }, { timeout: 60000, maxWait: 10000 });
        return this.get(dto.grnId, dto.accYear);
    }
    async deleteDraft(dto) {
        const actor = this.actor();
        return this.prisma.$transaction(async (tx) => {
            await tx.$executeRaw `SELECT 1 FROM purchase.pur_grn WHERE grn_id = ${dto.grnId}::uuid AND grn_acc_year = ${dto.accYear}::bpchar FOR UPDATE`;
            const g = await tx.purGrn.findFirst({ where: { grnId: dto.grnId, grnAccYear: dto.accYear, grnIsDeleted: false } });
            if (!g)
                (0, purchase_errors_1.purNotFound)(`GRN ${dto.grnId} not found`);
            if (g.grnStatus !== 'DRAFT') {
                const message = g.grnStatus === 'POSTED'
                    ? `${g.grnRefno} is POSTED — only a draft is deleted; a posted GRN is cancelled (Cancel).`
                    : `${g.grnRefno} is ${g.grnStatus} — only a draft is deleted.`;
                (0, purchase_errors_1.purConflictMany)(message, [{ field: 'grnId', code: purchase_errors_1.PUR.GRN_DELETE_NOT_DRAFT, message, status: g.grnStatus }]);
            }
            const lines = await tx.purGrnItem.findMany({ where: { griGrnId: g.grnId, griAccYear: g.grnAccYear, griIsDeleted: false }, select: { griSrcDocId: true } });
            const poRefs = await this.poRefsOf(tx, lines.map((l) => l.griSrcDocId).filter((x) => !!x), 'po');
            const now = new Date();
            await tx.purItemAlloc.updateMany({ where: { piaDocType: DOC, piaDocId: g.grnId, piaAccYear: g.grnAccYear, piaIsDeleted: false },
                data: { piaIsDeleted: true, piaModifiedBy: actor, piaModifiedOn: now } });
            await tx.purGrnItem.updateMany({ where: { griGrnId: g.grnId, griAccYear: g.grnAccYear, griIsDeleted: false },
                data: { griIsDeleted: true, griModifiedBy: actor, griModifiedOn: now } });
            await tx.$executeRaw `
        UPDATE public.txn_charge_detail SET cd_is_deleted = true, cd_modified_by = ${actor}, cd_modified_on = ${now}
         WHERE cd_doc_type = ${DOC} AND cd_doc_id = ${g.grnId}::uuid AND cd_acc_year = ${g.grnAccYear}::bpchar AND NOT cd_is_deleted`;
            await this.transportBand.remove(tx, { docType: 'GRN', docId: g.grnId, accYear: g.grnAccYear }, actor);
            await tx.$executeRaw `
        UPDATE public.txn_attachment SET tat_is_deleted = true, tat_modified_by = ${actor}, tat_modified_on = ${now}
         WHERE tat_src_doc_type = ${DOC} AND tat_src_doc_id = ${g.grnId}::uuid AND NOT tat_is_deleted`;
            await tx.purGrn.update({ where: { grnId_grnAccYear: { grnId: g.grnId, grnAccYear: g.grnAccYear } },
                data: { grnIsDeleted: true, grnModifiedBy: actor, grnModifiedOn: now } });
            await (0, purchase_doc_helpers_1.statusLog)(tx, { companyId: g.grnCompanyId, branchId: g.grnBranchId, accYear: g.grnAccYear, docType: purchase_doc_helpers_1.TxnStatusDocType.GRN, docId: g.grnId, refno: g.grnRefno,
                event: purchase_doc_helpers_1.TxnStatusEvent.DELETED, from: 'DRAFT', to: 'DRAFT', actor, deviceId: g.grnDeviceId, remarks: dto.reason?.trim() || null });
            return { grnId: g.grnId, grnAccYear: g.grnAccYear, grnRefno: g.grnRefno, deleted: true, poRefs };
        }, { timeout: 60000, maxWait: 10000 });
    }
};
exports.PurchaseGrnService = PurchaseGrnService;
exports.PurchaseGrnService = PurchaseGrnService = __decorate([
    (0, common_1.Injectable)(),
    __metadata("design:paramtypes", [prisma_service_1.PrismaService, request_context_service_1.RequestContextService,
        voucher_posting_service_1.VoucherPostingService, stock_posting_service_1.StockPostingService,
        selling_price_bulk_service_1.SellingPriceBulkService, transport_band_service_1.TransportBandService,
        txn_date_service_1.TxnDateService])
], PurchaseGrnService);
let PurchaseGrnController = class PurchaseGrnController {
    service;
    prisma;
    ctx;
    constructor(service, prisma, ctx) {
        this.service = service;
        this.prisma = prisma;
        this.ctx = ctx;
    }
    async right(right, action) {
        await (0, rights_1.assertMenuRight)(this.prisma, { userId: this.ctx.getUserId(), menuId: exports.GRN_MENU_ID, right, codePrefix: 'GRN', action });
    }
    async save(dto) {
        await this.right(dto.header.grnId ? 'edit' : 'create', 'save a GRN');
        if (dto.header.post)
            await this.right('post', 'post a GRN');
        if (dto.header.post && dto.header.overrideWarnings)
            await this.right('override', 'post a GRN past its warnings');
        const [cur] = dto.header.grnId && dto.header.post
            ? await this.prisma.$queryRaw `SELECT grn_status AS s FROM purchase.pur_grn WHERE grn_id = ${dto.header.grnId}::uuid AND grn_acc_year = ${dto.header.accYear}::bpchar`
            : [];
        const data = await this.service.save(dto);
        return { success: true, message: `GRN ${data.header.grnRefno} ${cur?.s === 'POSTED' ? 'amended' : dto.header.post ? 'posted' : 'saved as draft'}`, data };
    }
    async validate(dto) {
        await this.right('view', 'check a GRN');
        return { success: true, message: 'GRN checked', data: await this.service.validate(dto) };
    }
    async post(dto) {
        await this.right('post', 'post a GRN');
        if (dto.overrideWarnings)
            await this.right('override', 'post a GRN past its warnings');
        const data = await this.service.post(dto.grnId, dto.accYear, { override: !!dto.overrideWarnings, reason: dto.overrideReason ?? null }, dto.challanDupConfirmed === true, dto.unknownSupplierConfirmed === true);
        return { success: true, message: `GRN ${data.header.grnRefno} posted`, data };
    }
    async get(q) {
        await this.right('view', 'open a GRN');
        return { success: true, message: 'GRN fetched', data: await this.service.get(q.grnId, q.accYear) };
    }
    async cancel(dto) {
        await this.right('cancel', 'cancel a GRN');
        const data = await this.service.cancel(dto);
        return { success: true, message: `GRN ${data.header.grnRefno} cancelled`, data };
    }
    async remove(dto) {
        await this.right('delete', 'delete a GRN draft');
        const data = await this.service.deleteDraft(dto);
        return { success: true, message: `GRN ${data.grnRefno} deleted`, data };
    }
};
exports.PurchaseGrnController = PurchaseGrnController;
__decorate([
    (0, common_1.Post)('save'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Save a GRN draft (supplier optional on a draft); header.post = true saves and posts (stock in, Dr Stock / Cr GRNI, coolie per loadman, challan short; PUR_SUPPLIER_REQUIRED without a supplier). header.grnId of a POSTED GRN + post = true AMENDS it: unwind + re-post in one transaction, same number, revision + 1, trail AMENDED (header.amendReason); 409 PUR_GRN_AMEND_BILLED / PUR_GRN_AMEND_STOCK_MOVED / PUR_EDIT_LOCKED_PAID while blocked (GET header.amendBlock).',
        description: 'purchase.grn_supplier_required (company switch, default ON): ON — SUPPLIER NOT KNOWN as the supplier → 422 PUR_GRN_REAL_SUPPLIER_REQUIRED (draft and post); a post with no supplier → 422 PUR_SUPPLIER_REQUIRED. OFF — a post with no supplier → 409 PUR_GRN_UNKNOWN_SUPPLIER_ASK (confirmable, params.name) until header.unknownSupplierConfirmed: true, then saved and posted under SUPPLIER NOT KNOWN; no placeholder set → 422 PUR_UNKNOWN_SUPPLIER_NOT_SET. '
            + 'Txn date rule (P2-1): 422 with every date refusal in errors[] { field, code, message, params, rule? } — field docDate: TXN_YEAR_NOT_SET_UP, VCH_YEAR_CLOSED, TXN_DATE_OUTSIDE_YEAR (rule BOOKS_BEGIN), TXN_DATE_FUTURE, TXN_DATE_BOOKS_LOCKED, TXN_DATE_NO_RIGHT, TXN_DATE_BEYOND_USER_DAYS, TXN_CLOCK_BEHIND_LAST_ENTRY; an amend (POSTED + post) is judged against the stored date: TXN_DATE_BOOKS_LOCKED rule CHANGE (out of / into locked books), TXN_DATE_NO_RIGHT rule CHANGE (a changed date without the Change date right), the new date in the stored year. TXN_PARTY_DATE_AFTER_DOC on challanDate / ewbDate / transport.lrDate / lines.{i}.allocs.{k}.mfgDate (after docDate). header.receivedAt is composed by BUSINESS day: the moment whose business day (IST − till.day_cutoff) is docDate, at the sent IST time of day (a time before the cut-off lands on docDate + 1), never after now. On a GRN dated the business day, a party date (challan / e-way bill / LR / mfg) may be the IST calendar day now (between midnight and the cut-off); a back-dated GRN keeps ≤ docDate. '
            + 'PO / GRN batch 2026-12-02: 422 PUR_SUPPLIER_OTHER_COMPANY (header.supplierId: another company\'s supplier; a draft too). 409 PUR_GRN_CHALLAN_DUPLICATE, confirmable: true, holders[] { grnId, accYear, refno, docDate, status, number } — the challan / supplier invoice no is on another live GRN of the supplier (asked on a new GRN, on a post of a draft, and when the number or supplier changes); re-send with header.challanDupConfirmed: true. warnings[] PUR_RATE_ABOVE_MRP (lines.{i}.rate above the line\'s MRP; never a refusal).' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [SaveGrnDto]),
    __metadata("design:returntype", Promise)
], PurchaseGrnController.prototype, "save", null);
__decorate([
    (0, common_1.Post)('validate'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'The server\'s figures for a GRN being keyed — line value / off-bill share / excess, the charges, the six totals, the WARN / REFUSE strip (warnings[] / refusals[]: code, level, lineNo, field, message, needsRight) and lines[].check (chips, shelf life %, serials). Writes nothing.',
        description: 'Txn date rule (P2-1): the date refusals of a save (docDate; an edit of a POSTED GRN as its amend; challanDate / ewbDate / transport.lrDate / lines.{i}.allocs.{k}.mfgDate ≤ docDate) are listed in refusals[] (level REFUSE, params, rule), never thrown. Owner 16-12 (A): header.grnId naming a GRN stored in another company / branch lists the save\'s 409 PUR_DOC_OTHER_BRANCH FIRST (field request, lineNo null, params doc, branch).' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [SaveGrnDto]),
    __metadata("design:returntype", Promise)
], PurchaseGrnController.prototype, "validate", null);
__decorate([
    (0, common_1.Post)('post'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Post a saved GRN draft (PUR_SUPPLIER_REQUIRED while it has no supplier). overrideWarnings (Override right on menu 196) posts past PUR_SHELF_LIFE in REFUSE mode; logged (WARN_OVERRIDE).',
        description: '422 PUR_SUPPLIER_OTHER_COMPANY; 409 PUR_GRN_CHALLAN_DUPLICATE (confirmable, holders[]) until challanDupConfirmed: true; warnings[] carries PUR_SHELF_LIFE (WARN) and PUR_RATE_ABOVE_MRP. '
            + 'A draft with no supplier, by purchase.grn_supplier_required: ON (default) 422 PUR_SUPPLIER_REQUIRED; OFF + a placeholder 409 PUR_GRN_UNKNOWN_SUPPLIER_ASK (confirmable, params.name) until unknownSupplierConfirmed: true, then it posts under SUPPLIER NOT KNOWN; OFF + none set 422 PUR_UNKNOWN_SUPPLIER_NOT_SET. '
            + 'ON: a draft under SUPPLIER NOT KNOWN → 422 PUR_GRN_REAL_SUPPLIER_REQUIRED. '
            + 'Txn date rule (P2-1): the STORED draft date is judged as a new document (422 field docDate: the TXN_DATE_* / VCH_YEAR_CLOSED codes of /save), its stored challan / e-way bill / LR / mfg dates ≤ it (TXN_PARTY_DATE_AFTER_DOC; a draft dated the business day: ≤ the IST calendar day now) — before any question. The draft row is locked (FOR UPDATE) for the guard and the post.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [GrnPostDto]),
    __metadata("design:returntype", Promise)
], PurchaseGrnController.prototype, "post", null);
__decorate([
    (0, common_1.Get)('get'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'A GRN with its lines, allocation rows and bill status. header.amendBlock: null when a POSTED GRN may be amended (and on a draft / cancelled one), else { code, message } — the amend\'s refusal.' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [GrnRefDto]),
    __metadata("design:returntype", Promise)
], PurchaseGrnController.prototype, "get", null);
__decorate([
    (0, common_1.Post)('cancel'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Cancel a posted, un-billed GRN: stock out, voucher reversed, coolie rows withdrawn.',
        description: 'Txn date rule (P2-1): reversed on its own date — 422 field docDate TXN_DATE_BOOKS_LOCKED rule CHANGE when that day is in locked books, VCH_YEAR_CLOSED when its year is not OPEN.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [GrnCancelDto]),
    __metadata("design:returntype", Promise)
], PurchaseGrnController.prototype, "cancel", null);
__decorate([
    (0, common_1.Post)('delete'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({ summary: 'Delete a DRAFT GRN (soft; trail DELETED). Delete right on menu 196 (403 GRN_RIGHT_DELETE). A POSTED / CANCELLED GRN: 409 PUR_GRN_DELETE_NOT_DRAFT (errors[0].status). What the draft held against its PO(s) is freed (received / pending / isConverted are read from live GRNs).',
        description: 'Answer data: { grnId, grnAccYear, grnRefno, deleted: true, poRefs: [{ poId, accYear, refno }] } — poRefs = the POs whose qty the draft no longer holds.' }),
    __param(0, (0, common_1.Body)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [GrnDeleteDto]),
    __metadata("design:returntype", Promise)
], PurchaseGrnController.prototype, "remove", null);
exports.PurchaseGrnController = PurchaseGrnController = __decorate([
    (0, swagger_1.ApiTags)('Purchase — GRN'),
    (0, swagger_1.ApiBearerAuth)(),
    (0, common_1.Controller)('purchase/grns'),
    __metadata("design:paramtypes", [PurchaseGrnService, prisma_service_1.PrismaService, request_context_service_1.RequestContextService])
], PurchaseGrnController);
//# sourceMappingURL=purchase-grn.js.map