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
var __param = (this && this.__param) || function (paramIndex, decorator) {
    return function (target, key) { decorator(target, key, paramIndex); }
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ItemRecipeController = void 0;
const common_1 = require("@nestjs/common");
const swagger_1 = require("@nestjs/swagger");
const api_version_1 = require("../../../common/constants/api-version");
const http_error_response_dto_1 = require("../../../common/dto/http-error-response.dto");
const item_exception_filter_1 = require("../items-master/item-exception.filter");
const item_response_dto_1 = require("../items-master/dto/item-response.dto");
const recipe_facts_query_dto_1 = require("./dto/recipe-facts-query.dto");
const recipe_facts_response_dto_1 = require("./dto/recipe-facts-response.dto");
const item_recipe_service_1 = require("./item-recipe.service");
let ItemRecipeController = class ItemRecipeController {
    itemRecipeService;
    constructor(itemRecipeService) {
        this.itemRecipeService = itemRecipeService;
    }
    async facts(query) {
        const data = await this.itemRecipeService.facts(query);
        return {
            success: true,
            message: `${data.inputs.length} input${data.inputs.length === 1 ? '' : 's'}, used in ${data.usedIn.length}`,
            data,
        };
    }
};
exports.ItemRecipeController = ItemRecipeController;
__decorate([
    (0, common_1.Get)('facts'),
    (0, common_1.Version)(api_version_1.API_VERSION),
    (0, swagger_1.ApiOperation)({
        summary: "Made from tab (menu 29, Ctrl+5): the inputs' line costs, stock, Taken from, Used in and family",
        description: 'Kit phase 1 A (plan 2026-11-27 §6.2). Needs View on menu 29 (403 ITEM_RECIPE_RIGHT_VIEW). ' +
            'inputs[] = the item\'s saved recipe inputs (all lines, "or" rows too) plus inputIds (typed, not ' +
            "saved): GST %, line cost w/o GST per 1 of the input's base unit (lineCostSource LINE = its " +
            'base-unit price line in force at the branch — the newest MRP line of an MRP item, the ' +
            "branch's own before the All branches one; RECIPE = a pack's own recipe cost; NONE), " +
            "Taken from (OWN_ROW = the input's Bulk godown row for the branch; BULK_GODOWN = the " +
            "branch's inventory.bulk_godown when the input is a bulk; SHOP = the branch's default " +
            'godown) and SALEABLE stock there (base unit). usedIn[] = items made from itemId, with this ' +
            "branch's Reorder min / max of their base unit at the shop godown and their stock there. " +
            'family = a bulk and its packs ("A pack of its input", first choice) at the branch: itemId\'s ' +
            "own when it is such a bulk, else its first input's when itemId is a pack or that input is a " +
            'bulk; null otherwise. bulkGodown / branches[] = the setting and the shop per branch. All ' +
            'costs are WITHOUT GST; the card makes the with-GST figure as stockCostWithGst does.',
    }),
    (0, swagger_1.ApiOkResponse)({ type: recipe_facts_response_dto_1.RecipeFactsSuccessDto }),
    (0, swagger_1.ApiBadRequestResponse)({ type: item_response_dto_1.ItemErrorResponseDto }),
    (0, swagger_1.ApiForbiddenResponse)({ type: item_response_dto_1.ItemErrorResponseDto, description: 'ITEM_RECIPE_RIGHT_VIEW' }),
    __param(0, (0, common_1.Query)()),
    __metadata("design:type", Function),
    __metadata("design:paramtypes", [recipe_facts_query_dto_1.RecipeFactsQueryDto]),
    __metadata("design:returntype", Promise)
], ItemRecipeController.prototype, "facts", null);
exports.ItemRecipeController = ItemRecipeController = __decorate([
    (0, swagger_1.ApiTags)('Items'),
    (0, swagger_1.ApiBearerAuth)('access-token'),
    (0, swagger_1.ApiUnauthorizedResponse)({ type: http_error_response_dto_1.HttpErrorResponseDto }),
    (0, common_1.Controller)('items/recipe'),
    (0, common_1.UseFilters)(item_exception_filter_1.ItemExceptionFilter),
    __metadata("design:paramtypes", [item_recipe_service_1.ItemRecipeService])
], ItemRecipeController);
//# sourceMappingURL=item-recipe.controller.js.map