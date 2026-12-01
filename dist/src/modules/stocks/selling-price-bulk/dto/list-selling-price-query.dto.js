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
exports.ListSellingPriceQueryDto = exports.MAX_PRICE_GRID_LIMIT = exports.DEFAULT_PRICE_GRID_LIMIT = void 0;
const swagger_1 = require("@nestjs/swagger");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
exports.DEFAULT_PRICE_GRID_LIMIT = 200;
exports.MAX_PRICE_GRID_LIMIT = 1000;
class ListSellingPriceQueryDto {
    companyId;
    branchId;
    itemGroupId;
    itemBrandId;
    itemSectionId;
    supplierId;
    itemId;
    search;
    itemCategoryId;
    trackPresetId;
    taxId;
    madeFromItemId;
    activeOnly;
    unpricedOnly;
    limit;
    offset;
}
exports.ListSellingPriceQueryDto = ListSellingPriceQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        format: 'uuid',
        description: 'The branch whose effective prices are resolved. Required even at CHAIN scope: ' +
            'the price resolver answers "what does this branch see", and the Src chip is the answer.',
    }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'item_master.item_group_id' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "itemGroupId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'item_master.item_brand_id' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "itemBrandId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'item_master.item_section_id' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "itemSectionId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'item_master.item_supplier_id' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "supplierId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: "ONE item: every unit × live bucket of it, with stock — the screen's Add item (notes 74). " +
            'ANDed with the four filters above.',
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        maxLength: 100,
        description: 'Contains, case-insensitive, on item code, name, alias or default barcode. % and _ match ' +
            'themselves.',
    }),
    (0, dtoDecorators_1.OptionalTrimmedString)(100),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "search", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'item_master.item_category_id' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "itemCategoryId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: "The EFFECTIVE stock track preset: the item's own item_track_preset_id, else its group's " +
            '(the "Tracked as" the item entry shows).',
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "trackPresetId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: "item_master.item_default_tax_id — the item entry's tax (dropdown 36).",
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "taxId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: 'Kit phase 1 A (RP13): Filter "Made from" — only the items whose Made from names this item on ' +
            'a live row (any line, first choice or "or" row): its packs and hampers. An unknown id loads 0 items.',
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], ListSellingPriceQueryDto.prototype, "madeFromItemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: true,
        description: 'Only active items (default). false lists inactive ones too; deleted never.',
    }),
    (0, dtoDecorators_1.OptionalQueryBoolean)(),
    __metadata("design:type", Boolean)
], ListSellingPriceQueryDto.prototype, "activeOnly", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: false,
        description: 'Change Selling Price P1 (plan 2026-11-23 §7.1) — only items with stock at the branch ' +
            'that no line of its own prices (a NO_PRICE line: a received MRP nobody priced, or a ' +
            'plain item with stock and no price at all).',
    }),
    (0, dtoDecorators_1.OptionalQueryBoolean)(),
    __metadata("design:type", Boolean)
], ListSellingPriceQueryDto.prototype, "unpricedOnly", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: exports.DEFAULT_PRICE_GRID_LIMIT,
        maximum: exports.MAX_PRICE_GRID_LIMIT,
        description: 'P1: counts ITEMS, not lines — a page never splits an item\'s lines (meta.count = items, ' +
            'meta.lines = lines).',
    }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, exports.MAX_PRICE_GRID_LIMIT),
    __metadata("design:type", Number)
], ListSellingPriceQueryDto.prototype, "limit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 0, description: 'P1: in ITEMS.' }),
    (0, dtoDecorators_1.OptionalQueryInt)(0),
    __metadata("design:type", Number)
], ListSellingPriceQueryDto.prototype, "offset", void 0);
//# sourceMappingURL=list-selling-price-query.dto.js.map