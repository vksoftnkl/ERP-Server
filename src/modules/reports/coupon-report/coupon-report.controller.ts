import { CacheTTL } from '@nestjs/cache-manager';
import { Body, Controller, Get, HttpCode, Post, Version } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { API_VERSION } from '../../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../../common/dto/http-error-response.dto';
import { CouponReportService } from './coupon-report.service';
import { CouponReportDetailDto, CouponReportSummaryDto } from './dto/coupon-report.dto';
import type { DetailPayload, FilterPayload, SummaryPayload } from './types/coupon-report.types';

interface Ok<T> {
  success: true;
  message: string;
  data: T;
}

@ApiTags('Reports — Coupon Report')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({
  type: HttpErrorResponseDto,
  description: 'CPNREP_RIGHT_VIEW, CPNREP_RIGHT_EXPORT, AUTH_BRANCH_NOT_ALLOWED',
})
@ApiBadRequestResponse({
  type: HttpErrorResponseDto,
  description: 'CPNREP_DATES, COUPON_COMPANY_REQUIRED',
})
@Controller('reports/coupon-report')
export class CouponReportController {
  constructor(private readonly service: CouponReportService) {}

  @Get('seasons')
  @Version(API_VERSION)
  @CacheTTL(0)
  @ApiOperation({ summary: 'The filter row: seasons, and the branches this user may see' })
  async seasons(): Promise<Ok<FilterPayload>> {
    return { success: true, message: 'Seasons fetched', data: await this.service.filters() };
  }

  @Post('summary')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'The tiles and one row per coupon' })
  async summary(@Body() q: CouponReportSummaryDto): Promise<Ok<SummaryPayload>> {
    const data = await this.service.summary(q);
    return { success: true, message: `${data.rows.length} coupon(s)`, data };
  }

  @Post('detail')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'One coupon row: gain, branches, new or returning customers, bills' })
  @ApiNotFoundResponse({ type: HttpErrorResponseDto, description: 'COUPON_NOT_FOUND' })
  async detail(@Body() q: CouponReportDetailDto): Promise<Ok<DetailPayload>> {
    const data = await this.service.detail(q);
    return { success: true, message: `${data.billCount} bill(s)`, data };
  }
}
