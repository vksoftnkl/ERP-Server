import { Prisma } from '@prisma/client';
import { istIso } from '../../stock-conversion/stock-conversion.present';
import type { TestDayRow } from '../../stock-conversion/stock-cleaning.service';
import { daysOf, kg3, testOf } from '../meat-day/meat-day.rules';
import type { TestRow } from './test-average.sql';
import type { TestAverageFigures, TestAverageItem, TestAverageLine, TestAverageTotals } from './types/test-average.types';

/** How the lines are made. Pure. Every % is the Meat Day Report's own `testOf`: from the kg, never an average of averages. */
const D0 = new Prisma.Decimal(0);
const NONE: TestAverageFigures = { tests: 0, birds: 0, liveKg: '0.000', meatKg: '0.000', pct: null, othersLiveKg: '0.000', othersMeatKg: '0.000', othersPct: null, diffPct: null };

function figuresOf(rows: readonly TestDayRow[]): TestAverageFigures {
  const test = testOf(rows);
  if (!test) return NONE;
  const { date: _day, ...figures } = test;
  const others = (k: 'othersLiveKg' | 'othersMeatKg'): string => kg3(rows.reduce((s, r) => s.plus(r[k]), D0));
  return { ...figures, othersLiveKg: others('othersLiveKg'), othersMeatKg: others('othersMeatKg') };
}

function itemOf(t: TestRow): TestAverageItem {
  const alone = testOf([{ ...t, inputName: '', refnos: [t.refno], tests: 1, othersLiveKg: D0, othersMeatKg: D0 }])!;
  return { at: istIso(t.at)!, employee: t.employee, birds: t.birds, liveKg: alone.liveKg, meatKg: alone.meatKg, pct: alone.pct, refno: t.refno };
}

const once = <T>(list: readonly T[], key: (v: T) => string): T[] => [...new Map(list.map((v) => [key(v), v])).values()];

/** One line per business day and bird, oldest day first, a day's birds by name (as testsSql gives them). `tests` oldest first. */
export function linesOf(rows: readonly TestDayRow[], tests: readonly TestRow[]): TestAverageLine[] {
  return [...rows]
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((r) => {
      const mine = tests.filter((t) => t.date === r.date && t.inputItemId === r.inputItemId);
      return {
        date: r.date,
        birdItemId: r.inputItemId,
        birdName: r.inputName,
        ...figuresOf([r]),
        employees: once(mine.flatMap((t) => t.employee ?? []), (name) => name),
        meats: once(mine.flatMap((t) => t.meats), (m) => m.itemId),
        items: mine.map(itemOf),
      };
    });
}

/** `today` = the branch's business day: the days after it have not come yet. */
export function totalsOf(rows: readonly TestDayRow[], from: string, to: string, today: string): TestAverageTotals {
  return { ...figuresOf(rows), testDays: new Set(rows.map((r) => r.date)).size, days: Math.max(0, daysOf(from, to < today ? to : today)) };
}
