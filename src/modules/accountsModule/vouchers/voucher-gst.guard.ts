import { throwAccountsConflict } from 'src/common/utils/module-service.utils';
import type { GstDocLocks } from 'src/common/posting/gst-doc-locks';
import { VCH, type VoucherErrorDetail } from './vouchers.errors';

/**
 * A voucher whose e-invoice or e-way bill is alive on the portal, in a JSON file, or being sent
 * this minute, is not cancelled: the number goes first. Purchase (Accounting) and Expense make
 * self-invoices under reverse charge, Debit / Credit Note their own e-invoice.
 */
export function assertNoLiveGstNumber(locks: GstDocLocks, refno: string): void {
  const stop = (code: string, message: string): never =>
    throwAccountsConflict<VoucherErrorDetail>(message, [{ field: 'voucherId', code, message }]);
  if (locks.beingSent) {
    stop('GST_BEING_SENT', `The e-invoice of ${refno} is being sent now — try again in a minute`);
  }
  if (locks.inFile) {
    stop(
      'GST_IN_FILE',
      `${refno} is in a JSON file for the GST portal — bring the result back, or take it out`,
    );
  }
  if (locks.irnLive) {
    stop(VCH.IRN_LIVE, `${refno} carries IRN ${locks.irn ?? ''} — cancel the e-invoice on the portal first`);
  }
  if (locks.ewbLive) {
    stop('GST_CANCEL_FIRST', `${refno} has a live e-way bill — cancel it on the portal first`);
  }
}
