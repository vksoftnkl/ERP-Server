import type { Prisma, SaleBill } from '@prisma/client';
import { tillSessionIdOrNull } from '../../till/till-session-id';
import type { SaveBillDto } from './dto/save-bill.dto';

/**
 * An amend keeps the till the bill was posted in (01-01-2027: bil12129, bil12150 lost theirs).
 *
 * A back-office device has no till, so it sends sbSessionId null. Stored, that took the bill,
 * its voucher and its tender rows out of the till: the count missed the money and Void became
 * Cancel. So when the stored bill has a till session and the one sent is null, left out or
 * names no till session, the stored session AND its counter stay. A tender row is the same:
 * a session id on it that is no till session counts as not sent (a stored row keeps its own,
 * a new one takes the bill's).
 *
 * A bill with no till session, and one sent with a real till session, are left as they were.
 * Called by /bills/amend only, on the body, before the save writes the header.
 */
export async function keepTillOnAmend(
  client: Pick<Prisma.TransactionClient, 'tillSession'>,
  stored: Pick<SaleBill, 'sbSessionId' | 'sbCounterId'>,
  dto: Pick<SaveBillDto, 'sbSessionId' | 'sbCounterId' | 'tenders'>,
): Promise<void> {
  const kept = await tillSessionIdOrNull(client, stored.sbSessionId);
  if (!kept) {
    return;
  }
  const sent = await tillSessionIdOrNull(client, dto.sbSessionId);
  if (!sent || sent === kept) {
    dto.sbSessionId = kept;
    dto.sbCounterId = stored.sbCounterId ?? dto.sbCounterId;
  }
  for (const tender of dto.tenders ?? []) {
    if (!(await tillSessionIdOrNull(client, tender.tdSessionId))) {
      tender.tdSessionId = undefined;
    }
  }
}
