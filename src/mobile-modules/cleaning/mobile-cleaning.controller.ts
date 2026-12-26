import { Body, Controller, Get, Post, Query, UseFilters, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { API_VERSION } from '../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../common/dto/http-error-response.dto';
import { StockVoucherExceptionFilter } from '../../modules/stocks/stock-voucher/stock-voucher-exception.filter';
import type { MobilePickBranch } from '../common/mobile-scope';
import { MobileCleaningOpenQueryDto, MobileCleaningSaveDto } from './dto/mobile-cleaning.dto';
import { MobileCleaningService, type MobileCleaningOpen, type MobileCleaningSaved } from './mobile-cleaning.service';

type MobileSuccess<T> = { success: true; message: string; data: T };

/**
 * /mobile/cleaning: the shop app (meat shop step 4). Needs a token; the rights are menu 43's (Stock Conversion).
 * The stock filter, not the mobile one: the refusals are the stock conversion's and the stock engine's.
 */
@ApiTags('Mobile · Cleaning')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'SCV_RIGHT_<RIGHT> on menu 43, or MOBILE_DEVICE_*' })
@Controller('mobile/cleaning')
@UseFilters(StockVoucherExceptionFilter)
export class MobileCleaningController {
  constructor(private readonly service: MobileCleaningService) {}

  @Get('open')
  @Version(API_VERSION)
  @ApiOperation({ summary: "The phone's branch, its birds, staff and godowns, and today's cleanings, in one read; or the branches to pick from (branch null) when the login has none of its own" })
  async open(@Query() q: MobileCleaningOpenQueryDto): Promise<MobileSuccess<MobileCleaningOpen | MobilePickBranch>> {
    return { success: true, message: 'Cleaning opened', data: await this.service.open(q) };
  }

  @Post('save')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Save and post one cleaning (safe to resend: clientUuid)' })
  async save(@Body() dto: MobileCleaningSaveDto): Promise<MobileSuccess<MobileCleaningSaved>> {
    const data = await this.service.save(dto);
    return { success: true, message: `${data.refno} posted`, data };
  }
}
