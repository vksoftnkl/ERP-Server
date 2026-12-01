export declare enum ItemRecipeErrorCode {
    RIGHT_VIEW = "ITEM_RECIPE_RIGHT_VIEW",
    INPUT_SELF = "ITEM_RECIPE_INPUT_SELF",
    SCRAP_OF_SELF = "ITEM_SCRAP_OF_SELF",
    INPUT_TWICE = "ITEM_RECIPE_INPUT_TWICE",
    INPUT_IS_HAMPER = "ITEM_RECIPE_INPUT_IS_HAMPER",
    IS_HAMPER_INPUT = "ITEM_RECIPE_IS_HAMPER_INPUT",
    PACK_INPUT_HAS_RECIPE = "ITEM_RECIPE_PACK_INPUT_HAS_RECIPE",
    USED_AS_PACK_INPUT = "ITEM_RECIPE_USED_AS_PACK_INPUT",
    PACK_NEEDS_ONE_INPUT = "ITEM_RECIPE_PACK_NEEDS_ONE_INPUT",
    POLICY_NEEDS_RECIPE = "ITEM_RECIPE_POLICY_NEEDS_RECIPE",
    NO_STOCK_HAS_STOCK = "ITEM_RECIPE_NO_STOCK_HAS_STOCK",
    QTY_INVALID = "ITEM_RECIPE_QTY_INVALID",
    LOSS_INVALID = "ITEM_RECIPE_LOSS_INVALID",
    INPUT_NOT_STOCK = "ITEM_RECIPE_INPUT_NOT_STOCK",
    INPUT_NO_STOCK = "ITEM_RECIPE_INPUT_NO_STOCK",
    GST_BELOW_INPUT = "ITEM_RECIPE_GST_BELOW_INPUT",
    SCRAP_FIELDS_WITHOUT_TICK = "ITEM_SCRAP_FIELDS_WITHOUT_TICK",
    BULK_GODOWN_NOT_IN_BRANCH = "ITEM_BULK_GODOWN_NOT_IN_BRANCH",
    BULK_GODOWN_TWICE = "ITEM_BULK_GODOWN_TWICE"
}
export declare const STOCK_POLICIES: readonly ["NORMAL", "MAKE_WHEN_SHORT", "NO_STOCK"];
export type StockPolicy = (typeof STOCK_POLICIES)[number];
export declare const FOOD_TYPES: readonly ["VEG", "NON_VEG", "NOT_FOOD"];
export type FoodType = (typeof FOOD_TYPES)[number];
export declare const STOCK_POLICY_WORDS: Readonly<Record<StockPolicy, string>>;
export declare function stockPolicyHonouredAtBill(policy: string | null | undefined): boolean;
export { BULK_GODOWN_SETTING_KEY } from "../../settings/appSettings/app-settings.validation";
export declare const ITEMS_MENU_ID = 29;
export declare const RECIPE_QTY_DP = 6;
export declare const RECIPE_LOSS_DP = 4;
export declare const MADE_FROM_USERS_WORDS = "Made from recipes of other items";
