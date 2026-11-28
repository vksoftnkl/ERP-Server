export type { InventorySuccessResponse as ItemCompositeSuccessResponse } from 'src/common/types/module-api.types';
import { ItemPayload } from './item-api.types';
import { ItemUnitConversionPayload } from '../../item-unit-conversion/types/item-unit-conversion-api.types';
import { ItemUnitConversionDeleteResult } from '../../item-unit-conversion/types/item-unit-conversion-api.types';
import {
  ItemPricePayload,
  ScheduledItemPricePayload,
} from '../../items-price-master/types/item-price-api.types';
import { ItemPriceDeleteResult } from '../../items-price-master/types/item-price-api.types';
import { ItemEanCodePayload } from '../../items-ean-code-master/types/item-ean-code-api.types';
import { ItemEanCodeDeleteResult } from '../../items-ean-code-master/types/item-ean-code-api.types';
import { ItemReorderPayload } from '../../items-reorder-master/types/item-reorder-api.types';
import { ItemReorderDeleteResult } from '../../items-reorder-master/types/item-reorder-api.types';
import type {
  ItemBulkGodownPayload,
  ItemRecipeInputPayload,
} from '../../item-recipe/types/item-recipe.types';
export interface ItemCompositePayload {
  item: ItemPayload;
  unit_conversions: ItemUnitConversionPayload[];
  /** The prices in force TODAY — what the card edits and sends back (notes 140 C). */
  prices: ItemPricePayload[];
  /** Notes 140 C — prices scheduled to start after today. Read-only: never sent back. */
  scheduled_prices: ScheduledItemPricePayload[];
  ean_codes: ItemEanCodePayload[];
  reorders: ItemReorderPayload[];
  /** Kit phase 1 A — the Made from rows (always the item's whole live recipe). */
  recipe_inputs: ItemRecipeInputPayload[];
  /** Kit phase 1 A — the item's own bulk godown per branch (always all live rows). */
  bulk_godowns: ItemBulkGodownPayload[];
}
export interface ItemCompositeDeleteResult {
  item: { item_id: string; deleted: boolean };
  unit_conversions: ItemUnitConversionDeleteResult[];
  prices: ItemPriceDeleteResult[];
  ean_codes: ItemEanCodeDeleteResult[];
  reorders: ItemReorderDeleteResult[];
}
