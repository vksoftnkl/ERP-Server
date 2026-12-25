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
exports.StockCleaningQueryDto = exports.GetStockConversionQueryDto = exports.CancelStockConversionDto = exports.PostStockConversionDto = exports.SaveStockConversionDto = exports.ScvHeaderDto = exports.ScvBackDto = exports.ScvScrapDto = exports.ScvInputDto = exports.ScvItemDto = exports.ScvChoiceDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
const stock_conversion_constants_1 = require("../stock-conversion.constants");
const MAX_LINES = 500;
const ACC_YEAR = /^\d{4}-\d{4}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;
class ScvChoiceDto {
    recipeLineNo;
    inputItemId;
}
exports.ScvChoiceDto = ScvChoiceDto;
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1, description: 'The recipe line (item_recipe_input.iri_line_no) of the "or" pick.' }),
    (0, dtoDecorators_1.RequiredInteger)(1),
    __metadata("design:type", Number)
], ScvChoiceDto.prototype, "recipeLineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'The input picked: one of that line\'s choices (Q19).' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ScvChoiceDto.prototype, "inputItemId", void 0);
class ScvItemDto {
    lineNo;
    itemId;
    qty;
    batchNo;
    expiryDate;
    packingRate;
    newMrp;
    newPrice;
    stickers;
    choices;
    lotId;
}
exports.ScvItemDto = ScvItemDto;
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1, description: 'Sent, but numbered by the server in the order sent (the answer\'s lineNo; a Qty-0 line is stored with no gap).' }),
    (0, dtoDecorators_1.RequiredInteger)(1),
    __metadata("design:type", Number)
], ScvItemDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'Make: the item made. Break: the item broken.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ScvItemDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 0, description: 'Qty to make / to break, base unit. 0 = the line is dropped at save.' }),
    (0, dtoDecorators_1.RequiredNumber)(0),
    __metadata("design:type", Number)
], ScvItemDto.prototype, "qty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, maxLength: 100, description: 'Make: blank = the entry\'s number (D14-00012).' }),
    (0, dtoDecorators_1.NullableStringStrict)(100),
    __metadata("design:type", Object)
], ScvItemDto.prototype, "batchNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: '2027-05-23', description: 'Make: a typed expiry (never later than the input lots inside). Blank = suggested.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.Matches)(DAY, { message: 'expiryDate must be YYYY-MM-DD' }),
    __metadata("design:type", Object)
], ScvItemDto.prototype, "expiryDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, minimum: 0, description: 'Make: packing per 1 base unit w/o GST. Blank = the item\'s Made from packing charge.' }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], ScvItemDto.prototype, "packingRate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'Make (Q4): a typed MRP; at post it becomes the item\'s MRP at this branch.' }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], ScvItemDto.prototype, "newMrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'Make (Q4): a typed RET (level 2); at post it becomes the price at this branch.' }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], ScvItemDto.prototype, "newPrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, minimum: 0, description: 'Make: pack labels to print, 0..qty. Blank = qty when the item is ticked Sticker, else 0.' }),
    (0, dtoDecorators_1.NullableInteger)(0),
    __metadata("design:type", Object)
], ScvItemDto.prototype, "stickers", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [ScvChoiceDto], description: 'Make: the "or" picks (Q19); a recipe line not named takes its first choice.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ScvChoiceDto),
    __metadata("design:type", Array)
], ScvItemDto.prototype, "choices", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'Break: the lot broken (grid 228).' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], ScvItemDto.prototype, "lotId", void 0);
class ScvInputDto {
    inputItemId;
    fromGodownId;
    actualUsed;
    count;
}
exports.ScvInputDto = ScvInputDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ScvInputDto.prototype, "inputItemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'Blank = its own bulk godown row, else the branch\'s Bulk godown (a bulk), else the To godown (Q15 / Q18).' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], ScvInputDto.prototype, "fromGodownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, minimum: 0, description: 'Actual used, base unit. Blank = needed + same-material scrap back.' }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], ScvInputDto.prototype, "actualUsed", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, minimum: 1, description: 'An item counted with weight (live birds): how many went in. actualUsed blank then = count × the last receipt\'s kg each. Ignored for other items.' }),
    (0, dtoDecorators_1.NullableInteger)(1),
    __metadata("design:type", Object)
], ScvInputDto.prototype, "count", void 0);
class ScvScrapDto {
    lineNo;
    itemId;
    fromInputItemId;
    qty;
    rate;
    intoGodownId;
    suggested;
}
exports.ScvScrapDto = ScvScrapDto;
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1, description: 'Sent, but numbered by the server in the order sent (the answer\'s lineNo; a Qty-0 line is stored with no gap).' }),
    (0, dtoDecorators_1.RequiredInteger)(1),
    __metadata("design:type", Number)
], ScvScrapDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'An item ticked Scrap (dropdown 85).' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ScvScrapDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'The input it came off (its value comes off that input\'s items). Blank on a one-input Make = that input.' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], ScvScrapDto.prototype, "fromInputItemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 0, description: 'Base unit. 0 = dropped at save; a 0 line for the empty-bag item also stops its suggestion (N4).' }),
    (0, dtoDecorators_1.RequiredNumber)(0),
    __metadata("design:type", Number)
], ScvScrapDto.prototype, "qty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, minimum: 0, description: 'w/o GST per base unit. Blank = the item\'s Scrap rate (none = 0).' }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], ScvScrapDto.prototype, "rate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'Blank = the input\'s From godown (Make), the Inputs back to godown (Break).' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], ScvScrapDto.prototype, "intoGodownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Echoed back from the answer: the line was the empty-bag suggestion (N4). Kept on the row.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ScvScrapDto.prototype, "suggested", void 0);
class ScvBackDto {
    inputItemId;
    lotId;
    back;
}
exports.ScvBackDto = ScvBackDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ScvBackDto.prototype, "inputItemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'The lot it goes back to (as the answer\'s inputs[].lots[0].lotId).' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ScvBackDto.prototype, "lotId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 0, description: 'Back, base unit: at most the default (SCV_BREAK_BACK_ABOVE).' }),
    (0, dtoDecorators_1.RequiredNumber)(0),
    __metadata("design:type", Number)
], ScvBackDto.prototype, "back", void 0);
class ScvHeaderDto {
    scvId;
    newScvId;
    accYear;
    companyId;
    branchId;
    deviceId;
    mode;
    docDate;
    toGodownId;
    fromGodownId;
    packedByEmpId;
    remarks;
    post;
    confirmAboveLoss;
    confirmBelowCost;
    confirmKgPerCount;
}
exports.ScvHeaderDto = ScvHeaderDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'A saved DRAFT to update; absent = a new entry.' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], ScvHeaderDto.prototype, "scvId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'A NEW entry\'s own id (uuidv7) minted by the client: the same save sent again answers the entry already made instead of making a second one.' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], ScvHeaderDto.prototype, "newScvId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    (0, dtoDecorators_1.TrimmedString)(9),
    (0, class_validator_1.Matches)(ACC_YEAR, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' }),
    __metadata("design:type", String)
], ScvHeaderDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ScvHeaderDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ScvHeaderDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'fixed.device_master: the number series (per device).' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ScvHeaderDto.prototype, "deviceId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: stock_conversion_constants_1.SCV_MODES, description: 'Fixed once saved (SCV_MODE_LOCKED).' }),
    (0, class_validator_1.IsIn)(stock_conversion_constants_1.SCV_MODES, { message: `mode must be one of ${stock_conversion_constants_1.SCV_MODES.join(', ')}` }),
    __metadata("design:type", String)
], ScvHeaderDto.prototype, "mode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-11-24' }),
    (0, dtoDecorators_1.TrimmedString)(10),
    (0, class_validator_1.Matches)(DAY, { message: 'docDate must be YYYY-MM-DD' }),
    __metadata("design:type", String)
], ScvHeaderDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'Make: where the items made go. Break: where the inputs come back to.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ScvHeaderDto.prototype, "toGodownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'Break: where the items broken are (required for a Break).' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], ScvHeaderDto.prototype, "fromGodownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], ScvHeaderDto.prototype, "packedByEmpId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, maxLength: 250 }),
    (0, dtoDecorators_1.NullableStringStrict)(250),
    __metadata("design:type", Object)
], ScvHeaderDto.prototype, "remarks", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Save and post in one call (needs Post on menu 43 too).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ScvHeaderDto.prototype, "post", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Post anyway past SCV_LOSS_ABOVE_ALLOWED (Q1 b).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ScvHeaderDto.prototype, "confirmAboveLoss", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Post past SCV_PRICE_BELOW_COST under inventory.below_cost_price = warning.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ScvHeaderDto.prototype, "confirmBelowCost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Post past SCV_COUNT_KG_OUTSIDE (a typed live kg outside the item\'s kg a bird).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], ScvHeaderDto.prototype, "confirmKgPerCount", void 0);
class SaveStockConversionDto {
    header;
    items;
    inputs;
    scrap;
    back;
}
exports.SaveStockConversionDto = SaveStockConversionDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: ScvHeaderDto }),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => ScvHeaderDto),
    __metadata("design:type", ScvHeaderDto)
], SaveStockConversionDto.prototype, "header", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [ScvItemDto], description: 'Make: the items made. Break: the items broken.' }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(MAX_LINES),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ScvItemDto),
    __metadata("design:type", Array)
], SaveStockConversionDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [ScvInputDto], description: 'Make: per input row (From godown, Actual used). Rows of inputs no line uses are ignored.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(MAX_LINES),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ScvInputDto),
    __metadata("design:type", Array)
], SaveStockConversionDto.prototype, "inputs", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [ScvScrapDto] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(MAX_LINES),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ScvScrapDto),
    __metadata("design:type", Array)
], SaveStockConversionDto.prototype, "scrap", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [ScvBackDto], description: 'Break: what comes back per input × lot (absent = the default).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(MAX_LINES),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => ScvBackDto),
    __metadata("design:type", Array)
], SaveStockConversionDto.prototype, "back", void 0);
class PostStockConversionDto {
    scvId;
    accYear;
    companyId;
    branchId;
    confirmAboveLoss;
    confirmBelowCost;
    confirmKgPerCount;
}
exports.PostStockConversionDto = PostStockConversionDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PostStockConversionDto.prototype, "scvId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    (0, dtoDecorators_1.TrimmedString)(9),
    (0, class_validator_1.Matches)(ACC_YEAR, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' }),
    __metadata("design:type", String)
], PostStockConversionDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PostStockConversionDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PostStockConversionDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PostStockConversionDto.prototype, "confirmAboveLoss", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PostStockConversionDto.prototype, "confirmBelowCost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Post past SCV_COUNT_KG_OUTSIDE (a typed live kg outside the item\'s kg a bird).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PostStockConversionDto.prototype, "confirmKgPerCount", void 0);
class CancelStockConversionDto {
    scvId;
    accYear;
    companyId;
    branchId;
    reason;
}
exports.CancelStockConversionDto = CancelStockConversionDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], CancelStockConversionDto.prototype, "scvId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    (0, dtoDecorators_1.TrimmedString)(9),
    (0, class_validator_1.Matches)(ACC_YEAR, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' }),
    __metadata("design:type", String)
], CancelStockConversionDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], CancelStockConversionDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], CancelStockConversionDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, maxLength: 250 }),
    (0, dtoDecorators_1.NullableStringStrict)(250),
    __metadata("design:type", Object)
], CancelStockConversionDto.prototype, "reason", void 0);
class GetStockConversionQueryDto {
    companyId;
    branchId;
    accYear;
    scvId;
}
exports.GetStockConversionQueryDto = GetStockConversionQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], GetStockConversionQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], GetStockConversionQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    (0, dtoDecorators_1.TrimmedString)(9),
    (0, class_validator_1.Matches)(ACC_YEAR, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' }),
    __metadata("design:type", String)
], GetStockConversionQueryDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], GetStockConversionQueryDto.prototype, "scvId", void 0);
class StockCleaningQueryDto {
    companyId;
    branchId;
    accYear;
    docDate;
}
exports.StockCleaningQueryDto = StockCleaningQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StockCleaningQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], StockCleaningQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    (0, dtoDecorators_1.TrimmedString)(9),
    (0, class_validator_1.Matches)(ACC_YEAR, { message: 'accYear must be YYYY-YYYY, e.g. 2026-2027' }),
    __metadata("design:type", String)
], StockCleaningQueryDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-12-25' }),
    (0, dtoDecorators_1.TrimmedString)(10),
    (0, class_validator_1.Matches)(DAY, { message: 'docDate must be YYYY-MM-DD' }),
    __metadata("design:type", String)
], StockCleaningQueryDto.prototype, "docDate", void 0);
//# sourceMappingURL=save-stock-conversion.dto.js.map