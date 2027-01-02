import type { Prisma } from '@prisma/client';
import { TillSessionStatus } from './types/till-enum';

/** The fields of a till session that say when it stopped billing. */
export interface StoppedSession {
  tssStatus: string;
  tssBillingEndedOn: Date | null;
  tssClosedOn: Date | null;
}

/**
 * REV 2 §2.6: a bill made before its session stopped billing that reached this server after it
 * (an offline till) is a LATE ARRIVAL. The sale happened, so it is accepted. One rule for the
 * till (resolveForMoney) and for the sales guards that must not stop such a bill.
 */
export function isLateArrival(
  session: StoppedSession,
  docTime: Date | null | undefined,
  arrivedAt: Date | null | undefined,
): boolean {
  const live: string[] = [TillSessionStatus.OPEN, TillSessionStatus.SUSPENDED];
  const stoppedAt = session.tssBillingEndedOn ?? session.tssClosedOn;
  return (
    !live.includes(session.tssStatus) &&
    session.tssStatus !== (TillSessionStatus.VOIDED as string) &&
    !!docTime &&
    !!arrivedAt &&
    !!stoppedAt &&
    docTime.getTime() <= stoppedAt.getTime() &&
    arrivedAt.getTime() > stoppedAt.getTime()
  );
}

/**
 * The same, for a document that names its session by id. The session must be of the document's
 * own company and branch, as the till asks (assertLive): another shop's closed till excuses nothing.
 */
export async function arrivedLate(
  client: Pick<Prisma.TransactionClient, 'tillSession'>,
  doc: {
    companyId: string;
    branchId: string;
    sessionId: string | null;
    docTime: Date | null;
    arrivedAt: Date | null;
  },
): Promise<boolean> {
  if (!doc.sessionId) {
    return false;
  }
  const session = await client.tillSession.findFirst({
    where: {
      tssId: doc.sessionId,
      tssCompanyId: doc.companyId,
      tssBranchId: doc.branchId,
      tssIsDeleted: false,
    },
    select: { tssStatus: true, tssBillingEndedOn: true, tssClosedOn: true },
  });
  return !!session && isLateArrival(session, doc.docTime, doc.arrivedAt);
}
