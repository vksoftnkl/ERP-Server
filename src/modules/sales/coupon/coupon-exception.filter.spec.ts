import {
  ArgumentsHost,
  BadRequestException,
  ConflictException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { CouponExceptionFilter } from './coupon-exception.filter';
import { CouponErrorCode } from './types/coupon-error-codes';

const hostFor = () => {
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  const host = {
    switchToHttp: () => ({
      getResponse: () => ({ status }),
      getRequest: () => ({ method: 'POST', url: '/v1/coupons/create', headers: {}, query: {} }),
    }),
  } as unknown as ArgumentsHost;
  return { host, status, json };
};

describe('CouponExceptionFilter', () => {
  let filter: CouponExceptionFilter;
  let logError: jest.SpyInstance;

  beforeEach(() => {
    filter = new CouponExceptionFilter();
    // The 500 branch logs the stack; keep the test output clean.
    logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('passes a coded service refusal through with its own status and body', () => {
    const { host, status, json } = hostFor();
    const body = {
      success: false,
      message: 'coupon code PONGAL27 is already used',
      errors: [
        {
          field: 'lcb_code',
          message: 'coupon code PONGAL27 is already used',
          code: CouponErrorCode.CODE_EXISTS,
        },
      ],
    };

    filter.catch(new ConflictException(body), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.CONFLICT);
    expect(json).toHaveBeenCalledWith(body);
  });

  it.each([
    ['lcb_code must be shorter than or equal to 20 characters', 'lcb_code'],
    ['rules.slabs.0.prs_disc_perc must not be less than 0', 'prs_disc_perc'],
    ['reason must be a string', 'request'],
  ])('files "%s" under %s', (message, field) => {
    const { host, status, json } = hostFor();

    filter.catch(new BadRequestException({ message: [message] }), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.BAD_REQUEST);
    expect(json).toHaveBeenCalledWith({
      success: false,
      message: 'Validation failed',
      errors: [{ field, code: 'VALIDATION_FAILED', message }],
    });
  });

  it('codes a wrong lcb_id on the query', () => {
    const { host, json } = hostFor();

    filter.catch(
      new BadRequestException({ message: 'Validation failed (uuid is expected)' }),
      host,
    );

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        errors: [expect.objectContaining({ field: 'request', code: 'VALIDATION_IS_UUID' })],
      }),
    );
  });

  it('answers a numeric overflow with a 422', () => {
    const { host, status, json } = hostFor();

    filter.catch(
      Object.assign(new Error('raw query failed'), { code: 'P2010', meta: { code: '22003' } }),
      host,
    );

    expect(status).toHaveBeenCalledWith(HttpStatus.UNPROCESSABLE_ENTITY);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({ errors: [expect.objectContaining({ code: 'VALUE_TOO_LARGE' })] }),
    );
  });

  it('answers anything else with a coded 500, hides the cause and logs the route', () => {
    const { host, status, json } = hostFor();

    filter.catch(new Error('connection reset'), host);

    expect(status).toHaveBeenCalledWith(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(json).toHaveBeenCalledWith({
      success: false,
      message: 'Internal server error',
      errors: [{ field: 'request', code: 'INTERNAL_ERROR', message: 'Internal server error' }],
    });
    expect(logError).toHaveBeenCalledWith(
      'POST /v1/coupons/create',
      expect.stringContaining('connection reset'),
    );
  });
});
