import { Body, Controller, Post, UseFilters, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { API_VERSION } from '../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../common/dto/http-error-response.dto';
import { StockVoucherExceptionFilter } from '../../modules/stocks/stock-voucher/stock-voucher-exception.filter';
import { MobileYieldTestSaveDto } from './dto/mobile-yield-test.dto';
import { MobileYieldTestService, type MobileYieldTestSaved } from './mobile-yield-test.service';

/** /mobile/yield-test (meat shop step 8b): the rights are menu 43's. The last tests come with /mobile/cleaning/open. */
@ApiTags('Mobile · Test average')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'SCV_RIGHT_<RIGHT> on menu 43, or MOBILE_DEVICE_*' })
@Controller('mobile/yield-test')
@UseFilters(StockVoucherExceptionFilter)
export class MobileYieldTestController {
  constructor(private readonly service: MobileYieldTestService) {}

  @Post('save')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Save a test average: its Shop inward and its cleaning, both posted or neither (safe to resend: clientUuid)' })
  async save(@Body() dto: MobileYieldTestSaveDto): Promise<{ success: true; message: string; data: MobileYieldTestSaved }> {
    const data = await this.service.save(dto);
    return { success: true, message: `${[data.inwardRefno, data.refno].filter(Boolean).join(', ')} posted`, data };
  }
}
