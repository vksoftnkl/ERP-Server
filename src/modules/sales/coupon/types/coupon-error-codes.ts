/**
 * Every refusal of the Coupons screen (menu 326) carries one of these as `errors[].code`. The item / customer / branch
 * rules and the Min bill - Max bill rows are checked by the promotion scheme behind the coupon: PROMO_SCHEME_*.
 */
export enum CouponErrorCode {
  /** The login has no company, so there is nowhere to keep the coupon. */
  COMPANY_REQUIRED = 'COUPON_COMPANY_REQUIRED',
  /** A field a new coupon needs (code, name, dates, a What it gives row) is missing. */
  FIELD_REQUIRED = 'COUPON_FIELD_REQUIRED',
  /** The code must start with a letter and hold only A-Z, 0-9 and _. */
  CODE_SHAPE = 'COUPON_CODE_SHAPE',
  /** Another live coupon of the company has this code. */
  CODE_EXISTS = 'COUPON_CODE_EXISTS',
  /** Code or prefix changed after numbers were made. */
  LOCKED_BY_NUMBERS = 'COUPON_LOCKED_BY_NUMBERS',
  /** A choice held a value outside its list. */
  VALUE_NOT_ALLOWED = 'COUPON_VALUE_NOT_ALLOWED',
  /** Use up to is before From date, or Given up to before Given from. */
  END_BEFORE_START = 'COUPON_END_BEFORE_START',
  /** Starts after days leaves no day on which the coupon works. */
  NO_DAY_LEFT = 'COUPON_NO_DAY_LEFT',
  /** Two What it gives rows cover the same bill amount. */
  ROWS_OVERLAP = 'COUPON_ROWS_OVERLAP',
  /** Fixed price needs Measured on = chosen items. */
  FIXED_PRICE_NEEDS_ITEMS = 'COUPON_FIXED_PRICE_NEEDS_ITEMS',
  /** Measured on = chosen items, but the Items tab says all items. */
  ITEMS_NEEDED = 'COUPON_ITEMS_NEEDED',
  /** Given by the bill / birthday / wedding / quick needs a customer. */
  CUSTOMER_NEEDED = 'COUPON_CUSTOMER_NEEDED',
  /** Given by the bill needs One for every or Bill above. */
  GIVE_AMOUNT_REQUIRED = 'COUPON_GIVE_AMOUNT_REQUIRED',
  /** The coupon does not exist, is deleted, or is another company's. */
  NOT_FOUND = 'COUPON_NOT_FOUND',
  /** Someone else saved the coupon after this screen opened it. */
  CHANGED_BY_OTHER = 'COUPON_CHANGED_BY_OTHER',
  /** Delete refused: numbers are already with customers or used. */
  DELETE_HAS_GIVEN = 'COUPON_DELETE_HAS_GIVEN',
  /** To no is below From no. */
  RANGE_INVALID = 'COUPON_RANGE_INVALID',
  /** More numbers in one go than allowed. */
  RANGE_TOO_BIG = 'COUPON_RANGE_TOO_BIG',
  /** Some numbers of the range are already made. */
  NUMBERS_EXIST = 'COUPON_NUMBERS_EXIST',
  /** Some numbers of the range were never made. */
  NUMBERS_MISSING = 'COUPON_NUMBERS_MISSING',
  /** Some numbers of the range are given, used or blocked already. */
  NUMBERS_NOT_FREE = 'COUPON_NUMBERS_NOT_FREE',
  /** Two other branches both hold a number of the range. */
  NUMBERS_TWO_BRANCHES = 'COUPON_NUMBERS_TWO_BRANCHES',
  /** Some numbers of the range are used, ended or blocked already. */
  NUMBERS_NOT_BLOCKABLE = 'COUPON_NUMBERS_NOT_BLOCKABLE',
  /** The coupon is Draft or Stopped. */
  NOT_ACTIVE = 'COUPON_NOT_ACTIVE',
  /** Today is outside Given from / up to. */
  GIVE_DATE_CLOSED = 'COUPON_GIVE_DATE_CLOSED',
  /** The customer already got the most this coupon allows. */
  CUSTOMER_LIMIT = 'COUPON_CUSTOMER_LIMIT',
  /** The customer does not exist or is another company's. */
  CUSTOMER_NOT_FOUND = 'COUPON_CUSTOMER_NOT_FOUND',
  /** A quick, birthday or wedding coupon: only Block works on it here. */
  MADE_BY_NEXERP = 'COUPON_MADE_BY_NEXERP',
}
