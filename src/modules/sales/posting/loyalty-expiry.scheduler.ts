import { Injectable, Logger, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { isOfflineSite } from '../../../config/offline-site';
import { PrismaService } from '../../../database/prisma/prisma.service';
import { LoyaltyLedgerService } from './loyalty-ledger.service';
import { accYearOf } from './sales-doc.utils';
import { SalesContextService } from './sales-context.service';

const STARTUP_DELAY_MS = 3 * 60_000;
const TICK_MS = 60 * 60_000;

/**
 * Takes points past their last day out of the wallets, daily (loyalty step 3).
 *
 * A look every hour and one after the start, so a shop PC that is off at night still does it;
 * a look with nothing lapsed writes nothing. (Lapsed points could never be SPENT: every read
 * for a bill leaves them out. Until this run they were still shown in the balance.)
 *
 * Only for companies with loyalty.enabled on, and never at an offline shop: the main server
 * does it, or the same points would lapse twice when the shop's rows arrive.
 */
@Injectable()
export class LoyaltyExpiryScheduler implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('LoyaltyExpiry');
  private timers: NodeJS.Timeout[] = [];
  private running = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly loyalty: LoyaltyLedgerService,
    private readonly context: SalesContextService,
    private readonly config: ConfigService,
  ) {}

  onApplicationBootstrap(): void {
    if (process.env.NODE_ENV === 'test' || isOfflineSite(this.config)) {
      return;
    }
    this.timers = [
      setTimeout(() => void this.tick(), STARTUP_DELAY_MS),
      setInterval(() => void this.tick(), TICK_MS),
    ];
    this.timers.forEach((t) => t.unref());
  }

  onModuleDestroy(): void {
    this.timers.forEach((t) => clearTimeout(t));
    this.timers = [];
  }

  /** One look at every company with lapsed points. Returns how many lots were swept. */
  async tick(): Promise<number> {
    if (this.running) {
      return 0;
    }
    this.running = true;
    let swept = 0;
    try {
      const due = await this.prisma.$queryRaw<{ company: string; branch: string; today: string }[]>`
        SELECT DISTINCT ON (l.lld_comp_id)
               l.lld_comp_id AS company, l.lld_branch_id AS branch,
               to_char(now() AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS today
          FROM sales.loyalty_ledger l
         WHERE l.lld_is_deleted = false
           AND l.lld_lot_balance > 0
           AND l.lld_expires_on < (now() AT TIME ZONE 'Asia/Kolkata')::date
         ORDER BY l.lld_comp_id, l.lld_branch_id`;
      for (const { company, branch, today } of due) {
        try {
          if (!(await this.context.settings(company, branch)).loyaltyEnabled) {
            continue;
          }
          const n = await this.loyalty.expiryRun(company, accYearOf(today), today);
          swept += n;
          this.logger.log(`Company ${company}: ${n} lot(s) of points lapsed`);
        } catch (error) {
          // One company's trouble must not keep the others waiting; the next look tries again.
          this.logger.warn(`Company ${company}: points not swept: ${String(error)}`);
        }
      }
    } catch (error) {
      this.logger.warn(`Points not swept: ${String(error)}`);
    } finally {
      this.running = false;
    }
    return swept;
  }
}
