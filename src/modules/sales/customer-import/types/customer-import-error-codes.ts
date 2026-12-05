/**
 * Customer Import (menu 313) — plan rev 3 §4.4. Every whole-request refusal carries one of these
 * as `errors[].code`; every row problem carries one as `problems[].code`. Wording rows live in
 * fixed.error_message (prisma/seed/Error_Messages.json). One meaning per code.
 */
export const CUSTOMER_IMPORT_RIGHT_PREFIX = 'CUSTOMER_IMPORT';

export enum CustomerImportErrorCode {
  // 4.4a · whole-request refusals
  /** 403: no View right on menu 313 (template, check, problem-file). */
  RIGHT_VIEW = 'CUSTOMER_IMPORT_RIGHT_VIEW',
  /** 403: no Create right on menu 313 (import). */
  RIGHT_CREATE = 'CUSTOMER_IMPORT_RIGHT_CREATE',
  /** 400: no `file` part. */
  FILE_MISSING = 'CUSTOMER_IMPORT_FILE_MISSING',
  /** 422: over 5 MB (params sizeMb). */
  FILE_TOO_BIG = 'CUSTOMER_IMPORT_FILE_TOO_BIG',
  /** 422: neither .xlsx nor .csv (judged from the bytes). */
  FILE_TYPE = 'CUSTOMER_IMPORT_FILE_TYPE',
  /** 422: the workbook does not open, has a password, or unzips to more than 50 MB. */
  FILE_UNREADABLE = 'CUSTOMER_IMPORT_FILE_UNREADABLE',
  /** 422: a CSV that is not UTF-8. */
  CSV_NOT_UTF8 = 'CUSTOMER_IMPORT_CSV_NOT_UTF8',
  /** 422: the sheet named is not in the workbook (params sheet). */
  SHEET_NOT_FOUND = 'CUSTOMER_IMPORT_SHEET_NOT_FOUND',
  /** 422: row 1 has no Customer name column. */
  NO_NAME_COLUMN = 'CUSTOMER_IMPORT_NO_NAME_COLUMN',
  /** 422: two headers name the same column (params column). */
  HEADER_TWICE = 'CUSTOMER_IMPORT_HEADER_TWICE',
  /** 422: no data row under the header (check). */
  NO_ROWS = 'CUSTOMER_IMPORT_NO_ROWS',
  /** 422: more data rows than one file takes (params rows, limit). */
  TOO_MANY_ROWS = 'CUSTOMER_IMPORT_TOO_MANY_ROWS',
  /** 409: the file is not the one checked (fileHash), or a row number is not a data row. */
  FILE_CHANGED = 'CUSTOMER_IMPORT_FILE_CHANGED',
  /** 400: no rows sent to import. */
  ROWS_MISSING = 'CUSTOMER_IMPORT_ROWS_MISSING',
  /** 400: more than 200 rows in one import call. */
  BATCH_TOO_BIG = 'CUSTOMER_IMPORT_BATCH_TOO_BIG',
  /** 400: `problems` is not the JSON list the problem file needs. */
  PROBLEMS_INVALID = 'CUSTOMER_IMPORT_PROBLEMS_INVALID',

  // 4.4b · row problems
  NAME_BLANK = 'CUSTOMER_IMPORT_NAME_BLANK',
  NO_DEFAULT = 'CUSTOMER_IMPORT_NO_DEFAULT',
  AREA_NOT_FOUND = 'CUSTOMER_IMPORT_AREA_NOT_FOUND',
  TYPE_NOT_FOUND = 'CUSTOMER_IMPORT_TYPE_NOT_FOUND',
  PRICE_LEVEL_NOT_FOUND = 'CUSTOMER_IMPORT_PRICE_LEVEL_NOT_FOUND',
  STATE_NOT_FOUND = 'CUSTOMER_IMPORT_STATE_NOT_FOUND',
  NAME_AMBIGUOUS = 'CUSTOMER_IMPORT_NAME_AMBIGUOUS',
  GST_TYPE_INVALID = 'CUSTOMER_IMPORT_GST_TYPE_INVALID',
  STATE_GSTIN_DIFFER = 'CUSTOMER_IMPORT_STATE_GSTIN_DIFFER',
  GST_ADDRESS = 'CUSTOMER_IMPORT_GST_ADDRESS',
  GSTIN_INVALID = 'CUSTOMER_IMPORT_GSTIN_INVALID',
  PAN_INVALID = 'CUSTOMER_IMPORT_PAN_INVALID',
  PIN_INVALID = 'CUSTOMER_IMPORT_PIN_INVALID',
  AADHAAR_INVALID = 'CUSTOMER_IMPORT_AADHAAR_INVALID',
  PHONE_INVALID = 'CUSTOMER_IMPORT_PHONE_INVALID',
  EMAIL_INVALID = 'CUSTOMER_IMPORT_EMAIL_INVALID',
  YES_NO = 'CUSTOMER_IMPORT_YES_NO',
  NUMBER_INVALID = 'CUSTOMER_IMPORT_NUMBER_INVALID',
  DATE_INVALID = 'CUSTOMER_IMPORT_DATE_INVALID',
  TOO_LONG = 'CUSTOMER_IMPORT_TOO_LONG',
  VALUE_INVALID = 'CUSTOMER_IMPORT_VALUE_INVALID',
  ALREADY_CUSTOMER = 'CUSTOMER_IMPORT_ALREADY_CUSTOMER',
  SAME_NAME_IN_FILE = 'CUSTOMER_IMPORT_SAME_NAME_IN_FILE',
  GSTIN_IN_USE = 'CUSTOMER_IMPORT_GSTIN_IN_USE',
  GSTIN_TWICE_IN_FILE = 'CUSTOMER_IMPORT_GSTIN_TWICE_IN_FILE',
  MOBILE_IN_USE = 'CUSTOMER_IMPORT_MOBILE_IN_USE',
  MOBILE_TWICE_IN_FILE = 'CUSTOMER_IMPORT_MOBILE_TWICE_IN_FILE',
  /** Import only: a WARNING row whose number was not in yesRows. */
  NOT_CONFIRMED = 'CUSTOMER_IMPORT_NOT_CONFIRMED',
  /** Import only: the save failed for a reason that is not a refusal (message = the server's). */
  ROW_FAILED = 'CUSTOMER_IMPORT_ROW_FAILED',
  COLUMN_HIDDEN = 'CUSTOMER_IMPORT_COLUMN_HIDDEN',
  COLUMN_UNKNOWN = 'CUSTOMER_IMPORT_COLUMN_UNKNOWN',
  DEFAULT_GONE = 'CUSTOMER_IMPORT_DEFAULT_GONE',

  // 4.4c · the per-file choice "when the name is already used"
  RENAMED = 'CUSTOMER_IMPORT_RENAMED',
  NAME_TAKEN = 'CUSTOMER_IMPORT_NAME_TAKEN',
  LOOKS_SAME_MOBILE = 'CUSTOMER_IMPORT_LOOKS_SAME_MOBILE',
  LOOKS_SAME_AREA = 'CUSTOMER_IMPORT_LOOKS_SAME_AREA',
  NEW_NAME_TAKEN = 'CUSTOMER_IMPORT_NEW_NAME_TAKEN',
  NO_MOBILE_TO_ADD = 'CUSTOMER_IMPORT_NO_MOBILE_TO_ADD',
  NEW_NAME_TOO_LONG = 'CUSTOMER_IMPORT_NEW_NAME_TOO_LONG',

  // Addendum L (05-12) · opening loyalty points, row problems (all ERROR)
  /** params column, value: not a number, below 0, more than 2 decimals. */
  POINTS_INVALID = 'CUSTOMER_IMPORT_POINTS_INVALID',
  /** No params: points or a card no, and no program covers this customer (L1). */
  NO_LOYALTY_SCHEME = 'CUSTOMER_IMPORT_NO_LOYALTY_SCHEME',
  /** params column, value, date (the business day dd/MM/yyyy): not a date, or before that day. */
  EXPIRY_INVALID = 'CUSTOMER_IMPORT_EXPIRY_INVALID',
  /** params card, holder: the card is on another live wallet of the company. */
  CARD_IN_USE = 'CUSTOMER_IMPORT_CARD_IN_USE',
  /** params row (the first OTHER row): the same card, case ignored, on two rows; both rows. */
  CARD_TWICE_IN_FILE = 'CUSTOMER_IMPORT_CARD_TWICE_IN_FILE',
  /** params column, max (30, lmb_card_no). */
  CARD_TOO_LONG = 'CUSTOMER_IMPORT_CARD_TOO_LONG',
  /**
   * field cusAllowLoyalty, params value (the cell as shown): the row has opening points or a card
   * but its Allow loyalty cell says No (user 05-12; a blank cell is set Yes instead).
   */
  LOYALTY_OFF = 'CUSTOMER_IMPORT_LOYALTY_OFF',
}
