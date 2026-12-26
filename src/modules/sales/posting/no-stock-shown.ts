import { Prisma } from '@prisma/client';
import { readNoStockItems, recipeLines, type NoStockInput } from './no-stock-lines';

/**
 * Meat shop step 5, plan §4.4 — what a screen shows for an item with no stock of its own: how
 * much of it its Made from inputs can give now. /item-price (a new line) and the bill's /get (a
 * reopened one) both answer with this. Shown only; the post decides under its locks.
 */
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** One input of a no-stock item, as the bill's line strip names it. */
export interface MadeFromInput {
  input_item_id: string;
  input_name: string;
  unit_name: string | null;
  /** Input base quantity per 1 base unit of the item. */
  qty_per_1: number;
  /** On hand in the godown, input base unit; null when no stock was asked for. */
  input_stock: number | null;
}

export interface NoStockShown {
  /** How much of the item can be sold, its base unit; the scarcest input decides. */
  stock: number | null;
  madeFrom: MadeFromInput[];
  /** item_allow_neg_stock, answered by the inputs: false when any of them says no. */
  allowNegStock: boolean;
}

export interface StockScope {
  companyId: string | null;
  branchId: string | null;
  godownId: string | null;
  /** false = the caller asked for no stock figure (/item-price without acccyear). */
  withStock: boolean;
}

/** The no-stock items among `itemIds` at one godown. An item with stock of its own is absent. */
export async function readNoStockShown(
  client: Client,
  itemIds: readonly string[],
  scope: StockScope,
): Promise<Map<string, NoStockShown>> {
  const out = new Map<string, NoStockShown>();
  const items = await readNoStockItems(client, itemIds);
  const inputIds = [...new Set([...items.values()].flatMap((i) => i.inputs.map((x) => x.itemId)))];
  const rows =
    inputIds.length === 0
      ? []
      : await client.$queryRaw<
          { item_id: string; allow_neg: boolean; qty: Prisma.Decimal | null }[]
        >`
          SELECT m.item_id, m.item_allow_neg_stock AS allow_neg, s.qty
            FROM inventory.item_master m
            -- LEFT: an input never stocked here has no balance row; it counts as 0, not as absent.
            LEFT JOIN LATERAL (
              SELECT SUM(b.sbl_on_hand_qty) AS qty
                FROM stock.stock_balance b
               WHERE b.sbl_item_id = m.item_id AND b.sbl_is_deleted = false
                 AND (${scope.companyId}::uuid IS NULL OR b.sbl_company_id = ${scope.companyId}::uuid)
                 AND (${scope.branchId}::uuid IS NULL OR b.sbl_branch_id = ${scope.branchId}::uuid)
                 AND (${scope.godownId}::uuid IS NULL OR b.sbl_godown_id = ${scope.godownId}::uuid)
            ) s ON ${scope.withStock}::boolean
           WHERE m.item_id = ANY(${inputIds}::uuid[])`;
  const facts = new Map(rows.map((r) => [r.item_id, r]));
  const qtyOf = (i: NoStockInput) => new Prisma.Decimal(facts.get(i.itemId)?.qty ?? 0);
  const canMake = (i: NoStockInput) =>
    i.qtyPer1.greaterThan(0) ? qtyOf(i).dividedBy(i.qtyPer1) : new Prisma.Decimal(0);

  for (const item of items.values()) {
    if (item.broken) {
      // The post refuses it, so nothing can be sold, whatever its other inputs hold.
      out.set(item.itemId, {
        stock: scope.withStock ? 0 : null,
        madeFrom: [],
        allowNegStock: false,
      });
      continue;
    }
    // "Or" inputs: the bill takes one of them, so the one that can give the most is shown.
    const used = recipeLines(item).map((choices) =>
      choices.reduce((best, c) => (canMake(c).greaterThan(canMake(best)) ? c : best)),
    );
    const made = used.map(canMake);
    out.set(item.itemId, {
      stock: !scope.withStock
        ? null
        : // Down, never up: 0.0004 short must not read as enough.
          Prisma.Decimal.min(...made)
            .toDecimalPlaces(4, Prisma.Decimal.ROUND_FLOOR)
            .toNumber(),
      madeFrom: used.map((i) => ({
        input_item_id: i.itemId,
        input_name: i.itemName,
        unit_name: i.unitName,
        qty_per_1: i.qtyPer1.toNumber(),
        input_stock: scope.withStock ? qtyOf(i).toNumber() : null,
      })),
      allowNegStock: used.every((i) => facts.get(i.itemId)?.allow_neg !== false),
    });
  }
  return out;
}
