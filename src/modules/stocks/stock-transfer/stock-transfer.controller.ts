import { Body, Controller, Delete, Get, Post, Query, UseFilters, Version } from '@nestjs/common';
import { TxnStatusDocType } from 'src/common/txn-status-log/txn-status-log.helper';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiExtraModels,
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
import { assertMenuRight, loadRights, type MenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { StockVoucherExceptionFilter } from '../stock-voucher/stock-voucher-exception.filter';
import { StockVoucherService } from '../stock-voucher/stock-voucher.service';
import type {
  StockTransferRecallResult,
  StockVoucherCancelResult,
  StockVoucherDeleteResult,
  StockVoucherLineProblem,
  StockVoucherListResult,
  StockVoucherPayload,
  StockVoucherSuccessResponse,
  StockVoucherTypeRules,
} from '../stock-voucher/types/stock-voucher.types';
import { StockTransferService } from './stock-transfer.service';
import { SaveStockTransferDto } from './dto/save-stock-transfer.dto';
import {
  GetStockTransferQueryDto,
  StockTransferRefQueryDto,
} from './dto/list-stock-transfer-query.dto';
import {
  CancelStockTransferDto,
  DespatchStockTransferDto,
  RecallStockTransferDto,
} from './dto/post-stock-transfer.dto';
import {
  GODOWN_TRANSFER_SCOPE_SQL,
  transferKindOf,
  type StockTransferDespatchResult,
  type StockTransitRow,
  type TransferKind,
} from './types/stock-transfer.types';
import {
  StockTransferCancelSuccessDto,
  StockTransferDeleteSuccessDto,
  StockTransferDespatchSuccessDto,
  StockTransferDocumentSuccessDto,
  StockTransferErrorResponseDto,
  StockTransferListSuccessDto,
  StockTransferLoadSuccessDto,
  StockTransferRecallSuccessDto,
  StockTransferValidateSuccessDto,
} from './dto/stock-transfer-response.dto';

/**
 * THE ROUTE PINS THE VOUCHER TYPE, as on every other screen over this engine.
 *
 * ONE RECORD SERVES BOTH FORMS. Form 3 (godown → godown) and form 4 (branch →
 * branch) are the same document with and without a `toBranchId`, and the ENGINE
 * chooses the shape. A second rule record for "branch transfer" would be a
 * second definition of the same thing, and the two would drift.
 *
 * The fields that say something the other screens do not:
 *
 *   postShape           TRANSFER_OUT, NOT SIMPLE. The engine writes the OUT
 *                       row and, same branch, the IN row as a pair — or the
 *                       transit rows and IN_TRANSIT for another branch. A
 *                       record that said SIMPLE would move stock out with
 *                       nothing recording that it is on a lorry.
 *   requiresLot         a transfer MOVES existing stock. The lot is never
 *                       re-resolved — the destination keeps the same slt_id,
 *                       so ageing does not reset. That is the point of the
 *                       rule, not a side effect.
 *   zeroesLineCost      the cost is stamped by the engine and TRAVELS: what
 *                       the stock cost at the moment it left — the lot's own
 *                       cost for a tracked item, the branch's moving average
 *                       for plain stock (notes 92; defaultRateSource
 *                       AVG_COST). A typed rate is stripped.
 *                       See MUST-FIX 5.
 *   allowsToBranch      the only type that may leave the branch.
 *   allowsLoading       notes 153 — the Loading / Unloading boxes, and the
 *                       charges that post on despatch of a godown transfer.
 *   requiresFromGodown  both godowns, both mandatory (ck_svh_transfer_godowns).
 *   + requiresToGodown  svi_godown_id on the LINE is the source; the header's
 *                       to-godown is the destination.
 */
const TRANSFER_OUT_RULES: StockVoucherTypeRules = {
  voucherType: 'TRANSFER_OUT',
  typeCode: 'TRF',
  displayName: 'Stock transfer',
  requiresToGodown: true,
  requiresFromGodown: true,
  isInward: false,
  ledgerTxnTypes: ['TRANSFER_OUT'],
  quantityMode: 'QTY',
  requiresLot: true,
  zeroesLineCost: true,
  defaultRateSource: 'AVG_COST',
  // A transfer MOVES an opened holding; the "already opened this year" preflight
  // is an OPENING's rule and must not refuse it.
  allowsRepeatHolding: true,
  allowsCount: false,
  allowsToBranch: true,
  allowsLoading: true,
  postShape: 'TRANSFER_OUT',
  auditScreenName: 'Stock Transfer',
  statusDocType: TxnStatusDocType.STOCK_TRANSFER,
  refuseTypes: ['OPENING', 'PHYSICAL', 'TRANSFER_IN', 'REPACK_IN', 'REPACK_OUT'],
};

/**
 * Notes 153 E3 (as notes 151 #1 for menu 264) — every /stock/transfer route
 * is judged on the caller's public.user_menus row: 403 TRF_RIGHT_<RIGHT>, no
 * SUPER ADMIN bypass. Since BO-I07 (owner 13-12) on the menu of the screen
 * the document belongs to — menu 41 (Stock Transfer, shown as "Godown
 * Transfer") for a godown-to-godown transfer, menu 192 (Branch Outward) for
 * one that names another branch (transferKindOf: the engine's and grids
 * 183 / 184's own test). The save goes by the payload; every route naming a
 * stored document by its kind. The legacy list (GET without svhId) stays on
 * 41. The receipt routes (/stock/transfer/receive) go by Branch Inward (193),
 * their settle-short by Post on 192 — see StockTransferReceiveController.
 * Company and branch are not compared with the token's (memory
 * token-scope-is-home-company-and-device-branch).
 */
export const STOCK_TRANSFER_MENU_ID = 41;

/**
 * Notes 160 B — Branch Outward. The recall (CANCEL) since notes 160 B, and
 * since BO-I07 (owner 13-12) every route on a branch-to-branch transfer.
 */
export const BRANCH_OUTWARD_MENU_ID = 192;

/** BO-I07 — each kind's menu, and the noun its refusals use. */
const TRANSFER_SCREENS: Readonly<Record<TransferKind, { menuId: number; noun: string }>> = {
  GODOWN: { menuId: STOCK_TRANSFER_MENU_ID, noun: 'stock transfer' },
  BRANCH: { menuId: BRANCH_OUTWARD_MENU_ID, noun: 'branch outward' },
};

/**
 * NO @CacheTTL ANYWHERE. Every read here is a live balance, a live transit row
 * or a live document status. A cached inbound worklist tells a branch stock is
 * coming that it has already received.
 */
@ApiTags('Stock Transfer')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({
  type: HttpErrorResponseDto,
  description:
    'TRF_RIGHT_<RIGHT> (BO-I07): judged on menu 192 (Branch Outward) for a transfer that names another branch, menu 41 (Godown Transfer) otherwise; the recall always on 192.',
})
@Controller('stock/transfer')
@UseFilters(StockVoucherExceptionFilter)
export class StockTransferController {
  constructor(
    private readonly stockTransferService: StockTransferService,
    private readonly stockVoucherService: StockVoucherService,
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
  ) {}

  @Post()
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Create or update a stock transfer draft (godown → godown or branch → branch)',
    description:
      'One endpoint for both forms — omit toBranchId, or send this branch, for a godown-to-godown move. Every line names the lot it moves and the SOURCE godown; the destination is on the header. Never send a cost: the engine stamps it and it travels with the stock. BO-G06: header.expectedOn earlier than header.docDate is 422 STOCK_TRANSFER_EXPECTED_BEFORE_DOC_DATE, field `expectedOn`, params expectedOn / docDate (dd/MM/yyyy); the same day is allowed. Rights (BO-I07): menu 192 when toBranchId names another branch, else 41; re-saving a draft as the other kind needs edit on both.',
  })
  @ApiCreatedResponse({ type: StockTransferDocumentSuccessDto })
  @ApiBadRequestResponse({ type: StockTransferErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: StockTransferErrorResponseDto })
  @ApiConflictResponse({ type: StockTransferErrorResponseDto })
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  async save(
    @Body() dto: SaveStockTransferDto,
  ): Promise<StockVoucherSuccessResponse<StockVoucherPayload>> {
    // BO-I07: judged on the screen the payload is — another branch named =
    // Branch Outward (192), else Godown Transfer (41).
    const { header } = dto;
    const kind = transferKindOf(header.toBranchId, header.branchId);
    await this.requireRight(kind, header.svhId ? 'edit' : 'create', (noun) => `save a ${noun}`);
    if (header.svhId) {
      // A draft re-saved as the other kind is changed on both screens.
      const stored = await this.stockTransferService.documentKind(
        header.svhId,
        header.accYear,
        header.companyId,
        header.branchId,
      );
      if (stored !== null && stored !== kind) {
        await this.requireRight(stored, 'edit', (noun) => `save a ${noun}`);
      }
    }
    if (header.post === true || header.status === 'POSTED') {
      await this.requireRight(kind, 'post', (noun) => `despatch a ${noun}`);
    }
    const data = await this.stockTransferService.save(TRANSFER_OUT_RULES, dto);
    return {
      success: true,
      message: dto.header.svhId
        ? 'Stock transfer updated successfully'
        : 'Stock transfer created successfully',
      data,
    };
  }

  @Get()
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'List stock transfers, or load one with its transit rows when svhId is given',
    description:
      'The status filter offers all five: an inter-branch despatch is IN_TRANSIT, never POSTED, so filtering to POSTED hides every transfer on a lorry. Loading one returns its transit rows so the sender can see what has been received against each line.',
  })
  // Two shapes on one route, as the Qt screen sends the same query object
  // either way. The list is the default; svhId switches it to the document.
  @ApiOkResponse({ type: StockTransferListSuccessDto })
  @ApiExtraModels(StockTransferLoadSuccessDto)
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  async listOrLoad(
    @Query() query: GetStockTransferQueryDto,
  ): Promise<
    StockVoucherSuccessResponse<
      (StockVoucherPayload & { transit: StockTransitRow[] }) | StockVoucherListResult
    >
  > {
    if (query.svhId) {
      await this.requireRightOnDocument(query, query.svhId, 'view', (noun) => `view ${noun}s`);
      const data = await this.stockTransferService.getOne(
        TRANSFER_OUT_RULES,
        query.svhId,
        query.accYear,
        query.companyId,
        query.branchId,
      );
      return { success: true, message: 'Stock transfer fetched successfully', data };
    }
    // The legacy list (the screens list through grids 183 / 184): judged on
    // menu 41, so it lists godown transfers only (review NIT 3) — a branch
    // outward is 192's to show.
    await this.requireRight('GODOWN', 'view', (noun) => `view ${noun}s`);
    const data = await this.stockVoucherService.list(
      TRANSFER_OUT_RULES,
      query,
      GODOWN_TRANSFER_SCOPE_SQL,
    );
    return { success: true, message: 'Stock transfer list fetched successfully', data };
  }

  @Get('validate')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Preflight one transfer, line by line',
    description:
      'Advisory: another till can move the same holding between this call and the despatch.',
  })
  @ApiOkResponse({ type: StockTransferValidateSuccessDto })
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  async validate(
    @Query() query: StockTransferRefQueryDto,
  ): Promise<StockVoucherSuccessResponse<StockVoucherLineProblem[]>> {
    await this.requireRightOnDocument(query, query.svhId, 'view', (noun) => `validate a ${noun}`);
    const data = await this.stockVoucherService.validate(
      TRANSFER_OUT_RULES,
      query.svhId,
      query.accYear,
      query.companyId,
      query.branchId,
    );
    const failing = data.filter((row) => row.problem !== null).length;
    return {
      success: true,
      message: failing
        ? `${failing} of ${data.length} lines have problems`
        : `All ${data.length} lines are clean`,
      data,
    };
  }

  @Post('despatch')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Despatch the transfer',
    description:
      'The engine chooses the shape. A same-branch transfer writes the OUT and IN ledger rows as a pair and ends POSTED; an inter-branch despatch writes the OUT row plus one stock_transit row per line and ends IN_TRANSIT. The response says which happened — read from the row, not from the request. LR, vehicle and expected date are written to the transit rows in the same transaction. BO-G06: an expectedOn earlier than the stored document date is 422 STOCK_TRANSFER_EXPECTED_BEFORE_DOC_DATE, field `expectedOn`, params expectedOn / docDate (dd/MM/yyyy), nothing posted; the same day is allowed. Rights (BO-I07): POST on menu 192 for a branch-to-branch transfer, else 41.',
  })
  @ApiOkResponse({ type: StockTransferDespatchSuccessDto })
  @ApiUnprocessableEntityResponse({ type: StockTransferErrorResponseDto })
  @ApiConflictResponse({ type: StockTransferErrorResponseDto })
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  async despatch(
    @Body() dto: DespatchStockTransferDto,
  ): Promise<StockVoucherSuccessResponse<StockTransferDespatchResult>> {
    await this.requireRightOnDocument(dto, dto.svhId, 'post', (noun) => `despatch a ${noun}`);
    const data = await this.stockTransferService.despatch(TRANSFER_OUT_RULES, dto);
    return {
      success: true,
      message: data.sameBranch
        ? `Stock moved between godowns — ${data.ledgerRows} ledger rows, transfer POSTED`
        : `Transfer despatched — ${data.transitRows} lines in transit`,
      data,
    };
  }

  @Post('cancel')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Cancel a same-branch POSTED transfer — reversal rows, never a delete',
    description:
      "Only a same-branch transfer can be cancelled. An IN_TRANSIT or RECEIVED despatch is refused with 409 — goods that left cannot be cancelled on paper; the fix is to receive them and transfer them back, or to short-settle what never arrived.",
  })
  @ApiOkResponse({ type: StockTransferCancelSuccessDto })
  @ApiConflictResponse({ type: StockTransferErrorResponseDto })
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  async cancel(
    @Body() dto: CancelStockTransferDto,
  ): Promise<StockVoucherSuccessResponse<StockVoucherCancelResult>> {
    await this.requireRightOnDocument(dto, dto.svhId, 'cancel', (noun) => `cancel a ${noun}`);
    const data = await this.stockVoucherService.cancel(
      TRANSFER_OUT_RULES,
      dto.svhId,
      dto.accYear,
      dto.reason,
      dto.companyId,
      dto.branchId,
      dto.userId,
    );
    return {
      success: true,
      message: `Stock transfer cancelled — ${data.rowsReversed} reversal rows`,
      data,
    };
  }

  @Post('recall')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Recall a branch despatch that nobody received (notes 160 B)',
    description:
      'For a lorry that never left, or came straight back. Allowed only while the despatch is IN_TRANSIT and untouched: every transit row with nothing received and nothing damaged, and no receipt against it — a DRAFT one included (409 STOCK_TRANSFER_RECALL_RECEIVED otherwise). Reverses the OUT ledger rows (the stock is back in the From godown at the same lot and cost), closes the transit rows (CANCELLED — /stock/transfer/receive/inbound stops listing it at once), reverses the loading voucher, and sets the despatch CANCELLED with the reason on its trail. Rights: menu 192 (Branch Outward), CANCEL.',
  })
  @ApiOkResponse({ type: StockTransferRecallSuccessDto })
  @ApiConflictResponse({ type: StockTransferErrorResponseDto })
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: StockTransferErrorResponseDto })
  async recall(
    @Body() dto: RecallStockTransferDto,
  ): Promise<StockVoucherSuccessResponse<StockTransferRecallResult>> {
    await assertMenuRight(this.prisma, {
      userId: this.requestContext.getUserId(),
      menuId: BRANCH_OUTWARD_MENU_ID,
      right: 'cancel',
      codePrefix: 'TRF',
      action: 'recall a branch despatch',
    });
    const data = await this.stockVoucherService.recall(
      TRANSFER_OUT_RULES,
      dto.svhId,
      dto.accYear,
      dto.reason,
      dto.companyId,
      dto.branchId,
      dto.userId,
    );
    return {
      success: true,
      message: `${data.header.refno} recalled — ${data.rowsReversed} reversal rows, ${data.transitRowsClosed} transit rows closed`,
      data,
    };
  }

  @Delete()
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Soft delete a DRAFT transfer',
    description:
      'Drafts are DELETED, never cancelled. The cancel guard refuses cancelling any linked TRANSFER_IN, a draft one included, and the link is mandatory on all of them.',
  })
  @ApiOkResponse({ type: StockTransferDeleteSuccessDto })
  @ApiConflictResponse({ type: StockTransferErrorResponseDto })
  @ApiNotFoundResponse({ type: StockTransferErrorResponseDto })
  async remove(
    @Query() query: StockTransferRefQueryDto,
  ): Promise<StockVoucherSuccessResponse<StockVoucherDeleteResult>> {
    await this.requireRightOnDocument(query, query.svhId, 'delete', (noun) => `delete a ${noun} draft`);
    const data = await this.stockVoucherService.softDelete(
      TRANSFER_OUT_RULES,
      query.svhId,
      query.accYear,
      query.companyId,
      query.branchId,
    );
    return { success: true, message: 'Stock transfer deleted successfully', data };
  }

  /**
   * Notes 153 E3 / BO-I07 — the caller's `user_menus` row for the menu of the
   * screen this kind of transfer belongs to, one right per route. 403
   * TRF_RIGHT_<RIGHT> naming that menu.
   *
   * `kind` null — no TRANSFER_OUT with that id here: the right on EITHER menu
   * lets the route run on to its own 404; neither is the 403 naming menu 41,
   * as before BO-I07.
   */
  private async requireRight(
    kind: TransferKind | null,
    right: MenuRight,
    action: (noun: string) => string,
  ): Promise<void> {
    const userId = this.requestContext.getUserId();
    if (kind === null && userId) {
      for (const screen of Object.values(TRANSFER_SCREENS)) {
        if ((await loadRights(this.prisma, userId, screen.menuId))[right]) {
          return;
        }
      }
    }
    const screen = TRANSFER_SCREENS[kind ?? 'GODOWN'];
    await assertMenuRight(this.prisma, {
      userId,
      menuId: screen.menuId,
      right,
      codePrefix: 'TRF',
      action: action(screen.noun),
    });
  }

  /** BO-I07 — a route naming a stored transfer is judged on its kind's menu. */
  private async requireRightOnDocument(
    scope: { accYear: string; companyId: string; branchId: string },
    svhId: string,
    right: MenuRight,
    action: (noun: string) => string,
  ): Promise<void> {
    const kind = await this.stockTransferService.documentKind(
      svhId,
      scope.accYear,
      scope.companyId,
      scope.branchId,
    );
    await this.requireRight(kind, right, action);
  }
}

export { TRANSFER_OUT_RULES };
