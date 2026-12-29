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
import { CouponPersonalService } from './coupon-personal.service';
import {
  MakeQuickCouponDto,
  QuickCouponDefaultsQueryDto,
  QuickCouponGetQueryDto,
  SendQuickCouponDto,
} from './quick-coupon.dto';
import { QuickCouponDefaults, QuickCouponPayload } from './quick-coupon.types';

/** fixed.menu_master 328 "Quick Coupon" (Sales > Offers). */
export const QUICK_COUPON_MENU_ID = 328;

@ApiTags('Quick Coupon')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@CacheTTL(1)
@Controller('quick-coupons')
@UseFilters(CouponExceptionFilter)
export class QuickCouponController {
  constructor(
    private readonly service: CouponPersonalService,
    private readonly prisma: PrismaService,
    private readonly ctx: RequestContextService,
  ) {}

  private right(right: MenuRight, action: string, codePrefix = 'QCPN'): Promise<MenuRights> {
    return assertMenuRight(this.prisma, {
      userId: this.ctx.getUserId(),
      menuId: QUICK_COUPON_MENU_ID,
      right,
      codePrefix,
      action,
    });
  }

  @Get('defaults')
  @Version(API_VERSION)
  @ApiOperation({ summary: "Start values, this user's limit, and the customer when one is chosen" })
  async defaults(
    @Query() query: QuickCouponDefaultsQueryDto,
  ): Promise<SalesSuccessResponse<QuickCouponDefaults>> {
    const may = await this.right('view', 'open quick coupons');
    const data = await this.service.defaults(query.custId ?? null, may);
    return { success: true, message: 'Defaults fetched', data };
  }

  @Post('make')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Make and give one coupon. The same couponId again answers the same coupon.',
  })
  async make(@Body() dto: MakeQuickCouponDto): Promise<SalesSuccessResponse<QuickCouponPayload>> {
    const { print } = await this.right('create', 'give quick coupons');
    const data = await this.service.makeQuick(dto, print);
    return { success: true, message: 'Coupon given', data };
  }

  @Get('get')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'One quick, birthday or wedding coupon with its message' })
  async get(
    @Query() query: QuickCouponGetQueryDto,
  ): Promise<SalesSuccessResponse<QuickCouponPayload>> {
    const { print } = await this.right('view', 'open quick coupons');
    const data = await this.service.get(query.couponId, query.messageKey, print);
    return { success: true, message: 'Coupon fetched', data };
  }

  /** The same right as sending a Sales Order: Print, on the menu of the screen. */
  @Post('send')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Send the coupon to its customer on WhatsApp. One coupon goes once.' })
  async send(@Body() dto: SendQuickCouponDto): Promise<SalesSuccessResponse<QuickCouponPayload>> {
    await this.right('print', 'send coupons on WhatsApp', 'WA');
    const data = await this.service.send(dto.couponId, dto.messageKey);
    return { success: true, message: 'WhatsApp message handled', data };
  }
}
