import { CacheTTL } from '@nestjs/cache-manager';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  ParseUUIDPipe,
  Post,
  Query,
  UseFilters,
  Version,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { API_VERSION } from '../../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../../common/dto/http-error-response.dto';
import { assertMenuRight, type MenuRight } from '../../../common/posting/rights';
import { RequestContextService } from '../../../common/request-context/request-context.service';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { CouponExceptionFilter } from './coupon-exception.filter';
import { CouponService } from './coupon.service';
import { BlockCouponsDto, CouponRangeDto, GiveCouponsDto } from './dto/coupon-numbers.dto';
import { SaveCouponDto } from './dto/save-coupon.dto';
import {
  CouponNumbersResult,
  CouponPayload,
  CouponSuccessResponse,
} from './types/coupon-api.types';

/** fixed.menu_master 326 "Coupons" (Sales > Offers). */
export const COUPON_MENU_ID = 326;

@ApiTags('Coupons')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@CacheTTL(1)
@Controller('coupons')
@UseFilters(CouponExceptionFilter)
export class CouponController {
  constructor(
    private readonly service: CouponService,
    private readonly prisma: PrismaService,
    private readonly ctx: RequestContextService,
  ) {}

  private async right(right: MenuRight, action: string): Promise<void> {
    await assertMenuRight(this.prisma, {
      userId: this.ctx.getUserId(),
      menuId: COUPON_MENU_ID,
      right,
      codePrefix: 'COUPON',
      action,
    });
  }

  @Post('create')
  @Version(API_VERSION)
  @ApiOperation({
    summary: 'Create or update a coupon with its rules (update when lcb_id is sent)',
  })
  async save(@Body() dto: SaveCouponDto): Promise<CouponSuccessResponse<CouponPayload>> {
    await this.right(dto.lcb_id ? 'edit' : 'create', 'save a coupon');
    return { success: true, message: 'Coupon saved', data: await this.service.save(dto) };
  }

  @Get('get')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'One coupon: its fields, its rules and the count of its numbers' })
  @ApiQuery({ name: 'lcb_id', schema: { type: 'string', format: 'uuid' } })
  async get(
    @Query('lcb_id', new ParseUUIDPipe()) lcbId: string,
  ): Promise<CouponSuccessResponse<CouponPayload>> {
    await this.right('view', 'open a coupon');
    return { success: true, message: 'Coupon fetched', data: await this.service.get(lcbId) };
  }

  @Get('seasons')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Season names already used by this company, newest first' })
  async seasons(): Promise<CouponSuccessResponse<string[]>> {
    await this.right('view', 'open coupons');
    return { success: true, message: 'Seasons fetched', data: await this.service.seasons() };
  }

  @Delete('delete')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Delete a coupon none of whose numbers were given' })
  @ApiQuery({ name: 'lcb_id', schema: { type: 'string', format: 'uuid' } })
  async remove(
    @Query('lcb_id', new ParseUUIDPipe()) lcbId: string,
  ): Promise<CouponSuccessResponse<{ lcb_id: string; deleted: true }>> {
    await this.right('delete', 'delete a coupon');
    return { success: true, message: 'Coupon deleted', data: await this.service.remove(lcbId) };
  }

  @Post('numbers/make')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Make numbers from - to. They do not work until they are given.' })
  async make(@Body() dto: CouponRangeDto): Promise<CouponSuccessResponse<CouponNumbersResult>> {
    await this.right('edit', 'make coupon numbers');
    return { success: true, message: 'Numbers made', data: await this.service.makeNumbers(dto) };
  }

  @Post('numbers/give')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Give numbers from - to, to a customer or by hand to anyone' })
  async give(@Body() dto: GiveCouponsDto): Promise<CouponSuccessResponse<CouponNumbersResult>> {
    await this.right('edit', 'give coupons');
    return { success: true, message: 'Coupons given', data: await this.service.giveNumbers(dto) };
  }

  @Post('numbers/block')
  @HttpCode(200)
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Block numbers from - to (lost or stolen)' })
  async block(@Body() dto: BlockCouponsDto): Promise<CouponSuccessResponse<CouponNumbersResult>> {
    await this.right('edit', 'block coupons');
    return {
      success: true,
      message: 'Coupons blocked',
      data: await this.service.blockNumbers(dto),
    };
  }
}
