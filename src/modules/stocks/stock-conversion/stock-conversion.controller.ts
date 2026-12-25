import { Body, Controller, Get, HttpCode, Post, Query, UseFilters, Version } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { API_VERSION } from 'src/common/constants/api-version';
import { wordingFor } from 'src/common/error-wording/error-wording';
import { HttpErrorResponseDto } from 'src/common/dto/http-error-response.dto';
import { assertMenuRight, type MenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { StockVoucherExceptionFilter } from '../stock-voucher/stock-voucher-exception.filter';
import {
  CancelStockConversionDto,
  GetStockConversionQueryDto,
  PostStockConversionDto,
  SaveStockConversionDto,
} from './dto/save-stock-conversion.dto';
import { StockConversionDocumentResponseDto } from './dto/stock-conversion-response.dto';
import { SCV_RIGHT_PREFIX, STOCK_CONVERSION_MENU_ID } from './stock-conversion.constants';
import type { ScvDocument } from './stock-conversion.present';
import type { ScvPriceNote } from './stock-conversion.prices';
import { StockConversionService } from './stock-conversion.service';

interface ScvSuccess<T> {
  success: true;
  message: string;
  data: T;
}

/** The document with its Q4 notes (/post, /save with post, /cancel), each note with its words. */
type ScvWithNotes = ScvDocument & { notes: Array<ScvPriceNote & { user: ReturnType<typeof wordingFor> }> };

/** The Q4 notes carry their words (the catalogue's PUR_PRICE_RESTORED / _KEPT_ON_CANCEL / _KEPT_NEWER rows). */
function withNotes(document: ScvDocument, notes: readonly ScvPriceNote[]): ScvWithNotes {
  return { ...document, notes: notes.map((n) => ({ ...n, user: wordingFor(n as unknown as Record<string, unknown>) })) };
}

/**
 * Kit phase 1 B1 — Stock Conversion, menu 43 (plan §10, §15): own URLs, no `/list` (grid 225 is
 * the list; Prev / Next is /txn/adjacent docType STOCK_CONVERSION).
 *
 * RIGHTS: every route on the caller's user_menus row for menu 43, one right per route, no implied
 * right (user rule 11-20): /validate and /get need View, a new entry Create, a draft's save Edit,
 * /post and a save with post:true Post, /cancel Cancel. 403 SCV_RIGHT_<RIGHT>. The company and
 * branch on a request are not compared with the token's (memory: token scope).
 */
@ApiTags('Stock Conversion')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'SCV_RIGHT_<RIGHT>: the right is not ticked on menu 43.' })
@Controller('stock/conversion')
@UseFilters(StockVoucherExceptionFilter)
export class StockConversionController {
  constructor(
    private readonly service: StockConversionService,
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
  ) {}

  @Post('save')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Create or update a DRAFT Make / Break; with header.post = true save and post in one call',
    description:
      'Numbered at the first save per device (SCV/2026-2027/D14/00012). Lines with Qty 0 are dropped; the recipes are frozen into the entry; What goes in is rebuilt (one row per input, its From godown as sent or by Q15 / Q18); a blank batch on a made line is the entry\'s number (D14-00012); the empty-bag scrap line is suggested (inventory.empty_bag_item, N4). The kept lines are stored 1..n (a Qty-0 line leaves no gap; a refused /save names the positions as sent). The answer is the document (as /get); with post: true it also carries data.notes as /post does.',
  })
  @ApiCreatedResponse({ type: StockConversionDocumentResponseDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto, description: 'SCV_NOT_DRAFT, SCV_NUMBER_TAKEN; with post: the confirmable SCV_LOSS_ABOVE_ALLOWED / SCV_PRICE_BELOW_COST (warning), SCV / STOCK_GODOWN_FROZEN.' })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async save(@Body() dto: SaveStockConversionDto): Promise<ScvSuccess<ScvDocument | ScvWithNotes>> {
    const { scvId, newScvId, accYear } = dto.header;
    const edit = !!scvId || (!!newScvId && (await this.service.changesDraft(newScvId, accYear)));
    await this.requireRight(edit ? 'edit' : 'create', edit ? 'edit a stock conversion' : 'create a stock conversion');
    if (dto.header.post === true) {
      await this.requireRight('post', 'post a stock conversion');
    }
    const result = await this.service.save(dto);
    const posted = dto.header.post === true;
    return {
      success: true,
      message: posted ? `${result.document.header.refno} posted` : `${result.document.header.refno} saved`,
      // V4 c: a save that posts answers the post's Q4 notes too (as /post)
      data: posted ? withNotes(result.document, result.notes) : result.document,
    };
  }

  @Post('validate')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'The worked document for the same body as /save, with every refusal the post would give — writes nothing',
    description:
      'problems[]: { code, field, line, message, params, rule?, status, stage SAVE | POST, confirmable, user }. The costs are a preview: the post works them from the lots it actually takes.',
  })
  @ApiOkResponse({ type: StockConversionDocumentResponseDto })
  async validate(@Body() dto: SaveStockConversionDto): Promise<ScvSuccess<ScvDocument>> {
    await this.requireRight('view', 'open a stock conversion');
    const data = await this.service.validate(dto);
    const n = data.problems?.length ?? 0;
    return { success: true, message: n ? `${n} problem${n === 1 ? '' : 's'}` : 'No problems', data };
  }

  @Post('post')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Post a DRAFT: REPACK_OUT then REPACK_IN through the stock engine, Q4 prices, the SCV accounts voucher (PERPETUAL), in one transaction',
    description:
      'data.notes [ { code, field, lineNo, message, params, rule?, user } ] (the /cancel shape): PUR_PRICE_KEPT_NEWER (rule MAKE, field items.N, params n, item, unit, when, who, source) when a typed MRP / RET lost its new price line to another writer at the same moment; usually empty.',
  })
  @ApiOkResponse({ type: StockConversionDocumentResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  async post(@Body() dto: PostStockConversionDto): Promise<ScvSuccess<ScvWithNotes>> {
    await this.requireRight('post', 'post a stock conversion');
    const result = await this.service.post(dto);
    return { success: true, message: `${result.document.header.refno} posted`, data: withNotes(result.document, result.notes) };
  }

  @Get('get')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'One entry: a draft re-worked as /validate does (no problems), a posted / cancelled one as it posted' })
  @ApiOkResponse({ type: StockConversionDocumentResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  async get(@Query() query: GetStockConversionQueryDto): Promise<ScvSuccess<ScvDocument>> {
    await this.requireRight('view', 'open a stock conversion');
    const data = await this.service.get(query);
    return { success: true, message: 'Stock conversion fetched', data };
  }

  @Post('cancel')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Cancel: a DRAFT → CANCELLED; a POSTED entry reversed (IN, then OUT; accounts; Q4 prices put back when untouched)',
    description: 'data.notes (PUR_PRICE_RESTORED / PUR_PRICE_KEPT_ON_CANCEL, worded) say what happened to the Q4 prices.',
  })
  @ApiOkResponse({ type: StockConversionDocumentResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto, description: 'SCV_CANCEL_OUTPUT_USED, SCV_NOT_DRAFT (already cancelled).' })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: 'SCV_CANCEL_REASON_REQUIRED.' })
  async cancel(@Body() dto: CancelStockConversionDto): Promise<ScvSuccess<ScvWithNotes>> {
    await this.requireRight('cancel', 'cancel a stock conversion');
    const result = await this.service.cancel(dto);
    return { success: true, message: `${result.document.header.refno} cancelled`, data: withNotes(result.document, result.notes) };
  }

  /** The caller's user_menus row for menu 43, one right per route. 403 SCV_RIGHT_<RIGHT>. */
  private async requireRight(right: MenuRight, action: string): Promise<void> {
    await assertMenuRight(this.prisma, {
      userId: this.requestContext.getUserId(),
      menuId: STOCK_CONVERSION_MENU_ID,
      right,
      codePrefix: SCV_RIGHT_PREFIX,
      action,
    });
  }
}
