import { Type } from 'class-transformer';
import { IsArray, IsOptional, IsUUID, ValidateNested } from 'class-validator';
import { ApiPropertyOptional, OmitType } from '@nestjs/swagger';
import { SaveItemDto } from './save-item.dto';
import { SaveItemUnitConversionDto } from '../../item-unit-conversion/dto/save-item-unit-conversion.dto';
import { SaveItemPriceDto } from '../../items-price-master/dto/save-item-price.dto';
import { SaveItemEanCodeDto } from '../../items-ean-code-master/dto/save-item-ean-code.dto';
import { SaveItemReorderDto } from '../../items-reorder-master/dto/save-item-reorder.dto';
import { OptionalNotNullBoolean, OptionalUuid } from 'src/common/dto/dtoDecorators';
import {
  CompositeItemBulkGodownDto,
  CompositeItemRecipeInputDto,
} from '../../item-recipe/dto/save-item-recipe.dto';

export class CompositeItemUnitConversionDto extends OmitType(SaveItemUnitConversionDto, [
  'iuc_item_id',
] as const) {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Ignored when provided; server injects the parent item_id',
  })
  @OptionalUuid()
  iuc_item_id?: string;
}

export class CompositeItemPriceDto extends OmitType(SaveItemPriceDto, ['ipm_item_id'] as const) {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Ignored when provided; server injects the parent item_id',
  })
  @OptionalUuid()
  ipm_item_id?: string;
}

export class CompositeItemEanCodeDto extends OmitType(SaveItemEanCodeDto, [
  'ean_item_id',
] as const) {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Ignored when provided; server injects the parent item_id',
  })
  @OptionalUuid()
  ean_item_id?: string;
}

export class CompositeItemReorderDto extends OmitType(SaveItemReorderDto, ['ir_item_id'] as const) {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Ignored when provided; server injects the parent item_id',
  })
  @OptionalUuid()
  ir_item_id?: string;
}

/**
 * Payload for POST /items/create. Extends the plain item payload with optional
 * child collections so a single call can save the item plus its unit
 * conversions, prices, EAN codes and reorders. Omitting the child arrays makes
 * the request behave exactly like a plain item create/update.
 */
export class SaveItemCompositeDto extends SaveItemDto {
  @ApiPropertyOptional({
    description:
      'The operator saw the HSN warning (ITEM_HSN_NOT_IN_LIST / ITEM_HSN_TOO_SHORT with confirmable: true, ' +
      'inventory.hsn_check = WARN) and chose to save anyway. Ignored under BLOCK. Never stored.',
    example: true,
  })
  // The house yes/no decorator (fix batch 11-28): a plain @IsBoolean() under implicit
  // conversion read any string, even "false", as true.
  @OptionalNotNullBoolean()
  item_hsn_confirmed?: boolean;

  @ApiPropertyOptional({
    description:
      'Kit phase 1 (Q24): the operator saw ITEM_RECIPE_GST_BELOW_INPUT (409, confirmable: true — the ' +
      "item's GST below the highest first-choice input's) and chose to save anyway. Never stored.",
    example: true,
  })
  // The house yes/no decorator: under implicit conversion a plain @IsBoolean() reads any string
  // (even "false") as true, which would confirm Q24 unasked.
  @OptionalNotNullBoolean()
  item_recipe_gst_confirmed?: boolean;

  @ApiPropertyOptional({
    type: [CompositeItemRecipeInputDto],
    description:
      'Kit phase 1 A — the Made from tab (Ctrl+5): what goes into 1 base unit of this item. DIFF-SYNCED: ' +
      'matched by iri_id, else by line + choice; omitted = untouched, [] = all removed. Refusals: ' +
      'ITEM_RECIPE_* (plan §6.3), all 422 but ITEM_RECIPE_GST_BELOW_INPUT (409, confirmable).',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CompositeItemRecipeInputDto)
  recipe_inputs?: CompositeItemRecipeInputDto[];

  @ApiPropertyOptional({
    type: [CompositeItemBulkGodownDto],
    description:
      "Kit phase 1 A — this item's own bulk godown per branch (only the exceptions; no row = the " +
      "branch's inventory.bulk_godown). Matched by branch; omitted = untouched, [] = all removed. " +
      'ITEM_BULK_GODOWN_NOT_IN_BRANCH / ITEM_BULK_GODOWN_TWICE (422).',
  })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CompositeItemBulkGodownDto)
  bulk_godowns?: CompositeItemBulkGodownDto[];

  @ApiPropertyOptional({ type: [CompositeItemUnitConversionDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CompositeItemUnitConversionDto)
  unit_conversions?: CompositeItemUnitConversionDto[];

  @ApiPropertyOptional({ type: [CompositeItemPriceDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CompositeItemPriceDto)
  prices?: CompositeItemPriceDto[];

  @ApiPropertyOptional({ type: [CompositeItemEanCodeDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CompositeItemEanCodeDto)
  ean_codes?: CompositeItemEanCodeDto[];

  @ApiPropertyOptional({
    type: [String],
    format: 'uuid',
    description:
      'Barcode at print: every ean_id the card was opened with. Then a barcode made since (a sticker was printed ' +
      'meanwhile) is kept: only a row that is in this list and not in ean_codes is removed, and an empty ' +
      'item_default_barcode, or a barcode the card already showed marked default, does not replace a default made since. ' +
      'Omitted = every row not in ean_codes is removed.',
  })
  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  ean_ids_loaded?: string[];

  @ApiPropertyOptional({ type: [CompositeItemReorderDto] })
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CompositeItemReorderDto)
  reorders?: CompositeItemReorderDto[];
}
