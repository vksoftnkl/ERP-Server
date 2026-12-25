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
exports.SaveHsnCodeMasterDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
class SaveHsnCodeMasterDto {
    hsnId;
    hsnCode;
    hsnName;
    hsnDescription;
    hsnIsActive;
}
exports.SaveHsnCodeMasterDto = SaveHsnCodeMasterDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'Present = change that row; its code stays as it is.' }),
    (0, dtoDecorators_1.OptionalInteger)(1),
    __metadata("design:type", Number)
], SaveHsnCodeMasterDto.prototype, "hsnId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'HSN (goods) or SAC (services, starts with 99): 4, 6 or 8 digits.' }),
    (0, dtoDecorators_1.TrimmedString)(50),
    (0, class_validator_1.IsNotEmpty)(),
    __metadata("design:type", String)
], SaveHsnCodeMasterDto.prototype, "hsnCode", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ maxLength: 200 }),
    (0, dtoDecorators_1.TrimmedString)(200),
    __metadata("design:type", String)
], SaveHsnCodeMasterDto.prototype, "hsnName", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ nullable: true, maxLength: 2000 }),
    (0, dtoDecorators_1.NullableStringStrict)(2000),
    __metadata("design:type", Object)
], SaveHsnCodeMasterDto.prototype, "hsnDescription", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)(),
    (0, dtoDecorators_1.OptionalBoolean)(),
    __metadata("design:type", Boolean)
], SaveHsnCodeMasterDto.prototype, "hsnIsActive", void 0);
//# sourceMappingURL=save-hsn-code-master.dto.js.map