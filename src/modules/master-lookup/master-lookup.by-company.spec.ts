import { ArgumentsHost, Logger, ParseUUIDPipe } from '@nestjs/common';
import { ROUTE_ARGS_METADATA } from '@nestjs/common/constants';
import { setServerErrorSink, type ServerErrorReport } from 'src/common/bug-capture/server-error-sink';
import { AllExceptionsFilter } from 'src/common/filters/all-exceptions.filter';
import { MasterLookupController } from './master-lookup.controller';

/**
 * The master-lookup routes that take an id in the path refuse a non-uuid with 400 VALIDATION_IS_UUID.
 * Each used to hand it to Prisma and answer 500 (bug capture found branches/by-company first).
 */
const ROUTES = [
  ['GET branches/by-company/:companyId', 'getBranchesByCompany', 'companyId'],
  ['GET fiscal-years/by-company/:companyId', 'getFiscalYearsByCompany', 'companyId'],
  ['GET units/by-item/:itemId', 'getUnitsByItem', 'itemId'],
] as const;

function pipeOf(method: string, param: string): ParseUUIDPipe | undefined {
  const args = Reflect.getMetadata(ROUTE_ARGS_METADATA, MasterLookupController, method) as Record<
    string,
    { data: string; pipes: unknown[] }
  >;
  const arg = Object.values(args).find((a) => a.data === param);
  return arg?.pipes.find((p) => p instanceof ParseUUIDPipe) as ParseUUIDPipe | undefined;
}

describe.each(ROUTES)('%s', (_route, method, param) => {
  it(`checks ${param} with ParseUUIDPipe (any uuid version)`, async () => {
    const pipe = pipeOf(method, param);
    expect(pipe).toBeInstanceOf(ParseUUIDPipe);
    const meta = { type: 'param' as const, data: param };
    await expect(pipe!.transform('019c8ea6-19e9-78a8-b15f-749e1cde7292', meta)).resolves.toBe('019c8ea6-19e9-78a8-b15f-749e1cde7292');
    await expect(pipe!.transform('6f1c2b4a-1d2e-4f3a-8b9c-0d1e2f3a4b5c', meta)).resolves.toBeTruthy();
  });

  it('answers a bad id 400 VALIDATION_IS_UUID, and the Bug Log hears nothing', async () => {
    const reports: ServerErrorReport[] = [];
    setServerErrorSink({ record: (r) => reports.push(r) });
    const logError = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    try {
      let thrown: unknown;
      try {
        await pipeOf(method, param)!.transform('zz-not-an-id', { type: 'param', data: param });
      } catch (error) {
        thrown = error;
      }
      expect(thrown).toBeDefined();
      const json = jest.fn();
      const status = jest.fn(() => ({ json }));
      const host = {
        switchToHttp: () => ({
          getRequest: () => ({ method: 'GET', url: `/api/v1/master-lookups/x/zz-not-an-id`, headers: {} }),
          getResponse: () => ({ status }),
        }),
      } as unknown as ArgumentsHost;
      new AllExceptionsFilter().catch(thrown, host);
      expect(status).toHaveBeenCalledWith(400);
      expect(json.mock.calls[0][0]).toMatchObject({ success: false, errors: [{ code: 'VALIDATION_IS_UUID' }] });
      expect(reports).toEqual([]);
    } finally {
      logError.mockRestore();
      setServerErrorSink(null);
    }
  });
});
