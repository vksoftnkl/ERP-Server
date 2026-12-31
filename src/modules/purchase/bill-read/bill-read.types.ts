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
/**
 * What a column of our own Excel template can mean besides: the rate with GST, and `sch`, the scheme discount. `sch` is no BrLineKey on
 * purpose: a PDF answer, a saved layout, Teach and Save as Excel do not know it.
 */
export type BrTemplateMeaning = BrLineKey | 'rateGst' | 'sch' | 'other';
export const BR_HEADER_KEYS = ['billNo', 'billDate', 'total', 'taxable', 'tax', 'roundOff', 'irn', 'ackNo'] as const;
export type BrHeaderKey = (typeof BR_HEADER_KEYS)[number];

export interface BrLayoutColumn { meaning: BrMeaning; x0: number; x1: number }
export interface BrLayoutSpot { label: string; x: number; y: number; w: number; h: number }
/**
 * A charge taught for a row the bill prints (Teach bill layout, owner 26-12-2026): `name` = the name as printed (the line's
 * name cell), `chargeId` = the purchase charge picked for it, null = "this row is a charge, pick it in the bill".
 * Matched by normaliseBillItemName (bill-read.match.ts), never by a near name.
 */
export interface BrChargePick {
  name: string; chargeId: string | null;
  /**
   * The box drawn round the charge on the Teach (owner 28-12-2026: a charge printed outside the table, e.g. below the
   * totals), fractions of the page. Next bills find the charge by its name's words, the box only when the words are not
   * there (bill-read.drawn.ts). Absent = a pick of a row the table reads (26-12).
   */
  spot?: BrBox | null;
  /**
   * true = the row is an ITEM, not a charge (Teach "Item", owner 28-12-2026): a table line the reading takes for a charge by
   * its words, whose name this pick names exactly, stays an item line. chargeId null, no spot. Absent / false = a charge pick.
   */
  item?: boolean;
}
/**
 * A charge found for a pick with a spot (a box drawn on the Teach), outside the table lines: by its name's words (`by` NAME),
 * else in its box (BOX). lineNo follows the table's lines. Its amount counts in the bill's arithmetic like a charge line's.
 */
export interface BrDrawnCharge { lineNo: number; page: number; pick: BrChargePick; name: BrCell; amount: BrCell; by: 'NAME' | 'BOX' }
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
  /** Charges drawn on the Teach that this bill prints outside its table (opts.picks with a spot): not lines, not items. */
  drawn: BrDrawnCharge[];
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
  /**
   * The charges taught that are in force for this reading (the service's picks). Those with a spot are looked for outside the
   * table (BrParsed.drawn) unless a charge line of the table is theirs already; the rest only tell which lines they make charges.
   */
  picks?: BrChargePick[] | null;
}
