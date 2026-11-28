import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  OptionalInteger,
  OptionalNumber,
  OptionalUuid,
  RequiredInteger,
  RequiredNumber,
  RequiredUuid,
} from 'src/common/dto/dtoDecorators';

/**
 * Kit phase 1 A (plan §6.1) — one row of the item card's Made from grid, as POST /items/create
 * takes it in `recipe_inputs[]`. Matched to the item's stored rows by `iri_id`, else by line +
 * choice. Qty and loss are checked by the service (ITEM_RECIPE_QTY_INVALID / _LOSS_INVALID),
 * not here, so the refusal carries the tab's own code and words.
 */
export class CompositeItemRecipeInputDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: "The stored row to change (one of THIS item's live rows); omit to add a row.",
  })
  @OptionalUuid()
  iri_id?: string;

  @ApiProperty({ minimum: 1, maximum: 32767, example: 1, description: 'The input line, 1..n.' })
  @RequiredInteger(1, 32767)
  iri_line_no!: number;

  @ApiPropertyOptional({
    minimum: 1,
    default: 1,
    description: '1 = the first choice; 2, 3 .. = the "or" rows of the line, in priority order.',
  })
  @OptionalInteger(1, 32767)
  iri_choice_no?: number;

  @ApiProperty({ format: 'uuid', description: 'The input item (dropdown 84).' })
  @RequiredUuid()
  iri_input_item_id!: string;

  @ApiProperty({
    example: 0.5,
    description: "Qty per 1: in the input's base unit, per 1 base unit of this item. Above 0.",
  })
  @RequiredNumber()
  iri_qty!: number;

  @ApiPropertyOptional({
    default: 0,
    example: 1,
    description: 'Allowed loss %, from 0 to below 100.',
  })
  @OptionalNumber()
  iri_loss_pct?: number;
}

/**
 * Kit phase 1 A (plan §6.1) — one row of the Bulk godown grid (an item's own bulk godown at a
 * branch), as POST /items/create takes it in `bulk_godowns[]`. Matched by branch; the row id is
 * derived (uuid v5 of item + branch), so two offline saves of one item and branch are one row.
 */
export class CompositeItemBulkGodownDto {
  @ApiPropertyOptional({
    format: 'uuid',
    description: 'Ignored when sent: the server derives the id (uuid v5 of item id + branch id).',
  })
  @OptionalUuid()
  ibg_id?: string;

  @ApiProperty({ format: 'uuid' })
  @RequiredUuid()
  ibg_branch_id!: string;

  @ApiProperty({ format: 'uuid', description: 'A live godown of that branch.' })
  @RequiredUuid()
  ibg_godown_id!: string;
}
