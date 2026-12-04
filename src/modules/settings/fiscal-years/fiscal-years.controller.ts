import { Body, Controller, HttpCode, HttpStatus, Post, Version } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { API_VERSION } from '../../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../../common/dto/http-error-response.dto';
import { StartNextYearDto, StartedYearSuccessDto } from './dto/start-next-year.dto';
import { FiscalYearsService, type StartedYear } from './fiscal-years.service';

/** Txn date rule plan rev 2.1 §4.3 — Start New Year (menu 312, TD-12). */
@ApiTags('Fiscal Years')
@ApiBearerAuth('access-token')
@Controller('fiscal-years')
export class FiscalYearsController {
  constructor(private readonly service: FiscalYearsService) {}

  @Post('start-next')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({
    summary: 'Start the company’s next accounting year (menu 312 Start New Year)',
    description:
      'The year after the latest one (`fy_end_date` + 1 … one year on), OPEN, books beginning on its ' +
      'first day, id = UUID v5 of (company, year name). Allowed from its first business day (01/04 after ' +
      'the till cut-off). `fy_is_current` is never moved: the screens pick the default year by date. A ' +
      'soft-deleted row of that year (same v5 id) is revived as a fresh start. The year’s partitions are ' +
      'made right after the commit, in their own statement (a failure there is logged; the year stands).\n\n' +
      '403 `FY_START_RIGHT` without CREATE on menu 312 (Company edit is not enough); 403 ' +
      '`AUTH_COMPANY_NOT_ALLOWED` for another company; 422 `FY_START_TOO_EARLY` (params accYear, ' +
      'beginDate); 409 `FY_NEXT_EXISTS` (params accYear) when the year is already there, also on a race ' +
      '(its partitions are still ensured); 409 `FY_START_ON_LIVE` on a LIVE-role server.',
  })
  @ApiCreatedResponse({ type: StartedYearSuccessDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  @ApiConflictResponse({ type: HttpErrorResponseDto })
  async startNext(
    @Body() dto: StartNextYearDto,
  ): Promise<{ success: true; message: string; data: StartedYear }> {
    const data = await this.service.startNext(dto.companyId);
    return { success: true, message: `${data.fyYearName} started`, data };
  }
}
