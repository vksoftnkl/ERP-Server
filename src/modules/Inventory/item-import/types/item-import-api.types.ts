import type {
  ImportCheckColumn,
  ImportCheckRow,
  ImportCounts,
  ImportDefaultEntry,
  ImportProblem,
} from 'src/common/master-import/import-types';

/** One switched-on price level, in column order (plan §4.2 `priceLevels[]`). */
export interface ItemImportPriceLevel {
  /** "a" … "d" = fixed.price_levels 1 … 4 = ipm_sales_price_a … d. */
  slot: string;
  id: number;
  name: string;
  short: string | null;
}

/** POST /item-import/check → data (plan rev 1 §4.2). */
export interface ItemImportCheckPayload {
  fileName: string;
  fileHash: string;
  sheet: string;
  sheets: string[];
  columns: ImportCheckColumn[];
  notes: ImportProblem[];
  defaults: ImportDefaultEntry[];
  priceLevels: ItemImportPriceLevel[];
  counts: ImportCounts;
  rows: ImportCheckRow[];
}

export interface ItemImportResult {
  rowNo: number;
  status: 'ADDED' | 'NOT_ADDED';
  itemId?: string;
  itemName?: string;
  problems?: ImportProblem[];
}

/** POST /item-import/import → data (201, plan rev 1 §4.3). */
export interface ItemImportRunPayload {
  fileName: string;
  counts: { sent: number; added: number; notAdded: number };
  results: ItemImportResult[];
}
