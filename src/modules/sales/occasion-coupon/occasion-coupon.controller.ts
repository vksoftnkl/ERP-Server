import { CacheTTL } from '@nestjs/cache-manager';
import { Body, Controller, Get, HttpCode, Post, Query, UseFilters, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import type { SalesSuccessResponse } from 'src/common/types/module-api.types';
import { API_VERSION } from '../../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../../common/dto/http-error-response.dto';
import { assertMenuRight, type MenuRight, type MenuRights } from '../../../common/posting/rights';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { CouponExceptionFilter } from '../coupon/coupon-exception.filter';
import {
  OccasionDueQueryDto,
  PrepareOccasionCouponsDto,
  SaveOccasionSettingsDto,
  SendOccasionCouponsDto,
} from './occasion-coupon.dto';
import { OccasionCouponService } from './occasion-coupon.service';
import {
  OCCASION_COUPON_MENU_ID,
  type OccasionDue,
  type OccasionSettings,
  type PrepareResult,
  type SendResult,
} from './occasion-coupon.types';

@ApiTags('Birthday and Wedding Coupons')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@CacheTTL(1)
@Controller('occasion-coupons')
@UseFilters(CouponExceptionFilter)
export class OccasionCouponController {
  constructor(
    private readonly service: OccasionCouponService,
    private readonly prisma: PrismaService,
    private readonly ctx: RequestContextService,
  ) {}

  private right(right: MenuRight, action: string): Promise<MenuRights> {
    return assertMenuRight(this.prisma, {
      userId: this.ctx.getUserId(),
      menuId: OCCASION_COUPON_MENU_ID,
      right,
      codePrefix: 'OCC',
      action,
    });
  }

  @Get('settings')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'The "Set once" part, for the whole company' })
  async settings(): Promise<SalesSuccessResponse<OccasionSettings>> {
    await this.right('view', 'open birthday coupons');
    return { success: true, message: 'Settings fetched', data: await this.service.settings() };
  }

  @Post('settings/save')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Saves amounts, days and Used at in one go. Coupons already given stay as they are.',
  })
  async saveSettings(
    @Body() dto: SaveOccasionSettingsDto,
  ): Promise<SalesSuccessResponse<OccasionSettings>> {
    await this.right('edit', 'change birthday coupons');
    return { success: true, message: 'Settings saved', data: await this.service.saveSettings(dto) };
  }

  @Post('prepare')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'Gives the coupons the user confirmed (`toGive` of /due), for the whole company, or nothing.',
  })
  async prepare(
    @Body() dto: PrepareOccasionCouponsDto,
  ): Promise<SalesSuccessResponse<PrepareResult>> {
    await this.right('create', 'give birthday coupons');
    return { success: true, message: 'Coupons made', data: await this.service.prepare(dto.token) };
  }

  @Post('send')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'Sends given coupons on WhatsApp, at most 200. Answers at once; the messages go out behind it.',
  })
  async send(@Body() dto: SendOccasionCouponsDto): Promise<SalesSuccessResponse<SendResult>> {
    await this.right('create', 'send birthday coupons');
    const data = await this.service.send(dto.requestId, dto.couponIds);
    return { success: true, message: 'Messages started', data };
  }

  @Get('due')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'The tiles and the list of birthdays and wedding days around today' })
  async due(@Query() query: OccasionDueQueryDto): Promise<SalesSuccessResponse<OccasionDue>> {
    const { create } = await this.right('view', 'open birthday coupons');
    return {
      success: true,
      message: 'List fetched',
      data: await this.service.due(query.branchId ?? null, create),
    };
  }
}
