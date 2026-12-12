import { ArgumentsHost, Catch, ConflictException, PayloadTooLargeException } from '@nestjs/common';
import { MasterImportExceptionFilter } from './import-exception.filter';

@Catch()
class SampleImportFilter extends MasterImportExceptionFilter {
  constructor() {
    super('SUPPLIER_IMPORT', /\b(sup[A-Za-z0-9]+|fileHash|rows)\b/);
  }
}

function hostOf() {
  const json = jest.fn();
  const status = jest.fn(() => ({ json }));
  const response = { status, headersSent: false };
  const request = { url: '/api/v1/supplier-import/check', method: 'POST', headers: {} };
  const host = {
    switchToHttp: () => ({ getResponse: () => response, getRequest: () => request }),
    getType: () => 'http',
  } as unknown as ArgumentsHost;
  return { host, status, json };
}

describe('master import exception filter (Supplier Import plan rev 1 §5.0)', () => {
  it("answers multer's 413 as 422 <prefix>_FILE_TOO_BIG", () => {
    const { host, status, json } = hostOf();
    new SampleImportFilter().catch(new PayloadTooLargeException('File too large'), host);
    expect(status).toHaveBeenCalledWith(422);
    expect(json.mock.calls[0][0]).toMatchObject({
      success: false,
      message: 'Import file refused',
      errors: [
        {
          field: 'file',
          code: 'SUPPLIER_IMPORT_FILE_TOO_BIG',
          message: 'The file is over 6 MB; the limit is 5 MB',
          params: { sizeMb: 'over 6' },
        },
      ],
    });
  });

  it('passes a house refusal through', () => {
    const { host, status, json } = hostOf();
    new SampleImportFilter().catch(
      new ConflictException({ success: false, message: 'File changed', errors: [{ field: 'fileHash', code: 'SUPPLIER_IMPORT_FILE_CHANGED', message: 'm' }] }),
      host,
    );
    expect(status).toHaveBeenCalledWith(409);
    expect(json.mock.calls[0][0]).toMatchObject({ errors: [{ code: 'SUPPLIER_IMPORT_FILE_CHANGED' }] });
  });
});
