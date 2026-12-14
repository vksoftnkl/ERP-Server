import { ArgumentsHost, Catch, HttpException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { houseErrorCodeOf } from 'src/common/bug-capture/server-error-sink';
import { wordedResponse } from 'src/common/error-wording/error-wording';
import {
  ModuleExceptionFilter,
  type ModuleErrorDetail,
  type ModuleErrorResponse,
} from 'src/common/utils/module-shared.utils';
import {
  isAiReportError,
  isAirOutsideFailure,
  publicAirError,
  toAirHttpException,
} from './ai-report.errors';

/**
 * /ai-report/*: every refusal goes out coded, with its plain words (notes 119 / 120). An
 * AiReportError (thrown by the services, the clients, the guard and the runner) becomes the house
 * envelope here, without its reason (the guard's / Postgres's / the SDK's words stay in the log).
 *
 * An outside failure (AIR_OUTSIDE_FAILURES: AI offline / busy / key / account / unreadable /
 * declined, no key) is answered here the same way but NOT reported to the Bug Log (owner 13-12:
 * the Bug Log is for bugs; the ask log records these). Everything else — an unexpected 500
 * included — goes through the house filter, which reports any 5xx as before.
 */
@Catch()
export class AiReportExceptionFilter extends ModuleExceptionFilter<
  ModuleErrorDetail,
  ModuleErrorResponse
> {
  constructor() {
    super(
      /\b(companyId|branchId|askId|reportId|question|followUpOf|name|confirmSameName|page|limit|search)\b/,
    );
  }

  override catch(exception: unknown, host: ArgumentsHost): void {
    const ex = isAiReportError(exception)
      ? toAirHttpException(publicAirError(exception))
      : exception;
    if (ex instanceof HttpException && isAirOutsideFailure(houseErrorCodeOf(ex.getResponse()))) {
      const http = host.switchToHttp();
      wordedResponse(http.getResponse<Response>(), http.getRequest<Request>())
        .status(ex.getStatus())
        .json(ex.getResponse());
      return;
    }
    super.catch(ex, host);
  }
}
