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
exports.CompositeItemBulkGodownDto = exports.CompositeItemRecipeInputDto = void 0;
const swagger_1 = require("@nestjs/swagger");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
class CompositeItemRecipeInputDto {
    iri_id;
    iri_line_no;
    iri_choice_no;
    iri_input_item_id;
    iri_qty;
    iri_loss_pct;
}
exports.CompositeItemRecipeInputDto = CompositeItemRecipeInputDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: "The stored row to change (one of THIS item's live rows); omit to add a row.",
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], CompositeItemRecipeInputDto.prototype, "iri_id", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ minimum: 1, maximum: 32767, example: 1, description: 'The input line, 1..n.' }),
    (0, dtoDecorators_1.RequiredInteger)(1, 32767),
    __metadata("design:type", Number)
], CompositeItemRecipeInputDto.prototype, "iri_line_no", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        minimum: 1,
        default: 1,
        description: '1 = the first choice; 2, 3 .. = the "or" rows of the line, in priority order.',
    }),
    (0, dtoDecorators_1.OptionalInteger)(1, 32767),
    __metadata("design:type", Number)
], CompositeItemRecipeInputDto.prototype, "iri_choice_no", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'The input item (dropdown 84).' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], CompositeItemRecipeInputDto.prototype, "iri_input_item_id", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        example: 0.5,
        description: "Qty per 1: in the input's base unit, per 1 base unit of this item. Above 0.",
    }),
    (0, dtoDecorators_1.RequiredNumber)(),
    __metadata("design:type", Number)
], CompositeItemRecipeInputDto.prototype, "iri_qty", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        default: 0,
        example: 1,
        description: 'Allowed loss %, from 0 to below 100.',
    }),
    (0, dtoDecorators_1.OptionalNumber)(),
    __metadata("design:type", Number)
], CompositeItemRecipeInputDto.prototype, "iri_loss_pct", void 0);
class CompositeItemBulkGodownDto {
    ibg_id;
    ibg_branch_id;
    ibg_godown_id;
}
exports.CompositeItemBulkGodownDto = CompositeItemBulkGodownDto;
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: 'Ignored when sent: the server derives the id (uuid v5 of item id + branch id).',
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], CompositeItemBulkGodownDto.prototype, "ibg_id", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], CompositeItemBulkGodownDto.prototype, "ibg_branch_id", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'A live godown of that branch.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], CompositeItemBulkGodownDto.prototype, "ibg_godown_id", void 0);
//# sourceMappingURL=save-item-recipe.dto.js.map