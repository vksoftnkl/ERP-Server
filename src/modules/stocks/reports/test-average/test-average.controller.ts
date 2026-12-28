import { Controller, Get, Query, Version } from '@nestjs/common';
import { CacheTTL } from '@nestjs/cache-manager';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse, ApiUnprocessableEntityResponse } from '@nestjs/swagger';
import { API_VERSION } from '../../../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../../../common/dto/http-error-response.dto';
import { MeatDayOptionsDto, MeatDayQueryDto } from '../meat-day/dto/meat-day-query.dto';
import { TestAverageService } from './test-average.service';
import type { TestAverageExport, TestAverageOptions, TestAveragePayload } from './types/test-average.types';

interface Ok<T> {
  success: true;
  message: string;
  data: T;
}

const REFUSALS = 'TEST_AVERAGE_RANGE_REVERSED, TEST_AVERAGE_RANGE_TOO_LONG, TEST_AVERAGE_BRANCH_NOT_IN_COMPANY, TEST_AVERAGE_NO_BIRD (in that order)';

/** stock/reports/test-average, menu 334. Read-only, no HTTP cache: the answer depends on the caller's rights and on the moment. */
@ApiTags('Stock Reports — Test Average')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'TEST_AVERAGE_RIGHT_VIEW' })
@Controller('stock/reports/test-average')
export class TestAverageController {
  constructor(private readonly service: TestAverageService) {}

  @Get('options')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({ summary: 'The live birds, the business day and the rights', description: 'Call when the screen opens and when the Branch changes. defaults = This month.' })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: 'TEST_AVERAGE_BRANCH_NOT_IN_COMPANY' })
  async options(@Query() q: MeatDayOptionsDto): Promise<Ok<TestAverageOptions>> {
    return { success: true, message: 'Test Average options', data: await this.service.options(q) };
  }

  @Get()
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'One line per business day and bird that had a test average, with each test',
    description: 'Posted papers only. Every % is worked out from the kg; totals.pct is the Meat Day Report’s totals.testKgPer100 of the same bird and dates.',
  })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: REFUSALS })
  async show(@Query() q: MeatDayQueryDto): Promise<Ok<TestAveragePayload>> {
    const data = await this.service.show(q);
    return { success: true, message: `${data.lines.length} line(s)`, data };
  }

  @Get('export')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({ summary: 'The same lines for Excel', description: 'Needs View and Export on menu 334.' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'TEST_AVERAGE_RIGHT_VIEW, TEST_AVERAGE_RIGHT_EXPORT' })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: REFUSALS })
  async export(@Query() q: MeatDayQueryDto): Promise<Ok<TestAverageExport>> {
    const data = await this.service.export(q);
    return { success: true, message: `${data.totalRows} row(s)`, data };
  }
}
