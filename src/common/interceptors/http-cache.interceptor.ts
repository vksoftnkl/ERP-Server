import {
  CallHandler,
  ExecutionContext,
  Inject,
  Injectable,
  Logger,
  StreamableFile,
} from '@nestjs/common';
import { CACHE_MANAGER, CacheInterceptor } from '@nestjs/cache-manager';
import { CACHE_TTL_METADATA } from '@nestjs/cache-manager/dist/cache.constants';
import type { Cache } from 'cache-manager';
import { Observable, of } from 'rxjs';
import { tap } from 'rxjs/operators';
import { Reflector } from '@nestjs/core';
type CacheableRequest = {
  method?: string;
  originalUrl?: string;
  headers?: Record<string, string | string[] | undefined>;
  /** Set by AccessTokenGuard (guards run before interceptors) from the verified token. */
  user?: {
    sub?: string | null;
    company_id?: string | null;
    branch_id?: string | null;
    device_id?: string | null;
  };
  /**
   * Set by AccessTokenGuard too: the company / branch the request works in. The token's, else
   * (a token with no company) the X-Company-Id / X-Branch-Id the guard checked (2026-12-02).
   */
  contextScope?: {
    company_id?: string | null;
    branch_id?: string | null;
  };
};
const CACHE_SKIP_PATH_SEGMENTS = new Set(['auth', 'profile', 'health']);
const isNil = (value: unknown): value is null | undefined => value === null || value === undefined;
const isFunction = (value: unknown): value is (...args: unknown[]) => unknown =>
  typeof value === 'function';
/** What `@CacheTTL()` stores: seconds, or a factory that resolves them per request. */
type CacheTtlMetadata = number | ((context: ExecutionContext) => number | Promise<number>);
@Injectable()
export class HttpCacheInterceptor extends CacheInterceptor {
  private readonly logger = new Logger(HttpCacheInterceptor.name);
  /** The base class keeps its copy as `any`; this one keeps the type. */
  private readonly cache: Cache;
  constructor(@Inject(CACHE_MANAGER) cacheManager: Cache, reflector: Reflector) {
    super(cacheManager, reflector);
    this.cache = cacheManager;
  }
  override async intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Promise<Observable<unknown>> {
    if (context.getType<'http'>() !== 'http') {
      return next.handle();
    }
    const key = this.trackBy(context);
    const ttlValueOrFactory =
      this.reflector.get<CacheTtlMetadata | undefined>(CACHE_TTL_METADATA, context.getHandler()) ??
      this.reflector.get<CacheTtlMetadata | undefined>(CACHE_TTL_METADATA, context.getClass()) ??
      null;
    const ttlSeconds = isFunction(ttlValueOrFactory)
      ? await ttlValueOrFactory(context)
      : ttlValueOrFactory;
    if (!key) {
      return next.handle();
    }
    const ttlIsExplicit = typeof ttlSeconds === 'number' && ttlSeconds > 0;
    if (!ttlIsExplicit) {
      this.setCacheHeader(context, 'MISS');
      return next.handle();
    }
    const ttlMilliseconds = ttlSeconds * 1000;
    try {
      const cachedValue = await this.cache.get<unknown>(key);
      this.setCacheHeader(context, isNil(cachedValue) ? 'MISS' : 'HIT');
      if (!isNil(cachedValue)) {
        return of(cachedValue);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown cache lookup error';
      this.logger.warn(`Cache lookup failed for "${key}": ${message}`);
      this.setCacheHeader(context, 'MISS');
      return next.handle();
    }
    return next.handle().pipe(
      tap(async (response) => {
        if (response instanceof StreamableFile) {
          return;
        }
        try {
          await this.cache.set(key, response, ttlMilliseconds);
        } catch (error) {
          const message = error instanceof Error ? error.message : 'Unknown cache write error';
          this.logger.warn(`Cache write failed for "${key}": ${message}`);
        }
      }),
    );
  }
  override trackBy(context: ExecutionContext): string | undefined {
    if (context.getType<'http'>() !== 'http') {
      return undefined;
    }
    const request = context.switchToHttp().getRequest<CacheableRequest>();
    if (request.method !== 'GET' || !request.originalUrl) {
      return undefined;
    }
    const url = new URL(request.originalUrl, 'http://localhost');
    const pathSegments = url.pathname.split('/').filter(Boolean);
    if (pathSegments.some((segment) => CACHE_SKIP_PATH_SEGMENTS.has(segment))) {
      return undefined;
    }
    url.searchParams.sort();
    const searchParams = url.searchParams.toString();
    const path = searchParams ? `${url.pathname}?${searchParams}` : url.pathname;
    const who = this.askerOf(request);
    return who ? `${path}|${who}` : path;
  }

  /**
   * Who asked (2026-11-24): the key used to be the URL alone, so two users who read the same
   * URL within the TTL got each other's answer (seen on /menu-masters/usermenu). An answer can
   * depend on the user (rights), the company, the branch and the counter, all of which come
   * from the verified token, so all four join the key. A call with no token shares the URL's
   * key, unless it names a user in x-user-id (RequestContextMiddleware reads that header).
   * The company and branch are the request's (contextScope): for a token with no company,
   * the ones the operator picked, so one company's answer never reaches another (2026-12-02).
   * Without contextScope, or for a token that carries them, they are the token's as before.
   */
  private askerOf(request: CacheableRequest): string {
    const user = request.user;
    if (user && typeof user.sub === 'string' && user.sub) {
      const company = request.contextScope?.company_id ?? user.company_id ?? '';
      const branch = request.contextScope?.branch_id ?? user.branch_id ?? '';
      return `u=${user.sub};c=${company};b=${branch};d=${user.device_id ?? ''}`;
    }
    const header = request.headers?.['x-user-id'];
    return typeof header === 'string' && header.trim() ? `x=${header.trim()}` : '';
  }
  private setCacheHeader(context: ExecutionContext, value: 'HIT' | 'MISS'): void {
    const response = context
      .switchToHttp()
      .getResponse<{ setHeader?: (name: string, value: string) => void }>();
    response?.setHeader?.('X-Cache', value);
  }
}
