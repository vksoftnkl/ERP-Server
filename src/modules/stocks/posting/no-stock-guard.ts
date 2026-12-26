import { Prisma } from '@prisma/client';
import { throwStockUnprocessable } from 'src/common/utils/module-service.utils';
import { StockErrorCode } from '../types/stock-error-codes';
import type {
  StockErrorDetail,
  StockErrorResponse,
} from '../stock-voucher/types/stock-voucher.types';
import type { StockVoucherSource } from './stock-voucher.source';

/**
 * Meat shop step 5, plan §4.5 — no stock is keyed on an item whose Stock policy is "No stock of
 * its own" (BONELESS: its stock is CLEANED MEAT's). One rule for every document that posts
 * through StockPostingService except the sales ones, which open such a line into its inputs.
 *
 * Let through: a line that only brings a wrong balance of the item (offline cards can leave one)
 * towards zero, never past it. Not judged: a cancel, and a branch receipt — the goods have left
 * the other branch, so refusing them here would leave them in transit for good.
 */
type Client = Pick<Prisma.TransactionClient, '$queryRaw'>;

/** A no-stock item found on a document. */
export interface NoStockKeyed {
  itemId: string;
  lineNo: number;
  itemName: string;
  /** What to enter instead: the first choice of each Made from line. */
  inputName: string;
}

/** `STOCK_ITEM_NO_STOCK` as an `errors[]` entry; Purchase Order answers with the same. */
export const noStockError = (n: Pick<NoStockKeyed, 'lineNo' | 'itemName' | 'inputName'>) => ({
  field: `lines.${n.lineNo}`,
  code: StockErrorCode.ITEM_NO_STOCK as string,
  message:
    `${n.itemName} holds no stock of its own. It is taken from ${n.inputName} when it is sold. ` +
    `Enter ${n.inputName} instead.`,
  params: { item: n.itemName, input: n.inputName },
});

/** The no-stock items among `itemIds`, each with its inputs' names. */
export async function readNoStockNames(
  client: Client,
  itemIds: readonly string[],
): Promise<Map<string, { itemName: string; inputName: string }>> {
  const ids = [...new Set(itemIds)];
  if (ids.length === 0) {
    return new Map();
  }
  const rows = await client.$queryRaw<
    { item_id: string; item_name: string; input_name: string | null }[]
  >`
    SELECT m.item_id, m.item_name_en AS item_name, r.input_name
      FROM inventory.item_master m
      -- LEFT: a card without a Made from row is refused too.
      LEFT JOIN LATERAL (
        SELECT string_agg(f.name, ', ' ORDER BY f.line_no) AS input_name
          FROM (SELECT DISTINCT ON (i.iri_line_no) i.iri_line_no AS line_no, im.item_name_en AS name
                  FROM inventory.item_recipe_input i
                  JOIN inventory.item_master im ON im.item_id = i.iri_input_item_id
                 WHERE i.iri_item_id = m.item_id AND i.iri_is_deleted = false AND i.iri_is_active = true
                 ORDER BY i.iri_line_no, i.iri_choice_no) f
      ) r ON true
     WHERE m.item_id = ANY(${ids}::uuid[])
       AND m.item_stock_policy = 'NO_STOCK' AND m.item_is_service = false`;
  return new Map(
    rows.map((r) => [
      r.item_id,
      { itemName: r.item_name, inputName: r.input_name ?? 'its Made from item' },
    ]),
  );
}

/**
 * Before the engine: the document's no-stock lines. Refused at once when nothing of the item is
 * left to put right, so this is the first thing the user hears. Otherwise the answer goes to
 * `assertOnlyPutRight` once the ledger rows are there.
 */
export async function noStockLinesOf(
  tx: Client,
  source: StockVoucherSource,
): Promise<NoStockKeyed[]> {
  if (source.rules.voucherType === 'TRANSFER_IN') {
    return [];
  }
  const lines = await tx.$queryRaw<{ item_id: string; line_no: number; has_balance: boolean }[]>`
    SELECT svi.svi_item_id AS item_id, MIN(svi.svi_line_no) AS line_no,
           EXISTS (SELECT 1 FROM stock.stock_balance b
                    WHERE b.sbl_company_id = ${source.companyId}::uuid
                      AND b.sbl_branch_id = ${source.branchId}::uuid
                      AND b.sbl_item_id = svi.svi_item_id
                      AND b.sbl_is_deleted = false AND b.sbl_on_hand_qty <> 0) AS has_balance
      FROM stock.stock_voucher_item svi
      JOIN inventory.item_master m
        ON m.item_id = svi.svi_item_id
       AND m.item_stock_policy = 'NO_STOCK' AND m.item_is_service = false
     WHERE svi.svi_voucher_id = ${source.svhId}::uuid
       AND svi.svi_acc_year = ${source.accYear}::bpchar
       AND svi.svi_is_deleted = false
     GROUP BY svi.svi_item_id
     ORDER BY 2`;
  if (lines.length === 0) {
    return [];
  }
  const names = await readNoStockNames(
    tx,
    lines.map((l) => l.item_id),
  );
  const keyed = lines.map((l) => ({
    itemId: l.item_id,
    lineNo: l.line_no,
    ...names.get(l.item_id)!,
    hasBalance: l.has_balance,
  }));
  // A count that found nothing moves nothing, so a count is judged by its ledger rows only.
  const type = source.rules.voucherType;
  refuse(type === 'PHYSICAL' ? [] : keyed.filter((k) => type === 'TRANSFER_OUT' || !k.hasBalance));
  return keyed;
}

/** After the engine: each holding the document moved went towards zero, and not past it. */
export async function assertOnlyPutRight(
  tx: Client,
  source: StockVoucherSource,
  keyed: readonly NoStockKeyed[],
): Promise<void> {
  if (keyed.length === 0) {
    return;
  }
  const away = await tx.$queryRaw<{ item_id: string }[]>`
    WITH moved AS (
      SELECT sml_godown_id, sml_item_id, sml_lot_id, sml_bucket,
             SUM(sml_direction * (sml_base_qty + sml_free_base_qty)) AS qty
        FROM stock.stock_ledger
       WHERE sml_src_doc_id = ${source.svhId}::uuid AND sml_acc_year = ${source.accYear}::bpchar
         AND sml_item_id = ANY(${keyed.map((k) => k.itemId)}::uuid[])
         AND sml_is_reversal = false AND sml_is_deleted = false
       GROUP BY 1, 2, 3, 4
    )
    SELECT DISTINCT m.sml_item_id AS item_id
      FROM moved m
      -- LEFT: a holding whose balance row is missing counts as 0; its line must still be judged.
      LEFT JOIN stock.stock_balance b
        ON b.sbl_company_id = ${source.companyId}::uuid AND b.sbl_branch_id = ${source.branchId}::uuid
       AND b.sbl_godown_id = m.sml_godown_id AND b.sbl_item_id = m.sml_item_id
       AND b.sbl_lot_id = m.sml_lot_id AND b.sbl_bucket = m.sml_bucket AND b.sbl_is_deleted = false
     WHERE m.qty <> 0
       -- Before = on hand now − moved. Right only when before and moved pull opposite ways and
       -- what is left is not on the other side of zero.
       AND NOT (sign(COALESCE(b.sbl_on_hand_qty, 0) - m.qty) = -sign(m.qty)
                AND sign(COALESCE(b.sbl_on_hand_qty, 0)) <> sign(m.qty))`;
  const ids = new Set(away.map((r) => r.item_id));
  refuse(keyed.filter((k) => ids.has(k.itemId)));
}

function refuse(keyed: readonly NoStockKeyed[]): void {
  if (keyed.length > 0) {
    const errors = keyed.map(noStockError);
    throwStockUnprocessable<StockErrorDetail, StockErrorResponse>(
      errors.map((e) => e.message).join('; '),
      errors,
    );
  }
}
