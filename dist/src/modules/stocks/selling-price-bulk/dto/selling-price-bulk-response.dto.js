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
exports.SellingPriceScheduleCancelSuccessDto = exports.SellingPriceScheduleCancelDataDto = exports.SellingPriceScheduleSuccessDto = exports.SellingPriceScheduleRowDto = exports.SellingPriceSchedulePreviousDto = exports.SellingPriceSaveSuccessDto = exports.SellingPriceSaveDataDto = exports.SellingPriceSavedRowDto = exports.SellingPriceNoStockRowDto = exports.SellingPriceProblemDto = exports.SellingPriceBucketsSuccessDto = exports.SellingPriceBackSuccessDto = exports.SellingPriceBackDataDto = exports.SellingPriceNowPricedByDto = exports.SellingPriceLinesSuccessDto = exports.SellingPriceLinesDataDto = exports.SellingPriceLinesMetaDto = exports.SellingPriceGridLineRowDto = exports.SellingPriceLineRowDto = exports.SellingPriceLineLevelDto = exports.OtherBranchesStockCostDto = exports.SellingPriceListSuccessDto = exports.SellingPriceListDataDto = exports.SellingPriceListMetaDto = exports.SellingPriceRowDto = exports.SellingPriceLevelDto = exports.SellingPriceErrorResponseDto = exports.SellingPriceErrorFieldDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const selling_price_bulk_types_1 = require("../types/selling-price-bulk.types");
class SellingPriceErrorFieldDto {
    field;
    message;
}
exports.SellingPriceErrorFieldDto = SellingPriceErrorFieldDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'scope' }),
    __metadata("design:type", String)
], SellingPriceErrorFieldDto.prototype, "field", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Only an HQ user may save prices for all branches.' }),
    __metadata("design:type", String)
], SellingPriceErrorFieldDto.prototype, "message", void 0);
class SellingPriceErrorResponseDto {
    success;
    message;
    errors;
}
exports.SellingPriceErrorResponseDto = SellingPriceErrorResponseDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: false }),
    __metadata("design:type", Boolean)
], SellingPriceErrorResponseDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'These prices cannot be saved' }),
    __metadata("design:type", String)
], SellingPriceErrorResponseDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceErrorFieldDto, isArray: true }),
    __metadata("design:type", Array)
], SellingPriceErrorResponseDto.prototype, "errors", void 0);
class SellingPriceLevelDto {
    level;
    markupPerc;
    priceWot;
    price;
    marginPerc;
}
exports.SellingPriceLevelDto = SellingPriceLevelDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: selling_price_bulk_types_1.PRICE_LEVELS, example: 1 }),
    __metadata("design:type", Number)
], SellingPriceLevelDto.prototype, "level", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 18.5 }),
    __metadata("design:type", Number)
], SellingPriceLevelDto.prototype, "markupPerc", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 100 }),
    __metadata("design:type", Number)
], SellingPriceLevelDto.prototype, "priceWot", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 118 }),
    __metadata("design:type", Number)
], SellingPriceLevelDto.prototype, "price", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 15.25 }),
    __metadata("design:type", Number)
], SellingPriceLevelDto.prototype, "marginPerc", void 0);
class SellingPriceRowDto {
    lineNo;
    itemId;
    itemCode;
    barcode;
    itemName;
    uomId;
    unitName;
    stockQty;
    mrp;
    salePrice;
    maxPrice;
    priceSource;
    priceScope;
    bucketId;
    costRate;
    costWot;
    costBasis;
    minPrice;
    roundOff;
    taxPerc;
    inclTax;
    hasCess;
    levels;
}
exports.SellingPriceRowDto = SellingPriceRowDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1 }),
    __metadata("design:type", Number)
], SellingPriceRowDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], SellingPriceRowDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 'SALT-1KG' }),
    __metadata("design:type", Object)
], SellingPriceRowDto.prototype, "itemCode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        nullable: true,
        example: '8901234567890',
        description: 'item_default_barcode — display only, never sent back on save (notes 76).',
    }),
    __metadata("design:type", Object)
], SellingPriceRowDto.prototype, "barcode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Salt 1 Kg' }),
    __metadata("design:type", String)
], SellingPriceRowDto.prototype, "itemName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'item_unit_conversion.iuc_id' }),
    __metadata("design:type", String)
], SellingPriceRowDto.prototype, "uomId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: 'BOX' }),
    __metadata("design:type", Object)
], SellingPriceRowDto.prototype, "unitName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 42,
        description: "On hand at the branch for this bucket, in this row's own unit.",
    }),
    __metadata("design:type", Number)
], SellingPriceRowDto.prototype, "stockQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, example: 120 }),
    __metadata("design:type", Object)
], SellingPriceRowDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, example: 118 }),
    __metadata("design:type", Object)
], SellingPriceRowDto.prototype, "salePrice", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 40,
        description: "What the MRP column shows: the answering row's ipm_max_price — the bucket's MRP on a " +
            "BUCKET row, the headline's own MRP on a MASTER row. Display only; mrp is the identity " +
            'the save echoes.',
    }),
    __metadata("design:type", Number)
], SellingPriceRowDto.prototype, "maxPrice", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        enum: selling_price_bulk_types_1.PRICE_SOURCES,
        description: 'The Src chip renders from this and priceScope, never from a string the API drew. ' +
            'MASTER with mrp / salePrice set = this stock bucket has no row of its own yet; the ' +
            'headline prices it and Save creates the bucket row.',
    }),
    __metadata("design:type", String)
], SellingPriceRowDto.prototype, "priceSource", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: selling_price_bulk_types_1.PRICE_SCOPES,
        nullable: true,
        description: 'Null when no price row answers for this bucket yet.',
    }),
    __metadata("design:type", Object)
], SellingPriceRowDto.prototype, "priceScope", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        format: 'uuid',
        nullable: true,
        description: 'The item_price_master row (ipm_id) that answered — a bucket row on BUCKET, the headline ' +
            'on MASTER. NULL when no row prices this bucket yet.',
    }),
    __metadata("design:type", Object)
], SellingPriceRowDto.prototype, "bucketId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 95,
        description: "Cost of one of this row's unit, WITH GST: for an MRP-tracked item's MRP bucket, the inward " +
            "cost of that MRP's stock at the branch, weighted by what is on hand (notes 75); otherwise " +
            'the branch moving average — on both, costWot × (1 + the item’s GST %), 6 dp (2026-11-27, ' +
            'the line cost’s footing; the lots’ stored cost_rate is not read) — else the price row’s ' +
            'stored cost.',
    }),
    __metadata("design:type", Number)
], SellingPriceRowDto.prototype, "costRate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 85,
        description: 'costRate without tax, from the same source (the MRP stock, the branch average or the ' +
            'price row) — exact for an item with cess, unlike cost ÷ (1 + tax%) (notes 76).',
    }),
    __metadata("design:type", Number)
], SellingPriceRowDto.prototype, "costWot", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        enum: ['MRP', 'ITEM', 'PRICE_ROW'],
        nullable: true,
        description: 'Which figure costRate is: MRP = that MRP’s stock only ("Cost @ MRP 40"), ITEM = the item ' +
            'average at the branch, PRICE_ROW = the cost stored on the answering price row. Null = no cost.',
    }),
    __metadata("design:type", Object)
], SellingPriceRowDto.prototype, "costBasis", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 100 }),
    __metadata("design:type", Number)
], SellingPriceRowDto.prototype, "minPrice", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 0 }),
    __metadata("design:type", Number)
], SellingPriceRowDto.prototype, "roundOff", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 18,
        description: 'Resolved server-side as of today through item_tax_history, not by the client.',
    }),
    __metadata("design:type", Number)
], SellingPriceRowDto.prototype, "taxPerc", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], SellingPriceRowDto.prototype, "inclTax", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: false,
        description: "The item's tax rate carries a cess or an additional cess. The four-number panel is " +
            'approximate for it — tax_cess_per_unit is a per-unit amount, not a percentage of price, ' +
            'and neither cess is in taxPerc.',
    }),
    __metadata("design:type", Boolean)
], SellingPriceRowDto.prototype, "hasCess", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceLevelDto, isArray: true }),
    __metadata("design:type", Array)
], SellingPriceRowDto.prototype, "levels", void 0);
class SellingPriceListMetaDto {
    limit;
    offset;
    count;
}
exports.SellingPriceListMetaDto = SellingPriceListMetaDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 200 }),
    __metadata("design:type", Number)
], SellingPriceListMetaDto.prototype, "limit", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 0 }),
    __metadata("design:type", Number)
], SellingPriceListMetaDto.prototype, "offset", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 200 }),
    __metadata("design:type", Number)
], SellingPriceListMetaDto.prototype, "count", void 0);
class SellingPriceListDataDto {
    items;
    meta;
}
exports.SellingPriceListDataDto = SellingPriceListDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceRowDto, isArray: true }),
    __metadata("design:type", Array)
], SellingPriceListDataDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceListMetaDto }),
    __metadata("design:type", SellingPriceListMetaDto)
], SellingPriceListDataDto.prototype, "meta", void 0);
class SellingPriceListSuccessDto {
    success;
    message;
    data;
}
exports.SellingPriceListSuccessDto = SellingPriceListSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], SellingPriceListSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '200 rows loaded' }),
    __metadata("design:type", String)
], SellingPriceListSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceListDataDto }),
    __metadata("design:type", SellingPriceListDataDto)
], SellingPriceListSuccessDto.prototype, "data", void 0);
class OtherBranchesStockCostDto {
    low;
    high;
    lowBranch;
    highBranch;
    branches;
}
exports.OtherBranchesStockCostDto = OtherBranchesStockCostDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 448.5, description: 'The lowest other branch stock cost, WITH GST (as stockCost).' }),
    __metadata("design:type", Number)
], OtherBranchesStockCostDto.prototype, "low", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 470.4, description: 'The highest other branch stock cost, WITH GST (as stockCost).' }),
    __metadata("design:type", Number)
], OtherBranchesStockCostDto.prototype, "high", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Counter2' }),
    __metadata("design:type", String)
], OtherBranchesStockCostDto.prototype, "lowBranch", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Head Office' }),
    __metadata("design:type", String)
], OtherBranchesStockCostDto.prototype, "highBranch", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 2,
        description: 'How many other branches have a stock cost for the line.',
    }),
    __metadata("design:type", Number)
], OtherBranchesStockCostDto.prototype, "branches", void 0);
class SellingPriceLineLevelDto extends SellingPriceLevelDto {
    storedMarkupPerc;
}
exports.SellingPriceLineLevelDto = SellingPriceLineLevelDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: Number,
        nullable: true,
        example: 25,
        description: "The line's own ipm_price_x_markup_perc (the item card's typed %, kept by decision 20); " +
            'null on NO_PRICE / an unpriced headline.',
    }),
    __metadata("design:type", Object)
], SellingPriceLineLevelDto.prototype, "storedMarkupPerc", void 0);
class SellingPriceLineRowDto extends (0, swagger_1.OmitType)(SellingPriceRowDto, ['levels']) {
    levels;
    lineKind;
    lineCost;
    lineCostWot;
    stockCost;
    stockCostWot;
    stockCostBasis;
    otherBranchesStockCost;
    profitType;
    companyId;
    companyName;
    branchId;
    branchName;
    unitFactor;
    unitSlNo;
    isDefaultUnit;
    itemGroupName;
    taxName;
    trackPresetName;
    trackMrp;
    trackSalePrice;
    itemCompanyId;
    itemStockQty;
    itemStockUnit;
}
exports.SellingPriceLineRowDto = SellingPriceLineRowDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceLineLevelDto, isArray: true }),
    __metadata("design:type", Array)
], SellingPriceLineRowDto.prototype, "levels", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        enum: selling_price_bulk_types_1.PRICE_LINE_KINDS,
        description: 'HEADLINE = the unit\'s headline (the "other MRPs" line of an MRP item), always listed, ' +
            'bucketId null when unpriced · MRP / SOLD_AT = a line of that key in force at the branch ' +
            '· NO_PRICE = stock whose key has no line of its own (priced by the headline).',
    }),
    __metadata("design:type", String)
], SellingPriceLineRowDto.prototype, "lineKind", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: Number,
        nullable: true,
        example: 416,
        description: "The line's own ipm_cost_price (the last purchase cost); null on NO_PRICE / unpriced.",
    }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "lineCost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, example: 352.542373 }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "lineCostWot", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: Number,
        nullable: true,
        example: 452,
        description: "This MRP's landing cost (MRP / NO_PRICE at an MRP), else the branch average, × unitFactor, " +
            "WITH GST: stockCostWot × (1 + taxPerc ÷ 100), 6 dp — the footing of lineCost (2026-11-27). " +
            'Null when the branch has neither. Grey, never sent back.',
    }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "stockCost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: Number,
        nullable: true,
        description: 'The same stock cost WITHOUT GST (what the lots and the branch average carry).',
    }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "stockCostWot", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['MRP', 'ITEM'], nullable: true }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "stockCostBasis", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: OtherBranchesStockCostDto,
        nullable: true,
        description: 'Only on an All branches (CHAIN) line, when another branch reading it (stock on hand, no ' +
            'own line) has a stock cost; else null.',
    }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "otherBranchesStockCost", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'By %', description: 'ipm_profit_type; blank → "By User".' }),
    __metadata("design:type", String)
], SellingPriceLineRowDto.prototype, "profitType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        format: 'uuid',
        nullable: true,
        description: "The line's company; null = shared. A company-less line of the company's own item reads " +
            'as the company (the save updates it in place). NO_PRICE: the company asked for.',
    }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, example: 'Acme Foods' }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "companyName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        format: 'uuid',
        nullable: true,
        description: "The line's branch (a store's own line); null = All branches (and NO_PRICE).",
    }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, example: 'Acme CBE' }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "branchName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 12, description: 'iuc_to_base_factor' }),
    __metadata("design:type", Number)
], SellingPriceLineRowDto.prototype, "unitFactor", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1, description: 'iuc_unit_slno' }),
    __metadata("design:type", Number)
], SellingPriceLineRowDto.prototype, "unitSlNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: true, description: 'iuc_is_default_unit' }),
    __metadata("design:type", Boolean)
], SellingPriceLineRowDto.prototype, "isDefaultUnit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, example: 'Edible Oil' }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "itemGroupName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, example: 'GST 5%' }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "taxName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        nullable: true,
        description: "The effective stock track preset's name (own, else the group's).",
    }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "trackPresetName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: false }),
    __metadata("design:type", Boolean)
], SellingPriceLineRowDto.prototype, "trackMrp", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: false }),
    __metadata("design:type", Boolean)
], SellingPriceLineRowDto.prototype, "trackSalePrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "itemCompanyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 14,
        description: "The item's saleable stock at the branch, in itemStockUnit (default unit, else base).",
    }),
    __metadata("design:type", Number)
], SellingPriceLineRowDto.prototype, "itemStockQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, example: 'BOX' }),
    __metadata("design:type", Object)
], SellingPriceLineRowDto.prototype, "itemStockUnit", void 0);
class SellingPriceGridLineRowDto extends SellingPriceLineRowDto {
    recipeCostWot;
    recipeCost;
    recipeText;
    recipeMissing;
}
exports.SellingPriceGridLineRowDto = SellingPriceGridLineRowDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: Number,
        nullable: true,
        example: 21.002,
        description: "Made from (RP13): the item's recipe cost w/o GST (recipe-cost.rules.ts: each first-choice " +
            "input's line cost × qty per 1 × (1 + allowed loss %), + packing) × this line's unitFactor, " +
            '6 dp, at this branch. null: no recipe, or an input without a line cost (recipeMissing).',
    }),
    __metadata("design:type", Object)
], SellingPriceGridLineRowDto.prototype, "recipeCostWot", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: Number,
        nullable: true,
        example: 22.0521,
        description: 'recipeCostWot with GST: stockCostWithGst(recipeCostWot, taxPerc), 6 dp.',
    }),
    __metadata("design:type", Object)
], SellingPriceGridLineRowDto.prototype, "recipeCost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        nullable: true,
        example: 'SUGAR 0.500 kg × 40.40 + 1 % + packing 0.60',
        description: 'The recipe in words, per 1 base unit; null without a recipe.',
    }),
    __metadata("design:type", Object)
], SellingPriceGridLineRowDto.prototype, "recipeText", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        nullable: true,
        description: 'The first-choice input with no line cost (its name), when recipeCostWot is null for it.',
    }),
    __metadata("design:type", Object)
], SellingPriceGridLineRowDto.prototype, "recipeMissing", void 0);
class SellingPriceLinesMetaDto {
    limit;
    offset;
    count;
    lines;
}
exports.SellingPriceLinesMetaDto = SellingPriceLinesMetaDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 200, description: 'ITEMS per page.' }),
    __metadata("design:type", Number)
], SellingPriceLinesMetaDto.prototype, "limit", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 0, description: 'In ITEMS.' }),
    __metadata("design:type", Number)
], SellingPriceLinesMetaDto.prototype, "offset", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 4, description: 'Items on this page.' }),
    __metadata("design:type", Number)
], SellingPriceLinesMetaDto.prototype, "count", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 12, description: 'Lines on this page.' }),
    __metadata("design:type", Number)
], SellingPriceLinesMetaDto.prototype, "lines", void 0);
class SellingPriceLinesDataDto {
    items;
    meta;
}
exports.SellingPriceLinesDataDto = SellingPriceLinesDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceGridLineRowDto, isArray: true }),
    __metadata("design:type", Array)
], SellingPriceLinesDataDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceLinesMetaDto }),
    __metadata("design:type", SellingPriceLinesMetaDto)
], SellingPriceLinesDataDto.prototype, "meta", void 0);
class SellingPriceLinesSuccessDto {
    success;
    message;
    data;
}
exports.SellingPriceLinesSuccessDto = SellingPriceLinesSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], SellingPriceLinesSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '4 items, 12 lines loaded' }),
    __metadata("design:type", String)
], SellingPriceLinesSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceLinesDataDto }),
    __metadata("design:type", SellingPriceLinesDataDto)
], SellingPriceLinesSuccessDto.prototype, "data", void 0);
class SellingPriceNowPricedByDto {
    lineKind;
    branchId;
    ipmId;
    prices;
}
exports.SellingPriceNowPricedByDto = SellingPriceNowPricedByDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: selling_price_bulk_types_1.PRICE_LINE_KINDS }),
    __metadata("design:type", String)
], SellingPriceNowPricedByDto.prototype, "lineKind", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        format: 'uuid',
        nullable: true,
        description: 'null = All branches.',
    }),
    __metadata("design:type", Object)
], SellingPriceNowPricedByDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], SellingPriceNowPricedByDto.prototype, "ipmId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: Number, isArray: true, example: [505, 530, 0, 0] }),
    __metadata("design:type", Array)
], SellingPriceNowPricedByDto.prototype, "prices", void 0);
class SellingPriceBackDataDto {
    removed;
    removedIds;
    nowPricedBy;
}
exports.SellingPriceBackDataDto = SellingPriceBackDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 2 }),
    __metadata("design:type", Number)
], SellingPriceBackDataDto.prototype, "removed", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: String, isArray: true, format: 'uuid' }),
    __metadata("design:type", Array)
], SellingPriceBackDataDto.prototype, "removedIds", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceNowPricedByDto }),
    __metadata("design:type", SellingPriceNowPricedByDto)
], SellingPriceBackDataDto.prototype, "nowPricedBy", void 0);
class SellingPriceBackSuccessDto {
    success;
    message;
    data;
}
exports.SellingPriceBackSuccessDto = SellingPriceBackSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], SellingPriceBackSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: '2 own price lines removed — the branch reads the All branches price again',
    }),
    __metadata("design:type", String)
], SellingPriceBackSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceBackDataDto }),
    __metadata("design:type", SellingPriceBackDataDto)
], SellingPriceBackSuccessDto.prototype, "data", void 0);
class SellingPriceBucketsSuccessDto {
    success;
    message;
    data;
}
exports.SellingPriceBucketsSuccessDto = SellingPriceBucketsSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], SellingPriceBucketsSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '4 price rows found' }),
    __metadata("design:type", String)
], SellingPriceBucketsSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceRowDto, isArray: true }),
    __metadata("design:type", Array)
], SellingPriceBucketsSuccessDto.prototype, "data", void 0);
class SellingPriceProblemDto {
    lineNo;
    itemId;
    itemCode;
    itemName;
    uomId;
    bucketId;
    level;
    verdict;
    message;
    code;
    rule;
    cost;
    lineCost;
    stockCost;
    branchId;
    branchName;
    params;
    user;
}
exports.SellingPriceProblemDto = SellingPriceProblemDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 3 }),
    __metadata("design:type", Number)
], SellingPriceProblemDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], SellingPriceProblemDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], SellingPriceProblemDto.prototype, "itemCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], SellingPriceProblemDto.prototype, "itemName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], SellingPriceProblemDto.prototype, "uomId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], SellingPriceProblemDto.prototype, "bucketId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, enum: selling_price_bulk_types_1.PRICE_LEVELS, nullable: true }),
    __metadata("design:type", Object)
], SellingPriceProblemDto.prototype, "level", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: selling_price_bulk_types_1.PRICE_VERDICTS }),
    __metadata("design:type", String)
], SellingPriceProblemDto.prototype, "verdict", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Retail Price 92.00 is below the cost of 95.00.' }),
    __metadata("design:type", String)
], SellingPriceProblemDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 'STOCK_PRICE_BELOW_COST' }),
    __metadata("design:type", String)
], SellingPriceProblemDto.prototype, "code", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: selling_price_bulk_types_1.BELOW_COST_RULES,
        description: 'P1 (A3 option C) BELOW_COST: LINE_COST / STOCK_COST name the higher cost when both are ' +
            "known; BRANCHES = another branch's stock cost (branchId / branchName). Absent = one cost.",
    }),
    __metadata("design:type", String)
], SellingPriceProblemDto.prototype, "rule", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: 500, description: 'The cost judged against.' }),
    __metadata("design:type", Number)
], SellingPriceProblemDto.prototype, "cost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true }),
    __metadata("design:type", Object)
], SellingPriceProblemDto.prototype, "lineCost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true }),
    __metadata("design:type", Object)
], SellingPriceProblemDto.prototype, "stockCost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, format: 'uuid', nullable: true }),
    __metadata("design:type", Object)
], SellingPriceProblemDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], SellingPriceProblemDto.prototype, "branchName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: 'object',
        additionalProperties: true,
        description: 'level, price, cost, lineCost, stockCost, branch, unit, mrp, item, n.',
    }),
    __metadata("design:type", Object)
], SellingPriceProblemDto.prototype, "params", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: 'object',
        additionalProperties: true,
        description: 'Notes 120 — {title, line, todo}, the plain words of code + rule.',
    }),
    __metadata("design:type", Object)
], SellingPriceProblemDto.prototype, "user", void 0);
class SellingPriceNoStockRowDto {
    bucketId;
    itemId;
    itemCode;
    itemName;
    uomId;
    unitName;
    mrp;
    salePrice;
}
exports.SellingPriceNoStockRowDto = SellingPriceNoStockRowDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], SellingPriceNoStockRowDto.prototype, "bucketId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], SellingPriceNoStockRowDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], SellingPriceNoStockRowDto.prototype, "itemCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], SellingPriceNoStockRowDto.prototype, "itemName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], SellingPriceNoStockRowDto.prototype, "uomId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    __metadata("design:type", Object)
], SellingPriceNoStockRowDto.prototype, "unitName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true }),
    __metadata("design:type", Object)
], SellingPriceNoStockRowDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true }),
    __metadata("design:type", Object)
], SellingPriceNoStockRowDto.prototype, "salePrice", void 0);
class SellingPriceSavedRowDto {
    lineNo;
    bucketId;
    scheduled;
    effectiveFrom;
    effectiveTo;
    costRate;
    costWot;
    costBasis;
}
exports.SellingPriceSavedRowDto = SellingPriceSavedRowDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 3 }),
    __metadata("design:type", Number)
], SellingPriceSavedRowDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        format: 'uuid',
        description: 'The item_price_master row written — for a split, the NEW row.',
    }),
    __metadata("design:type", String)
], SellingPriceSavedRowDto.prototype, "bucketId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: true,
        description: 'True when the row starts after today: scheduled, not yet on the shelf.',
    }),
    __metadata("design:type", Boolean)
], SellingPriceSavedRowDto.prototype, "scheduled", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'date', example: '2026-10-23' }),
    __metadata("design:type", String)
], SellingPriceSavedRowDto.prototype, "effectiveFrom", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'date', example: '9999-12-31' }),
    __metadata("design:type", String)
], SellingPriceSavedRowDto.prototype, "effectiveTo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 1385,
        description: "Notes 147 B — the cost to show now, by the grid rule: this MRP's stock, else the " +
            "item's average (each costWot × (1 + GST %), 2026-11-27), else the price row's own (a " +
            'keyed costPrice shows here only while the item has no stock). One of this unit, tax inclusive.',
    }),
    __metadata("design:type", Number)
], SellingPriceSavedRowDto.prototype, "costRate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1173.728814 }),
    __metadata("design:type", Number)
], SellingPriceSavedRowDto.prototype, "costWot", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: selling_price_bulk_types_1.COST_BASES, nullable: true, example: 'PRICE_ROW' }),
    __metadata("design:type", Object)
], SellingPriceSavedRowDto.prototype, "costBasis", void 0);
class SellingPriceSaveDataDto {
    saved;
    effectiveFrom;
    rows;
    masterRowsSaved;
    noStock;
    needsConfirm;
    problems;
    belowCostPolicy;
}
exports.SellingPriceSaveDataDto = SellingPriceSaveDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 12,
        description: 'item_price_master rows written — S2 and S3 together, buckets and headlines alike.',
    }),
    __metadata("design:type", Number)
], SellingPriceSaveDataDto.prototype, "saved", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        format: 'date',
        example: '2026-10-23',
        description: "Notes 140 A — the day the prices start: the body's effectiveFrom, else today.",
    }),
    __metadata("design:type", String)
], SellingPriceSaveDataDto.prototype, "effectiveFrom", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: SellingPriceSavedRowDto,
        isArray: true,
        description: 'Notes 140 A — per row written, in the order sent. Empty on needsConfirm.',
    }),
    __metadata("design:type", Array)
], SellingPriceSaveDataDto.prototype, "rows", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 0,
        deprecated: true,
        description: 'ALWAYS 0. The headline fan-out is gone (one price table); kept for one release so a ' +
            'client built against the frozen DTO does not break.',
    }),
    __metadata("design:type", Number)
], SellingPriceSaveDataDto.prototype, "masterRowsSaved", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceNoStockRowDto, isArray: true }),
    __metadata("design:type", Array)
], SellingPriceSaveDataDto.prototype, "noStock", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: false,
        description: 'True means NOTHING was written and the client must re-post with confirmed: true.',
    }),
    __metadata("design:type", Boolean)
], SellingPriceSaveDataDto.prototype, "needsConfirm", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceProblemDto, isArray: true }),
    __metadata("design:type", Array)
], SellingPriceSaveDataDto.prototype, "problems", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: selling_price_bulk_types_1.BELOW_COST_POLICIES, example: 'warning' }),
    __metadata("design:type", String)
], SellingPriceSaveDataDto.prototype, "belowCostPolicy", void 0);
class SellingPriceSaveSuccessDto {
    success;
    message;
    data;
}
exports.SellingPriceSaveSuccessDto = SellingPriceSaveSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], SellingPriceSaveSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: '12 buckets saved · 2 have no stock on hand — the price applies when stock arrives.',
        description: 'NEVER a plain "Saved" when noStock is non-empty. That was legacy fault #2, and the ' +
            'message is built from the same numbers the client can see in data.',
    }),
    __metadata("design:type", String)
], SellingPriceSaveSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceSaveDataDto }),
    __metadata("design:type", SellingPriceSaveDataDto)
], SellingPriceSaveSuccessDto.prototype, "data", void 0);
class SellingPriceSchedulePreviousDto {
    bucketId;
    priceScope;
    levels;
}
exports.SellingPriceSchedulePreviousDto = SellingPriceSchedulePreviousDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        format: 'uuid',
        nullable: true,
        description: 'The row of the same key ending the day before, else the row that priced the bucket ' +
            'at this branch that day.',
    }),
    __metadata("design:type", Object)
], SellingPriceSchedulePreviousDto.prototype, "bucketId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: selling_price_bulk_types_1.PRICE_SCOPES, nullable: true }),
    __metadata("design:type", Object)
], SellingPriceSchedulePreviousDto.prototype, "priceScope", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceLevelDto, isArray: true }),
    __metadata("design:type", Array)
], SellingPriceSchedulePreviousDto.prototype, "levels", void 0);
class SellingPriceScheduleRowDto extends SellingPriceRowDto {
    effectiveFrom;
    effectiveTo;
    previous;
}
exports.SellingPriceScheduleRowDto = SellingPriceScheduleRowDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'date', example: '2026-10-23' }),
    __metadata("design:type", String)
], SellingPriceScheduleRowDto.prototype, "effectiveFrom", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'date', example: '9999-12-31' }),
    __metadata("design:type", String)
], SellingPriceScheduleRowDto.prototype, "effectiveTo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: SellingPriceSchedulePreviousDto,
        nullable: true,
        description: 'Null when nothing priced the bucket the day before.',
    }),
    __metadata("design:type", Object)
], SellingPriceScheduleRowDto.prototype, "previous", void 0);
class SellingPriceScheduleSuccessDto {
    success;
    message;
    data;
}
exports.SellingPriceScheduleSuccessDto = SellingPriceScheduleSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], SellingPriceScheduleSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2 scheduled prices found' }),
    __metadata("design:type", String)
], SellingPriceScheduleSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceScheduleRowDto, isArray: true }),
    __metadata("design:type", Array)
], SellingPriceScheduleSuccessDto.prototype, "data", void 0);
class SellingPriceScheduleCancelDataDto {
    bucketId;
    restoredId;
    restoredTo;
}
exports.SellingPriceScheduleCancelDataDto = SellingPriceScheduleCancelDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'The scheduled row, now deleted.' }),
    __metadata("design:type", String)
], SellingPriceScheduleCancelDataDto.prototype, "bucketId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        format: 'uuid',
        nullable: true,
        description: "The row before it, now running to the cancelled row's end.",
    }),
    __metadata("design:type", Object)
], SellingPriceScheduleCancelDataDto.prototype, "restoredId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, format: 'date', nullable: true, example: '9999-12-31' }),
    __metadata("design:type", Object)
], SellingPriceScheduleCancelDataDto.prototype, "restoredTo", void 0);
class SellingPriceScheduleCancelSuccessDto {
    success;
    message;
    data;
}
exports.SellingPriceScheduleCancelSuccessDto = SellingPriceScheduleCancelSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], SellingPriceScheduleCancelSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'Scheduled price cancelled' }),
    __metadata("design:type", String)
], SellingPriceScheduleCancelSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: SellingPriceScheduleCancelDataDto }),
    __metadata("design:type", SellingPriceScheduleCancelDataDto)
], SellingPriceScheduleCancelSuccessDto.prototype, "data", void 0);
//# sourceMappingURL=selling-price-bulk-response.dto.js.map