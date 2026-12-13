import { Body, Controller, Delete, Get, Post, Query, UseFilters, Version } from '@nestjs/common';
import { TxnStatusDocType } from 'src/common/txn-status-log/txn-status-log.helper';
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
import { HttpErrorResponseDto } from 'src/common/dto/http-error-response.dto';
import { assertMenuRight, type MenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { StockVoucherExceptionFilter } from '../stock-voucher/stock-voucher-exception.filter';
import { StockVoucherService } from '../stock-voucher/stock-voucher.service';
import type {
  StockVoucherDeleteResult,
  StockVoucherPayload,
  StockVoucherSuccessResponse,
  StockVoucherTypeRules,
} from '../stock-voucher/types/stock-voucher.types';
import { StockTransferService } from './stock-transfer.service';
import { BRANCH_OUTWARD_MENU_ID } from './stock-transfer.controller';
import { SaveStockTransferReceiveDto } from './dto/save-stock-transfer-receive.dto';
import {
  StockTransferInboundQueryDto,
  StockTransferPrefillQueryDto,
  StockTransferRefQueryDto,
} from './dto/list-stock-transfer-query.dto';
import { SettleShortStockTransferDto, StockTransferRefDto } from './dto/post-stock-transfer.dto';
import type {
  StockTransferPrefill,
  StockTransferReceiptPayload,
  StockTransferReceiveResult,
  StockTransferSettleShortResult,
} from './types/stock-transfer.types';
import {
  StockTransferDeleteSuccessDto,
  StockTransferDocumentSuccessDto,
  StockTransferErrorResponseDto,
  StockTransferInboundSuccessDto,
  StockTransferPrefillSuccessDto,
  StockTransferReceiptLoadSuccessDto,
  StockTransferReceiveSuccessDto,
} from './dto/stock-transfer-response.dto';

/**
 * The receipt half — a TRANSFER_IN raised at the DESTINATION branch.
 *
 * A SEPARATE CONTROLLER, NOT A SEPARATE MODULE. It shares the transfer's
 * service and the shared voucher service; what it does not share is the rule
 * record, because a receipt is a different document with the opposite meaning
 * for two of its fields:
 *
 *   postShape      TRANSFER_IN — the engine writes the IN rows at the transit
 *                  row's cost, settles the transit rows and closes the OUT
 *                  when nothing is left.
 *   isInward       true. The stock arrives. Its COST does not come with the
 *                  payload though: it is read from stt_cost_rate, the figure
 *                  stamped on the OUT row weeks earlier, so the receiving
 *                  branch cannot revalue stock by receiving it. zeroesLineCost
 *                  is what keeps the "inward needs a rate" check off this path.
 *   allowsToBranch false. A receipt does not leave the branch; it ends there.
 *
 * The LINE's godownId means the DESTINATION here and the SOURCE on the
 * despatch. Same column, two meanings, one screen apart — the DTO says so and
 * the two screens must not share a field label.
 */
const TRANSFER_IN_RULES: StockVoucherTypeRules = {
  voucherType: 'TRANSFER_IN',
  typeCode: 'TRI',
  displayName: 'Transfer receipt',
  // ck_svh_transfer_godowns applies to a TRANSFER_IN too, even though only the
  // line godown is used by the matcher. Both are copied from the OUT by the
  // service rather than picked, so this pair can be demanded honestly.
  requiresToGodown: true,
  requiresFromGodown: true,
  isInward: true,
  ledgerTxnTypes: ['TRANSFER_IN'],
  quantityMode: 'QTY',
  requiresLot: true,
  zeroesLineCost: true,
  // A transfer MOVES an opened holding; the "already opened this year" preflight
  // is an OPENING's rule and must not refuse it.
  allowsRepeatHolding: true,
  allowsCount: false,
  allowsToBranch: false,
  // Notes 153 — the receipt carries the UNLOADING box of a branch transfer;
  // StockTransferService refuses its loading box.
  allowsLoading: true,
  postShape: 'TRANSFER_IN',
  auditScreenName: 'Stock Transfer Receipt',
  statusDocType: TxnStatusDocType.STOCK_TRANSFER,
  refuseTypes: ['OPENING', 'PHYSICAL', 'TRANSFER_OUT', 'REPACK_IN', 'REPACK_OUT'],
};

/**
 * BO-I07 / Branch Inward (owner 13-12) — every receipt route is judged on the
 * caller's public.user_menus row for menu 193 (Branch Inward), one right per
 * route: View to read (inbound, a receipt, the prefill), Create / Edit to save
 * a new / an existing draft (plus Post when the save also posts), Post to post,
 * Delete to delete a draft. 403 TRF_RIGHT_<RIGHT> naming menu 193, no SUPER
 * ADMIN bypass. Until this they were not gated at all.
 *
 * settle-short is the SENDING branch's decision about its own despatch (the
 * Branch Outward screen offers it), so it is judged as the despatch is: Post on
 * menu 192 (Branch Outward).
 */
export const BRANCH_INWARD_MENU_ID = 193;

@ApiTags('Stock Transfer')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({
  type: HttpErrorResponseDto,
  description:
    'TRF_RIGHT_<RIGHT> on menu 193 (Branch Inward): View for inbound / load / prefill, Create or Edit for a save (plus Post when it also posts), Post for post, Delete for delete. settle-short: Post on menu 192 (Branch Outward).',
})
@Controller('stock/transfer/receive')
@UseFilters(StockVoucherExceptionFilter)
export class StockTransferReceiveController {
  constructor(
    private readonly stockTransferService: StockTransferService,
    private readonly stockVoucherService: StockVoucherService,
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
  ) {}

  @Get('inbound')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'The inbound worklist — what is on its way to me',
    description:
      'Transit rows still IN_TRANSIT or PARTIAL, oldest first, with days in flight. Takes NO accYear on purpose: a transfer despatched on 29 March is received in April, and stock_transit is unpartitioned so that both halves of one fact stay in one place.',
  })
  @ApiOkResponse({ type: StockTransferInboundSuccessDto })
  async inbound(@Query() query: StockTransferInboundQueryDto) {
    await this.requireRight(BRANCH_INWARD_MENU_ID, 'view', 'view what is on its way to this branch');
    const data = await this.stockTransferService.inbound(
      query.companyId,
      query.branchId,
      query.limit ?? 100,
      query.offset ?? 0,
    );
    return {
      success: true as const,
      message: `${data.meta.count} consignments in transit to this branch`,
      data,
    };
  }

  @Get()
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Load one receipt (TRANSFER_IN), with its despatch and what is still owed',
    description:
      'Notes 154 #1 — the transfer GET reads under the despatch rules and 404s a receipt. Same shape as GET /stock/transfer?svhId: header + lines + transit. The header also names the despatch (linkSrcDocId, linkSrcAccYear, linkSrcRefno) and the branch that sent it (fromBranchId / fromBranchName); transit is the DESPATCH\'s rows — sent, received, damaged, remaining — so a reopened draft sees the remainder.',
  })
  @ApiOkResponse({ type: StockTransferReceiptLoadSuccessDto })
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  async load(
    @Query() query: StockTransferRefQueryDto,
  ): Promise<StockVoucherSuccessResponse<StockTransferReceiptPayload>> {
    await this.requireRight(BRANCH_INWARD_MENU_ID, 'view', 'view branch inwards');
    const data = await this.stockTransferService.getReceipt(
      TRANSFER_IN_RULES,
      query.svhId,
      query.accYear,
      query.companyId,
      query.branchId,
    );
    return { success: true, message: 'Transfer receipt fetched successfully', data };
  }

  @Get('prefill')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Open a receipt against a despatch, at the REMAINDER',
    description:
      "Read from stock_transit, not from the despatch's lines. A second partial receipt opens with what is still owed — prefilling from the lines is what lets a clerk receive the same 30 twice.",
  })
  @ApiOkResponse({ type: StockTransferPrefillSuccessDto })
  @ApiConflictResponse({ type: StockTransferErrorResponseDto })
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  async prefill(
    @Query() query: StockTransferPrefillQueryDto,
  ): Promise<StockVoucherSuccessResponse<StockTransferPrefill>> {
    await this.requireRight(BRANCH_INWARD_MENU_ID, 'view', 'open a branch inward against a despatch');
    const data = await this.stockTransferService.prefill(
      query.companyId,
      query.branchId,
      query.outVoucherId,
      query.accYear,
    );
    return {
      success: true,
      message: `${data.rows.length} lines still to receive against ${data.outVoucher.refno}`,
      data,
    };
  }

  @Post()
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Create or update a transfer receipt draft',
    description:
      'Requires the despatch it is against. godownId on a line is the DESTINATION godown, taken from the prefill. Bucket is SALEABLE for what arrived good and DAMAGED for what arrived broken — damaged units still post in, because they exist, broken. What never arrived gets no line.',
  })
  @ApiCreatedResponse({ type: StockTransferDocumentSuccessDto })
  @ApiBadRequestResponse({ type: StockTransferErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: StockTransferErrorResponseDto })
  @ApiConflictResponse({ type: StockTransferErrorResponseDto })
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  async save(
    @Body() dto: SaveStockTransferReceiveDto,
  ): Promise<StockVoucherSuccessResponse<StockVoucherPayload>> {
    await this.requireRight(
      BRANCH_INWARD_MENU_ID,
      dto.header.svhId ? 'edit' : 'create',
      'save a branch inward',
    );
    if (dto.header.post === true || dto.header.status === 'POSTED') {
      await this.requireRight(BRANCH_INWARD_MENU_ID, 'post', 'post a branch inward');
    }
    const data = await this.stockTransferService.saveReceive(TRANSFER_IN_RULES, dto);
    return {
      success: true,
      message: dto.header.svhId
        ? 'Transfer receipt updated successfully'
        : 'Transfer receipt created successfully',
      data,
    };
  }

  @Post('post')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Post the receipt',
    description:
      'Returns BOTH documents. The receipt closing does not mean the transfer closed: the despatch flips to RECEIVED only when no transit row of it has anything left, and a short keeps it open on purpose — that is the loss report. The write-off is a separate decision: POST /settle-short.',
  })
  @ApiOkResponse({ type: StockTransferReceiveSuccessDto })
  @ApiUnprocessableEntityResponse({ type: StockTransferErrorResponseDto })
  @ApiConflictResponse({ type: StockTransferErrorResponseDto })
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  async post(
    @Body() dto: StockTransferRefDto,
  ): Promise<StockVoucherSuccessResponse<StockTransferReceiveResult>> {
    await this.requireRight(BRANCH_INWARD_MENU_ID, 'post', 'post a branch inward');
    const data = await this.stockTransferService.receive(
      TRANSFER_IN_RULES,
      dto.svhId,
      dto.accYear,
      dto.companyId,
      dto.branchId,
      dto.userId,
    );
    return {
      success: true,
      message: data.outVoucher.closed
        ? `Receipt posted — ${data.inVoucher.ledgerRows} ledger rows, transfer ${data.outVoucher.refno} closed`
        : `Receipt posted — ${data.inVoucher.ledgerRows} ledger rows, transfer ${data.outVoucher.refno} still open with stock outstanding`,
      data,
    };
  }

  @Post('settle-short')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Short-settle a despatch whose remainder will never arrive',
    description:
      'Allowed only on an IN_TRANSIT despatch every row of which has been received at least in part. Each PARTIAL row flips to RECEIVED and KEEPS its short, so the loss report still shows it; the despatch closes; the destination stops expecting the goods. Under PERPETUAL the loss is posted DR the reason ledger / CR Stock-in-Hand at the cost the goods left with. Rights (owner 13-12): Post on menu 192 (Branch Outward), as the despatch.',
  })
  @ApiOkResponse({ description: 'The closed despatch, what was short, and the accounts voucher if one was posted.' })
  @ApiUnprocessableEntityResponse({ type: StockTransferErrorResponseDto })
  @ApiConflictResponse({ type: StockTransferErrorResponseDto })
  async settleShort(
    @Body() dto: SettleShortStockTransferDto,
  ): Promise<StockVoucherSuccessResponse<StockTransferSettleShortResult>> {
    // The sender's write-off of its own despatch: Post on Branch Outward, as
    // the despatch itself (owner 13-12).
    await this.requireRight(BRANCH_OUTWARD_MENU_ID, 'post', 'settle a branch outward short');
    const data = await this.stockTransferService.settleShort(dto);
    return {
      success: true,
      message: `${data.outVoucher.refno} closed — ${data.shortQty} short, ${data.shortValue} written off`,
      data,
    };
  }

  @Delete()
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Soft delete a DRAFT receipt',
    description:
      'DELETE, NEVER CANCEL. The engine refuses cancelling a POSTED receipt (un-receiving is a reverse transfer) and a draft one settles a despatch already in transit, so Cancel must not be offered on a receipt at all.',
  })
  @ApiOkResponse({ type: StockTransferDeleteSuccessDto })
  @ApiConflictResponse({ type: StockTransferErrorResponseDto })
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  async remove(
    @Query() query: StockTransferRefQueryDto,
  ): Promise<StockVoucherSuccessResponse<StockVoucherDeleteResult>> {
    await this.requireRight(BRANCH_INWARD_MENU_ID, 'delete', 'delete a branch inward draft');
    const data = await this.stockVoucherService.softDelete(
      TRANSFER_IN_RULES,
      query.svhId,
      query.accYear,
      query.companyId,
      query.branchId,
    );
    return { success: true, message: 'Transfer receipt deleted successfully', data };
  }

  /** The caller's `user_menus` row for `menuId`, one right per route. 403 TRF_RIGHT_<RIGHT> naming the menu. */
  private async requireRight(menuId: number, right: MenuRight, action: string): Promise<void> {
    await assertMenuRight(this.prisma, {
      userId: this.requestContext.getUserId(),
      menuId,
      right,
      codePrefix: 'TRF',
      action,
    });
  }
}

export { TRANSFER_IN_RULES };
