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
exports.SaveItemDto = void 0;
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const swagger_1 = require("@nestjs/swagger");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
const item_recipe_error_codes_1 = require("../../item-recipe/item-recipe-error-codes");
const ITEM_COUNT_KG_MAX = 999999.999;
const toUuidArray = (value) => {
    if (value === undefined) {
        return undefined;
    }
    if (value === null || value === '') {
        return [];
    }
    if (Array.isArray(value)) {
        return value
            .map((entry) => (typeof entry === 'string' ? entry.trim() : String(entry)))
            .filter((entry) => entry.length > 0);
    }
    if (typeof value === 'string') {
        const trimmed = value.trim();
        if (!trimmed) {
            return [];
        }
        if (trimmed.startsWith('[') && trimmed.endsWith(']')) {
            try {
                const parsed = JSON.parse(trimmed);
                if (Array.isArray(parsed)) {
                    return parsed
                        .map((entry) => (typeof entry === 'string' ? entry.trim() : String(entry)))
                        .filter((entry) => entry.length > 0);
                }
            }
            catch {
                return [trimmed];
            }
        }
        return trimmed
            .split(',')
            .map((entry) => entry.trim())
            .filter((entry) => entry.length > 0);
    }
    return [value];
};
class SaveItemDto {
    item_id;
    item_company_id;
    item_branch_id;
    item_code;
    item_sku;
    item_name_en;
    item_name_ta;
    item_alias;
    item_stock_type;
    item_default_barcode;
    item_group_id;
    item_category_id;
    item_brand_id;
    item_section_id;
    item_company_category_id;
    item_mfgr_id;
    item_supplier_id;
    item_cust_group;
    item_base_unit_id;
    item_is_service;
    item_is_batch_based;
    item_is_expiry_item;
    item_expiry_days;
    item_intimate_before_days;
    item_allow_sales;
    item_allow_sales_return;
    item_allow_purchase;
    item_purchase_uom_id;
    item_min_shelf_life_pct;
    item_itc_class;
    item_shortage_pct;
    item_allow_po;
    item_allow_so;
    item_allow_neg_stock;
    item_allow_negative_so;
    item_price_list;
    item_weigh_scale;
    item_retail_item;
    item_is_kit;
    item_auto_break;
    item_auto_make;
    item_stock_policy;
    item_is_pack_of_input;
    item_packing_charge;
    item_food_type;
    item_label_note;
    item_is_scrap;
    item_scrap_rate;
    item_scrap_of_item_id;
    item_count_with_weight;
    item_count_unit_id;
    item_count_min_kg;
    item_count_max_kg;
    item_allow_loyalty;
    item_allow_promo;
    item_has_offer;
    item_damagable_product;
    item_is_demand;
    item_allow_loading;
    item_allow_freight;
    item_random_stock;
    item_barcode_sticker;
    item_barcode_sticker_id;
    item_default_tax_id;
    item_hsn_code;
    item_batch_config;
    item_track_preset_id;
    item_sort_order;
    item_photo;
    item_image_url;
    item_notes;
    item_storage_location;
    item_packing_item_ids;
    item_incl_tax;
    item_is_active;
    item_created_by;
    item_modified_by;
}
exports.SaveItemDto = SaveItemDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: 'When provided, request updates the existing item row',
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], SaveItemDto.prototype, "item_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: 'Company UUID this item belongs to. null (or "") makes the item SHARED by every company; omitted keeps the stored company (notes 137 A2).',
    }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_company_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_branch_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 50, nullable: true }),
    (0, dtoDecorators_1.NullableString)(50),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_code", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 60, nullable: true }),
    (0, dtoDecorators_1.NullableString)(60),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_sku", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ maxLength: 200 }),
    (0, class_transformer_1.Transform)(({ value }) => (0, dtoDecorators_1.toTrimmedString)(value)),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.MaxLength)(200),
    __metadata("design:type", String)
], SaveItemDto.prototype, "item_name_en", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 200, nullable: true }),
    (0, dtoDecorators_1.NullableString)(200),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_name_ta", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 200, nullable: true }),
    (0, dtoDecorators_1.NullableString)(200),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_alias", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 20, default: 'FG' }),
    (0, dtoDecorators_1.OptionalTrimmedString)(20),
    __metadata("design:type", String)
], SaveItemDto.prototype, "item_stock_type", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 200, nullable: true }),
    (0, dtoDecorators_1.NullableString)(200),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_default_barcode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, class_transformer_1.Transform)(({ value }) => (0, dtoDecorators_1.toTrimmedString)(value)),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.IsNotEmpty)(),
    (0, class_validator_1.IsUUID)('all'),
    __metadata("design:type", String)
], SaveItemDto.prototype, "item_group_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_category_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_brand_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_section_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_company_category_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_mfgr_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_supplier_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_cust_group", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: "Taken from the item's base unit conversion row whenever it has one (notes 138 A2): a " +
            'different unit is refused — 409 ITEM_BASE_UNIT_LOCKED on an item that already had a ' +
            "base row, 400 ITEM_BASE_UNIT_MISMATCH against this save's own base row — and null is " +
            'ignored. Only an item with no unit rows keeps the value sent here.',
    }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_base_unit_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_is_service", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_is_batch_based", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_is_expiry_item", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, minimum: 0 }),
    (0, dtoDecorators_1.NullableInteger)(0),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_expiry_days", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, minimum: 0 }),
    (0, dtoDecorators_1.NullableInteger)(0),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_intimate_before_days", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_allow_sales", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_allow_sales_return", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_allow_purchase", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'The unit a purchase line opens in (item_unit_conversion.iuc_id of this item).' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_purchase_uom_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, minimum: 0, maximum: 100, description: 'Minimum shelf life left at receipt, % (blank = the company default).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_min_shelf_life_pct", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, enum: ['ELIGIBLE', 'INELIGIBLE', 'BLOCKED_17_5'], description: 'Input tax credit class on purchase (blank = eligible).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)(['ELIGIBLE', 'INELIGIBLE', 'BLOCKED_17_5', null]),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_itc_class", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, minimum: 0, maximum: 100, description: 'Normal shortage % (transit loss) accepted without a claim.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    (0, class_validator_1.Max)(100),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_shortage_pct", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_allow_po", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_allow_so", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_allow_neg_stock", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_allow_negative_so", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_price_list", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_weigh_scale", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_retail_item", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        deprecated: true,
        description: 'Retired 2026-11-29 (kit phase 1): accepted and ignored. A filled Made from (recipe_inputs) says it.',
    }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_is_kit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        deprecated: true,
        description: 'Retired 2026-11-29 (kit phase 1): accepted and ignored. Auto Break is dropped.',
    }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_auto_break", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        deprecated: true,
        description: 'Retired 2026-11-29 (kit phase 1): accepted and ignored. item_stock_policy NO_STOCK replaces it.',
    }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_auto_make", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: item_recipe_error_codes_1.STOCK_POLICIES,
        default: 'NORMAL',
        description: 'Q20: NORMAL (made ahead) | MAKE_WHEN_SHORT (the bill makes the short qty) | NO_STOCK (no stock ' +
            'of its own). Not NORMAL needs at least one recipe row (ITEM_RECIPE_POLICY_NEEDS_RECIPE); NO_STOCK ' +
            'is refused while the item has stock (ITEM_RECIPE_NO_STOCK_HAS_STOCK). The bill honours the two ' +
            'bill policies from kit phase C (N3): see item_stock_policy_at_bill in the answer. null = NORMAL.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)([...item_recipe_error_codes_1.STOCK_POLICIES]),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_stock_policy", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: false,
        description: 'Q17: "A pack of its input" — exactly one recipe line ("or" rows allowed), its input bought, ' +
            'not made (ITEM_RECIPE_PACK_NEEDS_ONE_INPUT / _PACK_INPUT_HAS_RECIPE).',
    }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_is_pack_of_input", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        minimum: 0,
        default: 0,
        description: 'Packing charge per 1 base unit, w/o GST (film + label; basket + wrap). null = 0.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsNumber)(),
    (0, class_validator_1.Min)(0),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_packing_charge", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: item_recipe_error_codes_1.FOOD_TYPES,
        nullable: true,
        description: 'Pack label food mark (SM11). null = not set.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsIn)([...item_recipe_error_codes_1.FOOD_TYPES]),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_food_type", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        maxLength: 500,
        nullable: true,
        description: 'Pack label note (SM11 / S12).',
    }),
    (0, dtoDecorators_1.NullableString)(500),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_label_note", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: false,
        description: 'Q14: the item comes OUT of a Make or Break as scrap.',
    }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_is_scrap", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        minimum: 0,
        nullable: true,
        description: 'Q16 / Q21: w/o GST per base unit. Only on an item ticked item_is_scrap (ITEM_SCRAP_FIELDS_WITHOUT_TICK).',
    }),
    (0, dtoDecorators_1.NullableNumber)(0),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_scrap_rate", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: 'Q16: the input this scrap is the same material as (null = packing scrap). Only on a Scrap ' +
            'item; never the item itself.',
    }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_scrap_of_item_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: false,
        description: 'Count with weight: the item is entered by count AND by kg (live birds). Not sent on an ' +
            'edit = kept. Sent false: item_count_unit_id and both kg limits are stored null, whatever was sent.',
    }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_count_with_weight", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: 'The unit of the count (a unit of the Units master, for example Birds). Needed while ' +
            'item_count_with_weight is true (422 ITEM_COUNT_UNIT_REQUIRED).',
    }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_count_unit_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        nullable: true,
        maximum: ITEM_COUNT_KG_MAX,
        description: 'Kg per 1 count unit, "from" (3 decimals). null = no check on that side. Above 0 ' +
            '(422 ITEM_COUNT_KG_INVALID).',
    }),
    (0, dtoDecorators_1.NullableNumber)(),
    (0, class_validator_1.Max)(ITEM_COUNT_KG_MAX),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_count_min_kg", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        nullable: true,
        maximum: ITEM_COUNT_KG_MAX,
        description: 'Kg per 1 count unit, "to" (3 decimals). null = no check on that side. Above 0 and more ' +
            'than item_count_min_kg when both are given (422 ITEM_COUNT_KG_INVALID).',
    }),
    (0, dtoDecorators_1.NullableNumber)(),
    (0, class_validator_1.Max)(ITEM_COUNT_KG_MAX),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_count_max_kg", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_allow_loyalty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_allow_promo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_has_offer", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_damagable_product", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_is_demand", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_allow_loading", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_allow_freight", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_random_stock", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_barcode_sticker", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_barcode_sticker_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_default_tax_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 10, nullable: true, pattern: '^[0-9]+$' }),
    (0, dtoDecorators_1.NullableString)(10),
    (0, class_validator_1.Matches)(/^[0-9]+$/, { message: 'item_hsn_code must hold digits only (an HSN or SAC code)' }),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_hsn_code", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 0 }),
    (0, dtoDecorators_1.OptionalInteger)(),
    __metadata("design:type", Number)
], SaveItemDto.prototype, "item_batch_config", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: "stock.stock_track_preset.spt_id, from /stock-track-presets/get. Supplies every column of the ITEM-scope stock track policy — the ONLY item-level tracking choice (NONE included). Send null to clear it: the item then follows its group's policy, then the company's; item_batch_config / item_is_batch_based / item_is_expiry_item / item_allow_neg_stock no longer derive one (notes 68).",
    }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_track_preset_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    (0, dtoDecorators_1.NullableInteger)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_sort_order", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'Base64-encoded image bytes' }),
    (0, dtoDecorators_1.NullableString)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_photo", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true }),
    (0, dtoDecorators_1.NullableString)(),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_image_url", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 250, nullable: true }),
    (0, dtoDecorators_1.NullableString)(250),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_notes", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ maxLength: 250, nullable: true }),
    (0, dtoDecorators_1.NullableString)(250),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_storage_location", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: [String],
        format: 'uuid',
        nullable: true,
        description: 'Can be UUID array, JSON array string, or comma-separated string',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => toUuidArray(value)),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.IsUUID)('all', { each: true }),
    __metadata("design:type", Array)
], SaveItemDto.prototype, "item_packing_item_ids", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_incl_tax", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, dtoDecorators_1.OptionalNotNullBoolean)(),
    __metadata("design:type", Boolean)
], SaveItemDto.prototype, "item_is_active", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        maxLength: 100,
        nullable: true,
        description: 'Ignored: the actor is always the signed-in user (notes 137 C2).',
    }),
    (0, dtoDecorators_1.NullableString)(100),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_created_by", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        maxLength: 100,
        nullable: true,
        description: 'Ignored: the actor is always the signed-in user (notes 137 C2).',
    }),
    (0, dtoDecorators_1.NullableString)(100),
    __metadata("design:type", Object)
], SaveItemDto.prototype, "item_modified_by", void 0);
//# sourceMappingURL=save-item.dto.js.map