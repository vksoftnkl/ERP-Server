"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.madeFromItemFields = madeFromItemFields;
exports.retiredKitTicks = retiredKitTicks;
const module_service_utils_1 = require("../../../common/utils/module-service.utils");
const item_recipe_error_codes_1 = require("./item-recipe-error-codes");
function madeFromItemFields(record) {
    return {
        item_stock_policy: record.itemStockPolicy,
        item_stock_policy_at_bill: (0, item_recipe_error_codes_1.stockPolicyHonouredAtBill)(record.itemStockPolicy),
        item_is_pack_of_input: record.itemIsPackOfInput,
        item_packing_charge: record.itemPackingCharge == null ? 0 : (0, module_service_utils_1.toNumber)(record.itemPackingCharge),
        item_food_type: record.itemFoodType ?? null,
        item_label_note: record.itemLabelNote ?? null,
        item_is_scrap: record.itemIsScrap,
        item_scrap_rate: record.itemScrapRate == null ? null : (0, module_service_utils_1.toNumber)(record.itemScrapRate),
        item_scrap_of_item_id: record.itemScrapOfItemId ?? null,
    };
}
function retiredKitTicks(record) {
    return {
        item_is_kit: record.itemIsKit,
        item_auto_break: record.itemAutoBreak,
        item_auto_make: record.itemAutoMake,
    };
}
//# sourceMappingURL=item-made-from.fields.js.map