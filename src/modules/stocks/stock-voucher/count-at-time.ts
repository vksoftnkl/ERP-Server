import { Prisma } from '@prisma/client';

/**
 * Meat shop step 6 — a count is compared with the stock at the moment it was TAKEN, not when it reached the server.
 *
 *   book at T = stock now − every movement of that holding whose own time (sml_doc_datetime) is later than T
 *
 * - A movement at exactly T counts as before it: the dead birds saved with a count carry the count's own time.
 * - A reversal row keeps the ORIGINAL row's time, so a document cancelled or amended since falls out as a pair, whichever
 *   side of T it was on. (Goods physically brought back by a cancel between T and now therefore read as never sold.)
 * - A back-dated purchase or conversion carries the time it was entered, so it is later than T when it was entered later.
 * - An AMEND reverses the document's voucher and posts a new one with a new time: earlierVersionSql puts it back at the time
 *   of the version it replaced. So a quantity an amend adds after T counts as before T.
 * - No accounting year in the condition: the balance is the sum over every year, and so must this be.
 *
 * `balance` = the alias of stock.stock_balance; index ix_sml_balance_scope.
 */
export function bookAtSql(balance: string, at: Prisma.Sql): Prisma.Sql {
  const b = Prisma.raw(balance);
  return Prisma.sql`(COALESCE(${b}.sbl_on_hand_qty, 0) - COALESCE((
                   SELECT SUM(sml.sml_signed_base_qty)
                     FROM stock.stock_ledger sml
                    WHERE sml.sml_company_id = ${b}.sbl_company_id
                      AND sml.sml_branch_id  = ${b}.sbl_branch_id
                      AND sml.sml_godown_id  = ${b}.sbl_godown_id
                      AND sml.sml_item_id    = ${b}.sbl_item_id
                      AND sml.sml_lot_id     = ${b}.sbl_lot_id
                      AND sml.sml_bucket     = ${b}.sbl_bucket
                      AND sml.sml_is_deleted = false
                      AND sml.sml_doc_datetime > ${at}::timestamptz
                      AND NOT ${earlierVersionSql(
                        {
                          docId: Prisma.sql`(SELECT svh.svh_link_src_doc_id FROM stock.stock_voucher svh WHERE svh.svh_id = sml.sml_src_doc_id AND svh.svh_acc_year = sml.sml_src_acc_year)`,
                          companyId: Prisma.raw('sml.sml_company_id'),
                          branchId: Prisma.raw('sml.sml_branch_id'),
                          godownId: Prisma.raw('sml.sml_godown_id'),
                          itemId: Prisma.raw('sml.sml_item_id'),
                          lotId: Prisma.raw('sml.sml_lot_id'),
                          bucket: Prisma.raw('sml.sml_bucket'),
                        },
                        at,
                      )}), 0))`;
}

/**
 * True when the document had this holding in an earlier, since replaced version of `at` or before. A bill, purchase, GRN or
 * return stamps the current time at every save, so an amend alone would move it past a count that already saw its goods.
 *
 * - The document is the one its stock vouchers are linked to (svh_link_src_doc_id). That id stays through every amend; the
 *   voucher's own id does not, nor does its number for a receipt's dead birds (".../r1/DEAD", ".../r2/DEAD").
 * - Only a CANCELLED voucher is an earlier version. A delivery note's second paper (goods back) stands beside its first one,
 *   so each keeps its own time.
 * - 'STOCK_VOUCHER' links are receipts of one transfer, each its own event. A voucher with no link is never amended.
 */
export function earlierVersionSql(
  h: Record<'docId' | 'companyId' | 'branchId' | 'godownId' | 'itemId' | 'lotId' | 'bucket', Prisma.Sql>,
  at: Prisma.Sql,
): Prisma.Sql {
  return Prisma.sql`EXISTS (
                        SELECT 1
                          FROM stock.stock_voucher old
                          JOIN stock.stock_ledger was ON was.sml_src_doc_id = old.svh_id AND was.sml_src_acc_year = old.svh_acc_year
                         WHERE old.svh_link_src_doc_id = ${h.docId}
                           AND ${replacedVersionSql('old')}
                           AND was.sml_company_id = ${h.companyId} AND was.sml_branch_id = ${h.branchId}
                           AND was.sml_godown_id = ${h.godownId} AND was.sml_item_id = ${h.itemId}
                           AND was.sml_lot_id = ${h.lotId} AND was.sml_bucket = ${h.bucket}
                           AND was.sml_is_deleted = false
                           AND was.sml_doc_datetime <= ${at}::timestamptz)`;
}

/**
 * A voucher that is a since replaced (or cancelled) version of its document: the one rule of earlierVersionSql. The Meat Day
 * Report uses it to count a document's movements from its first version on, so that report and count see the same time.
 */
export function replacedVersionSql(voucher: string): Prisma.Sql {
  const v = Prisma.raw(voucher);
  return Prisma.sql`${v}.svh_link_src_doc_type <> 'STOCK_VOUCHER' AND ${v}.svh_status = 'CANCELLED'`;
}

/**
 * The latest posted count taken AFTER `at` of each of these lots in the godown. The later count already put the stock right
 * for the same difference, so posting the older one behind it would take the difference twice.
 */
export async function laterCountsOf(
  client: Pick<Prisma.TransactionClient, '$queryRaw'>,
  scope: { companyId: string; branchId: string; godownId: string; lotIds: readonly string[]; at: Date },
): Promise<Map<string, { refno: string; at: Date }>> {
  if (!scope.lotIds.length) {
    return new Map();
  }
  const rows = await client.$queryRaw<{ lotId: string; refno: string; at: Date }[]>`
    SELECT DISTINCT ON (svi.svi_lot_id) svi.svi_lot_id AS "lotId", svh.svh_refno AS "refno", svh.svh_doc_datetime AS "at"
      FROM stock.stock_voucher_item svi
      JOIN stock.stock_voucher svh ON svh.svh_id = svi.svi_voucher_id AND svh.svh_acc_year = svi.svi_acc_year
     WHERE svi.svi_lot_id = ANY(${[...scope.lotIds]}::uuid[])
       AND svi.svi_godown_id = ${scope.godownId}::uuid AND svi.svi_bucket = 'SALEABLE' AND NOT svi.svi_is_deleted
       AND svh.svh_company_id = ${scope.companyId}::uuid AND svh.svh_branch_id = ${scope.branchId}::uuid
       AND svh.svh_voucher_type = 'PHYSICAL' AND svh.svh_status = 'POSTED' AND NOT svh.svh_is_deleted
       AND svh.svh_doc_datetime > ${scope.at}::timestamptz
     ORDER BY svi.svi_lot_id, svh.svh_doc_datetime DESC`;
  return new Map(rows.map((r) => [r.lotId, { refno: r.refno, at: r.at }]));
}
