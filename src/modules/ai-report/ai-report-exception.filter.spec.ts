import { HttpException } from '@nestjs/common';
import {
  setServerErrorSink,
  type ServerErrorReport,
} from 'src/common/bug-capture/server-error-sink';
import { AiReportExceptionFilter } from './ai-report-exception.filter';
import { AIR_ERR, AIR_OUTSIDE_FAILURES, AiReportError, type AirCode } from './ai-report.errors';

function hostFor() {
  const sent: { status?: number; body?: unknown } = {};
  const res = {
    status: (code: number) => {
      sent.status = code;
      return { json: (body: unknown) => (sent.body = body) };
    },
  };
  const req = { method: 'GET', originalUrl: '/api/v1/ai-report/ask/get', headers: {} };
  const host = {
    switchToHttp: () => ({ getResponse: () => res, getRequest: () => req }),
  };
  return { host: host as never, sent };
}

const codeOf = (body: unknown) => (body as { errors: Array<{ code: string }> }).errors[0].code;

describe('AiReportExceptionFilter and the Bug Log', () => {
  const reports: ServerErrorReport[] = [];
  const filter = new AiReportExceptionFilter();

  beforeEach(() => {
    reports.length = 0;
    setServerErrorSink({ record: (r) => reports.push(r) });
  });
  afterAll(() => setServerErrorSink(null));

  it('skips exactly the seven outside failures', () => {
    expect([...AIR_OUTSIDE_FAILURES].sort()).toEqual([
      'AIR_ACCOUNT_LIMIT',
      'AIR_AI_ANSWER_BAD',
      'AIR_AI_BUSY',
      'AIR_AI_DECLINED',
      'AIR_KEY_INVALID',
      'AIR_NOT_SET_UP',
      'AIR_OFFLINE',
    ]);
  });

  it.each([...AIR_OUTSIDE_FAILURES])('%s answers as usual and is not reported', (code) => {
    const { host, sent } = hostFor();
    filter.catch(new AiReportError(code as AirCode, 'outside', { data: { askId: 'a1' } }), host);
    expect(codeOf(sent.body)).toBe(code);
    expect((sent.body as { data?: unknown }).data).toEqual({ askId: 'a1' });
    expect(sent.status).toBe(new AiReportError(code as AirCode, 'x').httpStatus);
    expect(reports).toHaveLength(0);
  });

  it('an outside failure already built as an HttpException is not reported either', () => {
    const { host, sent } = hostFor();
    const body = {
      success: false,
      message: 'x',
      errors: [{ field: 'ask', code: 'AIR_OFFLINE', message: 'x' }],
    };
    filter.catch(new HttpException(body, 503), host);
    expect(sent.status).toBe(503);
    expect(reports).toHaveLength(0);
  });

  it('a real unexpected error still reaches the Bug Log as a 500', () => {
    const { host, sent } = hostFor();
    filter.catch(new TypeError('boom'), host);
    expect(sent.status).toBe(500);
    expect(codeOf(sent.body)).toBe('INTERNAL_ERROR');
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ statusCode: 500, code: 'INTERNAL_ERROR' });
  });

  it('another 5xx (not an outside AIR code) is still reported', () => {
    const { host } = hostFor();
    const body = {
      success: false,
      message: 'x',
      errors: [{ field: 'x', code: 'AIR_NOPE', message: 'x' }],
    };
    filter.catch(new HttpException(body, 502), host);
    expect(reports).toHaveLength(1);
    expect(reports[0].code).toBe('AIR_NOPE');
  });

  it('a 4xx refusal answers coded, without its reason, and is never reported', () => {
    const { host, sent } = hostFor();
    filter.catch(
      new AiReportError(AIR_ERR.QUERY_FAILED, 'The query failed (SQLSTATE 42703).', {
        params: { reason: 'SQLSTATE 42703' },
      }),
      host,
    );
    expect(sent.status).toBe(422);
    expect(JSON.stringify(sent.body)).not.toContain('42703');
    expect(reports).toHaveLength(0);
  });
});
