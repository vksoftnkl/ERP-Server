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

export type NewMasterKind = 'GROUP' | 'BRAND';

/** A group / brand of the file that does not exist (plan 2026-12-29), once each. */
export interface ItemImportNewMaster {
  kind: NewMasterKind;
  /** What approvedGroups / approvedBrands of the import carry. */
  key: string;
  /** As it will be created: the first spelling in the file. */
  name: string;
  itemCount: number;
  rowNos: number[];
  /** The user has Create on Item Groups (35) / Brands (36). */
  canApprove: boolean;
}

export interface ItemImportCheckRow extends ImportCheckRow {
  /** It has a warning other than a new group / brand: import it only with the user's Yes (yesRows). */
  needsYes: boolean;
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
  newMasters: ItemImportNewMaster[];
  rows: ItemImportCheckRow[];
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
  /** The masters this import created, by name. */
  created: { groups: string[]; brands: string[] };
  results: ItemImportResult[];
}
