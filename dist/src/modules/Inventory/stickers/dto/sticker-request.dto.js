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
exports.StickerTestPrintDto = exports.StickerJobGetQueryDto = exports.StickerResendDto = exports.StickerReprintDto = exports.StickerReprintLineDto = exports.StickerJobStatusDto = exports.StickerPrintDto = exports.StickerSourceDto = exports.StickerPrintLineDto = exports.StickerPreviewDto = exports.StickerPreviewLineDto = exports.StickerLotsQueryDto = exports.StickerResolveDto = exports.StickerResolveLineDto = exports.StickerDocStateQueryDto = exports.StickerFromDocQueryDto = exports.StickerFromItemsQueryDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
const ACC_YEAR = /^\d{4}-\d{4}$/;
const MAX_BODY_LINES = 5_000;
class StickerScopeDto {
    companyId;
    branchId;
}
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerScopeDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        format: 'uuid',
        description: 'A branch of companyId (STICKER_BRANCH_NOT_IN_COMPANY).',
    }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerScopeDto.prototype, "branchId", void 0);
const PriceLevel = () => (0, dtoDecorators_1.RequiredInteger)(1, 4);
class StickerFromItemsQueryDto extends StickerScopeDto {
    purposeCode;
    priceLevel;
    groupId;
    brandId;
    supplierId;
    name;
    stickerOnly;
    labelsMode;
    labelsEach;
}
exports.StickerFromItemsQueryDto = StickerFromItemsQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'ITEM_LABEL', description: 'ITEM_LABEL | PACK_LABEL | SHELF_LABEL' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(30),
    __metadata("design:type", String)
], StickerFromItemsQueryDto.prototype, "purposeCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1, maximum: 4, example: 2 }),
    PriceLevel(),
    __metadata("design:type", Number)
], StickerFromItemsQueryDto.prototype, "priceLevel", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'Item group (its sub-groups too).' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], StickerFromItemsQueryDto.prototype, "groupId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], StickerFromItemsQueryDto.prototype, "brandId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'The item card’s supplier.' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], StickerFromItemsQueryDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Part of the item name, alias or code.' }),
    (0, dtoDecorators_1.OptionalTrimmedString)(100),
    __metadata("design:type", String)
], StickerFromItemsQueryDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true, description: 'Only items ticked "Sticker" (S4).' }),
    (0, dtoDecorators_1.OptionalQueryBoolean)(),
    __metadata("design:type", Boolean)
], StickerFromItemsQueryDto.prototype, "stickerOnly", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: ['ONE', 'TYPED', 'STOCK'],
        default: 'ONE',
        description: 'ONE label each, labelsEach each, or the SALEABLE stock here in the Def unit (rounded down).',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['ONE', 'TYPED', 'STOCK', 'one', 'typed', 'stock']),
    __metadata("design:type", String)
], StickerFromItemsQueryDto.prototype, "labelsMode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'TYPED: labels per item, 1-9,999 (else STICKER_LABELS_INVALID).',
    }),
    (0, dtoDecorators_1.OptionalInteger)(),
    __metadata("design:type", Number)
], StickerFromItemsQueryDto.prototype, "labelsEach", void 0);
class StickerDocRefFields extends StickerScopeDto {
    docType;
    docId;
    accYear;
}
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 'PURCHASE_BILL',
        description: 'PURCHASE_BILL (pur_invoice) | SHORTAGE_RECEIPT (pur_shortage_receipt) | STOCK_CONVERSION ' +
            '(stock_conversion, a Make only — a Break is STICKER_DOC_TYPE_INVALID rule=BREAK); else ' +
            'STICKER_DOC_TYPE_INVALID.',
    }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(30),
    __metadata("design:type", String)
], StickerDocRefFields.prototype, "docType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'pi_id / psr_id.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerDocRefFields.prototype, "docId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027', description: 'The document’s acc year.' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(ACC_YEAR),
    __metadata("design:type", String)
], StickerDocRefFields.prototype, "accYear", void 0);
class StickerFromDocQueryDto extends StickerDocRefFields {
    purposeCode;
    priceLevel;
    stickerOnly;
}
exports.StickerFromDocQueryDto = StickerFromDocQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'ITEM_LABEL', description: 'ITEM_LABEL | PACK_LABEL | SHELF_LABEL' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(30),
    __metadata("design:type", String)
], StickerFromDocQueryDto.prototype, "purposeCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1, maximum: 4, example: 2 }),
    PriceLevel(),
    __metadata("design:type", Number)
], StickerFromDocQueryDto.prototype, "priceLevel", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: true,
        description: 'Only lines of items ticked "Sticker" (C9: none ticked → STICKER_DOC_NOTHING_TICKED); false loads all. ' +
            'On a Make a line with Stickers > 0 counts as ticked (kit phase 1 B2).',
    }),
    (0, dtoDecorators_1.OptionalQueryBoolean)(),
    __metadata("design:type", Boolean)
], StickerFromDocQueryDto.prototype, "stickerOnly", void 0);
class StickerDocStateQueryDto extends StickerDocRefFields {
}
exports.StickerDocStateQueryDto = StickerDocStateQueryDto;
class StickerResolveLineDto {
    key;
    code;
    itemId;
    unitId;
    lotId;
    templateId;
    labels;
}
exports.StickerResolveLineDto = StickerResolveLineDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        description: 'The client’s own key for the row; answered back unchanged. Up to 80 characters (a document ' +
            'line’s key D:<srcLineId>:<lotId> is 75; review F5).',
        example: 'r7',
        maxLength: 80,
    }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", String)
], StickerResolveLineDto.prototype, "key", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'A scan / typed code: EAN, item barcode, item code or batch no.',
    }),
    (0, dtoDecorators_1.OptionalTrimmedString)(200),
    __metadata("design:type", String)
], StickerResolveLineDto.prototype, "code", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], StickerResolveLineDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: 'item_unit_conversion iuc_id; default = the Def unit.',
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], StickerResolveLineDto.prototype, "unitId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], StickerResolveLineDto.prototype, "lotId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'F7 "Design for this job" for this line.' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], StickerResolveLineDto.prototype, "templateId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'Labels, 1-9,999 (else the line’s problem STICKER_LABELS_INVALID).',
    }),
    (0, dtoDecorators_1.OptionalInteger)(),
    __metadata("design:type", Number)
], StickerResolveLineDto.prototype, "labels", void 0);
class StickerResolveDto extends StickerScopeDto {
    purposeCode;
    priceLevel;
    lines;
}
exports.StickerResolveDto = StickerResolveDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'ITEM_LABEL' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(30),
    __metadata("design:type", String)
], StickerResolveDto.prototype, "purposeCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1, maximum: 4, example: 2 }),
    PriceLevel(),
    __metadata("design:type", Number)
], StickerResolveDto.prototype, "priceLevel", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: [StickerResolveLineDto],
        description: '1-500 lines; each names code or itemId.',
    }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(MAX_BODY_LINES),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StickerResolveLineDto),
    __metadata("design:type", Array)
], StickerResolveDto.prototype, "lines", void 0);
class StickerLotsQueryDto extends StickerScopeDto {
    itemId;
    unitId;
}
exports.StickerLotsQueryDto = StickerLotsQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerLotsQueryDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'iuc_id: onHandQty is in this unit.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerLotsQueryDto.prototype, "unitId", void 0);
class StickerPreviewLineDto {
    itemId;
    unitId;
    lotId;
}
exports.StickerPreviewLineDto = StickerPreviewLineDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerPreviewLineDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerPreviewLineDto.prototype, "unitId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], StickerPreviewLineDto.prototype, "lotId", void 0);
const PrinterDpi = () => (0, dtoDecorators_1.OptionalInteger)(72, 2400);
class StickerPreviewDto extends StickerScopeDto {
    templateId;
    priceLevel;
    line;
    printerDpi;
}
exports.StickerPreviewDto = StickerPreviewDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerPreviewDto.prototype, "templateId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1, maximum: 4, example: 2 }),
    PriceLevel(),
    __metadata("design:type", Number)
], StickerPreviewDto.prototype, "priceLevel", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: StickerPreviewLineDto }),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => StickerPreviewLineDto),
    __metadata("design:type", StickerPreviewLineDto)
], StickerPreviewDto.prototype, "line", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 203 }),
    PrinterDpi(),
    __metadata("design:type", Number)
], StickerPreviewDto.prototype, "printerDpi", void 0);
class StickerPrintLineDto {
    itemId;
    unitId;
    lotId;
    labels;
    srcLineId;
}
exports.StickerPrintLineDto = StickerPrintLineDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerPrintLineDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerPrintLineDto.prototype, "unitId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], StickerPrintLineDto.prototype, "lotId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: '1-9,999 (else STICKER_LABELS_INVALID).', example: 10 }),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], StickerPrintLineDto.prototype, "labels", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: 'S-P2: the document line (from-doc lines[].srcLineId). Required on every line of a job with a source, ' +
            'refused on a job without one (STICKER_DOC_LINE_NOT_ON_DOC, C6).',
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], StickerPrintLineDto.prototype, "srcLineId", void 0);
class StickerSourceDto {
    docType;
    docId;
    accYear;
}
exports.StickerSourceDto = StickerSourceDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 'PURCHASE_BILL',
        description: 'PURCHASE_BILL | SHORTAGE_RECEIPT | STOCK_CONVERSION (a posted Make)',
    }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(30),
    __metadata("design:type", String)
], StickerSourceDto.prototype, "docType", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerSourceDto.prototype, "docId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(ACC_YEAR),
    __metadata("design:type", String)
], StickerSourceDto.prototype, "accYear", void 0);
class StickerPrintDto extends StickerScopeDto {
    purposeCode;
    templateId;
    printerName;
    printerDpi;
    startAt;
    priceLevel;
    source;
    lines;
    inspect;
}
exports.StickerPrintDto = StickerPrintDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'ITEM_LABEL' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(30),
    __metadata("design:type", String)
], StickerPrintDto.prototype, "purposeCode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: 'The group’s design (absent → STICKER_NO_DESIGN).',
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], StickerPrintDto.prototype, "templateId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        description: 'The Windows / CUPS queue (blank → STICKER_NO_PRINTER).',
        example: 'TSC TE244',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], StickerPrintDto.prototype, "printerName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 203 }),
    PrinterDpi(),
    __metadata("design:type", Number)
], StickerPrintDto.prototype, "printerDpi", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: 1,
        description: 'First cell, sheets only (labels down > 1); a roll starts at 1.',
    }),
    (0, dtoDecorators_1.OptionalInteger)(1, 1000),
    __metadata("design:type", Number)
], StickerPrintDto.prototype, "startAt", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1, maximum: 4, example: 2 }),
    PriceLevel(),
    __metadata("design:type", Number)
], StickerPrintDto.prototype, "priceLevel", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: StickerSourceDto,
        description: 'S-P2: the document the lines come from. Then every line names its srcLineId, its lot and the ' +
            'item’s Def unit — on a Make the line’s own unit (from-doc’s unitId: the base row) — and the labels ' +
            'per item + lot must be ≤ what is left (checked under a lock).',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => StickerSourceDto),
    __metadata("design:type", StickerSourceDto)
], StickerPrintDto.prototype, "source", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [StickerPrintLineDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(MAX_BODY_LINES),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StickerPrintLineDto),
    __metadata("design:type", Array)
], StickerPrintDto.prototype, "lines", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: false,
        description: 'true → JSON instead of the PDF (the job is still made).',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], StickerPrintDto.prototype, "inspect", void 0);
class StickerJobRefDto extends StickerScopeDto {
    accYear;
    jobId;
}
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(ACC_YEAR),
    __metadata("design:type", String)
], StickerJobRefDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerJobRefDto.prototype, "jobId", void 0);
class StickerJobStatusDto extends StickerJobRefDto {
    status;
    printerMessage;
}
exports.StickerJobStatusDto = StickerJobStatusDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['PRINTED', 'FAILED'] }),
    (0, class_validator_1.IsIn)(['PRINTED', 'FAILED']),
    __metadata("design:type", String)
], StickerJobStatusDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The printer’s message on FAILED (kept to 250 characters).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(2000),
    __metadata("design:type", String)
], StickerJobStatusDto.prototype, "printerMessage", void 0);
class StickerReprintLineDto {
    lineId;
    labels;
}
exports.StickerReprintLineDto = StickerReprintLineDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        format: 'uuid',
        description: 'A line of the job (of its original, for a reprint job).',
    }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerReprintLineDto.prototype, "lineId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Reprint now: 0 = skip the line; up to 9,999.', example: 2 }),
    (0, class_transformer_1.Type)(() => Number),
    (0, class_validator_1.IsInt)(),
    __metadata("design:type", Number)
], StickerReprintLineDto.prototype, "labels", void 0);
class StickerReprintDto extends StickerJobRefDto {
    reasonCode;
    reasonNote;
    printerName;
    printerDpi;
    startAt;
    lines;
    inspect;
}
exports.StickerReprintDto = StickerReprintDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: ['JAMMED', 'ROLL_OUT', 'TORN', 'OTHER'],
        description: 'Required (STICKER_REASON_REQUIRED); not on the list → STICKER_REASON_INVALID.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20),
    __metadata("design:type", String)
], StickerReprintDto.prototype, "reasonCode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Required for OTHER (STICKER_NOTE_REQUIRED); kept to 250.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(1000),
    __metadata("design:type", String)
], StickerReprintDto.prototype, "reasonNote", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'TSC TE244' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], StickerReprintDto.prototype, "printerName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 203 }),
    PrinterDpi(),
    __metadata("design:type", Number)
], StickerReprintDto.prototype, "printerDpi", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 1 }),
    (0, dtoDecorators_1.OptionalInteger)(1, 1000),
    __metadata("design:type", Number)
], StickerReprintDto.prototype, "startAt", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [StickerReprintLineDto] }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(MAX_BODY_LINES),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => StickerReprintLineDto),
    __metadata("design:type", Array)
], StickerReprintDto.prototype, "lines", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], StickerReprintDto.prototype, "inspect", void 0);
class StickerResendDto extends StickerJobRefDto {
    printerName;
    printerDpi;
    inspect;
}
exports.StickerResendDto = StickerResendDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'TSC TE244' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], StickerResendDto.prototype, "printerName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 203 }),
    PrinterDpi(),
    __metadata("design:type", Number)
], StickerResendDto.prototype, "printerDpi", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], StickerResendDto.prototype, "inspect", void 0);
class StickerJobGetQueryDto extends StickerScopeDto {
    accYear;
    id;
}
exports.StickerJobGetQueryDto = StickerJobGetQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(ACC_YEAR),
    __metadata("design:type", String)
], StickerJobGetQueryDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'lbj_id' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerJobGetQueryDto.prototype, "id", void 0);
class StickerTestPrintDto extends StickerScopeDto {
    templateId;
    printerName;
    printerDpi;
    counterName;
}
exports.StickerTestPrintDto = StickerTestPrintDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        format: 'uuid',
        description: 'A label design; its published revision, else the newest.',
    }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StickerTestPrintDto.prototype, "templateId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'TSC TE244' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(150),
    __metadata("design:type", String)
], StickerTestPrintDto.prototype, "printerName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 203 }),
    PrinterDpi(),
    __metadata("design:type", Number)
], StickerTestPrintDto.prototype, "printerDpi", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'Counter 8', description: 'Printed on the test label.' }),
    (0, dtoDecorators_1.OptionalTrimmedString)(60),
    __metadata("design:type", String)
], StickerTestPrintDto.prototype, "counterName", void 0);
//# sourceMappingURL=sticker-request.dto.js.map