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
exports.SaveCouponDto = exports.CouponRulesDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
const save_promotion_scheme_dto_1 = require("../../promotion-scheme/dto/save-promotion-scheme.dto");
const coupon_utils_1 = require("../utils/coupon.utils");
class CouponRulesDto extends (0, swagger_1.PickType)(save_promotion_scheme_dto_1.SavePromotionSchemeDto, [
    'prm_benefit',
    'prm_stack_mode',
    'prm_allow_with_manual_disc',
    'prm_bill_type',
    'prm_min_qty',
    'prm_price_level_id',
    'prm_max_uses_total',
    'prm_max_uses_per_cust',
    'prm_budget_amount',
    'prm_valid_from_time',
    'prm_valid_to_time',
    'prm_valid_weekdays',
    'prm_branch_scope',
    'prm_cust_scope',
    'prm_item_scope',
    'branches',
    'parties',
    'items',
    'slabs',
]) {
}
exports.CouponRulesDto = CouponRulesDto;
class SaveCouponDto {
    lcb_id;
    expected_modified_on;
    lcb_code;
    lcb_name;
    lcb_status;
    lcb_season;
    lcb_printing_cost;
    lcb_remarks;
    lcb_measure_on;
    lcb_amount_with_gst;
    lcb_max_per_bill;
    lcb_max_per_cust_day;
    lcb_max_perc_of_bill;
    lcb_paid_by;
    lcb_below_cost;
    lcb_valid_from;
    lcb_valid_upto;
    lcb_validity_days;
    lcb_starts_after_days;
    lcb_give_by;
    lcb_give_bill_above;
    lcb_give_every;
    lcb_give_max_per_bill;
    lcb_give_max_per_cust;
    lcb_give_need_cust;
    lcb_give_from;
    lcb_give_upto;
    lcb_prefix;
    rules;
}
exports.SaveCouponDto = SaveCouponDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Present = update, absent = create' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], SaveCouponDto.prototype, "lcb_id", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        nullable: true,
        description: 'rules.prm_modified_on as the screen read it; a different value now = someone else saved (409)',
    }),
    (0, dtoDecorators_1.NullableStringStrict)(40),
    __metadata("design:type", Object)
], SaveCouponDto.prototype, "expected_modified_on", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        maxLength: 20,
        example: 'PONGAL27',
        description: 'A-Z, 0-9 and _; starts with a letter',
    }),
    (0, class_validator_1.ValidateIf)((o) => o.lcb_id === undefined || o.lcb_code !== undefined),
    (0, dtoDecorators_1.TrimmedString)(20),
    __metadata("design:type", String)
], SaveCouponDto.prototype, "lcb_code", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ maxLength: 150 }),
    (0, class_validator_1.ValidateIf)((o) => o.lcb_id === undefined || o.lcb_name !== undefined),
    (0, dtoDecorators_1.TrimmedString)(150),
    __metadata("design:type", String)
], SaveCouponDto.prototype, "lcb_name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: coupon_utils_1.LCB_STATUSES, default: 'DRAFT' }),
    (0, dtoDecorators_1.OptionalTrimmedString)(10),
    __metadata("design:type", String)
], SaveCouponDto.prototype, "lcb_status", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, maxLength: 60 }),
    (0, dtoDecorators_1.NullableString)(60),
    __metadata("design:type", Object)
], SaveCouponDto.prototype, "lcb_season", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 0 }),
    (0, dtoDecorators_1.OptionalNumber)(0),
    __metadata("design:type", Number)
], SaveCouponDto.prototype, "lcb_printing_cost", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, maxLength: 500 }),
    (0, dtoDecorators_1.NullableString)(500),
    __metadata("design:type", Object)
], SaveCouponDto.prototype, "lcb_remarks", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: coupon_utils_1.LCB_MEASURE_ON }),
    (0, dtoDecorators_1.OptionalTrimmedString)(10),
    __metadata("design:type", String)
], SaveCouponDto.prototype, "lcb_measure_on", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, dtoDecorators_1.OptionalQueryBoolean)(),
    __metadata("design:type", Boolean)
], SaveCouponDto.prototype, "lcb_amount_with_gst", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 1, default: 1 }),
    (0, dtoDecorators_1.OptionalInteger)(1, 99),
    __metadata("design:type", Number)
], SaveCouponDto.prototype, "lcb_max_per_bill", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 0, description: '0 = no limit' }),
    (0, dtoDecorators_1.OptionalInteger)(0),
    __metadata("design:type", Number)
], SaveCouponDto.prototype, "lcb_max_per_cust_day", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 0, maximum: 100, description: '0 = no limit' }),
    (0, dtoDecorators_1.OptionalNumber)(0),
    __metadata("design:type", Number)
], SaveCouponDto.prototype, "lcb_max_perc_of_bill", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: coupon_utils_1.LCB_PAID_BY }),
    (0, dtoDecorators_1.OptionalTrimmedString)(10),
    __metadata("design:type", String)
], SaveCouponDto.prototype, "lcb_paid_by", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: coupon_utils_1.LCB_BELOW_COST }),
    (0, dtoDecorators_1.OptionalTrimmedString)(10),
    __metadata("design:type", String)
], SaveCouponDto.prototype, "lcb_below_cost", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2027-01-10' }),
    (0, dtoDecorators_1.NullableDateString)(),
    __metadata("design:type", Object)
], SaveCouponDto.prototype, "lcb_valid_from", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '2027-01-31' }),
    (0, dtoDecorators_1.NullableDateString)(),
    __metadata("design:type", Object)
], SaveCouponDto.prototype, "lcb_valid_upto", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        minimum: 0,
        description: 'Days from giving; 0 = only the last date counts',
    }),
    (0, dtoDecorators_1.OptionalInteger)(0, 3650),
    __metadata("design:type", Number)
], SaveCouponDto.prototype, "lcb_validity_days", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 0 }),
    (0, dtoDecorators_1.OptionalInteger)(0, 3650),
    __metadata("design:type", Number)
], SaveCouponDto.prototype, "lcb_starts_after_days", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: coupon_utils_1.LCB_GIVE_BY }),
    (0, dtoDecorators_1.OptionalTrimmedString)(10),
    __metadata("design:type", String)
], SaveCouponDto.prototype, "lcb_give_by", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 0 }),
    (0, dtoDecorators_1.OptionalNumber)(0),
    __metadata("design:type", Number)
], SaveCouponDto.prototype, "lcb_give_bill_above", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 0 }),
    (0, dtoDecorators_1.OptionalNumber)(0),
    __metadata("design:type", Number)
], SaveCouponDto.prototype, "lcb_give_every", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 1 }),
    (0, dtoDecorators_1.OptionalInteger)(1, 999),
    __metadata("design:type", Number)
], SaveCouponDto.prototype, "lcb_give_max_per_bill", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ minimum: 0, description: '0 = no limit' }),
    (0, dtoDecorators_1.OptionalInteger)(0),
    __metadata("design:type", Number)
], SaveCouponDto.prototype, "lcb_give_max_per_cust", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalQueryBoolean)(),
    __metadata("design:type", Boolean)
], SaveCouponDto.prototype, "lcb_give_need_cust", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true }),
    (0, dtoDecorators_1.NullableDateString)(),
    __metadata("design:type", Object)
], SaveCouponDto.prototype, "lcb_give_from", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true }),
    (0, dtoDecorators_1.NullableDateString)(),
    __metadata("design:type", Object)
], SaveCouponDto.prototype, "lcb_give_upto", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: String, nullable: true, maxLength: 10 }),
    (0, dtoDecorators_1.NullableString)(10),
    __metadata("design:type", Object)
], SaveCouponDto.prototype, "lcb_prefix", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: CouponRulesDto }),
    (0, class_validator_1.ValidateIf)((o) => o.lcb_id === undefined || o.rules !== undefined),
    (0, class_validator_1.IsDefined)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => CouponRulesDto),
    __metadata("design:type", CouponRulesDto)
], SaveCouponDto.prototype, "rules", void 0);
//# sourceMappingURL=save-coupon.dto.js.map