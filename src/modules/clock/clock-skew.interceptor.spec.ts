import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { UnprocessableEntityException } from '@nestjs/common';
import { lastValueFrom, of, throwError } from 'rxjs';
import type { ClockService } from './clock.service';
import { ClockSkewInterceptor, isExemptPath } from './clock-skew.interceptor';

function contextOf(method: string, path: string, headers: Record<string, string> = {}): ExecutionContext {
  return {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => ({ method, path, url: path, headers }) }),
  } as unknown as ExecutionContext;
}

function harness() {
  const order: string[] = [];
  const clock = {
    judgePcTime: jest.fn(async () => void order.push('judge')),
    raiseMark: jest.fn(async () => void order.push('raise')),
  };
  const interceptor = new ClockSkewInterceptor(clock as unknown as ClockService);
  const handler = (result: unknown = { ok: true }): CallHandler => ({
    handle: () => {
      order.push('handler');
      return of(result);
    },
  });
  return { clock, interceptor, handler, order };
}

describe('ClockSkewInterceptor', () => {
  it('a write: judges X-Client-Time first, runs the handler, raises the mark after it ended', async () => {
    const { clock, interceptor, handler, order } = harness();
    const out = await lastValueFrom(
      interceptor.intercept(
        contextOf('POST', '/api/v1/purchase-orders/save', { 'x-client-time': '2026-12-04T05:12:05.123Z' }),
        handler(),
      ),
    );
    expect(out).toEqual({ ok: true });
    expect(order).toEqual(['judge', 'handler', 'raise']);
    expect(clock.judgePcTime).toHaveBeenCalledWith({
      pcTime: '2026-12-04T05:12:05.123Z',
      at: 'SAVE',
      route: 'POST /api/v1/purchase-orders/save',
    });
    expect(clock.raiseMark).toHaveBeenCalledWith('SAVE');
  });

  it('no header: judged as absent (passes), the mark still raised', async () => {
    const { clock, interceptor, handler } = harness();
    await lastValueFrom(interceptor.intercept(contextOf('PUT', '/api/v1/x'), handler()));
    expect(clock.judgePcTime).toHaveBeenCalledWith(expect.objectContaining({ pcTime: null }));
    expect(clock.raiseMark).toHaveBeenCalledTimes(1);
  });

  it('GET / HEAD / OPTIONS and /auth, /clock pass untouched', async () => {
    const { clock, interceptor, handler } = harness();
    for (const [m, p] of [
      ['GET', '/api/v1/txn/date-window'],
      ['HEAD', '/api/v1/x'],
      ['OPTIONS', '/api/v1/x'],
      ['POST', '/api/v1/auth/login'],
      ['POST', '/api/v1/clock/reset'],
    ]) {
      await lastValueFrom(interceptor.intercept(contextOf(m, p), handler()));
    }
    expect(clock.judgePcTime).not.toHaveBeenCalled();
    expect(clock.raiseMark).not.toHaveBeenCalled();
  });

  it('a refused PC clock (BLOCK, 11 minutes off) never reaches the handler; the mark is still raised', async () => {
    const { clock, interceptor, handler, order } = harness();
    clock.judgePcTime.mockRejectedValue(new UnprocessableEntityException({ errors: [{ code: 'AUTH_CLOCK_SKEW' }] }));
    await expect(
      lastValueFrom(interceptor.intercept(contextOf('POST', '/api/v1/x', { 'x-client-time': 'z' }), handler())),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
    expect(order).toEqual(['raise']);
  });

  it('a handler that fails still raises the mark (the request ended)', async () => {
    const { clock, interceptor } = harness();
    await expect(
      lastValueFrom(
        interceptor.intercept(contextOf('DELETE', '/api/v1/x'), { handle: () => throwError(() => new Error('boom')) }),
      ),
    ).rejects.toThrow('boom');
    expect(clock.raiseMark).toHaveBeenCalledTimes(1);
  });

  it('isExemptPath reads the root after api/v<N>', () => {
    expect(isExemptPath('/api/v1/auth/refresh')).toBe(true);
    expect(isExemptPath('/api/v2/clock/time?x=1')).toBe(true);
    expect(isExemptPath('/clock/reset')).toBe(true);
    expect(isExemptPath('/api/v1/authority/save')).toBe(false);
    expect(isExemptPath('/api/v1/sales/bills/post')).toBe(false);
  });
});
