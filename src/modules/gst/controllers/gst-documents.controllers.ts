import { CacheTTL } from '@nestjs/cache-manager';
import { Body, Controller, Get, HttpCode, Post, Query, UseFilters, Version } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { API_VERSION } from 'src/common/constants/api-version';
import { HttpErrorResponseDto } from 'src/common/dto/http-error-response.dto';
import { GstDocumentsService } from '../documents/gst-documents.service';
import type {
  GstCancelAnswer,
  GstCancelledByHandPayload,
  GstChangedPayload,
  GstCheckPayload,
  GstCountsPayload,
  GstDocumentPayload,
  GstExportPayload,
  GstListPayload,
  GstPreviewPayload,
  GstReminderPayload,
} from '../documents/gst-documents.types';
import { GstListService } from '../documents/gst-list.service';
import {
  GstCancelledByHandDto,
  GstCountsDto,
  GstDocDto,
  GstDocsDto,
  GstEinvoiceManualDto,
  GstEwaybillManualDto,
  GstListDto,
  GstPreviewDto,
  GstPutBackDto,
  GstReminderDto,
  GstSenderDto,
} from '../dto/gst-documents.dto';
import { GstExceptionFilter } from '../gst-exception.filter';
import { GstSenderService, type SenderState } from '../gst-sender.service';
import type { GstSuccessResponse } from '../types/gst-config.types';

const OWN_FORM =
  "Rights are those of the document's OWN form (Sales Bill 12, Sales Return 13, Challan 182, Challan Return 251, vouchers).";
const WRITES =
  '409 GST_NOT_THIS_SERVER, GST_SERVER_ROLE_MISSING, GST_OTHER_SERVER_SENDS when another server makes them.';

/** E-invoice and e-way bill of a document. Never cached: a state moves with the portal, and rows are per user. */
@ApiTags('GST Documents')
@ApiBearerAuth('access-token')
@CacheTTL(0)
@Controller('gst/documents')
@UseFilters(GstExceptionFilter)
export class GstDocumentsController {
  constructor(
    private readonly documents: GstDocumentsService,
    private readonly lists: GstListService,
  ) {}

  @Get()
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'The list E-invoice and E-way Bills (grid 264), a page at a time. Menu 335 VIEW',
    description:
      'Only rows of forms the user may View. 400 GST_LIST_DATES; 403 GST_RIGHT_VIEW, AUTH_COMPANY_NOT_ALLOWED, AUTH_BRANCH_NOT_ALLOWED.',
  })
  @ApiOkResponse({ description: '{ success, message, data: { items, meta } }' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async list(@Query() q: GstListDto): Promise<GstSuccessResponse<GstListPayload>> {
    const data = await this.lists.list(q);
    return { success: true, message: `${data.meta.total} row(s)`, data };
  }

  @Get('export')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Every row of the filters for Excel, at most 20,000. Menu 335 VIEW + EXPORT',
  })
  @ApiOkResponse({ description: '{ success, message, data: { items, totalRows, truncated } }' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async export(@Query() q: GstListDto): Promise<GstSuccessResponse<GstExportPayload>> {
    const data = await this.lists.export(q);
    return { success: true, message: `${data.totalRows} row(s)`, data };
  }

  @Get('counts')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'The number on each button of the list. Menu 335 VIEW' })
  @ApiOkResponse({ description: '{ success, message, data: GstCountsPayload }' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async counts(@Query() q: GstCountsDto): Promise<GstSuccessResponse<GstCountsPayload>> {
    return { success: true, message: 'Counts', data: await this.lists.counts(q) };
  }

  @Get('reminder')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'What is still open, of all days: the line on Home and at day close. Menu 335 VIEW',
  })
  @ApiOkResponse({ description: '{ success, message, data: GstReminderPayload }' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async reminder(@Query() q: GstReminderDto): Promise<GstSuccessResponse<GstReminderPayload>> {
    return { success: true, message: 'Reminder', data: await this.lists.reminder(q) };
  }

  @Get('get')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'One document with its e-invoice, its e-way bill and what may be done now',
    description: `VIEW. ${OWN_FORM}`,
  })
  @ApiOkResponse({ description: '{ success, message, data: GstDocumentPayload }' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  async get(@Query() q: GstDocDto): Promise<GstSuccessResponse<GstDocumentPayload>> {
    return {
      success: true,
      message: 'Document fetched successfully',
      data: await this.documents.get(q),
    };
  }

  @Get('cancel-question')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Can this document be cancelled, apart from its living number?',
    description: `VIEW. ${OWN_FORM} The document's real cancel, rolled back: nothing is written. Ask it when the user presses Cancel while a number is alive. A document that cannot be cancelled is an answer (200, possible false), not an error.`,
  })
  @ApiOkResponse({ description: '{ success, message, data: GstCancelAnswer }' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  async cancelQuestion(@Query() q: GstDocDto): Promise<GstSuccessResponse<GstCancelAnswer>> {
    const data = await this.documents.cancelQuestion(q);
    return {
      success: true,
      message:
        data.possible === null
          ? 'Not asked'
          : data.possible
            ? 'It can be cancelled'
            : 'It cannot be cancelled',
      data,
    };
  }

  @Post('check')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'What the portal would refuse, for 1 to 500 documents. Calls no portal, writes nothing',
    description: `VIEW. ${OWN_FORM} A document without the right is in refusals, the others are checked.`,
  })
  @ApiOkResponse({ description: '{ success, message, data: GstCheckPayload }' })
  async check(@Body() dto: GstDocsDto): Promise<GstSuccessResponse<GstCheckPayload>> {
    const data = await this.documents.check(dto);
    return {
      success: true,
      message: `${data.ready.length} ready, ${data.faults.length} to correct`,
      data,
    };
  }

  @Get('preview')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'The JSON that would be sent',
    description: `VIEW + EXPORT. ${OWN_FORM} 422 GST_NOT_NEEDED.`,
  })
  @ApiOkResponse({ description: '{ success, message, data: GstPreviewPayload }' })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async preview(@Query() q: GstPreviewDto): Promise<GstSuccessResponse<GstPreviewPayload>> {
    return { success: true, message: 'Preview', data: await this.documents.preview(q) };
  }

  @Post('leave-out')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Leave documents out, with a reason',
    description: `OVERRIDE. ${OWN_FORM} ${WRITES} One document alone throws its refusal; among many it is in refusals.`,
  })
  @ApiOkResponse({ description: '{ success, message, data: { changed, refusals } }' })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async leaveOut(@Body() dto: GstPutBackDto): Promise<GstSuccessResponse<GstChangedPayload>> {
    const data = await this.documents.leaveOut(dto);
    return { success: true, message: `${data.changed.length} left out`, data };
  }

  @Post('put-back')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Put documents that were left out back on the list',
    description: `OVERRIDE. ${OWN_FORM} ${WRITES}`,
  })
  @ApiOkResponse({ description: '{ success, message, data: { changed, refusals } }' })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  async putBack(@Body() dto: GstPutBackDto): Promise<GstSuccessResponse<GstChangedPayload>> {
    const data = await this.documents.putBack(dto);
    return { success: true, message: `${data.changed.length} put back`, data };
  }

  @Post('cancelled-by-hand')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'It was cancelled on the portal by hand',
    description: `CANCEL + OVERRIDE. ${OWN_FORM} ${WRITES} 409 GST_CANCEL_EWAY_FIRST, GST_NOT_MADE; 409 with the cancel's own refusals and GST_BILL_STAYS when the document could not be cancelled: nothing is written, send billStays true when the portal has cancelled it already; 422 GST_REASON_MISSING, GST_DATE_*.`,
  })
  @ApiOkResponse({ description: '{ success, message, data: GstDocumentPayload }' })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async cancelledByHand(
    @Body() dto: GstCancelledByHandDto,
  ): Promise<GstSuccessResponse<GstCancelledByHandPayload>> {
    const data = await this.documents.cancelledByHand(dto);
    const stays = data.refusals[0];
    return {
      success: true,
      message: stays
        ? `Cancelled number saved, the document stays. ${stays.message}`
        : 'Cancelled number saved',
      data,
    };
  }
}

@ApiTags('GST Documents')
@ApiBearerAuth('access-token')
@CacheTTL(0)
@Controller('gst')
@UseFilters(GstExceptionFilter)
export class GstByHandController {
  constructor(
    private readonly documents: GstDocumentsService,
    private readonly sender: GstSenderService,
  ) {}

  @Post('einvoice/manual')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Type (or scan) an e-invoice made on the portal by hand',
    description: `POST + OVERRIDE. ${OWN_FORM} ${WRITES} 422 GST_IRN_SHAPE, GST_QR_OTHER_BILL, GST_QR_NOT_READ, GST_DATE_*; 409 GST_NUMBER_TWICE, GST_ALREADY_MADE …`,
  })
  @ApiOkResponse({ description: '{ success, message, data: GstDocumentPayload }' })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async einvoice(
    @Body() dto: GstEinvoiceManualDto,
  ): Promise<GstSuccessResponse<GstDocumentPayload>> {
    return {
      success: true,
      message: 'E-invoice number saved',
      data: await this.documents.einvoiceByHand(dto),
    };
  }

  @Post('ewaybill/manual')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Type an e-way bill made on the portal by hand',
    description: `POST + OVERRIDE. ${OWN_FORM} ${WRITES} 422 GST_EWB_NO_SHAPE, GST_EWB_TOO_OLD, GST_VALID_BEFORE_MADE, GST_DATE_*; 409 GST_NUMBER_TWICE …`,
  })
  @ApiOkResponse({ description: '{ success, message, data: GstDocumentPayload }' })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async ewaybill(
    @Body() dto: GstEwaybillManualDto,
  ): Promise<GstSuccessResponse<GstDocumentPayload>> {
    return {
      success: true,
      message: 'E-way bill number saved',
      data: await this.documents.ewaybillByHand(dto),
    };
  }

  @Get('sender/get')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Which server makes the e-invoices of a branch. Menu 270 VIEW' })
  @ApiOkResponse({ description: '{ success, message, data: SenderState }' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async senderGet(@Query() q: GstSenderDto): Promise<GstSuccessResponse<SenderState>> {
    return { success: true, message: 'Sender', data: await this.sender.get(q) };
  }

  @Post('sender/take')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Send from this server. Menu 270 POST',
    description:
      'Written to the audit log. 409 GST_NOT_THIS_SERVER on the online copy, GST_SERVER_ROLE_MISSING without SERVER_ROLE.',
  })
  @ApiOkResponse({ description: '{ success, message, data: SenderState }' })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async senderTake(@Body() dto: GstSenderDto): Promise<GstSuccessResponse<SenderState>> {
    return {
      success: true,
      message: 'This server makes the e-invoices of the branch',
      data: await this.sender.take(dto),
    };
  }
}
