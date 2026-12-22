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
exports.PriceListExportDto = exports.PriceListItemDto = exports.PriceListRowsDto = exports.PriceListRunDto = exports.PriceListPrintChoicesDto = exports.PriceListColumnsDto = exports.PriceListChangedSinceDto = exports.PriceListOptionsDto = exports.NullableDay = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
const price_list_rules_1 = require("../price-list.rules");
const price_list_types_1 = require("../types/price-list.types");
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const upper = ({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value;
const lowerIds = ({ value }) => Array.isArray(value) ? value.map((v) => (typeof v === 'string' ? v.trim().toLowerCase() : v)) : value;
const TEXT_GUARD = 4000;
const NullableDay = (name) => (0, common_1.applyDecorators)((0, class_validator_1.IsOptional)(), (0, class_validator_1.ValidateIf)((_, v) => v !== null && v !== undefined), (0, class_validator_1.Matches)(DATE_PATTERN, { message: `${name} must be YYYY-MM-DD` }), (0, class_validator_1.IsISO8601)({ strict: true, strictSeparator: true }, { message: `${name} must be a calendar date` }));
exports.NullableDay = NullableDay;
class PriceListOptionsDto {
    companyId;
    branchId;
}
exports.PriceListOptionsDto = PriceListOptionsDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListOptionsDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'branch_master.br_comp_id must be companyId.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListOptionsDto.prototype, "branchId", void 0);
class PriceListChangedSinceDto {
    mode;
    date;
}
exports.PriceListChangedSinceDto = PriceListChangedSinceDto;
__decorate([
    (0, swagger_1.ApiProperty)({ enum: price_list_types_1.CHANGED_SINCE_MODES, default: 'NONE' }),
    (0, class_transformer_1.Transform)(upper),
    (0, class_validator_1.IsIn)(price_list_types_1.CHANGED_SINCE_MODES),
    __metadata("design:type", String)
], PriceListChangedSinceDto.prototype, "mode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: '2026-12-01', description: 'Needed with mode DATE (ignored otherwise); not after today.' }),
    (0, class_validator_1.ValidateIf)((o, v) => o.mode === 'DATE' || (v !== null && v !== undefined)),
    (0, class_validator_1.Matches)(DATE_PATTERN, { message: 'changedSince.date must be YYYY-MM-DD (needed with mode DATE)' }),
    (0, class_validator_1.IsISO8601)({ strict: true, strictSeparator: true }, { message: 'changedSince.date must be a calendar date' }),
    __metadata("design:type", Object)
], PriceListChangedSinceDto.prototype, "date", void 0);
class PriceListColumnsDto {
    mrp;
    gst;
    offers;
    costMin;
}
exports.PriceListColumnsDto = PriceListColumnsDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListColumnsDto.prototype, "mrp", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListColumnsDto.prototype, "gst", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListColumnsDto.prototype, "offers", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false, description: 'Shown only with OVERRIDE on 317.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListColumnsDto.prototype, "costMin", void 0);
class PriceListPrintChoicesDto {
    qtyOffers;
    schemes;
    itemCode;
    newPagePerGroup;
    tamil;
}
exports.PriceListPrintChoicesDto = PriceListPrintChoicesDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListPrintChoicesDto.prototype, "qtyOffers", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListPrintChoicesDto.prototype, "schemes", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListPrintChoicesDto.prototype, "itemCode", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListPrintChoicesDto.prototype, "newPagePerGroup", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'null = from the customer\'s message language.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateIf)((_, v) => v !== null && v !== undefined),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Object)
], PriceListPrintChoicesDto.prototype, "tamil", void 0);
class PriceListRunDto {
    companyId;
    branchId;
    asOn;
    customerId;
    units;
    paper;
    stock;
    groupIds;
    brandIds;
    categoryIds;
    groupBy;
    priceListOnly;
    godownId;
    withGst;
    noPrice;
    changedSince;
    onlyChanged;
    columns;
    paperLevelIds;
    compactLevelId;
    print;
    greeting;
    message;
    validUntil;
    templateId;
    limit;
}
exports.PriceListRunDto = PriceListRunDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListRunDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListRunDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '2026-12-14', description: 'Default today (IST); never in the past.' }),
    (0, exports.NullableDay)('asOn'),
    __metadata("design:type", Object)
], PriceListRunDto.prototype, "asOn", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'A customer (sales.customers.cus_id); null = General.' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], PriceListRunDto.prototype, "customerId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: price_list_types_1.UNITS_CHOICES, default: 'TWO' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(upper),
    (0, class_validator_1.IsIn)(price_list_types_1.UNITS_CHOICES),
    __metadata("design:type", String)
], PriceListRunDto.prototype, "units", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: price_list_types_1.PAPER_CHOICES, default: 'STANDARD' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(upper),
    (0, class_validator_1.IsIn)(price_list_types_1.PAPER_CHOICES),
    __metadata("design:type", String)
], PriceListRunDto.prototype, "paper", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false, description: 'Read In hand / Ordered / Available.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListRunDto.prototype, "stock", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [String], description: 'Item groups, each with its subtree.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(lowerIds),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(500),
    (0, class_validator_1.IsUUID)('all', { each: true }),
    __metadata("design:type", Array)
], PriceListRunDto.prototype, "groupIds", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [String] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(lowerIds),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(500),
    (0, class_validator_1.IsUUID)('all', { each: true }),
    __metadata("design:type", Array)
], PriceListRunDto.prototype, "brandIds", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [String] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(lowerIds),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(500),
    (0, class_validator_1.IsUUID)('all', { each: true }),
    __metadata("design:type", Array)
], PriceListRunDto.prototype, "categoryIds", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: price_list_types_1.GROUP_BY_CHOICES, default: 'GROUP' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(upper),
    (0, class_validator_1.IsIn)(price_list_types_1.GROUP_BY_CHOICES),
    __metadata("design:type", String)
], PriceListRunDto.prototype, "groupBy", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true, description: 'Only products with the Price-list tick.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListRunDto.prototype, "priceListOnly", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'Narrows In hand only.' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], PriceListRunDto.prototype, "godownId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: true }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListRunDto.prototype, "withGst", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: price_list_types_1.NO_PRICE_CHOICES, default: 'LEAVE_OUT' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(upper),
    (0, class_validator_1.IsIn)(price_list_types_1.NO_PRICE_CHOICES),
    __metadata("design:type", String)
], PriceListRunDto.prototype, "noPrice", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: PriceListChangedSinceDto }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => PriceListChangedSinceDto),
    __metadata("design:type", PriceListChangedSinceDto)
], PriceListRunDto.prototype, "changedSince", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false, description: 'With Changed since: only the changed products.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListRunDto.prototype, "onlyChanged", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: PriceListColumnsDto }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => PriceListColumnsDto),
    __metadata("design:type", PriceListColumnsDto)
], PriceListRunDto.prototype, "columns", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: [Number], nullable: true, description: 'Standard paper levels; null = every switched-on level.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateIf)((_, v) => v !== null && v !== undefined),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(4),
    (0, class_validator_1.IsInt)({ each: true }),
    (0, class_validator_1.Min)(1, { each: true }),
    (0, class_validator_1.Max)(99, { each: true }),
    __metadata("design:type", Object)
], PriceListRunDto.prototype, "paperLevelIds", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'Compact paper level; null = the first switched-on level.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateIf)((_, v) => v !== null && v !== undefined),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(99),
    __metadata("design:type", Object)
], PriceListRunDto.prototype, "compactLevelId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: PriceListPrintChoicesDto }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateNested)(),
    (0, class_transformer_1.Type)(() => PriceListPrintChoicesDto),
    __metadata("design:type", PriceListPrintChoicesDto)
], PriceListRunDto.prototype, "print", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, maxLength: 200 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateIf)((_, v) => v !== null && v !== undefined),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(TEXT_GUARD),
    __metadata("design:type", Object)
], PriceListRunDto.prototype, "greeting", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, maxLength: 400 }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.ValidateIf)((_, v) => v !== null && v !== undefined),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(TEXT_GUARD),
    __metadata("design:type", Object)
], PriceListRunDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: '2026-12-31', description: 'Not before As on.' }),
    (0, exports.NullableDay)('validUntil'),
    __metadata("design:type", Object)
], PriceListRunDto.prototype, "validUntil", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'The template the choices came from (kept on the Sent row).' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], PriceListRunDto.prototype, "templateId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: price_list_rules_1.DEFAULT_LIMIT, maximum: price_list_rules_1.MAX_LIMIT }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, price_list_rules_1.MAX_LIMIT),
    __metadata("design:type", Number)
], PriceListRunDto.prototype, "limit", void 0);
class PriceListRowsDto {
    runId;
    page;
    limit;
    show;
    find;
}
exports.PriceListRowsDto = PriceListRowsDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListRowsDto.prototype, "runId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 1 }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, 1_000_000),
    __metadata("design:type", Number)
], PriceListRowsDto.prototype, "page", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: price_list_rules_1.DEFAULT_LIMIT, maximum: price_list_rules_1.MAX_LIMIT }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, price_list_rules_1.MAX_LIMIT),
    __metadata("design:type", Number)
], PriceListRowsDto.prototype, "limit", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: price_list_types_1.SHOW_CHOICES, default: 'ALL' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(upper),
    (0, class_validator_1.IsIn)(price_list_types_1.SHOW_CHOICES),
    __metadata("design:type", String)
], PriceListRowsDto.prototype, "show", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Code, name or Tamil name contains.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], PriceListRowsDto.prototype, "find", void 0);
class PriceListItemDto {
    runId;
    itemId;
}
exports.PriceListItemDto = PriceListItemDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListItemDto.prototype, "runId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListItemDto.prototype, "itemId", void 0);
class PriceListExportDto {
    runId;
}
exports.PriceListExportDto = PriceListExportDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListExportDto.prototype, "runId", void 0);
//# sourceMappingURL=price-list-run.dto.js.map