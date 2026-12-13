import { ArgumentsHost, BadRequestException, HttpException, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ItemCustRateExceptionFilter } from 'src/modules/items-cust-rates-master/item-cust-rate-exception.filter';
import { BatchPrefixExceptionFilter } from 'src/modules/master/batch-prefix/batch-prefix-exception.filter';
import { WidgetMasterExceptionFilter } from 'src/modules/master/widget-master/widget-master-exception.filter';
import { ItemBatchStockExceptionFilter } from 'src/modules/stocks/itembatchstock/itemBatchStockExceptionFilter';
import { ItemStockBalanceExceptionFilter } from 'src/modules/stocks/itemstockbalance/itemStockBalanceExceptionFilter';
import { setServerErrorSink, type ServerErrorReport } from './server-error-sink';

/**
 * Bug capture: the five filters that do not extend ModuleExceptionFilter report their 5xx answers to the
 * server-error sink (→ audit.bug_log ERROR rows) exactly as ModuleExceptionFilter does, and only those.
 */
const filters = [
  ['widget-master', WidgetMasterExceptionFilter],
  ['batch-prefix', BatchPrefixExceptionFilter],
  ['item-cust-rate', ItemCustRateExceptionFilter],
  ['itemStockBalance', ItemStockBalanceExceptionFilter],
  ['itemBatchStock', ItemBatchStockExceptionFilter],
] as const;

function host(request: Record<string, unknown>) {
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  return {
    host: {
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({ status }) }),
    } as unknown as ArgumentsHost,
    status,
    json,
  };
}

describe.each(filters)('%s exception filter → Bug Log', (_name, Filter) => {
  let reports: ServerErrorReport[];
  beforeEach(() => {
    reports = [];
    setServerErrorSink({ record: (report) => reports.push(report) });
  });
  afterEach(() => setServerErrorSink(null));

  it('reports an unexpected failure as one 500 INTERNAL_ERROR, with the request, and still answers 500', () => {
    const request = { method: 'GET', url: '/api/v1/x?id=zz' };
    const error = new TypeError("Cannot read properties of undefined (reading 'id')");
    const h = host(request);
    new Filter().catch(error, h.host);
    expect(h.status).toHaveBeenCalledWith(500);
    expect(h.json.mock.calls[0][0]).toMatchObject({ success: false, errors: [{ code: 'INTERNAL_ERROR' }] });
    expect(reports).toHaveLength(1);
    expect(reports[0]).toMatchObject({ exception: error, request, statusCode: 500, code: 'INTERNAL_ERROR' });
  });

  it('reports a thrown 5xx with its house code, else HTTP_<status>', () => {
    new Filter().catch(
      new HttpException({ success: false, message: 'm', errors: [{ field: 'f', code: 'STOCK_ENGINE_DOWN', message: 'm' }] }, 503),
      host({}).host,
    );
    new Filter().catch(new ServiceUnavailableException('later'), host({}).host);
    expect(reports.map((r) => [r.statusCode, r.code])).toEqual([
      [503, 'STOCK_ENGINE_DOWN'],
      [503, 'HTTP_503'],
    ]);
  });

  it('does not report a refusal (4xx)', () => {
    new Filter().catch(new BadRequestException({ message: ['id must be a UUID'] }), host({}).host);
    new Filter().catch(new NotFoundException('gone'), host({}).host);
    expect(reports).toEqual([]);
  });

  it('answers the same when no sink is registered (unit tests, LIVE)', () => {
    setServerErrorSink(null);
    const h = host({});
    expect(() => new Filter().catch(new Error('boom'), h.host)).not.toThrow();
    expect(h.status).toHaveBeenCalledWith(500);
  });
});
