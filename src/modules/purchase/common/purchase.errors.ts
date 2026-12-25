import { HttpException, HttpStatus } from '@nestjs/common';

/**
 * Purchase refusals, in the house shape `{ success, message, errors[] }` so the
 * global filter passes them through untouched and the client reads
 * `errors[0].code` (notes 119 / 120).
 */
export const PUR = {
  NOT_FOUND: 'PUR_NOT_FOUND',
  SUPPLIER_NOT_FOUND: 'PUR_SUPPLIER_NOT_FOUND',
  ITEM_NOT_FOUND: 'PUR_ITEM_NOT_FOUND',
  UNIT_NOT_FOUND: 'PUR_UNIT_NOT_FOUND',
  CHARGE_NOT_FOUND: 'PUR_CHARGE_NOT_FOUND',
  NO_LINES: 'PUR_NO_LINES',
  QTY_INVALID: 'PUR_QTY_INVALID',
  ALLOC_SUM_MISMATCH: 'PUR_ALLOC_SUM_MISMATCH',
  DUPLICATE_SUPPLIER_INVOICE: 'PUR_DUPLICATE_SUPPLIER_INVOICE',
  INVOICE_AMOUNT_MISMATCH: 'PUR_INVOICE_AMOUNT_MISMATCH',
  NOT_DRAFT: 'PUR_NOT_DRAFT',
  NOT_POSTED: 'PUR_NOT_POSTED',
  EDIT_LOCKED_PAID: 'PUR_EDIT_LOCKED_PAID',
  OFFBILL_NO_PAYEE: 'PUR_OFFBILL_NO_PAYEE',
  OFFBILL_GTA_REFUSED: 'PUR_OFFBILL_GTA_REFUSED',
  MODE_NOT_SUPPORTED: 'PUR_MODE_NOT_SUPPORTED',
  VOUCHER_TYPE_MISSING: 'PUR_VOUCHER_TYPE_MISSING',
  STOCK_QTY_MISMATCH: 'PUR_STOCK_QTY_MISMATCH',
  SERIAL_COUNT: 'PUR_SERIAL_COUNT',
  GRN_MISMATCH: 'PUR_GRN_MISMATCH',
  GRN_LINE_BILLED: 'PUR_GRN_LINE_BILLED',
  GRN_NOT_BUILT: 'PUR_GRN_NOT_BUILT',
  GRN_OFFBILL_REFUSED: 'PUR_GRN_OFFBILL_REFUSED',
  // PO rework P2b (plan-po-rework-2026-11-28 §5.1; wording rows in Error_Messages.json 2026-11-30.3) — /purchase/orders/save only
  /** lines.{i}.qty — a line's ordered + free is 0 (B5). */
  PO_LINE_NO_QTY: 'PUR_PO_LINE_NO_QTY',
  /** lines.{i}.discPct / lines.{i}.schPct — above 100 % (B6). */
  PO_DISC_OVER_100: 'PUR_PO_DISC_OVER_100',
  /** header.expectedDate — before the PO date (B7). */
  PO_EXPECTED_BEFORE_DATE: 'PUR_PO_EXPECTED_BEFORE_DATE',
  /** header.creditDays — above 3650 (A3). */
  PO_CREDIT_DAYS_MAX: 'PUR_PO_CREDIT_DAYS_MAX',
  // PO / GRN batch 2026-12-02 (purchase/plan-po-grn-batch-2026-12-02.md S1–S4, decisions D5–D8; Error_Messages.json 2026-12-02.1)
  /** 422 header.supplierId — the supplier belongs to another company (sup_company_id set and not the document's). GRN save / post, PO save / confirm / amend (D5). */
  SUPPLIER_OTHER_COMPANY: 'PUR_SUPPLIER_OTHER_COMPANY',
  /** 409 header.challanNo / header.supplierInvNo, confirmable — another live GRN of the supplier carries the number (D6); re-send with challanDupConfirmed. */
  GRN_CHALLAN_DUPLICATE: 'PUR_GRN_CHALLAN_DUPLICATE',
  /** WARN lines.{i}.rate — the provisional rate is above the MRP the line carries (D7). Never a refusal. */
  RATE_ABOVE_MRP: 'PUR_RATE_ABOVE_MRP',
  /** 409 grnId — only a DRAFT GRN is deleted; a posted one is cancelled (D8). errors[0].status = POSTED / CANCELLED. */
  GRN_DELETE_NOT_DRAFT: 'PUR_GRN_DELETE_NOT_DRAFT',
  /** 422 header.areaId — GRN-12: the area is not in sales.area_master, or deleted / inactive (Error_Messages.json 2026-12-02.2). */
  AREA_NOT_FOUND: 'PUR_AREA_NOT_FOUND',
  // Purchase Entry batch B (purchase/issue-list-2026-12-22/plan-purchase-entry-batch-b.md §4; wording rows from migration 20261222200000)
  /** 422 header.receivedById — a bill's Received by is not an employee (or a deleted one). */
  RECEIVED_BY_NOT_FOUND: 'PUR_RECEIVED_BY_NOT_FOUND',
  /** 422 lines, at Post — the whole bill comes to 0.00 (net payable + own charges); a draft lists it in refusals[]. */
  BILL_NO_VALUE: 'PUR_BILL_NO_VALUE',
  // Pending GRNs + the placeholder supplier (purchase/mockup-grn-pending-v3-2026-12-02.md §4.3–4.4; Error_Messages.json 2026-12-02.4)
  /** 422 — the placeholder ("SUPPLIER NOT KNOWN", purchase.grn_unknown_supplier_id) named on a money document: a bill's
   *  header.supplierId, a PO, a return, a Shortage Receipt / SUPPLIER_CN close, a payment, a voucher leg / party, an opening balance (N4). */
  UNKNOWN_SUPPLIER_NOT_HERE: 'PUR_UNKNOWN_SUPPLIER_NOT_HERE',
  /** 422 lines.{i}.itemId, params.line — a GRN under the placeholder with an item whose stock is kept supplier-wise (N2). */
  UNKNOWN_SUPPLIER_TRACKED: 'PUR_UNKNOWN_SUPPLIER_TRACKED',
  /** 409 header.srcDocId, params.grn — a return against a GRN still under the placeholder (bill it first). */
  RETURN_UNKNOWN_SUPPLIER: 'PUR_RETURN_UNKNOWN_SUPPLIER',
  /** 422 — no ledger is mapped to the GRNI role (GET /purchase/grn-pending/books). */
  GRNI_LEDGER_MISSING: 'PUR_GRNI_LEDGER_MISSING',
  /** 422 asOn, params.today — GET /purchase/grn-pending/books compares as on today only (review S4; catalogue 2026-12-02.5). */
  GRNI_BOOKS_TODAY_ONLY: 'PUR_GRNI_BOOKS_TODAY_ONLY',
  // the company switch purchase.grn_supplier_required (user 2026-12-02 evening; catalogue 2026-12-02.6)
  /** 422 header.supplierId — switch ON (the default): SUPPLIER NOT KNOWN is refused as a GRN's supplier (save draft / post, /grns/post). */
  GRN_REAL_SUPPLIER_REQUIRED: 'PUR_GRN_REAL_SUPPLIER_REQUIRED',
  /** 409 header.supplierId, confirmable, params.name — switch OFF + a placeholder set: a GRN posted with no supplier is asked; re-send with
   *  header.unknownSupplierConfirmed (save) / unknownSupplierConfirmed (/grns/post) and it posts under the placeholder. */
  GRN_UNKNOWN_SUPPLIER_ASK: 'PUR_GRN_UNKNOWN_SUPPLIER_ASK',
  /** 422 header.supplierId — switch OFF and no placeholder set: a GRN posted with no supplier. */
  UNKNOWN_SUPPLIER_NOT_SET: 'PUR_UNKNOWN_SUPPLIER_NOT_SET',
  // GRN value (owner 2026-12-02 "refuse zero rate"; catalogue 2026-12-02.7) — grn/purchase-grn-value.ts
  /** 422 lines.{i}.rate, params.line — a GRN line with received + damaged > 0 and rate ≤ 0 (a PO-loaded line whose PO rate is 0 too). Post only; a draft lists it in refusals[]. */
  GRN_RATE_REQUIRED: 'PUR_GRN_RATE_REQUIRED',
  /** 422 lines — a GRN with nothing to post: Σ line value + its own charges = 0.00 (e.g. only free lines). Post only. */
  GRN_NO_VALUE: 'PUR_GRN_NO_VALUE',
  /** Meat shop step 3: a GRN line of live birds is not billed yet. */
  GRN_LIVE_BIRDS: 'PUR_GRN_LIVE_BIRDS',
  /** 409 request — a save met a unique clash on a document number (ux_*_refno / ux_*_device_slno of PUR / PO / GRN / PRN / SHR).
   *  The shared catalogue row (plan-branch-serial-numbering.md §7 names it as the ux_*_refno backstop): nothing was saved, save again. */
  NUMBER_TAKEN: 'SEQUENCE_NUMBER_TAKEN',
  /** 409 request, params {doc, branch} (the number, the stored branch's name) — a re-save (draft edit, PO / GRN amend, save + post)
   *  of a PI / PO / GRN / return / shortage receipt whose request names another company or branch than the stored row's: the
   *  document stays where it is (owner 16-12, option A; refuseOtherBranchResave; catalogue 2026-12-16.3). */
  DOC_OTHER_BRANCH: 'PUR_DOC_OTHER_BRANCH',
  // PI item card prices (Shared/Prathap/purchase/pi-item-card-prices-2026-12-21 plan rev 2 §4.4 / §5; catalogue 2026-12-21.2)
  /** 422 lines.{i}.priceRows.{k}, params {n, item, unit} — a price row's Profit Type is not By % / By Rs / By User, or its R.Off
   *  not 0 / 0.01 / 0.05 / 0.10 / 0.50 / 1.00 / 5.00 (save / validate). A unit that is not the item's is PUR_UNIT_NOT_FOUND rule=PRICE_ROW. */
  PRICE_ROW_BAD: 'PUR_PRICE_ROW_BAD',
  /** 400 header.gstBill, params {company, refno} — a bill made from a sister company's sale (SISTER_SALE) carries GST: it cannot be
   *  saved with gstBill false. */
  GST_BILL_LOCKED: 'PUR_GST_BILL_LOCKED',
} as const;

export interface PurErrorDetail {
  field: string;
  code: string;
  message: string;
  /** The wording's placeholders ({grn}, {line}, {count} …), when it has any. */
  params?: Record<string, string | number>;
  /** The catalogue variant (`rule=<value>` rows), when the code has more than one meaning — e.g. PUR_GRN_MISMATCH ITEM / PLACEHOLDER_PO. */
  rule?: string;
}

function body(message: string, errors: PurErrorDetail[]) {
  return { success: false, message, errors };
}

export function purRefuse(message: string, code: string, field = 'request', status = HttpStatus.UNPROCESSABLE_ENTITY): never {
  throw new HttpException(body(message, [{ field, code, message }]), status);
}

/** A refusal whose wording has placeholders: errors[0].params carries their values ({grn}, {line}, …). */
export function purRefuseWith(message: string, code: string, field: string, params: Record<string, string | number>, status = HttpStatus.UNPROCESSABLE_ENTITY): never {
  throw new HttpException(body(message, [{ field, code, message, params }]), status);
}

export function purRefuseMany(message: string, errors: PurErrorDetail[], status = HttpStatus.UNPROCESSABLE_ENTITY): never {
  throw new HttpException(body(message, errors), status);
}

export function purNotFound(message: string, code: string = PUR.NOT_FOUND, field = 'id'): never {
  throw new HttpException(body(message, [{ field, code, message }]), HttpStatus.NOT_FOUND);
}

export function purConflict(message: string, code: string, field = 'request'): never {
  throw new HttpException(body(message, [{ field, code, message }]), HttpStatus.CONFLICT);
}

/** A 409 whose errors carry more than field / code / message (confirmable + what clashes, a status for the wording). */
export function purConflictMany(message: string, errors: (PurErrorDetail & Record<string, unknown>)[]): never {
  throw new HttpException(body(message, errors), HttpStatus.CONFLICT);
}
