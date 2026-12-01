"use strict";
var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.ItemRecipeModule = void 0;
const common_1 = require("@nestjs/common");
const app_settings_module_1 = require("../../settings/appSettings/app-settings.module");
const item_price_log_module_1 = require("../item-price-log/item-price-log.module");
const item_recipe_controller_1 = require("./item-recipe.controller");
const item_recipe_gateway_1 = require("./item-recipe.gateway");
const item_recipe_service_1 = require("./item-recipe.service");
let ItemRecipeModule = class ItemRecipeModule {
};
exports.ItemRecipeModule = ItemRecipeModule;
exports.ItemRecipeModule = ItemRecipeModule = __decorate([
    (0, common_1.Module)({
        imports: [app_settings_module_1.AppSettingsModule, item_price_log_module_1.ItemPriceLogModule],
        controllers: [item_recipe_controller_1.ItemRecipeController],
        providers: [item_recipe_service_1.ItemRecipeService, item_recipe_gateway_1.ItemRecipeGateway],
        exports: [item_recipe_service_1.ItemRecipeService, item_recipe_gateway_1.ItemRecipeGateway],
    })
], ItemRecipeModule);
//# sourceMappingURL=item-recipe.module.js.map