import { Prisma } from '@prisma/client';

/**
 * A CLEARING ledger: the ledger of one of the company's live tenders that names a settlement
 * ledger (UPI Clearing, Card Settlement Clearing). The money waits there until the bank pays
 * it out. One rule for the Account Day Summary and the Day Book by tender; a ledger that is
 * already cash or bank stays cash or bank, which the caller decides first.
 *
 * `ledgerId` is the SQL of the ledger column, e.g. Prisma.sql`l.led_id`.
 */
export function isClearingLedgerSql(companyId: string, ledgerId: Prisma.Sql): Prisma.Sql {
  return Prisma.sql`EXISTS (SELECT 1 FROM accounts.acc_tender_master ct
                        WHERE ct.tnd_ledger_id = ${ledgerId}
                          AND ct.tnd_company_id = ${companyId}::uuid
                          AND ct.tnd_is_deleted = false
                          AND ct.tnd_settlement_ledger_id IS NOT NULL)`;
}
