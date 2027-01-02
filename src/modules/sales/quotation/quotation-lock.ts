import type { Prisma } from '@prisma/client';

/**
 * Locks quotations by id until the transaction ends. Whoever changes one, or derives its conversion
 * from its bills, locks it first and reads it after: an edit then sees the bill that converted it,
 * and of two bills saved or cancelled together the second sees what the first did.
 */
export async function lockQuotations(
  tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
  ids: ReadonlyArray<string | null | undefined>,
): Promise<void> {
  const quotationIds = [...new Set(ids.filter((id): id is string => !!id))];
  if (quotationIds.length === 0) {
    return;
  }
  await tx.$queryRaw`
    SELECT sq_id FROM sales.sale_quotation
     WHERE sq_id = ANY(${quotationIds}::uuid[])
     ORDER BY sq_id
       FOR UPDATE`;
}
