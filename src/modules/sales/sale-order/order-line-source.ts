import { Prisma } from '@prisma/client';

/**
 * Sales Bill R3, fault 7 (23-12-2026) — ONE answer to "which line of this order does that bill
 * line stand on", for the order's recompute and for the check of its save.
 *
 * A bill line names its order line three ways: the line's own id (sbi_src_item_id), that id in
 * sbi_src_doc_id, or the order's id with the line NUMBER. The number is the weakest: the order
 * screen numbers its rows afresh at every save, so once a line above is taken off, number 2 is
 * another line, or none. The id is read first; the number only for a bill line that has no id
 * this order knows.
 *
 * An order line can have been DELETED after it was billed (before 23-12-2026 a save did that; the
 * desktop sent its lines without soiId, so every save of a part-billed order replaced them all).
 * A deleted line that was replaced under its own number by the same item in the same unit is that
 * line keyed again: the bill stands on the replacement, as it always did. Otherwise the deleted
 * line itself is answered (soiIsDeleted true): the caller may settle it, never revive it.
 */
export interface OrderLineRow {
  soiId: string;
  soiLineNo: number;
  soiItemId: string;
  soiItemUnitId: string;
  soiIsDeleted: boolean;
}

export interface OrderLineAddress {
  /** The order line's own id. */
  soiId?: string | null;
  /** The order's id, or the order line's. */
  docId?: string | null;
  lineNo?: number | null;
}

export function orderLineOf<T extends OrderLineRow>(
  lines: readonly T[],
  at: OrderLineAddress,
): T | null {
  const byId = (id: string | null | undefined) =>
    id ? lines.find((l) => l.soiId === id) : undefined;
  const named = byId(at.soiId) ?? byId(at.docId);
  if (named) {
    if (!named.soiIsDeleted) {
      return named;
    }
    return lines.find((l) => !l.soiIsDeleted && keyedAgain(named, l)) ?? named;
  }
  if (at.lineNo === null || at.lineNo === undefined) {
    return null;
  }
  const numbered = lines.filter((l) => l.soiLineNo === at.lineNo);
  return numbered.find((l) => !l.soiIsDeleted) ?? numbered.at(-1) ?? null;
}

/** The same number, item and unit: a deleted line keyed again, not another line. */
function keyedAgain(gone: OrderLineRow, line: OrderLineRow): boolean {
  return (
    line.soiLineNo === gone.soiLineNo &&
    line.soiItemId === gone.soiItemId &&
    line.soiItemUnitId === gone.soiItemUnitId
  );
}

export interface BilledOrderLine {
  sbiSrcItemId?: string | null;
  sbiSrcDocId: string | null;
  sbiSrcDocLineNo: number | null;
  sbiNetQty: Prisma.Decimal | null;
  sbiNetAmt: Prisma.Decimal | null;
}

/**
 * Σ quantity and money of these bill lines per order line (soi_id), in Decimal. A bill line that
 * names the order but no line of it draws nothing down.
 */
export function billedByOrderLine(
  billed: readonly BilledOrderLine[],
  lines: readonly OrderLineRow[],
): Map<string, { qty: Prisma.Decimal; amt: Prisma.Decimal }> {
  const out = new Map<string, { qty: Prisma.Decimal; amt: Prisma.Decimal }>();
  for (const b of billed) {
    const line = orderLineOf(lines, {
      soiId: b.sbiSrcItemId,
      docId: b.sbiSrcDocId,
      lineNo: b.sbiSrcDocLineNo,
    });
    if (!line) {
      continue;
    }
    const sum = out.get(line.soiId);
    const qty = new Prisma.Decimal(b.sbiNetQty ?? 0);
    const amt = new Prisma.Decimal(b.sbiNetAmt ?? 0);
    out.set(line.soiId, { qty: sum ? sum.qty.plus(qty) : qty, amt: sum ? sum.amt.plus(amt) : amt });
  }
  return out;
}

/** Where an order line stands now: its order, its number today, and whether it is off the order. */
export interface OrderLineStanding {
  /** The line itself, or the one it was keyed again as. */
  soiId: string;
  soId: string;
  lineNo: number;
  itemId: string;
  /** Deleted and not keyed again: nothing on the order takes the quantity back. */
  dropped: boolean;
}

/** The same rule in SQL, by order line id: what the reservations (by order and number) key on. */
export async function orderLineStandings(
  tx: Pick<Prisma.TransactionClient, '$queryRaw'>,
  soiIds: readonly (string | null | undefined)[],
): Promise<Map<string, OrderLineStanding>> {
  const ids = [...new Set(soiIds.filter((id): id is string => !!id))];
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await tx.$queryRaw<
    {
      soi_id: string;
      soi_order_id: string;
      soi_line_no: number;
      soi_item_id: string;
      soi_stands_as: string | null;
    }[]
  >`
    SELECT o.soi_id, o.soi_order_id, o.soi_line_no, o.soi_item_id,
           CASE WHEN o.soi_is_deleted = false THEN o.soi_id
                ELSE (SELECT n.soi_id FROM sales.sale_order_item n
                       WHERE n.soi_order_id = o.soi_order_id AND n.soi_acc_year = o.soi_acc_year
                         AND n.soi_is_deleted = false AND n.soi_line_no = o.soi_line_no
                         AND n.soi_item_id = o.soi_item_id
                         AND n.soi_item_unit_id = o.soi_item_unit_id
                       LIMIT 1) END AS soi_stands_as
      FROM sales.sale_order_item o
     WHERE o.soi_id = ANY(${ids}::uuid[])`;
  return new Map(
    (rows ?? [])
      .filter((r) => typeof r?.soi_id === 'string' && typeof r.soi_line_no === 'number')
      .map((r) => [
        r.soi_id,
        {
          soiId: r.soi_stands_as ?? r.soi_id,
          soId: r.soi_order_id,
          lineNo: r.soi_line_no,
          itemId: r.soi_item_id,
          dropped: r.soi_stands_as === null,
        },
      ]),
  );
}
