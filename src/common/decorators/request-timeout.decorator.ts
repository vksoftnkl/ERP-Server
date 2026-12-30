import { SetMetadata } from '@nestjs/common';

export const REQUEST_TIMEOUT_KEY = 'requestTimeoutMs';

/**
 * How long TimeoutInterceptor lets this route run, in place of its 15 s. Only for a route whose
 * one transaction is long by design (Item Import): the 408 does not stop the handler, so a route
 * cut short would still save behind it.
 */
export const RequestTimeout = (ms: number) => SetMetadata(REQUEST_TIMEOUT_KEY, ms);
