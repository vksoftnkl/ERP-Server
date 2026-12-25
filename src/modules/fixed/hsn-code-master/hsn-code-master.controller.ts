import { CacheTTL } from '@nestjs/cache-manager';
import { Body, Controller, Get, Post, Query, Version } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { HttpErrorResponseDto } from '../../../common/dto/http-error-response.dto';
import { GetHsnCodeMasterQueryDto } from './dto/get-hsn-code-master-query.dto';
import {
  HsnCodeMasterErrorResponseDto,
  HsnCodeMasterSuccessGetDto,
} from './dto/hsn-code-master-response.dto';
import { HsnCodeMasterService } from './hsn-code-master.service';
import {
  HsnCodeMasterGetMeta,
  HsnCodeMasterPayload,
  HsnCodeMasterSuccessResponse,
} from './types/hsn-code-master-api.types';
import { API_VERSION } from '../../../common/constants/api-version';

import { assertMenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { SaveHsnCodeMasterDto } from './dto/save-hsn-code-master.dto';

/** fixed.menu_master 326 "HSN Codes" (Stock Masters). */
export const HSN_CODE_MENU_ID = 326;

@ApiTags('HSN Code Master')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@CacheTTL(1)
@Controller('hsn-code-masters')
export class HsnCodeMasterController {
  constructor(
    private readonly hsnCodeMasterService: HsnCodeMasterService,
    private readonly prisma: PrismaService,
    private readonly ctx: RequestContextService,
  ) {}

  @Post('save')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'Add an HSN / SAC code, or change the description of one (the code itself never changes).',
  })
  async save(@Body() dto: SaveHsnCodeMasterDto) {
    await assertMenuRight(this.prisma, {
      userId: this.ctx.getUserId(),
      menuId: HSN_CODE_MENU_ID,
      right: dto.hsnId ? 'edit' : 'create',
      codePrefix: 'HSN',
      action: 'save an HSN code',
    });
    const data = await this.hsnCodeMasterService.save(dto);
    return { success: true, message: `HSN ${data.hsnCode} saved`, data };
  }

  @Get('get')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'Get HSN code records from fixed.hsn_master by hsnId/hsnCode or filters. Defaults to active records only.',
  })
  @ApiOkResponse({ type: HsnCodeMasterSuccessGetDto })
  @ApiBadRequestResponse({ type: HsnCodeMasterErrorResponseDto })
  @ApiNotFoundResponse({ type: HsnCodeMasterErrorResponseDto })
  async get(
    @Query() queryDto: GetHsnCodeMasterQueryDto,
  ): Promise<HsnCodeMasterSuccessResponse<HsnCodeMasterPayload[], HsnCodeMasterGetMeta>> {
    const result = await this.hsnCodeMasterService.get(queryDto);

    return {
      success: true,
      message:
        queryDto.hsnId !== undefined || Boolean(queryDto.hsnCode)
          ? 'HSN code fetched successfully'
          : 'HSN codes fetched successfully',
      data: result.items,
      meta: result.meta,
    };
  }
}
