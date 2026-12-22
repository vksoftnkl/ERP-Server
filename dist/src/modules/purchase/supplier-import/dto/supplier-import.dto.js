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
exports.SupplierImportProblemFileDto = exports.SupplierImportRunDto = exports.SupplierImportCheckDto = exports.SupplierImportTemplateDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
const supplier_import_api_types_1 = require("../types/supplier-import-api.types");
class SupplierImportTemplateDto {
    companyId;
    branchId;
}
exports.SupplierImportTemplateDto = SupplierImportTemplateDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: "The login's working company." }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], SupplierImportTemplateDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'A live branch of that company (its default template wins).' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], SupplierImportTemplateDto.prototype, "branchId", void 0);
const toChoice = (value) => typeof value === 'string' ? value.trim().toUpperCase() || undefined : value;
class SupplierImportCheckDto extends SupplierImportTemplateDto {
    sheet;
    nameTaken;
    file;
}
exports.SupplierImportCheckDto = SupplierImportCheckDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The sheet to read; blank = "Suppliers", else the first sheet. A CSV has one sheet: ignored.' }),
    (0, dtoDecorators_1.OptionalTrimmedString)(255),
    __metadata("design:type", String)
], SupplierImportCheckDto.prototype, "sheet", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        enum: supplier_import_api_types_1.SUPPLIER_NAME_TAKEN_CHOICES,
        default: 'SKIP',
        description: 'When the name is already used: SKIP the row, or save it as "Name (City)" / "Name (Mobile)".',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => toChoice(value)),
    (0, class_validator_1.IsIn)(supplier_import_api_types_1.SUPPLIER_NAME_TAKEN_CHOICES),
    __metadata("design:type", String)
], SupplierImportCheckDto.prototype, "nameTaken", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: 'string', format: 'binary', description: 'The .xlsx or .csv file (up to 5 MB).' }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Object)
], SupplierImportCheckDto.prototype, "file", void 0);
const FILE_HASH = /^[0-9a-fA-F]{64}$/;
const ROW_LIST = /^\s*(\d+\s*(,\s*\d+\s*)*)?$/;
class SupplierImportRunDto extends SupplierImportCheckDto {
    fileHash;
    rows;
    yesRows;
}
exports.SupplierImportRunDto = SupplierImportRunDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The fileHash the check answered (sha256 hex of the bytes).' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(FILE_HASH, { message: 'fileHash must be 64 hex characters' }),
    __metadata("design:type", String)
], SupplierImportRunDto.prototype, "fileHash", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '2,3,4', description: 'The sheet rows to import, 1–200, comma separated.' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(4000),
    (0, class_validator_1.Matches)(ROW_LIST, { message: 'rows must be row numbers separated by commas' }),
    __metadata("design:type", String)
], SupplierImportRunDto.prototype, "rows", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '4,9', description: 'The WARNING rows the user said Yes to ("" = none).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(4000),
    (0, class_validator_1.Matches)(ROW_LIST, { message: 'yesRows must be row numbers separated by commas' }),
    __metadata("design:type", String)
], SupplierImportRunDto.prototype, "yesRows", void 0);
class SupplierImportProblemFileDto extends SupplierImportTemplateDto {
    sheet;
    fileHash;
    problems;
    file;
}
exports.SupplierImportProblemFileDto = SupplierImportProblemFileDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The sheet the check read (ignored for a CSV).' }),
    (0, dtoDecorators_1.OptionalTrimmedString)(255),
    __metadata("design:type", String)
], SupplierImportProblemFileDto.prototype, "sheet", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The fileHash the check answered.' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(FILE_HASH, { message: 'fileHash must be 64 hex characters' }),
    __metadata("design:type", String)
], SupplierImportProblemFileDto.prototype, "fileHash", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        example: '[{"rowNo":5,"text":"Supplier group \\"Oils\\" is not in Supplier Groups."}]',
        description: "JSON text: the rows not imported with the screen's problem text (1–2,000).",
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], SupplierImportProblemFileDto.prototype, "problems", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: 'string', format: 'binary', description: 'The same file the check read.' }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Object)
], SupplierImportProblemFileDto.prototype, "file", void 0);
//# sourceMappingURL=supplier-import.dto.js.map