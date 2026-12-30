/**
 * Excel bills need the wider checks of the migration purchase_bill_excel_kind (ck_pbl_kind, ck_tat_mime). On a database that does
 * not have it yet (a shop updated before its main server) the user is told so, instead of an internal error.
 */
export const PUR_BILL_EXCEL_NOT_READY = 'PUR_BILL_EXCEL_NOT_READY';

/** Whether the database refused a row by this very CHECK (23514; a raw query's error is P2010 with the database's text in it). */
export function isDbCheck(error: unknown, constraint: string): boolean {
  if (!(error instanceof Error)) return false;
  const text = `${error.message} ${JSON.stringify((error as { meta?: unknown }).meta ?? '')}`;
  return text.includes('23514') && text.includes(constraint);
}
