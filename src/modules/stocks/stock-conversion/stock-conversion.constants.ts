import type { StockVoucherTypeRules } from '../stock-voucher/types/stock-voucher.types';
import { TxnStatusDocType } from 'src/common/txn-status-log/txn-status-log.helper';

/**
 * Kit phase 1 B1 — Stock Conversion, menu 43 (plan inventory/kit-repack/
 * plan-kit-phase-1-2026-11-27.md §9–§11, §15, §16). Every name the module shares with the
 * database and the other modules lives here.
 */

/** fixed.menu_master 43 "Stock Conversion": verbs VIEW, CREATE, EDIT, PRINT, EXPORT, POST, CANCEL. */
export const STOCK_CONVERSION_MENU_ID = 43;

/** assertMenuRight's family: SCV_RIGHT_VIEW / _CREATE / _EDIT / _POST / _CANCEL / _PRINT. */
export const SCV_RIGHT_PREFIX = 'SCV';

/**
 * The document type everywhere it is named: txn_status_log (module INVENTORY — ck_tsl_src_module
 * has no STOCK), the shadow vouchers' svh_link_src_doc_type, the stock ledger's sml_src_doc_type,
 * the accounts voucher's avh_src_doc_type, the print purpose and /txn/adjacent.
 */
export const SCV_DOC_TYPE = 'STOCK_CONVERSION';
export const SCV_STATUS_DOC_TYPE = TxnStatusDocType.STOCK_CONVERSION;

/** svh_link_src_module / sml_src_module / avh_src_module (ck_sml_src_module has STOCK). */
export const SCV_SRC_MODULE = 'STOCK';

/** accounts.acc_voucher_types.vchr_type_code of the accounts voucher (looked up by CODE). */
export const SCV_VOUCHER_TYPE_CODE = 'SCV';

/** The audit screen (audit-screen-menus.constants.ts maps it to menu 43). */
export const SCV_AUDIT = { screenName: 'Stock Conversion', tableName: 'stock_conversion' } as const;

/** The refno prefix: SCV/2026-2027/D14/00012. */
export const SCV_REFNO_PREFIX = 'SCV';

/** N4 — the company setting naming the empty-bag scrap item (UUID, max scope COMPANY). */
export const EMPTY_BAG_SETTING_KEY = 'inventory.empty_bag_item';

/** The ledger roles of the accounts voucher (N1 / N2; migration 20261130100000 §6). */
export const SCV_LEDGER_ROLES = {
  INVENTORY: 'INVENTORY',
  PACKING_CHARGES: 'PACKING_CHARGES',
  PACKING_LOSS: 'PACKING_LOSS',
} as const;

export const SCV_MODES = ['MAKE', 'BREAK'] as const;
export type ScvMode = (typeof SCV_MODES)[number];
export type ScvStatus = 'DRAFT' | 'POSTED' | 'CANCELLED';
/** The title the screen shows: Repack when every made line is a pack, else Make; Break. */
export type ScvTitle = 'REPACK' | 'MAKE' | 'BREAK';

/** Scales: rates 6 dp, money 2 dp, quantities 6 dp (decision 14; the columns' scales). */
export const RATE_DP = 6;
export const MONEY_DP = 2;
export const QTY_DP = 6;

/**
 * The two shadow stock vouchers a post writes (plan §11.1 / §11.3), each through
 * StockPostingService with `ledgerSource` STOCK / STOCK_CONVERSION, so the per-voucher accounts
 * posting is skipped (the entry writes ONE SCV voucher itself, PERPETUAL only).
 *
 * The OUT voucher's lines all NAME their lot (the service picks per input by the item's issue
 * strategy): the engine's own pick reads each lotless line against the balance as it stood
 * before the post, so several lines of one input (one per use) would all take the same first lot.
 */
export const REPACK_OUT_RULES: StockVoucherTypeRules = {
  voucherType: 'REPACK_OUT',
  typeCode: 'SCV',
  displayName: 'Stock Conversion',
  requiresToGodown: false,
  requiresFromGodown: true,
  isInward: false,
  ledgerTxnTypes: ['REPACK_OUT'],
  quantityMode: 'QTY',
  defaultRateSource: 'AVG_COST',
  allowsCount: false,
  allowsToBranch: false,
  allowsLot: true,
  postShape: 'SIMPLE',
  auditScreenName: SCV_AUDIT.screenName,
  statusDocType: SCV_STATUS_DOC_TYPE,
};

export const REPACK_IN_RULES: StockVoucherTypeRules = {
  voucherType: 'REPACK_IN',
  typeCode: 'SCV',
  displayName: 'Stock Conversion',
  requiresToGodown: true,
  requiresFromGodown: false,
  isInward: true,
  ledgerTxnTypes: ['REPACK_IN'],
  quantityMode: 'QTY',
  // MANUAL: the line states its cost; a 0 (a scrap line with no rate) stays 0.
  defaultRateSource: 'MANUAL',
  allowsCount: false,
  allowsToBranch: false,
  allowsLot: true,
  postShape: 'SIMPLE',
  auditScreenName: SCV_AUDIT.screenName,
  statusDocType: SCV_STATUS_DOC_TYPE,
};

/**
 * Plan §10.4 (+ the review carry-over SCV_INPUT_NO_STOCK, + SCV_NUMBER_TAKEN): every refusal's
 * `errors[].code`. Wording rows: fixed.error_message / prisma/seed/Error_Messages.json (migration
 * 20261130100000 §14; SCV_NUMBER_TAKEN and the SCV_SCRAP_FROM_INVALID rule=MISSING variant in the
 * seed catalogue 2026-11-29.5). The `{name}` placeholders are filled from each error's `params`.
 */
export enum ScvErrorCode {
  /** 404 — unknown id, another branch. */
  NOT_FOUND = 'SCV_NOT_FOUND',
  /** 409 — save / post of a POSTED or CANCELLED entry. params: status, refno. */
  NOT_DRAFT = 'SCV_NOT_DRAFT',
  /** 422 — the mode changed after the first save. params: mode. */
  MODE_LOCKED = 'SCV_MODE_LOCKED',
  /** 422 — nothing with a qty. */
  NO_LINES = 'SCV_NO_LINES',
  /** 422 — one item on two lines. params: item. */
  ITEM_TWICE = 'SCV_ITEM_TWICE',
  /** 422 — a Make line's item has no Made from. params: item. */
  ITEM_NO_RECIPE = 'SCV_ITEM_NO_RECIPE',
  /** 422 — a Make line's item is "No stock of its own" (N3). params: item. */
  ITEM_NO_STOCK = 'SCV_ITEM_NO_STOCK',
  /** 422 — an item made on the entry also goes into it (Q10). params: item. */
  ITEM_IS_INPUT = 'SCV_ITEM_IS_INPUT',
  /** 422 — an "or" pick not on the recipe (rule=CLEANING: the shop app's bird is not in the meat's Made from). params: input, item. */
  CHOICE_NOT_LISTED = 'SCV_CHOICE_NOT_LISTED',
  /** 422 — a recipe with two rows for one line + choice (offline sync). params: item. */
  RECIPE_BROKEN = 'SCV_RECIPE_BROKEN',
  /** 422 — a recipe input whose Stock policy is "No stock of its own" (review N8). params: input, item. */
  INPUT_NO_STOCK = 'SCV_INPUT_NO_STOCK',
  /** 422 — an input short and its policy does not allow negative stock. params: input, godown, have, needed, canMake. */
  INPUT_SHORT = 'SCV_INPUT_SHORT',
  /** 422 — actual used below needed + same-material scrap. params: input, actual, needed. */
  ACTUAL_BELOW_NEEDED = 'SCV_ACTUAL_BELOW_NEEDED',
  /** 409, confirmable (confirmAboveLoss) — loss above allowed. params: input, loss, lossPct, needed, allowedPct, allowedQty, writtenOff. */
  LOSS_ABOVE_ALLOWED = 'SCV_LOSS_ABOVE_ALLOWED',
  /** 422 — a typed expiry later than the input lots' cap. params: item, cap, lot, input. */
  EXPIRY_AFTER_INPUT = 'SCV_EXPIRY_AFTER_INPUT',
  /** 422 — expiry before packed on. */
  EXPIRY_BEFORE_PACKED = 'SCV_EXPIRY_BEFORE_PACKED',
  /** 422 — a scrap line's item is not ticked Scrap. params: item. */
  SCRAP_NOT_SCRAP_ITEM = 'SCV_SCRAP_NOT_SCRAP_ITEM',
  /** 422 — a scrap line's From input is not an input of the entry (rule=MISSING: none named on a several-input Make). params: input / item. */
  SCRAP_FROM_INVALID = 'SCV_SCRAP_FROM_INVALID',
  /** 422 — a typed RET above the MRP. params: price, mrp. */
  PRICE_ABOVE_MRP = 'SCV_PRICE_ABOVE_MRP',
  /** 422 (restrict) / 409 confirmable (warning) — RET below this Make's cost with GST. params: price, item, cost. */
  PRICE_BELOW_COST = 'SCV_PRICE_BELOW_COST',
  /**
   * 422 — a godown of another branch. params: godown. Field (fix batch 2, NIT 6): header.toGodownId,
   * header.fromGodownId (Break), inputs.N.fromGodownId (a Make input row), scrap.N.intoGodownId.
   */
  GODOWN_NOT_IN_BRANCH = 'SCV_GODOWN_NOT_IN_BRANCH',
  /**
   * RETIRED 15-12 (txn date rule on menu 43): no route raises it; a date outside the year is the guard's
   * TXN_DATE_OUTSIDE_YEAR (field header.docDate). Kept for its catalogue row and older clients.
   */
  DATE_OUTSIDE_YEAR = 'SCV_DATE_OUTSIDE_YEAR',
  /** 422 — a Break line without a lot. params: item. */
  BREAK_LOT_REQUIRED = 'SCV_BREAK_LOT_REQUIRED',
  /** 422 — the lot was not made by a posted Make of this branch. params: batch, item. */
  BREAK_NOT_MADE_HERE = 'SCV_BREAK_NOT_MADE_HERE',
  /** 422 — qty to break above the lot's stock in the From godown. params: godown, have, item, batch. */
  BREAK_ABOVE_STOCK = 'SCV_BREAK_ABOVE_STOCK',
  /** 422 — Back above the default. params: input, default, qty, item. */
  BREAK_BACK_ABOVE = 'SCV_BREAK_BACK_ABOVE',
  /** 422 — cancel with no reason. */
  CANCEL_REASON_REQUIRED = 'SCV_CANCEL_REASON_REQUIRED',
  /** 409 — something the posted entry brought in has left since. params: qty, item, batch, godown. rule TEST: the inward of a test average whose cleaning still stands (+ refno). rule LATER: a Shop inward with a later paper of its cutting item (+ refno, what). */
  CANCEL_OUTPUT_USED = 'SCV_CANCEL_OUTPUT_USED',
  /** 409 — the per-device number was taken at the same moment (ux_scv_slno / ux_scv_refno only, never a PK clash). */
  NUMBER_TAKEN = 'SCV_NUMBER_TAKEN',
  /**
   * 409 (U1, 11-30; stage POST since fix batch 2, V2) — a Make input whose only stock left in its
   * From godown is in lots that expired before the entry date (those lots are never picked). A draft
   * saves; /post and /save with post refuse it. Field inputs.N.fromGodownId. params: input, godown.
   */
  INPUT_ONLY_EXPIRED = 'SCV_INPUT_ONLY_EXPIRED',
  /**
   * 422 (fix batch 2, V4 b) — a made item that is missing, deleted or switched off: at /validate and
   * /save (split from SCV_ITEM_NO_RECIPE, which is now only "no recipe rows"), and at /post of a draft
   * saved before the item was switched off. Field items.N.itemId, line N. params: item.
   */
  ITEM_INACTIVE = 'SCV_ITEM_INACTIVE',
  /**
   * 422 (U3, 11-30) — scrap worth more than its input: a Make input's scrap + written off above its
   * OUT value; a Break's scrap above the value broken. Field scrap.N.qty (the input's largest scrap
   * line). params: scrap, scrapValue, input, outValue (Make: the OUT value less what is written off).
   */
  SCRAP_ABOVE_INPUT = 'SCV_SCRAP_ABOVE_INPUT',
  /**
   * 422 (review N5, 11-30) — a made / broken item, a scrap item or the packer of another company
   * (NULL-company items and employees pass). Fields items.N.itemId / scrap.N.itemId /
   * header.packedByEmpId. params: what (item | scrap item | packer), name.
   */
  COMPANY_MISMATCH = 'SCV_COMPANY_MISMATCH',
  /** 422 at the post (meat shop step 4) — an input counted with weight has no count. Field inputs.N.count. params: input. */
  COUNT_REQUIRED = 'SCV_COUNT_REQUIRED',
  /** 422 at the post — no kg typed and no receipt to take the kg a bird from. Field inputs.N.actualUsed. params: input. */
  COUNT_KG_REQUIRED = 'SCV_COUNT_KG_REQUIRED',
  /**
   * The typed kg ÷ birds is outside the item's limits: 409 confirmable (confirmKgPerCount), or 422 rule REFUSE when
   * meatshop.kg_per_bird_check says so. Field inputs.N.actualUsed. params: input, kg, limits.
   */
  COUNT_KG_OUTSIDE = 'SCV_COUNT_KG_OUTSIDE',
  /** 422 at the post — a cleaning must say who cleaned. Field header.packedByEmpId. */
  CLEANED_BY_REQUIRED = 'SCV_CLEANED_BY_REQUIRED',
  /**
   * 422, only /mobile/cleaning/save — the bird sent is not ticked "Count with weight" (any more), so the Make would lose
   * its birds. Field inputItemId. params: input.
   */
  INPUT_NOT_COUNTED = 'SCV_INPUT_NOT_COUNTED',
  /**
   * 422 (meat shop step 8b) — a Shop inward makes one live item from one other live item, 1 kg for 1 kg. rule ONE_FOR_ONE at
   * the post: its Made from is something else, or the entry has more lines or inputs. params: item, input.
   */
  INWARD_NOT_LIVE_ITEMS = 'SHOP_INWARD_NOT_LIVE_ITEMS',
  /** 422 (meat shop step 8b) — a Shop inward without the kg on the scale; rule SAME_KG: Actual used is not the kg made. params: item, made, actual. */
  INWARD_KG_REQUIRED = 'SHOP_INWARD_KG_REQUIRED',
  /** 422, only /mobile/cleaning/save (meat shop step 8b) — the item made is a live bird: that is a Shop inward. params: item. */
  CLEANING_OUTPUT_IS_LIVE = 'CLEANING_OUTPUT_IS_LIVE',
  /** 422, only /mobile/yield-test/save (meat shop step 8b) — the meat weighs as much as the birds, or more. Field meatKg. */
  YIELD_TEST_MEAT_NOT_BELOW_LIVE = 'YIELD_TEST_MEAT_NOT_BELOW_LIVE',
}

/** App Settings: inventory.empty_bag_item names an item not ticked Scrap (N4). params: item. */
export const APP_SETTING_EMPTY_BAG_ITEM_INVALID = 'APP_SETTING_EMPTY_BAG_ITEM_INVALID';

/**
 * Meat shop step 8b, Shop outward: birds back from the cutting item to the store item, a Make against the item card's direction
 * (the card says cutting is made from store). Its one use is stored under this recipe line instead of one of the card, so the
 * paper itself says for ever which way it went. Sent as the choice's recipeLineNo.
 */
export const SHOP_OUTWARD_LINE = 9999;
