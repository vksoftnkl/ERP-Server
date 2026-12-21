import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseFilters,
  Version,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { API_VERSION } from 'src/common/constants/api-version';
import { HttpErrorResponseDto } from 'src/common/dto/http-error-response.dto';
import { GetItemQtyRatesQueryDto } from './dto/get-item-qty-rates-query.dto';
import { QtyRatesSaveSuccessDto, QtyRatesViewSuccessDto } from './dto/item-qty-rates-response.dto';
import { SaveItemQtyRatesDto } from './dto/save-item-qty-rates.dto';
import { ItemQtyRatesExceptionFilter } from './item-qty-rates-exception.filter';
import { ItemQtyRatesService } from './item-qty-rates.service';
import type { QtyRatesSaveResult, QtyRatesView } from './types/item-qty-rates.types';

interface QtyRatesSuccess<TData> {
  success: true;
  message: string;
  data: TData;
}

/**
 * Qty-wise Prices + Cost + Card Rate — one form, one Save (menu 244, plan
 * 2026-11-05 §4.1 / §4.2). The route family D1 names, beside the slab master's
 * own create / get / delete / restore (a different controller and module).
 *
 * NOT cached: live prices and slabs, judged per user's rights and per company
 * (the HTTP cache key ignores both).
 */
@ApiTags('Item Qty Prices')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: HttpErrorResponseDto })
@Controller('item-qty-prices')
@UseFilters(ItemQtyRatesExceptionFilter)
export class ItemQtyRatesController {
  constructor(private readonly service: ItemQtyRatesService) {}

  @Get('get-with-rates')
  @Version(API_VERSION)
  @ApiOperation({
    summary: "One item's cost + card rate (this branch, today) and its qty slabs, for menu 244",
    description:
      "item: Cost Price – Bulk Change's labels (plainStock, trackedAs, leftOutReason — labels only " +
      'since 2026-12-21), trackMrp (stock kept per MRP here: no MRP typed on any row), ' +
      'groupName / brandName (null when none). ' +
      'rights: menu 244 view / createSlab / editSlab / deleteSlab, menu 30 editCard, allBranchSlab ' +
      '(HQ user type). levels: the ACTIVE price levels 1–4 (fixed.price_levels). units: the ' +
      '/stock/price-bulk grid rows of the item (one per active unit × live bucket, the headline ' +
      'when the item tracks none) plus the unit chain (parentUomId, unitsPerParent, factorsAgree), ' +
      "the row's own cost (rowCost / rowCostWot; null with no row of its own) beside the stock " +
      "average (stockAvg), rule A3's stock cost (stockCost, WITH GST), cardCost (the item card's " +
      "cost: rowCost on any item and row; with no row of its own — a stock MRP the main row " +
      "answers for — its stockCost, else 0, never the main row's cost (S8): what the Cost column " +
      'shows and the markups use), profitType, costEditable (menu 30 EDIT, every row) / mrpEditable ' +
      '(menu 30 EDIT and item.trackMrp false) and scheduledFrom. slabs: every ' +
      'live slab of the item, all scopes and companies, as /item-qty-prices/get answers them, ' +
      'plus iqp_other_company (true: the slab belongs to another company than companyId — its ' +
      "company, else its branch's company; show it read-only; test fixes S3 / review R1). units[] " +
      'carries unitDecimals (item_unit_master.unit_decimal_count, review R6). 403 ' +
      'ITEM_QTY_PRICE_RIGHT_VIEW without menu 244 VIEW; 404 LOOKUP_ITEM_NOT_FOUND for an item not ' +
      'there at this company and branch.',
  })
  @ApiOkResponse({ type: QtyRatesViewSuccessDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  async getWithRates(
    @Query() query: GetItemQtyRatesQueryDto,
  ): Promise<QtyRatesSuccess<QtyRatesView>> {
    const data = await this.service.getWithRates(query);
    return {
      success: true,
      message: `${data.units.length} card row${data.units.length === 1 ? '' : 's'}, ${data.slabs.length} slab${data.slabs.length === 1 ? '' : 's'}`,
      data,
    };
  }

  @Post('save-with-rates')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Save the card rows, the slabs and the slab deletes in ONE transaction',
    description:
      'Rights first (403): menu 244 VIEW; CREATE for a slab without iqp_id, EDIT with one, DELETE ' +
      'for deleteSlabIds; menu 30 EDIT for any rates.rows (STOCK_PRICE_RIGHT_EDIT). Shape: nothing ' +
      'to save 400 ITEM_QTY_PRICE_NOTHING_TO_SAVE; a slab of another item 400 _ITEM_MISMATCH; an id ' +
      'twice 400 VALIDATION_ARRAY_UNIQUE; a level not blank / active 1–4 422 _LEVEL_NOT_SELLING; a ' +
      'slab for all branches from a non-HQ user type 403 _CHAIN_HQ_ONLY; a non-HQ user type ' +
      'saving or deleting a slab of another branch than the one it logged in at 403 ' +
      '_OTHER_BRANCH. Every slab refusal is filed under slabs.<i>.<field>. A card row judges ' +
      'only its active levels priced above 0; a costPrice equal to the stored cost at 2 decimals ' +
      'is unchanged (the stored cost and w/o tax are kept), and so is a row that sends no ' +
      "costPrice (the row's own stored cost is kept — a cost changes only when typed; a key with " +
      "no row of its own starts from its stock cost, else 0 — S8; 2026-12-21). " +
      'Then, nothing written: a cost is typed on any row; a maxPrice other than the loaded one on ' +
      'an item kept by MRP (a bucket row, or its main row) 422 _MRP_NOT_PLAIN_STOCK (field ' +
      "rates.rows.<i>.maxPrice); Change Selling Price's checks (422 STOCK_PRICE_*); a headline's (or " +
      "sale-price bucket row's) prices " +
      'above its MRP after the save 422 ITEM_QTY_PRICE_ABOVE_MRP (not under inventory.skip_mrp, ' +
      'as the item card); the live slabs in force today or ' +
      'later at this company / branch judged against the card after the save — test fixes S1 ' +
      '(2026-12-03): a slab this save adds or changes, and an untouched saved slab only when its ' +
      "unit's card moves under it (the price it works on, the cost, the Min, the MRP) — zero or " +
      "less, above MRP (a row's own MRP not under skip_mrp), below Min refuse (422), below cost — " +
      "the higher of the row's cost and its stock cost (rule A3, as the card rows) — by " +
      'inventory.below_cost_price (restrict ' +
      '422, warning asks, allow reports); a By User unit whose cost changed and prices did not ' +
      'asks. A slab % off below 0, or 100 and above, is 422 ITEM_QTY_PRICE_PCT_RANGE, a ₹ off / fixed ' +
      'price below 0 422 _VALUE_NEGATIVE (field slabs.<i>.<figure>), before anything is read. A ' +
      'slab or delete of another company than companyId (stored, or after the save) is 403 ' +
      'AUTH_COMPANY_NOT_ALLOWED (rule OTHER_COMPANY_SLAB, field slabs.<i>.iqp_company_id / ' +
      "deleteSlabIds.<i>); a company-blank slab is its branch's company's, and only a company-blank, " +
      'branch-blank slab is for every company. An item this company / branch cannot see is 404 ' +
      'LOOKUP_ITEM_NOT_FOUND before any slab check. A slab added or changed ' +
      "with a branch must name a branch of its company (company blank: of companyId), else 403 " +
      'AUTH_BRANCH_NOT_ALLOWED (rule SLAB_BRANCH_OF_COMPANY, field slabs.<i>.iqp_branch_id). A refusal ' +
      'answers 422 with errors[] and problems[]; an ask answers 200 needsConfirm with problems[] ' +
      '(re-post with confirmed: true). Then deletes, the card (this branch, from today, logged ' +
      'CHANGE_SELLING_PRICE "via Qty-wise Prices (menu 244)"), the slabs; a slab overlap (409 ' +
      'ITEM_QTY_PRICE_OVERLAP) rolls everything back.',
  })
  @ApiOkResponse({ type: QtyRatesSaveSuccessDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async saveWithRates(
    @Body() dto: SaveItemQtyRatesDto,
  ): Promise<QtyRatesSuccess<QtyRatesSaveResult>> {
    const data = await this.service.saveWithRates(dto);
    return { success: true, message: this.service.buildSaveMessage(data), data };
  }
}
