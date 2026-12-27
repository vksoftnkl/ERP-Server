import { Body, Controller, Get, Post, Query, UseFilters, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { API_VERSION } from '../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../common/dto/http-error-response.dto';
import { StockVoucherExceptionFilter } from '../../modules/stocks/stock-voucher/stock-voucher-exception.filter';
import type { MobilePickBranch } from '../common/mobile-scope';
import { MobileMeatCountOpenQueryDto } from '../meat-count/dto/mobile-meat-count.dto';
import { MobileMortalitySaveDto } from './dto/mobile-mortality.dto';
import { MobileMortalityService, type MobileMortalityOpen, type MobileMortalitySaved } from './mobile-mortality.service';

/** /mobile/mortality (meat shop step 8b): the rights are Stock Adjustment's (menu 264). */
@ApiTags('Mobile · Mortality')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'ADJ_RIGHT_<RIGHT> on menu 264, or MOBILE_DEVICE_*' })
@Controller('mobile/mortality')
@UseFilters(StockVoucherExceptionFilter)
export class MobileMortalityController {
  constructor(private readonly service: MobileMortalityService) {}

  @Get('open')
  @Version(API_VERSION)
  @ApiOperation({ summary: "The birds, the reasons and today's entries; never a stock figure. Or the branches to pick from (branch null)" })
  async open(@Query() q: MobileMeatCountOpenQueryDto): Promise<{ success: true; message: string; data: MobileMortalityOpen | MobilePickBranch }> {
    return { success: true, message: 'Mortality opened', data: await this.service.open(q) };
  }

  @Post('save')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Write off dead birds, saved and posted (safe to resend: clientUuid)' })
  async save(@Body() dto: MobileMortalitySaveDto): Promise<{ success: true; message: string; data: MobileMortalitySaved }> {
    const data = await this.service.save(dto);
    return { success: true, message: `${data.refno} posted`, data };
  }
}
