/**
 * Item Import (menu 316) — plan rev 2 §4.5 (rev 1 §4.4 a / b / c). Every whole-request refusal
 * carries one of these as `errors[].code`; every row problem one as `problems[].code`. Wording rows
 * live in fixed.error_message (prisma/seed/Error_Messages.json, catalogue 2026-12-14.2). One
 * meaning per code. The card's own ITEM_HSN_NOT_IN_LIST / ITEM_HSN_TOO_SHORT are reused as they are.
 */
export const ITEM_IMPORT_RIGHT_PREFIX = 'ITEM_IMPORT';

export enum ItemImportErrorCode {
  // a · whole request
  /** 403: no View right on menu 316 (template, check, problem-file). */
  RIGHT_VIEW = 'ITEM_IMPORT_RIGHT_VIEW',
  /** 403: no Create right on menu 316 (import). */
  RIGHT_CREATE = 'ITEM_IMPORT_RIGHT_CREATE',
  FILE_MISSING = 'ITEM_IMPORT_FILE_MISSING',
  FILE_TOO_BIG = 'ITEM_IMPORT_FILE_TOO_BIG',
  FILE_TYPE = 'ITEM_IMPORT_FILE_TYPE',
  FILE_UNREADABLE = 'ITEM_IMPORT_FILE_UNREADABLE',
  CSV_NOT_UTF8 = 'ITEM_IMPORT_CSV_NOT_UTF8',
  SHEET_NOT_FOUND = 'ITEM_IMPORT_SHEET_NOT_FOUND',
  NO_NAME_COLUMN = 'ITEM_IMPORT_NO_NAME_COLUMN',
  HEADER_TWICE = 'ITEM_IMPORT_HEADER_TWICE',
  /** 422: more than 5,000 item rows (params rows, limit). */
  TOO_MANY_ROWS = 'ITEM_IMPORT_TOO_MANY_ROWS',
  NO_ROWS = 'ITEM_IMPORT_NO_ROWS',
  ROWS_MISSING = 'ITEM_IMPORT_ROWS_MISSING',
  /** 400: more than 200 rows in one import call. */
  BATCH_TOO_BIG = 'ITEM_IMPORT_BATCH_TOO_BIG',
  FILE_CHANGED = 'ITEM_IMPORT_FILE_CHANGED',
  PROBLEMS_INVALID = 'ITEM_IMPORT_PROBLEMS_INVALID',

  // b · column notes (NOTE, in notes[])
  COLUMN_HIDDEN = 'ITEM_IMPORT_COLUMN_HIDDEN',
  COLUMN_UNKNOWN = 'ITEM_IMPORT_COLUMN_UNKNOWN',
  /** A price column of a level that is switched off (or past inventory.price_level_count). */
  LEVEL_OFF = 'ITEM_IMPORT_LEVEL_OFF',
  /** An MRP column while inventory.skip_mrp is on (II-J08, 14-12): not read. */
  MRP_OFF = 'ITEM_IMPORT_MRP_OFF',

  // c · row problems
  NAME_BLANK = 'ITEM_IMPORT_NAME_BLANK',
  /** DUPLICATE: the name is an item of this company, or a shared item (params addedOn). */
  ALREADY_ITEM = 'ITEM_IMPORT_ALREADY_ITEM',
  /** DUPLICATE: the same name on an earlier row (params row). */
  SAME_NAME_IN_FILE = 'ITEM_IMPORT_SAME_NAME_IN_FILE',
  /** DUPLICATE: the main barcode scans as another item (params holder). */
  LOOKS_SAME_BARCODE = 'ITEM_IMPORT_LOOKS_SAME_BARCODE',
  BARCODE_TAKEN = 'ITEM_IMPORT_BARCODE_TAKEN',
  /** The main Barcode cell holds a comma or semicolon: one code only (params value, more). Review fix 4. */
  BARCODE_ONE_ONLY = 'ITEM_IMPORT_BARCODE_ONE_ONLY',
  /** Twice in one row (params value). */
  BARCODE_TWICE = 'ITEM_IMPORT_BARCODE_TWICE',
  /** Also on an earlier row (params value, row). */
  BARCODE_TWICE_IN_FILE = 'ITEM_IMPORT_BARCODE_TWICE_IN_FILE',
  /** Item code / SKU on another item (params column, value, holder). */
  VALUE_TAKEN = 'ITEM_IMPORT_VALUE_TAKEN',
  VALUE_TWICE_IN_FILE = 'ITEM_IMPORT_VALUE_TWICE_IN_FILE',
  NOT_FOUND = 'ITEM_IMPORT_NOT_FOUND',
  NAME_AMBIGUOUS = 'ITEM_IMPORT_NAME_AMBIGUOUS',
  TAX_RATE_AMBIGUOUS = 'ITEM_IMPORT_TAX_RATE_AMBIGUOUS',
  NO_DEFAULT = 'ITEM_IMPORT_NO_DEFAULT',
  DEFAULT_GONE = 'ITEM_IMPORT_DEFAULT_GONE',
  HSN_INVALID = 'ITEM_IMPORT_HSN_INVALID',
  UNIT_BLANK = 'ITEM_IMPORT_UNIT_BLANK',
  HOLDS_MISSING = 'ITEM_IMPORT_HOLDS_MISSING',
  HOLDS_TOO_SMALL = 'ITEM_IMPORT_HOLDS_TOO_SMALL',
  UNIT3_NOT_BIGGER = 'ITEM_IMPORT_UNIT3_NOT_BIGGER',
  /** WARNING: a neighbour step of the chain is not a whole number. */
  UNIT_NOT_WHOLE = 'ITEM_IMPORT_UNIT_NOT_WHOLE',
  UNIT_TWICE = 'ITEM_IMPORT_UNIT_TWICE',
  UNIT_NOT_OF_ITEM = 'ITEM_IMPORT_UNIT_NOT_OF_ITEM',
  PRICE_PAIR_DIFFER = 'ITEM_IMPORT_PRICE_PAIR_DIFFER',
  /** A price with tax below the tax's cess per unit: its w/o tax works out below 0 (params value, cess). Review fix 1. */
  PRICE_BELOW_CESS = 'ITEM_IMPORT_PRICE_BELOW_CESS',
  PRICE_ABOVE_MRP = 'ITEM_IMPORT_PRICE_ABOVE_MRP',
  PRICE_BELOW_MIN = 'ITEM_IMPORT_PRICE_BELOW_MIN',
  MIN_ABOVE_MRP = 'ITEM_IMPORT_MIN_ABOVE_MRP',
  /** WARNING under inventory.below_cost_price = warning, ERROR under restrict (its own words). */
  PRICE_BELOW_COST = 'ITEM_IMPORT_PRICE_BELOW_COST',
  MRP_BELOW_COST = 'ITEM_IMPORT_MRP_BELOW_COST',
  /** Reorder figures, no godown typed, the branch has 2 or more godowns (params count). */
  REORDER_GODOWN = 'ITEM_IMPORT_REORDER_GODOWN',
  /** Reorder figures and the branch has no live godown. Review fix 7. */
  REORDER_NO_GODOWN = 'ITEM_IMPORT_REORDER_NO_GODOWN',
  REORDER_MIN_MAX = 'ITEM_IMPORT_REORDER_MIN_MAX',
  REORDER_LEVEL = 'ITEM_IMPORT_REORDER_LEVEL',
  /** NOTE: the row's Unit 2 / Unit 3, shown beside the Base unit in the grid. */
  MORE_UNITS = 'ITEM_IMPORT_MORE_UNITS',
  NOT_IN_LIST = 'ITEM_IMPORT_NOT_IN_LIST',
  YES_NO = 'ITEM_IMPORT_YES_NO',
  NUMBER_INVALID = 'ITEM_IMPORT_NUMBER_INVALID',
  NUMBER_RANGE = 'ITEM_IMPORT_NUMBER_RANGE',
  TOO_LONG = 'ITEM_IMPORT_TOO_LONG',
  VALUE_INVALID = 'ITEM_IMPORT_VALUE_INVALID',
  /** Import only: a WARNING row whose number was not in yesRows. */
  NOT_CONFIRMED = 'ITEM_IMPORT_NOT_CONFIRMED',
  /** Import only: the save failed for a reason that is not a refusal (message = the server's). */
  ROW_FAILED = 'ITEM_IMPORT_ROW_FAILED',
}
