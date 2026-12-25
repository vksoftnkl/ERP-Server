import type { ConfigService } from '@nestjs/config';
import type { PrismaService } from '../../../database/prisma/prisma.service';
import { LoyaltyExpiryScheduler } from './loyalty-expiry.scheduler';
import type { LoyaltyLedgerService } from './loyalty-ledger.service';
import type { SalesContextService } from './sales-context.service';

const make = (enabled: Record<string, boolean>, offline = false) => {
  const due = Object.keys(enabled).map((company) => ({ company, branch: 'b', today: '2027-04-01' }));
  const expiryRun = jest.fn().mockResolvedValue(2);
  const queryRaw = jest.fn().mockResolvedValue(due);
  const scheduler = new LoyaltyExpiryScheduler(
    { $queryRaw: queryRaw } as unknown as PrismaService,
    { expiryRun } as unknown as LoyaltyLedgerService,
    {
      settings: jest.fn(async (c: string) => ({ loyaltyEnabled: enabled[c] })),
    } as unknown as SalesContextService,
    { get: () => offline } as unknown as ConfigService,
  );
  return { scheduler, expiryRun, queryRaw };
};

describe('LoyaltyExpiryScheduler', () => {
  it('sweeps only companies with the loyalty switch on, in the year of the day', async () => {
    const { scheduler, expiryRun } = make({ on: true, off: false });
    await expect(scheduler.tick()).resolves.toBe(2);
    expect(expiryRun.mock.calls).toEqual([['on', '2027-2028', '2027-04-01']]);
  });

  it('goes on with the next company when one fails', async () => {
    const { scheduler, expiryRun } = make({ a: true, b: true });
    expiryRun.mockRejectedValueOnce(new Error('locked'));
    await expect(scheduler.tick()).resolves.toBe(2);
    expect(expiryRun).toHaveBeenCalledTimes(2);
  });

  it('never runs two looks at once', async () => {
    const { scheduler, expiryRun } = make({ on: true });
    await expect(Promise.all([scheduler.tick(), scheduler.tick()])).resolves.toEqual([2, 0]);
    expect(expiryRun).toHaveBeenCalledTimes(1);
  });

  describe('at start', () => {
    const env = process.env.NODE_ENV;
    beforeEach(() => {
      jest.useFakeTimers();
      process.env.NODE_ENV = 'production';
    });
    afterEach(() => {
      jest.useRealTimers();
      process.env.NODE_ENV = env;
    });

    it.each([
      ['looks after the start and every hour', false, 2],
      ['does nothing at an offline shop', true, 0],
    ])('%s', async (_n, offline, looks) => {
      const { scheduler, queryRaw } = make({}, offline);
      scheduler.onApplicationBootstrap();
      await jest.advanceTimersByTimeAsync(61 * 60_000);
      expect(queryRaw).toHaveBeenCalledTimes(looks);
      scheduler.onModuleDestroy();
      await jest.advanceTimersByTimeAsync(61 * 60_000);
      expect(queryRaw).toHaveBeenCalledTimes(looks);
    });
  });
});
