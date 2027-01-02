/**
 * The blocks the posting services BUILD, and the codes they raise.
 *
 * `HANDOVER_endpoints.md` §1 is explicit that `posting`, `locks` and
 * `warnings[]` are assembled HERE and not by the controllers: a controller that
 * built its own would give the bill screen one shape and the challan screen
 * another, and the Qt client switches on `code` alone.
 */

// ═══════════════════════════════════════════════════════════════════════════
//  Error codes — HANDOVER §9. `code` is what the client switches on, so these
//  strings are an API contract: rename one and a screen stops reacting.
// ═══════════════════════════════════════════════════════════════════════════

export const SALES_ERROR_CODES = {
  // Lifecycle
  BILL_POSTED: 'SALES_BILL_POSTED',
  BILL_CANCELLED: 'SALES_BILL_CANCELLED',
  REVISION_STALE: 'SALES_REVISION_STALE',
  AMEND_OFF: 'SALES_AMEND_OFF',
  /** Void bill (REV 2 §3.4): a bill in a live till session is voided (/bills/void), not cancelled. */
  USE_VOID: 'SALES_USE_VOID',

  // Rights — the user_menus flags. The six screen verbs (VIEW … EXPORT) joined
  // the posting verbs for the Voucher Register, whose every call is judged on
  // the voucher TYPE's menu (acc_voucher_types.vchr_menu_id).
  RIGHT_VIEW: 'SALES_RIGHT_VIEW',
  RIGHT_CREATE: 'SALES_RIGHT_CREATE',
  RIGHT_EDIT: 'SALES_RIGHT_EDIT',
  RIGHT_DELETE: 'SALES_RIGHT_DELETE',
  RIGHT_PRINT: 'SALES_RIGHT_PRINT',
  RIGHT_EXPORT: 'SALES_RIGHT_EXPORT',
  RIGHT_POST: 'SALES_RIGHT_POST',
  RIGHT_CANCEL: 'SALES_RIGHT_CANCEL',
  RIGHT_AMEND: 'SALES_RIGHT_AMEND',
  RIGHT_OVERRIDE: 'SALES_RIGHT_OVERRIDE',
  RIGHT_RETENDER: 'SALES_RETENDER_RIGHT',

  // The two derived lock points (§1.3a)
  RETURN_LOCKS_BILL: 'SALES_RETURN_LOCKS_BILL',
  ALLOCATION_LOCKS_BILL: 'SALES_ALLOCATION_LOCKS_BILL',
  IRN_LIVE: 'SALES_IRN_LIVE',
  EWB_LIVE: 'SALES_EWB_LIVE',
  DECLARED_LOCKED: 'GST_DECLARED_LOCKED',
  // E-invoice and e-way bill, phase 1 (plan-einvoice-ewaybill-2026-12-31 E9).
  /** The bill is in a JSON file for the portal: nothing of it changes until the result is back. */
  GST_IN_FILE: 'GST_IN_FILE',
  /** It is being sent, or a send of it has no answer yet. */
  GST_BEING_SENT: 'GST_BEING_SENT',
  /** Left out by a user: put it back before editing. */
  GST_LEFT_OUT: 'GST_LEFT_OUT',
  /** Its e-invoice was cancelled on the portal; only the cancel of the bill is left (params date). */
  GST_CANCELLED_ON_PORTAL: 'GST_CANCELLED_ON_PORTAL',
  /** A document cancel met a live e-invoice or e-way bill. */
  GST_CANCEL_FIRST: 'GST_CANCEL_FIRST',
  IRN_WINDOW_PASSED: 'SALES_IRN_WINDOW_PASSED',
  EWB_WINDOW_PASSED: 'SALES_EWB_WINDOW_PASSED',
  IRN_CANCEL_FAILED: 'GST_IRN_CANCEL_FAILED',
  EWB_EXPIRED: 'GST_EWB_EXPIRED',
  CREDIT_NOTE_CUTOFF: 'GST_CREDIT_NOTE_CUTOFF',

  // Orders
  ORDER_DELIVERED: 'SALES_ORDER_DELIVERED',
  ORDER_LINE_DELIVERED: 'SALES_ORDER_LINE_DELIVERED',
  ORDER_CONFIRMED: 'SALES_ORDER_CONFIRMED',
  /** A bill names an order that is not CONFIRMED / PARTIAL — not yet, or no longer, billable. */
  ORDER_NOT_OPEN: 'SALES_ORDER_NOT_OPEN',
  RESERVE_SHORT: 'SALES_RESERVE_SHORT',

  // Sales Order Management, the order desk (menu 299; plan 2026-11-10 +
  // addendum-1 §4.5). Wording rows in fixed.error_message since migration
  // 20261110180000_sale_order_desk.
  /** The order is on delivery hold: no bill, no challan, no merge until it is released. */
  ORDER_DELIVERY_HOLD: 'SALES_ORDER_DELIVERY_HOLD',
  /** The order is already in the delivery-hold state asked for (someone got there first). */
  ORDER_HOLD_UNCHANGED: 'SALES_ORDER_HOLD_UNCHANGED',
  /** The order already has the priority asked for. */
  ORDER_PRIORITY_UNCHANGED: 'SALES_ORDER_PRIORITY_UNCHANGED',
  /** Not CONFIRMED / PARTIAL, or no line left open: nothing for the desk to act on. */
  ORDER_CLOSED: 'SALES_ORDER_CLOSED',
  /** A desk action that must say why was sent no reason. */
  ORDER_REASON_REQUIRED: 'SALES_ORDER_REASON_REQUIRED',
  ORDER_MERGE_TOO_FEW: 'SALES_ORDER_MERGE_TOO_FEW',
  ORDER_MERGE_ONE_PARTY: 'SALES_ORDER_MERGE_ONE_PARTY',
  /** so_order_type, so_doc_type or so_pos_stcd differ between the orders. */
  ORDER_MERGE_TERMS_DIFFER: 'SALES_ORDER_MERGE_TERMS_DIFFER',
  ORDER_MERGE_ADVANCE: 'SALES_ORDER_MERGE_ADVANCE',
  /** A source carries order-level charges (txn_charge_detail ORDER rows, so_other_amt1/2). */
  ORDER_MERGE_CHARGES: 'SALES_ORDER_MERGE_CHARGES',
  /** The sources changed between merge-preview and merge (the fingerprint differs). */
  ORDER_MERGE_SOURCE_CHANGED: 'SALES_ORDER_MERGE_SOURCE_CHANGED',
  /** Amounts on the desk need menu 99 (Receipt) View. */
  ORDER_MONEY_RIGHT: 'SALES_ORDER_MONEY_RIGHT',

  // Challans and DC returns
  DC_PURPOSE_NOT_ALLOWED: 'SALES_DC_PURPOSE_NOT_ALLOWED',
  DC_REQUIRES_ORDER: 'SALES_DC_REQUIRES_ORDER',
  DC_LINE_OVER_ORDER: 'SALES_DC_LINE_OVER_ORDER',
  DC_BILLED: 'SALES_DC_BILLED',
  DC_RETURNED: 'SALES_DC_RETURNED',
  DCR_OVER_OPEN: 'SALES_DCR_OVER_OPEN',
  DCR_DC_NOT_POSTED: 'SALES_DCR_DC_NOT_POSTED',
  // Challan plan §7.7 (2026-11-16): the codes that replaced PAN_REQUIRED /
  // STOCK_QTY_MISMATCH / DCR_OVER_OPEN where those were the wrong words (G5).
  /** 422 — a challan names no customer. */
  DC_CUSTOMER_REQUIRED: 'SALES_DC_CUSTOMER_REQUIRED',
  /** 422 — a challan has no line. */
  DC_NO_LINES: 'SALES_DC_NO_LINES',
  /** 422 — a challan or a challan return is sent a charge row (N2, decision 30). */
  DC_CHARGES_NOT_ALLOWED: 'SALES_DC_CHARGES_NOT_ALLOWED',
  /** 422 — a return has no line with a quantity to take back. */
  DCR_NO_LINES: 'SALES_DCR_NO_LINES',
  /** 422 — a return line names a challan line of another challan (params n, dc). */
  DCR_LINE_NOT_ON_DC: 'SALES_DCR_LINE_NOT_ON_DC',
  /** 422 — a return names no reason. */
  DCR_REASON_REQUIRED: 'SALES_DCR_REASON_REQUIRED',
  /**
   * 422 — a bill line names a challan of another customer / branch / GST No /
   * place of supply (N1, challan plan §5.4). `rule` PARTY / BRANCH / GSTIN / POS
   * picks the wording; params dc, party, gstin, billGstin, pos, billPos.
   */
  BILL_DC_MISMATCH: 'SALES_BILL_DC_MISMATCH',
  /**
   * A bill names a Sales Order of another customer while sales.allow_customer_change_on_import
   * is off (owner 23-12-2026). 422 on validate, post, save-and-post and amend; a draft may be
   * saved. field items (sbCustId when an amend changed the customer); params { order, party }.
   */
  BILL_ORDER_OTHER_CUSTOMER: 'SALES_BILL_ORDER_OTHER_CUSTOMER',
  /** INFO — goods come back DAMAGED / EXPIRED / SCRAP: value back, not for sale (params qty, unit, condition). */
  DCR_DAMAGED_BUCKET: 'SALES_DCR_DAMAGED_BUCKET',

  // Sale returns
  RETURN_OVER_QTY: 'SALES_RETURN_OVER_QTY',
  RETURN_BILL_NOT_POSTED: 'SALES_RETURN_BILL_NOT_POSTED',
  RETURN_ITEM_NOT_ALLOWED: 'SALES_RETURN_ITEM_NOT_ALLOWED',
  FREE_RETURN_OFF: 'SALES_FREE_RETURN_OFF',
  RETURN_WINDOW: 'SALES_RETURN_WINDOW',
  // Sale Return screen (plan v5 §5.10; worded in fixed.error_message 2026-11-13.1).
  RETURN_NO_LINES: 'SALES_RETURN_NO_LINES',
  RETURN_NO_BILL_OFF: 'SALES_RETURN_NO_BILL_OFF',
  RETURN_SETTLE_MODE: 'SALES_RETURN_SETTLE_MODE',
  RETURN_NOT_ON_BILL: 'SALES_RETURN_NOT_ON_BILL',
  RETURN_UNIT: 'SALES_RETURN_UNIT',
  RETURN_LOT_EXPIRED: 'SALES_RETURN_LOT_EXPIRED',
  RETURN_ON_DRAFTS: 'SALES_RETURN_ON_DRAFTS',
  RETURN_NEVER_SOLD: 'SALES_RETURN_NEVER_SOLD',
  // P2b — settlement, claims, approvals (plan v5 §5.10).
  RETURN_REFUND_TENDER: 'SALES_RETURN_REFUND_TENDER',
  RETURN_REFUND_REF: 'SALES_RETURN_REFUND_REF',
  RETURN_REFUND_OVER_PAID: 'SALES_RETURN_REFUND_OVER_PAID',
  RETURN_ADJUST_OVER: 'SALES_RETURN_ADJUST_OVER',
  RETURN_ADJUST_STALE: 'SALES_RETURN_ADJUST_STALE',
  RETURN_REFUND_SESSION_CLOSED: 'SALES_RETURN_REFUND_SESSION_CLOSED',
  RETURN_SCHEME_SHORT: 'SALES_RETURN_SCHEME_SHORT',
  RETURN_CLAIM_GOODS: 'SALES_RETURN_CLAIM_GOODS',
  /** A no-bill item with no price today: it comes back at 0.00 (user 2026-11-13: WARN, overridable). */
  RETURN_NO_PRICE: 'SALES_RETURN_NO_PRICE',
  /** D77 — an approval request of the return is PENDING: withdraw it to change the return. */
  RETURN_APPROVAL_PENDING: 'SALES_RETURN_APPROVAL_PENDING',
  /**
   * Review 11-14 B1 — the return comes to less than nothing (a deduction it
   * gives back outweighs the goods, e.g. an after-tax DEDUCT on a free line).
   * A 0.00 note posts (stock + COGS only); a negative one never does.
   */
  RETURN_NEGATIVE: 'SALES_RETURN_NEGATIVE',
  /** Review 11-14 N8 — a saved return keeps its customer: a re-save may not name another's bill. */
  RETURN_CUSTOMER_LOCKED: 'SALES_RETURN_CUSTOMER_LOCKED',
  /**
   * D8 — not a refusal: the override a user ticks to post a return past the GST
   * credit-note cut-off as a FINANCIAL credit note (no GST cut, no IRN). CA to
   * confirm (plan O1); unused unless sent.
   */
  RETURN_FINANCIAL: 'SALES_RETURN_FINANCIAL',
  CN_APPLIED: 'SALES_CN_APPLIED',

  // Documents in general
  DOC_POSTED: 'SALES_DOC_POSTED',
  DOC_CANCELLED: 'SALES_DOC_CANCELLED',
  DOC_NOT_DRAFT: 'SALES_DOC_NOT_DRAFT',
  NOT_FOUND: 'SALES_NOT_FOUND',

  // Calendar
  DAY_CLOSED: 'SALES_DAY_CLOSED',
  YEAR_LOCKED: 'SALES_YEAR_LOCKED',
  BACKDATE: 'SALES_BACKDATE',

  // The law (§3.6 resolves the figure; the guard raises the code)
  CASH_LIMIT: 'SALES_CASH_LIMIT',
  PAN_REQUIRED: 'SALES_PAN_REQUIRED',
  /** A bill with no customer at all: its voucher and receivable have nobody to be raised against. */
  CUSTOMER_REQUIRED: 'SALES_CUSTOMER_REQUIRED',
  HSN_DIGITS: 'HSN_DIGITS',

  // Commercial
  CREDIT_LIMIT: 'SALES_CREDIT_LIMIT',
  RATE_BELOW_MIN: 'SALES_RATE_BELOW_MIN',
  DISC_CAP: 'SALES_DISC_CAP',
  /**
   * Review step 6 (U6, D7-D12) — the acting user's rate / discount lock on the Sale Bill
   * (403, sales/bill/bill-rate-discount-lock.ts). Without usr_edit_rate: a line rate that is
   * not the one the item gives ({line}), any typed discount (line: {line}; bill: none). With
   * it: a typed discount over usr_max_disc_perc ({line, max} / {max}).
   */
  RATE_CHANGE_NOT_ALLOWED: 'SALES_RATE_CHANGE_NOT_ALLOWED',
  DISC_NOT_ALLOWED: 'SALES_DISC_NOT_ALLOWED',
  LINE_DISC_OVER_USER_MAX: 'SALES_LINE_DISC_OVER_USER_MAX',
  BILL_DISC_OVER_USER_MAX: 'SALES_BILL_DISC_OVER_USER_MAX',
  /**
   * Review step 6 (user 20/11): without usr_edit_rate, a price level the bill does not give by
   * default (the customer's own, else sales.default_price_level; an order / challan line's
   * own) — {line} (field items), or the bill's own level (field sbPriceLevel, no line).
   */
  PRICE_LEVEL_NOT_ALLOWED: 'SALES_PRICE_LEVEL_NOT_ALLOWED',
  TENDER_DAILY_LIMIT: 'SALES_TENDER_DAILY_LIMIT',
  TENDER_MIN_MAX: 'SALES_TENDER_MIN_MAX',
  LOYALTY_CAP: 'SALES_LOYALTY_CAP',
  PROMO_NOT_LIVE: 'SALES_PROMO_NOT_LIVE',
  PROMO_LIMIT: 'SALES_PROMO_LIMIT',
  /**
   * The offer behind a coupon sent as an ordinary offer, without the coupon's number. The other
   * SALES_COUPON_* refusals of a bill are made in coupon/coupon-use.rule.ts (COUPON_REASONS).
   */
  COUPON_NOT_OFFER: 'SALES_COUPON_NOT_OFFER',
  DC_LINE_OVER: 'SALES_DC_LINE_OVER',
  /**
   * NOT in HANDOVER §9's table — added here because flow §7 describes the
   * refusal ("over-carry is refused unless `um_can_override`") without naming
   * a code for it, and the client needs one to switch on. Tell the Qt side.
   */
  CHARGE_OVER_CARRY: 'SALES_CHARGE_OVER_CARRY',
  ORDER_LINE_OVER: 'SALES_ORDER_LINE_OVER',
  STOCK_NEGATIVE: 'SALES_STOCK_NEGATIVE',
  /** 422 — an item with no stock of its own is sold, and its card has no Made from row. params: item. */
  NO_STOCK_NO_RECIPE: 'SALES_NO_STOCK_NO_RECIPE',
  EWAY_TRANSPORT_MISSING: 'SALES_EWAY_TRANSPORT_MISSING',
  /** A transport band with neither end (no from / to godown, no from / to name): ck_ttd_has_an_end. */
  TRANSPORT_NO_END: 'SALES_TRANSPORT_NO_END',
  DELIVERY_ORDER: 'SALES_DELIVERY_ORDER',

  // Temp credit (31)
  TEMP_CREDIT_DETAILS_MISSING: 'SALES_TEMP_CREDIT_DETAILS_MISSING',
  TEMP_CREDIT_DAYS: 'SALES_TEMP_CREDIT_DAYS',
  TEMP_CREDIT_AMOUNT: 'SALES_TEMP_CREDIT_AMOUNT',
  TEMP_CREDIT_OPEN: 'SALES_TEMP_CREDIT_OPEN',

  // Re-tender (35)
  RETENDER_AMOUNT_MISMATCH: 'SALES_RETENDER_AMOUNT_MISMATCH',
  RETENDER_PDC_MOVED: 'SALES_RETENDER_PDC_MOVED',
  /**
   * NOT in HANDOVER §9's table — notes (46). A bill's cheque tender is in the
   * cheque register, and once it is DEPOSITED / CLEARED / BOUNCED (or returned,
   * or replaced) the bill can no longer be cancelled or amended around it.
   * Tell the Qt side.
   */
  BILL_PDC_MOVED: 'SALES_BILL_PDC_MOVED',

  // Salesmen — the guard that replaces a foreign key (§3.7)
  SALESMAN_INVALID: 'SALES_SALESMAN_INVALID',

  /**
   * The assertion, not a rule. Σ stock rows ≠ Σ line qty means the posting
   * engine lost a line, so it is refused loudly rather than reconciled.
   */
  STOCK_QTY_MISMATCH: 'SALES_STOCK_QTY_MISMATCH',
  /**
   * NOT in HANDOVER §9's table — the bill's declared total does not agree with
   * its own parts (taxable + tax + charges + round-off + TCS − discounts). The
   * receivable is booked at the parts, so a disagreement is refused rather than
   * silently re-derived. Tell the Qt side.
   */
  AMOUNT_MISMATCH: 'SALES_AMOUNT_MISMATCH',
  /**
   * NOT in HANDOVER §9's table — the goods cannot move because no registered
   * device stands behind the document. A sales document's device id is free
   * text (a fingerprint or hostname), but the shadow stock voucher it posts
   * through carries `svh_device_id uuid NOT NULL` with a foreign key to
   * `fixed.device_master`. The document's own id is tried first, then the
   * counter the session logged in at; neither being a registered device is
   * refused here rather than surfacing as a 23503 the operator cannot read.
   */
  DEVICE_UNREGISTERED: 'SALES_DEVICE_UNREGISTERED',

  // Notes 119 — refusals that had no code: the cheque register (bill / order
  // tenders, pdc-register.helper.ts) and the shared document store.
  CHEQUE_NUMBER_MISSING: 'SALES_CHEQUE_NUMBER_MISSING',
  CHEQUE_DATE_MISSING: 'SALES_CHEQUE_DATE_MISSING',
  /** Dated before the document: a cheque cannot mature before it was received. */
  CHEQUE_BACKDATED: 'SALES_CHEQUE_BACKDATED',
  /** More than three months before the document: the bank would refuse it. */
  CHEQUE_STALE: 'SALES_CHEQUE_STALE',
  /** More than a year after the document: check the year on the cheque. */
  CHEQUE_DATE_TOO_FAR: 'SALES_CHEQUE_DATE_TOO_FAR',
  /** The same cheque twice on one document. */
  CHEQUE_REPEATED: 'SALES_CHEQUE_REPEATED',
  /** Already registered for this customer this year, on another document. */
  CHEQUE_ALREADY_REGISTERED: 'SALES_CHEQUE_ALREADY_REGISTERED',
  /** Past HELD in the cheque register (`status`): settle it on the PDC screen first. */
  CHEQUE_LOCKED_IN_REGISTER: 'SALES_CHEQUE_LOCKED_IN_REGISTER',
  FIELD_REQUIRED: 'SALES_FIELD_REQUIRED',
  LINE_NO_DUPLICATE: 'SALES_LINE_NO_DUPLICATE',
  LINE_NOT_FOUND: 'SALES_LINE_NOT_FOUND',
  LINE_FIELD_REQUIRED: 'SALES_LINE_FIELD_REQUIRED',
} as const;

export type SalesErrorCode = (typeof SALES_ERROR_CODES)[keyof typeof SALES_ERROR_CODES];

/**
 * A known code, or any other string. `string & {}` keeps the known members
 * visible to autocomplete where a bare `string` would swallow them.
 */
export type SalesErrorCodeLike = SalesErrorCode | (string & {});

// ═══════════════════════════════════════════════════════════════════════════
//  §1.5 — warnings and refusals
// ═══════════════════════════════════════════════════════════════════════════

/** INFO is shown and never blocks; WARN may be overridden; REFUSE never may. */
export type SalesWarningLevel = 'INFO' | 'WARN' | 'REFUSE';

/** The statutory provenance a refusal carries when a figure came from an Act. */
export interface SalesStatutoryRef {
  code: string;
  value: number | string | null;
  effectiveFrom: string;
  isCompanyOverride: boolean;
}

export interface SalesWarning {
  code: SalesErrorCodeLike;
  level: SalesWarningLevel;
  message: string;
  field?: string;
  line?: number;
  /**
   * True only when BOTH could let it pass: the code is overridable in
   * principle, and the guard will then check `overrides[]` ∧ `rights.override`.
   * The client greys its override button from this.
   */
  overridable: boolean;
  statutory?: SalesStatutoryRef;
  /** The figures the catalogue wording names ({value}, {bill}, {lot} …), substituted into `user`. */
  params?: SalesMessageParams;
}

/** Values for the `{name}` placeholders of a code's wording (error-wording.ts). */
export type SalesMessageParams = Record<string, string | number>;

export interface SalesRefusal {
  code: SalesErrorCodeLike;
  message: string;
  field?: string;
  line?: number;
  statutory?: SalesStatutoryRef;
  params?: SalesMessageParams;
  /**
   * Picks a `rule=<value>` wording variant of the code (fixed.error_message),
   * e.g. SALES_BILL_DC_MISMATCH rule=PARTY (challan plan §7.7).
   */
  rule?: string;
  /** Picks a `status=<value>` wording variant, e.g. SALES_COUPON_BLOCKED status=CANCELLED. */
  status?: string;
}

/**
 * What a guard run accumulates. `warnings` survive the post; `refusals` stop
 * it. The context is passed DOWN through the guards rather than returned, so a
 * validate run and a post run execute exactly the same code.
 */
export interface SalesGuardContext {
  warnings: SalesWarning[];
  refusals: SalesRefusal[];
  /** Codes the request asked to override. Meaningless without `canOverride`. */
  overrides: string[];
  /** `user_menus.um_can_override` for this user on this menu. */
  canOverride: boolean;
  /** false on `/validate` — collect everything instead of throwing on the first. */
  throwOnRefusal: boolean;
  /**
   * true on `/validate` only. An overridable WARN is then reported as a WARN
   * and NOT also as a refusal: whether it is overridden is decided at `/post`,
   * which runs the same guard with `dryRun` false and refuses it there unless
   * `overrides[]` names it and the user holds `um_can_override`. Reporting it
   * as a refusal here told the client the bill could never post.
   */
  dryRun: boolean;
}

export function createGuardContext(opts: Partial<SalesGuardContext> = {}): SalesGuardContext {
  return {
    warnings: [],
    refusals: [],
    overrides: [],
    canOverride: false,
    throwOnRefusal: true,
    dryRun: false,
    ...opts,
  };
}

// ═══════════════════════════════════════════════════════════════════════════
//  §1.2 `posting` and §1.3 `locks`
// ═══════════════════════════════════════════════════════════════════════════

export type GstDocStatus =
  | 'NA'
  | 'PENDING'
  | 'GENERATED'
  | 'FAILED'
  | 'CANCELLED'
  | 'EXPIRED'
  | 'REJECTED'
  /** In a JSON file for the portal, the number not back yet. */
  | 'IN_FILE'
  /** Taken off the list by a user, with a reason. */
  | 'LEFT_OUT';

/** May a saved document be printed now: yes, ask first ("Print without it" / Wait), or no. */
export type PrintNow = 'PRINT' | 'ASK' | 'STOP';

export interface PostingIrnBlock {
  status: GstDocStatus;
  /** A number of the LIVE portal: only such a one prints. A TEST number is false. */
  live: boolean;
  number: string | null;
  ackNo: string | null;
  ackOn: string | null;
  message: string | null;
}

export interface PostingEwbBlock {
  status: GstDocStatus;
  number: string | null;
  generatedOn: string | null;
  validUpto: string | null;
  message: string | null;
  /**
   * §1.6a — the vehicle the e-way bill was raised against (`gdw_vehicle_no`).
   * Null until one exists, and null on a Part-A-only bill; the band shows the
   * number rather than only "declared".
   */
  vehicleNo: string | null;
}

export interface PostingBlock {
  voucherId: string | null;
  voucherRefno: string | null;
  postedOn: string | null;
  registerId: string | null;
  /** What THIS document posted as COGS — 0 under PERIODIC or bill-against-DC. */
  cogsAmt: number;
  loyaltyEarned: number;
  loyaltyRedeemed: number;
  irn: PostingIrnBlock;
  ewb: PostingEwbBlock;
  /** ASK / STOP only while the e-invoice this document needs is not there (sales.print_before_einvoice). */
  printNow: PrintNow;
}

/**
 * §1.3a — every field here is DERIVED at read time. Nothing in this shape is
 * stored, and a `ttd_is_locked` column is explicitly forbidden: a stored flag
 * drifts from the thing it describes.
 */
export interface LocksBlock {
  returns: number;
  allocations: number;
  dayClosed: boolean;
  irnLive: boolean;
  ewbLive: boolean;
  irnCancelWindowUntil: string | null;
  ewbValidUpto: string | null;
  editable: {
    /** Lock 1: false once the document is POSTED. */
    document: boolean;
    /** Lock 2: false once an IRN or an e-way bill is GENERATED. */
    transportBand: boolean;
    /** Challans only: false after lock 2, or once any line is billed / returned. */
    purpose?: boolean;
  };
}

/**
 * The five transaction rights on `public.user_menus`, exactly as `loadRights`
 * reads them — one shape, so a caller cannot be handed four of the five.
 *
 * `retender` is meaningful on Sales Entry alone (`menu_verbs` holds RETENDER on
 * menu 12 and nowhere else), and it is reported for every document anyway
 * rather than being optional: a missing key and `false` are the same answer to
 * "may this user re-tender here?", and only one of them is a shape the client
 * has to defend against. It used to be dropped on the way out, which is why
 * §1.7b's re-tender dialog could not tell a denied right from an absent one.
 */
export interface RightsBlock {
  view: boolean;
  create: boolean;
  edit: boolean;
  delete: boolean;
  print: boolean;
  export: boolean;
  post: boolean;
  cancel: boolean;
  amend: boolean;
  override: boolean;
  retender: boolean;
}
