/**
 * Notes 119 / 127 §5 — every refusal of the Sale Freight Charges master
 * (/sale-freight-charges) carries one of these as `errors[].code`; the client
 * words its box by the code alone. One meaning per code: a site with a new
 * meaning gets a new member, never an old one.
 */
export enum SaleFreightChargeErrorCode {
  /** No live freight charge row with this frId. */
  NOT_FOUND = 'FREIGHT_NOT_FOUND',
  /** The unique index refused the row: the same km range already exists. */
  RANGE_EXISTS = 'FREIGHT_RANGE_EXISTS',
  /** A foreign key refused the write: the company or branch it names is gone. */
  REFERENCE_NOT_FOUND = 'FREIGHT_REFERENCE_NOT_FOUND',
  /** 422: a Rs-a-kg band whose "to km" is not more than its "from km". */
  RANGE_INVALID = 'FREIGHT_RANGE_INVALID',
  /**
   * 422: the km of a Rs-a-kg band overlap another live one of the same company and branch.
   * params { from, to, otherFrom, otherTo }.
   */
  BAND_OVERLAPS = 'FREIGHT_BAND_OVERLAPS',
}

/** Freight Charges in fixed.menu_master. */
export const FREIGHT_MENU_ID = 130;
/** assertMenuRight's code prefix: FREIGHT_RIGHT_<RIGHT>. */
export const FREIGHT_RIGHT_PREFIX = 'FREIGHT';
