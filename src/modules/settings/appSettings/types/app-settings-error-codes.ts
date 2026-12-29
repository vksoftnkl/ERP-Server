/**
 * Notes 119 / 127 §5 — every refusal the App Settings module raises
 * (`/app-settings/*`: the per-company / branch / counter / user overrides of a
 * setting).
 *
 * `code` is what the Qt client words the box by, and the wording rows in
 * prisma/seed/Error_Messages.json are keyed on it, so every string below is an
 * API contract: rename one and the box loses its wording. Never reuse one for
 * a different meaning — add a new member instead. `field` (`data[i].asvValue`)
 * says which box of a batch save it is about.
 */
export enum AppSettingsErrorCode {
  /** No live override has that asvId (update, reset). */
  OVERRIDE_NOT_FOUND = 'APP_SETTING_OVERRIDE_NOT_FOUND',
  /** An override for this setting already exists on this target (two saves at once) — reload and save again. */
  OVERRIDE_EXISTS = 'APP_SETTING_OVERRIDE_EXISTS',
  /** A field an override needs was not sent: asvScope, asvSettingKey. */
  FIELD_REQUIRED = 'APP_SETTING_FIELD_REQUIRED',
  /** No setting exists with that key. */
  UNKNOWN_KEY = 'APP_SETTING_UNKNOWN_KEY',
  /** The setting has been retired and takes no new overrides. */
  RETIRED = 'APP_SETTING_RETIRED',
  /** The setting may not be overridden at a scope this deep (company / branch / counter / user). */
  SCOPE_TOO_DEEP = 'APP_SETTING_SCOPE_TOO_DEEP',
  /** The id the scope names (company, branch, counter or user) was not sent. */
  TARGET_ID_REQUIRED = 'APP_SETTING_TARGET_ID_REQUIRED',
  /** An id the scope does not name was sent — an override carries its own scope's id and nothing else. */
  TARGET_ID_NOT_ALLOWED = 'APP_SETTING_TARGET_ID_NOT_ALLOWED',
  /** The company, branch, counter or user named does not exist (or is deleted). */
  TARGET_NOT_FOUND = 'APP_SETTING_TARGET_NOT_FOUND',
  /** An edit tried to change an override's setting, scope or target — reset it and set a new one. */
  TARGET_IMMUTABLE = 'APP_SETTING_TARGET_IMMUTABLE',
  /** The value is not of the setting's data type (a number, a date, true/false …). */
  VALUE_WRONG_TYPE = 'APP_SETTING_VALUE_WRONG_TYPE',
  /** The value is not one of the setting's allowed values. */
  VALUE_NOT_ALLOWED = 'APP_SETTING_VALUE_NOT_ALLOWED',
  /** The value is below the setting's minimum. */
  VALUE_BELOW_MIN = 'APP_SETTING_VALUE_BELOW_MIN',
  /** The value is above the setting's maximum. */
  VALUE_ABOVE_MAX = 'APP_SETTING_VALUE_ABOVE_MAX',
  /**
   * Sticker printing S-P1: inventory.label_cost_code (and, the same rule,
   * inventory.label_cost_code_decimal) must be exactly 10 letters A-Z, none
   * twice (the first stands for 0). A 422.
   */
  COST_CODE_INVALID = 'APP_SETTING_COST_CODE_INVALID',
  /**
   * Kit phase 1 A (plan §6.3): inventory.bulk_godown must name a live godown of the branch the
   * override is set for (BRANCH scope); a godown belongs to one branch, so a COMPANY / GLOBAL value
   * is refused too ({branch} = "every branch"). A 422.
   */
  BULK_GODOWN_INVALID = 'APP_SETTING_BULK_GODOWN_INVALID',
  /**
   * Kit phase 1 B1 (N4): inventory.empty_bag_item must name a live, active item ticked Scrap of
   * the override's company (or a shared item). A 422; params.item.
   */
  EMPTY_BAG_ITEM_INVALID = 'APP_SETTING_EMPTY_BAG_ITEM_INVALID',
  /**
   * Pending GRNs (plan 2026-12-02 §4.3 S-A): purchase.grn_unknown_supplier_id ("SUPPLIER NOT KNOWN") must name an
   * active, live SHARED supplier (sup_company_id NULL). A 422; params.supplier.
   */
  UNKNOWN_SUPPLIER_INVALID = 'APP_SETTING_UNKNOWN_SUPPLIER_INVALID',
  /**
   * Pending GRNs S-A: purchase.grn_unknown_supplier_id changed or cleared while POSTED or DRAFT GRNs of the company
   * are still under the current placeholder (not billed yet). A 409; params.count, params.name.
   */
  UNKNOWN_SUPPLIER_IN_USE = 'APP_SETTING_UNKNOWN_SUPPLIER_IN_USE',
  /**
   * Pending GRNs S1 (user 2026-12-02 evening): purchase.grn_unknown_supplier_id names a supplier that already has
   * history — a live PO, GRN, purchase bill (draft or posted), return, Shortage Receipt, shortage row, voucher lines or
   * an opening balance — outside the companies it already serves as SUPPLIER NOT KNOWN. A 422; params.name, params.what.
   */
  UNKNOWN_SUPPLIER_HAS_HISTORY = 'APP_SETTING_UNKNOWN_SUPPLIER_HAS_HISTORY',
  /**
   * Meat shop step 1: meatshop.shift1_start / meatshop.shift2_start must be a time of day,
   * 24-hour HH:MM ("06:00", "13:30"). A 422; params.label = the setting's label.
   */
  TIME_INVALID = 'APP_SETTING_TIME_INVALID',
  /**
   * Meat shop step 1: shift 2 must start after shift 1, as the two come to (override or the
   * layer above) at the company / branch being saved or reset, and at every branch / company
   * below it whose pair the change reaches. A 422; params.shift1, params.shift2, params.scope,
   * params.name (where the two clash).
   */
  SHIFT_ORDER = 'APP_SETTING_SHIFT_ORDER',
  /**
   * Barcode at print: inventory.label_auto_barcode_digits must be 1 to 3 digits, the first not 0.
   * Variant rule=SCOPE: it was set for a company or for all; it belongs to one branch. A 422.
   */
  BARCODE_DIGITS_INVALID = 'APP_SETTING_BARCODE_DIGITS_INVALID',
  /** Barcode at print: another branch (or server) holds overlapping first digits. A 409; params.branch, params.digits. */
  BARCODE_DIGITS_TAKEN = 'APP_SETTING_BARCODE_DIGITS_TAKEN',
  /** Barcode at print: the bill would read these numbers as weight labels. A 422; params.length, params.prefix. */
  BARCODE_DIGITS_WEIGHT = 'APP_SETTING_BARCODE_DIGITS_WEIGHT',
  /** Barcode at print: a print held the branch's numbers too long; nothing was saved, try again. A 409. */
  BARCODE_BUSY = 'APP_SETTING_BARCODE_BUSY',
  /** A warning in the save's answer, never a refusal: product barcodes have 8, 12 and 13 digits. params.length. */
  BARCODE_LENGTH_PRODUCT = 'APP_SETTING_BARCODE_LENGTH_PRODUCT',
}
