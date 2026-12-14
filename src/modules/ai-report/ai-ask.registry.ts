import { Injectable, OnModuleDestroy } from '@nestjs/common';
import {
  AI_ANSWER_CACHE_MAX_CHARS,
  AI_ANSWER_CACHE_MS,
  AI_OFFLINE_TTL_MS,
  AI_STATUS_PROBE_TTL_MS,
} from './ai-report.constants';
import type { AirCode } from './ai-report.errors';
import type { AiRunResult } from './ai-query.runner';

/** Most answers kept at once (a 2,000-row answer is ~1 MB; the oldest go first). */
const MAX_CACHED_ANSWERS = 100;

/** The size of a kept answer in characters: every field name and value of every row. */
export function answerChars(run: AiRunResult): number {
  let n = 0;
  for (const row of run.rows) {
    for (const [field, v] of Object.entries(row)) n += field.length + (v === null ? 4 : v.length);
  }
  return n;
}

/**
 * What this process alone knows (plan §4.3): the asks it is working on (their AbortControllers,
 * for Stop), the rows of finished asks (ASK / FOLLOW_UP only — the poll reads nothing else;
 * 10 minutes; at most 100 of them and AI_ANSWER_CACHE_MAX_CHARS characters in all, the oldest
 * dropped first — finding 6, 13-12), the last probe of the AI
 * service (60 s) and the last connection error of an ask (60 s, status OFFLINE). Nothing here is
 * needed for correctness after a restart: a RUNNING row nobody holds goes stale after 3 minutes,
 * and a DONE answer whose rows are gone is run again without the AI.
 */
@Injectable()
export class AiAskRegistry implements OnModuleDestroy {
  private readonly running = new Map<string, AbortController>();
  private readonly answers = new Map<
    string,
    { expiresAt: number; run: AiRunResult; chars: number }
  >();
  private keptChars = 0;
  private offlineUntil = 0;
  private probeResult: { at: number; code: AirCode | null } | null = null;
  private probePending: Promise<AirCode | null> | null = null;

  // ── running asks ─────────────────────────────────────────────────────────────

  start(askId: string): AbortSignal {
    const controller = new AbortController();
    this.running.set(askId, controller);
    return controller.signal;
  }

  holds(askId: string): boolean {
    return this.running.has(askId);
  }

  /** Stop: true when this process was working on it. */
  abort(askId: string): boolean {
    const controller = this.running.get(askId);
    if (!controller) return false;
    controller.abort();
    return true;
  }

  finish(askId: string): void {
    this.running.delete(askId);
  }

  // ── answers kept for the poll ────────────────────────────────────────────────

  /** An ASK / FOLLOW_UP answer's rows, for its poll. One bigger than the whole cap is not kept. */
  keep(
    askId: string,
    run: AiRunResult,
    now = Date.now(),
    maxChars = AI_ANSWER_CACHE_MAX_CHARS,
  ): void {
    this.prune(now);
    this.drop(askId);
    const chars = answerChars(run);
    if (chars > maxChars) return; // the poll runs the stored SQL again instead
    while (
      this.answers.size > 0 &&
      (this.answers.size >= MAX_CACHED_ANSWERS || this.keptChars + chars > maxChars)
    ) {
      const oldest = this.answers.keys().next().value;
      if (oldest === undefined) break;
      this.drop(oldest);
    }
    this.answers.set(askId, { expiresAt: now + AI_ANSWER_CACHE_MS, run, chars });
    this.keptChars += chars;
  }

  kept(askId: string, now = Date.now()): AiRunResult | null {
    const hit = this.answers.get(askId);
    if (!hit) return null;
    if (hit.expiresAt <= now) {
      this.drop(askId);
      return null;
    }
    return hit.run;
  }

  /** Specs: answers and characters kept now. */
  keptSize(): { answers: number; chars: number } {
    return { answers: this.answers.size, chars: this.keptChars };
  }

  private drop(askId: string): void {
    const hit = this.answers.get(askId);
    if (!hit) return;
    this.answers.delete(askId);
    this.keptChars -= hit.chars;
  }

  private prune(now: number): void {
    for (const [id, v] of this.answers) if (v.expiresAt <= now) this.drop(id);
  }

  // ── reachability ─────────────────────────────────────────────────────────────

  markOffline(now = Date.now()): void {
    this.offlineUntil = now + AI_OFFLINE_TTL_MS;
  }

  isMarkedOffline(now = Date.now()): boolean {
    return now < this.offlineUntil;
  }

  /**
   * The probe's answer (null = reachable, else the AIR_ code it failed with), cached 60 s; callers
   * at the same moment share one probe.
   */
  async probe(run: () => Promise<AirCode | null>, now = Date.now()): Promise<AirCode | null> {
    if (this.probeResult && now - this.probeResult.at < AI_STATUS_PROBE_TTL_MS) {
      return this.probeResult.code;
    }
    if (!this.probePending) {
      this.probePending = run()
        .then((code) => {
          this.probeResult = { at: Date.now(), code };
          return code;
        })
        .finally(() => {
          this.probePending = null;
        });
    }
    return this.probePending;
  }

  onModuleDestroy(): void {
    // A shutdown leaves the rows RUNNING; they read as FAILED AIR_AI_BUSY after 3 minutes.
    for (const controller of this.running.values()) controller.abort();
    this.running.clear();
    this.answers.clear();
    this.keptChars = 0;
  }
}
