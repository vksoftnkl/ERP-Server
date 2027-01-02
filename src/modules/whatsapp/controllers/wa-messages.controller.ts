import { CacheTTL } from '@nestjs/cache-manager';
import { Body, Controller, Get, HttpCode, Post, Query, UseFilters, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { API_VERSION } from 'src/common/constants/api-version';
import { WaAllowAgainDto, WaDocumentDto, WaRetryDto, WaSendDto, WaStoppedQueryDto } from '../dto/wa.dto';
import { WaDocumentService } from '../wa-document.service';
import { WaExceptionFilter } from '../wa-exception.filter';
import { WaMessagesService } from '../wa-messages.service';
import { WaStopService } from '../wa-stop.service';

const ok = <T>(message: string, data: T) => ({ success: true as const, message, data });

/**
 * Plan §5.3 "Documents": a Sales Bill or a Sales Order sent by hand, the look
 * before it, and a retry from the log. The log itself is WaLogController.
 */
@ApiTags('WhatsApp')
@ApiBearerAuth('access-token')
@CacheTTL(1)
@Controller('whatsapp')
@UseFilters(WaExceptionFilter)
export class WaMessagesController {
  constructor(
    private readonly messages: WaMessagesService,
    private readonly stops: WaStopService,
    private readonly documents: WaDocumentService,
  ) {}

  @Post('messages/send')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'Send a posted Sales Bill or a confirmed Sales Order by hand (Print on menu 12 / 11), synchronously → { wmlId, accYear, status, phone, phoneSource, ' +
      'templateName, lang, langNote, errorCode, errorText }. SKIPPED / FAILED rows answer 200 with their code; 403 WA_RIGHT_PRINT, AUTH_COMPANY_NOT_ALLOWED; ' +
      '404 WA_DOC_NOT_FOUND; 409 WA_DOC_NOT_POSTED / WA_DOC_CANCELLED / WA_NOT_CONNECTED / WA_NOT_ACTIVATED / WA_OPTED_OUT / ' +
      'WA_SITE_OFFLINE, WA_RETRY_NOT_ALLOWED while one to the same number is still SENDING; WA_ALREADY_DELIVERED (field changed = ' +
      'the bill was edited since) / WA_MAYBE_SENT when one to this number went or may have gone, unless confirmResend; a bill: ' +
      'WA_NO_NUMBER, WA_EINVOICE_PENDING unless confirmWithoutIrn, WA_EINVOICE_STOP always; FAILED with WA_MAYBE_SENT = no clear answer came; 400 WA_BAD_NUMBER.',
  })
  async send(@Body() dto: WaSendDto) {
    return ok('WhatsApp send done', await this.messages.send(dto));
  }

  @Get('messages/for-document')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary:
      'What the send box of a document shows first (View on its menu); changes nothing, asks nobody outside → { connected, siteOffline, ' +
      'fallbackClickToChat, onPost, canSend, cannotSendCode, cannotSendReason, phone, phoneSource, isWalkIn, stopped, lang, langs, designName, ' +
      'usedToday, messagingLimit, einvoicePending, einvoiceStop, last }. 403 WA_RIGHT_VIEW, AUTH_COMPANY_NOT_ALLOWED; 404 WA_DOC_NOT_FOUND.',
  })
  async forDocument(@Query() dto: WaDocumentDto) {
    return ok('WhatsApp of the document read', await this.documents.look(dto));
  }

  @Post('messages/retry')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'A new try of a logged message (309 Post): the bill or order as it now stands (a popup-typed number goes first again), or the ' +
      'test again → as /messages/send. 409 WA_RETRY_NOT_ALLOWED while a try, or another message of this ' +
      'document to this number, is SENDING; ' +
      '409 WA_ALREADY_DELIVERED when one of them is SENT / DELIVERED / READ, ' +
      '409 WA_MAYBE_SENT when one may have gone (both with extra status, latestWmlId, latestAccYear; a bill: changedSince), unless confirmResend; ' +
      '403 WA_RIGHT_POST, AUTH_COMPANY_NOT_ALLOWED for another company than the login\'s; ' +
      '400 VALIDATION_IS_IN for a kind this build does not send; 404 WA_DOC_NOT_FOUND. status SENDING in the answer = ' +
      'the relay has not confirmed yet (RELAY_SEND_UNCONFIRMED): the WhatsApp Log settles it.',
  })
  async retry(@Body() dto: WaRetryDto) {
    return ok('WhatsApp message sent again', await this.messages.retry(dto));
  }

  @Get('parties/stopped')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary:
      'May a message go to this number / party? Any login, any live company and any ledger of it → { stopped, stoppedOn, stoppedOnText, numbers, ' +
      "sameNumber, otherNumberOnly, canAllow }; about another company than the login's only the first three. " +
      'With phone: this number, or the STOP date of the party. Without: the date and all numbers of the ' +
      'party (the customer and supplier card). 404 WA_PARTY_NOT_FOUND, LOOKUP_COMPANY_NOT_FOUND; 400 WA_BAD_NUMBER when neither is given.',
  })
  async stopped(@Query() dto: WaStoppedQueryDto) {
    return ok('WhatsApp STOP read', await this.stops.status(dto));
  }

  @Post('parties/allow-again')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'The customer or supplier asked for messages again → as parties/stopped. Edit on his card (menu 10 or 22). ' +
      '400 WA_ALLOW_AGAIN_CONFIRM; 403 CUSTOMER_RIGHT_EDIT / PURCHASE_SUPPLIER_RIGHT_EDIT; 404 WA_PARTY_NOT_FOUND, ' +
      'LOOKUP_COMPANY_NOT_FOUND; 409 WA_SITE_OFFLINE.',
  })
  async allowAgain(@Body() dto: WaAllowAgainDto) {
    return ok('WhatsApp messages allowed again', await this.stops.allowAgain(dto));
  }
}
