import { Prisma } from '@prisma/client';
import {
  AI_DEFAULT_EFFORT,
  AI_DEFAULT_QUERY_TIMEOUT_MS,
  AI_DEFAULT_ROW_CAP,
  AI_EFFORTS,
  AI_RUNNING_COST_RESERVE_USD,
  AI_SETTING,
  type AiEffort,
} from './ai-report.constants';

/**
 * The 9 Ask NexERP settings (plan §3.6) as one caller sees them: the effective values from
 * `AppSettingValueService.resolveEffective` (company → branch → device → user), read into types
 * with the catalogue's defaults and bounds, so a hand-edited override can never break a route.
 */
export type AiBranchScope = 'COMPANY' | 'LOGIN_BRANCH';

export interface AiSettings {
  askEnabled: boolean;
  dailyQuestionsCompany: number;
  dailyQuestionsUser: number;
  dailyCostLimitUsd: Prisma.Decimal;
  showQuery: boolean;
  branchScope: AiBranchScope;
  rowCap: number;
  queryTimeoutMs: number;
  effort: AiEffort;
}

function bool(v: string | null, fallback: boolean): boolean {
  if (v === null) return fallback;
  const t = v.trim().toLowerCase();
  if (['true', '1', 'yes', 'y', 'on'].includes(t)) return true;
  if (['false', '0', 'no', 'n', 'off'].includes(t)) return false;
  return fallback;
}

function int(v: string | null, fallback: number, min: number, max: number): number {
  const n = v === null || v.trim() === '' ? Number.NaN : Number(v.trim());
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(n)));
}

function decimal(v: string | null, fallback: string, min: string, max: string): Prisma.Decimal {
  try {
    const d = new Prisma.Decimal((v ?? '').trim() || fallback);
    if (d.lessThan(min)) return new Prisma.Decimal(min);
    if (d.greaterThan(max)) return new Prisma.Decimal(max);
    return d;
  } catch {
    return new Prisma.Decimal(fallback);
  }
}

export function readAiSettings(get: (key: string) => string | null): AiSettings {
  const scope = (get(AI_SETTING.BRANCH_SCOPE) ?? '').trim().toUpperCase();
  const effort = (get(AI_SETTING.EFFORT) ?? '').trim().toLowerCase() as AiEffort;
  return {
    askEnabled: bool(get(AI_SETTING.ASK_ENABLED), false),
    dailyQuestionsCompany: int(get(AI_SETTING.DAILY_QUESTIONS_COMPANY), 100, 0, 5000),
    dailyQuestionsUser: int(get(AI_SETTING.DAILY_QUESTIONS_USER), 30, 0, 1000),
    dailyCostLimitUsd: decimal(get(AI_SETTING.DAILY_COST_LIMIT_USD), '5', '0', '500'),
    showQuery: bool(get(AI_SETTING.SHOW_QUERY), true),
    branchScope: scope === 'LOGIN_BRANCH' ? 'LOGIN_BRANCH' : 'COMPANY',
    rowCap: int(get(AI_SETTING.ROW_CAP), AI_DEFAULT_ROW_CAP, 100, 10_000),
    queryTimeoutMs:
      int(get(AI_SETTING.QUERY_TIMEOUT_SECONDS), AI_DEFAULT_QUERY_TIMEOUT_MS / 1000, 2, 60) * 1000,
    effort: AI_EFFORTS.includes(effort) ? effort : AI_DEFAULT_EFFORT,
  };
}

/** The daily caps (§4.3 step 1): the first one reached, in the plan's order, or null. */
export type AiLimitScope = 'COMPANY' | 'USER' | 'COST';

export interface AiUsageToday {
  companyToday: number;
  userToday: number;
  /** What the finished asks cost (a RUNNING ask's cost is written when it ends). */
  costTodayUsd: Prisma.Decimal;
  /** The company's asks still RUNNING (finding 10: each counts AI_RUNNING_COST_RESERVE_USD). */
  runningToday?: number;
}

/**
 * Today's cost as the cap sees it: the finished asks' cost plus AI_RUNNING_COST_RESERVE_USD for
 * every ask still running, so a burst of asks cannot all start under the cap at US$ 0.
 */
export function costWithReserve(u: AiUsageToday): Prisma.Decimal {
  return u.costTodayUsd.plus(
    new Prisma.Decimal(AI_RUNNING_COST_RESERVE_USD).times(Math.max(0, u.runningToday ?? 0)),
  );
}

export function limitReached(s: AiSettings, u: AiUsageToday): AiLimitScope | null {
  if (u.companyToday >= s.dailyQuestionsCompany) return 'COMPANY';
  if (u.userToday >= s.dailyQuestionsUser) return 'USER';
  if (costWithReserve(u).greaterThanOrEqualTo(s.dailyCostLimitUsd)) return 'COST';
  return null;
}

/** Today in India as YYYY-MM-DD, whatever the server's own zone. */
export function istDay(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
