import { Controller, Get, Query, UseFilters, Version } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { API_VERSION } from 'src/common/constants/api-version';
import { HttpErrorResponseDto } from 'src/common/dto/http-error-response.dto';
import { ItemExceptionFilter } from '../items-master/item-exception.filter';
import { ItemErrorResponseDto } from '../items-master/dto/item-response.dto';
import { RecipeFactsQueryDto } from './dto/recipe-facts-query.dto';
import { RecipeFactsSuccessDto } from './dto/recipe-facts-response.dto';
import { ItemRecipeService } from './item-recipe.service';
import type { RecipeFacts } from './types/item-recipe.types';

/**
 * Kit phase 1 A (plan §6.2) — the item card's Made from tab reads its live facts here. Own URL,
 * read-only, never cached (it reads rights, stock and line costs).
 */
@ApiTags('Items')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@Controller('items/recipe')
@UseFilters(ItemExceptionFilter)
export class ItemRecipeController {
  constructor(private readonly itemRecipeService: ItemRecipeService) {}

  @Get('facts')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      "Made from tab (menu 29, Ctrl+5): the inputs' line costs, stock, Taken from, Used in and family",
    description:
      'Kit phase 1 A (plan 2026-11-27 §6.2). Needs View on menu 29 (403 ITEM_RECIPE_RIGHT_VIEW). ' +
      'inputs[] = the item\'s saved recipe inputs (all lines, "or" rows too) plus inputIds (typed, not ' +
      "saved): GST %, line cost w/o GST per 1 of the input's base unit (lineCostSource LINE = its " +
      'base-unit price line in force at the branch — the newest MRP line of an MRP item, the ' +
      "branch's own before the All branches one; RECIPE = a pack's own recipe cost; NONE), " +
      "Taken from (OWN_ROW = the input's Bulk godown row for the branch; BULK_GODOWN = the " +
      "branch's inventory.bulk_godown when the input is a bulk; SHOP = the branch's default " +
      'godown) and SALEABLE stock there (base unit). usedIn[] = items made from itemId, with this ' +
      "branch's Reorder min / max of their base unit at the shop godown and their stock there. " +
      'family = a bulk and its packs ("A pack of its input", first choice) at the branch: itemId\'s ' +
      "own when it is such a bulk, else its first input's when itemId is a pack or that input is a " +
      'bulk; null otherwise. bulkGodown / branches[] = the setting and the shop per branch. All ' +
      'costs are WITHOUT GST; the card makes the with-GST figure as stockCostWithGst does.',
  })
  @ApiOkResponse({ type: RecipeFactsSuccessDto })
  @ApiBadRequestResponse({ type: ItemErrorResponseDto })
  @ApiForbiddenResponse({ type: ItemErrorResponseDto, description: 'ITEM_RECIPE_RIGHT_VIEW' })
  async facts(
    @Query() query: RecipeFactsQueryDto,
  ): Promise<{ success: true; message: string; data: RecipeFacts }> {
    const data = await this.itemRecipeService.facts(query);
    return {
      success: true,
      message: `${data.inputs.length} input${data.inputs.length === 1 ? '' : 's'}, used in ${data.usedIn.length}`,
      data,
    };
  }
}
