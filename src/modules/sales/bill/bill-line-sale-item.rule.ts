import type { Prisma } from '@prisma/client';
import {
  resolveSaleLinePrice,
  type SaleLinePriceClient,
} from '../../Inventory/items-price-master/sale-line-price';
import type { SalesRefusal } from '../posting/types/posting.types';
import { SaleBillErrorCode } from './types/sale-bill-error-codes';

/**
 * Sales Bill R2 review m7: a NEW bill line whose item is not for sale
 * (item_master.item_allow_sales = false) is refused, one entry per line:
 * 422 SALE_BILL_ITEM_NOT_FOR_SALE, field sbiItemId, line n, params { item }.
 *
 * Owner, 19-12 ("new lines only"): only a line added, or whose item changed, in
 * this save / validate / post / amend is judged (`newSaleLines`). Exempt:
 *  - a line already on the stored bill (the saved draft, or the posted bill an
 *    amend changes) with the same item, so an item turned off later never
 *    blocks editing or amending a bill that already holds it;
 *  - a line carried from a sales order or a delivery challan (its source link):
 *    the goods were promised / delivered before;
 *  - a free line a promotion scheme gave (sbi_is_free with sbi_scheme_id, the
 *    mark the screen's promotion binder puts on its free lines): owner 19-12,
 *    a gift item (a mug) is often not sold on its own. The scheme id is taken
 *    as sent, as the rate lock takes it.
 *
 * The screen refuses it first (the scan's allowSales, item-price's allow_sales,
 * when a line is added or its item changes); this is the server's own check, so
 * no path (EAN, lot sticker, Check price, a name pick, another client) adds one.
 * It runs where C8's godown rule runs: the draft save (create and edit), and
 * the guard list /bills/validate, /bills/post and /bills/amend share. Retender,
 * void and cancel do not judge it.
 */
export interface BillSaleItemLine {
  lineNo: number;
  itemId: string | null | undefined;
  /** The stored line this one is, when the client named it (the Qt bill does not). */
  sbiId?: string | null;
  srcDocType?: string | null;
  srcItemId?: string | null;
  /** sbi_is_free: with schemeId, a free line a promotion scheme gave (exempt). */
  isFree?: boolean | null;
  schemeId?: string | null;
}

/** A live line of the bill as stored before this save (or as posted, for an amend). */
export interface PriorBillLine {
  sbiId: string;
  itemId: string;
}

/** The source kinds whose carried lines are exempt (owner, 19-12). */
const CARRIED_SOURCES: ReadonlySet<string> = new Set(['SALES_ORDER', 'DELIVERY_CHALLAN']);

/**
 * The lines this save adds or changes the item of: not carried from an order /
 * challan, not a scheme's free line, and not already on the stored bill with
 * the same item. A line naming
 * a stored line (sbiId) is that line: judged when its item changed. A line that
 * names none (the Qt bill re-sends every line without its id) is matched by
 * item: it is new when the stored bill holds no live line of that item.
 */
export function newSaleLines<T extends BillSaleItemLine>(
  lines: readonly T[],
  prior: readonly PriorBillLine[],
): T[] {
  const byId = new Map(prior.map((p) => [p.sbiId, p.itemId]));
  const priorItems = new Set(prior.map((p) => p.itemId));
  return lines.filter((line) => {
    if (line.srcItemId && line.srcDocType && CARRIED_SOURCES.has(line.srcDocType)) {
      return false;
    }
    if (line.isFree && line.schemeId) {
      return false;
    }
    if (line.sbiId && byId.has(line.sbiId)) {
      return byId.get(line.sbiId) !== line.itemId;
    }
    return !line.itemId || !priorItems.has(line.itemId);
  });
}

export interface BillSaleItemFact {
  itemId: string;
  itemNameEn: string;
  itemAllowSales: boolean;
}

/** The pure half: the refusals for the lines, given their items. */
export function notForSaleRefusals(
  lines: readonly BillSaleItemLine[],
  items: ReadonlyMap<string, BillSaleItemFact>,
): SalesRefusal[] {
  const refusals: SalesRefusal[] = [];
  // A line split over lots repeats its number: one refusal per line.
  const seen = new Set<number>();
  for (const line of lines) {
    const item = line.itemId ? items.get(line.itemId) : undefined;
    if (!item || item.itemAllowSales || seen.has(line.lineNo)) {
      continue;
    }
    seen.add(line.lineNo);
    refusals.push({
      code: SaleBillErrorCode.ITEM_NOT_FOR_SALE,
      message: `Line ${line.lineNo}: ${item.itemNameEn} is not for sale.`,
      field: 'sbiItemId',
      line: line.lineNo,
      params: { item: item.itemNameEn },
    });
  }
  return refusals;
}

export type BillSaleItemReader = Pick<Prisma.TransactionClient, 'itemMaster'>;

/**
 * Judges the NEW lines (`newSaleLines` against `prior`): reads their items (one
 * query, none when no line is new). An unknown item id is not this rule's.
 */
export async function billLineNotForSaleRefusals(
  client: BillSaleItemReader,
  allLines: readonly BillSaleItemLine[],
  prior: readonly PriorBillLine[] = [],
): Promise<SalesRefusal[]> {
  const lines = newSaleLines(allLines, prior);
  const ids = [...new Set(lines.map((l) => l.itemId).filter((i): i is string => !!i))];
  if (ids.length === 0) {
    return [];
  }
  const rows = await client.itemMaster.findMany({
    where: { itemId: { in: ids }, itemAllowSales: false },
    select: { itemId: true, itemNameEn: true, itemAllowSales: true },
  });
  if (rows.length === 0) {
    return [];
  }
  return notForSaleRefusals(lines, new Map(rows.map((r) => [r.itemId, r])));
}

/** The bill's live lines as stored now (the prior state /validate and /post compare with). */
export async function storedBillLines(
  client: Pick<Prisma.TransactionClient, 'saleBillItem'>,
  sbId: string | null,
  accYear: string,
): Promise<PriorBillLine[]> {
  if (!sbId) {
    return [];
  }
  const rows = await client.saleBillItem.findMany({
    where: { sbiBillId: sbId, sbiAccYear: accYear, sbiIsDeleted: false },
    select: { sbiId: true, sbiItemId: true },
  });
  return rows.map((r) => ({ sbiId: r.sbiId, itemId: r.sbiItemId }));
}

/** Stored rows (SaleBillItem) as prior lines. */
export function priorLinesOf(
  rows: readonly { sbiId: string; sbiItemId: string }[],
): PriorBillLine[] {
  return rows.map((r) => ({ sbiId: r.sbiId, itemId: r.sbiItemId }));
}

/**
 * Sales Bill R2 review m2: a line priced from its held lot's own sticker
 * (the shared resolver's `priceFromLot`: the lot's bucket has no price row) has
 * no minimum (owner, 19-12). item-price answers min_price 0 for it, so the
 * screen stores 0; this re-asks the resolver for the lines the RATE_BELOW_MIN
 * guard would refuse, so a line that carries the headline's minimum (an older
 * client, a body sent by hand) is not refused for it either. Only lines with a
 * lot are asked, so a bill without lots reads nothing.
 */
export interface BillMinPriceLine {
  lineNo: number;
  itemId: string;
  itemUnitId: string;
  lotId: string | null;
  /** The line's own level; null / 0 = the bill's. */
  priceLevel?: number | null;
}

export interface BillMinPriceHeader {
  companyId: string;
  branchId: string;
  custId: string | null;
  billDate: string;
  /** The bill's level, for a line that has none; null = not known (the line is then judged). */
  priceLevel?: number | null;
}

/** The lines (of `lines`, by identity) whose rate is the held lot's own: no minimum applies. */
export async function lotPricedLines<T extends BillMinPriceLine>(
  client: SaleLinePriceClient,
  header: BillMinPriceHeader,
  lines: readonly T[],
): Promise<Set<T>> {
  const out = new Set<T>();
  for (const line of lines) {
    const level = line.priceLevel ? line.priceLevel : (header.priceLevel ?? null);
    if (!line.lotId || !level) {
      continue;
    }
    const answer = await resolveSaleLinePrice(client, {
      itemId: line.itemId,
      unitId: line.itemUnitId,
      companyId: header.companyId,
      branchId: header.branchId,
      customerId: header.custId,
      priceLevel: level,
      docDate: header.billDate,
      lotId: line.lotId,
    });
    if (answer.ok && answer.priceFromLot) {
      out.add(line);
    }
  }
  return out;
}
