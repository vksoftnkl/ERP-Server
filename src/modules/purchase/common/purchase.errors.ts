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
} as const;

export interface PurErrorDetail {
  field: string;
  code: string;
  message: string;
}

function body(message: string, errors: PurErrorDetail[]) {
  return { success: false, message, errors };
}

export function purRefuse(message: string, code: string, field = 'request', status = HttpStatus.UNPROCESSABLE_ENTITY): never {
  throw new HttpException(body(message, [{ field, code, message }]), status);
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
