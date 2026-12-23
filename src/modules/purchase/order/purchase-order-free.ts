import { Prisma } from '@prisma/client';

/**
 * Purchase Entry batch B (22-12-2026, points 5 / 46; plan-purchase-entry-batch-b.md B1–B3) — the free pieces of a PO line
 * are followed like its paid ones: ordered free − free that came in on live GRNs − free on live direct bills, never below 0.
 *
 *  - Drafts count, cancelled / deleted documents do not (as for the paid qty).
 *  - An excess a GRN kept as free (gri_excess_action KEEP_FREE) is extra, not the PO's free: it is taken off.
 *  - A line closed by hand / on the first bill / by a merge (poi_short_close_reason) has no free due.
 *  - Before the update of 22-12 nobody followed the free pieces: a line whose paid pieces were all in on documents made
 *    before `purchase.po_free_followed_from` (an INACTIVE app_setting_def row, its asd_default_value a UTC stamp) stays
 *    closed. The row missing = every PO is an old one.
 */

const D = (v: Prisma.Decimal.Value | null | undefined) => new Prisma.Decimal(v ?? 0);
const ZERO = D(0);

type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** What came in against a PO line, in base units; `paidBefore` = the paid part on documents made before the free pieces were followed. */
export interface PoLineUsed { paid: Prisma.Decimal; free: Prisma.Decimal; paidBefore: Prisma.Decimal }

/** One row per GRN / bill line that names a PO line: id (poi_id), q (paid), free, before (paid, made before the cutoff). `poId` null = every PO. */
export function poUsedRowsSql(poId: string | null): Prisma.Sql {
  const grnOf = poId ? Prisma.sql`AND gri.gri_src_doc_id = ${poId}::uuid` : Prisma.empty;
  const billOf = poId ? Prisma.sql`AND pii.pii_src_doc_id = ${poId}::uuid` : Prisma.empty;
  return Prisma.sql`
    SELECT d.id, d.q, d.free, CASE WHEN d.made_on < c.since THEN d.q ELSE 0 END AS before
      FROM (
        SELECT gri.gri_src_item_id AS id, (gri.gri_received_qty + gri.gri_damaged_qty) * gri.gri_to_base_factor AS q,
               CASE WHEN gri.gri_excess_action = 'KEEP_FREE' THEN GREATEST(gri.gri_free_qty - gri.gri_excess_qty, 0) ELSE gri.gri_free_qty END * gri.gri_to_base_factor AS free,
               g.grn_created_on AS made_on
          FROM purchase.pur_grn_item gri JOIN purchase.pur_grn g ON g.grn_id = gri.gri_grn_id AND g.grn_acc_year = gri.gri_acc_year
         WHERE gri.gri_src_doc_type = 'PURCHASE_ORDER' ${grnOf} AND NOT gri.gri_is_deleted AND NOT g.grn_is_deleted AND g.grn_status <> 'CANCELLED'
        UNION ALL
        SELECT pii.pii_src_item_id, pii.pii_billed_qty * pii.pii_to_base_factor, pii.pii_free_qty * pii.pii_to_base_factor, p.pi_created_on
          FROM purchase.pur_invoice_item pii JOIN purchase.pur_invoice p ON p.pi_id = pii.pii_pi_id AND p.pi_acc_year = pii.pii_acc_year
         WHERE pii.pii_src_doc_type = 'PURCHASE_ORDER' ${billOf} AND NOT pii.pii_is_deleted AND NOT p.pi_is_deleted AND p.pi_status <> 'CANCELLED') d
     CROSS JOIN (SELECT COALESCE((SELECT NULLIF(btrim(asd_default_value), '')::timestamptz FROM public.app_setting_def
                                   WHERE asd_key = 'purchase.po_free_followed_from' LIMIT 1), 'infinity'::timestamptz) AS since) c`;
}

/** Per PO line, what came in on GRNs and direct bills (paid and free, base units). */
export async function poLineUsage(db: Db, poId: string): Promise<Map<string, PoLineUsed>> {
  const rows = await db.$queryRaw<{ id: string; q: Prisma.Decimal; free: Prisma.Decimal | null; before: Prisma.Decimal | null }[]>`
    SELECT x.id, SUM(x.q) AS q, SUM(x.free) AS free, SUM(x.before) AS before FROM (${poUsedRowsSql(poId)}) x GROUP BY x.id`;
  return new Map(rows.map((r) => [r.id, { paid: D(r.q), free: D(r.free), paidBefore: D(r.before) }]));
}

/**
 * A KEEP_FREE line's extra pieces (gri_excess_qty): what this save moves from received to free, plus what an earlier save of the
 * same GRN already moved and the screen now sends back inside Free — else a re-saved GRN would count its extra as the PO's free.
 * `typedFree` = the Free of that earlier save before the move (stored free − stored extra). The first figures typed again (the extra
 * is in Received once more and Free is not above typedFree): the stored extra is not inside Free, so it is not added a second time.
 */
export function keptFreeExcess(moved: Prisma.Decimal, freeSent: Prisma.Decimal.Value | null | undefined, storedExcess: Prisma.Decimal.Value | null | undefined,
                               typedFree?: Prisma.Decimal.Value | null): Prisma.Decimal {
  if (typedFree != null && moved.greaterThan(0) && D(freeSent).lessThanOrEqualTo(D(typedFree))) return moved;
  return moved.plus(Prisma.Decimal.min(D(storedExcess), D(freeSent)));
}

export interface PoLineQty {
  qty: Prisma.Decimal.Value; freeQty: Prisma.Decimal.Value | null | undefined; factor: Prisma.Decimal.Value;
  shortClosedQty: Prisma.Decimal.Value | null | undefined; shortCloseReason: string | null | undefined;
}

export interface PoLineDue {
  /** paid qty that came in, the line's unit, 6 places */
  received: Prisma.Decimal;
  /** paid qty still due, never below 0 */
  pending: Prisma.Decimal;
  receivedFree: Prisma.Decimal;
  /** free pieces still due, never below 0; 0 once the line's free is closed */
  pendingFree: Prisma.Decimal;
}

/** A PO line's paid and free, received and still due, in the line's own unit. */
export function poLineDue(l: PoLineQty, used?: PoLineUsed | null): PoLineDue {
  const f = D(l.factor).isZero() ? D(1) : D(l.factor);
  const qty = D(l.qty), closed = D(l.shortClosedQty);
  const paid = D(used?.paid), free = D(used?.free), before = D(used?.paidBefore);
  const received = paid.dividedBy(f).toDecimalPlaces(6);
  const receivedFree = free.dividedBy(f).toDecimalPlaces(6);
  // compared in base units: 100 ÷ 3 × 3 must not leave a crumb open
  const oldAndDone = qty.greaterThan(0) && before.plus(closed.times(f)).greaterThanOrEqualTo(qty.times(f));
  const freeClosed = (l.shortCloseReason ?? null) !== null || oldAndDone;
  return {
    received, receivedFree,
    pending: Prisma.Decimal.max(qty.minus(received).minus(closed), ZERO),
    pendingFree: freeClosed ? ZERO : Prisma.Decimal.max(D(l.freeQty).minus(receivedFree), ZERO),
  };
}
