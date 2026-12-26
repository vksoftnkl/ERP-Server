import { CacheTTL } from '@nestjs/cache-manager';
import {
  Body,
  Controller,
  Delete,
  Get,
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
import { SaveSalesmanCommSchemeDto } from './dto/save-salesman-comm-scheme.dto';
import { SalesmanCommSchemeExceptionFilter } from './salesman-comm-scheme-exception.filter';
import { SalesmanCommSchemeService } from './salesman-comm-scheme.service';
import type {
  SalesmanCommSchemePayload,
  SalesmanCommSchemeSaved,
  SalesmanCommSchemeSuccessResponse,
} from './types/salesman-comm-scheme-api.types';

/** fixed.menu_master 332 "Salesman Commission Schemes" (Sales Masters). */
export const SALESMAN_COMM_SCHEME_MENU_ID = 332;

@ApiTags('Salesman Commission Scheme')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@CacheTTL(1)
@Controller('salesman-commission-scheme')
@UseFilters(SalesmanCommSchemeExceptionFilter)
export class SalesmanCommSchemeController {
  constructor(
    private readonly service: SalesmanCommSchemeService,
    private readonly prisma: PrismaService,
    private readonly ctx: RequestContextService,
  ) {}

  private async right(right: MenuRight, action: string): Promise<void> {
    await assertMenuRight(this.prisma, {
      userId: this.ctx.getUserId(),
      menuId: SALESMAN_COMM_SCHEME_MENU_ID,
      right,
      codePrefix: 'SMC',
      action,
    });
  }

  @Post('create')
  @Version(API_VERSION)
  @ApiOperation({
    summary:
      'Create or update a whole scheme: header, salesmen, groups and rows (update with schemeId)',
  })
  async save(
    @Body() dto: SaveSalesmanCommSchemeDto,
  ): Promise<SalesmanCommSchemeSuccessResponse<SalesmanCommSchemeSaved>> {
    await this.right(dto.schemeId ? 'edit' : 'create', 'save a salesman commission scheme');
    return {
      success: true,
      message: 'Scheme saved',
      data: await this.service.save(dto),
    };
  }

  @Get('get')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'One scheme, with the names its tables show' })
  @ApiQuery({ name: 'schemeId', schema: { type: 'string', format: 'uuid' } })
  async get(
    @Query('schemeId', new ParseUUIDPipe()) schemeId: string,
  ): Promise<SalesmanCommSchemeSuccessResponse<SalesmanCommSchemePayload>> {
    await this.right('view', 'open a salesman commission scheme');
    return {
      success: true,
      message: 'Scheme fetched',
      data: await this.service.get(schemeId),
    };
  }

  @Delete('delete')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'Mark a scheme and its rows deleted' })
  @ApiQuery({ name: 'schemeId', schema: { type: 'string', format: 'uuid' } })
  async remove(
    @Query('schemeId', new ParseUUIDPipe()) schemeId: string,
  ): Promise<SalesmanCommSchemeSuccessResponse<{ schemeId: string; deleted: true }>> {
    await this.right('delete', 'delete a salesman commission scheme');
    return {
      success: true,
      message: 'Scheme deleted',
      data: await this.service.remove(schemeId),
    };
  }
}
