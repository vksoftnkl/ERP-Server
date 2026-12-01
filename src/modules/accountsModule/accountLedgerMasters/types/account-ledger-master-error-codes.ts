/**
 * Notes 119 / 127 §5 — every refusal Account Ledger Master raises (its bank
 * account rows included) carries one of these as `errors[].code`; the Qt client
 * words its box by the code alone, so each string is an API contract: rename one
 * and the box loses its wording.
 */
export enum AccountLedgerErrorCode {
  /** No live (not deleted) account ledger has the id given (404). */
  NOT_FOUND = 'LEDGER_NOT_FOUND',
  /** The name is already taken by a ledger this company sees (its own or a shared one) (409). */
  NAME_TAKEN = 'LEDGER_NAME_TAKEN',
  /**
   * The ledger belongs to a master (customer, supplier, sale agent, employee, purchase agent,
   * transporter): a delete through the ledger route is refused (400), and since the masters
   * batch (12-01) a save through the ledger route too (403) — change it in that master.
   */
  OWNED_BY_MASTER = 'LEDGER_OWNED_BY_MASTER',
  /** Masters batch 12-01: delete refused (409) — vouchers, documents, the posting map or a master use it (`uses[]`). */
  IN_USE = 'LEDGER_IN_USE',
  /** Masters batch 12-01 (LED-E07, 422): Is SEZ needs Registration Type REGULAR and a GSTIN (chk_led_sez_consistency). */
  SEZ_NEEDS_REGULAR = 'LEDGER_SEZ_NEEDS_REGULAR',
  /** The account group named is not a live account group. */
  GROUP_NOT_FOUND = 'LEDGER_GROUP_NOT_FOUND',
  /** The bank-account read was sent with neither lbaId nor ledId. */
  ID_REQUIRED = 'LEDGER_ID_REQUIRED',
  /** No live bank account row has the lbaId given (on this ledger, when saving its rows). */
  BANK_ACCOUNT_NOT_FOUND = 'LEDGER_BANK_ACCOUNT_NOT_FOUND',
  /** The ledger already has a live bank account with this account number (409). */
  BANK_ACCOUNT_DUPLICATE = 'LEDGER_BANK_ACCOUNT_DUPLICATE',
  /** More than one of the ledger's bank account rows is marked as the default. */
  BANK_ACCOUNT_DEFAULTS = 'LEDGER_BANK_ACCOUNT_DEFAULTS',
}

/** assertMenuRight's prefix: LEDGER_RIGHT_CREATE / _EDIT / _DELETE (menu 53 Ledgers). */
export const LEDGER_RIGHT_PREFIX = 'LEDGER';
