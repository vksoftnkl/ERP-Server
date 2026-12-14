import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  Query,
  UseFilters,
  Version,
} from '@nestjs/common';
import { CacheTTL } from '@nestjs/cache-manager';
import {
  ApiAcceptedResponse,
  ApiBadGatewayResponse,
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiTooManyRequestsResponse,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { API_VERSION } from 'src/common/constants/api-version';
import { HttpErrorResponseDto } from 'src/common/dto/http-error-response.dto';
import { AiAskService } from './ai-ask.service';
import { AiReportExceptionFilter } from './ai-report-exception.filter';
import { AiSavedReportService } from './ai-saved-report.service';
import {
  AiAskDto,
  AiAskGetQueryDto,
  AiAskIdDto,
  AiCatalogueQueryDto,
  AiListQueryDto,
  AiReportDeleteDto,
  AiReportRenameDto,
  AiReportRunDto,
  AiReportSaveDto,
  AiStatusQueryDto,
} from './dto/ai-report.dto';

const SCOPE =
  "403 AUTH_COMPANY_NOT_ALLOWED when companyId is not the login's working company, " +
  'AUTH_BRANCH_NOT_ALLOWED when branchId is not a live branch of it.';

/** Security review 13-12 (owner D1 / D2, finding 3). */
const NOT_SET_UP =
  '503 AIR_NOT_SET_UP (errors[0].setup: SERVER_ROLE = not a shop server, SERVER_ROLE=SITE not written; ' +
  "DB_LOGIN = no safe DATABASE_AI_URL login for the AI's SQL).";
const LOGIN_BRANCH =
  "With ai.branch_scope LOGIN_BRANCH: 403 AUTH_BRANCH_NOT_ALLOWED when branchId is not the login's own " +
  'branch (the counter in the token, else the checked X-Branch-Id), or the login has none.';
const BUSY =
  '503 AIR_AI_BUSY (errors[0].busy: DB = every AI query connection in use for 5 s; COMPANY = 2 runs of ' +
  'this company already running).';

const ANSWER_KEYS =
  'Answer: { askId, reportId, source AI|RERUN|SAVED, outcome ANSWER|CANNOT_ANSWER|NEED_DETAIL, title, counts, ' +
  'reply, sql (null when ai.show_query is off), columns[{field, header, type, align, total}], rows[{<field>: ' +
  'string|null}], rowCount, truncated, rowCap, totals{<field>: decimal string}, chart{type, labelField, ' +
  'valueField}|null, timing{aiMs, dbMs, totalMs}, askedOn, followUpOf, retried, servedBy, usage{companyToday, ' +
  'companyCap, userToday, userCap} }.';

/**
 * Ask NexERP (menu 315) — plan-ask-nexerp-2026-12-13 §4. Rights on menu 315 (user_menus, no SUPER
 * ADMIN bypass): VIEW opens it, runs saved reports and re-runs; CREATE asks and saves; EDIT renames;
 * DELETE deletes; EXPORT is the screen's. Never cached: every answer is per login and moves.
 */
@ApiTags('Ask NexERP')
@ApiBearerAuth('access-token')
@UseFilters(AiReportExceptionFilter)
@CacheTTL(0)
@Controller('ai-report')
export class AiReportController {
  constructor(
    private readonly asks: AiAskService,
    private readonly reports: AiSavedReportService,
  ) {}

  @Get('status')
  @Version(API_VERSION)
  @ApiOperation({
    summary: "Ask NexERP status: can this login ask now, today's usage, the rights. Menu 315 VIEW",
    description:
      'data: { state READY|OFF|NOT_SET_UP|OFFLINE|LIMIT, reasonCode (AIR_OFF, AIR_NOT_SET_UP, AIR_KEY_INVALID, ' +
      'AIR_OFFLINE, AIR_DAILY_LIMIT or null), model, effort, catalogueVersion, companyToday, companyCap, ' +
      'userToday, userCap, costTodayUsd, costCapUsd, canAsk, canSave, canRename, canDelete, canExport, showQuery, ' +
      'tryQuestions[], checkedOn }. OFFLINE = the AI service did not answer a probe (cached 60 s) or an ask ' +
      "lost the connection in the last 60 s. Closes this company's asks left RUNNING over 3 minutes " +
      '(FAILED AIR_AI_BUSY). NOT_SET_UP (reasonCode AIR_NOT_SET_UP) also when this is not a shop server ' +
      '(SERVER_ROLE=SITE), when DATABASE_AI_URL is unset or its login is unsafe, or when the AI service refuses ' +
      "this server's probe (400 / 404 / 422, e.g. a wrong AI_MODEL; filed in the Bug Log). The probe is " +
      'GET /v1/models/{model}: no tokens. canSave / canRename / canDelete are false off a shop server. ' +
      '403 AIR_RIGHT_VIEW. ' +
      SCOPE,
  })
  @ApiOkResponse({ description: 'Status' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async status(@Query() q: AiStatusQueryDto) {
    const data = await this.asks.status(q);
    return { success: true as const, message: 'Ask NexERP status', data };
  }

  @Post('ask')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Ask a question (202; poll ask/get). Menu 315 VIEW + CREATE',
    description:
      'Checks, then logs the ask RUNNING and answers 202 data: { askId, state "RUNNING", usage{companyToday, ' +
      'companyCap, userToday, userCap} } (usage counts this ask). The AI works in the background; poll ' +
      'GET ask/get. 422 AIR_OFF; 503 AIR_NOT_SET_UP (errors[0].setup SERVER_ROLE | AI_KEY | DB_LOGIN); ' +
      '429 AIR_DAILY_LIMIT (errors[0].scope COMPANY|USER|COST; a RUNNING ask counts US$ 0.10 against COST); ' +
      '409 AIR_ASK_RUNNING (data.askId = the running one); 400 AIR_QUESTION_EMPTY / AIR_QUESTION_TOO_LONG / ' +
      'VALIDATION_NO_CONTROL_CHARS; 404 AIR_FOLLOWUP_NOT_FOUND; 403 AIR_RIGHT_VIEW / AIR_RIGHT_CREATE. ' +
      LOGIN_BRANCH +
      ' ' +
      SCOPE,
  })
  @ApiAcceptedResponse({ description: '{ askId, state, usage }' })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  @ApiTooManyRequestsResponse({ type: HttpErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: HttpErrorResponseDto })
  async ask(@Body() dto: AiAskDto) {
    const data = await this.asks.ask(dto);
    return { success: true as const, message: 'Asking', data };
  }

  @Get('ask/get')
  @Version(API_VERSION)
  @SkipThrottle()
  @ApiOperation({
    summary: 'Poll an ask. Menu 315 VIEW (own ask)',
    description:
      'RUNNING: data { askId, state "RUNNING", elapsedMs }. DONE: data { askId, state "DONE", answer }. ' +
      ANSWER_KEYS +
      ' A FAILED ask answers its own refusal (HTTP status + errors[0].code) with data.askId: 503 AIR_OFFLINE / ' +
      'AIR_KEY_INVALID / AIR_ACCOUNT_LIMIT / AIR_AI_BUSY / AIR_NOT_SET_UP (setup AI_REQUEST: the AI service ' +
      "refused this server's request, filed in the Bug Log; or DB_LOGIN), 422 AIR_AI_DECLINED / AIR_QUERY_REFUSED / " +
      'AIR_QUERY_FAILED / AIR_QUERY_TOO_SLOW, 502 AIR_AI_ANSWER_BAD; a stopped one 409 AIR_STOPPED. ' +
      '404 AIR_ASK_NOT_FOUND. Not throttled. ' +
      SCOPE,
  })
  @ApiOkResponse({ description: 'RUNNING or DONE' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  @ApiBadGatewayResponse({ type: HttpErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: HttpErrorResponseDto })
  async get(@Query() q: AiAskGetQueryDto) {
    const data = await this.asks.get(q);
    return {
      success: true as const,
      message: data.state === 'DONE' ? 'Answered' : 'Still working',
      data,
    };
  }

  @Post('ask/stop')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Stop a running ask. Menu 315 VIEW + CREATE (own ask)',
    description:
      'data: { askId, state } — "STOPPED", or the state it already had (DONE / FAILED / STOPPED; no error). ' +
      '404 AIR_ASK_NOT_FOUND. ' +
      SCOPE,
  })
  @ApiOkResponse({ description: '{ askId, state }' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  async stop(@Body() dto: AiAskIdDto) {
    const data = await this.asks.stop(dto);
    return {
      success: true as const,
      message: data.state === 'STOPPED' ? 'Stopped' : 'Already finished',
      data,
    };
  }

  @Post('ask/rerun')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Run an answer again with fresh rows, no AI. Menu 315 VIEW (own ask)',
    description:
      'data: Answer (source "RERUN", askId = the new log row; not counted against the daily caps). ' +
      ANSWER_KEYS +
      ' 404 AIR_ASK_NOT_FOUND; 422 AIR_NOT_AN_ANSWER / AIR_REPORT_NEEDS_UPDATE / AIR_QUERY_FAILED / ' +
      'AIR_QUERY_TOO_SLOW (at most 12 s here). ' +
      NOT_SET_UP +
      ' ' +
      BUSY +
      ' ' +
      LOGIN_BRANCH +
      ' ' +
      SCOPE,
  })
  @ApiOkResponse({ description: 'Answer' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: HttpErrorResponseDto })
  async rerun(@Body() dto: AiAskIdDto) {
    const data = await this.asks.rerun(dto);
    return { success: true as const, message: 'Answered', data };
  }

  @Get('asks')
  @Version(API_VERSION)
  @ApiOperation({
    summary: "The login's recent questions (grid 236), a page at a time. Menu 315 VIEW",
    description:
      'data: { items[] (grid 236 rows: ask_id, question, kind, state, outcome, row_count, asked_on, ' +
      'asked_on_text), meta{page, limit, total} }. Newest first; search = the question. ' +
      SCOPE,
  })
  @ApiOkResponse({ description: 'Grid 236 page' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async asksList(@Query() q: AiListQueryDto) {
    const data = await this.reports.listAsks(q);
    return { success: true as const, message: 'Recent questions', data };
  }

  @Get('reports')
  @Version(API_VERSION)
  @ApiOperation({
    summary: "The company's saved reports (grid 237), a page at a time. Menu 315 VIEW",
    description:
      'data: { items[] (grid 237 rows: report_id, name, title, question, saved_by, saved_on, saved_on_text), ' +
      'meta{page, limit, total} }. By name; search = the name. ' +
      SCOPE,
  })
  @ApiOkResponse({ description: 'Grid 237 page' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async reportsList(@Query() q: AiListQueryDto) {
    const data = await this.reports.listReports(q);
    return { success: true as const, message: 'Saved reports', data };
  }

  @Post('report/save')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Save an answer as a report (company-wide). Menu 315 VIEW + CREATE',
    description:
      'data: { reportId, name }. The SQL, columns and chart are copied from the ask log. 404 AIR_ASK_NOT_FOUND; ' +
      '422 AIR_NOT_AN_ANSWER; 400 AIR_REPORT_NAME_EMPTY / AIR_REPORT_NAME_TOO_LONG; 409 AIR_REPORT_NAME_TAKEN ' +
      '(errors[0].params {reportId, name} = the other report; send confirmSameName: true to save anyway). ' +
      '503 AIR_NOT_SET_UP (setup SERVER_ROLE) off a shop server. ' +
      SCOPE,
  })
  @ApiCreatedResponse({ description: '{ reportId, name }' })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: HttpErrorResponseDto })
  async save(@Body() dto: AiReportSaveDto) {
    const data = await this.reports.save(dto);
    return { success: true as const, message: 'Report saved', data };
  }

  @Post('report/run')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Run a saved report, no AI. Menu 315 VIEW',
    description:
      'data: Answer (source "SAVED", reportId set, askId = the SAVED_RUN log row; not counted). ' +
      ANSWER_KEYS +
      ' 404 AIR_REPORT_NOT_FOUND; 422 AIR_REPORT_NEEDS_UPDATE / AIR_QUERY_FAILED / AIR_QUERY_TOO_SLOW. ' +
      NOT_SET_UP +
      ' ' +
      BUSY +
      ' ' +
      LOGIN_BRANCH +
      ' ' +
      SCOPE,
  })
  @ApiOkResponse({ description: 'Answer' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: HttpErrorResponseDto })
  async run(@Body() dto: AiReportRunDto) {
    const data = await this.reports.run(dto);
    return { success: true as const, message: 'Answered', data };
  }

  @Post('report/rename')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Rename a saved report. Menu 315 VIEW + EDIT',
    description:
      'data: { reportId, name }. 404 AIR_REPORT_NOT_FOUND; 400 AIR_REPORT_NAME_EMPTY / _TOO_LONG; ' +
      '409 AIR_REPORT_NAME_TAKEN (confirmSameName: true keeps it). 503 AIR_NOT_SET_UP (setup SERVER_ROLE) ' +
      'off a shop server. ' +
      SCOPE,
  })
  @ApiOkResponse({ description: '{ reportId, name }' })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: HttpErrorResponseDto })
  async rename(@Body() dto: AiReportRenameDto) {
    const data = await this.reports.rename(dto);
    return { success: true as const, message: 'Report renamed', data };
  }

  @Post('report/delete')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Delete a saved report (soft). Menu 315 VIEW + DELETE',
    description:
      'data: { reportId, deleted: true }. 404 AIR_REPORT_NOT_FOUND. 503 AIR_NOT_SET_UP (setup SERVER_ROLE) ' +
      'off a shop server. ' +
      SCOPE,
  })
  @ApiOkResponse({ description: '{ reportId, deleted }' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto })
  @ApiServiceUnavailableResponse({ type: HttpErrorResponseDto })
  async remove(@Body() dto: AiReportDeleteDto) {
    const data = await this.reports.remove(dto);
    return { success: true as const, message: 'Report deleted', data };
  }

  @Get('catalogue')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'What the AI can see (the report views and their columns). Menu 315 VIEW',
    description:
      'data: { version, views[{name, title, grain, columns[{name, meaning}]}] }. ' + SCOPE,
  })
  @ApiOkResponse({ description: 'Catalogue' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async catalogue(@Query() q: AiCatalogueQueryDto) {
    const data = await this.reports.catalogue(q);
    return { success: true as const, message: 'Catalogue', data };
  }
}
