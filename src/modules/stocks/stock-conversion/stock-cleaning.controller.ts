import { Controller, Get, Query, UseFilters, Version } from '@nestjs/common';
import { ApiBearerAuth, ApiForbiddenResponse, ApiOperation, ApiTags, ApiUnauthorizedResponse } from '@nestjs/swagger';
import { API_VERSION } from 'src/common/constants/api-version';
import { HttpErrorResponseDto } from 'src/common/dto/http-error-response.dto';
import { assertMenuRight } from 'src/common/posting/rights';
import { RequestContextService } from 'src/common/request-context/request-context.service';
import { PrismaService } from 'src/database/prisma/prisma.service';
import { StockVoucherExceptionFilter } from '../stock-voucher/stock-voucher-exception.filter';
import { StockCleaningQueryDto } from './dto/save-stock-conversion.dto';
import { SCV_RIGHT_PREFIX, STOCK_CONVERSION_MENU_ID } from './stock-conversion.constants';
import { StockCleaningService, type CleaningDay, type CleaningSetup } from './stock-cleaning.service';

/** Meat shop step 4: the two reads of a cleaning entry. View on Stock Conversion (menu 43), as its own /get. */
@ApiTags('Stock Conversion')
@ApiBearerAuth('access-token')
@ApiUnauthorizedResponse({ type: HttpErrorResponseDto })
@ApiForbiddenResponse({ type: HttpErrorResponseDto, description: 'SCV_RIGHT_VIEW: View is not ticked on menu 43.' })
@Controller('stock/cleaning')
@UseFilters(StockVoucherExceptionFilter)
export class StockCleaningController {
  constructor(
    private readonly service: StockCleaningService,
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
  ) {}

  @Get('setup')
  @Version(API_VERSION)
  @ApiOperation({ summary: 'What a cleaning entry offers: the birds and their meat, the last kg a bird, stock, staff, godowns' })
  async setup(@Query() q: StockCleaningQueryDto): Promise<{ success: true; message: string; data: CleaningSetup }> {
    await this.requireView();
    return { success: true, message: 'Cleaning setup fetched', data: await this.service.setup(q) };
  }

  @Get('day')
  @Version(API_VERSION)
  @ApiOperation({ summary: "One day's cleanings at a branch, with totals per bird and per cleaner" })
  async day(@Query() q: StockCleaningQueryDto): Promise<{ success: true; message: string; data: CleaningDay }> {
    await this.requireView();
    return { success: true, message: 'Cleanings fetched', data: await this.service.day(q) };
  }

  private async requireView(): Promise<void> {
    await assertMenuRight(this.prisma, {
      userId: this.requestContext.getUserId(),
      menuId: STOCK_CONVERSION_MENU_ID,
      right: 'view',
      codePrefix: SCV_RIGHT_PREFIX,
      action: 'open the cleanings',
    });
  }
}
