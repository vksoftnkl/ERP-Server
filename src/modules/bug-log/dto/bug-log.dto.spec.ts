import { BadRequestException } from '@nestjs/common';
import { createHouseValidationPipe } from 'src/common/validation/house-validation';
import { BugLogCloseDto, BugLogIdParamDto, BugLogListQueryDto } from './bug-log.dto';

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const pipe = createHouseValidationPipe();

async function parse<T>(metatype: new () => T, value: unknown, type: 'query' | 'body' | 'param' = 'query'): Promise<T> {
  return (await pipe.transform(value, { type, metatype, data: undefined })) as T;
}

async function codes(metatype: new () => unknown, value: unknown, type: 'query' | 'body' | 'param' = 'query'): Promise<string[]> {
  try {
    await parse(metatype, value, type);
  } catch (error) {
    expect(error).toBeInstanceOf(BadRequestException);
    const body = (error as BadRequestException).getResponse() as { errors: { field: string; code: string }[] };
    return body.errors.map((e) => `${e.field} ${e.code}`);
  }
  return [];
}

describe('Bug Log DTOs', () => {
  it('reads the list filters as the Qt screen sends them (query strings, blanks = all)', async () => {
    const q = await parse(BugLogListQueryDto, {
      companyId: COMPANY,
      branchId: '',
      fromDate: '2026-04-01',
      toDate: '',
      kind: 'check',
      status: 'open',
      search: '  G2 ',
      page: '2',
      limit: '50',
    });
    expect(q).toMatchObject({ companyId: COMPANY, fromDate: '2026-04-01', kind: 'CHECK', status: 'OPEN', search: 'G2', page: 2, limit: 50 });
    expect(q.branchId).toBeUndefined();
    expect(q.toDate).toBeUndefined();
  });

  it('refuses a day that is not on the calendar, a kind it does not know, a wrong id, an unknown key', async () => {
    expect(await codes(BugLogListQueryDto, { companyId: COMPANY, fromDate: '2026-02-30' })).toEqual(['fromDate VALIDATION_IS_ISO8601']);
    expect(await codes(BugLogListQueryDto, { companyId: COMPANY, toDate: '13-12-2026' })).toEqual([expect.stringMatching(/^toDate VALIDATION_/)]);
    expect(await codes(BugLogListQueryDto, { companyId: COMPANY, kind: 'WARN' })).toEqual(['kind VALIDATION_IS_IN']);
    expect(await codes(BugLogListQueryDto, { companyId: 'x' })).toEqual(['companyId VALIDATION_IS_UUID']);
    expect(await codes(BugLogListQueryDto, {})).toEqual(['companyId VALIDATION_IS_UUID']);
    expect(await codes(BugLogListQueryDto, { companyId: COMPANY, limit: '501' })).toEqual(['limit VALIDATION_MAX']);
    expect(await codes(BugLogListQueryDto, { companyId: COMPANY, page: '1000000000000000000' })).toEqual(['page VALIDATION_MAX']);
    expect(await codes(BugLogListQueryDto, { companyId: COMPANY, sort: 'x' })).toEqual(['sort VALIDATION_WHITELIST']);
    expect(await codes(BugLogIdParamDto, { id: '148' }, 'param')).toEqual(['id VALIDATION_IS_UUID']);
  });

  it('refuses control characters in search (a NUL reached Postgres and answered 500)', async () => {
    expect(await codes(BugLogListQueryDto, { companyId: COMPANY, search: 'a\u0000b' })).toEqual(['search VALIDATION_NO_CONTROL_CHARS']);
    expect(await codes(BugLogListQueryDto, { companyId: COMPANY, search: 'a\tb' })).toEqual(['search VALIDATION_NO_CONTROL_CHARS']);
    expect(await codes(BugLogListQueryDto, { companyId: COMPANY, search: 'x\u007f' })).toEqual(['search VALIDATION_NO_CONTROL_CHARS']);
    expect(await codes(BugLogListQueryDto, { companyId: COMPANY, search: '100% off_x \\ ₹' })).toEqual([]);
  });

  it('a note may hold line breaks and tabs, never a NUL or another control character', async () => {
    expect(await parse(BugLogCloseDto, { note: 'fixed\r\n\tby 6b4e8bb5' }, 'body')).toEqual({ note: 'fixed\r\n\tby 6b4e8bb5' });
    expect(await codes(BugLogCloseDto, { note: 'a\u0000b' }, 'body')).toEqual(['note VALIDATION_NO_CONTROL_CHARS']);
    expect(await codes(BugLogCloseDto, { note: 'bell\u0007' }, 'body')).toEqual(['note VALIDATION_NO_CONTROL_CHARS']);
  });

  it('Mark fixed takes an optional note up to 500', async () => {
    expect(await parse(BugLogCloseDto, {}, 'body')).toEqual({});
    expect(await codes(BugLogCloseDto, { note: 'x'.repeat(501) }, 'body')).toEqual(['note VALIDATION_MAX_LENGTH']);
    expect(await codes(BugLogCloseDto, { note: 'ok', closedBy: 'me' }, 'body')).toEqual(['closedBy VALIDATION_WHITELIST']);
  });
});
