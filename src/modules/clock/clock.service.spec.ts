import { ForbiddenException, UnprocessableEntityException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../database/prisma/prisma.service';
import type { AppSettingValueService } from '../settings/appSettings/app-setting-value.service';
import { ClockService, readClockSettings, remoteTimeOf, type FetchedTime } from './clock.service';
import { resetServerRoleWarningForTests, resolveServerRole } from './server-role';

const USER = '019c8ea6-19e9-78a8-b15f-749e1cde7294';
const NOW = Date.parse('2026-12-04T10:00:00.000Z'); // 03:30 PM IST

/** ClockService with Node's clock and the internet GET under the spec's control. */
class TestClock extends ClockService {
  now = NOW;
  fetches: boolean[] = [];
  fetchImpl: (insecure: boolean) => Promise<FetchedTime> = async () => ({
    status: 200,
    body: JSON.stringify({ data: { epochMs: this.now } }),
    dateHeader: null,
  });
  protected override nowMs(): number {
    return this.now;
  }
  protected override fetchTime(_url: string, insecure: boolean): Promise<FetchedTime> {
    this.fetches.push(insecure);
    return this.fetchImpl(insecure);
  }
}

function harness(
  o: {
    check?: string;
    limit?: string;
    internet?: string;
    role?: 'SITE' | 'LIVE';
    url?: string;
    superAdmin?: boolean;
  } = {},
) {
  const prisma = {
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn().mockResolvedValue(1),
    clockEvent: { create: jest.fn().mockResolvedValue({}) },
    userMaster: { findFirst: jest.fn(), findUnique: jest.fn() },
  };
  const values: Record<string, string> = {
    'system.clock_check': o.check ?? 'BLOCK',
    'system.clock_limit_minutes': o.limit ?? '10',
    'system.clock_internet_check': o.internet ?? 'true',
  };
  const appSettings = {
    resolveEffective: jest.fn(async () =>
      Object.entries(values).map(([asdKey, value]) => ({ asdKey, value })),
    ),
  };
  const config = {
    get: jest.fn((key: string) =>
      key === 'server.role'
        ? (o.role ?? 'SITE')
        : key === 'clock.internetUrl'
          ? (o.url ?? '')
          : undefined,
    ),
  };
  const context = {
    getUserId: () => USER,
    getDeviceId: () => null,
    getCompanyId: () => null,
    getWorkBranchId: () => null,
  };
  const clock = new TestClock(
    prisma as unknown as PrismaService,
    appSettings as unknown as AppSettingValueService,
    config as unknown as ConfigService,
    context as never,
  );
  return { clock, prisma, appSettings };
}
const minutesOff = (m: number) => new Date(NOW + m * 60_000).toISOString();
const events = (prisma: { clockEvent: { create: jest.Mock } }) =>
  prisma.clockEvent.create.mock.calls.map(([a]) => `${a.data.ckeKind}:${a.data.ckeAction}`);
const errorOf = async (p: Promise<unknown>) => {
  const e = await p.catch((x: unknown) => x);
  return {
    e,
    body: (e as { getResponse?: () => unknown }).getResponse?.() as {
      errors: Record<string, unknown>[];
    },
  };
};

describe('ClockService.judgePcTime', () => {
  it('no header, an unreadable one, or OFF: passes and logs nothing', async () => {
    const { clock, prisma } = harness();
    await clock.judgePcTime({ pcTime: null, at: 'SAVE' });
    await clock.judgePcTime({ pcTime: 'yesterday', at: 'SAVE' });
    const off = harness({ check: 'OFF' });
    await off.clock.judgePcTime({ pcTime: minutesOff(60), at: 'SAVE' });
    expect(prisma.clockEvent.create).not.toHaveBeenCalled();
    expect(off.prisma.clockEvent.create).not.toHaveBeenCalled();
  });

  it('within the limit passes', async () => {
    const { clock, prisma } = harness();
    await clock.judgePcTime({ pcTime: minutesOff(10), at: 'LOGIN' });
    expect(prisma.clockEvent.create).not.toHaveBeenCalled();
  });

  it('BLOCK, 11 minutes off: 403 at login, 422 on a write, AUTH_CLOCK_SKEW source=pc with params', async () => {
    const { clock, prisma } = harness();
    const login = await errorOf(clock.judgePcTime({ pcTime: minutesOff(-11), at: 'LOGIN' }));
    expect(login.e).toBeInstanceOf(ForbiddenException);
    expect(login.body.errors[0]).toMatchObject({
      code: 'AUTH_CLOCK_SKEW',
      source: 'pc',
      field: 'x-client-time',
      params: { pcTime: '04/12/2026 03:19 PM', serverTime: '04/12/2026 03:30 PM', minutes: '11' },
    });
    const save = await errorOf(
      clock.judgePcTime({ pcTime: minutesOff(11), at: 'SAVE', route: 'POST /x' }),
    );
    expect(save.e).toBeInstanceOf(UnprocessableEntityException);
    expect(events(prisma)).toEqual(['PC_LOGIN:REFUSED', 'PC_SAVE:REFUSED']);
  });

  it('WARN: a WARNED row; on writes at most once per user per hour', async () => {
    const { clock, prisma } = harness({ check: 'WARN' });
    await clock.judgePcTime({ pcTime: minutesOff(30), at: 'SAVE' });
    clock.now += 30 * 60_000;
    await clock.judgePcTime({
      pcTime: new Date(clock.now + 30 * 60_000).toISOString(),
      at: 'SAVE',
    });
    clock.now += 31 * 60_000;
    await clock.judgePcTime({
      pcTime: new Date(clock.now + 30 * 60_000).toISOString(),
      at: 'SAVE',
    });
    expect(events(prisma)).toEqual(['PC_SAVE:WARNED', 'PC_SAVE:WARNED']);
  });
});

describe('ClockService — the mark', () => {
  const reading = (behind: boolean) => [
    { mark: new Date('2026-12-04T12:32:00.000Z'), now: new Date(NOW), behind },
  ];

  it('reads behind with the limit bound, from the client it is given (the document transaction)', async () => {
    const { clock } = harness({ limit: '15' });
    const tx = { $queryRaw: jest.fn().mockResolvedValue(reading(true)) };
    await expect(clock.readServerClock(tx)).resolves.toEqual({
      behind: true,
      markAt: '2026-12-04T12:32:00.000Z',
      serverTime: '2026-12-04T10:00:00.000Z',
    });
    expect(tx.$queryRaw.mock.calls[0][0].join('?')).toContain('make_interval(mins => ?::int)');
    expect(tx.$queryRaw.mock.calls[0].slice(1)).toEqual([15]);
  });

  it('LIVE: never behind, nothing read', async () => {
    const { clock } = harness({ role: 'LIVE' });
    const tx = { $queryRaw: jest.fn() };
    await expect(clock.readServerClock(tx)).resolves.toMatchObject({ behind: false, markAt: null });
    expect(tx.$queryRaw).not.toHaveBeenCalled();
  });

  it('behind at login: others 403 TXN_CLOCK_BEHIND_LAST_ENTRY; a SUPER ADMIN gets a clockStop (BLOCK only)', async () => {
    const { clock, prisma } = harness();
    prisma.$queryRaw.mockResolvedValue(reading(true));
    const scope = {
      userId: USER,
      loginName: 'ZT-U1',
      deviceId: null,
      companyId: null,
      branchId: null,
    };
    const refused = await errorOf(clock.judgeServerClockAtLogin({ ...scope, isSuperAdmin: false }));
    expect(refused.e).toBeInstanceOf(ForbiddenException);
    expect(refused.body.errors[0]).toMatchObject({
      code: 'TXN_CLOCK_BEHIND_LAST_ENTRY',
      params: { serverTime: '04/12/2026 03:30 PM', markAt: '04/12/2026 06:02 PM' },
    });
    await expect(clock.judgeServerClockAtLogin({ ...scope, isSuperAdmin: true })).resolves.toEqual({
      code: 'TXN_CLOCK_BEHIND_LAST_ENTRY',
      markAt: '2026-12-04T18:02:00.000+05:30',
      serverTime: '2026-12-04T15:30:00.000+05:30',
    });
    expect(events(prisma)).toEqual(['SERVER_BEHIND:REFUSED', 'SERVER_BEHIND:ALLOWED']);

    const warn = harness({ check: 'WARN' });
    warn.prisma.$queryRaw.mockResolvedValue(reading(true));
    await expect(
      warn.clock.judgeServerClockAtLogin({ ...scope, isSuperAdmin: true }),
    ).resolves.toBeNull();
    expect(events(warn.prisma)).toEqual(['SERVER_BEHIND:WARNED']);
  });

  it('a mark that cannot be read at login is a log line, not a 500', async () => {
    const { clock, prisma } = harness();
    prisma.$queryRaw.mockRejectedValue(new TypeError('client.$queryRaw is not a function'));
    await expect(
      clock.judgeServerClockAtLogin({
        userId: USER,
        loginName: 'ZT-U1',
        deviceId: null,
        companyId: null,
        branchId: null,
        isSuperAdmin: false,
      }),
    ).resolves.toBeNull();
    expect(prisma.clockEvent.create).not.toHaveBeenCalled();
  });

  it('raise: its own statement, at most once a minute, never lowering, never throwing', async () => {
    const { clock, prisma } = harness();
    await clock.raiseMark('LOGIN');
    await clock.raiseMark('SAVE');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    const sql = prisma.$executeRaw.mock.calls[0][0].join('?');
    expect(sql).toContain('ON CONFLICT (scm_key) DO UPDATE');
    expect(sql).toContain("WHERE server_clock_mark.scm_last_seen_at < now() - interval '1 minute'");
    clock.now += 61_000;
    prisma.$executeRaw.mockRejectedValueOnce(new Error('deadlock'));
    await expect(clock.raiseMark('SAVE')).resolves.toBeUndefined();
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('raise: the throttle is a gap either way, so a clock stepped back does not mute it', async () => {
    const { clock, prisma } = harness();
    await clock.raiseMark('SAVE');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    clock.now -= 30_000; // stepped back 30 s: still inside the minute
    await clock.raiseMark('SAVE');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    clock.now = NOW - 2 * 3_600_000; // the host clock corrected two hours back
    await clock.raiseMark('SAVE');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('a reset clears the throttle: the next raise goes out even within the minute', async () => {
    const { clock, prisma } = harness();
    prisma.userMaster.findFirst.mockResolvedValue({ usrType: 'SUPER ADMIN' });
    prisma.userMaster.findUnique.mockResolvedValue({ usrType: 'SUPER ADMIN' });
    await clock.raiseMark('SAVE');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(1);
    clock.now += 10_000;
    prisma.$queryRaw
      .mockResolvedValueOnce([{ mark: new Date(NOW + 5 * 3_600_000) }])
      .mockResolvedValueOnce([{ mark: new Date(clock.now), now: new Date(clock.now) }]);
    await clock.reset({ userId: USER, reason: 'CMOS battery replaced, clock set' });
    clock.now += 10_000;
    await clock.raiseMark('SAVE');
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
    clock.now += 10_000;
    await clock.raiseMark('SAVE'); // the throttle holds again after that raise
    expect(prisma.$executeRaw).toHaveBeenCalledTimes(2);
  });

  it('LIVE: no raise and no clock_event row (the app log keeps the line)', async () => {
    const { clock, prisma } = harness({ role: 'LIVE', check: 'WARN' });
    await clock.raiseMark('LOGIN');
    await clock.judgePcTime({ pcTime: minutesOff(30), at: 'LOGIN' });
    expect(prisma.$executeRaw).not.toHaveBeenCalled();
    expect(prisma.clockEvent.create).not.toHaveBeenCalled();
  });
});

describe('ClockService.checkInternetTime', () => {
  const p = { userId: USER, loginName: 'ZT-U1', isSuperAdmin: false };

  it('skipped with no URL, on LIVE, with the setting off, or in OFF', async () => {
    for (const o of [
      { url: '' },
      { url: 'https://x/clock/time', role: 'LIVE' as const },
      { url: 'https://x', internet: 'false' },
      { url: 'https://x', check: 'OFF' },
    ]) {
      const { clock } = harness(o);
      await clock.checkInternetTime(p);
      expect(clock.fetches).toEqual([]);
    }
  });

  it('within the limit passes; off it: BLOCK 403 source=internet, a SUPER ADMIN is let in', async () => {
    const ok = harness({ url: 'https://x/clock/time' });
    await ok.clock.checkInternetTime(p);
    expect(ok.clock.fetches).toEqual([false]);

    const off = harness({ url: 'https://x/clock/time' });
    off.clock.fetchImpl = async () => ({
      status: 200,
      body: JSON.stringify({ data: { epochMs: NOW + 20 * 60_000 } }),
      dateHeader: null,
    });
    const refused = await errorOf(off.clock.checkInternetTime(p));
    expect(refused.e).toBeInstanceOf(ForbiddenException);
    expect(refused.body.errors[0]).toMatchObject({
      code: 'AUTH_CLOCK_SKEW',
      source: 'internet',
      params: { minutes: '20' },
    });
    // The reading is cached 10 minutes: the SUPER ADMIN's login fetches nothing.
    await expect(
      off.clock.checkInternetTime({ ...p, isSuperAdmin: true }),
    ).resolves.toBeUndefined();
    expect(off.clock.fetches).toEqual([false]);
    expect(events(off.prisma)).toEqual(['INTERNET:REFUSED', 'INTERNET:ALLOWED']);
  });

  it('a certificate-date error is retried once without the certificate check', async () => {
    const { clock } = harness({ url: 'https://x/clock/time' });
    clock.fetchImpl = async (insecure) => {
      if (!insecure) throw Object.assign(new Error('cert'), { code: 'CERT_HAS_EXPIRED' });
      return {
        status: 200,
        body: JSON.stringify({ epochMs: NOW - 15 * 60_000 }),
        dateHeader: null,
      };
    };
    const refused = await errorOf(clock.checkInternetTime(p));
    expect(clock.fetches).toEqual([false, true]);
    expect(refused.body.errors[0]).toMatchObject({ code: 'AUTH_CLOCK_SKEW', source: 'internet' });
  });

  it('a timeout or an answer with no time is skipped (and cached)', async () => {
    const { clock } = harness({ url: 'https://x/clock/time' });
    clock.fetchImpl = async () => {
      throw new Error('timeout');
    };
    await expect(clock.checkInternetTime(p)).resolves.toBeUndefined();
    await expect(clock.checkInternetTime(p)).resolves.toBeUndefined();
    expect(clock.fetches).toEqual([false]);
    expect(remoteTimeOf({ status: 200, body: 'nope', dateHeader: null })).toBeNull();
    expect(
      remoteTimeOf({ status: 200, body: '', dateHeader: 'Fri, 04 Dec 2026 10:00:00 GMT' }),
    ).toBe(NOW);
  });
});

describe('ClockService.reset', () => {
  it('only a SUPER ADMIN, with a reason of 10 letters', async () => {
    const { clock, prisma } = harness();
    prisma.userMaster.findFirst.mockResolvedValue({ usrType: 'USER' });
    prisma.userMaster.findUnique.mockResolvedValue({ usrType: 'USER' });
    const notAdmin = await errorOf(clock.reset({ userId: USER, reason: 'clock fixed by admin' }));
    expect(notAdmin.e).toBeInstanceOf(ForbiddenException);
    expect(notAdmin.body.errors[0]).toMatchObject({ code: 'CLOCK_RESET_NOT_SUPER_ADMIN' });

    prisma.userMaster.findFirst.mockResolvedValue({ usrType: 'SUPER ADMIN' });
    prisma.userMaster.findUnique.mockResolvedValue({ usrType: 'SUPER ADMIN' });
    const short = await errorOf(clock.reset({ userId: USER, reason: '  too short ' }));
    expect(short.e).toBeInstanceOf(UnprocessableEntityException);
    expect(short.body.errors[0]).toMatchObject({
      code: 'CLOCK_RESET_REASON_REQUIRED',
      field: 'reason',
    });
  });

  it('lowers the mark to now and logs MARK_RESET; LIVE changes nothing', async () => {
    const { clock, prisma } = harness();
    prisma.userMaster.findFirst.mockResolvedValue({ usrType: 'SUPER ADMIN' });
    prisma.userMaster.findUnique.mockResolvedValue({ usrType: 'SUPER ADMIN' });
    prisma.$queryRaw
      .mockResolvedValueOnce([{ mark: new Date('2026-12-04T12:32:00.000Z') }])
      .mockResolvedValueOnce([{ mark: new Date(NOW), now: new Date(NOW) }]);
    await expect(
      clock.reset({ userId: USER, reason: 'CMOS battery replaced, clock set' }),
    ).resolves.toEqual({
      markBefore: '2026-12-04T18:02:00.000+05:30',
      markAfter: '2026-12-04T15:30:00.000+05:30',
      serverTime: '2026-12-04T15:30:00.000+05:30',
    });
    expect(events(prisma)).toEqual(['MARK_RESET:DONE']);

    const live = harness({ role: 'LIVE' });
    live.prisma.userMaster.findFirst.mockResolvedValue({ usrType: 'SUPER ADMIN' });
    live.prisma.userMaster.findUnique.mockResolvedValue({ usrType: 'SUPER ADMIN' });
    await expect(
      live.clock.reset({ userId: USER, reason: 'CMOS battery replaced, clock set' }),
    ).resolves.toMatchObject({
      markBefore: null,
      markAfter: null,
    });
    expect(live.prisma.$queryRaw).not.toHaveBeenCalled();
  });
});

describe('clock settings and the server role', () => {
  it('reads the three settings, malformed → the defaults', () => {
    expect(readClockSettings(() => null)).toEqual({
      check: 'WARN',
      limitMinutes: 10,
      internetCheck: true,
    });
    const v: Record<string, string> = {
      'system.clock_check': 'block',
      'system.clock_limit_minutes': '5',
      'system.clock_internet_check': 'off',
    };
    expect(readClockSettings((k) => v[k] ?? null)).toEqual({
      check: 'BLOCK',
      limitMinutes: 5,
      internetCheck: false,
    });
    expect(
      readClockSettings((k) => (k === 'system.clock_limit_minutes' ? '0' : 'maybe')),
    ).toMatchObject({ check: 'WARN', limitMinutes: 10 });
  });

  it('SERVER_ROLE missing → SITE with one warning; LIVE / SITE as set; boot does not fail', () => {
    resetServerRoleWarningForTests();
    const warn = jest.fn();
    expect(resolveServerRole(undefined, warn)).toBe('SITE');
    expect(resolveServerRole('', warn)).toBe('SITE');
    expect(resolveServerRole('PROD', warn)).toBe('SITE');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      'SERVER_ROLE not set: running as SITE (txn date rule P0; set it with P3)',
    );
    expect(resolveServerRole(' live ', warn)).toBe('LIVE');
    expect(resolveServerRole('SITE', warn)).toBe('SITE');
  });
});
