/**
 * OCR "Read bill" (Purchase Entry, menu 24): the shapes of the parse route.
 * Contract: Shared/Prathap/purchase/ocr/build/contract-2026-12-23.md section B.
 * Everything here is plain data; the parser files (bill-read.*.ts except service / controller / repository) touch no DB.
 */

import type { BrPageRows } from './bill-read.rows';

export type BrSource = 'PDF_TEXT' | 'OCR';

/** One word as the reading engine gives it: page units, origin top-left, c = confidence 0..100. */
export interface BrWord { t: string; x: number; y: number; w: number; h: number; c: number }
export interface BrPage { source: BrSource; width: number; height: number; words: BrWord[]; qr?: string[] }

export interface BrBox { x: number; y: number; w: number; h: number }
export type BrState = 'OK' | 'LOOK' | 'ERROR';
export type BrValue = string | number | null;

/** One read value. `value` null = nothing usable was read; `raw` is the text as printed; `box` is in page units of `page` (1-based). */
export interface BrCell { value: BrValue; raw: string; page: number; box: BrBox | null; conf: number; state: BrState }

export const BR_LINE_KEYS = ['name', 'code', 'barcode', 'hsn', 'qty', 'free', 'unit', 'mrp', 'rate', 'disc', 'gst', 'batch', 'expiry', 'amount'] as const;
export type BrLineKey = (typeof BR_LINE_KEYS)[number];
/** What a table column can mean: the line cells, the serial number, and columns we know but do not return. */
export type BrMeaning = BrLineKey | 'sl' | 'other';
export const BR_HEADER_KEYS = ['billNo', 'billDate', 'total', 'taxable', 'tax', 'roundOff', 'irn', 'ackNo'] as const;
export type BrHeaderKey = (typeof BR_HEADER_KEYS)[number];

export interface BrLayoutColumn { meaning: BrMeaning; x0: number; x1: number }
export interface BrLayoutSpot { label: string; x: number; y: number; w: number; h: number }
/**
 * A charge taught for a row the bill prints (Teach bill layout, owner 26-12-2026): `name` = the name as printed (the line's
 * name cell), `chargeId` = the purchase charge picked for it, null = "this row is a charge, pick it in the bill".
 * Matched by normaliseBillItemName (bill-read.match.ts), never by a near name.
 */
export interface BrChargePick { name: string; chargeId: string | null }
/** A supplier's layout: every x / y is a fraction of the page (0..1). */
export interface BrLayout {
  kind: 'PDF' | 'SCAN';
  table: { x0: number; y0: number; x1: number; y1: number };
  headWords: string[];
  columns: BrLayoutColumn[];
  spots: { billNo?: BrLayoutSpot | null; billDate?: BrLayoutSpot | null; total?: BrLayoutSpot | null };
  /** The charges taught for the supplier (absent or [] = none). They rule its bills of both kinds: see BillReadLearnRepository.layoutCharges. */
  charges?: BrChargePick[];
}

/** A line cell is null when the bill has no such column; a Cell with value null when the column is there but nothing was read on the row. */
export type BrLineCells = Record<BrLineKey, BrCell | null>;
/** charge = a charge printed as a line (bill-read.charges.ts isChargeLine, or a taught pick: markPickedCharges): the bill's Charges, not its items. */
export interface BrLine { lineNo: number; page: number; slPrinted: number | null; cells: BrLineCells; charge?: boolean }

export interface BrSuggest { cell: string; value: BrValue }
export interface BrCheck { code: string; level: 'ERROR' | 'LOOK'; lineNo: number | null; cells: string[]; message: string; suggest?: BrSuggest }

export interface BrGstin { value: string; raw: string; valid: boolean; repaired: boolean; role: 'SUPPLIER' | 'BUYER'; page: number; box: BrBox | null; conf: number }

/** The e-invoice QR as it reads. The signature is NOT verified here: it says what the QR carries, not that the portal signed it. */
export interface BrEInvoiceQr {
  sellerGstin: string | null; buyerGstin: string | null; docNo: string | null; docType: string | null; docDate: string | null;
  totalValue: number | null; itemCount: number | null; mainHsn: string | null; irn: string | null; irnDate: string | null;
  signatureVerified: false;
}

export type BrHeader = Record<BrHeaderKey, BrCell>;

/** What the pure parser returns (no supplier, no items: those are the service's). */
export interface BrParsed {
  header: BrHeader;
  gstins: BrGstin[];
  /** IGST / CGST+SGST as the totals block names them. */
  taxKinds: { igst: boolean; cgstSgst: boolean };
  lines: BrLine[];
  checks: BrCheck[];
  einvoice: BrEInvoiceQr | null;
  /** The supplier's name as printed (upper case), and the header rows above the buyer's block that may hold it: to find the supplier by name. */
  supplierName: { name: string; rows: string[] } | null;
  layoutUsed: 'GENERAL' | 'GIVEN';
  detectedLayout: BrLayout | null;
}

export interface BrParseOptions {
  /** The straightened rows of these very pages from an earlier reading of them (filled when empty): a second reading by a layout does not work them out again. */
  rows?: BrPageRows[];
  /** A layout to read by (taught, or the supplier's saved one). Falls back to the general reading when its head words are not on the page. */
  layout?: BrLayout | null;
  /** Our own GSTIN (the buyer on a purchase bill): never taken as the supplier's. */
  buyerGstin?: string | null;
  /** yyyy-mm-dd: a bill dated after it, or more than 400 days before, is doubtful. Omit = no such check. */
  today?: string | null;
}
