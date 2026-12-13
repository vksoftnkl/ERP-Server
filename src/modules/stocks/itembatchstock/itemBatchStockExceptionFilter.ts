import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus } from '@nestjs/common';
import { Response } from 'express';
import {
  ItemBatchStockErrorDetail,
  ItemBatchStockErrorResponse,
} from './types/item-batch-stock-api.types';
import { wordedResponse } from '../../../common/error-wording/error-wording';
import { houseErrorCodeOf, reportServerError } from '../../../common/bug-capture/server-error-sink';
import { frameworkValidationCode } from '../../../common/validation/house-validation';

type ValidationExceptionPayload = {
  message?: string | string[];
};

@Catch()
export class ItemBatchStockExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    // Notes 120: every coded error goes out with its plain words (`user`).
    const request = host.switchToHttp().getRequest<unknown>();
    const response = wordedResponse(host.switchToHttp().getResponse<Response>(), request);

    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const rawResponse = exception.getResponse();
      if (statusCode >= 500) {
        // Bug capture P2: a thrown 5xx goes to audit.bug_log too (queued, never in the way).
        reportServerError({
          exception,
          request,
          statusCode,
          code: houseErrorCodeOf(rawResponse) ?? `HTTP_${statusCode}`,
        });
      }

      if (this.isItemBatchStockErrorResponse(rawResponse)) {
        response.status(statusCode).json(rawResponse);
        return;
      }

      if (statusCode === 400 && this.isValidationExceptionPayload(rawResponse)) {
        response.status(statusCode).json(this.mapValidationPayload(rawResponse));
        return;
      }

      // Notes 127 §5: a plain Nest exception still goes out coded, by its status.
      const message = this.resolveErrorMessage(rawResponse, exception.message);
      response.status(statusCode).json({
        success: false,
        message,
        errors: [{ field: 'request', code: `HTTP_${statusCode}`, message }],
      });
      return;
    }

    // Bug capture P2: the unexpected failure goes to audit.bug_log too (queued, never in the way).
    reportServerError({
      exception,
      request,
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_ERROR',
    });
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json({
      success: false,
      message: 'Internal server error',
      errors: [{ field: 'request', code: 'INTERNAL_ERROR', message: 'Internal server error' }],
    });
  }

  private isItemBatchStockErrorResponse(value: unknown): value is ItemBatchStockErrorResponse {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    const candidate = value as Partial<ItemBatchStockErrorResponse>;
    return (
      candidate.success === false &&
      typeof candidate.message === 'string' &&
      Array.isArray(candidate.errors)
    );
  }

  private isValidationExceptionPayload(value: unknown): value is ValidationExceptionPayload {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    const candidate = value as ValidationExceptionPayload;
    return typeof candidate.message === 'string' || Array.isArray(candidate.message);
  }

  private mapValidationPayload(payload: ValidationExceptionPayload): ItemBatchStockErrorResponse {
    const messages = Array.isArray(payload.message)
      ? payload.message
      : payload.message
        ? [payload.message]
        : ['Validation failed'];
    const errors: ItemBatchStockErrorDetail[] = messages.map((message) => ({
      field: this.inferFieldName(message),
      // Notes 119: an old `{ message: [...] }` 400 still gets the nearest VALIDATION_* code.
      code: frameworkValidationCode(message),
      message,
    }));
    return {
      success: false,
      message: 'Validation failed',
      errors,
    };
  }

  private resolveErrorMessage(rawResponse: unknown, fallback: string): string {
    if (typeof rawResponse === 'string') {
      return rawResponse;
    }
    if (typeof rawResponse === 'object' && rawResponse !== null && 'message' in rawResponse) {
      const message = (rawResponse as { message?: unknown }).message;
      if (typeof message === 'string') {
        return message;
      }
    }
    return fallback || 'Request failed';
  }

  private inferFieldName(message: string): string {
    const fieldMatch = message.match(
      /\b(ibs_acc_year|ibs_company_id|ibs_branch_id|ibs_godown_id|ibs_item_id|ibs_unit_id|ibs_batch_id|ibs_stock_bucket|ibs_is_active|ibs_is_deleted|search)\b/i,
    );
    if (fieldMatch) {
      return fieldMatch[1];
    }
    return 'request';
  }
}
