import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import type {
  AheadEntry,
  ChangedSinceFrom,
  PriceLevel,
  PriceListRow,
  RunChoices,
  RunHead,
  RunTiles,
  RunWarning,
  SchemeEntry,
} from './types/price-list.types';

/**
 * The run store (plan decision 4) — a copy of the Stock Summary's: ONE Show =
 * one run, computed once in one snapshot and kept here so paging, the tiles,
 * Find, the selected product, Excel, print and the Sent record read it with
 * no SQL. PROCESS MEMORY, on purpose (Redis is optional and per-user data
 * stays out of it); a run answers only its own user (and, when named, its
 * company); anything else reads as gone (410 PRICE_LIST_RUN_EXPIRED).
 *
 *  - life: 15 min idle, every read renews;
 *  - caps: 4 runs per user (the oldest goes), 40 runs and 100,000 rows in all
 *    (least recently used first); the newest run always stays;
 *  - a process restart loses every run (410 → the screen runs Show again).
 */

export const RUN_IDLE_MS = 15 * 60_000;
export const RUN_CAP_PER_USER = 4;
export const RUN_CAP_TOTAL = 40;
export const RUN_ROW_CAP_TOTAL = 100_000;

/** What the run keeps beside a row: the pane's detail. */
export interface RunRowExtra {
  /** iucId → scheduled prices. */
  ahead: Record<string, AheadEntry[]>;
  isService: boolean;
  /** The pane's OFFERS: qty offers and own-rate notes. */
  offers: { kind: 'QTY' | 'OWN'; text: string }[];
  baseUnitName: string | null;
  /** The biggest listed unit and its factor (the pane's "in hand" in both units). */
  bigUnit: { name: string; factor: string } | null;
}

export interface RunData {
  choices: RunChoices;
  head: RunHead;
  levels: PriceLevel[];
  tiles: RunTiles;
  changedSinceFrom: ChangedSinceFrom;
  groups: { key: string; name: string; count: number }[];
  schemes: SchemeEntry[];
  warnings: RunWarning[];
  /** In print order; cost / min present (stripped per answer without OVERRIDE). */
  rows: PriceListRow[];
  extra: Map<string, RunRowExtra>;
  /** Stock was read for this run (Stock ticked). */
  stockRead: boolean;
  /** IST instant text of the snapshot (`YYYY-MM-DDTHH:MM:SS`). */
  at: string;
  fyText: string | null;
  /** The company block the paper prints. */
  company: {
    addr1: string | null;
    addr2: string | null;
    addr3: string | null;
    gstin: string | null;
    phone: string | null;
  };
}

export type StoredRun = RunData & {
  readonly runId: string;
  readonly userId: string;
  readonly companyId: string;
  readonly createdAt: number;
  lastUsed: number;
};

@Injectable()
export class PriceListRunStore {
  private readonly runs = new Map<string, StoredRun>();
  /** The clock, swappable by the specs. */
  now: () => number = () => Date.now();
  idleMs = RUN_IDLE_MS;

  put(userId: string, companyId: string, data: RunData): StoredRun {
    this.sweep();
    const t = this.now();
    const run: StoredRun = {
      ...data,
      runId: randomUUID(),
      userId,
      companyId,
      createdAt: t,
      lastUsed: t,
    };
    this.runs.set(run.runId, run);
    this.enforceCaps(userId);
    return run;
  }

  /** The caller's run, renewed; null when gone, expired, someone else's or of another company. */
  get(runId: string, userId: string, opts: { companyId?: string | null } = {}): StoredRun | null {
    const run = this.runs.get(runId);
    if (!run) return null;
    if (this.now() - run.lastUsed > this.idleMs) {
      this.runs.delete(runId);
      return null;
    }
    if (run.userId !== userId) return null;
    if (opts.companyId && opts.companyId !== run.companyId) return null;
    run.lastUsed = this.now();
    return run;
  }

  expiresAt(run: StoredRun): number {
    return run.lastUsed + this.idleMs;
  }

  size(): { runs: number; rows: number } {
    let rows = 0;
    for (const r of this.runs.values()) rows += r.rows.length;
    return { runs: this.runs.size, rows };
  }

  private sweep(): void {
    const t = this.now();
    for (const [id, r] of this.runs) {
      if (t - r.lastUsed > this.idleMs) this.runs.delete(id);
    }
  }

  private enforceCaps(userId: string): void {
    const byAge = (a: StoredRun, b: StoredRun) => a.lastUsed - b.lastUsed || a.createdAt - b.createdAt;
    const mine = [...this.runs.values()].filter((r) => r.userId === userId).sort(byAge);
    while (mine.length > RUN_CAP_PER_USER) {
      const gone = mine.shift();
      if (gone) this.runs.delete(gone.runId);
    }
    const all = [...this.runs.values()].sort(byAge);
    let rows = all.reduce((s, r) => s + r.rows.length, 0);
    while (all.length > 1 && (all.length > RUN_CAP_TOTAL || rows > RUN_ROW_CAP_TOTAL)) {
      const gone = all.shift();
      if (!gone) break;
      rows -= gone.rows.length;
      this.runs.delete(gone.runId);
    }
  }
}
