import type { ItemMaster } from '@prisma/client';
import { toNumber } from 'src/common/utils/module-service.utils';
import { stockPolicyHonouredAtBill } from './item-recipe-error-codes';

/** Kit phase 1 A — the item row's Made from + Scrap fields, as every item payload answers them. */
export interface MadeFromItemFields {
  item_stock_policy: string;
  /** N3: false while the bill does not yet honour the policy (MAKE_WHEN_SHORT / NO_STOCK until phase C). */
  item_stock_policy_at_bill: boolean;
  item_is_pack_of_input: boolean;
  item_packing_charge: number;
  item_food_type: string | null;
  item_label_note: string | null;
  item_is_scrap: boolean;
  item_scrap_rate: number | null;
  item_scrap_of_item_id: string | null;
}

/**
 * The retired kit ticks (Q10, 2026-11-29): no longer on the card's answer. Routes that answered
 * them before (GET /item-price-details) keep doing so, read-only, so their clients see no change.
 */
export interface RetiredKitTicks {
  item_is_kit: boolean;
  item_auto_break: boolean;
  item_auto_make: boolean;
}

type MadeFromColumns = Pick<
  ItemMaster,
  | 'itemStockPolicy'
  | 'itemIsPackOfInput'
  | 'itemPackingCharge'
  | 'itemFoodType'
  | 'itemLabelNote'
  | 'itemIsScrap'
  | 'itemScrapRate'
  | 'itemScrapOfItemId'
>;

export function madeFromItemFields(record: MadeFromColumns): MadeFromItemFields {
  return {
    item_stock_policy: record.itemStockPolicy,
    item_stock_policy_at_bill: stockPolicyHonouredAtBill(record.itemStockPolicy),
    item_is_pack_of_input: record.itemIsPackOfInput,
    item_packing_charge: record.itemPackingCharge == null ? 0 : toNumber(record.itemPackingCharge),
    item_food_type: record.itemFoodType ?? null,
    item_label_note: record.itemLabelNote ?? null,
    item_is_scrap: record.itemIsScrap,
    item_scrap_rate: record.itemScrapRate == null ? null : toNumber(record.itemScrapRate),
    item_scrap_of_item_id: record.itemScrapOfItemId ?? null,
  };
}

export function retiredKitTicks(
  record: Pick<ItemMaster, 'itemIsKit' | 'itemAutoBreak' | 'itemAutoMake'>,
): RetiredKitTicks {
  return {
    item_is_kit: record.itemIsKit,
    item_auto_break: record.itemAutoBreak,
    item_auto_make: record.itemAutoMake,
  };
}
