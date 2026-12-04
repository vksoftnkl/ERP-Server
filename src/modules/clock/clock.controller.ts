import { Body, Controller, Get, Header, HttpCode, HttpStatus, Post, Version } from '@nestjs/common';
import { CacheTTL } from '@nestjs/cache-manager';
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { API_VERSION } from '../../common/constants/api-version';
import { Public } from '../../common/decorators/public.decorator';
import { HttpErrorResponseDto } from '../../common/dto/http-error-response.dto';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { istIso } from '../txn-date/business-day';
import { ClockService, type ClockResetResult } from './clock.service';
import { ClockResetDto, ClockResetSuccessDto, ClockTimeSuccessDto } from './dto/clock.dto';

/** Txn date rule plan rev 2.1 §4.2 / §4.3 — the server's clock (TD-09, TD-10). */
@ApiTags('Clock')
@Controller('clock')
export class ClockController {
  constructor(
    private readonly clock: ClockService,
    private readonly requestContext: RequestContextService,
  ) {}

  @Public()
  @Get('time')
  @Version(API_VERSION)
  @CacheTTL(0)
  @Header('Cache-Control', 'no-store')
  @ApiOperation({
    summary: "This server's time (public, no database)",
    description:
      'The internet time a shop server compares its own clock with at login (CLOCK_INTERNET_URL on the ' +
      'site points at the live API’s /clock/time). No token, no database read, never cached.',
  })
  @ApiOkResponse({ type: ClockTimeSuccessDto })
  time(): { success: true; message: string; data: { serverTime: string; epochMs: number } } {
    const now = Date.now();
    return { success: true, message: 'Server time', data: { serverTime: istIso(now), epochMs: now } };
  }

  @Post('reset')
  @Version(API_VERSION)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth('access-token')
  @ApiOperation({
    summary: 'Clear a "server clock went back" stop (SUPER ADMIN, with a reason)',
    description:
      'TD-09. Only a SUPER ADMIN (read from user_master, never from the token): 403 ' +
      '`CLOCK_RESET_NOT_SUPER_ADMIN`. The reason must be at least 10 letters: 422 ' +
      '`CLOCK_RESET_REASON_REQUIRED` (field reason). Sets the server clock mark to now (lowering it) and ' +
      'writes a MARK_RESET row to the clock log. On a LIVE-role server nothing changes and ' +
      '`markBefore` / `markAfter` are null.',
  })
  @ApiOkResponse({ type: ClockResetSuccessDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async reset(@Body() dto: ClockResetDto): Promise<{ success: true; message: string; data: ClockResetResult }> {
    const data = await this.clock.reset({ userId: this.requestContext.getUserId(), reason: dto.reason });
    return {
      success: true,
      message: data.markAfter ? 'Clock stop cleared' : 'Nothing to clear on this server',
      data,
    };
  }
}
