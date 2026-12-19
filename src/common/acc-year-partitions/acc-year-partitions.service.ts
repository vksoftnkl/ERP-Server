import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma/prisma.service';

/**
 * Every year of public.fiscal_years that some acc_year-partitioned table has no partition for.
 * Only top-level LIST parents keyed on a `*_acc_year` column count (all 78 today); a DEFAULT
 * partition counts as covered.
 */
const MISSING_YEARS_SQL = Prisma.sql`
  SELECT y.name
    FROM (SELECT DISTINCT btrim(fy_year_name) AS name
            FROM public.fiscal_years
           WHERE btrim(fy_year_name) ~ '^[0-9]{4}-[0-9]{4}$') y
   WHERE EXISTS (
           SELECT 1
             FROM pg_partitioned_table p
             JOIN pg_class pc ON pc.oid = p.partrelid
             JOIN pg_attribute a ON a.attrelid = p.partrelid AND a.attnum = p.partattrs[0]
            WHERE p.partstrat = 'l'
              AND NOT pc.relispartition
              AND a.attname LIKE '%acc\\_year'
              AND NOT EXISTS (
                    SELECT 1
                      FROM pg_inherits i
                      JOIN pg_class c ON c.oid = i.inhrelid
                     WHERE i.inhparent = p.partrelid
                       AND (pg_get_expr(c.relpartbound, c.oid) = 'DEFAULT'
                            OR pg_get_expr(c.relpartbound, c.oid) LIKE '%''' || y.name || '''%')))
   ORDER BY 1`;

const PARTITION_COUNT_SQL = Prisma.sql`
  SELECT count(*)::int AS n
    FROM pg_inherits i
    JOIN pg_partitioned_table p ON p.partrelid = i.inhparent`;

const messageOf = (error: unknown): string => (error instanceof Error ? error.message : String(error));

/**
 * The accounting-year partitions of the bill / order / voucher / stock tables
 * (`public.ensure_acc_year_partitions(year)`, ~80 LIST parents). A year with no partition makes
 * every insert into those tables fail ("no partition of relation … found for row").
 *
 * Who makes them:
 *  - company create (its first year) and Start New Year (fiscal-years.service.ts), after the commit;
 *  - the VPS `deploy/deploy.sh` (the current and next FY);
 *  - THIS, when the server starts: every year in public.fiscal_years that a partitioned table lacks.
 *    A new database has none at all: the migrations run while fiscal_years is empty, and the
 *    client-PC installers (Windows first-install / update, Ubuntu setup-database.sh) never ran the
 *    helper. A year can also arrive by an import or a sync. So an installed PC is repaired by its
 *    next start, whatever built it.
 *
 * The helper is CREATE TABLE IF NOT EXISTS … PARTITION OF only (idempotent). Each call is its own
 * statement, outside any transaction (on busy parents it must not sit inside a request's
 * transaction). A failure is a logged warning, never an error for the caller.
 * ACC_YEAR_PARTITIONS_AT_START=false turns the start check off; NODE_ENV=test skips it.
 */
@Injectable()
export class AccYearPartitionsService implements OnApplicationBootstrap {
  private readonly logger = new Logger('AccYearPartitions');

  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    if (process.env.NODE_ENV === 'test' || process.env.ACC_YEAR_PARTITIONS_AT_START === 'false') {
      return;
    }
    await this.ensureMissingYears();
  }

  /** Makes the partitions of every fiscal year that lacks some; returns the years it made them for. */
  async ensureMissingYears(): Promise<string[]> {
    let years: string[];
    let before: number;
    try {
      years = (await this.prisma.$queryRaw<Array<{ name: string }>>(MISSING_YEARS_SQL)).map((row) => row.name);
      if (!years.length) {
        return [];
      }
      before = await this.partitionCount();
    } catch (error: unknown) {
      this.logger.warn(`Could not check the accounting-year partitions: ${messageOf(error)}`);
      return [];
    }
    const done: string[] = [];
    for (const name of years) {
      if (await this.ensure(name, 'when the server started')) {
        done.push(name);
      }
    }
    if (done.length) {
      const made = await this.partitionCount().then(
        (after) => `${after - before}`,
        () => 'the missing',
      );
      this.logger.log(`Accounting-year partitions: made ${made} partition(s) for ${done.join(', ')}`);
    }
    return done;
  }

  /**
   * `ensure_acc_year_partitions(name)` in its own statement. Returns false (and logs a warning)
   * when it fails; it is safe to run again.
   */
  async ensure(name: string, when: string): Promise<boolean> {
    try {
      await this.prisma.$queryRaw`SELECT public.ensure_acc_year_partitions(${name}::char(9))::text AS done`;
      return true;
    } catch (error: unknown) {
      this.logger.warn(
        `ensure_acc_year_partitions('${name}') failed ${when}: ${messageOf(error)}` +
          ` — saving bills in ${name} fails until it runs: restart the server, or run` +
          ` SELECT public.ensure_acc_year_partitions('${name}'); in the database`,
      );
      return false;
    }
  }

  private async partitionCount(): Promise<number> {
    const rows = await this.prisma.$queryRaw<Array<{ n: number }>>(PARTITION_COUNT_SQL);
    return Number(rows[0]?.n ?? 0);
  }
}
