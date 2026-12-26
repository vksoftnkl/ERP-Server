/**
 * Kit phase 1 A (plan §6.3) — the item card's Made from tab, the Scrap fields and the bulk
 * godown rows: every refusal carries one of these as `errors[].code`; the wording rows are in
 * fixed.error_message / prisma/seed/Error_Messages.json (catalogue 2026-11-29.1, migration
 * 20261129100000_kit_p1_made_from; the review fix batch's SCRAP_OF_SELF, IS_HAMPER_INPUT and
 * INPUT_NO_STOCK: migration 20261129100100_kit_p1_a_wording). The `{name}`
 * placeholders of the wording are filled from each error's `params`. Never reuse a code for a
 * different meaning.
 *
 * (ITEM_IN_USE — the delete refusal, and turning an input into "No stock of its own" — is the
 * item master's: ItemErrorCode.IN_USE, params what / count.)
 *
 * (APP_SETTING_BULK_GODOWN_INVALID is the App Settings module's: AppSettingsErrorCode.)
 */
export enum ItemRecipeErrorCode {
  /** 403 — GET /items/recipe/facts without View on menu 29 (Items). */
  RIGHT_VIEW = 'ITEM_RECIPE_RIGHT_VIEW',
  /** 422 — an input is the item itself. */
  INPUT_SELF = 'ITEM_RECIPE_INPUT_SELF',
  /** 422 — "Scrap of" names the item itself (field item_scrap_of_item_id). params: item. */
  SCRAP_OF_SELF = 'ITEM_SCRAP_OF_SELF',
  /** 422 — one input item on two rows (first choice or "or"). params: input. */
  INPUT_TWICE = 'ITEM_RECIPE_INPUT_TWICE',
  /** 422 — an input has a recipe that is not a pack (Q10: one level). params: input. */
  INPUT_IS_HAMPER = 'ITEM_RECIPE_INPUT_IS_HAMPER',
  /** 422 — this item is an input of a hamper and is given a recipe that is not a pack (a hamper
   *  inside a hamper, Q10). params: item (this item), hamper (the first hamper it goes into). */
  IS_HAMPER_INPUT = 'ITEM_RECIPE_IS_HAMPER_INPUT',
  /** 422 — the item is ticked "A pack of its input" and its input has a recipe. params: input. */
  PACK_INPUT_HAS_RECIPE = 'ITEM_RECIPE_PACK_INPUT_HAS_RECIPE',
  /** 422 — giving a recipe to an item that is the input of a pack. params: item, pack. */
  USED_AS_PACK_INPUT = 'ITEM_RECIPE_USED_AS_PACK_INPUT',
  /** 422 — "A pack of its input" with 0 or 2+ input lines ("or" rows are fine). */
  PACK_NEEDS_ONE_INPUT = 'ITEM_RECIPE_PACK_NEEDS_ONE_INPUT',
  /** 422 — Stock policy not Normal and no input row. params: policy. */
  POLICY_NEEDS_RECIPE = 'ITEM_RECIPE_POLICY_NEEDS_RECIPE',
  /** 422 — Stock policy set to "No stock of its own" while the item has stock. params: item, qty, branch. */
  NO_STOCK_HAS_STOCK = 'ITEM_RECIPE_NO_STOCK_HAS_STOCK',
  /** 422 — Qty per 1 not above 0 at the column's 6 dp (NIT 10: 0.0000004 is 0). params: unit
   *  (the made item's base unit). */
  QTY_INVALID = 'ITEM_RECIPE_QTY_INVALID',
  /** 422 — Allowed loss below 0, or 100 and above, at the column's 4 dp (NIT 10: 99.99995 is 100). */
  LOSS_INVALID = 'ITEM_RECIPE_LOSS_INVALID',
  /** 422 — an input that is a service, deleted, inactive, unknown or another company's. params: input. */
  INPUT_NOT_STOCK = 'ITEM_RECIPE_INPUT_NOT_STOCK',
  /** 422 — NIT 6: a newly picked input whose Stock policy is "No stock of its own" (it holds no
   *  stock to take from). params: input. */
  INPUT_NO_STOCK = 'ITEM_RECIPE_INPUT_NO_STOCK',
  /** 409, confirmable — the item's GST % is below the highest first-choice input's (Q24); re-post with
   *  item_recipe_gst_confirmed. params: item, rate, input, inputRate. */
  GST_BELOW_INPUT = 'ITEM_RECIPE_GST_BELOW_INPUT',
  /** 422 — Scrap rate / Scrap of on an item not ticked Scrap. */
  SCRAP_FIELDS_WITHOUT_TICK = 'ITEM_SCRAP_FIELDS_WITHOUT_TICK',
  /** 422 — a bulk godown row whose godown is not a live godown of its branch. params: godown, branch. */
  BULK_GODOWN_NOT_IN_BRANCH = 'ITEM_BULK_GODOWN_NOT_IN_BRANCH',
  /** 422 — two bulk godown rows for one branch. params: branch. */
  BULK_GODOWN_TWICE = 'ITEM_BULK_GODOWN_TWICE',
}

/** The Stock policy values (ck_item_stock_policy). */
export const STOCK_POLICIES = ['NORMAL', 'MAKE_WHEN_SHORT', 'NO_STOCK'] as const;
export type StockPolicy = (typeof STOCK_POLICIES)[number];

/** The Food type values on a pack label (ck_item_food_type). */
export const FOOD_TYPES = ['VEG', 'NON_VEG', 'NOT_FOOD'] as const;
export type FoodType = (typeof FOOD_TYPES)[number];

/** The policies' words, as the card's drop-down says them (the {policy} of POLICY_NEEDS_RECIPE). */
export const STOCK_POLICY_WORDS: Readonly<Record<StockPolicy, string>> = {
  NORMAL: 'Normal',
  MAKE_WHEN_SHORT: 'Make when short at the bill',
  NO_STOCK: 'No stock of its own',
};

/**
 * N3 (user 2026-11-28): the bill honours NO_STOCK since meat shop step 5 (its inputs' stock
 * moves); MAKE_WHEN_SHORT only from kit phase C: until then it sells from stock like NORMAL. The card answer carries this flag
 * (`item_stock_policy_at_bill`) so the screen knows when to show its amber line. Flip it here
 * when phase C ships.
 */
export function stockPolicyHonouredAtBill(policy: string | null | undefined): boolean {
  return (policy ?? 'NORMAL') === 'NORMAL' || policy === 'NO_STOCK';
}

/** The setting that names a branch's bulk godown (UUID, max scope BRANCH). */
export { BULK_GODOWN_SETTING_KEY } from 'src/modules/settings/appSettings/app-settings.validation';

/** Menu 29 (Items): the facts route needs View on it. */
export const ITEMS_MENU_ID = 29;

/** The column scales of item_recipe_input (NIT 10): figures are rounded to them before any check. */
export const RECIPE_QTY_DP = 6;
export const RECIPE_LOSS_DP = 4;
/**
 * The {what} of ITEM_IN_USE when live Made from recipes take the item as an input: the item
 * delete's reason (ITEM_DELETE_REFERENCES) and turning an input into No stock (NIT 6).
 */
export const MADE_FROM_USERS_WORDS = 'Made from recipes of other items';
