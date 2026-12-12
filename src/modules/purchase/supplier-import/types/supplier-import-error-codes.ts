/**
 * Supplier Import (menu 314) — plan rev 1 §4.4. Every whole-request refusal carries one of these
 * as `errors[].code`; every row problem carries one as `problems[].code`. Wording rows live in
 * fixed.error_message (prisma/seed/Error_Messages.json). One meaning per code.
 */
export const SUPPLIER_IMPORT_RIGHT_PREFIX = 'SUPPLIER_IMPORT';

export enum SupplierImportErrorCode {
  // 4.4a · whole-request refusals
  /** 403: no View right on menu 314 (template, check, problem-file). */
  RIGHT_VIEW = 'SUPPLIER_IMPORT_RIGHT_VIEW',
  /** 403: no Create right on menu 314 (import). */
  RIGHT_CREATE = 'SUPPLIER_IMPORT_RIGHT_CREATE',
  /** 400: no `file` part. */
  FILE_MISSING = 'SUPPLIER_IMPORT_FILE_MISSING',
  /** 422: over 5 MB (params sizeMb). */
  FILE_TOO_BIG = 'SUPPLIER_IMPORT_FILE_TOO_BIG',
  /** 422: neither .xlsx nor .csv (judged from the bytes). */
  FILE_TYPE = 'SUPPLIER_IMPORT_FILE_TYPE',
  /** 422: the workbook does not open, has a password, or unzips to more than 50 MB. */
  FILE_UNREADABLE = 'SUPPLIER_IMPORT_FILE_UNREADABLE',
  /** 422: a CSV that is not UTF-8. */
  CSV_NOT_UTF8 = 'SUPPLIER_IMPORT_CSV_NOT_UTF8',
  /** 422: the sheet named is not in the workbook (params sheet). */
  SHEET_NOT_FOUND = 'SUPPLIER_IMPORT_SHEET_NOT_FOUND',
  /** 422: row 1 has no Supplier name column. */
  NO_NAME_COLUMN = 'SUPPLIER_IMPORT_NO_NAME_COLUMN',
  /** 422: two headers name the same column (params column). */
  HEADER_TWICE = 'SUPPLIER_IMPORT_HEADER_TWICE',
  /** 422: no data row under the header (check). */
  NO_ROWS = 'SUPPLIER_IMPORT_NO_ROWS',
  /** 422: more data rows than one file takes (params rows, limit). */
  TOO_MANY_ROWS = 'SUPPLIER_IMPORT_TOO_MANY_ROWS',
  /** 409: the file is not the one checked (fileHash), or a row number is not a data row. */
  FILE_CHANGED = 'SUPPLIER_IMPORT_FILE_CHANGED',
  /** 400: no rows sent to import. */
  ROWS_MISSING = 'SUPPLIER_IMPORT_ROWS_MISSING',
  /** 400: more than 200 rows in one import call. */
  BATCH_TOO_BIG = 'SUPPLIER_IMPORT_BATCH_TOO_BIG',
  /** 400: `problems` is not the JSON list the problem file needs. */
  PROBLEMS_INVALID = 'SUPPLIER_IMPORT_PROBLEMS_INVALID',

  // 4.4b · row problems
  NAME_BLANK = 'SUPPLIER_IMPORT_NAME_BLANK',
  NO_DEFAULT = 'SUPPLIER_IMPORT_NO_DEFAULT',
  GROUP_NOT_FOUND = 'SUPPLIER_IMPORT_GROUP_NOT_FOUND',
  STATE_NOT_FOUND = 'SUPPLIER_IMPORT_STATE_NOT_FOUND',
  NAME_AMBIGUOUS = 'SUPPLIER_IMPORT_NAME_AMBIGUOUS',
  GST_TYPE_INVALID = 'SUPPLIER_IMPORT_GST_TYPE_INVALID',
  /** Purchase type, MSME category / activity: params column, value, allowed. */
  NOT_IN_LIST = 'SUPPLIER_IMPORT_NOT_IN_LIST',
  STATE_GSTIN_DIFFER = 'SUPPLIER_IMPORT_STATE_GSTIN_DIFFER',
  GSTIN_INVALID = 'SUPPLIER_IMPORT_GSTIN_INVALID',
  PAN_INVALID = 'SUPPLIER_IMPORT_PAN_INVALID',
  PIN_INVALID = 'SUPPLIER_IMPORT_PIN_INVALID',
  PHONE_INVALID = 'SUPPLIER_IMPORT_PHONE_INVALID',
  EMAIL_INVALID = 'SUPPLIER_IMPORT_EMAIL_INVALID',
  YES_NO = 'SUPPLIER_IMPORT_YES_NO',
  NUMBER_INVALID = 'SUPPLIER_IMPORT_NUMBER_INVALID',
  /** Credit days 0–999, Cash disc % 0–100, Agreed days 1–45: params column, value, min, max. */
  NUMBER_RANGE = 'SUPPLIER_IMPORT_NUMBER_RANGE',
  DATE_INVALID = 'SUPPLIER_IMPORT_DATE_INVALID',
  TOO_LONG = 'SUPPLIER_IMPORT_TOO_LONG',
  VALUE_INVALID = 'SUPPLIER_IMPORT_VALUE_INVALID',
  IFSC_INVALID = 'SUPPLIER_IMPORT_IFSC_INVALID',
  BANK_INCOMPLETE = 'SUPPLIER_IMPORT_BANK_INCOMPLETE',
  ALREADY_SUPPLIER = 'SUPPLIER_IMPORT_ALREADY_SUPPLIER',
  SAME_NAME_IN_FILE = 'SUPPLIER_IMPORT_SAME_NAME_IN_FILE',
  GSTIN_IN_USE = 'SUPPLIER_IMPORT_GSTIN_IN_USE',
  GSTIN_TWICE_IN_FILE = 'SUPPLIER_IMPORT_GSTIN_TWICE_IN_FILE',
  PHONE_IN_USE = 'SUPPLIER_IMPORT_PHONE_IN_USE',
  PHONE_TWICE_IN_FILE = 'SUPPLIER_IMPORT_PHONE_TWICE_IN_FILE',
  /** Import only: a WARNING row whose number was not in yesRows. */
  NOT_CONFIRMED = 'SUPPLIER_IMPORT_NOT_CONFIRMED',
  /** Import only: the save failed for a reason that is not a refusal (message = the server's). */
  ROW_FAILED = 'SUPPLIER_IMPORT_ROW_FAILED',
  COLUMN_HIDDEN = 'SUPPLIER_IMPORT_COLUMN_HIDDEN',
  COLUMN_UNKNOWN = 'SUPPLIER_IMPORT_COLUMN_UNKNOWN',
  DEFAULT_GONE = 'SUPPLIER_IMPORT_DEFAULT_GONE',

  // 4.4c · the per-file choice "when the name is already used", and "looks the same"
  RENAMED = 'SUPPLIER_IMPORT_RENAMED',
  NAME_TAKEN = 'SUPPLIER_IMPORT_NAME_TAKEN',
  LOOKS_SAME_GSTIN = 'SUPPLIER_IMPORT_LOOKS_SAME_GSTIN',
  LOOKS_SAME_MOBILE = 'SUPPLIER_IMPORT_LOOKS_SAME_MOBILE',
  LOOKS_SAME_CITY = 'SUPPLIER_IMPORT_LOOKS_SAME_CITY',
  NAME_IS_CUSTOMER = 'SUPPLIER_IMPORT_NAME_IS_CUSTOMER',
  NEW_NAME_TAKEN = 'SUPPLIER_IMPORT_NEW_NAME_TAKEN',
  NO_CITY_TO_ADD = 'SUPPLIER_IMPORT_NO_CITY_TO_ADD',
  NO_MOBILE_TO_ADD = 'SUPPLIER_IMPORT_NO_MOBILE_TO_ADD',
  NEW_NAME_TOO_LONG = 'SUPPLIER_IMPORT_NEW_NAME_TOO_LONG',
}
