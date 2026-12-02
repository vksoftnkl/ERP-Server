import { Prisma } from '@prisma/client';
import { isUniqueConstraintError } from 'src/common/utils/module-shared.utils';

/**
 * Pending GRNs review D1 / N-a — run one write inside a SAVEPOINT of the caller's transaction; a unique violation
 * (23505, raw P2010 or P2002) rolls back to the savepoint and `onUnique` runs instead, so the transaction goes on.
 * Any other error is thrown as it is (the savepoint is left to the transaction's own rollback).
 *
 * Used where a voucher's party is only a LABEL and ux_avh_doc_refno (company, party, type, year, doc_refno) can be
 * taken by another transaction between our NOT EXISTS check and our write: the label is dropped, never a 500.
 * `name` is a fixed identifier from the caller's code, never input.
 */
export async function withUniqueFallback<T>(tx: Pick<Prisma.TransactionClient, '$executeRaw'>, name: string,
                                            attempt: () => Promise<T>, onUnique: () => Promise<T>): Promise<T> {
  if (!/^[a-z_][a-z0-9_]*$/.test(name)) throw new Error(`savepoint name ${name} is not an identifier`);
  const sp = Prisma.raw(name);
  await tx.$executeRaw`SAVEPOINT ${sp}`;
  try {
    const out = await attempt();
    await tx.$executeRaw`RELEASE SAVEPOINT ${sp}`;
    return out;
  } catch (error) {
    if (!isUniqueConstraintError(error)) throw error;
    await tx.$executeRaw`ROLLBACK TO SAVEPOINT ${sp}`;
    await tx.$executeRaw`RELEASE SAVEPOINT ${sp}`;
    return onUnique();
  }
}

/**
 * D1 — the party a document voucher may carry as its label: `partyId`, unless another live voucher (not deleted, not
 * CANCELLED, doc_refno set — ux_avh_doc_refno's own predicate) of the company already holds (party, voucher type,
 * acc year, doc_refno); then null. `exceptVoucherId` = the document's own voucher on a restate (an amend).
 */
export async function freeVoucherParty(db: Pick<Prisma.TransactionClient, '$queryRaw'>, a: {
  companyId: string; partyId: string | null; voucherTypeId: number; accYear: string; docRefno: string | null; exceptVoucherId?: string | null;
}): Promise<string | null> {
  if (!a.partyId || !a.docRefno) return a.partyId;
  const [held] = await db.$queryRaw<{ n: bigint }[]>`
    SELECT count(*) AS n FROM accounts.acc_voucher_header o
     WHERE o.avh_company_id = ${a.companyId}::uuid AND o.avh_party_id = ${a.partyId}::uuid AND o.avh_voucher_type_id = ${a.voucherTypeId}::int
       AND o.avh_acc_year = ${a.accYear}::char(9) AND o.avh_doc_refno = ${a.docRefno}
       AND NOT o.avh_is_deleted AND o.avh_voucher_status <> 'CANCELLED'
       AND (${a.exceptVoucherId ?? null}::uuid IS NULL OR o.avh_voucher_id <> ${a.exceptVoucherId ?? null}::uuid)`;
  return Number(held?.n ?? 0) > 0 ? null : a.partyId;
}
