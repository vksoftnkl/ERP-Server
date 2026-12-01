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
exports.StockConversionDocumentResponseDto = void 0;
const swagger_1 = require("@nestjs/swagger");
class ScvHeaderResponseDto {
    scvId;
    accYear;
    companyId;
    branchId;
    deviceId;
    deviceCode;
    mode;
    title;
    slno;
    refno;
    docDate;
    docDatetime;
    toGodownId;
    toGodownName;
    fromGodownId;
    fromGodownName;
    packedByEmpId;
    packedByName;
    remarks;
    status;
    versionNo;
    postedOn;
    cancelledOn;
    cancelReason;
    outSvhId;
    inSvhId;
    accountsVoucherId;
}
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "scvId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], ScvHeaderResponseDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], ScvHeaderResponseDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], ScvHeaderResponseDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], ScvHeaderResponseDto.prototype, "deviceId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, example: 'D14' }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "deviceCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['MAKE', 'BREAK'] }),
    __metadata("design:type", String)
], ScvHeaderResponseDto.prototype, "mode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['REPACK', 'MAKE', 'BREAK'] }),
    __metadata("design:type", String)
], ScvHeaderResponseDto.prototype, "title", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "slno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, example: 'SCV/2026-2027/D14/00012' }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "refno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], ScvHeaderResponseDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "docDatetime", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], ScvHeaderResponseDto.prototype, "toGodownId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "toGodownName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "fromGodownId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "fromGodownName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "packedByEmpId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "packedByName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "remarks", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, enum: ['DRAFT', 'POSTED', 'CANCELLED'] }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "status", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "versionNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "postedOn", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "cancelledOn", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "cancelReason", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "outSvhId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "inSvhId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true }),
    __metadata("design:type", Object)
], ScvHeaderResponseDto.prototype, "accountsVoucherId", void 0);
class ScvTotalsResponseDto {
    lines;
    inputs;
    madeQty;
    madeValue;
    inputValue;
    packingValue;
    scrapValue;
    writtenOffValue;
    backValue;
    outValue;
    backScaled;
}
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ScvTotalsResponseDto.prototype, "lines", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ScvTotalsResponseDto.prototype, "inputs", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ScvTotalsResponseDto.prototype, "madeQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ScvTotalsResponseDto.prototype, "madeValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ScvTotalsResponseDto.prototype, "inputValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ScvTotalsResponseDto.prototype, "packingValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ScvTotalsResponseDto.prototype, "scrapValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ScvTotalsResponseDto.prototype, "writtenOffValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ScvTotalsResponseDto.prototype, "backValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ScvTotalsResponseDto.prototype, "outValue", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Boolean)
], ScvTotalsResponseDto.prototype, "backScaled", void 0);
class ScvDocumentResponseDto {
    header;
    items;
    inputs;
    scrap;
    totals;
    checks;
    problems;
    notes;
}
__decorate([
    (0, swagger_1.ApiProperty)({ type: ScvHeaderResponseDto }),
    __metadata("design:type", ScvHeaderResponseDto)
], ScvDocumentResponseDto.prototype, "header", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: 'array',
        items: { type: 'object' },
        description: 'lineId, lineNo, itemId, itemName, itemCode, unitId, unitName, isPack, inputText, inputItemId (a one-input Make line: its input; else null), inputPer1, qty, inputNeeded, inputUnitName, batchNo, packedOn, expiryDate, expirySuggested, expiryCap, expiryCapFrom { lotId, batchNo, expiryDate, itemName }, packingRate, packingValue (packing in the line value, the rounding paisa included), costRate, costRateWithGst, value, taxPerc, mrp, price, newMrp, newPrice, onShelf (null on a POSTED / CANCELLED entry), shelfMin, stickers, lotId, inStock (Break; null on a POSTED / CANCELLED entry; Make null), choices [ { recipeLineNo, inputItemId, inputName, options [ { inputItemId, inputName, choiceNo, stockQty } ] } ], srcConversion { scvId, accYear, refno, docDate } (Break), problem',
    }),
    __metadata("design:type", Array)
], ScvDocumentResponseDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: 'array',
        items: { type: 'object' },
        description: 'Make (What goes in): rowNo, inputItemId, inputName, unitName, forText, fromGodownId, fromGodownName, fromRule (SENT | OWN_ROW | BULK_GODOWN | TO_GODOWN; STORED on a posted / cancelled entry), inStock (Make: stock a Make may take, lots expired before the entry date left out; null on a POSTED / CANCELLED entry; Break: always null), allowsNegative, needed, actualUsed (as typed; null = blank), actualUsedDefault (what blank means: needed + sameMaterialScrap; Break null), sameMaterialScrap, lossQty, lossPct, allowedPct, allowedQty, check (WITHIN | ABOVE | SHORT), shortBy, canMake, lots [ { lotId, batchNo, expiryDate, qty } ], costRate, value, scrapValue, writtenOffQty, writtenOffValue, intoItems, perUnitMade, bucket. Break (What comes back): the same keys with per1 (null on a POSTED / CANCELLED entry), backDefault, back, bucket (SALEABLE | EXPIRED), costRate = cost back, value; fromGodownId = the godown it comes back to (fromRule BACK_TO).',
    }),
    __metadata("design:type", Array)
], ScvDocumentResponseDto.prototype, "inputs", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: 'array',
        items: { type: 'object' },
        description: 'lineNo, itemId, itemName, fromInputItemId, fromInputName, sameMaterial, unitName, qty, rate, value, intoGodownId, intoGodownName, suggested, lotId',
    }),
    __metadata("design:type", Array)
], ScvDocumentResponseDto.prototype, "scrap", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: ScvTotalsResponseDto }),
    __metadata("design:type", ScvTotalsResponseDto)
], ScvDocumentResponseDto.prototype, "totals", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: 'object',
        additionalProperties: true,
        description: 'aboveLoss [ { inputItemId, lossPct, allowedPct, writtenOffQty, writtenOffValue } ], belowCost [ { lineNo, price, costWithGst } ], short [ { inputItemId, shortBy, canMake, lineNo, allowsNegative } ], canMake [ { lineNo, qty } ]',
    }),
    __metadata("design:type", Object)
], ScvDocumentResponseDto.prototype, "checks", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: 'array',
        items: { type: 'object' },
        description: '/validate only: { code, field, line, message, params, rule?, status, stage (SAVE | POST), confirmable, user { title, line, todo } }',
    }),
    __metadata("design:type", Array)
], ScvDocumentResponseDto.prototype, "problems", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: 'array',
        items: { type: 'object' },
        description: '/cancel, /post and /save with post: true: the Q4 price notes { code, field, lineNo, message, params, rule?, user }. /cancel: PUR_PRICE_RESTORED / PUR_PRICE_KEPT_ON_CANCEL. /post: PUR_PRICE_KEPT_NEWER (field items.N; params n, item, unit, when, who, source) for a typed price another writer beat; usually empty.',
    }),
    __metadata("design:type", Array)
], ScvDocumentResponseDto.prototype, "notes", void 0);
class StockConversionDocumentResponseDto {
    success;
    message;
    data;
}
exports.StockConversionDocumentResponseDto = StockConversionDocumentResponseDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], StockConversionDocumentResponseDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], StockConversionDocumentResponseDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: ScvDocumentResponseDto }),
    __metadata("design:type", ScvDocumentResponseDto)
], StockConversionDocumentResponseDto.prototype, "data", void 0);
//# sourceMappingURL=stock-conversion-response.dto.js.map