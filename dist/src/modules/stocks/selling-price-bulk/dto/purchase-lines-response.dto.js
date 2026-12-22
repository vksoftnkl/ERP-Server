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
exports.PurchaseViewSuccessDto = exports.PurchaseViewDataDto = exports.PurchaseViewMetaDto = exports.PurchaseViewBillDto = exports.PurchaseViewRowDto = exports.FromBillDto = exports.FromBillChangeDto = exports.FromBillLaterBillDto = exports.FromBillChainDto = exports.FromBillProposalDto = exports.FromBillLevelDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const selling_price_bulk_response_dto_1 = require("./selling-price-bulk-response.dto");
class FromBillLevelDto {
    level;
    price;
    from;
}
exports.FromBillLevelDto = FromBillLevelDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: [1, 2, 3, 4] }),
    __metadata("design:type", Number)
], FromBillLevelDto.prototype, "level", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1628 }),
    __metadata("design:type", Number)
], FromBillLevelDto.prototype, "price", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['BILL', 'RULE', 'KEPT'], description: 'BILL typed on the bill · RULE the Profit Type · KEPT unchanged (By User, a 0 level, first cost, a sold-at level).' }),
    __metadata("design:type", String)
], FromBillLevelDto.prototype, "from", void 0);
class FromBillProposalDto {
    cost;
    costWot;
    levels;
    minPrice;
    maxPrice;
}
exports.FromBillProposalDto = FromBillProposalDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1415.631, description: 'The new cost of ONE of the row\'s unit, with GST (6 dp).' }),
    __metadata("design:type", Number)
], FromBillProposalDto.prototype, "cost", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1348.22 }),
    __metadata("design:type", Number)
], FromBillProposalDto.prototype, "costWot", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: FromBillLevelDto, isArray: true, description: 'Levels 1–4, always all four.' }),
    __metadata("design:type", Array)
], FromBillProposalDto.prototype, "levels", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: "The bill's MSP (bought unit) when it changes the stored one, else null." }),
    __metadata("design:type", Object)
], FromBillProposalDto.prototype, "minPrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, description: "Q11 — a plain item's bought-unit line takes the bill's MRP; else null." }),
    __metadata("design:type", Object)
], FromBillProposalDto.prototype, "maxPrice", void 0);
class FromBillChainDto {
    uomId;
    unitName;
    factor;
    way;
}
exports.FromBillChainDto = FromBillChainDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], FromBillChainDto.prototype, "uomId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, example: 'BOX' }),
    __metadata("design:type", Object)
], FromBillChainDto.prototype, "unitName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 12, description: '"BOX ÷ 12" (SMALLER) or "PCS × 24" (BIGGER).' }),
    __metadata("design:type", Number)
], FromBillChainDto.prototype, "factor", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['SMALLER', 'BIGGER'] }),
    __metadata("design:type", String)
], FromBillChainDto.prototype, "way", void 0);
class FromBillLaterBillDto {
    piId;
    accYear;
    refno;
    docDate;
    branchName;
    cost;
}
exports.FromBillLaterBillDto = FromBillLaterBillDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], FromBillLaterBillDto.prototype, "piId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], FromBillLaterBillDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'PUR/2026-2027/D8/00131' }),
    __metadata("design:type", String)
], FromBillLaterBillDto.prototype, "refno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-11-15' }),
    __metadata("design:type", String)
], FromBillLaterBillDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], FromBillLaterBillDto.prototype, "branchName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 470, description: "That bill's landing cost of one of this row's unit, with GST." }),
    __metadata("design:type", Number)
], FromBillLaterBillDto.prototype, "cost", void 0);
class FromBillChangeDto {
    at;
    who;
    source;
}
exports.FromBillChangeDto = FromBillChangeDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-11-25T10:20:00+05:30', description: 'When the line was changed (ISO, +05:30).' }),
    __metadata("design:type", String)
], FromBillChangeDto.prototype, "at", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, example: 'VKPOS', description: 'The login that changed it; null when the log has none.' }),
    __metadata("design:type", Object)
], FromBillChangeDto.prototype, "who", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 'CHANGE_SELLING_PRICE',
        description: 'Where it was changed (the price log source): CHANGE_SELLING_PRICE · ITEM_CARD · QTY_PRICE · PURCHASE · BULK_COST_CHANGE · IMPORT · BUCKET_REKEY — an open list.',
    }),
    __metadata("design:type", String)
], FromBillChangeDto.prototype, "source", void 0);
class FromBillDto {
    kind;
    billLines;
    qty;
    freeQty;
    unitName;
    rate;
    landedCostWot;
    landedCost;
    landedCostTax;
    chainFrom;
    laterBill;
    proposed;
    sameAsNow;
    words;
    changedSince;
    profitType;
    roundOff;
}
exports.FromBillDto = FromBillDto;
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 'BOUGHT',
        description: 'BOUGHT / CHAIN / LATER_BILL / NO_PRICE — an OPEN list (MADE_FROM later, kit RP4): show an unknown kind grey and read-only with `words`.',
    }),
    __metadata("design:type", String)
], FromBillDto.prototype, "kind", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: Number, isArray: true, example: [1] }),
    __metadata("design:type", Array)
], FromBillDto.prototype, "billLines", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 10, description: 'Billed qty of the bought line(s), in unitName (the BOUGHT unit).' }),
    __metadata("design:type", Number)
], FromBillDto.prototype, "qty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 0 }),
    __metadata("design:type", Number)
], FromBillDto.prototype, "freeQty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, example: 'BOX' }),
    __metadata("design:type", Object)
], FromBillDto.prototype, "unitName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1300 }),
    __metadata("design:type", Number)
], FromBillDto.prototype, "rate", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 1348.22, description: "The bill's landing cost of ONE of THIS row's unit, w/o GST." }),
    __metadata("design:type", Number)
], FromBillDto.prototype, "landedCostWot", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 1415.631,
        description: "As the bill line's Cost incl. shows it (display only): + the line's GST on a GST bill; = landedCostWot on a bill " +
            'without GST or with GST not claimable. What the post writes is proposed.cost.',
    }),
    __metadata("design:type", Number)
], FromBillDto.prototype, "landedCost", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        enum: ['ADDED', 'NONE', 'IN_COST'],
        description: "How landedCost carries GST: ADDED (+ the line's GST), NONE (a bill without GST), IN_COST (GST not claimable, in the cost).",
    }),
    __metadata("design:type", String)
], FromBillDto.prototype, "landedCostTax", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: FromBillChainDto, nullable: true }),
    __metadata("design:type", Object)
], FromBillDto.prototype, "chainFrom", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: FromBillLaterBillDto, nullable: true }),
    __metadata("design:type", Object)
], FromBillDto.prototype, "laterBill", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: FromBillProposalDto, nullable: true, description: 'Null on LATER_BILL.' }),
    __metadata("design:type", Object)
], FromBillDto.prototype, "proposed", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: false }),
    __metadata("design:type", Boolean)
], FromBillDto.prototype, "sameAsNow", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '10 BOX · rate 1,300.00 · landing 1,348.22 + GST 5 %' }),
    __metadata("design:type", String)
], FromBillDto.prototype, "words", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: FromBillChangeDto,
        nullable: true,
        description: "Review S3 — the latest change of this line after the bill's business time that this bill did not make itself (D16's " +
            'rule, not applied here: Save overwrites it). Null when none, and on a NO_PRICE row.',
    }),
    __metadata("design:type", Object)
], FromBillDto.prototype, "changedSince", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, example: 'By %', description: "PI item card prices (PIP-08) — the Rule of the item card row the bill line holds; null when it holds none (the line's own stays)." }),
    __metadata("design:type", Object)
], FromBillDto.prototype, "profitType", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: Number, nullable: true, example: 1, description: "PI item card prices (PIP-08) — the R.Off of the row the bill line holds; null when it holds none." }),
    __metadata("design:type", Object)
], FromBillDto.prototype, "roundOff", void 0);
class PurchaseViewRowDto extends selling_price_bulk_response_dto_1.SellingPriceLineRowDto {
    fromBill;
}
exports.PurchaseViewRowDto = PurchaseViewRowDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: FromBillDto }),
    __metadata("design:type", FromBillDto)
], PurchaseViewRowDto.prototype, "fromBill", void 0);
class PurchaseViewBillDto {
    piId;
    accYear;
    refno;
    docDate;
    supplierInvNo;
    supplierName;
    branchId;
    branchName;
    postedOn;
    postedBy;
    afterPurchase;
    reviewedOn;
    reviewedBy;
}
exports.PurchaseViewBillDto = PurchaseViewBillDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], PurchaseViewBillDto.prototype, "piId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-2027' }),
    __metadata("design:type", String)
], PurchaseViewBillDto.prototype, "accYear", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], PurchaseViewBillDto.prototype, "refno", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2026-11-12' }),
    __metadata("design:type", String)
], PurchaseViewBillDto.prototype, "docDate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], PurchaseViewBillDto.prototype, "supplierInvNo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], PurchaseViewBillDto.prototype, "supplierName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], PurchaseViewBillDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], PurchaseViewBillDto.prototype, "branchName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, example: '2026-11-23T10:42:00+05:30' }),
    __metadata("design:type", Object)
], PurchaseViewBillDto.prototype, "postedOn", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, example: 'VKPOS' }),
    __metadata("design:type", Object)
], PurchaseViewBillDto.prototype, "postedBy", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['NONE', 'COST_ONLY', 'UPDATE_PRICES', 'OPEN_CHANGE_SELLING'] }),
    __metadata("design:type", String)
], PurchaseViewBillDto.prototype, "afterPurchase", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], PurchaseViewBillDto.prototype, "reviewedOn", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true }),
    __metadata("design:type", Object)
], PurchaseViewBillDto.prototype, "reviewedBy", void 0);
class PurchaseViewMetaDto {
    items;
    lines;
    bought;
    chain;
    laterBill;
    noPrice;
    toChange;
    latestLines;
}
exports.PurchaseViewMetaDto = PurchaseViewMetaDto;
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], PurchaseViewMetaDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], PurchaseViewMetaDto.prototype, "lines", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], PurchaseViewMetaDto.prototype, "bought", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], PurchaseViewMetaDto.prototype, "chain", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], PurchaseViewMetaDto.prototype, "laterBill", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], PurchaseViewMetaDto.prototype, "noPrice", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], PurchaseViewMetaDto.prototype, "toChange", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'Rows that are not LATER_BILL (the reopen button needs one).' }),
    __metadata("design:type", Number)
], PurchaseViewMetaDto.prototype, "latestLines", void 0);
class PurchaseViewDataDto {
    bill;
    items;
    meta;
}
exports.PurchaseViewDataDto = PurchaseViewDataDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: PurchaseViewBillDto }),
    __metadata("design:type", PurchaseViewBillDto)
], PurchaseViewDataDto.prototype, "bill", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: PurchaseViewRowDto, isArray: true }),
    __metadata("design:type", Array)
], PurchaseViewDataDto.prototype, "items", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: PurchaseViewMetaDto }),
    __metadata("design:type", PurchaseViewMetaDto)
], PurchaseViewDataDto.prototype, "meta", void 0);
class PurchaseViewSuccessDto {
    success;
    message;
    data;
}
exports.PurchaseViewSuccessDto = PurchaseViewSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], PurchaseViewSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: 'PUR/2026-2027/D8/00123: 4 items, 7 lines' }),
    __metadata("design:type", String)
], PurchaseViewSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: PurchaseViewDataDto }),
    __metadata("design:type", PurchaseViewDataDto)
], PurchaseViewSuccessDto.prototype, "data", void 0);
//# sourceMappingURL=purchase-lines-response.dto.js.map