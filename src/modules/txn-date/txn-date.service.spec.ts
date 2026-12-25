import { UnprocessableEntityException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { resolveStatutoryLimit } from '../../common/posting/statutory.service';
import { loadDayClosed } from '../sales/posting/sales.guards';
import type { ClockService } from '../clock/clock.service';
import { businessTodayFor } from './business-day';
import { TxnDateService } from './txn-date.service';
import type { DocDateCheck, TxnDateRefusal } from './txn-date.types';

jest.mock('../sales/posting/sales.guards', () => ({ loadDayClosed: jest.fn() }));
jest.mock('../../common/posting/statutory.service', () => ({ resolveStatutoryLimit: jest.fn() }));

const COMPANY = '019c8ea6-19e9-78a8-b15f-749e1cde7292';
const BRANCH = '019c8ea6-19e9-78a8-b15f-749e1cde7293';
const USER = '019c8ea6-19e9-78a8-b15f-749e1cde7294';
const YEAR = '2026-2027';

/** What the fake database answers. */
interface World {
  cutoff: string | null;
  /** The business day the shop-clock query answers. */
  today: string;
  /** businessDateAt(docTime) answers this. */
  atDay: string;
  /** The IST calendar day now (istCalendarToday); the business day when null. */
  calendar: string | null;
  year: { status: string; begin: string; end: string; books: string | null } | null;
  lock: string | null;
  aato: string | null;
  tick: boolean | null;
  days: number | null;
  mobileMax: string | null;
}

function harness(
  over: Partial<World> = {},
  clockOver: { check?: 'OFF' | 'WARN' | 'BLOCK'; behind?: boolean } = {},
) {
  const w: World = {
    cutoff: '04:00',
    today: '2026-12-04',
    atDay: '2026-12-04',
    calendar: null,
    year: { status: 'OPEN', begin: '2026-04-01', end: '2027-03-31', books: null },
    lock: null,
    aato: 'GT_10CR',
    tick: true,
    days: null,
    mobileMax: null,
    ...over,
  };
  const sql: string[] = [];
  const queryRaw = jest.fn(async (q: readonly string[], ...values: unknown[]) => {
    const text = q.join('?');
    sql.push(text);
    if (text.includes('fn_app_settings_effective')) {
      const key = values[values.length - 1];
      if (key === 'till.day_cutoff') return w.cutoff === null ? [] : [{ v: w.cutoff }];
      return w.mobileMax === null ? [] : [{ v: w.mobileMax }];
    }
    if (text.includes('::timestamptz AT TIME ZONE')) return [{ d: w.atDay }];
    if (text.includes("to_char(now() AT TIME ZONE 'Asia/Kolkata'")) return [{ d: w.calendar ?? w.today }];
    if (text.includes("AT TIME ZONE 'Asia/Kolkata'")) return [{ d: w.today }];
    if (text.includes('FROM public.fiscal_years')) {
      return w.year
        ? [
            {
              fy_id: 'fy-1',
              fy_year_name: `${YEAR}`,
              fy_begin_date: w.year.begin,
              fy_end_date: w.year.end,
              fy_books_begin_date: w.year.books,
              fy_status: w.year.status,
              fy_is_current: true,
            },
          ]
        : [];
    }
    if (text.includes('FROM public.companys')) return [{ lock: w.lock, aato: w.aato }];
    if (text.includes('FROM public.user_master'))
      return w.tick === null ? [] : [{ tick: w.tick, days: w.days }];
    if (text.includes('SELECT now() AS now'))
      return [{ now: new Date('2026-12-04T10:00:00.000Z') }];
    throw new Error(`unexpected SQL: ${text.slice(0, 80)}`);
  });
  const client = { $queryRaw: queryRaw } as unknown as Pick<Prisma.TransactionClient, '$queryRaw'>;
  const clock = {
    settings: jest.fn(async () => ({
      check: clockOver.check ?? 'WARN',
      limitMinutes: 10,
      internetCheck: true,
    })),
    readServerClock: jest.fn(async () => ({
      behind: clockOver.behind ?? false,
      markAt: clockOver.behind ? '2026-12-04T12:32:00.000Z' : null,
      serverTime: '2026-12-04T10:00:00.000Z',
    })),
  };
  const service = new TxnDateService(clock as unknown as ClockService);
  return { w, client, queryRaw, clock, service, sql };
}

const check = (over: Partial<DocDateCheck> = {}): DocDateCheck => ({
  companyId: COMPANY,
  branchId: BRANCH,
  accYear: YEAR,
  docDate: '2026-12-04',
  field: 'header.date',
  userId: USER,
  ...over,
});
const codes = (rs: TxnDateRefusal[]) => rs.map((r) => (r.rule ? `${r.code}:${r.rule}` : r.code));

const dayClosed = loadDayClosed as jest.Mock;
const statutory = resolveStatutoryLimit as jest.Mock;

beforeEach(() => {
  dayClosed.mockReset().mockResolvedValue(false);
  statutory.mockReset().mockResolvedValue(null);
});

describe('TxnDateService.window', () => {
  const win = (over: Partial<World> = {}) => {
    const h = harness(over);
    return h.service.window(h.client, {
      companyId: COMPANY,
      branchId: BRANCH,
      accYear: YEAR,
      userId: USER,
    });
  };

  it('no tick: today only, minReason TODAY_ONLY, canChangeDate false', async () => {
    const w = await win({ tick: false, days: 5 });
    expect(w).toMatchObject({
      businessToday: '2026-12-04',
      dayCutoff: '04:00',
      minDate: '2026-12-04',
      maxDate: '2026-12-04',
      minReason: 'TODAY_ONLY',
      maxReason: 'TODAY',
      canChangeDate: false,
      backDateDays: null,
      yearStatus: 'OPEN',
      clock: { check: 'WARN', limitMinutes: 10 },
    });
    expect(w.serverTime).toBe('2026-12-04T15:30:00.000+05:30');
  });

  it('tick + N: N days back (USER_DAYS); tick + blank: the books begin', async () => {
    expect(await win({ days: 3 })).toMatchObject({
      minDate: '2026-12-01',
      minReason: 'USER_DAYS',
      backDateDays: 3,
      canChangeDate: true,
    });
    expect(await win({ days: null })).toMatchObject({
      minDate: '2026-04-01',
      minReason: 'BOOKS_BEGIN',
      backDateDays: null,
      booksBegin: '2026-04-01',
    });
  });

  it('tick + 0 days: one day to pick, so no change of date', async () => {
    expect(await win({ days: 0 })).toMatchObject({
      minDate: '2026-12-04',
      canChangeDate: false,
      minReason: 'USER_DAYS',
    });
  });

  it('the books lock raises the floor to the day after it', async () => {
    expect(await win({ lock: '2026-09-30' })).toMatchObject({
      minDate: '2026-10-01',
      minReason: 'BOOKS_LOCK',
      booksLockDate: '2026-09-30',
    });
  });

  it('a books-begin later than the year start is the floor', async () => {
    expect(
      await win({
        year: { status: 'OPEN', begin: '2026-04-01', end: '2027-03-31', books: '2026-06-15' },
      }),
    ).toMatchObject({ booksBegin: '2026-06-15', minDate: '2026-06-15', minReason: 'BOOKS_BEGIN' });
  });

  it('a closed year offers no day', async () => {
    expect(
      await win({
        year: { status: 'CLOSED', begin: '2026-04-01', end: '2027-03-31', books: null },
      }),
    ).toMatchObject({
      yearStatus: 'CLOSED',
      minDate: null,
      maxDate: null,
      minReason: null,
      maxReason: null,
      canChangeDate: false,
    });
  });

  it('a year not set up is 422 TXN_YEAR_NOT_SET_UP on accYear', async () => {
    const refusal = await win({ year: null }).catch((e: unknown) => e);
    expect(refusal).toBeInstanceOf(UnprocessableEntityException);
    expect((refusal as UnprocessableEntityException).getResponse()).toMatchObject({
      errors: [{ field: 'accYear', code: 'TXN_YEAR_NOT_SET_UP', params: { accYear: YEAR } }],
    });
  });

  it('an old year after 31/03: ends at YEAR_END', async () => {
    expect(
      await win({
        today: '2027-04-02',
        year: { status: 'OPEN', begin: '2026-04-01', end: '2027-03-31', books: null },
      }),
    ).toMatchObject({ maxDate: '2027-03-31', maxReason: 'YEAR_END', minDate: '2026-04-01' });
    // No tick after 31/03: today is outside the old year → nothing fits.
    expect(await win({ tick: false, today: '2027-04-02' })).toMatchObject({
      minDate: null,
      maxDate: null,
      canChangeDate: false,
    });
  });
});

describe('TxnDateService.checkDocDate — NEW', () => {
  it('passes today for a user without the tick', async () => {
    const h = harness({ tick: false });
    expect(await h.service.checkDocDate(h.client, check())).toEqual([]);
  });

  it('runs the rules in order and collects every refusal', async () => {
    // Behind clock (BLOCK), a closed year, a date before the lock, without the tick.
    const h = harness(
      {
        tick: false,
        lock: '2026-11-30',
        year: { status: 'CLOSED', begin: '2026-04-01', end: '2027-03-31', books: null },
      },
      { check: 'BLOCK', behind: true },
    );
    const out = await h.service.checkDocDate(h.client, check({ docDate: '2026-11-15' }));
    expect(codes(out)).toEqual([
      'TXN_CLOCK_BEHIND_LAST_ENTRY',
      'VCH_YEAR_CLOSED',
      'TXN_DATE_BOOKS_LOCKED',
      'TXN_DATE_NO_RIGHT',
    ]);
    expect(out[0].params).toEqual({
      serverTime: '04/12/2026 03:30 PM',
      markAt: '04/12/2026 06:02 PM',
    });
    expect(out[2].params).toEqual({
      date: '15/11/2026',
      lockDate: '30/11/2026',
      firstDate: '01/12/2026',
    });
    expect(out[3].params).toEqual({ today: '04/12/2026', date: '15/11/2026' });
  });

  it('rule 1 in WARN is a warning; OFF reads no mark', async () => {
    const warn = harness({}, { check: 'WARN', behind: true });
    const out = await warn.service.checkDocDate(warn.client, check());
    expect(out).toEqual([
      expect.objectContaining({ code: 'TXN_CLOCK_BEHIND_LAST_ENTRY', warning: true }),
    ]);
    await expect(warn.service.assertDocDate(warn.client, check())).resolves.toHaveLength(1);

    const off = harness({}, { check: 'OFF', behind: true });
    expect(await off.service.checkDocDate(off.client, check())).toEqual([]);
    expect(off.clock.readServerClock).not.toHaveBeenCalled();
  });

  it('rule 2 stops at a year not set up', async () => {
    const h = harness({ year: null });
    expect(codes(await h.service.checkDocDate(h.client, check({ docDate: '2099-01-01' })))).toEqual(
      ['TXN_YEAR_NOT_SET_UP'],
    );
  });

  it('rule 4: outside the year, or before the books begin (rule=BOOKS_BEGIN)', async () => {
    const h = harness({
      year: { status: 'OPEN', begin: '2026-04-01', end: '2027-03-31', books: '2026-06-15' },
    });
    expect(codes(await h.service.checkDocDate(h.client, check({ docDate: '2026-03-31' })))).toEqual(
      ['TXN_DATE_OUTSIDE_YEAR'],
    );
    const before = await h.service.checkDocDate(h.client, check({ docDate: '2026-06-14' }));
    expect(codes(before)).toEqual(['TXN_DATE_OUTSIDE_YEAR:BOOKS_BEGIN']);
    expect(before[0].params).toEqual({ date: '14/06/2026', booksBegin: '15/06/2026' });
  });

  it('rule 5: after the business day is FUTURE', async () => {
    const h = harness();
    const out = await h.service.checkDocDate(h.client, check({ docDate: '2026-12-05' }));
    expect(codes(out)).toEqual(['TXN_DATE_FUTURE']);
    expect(out[0].params).toEqual({ date: '05/12/2026', today: '04/12/2026' });
  });

  it('rule 8: tick + N refuses before today − N', async () => {
    const h = harness({ days: 3 });
    expect(await h.service.checkDocDate(h.client, check({ docDate: '2026-12-01' }))).toEqual([]);
    const out = await h.service.checkDocDate(h.client, check({ docDate: '2026-11-30' }));
    expect(codes(out)).toEqual(['TXN_DATE_BEYOND_USER_DAYS']);
    expect(out[0].params).toMatchObject({ days: '3', firstDate: '01/12/2026' });
  });

  it('rule 9: a closed till day refuses TILL documents only', async () => {
    dayClosed.mockResolvedValue(true);
    const h = harness();
    expect(codes(await h.service.checkDocDate(h.client, check({ kind: 'TILL' })))).toEqual([
      'SALES_DAY_CLOSED',
    ]);
    expect(await h.service.checkDocDate(h.client, check({ kind: 'OTHER' }))).toEqual([]);
    expect(dayClosed).toHaveBeenCalledWith(h.client, COMPANY, BRANCH, '2026-12-04');
  });

  it('assertDocDate throws 422 with every refusal and its params', async () => {
    const h = harness({ tick: false });
    const err = await h.service
      .assertDocDate(h.client, check({ docDate: '2026-12-01' }))
      .catch((e: unknown) => e);
    expect(err).toBeInstanceOf(UnprocessableEntityException);
    expect((err as UnprocessableEntityException).getResponse()).toMatchObject({
      success: false,
      errors: [
        { field: 'header.date', code: 'TXN_DATE_NO_RIGHT', params: { today: '04/12/2026' } },
      ],
    });
  });
});

describe('TxnDateService.checkDocDate — kinds', () => {
  it('SETUP: no day limit, the books begin judged, the lock applies, the tick needed', async () => {
    const h = harness({
      days: 2,
      year: { status: 'OPEN', begin: '2026-04-01', end: '2027-03-31', books: '2026-06-15' },
    });
    expect(
      await h.service.checkDocDate(h.client, check({ kind: 'SETUP', docDate: '2026-06-15' })),
    ).toEqual([]);
    expect(
      await h.service.checkDocDate(h.client, check({ kind: 'SETUP', docDate: '2026-07-01' })),
    ).toEqual([]);
    expect(
      codes(
        await h.service.checkDocDate(h.client, check({ kind: 'SETUP', docDate: '2026-06-14' })),
      ),
    ).toEqual(['TXN_DATE_OUTSIDE_YEAR:BOOKS_BEGIN']);
    const locked = harness({ lock: '2026-06-30' });
    expect(
      codes(
        await locked.service.checkDocDate(
          locked.client,
          check({ kind: 'SETUP', docDate: '2026-06-30' }),
        ),
      ),
    ).toEqual(['TXN_DATE_BOOKS_LOCKED']);
    const noTick = harness({ tick: false });
    expect(
      codes(
        await noTick.service.checkDocDate(
          noTick.client,
          check({ kind: 'SETUP', docDate: '2026-07-01' }),
        ),
      ),
    ).toEqual(['TXN_DATE_NO_RIGHT']);
  });

  it('MOBILE: judged on the business day of its own time (01:30 IST on 04/12 = 03/12), 7–8 skipped', async () => {
    const h = harness({ tick: false, days: 0, atDay: '2026-12-03' });
    const out = await h.service.checkDocDate(
      h.client,
      check({ kind: 'MOBILE', docDate: '2026-12-04', docTime: '2026-12-03T20:00:00.000Z' }),
    );
    expect(out).toEqual([]);
    const at = h.queryRaw.mock.calls.find(([q]) =>
      q.join('?').includes('::timestamptz AT TIME ZONE'),
    );
    expect(at?.slice(1)).toEqual([new Date('2026-12-03T20:00:00.000Z'), '04:00:00']);
  });

  it('MOBILE: max age (default 7, the setting when set), the closed day, the lock', async () => {
    const old = harness({ atDay: '2026-11-26' });
    expect(
      codes(
        await old.service.checkDocDate(
          old.client,
          check({ kind: 'MOBILE', docTime: '2026-11-26T05:00:00Z' }),
        ),
      ),
    ).toEqual(['TXN_MOBILE_DATE_TOO_OLD']);
    const set = harness({ atDay: '2026-11-26', mobileMax: '10' });
    expect(
      await set.service.checkDocDate(
        set.client,
        check({ kind: 'MOBILE', docTime: '2026-11-26T05:00:00Z' }),
      ),
    ).toEqual([]);
    dayClosed.mockResolvedValue(true);
    const closed = harness();
    expect(
      codes(
        await closed.service.checkDocDate(
          closed.client,
          check({ kind: 'MOBILE', docTime: '2026-12-04T05:00:00Z' }),
        ),
      ),
    ).toEqual(['SALES_DAY_CLOSED']);
  });

  it('MOBILE noTill (a stock document): a closed till day passes, the age limit and the lock stay', async () => {
    dayClosed.mockResolvedValue(true);
    const run = async (docDate: string, world: Partial<World> = {}) => {
      const h = harness({ tick: false, ...world });
      return codes(await h.service.checkDocDate(h.client, check({ kind: 'MOBILE', noTill: true, docDate })));
    };
    expect(await run('2026-11-27')).toEqual([]);
    expect(await run('2026-11-26')).toEqual(['TXN_MOBILE_DATE_TOO_OLD']);
    expect(await run('2026-12-05')).toEqual(['TXN_DATE_FUTURE']);
    expect(await run('2026-12-03', { lock: '2026-12-03' })).toEqual(['TXN_DATE_BOOKS_LOCKED']);
    expect(dayClosed).not.toHaveBeenCalled();
  });
});

describe('TxnDateService.checkDocDate — amend / cancel (B1)', () => {
  it('amend, same date, on a closed till day → SALES_DAY_CLOSED rule=CHANGE', async () => {
    dayClosed.mockResolvedValue(true);
    const h = harness();
    const out = await h.service.checkDocDate(
      h.client,
      check({ kind: 'TILL', mode: 'AMEND', storedDate: '2026-12-04' }),
    );
    expect(codes(out)).toEqual(['SALES_DAY_CLOSED:CHANGE']);
  });

  it('amend, same date, in locked books → TXN_DATE_BOOKS_LOCKED rule=CHANGE', async () => {
    const h = harness({ lock: '2026-11-30' });
    const out = await h.service.checkDocDate(
      h.client,
      check({ mode: 'AMEND', docDate: '2026-11-20', storedDate: '2026-11-20' }),
    );
    expect(codes(out)).toEqual(['TXN_DATE_BOOKS_LOCKED:CHANGE']);
    expect(out[0].params).toMatchObject({ date: '20/11/2026', lockDate: '30/11/2026' });
  });

  it('amend, same date, a back-dated document by a user without the tick passes', async () => {
    const h = harness({ tick: false });
    expect(
      await h.service.checkDocDate(
        h.client,
        check({ mode: 'AMEND', docDate: '2026-11-20', storedDate: '2026-11-20' }),
      ),
    ).toEqual([]);
  });

  it('date changed without the tick → TXN_DATE_NO_RIGHT rule=CHANGE (plus the new-date list)', async () => {
    const h = harness({ tick: false });
    const out = await h.service.checkDocDate(
      h.client,
      check({ mode: 'AMEND', docDate: '2026-12-04', storedDate: '2026-12-03' }),
    );
    expect(codes(out)).toEqual(['TXN_DATE_NO_RIGHT:CHANGE']);
    expect(out[0].params).toEqual({ date: '03/12/2026' });
  });

  it('a back-dated new date without the tick: ONE TXN_DATE_NO_RIGHT (rule=CHANGE), not the plain one too', async () => {
    const h = harness({ tick: false });
    const out = await h.service.checkDocDate(
      h.client,
      check({ mode: 'AMEND', docDate: '2026-12-02', storedDate: '2026-12-03' }),
    );
    expect(codes(out)).toEqual(['TXN_DATE_NO_RIGHT:CHANGE']);
    // the rest of the new-date list still runs: a back-dated move into locked books adds its own refusal
    const locked = harness({ tick: false, lock: '2026-12-01' });
    expect(
      codes(
        await locked.service.checkDocDate(
          locked.client,
          check({ mode: 'AMEND', docDate: '2026-12-01', storedDate: '2026-12-03' }),
        ),
      ),
    ).toEqual(['TXN_DATE_NO_RIGHT:CHANGE', 'TXN_DATE_BOOKS_LOCKED']);
    // a NEW document dated back without the tick keeps the plain one
    expect(codes(await h.service.checkDocDate(h.client, check({ docDate: '2026-12-02' })))).toEqual(
      ['TXN_DATE_NO_RIGHT'],
    );
  });

  it('FROM a locked or closed day → refused', async () => {
    const locked = harness({ lock: '2026-11-30' });
    expect(
      codes(
        await locked.service.checkDocDate(
          locked.client,
          check({ mode: 'AMEND', docDate: '2026-12-02', storedDate: '2026-11-29' }),
        ),
      ),
    ).toEqual(['TXN_DATE_BOOKS_LOCKED:CHANGE']);
    dayClosed.mockImplementation(
      async (_c: unknown, _co: string, _b: string, d: string) => d === '2026-12-01',
    );
    const closed = harness();
    expect(
      codes(
        await closed.service.checkDocDate(
          closed.client,
          check({ kind: 'TILL', mode: 'AMEND', docDate: '2026-12-02', storedDate: '2026-12-01' }),
        ),
      ),
    ).toEqual(['SALES_DAY_CLOSED:CHANGE']);
  });

  it('INTO a locked or closed day → refused', async () => {
    const locked = harness({ lock: '2026-11-30' });
    expect(
      codes(
        await locked.service.checkDocDate(
          locked.client,
          check({ mode: 'AMEND', docDate: '2026-11-29', storedDate: '2026-12-02' }),
        ),
      ),
    ).toEqual(['TXN_DATE_BOOKS_LOCKED']);
    dayClosed.mockImplementation(
      async (_c: unknown, _co: string, _b: string, d: string) => d === '2026-12-01',
    );
    const closed = harness();
    expect(
      codes(
        await closed.service.checkDocDate(
          closed.client,
          check({ kind: 'TILL', mode: 'AMEND', docDate: '2026-12-01', storedDate: '2026-12-02' }),
        ),
      ),
    ).toEqual(['SALES_DAY_CLOSED']);
  });

  it('into another year → TXN_DATE_OUTSIDE_YEAR', async () => {
    const h = harness({ today: '2027-04-02' });
    expect(
      codes(
        await h.service.checkDocDate(
          h.client,
          check({ mode: 'AMEND', docDate: '2027-04-01', storedDate: '2027-03-30' }),
        ),
      ),
    ).toEqual(['TXN_DATE_OUTSIDE_YEAR']);
  });

  it('cancel on a closed day → SALES_DAY_CLOSED; in locked books → rule=CHANGE', async () => {
    dayClosed.mockResolvedValue(true);
    const closed = harness();
    expect(
      codes(
        await closed.service.checkDocDate(
          closed.client,
          check({ kind: 'TILL', mode: 'CANCEL', storedDate: '2026-12-04' }),
        ),
      ),
    ).toEqual(['SALES_DAY_CLOSED:CHANGE']);
    dayClosed.mockResolvedValue(false);
    const locked = harness({ lock: '2026-11-30' });
    expect(
      codes(
        await locked.service.checkDocDate(
          locked.client,
          check({ mode: 'CANCEL', docDate: '2026-11-10', storedDate: '2026-11-10' }),
        ),
      ),
    ).toEqual(['TXN_DATE_BOOKS_LOCKED:CHANGE']);
  });
});

describe('TxnDateService.checkDocDate — e-invoice age (rule 10)', () => {
  const cap = (value: number, enforce: 'REFUSE' | 'WARN' = 'REFUSE') => ({ value, enforce });

  it('GT_10CR, applicable, B2B: 31 days → refused, 30 → OK', async () => {
    statutory.mockResolvedValue(cap(30));
    const h = harness({ days: null });
    const old = await h.service.checkDocDate(
      h.client,
      check({ docDate: '2026-11-03', einv: { b2b: true, applicable: true } }),
    );
    expect(codes(old)).toEqual(['SALES_EINV_DATE_TOO_OLD']);
    expect(old[0].params).toMatchObject({ days: '30', age: '31' });
    expect(statutory).toHaveBeenCalledWith(
      h.client,
      COMPANY,
      'EINV_REPORT_DAYS',
      '2026-11-03',
      'ALL',
      'GT_10CR',
    );
    expect(
      await h.service.checkDocDate(
        h.client,
        check({ docDate: '2026-11-04', einv: { b2b: true, applicable: true } }),
      ),
    ).toEqual([]);
  });

  it('B2C, not applicable, or no row for the class → no cap', async () => {
    statutory.mockResolvedValue(cap(30));
    const h = harness();
    expect(
      await h.service.checkDocDate(
        h.client,
        check({ docDate: '2026-11-01', einv: { b2b: false, applicable: true } }),
      ),
    ).toEqual([]);
    expect(
      await h.service.checkDocDate(
        h.client,
        check({ docDate: '2026-11-01', einv: { b2b: true, applicable: false } }),
      ),
    ).toEqual([]);
    statutory.mockResolvedValue(null);
    const le5 = harness({ aato: 'LE_5CR' });
    expect(
      await le5.service.checkDocDate(
        le5.client,
        check({ docDate: '2026-11-01', einv: { b2b: true, applicable: true } }),
      ),
    ).toEqual([]);
    expect(statutory).toHaveBeenLastCalledWith(
      le5.client,
      COMPANY,
      'EINV_REPORT_DAYS',
      '2026-11-01',
      'ALL',
      'LE_5CR',
    );
  });

  it('WARN enforce is a warning, not a refusal', async () => {
    statutory.mockResolvedValue(cap(30, 'WARN'));
    const h = harness();
    const warnings = await h.service.assertDocDate(
      h.client,
      check({ docDate: '2026-11-01', einv: { b2b: true, applicable: true } }),
    );
    expect(warnings).toEqual([
      expect.objectContaining({ code: 'SALES_EINV_DATE_TOO_OLD', warning: true }),
    ]);
  });
});

describe('TxnDateService helpers', () => {
  const s = harness().service;

  it('party date: never after the document; mayFollowDoc: never after today', () => {
    expect(
      s.checkPartyDate({
        docDate: '2026-12-04',
        partyDate: '2026-12-03',
        field: 'challanDate',
        label: 'challan date',
      }),
    ).toEqual([]);
    expect(
      codes(
        s.checkPartyDate({
          docDate: '2026-12-04',
          partyDate: '2026-12-05',
          field: 'challanDate',
          label: 'challan date',
        }),
      ),
    ).toEqual(['TXN_PARTY_DATE_AFTER_DOC']);
    expect(
      codes(
        s.checkPartyDate({
          docDate: '2026-12-01',
          partyDate: '2026-12-05',
          field: 'invDate',
          label: 'invoice date',
          mayFollowDoc: true,
          today: '2026-12-04',
        }),
      ),
    ).toEqual(['TXN_PARTY_DATE_FUTURE']);
    expect(
      s.checkPartyDate({ docDate: '2026-12-04', partyDate: null, field: 'x', label: 'x' }),
    ).toEqual([]);
  });

  it('decision 04-12 (b): on a document dated the business day a party date may be the IST calendar day', () => {
    // 05/12 02:00 IST, cut-off 04:00: business day 04/12, calendar 05/12
    const at0200 = { today: '2026-12-04', calendarToday: '2026-12-05' };
    const party = (docDate: string, partyDate: string, more: Record<string, unknown> = at0200) =>
      s.checkPartyDate({ docDate, partyDate, field: 'challanDate', label: 'challan date', ...more });
    expect(party('2026-12-04', '2026-12-05')).toEqual([]);
    expect(party('2026-12-04', '2026-12-06')).toEqual([
      {
        code: 'TXN_PARTY_DATE_AFTER_DOC',
        field: 'challanDate',
        message: "The challan date 2026-12-06 is after the document date 2026-12-04 and today's date 2026-12-05",
        params: { label: 'challan date', partyDate: '06/12/2026', docDate: '04/12/2026', maxDate: '05/12/2026' },
      },
    ]);
    // a back-dated document keeps the strict rule
    expect(codes(party('2026-12-03', '2026-12-04'))).toEqual(['TXN_PARTY_DATE_AFTER_DOC']);
    expect(party('2026-12-03', '2026-12-04')[0].params).toEqual({
      label: 'challan date',
      partyDate: '04/12/2026',
      docDate: '03/12/2026',
    });
    // after the cut-off the two days agree: nothing relaxed; without calendarToday nothing changes
    expect(codes(party('2026-12-04', '2026-12-05', { today: '2026-12-04', calendarToday: '2026-12-04' }))).toEqual(['TXN_PARTY_DATE_AFTER_DOC']);
    expect(codes(party('2026-12-04', '2026-12-05', { today: '2026-12-04' }))).toEqual(['TXN_PARTY_DATE_AFTER_DOC']);
    // mayFollowDoc: "today" is the later of the two
    expect(party('2026-12-01', '2026-12-05', { ...at0200, mayFollowDoc: true })).toEqual([]);
    expect(codes(party('2026-12-01', '2026-12-06', { ...at0200, mayFollowDoc: true }))).toEqual(['TXN_PARTY_DATE_FUTURE']);
  });

  it('partyDateDays: the business day (cut-off) and the IST calendar day, both from the DB clock', async () => {
    const h = harness({ today: '2026-12-04', calendar: '2026-12-05' });
    await expect(h.service.partyDateDays(h.client, { companyId: COMPANY, branchId: BRANCH })).resolves.toEqual({
      today: '2026-12-04',
      calendarToday: '2026-12-05',
    });
    const cal = h.sql.filter((q) => q.includes("to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')"));
    expect(cal).toHaveLength(1);
  });

  it('plan date: never before the document', () => {
    expect(
      codes(
        s.checkPlanDate({
          docDate: '2026-12-04',
          planDate: '2026-12-03',
          field: 'dueDate',
          label: 'due date',
        }),
      ),
    ).toEqual(['TXN_PLAN_DATE_BEFORE_DOC']);
    expect(
      s.checkPlanDate({
        docDate: '2026-12-04',
        planDate: '2026-12-04',
        field: 'dueDate',
        label: 'due date',
      }),
    ).toEqual([]);
  });

  it('bank event: no tick needed; never after today, in locked books or a shut year', async () => {
    const h = harness({
      tick: false,
      lock: '2026-11-30',
      year: { status: 'LOCKED', begin: '2026-04-01', end: '2027-03-31', books: null },
    });
    const out = await h.service.checkBankEventDate(h.client, {
      companyId: COMPANY,
      accYear: YEAR,
      eventDate: '2026-11-30',
      field: 'clearDate',
      label: 'clearing date',
      today: '2026-12-04',
    });
    expect(codes(out)).toEqual(['TXN_DATE_BOOKS_LOCKED', 'VCH_YEAR_CLOSED']);
    const future = harness();
    expect(
      codes(
        await future.service.checkBankEventDate(future.client, {
          companyId: COMPANY,
          accYear: YEAR,
          eventDate: '2026-12-05',
          field: 'clearDate',
          label: 'clearing date',
          today: '2026-12-04',
        }),
      ),
    ).toEqual(['TXN_PARTY_DATE_FUTURE']);
  });
});

describe('businessToday (the shop clock, not the session zone)', () => {
  it('names Asia/Kolkata in the SQL and binds the branch cut-off as the interval', async () => {
    // At 00:30 IST the DB answers the previous day under a 04:00 cut-off; at 04:30 the same day.
    // A UTC session cannot change this: the zone is in the expression, not taken from the session.
    for (const [cutoff, answer] of [
      ['04:00', '2026-12-03'],
      ['4:30', '2026-12-04'],
    ] as const) {
      const h = harness({ cutoff, today: answer });
      await expect(
        h.service.businessToday(h.client, { companyId: COMPANY, branchId: BRANCH }),
      ).resolves.toBe(answer);
      const [day] = h.queryRaw.mock.calls.filter(([q]) =>
        q.join('?').includes("AT TIME ZONE 'Asia/Kolkata'"),
      );
      expect(day[0].join('?')).toContain("(now() AT TIME ZONE 'Asia/Kolkata') - ?::interval");
      expect(day.slice(1)).toEqual([cutoff === '4:30' ? '04:30:00' : '04:00:00']);
      const [cut] = h.queryRaw.mock.calls.filter(([q]) =>
        q.join('?').includes('fn_app_settings_effective'),
      );
      expect(cut.slice(1)).toEqual([COMPANY, BRANCH, 'till.day_cutoff']);
    }
  });

  it('no setting → 04:00; a bad branch id is not cast (company-level cut-off)', async () => {
    const h = harness({ cutoff: null });
    await businessTodayFor(h.client, { companyId: COMPANY, branchId: 'not-a-uuid' });
    const [cut] = h.queryRaw.mock.calls.filter(([q]) =>
      q.join('?').includes('fn_app_settings_effective'),
    );
    expect(cut.slice(1)).toEqual([COMPANY, null, 'till.day_cutoff']);
    const [day] = h.queryRaw.mock.calls.filter(([q]) =>
      q.join('?').includes("AT TIME ZONE 'Asia/Kolkata'"),
    );
    expect(day.slice(1)).toEqual(['04:00:00']);
  });
});

describe('P2-2 additions (owner decisions 12-12)', () => {
  it('Q3: SETUP dated exactly the books-begin date passes rule 5 even when it is after today; a later SETUP date does not', async () => {
    const h = harness({ today: '2026-12-04', year: { status: 'OPEN', begin: '2026-04-01', end: '2027-03-31', books: '2026-12-10' } });
    expect(codes(await h.service.checkDocDate(h.client, check({ kind: 'SETUP', docDate: '2026-12-10' })))).toEqual([]);
    expect(codes(await h.service.checkDocDate(h.client, check({ kind: 'SETUP', docDate: '2026-12-11' })))).toEqual([
      'TXN_DATE_FUTURE',
    ]);
    // OTHER keeps rule 5 on the books-begin date too
    expect(codes(await h.service.checkDocDate(h.client, check({ kind: 'OTHER', docDate: '2026-12-10' })))).toEqual([
      'TXN_DATE_FUTURE',
    ]);
  });

  it('a null branch (company-wide SETUP / a TILL document with no branch) skips rule 9 and never casts it', async () => {
    const h = harness();
    expect(codes(await h.service.checkDocDate(h.client, check({ branchId: null, kind: 'TILL' })))).toEqual([]);
    expect(dayClosed).not.toHaveBeenCalled();
    expect(codes(await h.service.checkDocDate(h.client, check({ branchId: null, kind: 'SETUP', docDate: '2026-12-05' })))).toEqual([
      'TXN_DATE_FUTURE',
    ]);
  });

  it('Q8: checkSourceDate — TXN_DATE_BEFORE_SOURCE only when the document is dated before its source', () => {
    const h = harness();
    const p = { field: 'header.docDate', sourceLabel: 'GRN', sourceRef: 'GRN/1' };
    expect(h.service.checkSourceDate({ ...p, docDate: '2026-12-04', sourceDate: '2026-12-04' })).toEqual([]);
    expect(h.service.checkSourceDate({ ...p, docDate: '2026-12-04', sourceDate: null })).toEqual([]);
    expect(h.service.checkSourceDate({ ...p, docDate: '2026-12-03', sourceDate: '2026-12-04' })).toEqual([
      {
        code: 'TXN_DATE_BEFORE_SOURCE',
        field: 'header.docDate',
        message: '2026-12-03 is before the GRN GRN/1 it comes from (dated 2026-12-04)',
        params: { date: '03/12/2026', sourceLabel: 'GRN', sourceRef: 'GRN/1', sourceDate: '04/12/2026' },
      },
    ]);
  });
});
