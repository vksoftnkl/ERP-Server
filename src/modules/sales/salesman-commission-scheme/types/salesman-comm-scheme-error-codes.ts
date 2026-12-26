/**
 * Every refusal of Salesman Commission Schemes (menu 332) carries one of these as `errors[].code`, worded in
 * prisma/seed/Error_Messages.json. The rights codes SMC_RIGHT_<RIGHT> are built by assertMenuRight.
 */
export enum SalesmanCommSchemeErrorCode {
  NAME_REQUIRED = 'SMC_NAME_REQUIRED',
  /** Another scheme of the company, whatever its state but deleted, has this name (capitals do not count). */
  NAME_TAKEN = 'SMC_NAME_TAKEN',
  /** No company sent, or not the login's company. */
  COMPANY_REQUIRED = 'SMC_COMPANY_REQUIRED',
  DATES = 'SMC_DATES',
  SALESMAN_REQUIRED = 'SMC_SALESMAN_REQUIRED',
  /** params name */
  SALESMAN_TWICE = 'SMC_SALESMAN_TWICE',
  /** params name: of another company; or newly added while inactive, resigned or deleted. */
  SALESMAN_INVALID = 'SMC_SALESMAN_INVALID',
  ROWS_REQUIRED = 'SMC_ROWS_REQUIRED',
  /** params n: nothing picked, or the pick is deleted or of another company. */
  ROW_TARGET = 'SMC_ROW_TARGET',
  /** params n: an item row without a unit, or with a unit of another item. */
  ROW_UNIT = 'SMC_ROW_UNIT',
  /** params n */
  ROW_RANGE = 'SMC_ROW_RANGE',
  /** params n */
  ROW_TYPES = 'SMC_ROW_TYPES',
  /** params n */
  ROW_COMMISSION = 'SMC_ROW_COMMISSION',
  /** params target */
  SLAB_MIXED = 'SMC_SLAB_MIXED',
  /** params a, b, target */
  SLAB_OVERLAP = 'SMC_SLAB_OVERLAP',
  /** params target, x, y: y is "no limit" when the last End is filled. */
  SLAB_GAP = 'SMC_SLAB_GAP',
  GROUP_REQUIRED = 'SMC_GROUP_REQUIRED',
  /** params name */
  GROUP_EMPTY = 'SMC_GROUP_EMPTY',
  /** params item, name */
  GROUP_ITEM_TWICE = 'SMC_GROUP_ITEM_TWICE',
  /** params name */
  GROUP_TARGET = 'SMC_GROUP_TARGET',
  /** params salesman, target, name, x, y: name and dates are the OTHER scheme's. */
  SCHEME_CLASH = 'SMC_SCHEME_CLASH',
  /** Saved by someone else after this screen opened it. */
  CHANGED = 'SMC_CHANGED',
  /** Not there, deleted, or another company's. */
  NOT_FOUND = 'SMC_NOT_FOUND',
  /** A shop of a chain that has its own server: schemes are written at head office. */
  OFFLINE = 'SMC_OFFLINE',
}
