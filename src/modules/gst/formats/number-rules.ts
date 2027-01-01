/**
 * The shapes of the portal's numbers, alone in this file: they are the portal's to change
 * (plan-einvoice-ewaybill-2026-12-31 E2). Nothing else in the server knows a length.
 *
 *   IRN             64 letters and digits
 *   e-way bill      12 digits; 12 or 14 when made on or after 01-01-2027
 *   vehicle sheet   10 digits; 10 or 11 when made on or after 01-01-2027
 *   document number at most 16 letters
 *
 * The longer numbers are announced for 01-01-2027, but no official source confirms the length or
 * that the old one stops that day. So both are taken from then on: a real number is never refused.
 */
export const IRN_LENGTH = 64;
export const DOC_NO_MAX = 16;
/** The IST day from which the longer e-way and sheet numbers are taken too. */
export const LONG_NUMBERS_FROM = '2027-01-01';

/** What is typed or scanned, without blanks. An IRN is kept in small letters, as the portal writes it. */
export function cleanIrn(value: string): string {
  return value.replace(/\s+/g, '').toLowerCase();
}

export function cleanDigits(value: string): string {
  return value.replace(/[\s-]+/g, '');
}

export function irnShapeOk(irn: string): boolean {
  return irn.length === IRN_LENGTH && /^[0-9a-z]+$/.test(irn);
}

/** The lengths an e-way bill number made on this IST day ('YYYY-MM-DD') may have. */
export function ewayDigits(madeOn: string): readonly number[] {
  return madeOn >= LONG_NUMBERS_FROM ? [12, 14] : [12];
}

export function ewayNoShapeOk(no: string, madeOn: string): boolean {
  return /^\d+$/.test(no) && ewayDigits(madeOn).includes(no.length);
}

/** The same for a vehicle sheet. */
export function sheetDigits(madeOn: string): readonly number[] {
  return madeOn >= LONG_NUMBERS_FROM ? [10, 11] : [10];
}

export function docNoFits(docNo: string): boolean {
  return docNo.length <= DOC_NO_MAX;
}

/** The portal does not tell capital from small letters in a document number: compare as it does. */
export function sameDocNo(a: string, b: string): boolean {
  return a.trim().toUpperCase() === b.trim().toUpperCase();
}
