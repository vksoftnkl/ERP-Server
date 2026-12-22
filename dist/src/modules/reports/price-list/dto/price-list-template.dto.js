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
exports.PriceListTemplateDeleteDto = exports.PriceListTemplateRenameDto = exports.PriceListTemplateSaveDto = exports.PriceListTemplateGetDto = exports.PriceListTemplatesQueryDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
const NAME_GUARD = 1000;
const Stamp = () => (0, class_validator_1.ValidateIf)((_, v) => v !== null && v !== undefined);
class PriceListTemplatesQueryDto {
    companyId;
    page;
    limit;
}
exports.PriceListTemplatesQueryDto = PriceListTemplatesQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListTemplatesQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 1 }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, 1_000_000),
    __metadata("design:type", Number)
], PriceListTemplatesQueryDto.prototype, "page", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: 200, maximum: 500 }),
    (0, dtoDecorators_1.OptionalQueryInt)(1, 500),
    __metadata("design:type", Number)
], PriceListTemplatesQueryDto.prototype, "limit", void 0);
class PriceListTemplateGetDto {
    templateId;
}
exports.PriceListTemplateGetDto = PriceListTemplateGetDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListTemplateGetDto.prototype, "templateId", void 0);
class PriceListTemplateSaveDto {
    companyId;
    templateId;
    name;
    opensWith;
    choices;
    expectedModifiedOn;
}
exports.PriceListTemplateSaveDto = PriceListTemplateSaveDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListTemplateSaveDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ format: 'uuid', nullable: true, description: 'Absent / null = a new template ("Replace" sends the existing id).' }),
    (0, dtoDecorators_1.NullableUuid)(),
    __metadata("design:type", Object)
], PriceListTemplateSaveDto.prototype, "templateId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ maxLength: 80 }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(NAME_GUARD),
    __metadata("design:type", String)
], PriceListTemplateSaveDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ default: false, description: 'The screen opens with it; clears the flag on the company\'s others.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsBoolean)(),
    __metadata("design:type", Boolean)
], PriceListTemplateSaveDto.prototype, "opensWith", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: 'object', additionalProperties: true, description: 'The run choices v1 (no company / branch / As on).' }),
    (0, class_validator_1.IsObject)(),
    __metadata("design:type", Object)
], PriceListTemplateSaveDto.prototype, "choices", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, example: '2026-12-14T06:12:01.123Z', description: 'Grid 239 modified_on; absent = no stamp check.' }),
    (0, class_validator_1.IsOptional)(),
    Stamp(),
    (0, class_validator_1.IsISO8601)({ strict: true }),
    __metadata("design:type", Object)
], PriceListTemplateSaveDto.prototype, "expectedModifiedOn", void 0);
class PriceListTemplateRenameDto {
    templateId;
    name;
    expectedModifiedOn;
}
exports.PriceListTemplateRenameDto = PriceListTemplateRenameDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListTemplateRenameDto.prototype, "templateId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ maxLength: 80 }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(NAME_GUARD),
    __metadata("design:type", String)
], PriceListTemplateRenameDto.prototype, "name", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'Grid 239 modified_on; absent = no stamp check.' }),
    (0, class_validator_1.IsOptional)(),
    Stamp(),
    (0, class_validator_1.IsISO8601)({ strict: true }),
    __metadata("design:type", Object)
], PriceListTemplateRenameDto.prototype, "expectedModifiedOn", void 0);
class PriceListTemplateDeleteDto {
    templateId;
    expectedModifiedOn;
}
exports.PriceListTemplateDeleteDto = PriceListTemplateDeleteDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], PriceListTemplateDeleteDto.prototype, "templateId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, description: 'Grid 239 modified_on; absent = no stamp check.' }),
    (0, class_validator_1.IsOptional)(),
    Stamp(),
    (0, class_validator_1.IsISO8601)({ strict: true }),
    __metadata("design:type", Object)
], PriceListTemplateDeleteDto.prototype, "expectedModifiedOn", void 0);
//# sourceMappingURL=price-list-template.dto.js.map