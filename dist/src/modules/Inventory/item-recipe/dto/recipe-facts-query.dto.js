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
exports.RecipeFactsQueryDto = exports.ALL_BRANCHES_SCOPE = exports.MAX_FACT_SCOPES = exports.MAX_FACT_INPUTS = void 0;
const swagger_1 = require("@nestjs/swagger");
const class_transformer_1 = require("class-transformer");
const class_validator_1 = require("class-validator");
const dtoDecorators_1 = require("../../../../common/dto/dtoDecorators");
exports.MAX_FACT_INPUTS = 100;
exports.MAX_FACT_SCOPES = 50;
exports.ALL_BRANCHES_SCOPE = 'ALL';
const SCOPE_PATTERN = /^(ALL|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;
const toIdList = (value) => {
    if (value === undefined || value === null || value === '') {
        return undefined;
    }
    const asText = (v) => typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '';
    const parts = Array.isArray(value)
        ? value.flatMap((v) => asText(v).split(','))
        : asText(value).split(',');
    return parts.map((part) => part.trim()).filter((part) => part.length > 0);
};
const toScopeList = (value) => {
    const list = toIdList(value);
    return list === undefined
        ? undefined
        : [
            ...new Set(list.map((part) => part.toUpperCase() === exports.ALL_BRANCHES_SCOPE ? exports.ALL_BRANCHES_SCOPE : part.toLowerCase())),
        ];
};
class RecipeFactsQueryDto {
    companyId;
    branchId;
    itemId;
    inputIds;
    scopes;
}
exports.RecipeFactsQueryDto = RecipeFactsQueryDto;
__decorate([
    (0, swagger_1.ApiProperty)({ format: 'uuid', description: 'The company the card is open in.' }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], RecipeFactsQueryDto.prototype, "companyId", void 0);
__decorate([
    (0, swagger_1.ApiProperty)({
        format: 'uuid',
        description: 'The branch whose line costs, stock and Taken from godowns are read (the login branch).',
    }),
    (0, dtoDecorators_1.RequiredUuid)(),
    __metadata("design:type", String)
], RecipeFactsQueryDto.prototype, "branchId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        format: 'uuid',
        description: 'The item on the card; absent for a new item. Its saved recipe inputs are always in inputs[]; ' +
            'its Used in and family are answered.',
    }),
    (0, dtoDecorators_1.OptionalUuid)(),
    __metadata("design:type", String)
], RecipeFactsQueryDto.prototype, "itemId", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        example: '019d43f8-eb4c-7699-9572-3a87b8cbedb6,01a08ab5-2167-70cd-b769-8a20c8fc5e7e',
        description: `Inputs typed on the card but not saved yet: a comma list of item ids (at most ${exports.MAX_FACT_INPUTS}). Unknown ids are left out of inputs[].`,
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => toIdList(value)),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(exports.MAX_FACT_INPUTS),
    (0, class_validator_1.IsUUID)('all', { each: true }),
    __metadata("design:type", Array)
], RecipeFactsQueryDto.prototype, "inputIds", void 0);
__decorate([
    (0, swagger_1.ApiPropertyOptional)({
        type: String,
        example: 'ALL,019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab',
        description: `S2 (fix batch 11-28, user: exact now): the scopes of the card's price lines — ALL (an All ` +
            `branches line) and / or branch ids, a comma list (at most ${exports.MAX_FACT_SCOPES}). Each inputs[] ` +
            'row then answers lineCostWotByScope: its line cost w/o GST at each scope, read exactly as ' +
            'RP7 reads it for a line of that scope. A store login may name only ALL and its own branch; ' +
            'head office any branch of companyId.',
    }),
    (0, class_validator_1.IsOptional)(),
    (0, class_transformer_1.Transform)(({ value }) => toScopeList(value)),
    (0, class_validator_1.IsArray)(),
    (0, class_validator_1.ArrayMaxSize)(exports.MAX_FACT_SCOPES),
    (0, class_validator_1.Matches)(SCOPE_PATTERN, {
        each: true,
        message: 'each value in scopes must be ALL or a branch id',
    }),
    __metadata("design:type", Array)
], RecipeFactsQueryDto.prototype, "scopes", void 0);
//# sourceMappingURL=recipe-facts-query.dto.js.map