import type { MadeFromItemFields } from '../../item-recipe/item-made-from.fields';
export type { InventoryErrorDetail as ItemErrorDetail } from 'src/common/types/module-api.types';
export type { InventoryErrorResponse as ItemErrorResponse } from 'src/common/types/module-api.types';
export type { InventorySuccessResponse as ItemSuccessResponse } from 'src/common/types/module-api.types';
export interface BulkLoadItemPayload {
  item_id: string;
  item_name: string;
  item_code: string | null;
  item_default_barcode: string | null;
  item_base_unit_id: string | null;
  item_batch_config: number;
  price_master_id: string | null;
  unit_id: string | null;
  unit_name: string | null;
  base_unit_id: string | null;
  godown_id: string | null;
  godown_name: string | null;
  to_base_factor: number;
  cost_price: number;
  cost_wot: number;
  mrp: number;
  min_price: number;
  sales_price_a: number;
  sales_price_b: number;
  sales_price_c: number;
  sales_price_d: number;
  price_a_wot: number;
  price_b_wot: number;
  price_c_wot: number;
  price_d_wot: number;
  price_a_markup: number;
  price_b_markup: number;
  price_c_markup: number;
  price_d_markup: number;
  profit_type: string | null;
  round_off: number;
  tax_id: string | null;
  tax_name: string | null;
  /** tax_rate_master.tax_rate_perc — the one GST rate, sale and purchase alike. */
  tax_perc: number;
  /** tax_rate_master.tax_cess_basis: NONE | PERCENT | PER_UNIT | BOTH. */
  cess_type: string;
  cess_perc: number;
  cess_per_unit: number;
  tracking_type: string;
}

/**
 * The card's item. Kit phase 1 A: the Made from tab + Scrap fields (MadeFromItemFields);
 * item_is_kit / item_auto_break / item_auto_make left the card's answer on 2026-11-29 (the
 * columns keep their 3.0 values; GET /item-price-details still answers them, read-only).
 */
export interface ItemPayload extends MadeFromItemFields {
  item_id: string;
  item_company_id: string | null;
  item_branch_id: string | null;
  item_code: string | null;
  item_sku: string | null;
  item_name_en: string;
  item_name_ta: string | null;
  item_alias: string | null;
  item_stock_type: string;
  item_default_barcode: string | null;
  item_group_id: string;
  item_category_id: string | null;
  item_brand_id: string | null;
  item_section_id: string | null;
  item_company_category_id: string | null;
  item_mfgr_id: string | null;
  item_supplier_id: string | null;
  item_cust_group: string | null;
  item_base_unit_id: string | null;
  item_is_service: boolean;
  item_is_batch_based: boolean;
  item_is_expiry_item: boolean;
  item_expiry_days: number | null;
  item_intimate_before_days: number | null;
  item_allow_sales: boolean;
  item_allow_sales_return: boolean;
  item_allow_purchase: boolean;
  item_purchase_uom_id?: string | null;
  item_min_shelf_life_pct?: number | null;
  item_itc_class?: string | null;
  item_shortage_pct?: number | null;
  /** Meat shop step 1 — Count with weight: the tick, the count unit, kg per 1 count unit from / to.
   *  Always answered by the card (/items get and save); optional because GET /item-price-details
   *  builds this shape too and does not answer them (as item_shortage_pct). */
  item_count_with_weight?: boolean;
  item_count_unit_id?: string | null;
  item_count_min_kg?: number | null;
  item_count_max_kg?: number | null;
  item_allow_po: boolean;
  item_allow_so: boolean;
  item_allow_neg_stock: boolean;
  item_allow_negative_so: boolean;
  item_price_list: boolean;
  item_weigh_scale: boolean;
  item_retail_item: boolean;
  item_allow_loyalty: boolean;
  item_allow_promo: boolean;
  item_has_offer: boolean;
  item_damagable_product: boolean;
  item_is_demand: boolean;
  item_allow_loading: boolean;
  item_allow_freight: boolean;
  item_random_stock: boolean;
  item_barcode_sticker: boolean;
  item_barcode_sticker_id: string | null;
  item_default_tax_id: string | null;
  item_hsn_code: string | null;
  item_batch_config: number;
  item_track_preset_id: string | null;
  item_track_preset_name: string | null;
  item_sort_order: number | null;
  item_photo: string | null;
  item_image_url: string | null;
  item_notes: string | null;
  item_storage_location: string | null;
  item_packing_item_ids: string[];
  item_incl_tax: boolean;
  item_is_active: boolean;
  item_is_deleted: boolean;
  item_created_on: string;
  item_created_by: string | null;
  item_modified_on: string;
  item_modified_by: string | null;
  // Resolved names for the foreign-key ids above (populated by the composite get endpoint).
  item_company_name?: string | null;
  item_branch_name?: string | null;
  item_group_name?: string | null;
  item_category_name?: string | null;
  item_brand_name?: string | null;
  item_section_name?: string | null;
  item_supplier_name?: string | null;
  item_cust_group_name?: string | null;
  item_base_unit_name?: string | null;
  item_default_tax_name?: string | null;
  /** Sticker printing S-P1: the Sticker design's ptl_name (composite get). */
  item_barcode_sticker_name?: string | null;
  /** Kit phase 1 A: the Scrap of item's name (composite get). */
  item_scrap_of_item_name?: string | null;
  /** Meat shop step 1: the count unit's name (composite get). */
  item_count_unit_name?: string | null;
  /** Composite get only (item master review 11-20 Q2): any unit row of the item, live or
   *  removed, is on a document line or a stock row — the base unit can no longer be re-picked. */
  item_units_in_use?: boolean;
}
