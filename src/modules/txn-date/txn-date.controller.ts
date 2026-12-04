import { Controller, ForbiddenException, Get, Query, Version } from '@nestjs/common';
import { CacheTTL } from '@nestjs/cache-manager';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnprocessableEntityResponse,
} from '@nestjs/swagger';
import { API_VERSION } from '../../common/constants/api-version';
import { HttpErrorResponseDto } from '../../common/dto/http-error-response.dto';
import { RequestContextService } from '../../common/request-context/request-context.service';
import { buildErrorResponse } from '../../common/utils/module-shared.utils';
import { PrismaService } from '../../database/prisma/prisma.service';
import { AuthErrorCode } from '../auth/types/auth-error-codes';
import { ddmmyyyy } from './business-day';
import { TxnDateWindowQueryDto, TxnDateWindowSuccessDto } from './dto/date-window.dto';
import { TxnDateService } from './txn-date.service';
import type { TxnDateWindow } from './txn-date.types';

/** Txn date rule plan rev 2.1 §4.3 — the date window the screens offer (TD-03). */
@ApiTags('Transactions')
@ApiBearerAuth('access-token')
@Controller('txn')
export class TxnDateController {
  constructor(
    private readonly service: TxnDateService,
    private readonly prisma: PrismaService,
    private readonly requestContext: RequestContextService,
  ) {}

  @Get('date-window')
  @Version(API_VERSION)
  // No cache: it moves with the clock, the user's right and the company's lock.
  @CacheTTL(0)
  @ApiOperation({
    summary: 'The dates this user may give a document now, in this year',
    description:
      'Txn date rule TD-03. Logged in; no menu right. The company and branch are the request’s ' +
      '(the token’s, else X-Company-Id / X-Branch-Id); no branch = the company’s day cut-off. ' +
      '`businessToday` = (now in Asia/Kolkata) − till.day_cutoff. `maxDate` = min(today, year end); ' +
      '`minDate` = max(books begin, books lock + 1, [no tick → today], [tick + N → today − N]). ' +
      'Both null when the year is not OPEN or no day fits. `canChangeDate` = the tick AND minDate < maxDate. ' +
      '`minReason` names the floor (ties: the user’s own limit first). The server judges every save ' +
      'anyway; this only helps the screen.\n\n' +
      '422 `TXN_YEAR_NOT_SET_UP` (field accYear) when the company has no such year; 400 VALIDATION_* ' +
      'on a bad accYear; 403 `AUTH_COMPANY_NOT_ALLOWED` when the login works in no company.',
  })
  @ApiOkResponse({ type: TxnDateWindowSuccessDto })
  @ApiBadRequestResponse({ type: HttpErrorResponseDto })
  @ApiForbiddenResponse({ type: HttpErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: HttpErrorResponseDto })
  async window(
    @Query() q: TxnDateWindowQueryDto,
  ): Promise<{ success: true; message: string; data: TxnDateWindow }> {
    const companyId = this.requestContext.getCompanyId();
    if (!companyId) {
      const message =
        'This login works in no company (no home company, and none picked at login): ' +
        'it has no date window. Pick a company at login.';
      throw new ForbiddenException(
        buildErrorResponse('This login has no company', [
          { field: 'x-company-id', code: AuthErrorCode.COMPANY_NOT_ALLOWED, message },
        ]),
      );
    }
    const data = await this.service.window(this.prisma, {
      companyId,
      branchId: this.requestContext.getWorkBranchId(),
      accYear: q.accYear,
      userId: this.requestContext.getUserId(),
    });
    return {
      success: true,
      message:
        data.minDate && data.maxDate
          ? `Dates from ${ddmmyyyy(data.minDate)} to ${ddmmyyyy(data.maxDate)}`
          : `No date in ${data.accYear} can be given now`,
      data,
    };
  }
}
