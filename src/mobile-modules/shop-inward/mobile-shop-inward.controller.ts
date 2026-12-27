import { Body, Controller, Post, UseFilters, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { API_VERSION } from '../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../common/dto/http-error-response.dto';
import { StockVoucherExceptionFilter } from '../../modules/stocks/stock-voucher/stock-voucher-exception.filter';
import { MobileShopInwardSaveDto } from './dto/mobile-shop-inward.dto';
import { MobileShopInwardService, type MobileShopInwardSaved } from './mobile-shop-inward.service';

/** /mobile/shop-inward (meat shop step 8b): the rights are menu 43's. What the page shows comes with /mobile/cleaning/open. */
@ApiTags('Mobile · Shop inward')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'SCV_RIGHT_<RIGHT> on menu 43, or MOBILE_DEVICE_*' })
@Controller('mobile/shop-inward')
@UseFilters(StockVoucherExceptionFilter)
export class MobileShopInwardController {
  constructor(private readonly service: MobileShopInwardService) {}

  @Post('save')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Move live birds into the cutting item, or back to the store, saved and posted (safe to resend: clientUuid)' })
  async save(@Body() dto: MobileShopInwardSaveDto): Promise<{ success: true; message: string; data: MobileShopInwardSaved }> {
    const data = await this.service.save(dto);
    return { success: true, message: `${data.refno} posted`, data };
  }
}
