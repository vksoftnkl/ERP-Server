/**
 * Txn date rule plan rev 2.1 §4.1 — the shapes of the shared date guard.
 * Dates are 'YYYY-MM-DD' throughout; the refusal `params` carry dd/MM/yyyy for the wording.
 */

/** OTHER: an ordinary document. TILL: a money document (closed till day refuses). SETUP: Opening
 *  Stock / Opening Balances (no day limit). MOBILE: a phone document (its own time, max age). */
export type TxnDateKind = 'OTHER' | 'TILL' | 'SETUP' | 'MOBILE';
export type TxnDateMode = 'NEW' | 'AMEND' | 'CANCEL';

export interface DocDateCheck {
  companyId: string;
  /** null = a company-wide document (an Opening Balance for the whole company, P2-2); only rule 9 needs a branch. */
  branchId: string | null;
  /** The document's own year: the STORED one on amend / cancel. */
  accYear: string;
  /** 'YYYY-MM-DD' — the new date on amend. */
  docDate: string;
  /** The field a refusal names (sbBillDate, header.date …). */
  field: string;
  userId: string;
  kind?: TxnDateKind;
  mode?: TxnDateMode;
  /** AMEND / CANCEL: the date the document is stored with. */
  storedDate?: string | null;
  /** MOBILE: the document's own time (ISO with offset, e.g. sbBillDatetime); judged on its business day. */
  docTime?: string | null;
  /** A stock document that takes no money: a closed till day does not refuse it (rule 9 is skipped). */
  noTill?: boolean;
  /** Sales Bill (P2-4); absent = no e-invoice check. */
  einv?: {
    /** The bill is B2B. */
    b2b: boolean;
    /** From the CALLER (StatutoryService is request-scoped): einvoiceApplicable(...).applicable. */
    applicable: boolean;
  };
}

export interface TxnDateRefusal {
  code: string;
  field: string;
  message: string;
  params: Record<string, string>;
  /** The catalogue variant key (rule=CHANGE, rule=BOOKS_BEGIN). */
  rule?: string;
  source?: string;
  /** true = a warning only (rule 10 while EINV_REPORT_DAYS is WARN, rule 1 in WARN mode): never refused. */
  warning?: boolean;
}

export type TxnDateMinReason = 'BOOKS_BEGIN' | 'BOOKS_LOCK' | 'USER_DAYS' | 'TODAY_ONLY';
export type TxnDateMaxReason = 'TODAY' | 'YEAR_END';

export interface TxnDateWindow {
  /** The server's time now, ISO on the shop's clock (+05:30). */
  serverTime: string;
  /** The business day: (now in Asia/Kolkata) − till.day_cutoff. */
  businessToday: string;
  /** 'HH:MM' — till.day_cutoff for this company / branch. */
  dayCutoff: string;
  accYear: string;
  yearBegin: string;
  yearEnd: string;
  /** max(fy_begin_date, fy_books_begin_date). */
  booksBegin: string;
  yearStatus: 'OPEN' | 'CLOSED' | 'LOCKED';
  /** companys.comp_books_lock_date: nothing dated on or before it. */
  booksLockDate: string | null;
  /** The "Change date" tick (user_master.usr_edit_date) AND more than one day to pick from. */
  canChangeDate: boolean;
  /** user_master.usr_back_date_days (null = no day limit); null without the tick. */
  backDateDays: number | null;
  /** null when the year is not OPEN or no day fits (minDate would pass maxDate). */
  minDate: string | null;
  maxDate: string | null;
  minReason: TxnDateMinReason | null;
  maxReason: TxnDateMaxReason | null;
  clock: { check: 'OFF' | 'WARN' | 'BLOCK'; limitMinutes: number };
}
