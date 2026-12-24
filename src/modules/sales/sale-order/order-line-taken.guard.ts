import { Prisma, SaleOrderItem } from '@prisma/client';
import { BILL_STATUS_POSTED } from '../bill/types/bill-api.types';
import { throwSalesLocked } from '../posting/sales.errors';
import { SALES_ERROR_CODES } from '../posting/types/posting.types';
import type { SaveSaleOrderItemDto } from './dto/save-sale-order-item.dto';
import { challanDrawsOf } from './order-challan-draws';
import { matchOrderLines } from './order-line-match';
import { billedByOrderLine } from './order-line-source';
import { SALE_ORDER_SRC_DOC_TYPE } from './types/sale-order-api.types';

/**
 * Sales Bill R3, fault 7 (23-12-2026): an order line that POSTED bills or challans have taken
 * from is not removed, given another item or unit, or lowered below what was taken. The rule and
 * its refusal are the ones /amend always had (409 SALES_ORDER_LINE_DELIVERED); a save over the
 * order went round them, and the bill could then be neither amended nor cancelled.
 *
 * `items` is the save's payload and is put right in place, before it is judged:
 *  - a line sent WITHOUT its soiId (the desktop sends none) that is a taken line, same item, unit
 *    and free flag, is that line: it gets its id, so the save updates it and it keeps what was
 *    delivered. Without this the save would delete it and make a new one with nothing delivered,
 *    which the next bill could bill again. Lines nothing was taken from are replaced as before.
 *    Several lines of that item, unit and free flag are matched together, the untaken ones too
 *    (matchOrderLines): the row's number says nothing once a row was taken off or moved.
 *  - a line that was delivered MORE than was ordered holds the larger quantity in soi_net_qty;
 *    sent back as it was ordered it keeps that figure.
 *
 * It also refuses one soiId on two rows (409 SALES_LINE_NO_DUPLICATE), taken line or not.
 *
 * What was taken is read from the documents, not only from soi_delivered_qty (a payload can
 * write that column). The caller holds the order's row lock, which every bill and challan takes
 * before it draws on the order.
 */
type Dec = Prisma.Decimal;
const ZERO = new Prisma.Decimal(0);
const qtyOf = (v: Prisma.Decimal.Value | null | undefined): Dec =>
  new Prisma.Decimal(v ?? 0).toDecimalPlaces(3);
/** A payload quantity, or null when it says nothing usable (the save's own checks judge that). */
const sentQty = (v: string | number | null | undefined): Dec | null =>
  v === undefined || v === null || v === '' ? null : qtyOf(v);

export async function keepTakenOrderLines(
  tx: Prisma.TransactionClient,
  order: { soId: string; soAccYear: string },
  items: SaveSaleOrderItemDto[] | undefined | null,
): Promise<void> {
  if (!items) {
    return;
  }
  refuseSameLineTwice(items);
  const all = await tx.saleOrderItem.findMany({
    where: { soiOrderId: order.soId, soiAccYear: order.soAccYear },
    orderBy: [{ soiLineNo: 'asc' }, { soiModifiedOn: 'asc' }],
  });
  const lines = all.filter((l) => !l.soiIsDeleted);
  const sentById = new Map(items.filter((i) => i.soiId).map((i) => [i.soiId!, i]));
  // The usual edit leaves every line as it is or raises it: no document is read for it.
  const doubtful = lines.filter((l) => {
    const sent = sentById.get(l.soiId);
    return !sent || changesLine(sent, l) || lowers(sent, l);
  });
  if (doubtful.length === 0) {
    return;
  }
  const taken = await takenOf(tx, order, all, lines);
  const locked = lines.filter((l) => taken.get(l.soiId)!.greaterThan(0));
  const refused = (sent: SaveSaleOrderItemDto, line: SaleOrderItem): boolean =>
    changesLine(sent, line) ||
    isBelow({ ...sent, soiNetQty: netToKeep(sent, line) }, line, taken.get(line.soiId)!);
  // The lines still without a row, group by group; the rows sent with their id are settled.
  const waiting = new Set(locked.filter((l) => !sentById.has(l.soiId)));
  for (const first of waiting) {
    const group = lines.filter((l) => !sentById.has(l.soiId) && isSameLine(first, l));
    const rows = items
      .map((row, i) => ({ row, lineNo: row.soiLineNo ?? i + 1 }))
      .filter(({ row }) => !row.soiId && isSameLine(row, first));
    const pairs = matchOrderLines(
      group.map((line) => ({ line, taken: taken.get(line.soiId)!.greaterThan(0) })),
      rows,
      refused,
    );
    for (const line of group) {
      const row = pairs.get(line.soiId);
      if (row && waiting.has(line)) {
        row.soiId = line.soiId;
        sentById.set(line.soiId, row);
      }
      waiting.delete(line);
    }
  }
  for (const line of locked) {
    const qty = taken.get(line.soiId)!;
    const sent = sentById.get(line.soiId);
    if (sent) {
      sent.soiNetQty = netToKeep(sent, line);
    }
    if (!sent || refused(sent, line)) {
      throwSalesLocked(
        `Line ${line.soiLineNo} has ${qty.toNumber()} delivered and cannot be removed, re-itemed or reduced below that`,
        SALES_ERROR_CODES.ORDER_LINE_DELIVERED,
        `items.${line.soiLineNo}`,
      );
    }
  }
}

/**
 * One stored line named by two rows: the save would write both onto it, so one row would vanish
 * while the order amount still counted it (23-12-2026).
 */
function refuseSameLineTwice(items: readonly SaveSaleOrderItemDto[]): void {
  const seen = new Set<string>();
  items.forEach(({ soiId }, i) => {
    if (soiId && seen.has(soiId)) {
      throwSalesLocked(
        `Two rows of this save name the same order line ${soiId}`,
        SALES_ERROR_CODES.LINE_NO_DUPLICATE,
        `items.${i}.soiId`,
      );
    }
    if (soiId) {
      seen.add(soiId);
    }
  });
}

/** The net quantity to save: the line's own larger one (over-delivered) when sent as it was ordered. */
function netToKeep(
  sent: SaveSaleOrderItemDto,
  line: SaleOrderItem,
): SaveSaleOrderItemDto['soiNetQty'] {
  const more = sentQty(sent.soiNetQty)?.lt(qtyOf(line.soiNetQty));
  return more && isSentAsOrdered(sent, line) ? qtyOf(line.soiNetQty).toFixed(3) : sent.soiNetQty;
}

/** Another item or another unit. */
function changesLine(sent: SaveSaleOrderItemDto, line: SaleOrderItem): boolean {
  return (
    (sent.soiItemId !== undefined && sent.soiItemId !== line.soiItemId) ||
    (sent.soiItemUnitId !== undefined && sent.soiItemUnitId !== line.soiItemUnitId)
  );
}

/** Either quantity is less than the line holds. */
function lowers(sent: SaveSaleOrderItemDto, line: SaleOrderItem): boolean {
  const order = sentQty(sent.soiOrderQty);
  const net = sentQty(sent.soiNetQty);
  return !!order?.lt(qtyOf(line.soiOrderQty)) || !!net?.lt(qtyOf(line.soiNetQty));
}

/**
 * Lowered, to less than was taken. soi_net_qty is what deliveries are counted in; the ordered
 * quantity is in the same terms only when it is not a case or a length, i.e. when the stored line
 * holds the two alike. A line already below (delivered more than ordered) may stand as it is.
 */
function isBelow(sent: SaveSaleOrderItemDto, line: SaleOrderItem, taken: Dec): boolean {
  const order = sentQty(sent.soiOrderQty);
  const net = sentQty(sent.soiNetQty);
  const storedOrder = qtyOf(line.soiOrderQty);
  const storedNet = qtyOf(line.soiNetQty);
  if (net && net.lt(taken) && net.lt(storedNet)) {
    return true;
  }
  const sameTerms = storedNet.eq(storedOrder) || net === null;
  return !!order && sameTerms && order.lt(taken) && order.lt(storedOrder);
}

function isSameLine(
  sent: Pick<SaveSaleOrderItemDto, 'soiItemId' | 'soiItemUnitId' | 'soiIsFree'>,
  line: SaleOrderItem,
): boolean {
  return (
    sent.soiItemId === line.soiItemId &&
    sent.soiItemUnitId === line.soiItemUnitId &&
    (sent.soiIsFree ?? false) === (line.soiIsFree ?? false)
  );
}

/** The quantity as the customer ordered it is sent back unchanged. */
function isSentAsOrdered(sent: SaveSaleOrderItemDto, line: SaleOrderItem): boolean {
  const kept = (
    now: string | number | null | undefined,
    was: Prisma.Decimal | null | undefined,
  ): boolean => now === undefined || qtyOf(now === '' ? 0 : now).eq(qtyOf(was));
  return (
    sent.soiOrderQty !== undefined &&
    kept(sent.soiOrderQty, line.soiOrderQty) &&
    kept(sent.soiCaseQty, line.soiCaseQty) &&
    kept(sent.soiLengthQty, line.soiLengthQty)
  );
}

/** Per live line: its POSTED bills + its POSTED challans net of returns, or the stored figure if larger. */
async function takenOf(
  tx: Prisma.TransactionClient,
  order: { soId: string; soAccYear: string },
  all: readonly SaleOrderItem[],
  lines: readonly SaleOrderItem[],
): Promise<Map<string, Dec>> {
  const bills = await tx.saleBillItem.findMany({
    where: {
      sbiSrcDocType: SALE_ORDER_SRC_DOC_TYPE,
      sbiSrcDocId: { in: [order.soId, ...all.map((l) => l.soiId)] },
      sbiSrcDocYear: order.soAccYear,
      sbiIsDeleted: false,
      bill: { sbStatus: BILL_STATUS_POSTED, sbIsDeleted: false },
    },
    select: {
      sbiSrcItemId: true,
      sbiSrcDocId: true,
      sbiSrcDocLineNo: true,
      sbiNetQty: true,
      sbiNetAmt: true,
    },
  });
  const billed = billedByOrderLine(bills, all);
  const challans = await challanDrawsOf(tx, order.soAccYear, lines);
  return new Map(
    lines.map((l) => {
      const read = (billed.get(l.soiId)?.qty ?? ZERO).plus(challans.get(l.soiLineNo)?.qty ?? ZERO);
      return [l.soiId, Prisma.Decimal.max(qtyOf(read), qtyOf(l.soiDeliveredQty))];
    }),
  );
}

