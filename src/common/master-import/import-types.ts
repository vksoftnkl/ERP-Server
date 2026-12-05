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
 * Allow loyalty set Yes because the row has opening points or a card.
 */
export type ImportFilled = 'GSTIN' | 'DEFAULT' | 'CARD' | 'RULE' | 'RENAMED' | 'LOYALTY';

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
  /** Row 1, as typed (trimmed), by 0-based column index. */
  headers: string[];
  rows: ImportSheetRow[];
}

/** The uploaded file, as multer gives it. */
export interface ImportUpload {
  buffer: Buffer;
  originalname?: string;
  size?: number;
}
