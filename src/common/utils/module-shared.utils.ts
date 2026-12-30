import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  ExceptionFilter,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Request, Response } from 'express';
import { PrismaService } from '../../database/prisma/prisma.service';
import { frameworkValidationCode } from '../validation/house-validation';
import { wordedResponse } from '../error-wording/error-wording';
import { houseErrorCodeOf, reportServerError } from '../bug-capture/server-error-sink';
import { logUrl } from './log-url';
export const DEFAULT_ACTOR = '00000000-0000-0000-0000-000000000000';
export const DEFAULT_PAGE = 1;
export const DEFAULT_LIMIT = 20;
const BAD_REQUEST_STATUS_CODE = 400;
type ValidationExceptionPayload = {
  message?: string | string[];
};
export interface ModuleErrorDetail {
  field: string;
  message: string;
  /**
   * Notes 119 / 127 §5 — the client words its box by this code alone. REQUIRED
   * (2026-10-16): a refusal cannot be built without one.
   */
  code: string;
}
export interface ModuleErrorResponse<TErrorDetail extends ModuleErrorDetail = ModuleErrorDetail> {
  success: false;
  message: string;
  errors: TErrorDetail[];
}
export type ModuleWriteClient = Prisma.TransactionClient | PrismaService;
export function buildErrorResponse<
  TErrorDetail extends ModuleErrorDetail,
  TErrorResponse extends ModuleErrorResponse<TErrorDetail> = ModuleErrorResponse<TErrorDetail>,
>(message: string, errors: TErrorDetail[]): TErrorResponse {
  return {
    success: false,
    message,
    errors,
  } as TErrorResponse;
}
export function throwBadRequest<
  TErrorDetail extends ModuleErrorDetail,
  TErrorResponse extends ModuleErrorResponse<TErrorDetail> = ModuleErrorResponse<TErrorDetail>,
>(message: string, errors: TErrorDetail[]): never {
  throw new BadRequestException(buildErrorResponse<TErrorDetail, TErrorResponse>(message, errors));
}
export function throwConflict<
  TErrorDetail extends ModuleErrorDetail,
  TErrorResponse extends ModuleErrorResponse<TErrorDetail> = ModuleErrorResponse<TErrorDetail>,
>(message: string, errors: TErrorDetail[]): never {
  throw new ConflictException(buildErrorResponse<TErrorDetail, TErrorResponse>(message, errors));
}
// 403 — the row exists and the request is well formed, but it belongs to someone
// else (e.g. an edit lock held by another device). Distinct from a 409: retrying
// will not help until the holder gives it up.
export function throwForbidden<
  TErrorDetail extends ModuleErrorDetail,
  TErrorResponse extends ModuleErrorResponse<TErrorDetail> = ModuleErrorResponse<TErrorDetail>,
>(message: string, errors: TErrorDetail[]): never {
  throw new ForbiddenException(buildErrorResponse<TErrorDetail, TErrorResponse>(message, errors));
}
// 422 — the request is syntactically valid and the row it names exists, but the
// CONTENT cannot be processed: a document whose lines break a rule the database
// would otherwise raise on, one line at a time, from inside a function. Distinct
// from a 400 (which class-validator owns, and which means the shape is wrong)
// because the caller here has a per-line list to render against its own grid
// rather than a field name to highlight.
export function throwUnprocessable<
  TErrorDetail extends ModuleErrorDetail,
  TErrorResponse extends ModuleErrorResponse<TErrorDetail> = ModuleErrorResponse<TErrorDetail>,
>(message: string, errors: TErrorDetail[]): never {
  throw new UnprocessableEntityException(
    buildErrorResponse<TErrorDetail, TErrorResponse>(message, errors),
  );
}
// `code` (notes 119): what the client switches its wording on — module-prefixed,
// never reused for a new meaning. Required since notes 127 §5.
export function throwNotFound<
  TErrorDetail extends ModuleErrorDetail,
  TErrorResponse extends ModuleErrorResponse<TErrorDetail> = ModuleErrorResponse<TErrorDetail>,
>(message: string, field: string, detailMessage: string, code: string): never {
  throw new NotFoundException(
    buildErrorResponse<TErrorDetail, TErrorResponse>(message, [
      { field, message: detailMessage, code } as TErrorDetail,
    ]),
  );
}
export function throwOnUniqueConstraintError<
  TErrorDetail extends ModuleErrorDetail,
  TErrorResponse extends ModuleErrorResponse<TErrorDetail> = ModuleErrorResponse<TErrorDetail>,
>(error: unknown, message: string, errors: TErrorDetail[]): void {
  if (isUniqueConstraintError(error)) {
    throwConflict<TErrorDetail, TErrorResponse>(message, errors);
  }
}
/**
 * A unique index or constraint violated (SQLSTATE 23505), in both of Prisma's
 * shapes: an ORM write surfaces as a P2002, a raw one (`$queryRaw` /
 * `$executeRaw`) as a P2010 carrying the SQLSTATE in `meta.code` -- the shape
 * every register and posting INSERT answers in, which a P2002-only check let
 * through as a 500 (notes 103 / 104).
 */
export function isUniqueConstraintError(error: unknown): boolean {
  return isPrismaErrorCode(error, 'P2002') || isRawSqlState(error, '23505');
}
/** A raw-query failure (P2010) whose driver SQLSTATE is `code`. */
function isRawSqlState(error: unknown, code: string): boolean {
  if (!isPrismaErrorCode(error, 'P2010')) {
    return false;
  }
  const meta = (error as { meta?: { code?: unknown } }).meta;
  return meta?.code === code;
}
/**
 * A query gave up waiting for a lock (SQLSTATE 55P03, the transaction's lock_timeout). A model
 * query's error has no code of its own: the SQLSTATE is in its text only.
 */
export function isLockTimeoutError(error: unknown): boolean {
  return (
    isRawSqlState(error, '55P03') ||
    (error instanceof Prisma.PrismaClientUnknownRequestError && error.message.includes('code: "55P03"'))
  );
}
export function isForeignKeyConstraintError(error: unknown): boolean {
  return isPrismaErrorCode(error, 'P2003');
}
/**
 * What a Prisma write violated, when the error says: `meta.constraint` on a
 * P2003 (e.g. `item_master_item_default_tax_id_fkey`), and on a P2002
 * `meta.target` — the index's COLUMNS as an array (`['item_name_en']`, seen
 * with Prisma 6.19 on a partial unique index), joined with ',', or the index
 * name when Prisma reports a string. Null when neither is present, so a caller
 * can map a KNOWN constraint or column to the field that caused it and fall
 * back to a generic message.
 */
export function violatedConstraintOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || !('meta' in error)) {
    return null;
  }
  const meta = (error as { meta?: Record<string, unknown> }).meta ?? {};
  for (const value of [meta.constraint, meta.target, meta.field_name]) {
    if (Array.isArray(value) && value.length) {
      return value.map(String).join(',');
    }
    if (typeof value === 'string' && value) {
      return value.replace(/ \(index\)$/, '');
    }
  }
  // A raw write's 23505 (P2010) names no index: Postgres' detail -- "Key (a,
  // b)=(1, x) already exists." -- is all there is, so the COLUMNS come back,
  // as a P2002 on a partial index reports them.
  if (meta.code === '23505' && typeof meta.message === 'string') {
    const key = /^Key \(([^)]+)\)=/.exec(meta.message);
    if (key) {
      return key[1]
        .split(',')
        .map((c) => c.trim().replace(/^"|"$/g, ''))
        .join(',');
    }
  }
  return null;
}
/**
 * A GiST exclusion constraint violation (SQLSTATE 23P01) — e.g. a weight slab
 * overlapping one that already exists.
 *
 * Prisma has no error code for these: an ORM write that trips one surfaces as a
 * `PrismaClientUnknownRequestError` whose `code` is undefined, with the
 * SQLSTATE readable only inside the driver message. Matching the message is
 * therefore the only way to tell it apart from a genuine internal error and
 * answer 409 instead of 500.
 */
export function isExclusionConstraintError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null || !('message' in error)) {
    return false;
  }
  const { message } = error as { message?: unknown };
  return typeof message === 'string' && message.includes('23P01');
}
/**
 * The CHECK constraint a write violated (SQLSTATE 23514), or null.
 *
 * The same trap as isExclusionConstraintError, in both of Prisma's shapes: an
 * ORM write surfaces as a `PrismaClientUnknownRequestError` with the SQLSTATE
 * and the constraint name only inside the driver message, and a raw one as a
 * P2010 carrying them in `meta.code` / `meta.message`. The name is read out of
 * whichever text is there, so a caller can map a KNOWN check to a sentence
 * and answer 422 rather than 500.
 */
export function violatedCheckOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const { message, meta } = error as {
    message?: unknown;
    meta?: { code?: unknown; message?: unknown };
  };
  const texts = [meta?.code === '23514' ? meta.message : null, message].filter(
    (text): text is string => typeof text === 'string',
  );
  for (const text of texts) {
    if (!text.includes('23514') && text !== meta?.message) {
      continue;
    }
    const match = /violates check constraint \\?"([A-Za-z0-9_]+)\\?"/.exec(text);
    if (match) {
      return match[1];
    }
  }
  return null;
}
/**
 * A figure too large for its numeric column (SQLSTATE 22003), or null. The
 * result is Postgres' detail — "A field with precision 15, scale 2 must round
 * to an absolute value less than 10^13." — or a bare sentence when the driver
 * gave none. Same two shapes as violatedCheckOf: the SQLSTATE sits only in the
 * message of an ORM write, in `meta.code` of a raw one (P2010).
 */
export function numericOverflowOf(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) {
    return null;
  }
  const { message, meta } = error as { message?: unknown; meta?: { code?: unknown } };
  const text = typeof message === 'string' ? message : '';
  if (meta?.code !== '22003' && !text.includes('"22003"')) {
    return null;
  }
  const detail = /detail: Some\(\\?"(.+?)\\?"\)/.exec(text);
  return detail ? detail[1] : 'numeric field overflow';
}
export function isPrismaErrorCode(error: unknown, code: string): boolean {
  if (typeof error !== 'object' || error === null || !('code' in error)) {
    return false;
  }
  return (error as { code?: string }).code === code;
}
/**
 * A blank required text refuses with the house ValidationPipe's code for the
 * same failure (VALIDATION_IS_NOT_EMPTY) unless the caller names its own.
 */
export function normalizeRequiredText<
  TErrorDetail extends ModuleErrorDetail,
  TErrorResponse extends ModuleErrorResponse<TErrorDetail> = ModuleErrorResponse<TErrorDetail>,
>(
  value: string,
  field: string,
  message = `${field} must not be empty`,
  code = 'VALIDATION_IS_NOT_EMPTY',
): string {
  const trimmed = value.trim();
  if (!trimmed) {
    throwBadRequest<TErrorDetail, TErrorResponse>('Validation failed', [
      { field, message, code } as TErrorDetail,
    ]);
  }
  return trimmed;
}
export function normalizeNullableString(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed ? trimmed : null;
}
export function resolveActor(
  value: string | null | undefined,
  userId: string | null | undefined = null,
): string {
  if (value) {
    const trimmed = value.trim();
    if (trimmed) return trimmed;
  }
  if (userId) {
    const trimmedUserId = userId.trim();
    if (trimmedUserId) return trimmedUserId;
  }
  return DEFAULT_ACTOR;
}
export function toNumber(value: Prisma.Decimal | number): number {
  if (typeof value === 'number') {
    return value;
  }

  return Number(value.toString());
}
export function toNullableNumber(value: Prisma.Decimal | number | null): number | null {
  if (value === null) {
    return null;
  }
  return toNumber(value);
}
export function hasOwnProperty<T extends object>(obj: T, key: PropertyKey): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}
export type PresentFieldTransform = (value: unknown) => unknown;
/**
 * Was this field SENT? A DTO built by the house ValidationPipe holds every declared
 * field as an own property (ES2022 class fields), a field left out as an own
 * `undefined`, so hasOwnProperty alone cannot tell; an `undefined` value is "left out".
 * null is sent (= clear).
 */
export function isPresentField<T extends object>(obj: T, key: PropertyKey): boolean {
  return hasOwnProperty(obj, key) && (obj as Record<PropertyKey, unknown>)[key] !== undefined;
}
// Copies each field the source SENT (isPresentField) onto the target, through its
// transform. A field left out (absent or undefined) is skipped, so it never overwrites
// a value the caller set on the target first.
export function applyPresentFields(
  target: object,
  source: object,
  fields: readonly string[],
  transforms: Partial<Record<string, PresentFieldTransform>> = {},
): void {
  const targetRecord = target as Record<string, unknown>;
  const sourceRecord = source as Record<string, unknown>;
  for (const field of fields) {
    if (!isPresentField(source, field)) {
      continue;
    }
    const value = sourceRecord[field];
    const transform = transforms[field];
    targetRecord[field] = transform ? transform(value) : value;
  }
}
export abstract class ModuleExceptionFilter<
  TErrorDetail extends ModuleErrorDetail,
  TErrorResponse extends ModuleErrorResponse<TErrorDetail>,
> implements ExceptionFilter {
  private readonly logger = new Logger(ModuleExceptionFilter.name);
  protected constructor(private readonly fieldNamePattern: RegExp) {}
  catch(exception: unknown, host: ArgumentsHost): void {
    const httpContext = host.switchToHttp();
    // Notes 120: every coded error goes out with its plain words (`user`), from
    // the catalogue — whichever branch below writes the body.
    const response = wordedResponse(
      httpContext.getResponse<Response>(),
      httpContext.getRequest<Request>(),
    );
    if (exception instanceof HttpException) {
      const statusCode = exception.getStatus();
      const rawResponse = exception.getResponse();
      if (statusCode >= 500) {
        // Bug capture P2: a thrown 5xx goes to audit.bug_log too (queued, never in the way).
        reportServerError({
          exception,
          request: httpContext.getRequest<Request>(),
          statusCode,
          code: houseErrorCodeOf(rawResponse) ?? `HTTP_${statusCode}`,
        });
      }
      if (this.isErrorResponse(rawResponse)) {
        response.status(statusCode).json(rawResponse);
        return;
      }
      if (statusCode === BAD_REQUEST_STATUS_CODE && this.isValidationPayload(rawResponse)) {
        response.status(statusCode).json(this.mapValidationPayload(rawResponse));
        return;
      }
      // Notes 127 §5: a plain Nest exception still goes out coded, by its status.
      const message = this.resolveErrorMessage(rawResponse, exception.message);
      response
        .status(statusCode)
        .json(
          buildErrorResponse<TErrorDetail, TErrorResponse>(message, [
            { field: 'request', code: `HTTP_${statusCode}`, message } as unknown as TErrorDetail,
          ]),
        );
      return;
    }
    // A module filter is controller-scoped, so it wins over the global
    // AllExceptionsFilter and nothing else logs what actually failed. Without
    // this the client gets a bare "Internal server error" and the server log
    // shows only the status line — the stack is the whole diagnosis.
    const request = httpContext.getRequest<Request>();
    this.logger.error(
      `${request.method} ${logUrl(request.url)}`,
      exception instanceof Error ? exception.stack : JSON.stringify(exception),
    );
    // A number in the request outgrew its column. Nothing broke server-side,
    // so the client gets a 422 it can show rather than a bare 500.
    // Notes 119: both carry a code, so the client can word them ("Something
    // went wrong. Do: send a photo of this to support.").
    const overflow = numericOverflowOf(exception);
    if (overflow) {
      const message = `A value is too large to save: ${overflow}`;
      response
        .status(HttpStatus.UNPROCESSABLE_ENTITY)
        .json(
          buildErrorResponse<TErrorDetail, TErrorResponse>(message, [
            { field: 'request', code: 'VALUE_TOO_LARGE', message } as unknown as TErrorDetail,
          ]),
        );
      return;
    }
    // Bug capture P2: the unexpected failure goes to audit.bug_log too (queued, never in the way).
    reportServerError({
      exception,
      request,
      statusCode: HttpStatus.INTERNAL_SERVER_ERROR,
      code: 'INTERNAL_ERROR',
    });
    response.status(HttpStatus.INTERNAL_SERVER_ERROR).json(
      buildErrorResponse<TErrorDetail, TErrorResponse>('Internal server error', [
        {
          field: 'request',
          code: 'INTERNAL_ERROR',
          message: 'Internal server error',
        } as unknown as TErrorDetail,
      ]),
    );
  }
  private isErrorResponse(value: unknown): value is TErrorResponse {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    const candidate = value as Partial<TErrorResponse>;
    return (
      candidate.success === false &&
      typeof candidate.message === 'string' &&
      Array.isArray(candidate.errors)
    );
  }
  private isValidationPayload(value: unknown): value is ValidationExceptionPayload {
    if (typeof value !== 'object' || value === null) {
      return false;
    }
    const candidate = value as ValidationExceptionPayload;
    return typeof candidate.message === 'string' || Array.isArray(candidate.message);
  }
  private mapValidationPayload(payload: ValidationExceptionPayload): TErrorResponse {
    const messages = Array.isArray(payload.message)
      ? payload.message
      : payload.message
        ? [payload.message]
        : ['Validation failed'];
    const errors = messages.map((message) => ({
      field: this.inferFieldName(message),
      code: frameworkValidationCode(message),
      message,
    })) as unknown as TErrorDetail[];
    return buildErrorResponse<TErrorDetail, TErrorResponse>('Validation failed', errors);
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
    const fieldMatch = message.match(this.fieldNamePattern);
    if (fieldMatch) {
      return fieldMatch[1];
    }
    return 'request';
  }
}
