import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import type { Request } from 'express';
import { from, Observable } from 'rxjs';
import { finalize, mergeMap } from 'rxjs/operators';
import { ClockService } from './clock.service';

/** The PC's time, in UTC `Z` form, on every request (decision 40). */
export const CLIENT_TIME_HEADER = 'x-client-time';

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
/** Never judged: login / refresh / password (the login judges itself) and the clock's own routes. */
const EXEMPT_ROOTS = new Set(['auth', 'clock']);

/**
 * Txn date rule plan rev 2.1 §4.2 (TD-07, TD-08) — global, after the auth guard (guards run
 * before interceptors). On every write (POST / PUT / PATCH / DELETE) except /auth/* and
 * /clock/*: the PC's `X-Client-Time` is judged (BLOCK → 422 AUTH_CLOCK_SKEW source=pc; WARN →
 * a WARNED row at most once per user per hour; no header → passes). When the request has
 * ENDED — answered or refused, after the handler's transaction — finalize() raises the server
 * clock mark (SITE; throttled to one UPDATE a minute; never inside a transaction callback,
 * decision 62). GET / HEAD / OPTIONS pass untouched.
 */
@Injectable()
export class ClockSkewInterceptor implements NestInterceptor {
  constructor(private readonly clock: ClockService) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType<'http'>() !== 'http') {
      return next.handle();
    }
    const request = context.switchToHttp().getRequest<Request>();
    const method = (request.method ?? 'GET').toUpperCase();
    const path = request.path ?? request.url ?? '';
    if (!WRITE_METHODS.has(method) || isExemptPath(path)) {
      return next.handle();
    }
    const header = request.headers?.[CLIENT_TIME_HEADER];
    const pcTime = Array.isArray(header) ? header[0] : header;
    return from(
      this.clock.judgePcTime({ pcTime: pcTime ?? null, at: 'SAVE', route: `${method} ${path}` }),
    ).pipe(
      mergeMap(() => next.handle()),
      finalize(() => {
        void this.clock.raiseMark('SAVE');
      }),
    );
  }
}

/** '/api/v1/auth/login' → exempt; the root is the first segment after 'api' and 'v<N>'. */
export function isExemptPath(path: string): boolean {
  const segments = path.split('?')[0].split('/').filter(Boolean);
  let i = 0;
  if (segments[i] === 'api') {
    i += 1;
  }
  if (segments[i] && /^v\d+$/i.test(segments[i])) {
    i += 1;
  }
  return EXEMPT_ROOTS.has((segments[i] ?? '').toLowerCase());
}
