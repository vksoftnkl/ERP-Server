import {
  ConflictException,
  ForbiddenException,
  Logger,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { loadRights } from '../../../common/posting/rights';
import type { PrismaService } from '../../../database/prisma/prisma.service';
import type { ClockService } from '../../clock/clock.service';
import { FiscalYearsService, START_NEW_YEAR_MENU_ID } from './fiscal-years.service';
import { FY_ID_NAMESPACE, fiscalYearId, uuidV5 } from './fy-id';

jest.mock('../../../common/posting/rights', () => {
  const actual = jest.requireActual('../../../common/posting/rights');
  return { ...actual, loadRights: jest.fn() };
});

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const USER = '019c8ea6-19e9-78a8-b15f-749e1cde7294';
const rights = loadRights as jest.Mock;

function harness(
  o: {
    today?: string;
    latestEnd?: string | null;
    clash?: number;
    role?: 'SITE' | 'LIVE';
    insertError?: Error;
    /** A soft-deleted row with the new year's v5 fy_id is there (the UPDATE revives 1 row). */
    deletedRow?: boolean;
    partitionsError?: Error;
  } = {},
) {
  const log: string[] = [];
  const tx = {
    $queryRaw: jest.fn(async (q: readonly string[], ...values: unknown[]) => {
      const sql = q.join('?');
      log.push(
        sql.includes('FOR UPDATE')
          ? 'lock'
          : sql.includes('count(*)')
            ? 'clash'
            : sql.includes('ensure_acc_year_partitions')
              ? `tx partitions(${String(values[0])})`
              : 'other',
      );
      if (sql.includes('FOR UPDATE')) {
        return o.latestEnd === null
          ? []
          : [{ fy_id: 'fy-old', fy_year_name: '2026-2027', fy_end: o.latestEnd ?? '2027-03-31' }];
      }
      if (sql.includes('count(*)')) return [{ n: o.clash ?? 0 }];
      return [{ done: '' }];
    }),
    $executeRaw: jest.fn(async (q: readonly string[], ..._v: unknown[]) => {
      const sql = q.join('?');
      if (sql.includes('UPDATE public.fiscal_years')) {
        log.push('revive');
        return o.deletedRow ? 1 : 0;
      }
      log.push('insert');
      if (o.insertError) throw o.insertError;
      return 1;
    }),
  };
  const prisma = {
    $queryRaw: jest.fn(async (q: readonly string[], ...values: unknown[]) => {
      const sql = q.join('?');
      if (sql.includes('fn_app_settings_effective')) return [{ v: '04:00' }];
      if (sql.includes("AT TIME ZONE 'Asia/Kolkata'")) return [{ d: o.today ?? '2027-04-01' }];
      if (sql.includes('ensure_acc_year_partitions')) {
        log.push(`own-statement partitions(${String(values[0])})`);
        if (o.partitionsError) throw o.partitionsError;
        return [{ done: '' }];
      }
      return [];
    }),
    $transaction: jest.fn(async (work: (t: typeof tx) => unknown) => {
      log.push('begin');
      try {
        const out = await work(tx);
        log.push('commit');
        return out;
      } catch (e) {
        log.push('rollback');
        throw e;
      }
    }),
  };
  const context = {
    getUserId: () => USER,
    getCompanyId: () => COMPANY,
    getWorkBranchId: () => null,
  };
  const clock = { role: () => o.role ?? 'SITE' };
  const service = new FiscalYearsService(
    prisma as unknown as PrismaService,
    context as never,
    clock as unknown as ClockService,
  );
  return { service, tx, prisma, log };
}
const errorOf = async (p: Promise<unknown>) => {
  const e = await p.catch((x: unknown) => x);
  return {
    e,
    body: (e as { getResponse: () => { errors: Record<string, unknown>[] } }).getResponse(),
  };
};

beforeEach(() => {
  rights.mockReset().mockResolvedValue({ create: true });
});

describe('FiscalYearsService.startNext', () => {
  it('starts the next year OPEN, v5 id, books from its first day, partitions AFTER the commit', async () => {
    const { service, tx, log } = harness();
    await expect(service.startNext(COMPANY)).resolves.toEqual({
      fyId: fiscalYearId(COMPANY, '2027-2028'),
      fyYearName: '2027-2028',
      fyBeginDate: '2027-04-01',
      fyEndDate: '2028-03-31',
      fyStatus: 'OPEN',
      previousYear: '2026-2027',
    });
    expect(rights).toHaveBeenCalledWith(expect.anything(), USER, START_NEW_YEAR_MENU_ID);
    // ~78 CREATE TABLE … PARTITION OF never run under the transaction's 5 s timeout and its lock.
    expect(log).toEqual([
      'begin',
      'lock',
      'clash',
      'revive',
      'insert',
      'commit',
      'own-statement partitions(2027-2028)',
    ]);
    const [insertSql, ...values] = tx.$executeRaw.mock.calls[1];
    // fy_is_current is written false for the new row and no other row is touched (decision 38).
    expect(insertSql.join('?')).toContain("'OPEN', false,");
    expect(values).toEqual([
      fiscalYearId(COMPANY, '2027-2028'),
      COMPANY,
      '2027-2028',
      '2027-04-01',
      '2028-03-31',
      '2027-04-01',
      'fy-old',
      USER,
    ]);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('partitions that fail after the commit: a logged warning, the year still answered (never a 500)', async () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { service, log } = harness({
      partitionsError: new Error('canceling statement due to lock timeout'),
    });
    await expect(service.startNext(COMPANY)).resolves.toMatchObject({
      fyYearName: '2027-2028',
      fyStatus: 'OPEN',
    });
    expect(log).toEqual([
      'begin',
      'lock',
      'clash',
      'revive',
      'insert',
      'commit',
      'own-statement partitions(2027-2028)',
    ]);
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining("ensure_acc_year_partitions('2027-2028') failed after the start"),
    );
    warn.mockRestore();
  });

  it('a soft-deleted row with the same v5 id is revived in the transaction (no insert), then partitions', async () => {
    const { service, tx, log } = harness({ deletedRow: true });
    const out = await service.startNext(COMPANY);
    expect(out).toEqual({
      fyId: fiscalYearId(COMPANY, '2027-2028'),
      fyYearName: '2027-2028',
      fyBeginDate: '2027-04-01',
      fyEndDate: '2028-03-31',
      fyStatus: 'OPEN',
      previousYear: '2026-2027',
    });
    expect(log).toEqual([
      'begin',
      'lock',
      'clash',
      'revive',
      'commit',
      'own-statement partitions(2027-2028)',
    ]);
    const [sql, ...values] = tx.$executeRaw.mock.calls[0];
    const text = sql.join('?');
    // undeleted and reset exactly as the insert writes a new year; fy_is_current written false
    for (const piece of [
      'is_deleted            = false',
      'deleted_at            = NULL',
      "fy_status             = 'OPEN'",
      'fy_is_current         = false',
      'fy_lock_date          = NULL',
      'fy_closed_at          = NULL',
      'fy_is_carried_forward = false',
      'updated_at            = now()',
      'AND is_deleted = true',
    ]) {
      expect(text).toContain(piece);
    }
    expect(values).toEqual([
      '2027-2028',
      '2027-04-01',
      '2028-03-31',
      '2027-04-01',
      'fy-old',
      USER,
      fiscalYearId(COMPANY, '2027-2028'),
      COMPANY,
    ]);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
  });

  it('the namespace is fixed and the id is a name-based v5 UUID', () => {
    expect(FY_ID_NAMESPACE).toBe('15ab83ad-87e6-43f5-81bb-c0958c808fa5');
    // Python: uuid.uuid5(UUID(FY_ID_NAMESPACE), '019c8ea6-19e9-78a8-b15f-749e1cde7292:2027-2028')
    expect(fiscalYearId(COMPANY, '2027-2028')).toBe('09f03bda-a0ce-558a-aa4a-b3cc35236d20');
    expect(fiscalYearId(COMPANY.toUpperCase(), '2027-2028')).toBe(
      fiscalYearId(COMPANY, '2027-2028'),
    );
    expect(uuidV5('x')).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('LIVE answers 409 FY_START_ON_LIVE before any read', async () => {
    const { service, prisma } = harness({ role: 'LIVE' });
    const { e, body } = await errorOf(service.startNext(COMPANY));
    expect(e).toBeInstanceOf(ConflictException);
    expect(body.errors[0]).toMatchObject({ code: 'FY_START_ON_LIVE' });
    expect(rights).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('without CREATE on menu 312: 403 FY_START_RIGHT', async () => {
    rights.mockResolvedValue({ create: false, edit: true });
    const { e, body } = await errorOf(harness().service.startNext(COMPANY));
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(body.errors[0]).toMatchObject({ code: 'FY_START_RIGHT' });
  });

  it('another company: 403 AUTH_COMPANY_NOT_ALLOWED', async () => {
    const { e, body } = await errorOf(
      harness().service.startNext('019c8ea6-19e9-78a8-b15f-749e1cde7299'),
    );
    expect(e).toBeInstanceOf(ForbiddenException);
    expect(body.errors[0]).toMatchObject({ code: 'AUTH_COMPANY_NOT_ALLOWED', field: 'companyId' });
  });

  it('before the first day (31/03 business day): 422 FY_START_TOO_EARLY, nothing written', async () => {
    const { service, tx } = harness({ today: '2027-03-31' });
    const { e, body } = await errorOf(service.startNext(COMPANY));
    expect(e).toBeInstanceOf(UnprocessableEntityException);
    expect(body.errors[0]).toMatchObject({
      code: 'FY_START_TOO_EARLY',
      params: { accYear: '2027-2028', beginDate: '01/04/2027' },
    });
    expect(tx.$executeRaw).not.toHaveBeenCalled();
  });

  it('already there (found after the lock): rolled back, partitions ensured after, 409 FY_NEXT_EXISTS', async () => {
    const { service, log } = harness({ clash: 1 });
    const { e, body } = await errorOf(service.startNext(COMPANY));
    expect(e).toBeInstanceOf(ConflictException);
    expect(body.errors[0]).toMatchObject({
      code: 'FY_NEXT_EXISTS',
      params: { accYear: '2027-2028' },
    });
    expect(log).toEqual([
      'begin',
      'lock',
      'clash',
      'rollback',
      'own-statement partitions(2027-2028)',
    ]);
  });

  it('a race on insert (P2010 / 23505): rolled back, partitions ensured after, 409 FY_NEXT_EXISTS', async () => {
    const race = new Prisma.PrismaClientKnownRequestError('duplicate key', {
      code: 'P2010',
      clientVersion: 'x',
      meta: { code: '23505' },
    });
    const { service, log } = harness({ insertError: race });
    const { e, body } = await errorOf(service.startNext(COMPANY));
    expect(e).toBeInstanceOf(ConflictException);
    expect(body.errors[0]).toMatchObject({ code: 'FY_NEXT_EXISTS' });
    expect(log).toEqual([
      'begin',
      'lock',
      'clash',
      'revive',
      'insert',
      'rollback',
      'own-statement partitions(2027-2028)',
    ]);
  });

  it('a company with no year at all: 422 TXN_YEAR_NOT_SET_UP naming the year of the business day', async () => {
    const { e, body } = await errorOf(
      harness({ latestEnd: null, today: '2026-12-04' }).service.startNext(COMPANY),
    );
    expect(e).toBeInstanceOf(UnprocessableEntityException);
    // the catalogue line reads "{accYear} is not started for this company": never an empty name
    expect(body.errors[0]).toMatchObject({
      code: 'TXN_YEAR_NOT_SET_UP',
      params: { accYear: '2026-2027' },
    });
  });
});
