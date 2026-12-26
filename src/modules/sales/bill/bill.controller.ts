import { GoneException } from '@nestjs/common';
import { buildErrorResponse } from 'src/common/utils/module-service.utils';
import { DELIVERY_ERROR_CODES } from '../delivery/core/delivery.constants';
import { CacheTTL } from '@nestjs/cache-manager';
import {
  Body,
  Controller,
  Get,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UseFilters,
  Version,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiQuery,
  ApiResponse,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { HttpErrorResponseDto } from '../../../common/dto/http-error-response.dto';
import { API_VERSION } from '../../../common/constants/api-version';
import { BillExceptionFilter } from './bill-exception.filter';
import { BillService } from './bill.service';
import { BillLifecycleService } from './bill-lifecycle.service';
import { BillReadService } from './bill-read.service';
import { BillBandService } from './bill-band.service';
import { BillRetenderService } from './bill-retender.service';
import { BillVoidService } from './bill-void.service';
import { BillVoucherTypeService } from './bill-voucher-type.service';
import { BillAutoChargesService, type AutoChargesAnswer } from './bill-auto-charges.service';
import type { CouponCheckAnswer } from '../coupon/coupon-use.service';
import { BillAutoChargesDto } from './dto/bill-auto-charges.dto';
import { BillVoucherTypeChoicesQueryDto } from './dto/bill-voucher-type-choices.dto';
import { SaveBillDto } from './dto/save-bill.dto';
import {
  AmendBillDto,
  BillKeysDto,
  BillTransportDto,
  CancelBillDto,
  DeleteBillDto,
  PostBillDto,
  RetenderBillDto,
  UpdateRemarksDto,
  ValidateBillDto,
  VoidBillDto,
} from './dto/bill-lifecycle.dto';
import { BillErrorResponseDto, BillSuccessSingleDto } from './dto/bill-response.dto';
import type { BillPayload, BillSuccessResponse } from './types/bill-api.types';

/**
 * HANDOVER §2 — `/api/v1/bills`.
 *
 * Every success is `{ success, message, data }` (the house envelope); every
 * error is the module filter's `{ statusCode, success, message, errors[] }`
 * where each error carries the `code` the client switches on. A 422 from
 * `/validate`-style refusals carries every refusal, not just the first.
 */
/** Notes 94 B / 106 — `post: true`, or the status the post would leave, asks for save-and-post. */
function wantsPost(dto: SaveBillDto): boolean {
  return dto.post === true || (dto.sbStatus ?? '').toUpperCase() === 'POSTED';
}

@ApiTags('Bills')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: BillErrorResponseDto })
@ApiConflictResponse({ type: BillErrorResponseDto })
@ApiUnprocessableEntityResponse({ type: BillErrorResponseDto })
@CacheTTL(1)
@Controller('bills')
@UseFilters(BillExceptionFilter)
export class BillController {
  constructor(
    private readonly billService: BillService,
    private readonly lifecycle: BillLifecycleService,
    private readonly voids: BillVoidService,
    private readonly read: BillReadService,
    private readonly band: BillBandService,
    private readonly retenderService: BillRetenderService,
    private readonly voucherTypes: BillVoucherTypeService,
    private readonly autoCharges: BillAutoChargesService,
  ) {}

  private ok<T>(message: string, data: T): BillSuccessResponse<T> {
    return { success: true, message, data };
  }

  // ── §2.1 ──────────────────────────────────────────────────────────────────
  @Post('create')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Create or update a DRAFT bill (by sbId presence) — or save and post in one call',
    description:
      'A saved bill is a DRAFT until /bills/post, unless the body carries `post: true` (or ' +
      "`sbStatus: 'POSTED'`, the same instruction): then the save, every guard and the whole of " +
      '/bills/post run in ONE transaction, and a refusal rolls all of it back — no header, no lines, ' +
      'no number consumed — answering exactly what /bills/post answers (codes, line numbers, the ' +
      'WARN list, overrides[]). Notes 94 B / 106. Any other sbStatus is ignored. A POSTED sbId ' +
      'answers 409 SALES_BILL_POSTED (use /bills/amend). Ship-to / dispatch / transport fields write ' +
      'the OUTWARD transport band. Answers the /get shape.',
  })
  @ApiCreatedResponse({ type: BillSuccessSingleDto })
  @ApiBadRequestResponse({ type: BillErrorResponseDto })
  @ApiNotFoundResponse({ type: BillErrorResponseDto })
  async save(@Body() dto: SaveBillDto): Promise<BillSuccessResponse<BillPayload>> {
    if (wantsPost(dto)) {
      return this.ok(
        dto.sbId ? 'Bill updated and posted successfully' : 'Bill created and posted successfully',
        await this.lifecycle.saveAndPost(dto),
      );
    }
    const data = await this.billService.save(dto);
    return this.ok(dto.sbId ? 'Bill updated successfully' : 'Bill created successfully', data);
  }

  // ── §2.2 ──────────────────────────────────────────────────────────────────
  @Post('validate')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Dry-run the post: every refusal and warning, plus proposals. Writes nothing.',
  })
  @ApiOkResponse({ description: '{ ok, refusals[], warnings[], rights, proposals }' })
  async validate(
    @Body() dto: ValidateBillDto,
  ): Promise<BillSuccessResponse<Record<string, unknown>>> {
    return this.ok('Bill validated', await this.lifecycle.validate(dto));
  }

  // ── Loyalty step 3 ────────────────────────────────────────────────────────
  @Post('points-preview')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'The points this bill will earn, by the same sums as the post. Writes nothing.',
    description:
      'The whole bill payload, as /bills/validate. enabled false = loyalty is off for the ' +
      'company: no use asking again. Right: View on Sales Bill, else 403 SALES_RIGHT_VIEW.',
  })
  @ApiCreatedResponse({ description: '{ enabled, points }' })
  async pointsPreview(
    @Body() dto: ValidateBillDto,
  ): Promise<BillSuccessResponse<{ enabled: boolean; points: number }>> {
    return this.ok('Points worked out', await this.lifecycle.pointsPreview(dto));
  }

  // ── Coupons step 3 ────────────────────────────────────────────────────────
  @Post('coupon-check')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'What the coupons in sbCoupons do to the bill on screen. Writes nothing.',
    description:
      'The whole bill payload, as /bills/validate, with sbCoupons [{ lcpCode }]. A coupon that does ' +
      'not work answers ok false with its reason; the call itself is still a success. Coupon parts ' +
      'already in the lines are taken out first, so asking twice gives the same answer. Right: View ' +
      'on Sales Bill, else 403 SALES_RIGHT_VIEW.',
  })
  @ApiCreatedResponse({
    description: '{ coupons[], lines[], freeLines[], totals, customerCoupons[] }',
  })
  async couponCheck(@Body() dto: ValidateBillDto): Promise<BillSuccessResponse<CouponCheckAnswer>> {
    return this.ok('Coupons checked', await this.lifecycle.couponCheck(dto));
  }

  // ── Sales Bill R3 ─────────────────────────────────────────────────────────
  @Post('auto-charges')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Work out freight, loading and unloading for the lines on screen. Writes nothing.',
    description:
      'The calc types come from the stored bill (sbId) or the company settings. With sbId the ' +
      "bill's kept rates apply: a line's sbiId names its stored line. A line that names a Sales " +
      'Order line (or a challan line made from one) is charged billed qty x the rate saved on that ' +
      'order line (fromOrder true; orderAmount = that part of a charge). Decimals are strings. /bills/create, /validate, ' +
      '/post and /amend check the bill against this same work-out. Right: View on Sales Bill, ' +
      'else 403 SALES_RIGHT_VIEW.',
  })
  @ApiCreatedResponse({
    description: '{ chargesStamped, freight, loading, unloading, items[] }',
  })
  @ApiBadRequestResponse({ type: BillErrorResponseDto })
  @ApiNotFoundResponse({ type: BillErrorResponseDto })
  async workOutCharges(
    @Body() dto: BillAutoChargesDto,
  ): Promise<BillSuccessResponse<AutoChargesAnswer>> {
    return this.ok('Charges worked out', await this.autoCharges.answer(dto));
  }

  // ── §2.3 ──────────────────────────────────────────────────────────────────
  @Post('post')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Post a DRAFT bill — the one-way door',
    description:
      'One transaction: stock, legs, register, receivable, set-offs, temp credits, loyalty, promotions, ' +
      'charge carry, fulfilment, then status. Idempotent on a POSTED id. Refusals answer 422 with every ' +
      'code; a WARN passes only when its code is in overrides[] AND um_can_override.',
  })
  @ApiOkResponse({ type: BillSuccessSingleDto })
  async post(@Body() dto: PostBillDto): Promise<BillSuccessResponse<BillPayload>> {
    return this.ok('Bill posted successfully', await this.lifecycle.post(dto));
  }

  // ── §2.4 ──────────────────────────────────────────────────────────────────
  @Post('cancel')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Cancel a POSTED bill by reversal (never a delete). Reason mandatory.',
    description:
      'A bill whose till session still takes money (OPEN / SUSPENDED) is refused with 409 SALES_USE_VOID: ' +
      'void it (/bills/void). A cash bill of a counted / closed session is a sale return (409 TILL_SESSION_CLOSED_USE_RETURN).',
  })
  @ApiOkResponse({
    description: '{ ...keys, sbStatus: CANCELLED, reversalVoucherRefno, cancelledOn }',
  })
  async cancel(@Body() dto: CancelBillDto): Promise<BillSuccessResponse<Record<string, unknown>>> {
    return this.ok('Bill cancelled successfully', await this.lifecycle.cancel(dto));
  }

  // ── Void bill (design REV 2, 2026-10-17) ──────────────────────────────────
  @Post('void')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'Void a POSTED bill of a live till session: cancel’s unwind, a till_void evidence row, BILL_VOID',
    description:
      'The same reversal as /bills/cancel (status CANCELLED), plus one accounts.till_void row stamped once — ' +
      'was the bill printed before the void (print_log PRINT / REPRINT SUCCESS of SALE_INVOICE / SALE_RECEIPT), ' +
      'how many prints, a FAILED print, minutes after the post, the session’s n-th void — and a BILL_VOID till event. ' +
      'Only while the bill’s session is OPEN / SUSPENDED (else 409 TILL_VOID_SESSION_CLOSED: make a sale return; ' +
      'no till session → 409 TILL_VOID_NO_SESSION: cancel it). By the session’s cashier on its own device, or anyone ' +
      'with Till Sessions (273) OVERRIDE (else 403 TILL_VOID_NOT_ALLOWED); menu 12 Cancel as well. reasonId names an ' +
      'active VOID_BILL reason, note when it needs one (422 TILL_REASON_INVALID). The VOID_BILL rule ships NEVER; where a ' +
      'company switched it on, the gate’s 428 TILL_APPROVAL_REQUIRED / approvalId contract applies. Idempotent on a voided bill.',
  })
  @ApiOkResponse({
    description:
      '{ ...keys, sbBillRefno, sbStatus: CANCELLED, voidedOn, reversalVoucherRefno, void: { … } }',
  })
  @ApiResponse({ status: 428, type: BillErrorResponseDto, description: 'TILL_APPROVAL_REQUIRED' })
  async void(@Body() dto: VoidBillDto): Promise<BillSuccessResponse<Record<string, unknown>>> {
    return this.ok('Bill voided successfully', await this.voids.void(dto));
  }

  @Get('void-check')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'What the Void popup shows before a void: the door this bill takes, its prints, the minutes since post',
    description:
      'Reads only. route: VOID (live session) · RETURN (counted / closed) · CANCEL (no till) · VOIDED · CANCELLED · ' +
      'NOT_POSTED, with the refusal code the void would answer; canVoid for THIS caller; the print_log evidence as it ' +
      'stands (printed, printCount, lastPrintedOn, printFailed, prints[]); postedOn / minutesAfterPost; nextVoidNo; ' +
      'the VOID_BILL reasons the company may pick; the existing void row when already voided. Menu 12 VIEW.',
  })
  @ApiQuery({ name: 'sbId', required: true })
  @ApiQuery({ name: 'sbCompanyId', required: true })
  @ApiQuery({ name: 'sbBranchId', required: true })
  @ApiQuery({ name: 'sbAccYear', required: true })
  @ApiOkResponse({
    description:
      '{ route, code, canVoid, session, printed, printCount, prints[], minutesAfterPost, nextVoidNo, reasons[], void }',
  })
  @ApiNotFoundResponse({ type: BillErrorResponseDto })
  async voidCheck(
    @Query() query: BillKeysDto,
  ): Promise<BillSuccessResponse<Record<string, unknown>>> {
    return this.ok('Void check', await this.voids.check(query));
  }

  // ── §2.5 ──────────────────────────────────────────────────────────────────
  @Post('amend')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Amend a POSTED bill (R20): unwind, re-apply, re-post, revision + 1',
    description:
      'Gated by sales.allow_posted_amend (409 SALES_AMEND_OFF), baseRevision (409 SALES_REVISION_STALE) ' +
      'and lock 2 (409 SALES_IRN_LIVE / SALES_EWB_LIVE — a declared document is cancelled, never amended).',
  })
  @ApiOkResponse({ type: BillSuccessSingleDto })
  async amend(@Body() dto: AmendBillDto): Promise<BillSuccessResponse<BillPayload>> {
    return this.ok('Bill amended successfully', await this.lifecycle.amend(dto));
  }

  // ── §2.6 ──────────────────────────────────────────────────────────────────
  @Post('delete')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'Soft-delete a DRAFT bill. A POSTED id answers 409 SALES_BILL_POSTED (use /bills/cancel).',
  })
  @ApiOkResponse({ description: '{ sbId, deleted: true }' })
  async remove(
    @Body() dto: DeleteBillDto,
  ): Promise<BillSuccessResponse<{ sbId: string; deleted: true }>> {
    return this.ok('Draft bill deleted successfully', await this.billService.deleteDraft(dto));
  }

  // ── §2.7 ──────────────────────────────────────────────────────────────────
  @Get('get')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Get bill by id — header, items, charges, tenders, posting, locks, rights, sources',
  })
  @ApiQuery({ name: 'sbId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'sbCompanyId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'sbBranchId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'sbAccYear', schema: { type: 'string' } })
  @ApiOkResponse({ type: BillSuccessSingleDto })
  @ApiNotFoundResponse({ type: BillErrorResponseDto })
  async getById(
    @Query('sbId', new ParseUUIDPipe({ version: '7' })) sbId: string,
    @Query('sbCompanyId', new ParseUUIDPipe({ version: '7' })) sbCompanyId: string,
    @Query('sbBranchId', new ParseUUIDPipe({ version: '7' })) sbBranchId: string,
    @Query('sbAccYear') sbAccYear: string,
  ): Promise<BillSuccessResponse<BillPayload>> {
    return this.ok(
      'Bill fetched successfully',
      await this.billService.getById(sbId, sbCompanyId, sbBranchId, sbAccYear),
    );
  }

  // ── Voucher Types plan §7.1 ───────────────────────────────────────────────
  @Get('voucher-type-choices')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'The bill header’s Voucher Type pick: offered types, next numbers, the counter default',
    description:
      'Offered: the company’s active child types of Sales Bill (3), plus 3 itself when it has none or ' +
      'sales.offer_base_bill_type is on. defaultVchrTypeId = the device’s sales.bill_voucher_type when offered, ' +
      'else null (the screen takes the user’s last pick, else choices[0]). nextRefno is not drawn. ' +
      'Menu 12 View (SALES_RIGHT_VIEW).',
  })
  async voucherTypeChoices(
    @Query() q: BillVoucherTypeChoicesQueryDto,
  ): Promise<BillSuccessResponse<unknown>> {
    return this.ok('Voucher type choices fetched', await this.voucherTypes.choices(q));
  }

  // ── §2.8 ──────────────────────────────────────────────────────────────────
  @Get('open-sources')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Open challan / order lines of a party a bill can take' })
  @ApiQuery({ name: 'companyId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'branchId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'partyId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'kind', schema: { type: 'string', enum: ['DC', 'ORDER'] } })
  @ApiQuery({ name: 'accYear', required: false, schema: { type: 'string' } })
  async openSources(
    @Query('companyId', new ParseUUIDPipe({ version: '7' })) companyId: string,
    @Query('branchId', new ParseUUIDPipe({ version: '7' })) branchId: string,
    @Query('partyId', new ParseUUIDPipe({ version: '7' })) partyId: string,
    @Query('kind') kind: string,
    @Query('accYear') accYear?: string,
  ): Promise<BillSuccessResponse<unknown>> {
    const k = (kind ?? '').toUpperCase() === 'ORDER' ? 'ORDER' : 'DC';
    return this.ok(
      'Open sources fetched',
      await this.read.openSources({
        companyId,
        branchId,
        partyId,
        kind: k,
        accYear: accYear || null,
      }),
    );
  }

  // ── §2.9 ──────────────────────────────────────────────────────────────────
  @Get('party-context')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Everything the screen needs on customer pick, in one call' })
  @ApiQuery({ name: 'partyId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'companyId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'branchId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'accYear', schema: { type: 'string' } })
  @ApiQuery({ name: 'billDate', required: false, schema: { type: 'string', format: 'date' } })
  async partyContext(
    @Query('partyId', new ParseUUIDPipe({ version: '7' })) partyId: string,
    @Query('companyId', new ParseUUIDPipe({ version: '7' })) companyId: string,
    @Query('branchId', new ParseUUIDPipe({ version: '7' })) branchId: string,
    @Query('accYear') accYear: string,
    @Query('billDate') billDate?: string,
  ): Promise<BillSuccessResponse<Record<string, unknown>>> {
    return this.ok(
      'Party context fetched',
      await this.read.partyContext({
        partyId,
        companyId,
        branchId,
        accYear,
        billDate: billDate || null,
      }),
    );
  }

  // ── §2.10 — retired ────────────────────────────────────────────────────────
  // Delivery tracking (plan §8.4 item 8, D8): a bill's delivery status is
  // computed from Delivery Note events (DeliveryStatusService). Menu 226's
  // hand-set VERIFIED / PACKED / DISPATCHED steps are gone; the route stays
  // only to tell an old client where the work went.
  @Put('delivery-status')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'RETIRED — always 410 SALES_DELIVERY_RETIRED. Delivery is worked out from Delivery Notes ' +
      '(/delivery-notes/*, menu 305); a posted bill\'s Pickup ↔ Dispatch switch is POST /deliveries/mode.',
  })
  deliveryStatus(@Body() _body: unknown): never {
    void _body;
    throw new GoneException(
      buildErrorResponse('Delivery status is retired', [
        {
          field: 'event',
          code: DELIVERY_ERROR_CODES.SALES_DELIVERY_RETIRED,
          message:
            'PUT /bills/delivery-status is retired: delivery is worked out from Delivery Notes. Use Pending Deliveries (menu 304).',
        },
      ]),
    );
  }

  // ── §2.11 ─────────────────────────────────────────────────────────────────
  @Put('update-remarks')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Edit the remarks of a POSTED bill — text only' })
  async updateRemarks(
    @Body() dto: UpdateRemarksDto,
  ): Promise<BillSuccessResponse<{ sbRemarks: string | null }>> {
    return this.ok('Remarks updated', await this.band.updateRemarks(dto));
  }

  // ── §2.12 ─────────────────────────────────────────────────────────────────
  @Put('transport')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'The transport band on its own verb — open between POST and declaration, refused after (GST_DECLARED_LOCKED)',
  })
  async transport(@Body() dto: BillTransportDto): Promise<BillSuccessResponse<unknown>> {
    return this.ok('Transport details saved', await this.band.transport(dto));
  }

  // ── §2.12a ────────────────────────────────────────────────────────────────
  @Get('tender-context')
  @Version(API_VERSION)
  @ApiOperation({ summary: "The re-tender dialog's ONLY read — small, no items, no party context" })
  @ApiQuery({ name: 'sbId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'sbCompanyId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'sbBranchId', schema: { type: 'string', format: 'uuid' } })
  @ApiQuery({ name: 'sbAccYear', schema: { type: 'string' } })
  async tenderContext(
    @Query('sbId', new ParseUUIDPipe({ version: '7' })) sbId: string,
    @Query('sbCompanyId', new ParseUUIDPipe({ version: '7' })) sbCompanyId: string,
    @Query('sbBranchId', new ParseUUIDPipe({ version: '7' })) sbBranchId: string,
    @Query('sbAccYear') sbAccYear: string,
  ): Promise<BillSuccessResponse<Record<string, unknown>>> {
    return this.ok(
      'Tender context fetched',
      await this.read.tenderContext({ sbId, sbCompanyId, sbBranchId, sbAccYear }),
    );
  }

  // ── §2.13 ─────────────────────────────────────────────────────────────────
  @Post('retender')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Change how it was paid, not what was sold',
    description:
      'Voids the rows that did not happen (kept, td_is_voided) and writes what really happened ' +
      '(td_replaces_id). On a POSTED bill posts a TndC contra; the party balance never moves. Needs ' +
      'um_can_retender. Refused when the totals differ, the day is closed, or a PDC has moved.',
  })
  @ApiOkResponse({ type: BillSuccessSingleDto })
  async retender(@Body() dto: RetenderBillDto): Promise<BillSuccessResponse<BillPayload>> {
    return this.ok('Bill re-tendered successfully', await this.retenderService.retender(dto));
  }
}
