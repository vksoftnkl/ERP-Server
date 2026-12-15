import { Body, Controller, Get, HttpCode, Post, Query, Res, Version } from '@nestjs/common';
import { CacheTTL } from '@nestjs/cache-manager';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiForbiddenResponse,
  ApiGoneResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { API_VERSION } from '../../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../../common/dto/http-error-response.dto';
import {
  PriceListExportDto,
  PriceListItemDto,
  PriceListOptionsDto,
  PriceListRowsDto,
  PriceListRunDto,
} from './dto/price-list-run.dto';
import {
  PriceListSendCustomersQueryDto,
  PriceListSentGetDto,
  PriceListSentQueryDto,
  PriceListSentRecordDto,
} from './dto/price-list-sent.dto';
import {
  PriceListTemplateDeleteDto,
  PriceListTemplateGetDto,
  PriceListTemplateRenameDto,
  PriceListTemplateSaveDto,
  PriceListTemplatesQueryDto,
} from './dto/price-list-template.dto';
import { PriceListSentService } from './price-list-sent.service';
import { PriceListTemplateService } from './price-list-template.service';
import { PriceListService } from './price-list.service';

const XLSX_CONTENT_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

const RUN_NOTE =
  'Reads the run kept by Show (no SQL beyond the rights row). A run lives 15 min idle (each read ' +
  'renews) and answers only its own user: anything else is 410 PRICE_LIST_RUN_EXPIRED — Show again.';

const RUN_REFUSALS =
  'PRICE_LIST_COMPANY_NOT_FOUND, _BRANCH_NOT_IN_COMPANY, _AS_ON_PAST, _VALID_UNTIL_BEFORE, ' +
  '_CHANGED_SINCE_FUTURE, _CUSTOMER_NOT_FOUND, _GODOWN_NOT_IN_BRANCH, _GROUP_NOT_FOUND, _BRAND_NOT_FOUND, ' +
  '_CATEGORY_NOT_FOUND, _NO_LEVEL, _LEVEL_NOT_ON, _TEXT_TOO_LONG, _TOO_MANY_ITEMS (in that order)';

/**
 * price-list — Reports › Price List, menu 317 (plan 2026-12-14 §5.2). Every
 * route checks VIEW on 317 first (403 PRICE_LIST_RIGHT_VIEW). No HTTP cache:
 * the answers depend on the caller's rights and on the run store.
 */
@ApiTags('Reports — Price List')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_RIGHT_VIEW (+ the route\'s own right)' })
@Controller('price-list')
export class PriceListController {
  constructor(
    private readonly service: PriceListService,
    private readonly templates: PriceListTemplateService,
    private readonly sent: PriceListSentService,
  ) {}

  @Get('options')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'The screen\'s choices: switched-on levels, godowns, today, FY, rights, defaults',
    description: 'Call when the screen opens and when the Company or Branch changes.',
  })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_COMPANY_NOT_FOUND, _BRANCH_NOT_IN_COMPANY' })
  async options(@Query() q: PriceListOptionsDto) {
    const data = await this.service.options(q);
    return { success: true, message: 'Price list options', data } as const;
  }

  @Post('run')
  @Version(API_VERSION)
  @HttpCode(200)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'Show: compute the list once, keep it, answer page 1',
    description:
      'head, levels, tiles (null when not asked), changedSinceFrom, groups, schemes (numbered), ' +
      'warnings[] (PRICE_LIST_NO_TICKED_ITEMS), one page of rows. Later pages / Find / tiles go to ' +
      '/rows with runId. Cost / Min only with OVERRIDE.',
  })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: RUN_REFUSALS })
  async run(@Body() dto: PriceListRunDto) {
    const data = await this.service.run(dto);
    return { success: true, message: `${data.total} product(s)`, data } as const;
  }

  @Get('rows')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({ summary: 'Another page / tile / Find of a run', description: RUN_NOTE })
  @ApiGoneResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_RUN_EXPIRED' })
  async rows(@Query() q: PriceListRowsDto) {
    const data = await this.service.rows(q);
    return { success: true, message: `${data.total} row(s)`, data } as const;
  }

  @Get('item')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'The selected product\'s pane: units with scheduled prices, offers, schemes, stock, paper lines',
    description: `Stock (godowns, open orders) is read now, for this one product. ${RUN_NOTE}`,
  })
  @ApiGoneResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_RUN_EXPIRED' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_ITEM_NOT_FOUND' })
  async item(@Query() q: PriceListItemDto) {
    const data = await this.service.item(q);
    return { success: true, message: 'Product detail', data } as const;
  }

  @Get('export')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'The run as an .xlsx (sheets "Price list" and "Schemes"). Needs EXPORT',
    description: `One row per product (per unit with Every unit); Cost / Min with OVERRIDE only. ${RUN_NOTE}`,
  })
  @ApiProduces(XLSX_CONTENT_TYPE)
  @ApiOkResponse({ description: 'The workbook bytes (attachment price-list-<company>-<asOn>.xlsx).' })
  @ApiGoneResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_RUN_EXPIRED' })
  async export(@Query() q: PriceListExportDto, @Res({ passthrough: true }) response: Response): Promise<void> {
    const file = await this.service.export(q);
    response.setHeader('Content-Type', XLSX_CONTENT_TYPE);
    response.setHeader('Content-Length', String(file.bytes.length));
    response.setHeader('Content-Disposition', `attachment; filename="${file.fileName}"`);
    response.setHeader('Cache-Control', 'no-store');
    response.end(file.bytes);
  }

  // ── templates ────────────────────────────────────────────────────────────

  @Get('templates')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({ summary: 'Grid 239 — the company\'s templates', description: 'data: { items[], meta{page, limit, total} }.' })
  async templateList(@Query() q: PriceListTemplatesQueryDto) {
    const data = await this.templates.list(q);
    return { success: true, message: `${data.meta.total} template(s)`, data } as const;
  }

  @Get('template/get')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({ summary: 'One template: name, opens-with, choices, saved by, modifiedOn (the stamp)' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NOT_FOUND' })
  async templateGet(@Query() q: PriceListTemplateGetDto) {
    const data = await this.templates.get(q);
    return { success: true, message: 'Template', data } as const;
  }

  @Post('template/save')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Save a template: CREATE when new, EDIT with templateId',
    description:
      '409 PRICE_LIST_TEMPLATE_NAME_TAKEN carries data.existingTemplateId / existingModifiedOn ' +
      '("Replace" resends with that id and stamp); 409 _TEMPLATE_CHANGED when expectedModifiedOn differs.',
  })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NAME_EMPTY, _NAME_TOO_LONG, _CHOICES_INVALID' })
  @ApiConflictResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NAME_TAKEN, _TEMPLATE_CHANGED' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NOT_FOUND' })
  async templateSave(@Body() dto: PriceListTemplateSaveDto) {
    const data = await this.templates.save(dto);
    return { success: true, message: 'Template saved', data } as const;
  }

  @Post('template/rename')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({ summary: 'Rename a template (EDIT)', description: '409 NAME_TAKEN here is the variant action=rename (no Replace).' })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NAME_EMPTY, _NAME_TOO_LONG' })
  @ApiConflictResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NAME_TAKEN, _TEMPLATE_CHANGED' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NOT_FOUND' })
  async templateRename(@Body() dto: PriceListTemplateRenameDto) {
    const data = await this.templates.rename(dto);
    return { success: true, message: 'Template renamed', data } as const;
  }

  @Post('template/delete')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({ summary: 'Delete a template (DELETE; soft delete)' })
  @ApiConflictResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_CHANGED' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_TEMPLATE_NOT_FOUND' })
  async templateDelete(@Body() dto: PriceListTemplateDeleteDto) {
    const data = await this.templates.remove(dto);
    return { success: true, message: 'Template deleted', data } as const;
  }

  // ── send / sent ──────────────────────────────────────────────────────────

  @Get('send/customers')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'Grid 240 — the Send popup\'s customers (number, language, STOP, level, last sent)',
    description:
      'VIEW + POST (Send; 403 PRICE_LIST_RIGHT_SEND). Filter by customerId / groupId / areaId; ' +
      'search = the grid\'s filter columns. data: { items[], meta }.',
  })
  async sendCustomers(@Query() q: PriceListSendCustomersQueryDto) {
    const data = await this.sent.customers(q);
    return { success: true, message: `${data.meta.total} customer(s)`, data } as const;
  }

  @Post('sent/record')
  @Version(API_VERSION)
  @HttpCode(200)
  @ApiOperation({
    summary: 'Record one send (POST on 317) after the chat opened',
    description: 'Choices, levels, units, paper, Tamil and row count are taken from the caller\'s run.',
  })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_SENT_NUMBER_INVALID' })
  @ApiUnprocessableEntityResponse({
    type: HttpErrorResponseDto,
    description:
      'PRICE_LIST_SENT_STOPPED, _CUSTOMER_NOT_FOUND (also inactive), _TEXT_TOO_LONG, _SENT_OTHER_CUSTOMER ' +
      '(the run was made for another customer; params.customer)',
  })
  @ApiGoneResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_RUN_EXPIRED' })
  async sentRecord(@Body() dto: PriceListSentRecordDto) {
    const data = await this.sent.record(dto);
    return { success: true, message: 'Sent list recorded', data } as const;
  }

  @Get('sent')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({ summary: 'Grid 238 — the Sent tab, newest first', description: 'data: { items[], meta{page, limit, total} }.' })
  async sentList(@Query() q: PriceListSentQueryDto) {
    const data = await this.sent.list(q);
    return { success: true, message: `${data.meta.total} sent list(s)`, data } as const;
  }

  @Get('sent/get')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({ summary: 'One Sent row\'s choices (Enter on a row re-runs them with As on = today)' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'PRICE_LIST_SENT_NOT_FOUND' })
  async sentGet(@Query() q: PriceListSentGetDto) {
    const data = await this.sent.get(q);
    return { success: true, message: 'Sent list', data } as const;
  }
}

