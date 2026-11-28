import { ApiProperty } from '@nestjs/swagger';

/** Kit phase 1 A — Swagger shapes of GET /items/recipe/facts and the card's new rows. */

export class ItemRecipeInputPayloadDto {
  @ApiProperty({ format: 'uuid' }) iri_id!: string;
  @ApiProperty() iri_line_no!: number;
  @ApiProperty({ description: '1 = first choice; 2.. = "or" rows.' }) iri_choice_no!: number;
  @ApiProperty({ format: 'uuid' }) iri_input_item_id!: string;
  @ApiProperty({ description: "In the input's base unit, per 1 base unit of the item." })
  iri_qty!: number;
  @ApiProperty() iri_loss_pct!: number;
  @ApiProperty() input_item_name!: string;
  @ApiProperty({ nullable: true, type: String }) input_base_unit_name!: string | null;
}

export class ItemBulkGodownPayloadDto {
  @ApiProperty({ format: 'uuid', description: 'uuid v5 of item id + branch id.' }) ibg_id!: string;
  @ApiProperty({ format: 'uuid' }) ibg_branch_id!: string;
  @ApiProperty({ format: 'uuid' }) ibg_godown_id!: string;
  @ApiProperty({ nullable: true, type: String }) branch_name!: string | null;
  @ApiProperty({ nullable: true, type: String }) godown_name!: string | null;
}

export class RecipeFactInputDto {
  @ApiProperty({ format: 'uuid' }) itemId!: string;
  @ApiProperty() itemName!: string;
  @ApiProperty({ nullable: true, type: String }) baseUnitId!: string | null;
  @ApiProperty({ nullable: true, type: String }) baseUnitName!: string | null;
  @ApiProperty({ nullable: true, type: String, description: 'KGS, LTR, NOS …' }) baseUnitUqc!:
    | string
    | null;
  @ApiProperty() taxPerc!: number;
  @ApiProperty({ nullable: true, type: Number, description: 'w/o GST per 1 of its base unit' })
  lineCostWot!: number | null;
  @ApiProperty({ enum: ['LINE', 'RECIPE', 'NONE'] }) lineCostSource!: string;
  @ApiProperty({
    type: 'object',
    additionalProperties: { type: 'number', nullable: true },
    example: { ALL: 10, '019c8ea7-b0f5-72d5-96a5-1abfc80cc8ab': 12 },
    description:
      "S2: lineCostWot at each scope of the query's `scopes` (ALL / lower-case branch id), as RP7 " +
      'reads it for a price line of that scope; null = no line cost there; {} without scopes.',
  })
  lineCostWotByScope!: Record<string, number | null>;
  @ApiProperty() hasRecipe!: boolean;
  @ApiProperty() isPackOfInput!: boolean;
  @ApiProperty() recipeLineCount!: number;
  @ApiProperty({ enum: ['NORMAL', 'MAKE_WHEN_SHORT', 'NO_STOCK'] }) stockPolicy!: string;
  @ApiProperty() isBulk!: boolean;
  @ApiProperty() isActive!: boolean;
  @ApiProperty() isService!: boolean;
  @ApiProperty({ nullable: true, type: String }) takenFromGodownId!: string | null;
  @ApiProperty({ nullable: true, type: String }) takenFromGodownName!: string | null;
  @ApiProperty({ enum: ['OWN_ROW', 'BULK_GODOWN', 'SHOP'] }) takenFromRule!: string;
  @ApiProperty({ description: 'SALEABLE on hand at the Taken from godown, base unit' })
  stockQty!: number;
}

export class RecipeFactUsedInDto {
  @ApiProperty({ format: 'uuid' }) itemId!: string;
  @ApiProperty() itemName!: string;
  @ApiProperty({ nullable: true, type: String }) baseUnitName!: string | null;
  @ApiProperty() qtyPer1!: number;
  @ApiProperty() lineNo!: number;
  @ApiProperty() choiceNo!: number;
  @ApiProperty() isPackOfInput!: boolean;
  @ApiProperty() stockPolicy!: string;
  @ApiProperty({ nullable: true, type: Number }) shelfMin!: number | null;
  @ApiProperty({ nullable: true, type: Number }) fillUpTo!: number | null;
  @ApiProperty() onShelf!: number;
}

export class RecipeFactFamilyPartDto {
  @ApiProperty({ format: 'uuid' }) itemId!: string;
  @ApiProperty() itemName!: string;
  @ApiProperty() qty!: number;
  @ApiProperty({ nullable: true, type: String }) unitName!: string | null;
  @ApiProperty() qtyPer1!: number;
  @ApiProperty() inBase!: number;
}

export class RecipeFactFamilyDto {
  @ApiProperty({ format: 'uuid' }) inputItemId!: string;
  @ApiProperty() inputName!: string;
  @ApiProperty({ nullable: true, type: String }) baseUnitName!: string | null;
  @ApiProperty() looseQty!: number;
  @ApiProperty({ type: [RecipeFactFamilyPartDto] }) parts!: RecipeFactFamilyPartDto[];
  @ApiProperty() total!: number;
}

export class RecipeFactBulkGodownDto {
  @ApiProperty({ nullable: true, type: String }) settingGodownId!: string | null;
  @ApiProperty({ nullable: true, type: String }) settingGodownName!: string | null;
  @ApiProperty({ nullable: true, type: String }) branchDefaultGodownId!: string | null;
  @ApiProperty({ nullable: true, type: String }) branchDefaultGodownName!: string | null;
}

export class RecipeFactBranchDto {
  @ApiProperty({ format: 'uuid' }) branchId!: string;
  @ApiProperty() branchName!: string;
  @ApiProperty({ nullable: true, type: String }) settingGodownId!: string | null;
  @ApiProperty({ nullable: true, type: String }) settingGodownName!: string | null;
  @ApiProperty({ nullable: true, type: String }) defaultGodownId!: string | null;
  @ApiProperty({ nullable: true, type: String }) defaultGodownName!: string | null;
}

export class RecipeFactsDto {
  @ApiProperty({ type: [RecipeFactInputDto] }) inputs!: RecipeFactInputDto[];
  @ApiProperty({ type: [RecipeFactUsedInDto] }) usedIn!: RecipeFactUsedInDto[];
  @ApiProperty({ type: RecipeFactFamilyDto, nullable: true }) family!: RecipeFactFamilyDto | null;
  @ApiProperty({ type: RecipeFactBulkGodownDto }) bulkGodown!: RecipeFactBulkGodownDto;
  @ApiProperty({ type: [RecipeFactBranchDto] }) branches!: RecipeFactBranchDto[];
}

export class RecipeFactsSuccessDto {
  @ApiProperty({ example: true }) success!: true;
  @ApiProperty() message!: string;
  @ApiProperty({ type: RecipeFactsDto }) data!: RecipeFactsDto;
}
