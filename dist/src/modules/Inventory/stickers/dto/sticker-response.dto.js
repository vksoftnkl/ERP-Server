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
exports.StickerDocStateDataDto = exports.StickerFromDocDataDto = exports.StickerDocLineDto = exports.StickerDocHeadDto = exports.StickerFromGrnDto = exports.StickerJobGetDataDto = exports.StickerJobStatusDataDto = exports.StickerJobInspectDto = exports.StickerJobSourceDto = exports.StickerLotsDataDto = exports.StickerLotDto = exports.StickerResolveDataDto = exports.StickerFromItemsDataDto = exports.StickerAssignmentDto = exports.StickerLineDto = exports.StickerProblemDto = void 0;
const swagger_1 = require("@nestjs/swagger");
class StickerProblemDto {
    code;
    message;
}
exports.StickerProblemDto = StickerProblemDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'STICKER_CODE_NOT_FOUND' }),
    __metadata("design:type", String)
], StickerProblemDto.prototype, "code", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], StickerProblemDto.prototype, "message", void 0);
class StickerLineDto {
    key;
    itemId;
    itemName;
    itemNameTa;
    itemCode;
    unitId;
    unitName;
    isDefaultUnit;
    barcode;
    barcodeSource;
    lotId;
    batchNo;
    mfgDate;
    expiryDate;
    lotRequired;
    lotCount;
    mrp;
    price;
    priceLevel;
    costCode;
    priceCode;
    templateId;
    templateName;
    designSource;
    designHasBarcode;
    labelWidthMm;
    labelHeightMm;
    labelsAcross;
    labelsDown;
    paperCode;
    labels;
    stockQty;
    lastPrintedOn;
    lastPrintedLabels;
    problem;
}
exports.StickerLineDto = StickerLineDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '1' }),
    __metadata("design:type", String)
], StickerLineDto.prototype, "key", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "itemName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "itemNameTa", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "itemCode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'iuc_id of the label unit' }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "unitId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "unitName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Boolean)
], StickerLineDto.prototype, "isDefaultUnit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'null = none ("no barcode" pill)' }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "barcode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['LOT', 'UNIT', 'ITEM'], nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "barcodeSource", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "lotId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "batchNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: '2026-11-01' }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "mfgDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: '2027-04-30' }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "expiryDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Stocked lots here differ in MRP: Print needs a lot (SM7)' }),
    __metadata("design:type", Boolean)
], StickerLineDto.prototype, "lotRequired", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Lots with SALEABLE stock here' }),
    __metadata("design:type", Number)
], StickerLineDto.prototype, "lotCount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 52 }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 48 }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "price", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 2 }),
    __metadata("design:type", Number)
], StickerLineDto.prototype, "priceLevel", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 'KH' }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "costCode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 'KS' }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "priceCode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "templateId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "templateName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['JOB', 'ITEM', 'PURPOSE', 'NONE'] }),
    __metadata("design:type", String)
], StickerLineDto.prototype, "designSource", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Boolean)
], StickerLineDto.prototype, "designHasBarcode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 50 }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "labelWidthMm", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 25 }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "labelHeightMm", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 2 }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "labelsAcross", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 1 }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "labelsDown", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 'LABEL' }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "paperCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1 }),
    __metadata("design:type", Number)
], StickerLineDto.prototype, "labels", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'SALEABLE stock here in the label unit' }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "stockQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: '25/11/2026 10:30 AM' }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "lastPrintedOn", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "lastPrintedLabels", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: StickerProblemDto, nullable: true }),
    __metadata("design:type", Object)
], StickerLineDto.prototype, "problem", void 0);
class StickerAssignmentDto {
    purposeId;
    purposeCode;
    purposeName;
    ptaId;
    scope;
    templateId;
    templateName;
    printerName;
    printerSource;
    lastPriceLevel;
}
exports.StickerAssignmentDto = StickerAssignmentDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerAssignmentDto.prototype, "purposeId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'ITEM_LABEL' }),
    __metadata("design:type", String)
], StickerAssignmentDto.prototype, "purposeCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Item label' }),
    __metadata("design:type", String)
], StickerAssignmentDto.prototype, "purposeName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], StickerAssignmentDto.prototype, "ptaId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['COUNTER', 'BRANCH', 'COMPANY', 'GLOBAL'], nullable: true }),
    __metadata("design:type", Object)
], StickerAssignmentDto.prototype, "scope", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], StickerAssignmentDto.prototype, "templateId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerAssignmentDto.prototype, "templateName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 'TSC TE244' }),
    __metadata("design:type", Object)
], StickerAssignmentDto.prototype, "printerName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['PROFILE', 'NAME', 'DEFAULT'], nullable: true }),
    __metadata("design:type", Object)
], StickerAssignmentDto.prototype, "printerSource", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 2,
        description: 'SM6 / decision 31: the price level of THIS counter\u2019s newest sticker job (any kind or status), ' +
            'else 2 = RET. The Price level box starts on it.',
    }),
    __metadata("design:type", Number)
], StickerAssignmentDto.prototype, "lastPriceLevel", void 0);
class StickerSkippedDto {
    noStock;
}
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'STOCK mode: items with no SALEABLE stock here, not added' }),
    __metadata("design:type", Number)
], StickerSkippedDto.prototype, "noStock", void 0);
class StickerFromItemsDataDto {
    lines;
    skipped;
    assignment;
}
exports.StickerFromItemsDataDto = StickerFromItemsDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [StickerLineDto] }),
    __metadata("design:type", Array)
], StickerFromItemsDataDto.prototype, "lines", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: StickerSkippedDto }),
    __metadata("design:type", StickerSkippedDto)
], StickerFromItemsDataDto.prototype, "skipped", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: StickerAssignmentDto }),
    __metadata("design:type", StickerAssignmentDto)
], StickerFromItemsDataDto.prototype, "assignment", void 0);
class StickerResolveDataDto {
    lines;
    assignment;
}
exports.StickerResolveDataDto = StickerResolveDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [StickerLineDto] }),
    __metadata("design:type", Array)
], StickerResolveDataDto.prototype, "lines", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: StickerAssignmentDto }),
    __metadata("design:type", StickerAssignmentDto)
], StickerResolveDataDto.prototype, "assignment", void 0);
class StickerLotDto {
    lotId;
    batchNo;
    mrp;
    salePrice;
    mfgDate;
    expiryDate;
    onHandQty;
    firstInwardDate;
}
exports.StickerLotDto = StickerLotDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerLotDto.prototype, "lotId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLotDto.prototype, "batchNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLotDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLotDto.prototype, "salePrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLotDto.prototype, "mfgDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLotDto.prototype, "expiryDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'In the unit asked for' }),
    __metadata("design:type", Number)
], StickerLotDto.prototype, "onHandQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerLotDto.prototype, "firstInwardDate", void 0);
class StickerLotsDataDto {
    lots;
}
exports.StickerLotsDataDto = StickerLotsDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [StickerLotDto] }),
    __metadata("design:type", Array)
], StickerLotsDataDto.prototype, "lots", void 0);
class StickerInspectLineDto {
    lineId;
    lineNo;
    itemId;
    unitId;
    lotId;
    barcode;
    mrp;
    price;
    batchNo;
    mfgDate;
    expiryDate;
    costCode;
    priceCode;
    labels;
    srcLineId;
}
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerInspectLineDto.prototype, "lineId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerInspectLineDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerInspectLineDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerInspectLineDto.prototype, "unitId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], StickerInspectLineDto.prototype, "lotId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerInspectLineDto.prototype, "barcode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerInspectLineDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerInspectLineDto.prototype, "price", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerInspectLineDto.prototype, "batchNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerInspectLineDto.prototype, "mfgDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerInspectLineDto.prototype, "expiryDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerInspectLineDto.prototype, "costCode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerInspectLineDto.prototype, "priceCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerInspectLineDto.prototype, "labels", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'S-P2: the document line' }),
    __metadata("design:type", Object)
], StickerInspectLineDto.prototype, "srcLineId", void 0);
class StickerJobSourceDto {
    docType;
    docId;
    accYear;
    refno;
}
exports.StickerJobSourceDto = StickerJobSourceDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['PURCHASE_BILL', 'SHORTAGE_RECEIPT', 'STOCK_CONVERSION'] }),
    __metadata("design:type", String)
], StickerJobSourceDto.prototype, "docType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerJobSourceDto.prototype, "docId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], StickerJobSourceDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'PUR/2026-2027/D8/01177' }),
    __metadata("design:type", String)
], StickerJobSourceDto.prototype, "refno", void 0);
class StickerJobInspectDto {
    jobId;
    jobNo;
    accYear;
    labels;
    pages;
    source;
    lines;
    warnings;
}
exports.StickerJobInspectDto = StickerJobInspectDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerJobInspectDto.prototype, "jobId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'D8-000127' }),
    __metadata("design:type", String)
], StickerJobInspectDto.prototype, "jobNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], StickerJobInspectDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerJobInspectDto.prototype, "labels", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerJobInspectDto.prototype, "pages", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: StickerJobSourceDto, nullable: true, description: 'S-P2; null = manual' }),
    __metadata("design:type", Object)
], StickerJobInspectDto.prototype, "source", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [StickerInspectLineDto] }),
    __metadata("design:type", Array)
], StickerJobInspectDto.prototype, "lines", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [String] }),
    __metadata("design:type", Array)
], StickerJobInspectDto.prototype, "warnings", void 0);
class StickerJobStatusDataDto {
    jobId;
    jobNo;
    status;
    statusOn;
}
exports.StickerJobStatusDataDto = StickerJobStatusDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerJobStatusDataDto.prototype, "jobId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'D8-000127' }),
    __metadata("design:type", String)
], StickerJobStatusDataDto.prototype, "jobNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['PRINTED', 'FAILED'] }),
    __metadata("design:type", String)
], StickerJobStatusDataDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: '25/11/2026 10:31 AM' }),
    __metadata("design:type", Object)
], StickerJobStatusDataDto.prototype, "statusOn", void 0);
class StickerJobGetDataDto {
    job;
    lines;
    reprints;
}
exports.StickerJobGetDataDto = StickerJobGetDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        type: 'object',
        additionalProperties: true,
        description: 'jobId, jobNo, accYear, kind, reprintOfJobId, reprintOfJobNo, reprintOfAccYear, resendOfJobId, ' +
            'resendOfJobNo, resendOfAccYear (the year of the job in reprint_of / resend_of; null when none), ' +
            'reasonCode, reasonText, ' +
            'reasonNote, status, statusOn, printerMessage, purposeCode, templateId, templateName, versionId, revNo, ' +
            'labelWidthMm, labelHeightMm, labelsAcross, labelsDown, paperCode, printerName, printerDpi, priceLevel, ' +
            'startAt, lineCount, labelCount, pageCount, printedOn, printedBy, printedByName, deviceId, deviceCode, deviceName, ' +
            'srcKind (MANUAL | DOCUMENT), srcDocType, srcDocId, srcAccYear, srcRefno (S-P2; null on a manual job)',
    }),
    __metadata("design:type", Object)
], StickerJobGetDataDto.prototype, "job", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: 'array',
        items: { type: 'object', additionalProperties: true },
        description: 'lineId, lineNo, itemId, itemName, unitId, unitName, lotId, barcode, batchNo, mrp, price, mfgDate, ' +
            'expiryDate, labels, reprintedLabels, reprintOfLineId, srcLineId (S-P2)',
    }),
    __metadata("design:type", Array)
], StickerJobGetDataDto.prototype, "lines", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: 'array',
        items: { type: 'object', additionalProperties: true },
        description: 'The jobs that printed lines of this job again (the reprintedLabels source): jobId, jobNo, accYear, ' +
            'kind (REPRINT, or PRINT for a resend of a failed reprint), printedOn, labels (of this job\'s lines), ' +
            'reasonText (a resend: the reason of the reprint it sends again), status (SENT / PRINTED / FAILED; a ' +
            'FAILED one is not counted in reprintedLabels), resendOfJobId, resendOfJobNo (set on a resend)',
    }),
    __metadata("design:type", Array)
], StickerJobGetDataDto.prototype, "reprints", void 0);
class StickerFromGrnDto {
    grnId;
    accYear;
    refno;
}
exports.StickerFromGrnDto = StickerFromGrnDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerFromGrnDto.prototype, "grnId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], StickerFromGrnDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 'GRN/2026-2027/D8/00041' }),
    __metadata("design:type", Object)
], StickerFromGrnDto.prototype, "refno", void 0);
class StickerDocHeadDto {
    docType;
    rule;
    docId;
    accYear;
    refno;
    docDate;
    status;
    supplierId;
    supplierName;
    sourceKind;
    fromGrns;
    linesAll;
    linesTicked;
}
exports.StickerDocHeadDto = StickerDocHeadDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['PURCHASE_BILL', 'SHORTAGE_RECEIPT', 'STOCK_CONVERSION'] }),
    __metadata("design:type", String)
], StickerDocHeadDto.prototype, "docType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: ['MAKE'],
        nullable: true,
        description: 'Kit phase 1 B2: MAKE on a Make — Qt words STICKER_DOC_ASK / STICKER_DOC_PRINTED with variant ' +
            'rule=MAKE; null otherwise',
    }),
    __metadata("design:type", Object)
], StickerDocHeadDto.prototype, "rule", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerDocHeadDto.prototype, "docId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], StickerDocHeadDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'PUR/2026-2027/D8/01177' }),
    __metadata("design:type", String)
], StickerDocHeadDto.prototype, "refno", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: '26/11/2026' }),
    __metadata("design:type", Object)
], StickerDocHeadDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'POSTED' }),
    __metadata("design:type", String)
], StickerDocHeadDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], StickerDocHeadDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerDocHeadDto.prototype, "supplierName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: ['DIRECT', 'GRN', 'SISTER_SALE'],
        nullable: true,
        description: 'null on a shortage receipt and a Make',
    }),
    __metadata("design:type", Object)
], StickerDocHeadDto.prototype, "sourceKind", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [StickerFromGrnDto] }),
    __metadata("design:type", Array)
], StickerDocHeadDto.prototype, "fromGrns", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerDocHeadDto.prototype, "linesAll", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'Lines whose item is ticked Sticker; on a Make also the lines with Stickers > 0',
    }),
    __metadata("design:type", Number)
], StickerDocHeadDto.prototype, "linesTicked", void 0);
class StickerDocLineDto extends StickerLineDto {
    srcDocType;
    srcDocId;
    srcAccYear;
    srcRefno;
    srcLineId;
    srcLineNo;
    srcLineNos;
    srcGrnRefno;
    needed;
    printed;
    carried;
    left;
    reprinted;
}
exports.StickerDocLineDto = StickerDocLineDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['PURCHASE_BILL', 'SHORTAGE_RECEIPT', 'STOCK_CONVERSION'] }),
    __metadata("design:type", String)
], StickerDocLineDto.prototype, "srcDocType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerDocLineDto.prototype, "srcDocId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], StickerDocLineDto.prototype, "srcAccYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'PUR/2026-2027/D8/01177' }),
    __metadata("design:type", String)
], StickerDocLineDto.prototype, "srcRefno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        format: 'uuid',
        description: 'pii_id / psri_id / scvi_id (a Make) — the lowest line number when merged',
    }),
    __metadata("design:type", String)
], StickerDocLineDto.prototype, "srcLineId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 2 }),
    __metadata("design:type", Number)
], StickerDocLineDto.prototype, "srcLineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [Number], example: [1, 7] }),
    __metadata("design:type", Array)
], StickerDocLineDto.prototype, "srcLineNos", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'the GRN of a line made from one' }),
    __metadata("design:type", Object)
], StickerDocLineDto.prototype, "srcGrnRefno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 60 }),
    __metadata("design:type", Number)
], StickerDocLineDto.prototype, "needed", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 40,
        description: 'min(PRINT jobs not FAILED, needed), a reprint’s copies left out (F2)',
    }),
    __metadata("design:type", Number)
], StickerDocLineDto.prototype, "printed", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 0, description: 'from a cancelled bill of the same GRN lines (Q20)' }),
    __metadata("design:type", Number)
], StickerDocLineDto.prototype, "carried", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 20 }),
    __metadata("design:type", Number)
], StickerDocLineDto.prototype, "left", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 0,
        description: 'REPRINT jobs and resends of a failed reprint, not FAILED (never counted in printed, F2)',
    }),
    __metadata("design:type", Number)
], StickerDocLineDto.prototype, "reprinted", void 0);
class StickerDocSkippedDto {
    notTicked;
}
__decorate([
    (0, swagger_1.ApiProperty)({
        type: 'array',
        items: { type: 'object', additionalProperties: true },
        description: 'stickerOnly: lines whose item is not ticked Sticker: lineNo, itemName (a Make line with Stickers > 0 ' +
            'counts as ticked and is never here)',
    }),
    __metadata("design:type", Array)
], StickerDocSkippedDto.prototype, "notTicked", void 0);
class StickerFromDocDataDto {
    doc;
    lines;
    skipped;
    assignment;
}
exports.StickerFromDocDataDto = StickerFromDocDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: StickerDocHeadDto }),
    __metadata("design:type", StickerDocHeadDto)
], StickerFromDocDataDto.prototype, "doc", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [StickerDocLineDto] }),
    __metadata("design:type", Array)
], StickerFromDocDataDto.prototype, "lines", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: StickerDocSkippedDto }),
    __metadata("design:type", StickerDocSkippedDto)
], StickerFromDocDataDto.prototype, "skipped", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: StickerAssignmentDto }),
    __metadata("design:type", StickerAssignmentDto)
], StickerFromDocDataDto.prototype, "assignment", void 0);
class StickerDocJobDto {
    jobId;
    jobNo;
    accYear;
    labels;
    kind;
    reprint;
    status;
    printedOn;
}
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerDocJobDto.prototype, "jobId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'D8-000127' }),
    __metadata("design:type", String)
], StickerDocJobDto.prototype, "jobNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], StickerDocJobDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerDocJobDto.prototype, "labels", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['PRINT', 'REPRINT'] }),
    __metadata("design:type", String)
], StickerDocJobDto.prototype, "kind", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'F2: true = the job prints labels again (a REPRINT, or a resend of a failed reprint, which is kind ' +
            'PRINT); it never counts in printed. false = a real print or a resend of one.',
    }),
    __metadata("design:type", Boolean)
], StickerDocJobDto.prototype, "reprint", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['SENT', 'PRINTED', 'FAILED'] }),
    __metadata("design:type", String)
], StickerDocJobDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: '26/11/2026 10:30 AM' }),
    __metadata("design:type", Object)
], StickerDocJobDto.prototype, "printedOn", void 0);
class StickerCarriedFromDto {
    docId;
    accYear;
    refno;
    labels;
}
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerCarriedFromDto.prototype, "docId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], StickerCarriedFromDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerCarriedFromDto.prototype, "refno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerCarriedFromDto.prototype, "labels", void 0);
class StickerDocStateDataDto {
    docType;
    rule;
    docId;
    accYear;
    refno;
    status;
    sourceKind;
    fromGrns;
    linesAll;
    linesTicked;
    needed;
    printed;
    carried;
    left;
    state;
    jobs;
    carriedFrom;
    afterPost;
}
exports.StickerDocStateDataDto = StickerDocStateDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['PURCHASE_BILL', 'SHORTAGE_RECEIPT', 'STOCK_CONVERSION'] }),
    __metadata("design:type", String)
], StickerDocStateDataDto.prototype, "docType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: ['MAKE'],
        nullable: true,
        description: 'Kit phase 1 B2: MAKE on a Make — Qt words STICKER_DOC_ASK / STICKER_DOC_PRINTED with variant ' +
            'rule=MAKE ({items} = linesAll); null otherwise',
    }),
    __metadata("design:type", Object)
], StickerDocStateDataDto.prototype, "rule", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], StickerDocStateDataDto.prototype, "docId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], StickerDocStateDataDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], StickerDocStateDataDto.prototype, "refno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'POSTED' }),
    __metadata("design:type", String)
], StickerDocStateDataDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], StickerDocStateDataDto.prototype, "sourceKind", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [StickerFromGrnDto] }),
    __metadata("design:type", Array)
], StickerDocStateDataDto.prototype, "fromGrns", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerDocStateDataDto.prototype, "linesAll", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'Lines whose item is ticked Sticker; on a Make also the lines with Stickers > 0',
    }),
    __metadata("design:type", Number)
], StickerDocStateDataDto.prototype, "linesTicked", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerDocStateDataDto.prototype, "needed", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerDocStateDataDto.prototype, "printed", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerDocStateDataDto.prototype, "carried", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], StickerDocStateDataDto.prototype, "left", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['NONE', 'NOT', 'PART', 'DONE'] }),
    __metadata("design:type", String)
], StickerDocStateDataDto.prototype, "state", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [StickerDocJobDto] }),
    __metadata("design:type", Array)
], StickerDocStateDataDto.prototype, "jobs", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [StickerCarriedFromDto] }),
    __metadata("design:type", Array)
], StickerDocStateDataDto.prototype, "carriedFrom", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['ASK', 'ALWAYS', 'NEVER'], description: 'this counter’s "Stickers after post"' }),
    __metadata("design:type", String)
], StickerDocStateDataDto.prototype, "afterPost", void 0);
//# sourceMappingURL=sticker-response.dto.js.map