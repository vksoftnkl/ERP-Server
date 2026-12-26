import { Prisma } from '@prisma/client';
import type { SalesStockLine } from './sales-stock.service';

/**
 * Meat shop step 5 — an item with Stock policy "No stock of its own" (BONELESS) is sold as one
 * line, but the stock that moves is its Made from inputs' (CLEANED MEAT). This file reads what a
 * line is made of and opens it into the input rows the stock engine posts. Lines of every other
 * item never come through here.
 */
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;
type Dec = Prisma.Decimal;
const D = (v: Prisma.Decimal.Value | null | undefined): Dec => new Prisma.Decimal(v ?? 0);
const ZERO = D(0);

/** svi_qty / iri_qty are numeric(18,6): opened rows keep all six places. */
export const OPENED_QTY_DP = 6;
/** Input k of line n is stock line n + 10000 × (k − 1): line n = stock line % 10000. */
export const OPENED_LINE_STEP = 10_000;
const q6 = (v: Dec): Dec => v.toDecimalPlaces(OPENED_QTY_DP, Prisma.Decimal.ROUND_HALF_UP);

/** One Made from row of a no-stock item. */
export interface NoStockInput {
  lineNo: number;
  choiceNo: number;
  itemId: string;
  itemName: string;
  unitName: string | null;
  /** The input's base conversion row (iuc_id): opened rows are in its base unit. */
  baseIucId: string;
  qtyPer1: Dec;
}

export interface NoStockItem {
  itemId: string;
  itemName: string;
  /** The usable inputs, in line / choice order. */
  inputs: NoStockInput[];
  /**
   * It cannot be sold: no Made from row at all, or one of its lines has no usable input left (of
   * an "or" line, no choice). Selling on the other lines alone would leave that stock untaken.
   */
  broken: boolean;
}

/**
 * The no-stock items among `itemIds`, with their live Made from rows. An input that itself holds
 * no stock (two offline cards can meet that way) or has no base unit is not usable: there is
 * nothing to take from it. A line left without a usable input makes the item `broken`.
 */
export async function readNoStockItems(
  client: Client,
  itemIds: readonly string[],
): Promise<Map<string, NoStockItem>> {
  const ids = [...new Set(itemIds)];
  const out = new Map<string, NoStockItem>();
  if (ids.length === 0) {
    return out;
  }
  const rows = await client.$queryRaw<
    {
      item_id: string;
      item_name: string;
      line_no: number | null;
      choice_no: number | null;
      input_id: string | null;
      input_name: string | null;
      unit_name: string | null;
      base_iuc_id: string | null;
      qty: Dec | null;
    }[]
  >`
    SELECT m.item_id, m.item_name_en AS item_name,
           r.iri_line_no AS line_no, r.iri_choice_no::int AS choice_no,
           i.item_id AS input_id, i.item_name_en AS input_name, u.unit_name, base.iuc_id AS base_iuc_id,
           r.iri_qty AS qty
      FROM inventory.item_master m
      -- LEFT: a no-stock item without a Made from row must still be found, to be refused.
      LEFT JOIN inventory.item_recipe_input r
             ON r.iri_item_id = m.item_id AND r.iri_is_deleted = false AND r.iri_is_active = true
      -- LEFT: a row whose input holds no stock itself must still show its line, to be refused.
      LEFT JOIN inventory.item_master i
             ON i.item_id = r.iri_input_item_id AND i.item_stock_policy <> 'NO_STOCK'
      -- LEFT: the same for an input without a base unit row.
      LEFT JOIN LATERAL (
        SELECT b.iuc_id, b.iuc_unit_id FROM inventory.item_unit_conversion b
         WHERE b.iuc_item_id = i.item_id AND b.iuc_is_base_unit = true AND b.iuc_is_deleted = false
         ORDER BY b.iuc_unit_slno LIMIT 1
      ) base ON true
      -- LEFT: the unit is only a name to show; a missing one must not drop the input.
      LEFT JOIN inventory.item_unit_master u ON u.unit_id = base.iuc_unit_id
     WHERE m.item_id = ANY(${ids}::uuid[])
       AND m.item_stock_policy = 'NO_STOCK' AND m.item_is_service = false
     ORDER BY m.item_id, r.iri_line_no, r.iri_choice_no, r.iri_id`;
  const linesRead = new Map<string, Set<number>>();
  for (const r of rows) {
    const item = out.get(r.item_id) ?? {
      itemId: r.item_id,
      itemName: r.item_name,
      inputs: [],
      broken: false,
    };
    out.set(r.item_id, item);
    const read = linesRead.get(r.item_id) ?? new Set<number>();
    linesRead.set(r.item_id, read);
    if (r.line_no !== null) {
      read.add(r.line_no);
    }
    if (r.input_id && r.base_iuc_id && r.line_no !== null) {
      item.inputs.push({
        lineNo: r.line_no,
        choiceNo: r.choice_no ?? 1,
        itemId: r.input_id,
        itemName: r.input_name ?? '',
        unitName: r.unit_name,
        baseIucId: r.base_iuc_id,
        qtyPer1: D(r.qty),
      });
    }
  }
  for (const item of out.values()) {
    const usable = new Set(item.inputs.map((i) => i.lineNo));
    item.broken = usable.size === 0 || usable.size < linesRead.get(item.itemId)!.size;
  }
  return out;
}

/** The recipe lines, each with its choices in order. */
export function recipeLines(item: NoStockItem): NoStockInput[][] {
  const by = new Map<number, NoStockInput[]>();
  for (const input of item.inputs) {
    by.set(input.lineNo, [...(by.get(input.lineNo) ?? []), input]);
  }
  return [...by.values()];
}

/** The bill or challan line a return line brings back. */
export interface SourceLine {
  id: string;
  accYear: string;
}

/** What a sold line really took from stock: the rows of its document that are not the line's item. */
export interface SoldFrom {
  /** The sold line's quantity (+ free), base unit of the cut. */
  soldBase: Dec;
  rows: {
    itemId: string;
    baseIucId: string;
    lotId: string | null;
    qty: Dec;
    value: Dec;
    valueWot: Dec;
  }[];
}

/**
 * For a return: what the bill line (or, when that line came from a challan, the challan line)
 * took from stock, read off the document's own stock rows, so a later change on the item card
 * does not matter. A line that sold its own stock has no entry.
 */
export async function readSoldFrom(
  client: Client,
  kind: 'BILL' | 'CHALLAN',
  lines: readonly SourceLine[],
): Promise<Map<string, SoldFrom>> {
  const ids = [...new Set(lines.map((l) => l.id))];
  if (ids.length === 0) {
    return new Map();
  }
  const years = [...new Set(lines.map((l) => l.accYear))];
  const challanLines = (key: Prisma.Sql, more: Prisma.Sql) => Prisma.sql`
      SELECT ${key} AS line_id, d.sdi_item_id AS item_id, 'DELIVERY_CHALLAN' AS doc_type,
             d.sdi_dc_id AS doc_id, d.sdi_acc_year AS acc_year, d.sdi_line_no AS line_no,
             (d.sdi_dc_qty + d.sdi_free_qty)
               * COALESCE(NULLIF(d.sdi_to_base_factor, 0), NULLIF(iuc.iuc_to_base_factor, 0), 1) AS sold_base
        FROM sales.sale_dc_item d
        JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = d.sdi_item_unit_id
        ${more}`;
  const sold =
    kind === 'CHALLAN'
      ? challanLines(
          Prisma.sql`d.sdi_id`,
          Prisma.sql`WHERE d.sdi_id = ANY(${ids}::uuid[]) AND d.sdi_acc_year = ANY(${years}::bpchar[])`,
        )
      : Prisma.sql`
      SELECT b.sbi_id AS line_id, b.sbi_item_id AS item_id, 'SALE_BILL' AS doc_type,
             b.sbi_bill_id AS doc_id, b.sbi_acc_year AS acc_year, b.sbi_line_no AS line_no,
             b.sbi_bill_qty
               * COALESCE(NULLIF(b.sbi_to_base_factor, 0), NULLIF(iuc.iuc_to_base_factor, 0), 1) AS sold_base
        FROM sales.sale_bill_item b
        JOIN inventory.item_unit_conversion iuc ON iuc.iuc_id = b.sbi_item_unit_id
       WHERE b.sbi_id = ANY(${ids}::uuid[]) AND b.sbi_acc_year = ANY(${years}::bpchar[])
         AND b.sbi_src_doc_type IS DISTINCT FROM 'DELIVERY_CHALLAN'
      UNION ALL
      ${challanLines(
        Prisma.sql`b.sbi_id`,
        Prisma.sql`JOIN sales.sale_bill_item b
          ON b.sbi_src_item_id = d.sdi_id AND b.sbi_src_doc_type = 'DELIVERY_CHALLAN'
       WHERE b.sbi_id = ANY(${ids}::uuid[]) AND b.sbi_acc_year = ANY(${years}::bpchar[])`,
      )}`;
  const rows = await client.$queryRaw<
    {
      line_id: string;
      sold_base: Dec;
      item_id: string;
      base_iuc_id: string;
      lot_id: string | null;
      qty: Dec;
      value: Dec | null;
      value_wot: Dec | null;
    }[]
  >`
    WITH sold AS (${sold})
    SELECT s.line_id, s.sold_base, svi.svi_item_id AS item_id, svi.svi_base_uom_id AS base_iuc_id,
           svi.svi_lot_id AS lot_id,
           SUM(svi.svi_base_qty + svi.svi_free_base_qty) AS qty,
           SUM(svi.svi_value) AS value, SUM(svi.svi_value_wot) AS value_wot
      FROM sold s
      JOIN stock.stock_voucher svh
        ON svh.svh_link_src_module = 'SALES' AND svh.svh_link_src_doc_type = s.doc_type
       AND svh.svh_link_src_doc_id = s.doc_id AND svh.svh_acc_year = s.acc_year
       AND svh.svh_status = 'POSTED' AND svh.svh_is_deleted = false
      JOIN stock.stock_voucher_item svi
        ON svi.svi_voucher_id = svh.svh_id AND svi.svi_acc_year = svh.svh_acc_year
       AND svi.svi_is_deleted = false
       AND svi.svi_line_no % ${OPENED_LINE_STEP}::int = s.line_no
       AND svi.svi_item_id <> s.item_id
     WHERE s.sold_base > 0
     GROUP BY s.line_id, s.sold_base, svi.svi_item_id, svi.svi_base_uom_id, svi.svi_lot_id
     ORDER BY s.line_id, MIN(svi.svi_line_no), MIN(svi.svi_split_no)`;
  const out = new Map<string, SoldFrom>();
  for (const r of rows) {
    const from = out.get(r.line_id) ?? { soldBase: D(r.sold_base), rows: [] };
    from.rows.push({
      itemId: r.item_id,
      baseIucId: r.base_iuc_id,
      lotId: r.lot_id,
      qty: D(r.qty),
      value: D(r.value),
      valueWot: D(r.value_wot),
    });
    out.set(r.line_id, from);
  }
  return out;
}

/** A row the engine posts, and whether it is an input's or the line's own. */
export interface StockRow extends SalesStockLine {
  /** Set on an opened row; `hamper` = the item takes several inputs (the refusal's wording). */
  opened?: { hamper: boolean };
}

export const holdingKey = (itemId: string, godownId: string, bucket?: string | null): string =>
  `${itemId}|${godownId}|${bucket ?? 'SALEABLE'}`;

export interface OpenArgs {
  lines: readonly SalesStockLine[];
  /** Line → its quantity and free quantity in base units, as the engine would store them. */
  baseOf: (line: SalesStockLine) => { qty: Dec; free: Dec };
  noStock: ReadonlyMap<string, NoStockItem>;
  soldFrom: ReadonlyMap<string, SoldFrom>;
  /** On hand now, by holdingKey. Only "or" inputs read it. */
  onHand: ReadonlyMap<string, Dec>;
  inward: boolean;
  /** A no-stock item that is `broken`. */
  refuse: (item: NoStockItem) => never;
}

/** Each no-stock line opened into its input rows; every other line as it came. */
export function openNoStockLines(a: OpenArgs): StockRow[] {
  const soldOf = (l: SalesStockLine) =>
    a.inward && l.sourceLine ? a.soldFrom.get(l.sourceLine.id) : undefined;
  const isOpened = (l: SalesStockLine) => !!soldOf(l) || a.noStock.has(l.itemId);

  // What this document itself takes: the "or" choice must not count that stock twice.
  const taken = new Map<string, Dec>();
  const take = (key: string, qty: Dec) => taken.set(key, (taken.get(key) ?? ZERO).plus(qty));
  for (const l of a.lines) {
    if (!isOpened(l)) {
      const base = a.baseOf(l);
      take(holdingKey(l.itemId, l.godownId, l.bucket), base.qty.plus(base.free));
    }
  }

  return a.lines.flatMap((l): StockRow[] => {
    if (!isOpened(l)) {
      return [l];
    }
    const base = a.baseOf(l);
    const total = base.qty.plus(base.free);
    const sold = soldOf(l);
    if (sold) {
      return returnedRows(l, base, total, sold);
    }
    const item = a.noStock.get(l.itemId)!;
    if (item.broken) {
      a.refuse(item);
    }
    const recipe = recipeLines(item);
    return numbered(
      l,
      recipe.map((choices) => {
        const enough = (c: NoStockInput) => {
          const key = holdingKey(c.itemId, l.godownId, l.bucket);
          return (a.onHand.get(key) ?? ZERO)
            .minus(taken.get(key) ?? ZERO)
            .greaterThanOrEqualTo(q6(total.times(c.qtyPer1)));
        };
        const c = (a.inward ? undefined : choices.find(enough)) ?? choices[0];
        take(holdingKey(c.itemId, l.godownId, l.bucket), q6(total.times(c.qtyPer1)));
        return inputRow(l, {
          itemId: c.itemId,
          itemUnitId: c.baseIucId,
          qty: q6(base.qty.times(c.qtyPer1)),
          freeQty: q6(base.free.times(c.qtyPer1)),
          hamper: recipe.length > 1,
        });
      }),
    );
  });
}

/** The kg the sale really took × returned ÷ sold, at the bill line's cost share. */
function returnedRows(
  l: SalesStockLine,
  base: { qty: Dec; free: Dec },
  total: Dec,
  sold: SoldFrom,
): StockRow[] {
  const share = (qty: Dec, part: Dec) => q6(qty.times(part).dividedBy(sold.soldBase));
  const value = l.costRate
    ? D(l.costRate).times(total).toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP)
    : null;
  // By cost; by quantity when the sale booked no cost.
  const costed = sold.rows.some((r) => r.value.greaterThan(0));
  const weightOf = (r: SoldFrom['rows'][number]) => (costed ? r.value : r.qty);
  const weights = sold.rows.reduce((s, r) => s.plus(weightOf(r)), ZERO);
  let left = value ?? ZERO;
  return numbered(
    l,
    sold.rows.map((r, k) => {
      const qty = share(r.qty, base.qty);
      const freeQty = share(r.qty, base.free);
      const moved = qty.plus(freeQty);
      // The last row takes what rounding left, so the rows add up to the line's cost.
      const part =
        k === sold.rows.length - 1 || weights.isZero()
          ? left
          : (value ?? ZERO)
              .times(weightOf(r))
              .dividedBy(weights)
              .toDecimalPlaces(2, Prisma.Decimal.ROUND_HALF_UP);
      left = left.minus(part);
      // null and 0 are one thing to the stock engine ("not stated"): an input that was sold at no
      // cost comes back at today's average, which is still 0 unless stock was bought since.
      const costRate =
        value && moved.greaterThan(0) && part.greaterThan(0) ? q6(part.dividedBy(moved)) : null;
      return {
        ...inputRow(l, {
          itemId: r.itemId,
          itemUnitId: r.baseIucId,
          qty,
          freeQty,
          hamper: sold.rows.length > 1,
        }),
        lotId: r.lotId,
        costRate,
        // The input's own without-GST share, not the cut's tax rate.
        costRateWot:
          costRate && r.value.greaterThan(0)
            ? q6(costRate.times(r.valueWot).dividedBy(r.value))
            : null,
      };
    }),
  );
}

/** One input as a stock line: its own base unit; no price, batch, serial, lot or tax of the cut. */
function inputRow(
  l: SalesStockLine,
  of: { itemId: string; itemUnitId: string; qty: Dec; freeQty: Dec; hamper: boolean },
): StockRow {
  return {
    lineId: l.lineId,
    lineNo: l.lineNo,
    itemId: of.itemId,
    itemUnitId: of.itemUnitId,
    godownId: l.godownId,
    bucket: l.bucket,
    qty: of.qty,
    freeQty: of.freeQty,
    toBaseFactor: 1,
    opened: { hamper: of.hamper },
  };
}

/** Zero rows out (the engine writes none), then the stock line numbers. */
function numbered(l: SalesStockLine, rows: StockRow[]): StockRow[] {
  return rows
    .filter((r) => D(r.qty).plus(D(r.freeQty)).greaterThan(0))
    .map((r, k) => ({ ...r, lineNo: l.lineNo + OPENED_LINE_STEP * k }));
}
