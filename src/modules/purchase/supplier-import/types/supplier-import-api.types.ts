import type {
  ImportCheckColumn,
  ImportCheckRow,
  ImportCounts,
  ImportDefaultEntry,
  ImportDefaultSource,
  ImportProblem,
} from 'src/common/master-import/import-types';

/** Plan rev 1 decision 5: what to do when a row's name is already used (one choice per file). */
export const SUPPLIER_NAME_TAKEN_CHOICES = ['SKIP', 'CITY', 'MOBILE'] as const;
export type SupplierNameTakenChoice = (typeof SUPPLIER_NAME_TAKEN_CHOICES)[number];

export type SupplierImportDefaultSource = ImportDefaultSource;
export type SupplierImportColumn = ImportCheckColumn;
export type SupplierImportDefault = ImportDefaultEntry;
export type SupplierImportCounts = ImportCounts;
/** §4.2 rows[]: the engine's row (nameInFile on a renamed row; values.supName is the new name). */
export type SupplierImportRow = ImportCheckRow;

/** POST /supplier-import/check → data (§4.2: Customer Import's keys, `sup*` keys). */
export interface SupplierImportCheckPayload {
  fileName: string;
  fileHash: string;
  sheet: string;
  sheets: string[];
  nameTaken: SupplierNameTakenChoice;
  columns: SupplierImportColumn[];
  notes: ImportProblem[];
  defaults: SupplierImportDefault[];
  counts: SupplierImportCounts;
  rows: SupplierImportRow[];
}

export interface SupplierImportResult {
  rowNo: number;
  status: 'ADDED' | 'NOT_ADDED';
  /** = the new ledger's led_id (one partyId). */
  supId?: string;
  supName?: string;
  nameInFile?: string;
  problems?: ImportProblem[];
}

/** POST /supplier-import/import → data (201). */
export interface SupplierImportRunPayload {
  fileName: string;
  counts: { sent: number; added: number; notAdded: number };
  results: SupplierImportResult[];
}
