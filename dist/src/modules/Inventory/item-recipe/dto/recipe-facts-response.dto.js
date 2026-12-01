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
exports.RecipeFactsSuccessDto = exports.RecipeFactsDto = exports.RecipeFactBranchDto = exports.RecipeFactBulkGodownDto = exports.RecipeFactFamilyDto = exports.RecipeFactFamilyPartDto = exports.RecipeFactUsedInDto = exports.RecipeFactInputDto = exports.ItemBulkGodownPayloadDto = exports.ItemRecipeInputPayloadDto = void 0;
const swagger_1 = require("@nestjs/swagger");
class ItemRecipeInputPayloadDto {
    iri_id;
    iri_line_no;
    iri_choice_no;
    iri_input_item_id;
    iri_qty;
    iri_loss_pct;
    input_item_name;
    input_base_unit_name;
}
exports.ItemRecipeInputPayloadDto = ItemRecipeInputPayloadDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], ItemRecipeInputPayloadDto.prototype, "iri_id", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ItemRecipeInputPayloadDto.prototype, "iri_line_no", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: '1 = first choice; 2.. = "or" rows.' }),
    __metadata("design:type", Number)
], ItemRecipeInputPayloadDto.prototype, "iri_choice_no", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], ItemRecipeInputPayloadDto.prototype, "iri_input_item_id", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: "In the input's base unit, per 1 base unit of the item." }),
    __metadata("design:type", Number)
], ItemRecipeInputPayloadDto.prototype, "iri_qty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], ItemRecipeInputPayloadDto.prototype, "iri_loss_pct", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], ItemRecipeInputPayloadDto.prototype, "input_item_name", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], ItemRecipeInputPayloadDto.prototype, "input_base_unit_name", void 0);
class ItemBulkGodownPayloadDto {
    ibg_id;
    ibg_branch_id;
    ibg_godown_id;
    branch_name;
    godown_name;
}
exports.ItemBulkGodownPayloadDto = ItemBulkGodownPayloadDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'uuid v5 of item id + branch id.' }),
    __metadata("design:type", String)
], ItemBulkGodownPayloadDto.prototype, "ibg_id", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], ItemBulkGodownPayloadDto.prototype, "ibg_branch_id", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], ItemBulkGodownPayloadDto.prototype, "ibg_godown_id", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], ItemBulkGodownPayloadDto.prototype, "branch_name", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], ItemBulkGodownPayloadDto.prototype, "godown_name", void 0);
class RecipeFactInputDto {
    itemId;
    itemName;
    baseUnitId;
    baseUnitName;
    baseUnitUqc;
    taxPerc;
    lineCostWot;
    lineCostSource;
    lineCostWotByScope;
    hasRecipe;
    isPackOfInput;
    recipeLineCount;
    stockPolicy;
    isBulk;
    isActive;
    isService;
    takenFromGodownId;
    takenFromGodownName;
    takenFromRule;
    stockQty;
}
exports.RecipeFactInputDto = RecipeFactInputDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], RecipeFactInputDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], RecipeFactInputDto.prototype, "itemName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactInputDto.prototype, "baseUnitId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactInputDto.prototype, "baseUnitName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String, description: 'KGS, LTR, NOS …' }),
    __metadata("design:type", Object)
], RecipeFactInputDto.prototype, "baseUnitUqc", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], RecipeFactInputDto.prototype, "taxPerc", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: Number, description: 'w/o GST per 1 of its base unit' }),
    __metadata("design:type", Object)
], RecipeFactInputDto.prototype, "lineCostWot", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['LINE', 'RECIPE', 'NONE'] }),
    __metadata("design:type", String)
], RecipeFactInputDto.prototype, "lineCostSource", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        type: 'object',
        additionalProperties: { type: 'number', nullable: true },
        example: { ALL: 10, '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab': 12 },
        description: "S2: lineCostWot at each scope of the query's `scopes` (ALL / lower-case branch id), as RP7 " +
            'reads it for a price line of that scope; null = no line cost there; {} without scopes.',
    }),
    __metadata("design:type", Object)
], RecipeFactInputDto.prototype, "lineCostWotByScope", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Boolean)
], RecipeFactInputDto.prototype, "hasRecipe", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Boolean)
], RecipeFactInputDto.prototype, "isPackOfInput", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], RecipeFactInputDto.prototype, "recipeLineCount", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['NORMAL', 'MAKE_WHEN_SHORT', 'NO_STOCK'] }),
    __metadata("design:type", String)
], RecipeFactInputDto.prototype, "stockPolicy", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Boolean)
], RecipeFactInputDto.prototype, "isBulk", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Boolean)
], RecipeFactInputDto.prototype, "isActive", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Boolean)
], RecipeFactInputDto.prototype, "isService", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactInputDto.prototype, "takenFromGodownId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactInputDto.prototype, "takenFromGodownName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ enum: ['OWN_ROW', 'BULK_GODOWN', 'SHOP'] }),
    __metadata("design:type", String)
], RecipeFactInputDto.prototype, "takenFromRule", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ description: 'SALEABLE on hand at the Taken from godown, base unit' }),
    __metadata("design:type", Number)
], RecipeFactInputDto.prototype, "stockQty", void 0);
class RecipeFactUsedInDto {
    itemId;
    itemName;
    baseUnitName;
    qtyPer1;
    lineNo;
    choiceNo;
    isPackOfInput;
    stockPolicy;
    shelfMin;
    fillUpTo;
    onShelf;
}
exports.RecipeFactUsedInDto = RecipeFactUsedInDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], RecipeFactUsedInDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], RecipeFactUsedInDto.prototype, "itemName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactUsedInDto.prototype, "baseUnitName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], RecipeFactUsedInDto.prototype, "qtyPer1", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], RecipeFactUsedInDto.prototype, "lineNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], RecipeFactUsedInDto.prototype, "choiceNo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Boolean)
], RecipeFactUsedInDto.prototype, "isPackOfInput", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], RecipeFactUsedInDto.prototype, "stockPolicy", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: Number }),
    __metadata("design:type", Object)
], RecipeFactUsedInDto.prototype, "shelfMin", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: Number }),
    __metadata("design:type", Object)
], RecipeFactUsedInDto.prototype, "fillUpTo", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], RecipeFactUsedInDto.prototype, "onShelf", void 0);
class RecipeFactFamilyPartDto {
    itemId;
    itemName;
    qty;
    unitName;
    qtyPer1;
    inBase;
}
exports.RecipeFactFamilyPartDto = RecipeFactFamilyPartDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], RecipeFactFamilyPartDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], RecipeFactFamilyPartDto.prototype, "itemName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], RecipeFactFamilyPartDto.prototype, "qty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactFamilyPartDto.prototype, "unitName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], RecipeFactFamilyPartDto.prototype, "qtyPer1", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], RecipeFactFamilyPartDto.prototype, "inBase", void 0);
class RecipeFactFamilyDto {
    inputItemId;
    inputName;
    baseUnitName;
    looseQty;
    parts;
    total;
}
exports.RecipeFactFamilyDto = RecipeFactFamilyDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], RecipeFactFamilyDto.prototype, "inputItemId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], RecipeFactFamilyDto.prototype, "inputName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactFamilyDto.prototype, "baseUnitName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], RecipeFactFamilyDto.prototype, "looseQty", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [RecipeFactFamilyPartDto] }),
    __metadata("design:type", Array)
], RecipeFactFamilyDto.prototype, "parts", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", Number)
], RecipeFactFamilyDto.prototype, "total", void 0);
class RecipeFactBulkGodownDto {
    settingGodownId;
    settingGodownName;
    branchDefaultGodownId;
    branchDefaultGodownName;
}
exports.RecipeFactBulkGodownDto = RecipeFactBulkGodownDto;
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactBulkGodownDto.prototype, "settingGodownId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactBulkGodownDto.prototype, "settingGodownName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactBulkGodownDto.prototype, "branchDefaultGodownId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactBulkGodownDto.prototype, "branchDefaultGodownName", void 0);
class RecipeFactBranchDto {
    branchId;
    branchName;
    settingGodownId;
    settingGodownName;
    defaultGodownId;
    defaultGodownName;
}
exports.RecipeFactBranchDto = RecipeFactBranchDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid' }),
    __metadata("design:type", String)
], RecipeFactBranchDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], RecipeFactBranchDto.prototype, "branchName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactBranchDto.prototype, "settingGodownId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactBranchDto.prototype, "settingGodownName", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactBranchDto.prototype, "defaultGodownId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ nullable: true, type: String }),
    __metadata("design:type", Object)
], RecipeFactBranchDto.prototype, "defaultGodownName", void 0);
class RecipeFactsDto {
    inputs;
    usedIn;
    family;
    bulkGodown;
    branches;
}
exports.RecipeFactsDto = RecipeFactsDto;
__decorate([
    (0, swagger_1.ApiProperty)({ type: [RecipeFactInputDto] }),
    __metadata("design:type", Array)
], RecipeFactsDto.prototype, "inputs", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [RecipeFactUsedInDto] }),
    __metadata("design:type", Array)
], RecipeFactsDto.prototype, "usedIn", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: RecipeFactFamilyDto, nullable: true }),
    __metadata("design:type", Object)
], RecipeFactsDto.prototype, "family", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: RecipeFactBulkGodownDto }),
    __metadata("design:type", RecipeFactBulkGodownDto)
], RecipeFactsDto.prototype, "bulkGodown", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: [RecipeFactBranchDto] }),
    __metadata("design:type", Array)
], RecipeFactsDto.prototype, "branches", void 0);
class RecipeFactsSuccessDto {
    success;
    message;
    data;
}
exports.RecipeFactsSuccessDto = RecipeFactsSuccessDto;
__decorate([
    (0, swagger_1.ApiProperty)({ example: true }),
    __metadata("design:type", Boolean)
], RecipeFactsSuccessDto.prototype, "success", void 0);
__decorate([
    (0, swagger_1.ApiProperty)(),
    __metadata("design:type", String)
], RecipeFactsSuccessDto.prototype, "message", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({ type: RecipeFactsDto }),
    __metadata("design:type", RecipeFactsDto)
], RecipeFactsSuccessDto.prototype, "data", void 0);
//# sourceMappingURL=recipe-facts-response.dto.js.map