import type { MeatDayItem, MeatDayOptions, MeatDayPayload, MeatDayTest } from '../../meat-day/types/meat-day.types';

/** Test Average: fixed.menu_master id. The one place it is written. */
export const TEST_AVERAGE_MENU_ID = 334;
/** `TEST_AVERAGE_RIGHT_VIEW` / `_PRINT` / `_EXPORT` come from the shared rights helper. */
export const TEST_AVERAGE_CODE_PREFIX = 'TEST_AVERAGE';

/** Every refusal. Rights are 403, the others 422. Wording: prisma/seed/Error_Messages.json. */
export const TEST_AVERAGE_ERROR = {
  RIGHT_VIEW: 'TEST_AVERAGE_RIGHT_VIEW',
  RIGHT_PRINT: 'TEST_AVERAGE_RIGHT_PRINT',
  RIGHT_EXPORT: 'TEST_AVERAGE_RIGHT_EXPORT',
  RANGE_REVERSED: 'TEST_AVERAGE_RANGE_REVERSED',
  RANGE_TOO_LONG: 'TEST_AVERAGE_RANGE_TOO_LONG',
  NO_BIRD: 'TEST_AVERAGE_NO_BIRD',
  BRANCH_NOT_IN_COMPANY: 'TEST_AVERAGE_BRANCH_NOT_IN_COMPANY',
} as const;

/** As the Meat Day Report's, without shift 2. defaults = This month: its first day up to today. */
export type TestAverageOptions = Omit<MeatDayOptions, 'shift2Start'>;

/** The tests, all added by kg, beside the other cleanings of the test days. Kg 3 decimals, % 1 decimal. */
export interface TestAverageFigures extends Omit<MeatDayTest, 'date'> {
  othersLiveKg: string;
  othersMeatKg: string;
}

export interface TestAverageItem {
  /** Indian time, 2026-12-26T06:40:00+05:30. */
  at: string;
  /** null = the paper names nobody. */
  employee: string | null;
  birds: number;
  liveKg: string;
  meatKg: string;
  pct: string | null;
  refno: string;
}

/** One business day and bird. */
export interface TestAverageLine extends TestAverageFigures {
  date: string;
  birdItemId: string;
  birdName: string;
  /** Each name once, in the order of their first test. Empty = no paper names one. */
  employees: string[];
  /** What the tests made: the Item Ledger opens on it. */
  meats: MeatDayItem[];
  /** Oldest first. */
  items: TestAverageItem[];
}

export interface TestAverageTotals extends TestAverageFigures {
  /** Days with a test, and the days of the period up to today. */
  testDays: number;
  days: number;
}

export interface TestAveragePayload extends Pick<MeatDayPayload, 'company' | 'branch' | 'from' | 'to' | 'bird' | 'asOf' | 'rights'> {
  /** The live items made from the bird (BROILER CUTTING). Empty = none. */
  cutting: MeatDayItem[];
  /** Oldest day first. Only days with a test. */
  lines: TestAverageLine[];
  totals: TestAverageTotals;
}

export interface TestAverageExport extends TestAveragePayload {
  printedAs: string;
  totalRows: number;
}
