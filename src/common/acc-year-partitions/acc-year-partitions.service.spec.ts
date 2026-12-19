import { PrismaService } from '../../database/prisma/prisma.service';
import { AccYearPartitionsService } from './acc-year-partitions.service';

type Sql = { strings?: readonly string[]; sql?: string };
/** A Prisma.sql object (its .sql), or the strings of a tagged $queryRaw`…` call. */
const textOf = (query: unknown): string => {
  if (Array.isArray(query)) {
    return query.join('?');
  }
  const q = query as Sql;
  return q.sql ?? (q.strings ?? []).join('?');
};

describe('AccYearPartitionsService', () => {
  let missing: string[];
  let counts: number[];
  let failing: Set<string>;
  let ensured: string[];
  let prisma: { $queryRaw: jest.Mock };
  let service: AccYearPartitionsService;
  const env = { ...process.env };

  beforeEach(() => {
    missing = [];
    counts = [83, 130];
    failing = new Set();
    ensured = [];
    prisma = {
      $queryRaw: jest.fn(async (query: unknown, ...values: unknown[]) => {
        const text = textOf(query);
        if (text.includes('FROM public.fiscal_years')) {
          return missing.map((name) => ({ name }));
        }
        if (text.includes('count(*)')) {
          return [{ n: counts.shift() ?? 0 }];
        }
        if (text.includes('ensure_acc_year_partitions')) {
          const name = String(values[0]);
          if (failing.has(name)) {
            throw new Error('permission denied for schema sales');
          }
          ensured.push(name);
          return [{ done: '' }];
        }
        throw new Error(`unexpected query: ${text}`);
      }),
    };
    service = new AccYearPartitionsService(prisma as unknown as PrismaService);
  });

  afterEach(() => {
    process.env = { ...env };
  });

  describe('ensure', () => {
    it('runs the helper for the year in its own statement', async () => {
      await expect(service.ensure('2026-2027', 'after a test')).resolves.toBe(true);
      expect(ensured).toEqual(['2026-2027']);
    });

    it('answers false instead of throwing when the helper fails', async () => {
      failing.add('2026-2027');
      const warn = jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);

      await expect(service.ensure('2026-2027', 'after a test')).resolves.toBe(false);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining("ensure_acc_year_partitions('2026-2027') failed after a test"));
    });
  });

  describe('ensureMissingYears', () => {
    it('does nothing more than one read when every year has its partitions', async () => {
      await expect(service.ensureMissingYears()).resolves.toEqual([]);
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(ensured).toEqual([]);
    });

    it('makes the partitions of each year that lacks some and logs how many were made', async () => {
      missing = ['2025-2026', '2026-2027'];
      const log = jest.spyOn(service['logger'], 'log').mockImplementation(() => undefined);

      await expect(service.ensureMissingYears()).resolves.toEqual(['2025-2026', '2026-2027']);
      expect(ensured).toEqual(['2025-2026', '2026-2027']);
      expect(log).toHaveBeenCalledWith('Accounting-year partitions: made 47 partition(s) for 2025-2026, 2026-2027');
    });

    it('goes on with the next year when one fails, and leaves it out of the answer', async () => {
      missing = ['2025-2026', '2026-2027'];
      failing.add('2025-2026');
      jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);
      jest.spyOn(service['logger'], 'log').mockImplementation(() => undefined);

      await expect(service.ensureMissingYears()).resolves.toEqual(['2026-2027']);
    });

    it('only warns when the check itself cannot be read', async () => {
      prisma.$queryRaw.mockRejectedValueOnce(new Error('database is starting up'));
      const warn = jest.spyOn(service['logger'], 'warn').mockImplementation(() => undefined);

      await expect(service.ensureMissingYears()).resolves.toEqual([]);
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('database is starting up'));
    });
  });

  describe('onApplicationBootstrap', () => {
    it('checks the years when the server starts', async () => {
      process.env.NODE_ENV = 'development';
      delete process.env.ACC_YEAR_PARTITIONS_AT_START;
      missing = ['2026-2027'];
      jest.spyOn(service['logger'], 'log').mockImplementation(() => undefined);

      await service.onApplicationBootstrap();
      expect(ensured).toEqual(['2026-2027']);
    });

    it('is skipped under NODE_ENV=test and with ACC_YEAR_PARTITIONS_AT_START=false', async () => {
      process.env.NODE_ENV = 'test';
      await service.onApplicationBootstrap();
      process.env.NODE_ENV = 'production';
      process.env.ACC_YEAR_PARTITIONS_AT_START = 'false';
      await service.onApplicationBootstrap();

      expect(prisma.$queryRaw).not.toHaveBeenCalled();
    });
  });
});
