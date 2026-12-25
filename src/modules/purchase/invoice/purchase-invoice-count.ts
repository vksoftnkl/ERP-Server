import { Prisma } from '@prisma/client';

/**
 * Meat shop step 2 (plan 2026-12-25): the bird counts of a purchase line whose item is ticked
 * "Count with weight". Billed = farm kg, received = kg that arrived alive, damaged = dead kg;
 * the rest is road loss, ours. Pure rules: the service reads the item and the setting.
 */
export const LIVE_COUNT = {
  REQUIRED: 'PUR_COUNT_REQUIRED',
  INVALID: 'PUR_COUNT_INVALID',
  DEAD_MISMATCH: 'PUR_COUNT_DEAD_MISMATCH',
  KG_PER_COUNT: 'PUR_COUNT_KG_OUTSIDE',
  ROAD_LOSS: 'PUR_COUNT_ROAD_LOSS',
  MISSING: 'PUR_COUNT_MISSING',
  /** GRN: the slip kg is blank, or less than what arrived. */
  SENT_KG: 'PUR_COUNT_SENT_KG',
  REASON_MISSING: 'PUR_COUNT_REASON_MISSING',
} as const;

export interface CountLineIn {
  billed: Prisma.Decimal; damaged: Prisma.Decimal; short: Prisma.Decimal; toBaseFactor: Prisma.Decimal;
  billedCount?: number | null; receivedCount?: number | null; damagedCount?: number | null;
  minKg: Prisma.Decimal | null; maxKg: Prisma.Decimal | null; lossPct: Prisma.Decimal | null;
}
export interface CountIssue { code: string; level: 'WARN' | 'REFUSE'; field: string; params: Record<string, string> }
export interface CountResult {
  billedCount: number | null; receivedCount: number | null; damagedCount: number | null; missingCount: number;
  kgPerCount: Prisma.Decimal | null; roadLossPct: Prisma.Decimal; issues: CountIssue[];
}

const whole = (n: number) => Number.isInteger(n) && n >= 0;

export function judgeCountLine(l: CountLineIn, kgCheck: 'WARN' | 'REFUSE'): CountResult {
  const issues: CountIssue[] = [];
  const billedCount = l.billedCount ?? null;
  const damagedCount = l.damagedCount ?? 0;
  const roadLossPct = l.billed.isZero() ? new Prisma.Decimal(0) : l.short.times(100).dividedBy(l.billed);
  const out = (receivedCount: number | null, missingCount: number, kgPerCount: Prisma.Decimal | null): CountResult =>
    ({ billedCount, receivedCount, damagedCount: billedCount === null ? null : damagedCount, missingCount, kgPerCount, roadLossPct, issues });

  if (!billedCount && !(damagedCount || l.receivedCount)) {
    issues.push({ code: LIVE_COUNT.REQUIRED, level: 'REFUSE', field: 'billedCount', params: {} });
    return out(null, 0, null);
  }
  const receivedCount = l.receivedCount ?? (billedCount ?? 0) - damagedCount;
  if (!billedCount || !whole(billedCount) || !whole(damagedCount) || !whole(receivedCount) || receivedCount + damagedCount > billedCount) {
    issues.push({ code: LIVE_COUNT.INVALID, level: 'REFUSE', field: 'receivedCount',
      params: { billed: String(billedCount ?? 0), received: String(Math.max(receivedCount, 0)), dead: String(damagedCount) } });
    return out(receivedCount, 0, null);
  }
  if (damagedCount > 0 !== l.damaged.greaterThan(0)) {
    issues.push({ code: LIVE_COUNT.DEAD_MISMATCH, level: 'REFUSE', field: damagedCount > 0 ? 'damagedQty' : 'damagedCount', params: {} });
  }
  const kgPerCount = l.billed.times(l.toBaseFactor).dividedBy(billedCount);
  if ((l.minKg && kgPerCount.lessThan(l.minKg)) || (l.maxKg && kgPerCount.greaterThan(l.maxKg))) {
    issues.push({ code: LIVE_COUNT.KG_PER_COUNT, level: kgCheck, field: 'billedCount',
      params: { kg: kgPerCount.toFixed(3), limits: l.minKg && l.maxKg ? `${l.minKg.toFixed(3)} to ${l.maxKg.toFixed(3)}` : l.minKg ? `${l.minKg.toFixed(3)} or more` : `${l.maxKg!.toFixed(3)} or less` } });
  }
  if (roadLossPct.greaterThan(l.lossPct ?? 0)) {
    issues.push({ code: LIVE_COUNT.ROAD_LOSS, level: 'WARN', field: 'receivedQty',
      params: { kg: l.short.times(l.toBaseFactor).toFixed(3), pct: roadLossPct.toFixed(1), allowed: (l.lossPct ?? new Prisma.Decimal(0)).toString() } });
  }
  const missing = billedCount - receivedCount - damagedCount;
  if (missing > 0) issues.push({ code: LIVE_COUNT.MISSING, level: 'WARN', field: 'receivedCount', params: { count: missing === 1 ? '1 bird' : `${missing} birds` } });
  return out(receivedCount, missing, kgPerCount);
}

/** What the screen shows of a live bird line (the answer of validate and of get). */
export function countView(l: CountLineIn) {
  const r = judgeCountLine(l, 'WARN'), has = (code: string) => r.issues.some((i) => i.code === code);
  return { billed: r.billedCount, received: r.receivedCount, damaged: r.damagedCount, missing: r.missingCount,
           kgPerCount: r.kgPerCount?.toFixed(3) ?? null, kgOutside: has(LIVE_COUNT.KG_PER_COUNT),
           arrivedKgPerCount: r.receivedCount ? l.billed.minus(l.damaged).minus(l.short).times(l.toBaseFactor).dividedBy(r.receivedCount).toFixed(3) : null,
           roadLossKg: l.short.times(l.toBaseFactor).toFixed(3), roadLossPct: r.roadLossPct.toFixed(1),
           allowedPct: (l.lossPct ?? new Prisma.Decimal(0)).toString(), lossAbove: has(LIVE_COUNT.ROAD_LOSS) };
}

/** The English wording (fixed.error_message holds the same with its placeholders). */
export function countIssueMessage(lineNo: number, item: string, i: CountIssue): string {
  const p = i.params, at = `Line ${lineNo}, ${item}`;
  switch (i.code) {
    case LIVE_COUNT.REQUIRED: return `${at}: enter the number of birds.`;
    case LIVE_COUNT.INVALID: return `${at}: ${p.received} birds received + ${p.dead} dead is more than the ${p.billed} birds sent.`;
    case LIVE_COUNT.DEAD_MISMATCH:
      return i.field === 'damagedQty' ? `${at}: dead birds are entered but no kg in Dmg. Enter the dead kg.` : `${at}: kg is entered in Dmg but no dead birds. Enter the number of dead birds.`;
    case LIVE_COUNT.KG_PER_COUNT:
      return `${at}: ${p.kg} kg a bird. The item allows ${p.limits}. Check the birds and the kg.`;
    case LIVE_COUNT.ROAD_LOSS: return `${at}: road loss ${p.kg} kg is ${p.pct} %, more than the ${p.allowed} % allowed.`;
    default: return `${at}: ${p.count} missing (neither received nor dead).`;
  }
}
