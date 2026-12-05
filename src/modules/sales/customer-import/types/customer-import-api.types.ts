import type {
  ImportColumnKind,
  ImportFilled,
  ImportProblem,
  ImportRowStatus,
} from 'src/common/master-import/import-types';

/** Plan rev 2 / 3: what to do when a row's name is already used (one choice per file). */
export const NAME_TAKEN_CHOICES = ['SKIP', 'AREA', 'MOBILE'] as const;
export type NameTakenChoice = (typeof NAME_TAKEN_CHOICES)[number];

/** Where a default comes from: the branch's or the company's template, or the card's own. */
export type CustomerImportDefaultSource = 'BRANCH' | 'COMPANY' | 'CARD';

/** One template column of this client, in grid order (§4.2). */
export interface CustomerImportColumn {
  key: string;
  header: string;
  required: boolean;
  inFile: boolean;
  frozen: boolean;
  kind: ImportColumnKind;
}

/** What a blank cell takes (§4.2): every template column plus the hidden fields. */
export interface CustomerImportDefault {
  key: string;
  header: string;
  value: string | number | boolean | null;
  display: string;
  source: CustomerImportDefaultSource | null;
}

export interface CustomerImportCounts {
  all: number;
  ready: number;
  warning: number;
  duplicate: number;
  error: number;
  /** READY / WARNING rows saved under a new name (rev 2). */
  renamed: number;
  /** Rows with a "looks like the same customer" warning (rev 3). */
  looksSame: number;
}

/**
 * Addendum L: a row's opening loyalty points and card, as the import would write them. Points
 * are a 2-place decimal string ("250.00"), null with a card only; `expiresOn` is YYYY-MM-DD
 * (the date typed, else the program's rule from the business day; null = never lapses); the
 * program is null when none covers the customer (the row is then an Error).
 */
export interface CustomerImportLoyalty {
  points: string | null;
  expiresOn: string | null;
  cardNo: string | null;
  schemeId: string | null;
  schemeName: string | null;
}

export interface CustomerImportRow {
  rowNo: number;
  status: ImportRowStatus;
  /** The default tick (rev 3, decision 51): READY / WARNING, except a "looks like the same customer" row. */
  ticked: boolean;
  /** Display text of each non-blank cell, the filled ones included. */
  values: Record<string, string>;
  filled: Record<string, ImportFilled>;
  marks: Record<string, 'ERROR' | 'WARNING'>;
  problems: ImportProblem[];
  /** A renamed row: the name as typed in the file (values.cusName is the new name). */
  nameInFile?: string;
  /** Addendum L: null when the row has no opening points and no card no. */
  loyalty: CustomerImportLoyalty | null;
}

/** POST /customer-import/check → data. */
export interface CustomerImportCheckPayload {
  fileName: string;
  fileHash: string;
  sheet: string;
  sheets: string[];
  nameTaken: NameTakenChoice;
  columns: CustomerImportColumn[];
  notes: ImportProblem[];
  defaults: CustomerImportDefault[];
  counts: CustomerImportCounts;
  /** Addendum L: the opening points of the ticked READY / WARNING rows ("0.00" when none). */
  loyaltyPoints: string;
  rows: CustomerImportRow[];
}

export interface CustomerImportResult {
  rowNo: number;
  status: 'ADDED' | 'NOT_ADDED';
  cusId?: string;
  cusName?: string;
  nameInFile?: string;
  /** Addendum L, an ADDED row with points or a card: the wallet and what went on it. */
  loyalty?: { memberId: string; points: string | null; expiresOn: string | null; cardNo: string | null };
  problems?: ImportProblem[];
}

/** POST /customer-import/import → data (201). */
export interface CustomerImportRunPayload {
  fileName: string;
  counts: { sent: number; added: number; notAdded: number };
  results: CustomerImportResult[];
}
