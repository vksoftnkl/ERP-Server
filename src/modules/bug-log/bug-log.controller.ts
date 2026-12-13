import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Query, UseFilters, Version } from '@nestjs/common';
import { CacheTTL } from '@nestjs/cache-manager';
import {
  ApiAcceptedResponse,
  ApiBadRequestResponse,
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
import { BugLogExceptionFilter } from './bug-log-exception.filter';
import { BugLogService } from './bug-log.service';
import {
  BugCheckLastRunSuccessDto,
  BugCheckRunSuccessDto,
  BugLogCloseDto,
  BugLogExportSuccessDto,
  BugLogIdParamDto,
  BugLogListQueryDto,
  BugLogListSuccessDto,
  BugLogRowSuccessDto,
} from './dto/bug-log.dto';

const SCOPE =
  '403 AUTH_COMPANY_NOT_ALLOWED when companyId is not the login\'s working company, ' +
  'AUTH_BRANCH_NOT_ALLOWED when branchId is not a live branch of it.';

/**
 * Bug Log (menu 311) — plan-bug-capture-2026-12-03 P2. Rights on menu 311 (user_menus, no SUPER
 * ADMIN bypass): VIEW the list / a row / the runs, CREATE Run checks now, EDIT Mark fixed, EXPORT
 * the Excel. Never cached: the rows move with every run and every server error.
 */
@ApiTags('Bug Log')
@ApiBearerAuth('access-token')
@UseFilters(BugLogExceptionFilter)
@CacheTTL(0)
@Controller('bug-log')
export class BugLogController {
  constructor(private readonly service: BugLogService) {}

  @Get()
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'The Bug Log list (grid 235), a page at a time. Menu 311 VIEW',
    description:
      'Runs grid 235 (MAIN LIST - BUG LOG) with every token bound (a filter left out = all) on the read-only ' +
      'pool. data: { items[] (grid 235 rows, its own column names), meta{page, limit, total}, counts{rows, open, ' +
      'fixed, errors, checks, broken} (over every row the filters match, for the footer "5 open · 2 errors · 3 ' +
      'checks") }. 403 BUG_RIGHT_VIEW. ' + SCOPE,
  })
  @ApiOkResponse({ type: BugLogListSuccessDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'BUG_RIGHT_VIEW, AUTH_COMPANY_NOT_ALLOWED, AUTH_BRANCH_NOT_ALLOWED' })
  async list(@Query() q: BugLogListQueryDto) {
    const data = await this.service.list(q);
    return { success: true as const, message: `${data.meta.total} row(s)`, data };
  }

  @Get('export')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Every row of the list (no paging) for Excel. Menu 311 VIEW + EXPORT',
    description:
      'The same filters as GET /bug-log (page / limit are ignored). data: { columns[{field, header, width, align, ' +
      'dataType}] (grid 235\'s visible columns, in order), items[] (all grid 235 columns), totalRows, truncated ' +
      '(more than 20,000 rows matched), counts }. The client writes the sheet. 403 BUG_RIGHT_VIEW / ' +
      'BUG_RIGHT_EXPORT. ' + SCOPE,
  })
  @ApiOkResponse({ type: BugLogExportSuccessDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'BUG_RIGHT_VIEW, BUG_RIGHT_EXPORT, AUTH_COMPANY_NOT_ALLOWED, AUTH_BRANCH_NOT_ALLOWED' })
  async export(@Query() q: BugLogListQueryDto) {
    const data = await this.service.export(q);
    return { success: true as const, message: `${data.totalRows} row(s)`, data };
  }

  @Get('runs/last')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'The Last run strip: the newest check run and the next nightly one. Menu 311 VIEW',
    description:
      'data: { run (null when none ever ran) {runId, trigger NIGHTLY|STARTUP|MANUAL, status RUNNING|DONE|FAILED, ' +
      'userId, userName, since, startedOn, startedOnText, endedOn, endedOnText, durationMs, rulesTotal, rulesDone, ' +
      'rulesBroken, hitsNew, hitsClosed, error}, running, scheduled, nextRunOn, nextRunOnText, serverRole }. ' +
      'Times: ISO instants + IST \'DD-MM-YYYY hh:mm AM\' text. 403 BUG_RIGHT_VIEW.',
  })
  @ApiOkResponse({ type: BugCheckLastRunSuccessDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'BUG_RIGHT_VIEW' })
  async lastRun() {
    const data = await this.service.lastRun();
    return {
      success: true as const,
      message: data.run ? `${data.run.trigger} run ${data.run.status}` : 'No check run yet',
      data,
    };
  }

  @Get('runs/:id')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'One check run (F9 progress: rulesDone / rulesTotal while RUNNING). Menu 311 VIEW',
    description: 'data: the run, as in GET /bug-log/runs/last. 404 BUG_NOT_FOUND. 403 BUG_RIGHT_VIEW.',
  })
  @ApiOkResponse({ type: BugCheckRunSuccessDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'BUG_RIGHT_VIEW' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'BUG_NOT_FOUND' })
  async run(@Param() p: BugLogIdParamDto) {
    const data = await this.service.getRun(p.id);
    return { success: true as const, message: `Run ${data.status}`, data };
  }

  @Post('runs')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Run checks now: every active rule over the whole current accounting year, in the background. Menu 311 CREATE',
    description:
      'Answers 202 at once with the RUNNING run (as GET /bug-log/runs/:id); poll that route for progress. ' +
      '409 BUG_RUN_BUSY while another run is going on (params.runId / params.startedOn name it). 422 ' +
      'BUG_LIVE_READ_ONLY on a LIVE server. 403 BUG_RIGHT_CREATE. No body.',
  })
  @ApiAcceptedResponse({ type: BugCheckRunSuccessDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'BUG_RIGHT_CREATE' })
  @ApiConflictResponse({ type: HttpErrorResponseDto, description: 'BUG_RUN_BUSY' })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: 'BUG_LIVE_READ_ONLY' })
  async startRun() {
    const data = await this.service.startRun();
    return { success: true as const, message: 'Check run started', data };
  }

  @Get(':id')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'One Bug Log row with its details (Copy details). Menu 311 VIEW',
    description:
      'data: { blId, kind, severity, code, message, status OPEN|CLOSED, menuId, route, docType, docId, docAccYear, ' +
      'docNo, companyId, branchId, branchName, userId, userName, deviceId, appVersion, source, details, timesSeen, ' +
      'firstSeenOn, firstSeenOnText, lastSeenOn, lastSeenOnText, closedOn, closedOnText, closedBy, closedByName, ' +
      'closeNote }. A row of another company is 404 BUG_NOT_FOUND. 403 BUG_RIGHT_VIEW, AUTH_COMPANY_NOT_ALLOWED.',
  })
  @ApiOkResponse({ type: BugLogRowSuccessDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'BUG_RIGHT_VIEW, AUTH_COMPANY_NOT_ALLOWED' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'BUG_NOT_FOUND' })
  async get(@Param() p: BugLogIdParamDto) {
    const data = await this.service.get(p.id);
    return { success: true as const, message: `${data.kind} ${data.code}`, data };
  }

  @Post(':id/close')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Mark fixed: close an ERROR row by hand. Menu 311 EDIT',
    description:
      'Body { note? (≤ 500) }. Stamps closedOn / closedBy / closeNote; a row already closed is answered as it is. ' +
      'data: the row, as GET /bug-log/:id. 422 BUG_CLOSE_NOT_ERROR for a CHECK / CHECK_BROKEN row (those close ' +
      'by themselves on the next run), BUG_LIVE_READ_ONLY on a LIVE server; 404 BUG_NOT_FOUND; 403 BUG_RIGHT_EDIT.',
  })
  @ApiOkResponse({ type: BugLogRowSuccessDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'BUG_RIGHT_EDIT, AUTH_COMPANY_NOT_ALLOWED' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'BUG_NOT_FOUND' })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: 'BUG_CLOSE_NOT_ERROR, BUG_LIVE_READ_ONLY' })
  async close(@Param() p: BugLogIdParamDto, @Body() dto: BugLogCloseDto) {
    const data = await this.service.close(p.id, dto);
    return { success: true as const, message: `${data.code} marked fixed`, data };
  }
}
