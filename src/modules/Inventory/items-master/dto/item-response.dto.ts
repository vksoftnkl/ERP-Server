import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  InventoryErrorFieldDto,
  InventoryErrorResponseDto,
} from 'src/common/utils/module-response.dto';
export { InventoryErrorFieldDto as ItemErrorFieldDto };
export { InventoryErrorResponseDto as ItemErrorResponseDto };
export class ItemPayloadDto {
  @ApiProperty({ format: 'uuid' })
  item_id!: string;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_company_id!: string | null;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_branch_id!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  item_code!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  item_sku!: string | null;
  @ApiProperty()
  item_name_en!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  item_name_ta!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  item_alias!: string | null;
  @ApiProperty()
  item_stock_type!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  item_default_barcode!: string | null;
  @ApiProperty({ format: 'uuid' })
  item_group_id!: string;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_category_id!: string | null;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_brand_id!: string | null;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_section_id!: string | null;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_company_category_id!: string | null;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_mfgr_id!: string | null;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_supplier_id!: string | null;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_cust_group!: string | null;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_base_unit_id!: string | null;
  @ApiProperty()
  item_is_service!: boolean;
  @ApiProperty()
  item_is_batch_based!: boolean;
  @ApiProperty()
  item_is_expiry_item!: boolean;
  @ApiPropertyOptional({ type: Number, nullable: true })
  item_expiry_days!: number | null;
  @ApiPropertyOptional({ type: Number, nullable: true })
  item_intimate_before_days!: number | null;
  @ApiProperty()
  item_allow_sales!: boolean;
  @ApiProperty()
  item_allow_sales_return!: boolean;
  @ApiProperty()
  item_allow_purchase!: boolean;
  @ApiPropertyOptional({ nullable: true }) item_purchase_uom_id?: string | null;
  @ApiPropertyOptional({ nullable: true }) item_min_shelf_life_pct?: number | null;
  @ApiPropertyOptional({ nullable: true }) item_itc_class?: string | null;
  @ApiPropertyOptional({ nullable: true }) item_shortage_pct?: number | null;
  @ApiProperty()
  item_allow_po!: boolean;
  @ApiProperty()
  item_allow_so!: boolean;
  @ApiProperty()
  item_allow_neg_stock!: boolean;
  @ApiProperty()
  item_allow_negative_so!: boolean;
  @ApiProperty()
  item_price_list!: boolean;
  @ApiProperty()
  item_weigh_scale!: boolean;
  @ApiProperty()
  item_retail_item!: boolean;
  // Kit phase 1 A — the Made from tab + Scrap. (item_is_kit / item_auto_break / item_auto_make
  // left the answer on 2026-11-29; the save still accepts and ignores them.)
  @ApiProperty({ enum: ['NORMAL', 'MAKE_WHEN_SHORT', 'NO_STOCK'] })
  item_stock_policy!: string;
  @ApiProperty({
    description:
      'N3: true when the bill honours the Stock policy today (NORMAL). False for MAKE_WHEN_SHORT / ' +
      'NO_STOCK until kit phase C: the bill still sells from stock — the card shows its amber line.',
  })
  item_stock_policy_at_bill!: boolean;
  @ApiProperty()
  item_is_pack_of_input!: boolean;
  @ApiProperty({ description: 'Per 1 base unit, w/o GST.' })
  item_packing_charge!: number;
  @ApiProperty({ nullable: true, type: String, enum: ['VEG', 'NON_VEG', 'NOT_FOOD'] })
  item_food_type!: string | null;
  @ApiProperty({ nullable: true, type: String })
  item_label_note!: string | null;
  @ApiProperty()
  item_is_scrap!: boolean;
  @ApiProperty({ nullable: true, type: Number, description: 'w/o GST per base unit.' })
  item_scrap_rate!: number | null;
  @ApiProperty({ nullable: true, type: String, format: 'uuid' })
  item_scrap_of_item_id!: string | null;
  // Count with weight (meat shop step 1). Always answered by /items get and save; optional
  // here because GET /item-price-details answers this shape without them.
  @ApiPropertyOptional({ description: 'Count with weight: entered by count AND by kg (live birds).' })
  item_count_with_weight?: boolean;
  @ApiPropertyOptional({ nullable: true, type: String, format: 'uuid', description: 'The unit of the count; null while not ticked.' })
  item_count_unit_id?: string | null;
  @ApiPropertyOptional({ nullable: true, type: Number, description: 'Kg per 1 count unit, "from"; null = no limit.' })
  item_count_min_kg?: number | null;
  @ApiPropertyOptional({ nullable: true, type: Number, description: 'Kg per 1 count unit, "to"; null = no limit.' })
  item_count_max_kg?: number | null;
  @ApiProperty()
  item_allow_loyalty!: boolean;
  @ApiProperty()
  item_allow_promo!: boolean;
  @ApiProperty()
  item_has_offer!: boolean;
  @ApiProperty()
  item_damagable_product!: boolean;
  @ApiProperty()
  item_is_demand!: boolean;
  @ApiProperty()
  item_allow_loading!: boolean;
  @ApiProperty()
  item_allow_freight!: boolean;
  @ApiProperty()
  item_random_stock!: boolean;
  @ApiProperty()
  item_barcode_sticker!: boolean;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_barcode_sticker_id!: string | null;
  @ApiPropertyOptional({ type: String, format: 'uuid', nullable: true })
  item_default_tax_id!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  item_hsn_code!: string | null;
  @ApiProperty()
  item_batch_config!: number;
  @ApiPropertyOptional({
    type: String,
    format: 'uuid',
    nullable: true,
    description:
      "stock.stock_track_preset the item's track policy is derived from; null = the item follows its group's policy, then the company's",
  })
  item_track_preset_id!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Name of the stock.stock_track_preset named by item_track_preset_id; null when no preset is set',
  })
  item_track_preset_name!: string | null;
  @ApiPropertyOptional({ type: Number, nullable: true })
  item_sort_order!: number | null;
  @ApiPropertyOptional({ type: String, nullable: true, description: 'Base64-encoded image bytes' })
  item_photo!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  item_image_url!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  item_notes!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  item_storage_location!: string | null;
  @ApiProperty({ type: [String] })
  item_packing_item_ids!: string[];
  @ApiProperty()
  item_incl_tax!: boolean;
  @ApiProperty()
  item_is_active!: boolean;
  @ApiProperty()
  item_is_deleted!: boolean;
  @ApiProperty()
  item_created_on!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  item_created_by!: string | null;
  @ApiProperty()
  item_modified_on!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  item_modified_by!: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Name of the linked company (resolved on the composite get endpoint)',
  })
  item_company_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Name of the linked branch (resolved on the composite get endpoint)',
  })
  item_branch_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Name of the linked item group (resolved on the composite get endpoint)',
  })
  item_group_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Name of the linked category (resolved on the composite get endpoint)',
  })
  item_category_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Name of the linked brand (resolved on the composite get endpoint)',
  })
  item_brand_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Name of the linked section (resolved on the composite get endpoint)',
  })
  item_section_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Name of the linked supplier (resolved on the composite get endpoint)',
  })
  item_supplier_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Name of the linked customer group (resolved on the composite get endpoint)',
  })
  item_cust_group_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Name of the linked base unit (resolved on the composite get endpoint)',
  })
  item_base_unit_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Name of the linked default tax (resolved on the composite get endpoint)',
  })
  item_default_tax_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description:
      'Sticker printing S-P1: the Sticker design (print_template ptl_name of item_barcode_sticker_id), ' +
      'resolved on the composite get endpoint',
  })
  item_barcode_sticker_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Kit phase 1 A: the name of item_scrap_of_item_id (composite get and save).',
  })
  item_scrap_of_item_name?: string | null;
  @ApiPropertyOptional({
    type: String,
    nullable: true,
    description: 'Meat shop step 1: the unit name of item_count_unit_id (GET /items/get; the save answer does not resolve names).',
  })
  item_count_unit_name?: string | null;
  @ApiPropertyOptional({
    type: Boolean,
    description:
      'Composite get only (item master review 11-20 Q2): true once any unit row of the item, ' +
      'live or removed, is on a document line or a stock row. Information for the card\'s confirm: ' +
      'since 2026-11-21 the base row\'s unit may be re-picked either way (iuc_id kept), and every ' +
      'document and stock row then reads the new unit.',
  })
  item_units_in_use?: boolean;
}
export class ItemDeleteResultDto {
  @ApiProperty({ format: 'uuid' })
  item_id!: string;
  @ApiProperty({
    example: true,
    description: 'true when the item was soft deleted, false when it was restored',
  })
  deleted!: boolean;
}
export class ItemSuccessSingleDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Item fetched successfully' })
  message!: string;
  @ApiProperty({ type: ItemPayloadDto })
  data!: ItemPayloadDto;
}
export class ItemSuccessDeleteDto {
  @ApiProperty({ example: true })
  success!: true;
  @ApiProperty({ example: 'Item deleted successfully' })
  message!: string;
  @ApiProperty({ type: ItemDeleteResultDto })
  data!: ItemDeleteResultDto;
}
