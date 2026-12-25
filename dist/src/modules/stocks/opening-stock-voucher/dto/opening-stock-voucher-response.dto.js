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
Object.defineProperty(exports, "__esModule", { value: true });
exports.OpeningStockItemLookupSuccessDto = exports.OpeningReconcileSuccessDto = exports.OpeningStockCancelSuccessDto = exports.OpeningStockPostSuccessDto = exports.OpeningStockValidateSuccessDto = exports.OpeningStockListSuccessDto = exports.OpeningStockSaveSuccessDto = exports.OpeningStockSavedDocumentDto = exports.OpeningStockDocumentSuccessDto = exports.OpeningStockItemLookupDto = exports.OpeningReconcileDto = exports.OpeningReconcileRowDto = exports.OpeningStockImportSuccessDto = exports.OpeningStockImportResultDto = exports.OpeningStockCancelResultDto = exports.OpeningStockPostResultDto = exports.OpeningStockLineProblemDto = exports.OpeningStockListDto = exports.PagedMetaDto = exports.OpeningStockListItemDto = exports.OpeningStockDocumentDto = exports.OpeningStockLineDto = exports.OpeningStockHeaderDto = exports.OpeningStockErrorResponseDto = exports.OpeningStockErrorFieldDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const stock_voucher_types_1 = require("../../stock-voucher/types/stock-voucher.types");
class OpeningStockErrorFieldDto {
    field;
    message;
}
exports.OpeningStockErrorFieldDto = OpeningStockErrorFieldDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'toGodownId' }),
    __metadata("design:type", String)
], OpeningStockErrorFieldDto.prototype, "field", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'An opening stock must name the godown the stock arrives in.' }),
    __metadata("design:type", String)
], OpeningStockErrorFieldDto.prototype, "message", void 0);
class OpeningStockErrorResponseDto {
    success;
    message;
    errors;
}
exports.OpeningStockErrorResponseDto = OpeningStockErrorResponseDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: false }),
    __metadata("design:type", Boolean)
], OpeningStockErrorResponseDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'This opening stock cannot be saved' }),
    __metadata("design:type", String)
], OpeningStockErrorResponseDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockErrorFieldDto, isArray: true }),
    __metadata("design:type", Array)
], OpeningStockErrorResponseDto.prototype, "errors", void 0);
class OpeningStockHeaderDto {
    svhId;
    accYear;
    companyId;
    branchId;
    tenantId;
    deviceId;
    sessionId;
    voucherType;
    slno;
    refno;
    usrRefno;
    docDate;
    docDatetime;
    fromGodownId;
    fromGodownName;
    godownId;
    godownName;
    supplierId;
    supplierName;
    toBranchId;
    partyRef;
    reasonId;
    reasonName;
    linkSrcModule;
    linkSrcDocType;
    linkSrcDocId;
    linkSrcAccYear;
    freezeStock;
    freezeFrom;
    freezeTo;
    syncDate;
    status;
    lineCount;
    totalQty;
    totalValue;
    totalValueWot;
    postedOn;
    postedBy;
    postedByName;
    cancelledOn;
    cancelReason;
    createdOn;
    createdBy;
    createdByName;
    modifiedOn;
    rateSource;
    remarks;
    isDeleted;
}
exports.OpeningStockHeaderDto = OpeningStockHeaderDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "svhId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "tenantId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "deviceId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "sessionId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'OPENING' }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "voucherType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '1', description: 'bigint, serialized as a string' }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "slno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'OPN/2026-2027/TILL-01/1' }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "refno", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "usrRefno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: 'string', format: 'date', example: '2026-04-01' }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'date-time' }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "docDatetime", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "fromGodownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "fromGodownName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "godownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "godownName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        nullable: true,
        description: 'purchase.suppliers.sup_name for supplierId.',
    }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "supplierName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: 'TRANSFER only — null on an opening.',
    }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "toBranchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: "The other side's own reference." }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "partyRef", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "reasonId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'stock_reason_master.srm_name' }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "reasonName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'All four, or all null — ck_svh_link.' }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "linkSrcModule", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "linkSrcDocType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "linkSrcDocId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "linkSrcAccYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'PHYSICAL only — always false on an opening.' }),
    __metadata("design:type", Boolean)
], OpeningStockHeaderDto.prototype, "freezeStock", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'date-time', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "freezeFrom", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'date-time', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "freezeTo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'date-time',
        nullable: true,
        description: 'When an offline device synced this document up.',
    }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "syncDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: stock_voucher_types_1.STOCK_VOUCHER_STATUSES }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Trigger-maintained. The screen never sums its own grid.' }),
    __metadata("design:type", Number)
], OpeningStockHeaderDto.prototype, "lineCount", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Trigger-maintained. Free goods are included — they are stock.' }),
    __metadata("design:type", Number)
], OpeningStockHeaderDto.prototype, "totalQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Trigger-maintained.' }),
    __metadata("design:type", Number)
], OpeningStockHeaderDto.prototype, "totalValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Trigger-maintained.' }),
    __metadata("design:type", Number)
], OpeningStockHeaderDto.prototype, "totalValueWot", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'date-time', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "postedOn", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "postedBy", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "postedByName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'date-time', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "cancelledOn", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "cancelReason", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'date-time' }),
    __metadata("design:type", String)
], OpeningStockHeaderDto.prototype, "createdOn", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        nullable: true,
        description: 'svh_created_by as stored — free text, usually a user id.',
    }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "createdBy", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        nullable: true,
        description: 'Display name of the createdBy user; null when createdBy names no user.',
    }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "createdByName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'date-time', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "modifiedOn", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: stock_voucher_types_1.STOCK_RATE_SOURCES, nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "rateSource", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockHeaderDto.prototype, "remarks", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Boolean)
], OpeningStockHeaderDto.prototype, "isDeleted", void 0);
class OpeningStockLineDto {
    sviId;
    lineNo;
    splitNo;
    itemId;
    itemCode;
    itemName;
    unitName;
    uomId;
    baseUomId;
    toBaseFactor;
    godownId;
    godownName;
    bucket;
    barcode;
    batchNo;
    mfgDate;
    expiryDate;
    mrp;
    salePrice;
    serialNo;
    supplierId;
    supplierName;
    qty;
    baseQty;
    freeQty;
    freeBaseQty;
    weightQty;
    costRate;
    costRateWot;
    landedRate;
    taxPerc;
    reasonId;
    reasonName;
    syncDate;
    value;
    valueWot;
    lotId;
    remarks;
    trackSignature;
}
exports.OpeningStockLineDto = OpeningStockLineDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningStockLineDto.prototype, "sviId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "splitNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningStockLineDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "itemCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], OpeningStockLineDto.prototype, "itemName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "unitName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'item_unit_conversion.iuc_id' }),
    __metadata("design:type", String)
], OpeningStockLineDto.prototype, "uomId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'item_unit_conversion.iuc_id' }),
    __metadata("design:type", String)
], OpeningStockLineDto.prototype, "baseUomId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Read from item_unit_conversion, never from the payload.' }),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "toBaseFactor", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningStockLineDto.prototype, "godownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "godownName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: stock_voucher_types_1.STOCK_BUCKETS }),
    __metadata("design:type", String)
], OpeningStockLineDto.prototype, "bucket", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        nullable: true,
        description: 'What the scanner read, verbatim. Echoed back as stored; the line is identified by itemId / batchNo / serialNo, not by this.',
    }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "barcode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "batchNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: 'string', format: 'date', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "mfgDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: 'string', format: 'date', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "expiryDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "salePrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "serialNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        nullable: true,
        description: 'purchase.suppliers.sup_name for supplierId.',
    }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "supplierName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "qty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'qty × toBaseFactor, computed server-side' }),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "baseQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "freeQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "freeBaseQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'Net weight as keyed. Carried, never derived — a 10kg bag that weighs 9.7kg opens at what the scale said.',
    }),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "weightQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "costRate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Derived by the engine from taxPerc at post, then written back.' }),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "costRateWot", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Cost including freight, duty and handling attributed to the line.' }),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "landedRate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "taxPerc", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "reasonId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'stock_reason_master.srm_name' }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "reasonName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'date-time', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "syncDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'GENERATED — (baseQty + freeBaseQty) × costRate, rounded to 2.' }),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "value", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'GENERATED.' }),
    __metadata("design:type", Number)
], OpeningStockLineDto.prototype, "valueWot", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: 'NULL while DRAFT and filled by the post. Not missing data — it means this line has not reached the ledger yet, and the screen may render it as the tick that says it has.',
    }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "lotId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineDto.prototype, "remarks", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 'BE',
        description: "Which identity columns the line may carry — B batch, M MRP, S sale price, E expiry, R serial, P supplier; 'N' when no policy matches. The effective policy on the DOCUMENT's date, the same answer /stock/opening/item-lookup gives, so a loaded document needs no lookup per item.",
    }),
    __metadata("design:type", String)
], OpeningStockLineDto.prototype, "trackSignature", void 0);
class OpeningStockDocumentDto {
    header;
    lines;
}
exports.OpeningStockDocumentDto = OpeningStockDocumentDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockHeaderDto }),
    __metadata("design:type", OpeningStockHeaderDto)
], OpeningStockDocumentDto.prototype, "header", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockLineDto, isArray: true }),
    __metadata("design:type", Array)
], OpeningStockDocumentDto.prototype, "lines", void 0);
class OpeningStockListItemDto {
    svhId;
    accYear;
    refno;
    usrRefno;
    docDate;
    godownId;
    godownName;
    status;
    lineCount;
    totalQty;
    totalValue;
    totalValueWot;
    postedOn;
    rateSource;
    remarks;
}
exports.OpeningStockListItemDto = OpeningStockListItemDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningStockListItemDto.prototype, "svhId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], OpeningStockListItemDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], OpeningStockListItemDto.prototype, "refno", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockListItemDto.prototype, "usrRefno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: 'string', format: 'date' }),
    __metadata("design:type", String)
], OpeningStockListItemDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockListItemDto.prototype, "godownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockListItemDto.prototype, "godownName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: stock_voucher_types_1.STOCK_VOUCHER_STATUSES }),
    __metadata("design:type", String)
], OpeningStockListItemDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockListItemDto.prototype, "lineCount", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockListItemDto.prototype, "totalQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockListItemDto.prototype, "totalValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockListItemDto.prototype, "totalValueWot", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'date-time', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockListItemDto.prototype, "postedOn", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: stock_voucher_types_1.STOCK_RATE_SOURCES, nullable: true }),
    __metadata("design:type", Object)
], OpeningStockListItemDto.prototype, "rateSource", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockListItemDto.prototype, "remarks", void 0);
class PagedMetaDto {
    limit;
    offset;
    count;
}
exports.PagedMetaDto = PagedMetaDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], PagedMetaDto.prototype, "limit", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], PagedMetaDto.prototype, "offset", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], PagedMetaDto.prototype, "count", void 0);
class OpeningStockListDto {
    items;
    meta;
}
exports.OpeningStockListDto = OpeningStockListDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockListItemDto, isArray: true }),
    __metadata("design:type", Array)
], OpeningStockListDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: PagedMetaDto }),
    __metadata("design:type", PagedMetaDto)
], OpeningStockListDto.prototype, "meta", void 0);
class OpeningStockLineProblemDto {
    sviId;
    lineNo;
    splitNo;
    itemId;
    itemCode;
    itemName;
    problem;
}
exports.OpeningStockLineProblemDto = OpeningStockLineProblemDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningStockLineProblemDto.prototype, "sviId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockLineProblemDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningStockLineProblemDto.prototype, "splitNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningStockLineProblemDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockLineProblemDto.prototype, "itemCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], OpeningStockLineProblemDto.prototype, "itemName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        nullable: true,
        example: 'this holding already has an opening in this year',
        description: 'null on a clean line. The wording comes from the preflight query and matches what the engine raises — it is not paraphrased in TypeScript.',
    }),
    __metadata("design:type", Object)
], OpeningStockLineProblemDto.prototype, "problem", void 0);
class OpeningStockPostResultDto extends OpeningStockDocumentDto {
    rowsPosted;
    status;
    postedOn;
}
exports.OpeningStockPostResultDto = OpeningStockPostResultDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Ledger rows written by the posting engine.' }),
    __metadata("design:type", Number)
], OpeningStockPostResultDto.prototype, "rowsPosted", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'POSTED' }),
    __metadata("design:type", String)
], OpeningStockPostResultDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'date-time', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockPostResultDto.prototype, "postedOn", void 0);
class OpeningStockCancelResultDto extends OpeningStockDocumentDto {
    rowsReversed;
    status;
    cancelledOn;
}
exports.OpeningStockCancelResultDto = OpeningStockCancelResultDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'Reversal rows written. 0 on a cancelled DRAFT — it had moved no stock, so there was nothing to mirror.',
    }),
    __metadata("design:type", Number)
], OpeningStockCancelResultDto.prototype, "rowsReversed", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'CANCELLED' }),
    __metadata("design:type", String)
], OpeningStockCancelResultDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'date-time', nullable: true }),
    __metadata("design:type", Object)
], OpeningStockCancelResultDto.prototype, "cancelledOn", void 0);
class OpeningStockImportResultDto extends OpeningStockDocumentDto {
    rowsRead;
    linesImported;
    problems;
}
exports.OpeningStockImportResultDto = OpeningStockImportResultDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Data rows found in the file, blank rows excluded.' }),
    __metadata("design:type", Number)
], OpeningStockImportResultDto.prototype, "rowsRead", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'Lines written. Equal to rowsRead — a partial import is refused outright.',
    }),
    __metadata("design:type", Number)
], OpeningStockImportResultDto.prototype, "linesImported", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: OpeningStockLineProblemDto,
        isArray: true,
        description: 'The preflight, run immediately after the write: an import that resolved cleanly can still produce lines the engine will refuse.',
    }),
    __metadata("design:type", Array)
], OpeningStockImportResultDto.prototype, "problems", void 0);
class OpeningStockImportSuccessDto {
    success;
    message;
    data;
}
exports.OpeningStockImportSuccessDto = OpeningStockImportSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], OpeningStockImportSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '40 lines imported, all clean' }),
    __metadata("design:type", String)
], OpeningStockImportSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockImportResultDto }),
    __metadata("design:type", OpeningStockImportResultDto)
], OpeningStockImportSuccessDto.prototype, "data", void 0);
class OpeningReconcileRowDto {
    itemId;
    itemCode;
    itemName;
    unitName;
    openingQty;
    openingValue;
    currentQty;
    currentValue;
    diffQty;
    diffValue;
}
exports.OpeningReconcileRowDto = OpeningReconcileRowDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningReconcileRowDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningReconcileRowDto.prototype, "itemCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], OpeningReconcileRowDto.prototype, "itemName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningReconcileRowDto.prototype, "unitName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'From the LEDGER, not the document — so a cancelled opening correctly reads as zero.',
    }),
    __metadata("design:type", Number)
], OpeningReconcileRowDto.prototype, "openingQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningReconcileRowDto.prototype, "openingValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningReconcileRowDto.prototype, "currentQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningReconcileRowDto.prototype, "currentValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningReconcileRowDto.prototype, "diffQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], OpeningReconcileRowDto.prototype, "diffValue", void 0);
class OpeningReconcileDto {
    items;
    meta;
}
exports.OpeningReconcileDto = OpeningReconcileDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningReconcileRowDto, isArray: true }),
    __metadata("design:type", Array)
], OpeningReconcileDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: PagedMetaDto }),
    __metadata("design:type", PagedMetaDto)
], OpeningReconcileDto.prototype, "meta", void 0);
class OpeningStockItemLookupDto {
    itemId;
    itemCode;
    itemName;
    barcode;
    uomId;
    unitName;
    toBaseFactor;
    baseUomId;
    taxPerc;
    cessPerc;
    cessUnit;
    trackSignature;
    countWithWeight;
    mrp;
    salePrice;
    loadRate;
    unloadRate;
    alreadyOpened;
}
exports.OpeningStockItemLookupDto = OpeningStockItemLookupDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], OpeningStockItemLookupDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockItemLookupDto.prototype, "itemCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], OpeningStockItemLookupDto.prototype, "itemName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], OpeningStockItemLookupDto.prototype, "barcode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        format: 'uuid',
        description: 'The unit the line is keyed in — an iuc_id, never a unit_id.',
    }),
    __metadata("design:type", String)
], OpeningStockItemLookupDto.prototype, "uomId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'BOX' }),
    __metadata("design:type", String)
], OpeningStockItemLookupDto.prototype, "unitName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 12, description: 'How many base units one keyed unit is.' }),
    __metadata("design:type", Number)
], OpeningStockItemLookupDto.prototype, "toBaseFactor", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        format: 'uuid',
        description: "The unit the stock is STORED in, as the base unit's own conversion row — the value svi_base_uom_id takes.",
    }),
    __metadata("design:type", String)
], OpeningStockItemLookupDto.prototype, "baseUomId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 18 }),
    __metadata("design:type", Number)
], OpeningStockItemLookupDto.prototype, "taxPerc", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 0, description: 'Cess as a percentage of value.' }),
    __metadata("design:type", Number)
], OpeningStockItemLookupDto.prototype, "cessPerc", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 0,
        description: 'Cess per UNIT. Returned because the screen derives cost-without-tax, and a per-unit cess is not a percentage the engine can express.',
    }),
    __metadata("design:type", Number)
], OpeningStockItemLookupDto.prototype, "cessUnit", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 'BME',
        description: "Which identity columns the line must carry — B batch, M MRP, S sale price, E expiry, R serial, P supplier; 'N' when no policy matches on the document date.",
    }),
    __metadata("design:type", String)
], OpeningStockItemLookupDto.prototype, "trackSignature", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The item is bought by weight and by number (live birds): the purchase line asks both.' }),
    __metadata("design:type", Boolean)
], OpeningStockItemLookupDto.prototype, "countWithWeight", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 0,
        description: "A SEED for a signature carrying M: the dearest bucket row at the most specific price scope, else the headline row's MRP. 0 only when the unit has no price row. The line's real bucket is the MRP that ends up typed.",
    }),
    __metadata("design:type", Number)
], OpeningStockItemLookupDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 0,
        description: "The seed bucket's sale price, on the same terms as mrp.",
    }),
    __metadata("design:type", Number)
], OpeningStockItemLookupDto.prototype, "salePrice", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 0,
        description: "Notes 153 — the Godown Transfer line's default loading rate, per unit of THIS unit: item_unit_master.unit_loading when the item has item_allow_loading, else 0. The screen pre-fills it and the user may change it.",
    }),
    __metadata("design:type", Number)
], OpeningStockItemLookupDto.prototype, "loadRate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 0,
        description: 'As loadRate, from unit_unloading.',
    }),
    __metadata("design:type", Number)
], OpeningStockItemLookupDto.prototype, "unloadRate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'A warning, not a refusal: this item has an OPENING ledger row somewhere in this branch. The preflight is the real check.',
    }),
    __metadata("design:type", Boolean)
], OpeningStockItemLookupDto.prototype, "alreadyOpened", void 0);
class OpeningStockDocumentSuccessDto {
    success;
    message;
    data;
}
exports.OpeningStockDocumentSuccessDto = OpeningStockDocumentSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], OpeningStockDocumentSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Opening stock fetched successfully' }),
    __metadata("design:type", String)
], OpeningStockDocumentSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockDocumentDto }),
    __metadata("design:type", OpeningStockDocumentDto)
], OpeningStockDocumentSuccessDto.prototype, "data", void 0);
class OpeningStockSavedDocumentDto extends OpeningStockDocumentDto {
    rowsPosted;
}
exports.OpeningStockSavedDocumentDto = OpeningStockSavedDocumentDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        type: Number,
        nullable: true,
        example: null,
        description: "null when the save left a draft; the number of stock_ledger rows written when header.status was 'POSTED'.",
    }),
    __metadata("design:type", Object)
], OpeningStockSavedDocumentDto.prototype, "rowsPosted", void 0);
class OpeningStockSaveSuccessDto {
    success;
    message;
    data;
}
exports.OpeningStockSaveSuccessDto = OpeningStockSaveSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], OpeningStockSaveSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Opening stock created successfully' }),
    __metadata("design:type", String)
], OpeningStockSaveSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockSavedDocumentDto }),
    __metadata("design:type", OpeningStockSavedDocumentDto)
], OpeningStockSaveSuccessDto.prototype, "data", void 0);
class OpeningStockListSuccessDto {
    success;
    message;
    data;
}
exports.OpeningStockListSuccessDto = OpeningStockListSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], OpeningStockListSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Opening stock list fetched successfully' }),
    __metadata("design:type", String)
], OpeningStockListSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockListDto }),
    __metadata("design:type", OpeningStockListDto)
], OpeningStockListSuccessDto.prototype, "data", void 0);
class OpeningStockValidateSuccessDto {
    success;
    message;
    data;
    dateRefusals;
}
exports.OpeningStockValidateSuccessDto = OpeningStockValidateSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], OpeningStockValidateSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2 of 40 lines have problems' }),
    __metadata("design:type", String)
], OpeningStockValidateSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockLineProblemDto, isArray: true }),
    __metadata("design:type", Array)
], OpeningStockValidateSuccessDto.prototype, "data", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'Txn date rule P2-2: the date refusals the POST of this DRAFT would meet — { field (docDate | lines.{i}.mfgDate), code, message, params, rule?, lineNo?, sviId?, user { title, line, todo } }. Empty for a posted / cancelled document.',
        type: 'array',
        items: { type: 'object' },
    }),
    __metadata("design:type", Array)
], OpeningStockValidateSuccessDto.prototype, "dateRefusals", void 0);
class OpeningStockPostSuccessDto {
    success;
    message;
    data;
}
exports.OpeningStockPostSuccessDto = OpeningStockPostSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], OpeningStockPostSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Opening stock posted successfully' }),
    __metadata("design:type", String)
], OpeningStockPostSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockPostResultDto }),
    __metadata("design:type", OpeningStockPostResultDto)
], OpeningStockPostSuccessDto.prototype, "data", void 0);
class OpeningStockCancelSuccessDto {
    success;
    message;
    data;
}
exports.OpeningStockCancelSuccessDto = OpeningStockCancelSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], OpeningStockCancelSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Opening stock cancelled successfully' }),
    __metadata("design:type", String)
], OpeningStockCancelSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockCancelResultDto }),
    __metadata("design:type", OpeningStockCancelResultDto)
], OpeningStockCancelSuccessDto.prototype, "data", void 0);
class OpeningReconcileSuccessDto {
    success;
    message;
    data;
}
exports.OpeningReconcileSuccessDto = OpeningReconcileSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], OpeningReconcileSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Opening reconciliation fetched successfully' }),
    __metadata("design:type", String)
], OpeningReconcileSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningReconcileDto }),
    __metadata("design:type", OpeningReconcileDto)
], OpeningReconcileSuccessDto.prototype, "data", void 0);
class OpeningStockItemLookupSuccessDto {
    success;
    message;
    data;
}
exports.OpeningStockItemLookupSuccessDto = OpeningStockItemLookupSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], OpeningStockItemLookupSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Item fetched successfully' }),
    __metadata("design:type", String)
], OpeningStockItemLookupSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: OpeningStockItemLookupDto }),
    __metadata("design:type", OpeningStockItemLookupDto)
], OpeningStockItemLookupSuccessDto.prototype, "data", void 0);
//# sourceMappingURL=opening-stock-voucher-response.dto.js.map