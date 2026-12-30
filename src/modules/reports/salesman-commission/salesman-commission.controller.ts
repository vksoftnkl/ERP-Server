import { CacheTTL } from '@nestjs/cache-manager';
import { Body, Controller, Get, HttpCode, Post, Query, UseFilters, Version } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { SalesSuccessResponse } from 'src/common/types/module-api.types';
import { API_VERSION } from '../../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../../common/dto/http-error-response.dto';
import {
  ApproveSalesmanCommissionDto,
  CancelSalesmanCommissionDto,
  PostSalesmanCommissionDto,
  SalesmanCommissionAccountsDto,
  SalesmanCommissionDetailDto,
  SalesmanCommissionFilterDto,
  SalesmanCommissionLeftOutDto,
  SalesmanCommissionMonthDto,
  SalesmanCommissionSummaryDto,
} from './dto/salesman-commission.dto';
import { SalesmanCommissionAccountsService } from './salesman-commission.accounts.service';
import { SalesmanCommissionExceptionFilter } from './salesman-commission-exception.filter';
import { SalesmanCommissionService } from './salesman-commission.service';
import type {
  AccountsPayload,
  ApprovePayload,
  DetailPayload,
  ExportPayload,
  FilterPayload,
  LeftOutPayload,
  ShopsPayload,
  SummaryPayload,
} from './types/salesman-commission.types';

type Ok<T> = SalesSuccessResponse<T>;

/** reports/salesman-commission, menu 333. The service checks the rights: the paper asks it too. Nothing is cached. */
@ApiTags('Reports — Salesman Commission')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({
  type: HttpErrorResponseDto,
  description:
    'SMC_RIGHT_VIEW, SMC_RIGHT_POST, SMC_RIGHT_EXPORT, SMC_RIGHT_CREATE, SMC_RIGHT_CANCEL, SMC_HEAD_OFFICE_ONLY, SMC_OFFLINE, AUTH_BRANCH_NOT_ALLOWED',
})
@ApiBadRequestResponse({ type: HttpErrorResponseDto, description: 'SMC_COMPANY_REQUIRED' })
@Controller('reports/salesman-commission')
@UseFilters(SalesmanCommissionExceptionFilter)
export class SalesmanCommissionController {
  constructor(
    private readonly service: SalesmanCommissionService,
    private readonly inAccounts: SalesmanCommissionAccountsService,
  ) {}

  @Get('filters')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'Months with their state, branches, salesmen, and what the user may do',
  })
  async filters(@Query() q: SalesmanCommissionFilterDto): Promise<Ok<FilterPayload>> {
    return { success: true, message: 'Filters fetched', data: await this.service.filters(q) };
  }

  @Post('summary')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'The statement: salesmen, how each is worked out, what was left out' })
  async summary(@Body() q: SalesmanCommissionSummaryDto): Promise<Ok<SummaryPayload>> {
    const data = await this.service.summary(q);
    return { success: true, message: `${data.salesmen.length} salesman(s)`, data };
  }

  @Post('detail')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'The bills and returns behind one salesman' })
  async detail(@Body() q: SalesmanCommissionDetailDto): Promise<Ok<DetailPayload>> {
    const data = await this.service.detail(q);
    return { success: true, message: `${data.rows.length} row(s)`, data };
  }

  @Post('left-out')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Bills and lines that earned nothing, and why' })
  async leftOut(@Body() q: SalesmanCommissionLeftOutDto): Promise<Ok<LeftOutPayload>> {
    const data = await this.service.leftOut(q);
    return { success: true, message: `${data.rowCount} row(s)`, data };
  }

  @Post('shops')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'The approve window: the last bill and the last arrival of every shop' })
  async shops(@Body() q: SalesmanCommissionMonthDto): Promise<Ok<ShopsPayload>> {
    const data = await this.service.shops(q);
    return { success: true, message: `${data.shops.length} shop(s)`, data };
  }

  @Post('approve')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Freeze a month (head office). It cannot be undone.' })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'SMC_COMPANY_REQUIRED, SMC_SHOPS_UNCHECKED',
  })
  @ApiConflictResponse({
    type: HttpErrorResponseDto,
    description:
      'SMC_ALREADY_APPROVED, SMC_MONTH_OPEN, SMC_MONTH_ORDER, SMC_NO_BILLS, SMC_FIGURES_CHANGED (in that order)',
  })
  async approve(@Body() q: ApproveSalesmanCommissionDto): Promise<Ok<ApprovePayload>> {
    return { success: true, message: 'Month approved', data: await this.service.approve(q) };
  }

  @Post('accounts')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'The Accounts window: what an approved month still needs, or its entries and what is paid',
  })
  async accounts(@Body() q: SalesmanCommissionAccountsDto): Promise<Ok<AccountsPayload>> {
    const data = await this.inAccounts.view(q);
    return { success: true, message: `${data.rows.length} salesman(s)`, data };
  }

  @Post('post-accounts')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'One voucher and one open bill for each salesman to be paid (Create)' })
  @ApiConflictResponse({
    type: HttpErrorResponseDto,
    description:
      'SMC_NOT_APPROVED, SMC_OTHER_APPROVAL_POSTED, SMC_NOTHING_TO_PAY, SMC_ALREADY_POSTED (in that order)',
  })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description:
      'SMC_DATE_BEFORE_MONTH_END, or the date codes (TXN_DATE_*, TXN_YEAR_NOT_SET_UP, VCH_YEAR_CLOSED). Then everything missing at once: ' +
      'SMC_EXPENSE_LEDGER, SMC_SALESMAN_LEDGER, SMC_LEDGER_NOT_FIT, SMC_LEDGER_NOT_BILLWISE, SMC_TDS_NOT_DECIDED, SMC_TDS_NOT_READY. ' +
      'ACC_PARTY_OUT_OF_BALANCE when the bills of a ledger do not match it',
  })
  async postAccounts(@Body() q: PostSalesmanCommissionDto): Promise<Ok<AccountsPayload>> {
    const data = await this.inAccounts.post(q);
    return { success: true, message: 'Posted to accounts', data };
  }

  @Post('cancel-accounts')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: "Take one salesman's entry back out of accounts (Cancel)" })
  @ApiBadRequestResponse({
    type: HttpErrorResponseDto,
    description: 'SMC_COMPANY_REQUIRED, SMC_REASON_REQUIRED',
  })
  @ApiConflictResponse({
    type: HttpErrorResponseDto,
    description: 'SMC_NOT_POSTED, SMC_PAID_ALREADY',
  })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description: 'TXN_DATE_BOOKS_LOCKED, VCH_YEAR_CLOSED',
  })
  async cancelAccounts(@Body() q: CancelSalesmanCommissionDto): Promise<Ok<AccountsPayload>> {
    const data = await this.inAccounts.cancel(q);
    return { success: true, message: 'Entry cancelled', data };
  }

  @Post('export')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Statement, bills and left out list for Excel; needs View and Export' })
  async export(@Body() q: SalesmanCommissionSummaryDto): Promise<Ok<ExportPayload>> {
    const data = await this.service.export(q);
    return { success: true, message: `${data.bills.length} bill row(s)`, data };
  }
}
