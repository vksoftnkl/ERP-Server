"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.MADE_FROM_USERS_WORDS = exports.RECIPE_LOSS_DP = exports.RECIPE_QTY_DP = exports.ITEMS_MENU_ID = exports.BULK_GODOWN_SETTING_KEY = exports.STOCK_POLICY_WORDS = exports.FOOD_TYPES = exports.STOCK_POLICIES = exports.ItemRecipeErrorCode = void 0;
exports.stockPolicyHonouredAtBill = stockPolicyHonouredAtBill;
var ItemRecipeErrorCode;
(function (ItemRecipeErrorCode) {
    ItemRecipeErrorCode["RIGHT_VIEW"] = "ITEM_RECIPE_RIGHT_VIEW";
    ItemRecipeErrorCode["INPUT_SELF"] = "ITEM_RECIPE_INPUT_SELF";
    ItemRecipeErrorCode["SCRAP_OF_SELF"] = "ITEM_SCRAP_OF_SELF";
    ItemRecipeErrorCode["INPUT_TWICE"] = "ITEM_RECIPE_INPUT_TWICE";
    ItemRecipeErrorCode["INPUT_IS_HAMPER"] = "ITEM_RECIPE_INPUT_IS_HAMPER";
    ItemRecipeErrorCode["IS_HAMPER_INPUT"] = "ITEM_RECIPE_IS_HAMPER_INPUT";
    ItemRecipeErrorCode["PACK_INPUT_HAS_RECIPE"] = "ITEM_RECIPE_PACK_INPUT_HAS_RECIPE";
    ItemRecipeErrorCode["USED_AS_PACK_INPUT"] = "ITEM_RECIPE_USED_AS_PACK_INPUT";
    ItemRecipeErrorCode["PACK_NEEDS_ONE_INPUT"] = "ITEM_RECIPE_PACK_NEEDS_ONE_INPUT";
    ItemRecipeErrorCode["POLICY_NEEDS_RECIPE"] = "ITEM_RECIPE_POLICY_NEEDS_RECIPE";
    ItemRecipeErrorCode["NO_STOCK_HAS_STOCK"] = "ITEM_RECIPE_NO_STOCK_HAS_STOCK";
    ItemRecipeErrorCode["QTY_INVALID"] = "ITEM_RECIPE_QTY_INVALID";
    ItemRecipeErrorCode["LOSS_INVALID"] = "ITEM_RECIPE_LOSS_INVALID";
    ItemRecipeErrorCode["INPUT_NOT_STOCK"] = "ITEM_RECIPE_INPUT_NOT_STOCK";
    ItemRecipeErrorCode["INPUT_NO_STOCK"] = "ITEM_RECIPE_INPUT_NO_STOCK";
    ItemRecipeErrorCode["GST_BELOW_INPUT"] = "ITEM_RECIPE_GST_BELOW_INPUT";
    ItemRecipeErrorCode["SCRAP_FIELDS_WITHOUT_TICK"] = "ITEM_SCRAP_FIELDS_WITHOUT_TICK";
    ItemRecipeErrorCode["BULK_GODOWN_NOT_IN_BRANCH"] = "ITEM_BULK_GODOWN_NOT_IN_BRANCH";
    ItemRecipeErrorCode["BULK_GODOWN_TWICE"] = "ITEM_BULK_GODOWN_TWICE";
})(ItemRecipeErrorCode || (exports.ItemRecipeErrorCode = ItemRecipeErrorCode = {}));
exports.STOCK_POLICIES = ['NORMAL', 'MAKE_WHEN_SHORT', 'NO_STOCK'];
exports.FOOD_TYPES = ['VEG', 'NON_VEG', 'NOT_FOOD'];
exports.STOCK_POLICY_WORDS = {
    NORMAL: 'Normal',
    MAKE_WHEN_SHORT: 'Make when short at the bill',
    NO_STOCK: 'No stock of its own',
};
function stockPolicyHonouredAtBill(policy) {
    return (policy ?? 'NORMAL') === 'NORMAL';
}
var app_settings_validation_1 = require("../../settings/appSettings/app-settings.validation");
Object.defineProperty(exports, "BULK_GODOWN_SETTING_KEY", { enumerable: true, get: function () { return app_settings_validation_1.BULK_GODOWN_SETTING_KEY; } });
exports.ITEMS_MENU_ID = 29;
exports.RECIPE_QTY_DP = 6;
exports.RECIPE_LOSS_DP = 4;
exports.MADE_FROM_USERS_WORDS = 'Made from recipes of other items';
//# sourceMappingURL=item-recipe-error-codes.js.map