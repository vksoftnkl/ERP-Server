/**
 * The shape `StatutoryService.limit()` returns, and the vocabulary it reads.
 *
 * Nothing in this codebase may hard-code a rupee figure, a percentage, a day
 * count or an hour count that comes from an Act. Every one of them is a row in
 * `public.statutory_limits`, and every read of that table carries a DATE — a
 * bill dated before a threshold changed must still resolve the threshold that
 * was in force when it was raised.
 */

/**
 * `public.statutory_limits.stl_value_type`. MM (a height in millimetres) and QTY (a quantity, g / ml)
 * came with kit phase 1 B2 (migration 20261209100000, ck_stl_value_type): the Legal Metrology and
 * FSSAI rows a pack label reads.
 */
export type StatutoryValueType =
  | 'AMOUNT'
  | 'PERCENT'
  | 'DAYS'
  | 'HOURS'
  | 'KM'
  | 'BOOL'
  | 'TEXT'
  | 'MM'
  | 'QTY';

/** `stl_enforce` — what a guard does when the figure is exceeded. */
export type StatutoryEnforce = 'WARN' | 'REFUSE' | 'INFO';

/**
 * `stl_applies_to`: 'ALL', a supply direction, a B2B/B2C split, or a
 * two-character state code. A specific value outranks 'ALL' in the resolver.
 */
export type StatutoryAppliesTo =
  | 'ALL'
  | 'INTRA_STATE'
  | 'INTER_STATE'
  | 'B2B'
  | 'B2C'
  // A two-character state code, which cannot be enumerated here. `string & {}`
  // rather than a bare `string`: it admits any code while KEEPING the literals
  // above visible to autocomplete, where a plain union with `string` would
  // collapse to `string` and offer nothing.
  | (string & {});

/** `companys.comp_aato_class` — the turnover ladder, one class per company. */
export type AatoClass = 'LE_1_5CR' | 'LE_5CR' | 'LE_10CR' | 'GT_10CR';

/**
 * One resolved statutory figure.
 *
 * `isCompanyOverride` is surfaced deliberately: the client shows it so an
 * operator can see a figure is this company's own and not the statute's
 * default. plan-backend-sales.md §2 rule 9 requires every statutory refusal to
 * carry `{code, value, effectiveFrom, isCompanyOverride}`.
 */
export interface StatutoryLimit {
  id: string;
  code: string;
  section: string | null;
  label: string;
  valueType: StatutoryValueType;
  /** Populated for every type except TEXT, which uses `valueText`. */
  value: number | null;
  valueText: string | null;
  enforce: StatutoryEnforce;
  effectiveFrom: string;
  effectiveTo: string | null;
  sourceRef: string | null;
  isCompanyOverride: boolean;
  /**
   * `stl_applies_to` of the row that won: 'ALL', a direction or a state code.
   * It says WHICH figure applied, e.g. Tamil Nadu's own intra-state e-way
   * floor ('33') rather than the INTRA_STATE default.
   */
  appliesTo: StatutoryAppliesTo;
}

/** The codes the shipped pack defines. Not exhaustive — a company may add rows. */
export const STATUTORY_CODES = {
  CASH_TXN_LIMIT_269ST: 'CASH_TXN_LIMIT_269ST',
  /** Seeded by 48 (20261008110000_till_money_docs): cash paid to one payee in a day. */
  CASH_PAYMENT_LIMIT_40A3: 'CASH_PAYMENT_LIMIT_40A3',
  PAN_REQUIRED_CASH_SALE: 'PAN_REQUIRED_CASH_SALE',
  TCS_206C1H_THRESHOLD: 'TCS_206C1H_THRESHOLD',
  TCS_206C1H_RATE: 'TCS_206C1H_RATE',
  EWAY_VALUE_LIMIT: 'EWAY_VALUE_LIMIT',
  EWAY_VALIDITY_KM_PER_DAY: 'EWAY_VALIDITY_KM_PER_DAY',
  EWAY_ODC_KM_PER_DAY: 'EWAY_ODC_KM_PER_DAY',
  EWAY_CANCEL_HOURS: 'EWAY_CANCEL_HOURS',
  EINV_CANCEL_HOURS: 'EINV_CANCEL_HOURS',
  EINV_AATO_THRESHOLD: 'EINV_AATO_THRESHOLD',
  EINV_REPORT_DAYS: 'EINV_REPORT_DAYS',
  // Seeded by 20261231141000_gst_documents_p1.
  /** An e-way bill is extended from this many hours before its end to as many after it. */
  EWAY_EXTEND_HOURS: 'EWAY_EXTEND_HOURS',
  /** The oldest document (days) the portal makes an e-way bill for. */
  EWAY_DOC_AGE_DAYS: 'EWAY_DOC_AGE_DAYS',
  /** An e-way bill is never extended past this many days from the day it was made. */
  EWAY_EXTEND_CAP_DAYS: 'EWAY_EXTEND_CAP_DAYS',
  /** Days to make a self-invoice (rule 47A). */
  SELF_INVOICE_DAYS: 'SELF_INVOICE_DAYS',
  /** 1 = a self-invoice under reverse charge needs an e-invoice (from 01-01-2027). */
  EINV_RCM_SELF: 'EINV_RCM_SELF',
  HSN_DIGITS: 'HSN_DIGITS',
  CREDIT_NOTE_CUTOFF: 'CREDIT_NOTE_CUTOFF',
  DC_RETURN_WINDOW_DAYS: 'DC_RETURN_WINDOW_DAYS',
  /**
   * Kit phase 1 B2 (pack labels, sticker S-P3; laws LM / FSSAI of ck_stl_law). FSSAI 5(10): the
   * dates print DD/MM/YY when the shelf life is at most this many days, else MMM YYYY.
   */
  FSSAI_DATE_DDMMYY_MAX_DAYS: 'FSSAI_DATE_DDMMYY_MAX_DAYS',
  /** LM PC r.6: the unit sale price is per g / ml up to this net qty (g / ml), else per kg / L. */
  LM_UNIT_PRICE_SMALL_MAX: 'LM_UNIT_PRICE_SMALL_MAX',
  /**
   * LM PC r.7 Table I: the least height (mm) of the net qty figures; one row per label-area band,
   * stl_applies_to UPTO_<cm²> / ABOVE_<cm²>.
   */
  LM_NETQTY_MIN_HEIGHT: 'LM_NETQTY_MIN_HEIGHT',
} as const;

export type StatutoryCode = (typeof STATUTORY_CODES)[keyof typeof STATUTORY_CODES];

/** Which cancellation window is being tested — they are different statutes. */
export type CancelWindowKind = 'IRN' | 'EWAYBILL';

/** The error detail shape the sales exception filter renders. */
export interface SalesStatutoryErrorDetail {
  field: string;
  message: string;
  code?: string;
  value?: number | string | null;
  effectiveFrom?: string;
  isCompanyOverride?: boolean;
}

export interface SalesStatutoryErrorResponse {
  statusCode: number;
  message: string;
  errors: SalesStatutoryErrorDetail[];
}
