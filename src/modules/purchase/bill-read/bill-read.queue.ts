import { HttpStatus } from '@nestjs/common';
import { purRefuse } from '../common/purchase.errors';

/**
 * Reading a sheet is plain computing in the one thread that also saves the bills, and one file may unpack to 20 MB. So only a
 * few are read at a time, for all users together; the next ones wait, and too many (or too long) are told to try again.
 */
export const BR_SHEET_QUEUE = { atOnce: 2, waiting: 8, /** Below the 15 s after which every request is ended (TimeoutInterceptor). */ ms: 8000 } as const;
export const PBS_BUSY = 'PUR_BILL_SHEET_BUSY';

export class BrSheetQueue {
  private running = 0;
  private readonly waiting: (() => void)[] = [];
  constructor(private readonly limits: { atOnce: number; waiting: number; ms: number } = BR_SHEET_QUEUE) {}

  /** Runs the job when it is its turn. A place is given on also when a job fails. */
  async run<T>(job: () => Promise<T>): Promise<T> {
    if (this.running < this.limits.atOnce) this.running++;
    else await this.turn();                                                                   // the one before hands its place over
    try { return await job(); } finally {
      const next = this.waiting.shift();
      if (next) next(); else this.running--;
    }
  }

  private turn(): Promise<void> {
    const busy = (): never => purRefuse('Too many Excel files are being read now', PBS_BUSY, 'file', HttpStatus.TOO_MANY_REQUESTS);
    if (this.waiting.length >= this.limits.waiting) return busy();
    return new Promise<void>((resolve, reject) => {
      const go = () => { clearTimeout(timer); resolve(); };
      const timer = setTimeout(() => {
        this.waiting.splice(this.waiting.indexOf(go), 1);
        try { busy(); } catch (error) { reject(error instanceof Error ? error : new Error(String(error))); }
      }, this.limits.ms);
      this.waiting.push(go);
    });
  }
}
