import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Query,
  Res,
  UseFilters,
  Version,
} from '@nestjs/common';
import { CacheTTL } from '@nestjs/cache-manager';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiExtraModels,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
  getSchemaPath,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { API_VERSION } from '../../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../../common/dto/http-error-response.dto';
import type { LabelRenderOutcome } from '../../settings/print-render/print-render.service';
import {
  WARNING_TEXTS_HEADER,
  warningTextsHeader,
} from '../../settings/print-render/print-warning-header';
import {
  StickerBarcodeStateQueryDto,
  StickerBarcodesMakeDto,
  StickerDocStateQueryDto,
  StickerFromDocQueryDto,
  StickerFromItemsQueryDto,
  StickerJobGetQueryDto,
  StickerJobStatusDto,
  StickerLotsQueryDto,
  StickerPreviewDto,
  StickerPrintDto,
  StickerReprintDto,
  StickerResendDto,
  StickerResolveDto,
  StickerTestPrintDto,
} from './dto/sticker-request.dto';
import {
  StickerBarcodeStateDto,
  StickerBarcodesMadeDto,
  StickerDocStateDataDto,
  StickerFromDocDataDto,
  StickerFromItemsDataDto,
  StickerJobGetDataDto,
  StickerJobInspectDto,
  StickerJobStatusDataDto,
  StickerLotsDataDto,
  StickerResolveDataDto,
} from './dto/sticker-response.dto';
import { StickerBarcodesService } from './sticker-barcodes.service';
import {
  StickerDocSourceService,
  StickerDocStateAnswer,
  StickerFromDocAnswer,
} from './sticker-doc-source.service';
import { StickerExceptionFilter } from './sticker-exception.filter';
import { StickerJobsService, StickerPdfAnswer } from './sticker-jobs.service';
import { StickerLinesService } from './sticker-lines.service';
import { StickerJobInspect } from './types/sticker.types';

interface Ok<T> {
  success: true;
  message: string;
  data: T;
}

const ok = (description: string, model: unknown) => ({
  description,
  schema: {
    properties: {
      success: { type: 'boolean', example: true },
      message: { type: 'string' },
      data: { $ref: getSchemaPath(model as never) },
    },
  },
});

const JOB_PDF_NOTE =
  'Answers application/pdf with X-Sticker-Job-Id, X-Sticker-Job-No, X-Sticker-Acc-Year, ' +
  'X-Sticker-Labels, X-Sticker-Pages, X-Print-Warnings (the count) and, when there is a warning, ' +
  'X-Print-Warning-Texts (standard base64 of the UTF-8 JSON array of the warning strings, at most 20); ' +
  'inspect=true answers JSON instead (the job is still made; data.warnings holds the same strings). ' +
  'The job is SENT; the counter reports PRINTED / FAILED through /jobs/status. Kit phase 1 B2: a ' +
  'PACK_LABEL design gets its legal checks (STICKER_PACK_FIELD_MISSING, STICKER_NETQTY_TOO_SMALL) ' +
  'only on /stickers/preview and the designer /print-render/preview, never on a job print, reprint ' +
  'or resend (user 2026-12-09); the other render warnings stay. E09 / E11 (2026-12-16): a barcode too wide ' +
  'for its box at the design’s bar prints narrower, down to 0.25 mm (2 dots at 203 dpi), without a warning; ' +
  'narrower than that it is refused (STICKER_BARCODE_TOO_WIDE), never printed cut.';

/**
 * /stickers — Sticker Printing (menu 32, plan S-P1 §7.2). Own routes, own DTOs.
 *
 * Reads need View on menu 32 (STICKER_RIGHT_VIEW), job writes Print
 * (STICKER_RIGHT_PRINT), Test print Print on Print Assignments 248
 * (PRINT_ASSIGN_RIGHT_PRINT). No route is cached: every answer depends on the
 * caller's rights, counter and the stock a moment ago. The Printed jobs list
 * is grid 223 (/configured-grid-sql/run) — no /list route.
 */
@ApiTags('Sticker Printing')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({
  type: HttpErrorResponseDto,
  description: 'STICKER_RIGHT_VIEW / STICKER_RIGHT_PRINT',
})
@ApiExtraModels(
  StickerFromDocDataDto,
  StickerDocStateDataDto,
  StickerFromItemsDataDto,
  StickerResolveDataDto,
  StickerLotsDataDto,
  StickerJobInspectDto,
  StickerJobStatusDataDto,
  StickerJobGetDataDto,
  StickerBarcodeStateDto,
  StickerBarcodesMadeDto,
)
@Controller('stickers')
@UseFilters(StickerExceptionFilter)
export class StickersController {
  constructor(
    private readonly lines: StickerLinesService,
    private readonly jobs: StickerJobsService,
    private readonly docs: StickerDocSourceService,
    private readonly barcodes: StickerBarcodesService,
  ) {}

  @Get('barcodes/state')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'Barcode at print: is it on here, can this user use it, how many numbers are left',
    description:
      'View on Sticker Printing (32) or on App Settings (246). canMake = false always comes with reasonCode.',
  })
  @ApiOkResponse(ok('state', StickerBarcodeStateDto))
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description: 'STICKER_BRANCH_NOT_IN_COMPANY',
  })
  async barcodeState(@Query() q: StickerBarcodeStateQueryDto): Promise<Ok<StickerBarcodeStateDto>> {
    return { success: true, message: 'Barcode state', data: await this.barcodes.state(q) };
  }

  @Post('barcodes/make')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Barcode at print: give every line without a barcode one, and save it in the item',
    description:
      'Print on Sticker Printing (32) and Edit on Item (29). All lines or none, in one transaction. A line that ' +
      'has a barcode answers it with made: false, so asking again makes nothing.',
  })
  @ApiOkResponse(ok('lines, made, nextNumber, left, lowLeft', StickerBarcodesMadeDto))
  @ApiForbiddenResponse({
    type: HttpErrorResponseDto,
    description: 'STICKER_RIGHT_PRINT, STICKER_ITEM_RIGHT_EDIT',
  })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'STICKER_ITEM_NOT_FOUND' })
  @ApiConflictResponse({
    type: HttpErrorResponseDto,
    description: 'STICKER_BARCODE_DIGITS_CLASH, STICKER_BARCODE_NONE_LEFT, STICKER_BARCODE_TOO_FEW, STICKER_BARCODE_BUSY',
  })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description:
      'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_NOTHING_TO_PRINT, STICKER_TOO_MANY_ITEMS, STICKER_BARCODE_OFF, ' +
      'STICKER_BARCODE_NO_DIGITS, STICKER_BARCODE_OTHER_SERVER, STICKER_BARCODE_WAIT_SYNC, ' +
      'STICKER_BARCODE_UNIT_INVALID',
  })
  async makeBarcodes(@Body() body: StickerBarcodesMakeDto): Promise<Ok<StickerBarcodesMadeDto>> {
    const data = await this.barcodes.make(body);
    return { success: true, message: `${data.made} barcode(s) made`, data };
  }

  @Get('lines/from-items')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'Add items · F3: sticker lines for the items a filter picks',
    description:
      'Items of the company (or shared), live, active, not services; stickerOnly (default true) = ticked ' +
      '"Sticker". labelsMode ONE / TYPED (labelsEach) / STOCK (SALEABLE stock here in the Def unit, rounded ' +
      'down, a decimal unit at least 1; no stock → not added, counted in skipped.noStock). More than 500 items → ' +
      'STICKER_TOO_MANY_ITEMS.',
  })
  @ApiOkResponse(ok('lines, skipped, assignment', StickerFromItemsDataDto))
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description:
      'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_PURPOSE_INVALID, STICKER_LABELS_INVALID (TYPED), STICKER_TOO_MANY_ITEMS',
  })
  async fromItems(@Query() q: StickerFromItemsQueryDto): Promise<Ok<StickerFromItemsDataDto>> {
    const data = await this.jobs.fromItems(q);
    return { success: true, message: `${data.lines.length} line(s)`, data };
  }

  @Get('lines/from-doc')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary:
      'Load from a document · Ctrl+O: the sticker lines of a posted purchase bill / shortage receipt / Make',
    description:
      'S-P2 §7.1. One line per item + lot of the document (two lines of one item + lot merged, srcLineNos), ' +
      'in the item’s Def unit with the row’s lot: needed (received + free, rounded down, min 1; a decimal ' +
      'unit too: 10 kg → 10), printed (this document’s PRINT jobs, not FAILED), carried (a cancelled bill of the same GRN ' +
      'lines), left; labels = left (0 allowed). A bill made from a GRN reads its GRN rows. stickerOnly ' +
      '(default true) = items ticked Sticker; the others are counted in skipped.notTicked. The same counts as ' +
      'grid 224. Kit phase 1 B2: docType STOCK_CONVERSION = a posted Make — its made lines with Stickers > 0 ' +
      'and a lot (needed = the Stickers column, key D:<scvi_id>:<lotId>), in the line’s OWN unit (scvi_uom_id, ' +
      'the base row: one label per pack — not the Def unit), packed on = the Make’s date, use by = the line’s ' +
      'expiry; doc.rule = MAKE. A Make line with Stickers > 0 counts whatever its item’s Sticker tick, ' +
      'stickerOnly too. A Break → STICKER_DOC_TYPE_INVALID rule=BREAK.',
  })
  @ApiOkResponse(ok('doc, lines, skipped, assignment', StickerFromDocDataDto))
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'STICKER_DOC_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description:
      'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_PURPOSE_INVALID, STICKER_DOC_TYPE_INVALID (rule=BREAK), ' +
      'STICKER_DOC_OTHER_BRANCH, STICKER_DOC_NOT_POSTED, STICKER_DOC_NOTHING_TICKED',
  })
  async fromDoc(@Query() q: StickerFromDocQueryDto): Promise<Ok<StickerFromDocAnswer>> {
    const data = await this.docs.fromDoc(q);
    return { success: true, message: `${data.lines.length} line(s) of ${data.doc.refno}`, data };
  }

  @Get('docs/state')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'A document’s sticker state: the pill, the question after Post, the cancel sentence',
    description:
      'S-P2 §7.2. Any status (C14). needed / printed / carried / left over the items ticked Sticker, state ' +
      'NONE | NOT | PART | DONE (as grid 224), the document’s jobs, the cancelled bills it carries from, and ' +
      'afterPost = "Stickers after post" for this counter (purchase.labels_after_post with the session’s ' +
      'device; ASK when unset). Kit phase 1 B2: a Make (STOCK_CONVERSION) answers rule = MAKE (Qt’s ' +
      'STICKER_DOC_ASK / STICKER_DOC_PRINTED variant; the cancel of a Make reads it too) and counts every ' +
      'made line with Stickers > 0, ticked Sticker or not; a Break → STICKER_DOC_TYPE_INVALID rule=BREAK.',
  })
  @ApiOkResponse(ok('the document’s sticker state', StickerDocStateDataDto))
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'STICKER_DOC_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description:
      'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_DOC_TYPE_INVALID (rule=BREAK), STICKER_DOC_OTHER_BRANCH',
  })
  async docState(@Query() q: StickerDocStateQueryDto): Promise<Ok<StickerDocStateAnswer>> {
    const data = await this.docs.state(q);
    return { success: true, message: `${data.refno}: ${data.state}`, data };
  }

  @Post('lines/resolve')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Scan / type, and every re-resolve of the list (purpose or price level changed)',
    description:
      'Each line names code or itemId (+ unitId, lotId, templateId, labels). Same order and keys back. A bad ' +
      'line answers 200 with its problem (STICKER_CODE_NOT_FOUND, STICKER_ITEM_NOT_FOUND, ' +
      'STICKER_UNIT_NOT_OF_ITEM, STICKER_LOT_NOT_OF_ITEM, STICKER_DESIGN_*, STICKER_LABELS_INVALID, ' +
      'STICKER_BARCODE_TOO_LONG, STICKER_BATCH_TOO_LONG).',
  })
  @ApiOkResponse(ok('lines, assignment', StickerResolveDataDto))
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description:
      'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_PURPOSE_INVALID, STICKER_TOO_MANY_ITEMS (> 500 lines)',
  })
  async resolve(@Body() body: StickerResolveDto): Promise<Ok<StickerResolveDataDto>> {
    const data = await this.jobs.resolve(body);
    return { success: true, message: `${data.lines.length} line(s)`, data };
  }

  @Get('lots')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'The lot list of a line: lots with SALEABLE stock here, newest first',
    description: 'onHandQty is in the unit asked for.',
  })
  @ApiOkResponse(ok('lots', StickerLotsDataDto))
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'STICKER_ITEM_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description: 'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_UNIT_NOT_OF_ITEM',
  })
  async lots(@Query() q: StickerLotsQueryDto): Promise<Ok<StickerLotsDataDto>> {
    await this.lines.assertRight('view');
    const lots = await this.lines.lots(q);
    return { success: true, message: `${lots.length} lot(s)`, data: { lots } };
  }

  @Post('preview')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'One label of the selected line (the side pane): a PDF, nothing logged',
    description:
      'The label as a person reads it, alone on its page, through the same label path as the jobs. ' +
      'printerDpi snaps the bars (else the design’s dpi). A PACK_LABEL design adds its legal checks ' +
      '(STICKER_PACK_FIELD_MISSING, STICKER_NETQTY_TOO_SMALL) to X-Print-Warning-Texts here — the ' +
      'jobs do not (kit phase 1 B2, user 2026-12-09).',
  })
  @ApiProduces('application/pdf')
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description: 'STICKER_DESIGN_NOT_FOUND, STICKER_ITEM_NOT_FOUND',
  })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description:
      'STICKER_DESIGN_NOT_PUBLISHED, STICKER_DESIGN_NOT_LABEL, STICKER_UNIT_NOT_OF_ITEM, STICKER_LOT_NOT_OF_ITEM, ' +
      'STICKER_BARCODE_TOO_WIDE (params item, value, design, needed, available, dots)',
  })
  async preview(
    @Body() body: StickerPreviewDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const outcome = await this.jobs.preview(body);
    this.sendPdf(response, outcome, 'sticker-preview');
  }

  @Post('jobs/print')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Print one design group: re-resolve, freeze, number per counter, render',
    description:
      'Order: right → branch → purpose → design (live, published, label sheet, the job’s purpose) → ' +
      'printer → counter → every line re-resolved (item / unit / lot, lot required, barcode when the design ' +
      'prints one, labels 1-9,999) → ≤ 5,000 labels → number + render + job + SENT step in one transaction. ' +
      'S-P2: with `source` (one posted document) every line names its srcLineId, its lot and the item’s Def ' +
      'unit, and inside the transaction, under a lock on the document, the labels per item + lot must be ≤ ' +
      'left; the job keeps the source. Without `source` no line may name a srcLineId. ' +
      JOB_PDF_NOTE,
  })
  @ApiProduces('application/pdf', 'application/json')
  @ApiOkResponse(ok('inspect=true', StickerJobInspectDto))
  @ApiNotFoundResponse({
    type: HttpErrorResponseDto,
    description:
      'STICKER_DESIGN_NOT_FOUND, STICKER_ITEM_NOT_FOUND, STOCK_DEVICE_NOT_FOUND, STOCK_DEVICE_BLOCKED',
  })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description:
      'STICKER_BRANCH_NOT_IN_COMPANY, STICKER_PURPOSE_INVALID, STICKER_NO_DESIGN, STICKER_DESIGN_NOT_PUBLISHED, ' +
      'STICKER_DESIGN_NOT_LABEL (rule=PURPOSE), STICKER_NO_PRINTER, STICKER_NOTHING_TO_PRINT, STICKER_TOO_MANY_ITEMS, ' +
      'STICKER_UNIT_NOT_OF_ITEM, STICKER_LOT_NOT_OF_ITEM, STICKER_LOT_REQUIRED, STICKER_LINE_NO_BARCODE, ' +
      'STICKER_LABELS_INVALID, STICKER_TOO_MANY_LABELS, STICKER_BARCODE_TOO_LONG, STICKER_BATCH_TOO_LONG; ' +
      'S-P2: STICKER_DOC_TYPE_INVALID (rule=BREAK), STICKER_DOC_OTHER_BRANCH, STICKER_DOC_NOT_POSTED, ' +
      'STICKER_DOC_LINE_NOT_ON_DOC (rule=UNIT; a Make: rule=MAKE_UNIT), STICKER_DOC_OVER_LEFT (rule=LEFT; meta itemId, lotId, needed, ' +
      'printed, carried, left). 404 STICKER_DOC_NOT_FOUND. E09 / E11: STICKER_BARCODE_TOO_WIDE (field barcode, line, ' +
      'params item, value, design, needed, available, dots; meta neededMm, availableMm, moduleDots, designDots, dpi, …): ' +
      'a barcode that does not fit its box and the label even at 0.25 mm bars — no job, no number.',
  })
  async print(
    @Body() body: StickerPrintDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Ok<StickerJobInspect> | void> {
    return this.answerJob(
      response,
      await this.jobs.print(body),
      body.inspect === true,
      'Sticker job printed',
    );
  }

  @Post('jobs/status')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'The counter that printed reports PRINTED or FAILED (the one status step)',
    description: 'txn_status_log seq 2 (PRINTED / PRINT_FAILED). printerMessage is kept on FAILED.',
  })
  @ApiOkResponse(ok('jobId, jobNo, status, statusOn', StickerJobStatusDataDto))
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'STICKER_JOB_NOT_FOUND' })
  @ApiConflictResponse({ type: HttpErrorResponseDto, description: 'STICKER_JOB_STATUS_SET' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'STICKER_JOB_OTHER_COUNTER' })
  async status(@Body() body: StickerJobStatusDto): Promise<Ok<StickerJobStatusDataDto>> {
    const data = await this.jobs.status(body);
    return { success: true, message: `Job ${data.jobNo} ${data.status.toLowerCase()}`, data };
  }

  @Post('jobs/reprint')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Reprint lines of a PRINTED job with a reason: a new REPRINT job',
    description:
      'A reprint job’s Reprint opens its original. The new lines copy the original’s frozen figures and ' +
      'design revision and point at the original lines. ' +
      JOB_PDF_NOTE,
  })
  @ApiProduces('application/pdf', 'application/json')
  @ApiOkResponse(ok('inspect=true', StickerJobInspectDto))
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'STICKER_JOB_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description:
      'STICKER_REASON_REQUIRED, STICKER_REASON_INVALID, STICKER_NOTE_REQUIRED, STICKER_REPRINT_NOT_PRINTED, ' +
      'STICKER_LINE_NOT_ON_JOB, STICKER_LABELS_INVALID, STICKER_NOTHING_TO_PRINT, STICKER_TOO_MANY_LABELS, ' +
      'STICKER_NO_PRINTER, STICKER_BARCODE_TOO_WIDE (line, params as /jobs/print)',
  })
  async reprint(
    @Body() body: StickerReprintDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Ok<StickerJobInspect> | void> {
    return this.answerJob(
      response,
      await this.jobs.reprint(body),
      body.inspect === true,
      'Sticker job reprinted',
    );
  }

  @Post('jobs/resend')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Send a FAILED job again: a new PRINT job, no reason',
    description:
      'Same frozen lines and revision; refused once a resend of it has printed. ' + JOB_PDF_NOTE,
  })
  @ApiProduces('application/pdf', 'application/json')
  @ApiOkResponse(ok('inspect=true', StickerJobInspectDto))
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'STICKER_JOB_NOT_FOUND' })
  @ApiConflictResponse({ type: HttpErrorResponseDto, description: 'STICKER_ALREADY_RESENT' })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description: 'STICKER_RESEND_NOT_FAILED, STICKER_NO_PRINTER, STICKER_BARCODE_TOO_WIDE (line, params as /jobs/print)',
  })
  async resend(
    @Body() body: StickerResendDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<Ok<StickerJobInspect> | void> {
    return this.answerJob(
      response,
      await this.jobs.resend(body),
      body.inspect === true,
      'Sticker job sent again',
    );
  }

  @Get('jobs/get')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'One job: head, frozen lines with Reprinted, and its reprints',
    description:
      'The Printed jobs list itself is grid 223. S-P2: job.srcKind (MANUAL | DOCUMENT), srcDocType, ' +
      'srcDocId, srcAccYear, srcRefno; lines[].srcLineId.',
  })
  @ApiOkResponse(ok('job, lines, reprints', StickerJobGetDataDto))
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'STICKER_JOB_NOT_FOUND' })
  async get(@Query() q: StickerJobGetQueryDto): Promise<Ok<StickerJobGetDataDto>> {
    const data = await this.jobs.get(q);
    return { success: true, message: `Job ${String(data.job.jobNo)}`, data };
  }

  @Post('test-print')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Print Assignments · Test print: ONE test label in cell 1 of the design’s page',
    description:
      'Frame, "TEST · counter · printer", dpi and size, a 1-4 dot bar ladder, Aa 6 / 8 / 10, Tamil, EAN-13 ' +
      '4006381333931. The published revision, else the newest. Not logged. Needs Print on menu 248.',
  })
  @ApiProduces('application/pdf')
  @ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'PRINT_ASSIGN_RIGHT_PRINT' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'STICKER_DESIGN_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description: 'STICKER_DESIGN_NOT_LABEL',
  })
  async testPrint(
    @Body() body: StickerTestPrintDto,
    @Res({ passthrough: true }) response: Response,
  ): Promise<void> {
    const outcome = await this.jobs.testPrint(body);
    this.sendPdf(response, outcome, 'test-label');
  }

  // ─── Internals ──────────────────────────────────────────────────────────

  private answerJob(
    response: Response,
    answer: StickerPdfAnswer,
    inspect: boolean,
    message: string,
  ): Ok<StickerJobInspect> | void {
    response.setHeader('X-Sticker-Job-Id', answer.inspect.jobId);
    response.setHeader('X-Sticker-Job-No', answer.inspect.jobNo);
    response.setHeader('X-Sticker-Acc-Year', answer.inspect.accYear);
    response.setHeader('X-Sticker-Labels', String(answer.inspect.labels));
    response.setHeader('X-Sticker-Pages', String(answer.inspect.pages));
    if (inspect) {
      response.setHeader('X-Print-Warnings', String(answer.inspect.warnings.length));
      return { success: true, message, data: answer.inspect };
    }
    this.sendPdf(response, answer.outcome, answer.inspect.jobNo);
  }

  private sendPdf(response: Response, outcome: LabelRenderOutcome, stem: string): void {
    const safeStem = stem.replace(/[^A-Za-z0-9._-]+/g, '-').slice(0, 80) || 'stickers';
    response.setHeader('Content-Type', 'application/pdf');
    response.setHeader('Content-Length', String(outcome.bytes.length));
    response.setHeader('Content-Disposition', `inline; filename="${safeStem}.pdf"`);
    response.setHeader('X-Print-Template-Id', outcome.templateId);
    response.setHeader('X-Print-Version-Id', outcome.versionId);
    response.setHeader('X-Print-Rev-No', String(outcome.revNo));
    response.setHeader('X-Print-Pages', String(outcome.pageCount));
    response.setHeader('X-Print-Dpi', String(outcome.printDpi));
    response.setHeader('X-Print-Warnings', String(outcome.warnings.length));
    const texts = warningTextsHeader(outcome);
    if (texts) {
      response.setHeader(WARNING_TEXTS_HEADER, texts);
    }
    response.setHeader('Cache-Control', 'no-store');
    response.end(outcome.bytes);
  }
}

/**
 * The warning-texts header (review SF3) lives with print-render since kit
 * phase 1 B2: the designer's /print-render/preview sends it too. Re-exported
 * here for the sticker routes and their spec.
 */
export {
  WARNING_TEXTS_HEADER,
  WARNING_TEXTS_MAX,
  WARNING_TEXTS_MAX_ENCODED,
  warningTextsHeader,
} from '../../settings/print-render/print-warning-header';
