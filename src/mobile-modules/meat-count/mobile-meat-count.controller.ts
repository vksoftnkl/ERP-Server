import { Body, Controller, Get, Post, Query, UseFilters, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { API_VERSION } from '../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../common/dto/http-error-response.dto';
import { StockVoucherExceptionFilter } from '../../modules/stocks/stock-voucher/stock-voucher-exception.filter';
import type { MobilePickBranch } from '../common/mobile-scope';
import { MobileMeatCountOpenQueryDto, MobileMeatCountSaveDto } from './dto/mobile-meat-count.dto';
import { MobileMeatCountService, type MobileMeatCountOpen, type MobileMeatCountSaved } from './mobile-meat-count.service';

type MobileSuccess<T> = { success: true; message: string; data: T };

/**
 * /mobile/meat-count: the shop app (meat shop step 6). Needs a token; the rights are Physical Stock's (menu 45), and Stock
 * Adjustment's (264) for dead birds. The stock filter, as /mobile/cleaning: the refusals are the stock engine's.
 */
@ApiTags('Mobile · Meat count')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'PHY_RIGHT_<RIGHT> on menu 45, ADJ_RIGHT_<RIGHT> on menu 264, or MOBILE_DEVICE_*' })
@Controller('mobile/meat-count')
@UseFilters(StockVoucherExceptionFilter)
export class MobileMeatCountController {
  constructor(private readonly service: MobileMeatCountService) {}

  @Get('open')
  @Version(API_VERSION)
  @ApiOperation({ summary: "The birds and meat to count, the godowns and today's counts; never a stock figure. Or the branches to pick from (branch null)" })
  async open(@Query() q: MobileMeatCountOpenQueryDto): Promise<MobileSuccess<MobileMeatCountOpen | MobilePickBranch>> {
    return { success: true, message: 'Meat count opened', data: await this.service.open(q) };
  }

  @Post('save')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Save and post one count with its dead birds, and only then tell what it should have been (safe to resend: clientUuid)' })
  async save(@Body() dto: MobileMeatCountSaveDto): Promise<MobileSuccess<MobileMeatCountSaved>> {
    const data = await this.service.save(dto);
    return { success: true, message: `${[data.refno, ...data.deadRefnos].filter(Boolean).join(', ')} posted`, data };
  }
}
