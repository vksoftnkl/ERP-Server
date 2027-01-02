/**
 * The sale-bill refusals that have no SALES_ERROR_CODES member (notes 119):
 * the client words its box by `errors[0].code` alone. A refusal whose meaning
 * a shared sales code already names (SALES_NOT_FOUND, SALES_LINE_NOT_FOUND,
 * SALES_CUSTOMER_REQUIRED …) answers with that one instead.
 */
export enum SaleBillErrorCode {
  /** A date field on the bill is not a valid ISO date. */
  DATE_INVALID = 'SALE_BILL_DATE_INVALID',
  /** A guarded header/line value (sbDocType, sbBillType, sbiFreeType …) is not one of the allowed values. */
  VALUE_NOT_ALLOWED = 'SALE_BILL_VALUE_NOT_ALLOWED',
  /** A line with sbiSplitNo other than 1 names no batch (sbiBatchNo). */
  BATCH_REQUIRED_FOR_SPLIT = 'SALE_BILL_BATCH_REQUIRED_FOR_SPLIT',
  /** The customer the bill (or the party lookup) names does not exist. */
  CUSTOMER_NOT_FOUND = 'SALE_BILL_CUSTOMER_NOT_FOUND',
  /** sbPosStcd names no GST state code (fixed.state_codes). */
  POS_STATE_NOT_FOUND = 'SALE_BILL_POS_STATE_NOT_FOUND',
  /** An adjustment names a credit that is not an open CR balance of this customer. */
  ADJUSTMENT_CREDIT_NOT_FOUND = 'SALE_BILL_ADJUSTMENT_CREDIT_NOT_FOUND',
  /** An adjustment sets off more than the credit still has pending. */
  ADJUSTMENT_OVER_PENDING = 'SALE_BILL_ADJUSTMENT_OVER_PENDING',
  /** An adjustment's amount is zero or negative. */
  ADJUSTMENT_AMOUNT_NOT_POSITIVE = 'SALE_BILL_ADJUSTMENT_AMOUNT_NOT_POSITIVE',
  /** One credit is named twice with two different accounting years. */
  ADJUSTMENT_YEAR_CONFLICT = 'SALE_BILL_ADJUSTMENT_YEAR_CONFLICT',
  /** The credit belongs to a different party than the bill's. */
  ADJUSTMENT_CREDIT_OTHER_PARTY = 'SALE_BILL_ADJUSTMENT_CREDIT_OTHER_PARTY',
  /** The balance named is a DR (the party owes it), not a credit. */
  ADJUSTMENT_NOT_A_CREDIT = 'SALE_BILL_ADJUSTMENT_NOT_A_CREDIT',
  /** The credit's bill type is not one a sale bill may adjust (only order advances and credit notes). */
  ADJUSTMENT_TYPE_NOT_ALLOWED = 'SALE_BILL_ADJUSTMENT_TYPE_NOT_ALLOWED',
  /** The advance / credit-note adjustments do not add up to sbAdvanceAmt / sbNoteAdjAmt. */
  ADJUSTMENT_TOTAL_MISMATCH = 'SALE_BILL_ADJUSTMENT_TOTAL_MISMATCH',
  /** A bill with this id already exists (unique violation on save). */
  DUPLICATE = 'SALE_BILL_DUPLICATE',
  /**
   * Sales Bill rework R2, C1: the bill number clashed with ux_sb_bill_refno
   * (company, branch, year, refno, live rows). 409, field sbBillRefno, params
   * { refno }. Saving again draws the same number (the counter rolled back with
   * the failed save): the admin fixes the series' next number.
   */
  BILL_NO_TAKEN = 'SALE_BILL_BILL_NO_TAKEN',
  /**
   * Sales Bill rework R2, C8 (b): a line's godown belongs to another branch.
   * 422 via throwSalesRefusals, field sbiGodownId, line n, params { godown, branch }.
   * Posted bills are left as they are (owner answer 5); a draft save, validate,
   * post and amend refuse it.
   */
  GODOWN_NOT_IN_BRANCH = 'SALE_BILL_GODOWN_NOT_IN_BRANCH',
  /**
   * Sales Bill R2 review m7: a line's item is not for sale (item_allow_sales off).
   * 422 via throwSalesRefusals, field sbiItemId, line n, params { item }. The
   * draft save, validate, post and amend refuse it; a posted bill is left as it is.
   */
  ITEM_NOT_FOR_SALE = 'SALE_BILL_ITEM_NOT_FOR_SALE',
  /**
   * A line's GST % is above 0 but the tax its place of supply calls for is 0.00
   * (bill-line-tax.rule.ts). 422 via throwSalesRefusals, field sbiTaxPerc, line n,
   * params { item, gst, tax }. The draft save, validate, post and amend refuse it.
   */
  LINE_TAX_MISSING = 'SALE_BILL_LINE_TAX_MISSING',
  /** Posting a bill that has no bill number (sbBillSlno / sbBillRefno) assigned. */
  NUMBER_MISSING = 'SALE_BILL_NUMBER_MISSING',
  /** Posting a bill whose voucher was already posted and cancelled in accounts. */
  CANCELLED_IN_ACCOUNTS = 'SALE_BILL_CANCELLED_IN_ACCOUNTS',
  /** Deleting a bill that has a discount or write-off settled against it in accounts. */
  SETTLED_IN_ACCOUNTS = 'SALE_BILL_SETTLED_IN_ACCOUNTS',
  /** Changing a bill's amount to below what is already settled against it. */
  AMOUNT_BELOW_SETTLED = 'SALE_BILL_AMOUNT_BELOW_SETTLED',
  /**
   * Sales Bill rework R3 (addendum 2 S4 rule 1): a worked-out freight / loading /
   * unloading figure (a line's, the role row's or the header's) is not what the server
   * works out. 422 via throwSalesRefusals; field = the key (sbiFreightAmt, charges,
   * sbFreightAmt …), line n for a line figure; params { charge, expected, sent, lineText }.
   */
  CHARGE_CHANGED = 'SALE_BILL_CHARGE_CHANGED',
  /**
   * R3 S4 rules 2 / 4: a typed (FIXED) freight / loading / unloading row in auto or
   * item_basis mode, or a carried row on basis MANUAL, by a user without "Allow rate /
   * discount change" (usr_edit_rate). 422, field charges, params { charge }.
   */
  CHARGE_TYPED_NOT_ALLOWED = 'SALE_BILL_CHARGE_TYPED_NOT_ALLOWED',
  /**
   * R3 S4 rules 3 / 4: the freight / loading / unloading row's shape is wrong (after tax,
   * two rows, a figure with the tick off, lines carrying a typed / carried charge, header
   * not the row, a carried row naming no order row of this bill, a line's before-tax
   * charges below its role figures). 422, params { charge }.
   */
  CHARGE_ROW_WRONG = 'SALE_BILL_CHARGE_ROW_WRONG',
  /**
   * A charge row carried from a Sales Order's charge (cd_src_cd_id) that the order no longer
   * has: dropped since the bill was drafted, or a moment before its post (bill-carried-rows.ts).
   * The user removes the row from the bill. 422, field charges, params { charge }.
   */
  CHARGE_ORDER_DROPPED = 'SALE_BILL_CHARGE_ORDER_DROPPED',
}
