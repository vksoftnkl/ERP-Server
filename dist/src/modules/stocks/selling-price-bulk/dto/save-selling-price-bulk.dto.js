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
exports.SaveSellingPriceBulkDto = exports.SaveFromPurchaseDto = exports.SaveSellingPriceRowDto = exports.SaveSellingPriceLevelStrictDto = exports.SaveSellingPriceLevelDto = exports.SELLING_PROFIT_TYPES = exports.MAX_SAVE_ROWS = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
const selling_price_bulk_types_1 = require("../types/selling-price-bulk.types");
exports.MAX_SAVE_ROWS = 1000;
exports.SELLING_PROFIT_TYPES = ['By %', 'By Rs', 'By User'];
class SaveSellingPriceLevelDto {
    level;
    price;
    priceWot;
    markupPerc;
}
exports.SaveSellingPriceLevelDto = SaveSellingPriceLevelDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        enum: selling_price_bulk_types_1.PRICE_LEVELS,
        description: 'Price level ordinal 1-4, mapping onto item_price_master ipm_sales_price_a..d. ' +
            'The NAMES come from inventory.item_price_levels; no user-facing text says "A".',
    }),
    (0, dtoDecorators_1.RequiredInteger)(1, 4),
    __metadata("design:type", Number)
], SaveSellingPriceLevelDto.prototype, "level", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: Number,
        nullable: true,
        example: 118,
        description: 'The shelf price, inclusive of tax. AUTHORITATIVE — the server recomputes priceWot ' +
            'and markupPerc from it and ignores whatever those two arrive as. Send it on every level ' +
            'sent: CSP test fixes S1 (owner 2026-12-03) — absent, null, blank or ≤ 0 is a 422 ' +
            'STOCK_PRICE_ZERO (field rows.<lineNo>.levels.<level>.price; nothing is written), never ' +
            'a 400 and never a silent "keep the old price". A level the user did not price is not sent ' +
            'at all. Qty-wise Prices (menu 244) validates its own levels (≥ 0, 0 = unpriced).',
    }),
    (0, dtoDecorators_1.NullableNumber)(),
    __metadata("design:type", Object)
], SaveSellingPriceLevelDto.prototype, "price", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        example: 100,
        description: 'Accepted and DISCARDED. Recomputed from price and the resolved tax %. See §5.1.',
    }),
    (0, dtoDecorators_1.OptionalNumber)(),
    __metadata("design:type", Number)
], SaveSellingPriceLevelDto.prototype, "priceWot", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        example: 18,
        description: 'Accepted and DISCARDED. Recomputed from price and the row cost. See §5.1.',
    }),
    (0, dtoDecorators_1.OptionalNumber)(),
    __metadata("design:type", Number)
], SaveSellingPriceLevelDto.prototype, "markupPerc", void 0);
class SaveSellingPriceLevelStrictDto extends (0, swagger_1.OmitType)(SaveSellingPriceLevelDto, ['price']) {
    price;
}
exports.SaveSellingPriceLevelStrictDto = SaveSellingPriceLevelStrictDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 118,
        description: 'The shelf price, inclusive of tax, ≥ 0 (0 = the level is not priced). AUTHORITATIVE — ' +
            'priceWot and markupPerc are recomputed from it.',
    }),
    (0, dtoDecorators_1.RequiredNumber)(0),
    __metadata("design:type", Number)
], SaveSellingPriceLevelStrictDto.prototype, "price", void 0);
class SaveSellingPriceRowDto {
    lineNo;
    itemId;
    uomId;
    bucketId;
    priceScope;
    mrp;
    salePrice;
    levels;
    costPrice;
    minPrice;
    roundOff;
    profitType;
    scope;
    isNew;
    maxPrice;
}
exports.SaveSellingPriceRowDto = SaveSellingPriceRowDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: 0,
        description: 'The grid line this row came from. Echoed back on every problem so the client can highlight it.',
    }),
    (0, dtoDecorators_1.OptionalInteger)(0),
    __metadata("design:type", Number)
], SaveSellingPriceRowDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], SaveSellingPriceRowDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        format: 'uuid',
        description: 'inventory.item_unit_conversion.iuc_id — NOT item_unit_master.unit_id. Same convention ' +
            'as the stock voucher lines, and the same trap: the foreign key catches a unit_id only ' +
            'after forty rows have been typed.',
    }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], SaveSellingPriceRowDto.prototype, "uomId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        format: 'uuid',
        nullable: true,
        description: 'The price row (ipm_id) loaded into this row, when it had one. Informational: the save ' +
            'finds the row to write by item, unit, bucket and target scope — never by this id — so ' +
            'a CHAIN-sourced id saved at This branch still creates the override.',
    }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveSellingPriceRowDto.prototype, "bucketId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: selling_price_bulk_types_1.PRICE_SCOPES,
        nullable: true,
        description: 'The priceScope this row was LOADED with, echoed back unchanged. Together with the ' +
            'header scope it is the whole of §5.5 — a CHAIN-sourced row saved at This branch ' +
            'creates an override, the same row saved at All branches moves the chain. Absent means ' +
            'the row carries no price yet, and the header scope decides alone.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(selling_price_bulk_types_1.PRICE_SCOPES),
    __metadata("design:type", Object)
], SaveSellingPriceRowDto.prototype, "priceScope", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: Number,
        nullable: true,
        description: "Bucket dimension, echoed back from the load. Never edited here. Blanked by the item's " +
            'stock track policy on save: an MRP the policy does not track makes this the headline row.',
    }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], SaveSellingPriceRowDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: Number,
        nullable: true,
        description: 'Identity dimension, echoed back from the load.',
    }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], SaveSellingPriceRowDto.prototype, "salePrice", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: SaveSellingPriceLevelDto,
        isArray: true,
        description: 'The levels with a price. CSP test fixes S1 (owner 2026-12-03, Q2) — an empty list is a ' +
            '422 STOCK_PRICE_NO_LEVELS (field rows.<lineNo>.levels), no longer the plain 400.',
    }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => SaveSellingPriceLevelDto),
    __metadata("design:type", Array)
], SaveSellingPriceRowDto.prototype, "levels", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: Number,
        nullable: true,
        example: 1385,
        description: "Notes 147 B — the PRICE ROW's own cost for one of this unit, tax inclusive, as keyed in " +
            'the quick rate popup or the item card. Written to ipm_cost_price, with ipm_cost_wot = ' +
            'costPrice ÷ (1 + tax %), in the same save and writer (the Price Change Log records it); ' +
            "the row's markups and the below-cost check use it. It is not the stock's moving average, " +
            'which keeps coming from inward and is what costRate shows while the item has stock ' +
            '(costBasis says which). Absent or null: unchanged — the cost the grid showed, as before.',
    }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], SaveSellingPriceRowDto.prototype, "costPrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], SaveSellingPriceRowDto.prototype, "minPrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true }),
    (0, dtoDecorators_1.NullableNumber)(),
    __metadata("design:type", Object)
], SaveSellingPriceRowDto.prototype, "roundOff", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: exports.SELLING_PROFIT_TYPES,
        nullable: true,
        description: "Plan 2026-11-05 §4.6 item 2 — the unit's Rule (ipm_profit_type), when it changed. Absent " +
            "or null: the row keeps its own (an update) or copies the headline's (a new row). Menu 30 " +
            'and Quick Rate send none.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(exports.SELLING_PROFIT_TYPES),
    __metadata("design:type", Object)
], SaveSellingPriceRowDto.prototype, "profitType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: selling_price_bulk_types_1.PRICE_SCOPES,
        nullable: true,
        description: "Change Selling Price P1 (plan 2026-11-23 §4.6) — THIS line's scope, decided per line by " +
            'menu 30: CHAIN = the All branches line (head office), BRANCH = the branch on screen. ' +
            "Absent or null: the body's scope (default BRANCH), as before. CHAIN from a caller who is " +
            'not head office is a 403 STOCK_PRICE_CHAIN_HQ_ONLY (field rows.<lineNo>.scope), never a ' +
            "silent downgrade. With priceScope it is §5.5's table, per line.",
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(selling_price_bulk_types_1.PRICE_SCOPES),
    __metadata("design:type", Object)
], SaveSellingPriceRowDto.prototype, "scope", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: false,
        description: 'P1 §4.8 — a + Line (Ctrl+D) line: a NEW key at its scope. A live line of the same item, ' +
            'unit and MRP / sale price already at the target scope on the day is a 422 ' +
            'STOCK_PRICE_LINE_EXISTS (params unit, mrp, branch, n; existingIpmId names the line). ' +
            'An MRP of 0 on an MRP-tracked item is still STOCK_PRICE_BUCKET_MRP_ZERO.',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveSellingPriceRowDto.prototype, "isNew", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: Number,
        nullable: true,
        example: 4600,
        description: 'Plan 2026-11-05 §4.6 item 2 — a typed MRP (ipm_max_price) for a HEADLINE row only (no ' +
            'bucket after the policy blanks it): S2 stores it, S3 / a split start from it. Ignored on a ' +
            "bucket row, whose MRP is its bucket's. Qty-wise Prices sends it on Plain-stock items only. " +
            'Absent or null: unchanged.',
    }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], SaveSellingPriceRowDto.prototype, "maxPrice", void 0);
class SaveFromPurchaseDto {
    piId;
    accYear;
}
exports.SaveFromPurchaseDto = SaveFromPurchaseDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'purchase.pur_invoice.pi_id of the POSTED bill the view was opened from.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], SaveFromPurchaseDto.prototype, "piId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027', description: "The bill's acc year (pi_acc_year)." }),
    (0, class_validator_1.Matches)(/^\d{4}-\d{4}$/, { message: 'fromPurchase.accYear must look like 2026-2027' }),
    __metadata("design:type", String)
], SaveFromPurchaseDto.prototype, "accYear", void 0);
class SaveSellingPriceBulkDto {
    companyId;
    branchId;
    scope;
    confirmed;
    effectiveFrom;
    rows;
    userId;
    originMenuId;
    fromPurchase;
}
exports.SaveSellingPriceBulkDto = SaveSellingPriceBulkDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], SaveSellingPriceBulkDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], SaveSellingPriceBulkDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: selling_price_bulk_types_1.PRICE_SCOPES,
        default: 'BRANCH',
        description: 'The old header radio, now the DEFAULT for rows that send no scope of their own ' +
            '(rows[].scope, P1 §4.6). BRANCH = This branch, CHAIN = All branches. It is not a filter on ' +
            'what was displayed: it decides which row S1 looks for, and therefore whether the save ' +
            'updates a row or creates one. CHAIN from a non-HQ caller is a 403, never a silent ' +
            'downgrade to BRANCH. Absent: BRANCH (menu 244 and older callers).',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(selling_price_bulk_types_1.PRICE_SCOPES),
    __metadata("design:type", Object)
], SaveSellingPriceBulkDto.prototype, "scope", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: false,
        description: 'The below-cost round trip (§5.3). Suppresses the BELOW_COST verdict ONLY, and only when ' +
            'inventory.below_cost_price resolves to "warning". Above-MRP and below-min still abort, ' +
            'and Q26 is re-run on the confirmed post because cost moves when a purchase posts.',
    }),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveSellingPriceBulkDto.prototype, "confirmed", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        format: 'date',
        example: '2026-10-23',
        description: 'Notes 140 A — the day the new prices start, YYYY-MM-DD. Absent or today: the row in ' +
            "force today is updated, as always. A later day leaves today's price alone: the row in " +
            'force on that day is split (it ends the day before, a new row carries the new prices ' +
            'from that day to its old end), or updated in place when it already starts that day, or ' +
            'a new row is inserted from that day when the bucket has none. Bills dated on or after ' +
            'it pick the new row up by themselves. Before today is a 400 STOCK_PRICE_FROM_IN_PAST, ' +
            'more than a year ahead a 400 STOCK_PRICE_FROM_TOO_FAR. The MRP, minimum and cost checks ' +
            'judge the row as it will stand on that day.',
    }),
    (0, dtoDecorators_1.OptionalDateString)(),
    (0, class_validator_1.Matches)(/^\d{4}-\d{2}-\d{2}$/, { message: 'effectiveFrom must be a date, YYYY-MM-DD' }),
    __metadata("design:type", String)
], SaveSellingPriceBulkDto.prototype, "effectiveFrom", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: SaveSellingPriceRowDto,
        isArray: true,
        description: 'CHANGED rows only. The client knows which are dirty; the API must not have to diff four hundred rows to find twelve.',
    }),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayNotEmpty)(),
    (0, class_validator_1.ArrayMaxSize)(exports.MAX_SAVE_ROWS),
    (0, class_validator_1.ValidateNested)({ each: true }),
    (0, class_transformer_1.Type)(() => SaveSellingPriceRowDto),
    __metadata("design:type", Array)
], SaveSellingPriceBulkDto.prototype, "rows", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], SaveSellingPriceBulkDto.prototype, "userId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        example: 12,
        description: 'The quick rate popup (plan 2026-10-23 §3.3): the menu of the screen it was opened from — ' +
            '12 Sale Bill, 14 Quotation, 11 Sales Order, 182 DC, 29 the item list. The price log ' +
            'files the change under its source as always (CHANGE_SELLING_PRICE, menu 30) and adds ' +
            '"via <menu name> (menu N)" to its reason, so a rate changed during billing can be told ' +
            'apart. Omit on menu 30 itself.',
    }),
    (0, dtoDecorators_1.OptionalInteger)(1),
    __metadata("design:type", Number)
], SaveSellingPriceBulkDto.prototype, "originMenuId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: SaveFromPurchaseDto,
        description: 'Change Selling Price P2 (plan 2026-11-24 §7.3) — a save from menu 30 opened after a purchase ' +
            '(GET /stock/price-bulk/purchase-lines). After P1\'s checks: the bill must be POSTED at this ' +
            'company and branch (404 STOCK_PRICE_BILL_NOT_FOUND / 422 STOCK_PRICE_BILL_NOT_POSTED); in the ' +
            "transaction, after S1 locks the rows, a row of the bill's item and key that a LATER posted bill " +
            'bought refuses the save (409 STOCK_PRICE_LATER_PURCHASE, field rows.<n>, params bill / date / ' +
            'item / unit / cost) — nothing is written. Every row is logged "From purchase PI-… (dd-MM-yyyy)", ' +
            'and one PRICES_REVIEWED step goes on the bill when a row is written. The confirm round trip ' +
            '(needsConfirm → confirmed: true) re-sends it. Absent: P1 exactly.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => SaveFromPurchaseDto),
    __metadata("design:type", SaveFromPurchaseDto)
], SaveSellingPriceBulkDto.prototype, "fromPurchase", void 0);
//# sourceMappingURL=save-selling-price-bulk.dto.js.map