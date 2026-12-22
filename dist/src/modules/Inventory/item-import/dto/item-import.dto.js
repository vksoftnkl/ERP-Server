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
exports.ItemImportProblemFileDto = exports.ItemImportRunDto = exports.ItemImportCheckDto = exports.ItemImportTemplateDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
class ItemImportTemplateDto {
    companyId;
    branchId;
    accYear;
}
exports.ItemImportTemplateDto = ItemImportTemplateDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: "The login's working company (the items' company)." }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ItemImportTemplateDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'A live branch of that company (its default template wins; the reorder line\'s branch).' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], ItemImportTemplateDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        example: '2026-2027',
        description: 'The login accounting year (plan rev 2 §4.0). Accepted on every route; read by the opening part only (Phase B).',
    }),
    (0, dtoDecorators_1.OptionalTrimmedString)(20),
    __metadata("design:type", String)
], ItemImportTemplateDto.prototype, "accYear", void 0);
class ItemImportCheckDto extends ItemImportTemplateDto {
    sheet;
    file;
}
exports.ItemImportCheckDto = ItemImportCheckDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The sheet to read; blank = "Items", else the first sheet. A CSV has one sheet: ignored.' }),
    (0, dtoDecorators_1.OptionalTrimmedString)(255),
    __metadata("design:type", String)
], ItemImportCheckDto.prototype, "sheet", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: 'string', format: 'binary', description: 'The .xlsx or .csv file (up to 5 MB, 5,000 item rows).' }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Object)
], ItemImportCheckDto.prototype, "file", void 0);
const FILE_HASH = /^[0-9a-fA-F]{64}$/;
const ROW_LIST = /^\s*(\d+\s*(,\s*\d+\s*)*)?$/;
class ItemImportRunDto extends ItemImportCheckDto {
    fileHash;
    rows;
    yesRows;
}
exports.ItemImportRunDto = ItemImportRunDto;
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The fileHash the check answered (sha256 hex of the bytes).' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(FILE_HASH, { message: 'fileHash must be 64 hex characters' }),
    __metadata("design:type", String)
], ItemImportRunDto.prototype, "fileHash", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '2,3,4', description: 'The sheet rows to import, 1–200, comma separated (the screen sends 50).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(4000),
    (0, class_validator_1.Matches)(ROW_LIST, { message: 'rows must be row numbers separated by commas' }),
    __metadata("design:type", String)
], ItemImportRunDto.prototype, "rows", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ example: '4,9', description: 'The WARNING rows the user said Yes to ("" = none).' }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.MaxLength)(4000),
    (0, class_validator_1.Matches)(ROW_LIST, { message: 'yesRows must be row numbers separated by commas' }),
    __metadata("design:type", String)
], ItemImportRunDto.prototype, "yesRows", void 0);
class ItemImportProblemFileDto extends ItemImportTemplateDto {
    sheet;
    fileHash;
    problems;
    file;
}
exports.ItemImportProblemFileDto = ItemImportProblemFileDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ description: 'The sheet the check read (ignored for a CSV).' }),
    (0, dtoDecorators_1.OptionalTrimmedString)(255),
    __metadata("design:type", String)
], ItemImportProblemFileDto.prototype, "sheet", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'The fileHash the check answered.' }),
    (0, class_validator_1.IsString)(),
    (0, class_validator_1.Matches)(FILE_HASH, { message: 'fileHash must be 64 hex characters' }),
    __metadata("design:type", String)
], ItemImportProblemFileDto.prototype, "fileHash", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        example: '[{"rowNo":5,"text":"Brand \\"Xyz\\" is not in Brands."}]',
        description: "JSON text: the rows not imported with the screen's problem text (1–5,000).",
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_validator_1.IsString)(),
    __metadata("design:type", String)
], ItemImportProblemFileDto.prototype, "problems", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({ type: 'string', format: 'binary', description: 'The same file the check read.' }),
    (0, class_validator_1.IsOptional)(),
    __metadata("design:type", Object)
], ItemImportProblemFileDto.prototype, "file", void 0);
//# sourceMappingURL=item-import.dto.js.map