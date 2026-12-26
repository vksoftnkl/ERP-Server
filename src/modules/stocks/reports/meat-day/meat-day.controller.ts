import { Controller, Get, Query, Version } from '@nestjs/common';
import { CacheTTL } from '@nestjs/cache-manager';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse, ApiUnprocessableEntityResponse } from '@nestjs/swagger';
import { API_VERSION } from '../../../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../../../common/dto/http-error-response.dto';
import { MeatDayLineDto, MeatDayOptionsDto, MeatDayQueryDto } from './dto/meat-day-query.dto';
import { MeatDayService } from './meat-day.service';
import type { MeatDayExport, MeatDayLinePayload, MeatDayOptions, MeatDayPayload } from './types/meat-day.types';

interface Ok<T> {
  success: true;
  message: string;
  data: T;
}

const REFUSALS = 'MEAT_DAY_RANGE_REVERSED, MEAT_DAY_RANGE_TOO_LONG, MEAT_DAY_BRANCH_NOT_IN_COMPANY, MEAT_DAY_NO_BIRD (in that order)';

/** stock/reports/meat-day, menu 327. Read-only, no HTTP cache: the answer depends on the caller's rights and on the moment. */
@ApiTags('Stock Reports — Meat Day Report')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'MEAT_DAY_RIGHT_VIEW' })
@Controller('stock/reports/meat-day')
export class MeatDayController {
  constructor(private readonly service: MeatDayService) {}

  @Get('options')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({ summary: 'The live birds, the business day, the shift times and the rights', description: 'Call when the screen opens and when the Branch changes.' })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: 'MEAT_DAY_BRANCH_NOT_IN_COMPANY' })
  async options(@Query() q: MeatDayOptionsDto): Promise<Ok<MeatDayOptions>> {
    return { success: true, message: 'Meat Day options', data: await this.service.options(q) };
  }

  @Get()
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({
    summary: 'One line per business day and shift: birds in numbers, meat in kg',
    description:
      'A shift ends at its last count, else at the set time. Should be, Counted and Short are in the books’ kg: goods billed but not yet given are off both sides. Shifts that have not begun are left out.',
  })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: REFUSALS })
  async show(@Query() q: MeatDayQueryDto): Promise<Ok<MeatDayPayload>> {
    const data = await this.service.show(q);
    return { success: true, message: `${data.lines.length} line(s)`, data };
  }

  @Get('line')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({ summary: 'One line in detail: hotels, who counted, what "other" is, late papers', description: 'line is null for a shift that has not begun.' })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: 'MEAT_DAY_BRANCH_NOT_IN_COMPANY, MEAT_DAY_NO_BIRD' })
  async line(@Query() q: MeatDayLineDto): Promise<Ok<MeatDayLinePayload>> {
    return { success: true, message: 'Meat Day line', data: await this.service.line(q) };
  }

  @Get('export')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({ summary: 'The same lines for Excel', description: 'Needs View and Export on menu 327.' })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'MEAT_DAY_RIGHT_VIEW, MEAT_DAY_RIGHT_EXPORT' })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto, description: REFUSALS })
  async export(@Query() q: MeatDayQueryDto): Promise<Ok<MeatDayExport>> {
    const data = await this.service.export(q);
    return { success: true, message: `${data.totalRows} row(s)`, data };
  }
}
