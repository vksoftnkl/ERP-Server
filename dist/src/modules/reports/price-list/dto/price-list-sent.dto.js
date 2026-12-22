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
exports.PriceListSentGetDto = exports.PriceListSentQueryDto = exports.PriceListSentRecordDto = exports.PriceListSendCustomersQueryDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
const price_list_run_dto_1 = require("./price-list-run.dto");
const upper = ({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : value;
const lower = ({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value;
const Nullable = () => (0, class_validator_1.ValidateIf)((_, v) => v !== null && v !== undefined);
class PriceListSendCustomersQueryDto {
    companyId;
    branchId;
    customerId;
    groupId;
    areaId;
    search;
    page;
    limit;
}
exports.PriceListSendCustomersQueryDto = PriceListSendCustomersQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListSendCustomersQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'Checked against the company; the list is the company\'s.' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], PriceListSendCustomersQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], PriceListSendCustomersQueryDto.prototype, "customerId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'A customer group (cgr_id).' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], PriceListSendCustomersQueryDto.prototype, "groupId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'An area (arm_id).' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], PriceListSendCustomersQueryDto.prototype, "areaId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Name / area / group / number contains.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(100),
    __metadata("design:type", String)
], PriceListSendCustomersQueryDto.prototype, "search", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 1 }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, 1_000_000),
    __metadata("design:type", Number)
], PriceListSendCustomersQueryDto.prototype, "page", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 200, maximum: 1000 }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, 1000),
    __metadata("design:type", Number)
], PriceListSendCustomersQueryDto.prototype, "limit", void 0);
class PriceListSentRecordDto {
    runId;
    customerId;
    number;
    lang;
    sameList;
    pageCount;
    fileName;
    greeting;
    message;
    text;
    templateId;
    templateName;
    deviceId;
}
exports.PriceListSentRecordDto = PriceListSentRecordDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'The caller\'s own live run (410 otherwise).' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListSentRecordDto.prototype, "runId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        nullable: true,
        description: 'The customer; null = a number typed for this send. A run made for a customer records only that ' +
            'customer (422 PRICE_LIST_SENT_OTHER_CUSTOMER): send the others the general list.',
    }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], PriceListSentRecordDto.prototype, "customerId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ example: '9876543210', description: 'Normalised to 91XXXXXXXXXX (PRICE_LIST_SENT_NUMBER_INVALID).' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(40),
    __metadata("design:type", String)
], PriceListSentRecordDto.prototype, "number", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['en', 'ta'], default: 'en' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(lower),
    (0, class_validator_1.IsIn)(['en', 'ta']),
    __metadata("design:type", String)
], PriceListSentRecordDto.prototype, "lang", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false, description: '"Same list for all (as on screen)".' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListSentRecordDto.prototype, "sameList", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, minimum: 1 }),
    (0, class_validator_1.IsOptional)(),
    Nullable(),
    (0, class_validator_1.IsInt)(),
    (0, class_validator_1.Min)(1),
    (0, class_validator_1.Max)(10_000),
    __metadata("design:type", Object)
], PriceListSentRecordDto.prototype, "pageCount", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, maxLength: 120 }),
    (0, class_validator_1.IsOptional)(),
    Nullable(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(120),
    __metadata("design:type", Object)
], PriceListSentRecordDto.prototype, "fileName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, maxLength: 200 }),
    (0, class_validator_1.IsOptional)(),
    Nullable(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(4000),
    __metadata("design:type", Object)
], PriceListSentRecordDto.prototype, "greeting", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, maxLength: 400 }),
    (0, class_validator_1.IsOptional)(),
    Nullable(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(4000),
    __metadata("design:type", Object)
], PriceListSentRecordDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'The chat text as sent (greeting first).' }),
    (0, class_validator_1.IsOptional)(),
    Nullable(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(20_000),
    __metadata("design:type", Object)
], PriceListSentRecordDto.prototype, "text", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], PriceListSentRecordDto.prototype, "templateId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, maxLength: 80 }),
    (0, class_validator_1.IsOptional)(),
    Nullable(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(80),
    __metadata("design:type", Object)
], PriceListSentRecordDto.prototype, "templateName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'The counter; the login\'s device wins when it has one.' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], PriceListSentRecordDto.prototype, "deviceId", void 0);
class PriceListSentQueryDto {
    companyId;
    branchId;
    from;
    to;
    customerId;
    way;
    page;
    limit;
}
exports.PriceListSentQueryDto = PriceListSentQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListSentQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', description: 'Absent = every branch.' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], PriceListSentQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '2026-12-01' }),
    (0, price_list_run_dto_1.NullableDay)('from'),
    __metadata("design:type", String)
], PriceListSentQueryDto.prototype, "from", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '2026-12-14' }),
    (0, price_list_run_dto_1.NullableDay)('to'),
    __metadata("design:type", String)
], PriceListSentQueryDto.prototype, "to", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid' }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], PriceListSentQueryDto.prototype, "customerId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ enum: ['CHAT', 'BUSINESS'] }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(upper),
    (0, class_validator_1.IsIn)(['CHAT', 'BUSINESS']),
    __metadata("design:type", String)
], PriceListSentQueryDto.prototype, "way", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 1 }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, 1_000_000),
    __metadata("design:type", Number)
], PriceListSentQueryDto.prototype, "page", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 200, maximum: 1000 }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, 1000),
    __metadata("design:type", Number)
], PriceListSentQueryDto.prototype, "limit", void 0);
class PriceListSentGetDto {
    sentId;
}
exports.PriceListSentGetDto = PriceListSentGetDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListSentGetDto.prototype, "sentId", void 0);
//# sourceMappingURL=price-list-sent.dto.js.map