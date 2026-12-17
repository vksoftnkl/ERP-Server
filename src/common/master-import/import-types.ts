/**
 * Customer Import plan rev 3 (Shared/Prathap/sales/plan-customer-import-2026-12-04.md) §4.0 / §5.1 —
 * the shapes of the generic master import engine. Plain types: no Nest module, so suppliers and
 * ledgers can reuse the engine later (decision 17).
 */

/** How bad a row problem is. A NOTE never changes a row's status. */
export type ImportSeverity = 'ERROR' | 'WARNING' | 'DUPLICATE' | 'NOTE';

/** A row's status: DUPLICATE before ERROR before WARNING before READY (§4.2). */
export type ImportRowStatus = 'READY' | 'WARNING' | 'DUPLICATE' | 'ERROR';

/** How a column's cells are read. */
export type ImportColumnKind =
  | 'TEXT'
  | 'DIGITS'
  | 'UPPER'
  | 'LOOKUP'
  | 'YESNO'
  | 'INT'
  | 'DECIMAL'
  | 'DATE';

/**
 * Where a value the file did not hold came from. 'LOYALTY' (Customer Import Addendum L, 05-12):
 * Allow loyalty set Yes because the row has opening points or a card. Item Import plan rev 2
 * P1-E (decision 26): 'GROUP' / 'CATEGORY' = the item group's / category's default Tax, HSN or
 * Unit; 'TAX' = a price worked out from its "w/o tax" twin (or the twin from it) at the item's GST.
 */
export type ImportFilled =
  | 'GSTIN'
  | 'DEFAULT'
  | 'CARD'
  | 'RULE'
  | 'RENAMED'
  | 'LOYALTY'
  | 'GROUP'
  | 'CATEGORY'
  | 'TAX';

/** One problem of a row (or a file-level note), worded on the server (§4.0). */
export interface ImportProblem {
  severity: ImportSeverity;
  code: string;
  field?: string | null;
  column?: string | null;
  params?: Record<string, string>;
  title?: string;
  line?: string;
  todo?: string;
  /** The developer sentence; only for the *_ROW_FAILED code. */
  message?: string;
}

/** A cell as read from the file, before it is normalised. */
export type RawCell = string | number | boolean | Date | null;

/** One data row of the sheet: `rowNo` is the sheet row (header = 1); for a CSV the record's line. */
export interface ImportSheetRow {
  rowNo: number;
  /** By 0-based column index; only the non-blank cells. */
  cells: Map<number, RawCell>;
}

export type ImportFileType = 'XLSX' | 'CSV';

/** What the reader hands on: the sheet picked, its header and its non-blank rows. */
export interface ImportSheet {
  fileType: ImportFileType;
  /** Every sheet of the workbook, in order; a CSV has one, named after the file. */
  sheets: string[];
  sheet: string;
  /** The header row, as typed (trimmed), by 0-based column index (row 1 unless `headerRow` says 2). */
  headers: string[];
  rows: ImportSheetRow[];
  /**
   * Item Import rev 3 (R3-9): the sheet row the column names were read from, 1 or 2. Set only when
   * the reader was asked for `headerRows: 2` (a band row above the names); absent for one header row.
   */
  headerRow?: 1 | 2;
}

/** The uploaded file, as multer gives it. */
export interface ImportUpload {
  buffer: Buffer;
  originalname?: string;
  size?: number;
}

/**
 * Supplier Import plan rev 1 §5.0 — the answer shapes every master import shares (Customer
 * Import's §4.2 keys, so the Qt dialog reads one shape).
 */

/** Where a default comes from: the branch's or the company's template, or the card's own. */
export type ImportDefaultSource = 'BRANCH' | 'COMPANY' | 'CARD';

/** One template column of this client, in grid order (§4.2 `columns[]`). */
export interface ImportCheckColumn {
  key: string;
  header: string;
  required: boolean;
  inFile: boolean;
  frozen: boolean;
  kind: ImportColumnKind;
}

/** What a blank cell takes (§4.2 `defaults[]`): every template column plus the hidden fields. */
export interface ImportDefaultEntry {
  key: string;
  header: string;
  value: string | number | boolean | null;
  display: string;
  source: ImportDefaultSource | null;
}

/** §4.2 `counts`. */
export interface ImportCounts {
  all: number;
  ready: number;
  warning: number;
  duplicate: number;
  error: number;
  /** READY / WARNING rows saved under a new name. */
  renamed: number;
  /** Rows with a "looks like the same party" warning. */
  looksSame: number;
}

/** One checked row (§4.2 `rows[]`). */
export interface ImportCheckRow {
  rowNo: number;
  status: ImportRowStatus;
  /** The server's default tick: READY / WARNING, except a "looks like the same party" row. */
  ticked: boolean;
  /** Display text of each non-blank cell, the filled ones included. */
  values: Record<string, string>;
  filled: Record<string, ImportFilled>;
  marks: Record<string, 'ERROR' | 'WARNING'>;
  problems: ImportProblem[];
  /** A renamed row: the name as typed in the file (values[nameKey] is the new name). */
  nameInFile?: string;
  /**
   * Item Import rev 3 (R3-14): column key → a sentence the screen appends to that cell's tooltip
   * (how a blank cell was worked out, a price's other figure). Customer / Supplier send none.
   */
  tips?: Record<string, string>;
}
