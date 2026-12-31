import { CacheTTL } from '@nestjs/cache-manager';
import { Controller, Get, Query, UseFilters, Version } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { API_VERSION } from 'src/common/constants/api-version';
import { HttpErrorResponseDto } from 'src/common/dto/http-error-response.dto';
import { WaLogExportSuccessDto, WaLogQueryDto, WaLogSuccessDto } from '../dto/wa-log.dto';
import { WaExceptionFilter } from '../wa-exception.filter';
import { WaLogService } from '../wa-log.service';

const REFUSALS =
  "403 AUTH_COMPANY_NOT_ALLOWED when companyId is not the login's company, AUTH_BRANCH_NOT_ALLOWED when " +
  'branchId is not a live branch of it; 400 WA_LOG_DATES when from is after to.';

/** The WhatsApp Log (menu 309). Never cached: a row moves with every status Meta reports. */
@ApiTags('WhatsApp')
@ApiBearerAuth('access-token')
@CacheTTL(0)
@Controller('whatsapp/log')
@UseFilters(WaExceptionFilter)
export class WaLogController {
  constructor(private readonly log: WaLogService) {}

  @Get()
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'The WhatsApp Log (grid 222), a page at a time, newest first. Menu 309 VIEW',
    description: `totals and cost cover every row the filters and the search match, not one page. 403 WA_RIGHT_VIEW. ${REFUSALS}`,
  })
  @ApiOkResponse({ type: WaLogSuccessDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async list(@Query() q: WaLogQueryDto): Promise<WaLogSuccessDto> {
    const data = await this.log.list(q);
    return { success: true, message: `${data.meta.total} row(s)`, data };
  }

  @Get('export')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Every row of the filters for Excel, at most 20,000. Menu 309 VIEW + EXPORT',
    description: `page and limit are ignored. The client writes the file. 403 WA_RIGHT_VIEW / WA_RIGHT_EXPORT. ${REFUSALS}`,
  })
  @ApiOkResponse({ type: WaLogExportSuccessDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  async export(@Query() q: WaLogQueryDto): Promise<WaLogExportSuccessDto> {
    const data = await this.log.export(q);
    return { success: true, message: `${data.totalRows} row(s)`, data };
  }
}
